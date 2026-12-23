/* Generated from current core + SLUMP; source SHA256 266bcb6414e7dd6527e8274f632ea76902cb48f067f150a1c326295955f1d2c9 */
const GGFCSlump=(()=>{
 const defaults={enabled:true,startDate:'2026-10-20',recentGames:10,baselineGames:20,minimumBaselineGames:10,formTrigger:-2,performanceTrigger:75,persistenceRounds:4,interval:4,recoveryPerformance:85,recoveryRounds:3,slumpDrop:.20,severeDrop:.35,criticalDrop:.50,seasonCap:1.5,storyEnabled:false};
 Object.assign(defaults,{recoveryStartDate:'2026-10-27',recoveryPercent:25,severePerformance:70,criticalPerformance:60});
 const axes=['pac','sho','pas','dri','def','phy'];
 const weights={PV:{sho:.55,pas:.30,def:.15},AL:{sho:.35,pas:.35,def:.30},FS:{sho:.15,pas:.25,def:.60}};
 const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
 function metric(recent,baseline,inverse=false){
  if(!finite(recent)||!finite(baseline))return null;
  const x=inverse?(recent===0?(baseline===0?100:120):baseline/recent*100):(baseline===0?(recent===0?100:120):recent/baseline*100);
  return Math.max(50,Math.min(120,x));
 }
 function weighted(values,weight){const keys=Object.keys(weight).filter(k=>Number.isFinite(values[k])),den=keys.reduce((s,k)=>s+weight[k],0);return den?keys.reduce((s,k)=>s+values[k]*weight[k],0)/den:null;}
 function stat(rows,key){const known=rows.filter(r=>finite(r[key]));return {sum:known.reduce((s,r)=>s+r[key],0),known:known.length,total:rows.length,rate:known.length===rows.length&&rows.length?known.reduce((s,r)=>s+r[key],0)/rows.length:null};}
 function performance(games,position,cfg,frozenBaseline=null){
  // Deduplicate appearances before selecting windows; a day can contain several matches.
  const seen=new Set(),list=games.filter(g=>!seen.has(g.id)&&seen.add(g.id)),recent=list.slice(-cfg.recentGames),baseline=frozenBaseline||list.slice(Math.max(0,list.length-cfg.recentGames-cfg.baselineGames),Math.max(0,list.length-cfg.recentGames));
  const ready=recent.length===cfg.recentGames&&baseline.length>=cfg.minimumBaselineGames;
  const result={ready,recentGames:recent.length,baselineGames:baseline.length,recentIds:recent.map(g=>g.id),baselineIds:baseline.map(g=>g.id),metrics:{},indices:{sho:null,pas:null,def:null},overall:null,partial:false,position,momBonus:0};
  if(position==='GR'){
   const period=rows=>{const ga=stat(rows,'ga'),minutes=stat(rows,'minutes'),saves=stat(rows,'saves'),paired=rows.length&&rows.every(r=>finite(r.ga)&&finite(r.saves)),shots=paired?ga.sum+saves.sum:0;return {saveRate:paired&&shots>0?saves.sum/shots*100:null,ga15:ga.rate!==null&&minutes.rate!==null&&minutes.sum>0?ga.sum/minutes.sum*15:null,ga,saves,minutes};};
   const r=period(recent),b=period(baseline);result.gk={recent:r,baseline:b};
   for(const key of ['saveRate','ga15'])result.metrics[key]={recent:r[key],baseline:b[key],score:ready?metric(r[key],b[key],key==='ga15'):null};
   result.indices.def=ready?weighted(Object.fromEntries(Object.entries(result.metrics).map(([k,v])=>[k,v.score])),{saveRate:.7,ga15:.3}):null;
   result.overall=result.indices.def;result.partial=Object.values(result.metrics).some(m=>m.score===null);
  }else{
   for(const key of ['g','a','sot','keyPass','defSuccess']){const r=stat(recent,key),b=stat(baseline,key);result.metrics[key]={recent:r.rate,baseline:b.rate,recentCoverage:r.known,baselineCoverage:b.known,score:ready?metric(r.rate,b.rate):null};}
   const m=Object.fromEntries(Object.entries(result.metrics).map(([k,v])=>[k,v.score]));
   result.indices={sho:weighted(m,{g:.6,sot:.4}),pas:weighted(m,{a:.5,keyPass:.5}),def:m.defSuccess};
   result.momBonus=Math.min(6,recent.reduce((s,r)=>s+(finite(r.mom)?r.mom:0),0)*3);
   const overall=weighted(result.indices,weights[position]||{});result.overall=overall===null?null:Math.min(120,overall+result.momBonus);
   result.partial=Object.values(m).some(x=>x===null);
  }
  result.ready=ready&&Number.isFinite(result.overall);
  return result;
 }
 function severity(score){return score>=85?'NORMAL':score>75?'WATCH':score>=70?'SLUMP':score>=60?'SEVERE SLUMP':'CRITICAL SLUMP';}
 function legacyTimeline(rounds,forms,games,gkGames,positionAt,cfg){
  let persistence=0,recovery=0,wasLow=false,recovered=false,lastCheckpoint=-Infinity;const out=[];
  for(let i=0;i<rounds.length;i++){
   const r=rounds[i],position=positionAt(r.date),source=position==='GR'?gkGames:games,available=source.filter(g=>g.date<=r.date),played=available.some(g=>g.date===r.date);
   const p=performance(available,position,cfg),form=forms.get(r.date)?.level??0,active=r.date>=cfg.startDate;
   const low=p.ready&&p.overall<=cfg.performanceTrigger,gate=active&&played&&low&&form<=cfg.formTrigger;
   persistence=gate?persistence+1:0;
   if(active&&played&&low){wasLow=true;recovered=false;}
   recovery=active&&played&&p.ready&&p.overall>=cfg.recoveryPerformance?recovery+1:0;
   if(wasLow&&recovery>=cfg.recoveryRounds){recovered=true;wasLow=false;}
   const confirmed=gate&&persistence>=cfg.persistenceRounds;
   const checkpoint=cfg.enabled&&confirmed&&i-lastCheckpoint>=cfg.interval;
   if(checkpoint)lastCheckpoint=i;
   const status=!cfg.enabled?'OFF':!active?'NOT STARTED':!p.ready?'INSUFFICIENT DATA':!played?'PAUSED':recovered?'RECOVERED':confirmed?'CONFIRMED SLUMP':severity(p.overall);
   out.push({...p,date:r.date,round:i+1,form,played,active,persistence,recovery,recovered,confirmed,checkpoint,status,severity:p.ready?severity(p.overall):'INSUFFICIENT DATA',nextCheck:Number.isFinite(lastCheckpoint)?lastCheckpoint+1+cfg.interval:null});
  }
  return out;
 }
 function legacyApply(career,ovrWeights,state,entry,cfg,scoreMin,player){
  if(!entry?.checkpoint||!cfg.enabled||entry.date<cfg.startDate||!entry.played)return;
  const id=JSON.stringify(['SLUMP-v1',player,entry.date]);if(state.events.some(e=>e.id===id))return;
  const total=axes.reduce((s,k)=>s+Math.max(0,ovrWeights[k]||0),0),w=Object.fromEntries(axes.map(k=>[k,total?Math.max(0,ovrWeights[k]||0)/total:1/6]));
  const year=entry.date.slice(0,4),remaining=Math.max(0,cfg.seasonCap-(state.byYear[year]||0)),losses=Object.fromEntries(axes.map(k=>[k,0]));
  for(const k of ['sho','pas','def']){const n=entry.indices[k];if(!Number.isFinite(n)||n>cfg.performanceTrigger)continue;const drop=n<60?cfg.criticalDrop:n<70?cfg.severeDrop:cfg.slumpDrop;losses[k]=Math.min(drop,Math.max(0,career[k]-scoreMin));}
  const target=axes.reduce((s,k)=>s+losses[k]*w[k],0),scale=target>0?Math.min(1,remaining/target):0;
  for(const k of axes){losses[k]*=scale;career[k]-=losses[k];state.skills[k]+=losses[k];}
  const actual=axes.reduce((s,k)=>s+losses[k]*w[k],0);state.byYear[year]=(state.byYear[year]||0)+actual;
  state.events.push({id,date:entry.date,round:entry.round,score:entry.overall,form:entry.form,indices:{...entry.indices},losses,actual,partial:entry.partial,recentGames:entry.recentGames,baselineGames:entry.baselineGames,reason:remaining<=1e-10?'시즌 조정 한도 도달':actual>0?'최근 경기력이 평소보다 낮은 상태가 지속되고 있습니다.':'조정 대상 능력치 또는 여유 없음'});
 }
 // One frozen personal reference per position/episode; poor rolling baselines cannot
 // manufacture a recovery. All rounds are replayed, so no ledger is persisted to DB.
 function timeline(rounds,forms,games,gkGames,positionAt,cfg){
  const old=legacyTimeline(rounds.filter(r=>r.date<cfg.recoveryStartDate),forms,games,gkGames,positionAt,{...cfg,enabled:cfg.enabled&&cfg.legacyFormEnabled!==false}),out=[],anchors=new Map();
  let persistence=0,lastCheckpoint=-Infinity,lastPosition='';
  for(let i=0;i<rounds.length;i++){
   const r=rounds[i];
   if(r.date<cfg.recoveryStartDate){out.push({...old[i],mode:'legacy'});continue;}
   const position=positionAt(r.date),source=position==='GR'?gkGames:games,seen=new Set();
   const available=source.filter(g=>g.date<=r.date&&!seen.has(g.id)&&seen.add(g.id));
   const played=available.some(g=>g.date===r.date),active=r.date>=cfg.startDate;
   if(lastPosition!==position){persistence=0;for(const a of anchors.values())a.streak={};}lastPosition=position;
   let anchor=anchors.get(position),p=performance(available,position,cfg,anchor?.rows);
   const low=p.ready&&p.overall<=cfg.performanceTrigger;
   if(cfg.enabled&&active&&played&&low&&!anchor){
    anchor={rows:available.filter(g=>p.baselineIds.includes(g.id)),date:r.date,confirmed:false,affected:new Set(),streak:{}};
    anchors.set(position,anchor);
   }
   const gate=cfg.enabled&&active&&played&&low;
   persistence=gate?persistence+1:0;
   const confirmed=gate&&persistence>=cfg.persistenceRounds;
   const checkpoint=confirmed&&i-lastCheckpoint>=cfg.interval;
   if(checkpoint)lastCheckpoint=i;
   if(anchor){
    if(confirmed)anchor.confirmed=true;
    if(checkpoint)for(const k of ['sho','pas','def'])if(Number.isFinite(p.indices[k])&&p.indices[k]<=cfg.performanceTrigger)anchor.affected.add(k);
    for(const k of ['sho','pas','def'])anchor.streak[k]=cfg.enabled&&active&&played&&p.ready&&Number.isFinite(p.indices[k])&&p.indices[k]>=cfg.recoveryPerformance?(anchor.streak[k]||0)+1:0;
   }
   const status=!cfg.enabled?'OFF':!active?'NOT STARTED':!p.ready?'INSUFFICIENT DATA':!played?'PAUSED':confirmed?'CONFIRMED SLUMP':low?'SLUMP WATCH':'NORMAL';
   out.push({...p,date:r.date,round:i+1,form:forms.get(r.date)?.level??0,mode:'recovery',played,active,persistence,confirmed,checkpoint,status,referenceDate:anchor?.date||'',referenceFrozen:!!anchor,recovery:anchor?Math.max(0,...Object.values(anchor.streak)):0,nextCheck:Number.isFinite(lastCheckpoint)?lastCheckpoint+1+cfg.interval:null});
   if(anchor&&(!anchor.confirmed&&!gate||anchor.confirmed&&anchor.affected.size&&[...anchor.affected].every(k=>anchor.streak[k]>=cfg.recoveryRounds+Math.ceil(100/cfg.recoveryPercent)-1)))anchors.delete(position);
  }
  return out;
 }
 function initLedger(state){
  for(const name of ['balance','deducted','restored','recoveryStreak','installment'])if(!state[name])state[name]=Object.fromEntries(axes.map(k=>[k,0]));
  state.recoveryByYear ||= {};state.processed ||= new Set();
 }
 function normalizedWeights(weights){const den=axes.reduce((s,k)=>s+Math.max(0,weights[k]||0),0);return Object.fromEntries(axes.map(k=>[k,den?Math.max(0,weights[k]||0)/den:1/6]));}
 function apply(career,ovrWeights,state,entry,cfg,scoreMin,player){
  initLedger(state);
  if(!entry)return;
  if(entry.mode!=='recovery'){legacyApply(career,ovrWeights,state,entry,{...cfg,enabled:cfg.enabled&&cfg.legacyFormEnabled!==false},scoreMin,player);return;}
  const id=JSON.stringify(['SLUMP-v2',player,entry.date]);if(state.processed.has(id))return;state.processed.add(id);
  const w=normalizedWeights(ovrWeights),year=entry.date.slice(0,4),losses=Object.fromEntries(axes.map(k=>[k,0])),restores={...losses};
  if(state.position&&state.position!==entry.position)for(const k of axes)state.recoveryStreak[k]=0;state.position=entry.position;
  const eligible=cfg.enabled&&entry.active&&entry.played&&entry.ready;
  for(const k of axes){
   const n=entry.indices[k],good=eligible&&Number.isFinite(n)&&n>=cfg.recoveryPerformance;
   state.recoveryStreak[k]=good?state.recoveryStreak[k]+1:0;
   if(state.balance[k]>1e-10&&state.recoveryStreak[k]>=cfg.recoveryRounds){
    if(!state.installment[k])state.installment[k]=state.balance[k]*cfg.recoveryPercent/100;
    restores[k]=Math.min(state.balance[k],state.installment[k]);
    state.balance[k]=Math.max(0,state.balance[k]-restores[k]);state.restored[k]+=restores[k];
    if(state.balance[k]<1e-10){state.balance[k]=0;state.installment[k]=0;}
   }
  }
  const remaining=Math.max(0,cfg.seasonCap-(state.recoveryByYear[year]||0)-(state.byYear[year]||0));
  if(eligible&&entry.checkpoint){
   for(const k of ['sho','pas','def']){
    const n=entry.indices[k];if(!Number.isFinite(n)||n>cfg.performanceTrigger)continue;
    const drop=n<cfg.criticalPerformance?cfg.criticalDrop:n<cfg.severePerformance?cfg.severeDrop:cfg.slumpDrop;
    losses[k]=Math.min(drop,Math.max(0,career[k]-scoreMin-state.balance[k]));
   }
   const target=axes.reduce((s,k)=>s+losses[k]*w[k],0),scale=target>0?Math.min(1,remaining/target):0;
   for(const k of axes){losses[k]*=scale;if(losses[k]>0){state.balance[k]+=losses[k];state.deducted[k]+=losses[k];state.installment[k]=0;state.recoveryStreak[k]=0;}}
  }
  const actual=axes.reduce((s,k)=>s+losses[k]*w[k],0),restored=axes.reduce((s,k)=>s+restores[k]*w[k],0);
  state.recoveryByYear[year]=(state.recoveryByYear[year]||0)+actual;
  if(actual>0||restored>0||entry.checkpoint)state.events.push({id,date:entry.date,round:entry.round,mode:'recovery',type:actual>0&&restored>0?'MIXED':actual>0?'DEDUCTION':restored>0?'RECOVERY':'LIMIT',score:entry.overall,form:entry.form,indices:{...entry.indices},losses,restores,balance:{...state.balance},actual,restored,partial:entry.partial,recentGames:entry.recentGames,baselineGames:entry.baselineGames,referenceDate:entry.referenceDate,reason:actual>0?'회복 가능한 SLUMP 감점':restored>0?'축별 경기력 회복 · 감점 잔액 복구':remaining<=1e-10?'연간 신규 감점 한도 도달':'조정 가능한 능력치 없음'});
 }
 function project(core,state,scoreMin){initLedger(state);return Object.fromEntries(axes.map(k=>[k,Math.max(scoreMin,core[k]-state.balance[k]) ]));}

 function validate(c){
  if(typeof c.enabled!=='boolean'||typeof c.storyEnabled!=='boolean')return 'SLUMP 사용 여부와 Story 설정을 확인하세요.';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(c.startDate)||!Number.isFinite(Date.parse(c.startDate))||new Date(c.startDate).toISOString().slice(0,10)!==c.startDate)return 'SLUMP 적용 시작일을 올바른 날짜로 입력하세요.';
  for(const [k,lo,hi,int] of [['recentGames',10,50,true],['baselineGames',10,100,true],['minimumBaselineGames',10,100,true],['formTrigger',-5,-1,true],['performanceTrigger',50,75,false],['persistenceRounds',4,20,true],['interval',4,20,true],['recoveryPerformance',85,120,false],['recoveryRounds',3,20,true],['slumpDrop',0,2,false],['severeDrop',0,2,false],['criticalDrop',0,2,false],['seasonCap',0,1.5,false]])if(!Number.isFinite(c[k])||c[k]<lo||c[k]>hi||(int&&!Number.isInteger(c[k])))return 'SLUMP '+k+': '+lo+'~'+hi+(int?'의 정수':'')+' 범위로 입력하세요.';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(c.recoveryStartDate)||!Number.isFinite(Date.parse(c.recoveryStartDate))||new Date(c.recoveryStartDate).toISOString().slice(0,10)!==c.recoveryStartDate||c.recoveryStartDate<c.startDate)return '회복형 전환일은 SLUMP 적용 시작일 이후의 유효한 날짜여야 합니다.';
  if(!Number.isFinite(c.recoveryPercent)||c.recoveryPercent<5||c.recoveryPercent>100)return '회복 비율은 5~100% 범위로 입력하세요.';
  if(!Number.isFinite(c.criticalPerformance)||!Number.isFinite(c.severePerformance)||c.criticalPerformance<50||!(c.criticalPerformance<c.severePerformance&&c.severePerformance<=c.performanceTrigger))return 'PI 경계는 50 ≤ 극심 < 심함 ≤ 감점 기준이어야 합니다.';
  if(c.minimumBaselineGames>c.baselineGames)return 'Baseline 최대 경기 수는 최소 경기 수 이상이어야 합니다.';
  if(!(c.slumpDrop<=c.severeDrop&&c.severeDrop<=c.criticalDrop))return '부진 단계가 심할수록 감소량이 작아질 수 없습니다.';
  return '';
 }
 return {defaults,weights,metric,weighted,performance,timeline,apply,project,normalizedWeights,legacyTimeline,legacyApply,validate};
})();
let slumpAppearanceCache=null;
function slumpAppearanceData(){
 const v=verifiedRecords(),links=teamPlayerRecordLinks(),refs=[v,links,DB.settings?.goalkeeperEntries,DB.roster,DB.settings?.teamSquads];
 if(slumpAppearanceCache&&refs.every((r,i)=>r===slumpAppearanceCache.refs[i]))return slumpAppearanceCache;
 const byPlayer=new Map(),byFixture=new Map(),key=r=>JSON.stringify([String(r.id),r.team,normalizePlayerMatchKey(r.player)]),teamKey=(id,t)=>JSON.stringify([String(id),t]);
 const matches=new Map(v.matches.map(m=>[String(m.id),m])),goals=new Map(),mom=new Map(),extras=new Map(),saves=new Map(),teamGoals=new Map(),teamAssists=new Map();
 for(const r of v.goals){const k=key(r),t=teamKey(r.id,r.team);goals.set(k,{g:num(r.g),a:num(r.a)});teamGoals.set(t,(teamGoals.get(t)||0)+num(r.g));teamAssists.set(t,(teamAssists.get(t)||0)+num(r.a));}
 for(const r of v.moms)mom.set(key(r),num(r.mom));
 for(const r of links.matched)extras.set(key(r),r);
 for(const r of playerSaveRows())if(r.saves!==null&&r.saves!==undefined)saves.set(key(r),num(r.saves));
 const people=new Map();
 const include=r=>{const m=matches.get(String(r.id));if(!m||isOwnGoalPlayer(r.player)||!playerEligibleOn(r.player,m.date)||forfeitTeamNames(m).length)return;people.set(key(r),r);};
 const officialAttendance=new Set(v.attendance.map(key)),formEligible=new Set();
 v.attendance.forEach(include);
 // Positive events prove an appearance, but never award official attendance here.
 for(const r of v.goals)if(num(r.g)>0||num(r.a)>0)include(r);
 for(const r of v.moms)if(num(r.mom)>0)include(r);
 for(const r of links.matched)if(['sot','keyPass','defSuccess','saves'].some(k=>num(r[k])>0))include(r);
 const playerTeams=new Map();for(const r of people.values()){const k=String(r.id)+'|'+normalizePlayerMatchKey(r.player);if(!playerTeams.has(k))playerTeams.set(k,new Set());playerTeams.get(k).add(r.team);}
 for(const r of people.values()){
  if(playerTeams.get(String(r.id)+'|'+normalizePlayerMatchKey(r.player)).size!==1)continue;
  const m=matches.get(String(r.id)),k=key(r),t=teamKey(r.id,r.team),gf=num(r.team===m.home?m.hs:m.as),g=goals.get(k),extra=extras.get(k),completeGoals=(teamGoals.get(t)||0)===gf;
  const row={id:verifiedFixtureKey(m),date:normDate(m.date),no:String(m.no||''),round:String(m.round||''),team:r.team,player:r.player,g:completeGoals?(g?.g||0):null,a:(m[r.team===m.home?'hAssistsRecorded':'aAssistsRecorded']===true||teamAssists.get(t)>0||gf===0)?(g?.a||0):null,mom:mom.get(k)||0,sot:extra?.sot??null,keyPass:extra?.keyPass??null,defSuccess:extra?.defSuccess??null};
  if(officialAttendance.has(k))formEligible.add(key(row));
  const p=normalizePlayerMatchKey(r.player);if(!byPlayer.has(p))byPlayer.set(p,[]);byPlayer.get(p).push(row);byFixture.set(k,row);
 }
 const gkByPlayer=new Map(),keeper=goalkeeperRecordData();
 for(const r of keeper.rows){const base=byFixture.get(key(r));if(!base)continue;const p=normalizePlayerMatchKey(r.player);if(!gkByPlayer.has(p))gkByPlayer.set(p,[]);gkByPlayer.get(p).push({...base,ga:r.warning?null:r.ga,minutes:r.warning?null:r.minutes,saves:r.warning?null:saves.get(key(r))??null});}
 const sort=(a,b)=>a.date.localeCompare(b.date)||a.no.localeCompare(b.no,undefined,{numeric:true})||a.round.localeCompare(b.round,undefined,{numeric:true})||a.id.localeCompare(b.id);
 for(const rows of [...byPlayer.values(),...gkByPlayer.values()])rows.sort(sort);
 // Keep verified count inputs distinct from zero-filled FORM observations.
 const withFormDefaults=(source,fields)=>new Map([...source].map(([player,rows])=>[player,rows.map(row=>{
  const missing=formEligible.has(key(row))?fields.filter(field=>row[field]==null):[];
  return missing.length?{...row,...Object.fromEntries(missing.map(field=>[field,0])),formDefaultFields:missing}:row;
 })]));
 const formByPlayer=withFormDefaults(byPlayer,['sot','keyPass','defSuccess']);
 const formGkByPlayer=withFormDefaults(gkByPlayer,['saves']);
 return slumpAppearanceCache={refs,byPlayer,gkByPlayer,formByPlayer,formGkByPlayer,formEligible,keeperIssues:keeper.issues,saves,issues:links.issues.length+keeper.issues.length};
}
function playerSlumpTimeline(player,rounds,forms,cfg){
 const source=slumpAppearanceData(),key=normalizePlayerMatchKey(player),start=abilityCareerStartDate(),games=(source.byPlayer.get(key)||[]).filter(g=>g.date>=start),gk=(source.gkByPlayer.get(key)||[]).filter(g=>g.date>=start);
 return GGFCSlump.timeline(rounds,forms,games,gk,date=>playerOvrProfile(player,date.slice(0,4),cfg).position,{...cfg.slump,legacyFormEnabled:cfg.form.enabled!==false});
}
function slumpResult(timeline,state,legacy,cfg,cutoff,weights,core,applied){
 const last=timeline.at(-1)||{status:'INSUFFICIENT DATA',overall:null,ready:false,indices:{},metrics:{},recentGames:0,baselineGames:0,persistence:0,recovery:0,form:0};
 const w=GGFCSlump.normalizedWeights(weights),sum=o=>Object.entries(w).reduce((s,[k,v])=>s+(o?.[k]||0)*v,0),balance=state.balance||{},gross=sum(state.deducted),restored=sum(state.restored),pending=sum(balance),impact=sum(Object.fromEntries(Object.keys(w).map(k=>[k,core[k]-applied[k]])));
 const recovering=pending>1e-10&&Object.keys(balance).some(k=>balance[k]>0&&state.recoveryStreak[k]>=cfg.slump.recoveryRounds);
 const status=!cfg.slump.enabled?'OFF':!last.active||!last.played||!last.ready?last.status:pending>1e-10?(recovering?'RECOVERING':last.confirmed?'CONFIRMED SLUMP':'RECOVERY WAIT'):gross>0?'RECOVERED':last.status;
 return {...last,status,enabled:cfg.slump.enabled,score:last.overall,events:state.events,byYear:state.byYear,skills:state.skills,yearLoss:(state.byYear[cutoff.slice(0,4)]||0)+(state.recoveryByYear?.[cutoff.slice(0,4)]||0),seasonCap:cfg.slump.seasonCap,startDate:cfg.slump.startDate,recoveryStartDate:cfg.slump.recoveryStartDate,legacyEvents:legacy.events.filter(e=>e.actual>0),legacyYearLoss:legacy.byYear[cutoff.slice(0,4)]||0,balance:{...balance},deducted:{...state.deducted},restored:{...state.restored},recoveryStreak:{...state.recoveryStreak},pendingOvr:pending,effectivePenalty:impact,restoredOvr:restored,totalPenaltyOvr:gross,recoveryProgress:gross>0?Math.min(100,restored/gross*100):0,coreOvr:sum(core),recoveries:state.events.filter(e=>e.mode==='recovery'&&e.restored>0&&Object.values(e.balance).every(v=>v<1e-10)).map(e=>e.date)};
}
const DEF_DB = { matches:[], attendance:[], goals:[], saves:[], fouls:[], moms:[], soccerbee:[], specials:[], roster:[], settings:{seasons:{},teamLogos:{},teamNames:{},leagueLogos:{A:"",B:""},headerLogo:"",display:{brandTitle:"GGFC",leagueA:"슈퍼리그",leagueB:"챌린지리그"},ability:{enabled:true}} };
const blankDB = () => JSON.parse(JSON.stringify(DEF_DB));
let DB = blankDB();
let comp = "ALL";
let seasonYear = "ALL";
let half = "ALL";
const NAME_COLLATOR_KO = new Intl.Collator("ko", {numeric:true, sensitivity:"variant"});
let verifiedRecordCache=null;
function verifiedFixtureKey(m){
 const round=String(m.round||'').trim(),no=String(m.no||'').trim();
 return JSON.stringify([normDate(m.date),isLeagueFamilyComp(m.comp)?'LEAGUE':compCompact(m.comp),round,no,[String(m.home||'').trim(),String(m.away||'').trim()].sort(),round||no?'':String(m.id)]);
}
function recordToday(){return new Date(Date.now()+9*3600000).toISOString().slice(0,10);}
function matchScore(value){
 if(value===null||value===undefined||typeof value==='boolean'||String(value).trim()==='')return null;
 const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
}
function matchCompletionReason(m,today=recordToday()){
 const date=normDate(m.date);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return '날짜 확인 필요';
 if(!m.home||!m.away||m.home===m.away)return '대진 확인 필요';
 if(date>today)return '예정 경기';
 const scores=[m.hs,m.as],invalid=scores.some(v=>v!==null&&v!==undefined&&String(v).trim()!==''&&matchScore(v)===null);
 if(invalid||scores.some(v=>matchScore(v)===null)&&forfeitTeamNames(m).filter(t=>t===m.home||t===m.away).length!==1)return '점수 미입력 또는 오류';
 return '';
}
function verifiedRecords(){
 const fields=['matches','attendance','goals','saves','fouls','moms'],refs=fields.map(k=>DB[k]),sizes=refs.map(r=>r?.length||0);
 const today=recordToday();
 if(verifiedRecordCache&&verifiedRecordCache.db===DB&&verifiedRecordCache.today===today&&refs.every((r,i)=>r===verifiedRecordCache.refs[i]&&sizes[i]===verifiedRecordCache.sizes[i]))return verifiedRecordCache;
 const out={db:DB,refs,sizes,today,issues:[],pending:[],allMatches:[],allAttendance:[],allRecords:Object.fromEntries(fields.slice(1).map(k=>[k,[]])),allAliases:new Map(),aliases:new Map(),matches:[],attendance:[],goals:[],saves:[],fouls:[],moms:[]},groups=new Map(),idKeys=new Map();
 const text=v=>String(v??'').trim(),present=v=>v!==null&&v!==undefined&&text(v)!=='';
 for(const raw of DB.matches||[]){const m={...raw,id:text(raw.id)},key=verifiedFixtureKey(m);if(!idKeys.has(m.id))idKeys.set(m.id,new Set());idKeys.get(m.id).add(key);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m);}
 const metrics={attendance:[],goals:['g','a'],saves:['saves'],fouls:['fouls'],moms:['mom']};
 // Index once rather than repeatedly scanning a season for every fixture.
 const index={};for(const f of fields.slice(1)){index[f]=new Map();for(const r of DB[f]||[]){const id=text(r.id);if(!index[f].has(id))index[f].set(id,[]);index[f].get(id).push(r);}}
 for(const group of groups.values()){
  const first={...group[0]},ids=new Set(group.map(m=>m.id)),reasons=[];
  // Video metadata never changes fixture identity, statistics or conflict rules.
  const videoLinks=group.flatMap(m=>[...(Array.isArray(m.youtubeUrls)?m.youtubeUrls:[]),m.youtubeUrl||'',m.youtubeLink||'']).filter(v=>typeof v==='string'&&v.trim());
  if(videoLinks.length)first.youtubeUrls=[...new Set(videoLinks)];
  if([...ids].some(id=>!id||idKeys.get(id).size>1))reasons.push('경기 ID가 여러 대진에 연결됨');
  const aligned=group.map(m=>m.home===first.home?m:{...m,home:m.away,away:m.home,hs:m.as,as:m.hs,hf:m.af,af:m.hf,hExtraFouls:m.aExtraFouls,aExtraFouls:m.hExtraFouls,hPointDeduction:m.aPointDeduction,aPointDeduction:m.hPointDeduction,homeGroup:m.awayGroup,awayGroup:m.homeGroup,hAssistsRecorded:m.aAssistsRecorded,aAssistsRecorded:m.hAssistsRecorded});
  for(const key of ['hs','as','hf','af','hExtraFouls','aExtraFouls','hPointDeduction','aPointDeduction','homeGroup','awayGroup','half','hAssistsRecorded','aAssistsRecorded']){const values=aligned.map(m=>m[key]).filter(present);if(new Set(values.map(text)).size>1)reasons.push('경기 값 충돌: '+key);else if(values.length)first[key]=values[0];}
  if(new Set(group.map(m=>forfeitTeamNames(m).slice().sort().join('|'))).size>1)reasons.push('몰수패 값 충돌');
  const pending={};
  for(const f of fields.slice(1)){
   const players=new Map();
   for(const id of ids)for(const r of index[f].get(id)||[]){
    const team=text(r.team),name=text(r.player);if(!name||![first.home,first.away].includes(team)){out.issues.push({date:first.date,id,reason:f+' 경기·팀·선수 연결 불가',team,player:name});continue;}
    const key=JSON.stringify([team,normalizePlayerMatchKey(name)]);if(!players.has(key))players.set(key,{sample:r,byId:new Map()});const p=players.get(key);if(!p.byId.has(id))p.byId.set(id,[]);p.byId.get(id).push(r);
   }
   pending[f]=[];
   for(const p of players.values()){
    const row={...p.sample,id:first.id};
    for(const metric of metrics[f]){
     const totals=[...p.byId.values()].map(rows=>{const values=rows.map(r=>r[metric]).filter(present);return values.length?values.reduce((s,v)=>s+num(v),0):null;}).filter(v=>v!==null);
     if(new Set(totals).size>1)reasons.push(f+' '+row.player+' '+metric+' 중복값 충돌');
     row[metric]=totals.length?totals[0]:null;
    }
    pending[f].push(row);
   }
  }
  const teamsByPlayer=new Map();for(const r of pending.attendance){const k=normalizePlayerMatchKey(r.player);if(!teamsByPlayer.has(k))teamsByPlayer.set(k,new Set());teamsByPlayer.get(k).add(r.team);}
  if([...teamsByPlayer.values()].some(s=>s.size>1))reasons.push('같은 선수가 양 팀 출석에 중복 등록됨');
  if(reasons.length){out.issues.push({date:first.date,id:[...ids].join(', '),team:first.home+' / '+first.away,reason:[...new Set(reasons)].join(' · '),blocked:true});continue;}
  out.allMatches.push(first);out.allAttendance.push(...pending.attendance);
  for(const id of ids)out.allAliases.set(id,first.id);for(const f of fields.slice(1))out.allRecords[f].push(...pending[f]);
  const reason=matchCompletionReason(first,today);
  if(reason){out.pending.push({date:first.date,id:first.id,team:first.home+' / '+first.away,reason});continue;}
  out.matches.push(first);for(const id of ids)out.aliases.set(id,first.id);for(const f of fields.slice(1))out[f].push(...pending[f]);
 }
 return verifiedRecordCache=out;
}
function verifiedKeeperEntries(includePending=false){
 const aliases=includePending?verifiedRecords().allAliases:verifiedRecords().aliases;
 const seen=new Set();return (DB.settings?.goalkeeperEntries||[]).map(r=>({...r,id:aliases.get(String(r.id))||''})).filter(r=>{if(!r.id)return false;const key=JSON.stringify([r.id,r.team,r.text]);if(seen.has(key))return false;seen.add(key);return true;});
}
const num = v => { const n = parseFloat(String(v??"").replace(/[^0-9.\-]/g,"")); return isNaN(n)?0:n; };
const pct = (a,b) => b? Math.round(a/b*1000)/10 : 0;
function compareNamesKo(a,b){
  const left=String(a??"").normalize("NFKC").trim(), right=String(b??"").normalize("NFKC").trim();
  return NAME_COLLATOR_KO.compare(left,right) || (left<right?-1:left>right?1:0);
}
function serialToDate(n){
  // Excel serial (1900 system, with the 1900 leap-year bug baked in)
  const ms = Math.round((n - 25569) * 86400000);
  const d = new Date(ms);
  if(isNaN(d.getTime())) return "";
  return d.toISOString().slice(0,10);
}
function normDate(s){
  if(s instanceof Date && !isNaN(s.getTime())){
    return s.getFullYear()+"-"+String(s.getMonth()+1).padStart(2,"0")+"-"+String(s.getDate()).padStart(2,"0");
  }
  s = String(s??"").trim();
  if(!s) return "";
  // Excel date-formatted cell exported as a serial number
  if(/^\d{4,5}(\.\d+)?$/.test(s)){
    const n=parseFloat(s);
    if(n>=20000 && n<=80000) return serialToDate(n);
  }
  // 2026-03-07T00:00:00 / 2026-03-07 00:00
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s]|$)/);
  if(m) return m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0");
  // 2026년3월7일 / 2026. 3. 7
  m = s.match(/(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/);
  if(m) return m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0");
  // 3/7/2026 또는 7-3-2026 (월/일/연)
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
  if(m) return m[3]+"-"+m[1].padStart(2,"0")+"-"+m[2].padStart(2,"0");
  // 그 외: Date 파서에 맡김 (예: "Mar 7, 2026")
  const d=new Date(s);
  if(!isNaN(d.getTime()) && /\d{4}/.test(s)){
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  }
  return s;
}
function isOwnGoalPlayer(name){
  const key=String(name??'').normalize('NFKC').toUpperCase().replace(/[\s._-]/g,'');
  return ['자책','자책골','OG','OWNGOAL','베네핏','베네핏골','BENEFIT','어드밴티지'].includes(key);
}
const xe = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function normalizeLeagueGroup(v){
  const raw=String(v||"").trim();
  if(!raw) return "";
  const n=raw.toLowerCase().replace(/[\s_.\-]/g,"");
  if(n==="a" || n==="1" || n.includes("a그룹") || n.includes("슈퍼리그") || n==="슈퍼" || n.includes("superleague") || n==="super") return "A";
  if(n==="b" || n==="2" || n.includes("b그룹") || n.includes("챌린지리그") || n==="챌린지" || n.includes("challengeleague") || n==="challenge") return "B";
  return "";
}
function legacyMatchTeamGroup(m,team){
  if(team===m.home)return normalizeLeagueGroup(m.homeGroup||(m.groups&&m.groups[team]));
  if(team===m.away)return normalizeLeagueGroup(m.awayGroup||(m.groups&&m.groups[team]));
  return normalizeLeagueGroup(m.groups&&m.groups[team]);
}
function matchTeamGroup(m,team){
  if(!m||!team)return '';
  const squad=squadAtMatch(m,team);
  return squad?normalizeLeagueGroup(squad.group):legacyMatchTeamGroup(m,team);
}
function matchSquadHalf(m){
  const squads=[m.home,m.away].filter(Boolean).map(t=>squadAtMatch(m,t));
  if(!squads.some(Boolean))return null; // old files without squad metadata remain readable
  const halves=squads.map(r=>normHalf(r?.half));
  return halves.length===2&&halves.every(Boolean)&&halves[0]===halves[1]?halves[0]:'';
}
function teamRecordTeamKey(value){return String(value||'').normalize('NFKC').replace(/\s/g,'').toUpperCase();}
const APP_TEAM_RECORD_FIELDS=['sot','keyPass','dribbleSuccess','defSuccess','saves'];
let liveCounterTeamPlayerRecords=[];
function teamRecordValuePresent(value){return (typeof value==='number'||typeof value==='string')&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number.isInteger(Number(value))&&Number(value)>=0;}
function matchCounterGoalkeeperSource(m,team,player){
  const designated=new Set();
  verifiedKeeperEntries().filter(k=>String(k.id)===String(m.id)&&k.team===team&&normDate(k.date)===normDate(m.date)&&String(k.no)===String(m.no)&&String(k.round)===String(m.round)).forEach(k=>{const parsed=parseKeeperCell(k.text);if(!parsed.issues.length)parsed.rows.forEach(p=>designated.add(normalizePlayerMatchKey(p.player)));});
  if(designated.size)return designated.has(normalizePlayerMatchKey(player))?'MATCH':'';
  const canonical=soccerBeeCanonicalPlayerMap()[normalizePlayerMatchKey(player)]||player;
  const pos=String(selectPlayerRoster(canonical,normDate(m.date).slice(0,4))?.pos||'').normalize('NFKC').trim().toUpperCase();
  return normalizeAbilityPosition(pos)==='GR'||pos==='골키퍼'||pos==='GOALKEEPER'?'ROSTER':'';
}
function matchCounterSaveAllowed(m,team,player){
 if(matchCounterGoalkeeperSource(m,team,player))return true;
 const key=normalizePlayerMatchKey(player),teamKey=teamRecordTeamKey(team);
 // Historical corrections require a trusted administrator-owned record, never a submitted baseValue.
 if(verifiedRecords().saves.some(r=>r.id===m.id&&teamRecordTeamKey(r.team)===teamKey&&normalizePlayerMatchKey(r.player)===key&&teamRecordValuePresent(r.saves)))return true;
 return (DB.settings?.appTeamPlayerRecords||[]).some(r=>r.fixtureKey===verifiedFixtureKey(m)&&teamRecordTeamKey(r.team)===teamKey&&normalizePlayerMatchKey(r.player)===key&&teamRecordValuePresent(r.values?.saves));
}
function appTeamRecordKey(m,team,player){return JSON.stringify([verifiedFixtureKey(m),teamRecordTeamKey(team),normalizePlayerMatchKey(player)]);}
function mergeAppTeamPlayerRecords(result){
  const stored=DB.settings?.appTeamPlayerRecords;
  if(!Array.isArray(stored)||!stored.length)return result;
  const matched=result.matched.slice(),issues=result.issues.slice(),fixtures=new Map(),canon=soccerBeeCanonicalPlayerMap(),groups=new Map();
  const appearance=(id,team,player)=>JSON.stringify([String(id),teamRecordTeamKey(team),normalizePlayerMatchKey(player)]);
  const attendees=new Set(verifiedRecords().attendance.map(r=>appearance(r.id,r.team,r.player)));
  const positions=new Map(matched.map((r,i)=>[appearance(r.id,r.team,r.player),i]));
  for(const m of verifiedRecords().matches){const key=verifiedFixtureKey(m);if(!fixtures.has(key))fixtures.set(key,[]);fixtures.get(key).push(m);}
  for(const row of stored){
    if(!row||typeof row!=='object')continue;
    const candidates=fixtures.get(row.fixtureKey)||[],m=candidates.length===1?candidates[0]:null;
    const player=canon[normalizePlayerMatchKey(row.player)],team=m&&[m.home,m.away].find(t=>teamRecordTeamKey(t)===teamRecordTeamKey(row.team));
    const fail=reason=>issues.push({...row,source:'APP',reason});
    if(!m||!team||!player||isOwnGoalPlayer(player)){fail('앱 기록의 경기·팀·선수 연결을 확인하세요');continue;}
    if(!attendees.has(appearance(m.id,team,player))||!playerEligibleOn(player,m.date)){fail('앱 기록의 출전 명단·참가 시작일을 확인하세요');continue;}
    const values={};let invalid=false;
    for(const key of APP_TEAM_RECORD_FIELDS){const v=row.values?.[key];if(v===undefined||v===null)continue;if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0){invalid=true;break;}values[key]=v;}
    if(invalid){fail('앱 카운트는 0 이상의 정수여야 합니다');continue;}
    const key=appTeamRecordKey(m,team,player);if(!groups.has(key))groups.set(key,{m,team,player,rows:[]});groups.get(key).rows.push({row,values});
  }
  for(const {m,team,player,rows} of groups.values()){
    const appValues={};let conflict=false;
    for(const key of APP_TEAM_RECORD_FIELDS){const values=rows.map(r=>r.values[key]).filter(v=>v!==undefined);if(new Set(values).size>1)conflict=true;else if(values.length)appValues[key]=values[0];}
    if(conflict){rows.forEach(({row})=>issues.push({...row,source:'APP',reason:'동일 경기·팀·선수의 앱 카운트 값이 충돌합니다'}));continue;}
    const index=positions.get(appearance(m.id,team,player))??-1;
    const current=index>=0?matched[index]:{date:normDate(m.date),comp:m.comp,half:matchHalfKey(m),round:m.round,no:m.no,inputTeam:team,team,player,id:m.id,attendanceConfirmed:true,sot:null,keyPass:null,defSuccess:null,saves:null};
    const row={...current,appFields:[]};
    for(const key of APP_TEAM_RECORD_FIELDS){
      if(teamRecordValuePresent(current[key]))continue;
      if(appValues[key]!==undefined){row[key]=appValues[key];row.appFields.push(key);}
    }
    if(!row.appFields.length)continue;
    if(index>=0)matched[index]=row;else matched.push(row);
  }
  return {...result,matched,issues};
}
function mergeLiveCounterTeamPlayerRecords(result){
  if(!Array.isArray(liveCounterTeamPlayerRecords)||!liveCounterTeamPlayerRecords.length)return result;
  const matched=result.matched.slice(),issues=result.issues.slice(),fixtures=new Map(),canon=soccerBeeCanonicalPlayerMap();
  const appearance=(id,team,player)=>JSON.stringify([String(id),teamRecordTeamKey(team),normalizePlayerMatchKey(player)]);
  const attendees=new Set(verifiedRecords().attendance.map(r=>appearance(r.id,r.team,r.player)));
  const saves=new Map(verifiedRecords().saves.filter(r=>teamRecordValuePresent(r.saves)).map(r=>[appearance(r.id,r.team,r.player),Number(r.saves)]));
  const positions=new Map(matched.map((r,i)=>[appearance(r.id,r.team,r.player),i])),seen=new Set();
  for(const m of verifiedRecords().matches){const key=verifiedFixtureKey(m);if(!fixtures.has(key))fixtures.set(key,[]);fixtures.get(key).push(m);}
  const repeated=new Set(),keys=new Set();for(const r of liveCounterTeamPlayerRecords||[]){if(!r)continue;const key=JSON.stringify([r.fixtureKey,teamRecordTeamKey(r.team),normalizePlayerMatchKey(r.player)]);if(keys.has(key))repeated.add(key);keys.add(key);}
  for(const raw of liveCounterTeamPlayerRecords){
    if(!raw||typeof raw!=='object')continue;
    const key=JSON.stringify([raw.fixtureKey,teamRecordTeamKey(raw.team),normalizePlayerMatchKey(raw.player)]),candidates=fixtures.get(raw.fixtureKey)||[],m=candidates.length===1?candidates[0]:null;
    const player=canon[normalizePlayerMatchKey(raw.player)],teams=m?[m.home,m.away].filter(t=>teamRecordTeamKey(t)===teamRecordTeamKey(raw.team)):[],team=teams.length===1?teams[0]:'';
    const fail=reason=>issues.push({...raw,source:'COUNTER',reason});
    if(repeated.has(key)){if(!seen.has(key))fail('공유 카운트 중복을 확인하세요');seen.add(key);continue;}
    if(!m||!team||!player||isOwnGoalPlayer(player)||!attendees.has(appearance(m.id,team,player))||!playerEligibleOn(player,m.date)){fail('공유 카운트의 경기·출전 명단을 확인하세요');continue;}
    const appearanceKey=appearance(m.id,team,player),index=positions.get(appearanceKey)??-1;
    const current=index>=0?matched[index]:{date:normDate(m.date),comp:m.comp,half:matchHalfKey(m),round:m.round,no:m.no,inputTeam:team,team,player,id:m.id,attendanceConfirmed:true,sot:null,keyPass:null,defSuccess:null,saves:null};
    const sharedValues=Object.fromEntries(APP_TEAM_RECORD_FIELDS.map(k=>[k,teamRecordValuePresent(current[k])?Number(current[k]):null])),row={...current,sharedValues,counterFields:[]};
    sharedValues.saves??=saves.get(appearanceKey)??null;
    for(const k of APP_TEAM_RECORD_FIELDS){
      if(!Object.prototype.hasOwnProperty.call(raw.values||{},k))continue;
      const value=raw.values[k],base=raw.baseValues?.[k];
      if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>10000){fail('공유 카운트 값을 확인하세요');continue;}
      if(k==='saves'&&!matchCounterSaveAllowed(m,team,player)){fail('새 선방은 경기별 지정 또는 명단 골키퍼만 입력할 수 있습니다');continue;}
      row[k]=value;row.counterFields.push(k);
    }
    if(!row.counterFields.length)continue;
    if(index>=0)matched[index]=row;else{positions.set(appearanceKey,matched.length);matched.push(row);}
  }
  return {...result,matched,issues};
}
let teamPlayerRecordCache=null;
function teamPlayerRecordLinks(){
  const refs=[verifiedRecords(),DB.roster,DB.settings?.teamSquads,DB.settings?.goalkeeperEntries,DB.settings?.appTeamPlayerRecords,liveCounterTeamPlayerRecords];
  if(teamPlayerRecordCache&&refs.every((x,i)=>teamPlayerRecordCache.refs[i]===x))return teamPlayerRecordCache;
  const previousAppRecords=mergeAppTeamPlayerRecords({refs,matched:[],issues:[]});
  return teamPlayerRecordCache=mergeLiveCounterTeamPlayerRecords(previousAppRecords);
}
function playerSaveRows(){
  const saveKey=r=>JSON.stringify([String(r.id),r.team,normalizePlayerMatchKey(r.player)]),extra=teamPlayerRecordLinks().matched.filter(r=>r.saves!==null&&r.saves!==undefined),keys=new Set(extra.map(saveKey));
  return (verifiedRecords().saves||[]).filter(r=>!keys.has(saveKey(r))).concat(extra.map(r=>({id:r.id,team:r.team,player:r.player,saves:r.saves,source:'TEAM_RECORD'})));
}
function parseKeeperCell(text){
  const rows=[],issues=[];
  String(text||'').normalize('NFKC').split(/[,;\n]+/).map(s=>s.trim()).filter(Boolean).forEach(token=>{
    const m=token.match(/^(.+?)\s*[-:：]?\s*(\d+)\s*(?:골)?\s*\(\s*(\d+(?:\.\d+)?(?::\d{1,2})?)\s*(?:분)?\s*\)$/);
    if(!m){issues.push('입력 형식 확인: '+token);return;}
    const player=m[1].trim().replace(/[-:：]\s*$/,''),parts=m[3].split(':'),minutes=parts.length===2?Number(parts[0])+Number(parts[1])/60:Number(parts[0]);
    if(!player||!Number.isFinite(minutes)||minutes<=0||(parts.length===2&&Number(parts[1])>=60)){issues.push('선수명·수행시간 확인: '+token);return;}
    const existing=rows.find(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(player));
    if(existing){existing.ga+=Number(m[2]);existing.minutes+=minutes;}else rows.push({player,ga:Number(m[2]),minutes});
  });
  return {rows,issues};
}
function goalkeeperRecordData(list=verifiedRecords().matches){
  const byId=new Map(list.map(m=>[String(m.id),m])),canonical=soccerBeeCanonicalPlayerMap(),rows=[],issues=[];
  const seen=new Map(),cellTexts=new Map();
  for(const cell of verifiedKeeperEntries()){const key=String(cell.id)+'|'+cell.team;if(!cellTexts.has(key))cellTexts.set(key,new Set());cellTexts.get(key).add(String(cell.text||'').trim());}
  for(const cell of verifiedKeeperEntries()){
    const m=byId.get(String(cell.id));if(!m)continue;
    const fail=reason=>issues.push({...cell,reason});
    if(normDate(m.date)!==cell.date||String(m.no)!==String(cell.no)||String(m.round)!==String(cell.round)||![m.home,m.away].includes(cell.team)){fail('경기 연결을 확인하세요. 통합 엑셀을 다시 업로드하세요.');continue;}
    const key=String(m.id)+'|'+cell.team;
    if(cellTexts.get(key)?.size>1){fail('동일 경기·팀의 키퍼실점 값이 충돌하여 분석에서 제외합니다');continue;}
    if(seen.has(key)){if(seen.get(key)!==cell.text)fail('동일 경기·팀의 키퍼실점 입력이 중복됩니다');continue;}seen.set(key,cell.text);
    const parsed=parseKeeperCell(cell.text);parsed.issues.forEach(fail);
    // A malformed cell is retained for correction; partial values never enter analysis.
    if(parsed.issues.length)continue;
    const valid=[];
    for(const item of parsed.rows){
      const player=canonical[normalizePlayerMatchKey(item.player)];
      if(!player||!verifiedRecords().attendance.some(a=>String(a.id)===String(m.id)&&a.team===cell.team&&normalizePlayerMatchKey(a.player)===normalizePlayerMatchKey(player))){fail(item.player+': 해당 팀 출전 명단에 없습니다');continue;}
      if(!playerEligibleOn(player,m.date)){fail(player+': 참가 시작일 이전 기록');continue;}
      valid.push({...item,player,id:m.id,team:cell.team,date:m.date,no:m.no,round:m.round,warning:''});
    }
    const conceded=cell.team===m.home?num(m.as):num(m.hs),entered=valid.reduce((sum,r)=>sum+r.ga,0);
    if(entered!==conceded){const reason='팀 실점 '+conceded+'골 / 입력 키퍼실점 '+entered+'골 · 배정 확인';fail(reason);valid.forEach(r=>r.warning=reason);}
    rows.push(...valid);
  }
  return {rows,issues};
}
function teamRecordGrowth(value,key){const c=abilityConfig().teamRecords[key];return Math.min(Math.max(0,num(c.cap)),Math.max(0,num(value))*Math.max(0,num(c.rate)));}
function matchCompetition(m){
  if(!isLeagueFamilyComp(m?.comp))return m?.comp||'정규리그';
  const a=matchTeamGroup(m,m.home),b=matchTeamGroup(m,m.away);
  return a&&b?(a!==b?'인터리그':a==='A'?'슈퍼리그':'챌린지리그'):(m.comp||'정규리그');
}
function normHalf(v){
  const t=String(v||"").trim().toLowerCase();
  if(!t) return "";
  if(/^(h1|1|1h)$/.test(t) || /\uc0c1\ubc18|\uc804\ubc18/.test(t)) return "H1";
  if(/^(h2|2|2h)$/.test(t) || /\ud558\ubc18|\ud6c4\ubc18/.test(t)) return "H2";
  return "";
}
function dateAddDays(dateStr,days){
  const d=new Date(String(dateStr||"")+"T00:00:00Z");
  if(isNaN(d.getTime())) return dateStr||"";
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function splitRangeIntoCount(start,end,count){
  count=Math.max(1,Math.min(4,parseInt(count,10)||1));
  const a=new Date(String(start||"")+"T00:00:00Z"), b=new Date(String(end||"")+"T00:00:00Z");
  if(isNaN(a.getTime())||isNaN(b.getTime())||b<a) return Array.from({length:count},()=>({s:start,e:end,complete:false,mode:'REP'}));
  const total=Math.floor((b-a)/86400000)+1;
  return Array.from({length:count},(_,i)=>{
    const so=Math.floor(total*i/count), next=Math.floor(total*(i+1)/count);
    return {s:dateAddDays(start,so),e:dateAddDays(start,Math.max(so,next-1)),complete:false,mode:'REP'};
  });
}
function seasonCfg(y){
  DB.settings = DB.settings || {seasons:{}};
  DB.settings.seasons = DB.settings.seasons || {};
  const d=DB.settings.seasons[y]||{};
  const h1s=d.h1s||y+"-01-01", h1e=d.h1e||y+"-06-30", h2s=d.h2s||y+"-07-01", h2e=d.h2e||y+"-12-31";

  /* 대표승점은 시즌을 상반기/하반기로 분리하고 각 반기마다 구간 수와 날짜를 따로 관리한다. */
  const stored=d.repSegments||{};
  const oldWhole=Array.isArray(d.repList)?d.repList.slice():[];
  const normalizeList=(arr)=>Array.isArray(arr)?arr.map(x=>({s:normDate(x&&x.s),e:normDate(x&&x.e),complete:x&&x.complete===true,mode:String(x&&x.mode||'REP').toUpperCase()==='IND'?'IND':'REP',finalPoints:(x&&x.finalPoints&&typeof x.finalPoints==='object')?Object.assign({},x.finalPoints):null,finalStandings:(x&&x.finalStandings&&typeof x.finalStandings==='object')?JSON.parse(JSON.stringify(x.finalStandings)):null,finalGames:Number(x&&x.finalGames||0),finalizedAt:String(x&&x.finalizedAt||'')})).filter(x=>x.s&&x.e):[];
  let rawH1=normalizeList(stored.H1), rawH2=normalizeList(stored.H2);

  /* 직전 버전의 연간 repList가 있으면 날짜 위치를 기준으로 상·하반기에 안전하게 이관한다. */
  if(!rawH1.length && !rawH2.length && oldWhole.length){
    normalizeList(oldWhole).forEach(x=>{
      if(x.e<=h1e) rawH1.push(x);
      else if(x.s>=h2s) rawH2.push(x);
      else {
        if(x.s<=h1e) rawH1.push({s:x.s,e:h1e,complete:false,mode:x.mode||'REP'});
        if(x.e>=h2s) rawH2.push({s:h2s,e:x.e,complete:false,mode:x.mode||'REP'});
      }
    });
  }

  const storedCounts=d.repCounts||{};
  const makeHalf=(half,raw,start,end)=>{
    const explicit=parseInt(storedCounts[half],10);
    const count=Math.max(1,Math.min(4,explicit||raw.length||3));
    const defaults=splitRangeIntoCount(start,end,count);

    /* 읽기 단계에서는 한 구간의 오류 때문에 다른 정상 구간을 자동분할로 덮어쓰지 않는다.
       사용자가 저장한 각 구간의 날짜/방식/완료 상태를 가능한 그대로 유지하고,
       누락되었거나 반기 범위를 완전히 벗어난 구간만 기본값으로 보완한다. */
    const list=Array.from({length:count},(_,i)=>{
      const x=(raw.slice(0,4)[i]||{}), xs=normDate(x.s), xe=normDate(x.e);
      const valid=!!xs&&!!xe&&xs<=xe&&xs>=start&&xe<=end;
      const base=valid?x:defaults[i];
      return {
        s:normDate(base.s)||defaults[i].s,
        e:normDate(base.e)||defaults[i].e,
        complete:valid && x.complete===true,
        mode:String(x.mode||base.mode||'REP').toUpperCase()==='IND'?'IND':'REP',
        finalPoints:valid && x.finalPoints&&typeof x.finalPoints==='object'?Object.assign({},x.finalPoints):null,
        finalStandings:valid && x.finalStandings&&typeof x.finalStandings==='object'?JSON.parse(JSON.stringify(x.finalStandings)):null,
        finalGames:valid?Number(x.finalGames||0):0,
        finalizedAt:valid?String(x.finalizedAt||''):''
      };
    });
    return {count,list};
  };
  const H1=makeHalf("H1",rawH1,h1s,h1e), H2=makeHalf("H2",rawH2,h2s,h2e);
  /* 구간완료/개별승점 설정 자체를 운영 확정 신호로 취급한다.
     과거 버전에서 repEnabled=false가 남아 있어도 관리자가 이미 구간완료를 했는데
     팀순위가 0점으로 보이는 문제를 방지한다. 현재 저장 화면도 활성 구간이 있으면
     repEnabled를 자동으로 켜므로 이 값은 다음 저장 때 정상 상태로 영구 저장된다. */
  const allConfigured=H1.list.concat(H2.list);
  const hasActiveConfiguredSegment=allConfigured.some(x=>x && (x.complete===true || String(x.mode||'REP').toUpperCase()==='IND'));
  const repEnabled=d.repEnabled===true || hasActiveConfiguredSegment;
  return {h1s,h1e,h2s,h2e,repEnabled,repCounts:{H1:H1.count,H2:H2.count},repSegments:{H1:H1.list,H2:H2.list},repCount:H1.count+H2.count,repList:H1.list.concat(H2.list)};
}
function inSeason(m){
  if(seasonYear==="ALL") return true;
  const d=String(m.date||"");
  if(d.slice(0,4)!==seasonYear) return false;
  if(half==="ALL") return true;
  const hv=matchHalfKey(m);
  if(hv) return hv===half;
  const c=seasonCfg(seasonYear);
  if(half==="H1") return d>=c.h1s && d<=c.h1e;
  return d>=c.h2s && d<=c.h2e;
}
function matches(){ return verifiedRecords().matches.filter(m=> (comp==="ALL" || matchCompetition(m)===comp) && inSeason(m) ); }
function result(hs,as_){ return hs>as_?"W":hs<as_?"L":"D"; }
function forfeitTeamNames(m){
  const a=[];
  if(Array.isArray(m&&m.forfeitTeams)) m.forfeitTeams.forEach(t=>{ if(t&&!a.includes(t)) a.push(t); });
  if(m&&m.forfeitTeam&&!a.includes(m.forfeitTeam)) a.push(m.forfeitTeam);
  return a;
}
function matchResult(m,team){
  if(!m || (team!==m.home && team!==m.away)||matchCompletionReason(m)) return null;
  const ff=forfeitTeamNames(m).filter(t=>t===m.home||t===m.away);
  if(ff.length===1) return ff[0]===team?"L":"W";
  return team===m.home?result(num(m.hs),num(m.as)):result(num(m.as),num(m.hs));
}
function squadRows(){return Array.isArray(DB.settings?.teamSquads)?DB.settings.teamSquads:[];}
let squadLookupCache={source:null,length:0,scopes:new Map(),teams:new Map(),players:new Map()};
function squadCache(){
  const source=DB.settings?.teamSquads;
  if(squadLookupCache.source!==source||squadLookupCache.length!==(source?.length||0))squadLookupCache={source,length:source?.length||0,scopes:new Map(),teams:new Map(),players:new Map()};
  return squadLookupCache;
}
function squadQueryContext(info={}){
  const date=normDate(info.asOf)||normDate(info.date)||normDate(info.end)||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
  return {date,comp:info.comp||((typeof comp!=='undefined'&&comp!=='ALL')?comp:'정규리그')};
}
function squadScope(m){
  const cache=squadCache(),context=squadQueryContext(m),key=JSON.stringify([context.date,context.comp]);
  if(cache.scopes.has(key))return cache.scopes.get(key);
  const all=squadRows().filter(r=>r.date&&r.date<=context.date);
  const competition=context.comp==='ALL'?'정규리그':context.comp;
  const family=all.filter(r=>isLeagueFamilyComp(r.comp));
  const exact=all.filter(r=>compCompact(r.comp)===compCompact(competition)),exactTeams=new Set(exact.map(r=>r.team));
  const scope=isLeagueFamilyComp(competition)?family:exact.concat(family.filter(r=>!exactTeams.has(r.team)));
  cache.scopes.set(key,scope);return scope;
}
function squadAtMatch(m,team){
  const context=squadQueryContext(m),cache=squadCache(),key=JSON.stringify([context.date,context.comp,team]);
  if(!cache.teams.has(key))cache.teams.set(key,squadScope(context).filter(r=>r.team===team).sort((a,b)=>b.date.localeCompare(a.date))[0]||null);
  return cache.teams.get(key);
}
function squadSnapshot(info={}){
  const context=squadQueryContext(info),teams=[...new Set(squadScope(context).map(r=>r.team))];
  return teams.map(team=>squadAtMatch(context,team)).filter(Boolean);
}
function squadPlayerTeams(m,player){
  const context=squadQueryContext(m),cache=squadCache(),key=normalizePlayerMatchKey(player),id=JSON.stringify([context.date,context.comp,key]);
  if(cache.players.has(id))return cache.players.get(id);
  const result=squadSnapshot(context).filter(r=>(r.members||[]).some(x=>normalizePlayerMatchKey(x.player)===key)).map(r=>r.team).sort(compareNamesKo);
  cache.players.set(id,result);return result;
}
let participationStartCache={source:null,length:0,dates:new Map()};
function playerParticipationStart(player){
  const rows=DB.roster||[];
  if(participationStartCache.source!==rows||participationStartCache.length!==rows.length){
    const dates=new Map();rows.forEach(r=>{const key=normalizePlayerMatchKey(r.player),date=normDate(r.startDate);if(r.source!=='MATCH_ONLY'&&date&&(!dates.has(key)||date<dates.get(key)))dates.set(key,date);});
    participationStartCache={source:rows,length:rows.length,dates};
  }
  return participationStartCache.dates.get(normalizePlayerMatchKey(player))||'';
}
function playerEligibleOn(player,date){const start=playerParticipationStart(player);return !start||normDate(date)>=start;}
let renderCalculationCache=null;
function draftRosterRows(year){
  const target=String(year||'').match(/20\d{2}/)?.[0]||'';
  return (DB.roster||[]).filter(r=>{
    const source=String(r.source||'').toUpperCase(), name=String(r.player||'').trim();
    const rowYear=String(r.year||'').match(/20\d{2}/)?.[0]||'';
    // Untagged rosters from older JSON exports remain compatible; match-only rows never qualify.
    return name && !isOwnGoalPlayer(name) && (!source || source==='EXCEL_DRAFT') && (!target || !rowYear || rowYear===target);
  });
}
function selectPlayerRoster(player,year){
  const name=String(player||'').trim(),y=String(year||'').trim();
  const rows=DB.roster.filter(r=>String(r.player||'').trim()===name);
  if(!rows.length)return null;
  const richness=r=>[r.engName,r.photo,r.pos,r.memo,r.team,r.no].filter(v=>String(v??'').trim()).length;
  const exact=rows.filter(r=>y&&String(r.year||'').trim()===y).sort((a,b)=>richness(b)-richness(a));
  const draft=rows.find(r=>!String(r.year||'').trim()&&r.source!=='MATCH_ONLY');
  const latest=rows.slice().sort((a,b)=>String(b.year||'').localeCompare(String(a.year||''),undefined,{numeric:true})||richness(b)-richness(a))[0];
  const selected=(exact[0]?.source!=='MATCH_ONLY'&&exact[0])||draft||exact[0]||latest;
  const photo=selected.photo||rows.find(r=>String(r.photo||'').trim())?.photo||'';
  const photoCutout=selected.photoCutout||rows.find(r=>String(r.photoCutout||'').trim())?.photoCutout||'';
  const uploaded=uploadedPlayerPhoto(name);
  return {...selected,photo:uploaded||photo,photoCutout:uploaded||photoCutout,photoUploaded:!!uploaded};
}
function normalizeAbilityPosition(value){
  const raw=String(value||'').normalize('NFKC').trim().toUpperCase();
  if(!raw)return '';
  const aliases={PV:['PV','PIVO','피보'],AL:['AL','ALA','아라'],FS:['FS','FIXO','FIX','픽소'],GR:['GR','GK','GOLEIRO','골레이로']};
  const tokens=raw.split(/[\/,·|\s]+/).filter(Boolean);
  for(const [code,list] of Object.entries(aliases)){
    if(list.some(x=>raw===String(x).toUpperCase() || tokens.includes(String(x).toUpperCase())))return code;
  }
  return '';
}
function playerAbilityRoster(player,year){return selectPlayerRoster(player,year);}
function playerOvrProfile(player,year,cfg){
  cfg=cfg||abilityConfig();
  const roster=playerAbilityRoster(player,year), rawPos=roster?String(roster.pos||'').trim():'', pos=normalizeAbilityPosition(rawPos);
  const map=cfg.positionOvrWeights||{}, weights=(pos&&map[pos])?map[pos]:(cfg.ovrWeights||{});
  return {position:pos,rawPosition:rawPos,weights,source:pos?'POSITION':'FALLBACK'};
}
const ABILITY_DEFAULTS={
  "version": 361,
  "unassessed": {
    "pac": 68,
    "dri": 68,
    "def": 68,
    "phy": 68
  },
  "initialSkills": {
    "careerStartYear": 2026,
    "reliabilityRounds": 5,
    "scoreMin": 60,
    "scoreMid": 70,
    "scoreMax": 86,
    "fallbackSho": 60,
    "fallbackPas": 60,
    "fixedStart": true
  },
  "skillBase": {
    "sho": 60,
    "pas": 60
  },
  "maxRounds": 0,
  "scoreMin": 0,
  "scoreMax": 99,
  "attendance": {
    "pac": 0,
    "sho": 0,
    "pas": 0.08,
    "dri": 0.1,
    "def": 0.04,
    "phy": 0.12
  },
  "teamRecords": {
    "sot": {
      "rate": 0.045,
      "cap": 0.18
    },
    "keyPass": {
      "rate": 0.06,
      "cap": 0.24
    },
    "defSuccess": {
      "rate": 0.045,
      "cap": 0.27
    }
  },
  "goalPerGoal": 0.225,
  "goalSteps": [
    {
      "min": 1,
      "value": 0.2
    },
    {
      "min": 2,
      "value": 0.35
    },
    {
      "min": 3,
      "value": 0.5
    },
    {
      "min": 4,
      "value": 0.65
    },
    {
      "min": 5,
      "value": 0.8
    }
  ],
  "assistSteps": [
    {
      "min": 1,
      "value": 0.3
    },
    {
      "min": 2,
      "value": 0.525
    },
    {
      "min": 3,
      "value": 0.75
    },
    {
      "min": 4,
      "value": 0.975
    },
    {
      "min": 5,
      "value": 1.2
    }
  ],
  "saveSteps": [
    {
      "min": 5,
      "value": 0.1875
    },
    {
      "min": 10,
      "value": 0.375
    },
    {
      "min": 15,
      "value": 0.5625
    },
    {
      "min": 20,
      "value": 0.75
    },
    {
      "min": 25,
      "value": 0.9375
    }
  ],
  "foulPenaltySteps": [
    {
      "min": 1,
      "value": 0
    },
    {
      "min": 2,
      "value": 0
    },
    {
      "min": 3,
      "value": 0
    },
    {
      "min": 4,
      "value": 0
    }
  ],
  "mom": {
    "firstSeasonBonus": {
      "pac": 0,
      "sho": 0.135,
      "pas": 0.135,
      "dri": 0.135,
      "def": 0.135,
      "phy": 0.135
    }
  },
  "pointMultipliers": [
    {
      "min": 0,
      "value": 1
    },
    {
      "min": 4,
      "value": 1.03
    },
    {
      "min": 7,
      "value": 1.06
    },
    {
      "min": 10,
      "value": 1.08
    },
    {
      "min": 12,
      "value": 1.1
    }
  ],
  "growthRates": [
    {
      "min": 95,
      "value": 0.25
    },
    {
      "min": 90,
      "value": 0.5
    },
    {
      "min": 85,
      "value": 0.8
    },
    {
      "min": 80,
      "value": 1
    },
    {
      "min": 70,
      "value": 1.2
    },
    {
      "min": 60,
      "value": 1.3
    },
    {
      "min": 0,
      "value": 1.35
    }
  ],
  "caps": {
    "pac": 5,
    "sho": 8,
    "pas": 8,
    "dri": 6,
    "def": 6,
    "phy": 6
  },
  "ovrWeights": {
    "pac": 1,
    "sho": 1,
    "pas": 1,
    "dri": 1,
    "def": 1,
    "phy": 1
  },
  "positionOvrWeights": {
    "PV": {
      "pac": 0.1,
      "sho": 0.25,
      "pas": 0.1,
      "dri": 0.2,
      "def": 0.1,
      "phy": 0.25
    },
    "AL": {
      "pac": 0.25,
      "sho": 0.2,
      "pas": 0.15,
      "dri": 0.25,
      "def": 0.1,
      "phy": 0.05
    },
    "FS": {
      "pac": 0.1,
      "sho": 0.05,
      "pas": 0.15,
      "dri": 0.1,
      "def": 0.35,
      "phy": 0.25
    },
    "GR": {
      "pac": 0.05,
      "sho": 0.05,
      "pas": 0.25,
      "dri": 0.05,
      "def": 0.45,
      "phy": 0.15
    }
  },
  "absence": {
    "pac": 0,
    "sho": 0,
    "pas": 0,
    "dri": 0,
    "def": 0,
    "phy": 0
  },
  "slump": {
    "enabled": false,
    "startDate": "2026-10-20",
    "recentGames": 10,
    "baselineGames": 20,
    "minimumBaselineGames": 10,
    "formTrigger": -2,
    "performanceTrigger": 75,
    "persistenceRounds": 4,
    "interval": 4,
    "recoveryPerformance": 85,
    "recoveryRounds": 3,
    "slumpDrop": 0.2,
    "severeDrop": 0.35,
    "criticalDrop": 0.5,
    "seasonCap": 1.5,
    "storyEnabled": false,
    "recoveryStartDate": "2026-10-27",
    "recoveryPercent": 25,
    "severePerformance": 70,
    "criticalPerformance": 60
  },
  "longForm": {
    "enabled": false,
    "window": 10,
    "interval": 4,
    "warningThreshold": -1.5,
    "slumpThreshold": -2.5,
    "severeThreshold": -3.5,
    "extremeThreshold": -4.5,
    "slumpDrop": 0.2,
    "severeDrop": 0.35,
    "extremeDrop": 0.5,
    "seasonCap": 1.5,
    "absenceFactor": 0.25,
    "axisCap": 0.75,
    "recoveryLevel": -1
  },
  "form": {
    "enabled": true,
    "window": 5,
    "recency": [
      0.35,
      0.25,
      0.2,
      0.12,
      0.08
    ],
    "attendance": {
      "0": 0,
      "1": 0,
      "2": 0,
      "3": 0,
      "4": 0,
      "5": 0
    },
    "consecutiveAbsence": {
      "2": 0,
      "3": 0,
      "4": 0
    },
    "events": {
      "goal": 0.55,
      "assist": 0.45,
      "savePer5": 0.25,
      "saveMax": 0.75,
      "mom": 0.9,
      "foul": 0,
      "win": 0.2,
      "draw": 0,
      "loss": -0.15,
      "roundMax": 2.5,
      "roundMin": -1.5
    },
    "ovrModifier": {
      "0": 0,
      "1": 0.8,
      "2": 1.6,
      "3": 2.4000000000000004,
      "4": 3.2,
      "5": 4,
      "-5": -4,
      "-4": -3.2,
      "-3": -2.4000000000000004,
      "-2": -1.6,
      "-1": -0.8
    },
    "growthMultiplier": {
      "0": 1,
      "1": 1.02,
      "2": 1.04,
      "3": 1.06,
      "4": 1.08,
      "5": 1.1,
      "-5": 0.9,
      "-4": 0.92,
      "-3": 0.94,
      "-2": 0.96,
      "-1": 0.98
    }
  },
  "soccerbee": {
    "sprintVersion": 1,
    "scorePoints": [
      0,
      25,
      50,
      75,
      100
    ],
    "abilityMin": 68,
    "abilityMax": 87,
    "retestMultiplier": 0.5,
    "criteria": {
      "spm": [
        0,
        0.1,
        0.2,
        0.4,
        0.6
      ],
      "sprintPer10": [
        0,
        1,
        2,
        4,
        6
      ],
      "sprintMetersPer10": [
        0,
        10,
        25,
        50,
        90
      ],
      "maxSpeed": [
        16.1,
        18.125,
        22.2,
        22.6,
        24.7
      ],
      "hpm": [
        0,
        0.025,
        0.15,
        0.275,
        0.3
      ],
      "hsrRatio": [
        0,
        0.3,
        1.95,
        3.075,
        3.6
      ],
      "hapm": [
        0.2,
        0.325,
        0.5,
        0.75,
        0.8
      ],
      "apm": [
        1.1,
        1.225,
        1.6,
        1.975,
        2.5
      ],
      "accel": [
        7,
        8.25,
        10,
        12.5,
        15
      ],
      "activityRange": [
        31.9,
        44.55,
        50.95,
        64.25,
        69.4
      ],
      "avgSpeed": [
        2.9,
        4.125,
        4.4,
        4.675,
        4.8
      ],
      "action": [
        16,
        17.5,
        19,
        25.75,
        37
      ],
      "highAccel": [
        1,
        3,
        3.5,
        4,
        6
      ],
      "decel": [
        8,
        9,
        9.5,
        13.75,
        22
      ],
      "highDecel": [
        0,
        2.25,
        3.5,
        4.75,
        5
      ],
      "dpm": [
        49.1,
        68.925,
        73.25,
        78.475,
        80.9
      ],
      "energy": [
        6,
        6.1,
        6.15,
        6.275,
        6.6
      ]
    },
    "weights": {
      "pac": {
        "maxSpeed": 0.24,
        "hpm": 0.16,
        "hsrRatio": 0.12,
        "hapm": 0.2,
        "highAccel": 0.08,
        "spm": 0.1,
        "sprintPer10": 0.05,
        "sprintMetersPer10": 0.05
      },
      "dri": {
        "apm": 0.3325,
        "hapm": 0.2375,
        "accel": 0.19,
        "activityRange": 0.095,
        "action": 0.095,
        "spm": 0.05
      },
      "def": {
        "decel": 0.3,
        "highDecel": 0.3,
        "hapm": 0.2,
        "dpm": 0.2
      },
      "phy": {
        "dpm": 0.2975 / 0.83,
        "hapm": 0.17 / 0.83,
        "activityRange": 0.1275 / 0.83,
        "avgSpeed": 0.085 / 0.83,
        "spm": 0.05 / 0.83,
        "sprintPer10": 0.05 / 0.83,
        "sprintMetersPer10": 0.05 / 0.83
      }
    }
  },
  "growthPolicy": {
    "attendanceAxisCap": 1,
    "minimumMatches": 8,
    "baselineGames": 20,
    "minimumBaseline": 3,
    "coverage": 0.8,
    "roleCoverage": 0.6,
    "smoothingMatches": 4,
    "minimumKeeperShots": 20,
    "formLimit": 4,
    "fullFormChange": 0.5,
    "formMom": 0.25,
    "sustainedDays": 6,
    "sustainedInterval": 4,
    "sustainedTrigger": -2,
    "sustainedAxisDrop": 0.15,
    "sustainedSeasonCap": 1
  }
};
function deepClone(v){return JSON.parse(JSON.stringify(v));}
function deepMergeAbility(base,custom){
  if(Array.isArray(base)) return Array.isArray(custom)?custom.map(x=>typeof x==='object'?Object.assign({},x):x):deepClone(base);
  if(base&&typeof base==='object'){
    const out={}; Object.keys(base).forEach(k=>out[k]=deepMergeAbility(base[k],custom&&custom[k]));
    if(custom&&typeof custom==='object') Object.keys(custom).forEach(k=>{if(!(k in out))out[k]=deepClone(custom[k]);});
    return out;
  }
  return custom===undefined?base:custom;
}
function mergeAbilityConfig(custom){
  const config=deepMergeAbility(ABILITY_DEFAULTS,custom||{});
  // An explicit PHY plan is complete: adding missing defaults would change its proportions.
  const phy=custom?.soccerbee?.weights?.phy;
  if(phy&&typeof phy==='object'&&!Array.isArray(phy))config.soccerbee.weights.phy={...phy};
  return config;
}
function excludeSoccerBeeEnergy(config,repairInvalid=true){
  const sb=config.soccerbee,originalPhy=sb.weights.phy;
  const valid=Object.entries(originalPhy||{}).filter(([key,value])=>key!=='energy'&&Number.isFinite(Number(value))&&Number(value)>=0);
  const total=valid.reduce((sum,[,value])=>sum+Number(value),0);
  const usable=Number.isFinite(total)&&total>0;
  if((Object.hasOwn(originalPhy||{},'energy')||!usable)&&!sb.phyWeightsBeforeEnergyExclusion){
    sb.phyWeightsBeforeEnergyExclusion=deepClone(originalPhy||{});
  }
  for(const axis of ['pac','dri','def'])delete sb.weights[axis]?.energy;
  if(!usable&&repairInvalid){
    sb.weights.phy={...ABILITY_DEFAULTS.soccerbee.weights.phy};
    sb.phyWeightsRecovered=true;
  } else {
    const divisor=usable&&Math.abs(total-1)>1e-12?total:1;
    sb.weights.phy=Object.fromEntries(valid.map(([key,value])=>[key,Number(value)/divisor]));
  }
  return config;
}
const ABILITY_REBALANCE_PRESET=Object.freeze({
 mode:'fromDate',conversionFrom:'2027-01-01',driMax:78,defMax:78,
 dribble:Object.freeze({enabled:true,perSuccess:.06,dayCap:.24,yearCap:3,effectiveFrom:'2027-01-01'}),
 defense:Object.freeze({rate:.075,dayCap:.45,effectiveFrom:'2027-01-01',saveMultiplier:1.2})
});
const ABILITY_DRI_DEF_2026=Object.freeze({
 mode:'fromDate',conversionFrom:'2026-01-01',driMax:78,defMax:78,
 dribble:Object.freeze({enabled:true,perSuccess:.06,dayCap:.24,yearCap:3,effectiveFrom:'2026-01-01'})
});
let abilityRebalanceTrial=null;
function validateAbilityRebalanceTrial(plan){
 const validDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>='2027-01-01'&&
  Number.isFinite(Date.parse(date))&&new Date(Date.parse(date)).toISOString().slice(0,10)===date;
 if(!plan||!['full','fromDate'].includes(plan.mode)||!validDate(plan.conversionFrom)||!validDate(plan.defense?.effectiveFrom))return '적용 방식과 2027년 이후의 시행일을 확인해 주세요.';
 if([plan.driMax,plan.defMax].some(value=>!Number.isFinite(value)||value<=68||value>87))return 'DRI·DEF의 측정 상한은 68 초과 87 이하여야 합니다.';
 if(!plan.dribble||plan.dribble.enabled!==true)return '드리블 시험 요율을 확인해 주세요.';
 const dribbleError=validateDribbleGrowthConfig(plan.dribble);
 if(dribbleError)return dribbleError;
 if([plan.defense.rate,plan.defense.dayCap,plan.defense.saveMultiplier].some(value=>!Number.isFinite(value)||value<0))return '수비성공 요율·상한과 선방 배율은 0 이상의 숫자여야 합니다.';
 return '';
}
function soccerBeeRebalanceRange(axis,date,model){
 if(axis!=='dri'&&axis!=='def')return undefined;
 const trial=abilityRebalanceTrial?.conversion;
 const live=model!=='v1'&&abilityConfig().soccerbee.policy2026?ABILITY_DRI_DEF_2026:null;
 const applies=plan=>plan&&(plan.mode==='full'||(date&&date>=plan.conversionFrom));
 const plan=applies(trial)?trial:applies(live)?live:null;
 if(!plan)return undefined;
 return {min:68,max:axis==='dri'?plan.driMax:plan.defMax};
}
function abilityConfig(){
  if(renderCalculationCache?.config)return renderCalculationCache.config;
  const a=ensureAbilityData(),config=excludeSoccerBeeEnergy(mergeAbilityConfig(a.config));
  const saved=a.modelSettings?.saved;
  if(saved?.v2){
    config.soccerbee.activeModel='v1';
    config.soccerbee.v2=deepClone(saved.v2);
  }
  const live=a.modelSettings?.liveSoccerBee,engine=globalThis.GGFCSoccerBeeV2Preview;
  config.soccerbee.activeModel=live?.schemaVersion===1&&live.model==='v2'&&engine&&
    live.plan?.weights&&!engine.validateWeights(live.plan.weights)?'v2':'v1';
  const trialModel=abilityRebalanceTrial?.model;
  if(trialModel==='v1'||trialModel==='v2')config.soccerbee.activeModel=trialModel;
  config.soccerbee.policy2026=config.soccerbee.activeModel==='v2'&&a.modelSettings?.driDef2026!=='legacy';
  if(config.soccerbee.activeModel==='v2')config.soccerbee.livePlan=deepClone(live?.plan||saved?.v2||config.soccerbee.v2||{});
  else delete config.soccerbee.livePlan;
  if(saved?.dribble?.policy){
    config.dribbleGrowth=deepClone(saved.dribble.policy);
    config.dribbleGrowthHistory=deepClone(saved.dribble.history||[]);
  }
  // Existing custom start dates later than the rollout must remain valid.
  if(a.config?.slump?.recoveryStartDate===undefined&&config.slump.recoveryStartDate<config.slump.startDate)config.slump.recoveryStartDate=config.slump.startDate;
  if(renderCalculationCache)renderCalculationCache.config=config;
  return config;
}
function ensureAbilityData(){
  if(renderCalculationCache?.ability)return renderCalculationCache.ability;
  DB.saves=Array.isArray(DB.saves)?DB.saves:[];
  DB.fouls=Array.isArray(DB.fouls)?DB.fouls:[];
  DB.moms=Array.isArray(DB.moms)?DB.moms:[];
  DB.soccerbee=Array.isArray(DB.soccerbee)?DB.soccerbee:[];
  DB.settings=DB.settings||{}; DB.settings.ability=DB.settings.ability||{};
  if(typeof DB.settings.ability.enabled!=="boolean") DB.settings.ability.enabled=true;
  if(!DB.settings.ability.config || typeof DB.settings.ability.config!=="object") DB.settings.ability.config=deepClone(ABILITY_DEFAULTS);
  /* V3.25.61: preserve source records and back up old config; apply reviewed growth/FORM rates once. */
  else if(num(DB.settings.ability.config.version)!==361){
    const old=DB.settings.ability.config;
    DB.settings.ability.previousConfig={version:old.version||0,config:deepClone(old)};
    const migrated=mergeAbilityConfig(old);
    for(const key of ['version','initialSkills','skillBase','growthPolicy','attendance','goalPerGoal','goalSteps','assistSteps','saveSteps','teamRecords','foulPenaltySteps','mom','growthRates','absence','form','slump','longForm'])migrated[key]=deepClone(ABILITY_DEFAULTS[key]);
    DB.settings.ability.config=migrated;
  }
  DB.settings.ability.config.teamRecords=deepMergeAbility(ABILITY_DEFAULTS.teamRecords,DB.settings.ability.config.teamRecords||{});
  const sc=DB.settings.ability.config.soccerbee;
  if(sc.sprintVersion!==1){
    const additions={pac:{spm:.10,sprintPer10:.05,sprintMetersPer10:.05},dri:{spm:.05},phy:{spm:.05,sprintPer10:.05,sprintMetersPer10:.05}};
    Object.entries(additions).forEach(([ability,extra])=>{
      const old=sc.weights[ability]||{},total=Object.values(old).reduce((a,b)=>a+Math.max(0,num(b)),0),share=Object.values(extra).reduce((a,b)=>a+b,0);
      if(!Object.keys(extra).some(k=>Object.hasOwn(old,k)))sc.weights[ability]=Object.fromEntries([...Object.entries(old).map(([k,v])=>[k,total?Math.max(0,num(v))/total*(1-share):0]),...Object.entries(extra)]);
    });
    sc.criteria={...sc.criteria,spm:sc.criteria.spm||[0,.1,.2,.4,.6],sprintPer10:sc.criteria.sprintPer10||[0,1,2,4,6],sprintMetersPer10:sc.criteria.sprintMetersPer10||[0,10,25,50,90]};sc.sprintVersion=1;
  }
  if(renderCalculationCache)renderCalculationCache.ability=DB.settings.ability;
  return DB.settings.ability;
}
function abilityYearList(){
  ensureAbilityData(); const ys=new Set(), startYear=abilityCareerStartYear();
  verifiedRecords().matches.forEach(m=>{const y=normDate(m.date).slice(0,4);if(/^\d{4}$/.test(y)&&num(y)>=startYear)ys.add(y);});
  DB.roster.forEach(r=>{const y=String(r.year||"").match(/20\d{2}/);if(y&&num(y[0])>=startYear)ys.add(y[0]);});
  DB.soccerbee.forEach(r=>{const y=normDate(r.date).slice(0,4);if(/^\d{4}$/.test(y)&&num(y)>=startYear)ys.add(y);});
  if(!ys.size) ys.add(String(startYear));
  return [...ys].sort().reverse();
}
function abilityHalfInfo(year,half){
  const c=seasonCfg(String(year)),h=half==='H2'?'H2':'H1';
  const dates=(verifiedRecords().matches||[]).filter(m=>normDate(m.date).slice(0,4)===String(year)&&matchHalfKey(m)===h).map(m=>normDate(m.date));
  const start=[h==='H2'?c.h2s:c.h1s,...dates].filter(Boolean).sort()[0];
  const end=[h==='H2'?c.h2e:c.h1e,...dates].filter(Boolean).sort().pop();
  return {year:String(year),half:h,label:h==='H2'?'하반기':'상반기',start,end};
}
function abilityLatestContext(){
  const start=abilityCareerStartDate();
  const ds=verifiedRecords().matches.map(m=>normDate(m.date)).filter(d=>d>=start).sort();
  const d=ds.at(-1)||""; const y=d.slice(0,4)||abilityYearList()[0]; const c=seasonCfg(y);
  const h=dateHalfKey(d)||(d&&d>=c.h2s&&d<=c.h2e?"H2":"H1");
  return abilityHalfInfo(y,h);
}
function abilityMatches(info){
  const start=[info.start,abilityCareerStartDate()].sort().pop();
  return verifiedRecords().matches.filter(m=>{const d=normDate(m.date);return d && d>=start && d<=info.end && (!/^(H1|H2)$/.test(info.half)||matchHalfKey(m)===info.half);});
}
function normalizePlayerMatchKey(v){
  return String(v??"").normalize("NFKC").trim().toLowerCase().replace(/\s+/g,"");
}
function soccerBeeCanonicalPlayerMap(){
  const out={}, duplicated=new Set();
  const add=name=>{
    name=String(name||"").trim(); const k=normalizePlayerMatchKey(name); if(!name||!k)return;
    if(out[k] && out[k]!==name) duplicated.add(k);
    else if(!out[k]) out[k]=name;
  };
  /* 선수명단가 기준 DB. 구버전/누락 보완을 위해 출석 DB 이름도 보조 키로만 사용한다. */
  (DB.roster||[]).forEach(r=>add(r.player));
  (verifiedRecords().attendance||[]).forEach(r=>add(r.player));
  duplicated.forEach(k=>delete out[k]);
  return out;
}
function soccerBeeDayRows(rows){
  const groups=new Map(),counts=['hsr','hsrDistance','sprint','sprintDistance','action','accel','decel','highAction','highAccel','highDecel'];
  for(const r of rows){const key=normalizePlayerMatchKey(r.player)+'|'+normDate(r.date);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  return [...groups.values()].map(rs=>{
    const available=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v));
    const allMinutes=rs.every(r=>available(r.minutes)&&Number(r.minutes)>0),o={...rs[0],sessions:rs.length,matchSeq:rs.length===1?rs[0].matchSeq:rs.map(r=>r.matchSeq||'기존').join(', '),minutes:allMinutes?rs.reduce((a,r)=>a+Number(r.minutes),0):null};
    const fields=new Set(rs.flatMap(r=>Object.keys(r)));
    for(const k of fields){if(['player','date','sourcePlayer','matchSeq','minutes','sessions'].includes(k))continue;const present=rs.filter(r=>available(r[k]));if(!present.length){o[k]=null;continue;}
      if(k==='distanceKm'||counts.includes(k)){o[k]=present.length===rs.length?present.reduce((a,r)=>a+Number(r[k]),0):null;continue;}
      if(k==='maxSpeed'){o[k]=Math.max(...present.map(r=>Number(r[k])));continue;}
      const weight=r=>allMinutes?Number(r.minutes):1;o[k]=present.reduce((a,r)=>a+Number(r[k])*weight(r),0)/present.reduce((a,r)=>a+weight(r),0);
    }
    o.sprintPer10=o.minutes>0&&available(o.sprint)?o.sprint/o.minutes*10:null;
    o.sprintMetersPer10=o.minutes>0&&available(o.sprintDistance)?o.sprintDistance/o.minutes*10:null;
    if(!available(o.spm)&&o.minutes>0&&available(o.sprint))o.spm=o.sprint/o.minutes;
    if(!available(o.dpm)&&o.minutes>0&&available(o.distanceKm))o.dpm=o.distanceKm*1000/o.minutes;
    return o;
  }).sort((a,b)=>normDate(a.date).localeCompare(normDate(b.date)));
}
function soccerBeeMetricAbsoluteScore(value,metric){
  if(metric==='energy')return null;
  const c=abilityConfig().soccerbee||{}, xs=(c.criteria&&c.criteria[metric])||[], ys=(c.scorePoints||[0,25,50,75,100]).map(num);
  const raw=(value===null||value===undefined||String(value).trim()==='')?NaN:Number(value);
  if(!Number.isFinite(raw)||xs.length<2||ys.length!==xs.length) return null;
  const xv=xs.map(num);
  if(raw<=xv[0]) return ys[0];
  if(raw>=xv[xv.length-1]) return ys[ys.length-1];
  for(let i=1;i<xv.length;i++){
    if(raw<=xv[i]){
      const x0=xv[i-1],x1=xv[i],y0=ys[i-1],y1=ys[i];
      if(Math.abs(x1-x0)<1e-12) return y1;
      const t=(raw-x0)/(x1-x0); return y0+(y1-y0)*t;
    }
  }
  return ys[ys.length-1];
}
function soccerBeeIndexToAbility(index,axis,date){
  const c=abilityConfig().soccerbee||{},range=soccerBeeRebalanceRange(axis,date,'v1');
  const lo=range?.min??num(c.abilityMin), hi=range?.max??num(c.abilityMax), p=Math.max(0,Math.min(100,num(index)));
  return lo+(hi-lo)*(p/100);
}
function soccerBeeRelativePercentiles(out,key){
  const rows=Object.values(out).map(r=>({player:r.player,v:num(r.index&&r.index[key])})).filter(x=>Number.isFinite(x.v));
  const sorted=rows.map(x=>x.v).sort((a,b)=>a-b), pct={};
  rows.forEach(x=>{
    if(sorted.length<=1){pct[x.player]=50;return;}
    const less=sorted.filter(v=>v<x.v).length, equal=sorted.filter(v=>Math.abs(v-x.v)<1e-9).length;
    pct[x.player]=(less+(equal-1)/2)/(sorted.length-1)*100;
  });
  return pct;
}
function soccerBeeAbilityBaseMap(cutoff){
 const cfg=abilityConfig().soccerbee||{},weightCfg=cfg.weights||{},canonical=soccerBeeCanonicalPlayerMap(),out={},keys=['pac','dri','def','phy'];
 const start=abilityCareerStartDate(),limit=normDate(cutoff||'');
 const measurements=(DB.soccerbee||[]).filter(row=>{const date=normDate(row.date);return date>=start&&(!limit||date<=limit);});
 for(const raw of soccerBeeDayRows(measurements)){
  const name=canonical[normalizePlayerMatchKey(raw.player)],date=normDate(raw.date);if(!name)continue;
  const r=out[name]||(out[name]={player:name,date:'',measured:false,index:{},metricScores:{},measurementDates:{},coverage:{},raw,relativePercentile:{},pac:null,dri:null,def:null,phy:null});
  for(const key of keys){let sum=0,den=0,total=0;const detail={};
   for(const [metric,w0] of Object.entries(weightCfg[key]||{})){if(metric==='energy')continue;const w=Math.max(0,num(w0));total+=w;if(!w)continue;const score=soccerBeeMetricAbsoluteScore(raw[metric],metric);if(score===null)continue;sum+=score*w;den+=w;detail[metric]=score;}
   if(!den)continue;
   r.index[key]=sum/den;r[key]=soccerBeeIndexToAbility(r.index[key],key,date);r.metricScores[key]=detail;r.measurementDates[key]=date;r.coverage[key]=total?den/total:0;r.date=date;r.measured=true;
  }
  r.raw=raw;r.partial=keys.some(k=>!Number.isFinite(r[k]));
 }
 for(const k of keys){const valid=Object.fromEntries(Object.entries(out).filter(([,r])=>Number.isFinite(r[k])));const p=soccerBeeRelativePercentiles(valid,k);for(const n of Object.keys(valid))out[n].relativePercentile[k]=p[n]??null;}
 return out;
}
function soccerBeeV2MeasurementAtDate(history,cutoff){
 const latest=history.findLast(row=>!cutoff||row.date<=cutoff);
 if(!latest)return null;
 const result={player:latest.player,date:'',measured:false,index:{},metricScores:{},measurementDates:{},coverage:{},
  relativePercentile:{},evaluationStatus:latest.evaluationStatus};
 for(const axis of ['pac','dri','def','phy']){
  const date=latest.evaluationStatus[axis].scoreDate;
  if(!date)continue;
  const day=history.find(row=>row.date===date),weights=day.effectiveWeights[axis];
  result[axis]=latest[axis];
  result.measurementDates[axis]=date;
  result.metricScores[axis]=Object.fromEntries(Object.keys(weights).map(key=>[key,day.metricScores[key]]));
  result.index[axis]=Object.entries(weights).reduce((sum,[key,weight])=>sum+day.metricScores[key]*weight,0);
  result.coverage[axis]=day.measurementCoverage[axis];
  if(date>result.date)result.date=date;
  result.measured=true;
 }
 result.partial=['pac','dri','def','phy'].some(axis=>!Number.isFinite(result[axis]));
 return result;
}
function soccerBeeV2Histories(plan,cutoff=''){
 const engine=globalThis.GGFCSoccerBeeV2Preview,canonical=soccerBeeCanonicalPlayerMap(),start=abilityCareerStartDate();
 if(cutoff&&cutoff<start)return [];
 return engine.evaluate((DB.soccerbee||[]).map(row=>({...row,date:normDate(row.date)})),{
  dayRows:soccerBeeDayRows,existingCriteria:abilityConfig().soccerbee.criteria,previewCriteria:plan.criteria,
  weights:plan.weights,axisRange:soccerBeeRebalanceRange,resolvePlayer:name=>canonical[normalizePlayerMatchKey(name)]||'',startDate:start,cutoffDate:cutoff
 });
}
function soccerBeeActiveAbilityBaseMap(cutoff){
 const cfg=abilityConfig().soccerbee;
 if(cfg.activeModel!=='v2')return soccerBeeAbilityBaseMap(cutoff);
 const limit=normDate(cutoff||''),cache=renderCalculationCache;
 const histories=cache?(cache.soccerBeeV2Histories??=soccerBeeV2Histories(cfg.livePlan)):soccerBeeV2Histories(cfg.livePlan,limit);
 const out=Object.fromEntries(histories.map(row=>[row.player,soccerBeeV2MeasurementAtDate(row.history,limit)]).filter(([,row])=>row));
 for(const axis of ['pac','dri','def','phy']){
  const valid=Object.fromEntries(Object.entries(out).filter(([,row])=>Number.isFinite(row[axis])));
  const reference=soccerBeeRelativePercentiles(valid,axis);
  for(const player of Object.keys(valid))valid[player].relativePercentile[axis]=reference[player];
 }
 return out;
}
function abilityCareerStartYear(){
  const init=(abilityConfig().initialSkills||{}), y=Math.floor(num(init.careerStartYear)||2026);
  return Math.max(2000,Math.min(2100,y));
}
function abilityCareerStartDate(){return abilityCareerStartYear()+'-01-01';}
function abilityInitialSkillProfile(){
  const init=abilityConfig().initialSkills;
  return {source:'FIXED_START',year:abilityCareerStartYear(),att:0,g:0,a:0,gpr:0,apr:0,reliability:0,sho:num(init.fallbackSho),pas:num(init.fallbackPas),shoPercentile:null,pasPercentile:null};
}
function soccerBeeInitialProfile(player,cutoff){
  const careerStart=abilityCareerStartDate(),start=[careerStart,playerParticipationStart(player)].sort().pop();
  const rows=soccerBeePlayerRows(player,cutoff,careerStart);
  if(!rows.length)return {row:null,evaluation:null,retests:[]};
  // Use only eligible measurements. First measurements after participation apply on their own date.
  const baselineRows=rows.filter(r=>normDate(r.date)<=start);
  const row=baselineRows.length?baselineRows[baselineRows.length-1]:null;
  const evaluation=row?((soccerBeeActiveAbilityBaseMap(normDate(row.date))||{})[player]||null):null;
  const retests=row
    ? rows.filter(r=>normDate(r.date)>normDate(row.date))
    : rows.filter(r=>normDate(r.date)>=start);
  return {row,evaluation,retests};
}
function stepValue(n,steps,mode){n=num(n);const arr=(steps||[]).slice().sort((a,b)=>num(b.min)-num(a.min));for(const x of arr)if(n>=num(x.min))return num(x.value);return mode==='multiplier'?1:0;}
function goalGrowth(n){return Math.max(0,num(n))*Math.max(0,num(abilityConfig().goalPerGoal));}
function assistGrowth(n){return stepValue(n,abilityConfig().assistSteps);}
function saveGrowth(n){return stepValue(n,abilityConfig().saveSteps);}
function abilityDefenseGrowth(round){
 const plan=abilityRebalanceTrial?.growth?.defense;
 const saves=saveGrowth(round.sv),current=teamRecordGrowth(round.defSuccess,'defSuccess');
 if(!plan||round.date<plan.effectiveFrom)return {saves,defSuccess:current};
 return {saves:saves*(abilityRebalanceTrial.includeSave?plan.saveMultiplier:1),
  defSuccess:Math.min(plan.dayCap,Math.max(0,num(round.defSuccess))*plan.rate)};
}
function pointMultiplier(pts){return stepValue(pts,abilityConfig().pointMultipliers,'multiplier');}
function abilityGrowthRate(v){
  v=num(v);
  const arr=(abilityConfig().growthRates||[]).slice().sort((a,b)=>num(b.min)-num(a.min));
  for(const x of arr) if(v>=num(x.min)) return num(x.value);
  /* 설정에 0구간이 없을 때도 V3.24 저능력 성장률을 사용한다. */
  return 1.35;
}
function abilityFormStatus(level){
  const map={5:['SUPER HOT','🔥🔥'],4:['HOT','🔥'],3:['GREAT','🔥'],2:['GOOD','↑'],1:['UP','↗'],0:['NORMAL','—'],[-1]:['LOW','↘'],[-2]:['POOR','↓'],[-3]:['COLD','🧊'],[-4]:['BAD','🧊'],[-5]:['SLUMP','❄️']};
  const hit=map[Math.max(-5,Math.min(5,Math.round(num(level))))]||map[0];
  return {label:hit[0],icon:hit[1]};
}
function abilityFormModifier(level){
  const map=(abilityConfig().form||{}).ovrModifier||{};
  return num(map[String(Math.max(-5,Math.min(5,Math.round(num(level)))))]);
}
function abilityFormGrowthMultiplier(level){
  const map=(abilityConfig().form||{}).growthMultiplier||{};
  const key=String(Math.max(-5,Math.min(5,Math.round(num(level)))));
  return Number.isFinite(Number(map[key]))?Math.max(0,num(map[key])):1;
}
function abilityFormFromRounds(rounds){
  const cfg=abilityConfig().form||{};
  if(cfg.enabled===false)return {level:0,raw:0,modifier:0,growthMultiplier:1,status:abilityFormStatus(0),attendanceBase:0,streakPenalty:0,performance:0,recent:[]};
  const win=Math.max(1,Math.floor(num(cfg.window)||5)), recent=(rounds||[]).filter(r=>r&&r.date).slice(-win);
  if(!recent.length)return {level:0,raw:0,modifier:0,growthMultiplier:1,status:abilityFormStatus(0),attendanceBase:0,streakPenalty:0,performance:0,recent:[]};
  const played=recent.filter(abilityRoundPlayed).length, equivalent=Math.max(0,Math.min(5,Math.round((played/recent.length)*5)));
  const attendanceMap=cfg.attendance||{}, attendanceBase=num(attendanceMap[String(equivalent)]);
  let consecutive=0; for(let i=recent.length-1;i>=0;i--){if(abilityRoundPlayed(recent[i]))break;consecutive++;}
  const streakMap=cfg.consecutiveAbsence||{}; let streakPenalty=0;
  if(consecutive>=4)streakPenalty=num(streakMap['4']);else if(consecutive>=3)streakPenalty=num(streakMap['3']);else if(consecutive>=2)streakPenalty=num(streakMap['2']);
  const ec=cfg.events||{}, baseWeights=(cfg.recency||[.35,.25,.20,.12,.08]).slice(0,recent.length), weights=baseWeights.slice(0,recent.length);
  while(weights.length<recent.length)weights.push(0);
  const sumW=weights.reduce((a,b)=>a+Math.max(0,num(b)),0)||1;
  let performance=0;
  recent.forEach((R,i)=>{
    const rev=recent.length-1-i, w=Math.max(0,num(weights[rev]!==undefined?weights[rev]:0))/sumW;
    let s=Math.max(0,num(R.g))*num(ec.goal)+Math.max(0,num(R.a))*num(ec.assist);
    s+=Math.min(Math.max(0,num(ec.saveMax)),Math.floor(Math.max(0,num(R.sv))/5)*Math.max(0,num(ec.savePer5)));
    s+=Math.min(1,Math.max(0,num(R.mom)))*Math.max(0,num(ec.mom));
    s+=Math.max(0,num(R.f))*Math.min(0,num(ec.foul));
    const games=Math.max(0,num(R.w)+num(R.d)+num(R.l));
    if(games){const ppg=num(R.pts)/games;s+=ppg>=2?num(ec.win):(ppg<1?num(ec.loss):num(ec.draw));}
    s=Math.max(num(ec.roundMin),Math.min(num(ec.roundMax),s)); performance+=s*w;
  });
  const raw=attendanceBase+streakPenalty+performance, level=Math.max(-5,Math.min(5,Math.round(raw))), status=abilityFormStatus(level);
  return {level,raw,modifier:abilityFormModifier(level),growthMultiplier:abilityFormGrowthMultiplier(level),status,attendanceBase,streakPenalty,performance,recent,played,consecutive};
}
function longFormTimeline(rounds,forms,cfg){
 const lf=cfg.longForm,window=lf.window,interval=lf.interval;
 return rounds.map((r,i)=>{const recent=rounds.slice(Math.max(0,i-window+1),i+1),ready=recent.length===window;
  const score=recent.reduce((s,x)=>s+Math.max(-5,Math.min(5,forms.get(x.date).raw)),0)/recent.length;
  const known=recent.every(x=>!!x.expectedTeam),checkpoint=ready&&(i+1-window)%interval===0;
  const rate=score<=lf.extremeThreshold?lf.extremeDrop:score<=lf.severeThreshold?lf.severeDrop:score<=lf.slumpThreshold?lf.slumpDrop:0;
  const recovered=forms.get(r.date).level>=lf.recoveryLevel;
  return {date:r.date,round:i+1,score,ready,known,checkpoint,rate,recovered,recent,nextCheck:!ready?window:(i+1-window)%interval===0?i+1+interval:i+1+interval-(i+1-window)%interval};
 });
}
function longFormWeights(weights){
 const out={},sum=Object.values(weights||{}).reduce((s,v)=>s+Math.max(0,num(v)),0);
 for(const k of ['pac','sho','pas','dri','def','phy'])out[k]=sum?Math.max(0,num(weights[k]))/sum:1/6;return out;
}
function longFormDistribute(career,weights,scores,target,losses,cfg){
 const keys=['sho','pas','dri','def','phy'],w=longFormWeights(weights);let remaining=Math.max(0,target),applied=0;
 for(let pass=0;pass<6&&remaining>1e-10;pass++){
  const eligible=keys.filter(k=>scores[k]>0&&w[k]>0&&career[k]>cfg.scoreMin+1e-10&&losses[k]<cfg.longForm.axisCap-1e-10);
  const denom=eligible.reduce((s,k)=>s+w[k]*scores[k],0);if(!denom)break;
  const proposed=remaining;let used=0;
  for(const k of eligible){const delta=Math.min(proposed*scores[k]/denom,career[k]-cfg.scoreMin,cfg.longForm.axisCap-losses[k]);career[k]-=delta;losses[k]+=delta;used+=delta*w[k];}
  applied+=used;remaining=Math.max(0,remaining-used);if(used<1e-10)break;
 }
 return applied;
}
function applyLongFormCheckpoint(career,weights,state,entry,rounds,index,cfg,absenceLedger){
 const lf=cfg.longForm,year=entry.date.slice(0,4),zero={pac:0,sho:0,pas:0,dri:0,def:0,phy:0};
 if(!lf.enabled||cfg.form.enabled===false||!entry.checkpoint)return;
 const event={date:entry.date,round:entry.round,score:entry.score,requested:entry.rate,actual:0,losses:{...zero},absenceCredit:0,performanceTarget:0,absenceTarget:0,reason:''};
 const remaining=Math.max(0,lf.seasonCap-(state.byYear[year]||0));
 if(!entry.known)event.reason='소속팀 확인 필요';
 else if(entry.recovered)event.reason='단기 FORM 회복 · 감점 중단';
 else if(!entry.rate)event.reason=entry.score<=lf.warningThreshold?'경고 · 감점 기준 미달':'정상 · 감점 없음';
 else if(remaining<=1e-10)event.reason='시즌 LONG FORM 한도 도달';
 else{
  const recent=entry.recent,absent=recent.filter(r=>!abilityRoundPlayed(r)),bad=recent.filter(r=>abilityRoundPlayed(r)&&abilityFormFromRounds([r]).performance<0);
  const scores={sho:0,pas:0,dri:0,def:0,phy:0};
  // Only existing negative outcomes are evidence. Positive new records protect their axis.
  bad.forEach(r=>{if(r.l>r.w&&r.g===0&&!(r.sot>0))scores.sho++;if(r.l>r.w&&r.a===0&&!(r.keyPass>0))scores.pas++;if(r.f>0&&!(r.defSuccess>0)&&!(r.sv>0))scores.def+=r.f;});
  event.performanceTarget=entry.rate*bad.length/lf.window;
  event.absenceTarget=entry.rate*absent.length/lf.window*lf.absenceFactor;
  event.absenceCredit=rounds.slice(Math.max(0,index-lf.interval+1),index+1).reduce((s,r)=>s+(absenceLedger[r.date]||0),0);
  const attendanceBudget=Math.max(0,event.absenceTarget-event.absenceCredit);
  const perf=longFormDistribute(career,weights,scores,Math.min(remaining,event.performanceTarget),event.losses,cfg);
  const abs=longFormDistribute(career,weights,{sho:.5,pas:.5,dri:.5,def:.5,phy:1},Math.min(Math.max(0,remaining-perf),attendanceBudget),event.losses,cfg);
  event.actual=perf+abs;state.byYear[year]=(state.byYear[year]||0)+event.actual;
  event.reason=event.actual>1e-10?(perf>0?'장기 부진 조정':'장기 결석 완화 조정'):'중복 감점 공제 또는 조정 근거 부족';
  for(const k of Object.keys(zero))state.skills[k]+=event.losses[k];
 }
 state.events.push(event);
}
function abilityRowsForPlayer(rows,player){
  const nameOf=row=>String(row.player||'').trim();
  const indexes=renderCalculationCache?.abilityRecordIndexes;
  if(!indexes)return rows.filter(row=>nameOf(row)===player);
  // Keep original row order, including multiple records for the same player and match.
  if(!indexes.has(rows)){
    const byPlayer=new Map();
    for(const row of rows){
      const name=nameOf(row);
      if(!byPlayer.has(name))byPlayer.set(name,[]);
      byPlayer.get(name).push(row);
    }
    indexes.set(rows,byPlayer);
  }
  return indexes.get(rows).get(player)||[];
}
function playerAbilityRoundRows(player,info){
  const cacheKey=renderCalculationCache?JSON.stringify([player,info]):null;
  if(cacheKey!==null&&renderCalculationCache.rounds.has(cacheKey))return renderCalculationCache.rounds.get(cacheKey).slice();
  const list=abilityMatches(info).filter(m=>normDate(m.date)<abilityCareerStartDate()||playerEligibleOn(player,m.date)), ids=new Set(list.map(m=>m.id)), M={}; list.forEach(m=>M[m.id]=m); const rounds={};
  const get=(d)=>rounds[d]||(rounds[d]={date:d,att:false,g:0,a:0,sv:0,sot:0,keyPass:0,dribbleSuccess:0,defSuccess:0,f:0,mom:0,w:0,d:0,l:0,pts:0,games:new Set(),expectedTeam:''});
  const pName=String(player||'').trim();
  const records=verifiedRecords(),attendance=abilityRowsForPlayer(records.attendance,pName);

  /* V3.17 수정: 결석은 '리그에 경기가 있었는가'가 아니라 '그 선수의 소속팀이 실제로 경기한 날인가'를 기준으로 한다.
     이전 출전의 팀을 우선 사용하고, 출전 이력이 없을 때만 해당 연도 선수명단 팀을 fallback으로 사용한다. */
  const attEvents=attendance.filter(r=>ids.has(r.id)).map(r=>{
    const m=M[r.id]; return m?{date:normDate(m.date),team:String(r.team||'').trim(),id:r.id}:null;
  }).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));
  const rosterTeamForYear=y=>{
    const rr=(DB.roster||[]).filter(r=>String(r.player||'').trim()===pName&&String(r.year||'').trim()===String(y)&&String(r.team||'').trim());
    return rr.length?String(rr[rr.length-1].team||'').trim():'';
  };
  const matchesByDate=new Map();
  for(const match of list){
    const date=normDate(match.date);
    if(!date)continue;
    if(!matchesByDate.has(date))matchesByDate.set(date,[]);
    matchesByDate.get(date).push(match);
  }
  const dates=[...matchesByDate.keys()].sort();
  /* V3.17: 소속팀을 아직 추적하지 못한 선수도 R1부터 결석 판정이 가능하도록
     선택 기간의 모든 실제 Round 날짜를 먼저 생성한다. 강동훈처럼 첫 출전이 R5인 선수도 R1~R4가 누락되지 않는다. */
  // Create expected rounds below only when the player's team actually plays.
  // If neither squad nor team history is known, retain the legacy league-day fallback.
  dates.forEach(d=>{
    const day=matchesByDate.get(d);
    const same=attEvents.find(x=>x.date===d&&x.team);
    const assigned=[...new Set(day.flatMap(m=>squadPlayerTeams(m,pName)))];
    let expected=same?same.team:assigned[0]||'';
    if(!expected&&!squadScope(day[0]).length){
      const prior=attEvents.filter(x=>x.date<d&&x.team).slice(-1)[0];
      if(prior) expected=prior.team;
    }
    if(!expected&&!squadScope(day[0]).length) expected=rosterTeamForYear(d.slice(0,4));
    if(!expected&&!squadScope(day[0]).length)get(d);
    if(expected && day.some(m=>m.home===expected||m.away===expected)){
      const R=get(d); R.expectedTeam=expected;
    }
  });

  attendance.forEach(r=>{
    if(!ids.has(r.id)) return; const m=M[r.id]; if(!m)return; const d=normDate(m.date),R=get(d); R.att=true; R.expectedTeam=String(r.team||R.expectedTeam||'').trim();
    if(R.games.has(r.id)) return; R.games.add(r.id); const res=matchResult(m,r.team); if(res==='W'){R.w++;R.pts+=3;}else if(res==='D'){R.d++;R.pts++;}else if(res==='L')R.l++;
  });
  abilityRowsForPlayer(records.goals,pName).forEach(r=>{if(!ids.has(r.id))return;const m=M[r.id];if(!m)return;const R=get(normDate(m.date));R.g+=num(r.g);R.a+=num(r.a);if(!R.expectedTeam)R.expectedTeam=String(r.team||'').trim();});
  playerSaveRows().forEach(r=>{if(String(r.player||'').trim()!==pName||!ids.has(r.id))return;const m=M[r.id];if(!m)return;get(normDate(m.date)).sv+=num(r.saves);});
  abilityRowsForPlayer(records.fouls,pName).forEach(r=>{if(!ids.has(r.id))return;const m=M[r.id];if(!m)return;get(normDate(m.date)).f+=num(r.fouls);});
  abilityRowsForPlayer(records.moms,pName).forEach(r=>{if(!ids.has(r.id))return;const m=M[r.id];if(!m)return;get(normDate(m.date)).mom+=num(r.mom);});
  teamPlayerRecordLinks().matched.forEach(r=>{if(r.player!==pName||!ids.has(r.id))return;const R=get(normDate(M[r.id].date));['sot','keyPass','dribbleSuccess','defSuccess'].forEach(k=>R[k]+=num(r[k]));});
  const result=Object.values(rounds).sort((a,b)=>a.date.localeCompare(b.date));
  if(cacheKey!==null)renderCalculationCache.rounds.set(cacheKey,result);
  return result.slice();
}
function playerAbilityAllRoundRows(player,cutoff){
  const end=normDate(cutoff)||'9999-12-31';
  /* V3.17: Career 시작일 이후 선수 소속팀이 실제 경기한 모든 Round를 사용한다.
     따라서 선수의 첫 실제 출전 여부와 관계없이 소속팀 첫 경기 Round부터 미출전 시 결석으로 카운트한다. */
  return playerAbilityRoundRows(player,{start:abilityCareerStartDate(),end});
}
function abilityRoundPlayed(r){return !!(r&&(r.att||r.g||r.a||r.sv||r.mom||r.sot>0||r.keyPass>0||r.defSuccess>0));}
function abilitySeasonStats(rounds,basisRound){
  /* V3.17: 선수 능력치의 출석R은 명단 출석 플래그만 보지 않고 해당 Round에서 실제 활동(출석/득점/도움/선방/개인파울/MOM)이 있으면 출석으로 본다.
     따라서 해당 반기/기준일까지 모든 소속팀 Round는 반드시 출석 또는 결석 중 하나로 분류되어 출석R + 누적결석R = 진행 Round가 된다. */
  const r=(rounds||[]), total=r.reduce((a,x)=>({att:a.att+(abilityRoundPlayed(x)?1:0),rawAtt:a.rawAtt+(x.att?1:0),g:a.g+x.g,a:a.a+x.a,sv:a.sv+x.sv,f:a.f+x.f,mom:a.mom+x.mom,w:a.w+x.w,d:a.d+x.d,l:a.l+x.l,pts:a.pts+x.pts}),{att:0,rawAtt:0,g:0,a:0,sv:0,f:0,mom:0,w:0,d:0,l:0,pts:0});
  /* V3.17: progress는 선수별 생성 Round 수가 아니라 선택 기간의 최종 Round 번호를 사용한다. */
  const games=total.w+total.d+total.l, fallbackProgress=r.length, requested=Math.max(0,Math.floor(num(basisRound))), progress=Math.max(total.att,requested||fallbackProgress), absence=Math.max(0,progress-total.att);
  return Object.assign(total,{games,progress,absence,gpr:total.att?total.g/total.att:0,apr:total.att?total.a/total.att:0,svpr:total.att?total.sv/total.att:0,fpr:total.att?total.f/total.att:0,mompr:total.att?total.mom/total.att:0,attRate:progress?total.att/progress:0,ppg:games?total.pts/games:0});
}
function soccerBeeDeltaValue(diff){
  const mult=Math.max(0,num((abilityConfig().soccerbee||{}).retestMultiplier));
  return num(diff)*mult;
}
function soccerBeePlayerRows(player,cutoff,start=''){
  const key=normalizePlayerMatchKey(player),limit=normDate(cutoff||'');
  return soccerBeeDayRows((DB.soccerbee||[]).filter(r=>{
    const date=normDate(r.date);
    return normalizePlayerMatchKey(r.player)===key&&date>=start&&(!limit||date<=limit);
  }));
}
function playerAbilityRecordAtDate(player,year,half,cutoffDate,includeCarry=true){
  player=String(player||'').trim();
  const info=abilityHalfInfo(year,half), cfg=abilityConfig(), halfDates=playerAbilityRoundRows(player,info).map(r=>r.date), effectiveCutoff=normDate(cutoffDate||halfDates[halfDates.length-1]||info.end);
  const keys=['pac','sho','pas','dri','def','phy'], ovrProfile=playerOvrProfile(player,year,cfg), ow=ovrProfile.weights||{};
  const initialSkills=abilityInitialSkillProfile(), sbInitial=soccerBeeInitialProfile(player,effectiveCutoff), sbBase=sbInitial.evaluation;
  const start={pac:Number.isFinite(sbBase?.pac)?sbBase.pac:num(cfg.unassessed.pac),sho:num(initialSkills.sho),pas:num(initialSkills.pas),dri:Number.isFinite(sbBase?.dri)?sbBase.dri:num(cfg.unassessed.dri),def:Number.isFinite(sbBase?.def)?sbBase.def:num(cfg.unassessed.def),phy:Number.isFinite(sbBase?.phy)?sbBase.phy:num(cfg.unassessed.phy)};
  const measurementBase={...start},matchGrowth=Object.fromEntries(keys.map(k=>[k,0])),retestGrowth={...matchGrowth},clampAdjustment={...matchGrowth};
  const career=Object.assign({},start), careerGrowth={pac:0,sho:0,pas:0,dri:0,def:0,phy:0};
  const allRounds=playerAbilityAllRoundRows(player,effectiveCutoff), sbRows=sbInitial.retests||[];
  const roundForms=new Map(allRounds.map((r,i)=>[r.date,abilityPerformanceForm(player,allRounds.slice(0,i+1),cfg)]));
  const attendanceLedger={},dribbleLedger={},sustainedState={streak:0,played:0,last:-Infinity,byYear:{},events:[]};
  const slumpTimeline=cfg.slump.enabled?playerSlumpTimeline(player,allRounds,roundForms,cfg):[],slumpByDate=new Map(slumpTimeline.map(x=>[x.date,x])),slumpState={byYear:{},events:[],skills:Object.fromEntries(keys.map(k=>[k,0]))};
  const longTimeline=cfg.longForm.enabled?longFormTimeline(allRounds,roundForms,cfg):[],longByDate=new Map(longTimeline.map(x=>[x.date,x])),longState={byYear:{},events:[],skills:Object.fromEntries(keys.map(k=>[k,0]))},absenceLedger={};

  const events=[];
  allRounds.forEach(R=>events.push({date:R.date,type:'round',R}));
  sbRows.forEach((r,i)=>events.push({date:normDate(r.date),type:'sb',row:r,index:i}));
  events.sort((a,b)=>a.date.localeCompare(b.date)||(a.type==='sb'?-1:1));
  const sbKeys=['pac','dri','def','phy'],lastMeasured=Object.fromEntries(sbKeys.filter(k=>Number.isFinite(sbBase?.[k])).map(k=>[k,sbBase[k]]));
  const measurementDates={...(sbBase?.measurementDates||{})};
  const lastMeasuredIndex=abilityRebalanceTrial?.conversion||cfg.soccerbee.policy2026?{...sbBase?.index}:null;
  let measured=Object.keys(lastMeasured).length>0,sbDate=measured?normDate(sbBase.date):'';
  events.forEach(ev=>{
    const beforeEvent={...career};auditBegin(ev,career,slumpState,cfg);
    if(ev.type==='sb'){
      const cur=(soccerBeeActiveAbilityBaseMap(ev.date)||{})[player];if(!cur)return;
      for(const k of sbKeys){
        if(!Number.isFinite(cur[k])||cur.measurementDates[k]!==ev.date)continue;
        let delta;const auditOldMeasured=lastMeasured[k],auditOldBase=measurementBase[k];
        if(Number.isFinite(lastMeasured[k])){
          const range=soccerBeeRebalanceRange(k,ev.date,cfg.soccerbee.activeModel);
          // At the date boundary compare both observations on the same scale.
          // The original score already accumulated before this event is preserved.
          const previousRange=range?soccerBeeRebalanceRange(k,measurementDates[k],cfg.soccerbee.activeModel):null;
          const changedRange=range&&(previousRange?.min!==range.min||previousRange?.max!==range.max);
          const reference=lastMeasuredIndex&&changedRange&&Number.isFinite(lastMeasuredIndex[k])
            ?range.min+(range.max-range.min)*lastMeasuredIndex[k]/100:lastMeasured[k];
          delta=soccerBeeDeltaValue(cur[k]-reference);retestGrowth[k]+=delta;
        }
        else{delta=cur[k]-measurementBase[k];measurementBase[k]=cur[k];}
        if(lastMeasuredIndex)lastMeasuredIndex[k]=cur.index[k];
        career[k]+=delta;careerGrowth[k]+=delta;lastMeasured[k]=cur[k];measurementDates[k]=ev.date;
 auditCapture(Number.isFinite(auditOldMeasured)?'SoccerBee 재측정':'SoccerBee 첫 측정',career,{axis:k,previous:Number.isFinite(auditOldMeasured)?auditOldMeasured:auditOldBase,measured:cur[k],multiplier:Number.isFinite(auditOldMeasured)?cfg.soccerbee.retestMultiplier:1,index:cur.index[k],metrics:cur.metricScores[k],raw:cur.raw,coverage:cur.coverage[k]});
      }
      keys.forEach(k=>{const raw=career[k];career[k]=Math.max(num(cfg.scoreMin),Math.min(num(cfg.scoreMax),raw));clampAdjustment[k]+=career[k]-raw;});
      auditCapture('상·하한',career,{min:cfg.scoreMin,max:cfg.scoreMax});auditFinish(career,slumpState,cfg);measured=Object.keys(lastMeasured).length>0;sbDate=Object.values(measurementDates).sort().pop()||'';return;
    }
    const R=ev.R, att=cfg.attendance||{}, defenseGrowth=abilityDefenseGrowth(R), add={
      pac:0,
      sho:goalGrowth(R.g)+teamRecordGrowth(R.sot,'sot'),
      pas:assistGrowth(R.a)+teamRecordGrowth(R.keyPass,'keyPass'),
      dri:0,
      def:defenseGrowth.saves+defenseGrowth.defSuccess,
      phy:0
    }, pm=pointMultiplier(R.pts), roundForm=roundForms.get(R.date), fm=roundForm.growthMultiplier;
    const auditRates=Object.fromEntries(keys.map(k=>[k,abilityGrowthRate(career[k])]));
 keys.forEach(k=>{const inc=add[k]*pm*abilityGrowthRate(career[k])*fm;career[k]+=inc;careerGrowth[k]+=inc;});
 auditCapture('경기 기록 성장',career,{R,add,pm,fm,rates:auditRates,defenseGrowth});
    const dribbleRate=abilityGrowthRate(career.dri);
 careerGrowth.dri+=abilityApplyDribble(career,R,cfg,dribbleLedger);
 if(R.dribbleSuccess>0)auditCapture('드리블 성공 성장',career,{count:R.dribbleSuccess,rate:dribbleRate,policy:abilityDribbleGrowthForDate(cfg,R.date),annual:dribbleLedger[R.date.slice(0,4)]});
    const attendanceApplied=abilityApplyAttendance(career,R,cfg,attendanceLedger,fm);keys.forEach(k=>careerGrowth[k]+=attendanceApplied[k]);
 auditCapture('연간 한도 출석 가산',career,{applied:attendanceApplied,annual:attendanceLedger[R.date.slice(0,4)],axisCap:cfg.growthPolicy.attendanceAxisCap});
    /* MOM은 희소 이벤트 보상(+0.09)이며 FORM 성장배율도 함께 적용한다. */
    const mb=(cfg.mom&&cfg.mom.firstSeasonBonus)||{};
    ['sho','pas','dri','def','phy'].forEach(k=>{const inc=Math.max(0,num(R.mom))*Math.max(0,num(mb[k]))*fm*abilityGrowthRate(career[k]);career[k]+=inc;careerGrowth[k]+=inc;});
    /* 개인파울 역시 해당 Round에서 1회만 DEF 감점 이벤트로 반영한다. */
    auditCapture('MOM 성장',career,{count:R.mom,rates:mb,fm,softcap:true});const fp=0; if(fp){career.def+=fp;careerGrowth.def+=fp;}
    /* V3.17 결석 감점: Career 시작일 이후 소속팀이 실제 경기한 Round에서 미출전한 경우 첫 Round부터 Career에 직접 1회 감점. */
    auditCapture('페어플레이 분리',career,{fouls:R.f,abilityImpact:0});if(!abilityRoundPlayed(R)){
      const ap=cfg.absence||{},aw=longFormWeights(playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{});
      absenceLedger[R.date]=keys.filter(k=>k!=='pac').reduce((sum,k)=>sum+Math.min(Math.max(0,career[k]-cfg.scoreMin),Math.max(0,-num(ap[k])))*aw[k],0);
      keys.forEach(k=>{const dec=Math.min(0,num(ap[k])); if(dec){career[k]+=dec;careerGrowth[k]+=dec;}});
    }
    auditCapture('결석 직접 감점 미사용',career,{});keys.forEach(k=>career[k]=Math.max(num(cfg.scoreMin),Math.min(num(cfg.scoreMax),career[k])));auditCapture('상·하한',career,{min:cfg.scoreMin,max:cfg.scoreMax});
    keys.forEach(k=>matchGrowth[k]+=career[k]-beforeEvent[k]);
    const beforeLong={...career},entry=longByDate.get(R.date);
    // Preserve the previous release before the transition date; never stack old/new decay.
    if(cfg.longForm.enabled&&entry&&R.date<cfg.slump.startDate)applyLongFormCheckpoint(career,playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{},longState,entry,allRounds,entry.round-1,cfg,absenceLedger);
    auditCapture('이전 LONG FORM',career,{event:longState.events.filter(e=>e.date===R.date).at(-1)});
    GGFCSlump.apply(career,playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{},slumpState,slumpByDate.get(R.date),cfg.slump,cfg.scoreMin,player);
    auditCapture('이전 SLUMP 영구 감점',career,{checkpoint:slumpByDate.get(R.date)});
    abilityApplySustained(career,R,roundForm,cfg,sustainedState,playerOvrProfile(player,R.date.slice(0,4),cfg).weights);
    keys.forEach(k=>careerGrowth[k]+=career[k]-beforeLong[k]);auditCapture('지속 부진 BASE 보정',career,{form:roundForm,streak:sustainedState.streak,events:sustainedState.events.filter(e=>e.date===R.date)});auditFinish(career,slumpState,cfg,slumpByDate.get(R.date),abilityFormAtLastAppearance(player,R.date,roundForms,cfg));
  });

  // Keep growth/retest calculations on the unpenalized core; project SLUMP only for output.
  const coreSkills={...career},slumpProjected=GGFCSlump.project(coreSkills,slumpState,cfg.scoreMin);
  keys.forEach(k=>{careerGrowth[k]+=slumpProjected[k]-career[k];career[k]=slumpProjected[k];});
  // Only the displayed FORM and its CURRENT adjustment use the last appearance.
  // Daily growth, sustained decline and SLUMP still use the original round evaluations.
  const vals=Object.assign({},career), displayVals={}; keys.forEach(k=>displayVals[k]=Math.floor(num(vals[k])));
  const weightSum=keys.reduce((t,k)=>t+Math.max(0,num(ow[k])),0);
  const baseOvrRaw=weightSum>0?keys.reduce((t,k)=>t+num(vals[k])*Math.max(0,num(ow[k])),0)/weightSum:keys.reduce((t,k)=>t+num(vals[k]),0)/6;
  const baseOvr=Math.floor(baseOvrRaw), form=abilityFormAtLastAppearance(player,effectiveCutoff,roundForms,cfg), currentOvrRaw=Math.max(num(cfg.scoreMin),Math.min(num(cfg.scoreMax),baseOvrRaw+form.modifier)), currentOvr=Math.round(currentOvrRaw), ovr=baseOvr;
  const baseFloor=Math.floor(baseOvrRaw), ovrProgress=baseFloor>=num(cfg.scoreMax)?100:Math.max(0,Math.min(100,(baseOvrRaw-baseFloor)*100)), nextBaseOvr=Math.min(num(cfg.scoreMax),baseFloor+1);
  const rounds=playerAbilityRoundRows(player,info).filter(r=>r.date<=effectiveCutoff), periodBasis=rounds.length, summary=abilitySeasonStats(rounds,periodBasis), team=playerSquadDisplayTeam(player,{asOf:effectiveCutoff,comp:'정규리그'});
  /* 화면의 누적 결석R은 선택 반기/기준일까지의 Round 안에서 계산한다. Career 결석감점은 Career 시작일부터 누적된 전체 결석을 그대로 사용한다. */
  const periodAbsenceRounds=Math.max(0,num(summary.progress)-num(summary.att));
  const careerAbsenceRounds=allRounds.filter(r=>!abilityRoundPlayed(r)).length, absenceCfg=cfg.absence||{}, absencePenalty={};
  keys.forEach(k=>absencePenalty[k]=careerAbsenceRounds*Math.min(0,num(absenceCfg[k])));
  const growth={}; keys.forEach(k=>growth[k]=num(careerGrowth[k]));
  const longForm=slumpResult(slumpTimeline,slumpState,longState,cfg,effectiveCutoff,ow,coreSkills,career);
  return {growthPolicy:{attendanceLedger,sustainedState,assessmentReady:form.totalGames>=cfg.growthPolicy.minimumMatches},longForm,coreSkills,player,team,info,base:start,start,initialSkills,soccerBeeInitial:sbInitial,growth,careerGrowth,career,absence:{rounds:periodAbsenceRounds,careerRounds:careerAbsenceRounds,penalty:absencePenalty},rounds,careerRounds:allRounds,summary,measurementBase,matchGrowth,retestGrowth,clampAdjustment,measurementDates,partialMeasurement:Object.keys(lastMeasured).length<4,measured,provisional:Object.keys(lastMeasured).length<4,sbDate,cutoffDate:effectiveCutoff,mode:'BASE+FORM',benchmark:null,benchmarkEligible:false,benchmarkStats:null,benchmarkRecord:null,position:ovrProfile.position||ovrProfile.rawPosition||'',ovrWeightSource:ovrProfile.source,display:displayVals,pac:vals.pac,sho:vals.sho,pas:vals.pas,dri:vals.dri,def:vals.def,phy:vals.phy,ovr,ovrRaw:baseOvrRaw,baseOvr,baseOvrRaw,currentOvr,currentOvrRaw,form,ovrProgress,nextBaseOvr};
}
function abilityHalfForDate(year,date){
  const d=normDate(date), c=seasonCfg(String(year));
  if(!d) return "H1";
  return dateHalfKey(d)||(d>=c.h2s?"H2":"H1");
}
function abilityPlayers(info){
  const names=new Map();
  draftRosterRows(info&&info.year).filter(r=>!info?.end||playerEligibleOn(r.player,info.end)).forEach(r=>{const name=String(r.player).normalize('NFKC').trim();names.set(normalizePlayerMatchKey(name),name);});
  return [...names.values()].sort((a,b)=>a.localeCompare(b,'ko'));
}
function abilityMetricLabel(k){return ({spm:'SPM(회/분)',sprintPer10:'스프린트(회/10분)',sprintMetersPer10:'스프린트 거리(m/10분)',maxSpeed:'최고속도',hpm:'HPM',hsrRatio:'HSR비율',hapm:'HAPM',apm:'APM',accel:'가속',activityRange:'활동범위',avgSpeed:'평균속도',action:'가속감속액션',highAccel:'고강도가속',decel:'감속',highDecel:'고강도감속',dpm:'DPM',energy:'에너지점수'})[k]||k;}
function compCompact(v){
  return String(v||"").trim().toLowerCase().replace(/[\s_.\-]/g,"");
}
function isRegularComp(v){
  const n=compCompact(v);
  return n.includes("정규리그") || n==="regularleague" || n==="regular" || !!leagueCompetitionGroup(v);
}
function isInterleagueComp(v){
  const n=compCompact(v);
  return n.includes("인터리그") || n.includes("교차리그") || n==="interleague";
}
function leagueCompetitionGroup(v){
  const n=compCompact(v);
  return ['슈퍼리그','superleague'].includes(n)?'A':['챌린지리그','challengeleague'].includes(n)?'B':'';
}
function isLeagueFamilyComp(v){return isRegularComp(v)||isInterleagueComp(v);}
function calendarHalfKey(date){
  const d=normDate(date||''),y=d.slice(0,4);if(!/^\d{4}$/.test(y))return '';
  const c=seasonCfg(y);return d>=c.h1s&&d<=c.h1e?'H1':d>=c.h2s&&d<=c.h2e?'H2':'';
}
function matchHalfKey(m){
  const fromSquad=matchSquadHalf(m);
  return fromSquad!==null?fromSquad:(normHalf(m.half)||calendarHalfKey(m.date));
}
function dateHalfKey(date){
  const d=normDate(date||''),sameDay=verifiedRecords().matches.filter(m=>normDate(m.date)===d);
  const halves=[...new Set(sameDay.map(matchHalfKey).filter(Boolean))];
  if(sameDay.length)return halves.length===1?halves[0]:'';
  const fromSquad=[...new Set(squadSnapshot({date:d,comp:'정규리그'}).map(r=>normHalf(r.half)).filter(Boolean))];
  return fromSquad.length===1?fromSquad[0]:calendarHalfKey(d);
}
function playerSquadDisplayTeam(player,info={}){
  const teams=squadPlayerTeams(squadQueryContext(info),player);
  // Missing/ambiguous squad membership must not silently resurrect an old match team.
  return teams.length?teams.join(' · '):'-';
}
function abilityPerformanceForm(player,rounds,cfg,includeDefaults=false){
 const cutoff=rounds.at(-1)?.date||'',position=playerOvrProfile(player,cutoff.slice(0,4)||String(abilityCareerStartYear()),cfg).position;
 if(cfg.form?.enabled===false)return abilityFormFromGames([],cutoff,position,cfg);
 const source=slumpAppearanceData(),key=normalizePlayerMatchKey(player);
 const fieldRows=includeDefaults?source.formByPlayer:source.byPlayer,keeperRows=includeDefaults?source.formGkByPlayer:source.gkByPlayer;
 const rows=(position==='GR'?keeperRows:fieldRows).get(key)||[],seen=new Set(),start=abilityCareerStartDate();
 const games=rows.filter(g=>g.date>=start&&g.date<=cutoff&&!seen.has(g.id)&&seen.add(g.id));
 return abilityFormFromGames(games,cutoff,position,cfg);
}
function abilityFormFromGames(games,cutoff,position,cfg){
 const f=cfg.form||{},p=cfg.growthPolicy||{},win=Math.max(1,Math.floor(num(f.window)||5));
 const empty=reason=>({level:0,raw:0,modifier:0,growthMultiplier:1,status:abilityFormStatus(0),attendanceBase:0,streakPenalty:0,performance:0,recent:[],played:0,consecutive:0,ready:false,reason,position,indices:{},metrics:{},mode:'MATCH_PERFORMANCE',coverage:0});
 if(f.enabled===false)return empty('FORM 사용 안 함');
 const recent=games.slice(-win),baseline=games.slice(Math.max(0,games.length-win-num(p.baselineGames)),Math.max(0,games.length-win));
 const out={...empty('최소 '+p.minimumMatches+'경기 및 비교 기록 대기'),recent,played:recent.length,recentGames:recent.length,baselineGames:baseline.length,totalGames:games.length};
 if(recent.length&&recent.at(-1).date!==cutoff){out.reason='기준 경기일 미출전 · 새 FORM 평가 보류';return out;}
 if(games.length<num(p.minimumMatches)||recent.length<win||baseline.length<num(p.minimumBaseline))return out;
 const metrics={},indices={},finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
 const select=(list,keys)=>list.filter(g=>keys.every(k=>finite(g[k])));
 const weights=(f.recency||[.35,.25,.20,.12,.08]);
 const rate=(list,key,weighted)=>{let total=0,den=0;for(const g of list){const i=recent.indexOf(g),w=weighted?Math.max(0,num(weights[recent.length-1-i])||0):1;total+=g[key]*w;den+=w;}return den?total/den:0;};
 const pairs=(keys)=>{const r=select(recent,keys),b=select(baseline,keys);return {r,b,ready:r.length/recent.length>=num(p.coverage)&&b.length/baseline.length>=num(p.coverage)&&b.length>=num(p.minimumBaseline)};};
 const metric=(key,pair,floor,inverse=false)=>{
  if(!pair.ready)return null;
  const b=rate(pair.b,key,false),raw=rate(pair.r,key,true),r=(raw*pair.r.length+b*num(p.smoothingMatches))/(pair.r.length+num(p.smoothingMatches));
  const change=(r-b)/Math.max(b,floor)*(inverse?-1:1),value=Math.max(-1,Math.min(1,change));
  metrics[key]={recent:raw,baseline:b,smoothed:r,change:value,recentKnown:pair.r.length,baselineKnown:pair.b.length};return value;
 };
 if(position==='GR'){
  const pair=pairs(['ga','saves','minutes']);
  const aggregate=list=>({shots:list.reduce((s,g)=>s+g.ga+g.saves,0),saves:list.reduce((s,g)=>s+g.saves,0),ga:list.reduce((s,g)=>s+g.ga,0),minutes:list.reduce((s,g)=>s+g.minutes,0)});
  const r=aggregate(pair.r),b=aggregate(pair.b);
  if(pair.ready&&r.shots+b.shots>=num(p.minimumKeeperShots)&&r.shots>0&&b.shots>0&&r.minutes>0&&b.minutes>0){
   const saveChange=(r.saves/r.shots-b.saves/b.shots),ga=(r.ga/r.minutes*15-b.ga/b.minutes*15)/Math.max(b.ga/b.minutes*15,1);
   const q=pair.r.length/(pair.r.length+num(p.smoothingMatches));
   indices.def=Math.max(-1,Math.min(1,(saveChange*.7-ga*.3)*q));metrics.keeper={recent:r,baseline:b,change:indices.def};
  }
 }else{
  const shots=pairs(['g','sot']),passes=pairs(['a','keyPass']),defence=pairs(['defSuccess']);
  const g=metric('g',shots,.25),s=metric('sot',shots,.5),a=metric('a',passes,.25),k=metric('keyPass',passes,.5),d=metric('defSuccess',defence,1);
  if(g!==null&&s!==null)indices.sho=.4*g+.6*s;
  if(a!==null&&k!==null)indices.pas=.4*a+.6*k;
  if(d!==null)indices.def=d;
 }
 const role=position==='GR'?{def:1}:(GGFCSlump.weights[position]||GGFCSlump.weights.AL),coverage=Object.entries(role).reduce((s,[k,w])=>s+(Number.isFinite(indices[k])?w:0),0);
 Object.assign(out,{indices,metrics,coverage});
 if(coverage<num(p.roleCoverage)){out.reason='역할별 필수 기록 부족 · 빈칸 감점 보류';return out;}
 const change=Object.entries(role).reduce((s,[k,w])=>s+(Number.isFinite(indices[k])?indices[k]*w:0),0)/coverage;
 const mom=Math.min(1,recent.reduce((s,g)=>s+Math.max(0,num(g.mom)),0)*num(p.formMom));
 const limit=Math.max(0,num(p.formLimit)),modifier=Math.max(-limit,Math.min(limit,change/num(p.fullFormChange)*limit+mom));
 const level=limit?Math.max(-5,Math.min(5,Math.round(modifier/limit*5))):0;
 return {...out,ready:true,reason:'최근 실제 출전 '+win+'경기 / 직전 최대 '+p.baselineGames+'경기 비교',modifier,level,raw:level,performance:change,growthMultiplier:Math.max(.9,Math.min(1.1,1+modifier*.025)),status:abilityFormStatus(level)};
}
function abilityKeeperFormAppearances(player,source){
 const appearanceKey=(id,team,name)=>JSON.stringify([String(id),team,normalizePlayerMatchKey(name)]);
 const teamKey=(id,team)=>JSON.stringify([id,team]);
 if(!source.keeperFormIndex){
  const records=verifiedRecords(),matches=new Map(records.matches.map(m=>[m.id,m]));
  const fixtures=new Map(records.matches.map(m=>[verifiedFixtureKey(m),m])),issues=new Map();
  for(const issue of source.keeperIssues){
   if(!String(issue.text??'').trim())continue;
   const match=matches.get(issue.id);
   if(match)issues.set(teamKey(verifiedFixtureKey(match),issue.team),issue.reason);
  }
  // A bad or missing match ID must not turn an identifiable input into a
  // blank keeper cell. Use metadata only to flag it for review.
  const invalidIds=new Set(source.keeperIssues.filter(issue=>String(issue.text??'').trim()).map(issue=>teamKey(issue.id,issue.team)));
  for(const cell of DB.settings?.goalkeeperEntries||[]){
   if(!String(cell.text??'').trim())continue;
   const id=records.aliases.get(String(cell.id));
   if(id&&!invalidIds.has(teamKey(id,cell.team)))continue;
   const date=normDate(cell.date);
   for(const match of records.matches){
    if(match.id===id||match.date!==date||String(match.no)!==String(cell.no)||String(match.round)!==String(cell.round)||![match.home,match.away].includes(cell.team))continue;
    if(cell.comp&&(isLeagueFamilyComp(cell.comp)?!isLeagueFamilyComp(match.comp):compCompact(match.comp)!==compCompact(cell.comp)))continue;
    issues.set(teamKey(verifiedFixtureKey(match),cell.team),'키퍼 기록의 경기 연결을 확인하세요.');
   }
  }
  const fieldPositions=new Map();
  for(const row of records.attendance){
   const position=normalizeAbilityPosition(row.position||row.pos||'');
   if(position&&position!=='GR')fieldPositions.set(appearanceKey(row.id,row.team,row.player),position);
  }
  source.keeperFormIndex={fixtures,issues,fieldPositions,players:new Map()};
 }
 const {fixtures,issues,fieldPositions,players}=source.keeperFormIndex,key=normalizePlayerMatchKey(player);
 if(!players.has(key)){
  const keeper=new Map((source.formGkByPlayer.get(key)||[]).map(row=>[row.id,row])),seen=new Set(),rows=[];
  for(const row of source.formByPlayer.get(key)||[]){
   if(!source.formEligible.has(appearanceKey(row.id,row.team,row.player))||seen.has(row.id))continue;
   seen.add(row.id);
   const match=fixtures.get(row.id),recordKey=appearanceKey(match.id,row.team,row.player);
   const gk=keeper.get(row.id),warning=issues.get(teamKey(row.id,row.team));
   if(warning)rows.push({role:'REVIEW',reason:warning,record:row});
   else if(gk)rows.push({role:'GR',record:gk});
   else if(source.saves.get(recordKey)>0)rows.push({role:'REVIEW',reason:'선방 기록의 키퍼 실점·수행시간 확인 필요',record:row});
   else rows.push({role:'FIELD',position:fieldPositions.get(recordKey)||'AL',record:row});
  }
  players.set(key,rows);
 }
 return players.get(key);
}
function abilityMixedKeeperForm(player,cutoff,cfg,legacy){
 const win=Math.max(1,Math.floor(num(cfg.form?.window)||5)),start=abilityCareerStartDate();
 const games=abilityKeeperFormAppearances(player,slumpAppearanceData()).filter(({record})=>record.date>=start&&record.date<=cutoff);
 const window=games.slice(-win),minimum=Math.ceil(win*.6);
 const roles=['GR','FIELD'].map(key=>{
  const sameRole=games.filter(g=>g.role===key),last=sameRole.at(-1),date=last?.record.date||'';
  const count=window.filter(g=>g.role===key).length;
  const form=abilityFormFromGames(sameRole.map(g=>g.record),date,key==='GR'?'GR':last?.position||'AL',cfg);
  return {key,count,form:{...form,asOf:date}};
 });
 const available=roles.filter(role=>role.count&&role.form.ready),count=available.reduce((n,role)=>n+role.count,0);
 const ready=count>=minimum,partial=ready&&count<window.length;
 const applied=ready?available:[];
 const weighted=key=>ready?applied.reduce((sum,role)=>sum+role.form[key]*role.count,0)/count:0;
 const modifier=weighted('modifier'),limit=Math.max(0,num(cfg.growthPolicy.formLimit));
 const level=limit?Math.max(-5,Math.min(5,Math.round(modifier/limit*5))):0;
 const recent=window.map(({role,reason,record:{id,date,no,round,team}})=>({role,reason,id,date,no,round,team}));
 const reason=ready?(partial?'최근 출전 중 평가 가능한 역할만 반영':'최근 출전의 역할별 FORM 반영'):
  games.length?'최근 '+win+'경기 중 평가 가능한 역할 '+count+'경기 · 최소 '+minimum+'경기 필요':'공식 출석 기록 대기';
 return {...legacy,position:'GR',asOf:games.at(-1)?.record.date||'',ready,modifier,level,raw:level,status:abilityFormStatus(level),reason,
  recent:window.map(g=>g.record),recentGames:window.length,played:window.length,performance:weighted('performance'),indices:{},metrics:{},coverage:count/win,
  mixed:{window:win,recent,totalGames:games.length,minimum,count,partial,
   roles:roles.map(role=>({...role,weight:applied.includes(role)?role.count/count:0}))}};
}
function abilityFormAtLastAppearance(player,cutoff,roundForms,cfg){
 const start=abilityCareerStartDate(),games=slumpAppearanceData().byPlayer.get(normalizePlayerMatchKey(player))||[];
 const asOf=games.findLast(g=>g.date<=cutoff&&g.date>=start)?.date||'';
 const date=asOf||[...roundForms.keys()].at(-1)||'';
 const rounds=date?[{date}]:[];
 const growth=roundForms.get(date)||abilityPerformanceForm(player,rounds,cfg);
 const evaluation=abilityPerformanceForm(player,rounds,cfg,true);
 const position=playerOvrProfile(player,(cutoff||date).slice(0,4)||String(abilityCareerStartYear()),cfg).position;
 const display=position==='GR'&&cfg.form?.enabled!==false?abilityMixedKeeperForm(player,cutoff||date,cfg,evaluation):{...evaluation,asOf};
 return {...display,growthMultiplier:growth.growthMultiplier};
}
const DRIBBLE_GROWTH=Object.freeze({perSuccess:0.02,dayCap:0.08,yearCap:1});
const DRIBBLE_GROWTH_RECOMMENDED=Object.freeze({enabled:true,perSuccess:0.03,dayCap:0.12,yearCap:1.5,effectiveFrom:'2027-01-01'});
function validateDribbleGrowthConfig(policy){
 if(policy===undefined)return '';
 if(!policy||typeof policy!=='object'||Array.isArray(policy)||typeof policy.enabled!=='boolean')return '드리블 신규 요율 사용 여부를 확인해 주세요.';
 if([policy.perSuccess,policy.dayCap,policy.yearCap].some(value=>!Number.isFinite(value)||value<0))return '드리블 성공당 성장값과 경기일·연간 상한은 0 이상의 숫자여야 합니다.';
 const date=policy.effectiveFrom;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<DRIBBLE_GROWTH_RECOMMENDED.effectiveFrom)return '드리블 신규 적용일은 2027-01-01 이후 날짜여야 합니다.';
 const timestamp=Date.parse(date);
 if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date)return '드리블 신규 적용일을 확인해 주세요.';
 return '';
}
function abilityDribbleGrowthForDate(cfg,date){
 const trial=abilityRebalanceTrial?.growth?.dribble;
 if(cfg.soccerbee?.policy2026&&date>=ABILITY_DRI_DEF_2026.dribble.effectiveFrom){
  return trial?.enabled&&date>=trial.effectiveFrom&&!validateDribbleGrowthConfig(trial)?trial:ABILITY_DRI_DEF_2026.dribble;
 }
 const history=Array.isArray(cfg.dribbleGrowthHistory)?cfg.dribbleGrowthHistory:[];
 let chosen=null;
 for(const policy of [...history,cfg.dribbleGrowth,trial]){
  if(policy&&date>=policy.effectiveFrom&&(!chosen||policy.effectiveFrom>=chosen.effectiveFrom)&&!validateDribbleGrowthConfig(policy))chosen=policy;
 }
 return chosen?.enabled?chosen:DRIBBLE_GROWTH;
}
function abilityApplyDribble(career,R,cfg,ledger){
 if(!(R.dribbleSuccess>0))return 0;
 const policy=abilityDribbleGrowthForDate(cfg,R.date);
 const year=R.date.slice(0,4),used=ledger[year]??0;
 const wanted=R.dribbleSuccess*policy.perSuccess*abilityGrowthRate(career.dri);
 const inc=Math.max(0,Math.min(wanted,policy.dayCap,policy.yearCap-used,num(cfg.scoreMax)-career.dri));
 career.dri+=inc;
 ledger[year]=used+inc;
 return inc;
}
function abilityApplyAttendance(career,R,cfg,ledger,fm){
 const year=R.date.slice(0,4),used=ledger[year]||(ledger[year]={}),applied={};
 for(const k of ['pac','sho','pas','dri','def','phy']){
  const remaining=Math.max(0,num(cfg.growthPolicy.attendanceAxisCap)-num(used[k]));
  const wanted=R.att?Math.max(0,num(cfg.attendance[k]))*abilityGrowthRate(career[k])*fm:0;
  const inc=Math.max(0,Math.min(remaining,wanted,num(cfg.scoreMax)-career[k]));
  career[k]+=inc;used[k]=num(used[k])+inc;applied[k]=inc;
 }return applied;
}
function abilityApplySustained(career,R,form,cfg,state,weights){
 const p=cfg.growthPolicy,played=form.recent?.some(g=>g.date===R.date);
 if(!played)return;
 state.streak=form.ready&&form.modifier<=num(p.sustainedTrigger)?state.streak+1:0;
 state.played++;
 if(state.streak<num(p.sustainedDays)||state.played-state.last<num(p.sustainedInterval))return;
 const w=longFormWeights(weights),year=R.date.slice(0,4),remaining=Math.max(0,num(p.sustainedSeasonCap)-num(state.byYear[year])),loss={};
 for(const k of ['sho','pas','def'])loss[k]=Number.isFinite(form.indices[k])&&form.indices[k]<=-num(p.fullFormChange)/2?Math.min(num(p.sustainedAxisDrop),Math.max(0,career[k]-num(cfg.scoreMin))):0;
 const planned=Object.entries(loss).reduce((s,[k,v])=>s+v*w[k],0),scale=planned?Math.min(1,remaining/planned):0;
 for(const [k,v] of Object.entries(loss)){loss[k]=v*scale;career[k]-=loss[k];}
 const actual=planned*scale;if(actual>0){state.byYear[year]=num(state.byYear[year])+actual;state.last=state.played;state.events.push({date:R.date,loss,actual});}
}
function uploadedPlayerPhoto(){return ''}
/* Worker-only report collector. Does not write the source database. */
const auditAxes=['pac','sho','pas','dri','def','phy'];
let auditEvents=[],auditCurrent=null,auditReport=null,auditDays=[];
const auditSlumpReasons=new Set(['지속 부진 BASE 보정','이전 LONG FORM','이전 SLUMP 영구 감점','회복형 SLUMP 잔액 영향']);
const auditZero=()=>Object.fromEntries(auditAxes.map(k=>[k,0]));
const auditWeighted=(values,weights)=>auditAxes.reduce((sum,k)=>sum+(values[k]||0)*weights[k],0);
// One chronological pass over collected events; never replay the engine per date.
function auditDailyRows(events,result,weights,cfg){
 const days=[];let priorForm={modifier:0,ready:false,reason:'초기 평가 전'},runningSlump=auditZero();
 for(const e of events){
  let day=days.at(-1);
  if(!day||day.date!==e.date){
   day={date:e.date,beforeBase:{...e.beforeBase},afterBase:{...e.afterBase},formBefore:{...priorForm},formAfter:{...priorForm},down:auditZero(),slump:auditZero(),reasons:[],events:[],types:[]};days.push(day);
  }
  day.events.push(e);if(!day.types.includes(e.type))day.types.push(e.type);day.afterBase={...e.afterBase};
  if(e.form){priorForm={modifier:e.form.modifier,ready:e.form.ready===true,reason:e.form.reason||'',level:e.form.level,partial:!!e.form.mixed?.partial};day.formAfter={...priorForm};}
  for(const step of e.steps){
   let negative=false;
   for(const k of auditAxes){const value=step.delta[k]||0;day.down[k]+=Math.min(0,value);if(value< -1e-10)negative=true;if(auditSlumpReasons.has(step.reason))day.slump[k]+=value;}
   if(negative&&!day.reasons.includes(step.reason))day.reasons.push(step.reason);
  }
 }
 const current=(base,form)=>Math.max(cfg.scoreMin,Math.min(cfg.scoreMax,base+form));
 for(const day of days){
  for(const k of auditAxes)runningSlump[k]+=day.slump[k];
  day.baseBefore=auditWeighted(day.beforeBase,weights);day.baseAfter=auditWeighted(day.afterBase,weights);day.baseDelta=day.baseAfter-day.baseBefore;
  day.formDelta=day.formAfter.modifier-day.formBefore.modifier;day.formDown=Math.min(0,day.formDelta);
  day.slumpDelta=auditWeighted(day.slump,weights);day.slumpTotal=auditWeighted(runningSlump,weights);day.baseDown=auditWeighted(day.down,weights);
  day.currentBefore=current(day.baseBefore,day.formBefore.modifier);day.currentAfter=current(day.baseAfter,day.formAfter.modifier);day.currentDelta=day.currentAfter-day.currentBefore;
  day.hasLoss=auditAxes.some(k=>day.down[k]< -1e-10)||day.formDown< -1e-10;
  if(day.formDown< -1e-10)day.reasons.push('FORM 보정 하락');
 }
 const last=days.at(-1);
 if(last&&(Math.abs(last.baseAfter-result.baseOvrRaw)>1e-8||Math.abs(last.formAfter.modifier-result.form.modifier)>1e-8||Math.abs(last.currentAfter-result.currentOvrRaw)>1e-8))throw Error('날짜별 BASE·FORM 합계 검증에 실패했습니다.');
 return days;
}
function auditDailyMetric(day,metric){
 if(metric==='form')return [day.formDelta];if(metric==='slump')return [day.slumpDelta];if(metric==='base')return [day.baseDelta];if(metric==='current')return [day.currentDelta];
 return [day.formDelta,day.slumpDelta,day.baseDelta,day.currentDelta];
}
function auditDailyPage(m){
 const mode=m.mode==='loss'?'loss':'trend',axis=auditAxes.includes(m.axis)?m.axis:'';
 const rows=auditDays.filter(day=>{
  if(mode==='loss'){if(m.axis==='form')return day.formDown< -1e-10;if(m.axis==='base')return auditAxes.some(k=>day.down[k]< -1e-10);return axis?day.down[axis]< -1e-10:day.hasLoss;}
  const values=auditDailyMetric(day,m.metric);
  return m.direction==='up'?values.some(v=>v>1e-10):m.direction==='down'?values.some(v=>v< -1e-10):m.direction==='changed'?values.some(v=>Math.abs(v)>1e-10):true;
 }).slice().reverse();
 const pages=Math.max(1,Math.ceil(rows.length/12)),page=Math.max(0,Math.min(pages-1,Math.floor(Number(m.page)||0)));
 return {type:'dailyPage',mode,request:m.request,page,pages,total:rows.length,rows:rows.slice(page*12,page*12+12).map(day=>{
  const {events,beforeBase,afterBase,slump,...small}=day;return small;
 })};
}
function auditBegin(ev,core,state,cfg){
 auditCurrent={date:ev.date,type:ev.type,round:ev.R||null,beforeCore:{...core},beforeBase:GGFCSlump.project(core,state,cfg.scoreMin),cursor:{...core},steps:[],balanceBefore:{...state.balance}};
}
function auditCapture(reason,after,detail){
 const before={...auditCurrent.cursor},delta=Object.fromEntries(auditAxes.map(k=>[k,after[k]-before[k]]));
 // Retain zero steps: absence of a change must also be explainable.
 auditCurrent.steps.push({reason,before,after:{...after},delta,detail});auditCurrent.cursor={...after};
}
function auditFinish(core,state,cfg,checkpoint=null,form=null){
 const a=auditCurrent,base=GGFCSlump.project(core,state,cfg.scoreMin);
 a.afterCore={...core};a.afterBase=base;a.balanceAfter={...state.balance};a.form=form;a.checkpoint=checkpoint;
 a.slumpEvents=state.events.filter(e=>e.date===a.date);
 const delta=Object.fromEntries(auditAxes.map(k=>[k,(a.beforeCore[k]-a.beforeBase[k])-(core[k]-base[k])]));
 a.steps.push({reason:'회복형 SLUMP 잔액 영향',delta,detail:{before:a.balanceBefore,after:a.balanceAfter,events:a.slumpEvents}});
 a.delta=Object.fromEntries(auditAxes.map(k=>[k,base[k]-a.beforeBase[k]]));
 a.reconciled=auditAxes.every(k=>Math.abs(a.beforeBase[k]+a.steps.reduce((s,x)=>s+x.delta[k],0)-base[k])<1e-8);
 delete a.cursor;auditEvents.push(a);auditCurrent=null;
}
function auditFormDiagnostics(player,result,cfg,roleGames=null){
 if(result.form.mixed){
  const mixed=result.form.mixed,rows=abilityKeeperFormAppearances(player,slumpAppearanceData());
  const roles=Object.fromEntries(mixed.roles.map(role=>{
   const games=rows.filter(g=>g.role===role.key).map(g=>g.record);
   return [role.key,auditFormDiagnostics(player,{...result,form:role.form},cfg,games)];
  }));
  return {roles};
 }
 const f=result.form,p=cfg.growthPolicy,win=Math.max(1,Math.floor(num(cfg.form.window)||5)),maxBase=Math.max(0,num(p.baselineGames)),minBase=num(p.minimumBaseline),coverage=num(p.coverage),end=f.asOf||result.careerRounds.at(-1)?.date||'';
 const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0,source=slumpAppearanceData(),key=normalizePlayerMatchKey(player),position=f.position||'AL';
 const seen=new Set(),games=(roleGames||(position==='GR'?source.formGkByPlayer:source.formByPlayer).get(key)||[]).filter(g=>g.date>=abilityCareerStartDate()&&g.date<=end&&!seen.has(g.id)&&seen.add(g.id));
 const recent=games.slice(-win),baseline=games.slice(Math.max(0,games.length-win-maxBase),Math.max(0,games.length-win));
 const definitions=position==='GR'?[['def','골키퍼 수비',['ga','saves','minutes']]]:[['sho','슈팅',['g','sot']],['pas','패스',['a','keyPass']],['def','수비',['defSuccess']]];
 const role=position==='GR'?{def:1}:(GGFCSlump.weights[position]||GGFCSlump.weights.AL),needed=(n,min=0)=>Math.max(min,Math.ceil(n*coverage-1e-10));
 const groups=definitions.map(([axis,label,fields])=>{
  const known=list=>list.filter(g=>fields.every(k=>finite(g[k]))),r=known(recent),b=known(baseline),requiredRecent=needed(recent.length),requiredBaseline=needed(baseline.length,minBase);
  return {axis,label,fields,weight:role[axis]||0,recentKnown:r.length,baselineKnown:b.length,requiredRecent,requiredBaseline,recentMissing:Math.max(0,requiredRecent-r.length),baselineMissing:Math.max(0,requiredBaseline-b.length),ready:recent.length>0&&baseline.length>0&&r.length/recent.length>=coverage&&b.length/baseline.length>=coverage&&b.length>=minBase};
 });
 const flags=games.map(g=>Object.fromEntries(definitions.map(([axis,,fields])=>[axis,fields.every(k=>finite(g[k]))])));
 const projectedReady=list=>{
  const r=list.slice(-win),b=list.slice(Math.max(0,list.length-win-maxBase),Math.max(0,list.length-win));
  if(list.length<num(p.minimumMatches)||r.length<win||b.length<minBase)return false;
  const known=Object.keys(role).reduce((s,axis)=>{const nr=r.filter(x=>x[axis]).length,nb=b.filter(x=>x[axis]).length;return s+(nr/r.length>=coverage&&nb/b.length>=coverage&&nb>=minBase?role[axis]:0);},0);
  return known>=num(p.roleCoverage);
 };
 const cutoffPlayed=!recent.length||recent.at(-1).date===end;
 let additionalCompleteGames=null;
 const hypothetical=flags.slice(),horizon=Math.min(512,Math.max(num(p.minimumMatches),win+maxBase)+win+minBase);
 for(let n=0;n<=horizon;n++){if(projectedReady(hypothetical)&&(n>0||cutoffPlayed)){additionalCompleteGames=n;break;}hypothetical.push(Object.fromEntries(definitions.map(([axis])=>[axis,true])));}
 const allKeys=[...new Set(definitions.flatMap(d=>d[2]))];let completeStreak=0;for(let i=games.length-1;i>=0&&allKeys.every(k=>finite(games[i][k]));i--)completeStreak++;
 const matches=new Map(verifiedRecords().matches.map(m=>[verifiedFixtureKey(m),m])),links=teamPlayerRecordLinks().matched,extras=new Map(links.map(r=>[JSON.stringify([String(r.id),teamRecordTeamKey(r.team),normalizePlayerMatchKey(r.player)]),r]));
 const allAppearances=(source.byPlayer.get(key)||[]).filter(g=>g.date>=abilityCareerStartDate()&&g.date<=end),linkedIds=new Set(games.map(g=>g.id)),unlinked=position==='GR'&&!roleGames?allAppearances.filter(g=>!linkedIds.has(g.id)):[];
 const saveInputs=position==='GR'?new Map(playerSaveRows().filter(r=>normalizePlayerMatchKey(r.player)===key&&teamRecordValuePresent(r.saves)).map(r=>[JSON.stringify([String(r.id),teamRecordTeamKey(r.team),key]),Number(r.saves)])):new Map();
 const inspected=new Set([...recent,...baseline].map(g=>g.id)),keeper=position==='GR'?goalkeeperRecordData([...matches].filter(([id])=>inspected.has(id)).map(([,m])=>m)):{rows:[]},keeperWarnings=new Map(keeper.rows.filter(r=>r.warning).map(r=>[JSON.stringify([String(r.id),teamRecordTeamKey(r.team),normalizePlayerMatchKey(r.player)]),r]));
 const describe=(g,i,period)=>{
  const m=matches.get(g.id),id=m?.id||'',appearance=JSON.stringify([String(id),teamRecordTeamKey(g.team),key]),extra=extras.get(appearance),warning=keeperWarnings.get(appearance),origins={},inputValues={};
  for(const metric of ['sot','keyPass','defSuccess','saves']){origins[metric]=g.formDefaultFields?.includes(metric)?'기본 0회':extra?.counterFields?.includes(metric)?'공유':extra?.appFields?.includes(metric)?'앱':finite(g[metric])?'DB':'미기록';if(finite(extra?.[metric]))inputValues[metric]=extra[metric];}
  if(!finite(inputValues.saves)&&saveInputs.has(appearance)){inputValues.saves=saveInputs.get(appearance);origins.saves='DB';}
  if(warning)for(const metric of ['ga','minutes'])inputValues[metric]=warning[metric];
  const notes=[];if(position!=='GR'&&g.g===null)notes.push('득점자 합계와 팀 점수 확인');if(position!=='GR'&&g.a===null)notes.push('도움 0회 여부 확인');if(warning)notes.push(warning.warning);if(period==='unlinked')notes.push('키퍼실점·수행시간이 FORM 경기로 연결되지 않음');
  return {period,index:i+1,id,fixtureKey:g.id,date:g.date,no:g.no,round:g.round,team:g.team,values:Object.fromEntries([...allKeys,'mom'].map(k=>[k,finite(g[k])?g[k]:null])),inputValues,origins,notes,recentWeight:period==='recent'?Math.max(0,num((cfg.form.recency||[.35,.25,.2,.12,.08])[recent.length-1-i])):null};
 };
 const shared=links.filter(r=>normalizePlayerMatchKey(r.player)===key&&r.date>=abilityCareerStartDate()&&r.date<=end&&r.counterFields?.some(k=>allKeys.includes(k)));
 const aggregate=list=>{const valid=list.filter(g=>['ga','saves','minutes'].every(k=>finite(g[k])));return {shots:valid.reduce((s,g)=>s+g.ga+g.saves,0),saves:valid.reduce((s,g)=>s+g.saves,0),ga:valid.reduce((s,g)=>s+g.ga,0),minutes:valid.reduce((s,g)=>s+g.minutes,0),known:valid.length};};
 const gk=position==='GR'?{recent:aggregate(recent),baseline:aggregate(baseline)}:null;
 if(gk){gk.shotsRequired=num(p.minimumKeeperShots);gk.shotsMissing=Math.max(0,gk.shotsRequired-gk.recent.shots-gk.baseline.shots);gk.sampleReady=gk.shotsMissing===0&&gk.recent.shots>0&&gk.baseline.shots>0&&gk.recent.minutes>0&&gk.baseline.minutes>0;}
 const momCount=recent.reduce((s,g)=>s+Math.max(0,num(g.mom)),0),momBonus=Math.min(1,momCount*num(p.formMom));
 return {position,roleFallback:position!=='GR'&&!GGFCSlump.weights[f.position],cutoff:end,totalGames:games.length,totalAppearances:allAppearances.length,unlinkedKeeperCount:unlinked.length,unlinkedKeeperGames:unlinked.slice(-(win+maxBase)).map((g,i)=>describe(g,i,'unlinked')),window:win,maxBaseline:maxBase,minimumMatches:num(p.minimumMatches),minimumBaseline:minBase,coverage,roleCoverage:num(p.roleCoverage),role,groups,recent:recent.map((g,i)=>describe(g,i,'recent')),baseline:baseline.map((g,i)=>describe(g,i,'baseline')),enoughGames:games.length>=num(p.minimumMatches)&&recent.length>=win&&baseline.length>=minBase,cutoffPlayed,additionalCompleteGames,projectionHorizon:horizon,completeStreak,sharedGames:shared.length,lastSharedMatchDate:shared.map(r=>r.date).sort().pop()||'',gk,momCount,momBonus,formEnabled:cfg.form.enabled!==false,smoothingMatches:num(p.smoothingMatches),formLimit:num(p.formLimit),fullFormChange:num(p.fullFormChange)};
}
function auditRun(player,cutoff){
 const latest=abilityLatestContext(),year=cutoff?cutoff.slice(0,4):latest.year,half=cutoff?abilityHalfForDate(year,cutoff):latest.half;
 const result=playerAbilityRecordAtDate(player,year,half,cutoff||'',true),cfg=abilityConfig(),weights=longFormWeights(playerOvrProfile(player,year,cfg).weights);
 const sums=Object.fromEntries(auditAxes.map(k=>[k,auditEvents.reduce((n,e)=>n+e.delta[k],0)]));
 const reconciled=auditAxes.every(k=>Math.abs(result.start[k]+sums[k]-result.career[k])<1e-8)&&auditEvents.every(e=>e.reconciled);
 if(!reconciled)throw Error('능력치 변동 합계 검증에 실패했습니다. 분석 결과를 표시하지 않습니다.');
 auditDays=auditDailyRows(auditEvents,result,weights,cfg);
 return {player,cutoff:result.cutoffDate,result,events:auditEvents,cfg,weights,formDiagnostics:auditFormDiagnostics(player,result,cfg),slumpWeights:GGFCSlump.weights,reconciled,enabled:DB.settings.ability.enabled!==false,
  issues:verifiedRecords().issues,teamIssues:teamPlayerRecordLinks().issues,
  metricLabels:Object.fromEntries(Object.keys(cfg.soccerbee.criteria).map(k=>[k,abilityMetricLabel(k)]))};
}
function loadAuditSoccerBeeModel(url){
 if(self.GGFCSoccerBeeV2Preview)return;
 const module=new URL(url,self.location.href),allowed=new URL('ggfc-soccerbee-v2.js',self.location.href);
 if(module.origin!==allowed.origin||module.pathname!==allowed.pathname||!/^\?v=[a-f0-9]{16}$/.test(module.search))throw Error('SoccerBee V2 계산 파일을 확인해 주세요.');
 importScripts(module.href);
}
self.onmessage=e=>{
 try{
  const m=e.data;
  if(m.type==='init'){DB={settings:{}};liveCounterTeamPlayerRecords=[];auditEvents=[];auditDays=[];auditReport=null;auditCurrent=null;return;}
  if(m.type==='value'){if(m.key==='liveCounterTeamPlayerRecords'){liveCounterTeamPlayerRecords=m.value;return;}const root=m.settings?DB.settings:DB;root[m.key]=m.value;return;}
  if(m.type==='rows'){if(m.key==='liveCounterTeamPlayerRecords'){liveCounterTeamPlayerRecords.push(...m.rows);return;}const root=m.settings?DB.settings:DB;(root[m.key]||=([])).push(...m.rows);return;}
  if(['impact','baseline','rebalance','rebalanceBaseline'].includes(m.type)){
   const compare=m.type==='impact';
   if(m.type!=='baseline')loadAuditSoccerBeeModel(m.v2Url);
   const source=DB;
   // Existing getters normalize settings in memory. Keep those changes inside the replay.
   DB=structuredClone(source);
   try{
    const progress=(done,total)=>self.postMessage({type:'impactProgress',done,total});
    const result=compare?runAbilityImpact(m.cutoff,progress):m.type==='rebalance'?
     runAbilityRebalanceReview(m.cutoff,m.plan,m.reference,m.compareSave,progress):
     runAbilityBaseline(m.cutoff,progress,m.type==='baseline'?'v1':'current');
    self.postMessage({type:m.type+'Result',result});
   }finally{DB=source;}
   return;
  }
  if(m.type==='run'){
   if(DB.settings?.ability?.modelSettings?.liveSoccerBee?.model==='v2')loadAuditSoccerBeeModel(m.v2Url);
   auditEvents=[];auditDays=[];const start=performance.now();auditReport=auditRun(m.player,m.cutoff);
   const {events,result,issues,teamIssues,...meta}=auditReport;
   const axisTotals=Object.fromEntries(auditAxes.map(k=>[k,events.reduce((s,e)=>{for(const row of e.steps){s.up+=Math.max(0,row.delta[k]);s.down+=Math.min(0,row.delta[k]);}return s;},{up:0,down:0})]));
   const {careerRounds,rounds,summary,soccerBeeInitial,longForm,...smallResult}=result;
   const {events:slumpEvents,legacyEvents,recentIds,baselineIds,...smallSlump}=longForm;
   // Event details stay in this idle worker, not in the UI thread.
   self.postMessage({type:'result',report:{...meta,axisTotals,dailySummary:{days:auditDays.length,lossDays:auditDays.filter(d=>d.hasLoss).length,formUp:auditDays.filter(d=>d.formDelta>1e-10).length,formDown:auditDays.filter(d=>d.formDelta< -1e-10).length,slumpUp:auditDays.filter(d=>d.slumpDelta>1e-10).length,slumpDown:auditDays.filter(d=>d.slumpDelta< -1e-10).length},issues:issues.slice(0,50),teamIssues:teamIssues.slice(0,50),issueCount:issues.length+teamIssues.length,result:{...smallResult,soccerBeeInitial:{evaluation:soccerBeeInitial.evaluation},longForm:smallSlump}},workerMs:performance.now()-start});return;
  }
  if(m.type==='page'&&auditReport){
   const rows=auditReport.events.map((e,i)=>({e,i})).filter(({e})=>(!m.eventType||e.type===m.eventType)&&(!m.axis||e.steps.some(s=>Math.abs(s.delta[m.axis])>1e-10))).reverse();
   const pages=Math.max(1,Math.ceil(rows.length/12)),page=Math.max(0,Math.min(pages-1,m.page||0));
   self.postMessage({type:'page',request:m.request,page,pages,total:rows.length,rows:rows.slice(page*12,page*12+12).map(({e,i})=>({i,date:e.date,type:e.type,delta:e.delta}))});return;
  }
  if(m.type==='detail'&&auditReport){
   const event=auditReport.events[m.index];if(event)self.postMessage({type:'detail',request:m.request,event});
  }
  if(m.type==='dailyPage'&&auditReport){self.postMessage(auditDailyPage(m));return;}
  if(m.type==='dayDetail'&&auditReport){
   const day=auditDays.find(d=>d.date===m.date);if(day)self.postMessage({type:'dayDetail',mode:m.mode==='loss'?'loss':'trend',request:m.request,day});
  }
 }catch(error){self.postMessage({type:'error',message:error.message});self.close();}
};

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

function runAbilityBaseline(cutoff,progress,model='v1'){
 const {year,half}=impactPeriod(cutoff),players=abilityPlayers({year,end:cutoff});
 const activeLookup=soccerBeeActiveAbilityBaseMap,priorTrial=abilityRebalanceTrial;
 if(model==='v1'){
  abilityRebalanceTrial={model:'v1'};
  soccerBeeActiveAbilityBaseMap=soccerBeeAbilityBaseMap;
 }
 try{
  const rows=players.map((player,index)=>{
   auditEvents=[];auditCurrent=null;
   const result=playerAbilityRecordAtDate(player,year,half,cutoff);
   progress(index+1,players.length);
   return {player,position:result.position,skills:result.career,display:result.display,
    base:result.baseOvrRaw,current:result.currentOvrRaw,baseDisplay:result.baseOvr,currentDisplay:result.currentOvr,
    form:{modifier:result.form.modifier,ready:result.form.ready===true,reason:result.form.reason||''},
    measurementDates:result.measurementDates};
  });
  return {cutoff,year,half,activeModel:model==='current'?abilityConfig().soccerbee.activeModel:model,rows};
 }finally{
  soccerBeeActiveAbilityBaseMap=activeLookup;abilityRebalanceTrial=priorTrial;
  auditEvents=[];auditCurrent=null;
 }
}

function impactReplay(player,year,half,cutoff,measurementLookup,newRate){
 const previousLookup=soccerBeeActiveAbilityBaseMap,previousRate=abilityDribbleGrowthForDate;
 soccerBeeActiveAbilityBaseMap=measurementLookup;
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
  soccerBeeActiveAbilityBaseMap=previousLookup;abilityDribbleGrowthForDate=previousRate;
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

function impactRank(rows,scenarios=impactScenarios){
 for(const id of scenarios){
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
 const {year,half}=impactPeriod(cutoff);
 const players=abilityPlayers({year,end:cutoff}),cfg=abilityConfig();
 const canonical=soccerBeeCanonicalPlayerMap(),inputIssues=impactInputIssues(cutoff,canonical);
 const v2=cfg.soccerbee.v2||{},engine=self.GGFCSoccerBeeV2Preview;
 const histories=new Map(soccerBeeV2Histories(v2,cutoff).map(row=>[row.player,row]));
 const v1Native=soccerBeeAbilityBaseMap,v1Cache=new Map();
 const v1Lookup=date=>{
  if(!v1Cache.has(date))v1Cache.set(date,v1Native(date));
  return v1Cache.get(date);
 };
 const rows=players.map((player,index)=>{
  const preview=histories.get(player),history=preview?.history||[],measurementsByDate=new Map();
  const v2Lookup=date=>{
   if(!measurementsByDate.has(date)){
    const value=soccerBeeV2MeasurementAtDate(history,date);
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
