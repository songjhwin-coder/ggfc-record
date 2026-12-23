/* Replay a copy of the same records for each trial without writing to storage. */
function rebalanceReplay(player,year,half,cutoff,scenario,measurementCache){
 const previousTrial=abilityRebalanceTrial,lookup=soccerBeeActiveAbilityBaseMap;
 abilityRebalanceTrial=scenario;
 soccerBeeActiveAbilityBaseMap=date=>{
  if(!measurementCache.has(date))measurementCache.set(date,lookup(date));
  return measurementCache.get(date);
 };
 auditEvents=[];auditCurrent=null;
 try{
  const result=playerAbilityRecordAtDate(player,year,half,cutoff,true);
  const annual={},growth={dribble:0,defSuccess:0,saves:0,defClamp:0};
  const initialDates={...result.soccerBeeInitial.evaluation?.measurementDates};
  for(const event of auditEvents){
   if(event.type!=='round'){
    for(const step of event.steps){
     if(step.reason==='SoccerBee 첫 측정')initialDates[step.detail.axis]??=event.date;
    }
    continue;
   }
   const totals=annual[event.date.slice(0,4)]||={dribble:0,defSuccess:0,saves:0};
   for(const step of event.steps){
    if(step.reason==='드리블 성공 성장')totals.dribble+=step.delta.dri;
    if(step.reason==='상·하한')growth.defClamp+=step.delta.def;
    if(step.reason!=='경기 기록 성장')continue;
    const {defenseGrowth,rates,pm,fm}=step.detail;
    totals.defSuccess+=defenseGrowth.defSuccess*pm*rates.def*fm;
    totals.saves+=defenseGrowth.saves*pm*rates.def*fm;
   }
  }
  for(const totals of Object.values(annual))for(const key of Object.keys(totals))growth[key]+=totals[key];
  return {
   position:result.position,skills:result.career,display:result.display,
   base:result.baseOvrRaw,current:result.currentOvrRaw,baseDisplay:result.baseOvr,currentDisplay:result.currentOvr,
   form:{modifier:result.form.modifier,ready:result.form.ready===true,reason:result.form.reason||''},
   initial:{dri:result.measurementBase.dri,def:result.measurementBase.def},initialDates,measurementDates:result.measurementDates,
   retest:{dri:result.retestGrowth.dri,def:result.retestGrowth.def},
   growth,annual
  };
 }finally{
  abilityRebalanceTrial=previousTrial;soccerBeeActiveAbilityBaseMap=lookup;
  auditEvents=[];auditCurrent=null;
 }
}

function rebalanceWarnings(row,inputIssues,plan){
 const {A,D,E}=row.scenarios,final=E||D,warnings=[];
 if(Math.abs(final.base-A.base)>2+impactTolerance)warnings.push('BASE OVR 2점 초과 변화');
 for(const axis of ['dri','def']){
  if(Math.abs(final.skills[axis]-A.skills[axis])>3+impactTolerance)warnings.push(axis.toUpperCase()+' 3점 초과 변화');
  if(!final.measurementDates[axis])warnings.push(axis.toUpperCase()+' 측정 평가 보류');
  const initialDate=final.initialDates[axis]||'';
  const maximum=axis==='dri'?plan.driMax:plan.defMax;
  if(initialDate&&Math.abs(final.initial[axis]-maximum)<=impactTolerance&&
    (plan.mode==='full'||initialDate>=plan.conversionFrom))warnings.push(axis.toUpperCase()+' 초기 시험 상한 도달');
 }
 if(Math.min(A.rank,final.rank)<=10&&Math.abs(A.rank-final.rank)>=5)warnings.push('상위 10위권과 관련된 5계단 이상 변동');
 for(const [year,totals] of Object.entries(final.annual)){
  const old=A.annual[year]||{dribble:0,defSuccess:0,saves:0};
  const def=totals.defSuccess+totals.saves,oldDef=old.defSuccess+old.saves;
  if(def-oldDef>=3-impactTolerance)warnings.push(year+'년 DEF 경기 가산 3점 이상 증가');
  if(totals.dribble-old.dribble>=2-impactTolerance)warnings.push(year+'년 DRI 경기 가산 2점 이상 증가');
 }
 if(inputIssues.players.has(normalizePlayerMatchKey(row.player)))warnings.push('선수와 연결된 원본 기록 확인');
 return warnings;
}

function runAbilityRebalanceReview(cutoff,plan,reference='current',compareSave=false,progress=()=>{}){
 const invalid=validateAbilityRebalanceTrial(plan);
 if(invalid)throw Error(invalid);
 if(!['current','v1','v2'].includes(reference))throw Error('비교 평가모델을 확인해 주세요.');
 const {year,half}=impactPeriod(cutoff);
 const activeModel=abilityConfig().soccerbee.activeModel,model=reference==='current'?activeModel:reference;
 const overrides={model};
 const scenarios={
  A:overrides,
  B:{...overrides,conversion:plan},
  C:{...overrides,growth:plan,includeSave:false},
  D:{...overrides,conversion:plan,growth:plan,includeSave:false}
 };
 if(compareSave)scenarios.E={...scenarios.D,includeSave:true};
 const ids=Object.keys(scenarios),players=abilityPlayers({year,end:cutoff});
 const caches={legacy:new Map(),conversion:new Map()};
 const inputIssues=impactInputIssues(cutoff,soccerBeeCanonicalPlayerMap());
 const rows=players.map((player,index)=>{
  const results=Object.fromEntries(ids.map(id=>{
   const scenario=scenarios[id];
   return [id,rebalanceReplay(player,year,half,cutoff,scenario,scenario.conversion?caches.conversion:caches.legacy)];
  }));
  const impact={};
  for(const axis of ['dri','def','base','current']){
   const value=id=>results[id].skills[axis]??results[id][axis];
   impact[axis]={conversion:value('B')-value('A'),growth:value('C')-value('A'),
    interaction:value('D')-value('B')-value('C')+value('A'),combined:value('D')-value('A')};
  }
  progress(index+1,players.length);
  return {player,scenarios:results,impact};
 });
 impactRank(rows,ids);
 for(const row of rows)row.warnings=rebalanceWarnings(row,inputIssues,plan);
 const changes=rows.map(row=>row.impact.current.combined);
 const mean=axis=>rows.length?rows.reduce((sum,row)=>sum+row.impact[axis].combined,0)/rows.length:null;
 return {mode:'rebalance',cutoff,model,activeModel,reference,plan,scenarios:ids,rows,summary:{
  playerCount:rows.length,pending:rows.filter(({scenarios})=>['dri','def'].some(axis=>!scenarios.D.measurementDates[axis])).length,
  sourceIssues:inputIssues.count,rankChanges:rows.filter(({scenarios})=>scenarios.A.rank!==scenarios.D.rank).length,
  rankChanges5:rows.filter(({scenarios})=>Math.abs(scenarios.A.rank-scenarios.D.rank)>=5).length,
  maxIncrease:changes.some(change=>change>impactTolerance)?Math.max(...changes):null,
  maxDecrease:changes.some(change=>change< -impactTolerance)?Math.min(...changes):null,
  mean:Object.fromEntries(['dri','def','base','current'].map(axis=>[axis,mean(axis)]))
 }};
}
