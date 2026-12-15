/* Comparison runs only in an isolated ability audit worker. */
const impactAxes=['pac','dri','def','phy'];
const impactScenarios=['A','B','C','D'];
const impactTolerance=1e-9;

function impactValidDate(date){
 return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(Date.parse(date)).toISOString().slice(0,10)===date;
}

function impactPeriod(cutoff){
 if(!impactValidDate(cutoff)||cutoff<abilityCareerStartDate()||cutoff>recordToday()){
  throw Error('평가일은 기존 능력치 계산 시작일 이후의 유효한 날짜여야 합니다.');
 }
 const year=cutoff.slice(0,4);
 return {year,half:abilityHalfForDate(year,cutoff)};
}

function runAbilityBaseline(cutoff,progress){
 const {year,half}=impactPeriod(cutoff),players=abilityPlayers({year,end:cutoff});
 const rows=players.map((player,index)=>{
  auditEvents=[];auditCurrent=null;
  const result=playerAbilityRecordAtDate(player,year,half,cutoff);
  progress(index+1,players.length);
  return {player,position:result.position,skills:result.career,display:result.display,
   base:result.baseOvrRaw,current:result.currentOvrRaw,baseDisplay:result.baseOvr,currentDisplay:result.currentOvr,
   form:{modifier:result.form.modifier,ready:result.form.ready===true,reason:result.form.reason||''},
   measurementDates:result.measurementDates};
 });
 auditEvents=[];auditCurrent=null;
 return {cutoff,year,half,activeModel:'v1',rows};
}

function impactV2Adapter(history,cutoff){
 const latest=history.findLast(row=>row.date<=cutoff);
 if(!latest)return null;
 const daily=new Map(history.map(row=>[row.date,row]));
 const result={date:'',measured:false,index:{},metricScores:{},measurementDates:{},coverage:{},raw:null};
 for(const axis of impactAxes){
  result[axis]=latest[axis];
  const date=latest.evaluationStatus[axis].scoreDate;
  if(!date)continue;
  const day=daily.get(date),weights=day.effectiveWeights[axis];
  result.measurementDates[axis]=date;
  result.metricScores[axis]=Object.fromEntries(Object.keys(weights).map(key=>[key,day.metricScores[key]]));
  result.index[axis]=Object.entries(weights).reduce((sum,[key,weight])=>sum+day.metricScores[key]*weight,0);
  result.coverage[axis]=day.measurementCoverage[axis];
  if(date>result.date)result.date=date;
  result.measured=true;
 }
 result.partial=impactAxes.some(axis=>result[axis]==null);
 return result;
}

function impactReplay(player,year,half,cutoff,measurementLookup,newRate){
 const previousLookup=soccerBeeAbilityBaseMap,previousRate=abilityDribbleGrowthForDate;
 soccerBeeAbilityBaseMap=measurementLookup;
 abilityDribbleGrowthForDate=(_cfg,date)=>previousRate(newRate?{dribbleGrowth:DRIBBLE_GROWTH_RECOMMENDED}:{},date);
 auditEvents=[];auditCurrent=null;
 try{
  const result=playerAbilityRecordAtDate(player,year,half,cutoff,true);
  const dribbleSteps=auditEvents.flatMap(event=>event.steps.filter(step=>step.reason==='드리블 성공 성장')
   .map(step=>({date:event.date,amount:step.delta.dri,recorded:step.detail.count,mode:step.detail.policy.effectiveFrom?'new':'legacy'})));
  const dribble=dribbleSteps.reduce((sum,step)=>sum+step.amount,0);
  return {
   position:result.position,skills:result.career,base:result.baseOvrRaw,current:result.currentOvrRaw,
   form:{modifier:result.form.modifier,ready:result.form.ready===true,reason:result.form.reason||''},
   measurementBase:result.measurementBase,retest:result.retestGrowth,measurementDates:result.measurementDates,
   matchGrowth:result.matchGrowth,dribble,dribbleSteps,
   other:Object.fromEntries(auditAxes.map(axis=>[axis,result.career[axis]-result.measurementBase[axis]-result.retestGrowth[axis]-(axis==='dri'?dribble:0)]))
  };
 }finally{
  soccerBeeAbilityBaseMap=previousLookup;abilityDribbleGrowthForDate=previousRate;
  auditEvents=[];auditCurrent=null;
 }
}

function impactAttribution(scenarios,weights){
 const {A,B,C,D}=scenarios;
 const result=impactAxes.map(axis=>({
  label:'SoccerBee '+axis.toUpperCase()+' 초기값',base:(B.measurementBase[axis]-A.measurementBase[axis])*weights[axis]
 }));
 result.push({label:'SoccerBee 재측정',base:auditAxes.reduce((sum,axis)=>sum+(B.retest[axis]-A.retest[axis])*weights[axis],0)});
 const measurement=result.reduce((sum,row)=>sum+row.base,0);
 const basisChange=B.base-A.base,formChange=B.current-A.current-basisChange;
 for(const row of result)row.current=row.base;
 result.push({label:'기타 성장·상한',base:basisChange-measurement,current:basisChange-measurement+formChange});
 result.push({label:'드리블 요율 단독',base:C.base-A.base,current:C.current-A.current});
 result.push({label:'두 변경의 상호작용',base:D.base-B.base-C.base+A.base,current:D.current-B.current-C.current+A.current});
 return result;
}

function impactRank(rows){
 for(const id of impactScenarios){
  const ordered=rows.slice().sort((a,b)=>b.scenarios[id].current-a.scenarios[id].current||a.player.localeCompare(b.player,'ko'));
  ordered.forEach((row,index)=>{
   row.scenarios[id].rank=index>0&&Math.abs(row.scenarios[id].current-ordered[index-1].scenarios[id].current)<=impactTolerance?
    ordered[index-1].scenarios[id].rank:index+1;
  });
 }
}

function impactInputIssues(cutoff,canonical){
 const players=new Set(),identities=new Set();
 let soccerbee=0;
 const issues=[...verifiedRecords().issues,...teamPlayerRecordLinks().issues].filter(row=>!row.date||normDate(row.date)<=cutoff);
 for(const issue of issues)if(issue.player)players.add(normalizePlayerMatchKey(issue.player));
 for(const row of DB.soccerbee||[]){
  const date=normDate(row.date),key=normalizePlayerMatchKey(row.player);
  if(date>cutoff)continue;
  const id=JSON.stringify([key,date,row.matchSeq??null]);
  if(!impactValidDate(date)||!canonical[key]||identities.has(id)){
   soccerbee++;if(key)players.add(key);
  }
  identities.add(id);
 }
 return {count:issues.length+soccerbee,players};
}

function impactWarnings(row,issues,scoreMax){
 const {A,D}=row.scenarios,warnings=[];
 if(Math.abs(D.base-A.base)>2+impactTolerance)warnings.push('BASE OVR 변화가 ±2점 초과');
 if(Math.abs(D.skills.dri-A.skills.dri)>3+impactTolerance)warnings.push('DRI 변화가 ±3점 초과');
 if(Math.abs(A.rank-D.rank)>=5)warnings.push('순위가 5계단 이상 변동');
 if(row.pending)warnings.push('V2 평가 보류 축이 있어 기존 기본값으로 시작');
 if(row.missing.length)warnings.push('최신 측정의 미입력·제외 지표 확인');
 if(row.provisional)warnings.push('V2 분당 지표 기준 미확정');
 if(row.saturation.observed>=2&&row.saturation.top/row.saturation.observed>=.5)warnings.push('최신 측정에서 유효 지표의 절반 이상이 100점');
 if(Object.values(D.skills).some(value=>value>=scoreMax-impactTolerance))warnings.push('최종 능력치 상한 도달');
 if(issues.players.has(normalizePlayerMatchKey(row.player)))warnings.push('선수와 연결된 원본 데이터 검증 경고');
 return warnings;
}

function runAbilityImpact(cutoff,progress=()=>{}){
 const {year,half}=impactPeriod(cutoff),start=abilityCareerStartDate();
 const players=abilityPlayers({year,end:cutoff}),cfg=abilityConfig();
 const canonical=soccerBeeCanonicalPlayerMap(),inputIssues=impactInputIssues(cutoff,canonical);
 const v2=cfg.soccerbee.v2||{},engine=self.GGFCSoccerBeeV2Preview;
 const histories=new Map(engine.evaluate((DB.soccerbee||[]).map(row=>({...row,date:normDate(row.date)})),{
  dayRows:soccerBeeDayRows,existingCriteria:cfg.soccerbee.criteria,previewCriteria:v2.criteria,
  weights:v2.weights,resolvePlayer:name=>canonical[normalizePlayerMatchKey(name)]||'',startDate:start,cutoffDate:cutoff
 }).map(row=>[row.player,row]));
 const v1Native=soccerBeeAbilityBaseMap,v1Cache=new Map();
 const v1Lookup=date=>{
  if(!v1Cache.has(date))v1Cache.set(date,v1Native(date));
  return v1Cache.get(date);
 };
 const rows=players.map((player,index)=>{
  const preview=histories.get(player),history=preview?.history||[],measurementsByDate=new Map();
  const v2Lookup=date=>{
   if(!measurementsByDate.has(date)){
    const value=impactV2Adapter(history,date);
    measurementsByDate.set(date,value?{[player]:value}:{});
   }
   return measurementsByDate.get(date);
  };
  const scenarios={
   A:impactReplay(player,year,half,cutoff,v1Lookup,false),
   B:impactReplay(player,year,half,cutoff,v2Lookup,false),
   C:impactReplay(player,year,half,cutoff,v1Lookup,true),
   D:impactReplay(player,year,half,cutoff,v2Lookup,true)
  };
  const activeMetrics=Object.entries(preview?.metrics||{}).filter(([metric])=>
   impactAxes.some(axis=>preview.metricWeights[axis]?.[metric]>0));
  const missing=preview?activeMetrics.filter(([,detail])=>detail.status!=='scored')
   .map(([metric,detail])=>({metric,reason:detail.status})):[{metric:'SoccerBee',reason:'no-observations'}];
  const scored=activeMetrics.filter(([,detail])=>detail.status==='scored').map(([metric])=>preview.metricScores[metric]);
  const pending=impactAxes.some(axis=>!preview?.evaluationStatus[axis].scoreDate);
  const provisional=activeMetrics.some(([,detail])=>detail.criteriaSource!=='existing-v1');
  const attribution=impactAttribution(scenarios,longFormWeights(playerOvrProfile(player,year,cfg).weights));
  progress(index+1,players.length);
  return {player,position:scenarios.A.position,scenarios,attribution,missing,pending,provisional,
   ages:preview?.evaluationStatus||null,saturation:{observed:scored.length,top:scored.filter(value=>value===100).length}};
 });
 impactRank(rows);
 for(const row of rows)row.warnings=impactWarnings(row,inputIssues,cfg.scoreMax);
 const delta=(row,key)=>row.scenarios.D[key]-row.scenarios.A[key];
 const maximum=(best,row)=>!best||delta(row,'current')>delta(best,'current')?row:best;
 const minimum=(best,row)=>!best||delta(row,'current')<delta(best,'current')?row:best;
 const summarize=(row,positive)=>row&&(positive?delta(row,'current')>impactTolerance:delta(row,'current')<-impactTolerance)?
  {player:row.player,delta:delta(row,'current')}:null;
 return {cutoff,year,half,mode:'simulation',modelVersion:engine.MODEL_VERSION,rows,
  summary:{playerCount:rows.length,pending:rows.filter(row=>row.pending).length,sourceIssues:inputIssues.count,
   averageBase:rows.length?rows.reduce((sum,row)=>sum+delta(row,'base'),0)/rows.length:null,
   averageCurrent:rows.length?rows.reduce((sum,row)=>sum+delta(row,'current'),0)/rows.length:null,
   maxIncrease:summarize(rows.reduce(maximum,null),true),maxDecrease:summarize(rows.reduce(minimum,null),false)}
 };
}
