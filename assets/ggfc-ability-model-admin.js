/* Administrator SoccerBee evaluation settings and dated dribble policies. */
window.GGFCAbilityModelAdmin=(()=>{
 'use strict';
 const engine=window.GGFCSoccerBeeV2Preview;
 const axes=Object.keys(engine.WEIGHTS);
 const copy=value=>JSON.parse(JSON.stringify(value));
 const orderedJson=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?
  Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
 const same=(a,b)=>orderedJson(a)===orderedJson(b);
 const newV2=()=>copy({weights:engine.WEIGHTS,criteria:engine.PHASE1_CRITERIA});
 const inactiveDribble=()=>({...DRIBBLE_GROWTH_RECOMMENDED,enabled:false});
 const metricLabel=metric=>({highAccelPerMin:'분당 고강도 가속',decelPerMin:'분당 감속',highDecelPerMin:'분당 고강도 감속'})[metric]||abilityMetricLabel(metric);
 const allowed=()=>admin&&GGFC.authorized&&window.GGFC_MEMBER_PREVIEW!==true;
 const drafts={v2:null,dribble:null};
 const dirtySections=new Set();
 let pending=false,mounted=false,mountKey='',dataRef=null;

 function savedSettings(ability={}){
  const config=ability.config||{},stored=ability.modelSettings?.saved||{};
  return {
   v2:stored.v2||config.soccerbee?.v2||null,
   dribble:stored.dribble||{policy:config.dribbleGrowth||null,history:config.dribbleGrowthHistory||[]}
  };
 }

 function validateV2(draft){
  const weightError=engine.validateWeights(draft?.weights);
  if(weightError)throw new Error(weightError);
  const map=draft.criteria;
  if(!map||typeof map!=='object'||Array.isArray(map))throw new Error('V2 절대평가 기준 형식을 확인해 주세요.');
  const metrics=new Set(axes.flatMap(axis=>Object.keys(engine.WEIGHTS[axis])));
  for(const [metric,values] of Object.entries(map)){
   if(!metrics.has(metric)||!Array.isArray(values)||values.length!==5||
     values.some((value,index)=>!Number.isFinite(value)||value<0||(index>0&&value<=values[index-1]))){
    throw new Error('V2 절대평가 기준은 유효한 지표별 오름차순 숫자 5개여야 합니다.');
   }
  }
 }

 function prepareSave(section,draft,ability={},lastCompleted=''){
  const current=savedSettings(ability),config=ability.config||{},model=ability.modelSettings||{};
  if(section==='dri-def-2026'){
   if(!['active','legacy'].includes(draft?.mode)||model.liveSoccerBee?.model!=='v2')throw new Error('V2 운영 상태를 확인해 주세요.');
   if((model.driDef2026==='legacy'?'legacy':'active')===draft.mode)return null;
   return {...ability,modelSettings:{...model,driDef2026:draft.mode}};
  }
  if(section==='rebalance-trial'){
   const error=validateAbilityRebalanceTrial(draft);
   if(error)throw new Error(error);
   const {mode,conversionFrom,driMax,defMax,dribble,defense}=draft;
   const next=copy({mode,conversionFrom,driMax,defMax,dribble:{enabled:true,perSuccess:dribble.perSuccess,
    dayCap:dribble.dayCap,yearCap:dribble.yearCap,effectiveFrom:dribble.effectiveFrom},
    defense:{rate:defense.rate,dayCap:defense.dayCap,effectiveFrom:defense.effectiveFrom,saveMultiplier:defense.saveMultiplier}});
   if(same(model.rebalanceTrial,next))return null;
   return {...ability,modelSettings:{...model,rebalanceTrial:next,
    previousRebalanceTrial:copy(model.rebalanceTrial||ABILITY_REBALANCE_PRESET)}};
  }
  if(section==='soccerbee-live'){
   const live=model.liveSoccerBee;
   if(draft?.model==='v1'){
    if(live?.model!=='v2')return null;
    return {...ability,modelSettings:{...model,liveSoccerBee:{...live,model:'v1'}}};
   }
   if(draft?.model!=='v2')throw new Error('운영 평가모델을 확인해 주세요.');
   if(live?.model==='v2')return null;
   const {revision,cutoff,playerCount}=draft.baseline||{};
   if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(playerCount)||playerCount<1||
     !/^\d{4}-\d{2}-\d{2}$/.test(cutoff||'')||normDate(cutoff)!==cutoff){
    throw new Error('최신 V1 기준값 백업이 필요합니다.');
   }
   const plan=copy(current.v2||newV2());
   validateV2(plan);
   return {...ability,modelSettings:{...model,liveSoccerBee:{schemaVersion:1,model:'v2',plan,baseline:{revision,cutoff,playerCount}}}};
  }
  const saved={...model.saved},previous={...model.previous};
  if(section==='v2'){
   validateV2(draft);
   const next={weights:copy(draft.weights),criteria:copy(draft.criteria)};
   if(current.v2&&same(next,current.v2))return null;
   previous.v2=copy(current.v2||newV2());
   saved.v2=next;
   return {...ability,config:{...config,soccerbee:{...config.soccerbee,activeModel:'v1',v2:next}},
    modelSettings:{...model,saved,previous}};
  }
  if(section!=='dribble'||!draft)throw new Error('저장할 설정을 확인해 주세요.');
  const error=validateDribbleGrowthConfig(draft);
  if(error)throw new Error(error);
  const {enabled,perSuccess,dayCap,yearCap,effectiveFrom}=draft;
  const policy={enabled,perSuccess,dayCap,yearCap,effectiveFrom};
  if(same(policy,current.dribble.policy))return null;
  if(effectiveFrom<=lastCompleted)throw new Error('이미 완료된 경기일의 요율은 변경할 수 없습니다. '+lastCompleted+' 이후 날짜를 선택해 주세요.');
  const historical=[...(Array.isArray(current.dribble.history)?current.dribble.history:[]),current.dribble.policy];
  const priorRates=new Map();
  for(const entry of historical){
   if(entry&&entry.effectiveFrom<=lastCompleted&&!validateDribbleGrowthConfig(entry))priorRates.set(entry.effectiveFrom,entry);
  }
  const history=[...priorRates.values()].sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
  previous.dribble=copy(current.dribble.policy||inactiveDribble());
  saved.dribble={policy,history};
  return {...ability,config:{...config,dribbleGrowth:policy,dribbleGrowthHistory:history},
   modelSettings:{...model,saved,previous}};
 }

 function completedThrough(){
  return verifiedRecords().matches.reduce((latest,m)=>{const date=normDate(m.date);return date>latest?date:latest;},'');
 }

 function restoreDate(date){
  const latest=completedThrough();
  if(!latest||date>latest)return date;
  return new Date(Date.parse(latest)+86400000).toISOString().slice(0,10);
 }

 function fromSaved(section){
  const current=savedSettings(DB.settings?.ability);
  if(section==='v2')return copy(current.v2||newV2());
  return copy(current.dribble.policy||inactiveDribble());
 }

 const root=()=>document.getElementById('abilityModelSettings');
 const button=(action,label,primary=false)=>'<button class="btn'+(primary?' primary':'')+'" type="button" data-action="'+action+'">'+label+'</button>';
 const field=(label,attributes)=>'<label class="am-field"><span>'+label+'</span><input '+attributes+'></label>';
 const format=value=>value==null?'—':String(Number(value.toFixed(3)));
 const modelTag=section=>'<p class="am-status" data-status="'+section+'" role="status" aria-live="polite"></p>';

 function render(force=false){
  const host=root();
  if(!host)return;
  host.hidden=!allowed();
  if(!allowed()){
   if(!GGFC.authorized)discard();
   return;
  }
  const snapshot=DB.settings?.ability;
  const operationalModel=abilityConfig().soccerbee.activeModel.toUpperCase();
  const key=JSON.stringify([savedSettings(snapshot),operationalModel]);
  if(!force&&mounted&&key===mountKey&&dataRef===DB.soccerbee)return;
  const oldPlayer=host.querySelector('#amPlayer')?.value;
  const oldDate=host.querySelector('#amDate')?.value;
  const oldModel=host.querySelector('#amMode')?.value;
  const advanced=host.querySelector('[data-ability-model-advanced]')?.open;
  for(const section of ['v2','dribble'])if(!dirtySections.has(section))drafts[section]=fromSaved(section);
  const model=drafts.v2,rate=drafts.dribble;
  const saved=savedSettings(snapshot);
  const active=abilityDribbleGrowthForDate(abilityConfig(),recordToday());
  const canonical=soccerBeeCanonicalPlayerMap();
  const names=[...new Set((DB.soccerbee||[]).map(row=>canonical[normalizePlayerMatchKey(row.player)]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  const lastMeasurement=(DB.soccerbee||[]).reduce((latest,row)=>{const date=normDate(row.date);return date>latest?date:latest;},'');
  const weights=axes.map(axis=>'<fieldset class="am-axis"><legend>'+axis.toUpperCase()+'</legend>'+Object.keys(engine.WEIGHTS[axis])
   .map(metric=>field(esc(metricLabel(metric))+' <small>%</small>','type="number" min="0" max="100" step="0.01" required data-weight="'+axis+'.'+metric+'" value="'+esc(Number((model.weights?.[axis]?.[metric]*100).toFixed(10))||0)+'"')).join('')+
   '<p data-sum="'+axis+'" class="am-sum"></p></fieldset>').join('');
  host.innerHTML='<details class="am-card" data-ability-model-advanced'+(advanced?' open':'')+'><summary>SoccerBee 지표와 개별 요율 설정</summary>'+
   '<section class="am-card" aria-labelledby="amV2Title"><header><h3 id="amV2Title">SOCCERBEE V2</h3><span class="am-tag">현재 운영모델 · '+operationalModel+'</span></header>'+
   '<p>이 화면은 V2 비교용 설정을 편집합니다. 회원 적용과 V1 복원은 아래 운영 평가모델에서 관리합니다.</p>'+
   '<div class="am-axes">'+weights+'</div>'+
   '<div class="am-actions">'+button('v2-save','V2 설정 저장',true)+button('v2-reload','저장값 다시 불러오기')+button('v2-default','V2 기본값 복원')+button('v2-restore','이전 V2 설정 복원')+'</div>'+modelTag('v2')+
   '<div class="am-preview am-fields"><label class="am-field"><span>평가모델 미리보기</span><select id="amMode"><option value="v1">V1 기존 평가</option><option value="v2">V2 신규 평가</option></select></label>'+
   '<label class="am-field"><span>선수</span><select id="amPlayer">'+(names.length?names.map(name=>'<option>'+esc(name)+'</option>').join(''):'<option value="">측정 기록 없음</option>')+'</select></label>'+
   field('조회 종료일','id="amDate" type="date" value="'+esc(oldDate||lastMeasurement||recordToday())+'"')+button('v2-compare','변경 전후 비교')+'</div>'+
   '<div data-comparison="v2" class="am-result" aria-live="polite"></div></section>'+
   '<section class="am-card" aria-labelledby="amDribbleTitle"><header><h3 id="amDribbleTitle">DRIBBLE GROWTH</h3><span class="am-tag">현재 적용 '+active.perSuccess+' / '+active.dayCap+' / '+active.yearCap+'</span></header>'+
   '<p>'+(saved.dribble.policy?'저장된 시행일 '+esc(saved.dribble.policy.effectiveFrom)+(saved.dribble.policy.enabled?' · 신규 요율 사용':' · 기본 요율 사용'):'신규 요율은 저장 후 지정한 시행일부터 적용됩니다.')+' 완료된 경기일의 요율은 보존됩니다.</p>'+
   '<label class="am-toggle"><input type="checkbox" data-dribble="enabled"'+(rate.enabled?' checked':'')+'> 신규 요율 사용</label>'+
   '<div class="am-fields">'+field('성공 1회 성장값','type="number" min="0" step="any" required data-dribble="perSuccess" value="'+esc(rate.perSuccess)+'"')+
   field('경기일 최대 성장','type="number" min="0" step="any" required data-dribble="dayCap" value="'+esc(rate.dayCap)+'"')+
   field('연간 최대 성장','type="number" min="0" step="any" required data-dribble="yearCap" value="'+esc(rate.yearCap)+'"')+
   field('적용 시작일','type="date" min="2027-01-01" required data-dribble="effectiveFrom" value="'+esc(rate.effectiveFrom)+'"')+'</div>'+
   '<div class="am-actions">'+button('dribble-save','드리블 요율 저장',true)+button('dribble-reload','저장값 다시 불러오기')+
   button('dribble-restore','이전 드리블 설정 복원')+button('dribble-compare','변경 전후 비교')+'</div>'+modelTag('dribble')+
   '<div data-comparison="dribble" class="am-result" aria-live="polite"></div></section></details>';
  if(oldPlayer&&names.includes(oldPlayer))host.querySelector('#amPlayer').value=oldPlayer;
  if(oldModel)host.querySelector('#amMode').value=oldModel;
  host.oninput=onInput;
  host.onclick=onClick;
  mounted=true;dataRef=DB.soccerbee;mountKey=key;
  renderSums();
  for(const section of ['v2','dribble'])message(section,dirtySections.has(section)?'저장 전 변경':'현재 저장값');
  refreshAccess();
 }

 function draftFromInputs(section){
  if(section==='dribble'){
   return Object.fromEntries([...root().querySelectorAll('[data-dribble]')].map(input=>[
    input.dataset.dribble,input.type==='checkbox'?input.checked:input.type==='date'?input.value:input.valueAsNumber
   ]));
  }
  const weights=Object.fromEntries(axes.map(axis=>[axis,{}]));
  for(const input of root().querySelectorAll('[data-weight]')){
   const [axis,metric]=input.dataset.weight.split('.');
   weights[axis][metric]=input.valueAsNumber/100;
  }
  return {weights,criteria:drafts.v2.criteria};
 }

 function message(section,text,error=false){
  const status=root()?.querySelector('[data-status="'+section+'"]');
  if(status){status.textContent=text;status.dataset.error=String(error);}
 }

 function renderSums(){
  for(const axis of axes){
   const total=Object.values(drafts.v2.weights[axis]||{}).reduce((sum,value)=>sum+value,0);
   const status=root()?.querySelector('[data-sum="'+axis+'"]');
   if(status){
    status.textContent='합계 '+(Number.isFinite(total)?Number((100*total).toFixed(4))+'%':'—');
    status.dataset.error=String(!Number.isFinite(total)||Math.abs(total-1)>1e-12);
   }
  }
 }

 function refreshAccess(){
  const host=root();
  if(!host)return;
  host.hidden=!allowed();
  if(!allowed()){
   if(!GGFC.authorized)discard();
   return;
  }
  const canWrite=GGFC.canEdit()&&!GGFC.pending&&!pending;
  const previous=DB.settings?.ability?.modelSettings?.previous;
  for(const section of ['v2','dribble']){
   const save=host.querySelector('[data-action="'+section+'-save"]');
   const restore=host.querySelector('[data-action="'+section+'-restore"]');
   if(save)save.disabled=!canWrite;
   if(restore)restore.disabled=!previous?.[section]||pending;
  }
  host.querySelectorAll('input,select').forEach(input=>input.disabled=pending);
 }

 function discard(){
  dirtySections.clear();drafts.v2=null;drafts.dribble=null;mounted=false;mountKey='';dataRef=null;
  if(root())root().replaceChildren();
 }

 function onInput(event){
  if(!allowed()||pending)return;
  const section=event.target.dataset.weight?'v2':event.target.dataset.dribble?'dribble':'';
  if(!section)return;
  drafts[section]=draftFromInputs(section);
  dirtySections.add(section);
  if(section==='v2')renderSums();
  root().querySelector('[data-comparison="'+section+'"]').replaceChildren();
  message(section,'저장 전 변경');
 }

 function table(headers,rows){
  return '<div class="am-table"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(row=>'<tr>'+row.map((value,index)=>index===0?'<th scope="row">'+esc(value)+'</th>':'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }

 function compareV2(){
  const host=root(),player=host.querySelector('#amPlayer').value,cutoffDate=host.querySelector('#amDate').value;
  if(!player||!cutoffDate)throw new Error('측정 선수를 선택하고 조회 종료일을 입력해 주세요.');
  const v1All=soccerBeeAbilityBaseMap(cutoffDate),v1=v1All[player];
  if(host.querySelector('#amMode').value==='v1')return table(['능력치','V1 초기값'],axes.map(axis=>[axis.toUpperCase(),format(v1?.[axis])]));
  const cfg=abilityConfig(),stored=fromSaved('v2');
  const options={dayRows:soccerBeeDayRows,existingCriteria:cfg.soccerbee.criteria,
   resolvePlayer: name=>normalizePlayerMatchKey(name)===normalizePlayerMatchKey(player)?player:'',
   startDate:abilityCareerStartDate(),cutoffDate,v1ByPlayer:v1All};
  const evaluate=plan=>engine.evaluate(DB.soccerbee,{...options,weights:plan.weights,previewCriteria:plan.criteria})[0];
  validateV2(drafts.v2);
  const before=evaluate(stored),after=evaluate(drafts.v2);
  const status={evaluated:'평가',retained:'최근 유효값',pending:'보류'};
  return table(['능력치','V1 초기값','저장된 V2','변경 후 V2','V2 증감','변경 후 관측'],axes.map(axis=>{
   const detail=after?.evaluationStatus[axis];
   const difference=Number.isFinite(after?.[axis])&&Number.isFinite(before?.[axis])?after[axis]-before[axis]:null;
   const source=detail?status[detail.status]+(detail.scoreDate?' · '+detail.scoreDate:'')+' · '+Math.round(after.measurementCoverage[axis]*100)+'%':'—';
   return [axis.toUpperCase(),format(v1?.[axis]),format(before?.[axis]),format(after?.[axis]),format(difference),source];
  }))+'<p>V2 분당 지표 기준은 Phase 1 잠정값입니다.</p>';
 }

 function compareDribble(){
  const next=drafts.dribble,error=validateDribbleGrowthConfig(next);
  if(error)throw new Error(error);
  const before=abilityDribbleGrowthForDate(abilityConfig(),next.effectiveFrom);
  const after=next.enabled?next:DRIBBLE_GROWTH;
  const growth=abilityGrowthRate(75);
  const point=(policy,count)=>format(Math.min(count*policy.perSuccess*growth,policy.dayCap,policy.yearCap,Math.max(0,abilityConfig().scoreMax-75)));
  return '<p>DRI 75 · 성장률 '+format(growth)+'배 · 해당 연도 잔여 한도가 충분한 경기일 예시</p>'+
   table(['성공 횟수','저장된 요율','변경 후'],[1,2,3,4,5].map(count=>[count+'회',point(before,count),point(after,count)]));
 }

 async function onClick(event){
  const action=event.target.closest('button[data-action]')?.dataset.action;
  if(!action||!allowed()||pending)return;
  const [section,operation]=action.split('-');
  try{
   if(operation==='compare'){
    drafts[section]=draftFromInputs(section);
    root().querySelector('[data-comparison="'+section+'"]').innerHTML=section==='v2'?compareV2():compareDribble();
    return;
   }
   if(operation==='save'){
    drafts[section]=draftFromInputs(section);
    dirtySections.add(section);
    pending=true;refreshAccess();message(section,'공유 저장 중…');
    const changed=await GGFC.saveAbilityModelSection(section,drafts[section]);
    dirtySections.delete(section);render(true);message(section,changed?'설정 저장 완료':'저장된 값과 동일합니다.');
    return;
   }
   if(operation==='reload'){dirtySections.delete(section);render(true);GGFC.resumeAfterAppearanceDraft();return;}
   const previous=DB.settings?.ability?.modelSettings?.previous?.[section];
   if(operation==='restore'&&!previous)return;
   drafts[section]=operation==='default'?newV2():copy(previous);
   if(section==='dribble')drafts.dribble.effectiveFrom=restoreDate(drafts.dribble.effectiveFrom);
   dirtySections.add(section);render(true);message(section,'복원 후보 · 저장하면 적용됩니다.');
  }catch(error){message(section,error.message,true);}
  finally{pending=false;refreshAccess();}
 }

 return {render,refreshAccess,discard,prepareSave,get dirty(){return dirtySections.size>0;}};
})();
