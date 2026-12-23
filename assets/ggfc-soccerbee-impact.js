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
 let job=null,report=null,reportKey='',activationBackup=null,savingModel=false,trialDirty=false,trialKey='';

 function snapshot(){
  const records=Object.fromEntries(recordKeys.map(key=>[key,DB[key]||[]]));
  records.roster=records.roster.map(({photo,photoCutout,...row})=>({...row,photo:String(photo||'').trim()?'present':'',photoCutout:''}));
  records.liveCounterTeamPlayerRecords=liveCounterTeamPlayerRecords;
  const settings=Object.fromEntries(settingsKeys.map(key=>[key,DB.settings?.[key]??(key==='ability'||key==='seasons'?{}:[])]));
  return {records,settings};
 }

 function controls(){
  const host=root(),run=host?.querySelector('[data-impact-run]'),cancel=host?.querySelector('[data-impact-cancel]');
  if(!host)return;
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
  for(const button of host.querySelectorAll('[data-rebalance-action]')){
   const action=button.dataset.rebalanceAction;
   button.disabled=!!job||savingModel||(action==='save'&&!canSave)||
    (action==='restore'&&!DB.settings?.ability?.modelSettings?.previousRebalanceTrial);
  }
  host.querySelectorAll('[data-rebalance-ui] input,[data-rebalance-ui] select').forEach(input=>{input.disabled=!!job||savingModel;});
  const state=host?.querySelector('[data-model-status]');
  if(state)state.textContent='현재 운영모델 · '+model.toUpperCase();
  const current=host.querySelector('[data-policy-2026-status]');
  const policySummary=host.querySelector('[data-policy-2026-summary]');
  const policy=host.querySelector('[data-policy-2026]');
  if(current)current.textContent=abilityConfig().soccerbee.policy2026?'2026년 1월 1일부터 적용 중':model==='v2'?'이전 V2 기준 적용 중':'V1 운영 중';
  if(policySummary)policySummary.textContent=abilityConfig().soccerbee.policy2026?
   'DRI·DEF 측정 환산 68~78점 · 드리블 성공당 0.06 / 경기일 0.24 / 연간 3.00':'현재 운영 설정으로 능력치를 계산합니다.';
  if(policy){
   policy.hidden=model!=='v2';policy.disabled=!canSave;
   policy.textContent=abilityConfig().soccerbee.policy2026?'이전 V2 기준 복원':'2026년 기준 다시 적용';
  }
  const backupNow=host.querySelector('[data-policy-2026-backup]');
  if(backupNow)backupNow.disabled=!!job||savingModel;
 }

 function refreshAccess(){
  const host=root();if(!host)return;
  host.hidden=!allowed();
  if(!allowed()){
   if(job){job.terminate();job=null;}
   report=null;reportKey='';activationBackup=null;trialDirty=false;trialKey='';host.replaceChildren();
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

 function trialStatus(message){
  const item=root()?.querySelector('[data-trial-status]');if(item)item.textContent=message;
 }

 function trialFields(plan){
  const form=root().querySelector('[data-rebalance-ui]');
  for(const field of form.querySelectorAll('[data-trial]')){
   field.value=field.dataset.trial.split('.').reduce((value,key)=>value[key],plan);
  }
 }

 function syncTrialFields(){
  const plan=DB.settings?.ability?.modelSettings?.rebalanceTrial||ABILITY_REBALANCE_PRESET;
  const key=JSON.stringify(plan);
  if(!trialDirty&&trialKey!==key){trialFields(plan);trialKey=key;}
 }

 function trialDraft(){
  const form=root().querySelector('[data-rebalance-ui]');
  const read=key=>{const field=form.querySelector('[data-trial="'+key+'"]');return field.type==='number'?field.valueAsNumber:field.value;};
  return {mode:read('mode'),conversionFrom:read('conversionFrom'),driMax:read('driMax'),defMax:read('defMax'),
   dribble:{enabled:true,perSuccess:read('dribble.perSuccess'),dayCap:read('dribble.dayCap'),yearCap:read('dribble.yearCap'),effectiveFrom:read('dribble.effectiveFrom')},
   defense:{rate:read('defense.rate'),dayCap:read('defense.dayCap'),effectiveFrom:read('defense.effectiveFrom'),saveMultiplier:read('defense.saveMultiplier')}};
 }

 function clearTrialReport(){
  if(report?.mode!=='rebalance')return;
  report=null;reportKey='';root().querySelector('[data-impact-output]').replaceChildren();
  status('시험 설정을 변경했습니다. 다시 비교해 주세요.');
 }

 async function trialAction(action){
  if(!allowed()||savingModel||job)return;
  if(action==='compare'){run('rebalance');return;}
  if(action==='backup'){run('rebalanceBaseline');return;}
  if(action==='restore'||action==='default'||action==='load'){
   const settings=DB.settings?.ability?.modelSettings;
   const plan=(action==='restore'?settings?.previousRebalanceTrial:action==='load'?settings?.rebalanceTrial:null)||ABILITY_REBALANCE_PRESET;
   trialFields(plan);trialDirty=action!=='load';clearTrialReport();
   trialStatus(action==='load'?'저장된 시험 설정을 불러왔습니다.':'시험 입력값을 변경했습니다. 비교하거나 시험 설정으로 저장할 수 있습니다.');return;
  }
  if(action!=='save'||!GGFC.canEdit()||GGFC.pending||GGFC.editing)return;
  savingModel=true;controls();trialStatus('시험 설정 공유 저장 중…');
  try{
   const saved=await GGFC.saveAbilityModelSection('rebalance-trial',trialDraft());
   trialDirty=false;syncTrialFields();clearTrialReport();
   trialStatus(saved?'시험 설정을 저장했습니다. 적용 상태는 운영 승인 대기입니다.':'저장된 시험 설정과 동일합니다.');
  }catch(error){if(allowed())trialStatus(error.message);}
  finally{savingModel=false;controls();}
 }

 function trialPanel(){
  const field=(label,key,date=false)=>'<label class="am-field"><span>'+label+'</span><input data-trial="'+key+'" type="'+
   (date?'date" min="2027-01-01':'number" min="0" step="any')+'" required></label>';
  const action=(name,label,primary=false)=>'<button class="btn'+(primary?' primary':'')+'" type="button" data-rebalance-action="'+name+'">'+label+'</button>';
  return '<section class="am-card" data-rebalance-ui><header><h4>DRI·DEF 평가와 경기 성장 시험</h4><span class="am-tag">운영 승인 대기</span></header>'+
   '<p>시험 설정과 비교 결과는 회원 점수에 적용되지 않습니다. 위 평가일을 사용합니다. PAC·PHY의 측정 범위는 68~87입니다. DRI·DEF 측정 하한은 68입니다.</p>'+
   '<div class="am-fields"><label class="am-field"><span>측정값 적용 방식</span><select data-trial="mode">'+
   '<option value="fromDate">과거 점수 유지 · 시행일 이후 측정부터</option><option value="full">전체 측정 이력 재산정</option></select></label>'+
   field('측정 시행일','conversionFrom',true)+field('DRI 측정 상한','driMax')+field('DEF 측정 상한','defMax')+'</div>'+
   '<div class="am-fields">'+field('드리블 성공당','dribble.perSuccess')+field('드리블 경기일 상한','dribble.dayCap')+
   field('드리블 연간 상한','dribble.yearCap')+field('드리블 시행일','dribble.effectiveFrom',true)+'</div>'+
   '<div class="am-fields">'+field('수비성공당','defense.rate')+field('수비성공 일 기본 상한','defense.dayCap')+
   field('선방 시험 배율','defense.saveMultiplier')+field('수비·선방 시행일','defense.effectiveFrom',true)+'</div>'+
   '<div class="sbi-choices">'+action('save','시험 설정 저장')+action('load','저장값 불러오기')+action('default','시험 기본값')+action('restore','이전 시험 설정 복원')+'</div>'+
   '<p data-trial-status role="status" aria-live="polite"></p>'+
   '<div class="sbi-choices"><label>비교 평가모델 <select data-trial-model><option value="current">현재 운영모델</option><option value="v1">V1 참고</option><option value="v2">V2 참고</option></select></label>'+
   '<label><input type="checkbox" data-trial-save-compare> D와 선방 배율 적용 결과도 비교</label>'+
   action('compare','DRI·DEF 시험 비교',true)+action('backup','현재 운영 점수 백업')+'</div></section>';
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

 async function change2026Policy(){
  if(!allowed()||savingModel||job||!GGFC.canEdit()||GGFC.pending||GGFC.editing)return;
  const mode=abilityConfig().soccerbee.policy2026?'legacy':'active';
  const question=mode==='legacy'?'이전 V2 환산 범위와 드리블 요율로 복원할까요?':'2026년 1월 1일부터 새 기준으로 다시 계산할까요?';
  if(!confirm(question))return;
  savingModel=true;controls();status('운영 기준을 저장하고 있습니다…');
  try{
   const saved=await GGFC.saveAbilityModelSection('dri-def-2026',{mode});
   if(allowed())status(saved?(mode==='legacy'?'이전 V2 기준을 복원했습니다.':'2026년 기준을 적용했습니다.'):'현재 운영 기준과 동일합니다.');
  }catch(error){if(allowed())status(error.message);}
  finally{savingModel=false;controls();}
 }

 function render(){
  const host=root();if(!host)return;
  refreshAccess();if(host.hidden)return;
  if(host.firstElementChild){
   syncTrialFields();
   if(report&&JSON.stringify(snapshot())!==reportKey){
    report=null;reportKey='';host.querySelector('[data-impact-output]').replaceChildren();
    status('기록 또는 설정이 바뀌었습니다. 다시 비교해 주세요.');
   }
   return;
  }
  const initial=latestBackupDate();
  host.innerHTML='<header><h3>선수 능력치 운영 기준</h3><span>SoccerBee V2</span></header>'+
   '<p><strong data-policy-2026-status></strong></p><p data-policy-2026-summary></p>'+
   '<div class="sbi-choices"><button class="btn" type="button" data-policy-2026>이전 V2 기준 복원</button>'+
   '<button class="btn" type="button" data-policy-2026-backup>현재 점수 백업</button></div>'+
   '<details><summary>고급 비교 및 시험 설정</summary>'+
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
   trialPanel()+'</details><p data-impact-status role="status" aria-live="polite"></p><div data-impact-output></div>';
  host.onclick=event=>{
   const button=event.target.closest('button');if(!button||!allowed())return;
   if(button.hasAttribute('data-impact-run'))run('impact');
   if(button.hasAttribute('data-impact-backup'))run('baseline');
   if(button.hasAttribute('data-model-activate'))changeOperatingModel('v2');
   if(button.hasAttribute('data-model-restore'))changeOperatingModel('v1');
   if(button.hasAttribute('data-policy-2026'))change2026Policy();
   if(button.hasAttribute('data-policy-2026-backup'))run('rebalanceBaseline');
   if(button.dataset.rebalanceAction)trialAction(button.dataset.rebalanceAction);
   if(button.hasAttribute('data-impact-cancel')&&job){job.terminate();job=null;status('분석을 중단했습니다.');controls();}
   if(button.dataset.impactRow!==undefined&&report){
    const row=report.rows[Number(button.dataset.impactRow)];
    if(row){host.querySelector('[data-impact-detail]').innerHTML=report.mode==='rebalance'?trialDetail(row,report.scenarios):detail(row);host.querySelector('[data-impact-detail]').focus({preventScroll:true});}
   }
  };
  host.querySelector('[data-rebalance-ui]').oninput=event=>{
   if(event.target.hasAttribute('data-trial')){trialDirty=true;trialStatus('저장 전 시험 설정');}
   clearTrialReport();
  };
  syncTrialFields();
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
  const backup=mode==='baseline'||mode==='rebalanceBaseline',rebalance=mode==='rebalance';
  const trial=rebalance?trialDraft():null;
  if(rebalance){const error=validateAbilityRebalanceTrial(trial);if(error){trialStatus(error);return;}}
  if(mode==='baseline')activationBackup=null;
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
   status(backup?'기준값 백업을 계산하고 있습니다…':'같은 기록으로 시나리오를 계산하고 있습니다…');
   worker.onmessage=({data:result})=>{
    if(job!==worker||!allowed())return;
    if(result.type==='error')return finish(result.message);
    if(result.type==='impactProgress'){status('계산 중 · '+result.done+' / '+result.total+'명');return;}
    if(result.type!==mode+'Result')return;
    if(fingerprint!==JSON.stringify(snapshot()))return finish('기록 또는 설정이 바뀌었습니다. 다시 비교해 주세요.');
    if(backup){
     const payload={format:'ggfc-ability-baseline',schemaVersion:1,appVersion:window.GGFC_VERSION,recordStatus,recordRevision:revision,
      exportedAt:new Date().toISOString(),ability:data.settings.ability,...result.result};
     const filename=mode==='baseline'?'GGFC_V1_기준값_'+cutoff+'.json':'GGFC_운영점수_'+payload.activeModel.toUpperCase()+'_'+cutoff+'_rev'+revision+'.json';
     downloadBlob(filename,new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}));
     const playerCount=payload.rows.length;
     if(mode==='baseline'&&playerCount&&Number.isSafeInteger(revision)&&revision===GGFC.recordRevision&&recordStatus==='ready'&&
       GGFC.recordStatus==='ready'&&cutoff===latestBackupDate()){
      activationBackup={filename,cutoff,revision,playerCount,fingerprint};
     }
     return finish(cutoff+' 기준 '+(mode==='baseline'?'V1':'운영 점수')+' 백업 파일을 내려받았습니다.'+
      (mode==='baseline'&&activationBackup?' 저장 위치를 확인한 후 V2를 적용할 수 있습니다.':''));
    }
    report=result.result;reportKey=fingerprint;
    host.querySelector('[data-impact-output]').innerHTML=rebalance?trialSummary(report):summary(report);
    finish(report.cutoff+' 기준 비교 완료');
   };
   worker.onerror=()=>finish('검증 파일을 불러오지 못했습니다. 앱 버전을 확인해 주세요.');
   worker.postMessage({type:'init'});
   for(const [key,value] of Object.entries(data.records))worker.postMessage({type:'value',key,value});
   for(const [key,value] of Object.entries(data.settings))worker.postMessage({type:'value',key,value,settings:true});
   worker.postMessage({type:mode,cutoff,v2Url,plan:trial,reference:host.querySelector('[data-trial-model]').value,
    compareSave:host.querySelector('[data-trial-save-compare]').checked});
  }catch(error){finish(error.message);}
 }

 function table(headers,rows){
  return '<div class="sbi-table" tabindex="0"><table><thead><tr>'+headers.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+
   '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((value,i)=>i===0?'<th scope="row">'+value+'</th>':'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }

 function trialSummary(model){
  const s=model.summary;
  const kpis=[['비교 선수',s.playerCount+'명'],['평균 DRI',delta(s.mean.dri)],['평균 DEF',delta(s.mean.def)],
   ['평균 BASE',delta(s.mean.base)],['평균 CURRENT',delta(s.mean.current)],['최대 상승 / 하락',delta(s.maxIncrease)+' / '+delta(s.maxDecrease)],
   ['순위 변동',s.rankChanges+'명 · 5계단 이상 '+s.rankChanges5+'명'],['DRI·DEF 평가 보류',s.pending+'명']];
  const rows=model.rows.map((row,index)=>{
   const {A,D,E}=row.scenarios;
   return ['<button type="button" class="btn" data-impact-row="'+index+'">'+esc(row.player)+(row.warnings.length?' · 확인':'')+'</button>',
    A.position||'—',delta(row.impact.dri.combined),delta(row.impact.def.combined),delta(row.impact.base.combined),
    delta(row.impact.current.combined),A.rank+'위 → '+D.rank+'위',...(E?[delta(E.current-D.current)]:[])];
  });
  return '<h4>DRI·DEF 비교 결과</h4><p>'+esc(model.cutoff)+' · '+esc(model.model.toUpperCase())+' 지표 · '+
   (model.plan.mode==='full'?'전체 측정 이력 재산정':'측정일 '+esc(model.plan.conversionFrom)+'부터 적용')+'</p>'+
   '<ul class="sbi-legend"><li>A 현재 환산·현재 성장</li><li>B 시험 환산만</li><li>C 시험 성장만</li><li>D 시험 환산과 성장</li>'+
   (model.scenarios.includes('E')?'<li>E D에 선방 시험 배율 추가</li>':'')+'</ul>'+
   '<dl class="sbi-kpis">'+kpis.map(([title,value])=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+
   '<p>요약은 A 대비 D, 선방 추가분은 D 대비 E입니다. 원본 검토 대상 '+s.sourceIssues+'건입니다.</p>'+
   (rows.length?table(['선수','포지션','DRI 변화','DEF 변화','BASE 변화','CURRENT 변화','순위',
    ...(model.scenarios.includes('E')?['선방 추가 CURRENT']:[])],rows):'<p>평가일의 등록 선수가 없습니다.</p>')+
   '<section data-impact-detail tabindex="-1">'+(rows.length?trialDetail(model.rows[0],model.scenarios):'')+'</section>';
 }

 function trialDetail(row,ids){
  const raw=value=>value==null?'—':Number(value).toFixed(8).replace(/\.?0+$/,'');
  const values=(label,read)=>[esc(label),...ids.map(id=>read(row.scenarios[id]))];
  const list=[
   values('SoccerBee 초기 DRI (원값)',s=>raw(s.initial.dri)),values('SoccerBee 초기 DEF (원값)',s=>raw(s.initial.def)),
   values('DRI 재측정',s=>raw(s.retest.dri)),values('DEF 재측정',s=>raw(s.retest.def)),
   values('드리블 성장 (상한 반영)',s=>raw(s.growth.dribble)),values('수비성공 성장 (최종 상한 적용 전)',s=>raw(s.growth.defSuccess)),
   values('선방 성장 (최종 상한 적용 전)',s=>raw(s.growth.saves)),values('DEF 경기 상·하한 조정',s=>raw(s.growth.defClamp)),
   values('최종 DRI · 원값 / 표시',s=>raw(s.skills.dri)+' / '+s.display.dri),values('최종 DEF · 원값 / 표시',s=>raw(s.skills.def)+' / '+s.display.def),
   values('BASE OVR · 원값 / 표시',s=>raw(s.base)+' / '+s.baseDisplay),values('CURRENT OVR · 원값 / 표시',s=>raw(s.current)+' / '+s.currentDisplay),
   values('FORM',s=>s.form.ready?raw(s.form.modifier):'평가 보류 · '+raw(s.form.modifier)),values('순위',s=>s.rank+'위')
  ];
  return '<h4>'+esc(row.player)+' · 시나리오별 능력치</h4>'+table(['항목',...ids],list)+
   table(['A 대비 변화','환산만','성장만','상호작용','동시 적용'],Object.entries(row.impact).map(([key,change])=>[
    key.toUpperCase(),raw(change.conversion),raw(change.growth),raw(change.interaction),raw(change.combined)]))+
   (row.warnings.length?'<ul class="sbi-warnings">'+row.warnings.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul>':'');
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
