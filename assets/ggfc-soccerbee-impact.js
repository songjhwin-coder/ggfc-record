/* Administrator comparison, V1 backup, and operational model control. */
window.GGFCAbilityImpact=(()=>{
 'use strict';
 const axes=['pac','dri','def','phy','sho','pas'];
 const names=['A','B','C','D'];
 const measureAxes=axes.slice(0,4);
 const recordKeys=['matches','attendance','goals','saves','fouls','moms','roster','soccerbee','specials'];
 const settingsKeys=['ability','seasons','teamSquads','appTeamPlayerRecords','goalkeeperEntries'];
 const reasons={'minutes-missing':'측정시간 없음','measurement-missing':'측정값 없음','criteria-missing':'기준 없음',
  'criteria-invalid':'기준 오류','no-observations':'측정 이력 없음'};
 const root=()=>document.getElementById('abilityImpactReview');
 const allowed=()=>typeof admin!=='undefined'&&admin&&GGFC.authorized&&window.GGFC_MEMBER_PREVIEW!==true;
 const number=value=>value==null?'—':Number(value).toFixed(2);
 const delta=value=>{
  if(value==null)return '—';
  const rounded=Number(number(value));
  return (rounded>0?'+':'')+number(rounded);
 };
 const label=key=>({highAccelPerMin:'분당 고강도 가속',decelPerMin:'분당 감속',highDecelPerMin:'분당 고강도 감속'})[key]||abilityMetricLabel(key);
 let job=null,report=null,reportKey='',activationBackup=null,savingModel=false;

 function snapshot(){
  const records=Object.fromEntries(recordKeys.map(key=>[key,DB[key]||[]]));
  records.roster=records.roster.map(({photo,photoCutout,...row})=>({...row,photo:String(photo||'').trim()?'present':'',photoCutout:''}));
  records.liveCounterTeamPlayerRecords=liveCounterTeamPlayerRecords;
  const settings=Object.fromEntries(settingsKeys.map(key=>[key,DB.settings?.[key]??(key==='ability'||key==='seasons'?{}:[])]));
  return {records,settings};
 }

 function controls(){
  const host=root(),run=host?.querySelector('[data-impact-run]'),cancel=host?.querySelector('[data-impact-cancel]');
  const backup=host?.querySelector('[data-impact-backup]');
  const cutoff=host?.querySelector('#impactReviewDate');
  const activate=host?.querySelector('[data-model-activate]'),restore=host?.querySelector('[data-model-restore]');
  const model=abilityConfig().soccerbee.activeModel,canSave=allowed()&&GGFC.canEdit()&&!GGFC.pending&&!GGFC.editing&&!savingModel&&!job;
  if(run)run.disabled=!!job||savingModel;
  if(backup)backup.disabled=!!job||savingModel;
  if(cancel)cancel.disabled=!job;
  if(cutoff)cutoff.disabled=!!job||savingModel;
  if(activate){activate.hidden=model==='v2';activate.disabled=!canSave||!activationBackup||activationBackup.revision!==GGFC.recordRevision;}
  if(restore){restore.hidden=model!=='v2';restore.disabled=!canSave;}
  const state=host?.querySelector('[data-model-status]');
  if(state)state.textContent='현재 운영모델 · '+model.toUpperCase();
 }

 function refreshAccess(){
  const host=root();if(!host)return;
  host.hidden=!allowed();
  if(!allowed()){
   if(job){job.terminate();job=null;}
   report=null;reportKey='';activationBackup=null;host.replaceChildren();
   return;
  }
  controls();
 }

 function status(message){
  const item=root()?.querySelector('[data-impact-status]');if(item)item.textContent=message;
 }

 function latestBackupDate(){
  const today=recordToday(),start=abilityCareerStartDate();
  return [...verifiedRecords().matches,...(DB.soccerbee||[])].map(row=>normDate(row.date))
   .filter(date=>date>=start&&date<=today).sort().at(-1)||today;
 }

 async function changeOperatingModel(model){
  if(!allowed()||savingModel||job||!GGFC.canEdit()||GGFC.pending||GGFC.editing)return;
  const baseline=activationBackup;
  const backupCurrent=()=>baseline&&baseline.revision===GGFC.recordRevision&&GGFC.recordStatus==='ready'&&
   baseline.cutoff===latestBackupDate()&&baseline.fingerprint===JSON.stringify(snapshot());
  if(model==='v2'&&!backupCurrent()){
   activationBackup=null;controls();status('공유 기록 또는 설정이 바뀌었습니다. 최신 기준일로 V1 기준값을 다시 백업해 주세요.');return;
  }
  const prompt=model==='v2'?baseline.filename+' 파일이 다운로드된 것을 확인하셨나요? 확인하면 V2가 회원의 기본 SoccerBee 평가모델이 됩니다.':
   'V1 평가모델로 복원할까요? 현재 저장된 경기·측정 기록으로 능력치를 다시 계산합니다.';
  if(!confirm(prompt))return;
  if(model==='v2'&&!backupCurrent()){
   activationBackup=null;controls();status('최신 V1 기준값을 다시 백업해 주세요.');return;
  }
  savingModel=true;controls();status('운영 평가모델을 저장하고 있습니다…');
  try{
   const draft=model==='v2'?{model,baseline:{revision:baseline.revision,cutoff:baseline.cutoff,playerCount:baseline.playerCount}}:{model};
   const saved=await GGFC.saveAbilityModelSection('soccerbee-live',draft);
   activationBackup=null;
   if(allowed())status(saved?(model==='v2'?'V2를 회원의 기본 평가모델로 적용했습니다.':'V1 평가모델로 복원했습니다.'):'현재 운영모델과 동일합니다.');
  }catch(error){if(allowed())status(error.message);}
  finally{savingModel=false;controls();}
 }

 function render(){
  const host=root();if(!host)return;
  refreshAccess();if(host.hidden)return;
  if(host.firstElementChild){
   if(report&&JSON.stringify(snapshot())!==reportKey){
    report=null;reportKey='';host.querySelector('[data-impact-output]').replaceChildren();
    status('기록 또는 설정이 바뀌었습니다. 다시 비교해 주세요.');
   }
   return;
  }
  const initial=latestBackupDate();
  host.innerHTML='<header><h3>SOCCERBEE V2 IMPACT REVIEW</h3><span>관리자 시뮬레이션</span></header>'+
   '<h4>운영 평가모델</h4><p><strong data-model-status></strong> · V2 분당 지표는 초기 잠정 기준을 적용합니다.</p>'+
   '<div class="sbi-choices"><button class="btn primary" type="button" data-model-activate>V2 운영 적용</button>'+
   '<button class="btn" type="button" data-model-restore>V1로 복원</button></div>'+
   '<p>최신 공유 기록을 받은 상태에서 최신 기준일 '+esc(initial)+'의 V1 백업을 내려받으면 V2를 적용할 수 있습니다. V1 복원은 적용 모델을 전환한 뒤 현재 기록으로 재계산합니다.</p>'+
   '<p>같은 평가일과 기록으로 네 가지 시나리오를 비교합니다. 순위는 CURRENT OVR 원값 기준 공동 순위입니다.</p>'+
   '<div class="sbi-choices"><label for="impactReviewDate">평가일 <input id="impactReviewDate" type="date" min="'+esc(abilityCareerStartDate())+'" max="'+esc(recordToday())+'" value="'+esc(initial)+'"></label>'+
   '<button class="btn primary" type="button" data-impact-run>네 시나리오 비교</button>'+
   '<button class="btn" type="button" data-impact-backup>V1 기준값 백업</button>'+
   '<button class="btn" type="button" data-impact-cancel>분석 중단</button></div>'+
   '<p>기준값 백업에는 선수별 점수와 현재 능력치 설정이 포함됩니다. 원본 경기·측정 기록은 데이터 관리에서 백업할 수 있습니다.</p>'+
   '<ul class="sbi-legend"><li><b>A</b> V1 · 기존 드리블</li><li><b>B</b> V2 · 기존 드리블</li><li><b>C</b> V1 · 신규 드리블</li><li><b>D</b> V2 · 신규 드리블</li></ul>'+
   '<p data-impact-status role="status" aria-live="polite">평가일을 선택해 비교를 시작하세요.</p><div data-impact-output></div>';
  host.onclick=event=>{
   const button=event.target.closest('button');if(!button||!allowed())return;
   if(button.hasAttribute('data-impact-run'))run('impact');
   if(button.hasAttribute('data-impact-backup'))run('baseline');
   if(button.hasAttribute('data-model-activate'))changeOperatingModel('v2');
   if(button.hasAttribute('data-model-restore'))changeOperatingModel('v1');
   if(button.hasAttribute('data-impact-cancel')&&job){job.terminate();job=null;status('분석을 중단했습니다.');controls();}
   if(button.dataset.impactRow!==undefined&&report){
    const row=report.rows[Number(button.dataset.impactRow)];
    if(row){host.querySelector('[data-impact-detail]').innerHTML=detail(row);host.querySelector('[data-impact-detail]').focus({preventScroll:true});}
   }
  };
  host.querySelector('#impactReviewDate').onchange=()=>{
   if(!report)return;
   report=null;reportKey='';host.querySelector('[data-impact-output]').replaceChildren();
   status('평가일을 변경했습니다. 다시 비교해 주세요.');
  };
  controls();
 }

 function run(mode){
  if(job||savingModel||!allowed())return;
  const host=root(),cutoff=host.querySelector('#impactReviewDate').value;
  if(!cutoff){status('평가일을 입력해 주세요.');return;}
  const data=snapshot(),fingerprint=JSON.stringify(data),recordStatus=GGFC.recordStatus,revision=GGFC.recordRevision;
  const backup=mode==='baseline';
  if(backup)activationBackup=null;
  if(!backup){report=null;reportKey='';host.querySelector('[data-impact-output]').replaceChildren();}
  let worker=null;
  const finish=message=>{
   if(job!==worker)return;
   worker?.terminate();job=null;
   if(allowed())status(message);
   controls();
  };
  try{
   const v2Url=document.querySelector('script[src*="ggfc-soccerbee-v2.js?v="]')?.src;
   worker=new Worker(ABILITY_AUDIT_ASSETS.worker,{name:'GGFC SoccerBee impact review'});job=worker;controls();
   status(backup?'현재 운영 설정으로 V1 기준값을 계산하고 있습니다…':'같은 기록을 네 가지 시나리오로 계산하고 있습니다…');
   worker.onmessage=({data:result})=>{
    if(job!==worker||!allowed())return;
    if(result.type==='error')return finish(result.message);
    if(result.type==='impactProgress'){status('계산 중 · '+result.done+' / '+result.total+'명');return;}
    if(result.type!==(backup?'baselineResult':'impactResult'))return;
    if(fingerprint!==JSON.stringify(snapshot()))return finish('기록 또는 설정이 바뀌었습니다. 다시 비교해 주세요.');
    if(backup){
     const payload={format:'ggfc-ability-baseline',schemaVersion:1,appVersion:window.GGFC_VERSION,recordStatus,recordRevision:revision,
      exportedAt:new Date().toISOString(),ability:data.settings.ability,...result.result};
     const filename='GGFC_V1_기준값_'+cutoff+'.json';
     downloadBlob(filename,new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}));
     const playerCount=payload.rows.length;
     if(playerCount&&Number.isSafeInteger(revision)&&revision===GGFC.recordRevision&&recordStatus==='ready'&&
       GGFC.recordStatus==='ready'&&cutoff===latestBackupDate()){
      activationBackup={filename,cutoff,revision,playerCount,fingerprint};
     }
     return finish(cutoff+' 기준 V1 백업 파일을 내려받았습니다.'+(activationBackup?' 저장 위치를 확인한 후 V2를 적용할 수 있습니다.':''));
    }
    report=result.result;reportKey=fingerprint;
    host.querySelector('[data-impact-output]').innerHTML=summary(report);
    finish(report.cutoff+' 기준 비교 완료');
   };
   worker.onerror=()=>finish('검증 파일을 불러오지 못했습니다. 앱 버전을 확인해 주세요.');
   worker.postMessage({type:'init'});
   for(const [key,value] of Object.entries(data.records))worker.postMessage({type:'value',key,value});
   for(const [key,value] of Object.entries(data.settings))worker.postMessage({type:'value',key,value,settings:true});
   worker.postMessage({type:mode,cutoff,v2Url});
  }catch(error){finish(error.message);}
 }

 function table(headers,rows){
  return '<div class="sbi-table" tabindex="0"><table><thead><tr>'+headers.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+
   '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((value,i)=>i===0?'<th scope="row">'+value+'</th>':'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }

 function summary(model){
  const s=model.summary,best=row=>row?row.player+' '+delta(row.delta):'—';
  const measures=[['비교 선수',s.playerCount+'명'],['평균 BASE 변화',delta(s.averageBase)],['평균 CURRENT 변화',delta(s.averageCurrent)],
   ['최대 상승',best(s.maxIncrease)],['최대 하락',best(s.maxDecrease)],['평가 보류',s.pending+'명']];
  const head=['선수','포지션',...measureAxes.flatMap(key=>['V1 '+key.toUpperCase(),'V2 '+key.toUpperCase()]),'BASE 변화','CURRENT 변화','순위 변화'];
  const rows=model.rows.map((row,i)=>{
   const {A,D}=row.scenarios;
   return ['<button type="button" class="btn" data-impact-row="'+i+'">'+esc(row.player)+(row.warnings.length?' · 확인':'')+'</button>',
    row.position||'—',...measureAxes.flatMap(key=>[number(A.skills[key]),number(D.skills[key])]),
    delta(D.base-A.base),delta(D.current-A.current),A.rank+'위 → '+D.rank+'위'];
  });
  return '<h4>종합 영향 <small>A 대비 D</small></h4>'+
   '<dl class="sbi-kpis">'+measures.map(([key,value])=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+
   (s.sourceIssues?'<p>원본 연결·중복 확인 '+s.sourceIssues+'건</p>':'')+
   '<h4>선수별 비교 <small>A와 D 기준</small></h4>'+
   (rows.length?'<p class="sbi-scroll-hint">표를 좌우로 밀어 모든 지표를 볼 수 있습니다.</p>'+table(head,rows):'<p>평가일에 해당하는 선수 명단이 없습니다.</p>')+
   '<section data-impact-detail tabindex="-1">'+(model.rows.length?detail(model.rows[0]):'')+'</section>';
 }

 function detail(row){
  const values=(name,read)=>[esc(name),...names.map(id=>read(row.scenarios[id]))];
  const functions=[...axes.map(key=>values(key.toUpperCase(),s=>number(s.skills[key]))),
   values('BASE OVR',s=>number(s.base)),values('CURRENT OVR',s=>number(s.current)),
   values('FORM',s=>s.form.ready?delta(s.form.modifier):'보류 · '+delta(s.form.modifier)),
   values('순위',s=>s.rank+'위'),
   values('드리블 성공 성장',s=>delta(s.dribble)),
   values('신규 시행분 성장',s=>delta(s.dribbleSteps.filter(step=>step.mode==='new').reduce((sum,step)=>sum+step.amount,0)))];
  const trace=axes.flatMap(key=>[
   values(key.toUpperCase()+' 초기값',s=>number(s.measurementBase[key])),
   values(key.toUpperCase()+' 경기 성장',s=>delta(s.matchGrowth[key])),
   values(key.toUpperCase()+' 재측정',s=>delta(s.retest[key]))
  ]);
  return '<h4>'+esc(row.player)+' · 상세 비교</h4>'+table(['항목',...names],functions)+
   '<details><summary>초기값·기존 경기 성장·재측정</summary>'+table(['항목',...names],trace)+'</details>'+
   '<h4>변경 원인 <small>A 대비 D</small></h4>'+table(['원인','BASE 기여','CURRENT 기여'],row.attribution.map(item=>[esc(item.label),delta(item.base),delta(item.current)]))+
   '<h4>평가 상태와 누락 지표</h4>'+(row.ages?'<p>'+measureAxes.map(key=>{
    const state=row.ages[key],status={evaluated:'평가',retained:'이전 유효값',pending:'보류'}[state.status];
    return esc(key.toUpperCase()+' '+status+(state.scoreDate?' '+state.scoreDate:''));
   }).join(' · ')+'</p>':'<p>SoccerBee 평가 보류</p>')+
   (row.missing.length?'<p>'+row.missing.map(item=>esc(label(item.metric)+' · '+(reasons[item.reason]||item.reason))).join(' / ')+'</p>':'')+
   (row.warnings.length?'<ul class="sbi-warnings">'+row.warnings.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul>':'');
 }

 return Object.freeze({render,refreshAccess});
})();
