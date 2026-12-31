/* GGFC sync: retain v3.18.4 wire schema; application version is declared below. */
const GGFC = (() => {
  const ADMIN_LOGIN_ID='ggfc-admin@example.com';
  let loginBusy=false,passwordBusy=false;
  const state={checking:true,ready:false,serverSeen:false,connected:false,authorized:false,user:null,revision:0,dirty:false,saving:false,busy:0,conflict:false,serial:0,latest:null,hasLatest:false,error:'',status:'공유 기록을 확인하고 있습니다…',savedAt:null,authGeneration:0};
  let database=null,auth=null,dataRef=null,readTimer=null,saveTimer=null,editLease=false;
  let started=false,connectionPromise=null,lastSnapshotText=null,cacheSavedAt=null,cacheWarning='';
  let initialLoadPending=true;
  let recordCacheDB=null,cacheWrite=0;
  let appearanceConflict=false;
  const CACHE_VERSION=2,CACHE_MAX_AGE=180*86400000;
  const hasSettingsDraft=()=>!!((typeof GGFCPlayerPhotos!=='undefined'&&GGFCPlayerPhotos.dirty)||window.GGFCStartup?.dirty||window.GGFCMusicSettings?.dirty||window.GGFCStadiumTheme?.dirty||window.GGFCAppearance?.dirty||window.GGFCSoccerBeeRoster?.dirty||window.GGFCMatchRecords?.cloudEditing||(typeof squadAppearanceDirty!=='undefined'&&squadAppearanceDirty)||(typeof menuSettingsDirty!=='undefined'&&menuSettingsDirty)||(typeof careerFrameSettingsDirty!=='undefined'&&careerFrameSettingsDirty)||(typeof analysisStartSettingsDirty!=='undefined'&&analysisStartSettingsDirty)||(typeof cardDesignSettingsDirty!=='undefined'&&cardDesignSettingsDirty));
  const hasAbilityModelDraft=()=>!!window.GGFCAbilityModelAdmin?.dirty;
  function discardSettingsDraft(){if(typeof GGFCPlayerPhotos!=='undefined')GGFCPlayerPhotos.discard();window.GGFCStartup?.discard();window.GGFCMusicSettings?.discard();window.GGFCStadiumTheme?.discard();window.GGFCAppearance?.discard();window.GGFCSoccerBeeRoster?.discard();window.GGFCThumbnail?.discard();window.GGFCMatchRecords?.discard();if(typeof squadAppearanceDirty!=='undefined'){squadAppearanceDirty=false;squadAppearanceDraft=null;}if(typeof menuSettingsDirty!=='undefined'){menuSettingsDirty=false;menuEditorDraft=null;}if(typeof cardDesignSettingsDirty!=='undefined')cardDesignSettingsDirty=false;if(typeof careerFrameSettingsDirty!=='undefined')careerFrameSettingsDirty=false;if(typeof analysisStartSettingsDirty!=='undefined')analysisStartSettingsDirty=false;}
  const matchCounterDefaults=Object.freeze({sot:0,keyPass:0,dribbleSuccess:0,defSuccess:0,saves:0});
  const fields=['matches','attendance','goals','saves','fouls','moms','specials','roster','soccerbee'];
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const copy=v=>JSON.parse(JSON.stringify(v));
  function safeObject(v){
    if(!v || typeof v!=='object' || Array.isArray(v))return false;
    return true;
  }
  function inspect(v){
    if(!v || typeof v!=='object')return;
    Object.keys(v).forEach(k=>{if(['__proto__','prototype','constructor'].includes(k))throw new Error('허용되지 않는 데이터 키입니다.');inspect(v[k]);});
  }
  function normalizeDB(raw,strict=false){
    if(!safeObject(raw))throw new Error('기록 데이터는 JSON 객체여야 합니다.');
    inspect(raw);
    if(strict && (!own(raw,'matches')||!own(raw,'roster')))throw new Error('GGFC JSON 내보내기 파일을 선택해 주세요.');
    const result={};
    for(const k of fields){
      let v=raw[k];
      if(v==null)v=[];
      if(!Array.isArray(v)){
        if(safeObject(v)&&Object.keys(v).every(x=>/^\d+$/.test(x)))v=Object.keys(v).sort((a,b)=>+a-+b).map(x=>v[x]);
        else throw new Error(k+' 목록 형식이 올바르지 않습니다.');
      }
      if(v.length>100000 || v.some(x=>x!=null&&!safeObject(x)))throw new Error(k+' 목록을 확인해 주세요.');
      result[k]=v.filter(x=>x!=null).map(copy);
    }
    if(raw.settings!=null&&!safeObject(raw.settings))throw new Error('설정 형식이 올바르지 않습니다.');
    result.settings=copy(raw.settings||{});
    return result;
  }
  function transformKeys(value,decode=false){
    if(Array.isArray(value))return value.map(v=>transformKeys(v,decode));
    if(!safeObject(value))return value;
    const result={};
    for(const [key,v] of Object.entries(value)){
      let k=key;
      if(decode && k.startsWith('~')){
        try {const bytes=Uint8Array.from(atob(k.slice(1).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));k=new TextDecoder().decode(bytes);}catch(e){throw new Error('공유 데이터 키를 읽을 수 없습니다.');}
      } else if(!decode && (k.startsWith('~')||/[.#$\[\]\/\u0000-\u001F\u007F]/.test(k))){
        k='~'+btoa(String.fromCharCode(...new TextEncoder().encode(k))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      }
      if(['__proto__','prototype','constructor'].includes(k))throw new Error('허용되지 않는 데이터 키입니다.');
      result[k]=transformKeys(v,decode);
    }
    return result;
  }
  function merge(raw){
    if(!raw)return normalizeDB({});
    const value=raw.meta?.keyEncoding==='base64url-v1'?transformKeys(raw,true):raw;
    return normalizeDB({...value.records,...value.players,settings:value.settings||{}});
  }
  function split(data,revision,uid,timestamp){
    const clean=normalizeDB(data),records={},players={};
    fields.forEach(k=>(['roster','soccerbee'].includes(k)?players:records)[k]=clean[k]);
    const encoded=transformKeys({records,players,settings:{...clean.settings,matchCounterDefaults}});
    // The reserved Firebase .sv sentinel must reach the SDK unchanged.
    encoded.meta={version:'3.18.4',revision,updatedBy:uid,savedAt:timestamp,keyEncoding:'base64url-v1'};
    return encoded;
  }
  function cacheKey(){return 'ggfc-v318-public:'+String((window.GGFC_CONFIG||{}).databaseURL||'');}
  function canEdit(){return !passwordBusy && window.GGFC_MEMBER_PREVIEW!==true && state.authorized && state.ready && state.serverSeen && state.connected && navigator.onLine!==false && !state.conflict && !state.error;}
  function refreshUI(){
    const box=document.querySelector('#cloudStatus'),line=document.querySelector('#cloudStatusText');
    if(!box||!line)return;
    let message=state.status;
    if(state.error)message=state.error;
    else if(state.conflict)message='다른 관리자의 수정이 있습니다. 미저장 내용을 내려받은 뒤 서버 기록을 다시 받아 주세요.';
    else if(state.saving)message='회원에게 공유 저장 중… 완료 표시 후 닫아 주세요.';
    else if(state.dirty)message='아직 공유되지 않은 변경이 있습니다. 서버 연결 후 저장을 다시 시도해 주세요.';
    else if(navigator.onLine===false)message=state.ready?'오프라인 · 마지막 저장 기록':'오프라인 · 저장된 기록이 없습니다.';
    else if(state.ready&&!state.serverSeen&&state.checking)message='저장된 기록 표시 중 · 최신 기록 확인 중…';
    else if(state.ready&&!state.connected)message='연결 끊김 · 마지막으로 받은 기록입니다. 다시 연결되면 자동 갱신합니다.';
    box.dataset.state=(state.error||state.conflict)?'error':(state.dirty||!state.connected||!state.serverSeen)?'pending':'ready';
    if(state.error&&state.ready)message=(navigator.onLine===false?'오프라인 · 마지막 저장 기록':'저장된 기록 표시 중 · ')+state.error;
    if(cacheWarning&&!state.serverSeen)message+=' · '+cacheWarning;
    line.textContent=message;
    line.title=cacheSavedAt?'이 기기에 저장된 시각: '+new Date(cacheSavedAt).toLocaleString('ko-KR'):'';
    const show=(id,v)=>{const el=document.querySelector(id);if(el)el.hidden=!v;};
    show('#cloudRetry',state.dirty && !state.saving && !state.conflict && state.authorized);
    show('#cloudDownload',state.dirty||editLease||hasSettingsDraft()||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending);show('#cloudReload',state.conflict||!!state.error);
    const login=document.querySelector('#memberLogin');if(login)login.textContent=state.user?'로그아웃':'관리자 로그인';
    document.querySelectorAll('.member-admin').forEach(el=>el.hidden=!state.authorized||window.GGFC_MEMBER_PREVIEW===true);
    window.GGFCOperator?.refreshUI();
    window.GGFCAdminPassword?.refreshUI();
    window.GGFCPublicCounters?.refreshUI();
    window.GGFCMatchRecords?.refreshPermissions();
    window.GGFCSharedRecordStatus?.refreshAdminAccess();
    window.GGFCAppearance?.render();
    window.GGFCAbilityModelAdmin?.refreshAccess();
    window.GGFCAbilityImpact?.refreshAccess();
    window.GGFCHome?.syncStatus();
  }
  function status(text){state.status=text;refreshUI();}
  function adoptWire(raw,fromCache=false){
    state.revision=Number(raw?.meta?.revision)||0;state.savedAt=raw?.meta?.savedAt||null;
    state.ready=true;state.error='';
    lastSnapshotText=JSON.stringify(raw);
    if(!fromCache)cacheSnapshot(raw);
    acceptAppearance(raw,fromCache);
  }
  function acceptAppearance(raw,fromCache=false){
    window.GGFCAppearance?.accept(raw?.settings?.appearance,fromCache);
  }
  function applySnapshot(raw,first=false,fromCache=false){
    const next=merge(raw);
    DB=Object.assign(blankDB(),next);if(typeof v319CareerCache!=='undefined')v319CareerCache={};
    adoptWire(raw,fromCache);
    window.GGFCStartup?.configure(DB.settings?.startupScreen);
    ensureAbilityData();
    if(first){latestDbPeriodSignature='';applyLatestDbPeriodDefaults(true);}
    else applyLatestDbPeriodDefaults(false);
    // receive() defers live updates while a settings form is being edited.
    // Otherwise, stale editor caches must not hide freshly received settings.
    repAdminDrafts={};
    try{performance.mark(fromCache?'ggfc-cache-render-start':'ggfc-live-render-start');}catch(e){}
    const date=state.savedAt?new Date(state.savedAt):null;
    const stamp=date&&!isNaN(date.getTime())?date.toLocaleString('ko-KR'):'';
    status(fromCache?'최근 기록 표시 중 · 최신 데이터 확인 중…':raw?'공유 기록 최신 상태'+(stamp?' · '+stamp:''):'등록된 공유 기록이 없습니다. 관리자에게 기록 등록을 요청해 주세요.');
    if(first&&typeof applyMenuStartup==='function')applyMenuStartup();
    renderAll();
    window.GGFCMatchRecords?.onDatabaseChanged();
    try{performance.mark(fromCache?'ggfc-cache-ready':'ggfc-data-ready');}catch(e){}
    if(typeof playerCardHistoryState!=='undefined' && playerCardHistoryState && document.querySelector('#playerCardMask')?.classList.contains('on')){
      openPlayerCard(playerCardHistoryState.player,playerCardHistoryState.query);
    }
  }
  // Transactions bump the shared revision even when only presentation settings change.
  function appearanceOnlyUpdate(raw){
    if(!lastSnapshotText||!raw?.meta)return false;
    const data=wire=>{
      const {appearance,...settings}=wire.settings||{};
      return {records:wire.records,players:wire.players,settings};
    };
    const prior=JSON.parse(lastSnapshotText);
    return !!prior&&JSON.stringify(data(raw))===JSON.stringify(data(prior));
  }
  function applyAppearanceSnapshot(raw){
    DB.settings={...DB.settings};
    if(own(raw.settings||{},'appearance'))DB.settings.appearance=copy(raw.settings.appearance);
    else delete DB.settings.appearance;
    adoptWire(raw);
    status('공유 기록 최신 상태');
  }
  function applyIncoming(raw){
    if(state.ready&&appearanceOnlyUpdate(raw))applyAppearanceSnapshot(raw);
    else applySnapshot(raw,!state.ready);
  }
  function receive(raw){
    clearTimeout(readTimer);state.checking=false;state.latest=raw;state.hasLatest=true;state.serverSeen=true;
    const rev=Number(raw?.meta?.revision)||0;
    if(state.dirty||state.saving||state.busy||editLease||hasSettingsDraft()||hasAbilityModelDraft()){
      if(!state.saving && rev!==state.revision)state.conflict=true;
      refreshUI();return;
    }
    try{
      if(appearanceConflict&&!hasSettingsDraft()&&!hasAbilityModelDraft()){
        state.conflict=false;
        appearanceConflict=false;
      }
      if(state.ready&&JSON.stringify(raw)===lastSnapshotText){
        state.error='';cacheSnapshot(raw);acceptAppearance(raw);status('최신 기록 · 변경 없음');
        try{performance.mark('ggfc-data-ready');}catch(e){}
        finishInitialLoad();
        return;
      }
      applyIncoming(raw);
      finishInitialLoad();
    }catch(e){state.error='공유 기록을 읽지 못했습니다: '+e.message;finishInitialLoad(true);refreshUI();}
  }
  function resumeAfterAppearanceDraft(){
    const queued=state.hasLatest&&Number(state.latest?.meta?.revision||0)!==state.revision;
    if(queued&&!state.dirty&&!state.saving&&!state.busy&&!editLease&&!hasSettingsDraft()&&!hasAbilityModelDraft()&&state.conflict){
      appearanceConflict=false;
      state.conflict=false;
      receive(state.latest);
    }else refreshUI();
  }
  function markChanged(){
    if(!canEdit())return false;
    state.dirty=true;state.serial++;editLease=false;refreshUI();
    clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush(),300);
    return true;
  }
  async function flush(options){
    const appearance=window.GGFCAppearance?.normalize(options?.appearance);
    if(options?.appearance&&!appearance)return false;
    if(state.saving||state.busy||!canEdit()||(appearance?state.dirty||editLease:!state.dirty))return false;
    const uid=state.user?.uid;
    if(!uid)return false;
    const serial=state.serial, expected=state.revision;
    let value;
    try{
      if(!appearance)value=split(DB,expected+1,uid,firebase.database.ServerValue.TIMESTAMP);
      if(value&&new TextEncoder().encode(JSON.stringify(value)).length>8*1024*1024)throw new Error('기록 크기가 8 MB를 넘습니다. 사진은 이미지 URL로 등록해 주세요.');
    }catch(e){state.error='공유 저장 실패: '+e.message;refreshUI();return false;}
    state.saving=true;refreshUI();
    const slow=setTimeout(()=>{if(state.saving){state.status='서버 응답을 기다리고 있습니다.';document.querySelector('#cloudStatusText').textContent='공유 저장 응답 대기 중 · 창을 닫지 말고 연결을 확인해 주세요.';}},12000);
    try{
      const result=await dataRef.transaction(current=>{
        const actual=Number(current?.meta?.revision)||0;
        if(actual!==expected)return undefined;
        if(appearance){
          const previous=current||split(blankDB(),0,uid,firebase.database.ServerValue.TIMESTAMP);
          return {...previous,settings:{...previous.settings,appearance},
            meta:{...previous.meta,revision:expected+1,updatedBy:uid,savedAt:firebase.database.ServerValue.TIMESTAMP}};
        }
        const next=copy(value);
        // Preserve historical metadata not owned by the record editor.
        if(current?.adminLog)next.adminLog=current.adminLog;
        return next;
      },undefined,false);
      if(!result.committed){state.conflict=true;appearanceConflict=!!appearance;return false;}
      const raw=result.snapshot.val();
      state.revision=Number(raw.meta.revision);state.savedAt=raw.meta.savedAt;
      if(!state.hasLatest || Number(state.latest?.meta?.revision||0)<=state.revision){state.latest=raw;state.hasLatest=true;}
      if(appearance)applyAppearanceSnapshot(raw);
      else{
        cacheSnapshot(raw);
        acceptAppearance(raw);
        if(serial===state.serial){
          lastSnapshotText=JSON.stringify(raw);
          state.dirty=false;state.error='';
          try{localStorage.removeItem(KEY);}catch(e){}
          status('공유 저장 완료 · 회원 화면에 자동 반영됩니다.');
          toast('공유 저장 완료');
        }
      }
      // A different administrator may commit immediately after our transaction.
      if(state.hasLatest && Number(state.latest?.meta?.revision)>state.revision){
        if(state.dirty)state.conflict=true;
        else applyIncoming(state.latest);
      }
      return true;
    }catch(e){
      const reason=/permission/i.test(String(e.code||''))?'관리자 비밀번호로 다시 로그인하고 공유 권한을 확인해 주세요.':e.message;
      if(appearance){
        if(state.hasLatest&&Number(state.latest?.meta?.revision||0)>state.revision)state.conflict=true;
        throw new Error(reason);
      }
      state.error='공유 저장 실패 · '+reason;return false;
    }
    finally{clearTimeout(slow);state.saving=false;refreshUI();if(state.dirty&&canEdit())saveTimer=setTimeout(()=>flush(),300);}
  }
  async function reload(){
    if(state.saving){toast('공유 저장이 끝난 뒤 다시 시도해 주세요.');return;}
    if((state.dirty||editLease||hasSettingsDraft()||hasAbilityModelDraft()||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending)&&!confirm('미저장 변경을 버리고 서버 기록을 다시 받을까요?'))return;
    if(!dataRef){location.reload();return;}
    try{
      const snap=await dataRef.get();
      state.dirty=false;state.conflict=false;appearanceConflict=false;state.error='';editLease=false;discardSettingsDraft();repAdminDrafts={};
      window.GGFCAbilityModelAdmin?.discard();
      state.latest=snap.val();state.hasLatest=true;state.serverSeen=true;applySnapshot(snap.val(),true);
    }catch(e){state.error='서버 기록을 받지 못했습니다. 연결과 설정을 확인해 주세요.';refreshUI();}
  }
  async function saveAbilityModelSection(section,draft){
    if(!admin||!canEdit()||!state.user?.uid||!dataRef)throw new Error('관리자 인증과 서버 연결을 확인해 주세요.');
    if(state.dirty||state.saving||state.busy||editLease||hasSettingsDraft()||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending)throw new Error('다른 설정의 미저장 변경을 먼저 처리해 주세요.');
    const expected=state.revision,uid=state.user.uid,generation=state.authGeneration;
    if(section==='soccerbee-live'&&draft?.model==='v2'&&draft.baseline?.revision!==expected){
      throw new Error('공유 기록이 바뀌었습니다. 최신 V1 기준값을 다시 백업해 주세요.');
    }
    const latestDate=verifiedRecords().matches.reduce((latest,m)=>{const date=normDate(m.date);return date>latest?date:latest;},'');
    const prepare=window.GGFCAbilityModelAdmin.prepareSave;
    if(!prepare(section,draft,DB.settings?.ability,latestDate))return false;
    state.saving=true;refreshUI();
    try{
      const timestamp=firebase.database.ServerValue.TIMESTAMP;
      let unchanged=false;
      const result=await dataRef.transaction(current=>{
        unchanged=false;
        if(!canEdit()||state.authGeneration!==generation||Number(current?.meta?.revision||0)!==expected)return undefined;
        const wire=current||split(blankDB(),0,uid,timestamp);
        const ability=prepare(section,draft,wire.settings?.ability,latestDate);
        if(!ability){unchanged=true;return undefined;}
        return {...wire,settings:{...wire.settings,ability},meta:{...wire.meta,revision:expected+1,updatedBy:uid,savedAt:timestamp}};
      },undefined,false);
      if(!result.committed){
        if(unchanged)return false;
        if(state.authGeneration===generation)state.conflict=true;
        throw new Error('설정을 저장하지 못했습니다. 최신 서버 기록과 관리자 권한을 확인해 주세요.');
      }
      const raw=result.snapshot.val();
      if(state.authGeneration===generation){
        if(!state.hasLatest||Number(state.latest?.meta?.revision||0)<=Number(raw.meta.revision)){state.latest=raw;state.hasLatest=true;}
        applySnapshot(raw);
      }
      return true;
    }finally{state.saving=false;refreshUI();}
  }
  function authError(message){const el=document.querySelector('#pwErr');el.textContent=message;el.classList.add('on');}
  function clearPassword(){
    const input=document.querySelector('#adminPassword');
    if(input){input.value='';input.type='password';}
    const show=document.querySelector('#pwShow');
    if(show){show.textContent='보기';show.setAttribute('aria-pressed','false');}
  }
  function closeLogin(){
    if(loginBusy)return;
    clearPassword();document.querySelector('#mask').classList.remove('on');
    document.querySelector('#lockBtn').focus();
  }
  function togglePassword(){
    const input=document.querySelector('#adminPassword'),show=document.querySelector('#pwShow');
    const visible=input.type==='password';input.type=visible?'text':'password';
    show.textContent=visible?'숨기기':'보기';show.setAttribute('aria-pressed',String(visible));input.focus();
  }
  async function signIn(){
    if(passwordBusy){toast('관리자 비밀번호 변경을 마친 뒤 다시 시도하세요.');return false;}
    if(loginBusy)return false;
    if(!auth){authError('공유 서버 연결 설정을 먼저 완료해 주세요.');return false;}
    const input=document.querySelector('#adminPassword'),ok=document.querySelector('#pwOk'),cancel=document.querySelector('#pwCancel');
    const password=input.value;
    if(!password){authError('관리자 비밀번호를 입력해 주세요.');input.focus();return false;}
    document.querySelector('#pwErr').classList.remove('on');
    loginBusy=true;clearPassword();input.disabled=true;ok.disabled=true;cancel.disabled=true;ok.textContent='확인 중…';
    document.querySelector('#adminLoginForm').setAttribute('aria-busy','true');
    try{
      // The login ID is fixed internally; only the password is entered on screen.
      // Passwords are checked by Firebase, never stored in HTML or application data.
      await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
      const credential=await auth.signInWithEmailAndPassword(ADMIN_LOGIN_ID,password);
      return await onUser(credential.user);
    }catch(e){
      const messages={
        'auth/invalid-credential':'비밀번호를 확인해 주세요. 처음 사용하는 경우 초기 비밀번호 등록도 확인해 주세요.',
        'auth/invalid-login-credentials':'비밀번호를 확인해 주세요. 처음 사용하는 경우 초기 비밀번호 등록도 확인해 주세요.',
        'auth/wrong-password':'비밀번호가 올바르지 않습니다.',
        'auth/user-not-found':'관리자 비밀번호가 아직 등록되지 않았습니다. 배포 안내의 초기 설정을 확인해 주세요.',
        'auth/user-disabled':'관리자 로그인이 중지되어 있습니다. Firebase의 관리자 계정을 확인해 주세요.',
        'auth/operation-not-allowed':'초기 설정에서 이메일/비밀번호 로그인을 사용 설정해 주세요.',
        'auth/too-many-requests':'로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.',
        'auth/network-request-failed':'인터넷 연결을 확인하고 다시 시도해 주세요.',
        'auth/unauthorized-domain':'배포 주소를 Firebase 인증의 승인된 도메인에 추가해 주세요.'
      };
      authError(messages[e.code]||'로그인하지 못했습니다. 연결 상태와 초기 설정을 확인해 주세요.');
      return false;
    }finally{
      loginBusy=false;clearPassword();input.disabled=false;ok.disabled=false;cancel.disabled=false;ok.textContent='로그인';
      document.querySelector('#adminLoginForm').setAttribute('aria-busy','false');
      if(document.querySelector('#mask').classList.contains('on'))input.focus();
    }
  }
  async function loginOrLogout(){
    if(passwordBusy){toast('관리자 비밀번호 변경을 마친 뒤 다시 시도하세요.');return;}
    if(loginBusy)return;
    if(state.user){
      if(state.saving){toast('공유 저장 완료 후 로그아웃해 주세요.');return;}
      if((state.dirty||editLease||hasSettingsDraft()||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending)&&!confirm('공유하지 않은 변경이 있습니다. 로그아웃하면 서버 기록으로 돌아갑니다. 계속할까요?'))return;
      try{
        await auth.signOut();
        state.user=null;state.authorized=false;state.dirty=false;state.conflict=false;appearanceConflict=false;editLease=false;discardSettingsDraft();setAdmin(false);
        if(state.hasLatest)applySnapshot(state.latest,true);
        clearPassword();toast('로그아웃했습니다. 회원 열람 모드입니다.');
      }catch(e){toast('로그아웃하지 못했습니다. 다시 시도해 주세요.');}
    }else{
      clearPassword();document.querySelector('#pwErr').classList.remove('on');document.querySelector('#mask').classList.add('on');
      document.querySelector('#adminPassword').focus();
    }
  }
  async function onUser(user){
    const generation=++state.authGeneration;
    const changed=state.user?.uid!==user?.uid;
    if(!user){state.user=null;state.authorized=false;setAdmin(false);refreshUI();return false;}
    if(changed){state.user=user;state.authorized=false;setAdmin(false);refreshUI();}
    try{
      const token=await user.getIdTokenResult();
      if(generation!==state.authGeneration)return state.authorized;
      const valid=token.claims?.email===ADMIN_LOGIN_ID && token.claims?.firebase?.sign_in_provider==='password';
      if(!valid){
        state.authorized=false;state.user=null;setAdmin(false);refreshUI();
        await auth.signOut();
        if(document.querySelector('#mask').classList.contains('on'))authError('관리자 비밀번호로 다시 로그인해 주세요.');
        return false;
      }
      const first=!state.authorized;
      state.user=user;state.authorized=true;
      if(first)setAdmin(true);
      clearPassword();document.querySelector('#mask').classList.remove('on');
      if(first)toast('관리자 모드로 로그인했습니다.');
      refreshUI();return true;
    }catch(e){
      if(generation!==state.authGeneration)return false;
      state.authorized=false;setAdmin(false);refreshUI();
      authError('관리자 로그인을 확인하지 못했습니다. 비밀번호로 다시 로그인해 주세요.');
      return false;
    }
  }

  function adminPasswordStatus(){
    if(!state.authorized||typeof admin==='undefined'||!admin||window.GGFC_MEMBER_PREVIEW===true||!auth?.currentUser||auth.currentUser.uid!==state.user?.uid||auth.currentUser.email!==ADMIN_LOGIN_ID)return {allowed:false,reason:'관리자 모드로 로그인한 뒤 사용할 수 있습니다.'};
    if(passwordBusy)return {allowed:false,reason:'관리자 비밀번호를 변경하고 있습니다…'};
    if(loginBusy)return {allowed:false,reason:'로그인 확인이 끝난 뒤 다시 시도하세요.'};
    if(!canEdit())return {allowed:false,reason:'관리자 인증과 서버 연결을 확인하세요. 연결 후 변경할 수 있습니다.'};
    if(state.dirty||state.saving||state.busy||editLease||hasSettingsDraft()||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending)return {allowed:false,reason:'기록·설정의 변경 내용을 먼저 저장하거나 취소한 뒤 비밀번호를 변경하세요.'};
    return {allowed:true,reason:''};
  }
  async function changeAdminPassword(currentPassword,newPassword){
    const permission=adminPasswordStatus();if(!permission.allowed)throw Object.assign(new Error(permission.reason),{code:'ggfc/password-change-blocked'});
    if(typeof currentPassword!=='string'||!currentPassword||currentPassword.length>4096)throw Object.assign(new Error('현재 비밀번호를 입력하세요.'),{code:'ggfc/password-invalid'});
    if(typeof newPassword!=='string'||newPassword.length<8||newPassword.length>128)throw Object.assign(new Error('새 비밀번호는 8~128자로 입력하세요.'),{code:'ggfc/password-invalid'});
    if(currentPassword===newPassword)throw Object.assign(new Error('현재 비밀번호와 다른 새 비밀번호를 입력하세요.'),{code:'ggfc/password-invalid'});
    const user=auth.currentUser;passwordBusy=true;state.busy++;refreshUI();
    try{
      const credential=firebase.auth.EmailAuthProvider.credential(ADMIN_LOGIN_ID,currentPassword);
      await user.reauthenticateWithCredential(credential);
      if(!state.authorized||!admin||window.GGFC_MEMBER_PREVIEW===true||auth.currentUser?.uid!==user.uid||state.user?.uid!==user.uid)throw Object.assign(new Error('관리자 인증이 변경되었습니다. 다시 로그인하세요.'),{code:'ggfc/password-change-blocked'});
      await user.updatePassword(newPassword);
      return true;
    }finally{
      passwordBusy=false;state.busy=Math.max(0,state.busy-1);
      // A password change never writes the record DB. Apply records received while the Auth request was running.
      if(state.hasLatest&&Number(state.latest?.meta?.revision)>state.revision&&!state.dirty&&!state.saving&&!state.busy&&!editLease&&!hasSettingsDraft()&&!window.GGFCThumbnail?.dirty&&!window.GGFCOperator?.pending){try{state.conflict=false;applySnapshot(state.latest);}catch(e){state.error='공유 기록을 읽지 못했습니다: '+e.message;}}
      refreshUI();
    }
  }

  function installGuards(){
    const selectors='#v-thumbnail,#v-photos,#v-cardsettings,#v-screensettings,#startupSettingsPanel,#squadAppearancePanel,#v-menus,#v-abilityguide,#v-data,#v-rep,#v-abilitycfg,#seasonPanel,#soccerbeeUpload,#soccerbeeClear,#abilitySystemEnabled,#logoFilepick,#filepick,#soccerbeeFilepick';
    for(const type of ['click','change','input'])document.addEventListener(type,e=>{
      // Preview is read-only; its own handler still requires an authenticated administrator.
      if(type==='click'&&e.target.closest?.('button[data-menu-preview]'))return;
      if(e.target.closest?.('#abilityImpactReview'))return;
      if(type==='click'&&e.target.closest?.('#appearanceCancel'))return;
      if(type==='click'&&e.target.closest?.('#abilityModelSettings button[data-action$="-reload"]'))return;
      if(e.target.closest?.('#v-thumbnail')&&!e.target.closest?.('[data-operator-admin]')&&(window.GGFCOperator?.canModify?.()||(e.target.closest?.('#ytReconnect')&&window.GGFCOperator?.canUse())))return;
      if(e.target.closest?.(selectors) && !canEdit()){
        e.preventDefault();e.stopImmediatePropagation();toast('관리자 인증과 서버 연결을 확인해 주세요.');
      } else if(type==='input' && state.authorized && !e.target.closest?.('#abilityModelSettings') && e.target.id!=='repAdminYear' && e.target.closest?.('#v-rep,#v-abilitycfg,#seasonPanel,#displayNameManagerCard'))editLease=true;
    },true);
    for(const id of ['filepick','soccerbeeFilepick','logoFilepick']){
      const el=document.querySelector('#'+id), handler=el.onchange;
      el.onchange=async e=>{
        if(!canEdit()){e.target.value='';return;}
        state.busy++;
        const backup=copy(DB);
        try{
          await handler(e);
          if(!canEdit() && JSON.stringify(DB)!==JSON.stringify(backup)){
            state.dirty=true;state.serial++;
            if(!state.authorized)state.error='관리자 권한이 변경되었습니다. 불러온 내용은 미저장 파일로 내려받을 수 있습니다.';
          }
        }catch(err){DB=backup;toast('불러오기 실패: '+err.message);}
        finally{
          state.busy--;
          if(state.hasLatest && Number(state.latest?.meta?.revision||0)!==state.revision)state.conflict=true;
          refreshUI();if(state.dirty&&!state.conflict)flush();
        }
      };
    }
    window.addEventListener('beforeunload',e=>{if(passwordBusy||state.dirty||state.saving||editLease||hasSettingsDraft()||window.GGFCMatchRecords?.dirty||window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending){e.preventDefault();e.returnValue='';}});
  }
  function openRecordCache(){
    if(!recordCacheDB)recordCacheDB=new Promise((resolve,reject)=>{
      const request=indexedDB.open('ggfc-record-cache',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('기기 저장소가 사용 중입니다.'));
    }).catch(error=>{recordCacheDB=null;throw error;});
    return recordCacheDB;
  }
  async function recordCache(mode,key,item){
    const db=await openRecordCache();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('snapshots',mode),store=tx.objectStore('snapshots');
      const request=mode==='readonly'?store.get(key):store.put(item,key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  function cacheSnapshot(raw){
    const savedAt=Date.now();
    const key=cacheKey(), write=++cacheWrite;
    const item={cacheVersion:CACHE_VERSION,savedAt,appVersion:window.GGFC_VERSION||'3.25.40',snapshot:raw};
    try{
      localStorage.setItem(key,JSON.stringify(item));
      cacheSavedAt=savedAt;cacheWarning='';
    }catch(e){
      let previous;
      try{previous=localStorage.getItem(key);}catch(ignore){}
      cacheWarning='기기 저장공간 부족 또는 저장 제한 · 현재 기록은 정상 표시';
      recordCache('readwrite',key,item).then(()=>{
        if(write!==cacheWrite)return;
        // Keep the previous entry until the fallback commits, and preserve writes from other tabs.
        try{if(localStorage.getItem(key)===previous)localStorage.removeItem(key);}catch(ignore){}
        cacheSavedAt=savedAt;cacheWarning='';refreshUI();
      }).catch(()=>{});
    }
  }
  function validEnvelope(raw){
    return raw===null||(safeObject(raw)&&['records','players','settings','meta'].some(k=>own(raw,k))&&
      (raw.records==null||safeObject(raw.records))&&(raw.players==null||safeObject(raw.players))&&
      (raw.meta==null||safeObject(raw.meta)));
  }
  function applyCachedRecord(item){
    let raw=item;
    if(safeObject(item)&&own(item,'cacheVersion')){
      if(item.cacheVersion!==CACHE_VERSION||!Number.isFinite(item.savedAt)||item.savedAt<=0||item.savedAt>Date.now()+86400000||Date.now()-item.savedAt>CACHE_MAX_AGE||!own(item,'snapshot'))throw Error('캐시 형식 또는 보관기간');
      raw=item.snapshot;
    }
    if(!validEnvelope(raw))throw Error('캐시 구조');
    // Use the same complete validation for either browser store before replacing the displayed data.
    merge(raw);
    cacheSavedAt=item?.savedAt||null;
    const error=state.error;
    applySnapshot(raw,true,true);
    state.error=error;
  }
  async function showCachedSnapshot(){
    const key=cacheKey();
    try{
      const saved=localStorage.getItem(key);
      if(saved){applyCachedRecord(JSON.parse(saved));return;}
    }catch(e){
      try{localStorage.removeItem(key);}catch(ignore){}
      cacheWarning='저장된 기록을 확인할 수 없어 서버에서 다시 받습니다.';
    }
    try{
      const item=await recordCache('readonly',key);
      if(item!==undefined&&!state.ready)applyCachedRecord(item);
    }catch(e){
      cacheWarning='저장된 기록을 확인할 수 없어 서버에서 다시 받습니다.';
    }
  }
  async function finishInitialLoad(useCache=false){
    if(!initialLoadPending)return;
    initialLoadPending=false;
    clearTimeout(readTimer);
    try{
      if(useCache&&!state.ready){
        await showCachedSnapshot();
        refreshUI();
      }
    }finally{
      document.documentElement.classList.remove('ggfc-awaiting-data');
    }
  }
  async function loadFirebaseModules(){
    async function part(name,available){
      if(available())return;
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');let done=false;
        const finish=err=>{if(done)return;done=true;clearTimeout(timer);script.onload=script.onerror=null;if(err){script.remove();reject(err);}else resolve();};
        const failed=()=>finish(new Error('연결 모듈을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'));
        const timer=setTimeout(failed,12000);
        script.src='https://www.gstatic.com/firebasejs/10.12.2/firebase-'+name+'-compat.js';
        script.onload=()=>available()?finish():failed();script.onerror=failed;document.head.appendChild(script);
      });
    }
    await part('app',()=>!!window.firebase?.initializeApp);
    // Wait for both attempts before allowing a retry, even if one fails first.
    const results=await Promise.allSettled([part('auth',()=>!!window.firebase?.auth),part('database',()=>!!window.firebase?.database)]);
    const failed=results.find(x=>x.status==='rejected');if(failed)throw failed.reason;
  }
  async function connect(){
    if(dataRef||connectionPromise||navigator.onLine===false)return connectionPromise;
    const config=window.GGFC_CONFIG||{};
    if(!/^https:\/\/[a-z0-9.-]+\.(?:firebaseio\.com|firebasedatabase\.app)\/?$/i.test(config.databaseURL||''))return;
    state.checking=true;state.error='';refreshUI();
    connectionPromise=(async()=>{
      try{
        await loadFirebaseModules();
        const app=firebase.apps.length?firebase.app():firebase.initializeApp(config);
        database=app.database();auth=app.auth();dataRef=database.ref('ggfc/v3');
        database.ref('.info/connected').on('value',snap=>{state.connected=snap.val()===true;refreshUI();});
        auth.onIdTokenChanged(onUser);
        dataRef.on('value',snap=>receive(snap.val()),e=>{state.checking=false;state.error='공유 기록 접근 실패 ('+String(e.code||'오류')+'). 관리자는 Realtime Database 규칙과 주소를 확인해 주세요.';finishInitialLoad(true);refreshUI();});
      }catch(e){clearTimeout(readTimer);state.checking=false;state.error='Firebase 연결 실패: '+e.message;finishInitialLoad(true);refreshUI();}
      finally{connectionPromise=null;}
    })();
    return connectionPromise;
  }
  async function start(){
    if(started)return;started=true;
    installGuards();
    document.querySelector('#cloudRetry').onclick=()=>{state.error='';refreshUI();flush();};
    document.querySelector('#cloudReload').onclick=reload;
    document.querySelector('#cloudDownload').onclick=()=>{
      const draft=copy(DB);
      if(typeof GGFCPlayerPhotos!=='undefined'&&GGFCPlayerPhotos.dirty&&GGFCPlayerPhotos.draft)draft.settings.playerPhotos=GGFCPlayerPhotos.draft;
      if(editLease && document.querySelector('#v-rep')?.classList.contains('on') && repAdminYear){
        const season=captureRepresentativeAdminDraft(repAdminYear);
        if(season){draft.settings.seasons=draft.settings.seasons||{};draft.settings.seasons[repAdminYear]=season;}
      }
      if(editLease && document.querySelector('#v-abilitycfg')?.classList.contains('on')){
        draft.settings.ability={...draft.settings.ability,config:readAbilityConfigForm()};
      }
      if(editLease && document.querySelector('#v-screensettings')?.classList.contains('on')){
        if(document.querySelector('#posterVenueInput'))draft.settings.posterVenue=document.querySelector('#posterVenueInput').value.trim();
        draft.settings.display={brandTitle:document.querySelector('#brandTitleInput').value.trim(),leagueA:document.querySelector('#leagueANameInput').value.trim(),leagueB:document.querySelector('#leagueBNameInput').value.trim()};
      }
      if(typeof careerFrameSettingsDirty!=='undefined'&&careerFrameSettingsDirty){
        const form=readCareerFrameSettingsForm();draft.settings.careerFrameThresholds=form.thresholds;draft.settings.careerFrameRequiredCounts=form.counts;draft.settings.careerFrameDesigns=form.designs;
      }
      if(typeof analysisStartSettingsDirty!=='undefined'&&analysisStartSettingsDirty)draft.settings.analysisStartPlayer=document.getElementById('analysisStartPlayer').value;
      if(typeof menuSettingsDirty!=='undefined'&&menuSettingsDirty&&menuEditorDraft){draft.settings.menuNavigation=JSON.parse(JSON.stringify(menuEditorDraft.navigation));draft.settings.menuVisibility={...menuEditorDraft.visibility};draft.settings.mobileSwipe=mobileSwipeSettings(menuEditorDraft.mobileSwipe);}
      if(typeof squadAppearanceDirty!=='undefined'&&squadAppearanceDirty&&squadAppearanceDraft)draft.settings.squadAppearance=normalizeSquadAppearance(squadAppearanceDraft);
      if(window.GGFCStartup?.dirty&&window.GGFCStartup.draft)draft.settings.startupScreen=window.GGFCStartup.draft;
      if(window.GGFCMusicSettings?.draft)draft.settings.backgroundMusic=window.GGFCMusicSettings.draft;
      if(window.GGFCMusicSettings?.volumeDraft)draft.settings.audioVolumes=window.GGFCMusicSettings.volumeDraft;
      if(window.GGFCStadiumTheme?.draft)draft.settings.stadiumTheme=window.GGFCStadiumTheme.draft;
      if(window.GGFCAppearance?.draft)draft.settings.appearance=window.GGFCAppearance.draft;
      const soccerBeeDraft=window.GGFCSoccerBeeRoster?.draft;
      if(soccerBeeDraft)draft.settings.soccerbeeMeasurement=soccerBeeDraft;
      if(window.GGFCThumbnail?.dirty&&window.GGFCThumbnail.draft)draft.settings.youtubeThumbnail=window.GGFCThumbnail.draft;
      download('GGFC_미저장기록.json',JSON.stringify(draft,null,2),'application/json');
    };
    const config=window.GGFC_CONFIG||{};
    // The server result may select a view whose renderer is in a later deferred script.
    if(document.readyState!=='complete')await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
    if(!/^https:\/\/[a-z0-9.-]+\.(?:firebaseio\.com|firebasedatabase\.app)\/?$/i.test(config.databaseURL||'')){
      state.error='공유 기록 연결 준비 중입니다. 관리자에게 연결 설정을 요청해 주세요.';
      document.querySelector('#authInfo').textContent='firebase-config.js에 Realtime Database의 databaseURL을 입력해 주세요. 자세한 순서는 배포 안내를 확인해 주세요.';
      finishInitialLoad();refreshUI();return;
    }
    refreshUI();
    window.addEventListener('offline',()=>{
      state.connected=false;
      state.checking=false;
      finishInitialLoad(true);
      refreshUI();
    });
    window.addEventListener('online',()=>{refreshUI();connect();});
    if(navigator.onLine===false){
      state.checking=false;finishInitialLoad(true);refreshUI();return;
    }
    readTimer=setTimeout(()=>{
      if(state.serverSeen)return;
      state.checking=false;
      finishInitialLoad(true);
      if(state.ready)state.status='서버 응답 지연 · 마지막으로 받은 기록입니다.';
      else state.error='공유 기록을 받지 못했습니다. 인터넷 연결과 Firebase 설정을 확인하고 다시 받아 주세요.';
      refreshUI();
    },12000);
    await connect();

  }
  function publicCounterContext(){
    const records=Number(state.latest?.meta?.revision)===state.revision?state.latest?.records:null;
    return {ref:database?database.ref('ggfc/teamCounterRecords/v1'):null,revision:state.revision,records,ready:!!records&&state.ready&&state.serverSeen&&state.connected&&!state.dirty&&!state.saving&&!state.conflict&&!state.error&&navigator.onLine!==false};
  }
  let mixedImportPending=false;
  function tournamentStorageContext(){
    const enabled=window.GGFC_CONFIG?.tournamentStorageEnabled===true;
    return {enabled,ref:enabled&&database?database.ref(GGFCTournamentStorage.path):null,
      publicRef:enabled&&database?database.ref(GGFCTournamentStorage.publicPath):null,
      update:enabled&&database?values=>database.ref().update(values):null,
      online:!mixedImportPending&&state.connected&&navigator.onLine!==false,canWrite:canEdit()&&!state.dirty&&!state.saving,
      uid:state.user?.uid,leagueRevision:state.revision,timestamp:window.firebase?.database?.ServerValue?.TIMESTAMP};
  }
  function prepareMixedLeague(candidate,expected){
    const approved=tournamentStorageContext();
    if(!approved.uid||state.revision!==expected||state.latest?.meta?.revision!==expected){
      throw Object.assign(new Error('검토 중 공유 리그 기록이 변경됐습니다. 파일을 다시 열어 주세요.'),{code:'LEAGUE_CONFLICT'});
    }
    const league=split(candidate,expected+1,approved.uid,approved.timestamp);
    if(state.latest.adminLog)league.adminLog=state.latest.adminLog;
    if(new TextEncoder().encode(JSON.stringify(league)).length>8*1024*1024){
      throw new Error('리그 기록 크기가 8 MiB를 넘습니다. 사진은 이미지 URL로 등록해 주세요.');
    }
    return league;
  }
  async function commitMixedImport(candidate,batch){
    const approved=tournamentStorageContext();
    if(!approved.enabled||!approved.online||!approved.canWrite||state.busy||editLease||hasSettingsDraft()||
       window.GGFCThumbnail?.dirty||window.GGFCOperator?.pending){
      throw new Error('관리자 권한과 서버 연결, 미저장 변경을 확인해 주세요.');
    }
    const expected=batch.leagueRevision, uid=approved.uid;
    if(!uid||uid!==batch.uid||state.revision!==expected||state.latest?.meta?.revision!==expected){
      throw Object.assign(new Error('검토 중 공유 리그 기록이 변경됐습니다. 파일을 다시 열어 주세요.'),{code:'LEAGUE_CONFLICT'});
    }
    const {updates,valid}=GGFCTournamentStorage.assembleMixedUpdate(prepareMixedLeague(candidate,expected),batch);
    if(!valid)throw Object.assign(new Error('통합 저장 용량이 15 MiB를 넘습니다.'),{code:'MIXED_TOO_LARGE'});
    mixedImportPending=true;state.saving=true;refreshUI();
    try{
      // Firebase validates every child revision and applies all paths or rejects the entire update.
      await database.ref().update(updates);
    }catch(error){
      if(/permission/i.test(String(error.code||''))){
        throw Object.assign(new Error('통합 저장이 거부됐습니다. 권한 또는 최신 저장 버전을 확인한 뒤 파일을 다시 열어 주세요.'),{code:'MIXED_REJECTED'});
      }
      throw error;
    }finally{
      mixedImportPending=false;state.saving=false;refreshUI();
    }
    // Ignore the SDK's optimistic event while the update is pending. Apply the server-confirmed revision here.
    if(Number(state.latest?.meta?.revision)>expected)receive(state.latest);
    return {message:'정규리그와 챔스 통합 저장 완료'};
  }
  return {saveAbilityModelSection,commitMixedImport,prepareMixedLeague,tournamentStorageContext,publicCounterContext,matchCounterDefaults,
    get authorizedUid(){return state.authorized?state.user?.uid:'';},
    get recordRevision(){return state.revision;},get recordStatus(){
    const offline=navigator.onLine===false;
    if(state.ready)return offline||state.error||!state.connected||!state.serverSeen?'cached':'ready';
    return offline?'offline':state.error?'unavailable':'loading';
  },get editing(){return editLease||hasSettingsDraft()||hasAbilityModelDraft()||!!window.GGFCThumbnail?.dirty||!!window.GGFCOperator?.pending;},get authorized(){return state.authorized;},get pending(){return state.dirty||state.saving||state.busy>0;},canEdit,adminPasswordStatus,changeAdminPassword,get passwordChanging(){return passwordBusy;},normalizeDB,split,merge,transformKeys,refreshUI,start,markChanged,flush,receive,reload,resumeAfterAppearanceDraft,signIn,loginOrLogout,closeLogin,togglePassword};
})();
window.GGFC_VERSION='3.25.150';
