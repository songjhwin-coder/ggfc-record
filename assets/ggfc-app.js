
/* =====================================================================
   GGFC 기록 관리 시스템 — 단일 HTML 앱
   데이터: matches / attendance / goals / saves / fouls / moms / specials
   ===================================================================== */
const KEY = "ggfc-v318-admin-draft:" + ((window.GGFC_CONFIG||{}).databaseURL||"unconfigured");
/* 대표승점 설정은 전체 경기 DB와 별도로 한 번 더 저장한다.
   로고/사진 데이터 등으로 전체 DB가 커져 localStorage 저장이 실패해도
   구간 설정만큼은 독립적으로 보존하고 다음 실행 때 자동 복구한다. */
const REP_SETTINGS_KEY = KEY + "-representative-settings-v2";
const REP_SETTINGS_YEAR_PREFIX = KEY + "-representative-season-";
const TEAM_COLORS = ["#5E9FE8","#EAC26B","#72BC8F","#BF8EDA","#DE9255","#DF84A8","#4FB9C9","#E97366"];

const DEF_DB = { matches:[], attendance:[], goals:[], saves:[], fouls:[], moms:[], soccerbee:[], specials:[], roster:[], settings:{seasons:{},teamLogos:{},teamNames:{},leagueLogos:{A:"",B:""},headerLogo:"",display:{brandTitle:"GGFC",leagueA:"슈퍼리그",leagueB:"챌린지리그"},ability:{enabled:true}} };
const blankDB = () => JSON.parse(JSON.stringify(DEF_DB));
let DB = blankDB();
let admin = false, comp = "ALL", calRef = new Date(), selDay = null, chemSel = "", chemYear = "ALL", chemDepth = 2;
let seasonYear = "ALL", half = "ALL", dashDate = "", chemOther = "", monthlyMetric = "g";
let repAdminYear = "";
let abilityYear = "", abilityHalf = "H1", abilityAsOfDate = "";
// 화면 정렬 상태만 보관한다. 원본 DB 및 공유 설정에는 저장하지 않는다.
let abilitySort = {key:"currentOvr", direction:"desc"};
const ABILITY_SORT_FIELDS = [["player","선수명"],["currentOvr","CURRENT OVR"],["ovr","BASE OVR"],["pac","PAC"],["sho","SHO"],["pas","PAS"],["dri","DRI"],["def","DEF"],["phy","PHY"]];
const NAME_COLLATOR_KO = new Intl.Collator("ko", {numeric:true, sensitivity:"variant"});
let recordMode = "LATEST", recordYear = "", recordDate = "", recordStart = "", recordEnd = "", recordSegment = "ALL";
/* 대시보드 랭킹 5종과 상대전적은 종합 누적기록과 독립된 조회기간을 사용합니다. */
let rankingRangeMode = "", rankingRangeYear = "", rankingRangeStart = "", rankingRangeEnd = "", rankingRangeSegment = "ALL";
let h2hRangeMode = "", h2hRangeYear = "", h2hRangeStart = "", h2hRangeEnd = "", h2hRangeSegment = "ALL";
let latestDbPeriodSignature = "";
/* 대표승점 관리자 화면의 미저장 입력을 반기별로 보존한다. 저장 직후 재렌더링이나 조회기간 자동동기화가 실행되어도 입력한 하반기 날짜가 기본값으로 되돌아가지 않도록 한다. */
let repAdminDrafts = {};

/* V3.25.23: one derived record view for every calculation. Raw DB is never rewritten. */
let verifiedRecordCache=null;
function invalidateVerifiedRecords(){menuAbilityCache=null;slumpAppearanceCache=null;verifiedRecordCache=null;teamPlayerRecordCache=null;v319CareerCache={};}
function verifiedFixtureKey(m){
 const round=String(m.round||'').trim(),no=String(m.no||'').trim();
 return JSON.stringify([normDate(m.date),isLeagueFamilyComp(m.comp)?'LEAGUE':compCompact(m.comp),round,no,[String(m.home||'').trim(),String(m.away||'').trim()].sort(),round||no?'':String(m.id)]);
}
function recordToday(){return new Date(Date.now()+9*3600000).toISOString().slice(0,10);}
function matchScore(value){
 if(value===null||value===undefined||typeof value==='boolean'||String(value).trim()==='')return null;
 const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
}
function readMatchScore(value,label='경기 점수'){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const score=matchScore(value);if(score===null)throw new Error(label+': 0 이상의 정수 또는 빈칸을 입력하세요.');return score;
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
function verifiedMatchId(id){return verifiedRecords().aliases.get(String(id))||'';}
function verifiedKeeperEntries(includePending=false){
 const aliases=includePending?verifiedRecords().allAliases:verifiedRecords().aliases;
 const seen=new Set();return (DB.settings?.goalkeeperEntries||[]).map(r=>({...r,id:aliases.get(String(r.id))||''})).filter(r=>{if(!r.id)return false;const key=JSON.stringify([r.id,r.team,r.text]);if(seen.has(key))return false;seen.add(key);return true;});
}
function recordCalculationNotice(){
 const blocked=verifiedRecords().issues.filter(r=>r.blocked);let box=document.getElementById('recordCalculationNotice');
 if(!box){box=document.createElement('div');box.id='recordCalculationNotice';box.className='note';box.setAttribute('role','status');document.querySelector('main')?.prepend(box);}
 box.hidden=!blocked.length;box.textContent='기록 충돌 '+blocked.length+'경기는 계산에서 제외되어 있습니다. 관리자가 원본 경기·선수 기록을 확인해야 합니다.';
}

/* ---------- utils ---------- */
const $ = s => document.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const esc = s => String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const num = v => { const n = parseFloat(String(v??"").replace(/[^0-9.\-]/g,"")); return isNaN(n)?0:n; };
const pct = (a,b) => b? Math.round(a/b*1000)/10 : 0;
function compareNamesKo(a,b){
  const left=String(a??"").normalize("NFKC").trim(), right=String(b??"").normalize("NFKC").trim();
  return NAME_COLLATOR_KO.compare(left,right) || (left<right?-1:left>right?1:0);
}
function toast(m){ const t=$("#toast"); t.textContent=m+(GGFC.pending?' · 공유 저장 대기':''); t.classList.add("on"); clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove("on"),2200); }
function teamColor(name){ const ts=teamList(); const i=ts.indexOf(name); return TEAM_COLORS[(i<0?0:i)%TEAM_COLORS.length]; }
function ymd(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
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

/* ---------- storage ---------- */
function representativeSeasonPayload(y,source){
  const raw=source||((DB.settings&&DB.settings.seasons&&DB.settings.seasons[y])||{});
  /* 저장 시에는 현재 DB에 들어 있는 시즌 설정을 우선 사용한다.
     seasonCfg()는 읽기/표시용 정규화에만 사용하고, 저장 직후 사용자가 지정한 날짜·완료 상태가
     자동분할 값으로 다시 바뀌지 않도록 원본 설정을 보존한다. */
  const c=seasonCfg(y);
  const counts=raw.repCounts||c.repCounts||{};
  const segs=raw.repSegments||{};
  const h1Source=Array.isArray(segs.H1)?segs.H1:c.repSegments.H1;
  const h2Source=Array.isArray(segs.H2)?segs.H2:c.repSegments.H2;
  const normalizeSegs=(arr,count,fallback)=>Array.from({length:Math.max(1,Math.min(4,count))},(_,i)=>{
    /* 한쪽 반기 DOM/저장 배열이 일시적으로 짧아도 다른 반기 저장값을 기본분할로 리셋하지 않는다. */
    const x=(Array.isArray(arr)?arr[i]:null)||(Array.isArray(fallback)?fallback[i]:null)||{};
    return {
      s:normDate(x.s||''),
      e:normDate(x.e||''),
      complete:x.complete===true,
      mode:String(x.mode||'REP').toUpperCase()==='IND'?'IND':'REP',
      finalPoints:(x.finalPoints&&typeof x.finalPoints==='object')?Object.assign({},x.finalPoints):null,
      finalStandings:(x.finalStandings&&typeof x.finalStandings==='object')?JSON.parse(JSON.stringify(x.finalStandings)):null,
      finalGames:Number(x.finalGames||0),
      finalizedAt:String(x.finalizedAt||'')
    };
  });
  const h1Count=Math.max(1,Math.min(4,parseInt(counts.H1,10)||(h1Source||[]).length||c.repCounts.H1||3));
  const h2Count=Math.max(1,Math.min(4,parseInt(counts.H2,10)||(h2Source||[]).length||c.repCounts.H2||3));
  return {
    h1s:normDate(raw.h1s||c.h1s||y+'-01-01'),
    h1e:normDate(raw.h1e||c.h1e||y+'-06-30'),
    h2s:normDate(raw.h2s||c.h2s||y+'-07-01'),
    h2e:normDate(raw.h2e||c.h2e||y+'-12-31'),
    repEnabled:raw.repEnabled===true || c.repEnabled===true,
    repCounts:{H1:h1Count,H2:h2Count},
    repSegments:{H1:normalizeSegs(h1Source,h1Count,c.repSegments.H1),H2:normalizeSegs(h2Source,h2Count,c.repSegments.H2)},
    repSavedAt:raw.repSavedAt||new Date().toISOString()
  };
}
function representativeSettingsSnapshot(){
  const seasons=((DB.settings||{}).seasons)||{};
  const out={};
  Object.keys(seasons).forEach(y=>{
    if(parseInt(y,10)<2026) return;
    out[y]=representativeSeasonPayload(y,seasons[y]);
  });
  return {version:4,seasons:out,savedAt:new Date().toISOString()};
}
function applyRepresentativeSeasonPayload(y,r){
  if(!r||typeof r!=='object') return false;
  DB.settings=DB.settings||{}; DB.settings.seasons=DB.settings.seasons||{};
  const d=Object.assign({},DB.settings.seasons[y]||{});
  if(r.h1s) d.h1s=normDate(r.h1s);
  if(r.h1e) d.h1e=normDate(r.h1e);
  if(r.h2s) d.h2s=normDate(r.h2s);
  if(r.h2e) d.h2e=normDate(r.h2e);
  if(Object.prototype.hasOwnProperty.call(r,'repEnabled')) d.repEnabled=r.repEnabled===true;
  const rc=r.repCounts||{};
  const rs=r.repSegments||{};
  d.repCounts={
    H1:Math.max(1,Math.min(4,parseInt(rc.H1,10)||((Array.isArray(rs.H1)&&rs.H1.length)||3))),
    H2:Math.max(1,Math.min(4,parseInt(rc.H2,10)||((Array.isArray(rs.H2)&&rs.H2.length)||3)))
  };
  const normalize=(arr,count)=>Array.from({length:count},(_,i)=>{
    const x=(Array.isArray(arr)?arr[i]:null)||{};
    return {s:normDate(x.s||''),e:normDate(x.e||''),complete:x.complete===true,mode:String(x.mode||'REP').toUpperCase()==='IND'?'IND':'REP',finalPoints:(x.finalPoints&&typeof x.finalPoints==='object')?Object.assign({},x.finalPoints):null,finalStandings:(x.finalStandings&&typeof x.finalStandings==='object')?JSON.parse(JSON.stringify(x.finalStandings)):null,finalGames:Number(x.finalGames||0),finalizedAt:String(x.finalizedAt||'')};
  }).filter(x=>x.s&&x.e);
  d.repSegments={H1:normalize(rs.H1,d.repCounts.H1),H2:normalize(rs.H2,d.repCounts.H2)};
  d.repSavedAt=r.repSavedAt||d.repSavedAt||'';
  delete d.repCount; delete d.repList;
  DB.settings.seasons[y]=d;
  return true;
}
function saveRepresentativeSeasonBackup(y,source){
  try{
    if(!y || parseInt(y,10)<2026) return true;
    const payload=representativeSeasonPayload(y,source);
    payload.repSavedAt=new Date().toISOString();
    /* 시즌별 별도 키에 독립 저장한다. 시즌을 바꿔도 다른 시즌 설정을 덮어쓰지 않는다. */
    localStorage.setItem(REP_SETTINGS_YEAR_PREFIX+y,JSON.stringify({version:4,year:y,season:payload,savedAt:payload.repSavedAt}));
    return true;
  }catch(e){
    console.error(y+'년 대표승점 시즌 설정 저장 실패:',e);
    return false;
  }
}
function saveRepresentativeSettingsBackup(){
  let ok=true;
  try{
    const snap=representativeSettingsSnapshot();
    localStorage.setItem(REP_SETTINGS_KEY,JSON.stringify(snap));
    Object.keys(snap.seasons||{}).forEach(y=>{ if(!saveRepresentativeSeasonBackup(y)) ok=false; });
    return ok;
  }catch(e){
    console.error('대표승점 설정 별도 저장 실패:',e);
    return false;
  }
}
function loadRepresentativeSettingsBackup(){
  let loaded=false;
  try{
    const raw=localStorage.getItem(REP_SETTINGS_KEY);
    if(raw){
      const snap=JSON.parse(raw);
      if(snap&&snap.seasons&&typeof snap.seasons==='object'){
        Object.keys(snap.seasons).forEach(y=>{ if(applyRepresentativeSeasonPayload(y,snap.seasons[y])) loaded=true; });
      }
    }
    /* 시즌별 전용 저장값을 마지막에 덮어써서 가장 최근에 저장한 시즌 설정을 최우선한다. */
    const keys=[];
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k&&k.startsWith(REP_SETTINGS_YEAR_PREFIX)) keys.push(k);
    }
    keys.forEach(k=>{
      try{
        const obj=JSON.parse(localStorage.getItem(k)||'null');
        const y=String((obj&&obj.year)||k.slice(REP_SETTINGS_YEAR_PREFIX.length));
        if(obj&&obj.season&&/^\d{4}$/.test(y) && applyRepresentativeSeasonPayload(y,obj.season)) loaded=true;
      }catch(e){ console.warn('시즌별 대표승점 설정 복원 실패:',k,e); }
    });
    return loaded;
  }catch(e){
    console.error('대표승점 설정 별도 불러오기 실패:',e);
    return loaded;
  }
}
function representativeSettingsPersistedForYear(y){
  try{
    const current=representativeSeasonPayload(y);
    const rawYear=localStorage.getItem(REP_SETTINGS_YEAR_PREFIX+y);
    let saved=null;
    if(rawYear){
      const obj=JSON.parse(rawYear); saved=obj&&obj.season;
    }
    if(!saved){
      const raw=localStorage.getItem(REP_SETTINGS_KEY);
      const snap=raw?JSON.parse(raw):null;
      saved=snap&&snap.seasons&&snap.seasons[y];
    }
    if(!saved) return false;
    const clean=x=>({
      h1s:normDate(x.h1s||y+'-01-01'),h1e:normDate(x.h1e||y+'-06-30'),
      h2s:normDate(x.h2s||y+'-07-01'),h2e:normDate(x.h2e||y+'-12-31'),
      repEnabled:x.repEnabled===true,
      repCounts:{H1:Math.max(1,Math.min(4,parseInt(x.repCounts&&x.repCounts.H1,10)||3)),H2:Math.max(1,Math.min(4,parseInt(x.repCounts&&x.repCounts.H2,10)||3))},
      repSegments:{
        H1:(x.repSegments&&Array.isArray(x.repSegments.H1)?x.repSegments.H1:[]).slice(0,4).map(v=>({s:normDate(v.s),e:normDate(v.e),complete:v.complete===true,mode:String(v.mode||'REP').toUpperCase()==='IND'?'IND':'REP'})),
        H2:(x.repSegments&&Array.isArray(x.repSegments.H2)?x.repSegments.H2:[]).slice(0,4).map(v=>({s:normDate(v.s),e:normDate(v.e),complete:v.complete===true,mode:String(v.mode||'REP').toUpperCase()==='IND'?'IND':'REP'}))
      }
    });
    return JSON.stringify(clean(saved))===JSON.stringify(clean(current));
  }catch(e){ return false; }
}
function save(){
  mobilePageSwipe?.invalidate();
  invalidateVerifiedRecords();
  v319CareerCache={};
  if(!GGFC.canEdit()){ toast('관리자 인증과 서버 연결을 확인해 주세요.'); return {databaseSaved:false,representativeSaved:false,error:new Error('권한 또는 연결 없음')}; }
  const representativeSaved=saveRepresentativeSettingsBackup();
  let databaseSaved=false,error=null;
  try {localStorage.setItem(KEY,JSON.stringify(DB));databaseSaved=true;} catch(e){error=e;}
  GGFC.markChanged();
  return {databaseSaved,representativeSaved,error,cloudPending:true};
}
function load(){ DB=blankDB(); v319CareerCache={}; ensureAbilityData(); }

/* ---------- CSV ---------- */
function parseCSV(text){
  text = text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const rows=[]; let row=[], cur="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){cur+='"';i++;} else q=false; } else cur+=c; }
    else if(c==='"') q=true;
    else if(c===","){ row.push(cur); cur=""; }
    else if(c==="\n"){ row.push(cur); rows.push(row); row=[]; cur=""; }
    else cur+=c;
  }
  if(cur!==""||row.length){ row.push(cur); rows.push(row); }
  const clean = rows.filter(r=>r.some(c=>String(c).trim()!==""));
  if(!clean.length) return [];
  const head = clean[0].map(h=>h.trim());
  return clean.slice(1).map(r=>{ const o={}; head.forEach((h,i)=>o[h]=(r[i]??"").trim()); return o; });
}
const pick = (o,...keys) => { for(const k of keys){ for(const kk of Object.keys(o)){ if(kk.replace(/\s/g,"")===k) return o[kk]; } } return ""; };

const SCHEMA = {
  matches:{ name:"경기 기록지", head:"경기ID,날짜,대회,홈팀,원정팀,홈득점,원정득점,홈파울,원정파울,유튜브 링크",
    sample:"M001,2026-03-07,정규리그,A특공대,풀파워,3,2,4,6\nM002,2026-03-07,정규리그,어우씨,D져스,1,1,3,3",
    map:o=>({ id:pick(o,"경기ID","ID","경기번호")||"", date:normDate(pick(o,"날짜","경기일","일자")),
      comp:pick(o,"대회","구분","리그")||"정규리그", home:pick(o,"홈팀","팀A","HOME"), away:pick(o,"원정팀","팀B","AWAY"),
      hs:readMatchScore(pick(o,"홈득점","홈점수"),'홈득점'), as:readMatchScore(pick(o,"원정득점","원정점수"),'원정득점'),
      hf:num(pick(o,"홈파울")), af:num(pick(o,"원정파울")), ...matchYoutubeMetadata(o) }) },
  attendance:{ name:"출석 기록", head:"경기ID,팀,선수,감독",
    sample:"M001,A특공대,김철수,박감독\nM001,풀파워,이영호,정감독",
    map:o=>({ id:pick(o,"경기ID","ID"), team:pick(o,"팀","소속팀"), player:pick(o,"선수","선수명","이름"), coach:pick(o,"감독","감독명") }) },
  goals:{ name:"득점 기록", head:"경기ID,팀,선수,득점,도움",
    sample:"M001,A특공대,김철수,2,1\nM001,풀파워,이영호,1,0",
    map:o=>({ id:pick(o,"경기ID","ID"), team:pick(o,"팀","소속팀"), player:pick(o,"선수","득점자","이름"),
      g:num(pick(o,"득점","골"))||1, a:num(pick(o,"도움","어시스트")) }) },
  roster:{ name:"선수명단", head:"연도,팀,등번호,선수,영문이름,포지션,비고,사진(URL),사진(URL) 배경삭제,시즌,시작일자",
    sample:"2026,A특공대,7,김철수,KIM CHUL SOO,PV,주장,\n2026,A특공대,10,최민수,CHOI MIN SOO,AL,,\n2026,풀파워,9,이영호,LEE YOUNG HO,PV,주장,",
    map:o=>({ year:(String(pick(o,"연도","년도","Year","YEAR")||pick(o,"시즌")||"").match(/(?:19|20)\d{2}/)||[""])[0], season:String(pick(o,"시즌")||"").trim(), startDate:rosterStartDateCell(o), team:pick(o,"팀","소속팀"),
      no:String(pick(o,"등번호","번호","백넘버","Number")||"").trim(), player:pick(o,"선수","선수명","이름","성명"),
      engName:pick(o,"영문이름","영문명","English Name","ENG NAME","ENG"),
      pos:pick(o,"포지션","POS","Position"),
      memo:pick(o,"비고","메모"),
      photo:readPlayerPhotoCell(o), photoCutout:readPlayerPhotoCell(o,true) }) },
  specials:{ name:"스페셜 기록", head:"날짜,선수,구분,내용",
    sample:"2026-06-30,김철수,우승,2026 상반기 리그 우승\n2026-06-30,이영호,MVP,상반기 MVP",
    map:o=>({ date:normDate(pick(o,"날짜","일자")), player:pick(o,"선수","이름"), type:pick(o,"구분","종류")||"기록", memo:pick(o,"내용","비고","메모") }) }
};
const SHEET_OF = { matches:"경기기록지", attendance:"출석", goals:"득점", specials:"스페셜" };
const SHEET_DESC = { matches:"날짜·대회·그룹·양 팀 득점·파울·몰수패 — 모든 통계의 기준",
  attendance:"경기별 출전 선수와 감독 (출석·승점·선수 분석 산출용)",
  goals:"경기별 득점자와 도움", specials:"우승·MVP·연혁 등 누적 기록" };

/* 통합 경기기록 시트 — 날짜별로 경기·출석·득점자를 한 줄씩 기록 */
const MAXP = 15;
function uniRow(date,comp,half,round,no,team,coach,opp,gf,ga,teamFoul,players,scorers,forfeit,group,assists,personalFouls,saves,mom,scorerCheck,pointDeduction=0,youtubeLinks=''){
  const ps=players.slice(0,MAXP);
  /* 첨부 GGFC 통합 DB 양식과 동일한 열 순서 */
  return [date,comp,half,round,no,team,opp,gf,ga,teamFoul,pointDeduction||"",forfeit||"",scorers,assists||"",personalFouls||"",saves||"",mom||"",scorerCheck||""]
    .concat(ps, Array(MAXP-ps.length).fill(""),[youtubeLinks])
    .map(v=>v==null?"":String(v));
}
const UNI = {
  name:"경기기록",
  head:"날짜,대회,반기,라운드,경기번호,팀,상대팀,득점,실점,추가 파울,승점삭감,몰수패,득점자,도움,개인파울,키퍼실점,MOM,득점자 열 검사,"+
    Array.from({length:MAXP},(_,i)=>"선수"+(i+1)).join(",")+",유튜브 링크",
  desc:"한 줄 = 한 경기의 한 팀. 첨부 GGFC DB 양식과 동일하게 추가 파울=개인에게 배정하지 않은 별도 팀파울, 도움·개인파울·MOM=선수별 기록입니다. 키퍼실점(P열)은 임일규-3(15) 또는 임일규3(15)처럼 이름·실점·키퍼 수행시간(분)을 적고 여러 선수는 쉼표로 구분합니다. 유효슛·키패스·수비성공·선방은 앱의 대진결과 상세에서 저장합니다. 빈칸과 0은 구분합니다. 득점자·도움·개인파울·MOM은 '김철수 2, 최민수 1'처럼 이름과 횟수를 쉼표로 적습니다. 개인파울은 페어플레이 기록과 해당 경기·팀의 팀파울 합계에만 반영하며 능력치·FORM을 감점하지 않습니다. 도움 칸에 0을 입력하면 도움 없음이 확인된 경기로 구분하고 빈칸은 미기록으로 둡니다. 팀파울은 개인파울 합계 + 추가 파울입니다. 추가 파울은 개인 능력치를 감점하지 않습니다. K열 승점삭감에는 차감할 점수를 양수 정수로 입력합니다. 팀 누적승점과 해당 경기의 해당 팀 출석 선수 각각의 개인 누적승점에서 같은 점수를 한 번 차감합니다. 대진 점수·승무패·능력치에는 반영하지 않습니다. 구양식 파울수/파울은 기존 호환 규칙으로 읽으며 새 추가 파울 양식을 업로드하면 합산 규칙이 적용됩니다. MOM은 선수 능력치에 반영합니다. MOM은 수상 선수명을 입력하며 같은 선수가 한 Round에 여러 경기 MOM이면 횟수만큼 누적됩니다. 대회는 정규리그로 입력해도 경기일 기준 양 팀의 팀스쿼드 그룹으로 슈퍼리그·챌린지리그·인터리그를 자동 표시합니다. 경기기록의 반기 열은 호환용이며 경기일에 유효한 팀스쿼드의 반기·그룹을 사용합니다. 인터리그는 두 팀의 소속 그룹을 각각 유지합니다. 같은 경기의 두 행에는 같은 대회명을 입력하세요. 몰수패한 팀의 몰수패 칸에 '몰수패'를 입력하면 점수와 관계없이 패배로 판정되고 상대팀은 승리로 판정됩니다. 출석 선수를 선수1~15에 적습니다. 팀스쿼드의 반기는 상반기/하반기, 그룹은 A/슈퍼리그 또는 B/챌린지리그로 입력합니다. Rev.4는 라운드=1경기~6경기, 경기번호=1R-A·1R-B처럼 적습니다. 기존 라운드=R1, 경기번호=1A 형식도 지원합니다. 감독·코치 역시 팀스쿼드 기준입니다. 감독이 선수로 뛰었다면 선수 칸에도 이름을 적어야 출석으로 집계됩니다. 유튜브 링크 열에는 해당 경기의 영상 주소를 입력합니다. 한쪽 팀 행에만 입력해도 경기 상세에 연결하며, 같은 경기의 서로 다른 주소는 함께 표시합니다. 링크 열은 위치와 관계없이 이름으로 인식합니다.",
  rows:[
    uniRow("2026-03-07","슈퍼리그","상반기","R1","1A","A특공대","박감독","풀파워",3,2,4,["김철수","최민수","이준호","박도윤","장민석"],"김철수 2, 최민수 1","","A","최민수 1","김철수 1","박도윤2(15)","김철수",""),
    uniRow("2026-03-07","슈퍼리그","상반기","R1","1A","풀파워","정감독","A특공대",2,3,6,["이영호","한지훈","권태현","오세훈"],"이영호 2","","A","한지훈 1","이영호 2","오세훈3(15)","",""),
    uniRow("2026-03-07","챌린지리그","상반기","R1","1B","어우씨","강감독","D져스",1,1,3,["정우성","배진우","신동혁","고상철"],"정우성 1","","B","배진우 1","","고상철1(15)","정우성",""),
    uniRow("2026-03-07","챌린지리그","상반기","R1","1B","D져스","윤감독","어우씨",1,1,3,["윤성민","임재훈","노경환","서지호","문태일"],"윤성민 1","","B","임재훈 1","서지호 1","문태일1(15)","","")
  ]
};
const TEMPLATE = [
  { name:"역대기록", head:"No.,선수,입단,통합 경기수,통합 득점,리그 우승,FA컵 우승,챔스 우승,통합 우승 경력,사진(URL),사진(URL) 배경삭제",rows:[],desc:"현재 선수명단에 없는 선수도 표시합니다. 2019~2025 통합값을 보관합니다. 전체 누적 메뉴에서 2026년 이후 경기기록의 득점·출전을 자동 가산합니다. 우승 빈칸은 0회로 처리합니다. 동명이인은 구분된 이름을 사용하세요. 사진 열은 선택이며 없으면 선수명단 사진을 연결합니다. 이 시트가 없는 업로드는 기존 역대기록을 유지하고, 빈 시트를 업로드하면 역대기록만 비웁니다." },
  { name:UNI.name, head:UNI.head, rows:UNI.rows, desc:UNI.desc },
  { name:"선수명단", head:SCHEMA.roster.head, sample:SCHEMA.roster.sample, desc:"시즌(출전 등 상태)과 연도는 구분합니다. 시작일자 이전은 능력치 성장·결석 및 커플 분석에서 제외합니다. 빈 시작일은 기존 방식입니다. 사진·포지션은 이 명단으로 연결합니다. 선수카드는 사진(URL) 배경삭제 열을 우선 사용하고, 일반 목록 사진은 사진(URL)을 사용합니다." },
  { name:"팀스쿼드", head:"날짜,대회,반기,그룹,팀,감독,코치,"+Array.from({length:15},(_,i)=>'선수'+(i+1)).join(','), rows:[['2026-03-01','정규리그','상반기','A','A특공대','박감독','','김철수','최민수','이준호','박도윤','장민석'],['2026-03-01','정규리그','상반기','A','풀파워','정감독','','이영호','한지훈','권태현','오세훈'],['2026-03-01','정규리그','상반기','B','어우씨','강감독','','정우성','배진우','신동혁','고상철'],['2026-03-01','정규리그','상반기','B','D져스','윤감독','','윤성민','임재훈','노경환','서지호','문태일']], desc:"날짜부터 다음 변경 전까지 적용할 팀별 전체 명단입니다. 반기·그룹은 필수이며 경기 분류의 기준입니다. 대회는 정규리그(공통 명단)를 그대로 사용해도 됩니다. 감독·코치도 포함하며, 선수1~15를 지원합니다. 실제 출석은 경기기록의 선수 칸으로 판단합니다." },
  { name:"스페셜기록", head:SCHEMA.specials.head, sample:SCHEMA.specials.sample, desc:SHEET_DESC.specials }
];
const LABEL = Object.assign({ unified:"경기기록", roster:"선수명단", rosterDraft:"선수명단", allTime:"역대기록", leadership:"역대 운영진", championships:"우승기록", winningManagers:"18~25 우승감독", gallondor:"갈롱도르", bestManagers:"감독상", historicTeamTitles:"18~25 팀 우승기록", squads:"팀스쿼드" }, SHEET_OF);

function isOwnGoalPlayer(name){
  const key=String(name??'').normalize('NFKC').toUpperCase().replace(/[\s._-]/g,'');
  return ['자책','자책골','OG','OWNGOAL','베네핏','베네핏골','BENEFIT','어드밴티지'].includes(key);
}
function parseScorers(text){
  if(/^(?:0|없음|무)$/.test(String(text??'').trim()))return [];
  const parts=String(text||"")
    .replace(/\r?\n/g,",")
    .replace(/[\/;·|]+/g,",")
    .split(",")
    .map(s=>s.trim())
    .filter(Boolean);
  const out=[];
  parts.forEach(raw=>{
    const token=raw.replace(/\s*(골|득점)\s*$/,"").trim();
    const counted=token.match(/^(.*?)\s*[\(\[]?\s*(\d+)\s*[\)\]]?$/);
    const rawName=String(counted?counted[1]:token).trim();
    const nm=/^(자책|자책골|OG|OWN\s*GOAL)$/i.test(rawName)?'자책골':rawName;
    if(!nm || /^\d+$/.test(nm)) return;
    const n=counted?parseInt(counted[2],10):1;
    const ex=out.find(x=>x.player===nm);
    if(ex) ex.g+=n; else out.push({player:nm,g:n});
  });
  return out;
}

function downloadBlob(name, blob){
  const a = document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}
function download(name, text, mime){
  downloadBlob(name, new Blob(["\uFEFF"+text], {type:(mime||"text/csv")+";charset=utf-8"}));
}

/* ---------- XLSX 쓰기 (zip store) ---------- */
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function crc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=CRC_T[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function zipStore(files){
  const enc=new TextEncoder(), parts=[], central=[]; let off=0, cLen=0;
  files.forEach(f=>{
    const nm=enc.encode(f.name), data=f.data, crc=crc32(data), sz=data.length;
    const lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true); lh.setUint16(4,20,true);
    lh.setUint32(14,crc,true); lh.setUint32(18,sz,true); lh.setUint32(22,sz,true);
    lh.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(lh.buffer),nm,data);
    const ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true); ch.setUint16(4,20,true); ch.setUint16(6,20,true);
    ch.setUint32(16,crc,true); ch.setUint32(20,sz,true); ch.setUint32(24,sz,true);
    ch.setUint16(28,nm.length,true); ch.setUint32(42,off,true);
    central.push(new Uint8Array(ch.buffer),nm);
    off += 30+nm.length+sz; cLen += 46+nm.length;
  });
  const eo=new DataView(new ArrayBuffer(22));
  eo.setUint32(0,0x06054b50,true); eo.setUint16(8,files.length,true); eo.setUint16(10,files.length,true);
  eo.setUint32(12,cLen,true); eo.setUint32(16,off,true);
  return new Blob([...parts,...central,new Uint8Array(eo.buffer)],
    {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
const xe = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function colName(i){ let s=""; i++; while(i>0){ const m=(i-1)%26; s=String.fromCharCode(65+m)+s; i=Math.floor((i-1)/26);} return s; }
function sheetXml(rows,layout){
  const cols=layout?'<cols>'+layout.widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join('')+'</cols>':'';
  const height=(row,index)=>{
    if(!layout||!index)return '';
    const lines=String(row[layout.wrapColumn]??'').split('\n').length;
    return ' ht="'+Math.min(409,lines*19+4)+'" customHeight="1"';
  };
  const body = rows.map((r,ri)=>'<row r="'+(ri+1)+'"'+height(r,ri)+'>'+r.map((v,ci)=>{
    const ref=colName(ci)+(ri+1), s=String(v??"");
    if(ri&&ci===layout?.wrapColumn)return '<c r="'+ref+'" s="1" t="inlineStr"><is><t xml:space="preserve">'+xe(s)+'</t></is></c>';
    return (s!=="" && /^-?\d+(\.\d+)?$/.test(s))
      ? '<c r="'+ref+'"><v>'+s+'</v></c>'
      : '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xe(s)+'</t></is></c>';
  }).join("")+'</row>').join("");
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+cols+'<sheetData>'+body+'</sheetData></worksheet>';
}
function buildXlsx(src,layout=null){
  const enc=new TextEncoder();
  const sheets = (src||TEMPLATE).map(t=>({ name:t.name,
    rows:[ t.head.split(",") ].concat(t.rows || String(t.sample||"").split("\n").filter(Boolean).map(r=>r.split(","))) }));
  const files=[
    { name:"[Content_Types].xml", data:enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
      (layout?'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>':'')+
      sheets.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+
      '</Types>') },
    { name:"_rels/.rels", data:enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name:"xl/workbook.xml", data:enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+
      sheets.map((s,i)=>'<sheet name="'+xe(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>') },
    { name:"xl/_rels/workbook.xml.rels", data:enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      (layout?'<Relationship Id="rStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>':'')+
      sheets.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'</Relationships>') }
  ];
  if(layout)files.push({name:'xl/styles.xml',data:enc.encode(
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    '<fonts count="1"><font><sz val="11"/><name val="맑은 고딕"/></font></fonts>'+
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
    '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')});
  sheets.forEach((s,i)=> files.push({ name:"xl/worksheets/sheet"+(i+1)+".xml", data:enc.encode(sheetXml(s.rows,layout)) }));
  return zipStore(files);
}

/* ---------- XLSX 읽기 ---------- */
async function inflateRaw(u8){
  if(typeof DecompressionStream==="undefined") throw new Error("이 브라우저는 xlsx 해석을 지원하지 않습니다. CSV로 올려주세요");
  const st = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
async function unzip(buf){
  const dv=new DataView(buf), u8=new Uint8Array(buf), td=new TextDecoder();
  let eo=-1;
  for(let i=buf.byteLength-22;i>=0;i--){ if(dv.getUint32(i,true)===0x06054b50){ eo=i; break; } }
  if(eo<0) throw new Error("엑셀(.xlsx) 파일이 아닙니다");
  let p=dv.getUint32(eo+16,true); const n=dv.getUint16(eo+10,true), out={};
  for(let i=0;i<n;i++){
    const method=dv.getUint16(p+10,true), csize=dv.getUint32(p+20,true);
    const nl=dv.getUint16(p+28,true), el=dv.getUint16(p+30,true), cl=dv.getUint16(p+32,true);
    const lo=dv.getUint32(p+42,true), name=td.decode(u8.subarray(p+46,p+46+nl));
    const st=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);
    const raw=u8.subarray(st,st+csize);
    out[name]= method===0 ? raw : await inflateRaw(raw);
    p += 46+nl+el+cl;
  }
  return out;
}
function xml(u8){ return new DOMParser().parseFromString(new TextDecoder().decode(u8),"application/xml"); }
function colIdx(letters){ let n=0; for(const ch of letters) n=n*26+(ch.charCodeAt(0)-64); return n-1; }
function dateStyleSet(stylesDoc){
  const set=new Set();
  if(!stylesDoc) return set;
  const BUILTIN=new Set([14,15,16,17,22,27,28,29,30,31,32,33,34,35,36,45,46,47,50,51,52,53,54,55,56,57,58,59]);
  const custom={};
  [...stylesDoc.getElementsByTagNameNS('*',"numFmt")].forEach(f=>{
    const id=+f.getAttribute("numFmtId");
    const code=String(f.getAttribute("formatCode")||"").replace(/\[[^\]]*\]/g,"").replace(/"[^"]*"/g,"");
    custom[id]= /[ymdhs]/i.test(code) && /[ymd]/i.test(code);
  });
  const xfsBlocks=[...stylesDoc.getElementsByTagNameNS('*',"cellXfs")];
  const xfs = xfsBlocks.length? [...xfsBlocks[0].getElementsByTagNameNS('*',"xf")] : [];
  xfs.forEach((xf,i)=>{
    const id=+(xf.getAttribute("numFmtId")||0);
    if(BUILTIN.has(id) || custom[id]) set.add(i);
  });
  return set;
}
function isMatchYoutubeHeader(value){
  const key=String(value||'').normalize('NFKC').replace(/[\s()_\-]/g,'').toLowerCase();
  return /^(?:(?:유튜브|유투브|youtube)(?:영상)?(?:링크|주소|url|link)?|경기영상(?:링크|주소|url)?)$/.test(key);
}
function normalizeMatchYoutubeUrl(value){
  let raw=String(value??'').trim();if(!raw)return '';
  const formula=photoFormulaArgument(raw);if(formula?.url!==null&&formula?.url!==undefined)raw=formula.url.trim();
  if(/^(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i.test(raw))raw='https://'+raw;
  try{
    const u=new URL(raw),hosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','youtube-nocookie.com','www.youtube-nocookie.com']);
    if(!['http:','https:'].includes(u.protocol)||!hosts.has(u.hostname)||u.username||u.password||(u.port&&u.port!=='443'))return '';
    const parts=u.pathname.split('/').filter(Boolean),id=u.hostname==='youtu.be'?parts[0]:u.pathname==='/watch'?u.searchParams.get('v'):['shorts','live','embed'].includes(parts[0])?parts[1]:'';
    if(!id||!/^[-_A-Za-z0-9]+$/.test(id))return '';
    u.protocol='https:';return u.href;
  }catch(e){return '';}
}
function matchYoutubeUrls(match){
  const raw=[match?.youtubeUrls,match?.youtubeUrl,match?.youtubeLink].flat().filter(v=>typeof v==='string');
  return [...new Set(raw.flatMap(v=>v.split(/\r?\n/)).map(normalizeMatchYoutubeUrl).filter(Boolean))];
}
function matchYoutubeMetadata(row){
  const raw=Object.entries(row||{}).filter(([key])=>isMatchYoutubeHeader(key)).map(([,v])=>String(v??''));
  const urls=matchYoutubeUrls({youtubeUrls:raw});return urls.length?{youtubeUrls:urls}:{};
}
function isPlayerPhotoHeader(value){
  const key=String(value||'').normalize('NFKC').replace(/[\s()_\-]/g,'').toLowerCase();
  return /^(?:(?:선수)?사진|프로필(?:사진)?|이미지|photo|image|profilephoto)(?:url|링크|주소|link)?$/.test(key);
}
function isPlayerCutoutPhotoHeader(value){
  const key=String(value||'').normalize('NFKC').replace(/[\s()_\-]/g,'').toLowerCase();
  return /^(?:(?:(?:선수)?사진|프로필(?:사진)?|이미지|photo|image)(?:url|링크|주소|link)?(?:배경삭제|배경제거|투명|누끼)|(?:배경삭제|배경제거|투명|누끼)(?:(?:선수)?사진|이미지)(?:url|링크|주소|link)?|photocutout|cutoutphoto)$/.test(key);
}
function isAnyPlayerPhotoHeader(value){return isPlayerPhotoHeader(value)||isPlayerCutoutPhotoHeader(value);}
function photoFormulaArgument(value){
  // Read only a literal URL or a same-sheet cell reference. Never execute formulas.
  const match=String(value||'').trim().match(/^=?(?:_xlfn\.)?(?:HYPERLINK|IMAGE)\s*\(\s*(?:"((?:[^"]|"")*)"|(\$?[A-Z]+\$?\d+))\s*(?=[,;)])/i);
  return match?{url:match[1]===undefined?null:match[1].replace(/""/g,'"'),ref:(match[2]||'').replace(/\$/g,'').toUpperCase()}:null;
}
function readPlayerPhotoCell(row,cutout=false){
  const accepts=cutout?isPlayerCutoutPhotoHeader:isPlayerPhotoHeader;
  for(const [key,value] of Object.entries(row)){
    if(!accepts(key)||!String(value??'').trim())continue;
    const formula=photoFormulaArgument(value);
    return formula?.url??String(value).trim();
  }
  return '';
}
function workbookHeaderRowIndex(rows){
  // Draft workbooks sometimes have a title row above the column headings.
  const draft=rows.findIndex(row=>row.some(isAnyPlayerPhotoHeader)&&row.some(value=>/^(선수|선수명|이름|성명)$/u.test(String(value).replace(/\s/g,''))));
  return draft>=0?draft:rows.findIndex(row=>row.some(value=>String(value).trim()));
}
function sheetRows(doc, shared, dateStyles, hyperlinks={}){
  const cells=new Map();
  const rows=[];
  [...doc.getElementsByTagNameNS('*',"row")].forEach(r=>{
    const arr=[];
    [...r.getElementsByTagNameNS('*',"c")].forEach((c,idx)=>{
      const ref=(c.getAttribute("r")||"").replace(/[0-9]/g,"");
      const ci = ref? colIdx(ref) : idx;
      const t=c.getAttribute("t"); let v="";
      if(t==="inlineStr"){ const is=c.getElementsByTagNameNS('*',"is")[0]; v=is?is.textContent:""; }
      else { const vv=c.getElementsByTagNameNS('*',"v")[0]; v=vv?vv.textContent:""; if(t==="s") v=shared[+v]??""; }
      // 셀 서식이 "날짜"면 엑셀은 숫자(일련번호)로 저장하므로 날짜로 복원한다
      const sIdx = c.getAttribute("s");
      if(dateStyles && sIdx!==null && dateStyles.has(+sIdx) && (!t || t==="n") && /^\d+(\.\d+)?$/.test(String(v))){
        const conv = serialToDate(parseFloat(v));
        if(conv) v = conv;
      }
      arr[ci]=v;
      const formula=c.getElementsByTagNameNS('*',"f")[0];
      const address=String(c.getAttribute('r')||'').replace(/\$/g,'').toUpperCase();
      cells.set(address,{row:rows.length,col:ci,value:v,formula:formula?.textContent||'',href:hyperlinks[address]||''});
    });
    for(let i=0;i<arr.length;i++) if(arr[i]===undefined) arr[i]="";
    rows.push(arr);
  });
  const headerIndex=workbookHeaderRowIndex(rows),header=rows[headerIndex]||[];
  const photoColumns=new Set(header.map((v,i)=>isAnyPlayerPhotoHeader(v)||isMatchYoutubeHeader(v)?i:-1));
  const resolve=(cell,seen=new Set())=>{
    if(!cell||seen.has(cell)||seen.size>=8)return '';
    if(cell.href)return cell.href;
    const arg=photoFormulaArgument(cell.formula);
    if(arg){
      if(arg.url!==null)return arg.url;
      seen.add(cell);return resolve(cells.get(arg.ref),seen);
    }
    return String(cell.value??'').trim();
  };
  cells.forEach(cell=>{if(cell.row>headerIndex&&photoColumns.has(cell.col))rows[cell.row][cell.col]=resolve(cell);});
  return rows;
}
function rowsToObjects(rows){
  const clean=rows.slice(Math.max(0,workbookHeaderRowIndex(rows))).filter(r=>r.some(c=>String(c).trim()!==""));
  if(clean.length<2) return [];
  const head=clean[0].map(h=>String(h).trim());
  return clean.slice(1).map(r=>{ const o={}; head.forEach((h,i)=>{ if(h) o[h]=String(r[i]??"").trim(); }); return o; });
}
function detectKind(name, headers){
  const nm=String(name||""); const h=headers.join(",");
  const award=allTimeAwardSheetKind(nm);
  if(award)return award;
  if(/우승\s*기록/.test(nm)||(/우승명/.test(h)&&/우승팀/.test(h)&&/감독/.test(h)))return "championships";
  if(/역대\s*운영진/.test(nm)||(/운영년도|운영연도/.test(h)&&/기수/.test(h)&&/이름/.test(h)))return "leadership";
  if(/역대\s*기록/.test(nm)||(/통합\s*경기수/.test(h)&&/통합\s*득점/.test(h)))return "allTime";
  if(/팀\s*별\s*기록지/.test(nm)||(/유효슛/.test(h)&&/키패스/.test(h)&&/수비성공/.test(h)))return null; // Archive-only Excel sheet.
  /* 선수명단는 기존 선수명단과 별도 시트여도 선수 기본정보를 안전하게 병합한다. */
  if(/팀\s*스쿼드|team\s*squad/i.test(nm)||(/코치/.test(h)&&/날짜/.test(h)&&/선수\s*1/.test(h)&&!/상대팀/.test(h))) return "squads";
  if(/draft/i.test(nm) && /선수|이름|성명/.test(h)) return "rosterDraft";
  if(/명단|로스터|엔트리/.test(nm)) return "roster";
  if(/연도|시즌|년도/.test(h) && /선수|이름/.test(h) && !/상대팀|홈팀|원정팀|경기/.test(h)) return "roster";
  if(/상대팀/.test(h) && /선수1|선수 1|선수|득점자/.test(h)) return "unified";
  if(/홈팀|원정팀/.test(h) && /선수|출석|득점자/.test(h)) return "unified";
  if(/통합/.test(nm)) return "unified";
  for(const k of Object.keys(SHEET_OF)) if(nm.includes(SHEET_OF[k])) return k;
  if(/홈팀|원정팀/.test(h)) return "matches";
  if(/구분/.test(h) && /내용|비고/.test(h)) return "specials";
  if(/득점|골/.test(h) && /선수|득점자/.test(h)) return "goals";
  if(/선수|이름/.test(h)) return "attendance";
  return null;
}
function normalizeLeagueGroup(v){
  const raw=String(v||"").trim();
  if(!raw) return "";
  const n=raw.toLowerCase().replace(/[\s_.\-]/g,"");
  if(n==="a" || n==="1" || n.includes("a그룹") || n.includes("슈퍼리그") || n==="슈퍼" || n.includes("superleague") || n==="super") return "A";
  if(n==="b" || n==="2" || n.includes("b그룹") || n.includes("챌린지리그") || n==="챌린지" || n.includes("challengeleague") || n==="challenge") return "B";
  return "";
}
function leagueGroupLabel(code){
  const d=displaySettings();
  return code==="A"?d.leagueA:code==="B"?d.leagueB:"";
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
function matchMetadataIssues(list=verifiedRecords().matches,{requireSquads=false}={}){
  const issues=[],fixtures=new Map();
  const add=(m,team,reason)=>issues.push({date:m.date,comp:m.comp,no:m.no,team,reason});
  list.forEach(m=>{
    const family=isLeagueFamilyComp(m.comp),newComp=!!leagueCompetitionGroup(m.comp);
    const squads=[m.home,m.away].map(t=>squadAtMatch(m,t));
    [m.home,m.away].forEach((team,i)=>{
      if(!team){add(m,'대진','상대팀이 없습니다.');return;}
      const row=squads[i];
      if(!row){if(requireSquads||newComp||!normHalf(m.half)||(family&&!legacyMatchTeamGroup(m,team)))add(m,team,'경기일 이전 팀스쿼드가 없습니다.');return;}
      if(!normHalf(row.half))add(m,team,'팀스쿼드 반기가 없거나 상반기/하반기가 아닙니다.');
      const group=normalizeLeagueGroup(row.group);
      if(family&&!group)add(m,team,'팀스쿼드 그룹이 없거나 A/슈퍼리그·B/챌린지리그가 아닙니다.');
      // League labels are resolved from dated squad membership, even when a stored label is outdated.
    });
    const halves=squads.map(r=>normHalf(r?.half));
    if(halves.every(Boolean)&&halves[0]!==halves[1])add(m,m.home+' / '+m.away,'양 팀 팀스쿼드의 반기가 다릅니다.');
    if(family){
      const key=JSON.stringify([m.date,m.round,m.no,[m.home,m.away].sort()]);
      const previous=fixtures.get(key);
      if(previous&&compCompact(previous.comp)!==compCompact(m.comp))add(m,m.home+' / '+m.away,'같은 경기의 대회명이 서로 다릅니다. 양쪽 행의 대회명을 통일하세요.');
      fixtures.set(key,m);
    }
  });
  return issues;
}
function assertMatchMetadata(list=verifiedRecords().allMatches,options){
  const issues=matchMetadataIssues(list,options);
  if(issues.length)throw new Error('팀스쿼드 분류 확인 '+issues.length+'건: '+issues.slice(0,5).map(x=>[x.date,x.team,x.reason].join(' ')).join(' / ')+(issues.length>5?' / 나머지는 원본 팀스쿼드를 확인하세요.':''));
}

function teamRecordTeamKey(value){return String(value||'').normalize('NFKC').replace(/\s/g,'').toUpperCase();}
// Counted team records come from the app; Excel team sheets are kept only as archived data.
const APP_TEAM_RECORD_FIELDS=['sot','keyPass','dribbleSuccess','defSuccess','saves'];
// Live public counter input, deliberately kept outside the shared DB and wire format.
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
/* Goalkeeper records are separate from saves; never interpret goals conceded as saves. */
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
function goalkeeperStats(list,playerFilter=''){
  const ids=new Set(list.map(m=>String(m.id))),byId=new Map(list.map(m=>[String(m.id),m])),data=goalkeeperRecordData(list),records=new Map();
  const key=r=>JSON.stringify([String(r.id),r.team,normalizePlayerMatchKey(r.player)]);
  for(const r of data.rows)records.set(key(r),{...r,saves:null});
  for(const r of playerSaveRows()){
    const m=byId.get(String(r.id));if(!ids.has(String(r.id))||!m||![m.home,m.away].includes(r.team)||!r.player||isOwnGoalPlayer(r.player))continue;
    if(!verifiedRecords().attendance.some(a=>String(a.id)===String(r.id)&&a.team===r.team&&normalizePlayerMatchKey(a.player)===normalizePlayerMatchKey(r.player)))continue;
    const k=key(r);if(!records.has(k))records.set(k,{id:r.id,team:r.team,player:r.player,date:m.date,no:m.no,round:m.round,ga:null,minutes:null,saves:null,warning:''});
    const row=records.get(k);row.saves=(row.saves??0)+num(r.saves);
  }
  const players=new Map();
  for(const r of records.values()){
    if(playerFilter&&normalizePlayerMatchKey(r.player)!==normalizePlayerMatchKey(playerFilter))continue;
    const name=r.player;if(!players.has(name))players.set(name,{player:name,games:0,gkGames:0,minutes:0,ga:0,saves:0,saveGames:0,pairedGames:0,pairedMinutes:0,pairedSaves:0,pairedGa:0,rows:[]});
    const p=players.get(name);p.games++;p.rows.push(r);
    if(r.minutes!==null){p.gkGames++;p.minutes+=r.minutes;p.ga+=r.ga;}
    if(r.saves!==null){p.saveGames++;p.saves+=r.saves;}
    if(r.minutes!==null&&r.saves!==null){p.pairedGames++;p.pairedMinutes+=r.minutes;p.pairedSaves+=r.saves;p.pairedGa+=r.ga;}
  }
  const result=[...players.values()].map(p=>({...p,gaPer15:p.minutes?15*p.ga/p.minutes:null,savesPer15:p.pairedMinutes?15*p.pairedSaves/p.pairedMinutes:null,saveRate:p.pairedSaves+p.pairedGa?100*p.pairedSaves/(p.pairedSaves+p.pairedGa):null})).sort((a,b)=>b.minutes-a.minutes||compareNamesKo(a.player,b.player));
  return {players:result,issues:data.issues};
}
function goalkeeperNumber(value,digits=1){return value===null||value===undefined?'—':Number(value).toFixed(digits);}
function goalkeeperStatus(p){
  const notes=[];
  if(p.rows.some(r=>r.warning))notes.push('실점 배정 확인');
  if(!p.gkGames)notes.push('실점·시간 미입력');
  if(!p.pairedGames)notes.push('선방률 자료 부족');
  else if(p.pairedGames<p.games)notes.push('일부 경기만 비율 산정');
  if(p.minutes>0&&p.minutes<60)notes.push('표본 60분 미만');
  return notes.join(' · ')||'기록 연결 완료';
}
function goalkeeperTableHtml(data,query){
  if(!data.players.length)return '<p class="empty">선택 기간에 키퍼실점 또는 선방 기록이 없습니다.</p>';
  return '<div class="tablewrap gk-table" tabindex="0" aria-label="골키퍼 분석 · 좌우 스크롤">'+tbl(['선수','기록 경기','키퍼 시간(분)','키퍼 실점','선방','선방률(%)','실점/15분','선방/15분','비율 연결 경기','확인 사항'].map(t=>({t})),data.players.map(p=>[playerCardLink(p.player,'<b>'+esc(p.player)+'</b>',query),p.games,p.gkGames?goalkeeperNumber(p.minutes):'—',p.gkGames?p.ga:'—',p.saveGames?p.saves:'—','<b>'+goalkeeperNumber(p.saveRate)+'</b>',goalkeeperNumber(p.gaPer15,2),goalkeeperNumber(p.savesPer15,2),p.pairedGames+' / '+p.games,esc(goalkeeperStatus(p))]))+'</div>';
}
function goalkeeperMethodHtml(){return '<details class="gk-method"><summary>계산 기준 · 기록이 부족할 때</summary><p>선방률 = 선방 ÷ (선방 + 키퍼실점) × 100. 같은 경기·팀·선수의 선방과 키퍼실점이 모두 있는 경기만 합산합니다. 두 값이 모두 0이면 —입니다.</p><p>실점/15분 = 키퍼실점 합계 ÷ 기록된 키퍼 수행시간 × 15. 선방/15분은 선방과 시간이 함께 있는 경기만 합산합니다. 선방률은 시간으로 나누는 지표가 아닙니다. 빈칸은 미기록이며 실제 0회는 0을 입력하세요.</p><p>키퍼 시간은 분 단위입니다. 7.5 또는 7:30은 7분 30초입니다. 팀 실점과 키퍼실점 합계가 다르면 입력값 기준으로 계산하되 확인 표시를 붙입니다. 시간·연결 경기 수가 적은 표본은 단순 순위 비교를 피하세요. 지표는 개인 분석용이며 신규 실점 감점을 능력치에 자동 추가하지 않습니다.</p></details>';}
let grYear='',grHalf='ALL',grMetric='gaPer15',grMinMinutes=60;
function goalkeeperRankingRows(players,metric,minMinutes){
 const validMetric=['gaPer15','savesPer15','saveRate'].includes(metric)?metric:'gaPer15';
 const rows=players.map(p=>{const time=validMetric==='gaPer15'?p.minutes:p.pairedMinutes,value=p[validMetric];
   const reason=p.rows.some(r=>r.warning)?'실점 배정 확인':value===null||!Number.isFinite(value)?'비교 기록 부족':time<minMinutes?'기준 시간 미달':'';
   return {...p,rankingValue:value,rankingMinutes:time,rankingReason:reason,rank:null};});
 const eligible=rows.filter(p=>!p.rankingReason).sort((a,b)=>(validMetric==='gaPer15'?a.rankingValue-b.rankingValue:b.rankingValue-a.rankingValue)||b.rankingMinutes-a.rankingMinutes||compareNamesKo(a.player,b.player));
 eligible.forEach((p,i)=>p.rank=i&&Math.abs(p.rankingValue-eligible[i-1].rankingValue)<1e-9?eligible[i-1].rank:i+1);
 return [...eligible,...rows.filter(p=>p.rankingReason).sort((a,b)=>b.minutes-a.minutes||compareNamesKo(a.player,b.player))];
}
function renderGoalkeeperRanking(){
 const root=$('#goalkeeperRanking');if(!root)return;
 const all=uniqueRecordMatches(verifiedRecords().matches).filter(m=>comp==='ALL'||matchCompetition(m)===comp),years=[...new Set(all.map(m=>normDate(m.date).slice(0,4)))].filter(Boolean).sort().reverse();
 if(!grYear)grYear=years[0]||'ALL';if(grYear!=='ALL'&&!years.includes(grYear))grYear=years[0]||'ALL';
 const list=all.filter(m=>(grYear==='ALL'||m.date.slice(0,4)===grYear)&&(grHalf==='ALL'||abilityHalfForDate(m.date.slice(0,4),m.date)===grHalf));
 const dates=list.map(m=>normDate(m.date)).sort(),query={year:grYear,start:dates[0]||'',end:dates.at(-1)||'',asOf:dates.at(-1)||'',allCompetitions:comp==='ALL'},data=goalkeeperStats(list),rows=goalkeeperRankingRows(data.players,grMetric,grMinMinutes);
 const metrics={gaPer15:'15분당 실점 · 낮은 순',savesPer15:'15분당 선방 · 높은 순',saveRate:'선방률 · 높은 순'};
 root.innerHTML='<div class="gr-controls"><label>시즌<select id="grYear"><option value="ALL">전체 시즌</option>'+years.map(y=>'<option value="'+y+'">'+y+'</option>').join('')+'</select></label><label>조회 구간<select id="grHalf"><option value="ALL">연간 전체</option><option value="H1">상반기</option><option value="H2">하반기</option></select></label><label>순위 기준<select id="grMetric">'+Object.entries(metrics).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><label>최소 GR 수행시간<select id="grMinMinutes">'+[0,30,60,90,120].map(n=>'<option value="'+n+'">'+n+'분'+(!n?' · 제한 없음':'')+'</option>').join('')+'</select></label></div><p class="note">'+esc(query.start||'기록 없음')+' ~ '+esc(query.end)+' · '+list.length+'경기 · '+rows.filter(p=>p.rank!==null).length+'명 순위 산정 · '+esc(metrics[grMetric])+'</p>'+
 (rows.length?'<div class="tablewrap gr-ranking-table" tabindex="0" aria-label="골레이로 랭킹 표 · 좌우 스크롤">'+tbl(['순위','선수','GR 경기','GR 시간(분)','실점','선방','실점/15분','선방/15분','선방률(%)','선방·시간 연결(분)','연결 실점 / 선방','확인 사항'].map(t=>({t})),rows.map(p=>[p.rank??'—',playerCardLink(p.player,playerFaceChip(p.player,false,grYear),query),p.gkGames,p.gkGames?goalkeeperNumber(p.minutes):'—',p.gkGames?p.ga:'—',p.saveGames?p.saves:'—',goalkeeperNumber(p.gaPer15,2),goalkeeperNumber(p.savesPer15,2),goalkeeperNumber(p.saveRate,2),goalkeeperNumber(p.pairedMinutes),p.pairedGa+' / '+p.pairedSaves,esc(p.rankingReason||goalkeeperStatus(p))]))+'</div>':'<p class="empty">선택 기간에 골레이로 기록이 없습니다.</p>')+
 '<details class="gk-method"><summary>순위 계산 방식 · 기록 인정 기준</summary><p>기본 순위는 15분당 실점이 낮은 순입니다. 실점/15분 = 기록된 키퍼실점 합계 ÷ GR 수행시간 합계 × 15.</p><p>선방/15분 = 선방·실점·시간이 모두 연결된 경기의 선방 합계 ÷ 해당 경기 GR 시간 합계 × 15. 선방률 = 같은 연결 경기의 선방 ÷ (선방 + 실점) × 100. 선방과 실점이 모두 0이면 선방률은 미산정입니다.</p><p>선택한 최소시간 이상인 선수만 순위를 부여합니다. 실점 순위는 전체 GR 기록시간, 선방·선방률 순위는 선방이 입력된 연결 경기의 GR 시간을 사용합니다. 기본 60분은 GGFC 운영용 표본 기준이며 변경할 수 있습니다.</p><p>반올림 전 실제 비율로 정렬하며 같은 값은 공동순위(1·1·3)입니다. 동률 내 표시순서는 수행시간 내림차순·이름순입니다. 미기록·시간 미달·실점 배정 확인 대상은 아래에 순위 없이 표시합니다. 별도 종합 가중점수는 만들지 않습니다.</p><p>경기기록의 키퍼실점 ‘이름-실점(분)’과 앱에서 저장한 선방을 같은 경기·팀·선수로 연결합니다. 빈칸은 0회가 아닙니다. 선방 총합에는 시간이 없는 기록이 있을 수 있으므로 비율 계산은 연결 기록만 사용합니다. 현재 포지션이 GR이 아니어도 실제 골키퍼 수행 기록이 있으면 포함합니다. 많은 선방은 상대 슈팅 기회에도 영향을 받습니다.</p><p>예: 60분·실점 4골·선방 12회가 모두 같은 경기 집합이면 실점/15분=1, 선방/15분=3, 선방률=75%입니다. 이 순위는 선수 능력치나 카드 등급을 변경하지 않습니다.</p></details>'+
 '<details class="gk-method"><summary>경기별 원자료 · 연결 확인 '+data.issues.length+'건</summary>'+goalkeeperTableHtml(data,query)+'<div class="tablewrap">'+tbl(['날짜','선수','팀','경기','GR 분','실점','선방','확인'].map(t=>({t})),rows.flatMap(p=>p.rows.map(r=>[esc(r.date),esc(p.player),esc(r.team),esc(r.no+' / '+r.round),goalkeeperNumber(r.minutes),r.ga??'—',r.saves??'—',esc(r.warning)])))+'</div>'+data.issues.map(r=>'<p>'+esc(r.date+' '+r.team+' '+r.reason)+'</p>').join('')+'</details>';
 for(const [id,value] of Object.entries({grYear,grHalf,grMetric,grMinMinutes}))$('#'+id).value=value;
 root.onchange=e=>{const id=e.target.id;if(id==='grYear')grYear=e.target.value;else if(id==='grHalf')grHalf=e.target.value;else if(id==='grMetric')grMetric=e.target.value;else if(id==='grMinMinutes')grMinMinutes=Number(e.target.value);else return;renderGoalkeeperRanking();$('#'+id)?.focus();};
}

function renderPlayerGoalkeeper(player,query){
  const box=document.getElementById('playerCardGoalkeeper');if(!box)return;
  const data=goalkeeperStats(playerCardQueryMatches(query),player),p=data.players[0];box.hidden=!p;if(!p){box.innerHTML='';return;}
  box.innerHTML='<h4>GOALKEEPER · 조회기간 기록</h4>'+playerCardMetricHtml([{label:'키퍼 시간',value:p.gkGames?goalkeeperNumber(p.minutes):'—',unit:'분'},{label:'키퍼실점',value:p.gkGames?p.ga:'—',unit:'골'},{label:'선방',value:p.saveGames?p.saves:'—',unit:'회'},{label:'선방률',value:goalkeeperNumber(p.saveRate),unit:'%'},{label:'실점/15분',value:goalkeeperNumber(p.gaPer15,2),unit:'골'},{label:'선방/15분',value:goalkeeperNumber(p.savesPer15,2),unit:'회'}])+ '<p class="note">'+esc(goalkeeperStatus(p))+' · 비율 연결 '+p.pairedGames+'/'+p.games+'경기</p>'+goalkeeperMethodHtml()+'<details><summary>경기별 골키퍼 기록</summary><div class="tablewrap">'+tbl(['날짜','경기','팀','시간(분)','실점','선방','확인'].map(t=>({t})),p.rows.map(r=>[esc(r.date),esc(r.no+' / '+r.round),esc(r.team),goalkeeperNumber(r.minutes),r.ga??'—',r.saves??'—',esc(r.warning||'')]))+'</div></details>';
}
function goalkeeperAuditHtml(){
  const data=goalkeeperRecordData();
  return '<h4>키퍼실점 연결 확인</h4><p>연결 '+data.rows.length+'명·경기 / 확인 '+data.issues.length+'건. 원본 입력을 임의로 수정하지 않습니다.</p><div class="tablewrap">'+tbl(['날짜','경기','팀','원본','확인 사항'].map(t=>({t})),data.issues.map(r=>[esc(r.date),esc(r.no+' / '+r.round),esc(r.team),esc(r.text),esc(r.reason)]))+'</div>';
}
function teamRecordGrowth(value,key){const c=abilityConfig().teamRecords[key];return Math.min(Math.max(0,num(c.cap)),Math.max(0,num(value))*Math.max(0,num(c.rate)));}
function matchCompetition(m){
  if(!isLeagueFamilyComp(m?.comp))return m?.comp||'정규리그';
  const a=matchTeamGroup(m,m.home),b=matchTeamGroup(m,m.away);
  return a&&b?(a!==b?'인터리그':a==='A'?'슈퍼리그':'챌린지리그'):(m.comp||'정규리그');
}
function playerOpportunityCount(player,list,fallbackTeam){
  const actual=new Set(verifiedRecords().attendance.filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(player)).map(r=>r.id));
  return list.filter(m=>{
    if(actual.has(m.id))return true;
    if(!playerEligibleOn(player,m.date))return false;
    const assigned=squadPlayerTeams(m,player);
    if(assigned.length)return assigned.includes(m.home)||assigned.includes(m.away);
    return !squadScope(m).length&&(m.home===fallbackTeam||m.away===fallbackTeam);
  }).length;
}
function teamRecordAuditHtml(){
 const data=teamPlayerRecordLinks();
 const scoreIssues=[];for(const m of verifiedRecords().matches){for(const [team,score] of [[m.home,m.hs],[m.away,m.as]]){const goals=verifiedRecords().goals.filter(g=>g.id===m.id&&g.team===team).reduce((a,g)=>a+num(g.g),0);if(goals!==num(score))scoreIssues.push([esc(m.date),esc(m.no+' / '+m.round),esc(team),num(score),goals]);}}
 const row=(r,status)=>[esc(r.date),esc([r.no,r.round].filter(Boolean).join(' / ')),esc(r.team),esc(r.player),...APP_TEAM_RECORD_FIELDS.map(k=>esc(r.values?.[k]??r[k]??'—')),esc(status)];
 const rows=[...data.matched.map(r=>row(r,'연결 완료')),...data.issues.map(r=>row(r,r.reason))];
 return '<h4>원본 득점 확인</h4><p>팀 점수와 득점자 합계 불일치 '+scoreIssues.length+'건.</p><div class="tablewrap">'+tbl(['날짜','경기','팀','팀 득점','득점자 합계'].map(t=>({t})),scoreIssues)+'</div><h4>앱 카운트 연결</h4><p>연결 '+data.matched.length+'행 · 확인 필요 '+data.issues.length+'행.</p><div class="tablewrap">'+tbl(['날짜','경기','팀명','선수','유효슛','키패스','드리블 성공','수비성공','선방','상태'].map(t=>({t})),rows)+'</div>';
}

function applyUnified(objs){
  const M=[], A=[], G=[], S=[], F=[], MM=[], K=[], idx={}, last={}, seenTeamRows=new Map(),claimedScores=new Map();
  objs.forEach(o=>{
    const g=(...k)=>pick(o,...k);
    const carry=(field,...keys)=>{ const v=String(g(...keys)||"").trim(); if(v){ last[field]=v; return v; } return last[field]||""; };
    const date = normDate(carry("date","\ub0a0\uc9dc","\uacbd\uae30\uc77c","\uc77c\uc790"));
    const comp = carry("comp","\ub300\ud68c","\ub9ac\uadf8","\uc774\ubca4\ud2b8") || "\uc815\uaddc\ub9ac\uadf8";
    const no   = carry("no","\uacbd\uae30\ubc88\ud638","\uacbd\uae30No","\uacbd\uae30\uc21c","\ubc88\ud638") || "1";
    const halfV = normHalf(carry("half","\ubc18\uae30","\uc2dc\uc98c\uad6c\ubd84","\uae30\uac04"));
    const roundV = carry("round","\ub77c\uc6b4\ub4dc","Round","round","R","\ud68c\ucc28");
    const groupV = normalizeLeagueGroup(g("그룹","리그그룹","그룹명","Group","group"));
    const team = String(g("\ud300","\uc18c\uc18d\ud300","\uc6b0\ub9ac\ud300")||"").trim();
    const opp  = String(g("\uc0c1\ub300\ud300","\uc0c1\ub300")||"").trim();
    if(!date || !team) return;
    const gf=readMatchScore(g("\ub4dd\uc810","\uc810\uc218","\ub4dd\uc810\uc218"),date+' '+team+' 득점'), ga=readMatchScore(g("\uc2e4\uc810","\uc0c1\ub300\ub4dd\uc810"),date+' '+team+' 실점');
    const extraHeader=Object.keys(o).find(k=>k.replace(/\s/g,'')==='추가파울');
    const extraRaw=extraHeader===undefined?null:String(o[extraHeader]??'').trim();
    if(extraRaw!==null&&extraRaw!==''&&(!Number.isInteger(Number(extraRaw))||Number(extraRaw)<0))throw new Error('추가 파울은 0 이상의 정수 또는 빈칸이어야 합니다: '+date+' '+team);
    const extraFoul=extraRaw===null?null:Number(extraRaw||0);
    const pointDeduction=parsePointDeduction(g("승점삭감","승점차감"),date+" "+team);
    const foul=extraHeader===undefined?num(g("파울수","파울","팀파울")):0;
    const forfeit=isForfeitValue(g("몰수패","몰수","기권패","Forfeit","forfeit"));
    const coach=String(g("\uac10\ub3c5","\uac10\ub3c5\uba85")||"").trim();

    /* 같은 날짜에 경기번호가 반복되어도 대회·라운드·대진 조합으로 정확히 묶는다. */
    const pair = opp ? [team,opp].sort((a,b)=>a.localeCompare(b)).join("|") : "";
    const key = [date,comp,roundV,no,pair].join("#");
    const teamKey=key+'#'+team,content=JSON.stringify([gf,ga,foul,extraFoul,pointDeduction,forfeit,...Object.entries(o).filter(([k])=>!['날짜','대회','반기','라운드','경기번호','득점자 열 검사'].includes(k)).sort(([a],[b])=>a.localeCompare(b))]);
    if(seenTeamRows.has(teamKey)){if(seenTeamRows.get(teamKey)===content)return;throw new Error('경기기록 중복 행의 값이 다릅니다: '+date+' '+roundV+' '+no+' '+team+'. 원본 두 행을 확인하세요.');}
    seenTeamRows.set(teamKey,content);
    if(!claimedScores.has(key))claimedScores.set(key,new Map());claimedScores.get(key).set(team,{gf,ga});
    let m = idx[key];
    if(!m){
      m={ id:"M"+String(M.length+1).padStart(3,"0"), date, comp, no, half:halfV, round:roundV,
        home:team, away:opp, hs:gf, as:ga, hf:foul, af:0, homeGroup:groupV, awayGroup:"" };
      idx[key]=m; M.push(m);
    } else if(m.home===team){
      m.hs=gf; m.hf=foul; if(groupV) m.homeGroup=groupV; if(opp) m.away=opp;
    } else if(m.away===team || !m.away || m.away===opp){
      m.away=team; if(gf!==null)m.as=gf; m.af=foul; if(groupV) m.awayGroup=groupV;
      if(m.hs===null&&ga!==null)m.hs=ga;
      if(!m.home && opp) m.home=opp;
    } else {
      /* 동일 키에 다른 대진이 들어오면 별도 경기로 보존한다. */
      const altKey=key+"#"+team;
      m={ id:"M"+String(M.length+1).padStart(3,"0"), date, comp, no, half:halfV, round:roundV,
        home:team, away:opp, hs:gf, as:ga, hf:foul, af:0, homeGroup:groupV, awayGroup:"" };
      idx[altKey]=m; M.push(m);
    }
    const video=matchYoutubeMetadata(o).youtubeUrls||[];
    if(video.length)m.youtubeUrls=[...new Set([...matchYoutubeUrls(m),...video])];
    if(extraFoul!==null)m[m.home===team?'hExtraFouls':'aExtraFouls']=extraFoul;
    m[m.home===team?'hPointDeduction':'aPointDeduction']=pointDeduction;
    const assistRaw=String(g("어시스트","도움","도움선수")??'').trim();
    m[m.home===team?'hAssistsRecorded':'aAssistsRecorded']=assistRaw!=='';
    const keeperText=String(g("키퍼실점","골키퍼실점")||"").trim();
    if(keeperText)K.push({id:m.id,date,comp,round:roundV,no,team,text:keeperText});
    if(forfeit) markForfeitTeam(m,team);

    const names=[];
    for(let i=1;i<=MAXP;i++){ const v=String(g("\uc120\uc218"+i)||"").trim(); if(v) names.push(v); }
    if(!names.length){ const v=String(g("\uc120\uc218","\uc120\uc218\uba85","\uc774\ub984")||"").trim(); if(v) names.push(v); }
    [...new Set(names)].slice(0,MAXP).forEach(p=>{
      if(!A.some(x=>x.id===m.id && x.team===team && x.player===p)) A.push({ id:m.id, team, player:p, coach });
    });
    parseScorers(g("득점자","득점선수","골")).forEach(s=>{
      const ex=G.find(x=>x.id===m.id && x.team===team && x.player===s.player);
      if(ex) ex.g+=s.g; else G.push({ id:m.id, team, player:s.player, g:s.g, a:0 });
    });
    parseScorers(g("어시스트","도움","도움선수")).forEach(s=>{
      const ex=G.find(x=>x.id===m.id && x.team===team && x.player===s.player);
      if(ex) ex.a+=s.g; else G.push({ id:m.id, team, player:s.player, g:0, a:s.g });
    });
    parseScorers(g("개인파울","선수파울","파울선수")).forEach(s=>{
      const ex=F.find(x=>x.id===m.id && x.team===team && x.player===s.player);
      if(ex) ex.fouls+=s.g; else F.push({ id:m.id, team, player:s.player, fouls:s.g });
    });
    parseScorers(g("선방","세이브","선방선수")).forEach(s=>{
      const ex=S.find(x=>x.id===m.id && x.team===team && x.player===s.player);
      if(ex) ex.saves+=s.g; else S.push({ id:m.id, team, player:s.player, saves:s.g });
    });
    parseScorers(g("MOM","mom","M.O.M","맨오브더매치","경기MOM")).forEach(s=>{
      const ex=MM.find(x=>x.id===m.id && x.team===team && x.player===s.player);
      if(ex) ex.mom+=s.g; else MM.push({ id:m.id, team, player:s.player, mom:s.g });
    });
  });
  for(const [key,claims] of claimedScores){
    const m=idx[key],home=claims.get(m.home),away=claims.get(m.away);
    if(home&&away&&((home.gf!==null&&away.ga!==null&&home.gf!==away.ga)||(away.gf!==null&&home.ga!==null&&away.gf!==home.ga)))throw new Error('양 팀 득점·실점 불일치: '+m.date+' '+m.no+' / '+m.round+' '+m.home+' '+(home.gf??'미입력')+':'+(home.ga??'미입력')+' / '+m.away+' '+(away.gf??'미입력')+':'+(away.ga??'미입력')+'. 원본 양 팀 행을 확인하세요.');
  }
  if(!M.length) throw new Error("\uc720\ud6a8\ud55c \uacbd\uae30 \ud589\uc774 \uc5c6\uc2b5\ub2c8\ub2e4 (\ub0a0\uc9dc\u00b7\ud300 \ud655\uc778)");
  DB.matches=M; DB.attendance=A; DB.goals=G; DB.saves=S; DB.fouls=F; DB.moms=MM;
  DB.settings=DB.settings||{};DB.settings.goalkeeperEntries=K;
  return M.length;
}
function applyRows(kind, objs){
  if(Object.hasOwn(AT_AWARD_SHEETS,kind))return applyAllTimeAwardRows(kind,objs);
  if(kind==="leadership")return applyLeadershipRows(objs);
  if(kind==="championships")return window.GGFCManagers.importChampionships(objs);
  if(kind==="allTime")return applyAllTimeRows(objs);
  if(kind==="squads") return applySquadRows(objs);
  if(kind==="unified") return applyUnified(objs);
  if(kind==="rosterDraft"){
    const rows=objs.map(o=>({...SCHEMA.roster.map(o),source:'EXCEL_DRAFT'})).filter(r=>String(r.player||"").trim()&&!isOwnGoalPlayer(r.player));
    /* V3.17.3: Draft 업로드 시 기존 Firebase/local roster 초기화 */
    DB.roster=[];
    rows.forEach(r=>{
      const player=String(r.player||"").trim(), year=String(r.year||"").trim();
      const idx=DB.roster.findIndex(x=>String(x.player||"").trim()===player && String(x.year||"").trim()===year);
      if(idx>=0){
        const base=DB.roster[idx];
        Object.keys(r).forEach(k=>{ if(String(r[k]??"").trim()!=="") base[k]=r[k]; });
        // V3.17.3: Draft 사진(URL) 유지
        if(r.photo && String(r.photo).trim()) base.photo=String(r.photo).trim();
      }else DB.roster.push(r);
    });
    return rows.length;
  }
  const rows = objs.map(SCHEMA[kind].map).filter(r=>Object.values(r).some(v=>v!==""&&v!==0));
  if(kind==="matches") rows.forEach((r,i)=>{ if(!r.id) r.id="M"+String(i+1).padStart(3,"0"); });
  if(kind==='roster') rows.forEach(r=>{r.source='EXCEL_ROSTER';});
  DB[kind]=rows; return rows.length;
}
function rebuildRosterFromExcel(){
  const clean=[], seen=new Map(), matchMap=new Map((verifiedRecords().matches||[]).map(m=>[String(m.id),m]));
  const keyOf=(name,year)=>String(name||'').normalize('NFKC').trim()+'|'+String(year||'').trim();
  (DB.roster||[]).forEach(r=>{
    const name=String(r.player||'').normalize('NFKC').trim();
    if(!name || isOwnGoalPlayer(name)) return;
    const key=keyOf(name,r.year), row={...r,player:name,source:r.source||'EXCEL_DRAFT'};
    if(!seen.has(key)){seen.set(key,row);clean.push(row);}
    else Object.keys(row).forEach(k=>{if(String(row[k]??'').trim()) seen.get(key)[k]=row[k];});
  });
  ['attendance','goals','saves','fouls','moms'].forEach(kind=>(DB[kind]||[]).forEach(x=>{
    const name=String(x.player||'').normalize('NFKC').trim(); x.player=name;
    if(!name || isOwnGoalPlayer(name))return;
    const m=matchMap.get(String(x.id));
    const year=String(m?.date||x.date||'').slice(0,4), key=keyOf(name,year);
    if(!seen.has(key) && !seen.has(keyOf(name,''))){
      const row={year,team:x.team||'미등록',player:name,engName:'',pos:'',source:'MATCH_ONLY'};
      seen.set(key,row);clean.push(row);
    }
  }));
  DB.roster=clean;
  return clean.length;
}
function applyWorkbookSheets(sheets){
  const previous=DB, groups=new Map();
  sheets.forEach(s=>{if(s.kind==='teamRecords')return;if(!groups.has(s.kind))groups.set(s.kind,[]);groups.get(s.kind).push(...s.objs);});
  if(!groups.size)throw new Error('인식할 수 있는 시트가 없습니다. 통합 양식을 사용해 주세요.');
  const full=groups.has('unified')||groups.has('matches');
  const draft=groups.get('rosterDraft'), roster=groups.get('roster');
  DB=JSON.parse(JSON.stringify(previous));
  try{
    if(full){
      DB.settings=DB.settings||{};DB.settings.teamSquads=[];
      for(const k of ['matches','attendance','goals','saves','fouls','moms','specials','roster']) DB[k]=[];
    }
    for(const [kind,objs] of groups) if(kind!=='roster' && kind!=='rosterDraft') applyRows(kind,objs);
    if(draft||roster){
      applyRows('rosterDraft',[...(roster||[]),...(draft||[])]);
      // Keep the exact Draft membership when a workbook also has a general roster.
      const key=r=>normalizePlayerMatchKey(r.player)+'|'+String(r.year||'').trim();
      const draftKeys=new Set((draft||[]).map(SCHEMA.roster.map).map(key));
      DB.roster.forEach(r=>{r.source=(!draft||draftKeys.has(key(r)))?'EXCEL_DRAFT':'EXCEL_ROSTER';});
    }
    if(full||draft||roster){
      rebuildRosterFromExcel();
      const names=new Set(DB.roster.map(r=>r.player));
      DB.soccerbee=(DB.soccerbee||[]).filter(r=>names.has(r.player));
      DB.settings=DB.settings||{};
      DB.settings.rosterSource='EXCEL';DB.settings.rosterUpdatedAt=new Date().toISOString();
    }
    DB=GGFC.normalizeDB(DB);
    if(full||groups.has('squads'))assertMatchMetadata();
    v319CareerCache={};teamPlayerRecordCache=null;
    return [...groups.keys()].map(k=>LABEL[k]||k);
  } catch(e){DB=previous;throw e;}
}
const tournamentStorageOptions={engine:GGFCTournamentEngine,keeperEntries:GGFCTournamentStats.keeperEntries,
  youtubeUrls:raw=>matchYoutubeUrls({youtubeUrls:raw})};
const tournamentStorage=GGFCTournamentStorage.create({...tournamentStorageOptions,connection:()=>GGFC.tournamentStorageContext()});
const tournamentAdmin=GGFCTournamentAdmin.create({
  config:()=>window.GGFC_CONFIG, firebase:()=>window.firebase, paths:GGFCTournamentStorage,
  leagueStatus:()=>GGFC.publicCounterContext(), preview:()=>memberPreviewActive,
  async review(file){
    if (!/\.xlsx$/i.test(file.name)) throw new Error('챔스 Excel(.xlsx) 파일을 선택해 주세요.');
    const workbook=await importXlsx(await file.arrayBuffer(),{tournamentOnly:true});
    if (!tournamentAdmin.authorized) throw new Error('챔스 관리자 로그인과 이메일 인증을 다시 확인해 주세요.');
    return GGFCTournamentUpload.open(workbook,{store:dedicatedTournamentStorage,storage:GGFCTournamentStorage,
      guard:event=>verifyTournamentOverlap(DB,event),enabled:tournamentAdmin.connection().enabled,
      onSaved:()=>tournamentViews.invalidateEvents()});
  }
});
const dedicatedTournamentStorage=GGFCTournamentStorage.create({...tournamentStorageOptions,connection:tournamentAdmin.connection});
const tournamentViews=GGFCTournamentUI.create({
  load:()=>tournamentStorage.loadTournamentEvents(),engine:GGFCTournamentEngine,
  canReview:()=>tournamentAdmin.authorized||GGFC.authorized&&!memberPreviewActive,
  adminLogin:{visible:()=>tournamentAdmin.configured()&&!memberPreviewActive,open:tournamentAdmin.open},
  teamLogo:teamLogo,teamLabel:teamDisplayName,youtubeUrls:urls=>matchYoutubeUrls({youtubeUrls:urls}),
  currentView:()=>activeView,navigate:openMenuFromNavigation,canNavigate:menuViewAllowed,
  exports:{
    sizes:GGFCTournamentExport.sizes,
    canCombine:()=>admin && GGFC.authorized && !memberPreviewActive,
    async save(kind,model,events,size){
      if(kind==='png'){
        const brandLogo=document.querySelector('[data-card-center-src]')?.dataset.cardCenterSrc;
        const result=await GGFCTournamentExport.renderPoster(model,size,{teamLogo,teamLabel:teamDisplayName,brandLogo});
        const suffix=size==='1600x1600'?'':'_'+size;
        downloadBlob('GGFC_'+model.event.eventId+'_MATCH_RESULTS'+suffix+'.png',result.blob);
        return result.width+' × '+result.height+' PNG 다운로드'+(result.missingLogos?' · 엠블럼 대체 표시 '+result.missingLogos+'개':'');
      }
      const combined=kind==='combined';
      const leagueAdmin=admin&&GGFC.authorized&&!memberPreviewActive;
      const originals=tournamentAdmin.configured()?tournamentAdmin.authorized:leagueAdmin;
      if(combined&&!leagueAdmin)throw new Error('관리자 모드에서 통합 Excel을 저장할 수 있습니다.');
      if(combined&&!originals)throw new Error('챔스 관리자에도 로그인한 뒤 통합 Excel을 내려받아 주세요.');
      const selected=combined?events:[model.event];
      const privateStorage=tournamentAdmin.configured()?dedicatedTournamentStorage:tournamentStorage;
      const exportEvents=originals?await Promise.all(selected.map(async event=>{
        const full=await privateStorage.loadTournamentEvent(event.eventId);
        if(!full||full.revision!==event.revision)throw new Error('대회 기록이 변경됐습니다. 새로고침 후 내려받아 주세요.');
        return full;
      })):selected;
      const sheet=GGFCTournamentExport.exportTournamentSheet(exportEvents,GGFCTournamentDb.headers);
      const workbook=combined?[...buildRecordXlsx(),sheet]:[sheet];
      downloadBlob(combined?'GGFC_통합_챔스_'+ymd(new Date())+'.xlsx':'GGFC_'+model.event.eventId+'_챔스.xlsx',buildXlsx(workbook));
      return 'Excel 다운로드 · 재가져오기 시 경기 완료 승인 필요';
    }
  }
});
function prepareTournamentLeagueImport(sheets){
  const before=DB, source=JSON.stringify(before), revision=GGFC.publicCounterContext().revision;
  const counts=data=>Object.fromEntries(['matches','attendance','goals'].map(key=>[key,data[key].length]));
  try{
    applyWorkbookSheets(sheets);
    GGFCTournamentUpload.validateLegacyReplacement(before,DB,tournamentCompName);
    const candidate=DB;
    const verifyPreview=(checkPending=true)=>{
      if(!GGFC.canEdit()||(checkPending&&GGFC.pending))throw new Error('관리자 인증과 기존 공유 저장 상태를 확인해 주세요.');
      if(DB!==before||JSON.stringify(DB)!==source||GGFC.publicCounterContext().revision!==revision){
        throw Object.assign(new Error('검토 중 기존 기록이 변경됐습니다. 파일을 다시 열어 주세요.'),{code:'LEAGUE_CONFLICT'});
      }
      GGFCTournamentUpload.validateLegacyReplacement(DB,candidate,tournamentCompName);
    };
    let previewLeague;
    return {before:counts(before),after:counts(candidate),measure(selections){
      verifyPreview(false);
      const plan=tournamentStorage.planMixedBatch(selections,revision);
      previewLeague??=GGFC.prepareMixedLeague(candidate,revision);
      return GGFCTournamentStorage.assembleMixedUpdate(previewLeague,plan);
    },commit:async(selections)=>{
      verifyPreview();
      for(const {event} of selections)verifyTournamentOverlap(candidate,event);
      const batch=await tournamentStorage.prepareMixedBatch(selections,revision);
      verifyPreview();
      const saved=await GGFC.commitMixedImport(candidate,batch);
      atDraftBirths.capture(sheets,candidate);
      tournamentViews.invalidateEvents();
      return saved;
    }};
  }catch(error){
    return {error:error.message};
  }finally{
    DB=before;
    invalidateVerifiedRecords();
  }
}
function verifyTournamentOverlap(database,event){
  const overlaps=GGFCTournamentUpload.findLegacyCollisions(database,event,tournamentCompName);
  if(overlaps.length)throw Object.assign(new Error('기존 챔스 기록과 겹치는 대진: '+overlaps.map(row=>row.fixtureId).join(', ')+'. 이관 여부를 확인해 주세요.'),{code:'LEGACY_TOURNAMENT_CONFLICT'});
}
function reviewTournamentWorkbook(workbook){
  if(tournamentAdmin.configured()){
    throw new Error(workbook.legacySheets.length
      ? '통합 Excel에는 정규리그와 챔스가 함께 있습니다. 정규리그 파일과 챔스 시트만 있는 파일을 각각 사용해 주세요.'
      : '챔피언스리그 화면의 챔스 관리자에서 이 파일을 검토해 주세요.');
  }
  const legacy=workbook.legacySheets.length?prepareTournamentLeagueImport(workbook.legacySheets):null;
  const guard=event=>verifyTournamentOverlap(DB,event);
  return GGFCTournamentUpload.open(workbook,{store:tournamentStorage,storage:GGFCTournamentStorage,
    legacy,guard,enabled:GGFC.tournamentStorageContext().enabled});
}
async function importXlsx(buf,{tournamentOnly=false}={}){
  const zip=await unzip(buf), get=n=>zip[n]||zip[n.replace(/^\//,'')];
  const wb=xml(get('xl/workbook.xml')), rels=xml(get('xl/_rels/workbook.xml.rels'));
  const relMap={}; [...rels.getElementsByTagNameNS('*','Relationship')].forEach(r=>relMap[r.getAttribute('Id')]=r.getAttribute('Target'));
  const ss=get('xl/sharedStrings.xml'), shared=ss?[...xml(ss).getElementsByTagNameNS('*','si')].map(x=>x.textContent):[];
  const st=get('xl/styles.xml'), styles=dateStyleSet(st?xml(st):null), sheets=[], tournamentSheets=[];
  const date1904=/^(1|true)$/i.test(wb.getElementsByTagNameNS('*','workbookPr')[0]?.getAttribute('date1904')||'');
  for(const sh of [...wb.getElementsByTagNameNS('*','sheet')]){
    const name=sh.getAttribute('name');
    if(tournamentOnly&&!GGFCTournamentDb.isTournamentSheet(name)){
      throw new Error('챔스 시트만 들어 있는 Excel 파일을 선택해 주세요.');
    }
    const rid=sh.getAttribute('r:id')||sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
    let target=(relMap[rid]||'').replace(/^\//,''); if(!target.startsWith('xl/'))target='xl/'+target;
    const f=get(target);
    if(!f){
      if(GGFCTournamentDb.isTournamentSheet(name))throw new Error('챔스 시트를 읽을 수 없습니다.');
      continue;
    }
    const dir=target.slice(0,target.lastIndexOf('/')+1), file=target.slice(target.lastIndexOf('/')+1);
    const rf=get(dir+'_rels/'+file+'.rels'), links={}, linkRels={};
    if(rf)[...xml(rf).getElementsByTagNameNS('*','Relationship')].forEach(r=>{if(r.getAttribute('TargetMode')==='External')linkRels[r.getAttribute('Id')]=r.getAttribute('Target');});
    const doc=xml(f);
    [...doc.getElementsByTagNameNS('*','hyperlink')].forEach(h=>{const id=h.getAttribute('r:id')||h.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');if(linkRels[id])links[h.getAttribute('ref')]=linkRels[id];});
    const namedTournament=GGFCTournamentDb.isTournamentSheet(name);
    const rawRows=sheetRows(doc,shared,namedTournament?null:styles,links);
    const headers=rawRows[Math.max(0,workbookHeaderRowIndex(rawRows))]||[];
    if(namedTournament||GGFCTournamentDb.isTournamentSheet(name,headers)){
      const values=namedTournament?rawRows:sheetRows(doc,shared,null,links);
      const rows=[...doc.getElementsByTagNameNS('*','row')].map((row,index)=>({
        rowNumber:Number(row.getAttribute('r'))||index+1,
        cells:values[index],
        originalCells:[...row.getElementsByTagNameNS('*','c')].map(cell=>{
          const ref=cell.getAttribute('r');
          return {
            ref,type:cell.getAttribute('t'),style:cell.getAttribute('s'),
            value:(cell.getElementsByTagNameNS('*','v')[0]||cell.getElementsByTagNameNS('*','is')[0])?.textContent??null,
            formula:cell.getElementsByTagNameNS('*','f')[0]?.textContent??null,
            hyperlink:links[ref]||null
          };
        })
      }));
      tournamentSheets.push({name,rows,date1904});
      continue;
    }
    const objs=rowsToObjects(rawRows);
    const kind=detectKind(name,objs.length?Object.keys(objs[0]):headers);
    const award=Object.hasOwn(AT_AWARD_SHEETS,kind);
    if(!objs.length&&!award&&!['allTime','leadership','championships'].includes(kind))continue;
    if(award)validateAllTimeAwardHeaders(kind,headers);
    if(kind==='allTime')validateAllTimeHeaders(headers);
    if(kind==='leadership')validateLeadershipHeaders(headers);
    if(kind==='championships')window.GGFCManagers.validateHeaders(headers);
    if(kind)sheets.push({kind,objs});
  }
  if(tournamentSheets.length){
    const workbookPlayers=sheets.filter(s=>s.kind==='roster'||s.kind==='rosterDraft')
      .flatMap(s=>s.objs.map(row=>pick(row,'선수','선수명','이름','성명'))).filter(Boolean);
    const registeredPlayers=workbookPlayers.length?workbookPlayers:DB.roster.map(row=>row.player).filter(Boolean);
    return {tournaments:tournamentSheets.map(sheet=>GGFCTournamentDb.parseTournamentSheet(sheet,{parseScorers,registeredPlayers})),legacySheets:sheets};
  }
  if(tournamentOnly)throw new Error('Excel에서 챔스 시트를 찾을 수 없습니다.');
  const previous=DB;
  const result=applyWorkbookSheets(sheets);
  try{
    GGFCTournamentUpload.validateLegacyReplacement(previous,DB,tournamentCompName);
    atDraftBirths.capture(sheets,DB);
    return result;
  }catch(error){
    DB=previous;
    invalidateVerifiedRecords();
    throw error;
  }
}

function importCsvFile(text){
  const objs = parseCSV(text);
  if(!objs.length) throw new Error("데이터가 비어 있습니다");
  const kind = detectKind("", Object.keys(objs[0]));
  if(!kind) throw new Error("헤더를 인식하지 못했습니다. 통합 양식의 헤더를 사용해 주세요");
  const previous=DB;DB=JSON.parse(JSON.stringify(DB));
  try{
    const n=applyRows(kind,objs);
    if(['unified','matches','squads'].includes(kind))assertMatchMetadata();
    return LABEL[kind]+" "+n+(kind==="unified"?"경기":"행")+"을 반영했습니다.";
  }catch(e){DB=previous;throw e;}
}

/* ---------- derived ---------- */
function normHalf(v){
  const t=String(v||"").trim().toLowerCase();
  if(!t) return "";
  if(/^(h1|1|1h)$/.test(t) || /\uc0c1\ubc18|\uc804\ubc18/.test(t)) return "H1";
  if(/^(h2|2|2h)$/.test(t) || /\ud558\ubc18|\ud6c4\ubc18/.test(t)) return "H2";
  return "";
}
function halfLabel(h){ return h==="H1"?"\uc0c1\ubc18\uae30":h==="H2"?"\ud558\ubc18\uae30":""; }
function dateAddDays(dateStr,days){
  const d=new Date(String(dateStr||"")+"T00:00:00Z");
  if(isNaN(d.getTime())) return dateStr||"";
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function splitRangeIntoThree(start,end){
  const a=new Date(String(start||"")+"T00:00:00Z"), b=new Date(String(end||"")+"T00:00:00Z");
  if(isNaN(a.getTime())||isNaN(b.getTime())||b<a) return [{s:start,e:end},{s:start,e:end},{s:start,e:end}];
  const total=Math.floor((b-a)/86400000)+1;
  return [0,1,2].map(i=>{
    const so=Math.floor(total*i/3), next=Math.floor(total*(i+1)/3);
    return {s:dateAddDays(start,so),e:dateAddDays(start,Math.max(so,next-1))};
  });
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
function seasonLabel(){
  if(seasonYear==="ALL") return "전체 기간";
  return seasonYear+"년 "+(half==="H1"?"상반기":half==="H2"?"하반기":"연간");
}
function matches(){ return verifiedRecords().matches.filter(m=> (comp==="ALL" || matchCompetition(m)===comp) && inSeason(m) ); }
function scheduleMatches(){return verifiedRecords().allMatches.filter(m=>(comp==='ALL'||matchCompetition(m)===comp)&&inSeason(m));}
function matchIds(){ return new Set(matches().map(m=>m.id)); }
function latestMatchDate(){
  return verifiedRecords().matches.map(m=>normDate(m.date)).filter(Boolean).sort().pop()||"";
}
/* DB 최종 경기일을 기준으로 시즌 → 반기 → 대표승점 구간까지 하나의 기본 조회 컨텍스트로 맞춘다. */
function latestDbPeriodContext(date){
  const d=normDate(date||latestMatchDate());
  if(!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const year=d.slice(0,4), c=seasonCfg(year);
  const half=(d>=c.h2s)?"H2":"H1";
  const segs=(c.repSegments&&Array.isArray(c.repSegments[half]))?c.repSegments[half]:[];
  let idx=segs.findIndex(seg=>{const s=normDate(seg&&seg.s),e=normDate(seg&&seg.e);return s&&e&&d>=s&&d<=e;});
  if(idx<0){
    /* 구간 사이에 빈 날짜가 있어도 최종일 직전의 가장 가까운 구간을 선택한다. */
    for(let i=0;i<segs.length;i++){const ss=normDate(segs[i]&&segs[i].s);if(ss&&ss<=d) idx=i;}
    if(idx<0 && segs.length) idx=0;
  }
  const seg=idx>=0?segs[idx]:null;
  return {date:d,year,half,segment:idx>=0?String(idx+1):"ALL",segmentIndex:idx,
    segmentStart:seg?normDate(seg.s):"",segmentEnd:seg?normDate(seg.e):"",
    halfStart:half==="H2"?c.h2s:c.h1s,halfEnd:half==="H2"?c.h2e:c.h1e};
}
function resetDashboardRankingDefaults(year){
  const y=String(year||latestMatchDate().slice(0,4)||new Date().getFullYear()),c=seasonCfg(y);
  rankingRangeYear=y;rankingRangeMode='H2';rankingRangeSegment='ALL';rankingRangeStart=c.h2s;rankingRangeEnd=c.h2e;
  h2hRangeYear=y;h2hRangeMode='H2';h2hRangeSegment='ALL';h2hRangeStart=c.h2s;h2hRangeEnd=c.h2e;
}
function applyLatestDbPeriodDefaults(force=false){
  const ctx=latestDbPeriodContext(); if(!ctx) return null;
  const sig=[ctx.date,ctx.year,ctx.half,ctx.segment].join("|");
  if(!force && latestDbPeriodSignature===sig) return ctx;
  latestDbPeriodSignature=sig;
  /* 경기기록 / 팀기록 / 선수기록은 공통 record 상태를 사용한다. */
  recordYear=ctx.year; recordMode=ctx.half; recordSegment=ctx.segment; recordDate=ctx.date;
  recordStart=ctx.segmentStart||ctx.halfStart; recordEnd=ctx.date;
  resetDashboardRankingDefaults(ctx.year);
  /* 선수 능력치는 최종 경기일 현재, 해당 반기로 맞춘다. */
  abilityYear=ctx.year; abilityHalf=ctx.half; abilityAsOfDate=ctx.date;
  dashDate=ctx.date; selDay=ctx.date;
  const p=ctx.date.split("-"); if(p.length===3) calRef=new Date(+p[0],+p[1]-1,1);
  return ctx;
}
function focusDashboardDate(date){
  const d=normDate(date);
  if(!d) return;
  comp="ALL"; seasonYear="ALL"; half="ALL"; dashDate=d; selDay=d;
  applyLatestDbPeriodDefaults(true);
  goTab("dash");
  if(location.hash!=="#dash") history.replaceState(null,"","#dash");
}
function teamList(){
  const s=new Set(); verifiedRecords().matches.forEach(m=>{ if(m.home)s.add(m.home); if(m.away)s.add(m.away); });
  verifiedRecords().attendance.forEach(a=>{ if(a.team)s.add(a.team); });
  return [...s].sort();
}
function compList(){ const s=new Set(verifiedRecords().matches.map(m=>matchCompetition(m))); return [...s]; }
function result(hs,as_){ return hs>as_?"W":hs<as_?"L":"D"; }
function isForfeitValue(v){
  const t=String(v??"").trim().toLowerCase().replace(/\s+/g,"");
  return !!t && (/몰수패|기권패|forfeit/.test(t) || /^(o|y|yes|예|1|true)$/.test(t));
}
function forfeitTeamNames(m){
  const a=[];
  if(Array.isArray(m&&m.forfeitTeams)) m.forfeitTeams.forEach(t=>{ if(t&&!a.includes(t)) a.push(t); });
  if(m&&m.forfeitTeam&&!a.includes(m.forfeitTeam)) a.push(m.forfeitTeam);
  return a;
}
function markForfeitTeam(m,team){
  if(!m||!team) return;
  const a=forfeitTeamNames(m); if(!a.includes(team)) a.push(team); m.forfeitTeams=a;
}
function isForfeitTeam(m,team){ return forfeitTeamNames(m).includes(team); }
function matchResult(m,team){
  if(!m || (team!==m.home && team!==m.away)||matchCompletionReason(m)) return null;
  const ff=forfeitTeamNames(m).filter(t=>t===m.home||t===m.away);
  if(ff.length===1) return ff[0]===team?"L":"W";
  return team===m.home?result(num(m.hs),num(m.as)):result(num(m.as),num(m.hs));
}
function forfeitText(m){ const a=forfeitTeamNames(m); return a.length?"몰수패: "+a.join(", "):""; }

/* 신양식 팀파울 = 개인파울 합계 + 추가 파울. 구양식은 기존 fallback 유지.
   개인 기록이 없을 때만 기존 파울수(hf/af)를 사용해 이중 집계를 방지한다.
   원본 필드는 유지하므로 조회·내보내기·재업로드를 반복해도 파울이 늘지 않는다. */
function personalTeamFoulIndex(list){
  const matchesById=new Map((list||[]).map(m=>[String(m.id??"").trim(),m]));
  const totals=new Map();
  (verifiedRecords().fouls||[]).forEach(r=>{
    const id=String(r.id??"").trim(), m=matchesById.get(id);
    const team=String(r.team||"").trim(), player=String(r.player||"").trim(), count=num(r.fouls);
    if(!id||!m||!player||isOwnGoalPlayer(player)||!Number.isFinite(count)||count<=0) return;
    if(team!==String(m.home||"").trim() && team!==String(m.away||"").trim()) return;
    if(!totals.has(id)) totals.set(id,new Map());
    const byTeam=totals.get(id); byTeam.set(team,(byTeam.get(team)||0)+count);
  });
  return totals;
}
function matchTeamFouls(m,index){
  const byTeam=(index||personalTeamFoulIndex([m])).get(String(m.id??"").trim());
  const value=(team,raw,extra)=>{
    if(extra!==null&&extra!==undefined)return Math.max(0,num(extra))+(byTeam?.get(String(team||'').trim())||0);
    const key=String(team||"").trim();
    if(byTeam&&byTeam.has(key)) return byTeam.get(key);
    const n=num(raw); return Number.isFinite(n)?Math.max(0,n):0;
  };
  return {home:value(m.home,m.hf,m.hExtraFouls),away:value(m.away,m.af,m.aExtraFouls)};
}
function exportAdditionalFouls(m,team){
 const side=team===m.home?'home':'away',extra=side==='home'?m.hExtraFouls:m.aExtraFouls;
 if(extra!==null&&extra!==undefined)return Math.max(0,num(extra));
 const index=personalTeamFoulIndex([m]),personal=index.get(String(m.id))?.get(team)||0;
 return Math.max(0,matchTeamFouls(m,index)[side]-personal);
}
function totalTeamFouls(list){
  const index=personalTeamFoulIndex(list);
  return list.reduce((sum,m)=>{const f=matchTeamFouls(m,index);return sum+f.home+f.away;},0);
}
function parsePointDeduction(value,context=''){
 const raw=String(value??'').trim();if(!raw)return 0;
 const n=Number(raw);if(!/^\d+$/.test(raw)||!Number.isSafeInteger(n)||n<0)throw new Error('승점삭감은 차감할 점수를 0 이상의 정수로 입력하세요: '+context);
 return n;
}
function matchPointDeduction(m,team){
 const value=team===m.home?m.hPointDeduction:team===m.away?m.aPointDeduction:0;
 return Math.max(0,num(value));
}
function applyPersonalPointDeduction(row,m,team){
  const deduction=matchPointDeduction(m,team);
  row.pointDeduction=(row.pointDeduction||0)+deduction;
  row.pts-=deduction;
  row.grossPts=row.pts+row.pointDeduction;
}
function teamStats(){return statsFromMatches(matches());}
function matchById(){ const m={}; verifiedRecords().matches.forEach(x=>m[x.id]=x); return m; }

function playerStats(){return queryPlayerStats(matches()).sort((a,b)=>b.pts-a.pts||b.g-a.g||b.att-a.att);}
function attendanceRate(){
  const total = matches().length;
  return total;
}
function yearList(){
  const s=new Set();
  verifiedRecords().matches.forEach(m=>{ const y=String(m.date||"").slice(0,4); if(/^\d{4}$/.test(y)) s.add(y); });
  return [...s].sort().reverse();
}

/* 날짜별 스쿼드와 선수 참가 시작일. 출석 원본은 스쿼드로 덮어쓰지 않는다. */
function rosterStartDateCell(o){
  const raw=String(pick(o,'시작일자','시작일','출전시작일','참가시작일')||'').trim();
  if(!raw)return '';
  const value=normDate(raw);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)
    throw new Error((pick(o,'선수','선수명','이름')||'선수')+' 시작일자를 확인하세요: '+raw);
  return value;
}
function applySquadRows(objs){
  const rows=[],seen=new Set();
  objs.forEach(o=>{
    const team=String(pick(o,'팀','소속팀')||'').trim();if(!team)return;
    const date=rosterStartDateCell({'시작일자':pick(o,'날짜','일자','시작일자'),'선수명':team});
    if(!date)throw new Error(team+' 팀스쿼드 적용 날짜가 없습니다.');
    const comp=String(pick(o,'대회','리그')||'정규리그').trim(),key=JSON.stringify([date,isLeagueFamilyComp(comp)?'LEAGUE':comp,team]);
    if(seen.has(key))throw new Error(date+' '+team+' 팀스쿼드가 중복되었습니다.');seen.add(key);
    const members=[],names=new Set();
    const add=(name,role)=>{name=String(name||'').normalize('NFKC').trim();const k=normalizePlayerMatchKey(name);if(!k||names.has(k)||isOwnGoalPlayer(name))return;names.add(k);members.push({player:name,role});};
    add(pick(o,'감독','감독명'),'감독');add(pick(o,'코치','코치명'),'코치');
    for(let i=1;i<=15;i++)add(pick(o,'선수'+i),'선수');
    rows.push({date,comp,half:normHalf(pick(o,'반기')),group:normalizeLeagueGroup(pick(o,'그룹')),team,members});
  });
  DB.settings=DB.settings||{};DB.settings.teamSquads=rows.sort((a,b)=>a.date.localeCompare(b.date));return rows.length;
}
function squadRows(){return Array.isArray(DB.settings?.teamSquads)?DB.settings.teamSquads:[];}
let squadLookupCache={source:null,length:0,scopes:new Map(),teams:new Map(),players:new Map()};
function squadCache(){
  const source=DB.settings?.teamSquads;
  if(squadLookupCache.source!==source||squadLookupCache.length!==(source?.length||0))squadLookupCache={source,length:source?.length||0,scopes:new Map(),teams:new Map(),players:new Map()};
  return squadLookupCache;
}
// Team affiliation and staff are effective-dated squad data, never match-row overrides.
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
function squadStaffAtMatch(m,team){
  const row=squadAtMatch(m,team),members=row?.members||[];
  return {date:row?.date||'',directors:members.filter(r=>r.role==='감독').map(r=>r.player),coaches:members.filter(r=>r.role==='코치').map(r=>r.player)};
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
// Reuse deterministic work only within one synchronous render; never across DB updates.
let renderCalculationCache=null;
function analysisAttendance(list){
  const key=renderCalculationCache?JSON.stringify(list):null;
  if(key!==null&&renderCalculationCache.attendance.has(key))return renderCalculationCache.attendance.get(key).slice();
  const map=new Map(list.map(m=>[detailMatchKey(m.id),m]));
  const result=verifiedRecords().attendance.filter(r=>{
    const m=map.get(detailMatchKey(r.id));if(!m||!playerEligibleOn(r.player,m.date))return false;
    const squad=squadAtMatch(m,String(r.team||'').trim());
    return !squad||squad.members.some(x=>normalizePlayerMatchKey(x.player)===normalizePlayerMatchKey(r.player));
  });
  if(key!==null)renderCalculationCache.attendance.set(key,result);
  return result.slice();
}
function squadRecordIssues(list=verifiedRecords().matches,players=null){
  const map=new Map(list.map(m=>[detailMatchKey(m.id),m])),issues=new Map();
  verifiedRecords().attendance.forEach(r=>{
    const m=map.get(detailMatchKey(r.id));if(!m||(players&&!players.includes(r.player)))return;
    const squad=squadAtMatch(m,r.team),assigned=squadPlayerTeams(m,r.player);
    let reason=!playerEligibleOn(r.player,m.date)?'시작일 이전 출석':squad&&!squad.members.some(x=>normalizePlayerMatchKey(x.player)===normalizePlayerMatchKey(r.player))?'스쿼드와 출석팀 불일치':'';
    if(!reason&&assigned.length>1)reason='여러 팀 스쿼드에 중복 등록';
    if(reason){const key=JSON.stringify([m.date,r.team,r.player,reason]);issues.set(key,{date:m.date,player:r.player,team:r.team,assigned:assigned.join(', ')||'명단 없음',reason});}
  });
  return [...issues.values()];
}
function squadAttendanceMembers(list,team){
  const members=new Map(),key=normalizePlayerMatchKey;
  list.filter(m=>m.home===team||m.away===team).forEach(m=>{(squadAtMatch(m,team)?.members||[]).forEach(r=>members.set(key(r.player),{...r,att:false}));});
  const ids=new Set(list.map(m=>detailMatchKey(m.id)));
  verifiedRecords().attendance.filter(r=>ids.has(detailMatchKey(r.id))&&r.team===team).forEach(r=>{
    const k=key(r.player);if(!k)return;
    const existing=members.get(k);members.set(k,{player:r.player,role:existing?.role||'명단 외',att:true});
  });
  return [...members.values()];
}
function squadAttendanceHtml(list,team){
  return squadAttendanceMembers(list,team).map(r=>{
    const label=esc(r.player)+(r.role==='감독'||r.role==='코치'?' <small>('+r.role+')</small>':'');
    return r.att?'<strong class="squad-present">'+label+'</strong>':'<span class="squad-absent">'+label+'</span>';
  }).join(', ');
}

function chemMatches(){
  return matches().filter(m=> chemYear==="ALL" || String(m.date||"").slice(0,4)===chemYear );
}
function chemPlayers(){
  const ids=new Set(chemMatches().map(m=>detailMatchKey(m.id))), s=new Set();
  analysisAttendance(chemMatches()).forEach(r=>{ if(ids.has(detailMatchKey(r.id)) && r.player && !isOwnGoalPlayer(r.player)) s.add(r.player); });
  return [...s].sort(compareNamesKo);
}
function analysisGoalLookup(list){
  const matchesById=new Map(list.map(m=>[detailMatchKey(m.id),m])),teamsByPlayer=new Map(),goals=new Map();
  const playerKey=(id,name)=>JSON.stringify([id,normalizePlayerMatchKey(name)]);
  const goalKey=(id,team,name)=>JSON.stringify([id,String(team||'').trim(),normalizePlayerMatchKey(name)]);
  analysisAttendance(list).forEach(r=>{
    const id=detailMatchKey(r.id),m=matchesById.get(id),team=String(r.team||'').trim();
    if(!m||!r.player||![m.home,m.away].includes(team))return;
    const key=playerKey(id,r.player);if(!teamsByPlayer.has(key))teamsByPlayer.set(key,new Set());teamsByPlayer.get(key).add(team);
  });
  verifiedRecords().goals.forEach(r=>{
    const id=detailMatchKey(r.id),m=matchesById.get(id),name=String(r.player||'').trim();
    if(!m||!name||isOwnGoalPlayer(name))return;
    let team=String(r.team||'').trim();
    if(!team){const candidates=teamsByPlayer.get(playerKey(id,name));if(candidates?.size!==1)return;team=[...candidates][0];}
    if(![m.home,m.away].includes(team))return;
    const key=goalKey(id,team,name);goals.set(key,(goals.get(key)||0)+num(r.g));
  });
  return (id,team,name)=>goals.get(goalKey(detailMatchKey(id),team,name))||0;
}
/* Explicit measurements only: a blank is not a measured zero. */
const PARTNER_RECORD_RULES=[{key:'sot',label:'유효슛',weight:.25,reference:4},{key:'keyPass',label:'키패스',weight:.25,reference:3},{key:'defSuccess',label:'수비성공',weight:.30,reference:6},{key:'saves',label:'선방',weight:.20,reference:4}];
function explicitPerformanceRows(){
  const map=new Map(),key=r=>JSON.stringify([detailMatchKey(r.id),String(r.team||'').trim(),normalizePlayerMatchKey(r.player)]);
  teamPlayerRecordLinks().matched.forEach(r=>map.set(key(r),{...r}));
  const saves=new Map();playerSaveRows().forEach(r=>{if(r.saves===null||r.saves===undefined)return;const k=key(r);if(!map.has(k))map.set(k,{id:r.id,team:r.team,player:r.player});saves.set(k,(saves.get(k)||0)+num(r.saves));});saves.forEach((value,k)=>map.get(k).saves=value);
  return [...map.values()];
}
function partnerRecordBonus(a,b,shared,rows){
  const names=new Set([a,b].map(normalizePlayerMatchKey)),games=new Set(shared.map(r=>JSON.stringify([detailMatchKey(r.id),r.team])));
  const selected=rows.filter(r=>names.has(normalizePlayerMatchKey(r.player))&&games.has(JSON.stringify([detailMatchKey(r.id),r.team])));
  const metrics=PARTNER_RECORD_RULES.map(rule=>{
    const observed=selected.filter(r=>r[rule.key]!==null&&r[rule.key]!==undefined&&Number.isFinite(Number(r[rule.key]))),n=new Set(observed.map(r=>detailMatchKey(r.id))).size,total=observed.reduce((s,r)=>s+Math.max(0,Number(r[rule.key])),0),rate=n?total/n:null,coverage=games.size?n/games.size:0;
    const points=n?8*rule.weight*Math.min(rate/rule.reference,1)*Math.min(n/5,1)*coverage:0;
    return {...rule,games:n,total:n?total:null,rate,coverage,points};
  });
  return {bonus:metrics.reduce((s,r)=>s+r.points,0),metrics};
}
function partnerRecordSummary(row){return (row.recordMetrics||[]).map(r=>r.label+' '+(r.total===null?'미기록':r.total+'회 / '+r.games+'경기')).join(' · ');}
function newRecordMethodHtml(){return '<section class="new-record-method"><h4>베스트커플 · DUO 신규 기록 반영 (V3.25.9)</h4><p>같은 경기·팀에 실제 함께 출전한 두 선수의 명시 기록만 커플 보너스에 포함합니다. 기존 점수 = 승률×0.5 + 동행 비율×0.3 + min(동행 경기당 본인 득점×33,100)×0.2. 최종 = round(min(100, 기존 점수 + 신규 기록 보너스)). 감독점수는 유지합니다.</p><p>항목별 보너스 = 8 × 가중치 × min(기록 경기당 두 선수의 확인된 합계 ÷ 기준,1) × min(기록 경기 수÷5,1) × (기록 경기 수÷동행 경기 수). 유효슛 25%/기준 4회, 키패스 25%/3회, 수비성공 30%/6회, 선방 20%/4회. 총 보너스 최대 8점이며 100점 상한에서 실제 반영량은 작아질 수 있습니다. 기준은 GGFC 초기 운영값입니다.</p><p>빈칸은 0이 아닙니다. 두 선수 중 한 명만 기록한 경기는 확인된 횟수만 합산합니다. 표본·기록 비율로 보너스를 축소하므로 오래된 미기록 경기 때문에 감점하지 않습니다. 실제 두 선수 사이의 패스나 득점 연결을 입증하는 지표는 아닙니다.</p><p>DUO는 시즌별로 항목을 기록한 경기당 평균을 선수 간 백분위로 환산합니다. 항목별 기록 5경기 이상, 본인 출전 대비 기록률 50% 이상, 비교 가능 선수 4명 이상이어야 직접 반영합니다. ATTACK=기존 축 80%+유효슛 20%, CREATION=기존 축 75%+키패스 25%, POWER=기존 축 70%+수비성공 20%+선방 10%. 사용 불가능한 항목은 제외하고 남은 가중치를 재정규화합니다. 선방 횟수는 수비 관여도이며 키퍼 능력의 절대평가가 아닙니다.</p><p>DUO 최종의 특성 70%·동행 성적 20%·CHEMISTRY 10%와 20종 분류 조건은 유지합니다. CHEMISTRY에는 신규 커플점수가 연결됩니다. 기존 SHO/PAS/DEF의 기록 성장에 더해 직접 관여 지표를 작은 비중으로 반영하므로 효과가 완전히 독립적이지는 않습니다. 사커비 배점과 능력치 상승·하강 계수는 이번 변경에서 유지합니다.</p></section>';}

function chemistryAttendanceGroups(ms,M){
 const key=renderCalculationCache?JSON.stringify(ms.map(m=>detailMatchKey(m.id))):null;
 if(key!==null&&renderCalculationCache.chemistry.has(key))return renderCalculationCache.chemistry.get(key);
  const attendance=analysisAttendance(ms).map(r=>({...r,id:detailMatchKey(r.id),player:String(r.player||'').trim(),team:String(r.team||'').trim()})).filter(r=>{
    const m=M.get(r.id);return m&&r.player&&!isOwnGoalPlayer(r.player)&&[m.home,m.away].includes(r.team);
  });
  const playerTeams=new Map();
  attendance.forEach(r=>{const key=JSON.stringify([r.id,r.player]);if(!playerTeams.has(key))playerTeams.set(key,new Set());playerTeams.get(key).add(r.team);});
  const groups=new Map();
  attendance.forEach(r=>{
    // 같은 경기의 중복 출석을 한 번만 세고, 양 팀으로 중복 등록된 모호한 선수는 제외한다.
    if(playerTeams.get(JSON.stringify([r.id,r.player])).size!==1)return;
    const key=JSON.stringify([r.id,r.team]);
    if(!groups.has(key))groups.set(key,{id:r.id,team:r.team,players:new Set(),coaches:new Set()});
    const group=groups.get(key);group.players.add(r.player);
    squadStaffAtMatch(M.get(r.id),r.team).directors.forEach(name=>group.coaches.add(name));
  });

 if(key!==null)renderCalculationCache.chemistry.set(key,groups);
 return groups;
}
function chemistry(target,list){
  const ms=uniqueRecordMatches(list||chemMatches()), M=new Map(ms.map(m=>[detailMatchKey(m.id),m]));
  const goal=analysisGoalLookup(ms),performanceRows=explicitPerformanceRows();
  const groups=chemistryAttendanceGroups(ms,M);
  const mates=new Map(),coaches=new Map();let base=0,baseGoals=0,bw=0,bd=0,bl=0;
  groups.forEach(group=>{
    if(!group.players.has(target))return;
    const m=M.get(group.id),res=matchResult(m,group.team);if(!res)return;
    const tg=goal(group.id,group.team,target);base++;baseGoals+=tg;
    if(res==='W')bw++;else if(res==='D')bd++;else bl++;
    const add=(map,name,mg)=>{
      if(!name||name===target)return;
      if(!map.has(name))map.set(name,{name,p:0,w:0,d:0,l:0,tg:0,mg:0,shared:[]});
      const row=map.get(name);row.p++;row[res.toLowerCase()]++;row.tg+=tg;row.mg+=mg;row.shared.push({id:group.id,team:group.team});
    };
    group.players.forEach(name=>add(mates,name,goal(group.id,group.team,name)));
    group.coaches.forEach(name=>add(coaches,name,0));
  });
  const baseGpg=base?Math.round(baseGoals/base*100)/100:0;
  const finish=(map,withRecords=false)=>[...map.values()].map(row=>{
    const rate=pct(row.w,row.p),att=pct(row.p,base),gpg=row.p?Math.round(row.tg/row.p*100)/100:0;
    const mgpg=row.p?Math.round(row.mg/row.p*100)/100:0,diff=Math.round((gpg-baseGpg)*100)/100;
    const record=withRecords?partnerRecordBonus(target,row.name,row.shared,performanceRows):{bonus:0,metrics:[]};
    const parts=coupleScoreBreakdown(rate,att,gpg,record.bonus),score=parts.score;
    return Object.assign(row,{rate,att,gpg,mgpg,diff,score,recordBonus:record.bonus,appliedRecordBonus:parts.recordPoints,recordMetrics:record.metrics});
  }).sort((a,b)=>b.score-a.score||b.p-a.p);
  return {mates:finish(mates,true),coaches:finish(coaches),base,baseGoals,baseGpg,bw,bd,bl,baseRate:pct(bw,base)};
}

/* ---------- renderers ---------- */
function tbl(cols, rows){
  if(!rows.length) return '<div class="empty">데이터가 없습니다. <b>데이터 관리</b> 탭에서 기록을 업로드하세요.</div>';
  return '<table><thead><tr>'+cols.map(c=>'<th scope="col" style="text-align:center!important;vertical-align:middle" class="'+(c.n?"num":"")+'">'+esc(c.t)+'</th>').join("")+'</tr></thead><tbody>'+
    rows.map(r=>'<tr>'+r.map((c,i)=>'<td class="'+(cols[i].n?"num":"")+'">'+c+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
}
function ensureLogoSettings(){
  DB.settings=DB.settings||{};
  DB.settings.seasons=DB.settings.seasons||{};
  DB.settings.teamLogos=DB.settings.teamLogos||{};
  DB.settings.teamNames=DB.settings.teamNames||{};
  DB.settings.headerLogo=DB.settings.headerLogo||"";
  DB.settings.headerLogoSecondary=DB.settings.headerLogoSecondary||"";
  DB.settings.leagueLogos=DB.settings.leagueLogos||{A:"",B:""};
  if(!("A" in DB.settings.leagueLogos)) DB.settings.leagueLogos.A="";
  if(!("B" in DB.settings.leagueLogos)) DB.settings.leagueLogos.B="";
  DB.settings.display=DB.settings.display||{};
  if(!String(DB.settings.display.brandTitle||"").trim()) DB.settings.display.brandTitle="GGFC";
  if(!String(DB.settings.display.leagueA||"").trim()) DB.settings.display.leagueA="슈퍼리그";
  if(!String(DB.settings.display.leagueB||"").trim()) DB.settings.display.leagueB="챌린지리그";
}
function displaySettings(){
  ensureLogoSettings();
  return DB.settings.display;
}
function teamDisplayName(name){
  ensureLogoSettings();
  const key=String(name||"").trim();
  return String(DB.settings.teamNames[key]||key).trim() || key;
}
function headerLogo(key="brand"){ ensureLogoSettings(); return safeLogoSrc(key==="secondary"?DB.settings.headerLogoSecondary:DB.settings.headerLogo); }
function appInterfaceLogo(){
  return document.querySelector('link[rel="apple-touch-icon"]').getAttribute('href');
}
function appBrandLogo(){
  return document.querySelector('link[rel="apple-touch-icon"]').dataset.cardBrandSrc||appInterfaceLogo();
}
function renderHeaderLogo(){
  const box=$("#topBrandLogo"); if(!box) return;
  const src=headerLogo()||appInterfaceLogo();
  box.innerHTML='<img src="'+src+'" alt="GGFC 로고">';
  const second=headerLogo('secondary');
  for(const id of ['topSecondaryLogo']){
    const el=document.getElementById(id);if(!el)continue;
    el.hidden=!second;el.innerHTML=second?'<img src="'+second+'" alt="추가 헤더 로고">':'';
  }
}
function renderDisplaySettings(){
  window.GGFCStadiumTheme?.configure(DB.settings?.stadiumTheme);
  renderCareerFrameSettings();
  renderPlayerCardDesignSettings();renderAnalysisStartSettings();
  if(careerFrameCardContext&&document.getElementById('playerCardMask')?.classList.contains('on'))renderCareerFrame(careerFrameCardContext.player,careerFrameCardContext.cutoff);
  const d=displaySettings();
  const brand=$("#menuBrandTitle"); if(brand) brand.textContent=d.brandTitle;
  renderHeaderLogo();
  document.title=d.brandTitle+" | MATCH CENTRE";
  const venueInput=$('#posterVenueInput');if(venueInput&&document.activeElement!==venueInput)venueInput.value=typeof DB.settings?.posterVenue==='string'?DB.settings.posterVenue:'갈매풋살장';
  const bi=$("#brandTitleInput"), ai=$("#leagueANameInput"), ci=$("#leagueBNameInput");
  if(bi) bi.value=d.brandTitle;
  if(ai) ai.value=d.leagueA;
  if(ci) ci.value=d.leagueB;
  [bi,ai,ci,venueInput,$("#displayNameSave"),$("#displayNameReset")].filter(Boolean).forEach(el=>el.disabled=!admin);
}
function safeLogoSrc(src){
  const v=String(src||"");
  return /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(v)?v:"";
}
function teamLogo(name){ ensureLogoSettings(); return safeLogoSrc(DB.settings.teamLogos[String(name||"").trim()]); }
function leagueLogo(code){ ensureLogoSettings(); return safeLogoSrc(DB.settings.leagueLogos[String(code||"").toUpperCase()]); }
function teamChip(n){
  const name=String(n||""), logo=teamLogo(name);
  return '<span class="team-chip">'+(logo?'<img class="team-logo-sm" src="'+logo+'" alt="">':'<span class="dot" style="background:'+teamColor(name)+';margin-right:0"></span>')+'<span>'+esc(teamDisplayName(name))+'</span></span>';
}

function playerCardQueryAttrs(info){
  if(!info) return '';
  const query={comp:info.comp||squadQueryContext(info).comp,start:info.start||'',end:info.end||'',year:info.year||'',half:info.half||(/^(H1|H2)$/.test(info.mode)?info.mode:''),asOf:info.asOf||'',allCompetitions:info.allCompetitions===true};
  if(info.editionYear)query.editionYear=info.editionYear;
  return ' data-card-query="'+esc(JSON.stringify(query))+'"';
}
function resolvePlayerCardQuery(query){
  let info=query;
  if(!info && abilityAsOfDate && $('#v-ability') && $('#v-ability').classList.contains('on')){
    const date=normDate(abilityAsOfDate), year=date.slice(0,4), half=abilityHalfForDate(year,date);
    info=Object.assign({},abilityHalfInfo(year,half),{asOf:date,allCompetitions:true});
  }
  info=info||recordQueryInfo();
  const start=normDate(info.start), end=normDate(info.end), explicitAsOf=normDate(info.asOf), asOf=explicitAsOf||end;
  const list=uniqueRecordMatches((info.list||(info.allCompetitions?verifiedRecords().matches:recordBaseMatches())).filter(m=>{
    const d=normDate(m.date);return d&&(!start||d>=start)&&(!end||d<=end)&&(!asOf||d<=asOf);
  }));
  const cutoff=explicitAsOf||list.map(m=>normDate(m.date)).sort().pop()||asOf||start;
  const year=String((cutoff||start).slice(0,4)||info.year||recordYear||new Date().getFullYear());
  const half=info.half||(/^(H1|H2)$/.test(info.mode)?info.mode:abilityHalfForDate(year,cutoff));
  return Object.assign({},info,{start,end,list,asOf:cutoff,year,half});
}
function playerCardLink(name, extraHtml, query){
  const n=String(name||'').trim();
  if(!n) return extraHtml||'';
  if(isOwnGoalPlayer(n)) return esc(n);
  return '<button type="button" class="player-card-link" data-player="'+esc(n)+'"'+playerCardQueryAttrs(query)+' title="선수 카드 보기">'+(extraHtml||esc(n))+'</button>';
}
function draftRosterRows(year){
  const target=String(year||'').match(/20\d{2}/)?.[0]||'';
  return (DB.roster||[]).filter(r=>{
    const source=String(r.source||'').toUpperCase(), name=String(r.player||'').trim();
    const rowYear=String(r.year||'').match(/20\d{2}/)?.[0]||'';
    // Untagged rosters from older JSON exports remain compatible; match-only rows never qualify.
    return name && !isOwnGoalPlayer(name) && (!source || source==='EXCEL_DRAFT') && (!target || !rowYear || rowYear===target);
  });
}
function draftPlayerNameSet(year){return new Set(draftRosterRows(year).map(r=>normalizePlayerMatchKey(r.player)));}
function draftPlayerVisible(name,names){return names.has(normalizePlayerMatchKey(name));}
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
function playerCardRoster(player,query){
  const info=query||resolvePlayerCardQuery();
  return selectPlayerRoster(player,info.year||(info.asOf||info.end||info.start||'').slice(0,4));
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

function playerCardCurrentStats(player,query){
  const info=query||resolvePlayerCardQuery();
  const p=queryPlayerStats(info.list||[]).find(x=>x.player===player);
  return p||{player,mainTeam:'',att:0,w:0,d:0,l:0,g:0,a:0,sv:0,f:0,mom:0,pts:0,winRate:0,attendanceRate:0};
}
function playerCardQueryMatches(query){
  const info=query||resolvePlayerCardQuery();
  return uniqueRecordMatches(info.list||[]);
}
function playerCardPersonalFoulTotal(player,query){
  const ids=new Set(playerCardQueryMatches(query).map(m=>m.id));
  return (verifiedRecords().fouls||[]).reduce((sum,r)=>String(r.player||'').trim()===String(player||'').trim()&&ids.has(r.id)?sum+num(r.fouls):sum,0);
}
function playerCardMetricHtml(items){
  return items.map(x=>'<div class="player-card-metric"><span class="player-card-metric-label">'+esc(x.label)+'</span><span class="player-card-metric-value">'+esc(x.value)+'<span class="player-card-metric-unit">'+esc(x.unit||'')+'</span></span></div>').join('');
}
function playerCardBarChartHtml(items){
  return items.map(x=>{
    const bar=x.pct===null?'<span>평가 제외</span>':'<span class="player-card-chart-track"><span class="player-card-chart-fill" style="width:'+Math.max(0,Math.min(100,num(x.pct))).toFixed(1)+'%"></span></span>';
    return '<div class="player-card-chart-row"><span class="player-card-chart-label">'+esc(x.label)+'</span>'+bar+'<span class="player-card-chart-value">'+esc(x.value)+'</span></div>';
  }).join('');
}
function playerCardLatestSoccerBee(player,cutoff){
  const map=soccerBeeLatestMap(cutoff||''); return map[player]||null;
}
function playerCardSoccerBeeMax(metric,cutoff){
  const rows=Object.values(soccerBeeLatestMap(cutoff||''));
  return rows.reduce((m,r)=>Math.max(m,Math.max(0,num(r[metric]))),0);
}
function playerCardQueryPlayerMax(key,query){
  const list=queryPlayerStats(playerCardQueryMatches(query));
  if(key==='foul') return Math.max(0,...list.map(p=>Math.max(0,num(p.f))));
  return Math.max(0,...list.map(p=>Math.max(0,num(p[key]))));
}
function renderPlayerCardPerformance(player,stat,cutoff,query){
  renderPlayerGoalkeeper(player,query);
  const sb=playerCardLatestSoccerBee(player,cutoff), raw=sb||{};
  const sbDate=sb?normDate(sb.date):'';
  const rangeStart=normDate(query&&query.start), rangeEnd=normDate(query&&query.end), shownEnd=rangeEnd&&cutoff?([rangeEnd,cutoff].sort()[0]):(cutoff||rangeEnd);
  const dataDate='기록 '+(rangeStart||shownEnd||'—')+(rangeStart&&shownEnd&&rangeStart!==shownEnd?' ~ '+shownEnd:'')+' · '+(sbDate?'SoccerBee '+sbDate:'SoccerBee 미측정');
  const dateEl=$("#playerCardDataDate"); if(dateEl) dateEl.textContent=dataDate;
  const sbItems=[
    {label:'에너지 · 참고',value:soccerBeeDisplay(raw.energy),unit:'pt'},
    {label:'DPM',value:sb?num(raw.dpm).toFixed(1):'—',unit:'m/min'},
    {label:'최고속도',value:sb?num(raw.maxSpeed).toFixed(1):'—',unit:'km/h'},
    {label:'HSR 비율',value:sb?num(raw.hsrRatio).toFixed(1):'—',unit:'%'},
    {label:'SPM',value:sb?num(raw.spm).toFixed(1):'—',unit:'c/min'},
    {label:'APM',value:sb?num(raw.apm).toFixed(1):'—',unit:'c/min'}
  ];
  const foul=playerCardPersonalFoulTotal(player,query);
  const matchItems=[
    {label:'득점',value:String(Math.round(num(stat.g))),unit:''},
    {label:'도움',value:String(Math.round(num(stat.a))),unit:''},
    {label:'출석률',value:num(stat.attendanceRate).toFixed(1),unit:'%'},
    {label:'개인파울',value:String(Math.round(foul)),unit:''},
    {label:'선방',value:String(Math.round(num(stat.sv))),unit:''},
    {label:'승점',value:String(Math.round(num(stat.pts))),unit:'pts'},
    {label:'MOM',value:String(Math.round(num(stat.mom))),unit:''}
  ];
  const sbMetrics=$("#playerCardSoccerBeeMetrics"), matchMetrics=$("#playerCardMatchMetrics");
  if(sbMetrics) sbMetrics.innerHTML=playerCardMetricHtml(sbItems);
  const onlyBox=$('#playerCardSoccerBeeOnly');if(onlyBox)onlyBox.innerHTML='<h4>SOCCERBEE ONLY · 사커비 초기값</h4>'+soccerBeeOnlyHtml(player,cutoff)+'<p class="note">경기기록 성장·감점 및 FORM 미반영</p>';
  if(matchMetrics) matchMetrics.innerHTML=playerCardMetricHtml(matchItems);

  const sbScore=(metric)=>{const v=sb?soccerBeeMetricAbsoluteScore(raw[metric],metric):null;return v===null?0:v;};
  const spmMax=playerCardSoccerBeeMax('spm',cutoff);
  const sbBars=[
    {label:'에너지',pct:null,value:soccerBeeDisplay(raw.energy)},
    {label:'DPM',pct:sbScore('dpm'),value:sb?num(raw.dpm).toFixed(1):'—'},
    {label:'최고속도',pct:sbScore('maxSpeed'),value:sb?num(raw.maxSpeed).toFixed(1):'—'},
    {label:'HSR 비율',pct:sbScore('hsrRatio'),value:sb?num(raw.hsrRatio).toFixed(1)+'%':'—'},
    {label:'SPM',pct:sb&&spmMax>0?num(raw.spm)/spmMax*100:0,value:sb?num(raw.spm).toFixed(1):'—'},
    {label:'APM',pct:sbScore('apm'),value:sb?num(raw.apm).toFixed(1):'—'}
  ];
  const sbChart=$("#playerCardSoccerBeeChart"); if(sbChart) sbChart.innerHTML=playerCardBarChartHtml(sbBars);
}
function playerInitials(name){
  const t=String(name||"").trim();
  if(!t) return "?";
  return t.length<=3?t:t.slice(0,2);
}
function playerCardQueryYear(roster){
  const info=recordQueryInfo();
  const raw=String((roster&&roster.year)||recordYear||(info.start||info.end||dashDate||"").slice(0,4)||"").trim();
  let m=raw.match(/(20\d{2})/);
  if(m) return m[1];
  const latest=(recordBaseMatches()||[]).map(m=>normDate(m.date)).filter(Boolean).sort().pop()||"";
  m=latest.match(/^(20\d{2})/);
  if(m) return m[1];
  return String(new Date().getFullYear());
}
function playerCardYearShort(year){
  const y=String(year||"").replace(/\D/g,"");
  return y.length>=4?y.slice(-2):(y||"--");
}
function applyPlayerCardBranding(card,editionYear=latestMatchDate().slice(0,4)){
  const logo=appBrandLogo(), brand=card.querySelector('.ggfc-player-card-brand-logo');
  card.querySelector('.ggfc-player-card-brand-year').textContent=playerCardYearShort(editionYear);
  brand.style.backgroundImage='url('+JSON.stringify(headerLogo()||logo)+')';
  brand.textContent='';
  const emblem=document.querySelector('link[rel="apple-touch-icon"]').dataset.cardCenterSrc||logo;
  card.querySelector('.ggfc-player-card-watermark').style.backgroundImage='url('+JSON.stringify(emblem)+')';
}
function playerCardAbilityNumber(v){
  const n=parseInt(String(v??"").trim(),10);
  return Number.isFinite(n)?Math.max(0,Math.min(100,n)):null;
}

/* ---------- Player Ability System V3.24 — BASE Growth + FORM + CURRENT OVR + SoccerBee Provisional ---------- */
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
// Scoped by the isolated audit worker while replaying one scenario.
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
function abilityConfigSet(cfg){
  const {dribbleGrowth,...input}=cfg||{};
  const dribbleError=validateDribbleGrowthConfig(dribbleGrowth);
  if(dribbleError)throw new TypeError(dribbleError);
  const previous=abilityConfig(),backup=previous.soccerbee.phyWeightsBeforeEnergyExclusion;
  const config=excludeSoccerBeeEnergy(mergeAbilityConfig(input));
  if(backup&&!config.soccerbee.phyWeightsBeforeEnergyExclusion)config.soccerbee.phyWeightsBeforeEnergyExclusion=deepClone(backup);
  const policy=dribbleGrowth??previous.dribbleGrowth;
  if(policy!==undefined)config.dribbleGrowth=deepClone(policy);
  if(config.dribbleGrowthHistory===undefined&&previous.dribbleGrowthHistory!==undefined)config.dribbleGrowthHistory=deepClone(previous.dribbleGrowthHistory);
  if(config.soccerbee.v2===undefined&&previous.soccerbee.v2!==undefined){
    config.soccerbee.v2=deepClone(previous.soccerbee.v2);
    config.soccerbee.activeModel='v1';
  }
  // The administrator's separate release transaction owns the operational model.
  delete config.soccerbee.livePlan;
  delete config.soccerbee.policy2026;
  ensureAbilityData().config=config;
  if(renderCalculationCache){renderCalculationCache.config=null;renderCalculationCache.ability=null;}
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
function abilitySystemEnabled(){ return ensureAbilityData().enabled!==false; }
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
function abilitySelectedInfo(){
  const ys=abilityYearList(); if(!abilityYear||!ys.includes(abilityYear)) abilityYear=ys[0];
  if(!/^(H1|H2)$/.test(abilityHalf)) abilityHalf="H1";
  return abilityHalfInfo(abilityYear,abilityHalf);
}
function previousAbilityHalf(year,half){ return half==="H2"?{year:String(year),half:"H1"}:{year:String(Number(year)-1),half:"H2"}; }
function abilityMatches(info){
  const start=[info.start,abilityCareerStartDate()].sort().pop();
  return verifiedRecords().matches.filter(m=>{const d=normDate(m.date);return d && d>=start && d<=info.end && (!/^(H1|H2)$/.test(info.half)||matchHalfKey(m)===info.half);});
}
/* V3.17: 선수별 소속팀 추적 여부와 무관하게 선택 기간의 '최종 Round 번호'를 기준R로 사용한다.
   예: 2026 상반기 DB의 최종 Round가 13R이면 모든 선수의 기준R은 13이며, 출석R + 결석R = 13이 된다. */
function abilityMatchRoundNumber(m){
  const clean=v=>String(v??'').normalize('NFKC').trim();
  const explicit=v=>{
    const raw=clean(v);
    const hit=raw.match(/^(?:ROUND|라운드|R|회차)\s*[-._:]?\s*(\d+)/i)
      ||raw.match(/^(\d+)\s*(?:ROUND|라운드|R|회차)(?:$|[^0-9])/i);
    return hit?Math.max(0,parseInt(hit[1],10)):0;
  };
  /* 기존 양식: 라운드=R13, 경기번호=1A.
     운영 DB 양식: 라운드=1경기, 경기번호=13R-A. 경기 순서를 Round로 읽지 않는다. */
  return explicit(m&&m.round)||explicit(m&&m.no)
    ||(/^\d+$/.test(clean(m&&m.round))?parseInt(clean(m.round),10):0);
}
function abilityPeriodRoundBasis(info,cutoffDate){
  const cutoff=normDate(cutoffDate||((info&&info.end)||''));
  const ms=abilityMatches(info).filter(m=>!cutoff||normDate(m.date)<=cutoff);
  const nums=ms.map(abilityMatchRoundNumber).filter(n=>n>0);
  if(nums.length) return Math.max(...nums);
  /* Round 번호가 없는 구버전 DB는 실제 등록 경기일 수를 fallback으로 사용한다. */
  return [...new Set(ms.map(m=>normDate(m.date)).filter(Boolean))].length;
}
/* SoccerBee 선수명은 통합 선수 DB(선수명단)를 기준으로 연결한다.
   - 유니코드/공백/영문 대소문자 차이는 동일 선수로 처리
   - SoccerBee 측정 이력은 모두 보존
   - 능력치에는 선수별 가장 최근 측정일 1건만 사용 */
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
function soccerBeeResolvePlayerName(name){
  const raw=String(name||"").trim(), k=normalizePlayerMatchKey(raw);
  if(!k)return "";
  const canonical=soccerBeeCanonicalPlayerMap();
  return canonical[k]||"";
}
function soccerBeeDisplay(v,digits=1){return v==null||String(v).trim()===''?'—':Number(v).toFixed(digits);}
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
function soccerBeeLatestMap(cutoff){
  ensureAbilityData();const out={},limit=cutoff?normDate(cutoff):'',canonical=soccerBeeCanonicalPlayerMap();
  soccerBeeDayRows(DB.soccerbee).forEach(r=>{const name=canonical[normalizePlayerMatchKey(r.player)],d=normDate(r.date);if(name&&d&&(!limit||d<=limit)&&(!out[name]||d>out[name].date))out[name]={...r,player:name};});return out;
}
function metricPercentiles(records,key){
  const vals=records.map(r=>({player:r.player,v:num(r[key])})).filter(x=>Number.isFinite(x.v));
  const sorted=vals.map(x=>x.v).sort((a,b)=>a-b), out={};
  vals.forEach(x=>{
    if(sorted.length<=1){out[x.player]=50;return;}
    const less=sorted.filter(v=>v<x.v).length, equal=sorted.filter(v=>v===x.v).length;
    const rank=less+(equal-1)/2; out[x.player]=rank/(sorted.length-1)*100;
  });
  return out;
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
function soccerBeeOnlyScores(evaluation){
  return Object.fromEntries(['pac','dri','phy','def'].map(key=>[key,evaluation&&Object.keys(evaluation.metricScores?.[key]||{}).length&&Number.isFinite(evaluation[key])?evaluation[key]:null]));
}
function soccerBeeOnlyHtml(player,cutoff,evaluation){
  const key=normalizePlayerMatchKey(player);
  const e=evaluation===undefined?Object.values(soccerBeeActiveAbilityBaseMap(cutoff)).find(r=>normalizePlayerMatchKey(r.player)===key):evaluation;
  const values=soccerBeeOnlyScores(e);
  return '<article class="sb-only-player" data-sb-player="'+esc(player)+'"><header><b>'+esc(player)+'</b><small>'+(e?.date?esc(e.date)+' 측정':e?'평가 보류':'미측정')+'</small></header><dl>'+Object.entries(values).map(([k,v])=>'<div><dt>'+k.toUpperCase()+'</dt><dd>'+(v===null?'—':v.toFixed(1))+'</dd><small>'+esc(e?.measurementDates?.[k]||(e?.evaluationStatus?'평가 보류':'미측정'))+'</small></div>').join('')+'</dl>'+(!e?'<small>측정 데이터가 없어 초기값을 표시하지 않습니다.</small>':'')+'</article>';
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
// Preserve the existing measurement interface for initial values and retest events.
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
function abilityBaseForPlayer(player,info,sbMap){
  const c=abilityConfig(), skills=abilityInitialSkillProfile(), sb=soccerBeeInitialProfile(player,(info&&info.end)||'').evaluation;
  return {pac:Number.isFinite(sb?.pac)?sb.pac:c.unassessed.pac,sho:skills.sho,pas:skills.pas,
    dri:Number.isFinite(sb?.dri)?sb.dri:c.unassessed.dri,def:Number.isFinite(sb?.def)?sb.def:c.unassessed.def,phy:Number.isFinite(sb?.phy)?sb.phy:c.unassessed.phy,
    measured:!!sb?.measured,sbDate:sb?.measured?sb.date:'',sb,initialSkills:skills};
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
function foulPenalty(n){return stepValue(n,abilityConfig().foulPenaltySteps);}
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
/* LONG FORM is derived on replay; no extra DB events or stored OVR deductions. */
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
function abilityRoundParticipated(r){return !!(r&&r.att);}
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
    const beforeEvent={...career};
    if(ev.type==='sb'){
      const cur=(soccerBeeActiveAbilityBaseMap(ev.date)||{})[player];if(!cur)return;
      for(const k of sbKeys){
        if(!Number.isFinite(cur[k])||cur.measurementDates[k]!==ev.date)continue;
        let delta;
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
      }
      keys.forEach(k=>{const raw=career[k];career[k]=Math.max(num(cfg.scoreMin),Math.min(num(cfg.scoreMax),raw));clampAdjustment[k]+=career[k]-raw;});
      measured=Object.keys(lastMeasured).length>0;sbDate=Object.values(measurementDates).sort().pop()||'';return;
    }
    const R=ev.R, att=cfg.attendance||{}, defenseGrowth=abilityDefenseGrowth(R), add={
      pac:0,
      sho:goalGrowth(R.g)+teamRecordGrowth(R.sot,'sot'),
      pas:assistGrowth(R.a)+teamRecordGrowth(R.keyPass,'keyPass'),
      dri:0,
      def:defenseGrowth.saves+defenseGrowth.defSuccess,
      phy:0
    }, pm=pointMultiplier(R.pts), roundForm=roundForms.get(R.date), fm=roundForm.growthMultiplier;
    keys.forEach(k=>{const inc=add[k]*pm*abilityGrowthRate(career[k])*fm;career[k]+=inc;careerGrowth[k]+=inc;});
    careerGrowth.dri+=abilityApplyDribble(career,R,cfg,dribbleLedger);
    const attendanceApplied=abilityApplyAttendance(career,R,cfg,attendanceLedger,fm);keys.forEach(k=>careerGrowth[k]+=attendanceApplied[k]);
    /* MOM은 희소 이벤트 보상(+0.09)이며 FORM 성장배율도 함께 적용한다. */
    const mb=(cfg.mom&&cfg.mom.firstSeasonBonus)||{};
    ['sho','pas','dri','def','phy'].forEach(k=>{const inc=Math.max(0,num(R.mom))*Math.max(0,num(mb[k]))*fm*abilityGrowthRate(career[k]);career[k]+=inc;careerGrowth[k]+=inc;});
    /* 개인파울 역시 해당 Round에서 1회만 DEF 감점 이벤트로 반영한다. */
    const fp=0; if(fp){career.def+=fp;careerGrowth.def+=fp;}
    /* V3.17 결석 감점: Career 시작일 이후 소속팀이 실제 경기한 Round에서 미출전한 경우 첫 Round부터 Career에 직접 1회 감점. */
    if(!abilityRoundPlayed(R)){
      const ap=cfg.absence||{},aw=longFormWeights(playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{});
      absenceLedger[R.date]=keys.filter(k=>k!=='pac').reduce((sum,k)=>sum+Math.min(Math.max(0,career[k]-cfg.scoreMin),Math.max(0,-num(ap[k])))*aw[k],0);
      keys.forEach(k=>{const dec=Math.min(0,num(ap[k])); if(dec){career[k]+=dec;careerGrowth[k]+=dec;}});
    }
    keys.forEach(k=>career[k]=Math.max(num(cfg.scoreMin),Math.min(num(cfg.scoreMax),career[k])));
    keys.forEach(k=>matchGrowth[k]+=career[k]-beforeEvent[k]);
    const beforeLong={...career},entry=longByDate.get(R.date);
    // Preserve the previous release before the transition date; never stack old/new decay.
    if(cfg.longForm.enabled&&entry&&R.date<cfg.slump.startDate)applyLongFormCheckpoint(career,playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{},longState,entry,allRounds,entry.round-1,cfg,absenceLedger);
    GGFCSlump.apply(career,playerOvrProfile(player,R.date.slice(0,4),cfg).weights||{},slumpState,slumpByDate.get(R.date),cfg.slump,cfg.scoreMin,player);
    abilityApplySustained(career,R,roundForm,cfg,sustainedState,playerOvrProfile(player,R.date.slice(0,4),cfg).weights);
    keys.forEach(k=>careerGrowth[k]+=career[k]-beforeLong[k]);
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
function playerAbilityRecord(player,year,half,includeCarry=true){return playerAbilityRecordAtDate(player,year,half,'',includeCarry);}
function abilityHalfGameDates(info){
  return [...new Set(abilityMatches(info).map(m=>normDate(m.date)).filter(Boolean))].sort();
}
function abilityHalfComparison(year,half){
  const info=abilityHalfInfo(year,half), dates=abilityHalfGameDates(info);
  return {info,dates,latest:dates.length?dates[dates.length-1]:"",previous:dates.length>1?dates[dates.length-2]:""};
}
function abilityHalfForDate(year,date){
  const d=normDate(date), c=seasonCfg(String(year));
  if(!d) return "H1";
  return dateHalfKey(d)||(d>=c.h2s?"H2":"H1");
}
function abilityHalfComparisonAtDate(year,half,cutoffDate){
  const info=abilityHalfInfo(year,half), cutoff=normDate(cutoffDate), dates=abilityHalfGameDates(info).filter(d=>!cutoff||d<=cutoff);
  return {info,dates,latest:dates.length?dates[dates.length-1]:"",previous:dates.length>1?dates[dates.length-2]:"",cutoff};
}
function abilityRecordsAtDate(year,half,cutoffDate){
  const info=abilityHalfInfo(year,half);
  return abilityPlayers(info).filter(p=>playerEligibleOn(p,cutoffDate||info.end)).map(p=>playerAbilityRecordAtDate(p,year,half,cutoffDate,true));
}
function abilityDelta(current,previous){
  if(!previous) return 0;
  return Math.floor(num(current))-Math.floor(num(previous));
}
function abilityScoreWithDelta(value,prevValue){
  const n=Math.floor(num(value)), delta=abilityDelta(value,prevValue);
  const cls=n<60?' unassessed':'';
  let d='';
  if(delta>=1) d='<span class="ability-delta up" title="직전 경기일 대비 +'+delta+'"><span class="tri">▲</span>'+delta+'</span>';
  else if(delta<=-1) d='<span class="ability-delta down" title="직전 경기일 대비 '+delta+'"><span class="tri">▼</span>'+Math.abs(delta)+'</span>';
  return '<span class="ability-score-wrap"><span class="ability-score'+cls+'">'+n+'</span>'+d+'</span>';
}
function abilityPlayers(info){
  const names=new Map();
  draftRosterRows(info&&info.year).filter(r=>!info?.end||playerEligibleOn(r.player,info.end)).forEach(r=>{const name=String(r.player).normalize('NFKC').trim();names.set(normalizePlayerMatchKey(name),name);});
  return [...names.values()].sort((a,b)=>a.localeCompare(b,'ko'));
}
function abilityRecords(year,half){const info=abilityHalfInfo(year,half);return abilityPlayers(info).map(p=>playerAbilityRecord(p,year,half,true));}
function currentPlayerAbility(player){const c=abilityLatestContext();return playerAbilityRecord(String(player||"").trim(),c.year,c.half,true);}
function fmtAbility(v){return (Math.round(num(v)*100)/100).toFixed(2);}
function fmtGrowth(v){const n=Math.round(num(v)*100)/100;return (n>0?"+":"")+n.toFixed(2);}

function normalizeSoccerBeeHeader(v){
  return String(v??"")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g,"")
    /* SoccerBee 원본 헤더의 단위 표기: (km/h), (c/min), (m), (%) 등을 제거 */
    .replace(/[\(（][^\)）]*[\)）]/g,"")
    .replace(/[％%]/g,"")
    .replace(/[·_\-]/g,"");
}
function findSoccerBeeCol(headerRows,labels){
  const labs=labels.map(normalizeSoccerBeeHeader);
  for(let r=0;r<headerRows.length;r++) for(let c=0;c<headerRows[r].length;c++){
    const v=normalizeSoccerBeeHeader(headerRows[r][c]);
    if(labs.includes(v)) return c;
  }
  return -1;
}
function parseSoccerBeeRows(rows){
  const hdr=rows.slice(0,6), col={
    player:findSoccerBeeCol(hdr,["이름","선수","선수명"]),date:findSoccerBeeCol(hdr,["날짜","일자"]),energy:findSoccerBeeCol(hdr,["에너지점수"]),
    dpm:findSoccerBeeCol(hdr,["DPM"]),activityRange:findSoccerBeeCol(hdr,["활동범위","활동범위(%)"]),avgSpeed:findSoccerBeeCol(hdr,["평균속도","평균속도(km/h)"]),maxSpeed:findSoccerBeeCol(hdr,["최고속도","최고속도(km/h)"]),
    hsr:findSoccerBeeCol(hdr,["HSR"]),hpm:findSoccerBeeCol(hdr,["HPM","HPM(c/min)"]),hsrDistance:findSoccerBeeCol(hdr,["HSR거리","HSR거리(m)"]),hsrRatio:findSoccerBeeCol(hdr,["HSR비율","HSR비율(%)"]),
    sprint:findSoccerBeeCol(hdr,["스프린트"]),spm:findSoccerBeeCol(hdr,["SPM","SPM(c/min)"]),sprintDistance:findSoccerBeeCol(hdr,["스프린트거리","스프린트 거리(m)"]),sprintRatio:findSoccerBeeCol(hdr,["스프린트비율","스프린트 비율(%)"]),
    action:findSoccerBeeCol(hdr,["가속감속액션","가속감속 액션"]),accel:findSoccerBeeCol(hdr,["가속"]),decel:findSoccerBeeCol(hdr,["감속"]),apm:findSoccerBeeCol(hdr,["APM","APM(c/min)"]),
    highAction:findSoccerBeeCol(hdr,["고강도가속감속액션","고강도 가속감속 액션"]),highAccel:findSoccerBeeCol(hdr,["고강도가속","고강도 가속"]),highDecel:findSoccerBeeCol(hdr,["고강도감속","고강도 감속"]),hapm:findSoccerBeeCol(hdr,["HAPM","HAPM(c/min)"])
  };
  Object.assign(col,{
    matchSeq:findSoccerBeeCol(hdr,["경기순번","경기번호"]),
    minutes:findSoccerBeeCol(hdr,["출전시간","플레이 시간"]),
    distanceKm:findSoccerBeeCol(hdr,["거리","이동거리"])
  });
  const missing=Object.entries(col).filter(([k,idx])=>idx<0&&!["energy","matchSeq","minutes","distanceKm"].includes(k)).map(([k])=>k);
  if(missing.length) throw new Error("SoccerBee DB 1행 헤더 중 인식되지 않은 항목이 있습니다: "+missing.join(", "));
  const out=[];
  const headerEnd=Math.max(...['player','date'].map(k=>hdr.findIndex(r=>normalizeSoccerBeeHeader(r[col[k]])===(k==='date'?'날짜':'이름')||['선수','선수명','일자'].includes(normalizeSoccerBeeHeader(r[col[k]])))));
  rows.forEach((r,index)=>{
    if(index<=headerEnd)return;
    const player=String(r[col.player]||'').trim();
    if(!player){
      if(String(r[col.date]??'').trim()||Object.entries(col).some(([k,c])=>!['player','date'].includes(k)&&c>=0&&String(r[c]??'').trim()))throw new Error('SoccerBee '+(index+1)+'행: 측정값에 선수명이 없습니다.');
      return;
    }
    if(player==='-'||['이름','선수','선수명'].includes(player))return;
    const date=normDate(r[col.date]);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('SoccerBee '+(index+1)+'행 '+player+': 날짜를 확인하세요.');
    const o={player,date,energy:null};
    Object.entries(col).forEach(([k,c])=>{
      if(k==='player'||k==='date'||c<0)return;
      const raw=String(r[c]??'').trim().replace(/,/g,'');o[k]=raw===''?null:Number(raw);
      if(o[k]!==null&&(!Number.isFinite(o[k])||o[k]<0))throw new Error('SoccerBee '+(index+1)+'행 '+player+': '+k+'는 0 이상의 숫자 또는 빈칸이어야 합니다.');
    });
    if(o.matchSeq!=null&&(!Number.isInteger(o.matchSeq)||o.matchSeq<1))throw new Error('경기순번은 1 이상의 정수여야 합니다: '+player);
    if(o.minutes!=null&&o.minutes<=0)throw new Error('출전시간은 양수 또는 빈칸이어야 합니다: '+player);
    out.push(o);
  });
  return out;
}
async function importSoccerBeeXlsx(buf){
  const zip=await unzip(buf), get=n=>zip[n]||zip[n.replace(/^\//,'')]; const wb=xml(get('xl/workbook.xml')), rels=xml(get('xl/_rels/workbook.xml.rels'));
  const relMap={}; [...rels.getElementsByTagNameNS('*','Relationship')].forEach(r=>relMap[r.getAttribute('Id')]=r.getAttribute('Target'));
  const ssFile=get('xl/sharedStrings.xml'), shared=ssFile?[...xml(ssFile).getElementsByTagNameNS('*','si')].map(si=>si.textContent):[]; const stFile=get('xl/styles.xml'), dateStyles=dateStyleSet(stFile?xml(stFile):null);
  const parsed=[];let recognized=0;
  for(const sh of [...wb.getElementsByTagNameNS('*','sheet')]){
    const rid=sh.getAttribute('r:id')||sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');let tgt=(relMap[rid]||'').replace(/^\//,'');if(!tgt.startsWith('xl/'))tgt='xl/'+tgt;
    const f=get(tgt);if(!f)continue;
    const rows=sheetRows(xml(f),shared,dateStyles),hdr=rows.slice(0,6);
    if(findSoccerBeeCol(hdr,['DPM'])<0&&findSoccerBeeCol(hdr,['최고속도'])<0)continue;
    parsed.push(...parseSoccerBeeRows(rows));recognized++;
  }
  if(!recognized)throw new Error('SoccerBee 양식의 시트를 찾지 못했습니다. 기존 DB는 유지됩니다.');
  const canonical=soccerBeeCanonicalPlayerMap(),next=new Map(),unmatched=[];
  for(const r of parsed){
    const player=canonical[normalizePlayerMatchKey(r.player)];
    if(!player){unmatched.push(r.player);continue;}
    const row={...r,player,sourcePlayer:r.player},key=JSON.stringify([normalizePlayerMatchKey(player),r.date,r.matchSeq??0]);
    if(next.has(key)){
      const previous=next.get(key);
      if(Object.keys(r).some(k=>k!=='player'&&previous[k]!==r[k]))throw new Error('SoccerBee 중복 측정값 충돌: '+player+' '+r.date+' #'+(r.matchSeq??'미지정')+'. 기존 DB는 유지됩니다.');
    }else next.set(key,row);
  }
  if(unmatched.length)throw new Error('선수명단에 없는 이름: '+[...new Set(unmatched)].join(', ')+'. 통합 선수명단 또는 엑셀 이름을 수정하세요. 기존 DB는 유지됩니다.');
  // Commit only after every recognized sheet and row has passed validation.
  const before=DB.soccerbee||[],keyOf=r=>JSON.stringify([normalizePlayerMatchKey(r.player),normDate(r.date),r.matchSeq??0]);
  for(const old of before){
    const row=next.get(keyOf(old));
    if(row&&row.energy===null&&old.energy!=null)row.energy=old.energy;
  }
  const removed=before.filter(r=>!next.has(keyOf(r))).length;
  DB.soccerbee=[...next.values()].sort((a,b)=>a.player.localeCompare(b.player,'ko')||a.date.localeCompare(b.date)||num(a.matchSeq)-num(b.matchSeq));

  importSoccerBeeXlsx.lastResult={parsed:parsed.length,matched:DB.soccerbee.length,removed,unmatched:[],latest:Object.keys(soccerBeeLatestMap()).length};
  return DB.soccerbee.length;
}

function renderAbilityRules(){const c=abilityConfig();$('#abilityGrowthRules').innerHTML=abilityPolicyGuideHtml(c);$('#abilitySoccerbeeRules').innerHTML=abilityPolicySoccerbeeHtml(c);}

function abilityMetricLabel(k){return ({spm:'SPM(회/분)',sprintPer10:'스프린트(회/10분)',sprintMetersPer10:'스프린트 거리(m/10분)',maxSpeed:'최고속도',hpm:'HPM',hsrRatio:'HSR비율',hapm:'HAPM',apm:'APM',accel:'가속',activityRange:'활동범위',avgSpeed:'평균속도',action:'가속감속액션',highAccel:'고강도가속',decel:'감속',highDecel:'고강도감속',dpm:'DPM',energy:'에너지점수'})[k]||k;}
function abilityWeightText(obj){return Object.entries(obj||{}).map(([k,v])=>abilityMetricLabel(k)+' '+Number((num(v)*100).toFixed(2))+'%').join(' · ');}

function abilityCfgInput(path,value,step='0.01',min='0',max=''){
  return '<input type="number" data-ability-cfg="'+esc(path)+'" value="'+esc(value)+'" step="'+step+'" min="'+min+'"'+(max!==''?' max="'+max+'"':'')+' '+(!admin?'disabled':'')+'>';
}
function abilityCfgField(label,path,value,step='0.01',min='0',max=''){
  return '<div class="ability-config-field"><label>'+esc(label)+'</label>'+abilityCfgInput(path,value,step,min,max)+'</div>';
}
function renderAbilityGuide(){syncAbilityAdminControls();const root=$('#abilityGuideBody');if(root){const c=abilityConfig();root.innerHTML=abilityPolicyGuideHtml(c)+abilityPolicySoccerbeeHtml(c)+teamRecordAuditHtml()+goalkeeperAuditHtml();}}

function renderAbilityConfig(){
  const root=$("#abilityConfigBody"); if(!root)return; const c=abilityConfig(), ap=c.absence||{};
  const startYear=abilityCareerStartYear(),recordedYears=new Set(seasonYears());
  const soccerBeeYears=new Set((DB.soccerbee||[]).map(r=>normDate(r.date).slice(0,4)));
  const years=Array.from({length:101},(_,i)=>2100-i);
  const startYearSelect='<div class="ability-config-field"><label for="abilityCareerStartYear">능력치·선수카드 등급 반영 시작 연도</label><select id="abilityCareerStartYear" data-ability-cfg="initialSkills.careerStartYear"'+(!admin?' disabled':'')+'>'+years.map(y=>{
    const records=[recordedYears.has(String(y))?'경기':'',soccerBeeYears.has(String(y))?'사커비':''].filter(Boolean);
    return '<option value="'+y+'"'+(y===startYear?' selected':'')+'>'+y+'년'+(records.length?' · '+records.join('·')+' 기록 있음':'')+'</option>';
  }).join('')+'</select></div>';
  const statKeys=['pac','sho','pas','dri','def','phy'], statLbl={pac:'PAC',sho:'SHO',pas:'PAS',dri:'DRI',def:'DEF',phy:'PHY'};
  const steps=(title,key,rows,valueLabel)=>'<div class="ability-config-card"><div class="ability-config-title"><div><h3>'+title+'</h3><p>모든 시즌 공통 · 해당 Round 이벤트 1회 누적</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr><th>구간</th>'+rows.map(x=>'<th>'+num(x.min)+'+</th>').join('')+'</tr></thead><tbody><tr><td>'+valueLabel+'</td>'+rows.map((x,i)=>'<td>'+abilityCfgInput(key+'.'+i+'.value',num(x.value),'0.0001','0')+'</td>').join('')+'</tr><tr><td>최소 기록</td>'+rows.map((x,i)=>'<td>'+abilityCfgInput(key+'.'+i+'.min',num(x.min),'1','0')+'</td>').join('')+'</tr></tbody></table></div></div>';
  const penaltySteps=(title,key,rows)=>'<div class="ability-config-card"><div class="ability-config-title"><div><h3>'+title+'</h3><p>모든 시즌 공통 · 해당 Round 개인파울 DEF 직접 감점</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr><th>구간</th>'+rows.map(x=>'<th>'+num(x.min)+'+</th>').join('')+'</tr></thead><tbody><tr><td>DEF 감점</td>'+rows.map((x,i)=>'<td>'+abilityCfgInput(key+'.'+i+'.value',num(x.value),'0.01','-2','0')+'</td>').join('')+'</tr><tr><td>최소 파울</td>'+rows.map((x,i)=>'<td>'+abilityCfgInput(key+'.'+i+'.min',num(x.min),'1','0')+'</td>').join('')+'</tr></tbody></table></div></div>';
  const weightCard=(ability,obj)=>'<div class="ability-config-card"><div class="ability-config-title"><div><h3>SoccerBee '+ability.toUpperCase()+' 반영률</h3><p>절대평가된 지표점수의 가중치 · 합계는 자동 정규화</p></div></div><div class="ability-config-fields">'+Object.entries(obj||{}).map(([k,v])=>abilityCfgField(abilityMetricLabel(k),'soccerbee.weights.'+ability+'.'+k,Number((num(v)*100).toFixed(2)),'.01','0','100')).join('')+'</div></div>';
  const criteriaCard=(metric,vals)=>'<div class="ability-config-card full"><div class="ability-config-title"><div><h3>'+abilityMetricLabel(metric)+' 절대평가 기준</h3><p>원본값 기준점 · 공통 점수 '+(c.soccerbee.scorePoints||[]).map(x=>num(x)).join(' / ')+'</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr>'+(c.soccerbee.scorePoints||[]).map(x=>'<th>'+num(x)+'점</th>').join('')+'</tr></thead><tbody><tr>'+(vals||[]).map((v,i)=>'<td>'+abilityCfgInput('soccerbee.criteria.'+metric+'.'+i,num(v),'0.001','0')+'</td>').join('')+'</tr></tbody></table></div></div>';
  const posNames={PV:'PV · 피보',AL:'AL · 아라',FS:'FS · 픽소',GR:'GR · 골레이로'};
  const positionOvrCard=(pos,obj)=>'<div class="ability-config-card"><div class="ability-config-title"><div><h3>'+posNames[pos]+' OVR 가중치</h3><p>선수명단 포지션 자동 적용 · 합계는 자동 정규화</p></div></div><div class="ability-config-fields">'+statKeys.map(k=>abilityCfgField(statLbl[k],'positionOvrWeights.'+pos+'.'+k,Math.round(num((obj||{})[k])*100),'1','0','100')).join('')+'</div></div>';
  const startCard='<section class="ability-config-card ability-start-config" aria-labelledby="abilityStartTitle"><div class="ability-config-title"><div><h3 id="abilityStartTitle">능력치 계산 기준</h3><p>능력치에는 선택한 해 1월 1일부터의 경기 기록과 사커비 측정을 반영합니다. 선수카드 등급도 같은 날짜부터의 경기 기록으로 계산합니다.</p></div></div><div class="ability-start-actions">'+startYearSelect+'<button class="btn primary" type="button" data-ability-save'+(!admin?' disabled':'')+'>능력치 설정 저장</button></div></section>';
  const startHost=$("#abilityConfigStart");
  if(startHost)startHost.innerHTML=startCard;
  root.innerHTML=(startHost?'':startCard)+
    abilityPolicyHtml(c)+'<div class="ability-config-grid">'+
    '<div class="ability-config-card"><div class="ability-config-title"><div><h3>SoccerBee Provisional · 표시범위</h3><p>미측정 축은 68P로 시작 · 축별 최초 측정은 초기값만 변경하고 경기 성장분 유지</p></div></div><div class="ability-config-fields">'+
      abilityCfgField('SoccerBee 68P PAC','unassessed.pac',c.unassessed.pac,'1','0','99')+abilityCfgField('SoccerBee 68P DRI','unassessed.dri',c.unassessed.dri,'1','0','99')+abilityCfgField('SoccerBee 68P DEF','unassessed.def',c.unassessed.def,'1','0','99')+abilityCfgField('SoccerBee 68P PHY','unassessed.phy',c.unassessed.phy,'1','0','99')+
      abilityCfgField('표시 최소점수','scoreMin',c.scoreMin,'1','0','99')+abilityCfgField('표시 최대점수','scoreMax',c.scoreMax,'1','1','100')+
    '</div></div>'+
    '<div class="ability-config-card full"><div class="ability-config-title"><div><h3>초기 능력치</h3><p>선택한 시작 연도의 SHO·PAS 시작값을 설정합니다.</p></div></div><div class="ability-config-fields">'+
      abilityCfgField('SHO 시작값','initialSkills.fallbackSho',num((c.initialSkills||{}).fallbackSho),'1','0','99')+
      abilityCfgField('PAS 시작값','initialSkills.fallbackPas',num((c.initialSkills||{}).fallbackPas),'1','0','99')+
    '</div></div>'+ 
    '<div class="ability-config-card"><div class="ability-config-title"><div><h3>Round 출석 1회 가산</h3><p>명단 출석일당 1회 · 각 축의 실제 연간 출석 기여는 아래 한도로 제한</p></div></div><div class="ability-config-fields">'+statKeys.map(k=>abilityCfgField(statLbl[k],'attendance.'+k,num(c.attendance[k]),'0.005','0')).join('')+'</div></div>'+ 
    '<div class="ability-config-card full"><h3>앱 카운트 가산 · 일자별 상한</h3><p>기록 기본 가산은 상한 적용 후 승점·성장·FORM 배율을 곱합니다. 0으로 설정하면 해당 가산을 끌 수 있습니다.</p><div class="ability-config-fields">'+Object.entries({sot:'유효슛 → SHO',keyPass:'키패스 → PAS',defSuccess:'수비성공 → DEF'}).map(([k,label])=>abilityCfgField(label+' 1회','teamRecords.'+k+'.rate',c.teamRecords[k].rate,'0.005','0','1')+abilityCfgField(label+' 하루 상한','teamRecords.'+k+'.cap',c.teamRecords[k].cap,'0.01','0','5')).join('')+'</div></div>'+
    '<div class="ability-config-card"><div class="ability-config-title"><div><h3>Round 득점 → SHO</h3><p>득점 상한 없음 · 해당 Round 득점 수 × 골당 가산값</p></div></div><div class="ability-config-fields">'+abilityCfgField('골당 SHO 가산','goalPerGoal',num(c.goalPerGoal),'0.005','0','1')+'</div></div>'+steps('Round 어시스트 → PAS','assistSteps',c.assistSteps,'PAS 가산')+steps('Round 선방 → DEF','saveSteps',c.saveSteps,'DEF 가산')+
    '<div class="ability-config-card"><div class="ability-config-title"><div><h3>Round MOM 1회 직접 가산</h3><p>PAC 제외 · 실제 수상 횟수 × 현재 능력 성장 완화 × FORM 성장 배율</p></div></div><div class="ability-config-fields">'+statKeys.map(k=>abilityCfgField(statLbl[k],'mom.firstSeasonBonus.'+k,num((((c.mom||{}).firstSeasonBonus||{})[k])),'0.005','0','1')).join('')+'</div></div>'+
    '<div class="ability-config-card"><div class="ability-config-title"><div><h3>Round 승점 성장 배율</h3><p>1Round 최대 4경기 기준</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr><th>승점</th>'+c.pointMultipliers.map(x=>'<th>'+num(x.min)+'+</th>').join('')+'</tr></thead><tbody><tr><td>배율</td>'+c.pointMultipliers.map((x,i)=>'<td>'+abilityCfgInput('pointMultipliers.'+i+'.value',num(x.value),'0.01','0')+'</td>').join('')+'</tr><tr><td>최소 승점</td>'+c.pointMultipliers.map((x,i)=>'<td>'+abilityCfgInput('pointMultipliers.'+i+'.min',num(x.min),'1','0','12')+'</td>').join('')+'</tr></tbody></table></div></div>'+ 
    '<div class="ability-config-card full"><div class="ability-config-title"><div><h3>현재 장기 능력치별 성장률</h3><p>60 미만 135% · 60~69 130% · 70~79 120% · 80~84 100% · 85~89 80% · 90~94 50% · 95+ 25%</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr>'+c.growthRates.slice().sort((a,b)=>num(a.min)-num(b.min)).map(x=>'<th>≥ '+num(x.min)+'</th>').join('')+'</tr></thead><tbody><tr>'+c.growthRates.slice().sort((a,b)=>num(a.min)-num(b.min)).map(x=>{const i=c.growthRates.indexOf(x);return '<td>'+abilityCfgInput('growthRates.'+i+'.value',Math.round(num(x.value)*100),'1','0','300')+'<small>%</small></td>';}).join('')+'</tr><tr>'+c.growthRates.slice().sort((a,b)=>num(a.min)-num(b.min)).map(x=>{const i=c.growthRates.indexOf(x);return '<td>'+abilityCfgInput('growthRates.'+i+'.min',num(x.min),'1','0','999')+'</td>';}).join('')+'</tr></tbody></table></div></div>'+
    '<div class="ability-config-card full"><h3>출석 한도 · 최근 경기력</h3><p>FORM은 실제 출전 5경기를 사용합니다. 개인파울·결석 직접 감점은 사용하지 않습니다.</p><div class="ability-config-fields">'+[
 ['축별 연간 출석 한도','attendanceAxisCap',1,0,5],['FORM 평가 최소 경기','minimumMatches',1,8,100],['평소 비교 경기 수','baselineGames',1,3,100],['평소 최소 확인 경기','minimumBaseline',1,3,20],['항목 기록 충족도','coverage',.05,.5,1],['역할별 기록 충족도','roleCoverage',.05,.5,1],['표본 완화 경기 수','smoothingMatches',1,0,20],['GK 최소 상대 유효슛','minimumKeeperShots',1,1,100],['FORM 최대 OVR 보정','formLimit',.5,0,6],['최대 보정 도달 변화율','fullFormChange',.05,.1,2],['MOM FORM 1회 보정','formMom',.05,0,1],['지속 부진 출전 경기일','sustainedDays',1,3,30],['BASE 조정 간격 경기일','sustainedInterval',1,1,20],['BASE 조정 FORM 기준','sustainedTrigger',.5,-6,0],['지속 부진 축별 차감','sustainedAxisDrop',.05,0,1],['연간 BASE OVR 차감 한도','sustainedSeasonCap',.1,0,3]
 ].map(([label,key,step,min,max])=>abilityCfgField(label,'growthPolicy.'+key,c.growthPolicy[key],String(step),String(min),String(max))).join('')+'</div></div>'+
    '<div class="ability-config-card full"><h3>FORM · CURRENT OVR</h3><p>최근 실제 출전 '+c.form.window+'경기와 평소 기록 비교 · 최대 ±'+c.growthPolicy.formLimit+' OVR · 성장 배율 ×0.9~1.1 · 자료 부족은 보정 0 및 평가 보류</p></div>'+'<div class="ability-config-card full"><div class="ability-config-title"><div><h3>포지션별 OVR 가중치</h3><p>선수명단의 포지션을 해당 시즌 연도 기준으로 읽어 PV / AL / FS / GR 가중치를 자동 적용합니다. 포지션이 없거나 인식되지 않을 때만 아래 공통 fallback을 사용합니다.</p></div></div><div class="ability-config-fields">'+statKeys.map(k=>abilityCfgField('Fallback '+statLbl[k],'ovrWeights.'+k,num(c.ovrWeights[k]),'0.1','0')).join('')+'</div></div>'+ 
    ['PV','AL','FS','GR'].map(pos=>positionOvrCard(pos,(c.positionOvrWeights||{})[pos])).join('')+ 
    
    '<div class="ability-config-card full"><div class="ability-config-title"><div><h3>SoccerBee 절대평가 공통 설정</h3><p>상대평가가 아니라 개인 원본기록을 고정 기준표에 대입합니다. 초기 기준은 첨부 Test 6명 분포 기반 임시 V1입니다.</p><p>에너지점수는 참고 기록으로만 표시하며 능력치 평가에서 제외됩니다.</p>'+
    (c.soccerbee.phyWeightsRecovered?'<p role="status">저장된 PHY 설정에 에너지 외 유효한 비중이 없어 기본 비중을 사용 중입니다. 비중을 확인한 뒤 설정을 저장할 수 있습니다.</p>':'')+
    '</div></div><div class="ability-config-fields">'+
      abilityCfgField('평가 능력치 최소','soccerbee.abilityMin',c.soccerbee.abilityMin,'0.1','0','99')+abilityCfgField('평가 능력치 최대','soccerbee.abilityMax',c.soccerbee.abilityMax,'0.1','1','100')+abilityCfgField('재측정 반영배율(%)','soccerbee.retestMultiplier',Math.round(num(c.soccerbee.retestMultiplier)*100),'1','0','300')+
    '</div></div>'+
    '<div class="ability-config-card full"><div class="ability-config-title"><div><h3>SoccerBee 공통 지표 점수</h3><p>각 지표의 5개 원본 기준값에 대응하는 절대점수 · 기준 사이 값은 선형보간</p></div></div><div style="overflow-x:auto"><table class="ability-config-table"><thead><tr>'+(c.soccerbee.scorePoints||[]).map((x,i)=>'<th>단계 '+(i+1)+'</th>').join('')+'</tr></thead><tbody><tr>'+(c.soccerbee.scorePoints||[]).map((x,i)=>'<td>'+abilityCfgInput('soccerbee.scorePoints.'+i,num(x),'1','0','100')+'</td>').join('')+'</tr></tbody></table></div></div>'+
    Object.entries(c.soccerbee.criteria||{}).filter(([k])=>k!=='energy').map(([k,v])=>criteriaCard(k,v)).join('')+
    weightCard('pac',c.soccerbee.weights.pac)+weightCard('dri',c.soccerbee.weights.dri)+weightCard('def',c.soccerbee.weights.def)+weightCard('phy',c.soccerbee.weights.phy)+
    '</div><div class="ability-config-actions"><div class="left"><span class="ability-config-badge" id="abilityCfgStatus">현재 설정값</span><br>입력 후 <b>설정 저장</b>을 눌러야 적용됩니다. 변경값은 JSON 백업에도 저장됩니다.</div><div class="right"><button class="btn" type="button" id="abilityCfgReload">저장값 다시 불러오기</button><button class="btn" type="button" id="abilityCfgReset">V3.25.61 기본값 복원</button><button class="btn primary" type="button" id="abilityCfgSave" data-ability-save>능력치 설정 저장</button></div></div>';
  bindAbilityConfigEvents();
  window.GGFCAbilityModelAdmin?.render();
  window.GGFCAbilityImpact?.render();
}
function setByPath(obj,path,value){
  const parts=String(path).split('.'); let cur=obj; for(let i=0;i<parts.length-1;i++){const k=parts[i];cur=cur[k]??(cur[k]={});}cur[parts[parts.length-1]]=value;
}
function readAbilityConfigForm(){
  const cfg=deepClone(abilityConfig());
  delete cfg.soccerbee.phyWeightsRecovered;
  $$('[data-ability-cfg]').forEach(el=>{
    const path=el.dataset.abilityCfg; let v=num(el.value);
    if(path.startsWith('soccerbee.weights.phy.')&&el.value===el.defaultValue)return;
    if(/^growthRates\.\d+\.value$/.test(path) || /^soccerbee\.weights\./.test(path) || /^positionOvrWeights\./.test(path) || path==='soccerbee.retestMultiplier') v/=100;
    if(['longForm.enabled','slump.enabled','slump.storyEnabled'].includes(path))v=el.value==='1';
    if(['slump.startDate','slump.recoveryStartDate'].includes(path))v=el.value;
    setByPath(cfg,path,v);
  });
  return excludeSoccerBeeEnergy(cfg,false);
}
function validateAbilityConfig(cfg){
  const dribbleError=validateDribbleGrowthConfig(cfg.dribbleGrowth);
  if(dribbleError)return dribbleError;
  const p=cfg.growthPolicy||{};
  for(const [key,min,max] of [['attendanceAxisCap',0,5],['minimumMatches',8,100],['baselineGames',3,100],['minimumBaseline',3,20],['coverage',.5,1],['roleCoverage',.5,1],['smoothingMatches',0,20],['minimumKeeperShots',1,100],['formLimit',0,6],['fullFormChange',.1,2],['formMom',0,1],['sustainedDays',3,30],['sustainedInterval',1,20],['sustainedTrigger',-6,0],['sustainedAxisDrop',0,1],['sustainedSeasonCap',0,3]])if(!Number.isFinite(p[key])||p[key]<min||p[key]>max)return '성장·FORM '+key+' 범위: '+min+'~'+max;
  for(const key of ['minimumMatches','baselineGames','minimumBaseline','smoothingMatches','minimumKeeperShots','sustainedDays','sustainedInterval'])if(!Number.isInteger(p[key]))return '경기 수와 경기일은 정수로 입력하세요.';
  if(p.baselineGames<p.minimumBaseline||p.minimumMatches<cfg.form.window+p.minimumBaseline)return '최소 경기 수는 최근 경기와 평소 최소 경기의 합 이상이어야 합니다.';
  if(cfg.scoreMax>99)return '능력치 최대는 99점입니다.';
  if(cfg.slump.enabled||cfg.longForm.enabled)return '새 지속 부진 보정과 기존 SLUMP를 중복 사용할 수 없습니다.';
  const slumpError=GGFCSlump.validate(cfg.slump||{});if(slumpError)return slumpError;
  const lf=cfg.longForm;
  if(!lf||typeof lf.enabled!=='boolean')return 'LONG FORM 사용 여부를 확인하세요.';
  for(const [key,min,max] of [['window',10,30],['interval',1,20],['warningThreshold',-5,0],['slumpThreshold',-5,0],['severeThreshold',-5,0],['extremeThreshold',-5,0],['slumpDrop',0,2],['severeDrop',0,2],['extremeDrop',0,2],['seasonCap',0,5],['absenceFactor',0,1],['axisCap',0,2],['recoveryLevel',-2,0]])if(!Number.isFinite(lf[key])||lf[key]<min||lf[key]>max)return 'LONG FORM '+key+' 허용 범위: '+min+'~'+max;
  if(!Number.isInteger(lf.window)||!Number.isInteger(lf.interval)||!Number.isInteger(lf.recoveryLevel))return 'LONG FORM R과 회복 단계는 정수로 입력하세요.';
  if(!(lf.extremeThreshold<lf.severeThreshold&&lf.severeThreshold<lf.slumpThreshold&&lf.slumpThreshold<lf.warningThreshold))return 'LONG FORM 기준은 극심 < 심함 < 슬럼프 < 경고 순서여야 합니다.';
  if(!(lf.slumpDrop<=lf.severeDrop&&lf.severeDrop<=lf.extremeDrop))return '심한 슬럼프일수록 감소량이 작아질 수 없습니다.';

  if(cfg.scoreMax<=cfg.scoreMin) return '표시 최대점수는 최소점수보다 커야 합니다.';
  const init=cfg.initialSkills||{};
  if(!Number.isInteger(init.careerStartYear)||init.careerStartYear<2000||init.careerStartYear>2100)return '경기 기록 반영 시작 연도는 2000~2100년 중 선택하세요.';
  const checkAscending=(arr,key,label)=>{for(let i=1;i<arr.length;i++)if(num(arr[i][key])<num(arr[i-1][key]))return label+' 구간값은 왼쪽부터 오름차순이어야 합니다.';return '';};
  for(const x of Object.values(cfg.teamRecords||{})){if(!Number.isFinite(Number(x.rate))||!Number.isFinite(Number(x.cap))||num(x.rate)<0||num(x.cap)<0)return '앱 카운트 가산과 상한은 0 이상의 수여야 합니다.';}
  if(num(cfg.goalPerGoal)<0)return '골당 SHO 가산값은 0 이상이어야 합니다.';
  let e=checkAscending(cfg.assistSteps,'min','어시스트')||checkAscending(cfg.saveSteps,'min','선방')||checkAscending(cfg.foulPenaltySteps,'min','개인파울')||checkAscending(cfg.pointMultipliers,'min','승점'); if(e)return e;
  if((cfg.foulPenaltySteps||[]).some(x=>num(x.value)>0)) return '개인파울 감점값은 0 이하로 입력해야 합니다.';
  if(Object.values(((cfg.mom||{}).firstSeasonBonus)||{}).some(x=>num(x)<0)) return 'Round MOM 가산값은 0 이상이어야 합니다.';
  if(Object.values(cfg.absence||{}).some(x=>num(x)>0)) return '결석 감점값은 0 이하로 입력해야 합니다.';
  const ovrSum=Object.values(cfg.ovrWeights||{}).reduce((a,b)=>a+Math.max(0,num(b)),0); if(ovrSum<=0)return '포지션 미지정용 OVR 가중치는 최소 한 항목 이상 0보다 커야 합니다.';
  for(const pos of ['PV','AL','FS','GR']){const sum=Object.values((cfg.positionOvrWeights||{})[pos]||{}).reduce((a,b)=>a+Math.max(0,num(b)),0);if(sum<=0)return pos+' OVR 가중치는 최소 한 항목 이상 0보다 커야 합니다.';}
  const sb=cfg.soccerbee||{}; if(num(sb.abilityMax)<=num(sb.abilityMin)) return 'SoccerBee 평가 최대값은 최소값보다 커야 합니다.';
  const sp=sb.scorePoints||[]; for(let i=1;i<sp.length;i++)if(num(sp[i])<=num(sp[i-1]))return 'SoccerBee 공통 지표 점수는 왼쪽부터 오름차순이어야 합니다.';
  for(const [metric,arr] of Object.entries(sb.criteria||{})){if(metric==='energy')continue;for(let i=1;i<(arr||[]).length;i++)if(num(arr[i])<=num(arr[i-1]))return abilityMetricLabel(metric)+' 절대평가 기준값은 왼쪽부터 오름차순이어야 합니다.';}
  if(num(sb.retestMultiplier)<0)return 'SoccerBee 재측정 반영배율은 0 이상이어야 합니다.';
  for(const k of ['pac','dri','def','phy']){const sum=Object.entries(sb.weights[k]||{}).reduce((a,[metric,value])=>a+(metric==='energy'?0:num(value)),0);if(sum<=0)return 'SoccerBee '+k.toUpperCase()+' 반영률 합계는 0보다 커야 합니다.';}
  return '';
}
function bindAbilityConfigEvents(){
  const resetBtn=$("#abilityCfgReset"), reloadBtn=$("#abilityCfgReload");
  $$('[data-ability-cfg]').forEach(el=>el.oninput=()=>{const st=$("#abilityCfgStatus");if(st){st.textContent='저장 전 변경';st.classList.add('changed');}});
  $$('[data-ability-save]').forEach(button=>button.onclick=()=>{
    if(!admin||!GGFC.canEdit()){toast('관리자 인증과 서버 연결을 확인해 주세요.');return;}
    const cfg=readAbilityConfigForm(),err=validateAbilityConfig(cfg);
    if(err){toast(err);return;}
    abilityConfigSet(cfg);save();renderAll();toast('능력치 재계산 완료 · 설정 공유 저장 중');
  });
  if(resetBtn)resetBtn.onclick=()=>{if(!admin)return;if(confirm('능력치 계산 설정을 현재 V3.25.61 성장+최근 경기력 기본값으로 복원할까요?')){abilityConfigSet(deepClone(ABILITY_DEFAULTS));save();renderAll();renderAbilityConfig();toast('V3.25.61 성장+최근 경기력 기본값으로 복원했습니다.');}};
  if(reloadBtn)reloadBtn.onclick=()=>{renderAbilityConfig();toast('저장된 능력치 설정을 다시 불러왔습니다.');};
}

function abilityYearGameDates(year){
  const y=String(year||"");
  if(num(y)<abilityCareerStartYear())return [];
  return [...new Set(verifiedRecords().matches.map(m=>normDate(m.date)).filter(d=>d.slice(0,4)===y))].sort().reverse();
}
function sortAbilityRecords(records){
  const {key,direction}=abilitySort, sign=direction==="desc"?-1:1;
  return records.slice().sort((a,b)=>{
    if(key==="player") return sign*compareNamesKo(a.player,b.player);
    // 표·모바일 카드에 표시되는 정수와 같은 기준으로 비교한다.
    return sign*(num(a[key==='currentOvr'?'currentOvrRaw':key==='ovr'?'baseOvrRaw':key])-num(b[key==='currentOvr'?'currentOvrRaw':key==='ovr'?'baseOvrRaw':key])) || compareNamesKo(a.player,b.player);
  });
}
function abilitySortButtons(key,kind){
  const label=ABILITY_SORT_FIELDS.find(f=>f[0]===key)[1];
  return ["asc","desc"].map(direction=>{
    const active=abilitySort.key===key&&abilitySort.direction===direction;
    const name=direction==="asc"?"오름차순":"내림차순", arrow=direction==="asc"?"↑":"↓";
    return '<button type="button" class="ability-sort-button" data-ability-sort-key="'+key+'" data-ability-sort-direction="'+direction+'" data-ability-sort-control="'+kind+'" aria-label="'+label+' '+name+'" title="'+label+' '+name+'" aria-pressed="'+active+'"><span aria-hidden="true">'+arrow+'</span>'+(kind==="toolbar"?' '+name:'')+'</button>';
  }).join('');
}
function abilitySortHeader(key,label){
  const state=abilitySort.key===key?(abilitySort.direction==="asc"?"ascending":"descending"):"none";
  return '<th scope="col" aria-sort="'+state+'"><div class="ability-sort-heading"><span>'+label+'</span><span class="ability-sort-arrows">'+abilitySortButtons(key,"header")+'</span></div></th>';
}
function abilitySortToolbar(half){
  const label=ABILITY_SORT_FIELDS.find(f=>f[0]===abilitySort.key)[1];
  const direction=abilitySort.direction==="asc"?"오름차순":"내림차순";
  return '<div class="ability-sort-toolbar"><label for="abilitySortField'+half+'">정렬 기준</label><select id="abilitySortField'+half+'" data-ability-sort-field>'+ABILITY_SORT_FIELDS.map(([key,name])=>'<option value="'+key+'"'+(key===abilitySort.key?' selected':'')+'>'+name+'</option>').join('')+'</select><div class="ability-sort-actions">'+abilitySortButtons(abilitySort.key,"toolbar")+'</div><span class="ability-sort-status" role="status">'+label+' '+direction+(abilitySort.key!=="player"?' · 동점은 이름순':'')+'</span></div>';
}
function updateAbilitySort(key,direction,origin){
  if(!ABILITY_SORT_FIELDS.some(f=>f[0]===key)||!["asc","desc"].includes(direction)) return;
  const sections=$("#abilityHalfSections"), half=origin.closest('[data-ability-half]')?.dataset.abilityHalf;
  const scrolls=$$('[data-ability-half]',sections).map(section=>({half:section.dataset.abilityHalf,left:section.querySelector('.ability-table-wrap')?.scrollLeft||0}));
  const kind=origin.dataset.abilitySortControl||"select";
  abilitySort={key,direction}; renderAbility();
  const section=sections.querySelector('[data-ability-half="'+half+'"]');
  const focus=section?.querySelector(kind==="select"?'[data-ability-sort-field]':'[data-ability-sort-control="'+kind+'"][data-ability-sort-key="'+key+'"][data-ability-sort-direction="'+direction+'"]');
  if(focus) focus.focus({preventScroll:true});
  scrolls.forEach(item=>{const wrap=sections.querySelector('[data-ability-half="'+item.half+'"] .ability-table-wrap');if(wrap)wrap.scrollLeft=item.left;});
}
function handleAbilitySortClick(e){
  const button=e.target.closest('[data-ability-sort-key]');
  if(!button) return;
  updateAbilitySort(button.dataset.abilitySortKey,button.dataset.abilitySortDirection,button);
}
function handleAbilitySortChange(e){
  if(e.target.matches('[data-ability-sort-field]')) updateAbilitySort(e.target.value,abilitySort.direction,e.target);
}
function syncAbilityAdminControls(){
  document.querySelectorAll('[data-ability-admin]').forEach(el=>el.hidden=!admin);
  const toggle=$('#abilitySystemEnabled');if(toggle)toggle.checked=abilitySystemEnabled();
  ['abilityYear','abilityAsOfDate','abilityHalf','abilityDateLatest','abilityRefresh','abilitySystemEnabled','soccerbeeUpload','soccerbeeClear'].forEach(id=>{const el=$('#'+id);if(el)el.disabled=!admin;});
}
function applyAbilityNameSearch(){
  const input=$('#abilityPlayerSearch'),root=$('#abilityHalfSections');if(!root)return;
  const query=normalizePlayerMatchKey(input?.value||''),all=new Set(),found=new Set();
  document.querySelectorAll('#soccerbeeOnlySummary [data-sb-player]').forEach(card=>{card.hidden=!!query&&!normalizePlayerMatchKey(card.dataset.sbPlayer).includes(query);});
  root.querySelectorAll('[data-ability-half]').forEach(section=>{
    let matches=0,total=0;
    section.querySelectorAll('.ability-table tbody tr, .member-cards .member-card').forEach(row=>{
      const name=row.querySelector('[data-player]')?.dataset.player||'',key=normalizePlayerMatchKey(name);
      const visible=!query||key.includes(query);row.hidden=!visible;
      if(key){all.add(key);total++;if(visible){found.add(key);matches++;}}
    });
    const table=section.querySelector('.ability-table-wrap');if(table)table.hidden=!!query&&!matches;
    const empty=section.querySelector('[data-ability-search-empty]');if(empty)empty.hidden=!query||!!matches||!total;
  });
  const status=$('#abilityPlayerSearchStatus');if(status)status.textContent=(query?'검색 결과 ':'전체 ')+found.size+'명 / '+all.size+'명 · 상·하반기 중복 선수는 1명으로 집계';
  const clear=$('#abilityPlayerSearchClear');if(clear)clear.disabled=!String(input?.value||'');
}
function bindAbilityNameSearch(){
  const input=$('#abilityPlayerSearch'),clear=$('#abilityPlayerSearchClear');
  if(input)input.oninput=applyAbilityNameSearch;
  if(clear)clear.onclick=()=>{if(input){input.value='';applyAbilityNameSearch();input.focus();}};
}
const ABILITY_TOP_RISER_LIMIT=10;
function abilityTopRiserRows(risers,date){
  const unique=new Map(),keys=['pac','sho','pas','dri','def','phy'];
  (risers||[]).filter(x=>x.date===date&&x.p).forEach(x=>{
    const key=normalizePlayerMatchKey(x.r.player);
    const row={...x,ovrGain:abilityDelta(x.r.currentOvr,x.p.currentOvr),axisGain:keys.reduce((sum,k)=>sum+abilityDelta(x.r[k],x.p[k]),0),baseGain:abilityDelta(x.r.ovr,x.p.ovr)};
    if(row.ovrGain>0||row.axisGain>0)unique.set(key,row);
  });
  return [...unique.values()].sort((a,b)=>b.ovrGain-a.ovrGain||b.axisGain-a.axisGain||b.baseGain-a.baseGain||compareNamesKo(a.r.player,b.r.player)).slice(0,ABILITY_TOP_RISER_LIMIT);
}
function abilityRiserDeltasHtml(ups){
  return '<div class="ability-riser-deltas">'+(ups||[]).map(u=>'<span class="ability-riser-delta">'+esc(u.name)+' ▲'+num(u.delta)+'</span>').join('')+'</div>';
}
function playerCardBaseFormHtml(record){
  if(!record)return '';
  const f=record.form||{level:0,status:abilityFormStatus(0)},status=f.status||abilityFormStatus(f.level||0);
  return '<div class="pc-ability-meta-row"><span>BASE <b>'+fmtAbility(record.baseOvrRaw)+'</b></span><span class="pc-form-badge '+(f.level>0?'hot':f.level<0?'cold':'normal')+'">'+esc(status.icon)+' FORM '+abilityFormValue(f)+' · '+esc(status.label)+abilityFormDateLabel(record)+'</span></div>';
}
function renderAbilityTopRisers(risers,date){
  const root=$('#abilityTopRisers'),note=$('#abilityTopRiserNote');if(!root)return;
  root.replaceChildren();
  if(note)note.textContent=(date?date+' 경기 기준 · ':'')+'직전 경기일 대비 CURRENT OVR 상승량 → 6개 능력치 순증가 합계 → BASE OVR 상승량 → 이름순. 최신 비교일 기준 최대 '+ABILITY_TOP_RISER_LIMIT+'명.';
  const rows=abilitySystemEnabled()?abilityTopRiserRows(risers,date):[];
  if(!rows.length){root.innerHTML='<p class="empty">'+(abilitySystemEnabled()?'최근 비교 가능한 경기에서 상승한 선수가 없습니다.':'능력치 시스템을 켜면 상승 선수를 표시합니다.')+'</p>';return;}
  const careerMaps=new Map();
  rows.forEach((x,i)=>{
    const query=Object.assign({},x.r.info,{asOf:x.r.cutoffDate||x.date,allCompetitions:true});
    if(!careerMaps.has(query.asOf))careerMaps.set(query.asOf,careerFrameStatsMap(query.asOf));
    const article=document.createElement('article');article.className='ability-top-player';article.dataset.player=x.r.player;
    const signed=n=>(n>0?'+':'')+n;
    article.innerHTML='<header><span class="atr-rank">'+(i+1)+'</span><div><strong>CURRENT OVR '+signed(x.ovrGain)+'</strong><small>'+x.p.currentOvr+' → '+x.r.currentOvr+' · 6개 능력치 합계 '+signed(x.axisGain)+'</small></div></header>';
    article.append(squadPlayerCard({name:x.r.player,ability:x.r,role:'선수'},x.r.team,query,careerMaps.get(query.asOf)));
    const meta=document.createElement('div');meta.className='atr-ability-meta';meta.innerHTML=playerCardBaseFormHtml(x.r);article.append(meta);
    const changes=document.createElement('div');changes.className='atr-changes';changes.innerHTML=abilityRiserDeltasHtml(x.ups)+'<small data-ability-admin>'+esc(x.previousDate)+' → '+esc(x.date)+'</small>';article.append(changes);root.append(article);
  });
}

function renderAbility(){
  // Date/sort/refresh controls use the same short-lived lookup cache as menu navigation.
  if(!renderCalculationCache)return withRenderCalculationCache(renderAbility);
  syncAbilityAdminControls();bindAbilityNameSearch();
  const original=playerAbilityRecordAtDate,memo=new Map();
  playerAbilityRecordAtDate=function(...args){const key=JSON.stringify(args);if(!memo.has(key))memo.set(key,original(...args));return memo.get(key);};
  try {
  ensureAbilityData(); const ys=abilityYearList();
  if(!abilityYear||!ys.includes(abilityYear)){const c=abilityLatestContext();abilityYear=c.year;abilityHalf=c.half;}
  let selectedDate=normDate(abilityAsOfDate);
  if(selectedDate&&selectedDate<abilityCareerStartDate())selectedDate=abilityAsOfDate='';
  if(selectedDate && /^\d{4}/.test(selectedDate) && selectedDate.slice(0,4)!==abilityYear){
    abilityYear=selectedDate.slice(0,4);
    if(!ys.includes(abilityYear)) ys.unshift(abilityYear);
  }
  const ysel=$("#abilityYear");
  if(ysel)ysel.innerHTML=ys.map(y=>'<option value="'+esc(y)+'"'+(y===abilityYear?' selected':'')+'>'+esc(y)+'</option>').join('');
  const gameDates=abilityYearGameDates(abilityYear);
  if(selectedDate && !gameDates.includes(selectedDate)){ abilityAsOfDate=""; }
  const effectiveSelectedDate=normDate(abilityAsOfDate);
  const dateEl=$("#abilityAsOfDate");
  if(dateEl){
    dateEl.innerHTML='<option value="">상·하반기 최신</option>'+gameDates.map(d=>{
      const h=abilityHalfForDate(abilityYear,d)==='H2'?'하반기':'상반기';
      return '<option value="'+esc(d)+'"'+(d===effectiveSelectedDate?' selected':'')+'>'+esc(d)+' · '+h+'</option>';
    }).join('');
    if(!gameDates.length) dateEl.innerHTML='<option value="">경기 기록 없음</option>';
  }
  selectedDate=effectiveSelectedDate;
  const toggle=$("#abilitySystemEnabled"); if(toggle){toggle.checked=abilitySystemEnabled();toggle.disabled=!admin;}
  [$("#soccerbeeUpload"),$("#soccerbeeClear")].filter(Boolean).forEach(x=>x.disabled=!admin);

  const targetHalf=selectedDate?abilityHalfForDate(abilityYear,selectedDate):'';
  const h1=selectedDate&&targetHalf==='H1'?abilityHalfComparisonAtDate(abilityYear,"H1",selectedDate):abilityHalfComparison(abilityYear,"H1");
  const h2=selectedDate&&targetHalf==='H2'?abilityHalfComparisonAtDate(abilityYear,"H2",selectedDate):abilityHalfComparison(abilityYear,"H2");
  const activeCmps=selectedDate?[targetHalf==='H2'?h2:h1]:[h1,h2];
  const allNames=new Set();activeCmps.forEach(cmp=>abilityPlayers(cmp.info).forEach(p=>allNames.add(p)));
  const draftNames=draftPlayerNameSet(abilityYear);
  const latestSb=Object.fromEntries(Object.entries(soccerBeeLatestMap(selectedDate||'')).filter(([name])=>draftPlayerVisible(name,draftNames)));
  const validSb=soccerBeeActiveAbilityBaseMap(selectedDate||'');
  const measured=[...allNames].filter(p=>validSb[p]?.measured).length, unassessed=allNames.size-measured;
  if($("#abilityKpis")){
    const cards=selectedDate?[
      ['경기 날짜',selectedDate,'해당 경기 종료 시점 기준'],
      ['적용 반기',targetHalf==='H2'?'하반기':'상반기',(targetHalf==='H2'?h2.info:h1.info).start+' ~ '+(targetHalf==='H2'?h2.info:h1.info).end],
      ['기준 Round',abilityPeriodRoundBasis((targetHalf==='H2'?h2:h1).info,selectedDate)+'R','선택 경기일까지 최종 Round 번호'],
      ['SoccerBee 평가',measured+'명','선택 경기일까지 평가 · 미평가 '+unassessed+'명']
    ]:[
      ['선택 시즌',abilityYear,'상반기 · 하반기 분리 조회'],
      ['상반기',abilityPeriodRoundBasis(h1.info)+'R',h1.info.start+' ~ '+h1.info.end+' · 최종 Round 기준'],
      ['하반기',abilityPeriodRoundBasis(h2.info)+'R',h2.info.start+' ~ '+h2.info.end+' · 최종 Round 기준'],
      ['SoccerBee 평가',measured+'명','미평가 '+unassessed+'명 · 측정이력 '+(DB.soccerbee||[]).filter(r=>draftPlayerVisible(r.player,draftNames)).length+'건']
    ];
    $("#abilityKpis").innerHTML=cards.map(x=>'<div class="ability-kpi"><div class="k">'+x[0]+'</div><div class="v">'+x[1]+'</div><div class="s">'+x[2]+'</div></div>').join('');
  }
  if($("#abilityPeriodNote"))$("#abilityPeriodNote").textContent=selectedDate
    ? abilityYear+' '+(targetHalf==='H2'?'하반기':'상반기')+' · '+selectedDate+' 경기 종료 기준 능력치 · 이후 경기/SoccerBee 기록 제외'
    : abilityYear+' 시즌 · 기록지 기반 BASE 성장 + 최근 실제 5경기 FORM · 개인파울은 페어플레이 · 연도 변경 초기화 없음';

  if($("#abilityPeriodNote")) $("#abilityPeriodNote").textContent+=' · 선수명단 등록 선수만 표시';
  const collectRisers=(half,label,cmp,cutoff)=>{
    if(!cmp.previous) return [];
    const rows=abilityRecordsAtDate(abilityYear,half,cutoff||cmp.latest);
    const stats=[['CURRENT OVR','currentOvr'],['BASE OVR','ovr'],['PAC','pac'],['SHO','sho'],['PAS','pas'],['DRI','dri'],['DEF','def'],['PHY','phy']];
    return rows.map(r=>{
      const p=playerAbilityRecordAtDate(r.player,abilityYear,half,cmp.previous,true);
      const ups=stats.map(([name,key])=>({name,delta:abilityDelta(r[key],p&&p[key])})).filter(x=>x.delta>=1);
      return {r,p,ups,label,date:cmp.latest||cutoff||'',previousDate:cmp.previous};
    }).filter(x=>x.ups.length).sort((a,b)=>String(a.r.player||'').localeCompare(String(b.r.player||''),'ko'));
  };
  const risers=[];
  if(selectedDate){
    const c=targetHalf==='H2'?h2:h1;
    risers.push(...collectRisers(targetHalf,targetHalf==='H2'?'하반기':'상반기',c,selectedDate));
  }else{
    risers.push(...collectRisers('H1','상반기',h1,''),...collectRisers('H2','하반기',h2,''));
  }
  renderAbilityTopRisers(risers,activeCmps.map(c=>c.latest||'').sort().pop()||'');
  if($('#abilityRiserNote')) $('#abilityRiserNote').textContent=selectedDate
    ? selectedDate+' 경기 종료 기준 · 직전 경기일 대비 내림 정수 능력치 +1 이상 상승 선수'
    : abilityYear+' 시즌 · 각 반기의 최신 경기일을 직전 경기일과 비교한 상승 선수';
  if($('#abilityRisers')) $('#abilityRisers').innerHTML=risers.length
    ? '<div class="ability-riser-list">'+risers.map(x=>'<div class="ability-riser-item"><div class="ability-riser-main"><div><div class="ability-riser-name">'+playerCardLink(x.r.player,'<b>'+esc(x.r.player)+'</b>',Object.assign({},x.r.info,{asOf:x.r.cutoffDate,allCompetitions:true}))+'</div><div class="ability-riser-sub">'+(x.r.team?esc(x.r.team)+' · ':'')+x.label+(x.date?' · '+esc(x.date):'')+'</div></div></div>'+abilityRiserDeltasHtml(x.ups)+'</div>').join('')+'</div>'
    : '<div class="ability-riser-empty">'+(selectedDate?'선택 경기일 기준으로 직전 경기일 대비 1점 이상 상승한 선수가 없습니다.':'최근 비교 가능한 경기에서 1점 이상 상승한 선수가 없습니다.')+'</div>';

  const renderHalf=(half,label,cmp,cutoff)=>{
    const rows=sortAbilityRecords(cutoff?abilityRecordsAtDate(abilityYear,half,cutoff):abilityRecords(abilityYear,half));
    const prevMap={};
    if(cmp.previous) rows.forEach(r=>prevMap[r.player]=playerAbilityRecordAtDate(r.player,abilityYear,half,cmp.previous,true));
    const compareText=cutoff
      ? ('기준 '+cutoff+(cmp.latest?' · 최근 경기 '+cmp.latest:' · 선택 경기일까지 경기 없음')+(cmp.previous?' / 비교 '+cmp.previous:''))
      : (cmp.latest?(cmp.previous?'최근 '+cmp.latest+' / 비교 '+cmp.previous:'최근 '+cmp.latest+' / 비교일 없음'):'기록 없음');
    const table=rows.length?'<div class="tablewrap ability-table-wrap"><table class="ability-table"><thead><tr>'+abilitySortHeader('player','선수')+'<th>팀</th>'+ABILITY_SORT_FIELDS.slice(1).map(([key,label])=>abilitySortHeader(key,label)).join('')+'<th title="명단 출석 또는 검증된 활동 기록이 있는 라운드. 공식 참석 수와 구분합니다.">참여R</th><th>누적 결석R</th><th>기준R</th><th>골</th><th>도움</th><th>파울(페어플레이)</th><th>선방</th><th>MOM</th><th>승점</th><th>평가</th><th>시스템</th></tr></thead><tbody>'+rows.map(r=>{
      const p=prevMap[r.player]||null, abs=r.absence||{rounds:0,penalty:{}};
      return '<tr><td>'+playerCardLink(r.player,playerFaceChip(r.player,false,r.info?.year||abilityYear),Object.assign({},r.info,{asOf:r.cutoffDate,allCompetitions:true}))+'</td><td>'+(r.team?teamChip(r.team):'<span class="muted">—</span>')+'</td><td><b>'+abilityScoreWithDelta(r.currentOvr,p&&p.currentOvr)+'</b><small class="ability-form-inline '+(r.form.level>0?'hot':r.form.level<0?'cold':'normal')+'">'+esc(r.form.status.icon)+' '+abilityFormValue(r.form)+abilityFormDateLabel(r)+'</small></td><td><span class="ability-base-number">'+fmtAbility(r.baseOvrRaw)+'</span><small class="ability-progress-inline">→ '+r.nextBaseOvr+' · '+Math.round(r.ovrProgress)+'%</small>'+longFormBadge(r)+'</td><td>'+abilityScoreWithDelta(r.pac,p&&p.pac)+'</td><td>'+abilityScoreWithDelta(r.sho,p&&p.sho)+'</td><td>'+abilityScoreWithDelta(r.pas,p&&p.pas)+'</td><td>'+abilityScoreWithDelta(r.dri,p&&p.dri)+'</td><td>'+abilityScoreWithDelta(r.def,p&&p.def)+'</td><td>'+abilityScoreWithDelta(r.phy,p&&p.phy)+'</td>'+ 
        '<td>'+r.summary.att+'</td><td>'+num(abs.rounds)+'</td><td><b>'+num(r.summary.att+num(abs.rounds))+' / '+num(r.summary.progress)+'R</b></td><td>'+r.summary.g+'</td><td>'+r.summary.a+'</td><td>'+r.summary.f+'</td><td>'+r.summary.sv+'</td><td>'+r.summary.mom+'</td><td>'+r.summary.pts+'</td><td><span class="ability-status '+(r.measured?'':'unassessed')+'">'+(r.measured?(r.partialMeasurement?'SB 일부 · ':'SB ')+esc(r.sbDate):'68P · PROVISIONAL')+'</span></td>'+ 
        '<td><span class="ability-mode compare">BASE+FORM</span></td></tr>';
    }).join('')+'</tbody></table></div>':'<div class="empty">'+label+' 선수 데이터가 없습니다.</div>';
    return '<div class="ability-half-section" data-ability-half="'+half+'"><div class="ability-half-head"><div><div class="ability-half-title">'+label+(cutoff?' · '+cutoff+' 기준':'')+'</div><div class="ability-half-meta">'+cmp.info.start+' ~ '+cmp.info.end+' · 선택 경기일까지 최종 기준 '+abilityPeriodRoundBasis(cmp.info,cutoff||cmp.latest||cmp.info.end)+'R · 개인 기준R=시작일 이후 소속팀 경기일 수 · 참여R+결석R=개인 기준R · 참여R은 활동 증거 포함, 공식 참석 수와 구분 · 능력치 성장은 이전 시즌부터 연속 누적</div></div><div class="ability-half-compare">'+compareText+'</div></div>'+abilitySortToolbar(half)+table+mobileAbilityCards(rows,prevMap)+'<div class="empty" data-ability-search-empty hidden>'+label+'에서 검색한 이름과 일치하는 선수가 없습니다.</div></div>';
  };
  if($("#abilityHalfSections")){
    $("#abilityHalfSections").innerHTML=selectedDate
      ? (targetHalf==='H2'?renderHalf("H2","하반기",h2,selectedDate):renderHalf("H1","상반기",h1,selectedDate))
      : renderHalf("H1","상반기",h1,'')+renderHalf("H2","하반기",h2,'');
  }

  /* SoccerBee 현황도 경기 날짜가 선택되면 그 경기일까지의 최신 측정값만 표시 */
  if($("#soccerbeeStatusTitle")) $("#soccerbeeStatusTitle").textContent=selectedDate?"SoccerBee 경기일 기준 측정 현황":"SoccerBee 최신 측정 현황";
  if($("#soccerbeeStatusDesc")) $("#soccerbeeStatusDesc").textContent=selectedDate
    ? selectedDate+"까지 업로드된 측정 이력 중 선수별 최신 일자 합산값을 표시하며, 이후 측정값은 해당 기준일 능력치 계산에서 제외합니다."
    : "마지막 업로드 엑셀에 포함된 측정 이력만 보존하며, 선수별 최신 일자 합산값을 고정 절대평가 기준표에 대입해 PAC·DRI·DEF·PHY를 계산합니다. 상대평가는 참고 백분위로만 사용합니다.";
  if($("#soccerbeeStatusNote")) $("#soccerbeeStatusNote").innerHTML=selectedDate
    ? '적용 원칙: <b>선수명단 DB 이름 매칭 → '+esc(selectedDate)+' 이하의 측정값 중 축별 최신 유효 평가 적용</b>. 선택 날짜 이후 측정값은 조회 능력치에 반영하지 않습니다.'
    : '적용 원칙: <b>선수명단 DB 이름 매칭 → 축별 최신 유효 일자 평가 → 누적 경기 성장과 재측정 변화 적용</b>. 엑셀에 남아 있는 이전 기록만 History로 표시하며, 엑셀에서 삭제한 기록은 재업로드 시 제거됩니다.';
  const sbRows=Object.values(latestSb).sort((a,b)=>String(a.player).localeCompare(String(b.player),"ko"));
  const sbEval=soccerBeeActiveAbilityBaseMap(selectedDate||'');
  const onlyRoot=$('#soccerbeeOnlySummary');if(onlyRoot)onlyRoot.innerHTML=!admin?'':sbRows.length?sbRows.map(r=>soccerBeeOnlyHtml(r.player,selectedDate||'',sbEval[r.player])).join(''):'<p class="empty">선택 기준일까지 사커비 측정 기록이 없습니다.</p>';
  if($("#soccerbeeStatusTable"))$("#soccerbeeStatusTable").innerHTML=sbRows.length?tbl([
    {t:"선수"},{t:"측정일"},{t:"경기순번"},{t:"출전시간(분)"},{t:"거리(km)"},{t:"SB PAC",n:1},{t:"SB DRI",n:1},{t:"SB DEF",n:1},{t:"SB PHY",n:1},{t:"참고 백분위",n:1},{t:"에너지점수",n:1},{t:"DPM",n:1},{t:"활동범위(%)",n:1},{t:"평균속도(km/h)",n:1},{t:"최고속도(km/h)",n:1},
    {t:"HSR",n:1},{t:"HPM(c/min)",n:1},{t:"HSR거리(m)",n:1},{t:"HSR비율(%)",n:1},{t:"스프린트",n:1},{t:"SPM(c/min)",n:1},{t:"스프린트 거리(m)",n:1},{t:"스프린트 비율(%)",n:1},
    {t:"가속감속액션",n:1},{t:"가속",n:1},{t:"감속",n:1},{t:"APM(c/min)",n:1},{t:"고강도 가속감속 액션",n:1},{t:"고강도 가속",n:1},{t:"고강도 감속",n:1},{t:"HAPM(c/min)",n:1}
  ],sbRows.map(r=>{const e=sbEval[r.player]||{}, rp=e.relativePercentile||{}, ref=(num(rp.pac)+num(rp.dri)+num(rp.def)+num(rp.phy))/4;return [
    playerCardLink(r.player,'<b>'+esc(r.player)+'</b>',{start:abilityYear+'-01-01',end:selectedDate||abilityYear+'-12-31',asOf:selectedDate||normDate(r.date),allCompetitions:true}),esc(normDate(r.date)),esc(r.matchSeq??'—'),r.minutes??'—',r.distanceKm??'—',e.pac!==undefined?num(e.pac).toFixed(1):'—',e.dri!==undefined?num(e.dri).toFixed(1):'—',e.def!==undefined?num(e.def).toFixed(1):'—',e.phy!==undefined?num(e.phy).toFixed(1):'—',Math.round(ref),soccerBeeDisplay(r.energy,1),soccerBeeDisplay(r.dpm,1),soccerBeeDisplay(r.activityRange,1),soccerBeeDisplay(r.avgSpeed,1),soccerBeeDisplay(r.maxSpeed,1),
    soccerBeeDisplay(r.hsr,0),soccerBeeDisplay(r.hpm,1),soccerBeeDisplay(r.hsrDistance,1),soccerBeeDisplay(r.hsrRatio,1),soccerBeeDisplay(r.sprint,0),soccerBeeDisplay(r.spm,1),soccerBeeDisplay(r.sprintDistance,1),soccerBeeDisplay(r.sprintRatio,1),
    soccerBeeDisplay(r.action,0),soccerBeeDisplay(r.accel,0),soccerBeeDisplay(r.decel,0),soccerBeeDisplay(r.apm,1),soccerBeeDisplay(r.highAction,0),soccerBeeDisplay(r.highAccel,0),soccerBeeDisplay(r.highDecel,0),soccerBeeDisplay(r.hapm,1)
  ]})):'<div class="empty">'+(selectedDate?selectedDate+'까지 적용 가능한 SoccerBee DB가 없습니다.':'SoccerBee DB를 업로드하면 최신 측정값이 표시됩니다.')+'</div>';
  renderAbilityRules();applyAbilityNameSearch();
  } finally {playerAbilityRecordAtDate=original;}
}

/* History graphs use raw date-specific values; integer card/OVR calculations are unchanged. */
const PLAYER_CARD_HISTORY_METRICS=[
  {key:'pac',label:'PAC',color:'#1763b1',dash:''},
  {key:'dri',label:'DRI',color:'#7050a1',dash:'7 4'},
  {key:'sho',label:'SHO',color:'#c52b46',dash:''},
  {key:'def',label:'DEF',color:'#157b68',dash:'3 4'},
  {key:'pas',label:'PAS',color:'#966400',dash:''},
  {key:'phy',label:'PHY',color:'#b04e20',dash:'10 4 2 4'}
];
// Decimal chart formatting changes presentation only; card/OVR calculations stay unchanged.
function playerChartNumber(value,digits=2){
  if(value===null||value===undefined||!Number.isFinite(Number(value)))return '—';
  const rounded=Number(Number(value).toFixed(digits));
  return (Object.is(rounded,-0)?0:rounded).toFixed(digits);
}
function playerChartAutoAxis(values,zeroFloor=true,ceiling=null){
  const clean=values.filter(Number.isFinite);
  if(!clean.length)return {min:0,max:1,step:.2};
  const lo=Math.min(...clean),hi=Math.max(...clean),span=Math.max(.1,hi-lo);
  const pad=Math.max((span-(hi-lo))/2,span*.12,.01),target=(hi-lo+2*pad)/5;
  const power=Math.pow(10,Math.floor(Math.log10(target)));
  const step=Math.max(.01,[1,2,5,10].find(n=>n*power>=target)*power);
  let min=Math.floor((lo-pad)/step)*step,max=Math.ceil((hi+pad)/step)*step;
  if(zeroFloor)min=Math.max(0,min);
  if(ceiling!==null)max=Math.min(ceiling,max);
  if(max<=min)max=min+step;
  return {min:Number(min.toFixed(8)),max:Number(max.toFixed(8)),step:Number(step.toFixed(8))};
}
function playerChartTicks(axis){
  const count=Math.min(20,Math.floor((axis.max-axis.min)/axis.step+1e-7));
  return Array.from({length:count+1},(_,i)=>Number((axis.min+i*axis.step).toFixed(8)));
}
const PLAYER_SB_METRICS=[
  {key:'maxSpeed',label:'최고속도',unit:'km/h'},
  {key:'energy',label:'에너지점수 · 참고 기록',unit:'점'},
  {key:'dpm',label:'DPM',unit:'m/min'},
  {key:'hsr',label:'HSR',unit:'회'},
  {key:'hpm',label:'HPM',unit:'회/min'},
  {key:'hsrDistance',label:'HSR 거리',unit:'m'},
  {key:'hsrRatio',label:'HSR 비율',unit:'%'},
  {key:'sprint',label:'스프린트',unit:'회'},
  {key:'spm',label:'SPM',unit:'회/min'},
  {key:'sprintDistance',label:'스프린트 거리',unit:'m'},
  {key:'sprintRatio',label:'스프린트 비율',unit:'%'},
  {key:'apm',label:'APM',unit:'회/min'},
  {key:'hapm',label:'HAPM',unit:'회/min'},
  {key:'activityRange',label:'활동범위',unit:'%'},
  {key:'avgSpeed',label:'평균속도',unit:'km/h'},
  {key:'action',label:'가속·감속 액션',unit:'회'},
  {key:'accel',label:'가속',unit:'회'},
  {key:'decel',label:'감속',unit:'회'},
  {key:'highAction',label:'고강도 가속·감속 액션',unit:'회'},
  {key:'highAccel',label:'고강도 가속',unit:'회'},
  {key:'highDecel',label:'고강도 감속',unit:'회'},
  {key:'minutes',label:'출전시간',unit:'분'},
  {key:'distanceKm',label:'이동거리',unit:'km'}
];
let playerCardSoccerBeeState=null;
function playerSoccerBeeHistory(player,query,mode,metric){
  const range=playerCardHistoryRange(playerCardHistoryState?playerCardHistoryQuery():query,playerCardHistoryState?.mode||'HALF');
  const byDate=new Map();
  soccerBeePlayerRows(player,range.end).forEach(row=>{
    const date=normDate(row.date);
    if(!date||!range.end||date>range.end||(mode==='MATCH'&&date<range.start))return;
    // Same-day reuploads replace that day's plotted value, just like the latest measurement.
    byDate.set(date,row);
  });
  const rows=[...byDate].sort(([a],[b])=>a.localeCompare(b)).map(([date,row])=>{
    const raw=row[metric],text=String(raw??'').trim();
    const number=text?parseFloat(text.replace(/[^0-9.\-]/g,'')):NaN;
    return {date,value:Number.isFinite(number)?number:null};
  });
  return {rows,end:range.end,start:mode==='MATCH'?range.start:(rows[0]?.date||''),mode};
}
function playerSoccerBeeSvg(history,metric,width){
  const rows=history.rows,valid=rows.filter(r=>r.value!==null);
  if(!valid.length)return {html:'<div class="player-card-history-empty">'+(rows.length?'선택한 측정 항목의 기록이 없습니다. 다른 항목을 선택해 주세요.':'선택 기준일까지의 사커비 측정 기록이 없습니다.')+'</div>',xs:[],width:0};
  const W=Math.max(240,Math.round(width||660)),H=340,L=64,R=20,T=36,B=54,pw=W-L-R,ph=H-T-B;
  const times=rows.map(r=>Date.parse(r.date+'T00:00:00Z')),t0=times[0],t1=times[times.length-1];
  const xs=times.map(t=>t1===t0?L+pw/2:L+(t-t0)/(t1-t0)*pw),axis=playerChartAutoAxis(valid.map(r=>r.value));
  const y=v=>T+(axis.max-v)/(axis.max-axis.min)*ph;
  let html='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-labelledby="pcSbTitle pcSbDesc"><title id="pcSbTitle">'+esc(metric.label)+' 측정 기록</title><desc id="pcSbDesc">X축은 측정일, Y축은 '+esc(metric.label+' ('+metric.unit+')')+'입니다. 기록이 한 건이면 측정점만 표시합니다.</desc><rect width="'+W+'" height="'+H+'" fill="#fff"/><g font-family="Arial,sans-serif" font-size="12" fill="#526a83">';
  playerChartTicks(axis).forEach(v=>{const yy=y(v);html+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" stroke="#dbe4ee" stroke-dasharray="3 5"/><text x="'+(L-9)+'" y="'+(yy+4)+'" text-anchor="end">'+playerChartNumber(v)+'</text>';});
  html+='<text x="'+L+'" y="18" fill="#061f44">'+esc('SOCCERBEE · '+metric.unit)+'</text>';
  const indices=[0];for(let i=1;i<rows.length-1;i++)if(xs[i]-xs[indices[indices.length-1]]>=95&&xs[xs.length-1]-xs[i]>=95)indices.push(i);
  if(rows.length>1)indices.push(rows.length-1);
  indices.forEach(i=>{html+='<text x="'+xs[i]+'" y="'+(H-B+24)+'" text-anchor="'+(rows.length===1?'middle':i===0?'start':i===rows.length-1?'end':'middle')+'">'+esc(rows[i].date.slice(2).replaceAll('-','/'))+'</text>';});
  html+='<text x="'+(W-R)+'" y="'+(H-8)+'" text-anchor="end" fill="#061f44">DATE</text></g>';
  let path='',pen=false;
  rows.forEach((r,i)=>{if(r.value===null){pen=false;return;}path+=(pen?' L':' M')+xs[i].toFixed(2)+' '+y(r.value).toFixed(2);pen=true;});
  html+='<path class="player-card-sb-line" d="'+path.trim()+'" fill="none" stroke="#1763b1" stroke-width="2.08" stroke-linecap="round" stroke-linejoin="round"/>';
  rows.forEach((r,i)=>{if(r.value!==null)html+='<circle cx="'+xs[i].toFixed(2)+'" cy="'+y(r.value).toFixed(2)+'" r="4" fill="#1763b1" stroke="#fff" stroke-width="1.2"><title>'+esc(r.date+' · '+metric.label+' '+playerChartNumber(r.value)+' '+metric.unit)+'</title></circle>';});
  html+='<line id="playerCardSoccerBeeCursor" x1="'+xs[xs.length-1]+'" x2="'+xs[xs.length-1]+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#061f44" stroke-dasharray="4 5" opacity=".65"/></svg>';
  return {html,xs,width:W,axis};
}
function selectPlayerSoccerBeePoint(index){
  const state=playerCardSoccerBeeState,rows=state?.history?.rows||[];
  if(!rows.length)return;
  const i=Math.max(0,Math.min(rows.length-1,Math.round(num(index)))),row=rows[i],metric=PLAYER_SB_METRICS.find(m=>m.key===state.metric);
  state.index=i;
  const slider=$('#playerCardSoccerBeeDate');if(slider){slider.value=i;slider.setAttribute('aria-valuetext',row.date+' · '+playerChartNumber(row.value)+' '+metric.unit);}
  const cursor=$('#playerCardSoccerBeeCursor'),x=state.plot?.xs[i];if(cursor&&Number.isFinite(x)){cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);}
  const previous=rows[i-1],delta=row.value!==null&&previous&&previous.value!==null?row.value-previous.value:null;
  $('#playerCardSoccerBeeInspect').innerHTML='<div class="pc-history-date">'+esc(row.date)+'<small>실제 측정일</small></div><div class="pc-sb-reading"><span>'+esc(metric.label)+'</span><b>'+playerChartNumber(row.value)+'</b><small>'+esc(metric.unit)+'</small><span>'+ (delta===null?(row.value===null?'측정값 없음':i===0?'첫 측정':'직전 측정값 없음'):playerCardHistoryDelta(delta)+' · 직전 측정 대비')+'</span></div>';
}
function drawPlayerSoccerBeeHistory(){
  const state=playerCardSoccerBeeState,plot=$('#playerCardSoccerBeePlot');if(!state||!plot)return;
  const metric=PLAYER_SB_METRICS.find(m=>m.key===state.metric)||PLAYER_SB_METRICS[0];
  state.history=playerSoccerBeeHistory(state.player,state.query,state.mode,metric.key);
  state.plot=playerSoccerBeeSvg(state.history,metric,plot.clientWidth);plot.innerHTML=state.plot.html;
  const rows=state.history.rows,valid=rows.filter(r=>r.value!==null),latest=valid[valid.length-1],delta=valid.length>1?latest.value-valid[0].value:null;
  $('#playerCardSoccerBeeNote').textContent=(state.history.start?state.history.start+' ~ ':'')+(state.history.end||'기준일 없음')+' · '+rows.length+'회 측정'+(valid.length===1?' · 측정 1회: 추세 비교는 2회부터 가능':'');
  $('#playerCardSoccerBeeSummary').innerHTML=[['최근 측정값',latest?playerChartNumber(latest.value)+' '+metric.unit:'—',latest?.date||'등록 기록 없음'],['첫 측정 대비',delta===null?'—':playerCardHistoryDelta(delta),valid.length>1?valid[0].date+' 대비':'비교할 측정값 없음'],['유효 측정',valid.length+'회',metric.label]].map(([label,value,note])=>'<div><span>'+esc(label)+'</span><b>'+esc(value)+'</b><small>'+esc(note)+'</small></div>').join('');
  const slider=$('#playerCardSoccerBeeDate');slider.min=0;slider.max=Math.max(0,rows.length-1);slider.disabled=rows.length<2;
  if(rows.length)selectPlayerSoccerBeePoint(state.index===null?rows.length-1:state.index);else $('#playerCardSoccerBeeInspect').innerHTML='';
  const svg=plot.querySelector('svg');if(svg)svg.onpointermove=e=>{
    const rect=svg.getBoundingClientRect();if(!rect.width||!state.plot.xs.length)return;
    const x=(e.clientX-rect.left)/rect.width*state.plot.width;let nearest=0;
    state.plot.xs.forEach((v,i)=>{if(Math.abs(v-x)<Math.abs(state.plot.xs[nearest]-x))nearest=i;});
    if(nearest!==state.index)selectPlayerSoccerBeePoint(nearest);
  };
}
function openPlayerSoccerBeeHistory(player,query){
  playerCardSoccerBeeState={player,query,mode:'ALL',metric:'maxSpeed',index:null,history:null,plot:null};
  const metric=$('#playerCardSoccerBeeMetric'),range=$('#playerCardSoccerBeeRange');
  metric.innerHTML=PLAYER_SB_METRICS.map(m=>'<option value="'+m.key+'">'+esc(m.label+' ('+m.unit+')')+'</option>').join('');metric.value='maxSpeed';range.value='ALL';
  metric.onchange=e=>{if(playerCardSoccerBeeState){playerCardSoccerBeeState.metric=e.target.value;playerCardSoccerBeeState.index=null;drawPlayerSoccerBeeHistory();}};
  range.onchange=e=>{if(playerCardSoccerBeeState){playerCardSoccerBeeState.mode=e.target.value;playerCardSoccerBeeState.index=null;drawPlayerSoccerBeeHistory();}};
  $('#playerCardSoccerBeeDate').oninput=e=>selectPlayerSoccerBeePoint(e.target.value);
  drawPlayerSoccerBeeHistory();
}

let playerCardHistoryState=null, playerCardHistoryResize=null;
function playerCardHistoryQuery(){
  const state=playerCardHistoryState;if(!state)return resolvePlayerCardQuery();
  if(state.mode==='QUERY')return state.query;
  const year=state.year,cfg=seasonCfg(year),half=abilityHalfInfo(year,state.half);
  const latest=[...(verifiedRecords().matches||[]).map(r=>normDate(r.date)),...(DB.soccerbee||[]).map(r=>normDate(r.date))].filter(Boolean).sort().pop()||normDate(state.query.asOf||state.query.end);
  // A historical player card must not graph records after its selected cutoff.
  const cutoff=normDate(state.query.asOf||state.query.end)||latest;
  const end=state.mode==='ALL'?cutoff:[state.mode==='YEAR'?cfg.h2e:half.end,cutoff].filter(Boolean).sort()[0];
  return {...state.query,year,half:state.half,asOf:end,end};
}
function syncPlayerHistoryControls(){
  const state=playerCardHistoryState;if(!state)return;
  $('#playerCardHistoryYear').disabled=state.mode==='ALL'||state.mode==='QUERY';
  $('#playerCardHistoryHalf').disabled=state.mode!=='HALF';
}
function playerCardHistoryRange(query,mode){
  const info=query||resolvePlayerCardQuery(), end=normDate(info.asOf||info.end), year=String(info.year||(end||'').slice(0,4));
  const half=abilityHalfInfo(year,info.half||abilityHalfForDate(year,end));
  let start=mode==='QUERY'?normDate(info.start):mode==='YEAR'?seasonCfg(year).h1s:mode==='ALL'?abilityCareerStartDate():half.start;
  start=normDate(start)||abilityCareerStartDate();
  if(start<abilityCareerStartDate())start=abilityCareerStartDate();
  return {start,end,mode};
}
function playerCardAbilityHistory(player,query,mode,cache){
  const range=playerCardHistoryRange(query,mode);range.start=[range.start,playerParticipationStart(player)].sort().pop();
  // A period boundary is not a record. Keep absence-relevant match days and
  // this player's SoccerBee measurements, bounded by the selected card date.
  const requestedEnd=range.end;
  range.end=[...(verifiedRecords().matches||[]).map(m=>normDate(m.date)),
    ...(DB.soccerbee||[]).filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(player)).map(r=>normDate(r.date))]
    .filter(d=>d&&requestedEnd&&d<=requestedEnd).sort().pop()||'';
  const {start,end}=range;
  if(!end||start>end)return Object.assign(range,{rows:[],eventCount:0});
  const matchDates=new Set((verifiedRecords().matches||[]).map(m=>normDate(m.date)).filter(d=>d&&d>=start&&d<=end));
  const sbDates=new Set((DB.soccerbee||[]).filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(player)).map(r=>normDate(r.date)).filter(d=>d&&d>=start&&d<=end));
  const dates=[...new Set([start,end,...matchDates,...sbDates])].sort(), memo=cache||new Map();
  const rows=dates.map(date=>{
    let values=memo.get(date);
    if(!values){
      const year=date.slice(0,4), r=playerAbilityRecordAtDate(player,year,abilityHalfForDate(year,date),date,true);
      values={currentOvr:r.currentOvr};PLAYER_CARD_HISTORY_METRICS.forEach(m=>values[m.key]=num(r[m.key]));memo.set(date,values);
    }
    const tags=[];
    if(date===start)tags.push('기간 시작');
    if(matchDates.has(date))tags.push('경기 종료');
    if(sbDates.has(date))tags.push('SoccerBee 측정');
    if(date===end)tags.push('최종 기록일');
    return {date,values,tag:tags.join(' · ')};
  });
  return Object.assign(range,{rows,eventCount:new Set([...matchDates,...sbDates]).size});
}
function playerCardHistoryAxis(rows,keys,scale){
  const values=rows.flatMap(r=>keys.map(k=>r.values[k]-(scale==='DELTA'?(rows[0]?.values[k]||0):0))).filter(Number.isFinite);
  if(scale==='FULL')return {min:Math.min(0,...values),max:Math.max(100,...values),step:20};
  return playerChartAutoAxis(values,scale!=='DELTA');
}

function playerCardHistoryDelta(value){
  const rounded=Number(num(value).toFixed(2));
  return rounded>0?'▲ +'+playerChartNumber(rounded):rounded<0?'▼ '+playerChartNumber(rounded):'변화 없음';
}

function playerCardHistoryLegend(history,enabled){
  const rows=history.rows,first=rows[0],last=rows[rows.length-1];
  return PLAYER_CARD_HISTORY_METRICS.map(m=>{
    const value=last?last.values[m.key]:null,delta=last?value-first.values[m.key]:0;
    return '<button type="button" class="player-card-history-series" style="--series-color:'+m.color+'" data-ability-series="'+m.key+'" aria-pressed="'+enabled.has(m.key)+'" aria-label="'+m.label+' 그래프 '+(enabled.has(m.key)?'숨기기':'표시')+'"><span class="pc-series-label">'+m.label+'</span><span class="pc-series-bottom"><b class="pc-series-value">'+playerChartNumber(value)+'</b><span class="pc-series-delta'+(delta>0?' up':delta<0?' down':'')+'">'+(value===null?'기록 없음':playerCardHistoryDelta(delta))+'</span></span></button>';
  }).join('');
}
function playerCardHistorySvg(history,enabled,scale,width){
  const rows=history.rows,metrics=PLAYER_CARD_HISTORY_METRICS.filter(m=>enabled.has(m.key));
  if(!rows.length)return {html:'<div class="player-card-history-empty">선택한 기간에 표시할 능력치 이력이 없습니다.</div>',xs:[],axis:{min:0,max:100},width:0};
  if(!metrics.length)return {html:'<div class="player-card-history-empty">위에서 표시할 능력치를 선택해 주세요.</div>',xs:[],axis:{min:0,max:100},width:0};
  const W=Math.max(240,Math.round(width||660)),H=340,L=64,R=20,T=36,B=54,pw=W-L-R,ph=H-T-B;
  const times=rows.map(r=>Date.parse(r.date+'T00:00:00Z')),t0=times[0],t1=times[times.length-1];
  const xs=times.map(t=>t1===t0?L+pw/2:L+(t-t0)/(t1-t0)*pw),axis=playerCardHistoryAxis(rows,metrics.map(m=>m.key),scale);
  const y=v=>T+(axis.max-v)/(axis.max-axis.min)*ph,chartValue=(r,key)=>r.values[key]-(scale==='DELTA'?rows[0].values[key]:0);
  let html='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-labelledby="pcHistorySvgTitle pcHistorySvgDesc"><title id="pcHistorySvgTitle">선수 능력치 기간별 변화</title><desc id="pcHistorySvgDesc">X축은 날짜, Y축은 '+(scale==='DELTA'?'기간 시작 대비 증감':'소수점 능력치 수치')+'입니다. '+esc(history.start)+'부터 '+esc(history.end)+'까지 '+metrics.map(m=>m.label).join(', ')+'를 표시합니다. 아래 날짜 선택으로 정확한 값을 확인할 수 있습니다.</desc><rect width="'+W+'" height="'+H+'" fill="#ffffff"/><g font-family="Arial,sans-serif" font-size="13" fill="#526a83">';
  for(const v of playerChartTicks(axis)){const yy=y(v);html+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" stroke="#dbe4ee" stroke-width="1"'+(v===axis.min?'':' stroke-dasharray="3 5"')+'/><text x="'+(L-12)+'" y="'+(yy+4)+'" text-anchor="end">'+playerChartNumber(v)+'</text>';}
  html+='<text x="'+L+'" y="18" fill="#061f44">'+(scale==='DELTA'?'CHANGE FROM START':'ABILITY SCORE')+'</text>';
  const indices=[0];
  for(let i=1;i<rows.length-1;i++)if(xs[i]-xs[indices[indices.length-1]]>=92&&xs[xs.length-1]-xs[i]>=92)indices.push(i);
  if(rows.length>1)indices.push(rows.length-1);
  indices.forEach(i=>{const date=rows[i].date,short=history.start.slice(0,4)===history.end.slice(0,4)?date.slice(5).replace('-','/'):date.slice(2).replaceAll('-','/');html+='<line x1="'+xs[i]+'" y1="'+(H-B)+'" x2="'+xs[i]+'" y2="'+(H-B+6)+'" stroke="#8da0b7"/><text x="'+xs[i]+'" y="'+(H-B+24)+'" text-anchor="'+(i===0&&rows.length>1?'start':i===rows.length-1&&rows.length>1?'end':'middle')+'">'+short+'</text>';});
  html+='<text x="'+(W-R)+'" y="'+(H-8)+'" text-anchor="end" fill="#061f44">DATE</text></g>';
  metrics.forEach(m=>{
    const path=rows.map((r,i)=>(i?'L':'M')+xs[i].toFixed(2)+' '+y(chartValue(r,m.key)).toFixed(2)).join(' ');
    html+='<g data-history-series="'+m.key+'"><path class="player-card-history-line" d="'+path+'" stroke="'+m.color+'" fill="none" stroke-width="2.08" stroke-linejoin="round"'+(m.dash?' stroke-dasharray="'+m.dash+'"':'')+'/>';
    rows.forEach((r,i)=>{html+='<circle class="player-card-history-dot" cx="'+xs[i].toFixed(2)+'" cy="'+y(chartValue(r,m.key)).toFixed(2)+'" r="'+(rows.length>65?2:3.2)+'" fill="'+m.color+'"><title>'+esc(r.date+' · '+m.label+' '+playerChartNumber(r.values[m.key])+(scale==='DELTA'?' · '+playerCardHistoryDelta(chartValue(r,m.key)):''))+'</title></circle>';});html+='</g>';
  });
  html+='<line id="playerCardHistoryCursor" x1="'+xs[xs.length-1]+'" x2="'+xs[xs.length-1]+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#061f44" stroke-width="1" stroke-dasharray="4 5" opacity=".7" pointer-events="none"/></svg>';
  return {html,xs,axis,width:W};
}
function selectPlayerCardHistoryPoint(index){
  const state=playerCardHistoryState;if(!state||!state.history||!state.history.rows.length)return;
  const rows=state.history.rows,i=Math.max(0,Math.min(rows.length-1,Math.round(num(index)))),row=rows[i],previous=rows[Math.max(0,i-1)];state.index=i;
  const slider=$('#playerCardHistoryDate');if(slider){slider.value=i;slider.setAttribute('aria-valuetext',row.date);}
  selectPlayerOvrPoint(i);
  const cursor=$('#playerCardHistoryCursor'),x=state.plot&&state.plot.xs[i];if(cursor&&Number.isFinite(x)){cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);}
  const box=$('#playerCardHistoryInspect');if(box)box.innerHTML='<div class="pc-history-date">'+esc(row.date)+'<small>'+esc(row.tag||'기준일 능력치')+'</small></div><div class="pc-history-values">'+PLAYER_CARD_HISTORY_METRICS.filter(m=>state.enabled.has(m.key)).map(m=>{
    const delta=row.values[m.key]-previous.values[m.key];return '<div class="pc-history-value" style="--series-color:'+m.color+'" title="직전 표시일 대비 '+esc(playerCardHistoryDelta(delta))+'"><span>'+m.label+'</span><b>'+playerChartNumber(row.values[m.key])+'</b><small class="pc-series-delta'+(delta>0?' up':delta<0?' down':'')+'">'+(delta?playerCardHistoryDelta(delta):'—')+'</small></div>';
  }).join('')+'</div>';
}
function selectPlayerOvrPoint(index){
  const rows=playerCardHistoryState?.history?.rows||[],row=rows[index];if(!row)return;
  const previous=rows[Math.max(0,index-1)],value=row.values.currentOvr,delta=value-previous.values.currentOvr;
  const inspect=$('#playerOvrInspect');
  if(inspect)inspect.innerHTML='<span>'+esc(row.date)+'</span><b>OVR '+value+'</b><small>직전 표시일 대비 '+(delta>0?'+':'')+delta+'</small>';
  const slider=$('#playerOvrDate');if(slider){slider.value=index;slider.setAttribute('aria-valuetext',row.date+' OVR '+value);}
  const dot=$('#playerOvrPlot [data-ovr-index="'+index+'"]'),cursor=$('#playerOvrCursor');
  if(dot&&cursor){cursor.setAttribute('x1',dot.getAttribute('cx'));cursor.setAttribute('x2',dot.getAttribute('cx'));}
}
function drawPlayerOvrHistory(history){
  const plot=$('#playerOvrPlot'),state=playerCardHistoryState;if(!plot||!state)return;
  // Shares date scope and cached date-specific CURRENT values with the existing history.
  for(const part of ['Range','Year','Half']){
    const target=$('#playerCardHistory'+part),control=$('#playerOvr'+part);
    if(!target||!control)continue;
    if(part==='Year')control.innerHTML=target.innerHTML;
    control.value=target.value;control.disabled=target.disabled;
    control.onchange=()=>{target.value=control.value;target.dispatchEvent(new Event('change'));};
  }
  const rows=history?.rows||[],slider=$('#playerOvrDate');
  slider.min=0;slider.max=Math.max(0,rows.length-1);slider.disabled=rows.length<2;slider.oninput=()=>selectPlayerCardHistoryPoint(Number(slider.value));
  $('#playerOvrLatest').textContent=rows.length?rows.at(-1).values.currentOvr:'—';
  if(!rows.length){plot.innerHTML='<div class="player-ovr-empty">'+(abilitySystemEnabled()?'선택 기간의 OVR 기록이 없습니다.':'선수 능력치 시스템이 꺼져 있습니다.')+'</div>';$('#playerOvrInspect').textContent='';$('#playerOvrNote').textContent='';return;}
  const vals=rows.map(r=>r.values.currentOvr),min=Math.max(0,Math.min(...vals)-2),max=Math.min(100,Math.max(...vals)+2),span=Math.max(1,max-min);
  const W=300,H=220,L=32,R=12,T=14,B=32,start=Date.parse(rows[0].date),end=Date.parse(rows.at(-1).date);
  const xs=rows.map(r=>end===start?(L+W-R)/2:L+(Date.parse(r.date)-start)/(end-start)*(W-L-R));
  const y=v=>T+(max-v)/span*(H-T-B);
  let svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="기간별 CURRENT OVR 변화"><title>'+esc(state.player+' CURRENT OVR · '+history.start+' ~ '+history.end)+'</title>';
  for(let i=0;i<=4;i++){const value=min+span*i/4,cy=y(value);svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+cy+'" y2="'+cy+'" class="ovr-grid"/><text x="'+(L-6)+'" y="'+(cy+3)+'" text-anchor="end">'+Number(value.toFixed(1))+'</text>';}
  svg+='<polyline class="ovr-line" points="'+rows.map((r,i)=>xs[i].toFixed(2)+','+y(r.values.currentOvr).toFixed(2)).join(' ')+'"/>';
  rows.forEach((r,i)=>svg+='<circle data-ovr-index="'+i+'" cx="'+xs[i]+'" cy="'+y(r.values.currentOvr)+'" r="3" class="ovr-dot"><title>'+esc(r.date)+' · OVR '+r.values.currentOvr+'</title></circle>');
  svg+='<line id="playerOvrCursor" x1="'+xs.at(-1)+'" x2="'+xs.at(-1)+'" y1="'+T+'" y2="'+(H-B)+'" class="ovr-cursor"/>';
  [...new Set([0,rows.length-1])].forEach(i=>svg+='<text x="'+xs[i]+'" y="'+(H-10)+'" text-anchor="'+(rows.length===1?'middle':i===0?'start':'end')+'">'+esc(rows[i].date)+'</text>');
  plot.innerHTML=svg+'</svg>';
  $('#playerOvrNote').textContent=history.start+' ~ '+history.end+' · 카드와 동일한 CURRENT OVR (BASE + FORM) · 최종 기록일까지 표시 · 아래 능력치 변화와 조회기간 연동';
  const chart=plot.querySelector('svg');
  chart.onpointermove=chart.onpointerdown=e=>{const rect=chart.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*W;let closest=0;xs.forEach((v,i)=>{if(Math.abs(v-x)<Math.abs(xs[closest]-x))closest=i;});selectPlayerCardHistoryPoint(closest);};
}
function drawPlayerCardHistory(){
  const state=playerCardHistoryState,plot=$('#playerCardHistoryPlot');if(!state||!plot)return;
  if(!abilitySystemEnabled()){
    plot.innerHTML='<div class="player-card-history-empty">선수 능력치 시스템이 꺼져 있습니다.</div>';
    $('#playerCardHistoryNote').textContent='능력치 시스템을 켜면 선택 기준일까지의 변화가 표시됩니다.';
    $('#playerCardHistoryLegend').innerHTML='';$('#playerCardHistoryInspect').innerHTML='';$('#playerCardHistoryDate').disabled=true;drawPlayerOvrHistory(null);return;
  }
  const history=playerCardAbilityHistory(state.player,playerCardHistoryQuery(),state.mode,state.cache);state.history=history;
  drawPlayerOvrHistory(history);
  const legend=$('#playerCardHistoryLegend');if(legend)legend.innerHTML=playerCardHistoryLegend(history,state.enabled);
  state.plot=playerCardHistorySvg(history,state.enabled,state.scale,plot.clientWidth);plot.innerHTML=state.plot.html;
  const note=$('#playerCardHistoryNote');if(note)note.textContent=history.start+' ~ '+history.end+' · '+history.eventCount+'개 경기·측정일'+(history.eventCount?'':' · 기간 내 새 기록 없음')+' · Y축 '+playerChartNumber(state.plot.axis.min)+'–'+playerChartNumber(state.plot.axis.max)+(state.scale==='DELTA'?' · 기간 시작 대비 증감':'');
  const slider=$('#playerCardHistoryDate');if(slider){slider.min=0;slider.max=Math.max(0,history.rows.length-1);slider.disabled=history.rows.length<2;}
  if(history.rows.length)selectPlayerCardHistoryPoint(state.index===null?history.rows.length-1:state.index);
  else if($('#playerCardHistoryInspect'))$('#playerCardHistoryInspect').innerHTML='';
  const svg=plot.querySelector('svg');
  if(svg)svg.onpointermove=e=>{
    const rect=svg.getBoundingClientRect();if(!rect.width||!state.plot.xs.length)return;
    const x=(e.clientX-rect.left)/rect.width*state.plot.width;
    let closest=0;state.plot.xs.forEach((v,i)=>{if(Math.abs(v-x)<Math.abs(state.plot.xs[closest]-x))closest=i;});if(closest!==state.index)selectPlayerCardHistoryPoint(closest);
  };
}
function openPlayerCardHistory(player,query){
  playerCardHistoryState={player,query,year:/^\d{4}$/.test(String(query.year))?String(query.year):normDate(query.asOf||query.end).slice(0,4),half:/^H[12]$/.test(query.half)?query.half:abilityHalfForDate(normDate(query.asOf||query.end).slice(0,4),query.asOf||query.end),mode:'HALF',scale:'AUTO',enabled:new Set(PLAYER_CARD_HISTORY_METRICS.map(m=>m.key)),cache:new Map(),index:null,history:null,plot:null};
  const range=$('#playerCardHistoryRange'),scale=$('#playerCardHistoryScale');if(range)range.value='HALF';if(scale)scale.value='AUTO';
  const years=[...new Set([...abilityYearList(),playerCardHistoryState.year])].filter(y=>/^\d{4}$/.test(y)).sort().reverse();
  $('#playerCardHistoryYear').innerHTML=years.map(y=>'<option value="'+y+'">'+y+' 시즌</option>').join('');$('#playerCardHistoryYear').value=playerCardHistoryState.year;$('#playerCardHistoryHalf').value=playerCardHistoryState.half;syncPlayerHistoryControls();
  drawPlayerCardHistory();
  openPlayerSoccerBeeHistory(player,query);renderPlayerSeasonGrowth();
  if(playerCardHistoryResize)playerCardHistoryResize.disconnect();
  if(typeof ResizeObserver!=='undefined'){
    const plots=[$('#playerCardHistoryPlot'),$('#playerCardSoccerBeePlot')].filter(Boolean),widths=new Map(plots.map(el=>[el,el.clientWidth]));
    playerCardHistoryResize=new ResizeObserver(entries=>{
      let changed=false;entries.forEach(({target,contentRect})=>{if(contentRect.width&&Math.abs(contentRect.width-(widths.get(target)||0))>1){widths.set(target,contentRect.width);changed=true;}});
      if(changed){drawPlayerCardHistory();drawPlayerSoccerBeeHistory();}
    });
    plots.forEach(el=>playerCardHistoryResize.observe(el));
  }
}
function bindPlayerCardHistory(){
  const range=$('#playerCardHistoryRange'),scale=$('#playerCardHistoryScale'),legend=$('#playerCardHistoryLegend'),all=$('#playerCardHistoryAll'),slider=$('#playerCardHistoryDate');
  if(range)range.onchange=e=>{if(playerCardHistoryState){playerCardHistoryState.mode=e.target.value;syncPlayerHistoryControls();playerCardHistoryState.index=null;drawPlayerCardHistory();if(playerCardSoccerBeeState?.mode==='MATCH'){playerCardSoccerBeeState.index=null;drawPlayerSoccerBeeHistory();}}};
  ['Year','Half'].forEach(field=>{const el=$('#playerCardHistory'+field);if(el)el.onchange=()=>{const state=playerCardHistoryState;if(!state)return;state[field.toLowerCase()]=el.value;state.index=null;drawPlayerCardHistory();if(playerCardSoccerBeeState){playerCardSoccerBeeState.index=null;drawPlayerSoccerBeeHistory();}};});
  if(scale)scale.onchange=e=>{if(playerCardHistoryState){playerCardHistoryState.scale=e.target.value;drawPlayerCardHistory();}};
  if(legend)legend.onclick=e=>{
    const button=e.target.closest('[data-ability-series]'),state=playerCardHistoryState;if(!button||!state)return;
    const key=button.dataset.abilitySeries;if(state.enabled.has(key))state.enabled.delete(key);else state.enabled.add(key);drawPlayerCardHistory();
    legend.querySelector('[data-ability-series="'+key+'"]')?.focus();
  };
  if(all)all.onclick=()=>{if(playerCardHistoryState){playerCardHistoryState.enabled=new Set(PLAYER_CARD_HISTORY_METRICS.map(m=>m.key));drawPlayerCardHistory();}};
  if(slider)slider.oninput=e=>selectPlayerCardHistoryPoint(Number(e.target.value));
}
bindPlayerCardHistory();

let playerCardHexFrame=null,playerCardHexShowTimer=null,playerCardHexDrawTimer=null;
let playerCardRevealFrame=null,playerCardHexObserver=null,playerCardVisibilityCleanup=null,playerCardRevealRun=0;
function clearPlayerCardAnimation(){
  playerCardRevealRun++;
  if(playerCardHexFrame!==null)cancelAnimationFrame(playerCardHexFrame);
  if(playerCardRevealFrame!==null)cancelAnimationFrame(playerCardRevealFrame);
  clearTimeout(playerCardHexShowTimer);clearTimeout(playerCardHexDrawTimer);
  playerCardHexFrame=null;playerCardRevealFrame=null;playerCardHexShowTimer=null;playerCardHexDrawTimer=null;
  playerCardHexObserver?.disconnect();playerCardHexObserver=null;
  playerCardVisibilityCleanup?.();playerCardVisibilityCleanup=null;
  document.getElementById('playerCardContainer')?.classList.remove('card-waiting','card-revealing');
}
function playerCardHexPoints(stats,progress){
  const angles=[-Math.PI/2,-Math.PI/6,Math.PI/6,Math.PI/2,5*Math.PI/6,-5*Math.PI/6];
  return stats.map((value,index)=>{
    const radius=(Math.max(0,Math.min(100,value||0))/100)*50*progress;
    const x=50+radius*Math.cos(angles[index]);
    const y=50+radius*Math.sin(angles[index]);
    return x.toFixed(2)+","+y.toFixed(2);
  }).join(" ");
}

function resetPlayerCardHex(){
  clearPlayerCardAnimation();
  const panel=document.getElementById('playerCardHexPanel'),shape=document.getElementById('playerCardHexShape');
  panel?.classList.remove('visible','values-active');
  if(shape){shape.classList.remove('drawing','complete');shape.setAttribute('points','50,50 50,50 50,50 50,50 50,50 50,50');shape.style.strokeDasharray='280';shape.style.strokeDashoffset='280';shape.style.opacity='0';}
  ['Pac','Sho','Pas','Dri','Def','Phy'].forEach(k=>{const el=document.getElementById('playerCardHex'+k);if(el)el.textContent='0';});
}
function drawPlayerCardHex(stats){
  const shape=document.getElementById('playerCardHexShape');if(!shape)return;
  const vals=stats.map(v=>Number.isFinite(v)?v:0),ids=['Pac','Sho','Pas','Dri','Def','Phy'],run=playerCardRevealRun;
  let elapsed=0,previous=null;
  shape.classList.remove('complete');shape.classList.add('drawing');shape.style.opacity='.25';shape.style.strokeDasharray='280';shape.style.strokeDashoffset='280';
  const frame=now=>{
    if(run!==playerCardRevealRun||!document.getElementById('playerCardMask').classList.contains('on'))return;
    // Resume visibly after a background pause instead of jumping to the final frame.
    if(document.hidden){previous=null;playerCardHexFrame=requestAnimationFrame(frame);return;}
    if(previous!==null)elapsed+=Math.max(0,Math.min(80,now-previous));previous=now;
    const linear=Math.min(1,elapsed/1480),p=1-Math.pow(1-linear,3);
    shape.setAttribute('points',playerCardHexPoints(vals,p));shape.style.strokeDashoffset=String(280*(1-p));shape.style.opacity=String(.25+.75*p);
    ids.forEach((k,i)=>{const el=document.getElementById('playerCardHex'+k);if(el)el.textContent=String(Math.round(vals[i]*p));});
    if(linear<1)playerCardHexFrame=requestAnimationFrame(frame);
    else{playerCardHexFrame=null;shape.setAttribute('points',playerCardHexPoints(vals,1));shape.style.strokeDashoffset='0';shape.style.opacity='1';shape.classList.remove('drawing');shape.classList.add('complete');ids.forEach((k,i)=>{const el=document.getElementById('playerCardHex'+k);if(el)el.textContent=String(vals[i]);});}
  };
  playerCardHexFrame=requestAnimationFrame(frame);
}
function playPlayerCardReveal(stats,revealSound){
  resetPlayerCardHex();
  const mask=document.getElementById('playerCardMask'),panel=document.getElementById('playerCardHexPanel'),container=document.getElementById('playerCardContainer'),dialog=mask.querySelector('.player-card-dialog');if(!panel||!container)return;
  const run=playerCardRevealRun,valid=()=>run===playerCardRevealRun&&mask.classList.contains('on');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,status=document.getElementById('playerCardMotionStatus');
  if(status){status.hidden=!reduce;status.textContent=reduce?'기기의 동작 줄이기 설정 적용':'';}
  if(reduce){
    panel.classList.add('visible','values-active');const shape=document.getElementById('playerCardHexShape');shape.setAttribute('points',playerCardHexPoints(stats,1));shape.style.opacity='1';shape.style.strokeDashoffset='0';shape.classList.add('complete');
    ['Pac','Sho','Pas','Dri','Def','Phy'].forEach((k,i)=>{const el=document.getElementById('playerCardHex'+k);if(el)el.textContent=String(stats[i]);});
    window.GGFCMusic?.playReveal(revealSound);return;
  }
  // Start the entrance after record/history layout has finished and a paint can occur.
  container.classList.add('card-waiting');
  playerCardRevealFrame=requestAnimationFrame(()=>{playerCardRevealFrame=requestAnimationFrame(()=>{
    playerCardRevealFrame=null;if(!valid())return;container.classList.remove('card-waiting');container.classList.add('card-revealing');
    window.GGFCMusic?.playReveal(revealSound);
    container.onanimationend=e=>{if(e.target===container&&valid())container.classList.remove('card-revealing');};
  });});
  let began=false;
  const begin=()=>{
    if(began||!valid()||document.hidden)return;began=true;
    playerCardHexObserver?.disconnect();playerCardHexObserver=null;playerCardVisibilityCleanup?.();playerCardVisibilityCleanup=null;
    panel.classList.add('visible');playerCardHexDrawTimer=setTimeout(()=>{playerCardHexDrawTimer=null;if(valid()){panel.classList.add('values-active');drawPlayerCardHex(stats);}},260);
  };
  const check=()=>{
    if(!valid()||document.hidden)return;const r=panel.getBoundingClientRect(),clip=dialog.getBoundingClientRect();
    const visible=Math.min(r.bottom,clip.bottom,innerHeight)-Math.max(r.top,clip.top,0);
    if(visible>=Math.min(70,r.height*.15)&&r.width>0)begin();
  };
  const fallback=typeof IntersectionObserver==='undefined';
  if(!fallback){playerCardHexObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting&&e.intersectionRatio>=.15))begin();},{threshold:[0,.15]});playerCardHexObserver.observe(panel);}
  else{dialog.addEventListener('scroll',check,{passive:true});mask.addEventListener('scroll',check,{passive:true});window.addEventListener('resize',check,{passive:true});}
  document.addEventListener('visibilitychange',check);
  playerCardVisibilityCleanup=()=>{document.removeEventListener('visibilitychange',check);if(fallback){dialog.removeEventListener('scroll',check);mask.removeEventListener('scroll',check);window.removeEventListener('resize',check);}};
  if(fallback)check();
}
function playerTeamTimeline(player,cutoff){
  const rows=squadRows().filter(r=>r.date<=cutoff),key=normalizePlayerMatchKey(player),out=[];
  [...new Set(rows.map(r=>isLeagueFamilyComp(r.comp)?'정규리그':r.comp))].sort().forEach(competition=>{
    const scoped=rows.filter(r=>(isLeagueFamilyComp(r.comp)?'정규리그':r.comp)===competition),dates=[...new Set(scoped.map(r=>r.date))].sort();let active=null;
    dates.forEach(date=>{
      const latest=new Map();scoped.filter(r=>r.date<=date).forEach(r=>{if(!latest.has(r.team)||latest.get(r.team).date<r.date)latest.set(r.team,r);});
      const memberships=[...latest.values()].filter(r=>(r.members||[]).some(m=>normalizePlayerMatchKey(m.player)===key)).sort((a,b)=>b.date.localeCompare(a.date));
      const teams=memberships.length?memberships.map(r=>r.team).sort():[];
      const team=teams.join(' · ');
      if(active&&active.team===team)return;
      if(active){active.end=previousDate(date);out.push(active);active=null;}
      if(team)active={comp:competition,team,teams,start:date,end:cutoff};
    });
    if(active)out.push(active);
  });
  return out.sort((a,b)=>b.start.localeCompare(a.start)||compareNamesKo(a.comp,b.comp));
}
function previousDate(date){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);}
function renderPlayerTeamHistory(player,cutoff){
  const box=$('#playerCardTeamHistory'),rows=playerTeamTimeline(player,cutoff);if(!box)return;
  box.innerHTML='<h4>TEAM HISTORY · 팀 이동 이력</h4><p class="note">'+esc(cutoff)+'까지 · 엑셀 팀스쿼드 적용일 기준 · 대회별 소속</p>'+(rows.length?'<ol class="player-team-timeline">'+rows.map(r=>'<li><div class="history-team-identities">'+(r.teams||[r.team]).map(t=>'<span class="history-team-identity"><span class="history-team-logo"><b>'+esc(teamDisplayName(t).slice(0,2))+'</b>'+(teamLogo(t)?'<img src="'+esc(teamLogo(t))+'" alt="'+esc(teamDisplayName(t))+' 로고">':'')+'</span><b>'+esc(teamDisplayName(t))+'</b></span>').join('')+'</div><span>'+esc(r.comp)+'</span><small>'+r.start+' ~ '+r.end+'</small></li>').join('')+'</ol>':'<p class="note">등록된 팀스쿼드 이력이 없습니다.</p>');
  box.querySelectorAll('.history-team-logo img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
}
function renderPlayerCurrentTeam(player,query={}){
  const context=squadQueryContext(query),current=playerSquadDisplayTeam(player,query),logo=teamLogo(current),box=$('#playerCardCurrentTeam');
  if(!box)return;
  box.innerHTML='<span>TEAM · 소속팀</span><div class="player-current-team-logo">'+(logo?'<img alt="'+esc(teamDisplayName(current))+' 로고" src="'+esc(logo)+'">':'<b>'+esc(current==='-'?'미등록':teamDisplayName(current))+'</b>')+'</div><strong>'+esc(teamDisplayName(current))+'</strong><small>'+context.date+' 기준</small>';
  box.querySelector('img')?.addEventListener('error',e=>{e.target.replaceWith(document.createTextNode(teamDisplayName(current)));},{once:true});
}
function playerSeasonGrowthRows(player,cutoff){
  const years=[...new Set([...(verifiedRecords().matches||[]).map(r=>normDate(r.date).slice(0,4)),...(DB.soccerbee||[]).filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(player)).map(r=>normDate(r.date).slice(0,4))])].filter(y=>/^\d{4}$/.test(y)).sort();
  const get=date=>playerAbilityRecordAtDate(player,date.slice(0,4),abilityHalfForDate(date.slice(0,4),date),date,true);
  return years.map(year=>{
    const c=seasonCfg(year),start=[c.h1s,abilityCareerStartDate(),playerParticipationStart(player)].filter(Boolean).sort().pop(),end=[c.h2e,cutoff].sort()[0];
    if(start>end)return null;
    const before=previousDate(start),a=get(before),b=get(end),values={};
    PLAYER_CARD_HISTORY_METRICS.forEach(m=>values[m.key]=num(b[m.key])-num(a[m.key]));
    return {year,start,end,before,values};
  }).filter(Boolean);
}
function renderPlayerSeasonGrowth(){
  const state=playerCardHistoryState,box=$('#playerCardSeasonGrowth');if(!state||!box)return;
  if(!abilitySystemEnabled()){box.innerHTML='<p class="note">능력치 시스템이 꺼져 있습니다.</p>';return;}
  const cutoff=normDate(state.query.asOf||state.query.end),rows=playerSeasonGrowthRows(state.player,cutoff);
  const max=Math.max(1,...rows.flatMap(r=>Object.values(r.values).map(Math.abs)));
  box.innerHTML='<h4>SEASON GROWTH · 시즌별 성장량</h4><p class="note">카드 기준일 '+esc(cutoff)+'까지 · 시즌 시작 직전 대비 순변화. 결석·파울의 완화된 BASE 감점과 SoccerBee 측정 변화를 포함합니다. FORM은 별도 CURRENT OVR 보정이므로 이 막대에 포함하지 않습니다. 막대는 모든 시즌·항목에 같은 척도를 적용합니다.</p>'+(rows.length?'<div class="season-growth-grid">'+rows.map(r=>'<section><header><b>'+r.year+'</b><small>'+r.start+' ~ '+r.end+'</small></header>'+PLAYER_CARD_HISTORY_METRICS.map(m=>'<div class="season-growth-row"><span>'+m.label+'</span><div class="season-growth-track"><i class="'+(r.values[m.key]<0?'negative':'positive')+'" style="width:'+Math.abs(r.values[m.key])/max*50+'%"></i></div><b>'+playerCardHistoryDelta(r.values[m.key])+'</b></div>').join('')+'</section>').join('')+'</div>':'<p class="note">비교할 시즌 기록이 없습니다.</p>');
}
// A same-URL mobile entry lets the phone/browser Back action dismiss only the card.
// Keep the menu hash intact so its normal history and swipe navigation remain usable.
const PLAYER_CARD_NAV_KEY='ggfcPlayerCard';
let playerCardNavigation=null,playerCardPendingBack=null,playerCardNavigationSerial=0;
let playerCardReturnFocus=null,playerCardBodyOverflow='';
function rememberPlayerCardNavigation(){
  if(!document.documentElement.classList.contains('ggfc-mobile')||playerCardNavigation||playerCardPendingBack)return;
  const token=Date.now()+'-'+(++playerCardNavigationSerial),state=history.state;
  history.pushState({...state,[PLAYER_CARD_NAV_KEY]:token},'',location.href);
  playerCardNavigation=token;
}
function releasePlayerCardNavigation(fromHistory){
  const token=playerCardNavigation;playerCardNavigation=null;
  if(fromHistory||!token||history.state?.[PLAYER_CARD_NAV_KEY]!==token)return;
  playerCardPendingBack=token;history.back();
}
window.addEventListener('popstate',e=>{
  const mask=document.getElementById('playerCardMask');
  if(playerCardPendingBack){
    playerCardPendingBack=null;
    // A programmatic menu change or a rapid close/open must survive history cleanup.
    if(location.hash!=='#'+activeView)history.replaceState(e.state,'','#'+activeView);
    if(mask?.classList.contains('on'))rememberPlayerCardNavigation();
  }else if(playerCardNavigation&&e.state?.[PLAYER_CARD_NAV_KEY]!==playerCardNavigation){
    closePlayerCard({fromHistory:true});
  }
  // Forward through a dismissed card does not leave a stale modal marker behind.
  if(!playerCardNavigation&&history.state?.[PLAYER_CARD_NAV_KEY]){
    const state={...history.state};delete state[PLAYER_CARD_NAV_KEY];history.replaceState(state,'');
  }
});
function openPlayerCard(player,query){
  const name=String(player||"").trim(); if(!name||isOwnGoalPlayer(name)) return;
  const cardInfo=resolvePlayerCardQuery(query);
  const roster=playerCardRoster(name,cardInfo)||{};
  const stat=playerCardCurrentStats(name,cardInfo);
  const team=playerSquadDisplayTeam(name,cardInfo);
  const uploaded=uploadedPlayerPhoto(name),cutout=normalizePlayerPhotoUrl(uploaded||roster.photoCutout);
  const photo=cutout||(roster.photo||"" );
  const tLogo=teamLogo(team);
  const pos=String(roster.pos||"").trim()||"PLAYER";
  const displayName=String(roster.engName||"").trim()||name;
  const year=cardInfo.year, playerCardCutoff=cardInfo.asOf;
  const abilityCalc=abilitySystemEnabled()?playerAbilityRecordAtDate(name,year,cardInfo.half,playerCardCutoff,true):null;
  const ovr=abilityCalc?abilityCalc.currentOvr:null;
  const abilities=abilityCalc?[abilityCalc.pac,abilityCalc.sho,abilityCalc.pas,abilityCalc.dri,abilityCalc.def,abilityCalc.phy].map(v=>Math.floor(v)):[null,null,null,null,null,null];
  const labels=["Pac","Sho","Pas","Dri","Def","Phy"];

  $("#playerCardName").textContent=displayName;
  $("#playerCardName").title=displayName;
  $("#playerCardOVR").textContent=ovr===null?"—":String(ovr);
  $("#playerCardPosition").textContent=pos;
  const abilityMeta=$("#playerCardAbilityMeta");
  if(abilityMeta){
    if(!abilityCalc) abilityMeta.innerHTML='';
    else abilityMeta.innerHTML=playerCardBaseFormHtml(abilityCalc)+'<div class="pc-progress"><span style="width:'+Math.round(abilityCalc.ovrProgress)+'%"></span></div><small>BASE '+abilityCalc.nextBaseOvr+'까지 '+Math.round(abilityCalc.ovrProgress)+'% · '+(abilityCalc.measured?(abilityCalc.partialMeasurement?'SOCCERBEE PARTIAL ':'SOCCERBEE MEASURED ')+esc(abilityCalc.sbDate):'SOCCERBEE 68P · PROVISIONAL')+'</small>';
  }
  if(abilityMeta&&abilityCalc){const slumpHtml=longFormCardHtml(abilityCalc);if(slumpHtml)abilityMeta.insertAdjacentHTML('beforeend','<details class="pc-slump-details"><summary>SLUMP 상세 보기</summary>'+slumpHtml+'</details>');}
  labels.forEach((k,i)=>{ const el=$("#playerCardStat"+k); if(el) el.textContent=abilities[i]===null?"—":String(abilities[i]); });
  renderPlayerCardPerformance(name,stat,playerCardCutoff,cardInfo);
  renderPlayerCardAchievements(name,playerCardCutoff);
  renderPlayerTeamHistory(name,playerCardCutoff);renderPlayerCurrentTeam(name,cardInfo);

  const photoWrap=$("#playerCardPhotoWrap");
  photoWrap.title='';photoWrap.dataset.photoState='empty';photoWrap.dataset.photoKind=uploaded?'uploaded':cutout?'cutout':'original';
  photoWrap.innerHTML='<div class="ggfc-player-card-photo-fallback">'+esc(playerInitials(name))+'</div>';
  if(normalizePlayerPhotoUrl(photo)){
    const img=document.createElement('img');img.className='ggfc-player-card-photo';
    img.alt=name+' 선수 사진';img.decoding='async';img.referrerPolicy='no-referrer';
    img.dataset.playerPhotoSource=photo;img.dataset.photoIndex='0';
    photoWrap.dataset.photoState='loading';
    img.addEventListener('load',()=>{if(!img.isConnected)return;photoWrap.dataset.photoState='loaded';updatePlayerCardPhotoStatus();});
    if(cutout&&normalizePlayerPhotoUrl(roster.photo)&&normalizePlayerPhotoUrl(roster.photo)!==cutout)img.dataset.playerPhotoFallback=roster.photo;
    img.addEventListener('error',()=>handlePlayerPhotoError(img));
    img.src=playerPhotoCandidates(photo)[0];
    photoWrap.appendChild(img);
  }
  updatePlayerCardPhotoStatus();

  const club=$("#playerCardClub");
  club.style.backgroundImage=tLogo?'url("'+tLogo+'")':'none';
  club.textContent=tLogo?'':(team?teamDisplayName(team):'GGFC');
  club.title=team?teamDisplayName(team):"";
  const card=club.closest(".ggfc-player-card");
  updatePlayerCardTeamRibbons(card);
  applyPlayerCardBranding(card,cardInfo.editionYear||year);

  const mask=$("#playerCardMask");
  if(!mask.classList.contains('on')){playerCardReturnFocus=document.activeElement;playerCardBodyOverflow=document.body.style.overflow;}
  rememberPlayerCardNavigation();
  mask.classList.remove("on");
  resetPlayerCardHex();
  void mask.offsetWidth;
  mask.classList.add("on"); mask.setAttribute("aria-hidden","false");
  document.body.style.overflow="hidden";
  mask.scrollTop=0;mask.querySelector('.player-card-dialog').scrollTop=0;
  openPlayerCardHistory(name,cardInfo);
  const revealSound=window.GGFCMusic?.prepareReveal();
  playPlayerCardReveal(abilities.map(v=>v===null?0:v),revealSound);
  setTimeout(()=>{if(mask.classList.contains('on'))mask.querySelector('.player-card-dialog').focus({preventScroll:true});},80);
}
function closePlayerCard(options={}){
  const mask=$("#playerCardMask"); if(!mask?.classList.contains('on')) return;
  releasePlayerCardNavigation(options.fromHistory===true);
  clearPlayerCardAnimation();window.GGFCMusic?.stopReveal();
  if(playerCardHistoryResize){playerCardHistoryResize.disconnect();playerCardHistoryResize=null;}
  playerCardHistoryState=null;playerCardSoccerBeeState=null;
  mask.classList.remove("on"); mask.setAttribute("aria-hidden","true");
  document.body.style.overflow=playerCardBodyOverflow;
  if(playerCardReturnFocus?.isConnected)playerCardReturnFocus.focus({preventScroll:true});
  playerCardReturnFocus=null;
}

function leagueSymbolHtml(code){
  const logo=leagueLogo(code);
  return '<div class="league-symbol'+(logo?' has-logo':'')+'">'+(logo?'<img src="'+logo+'" alt="">':esc(code))+'</div>';
}

function renderKPI(){
  const ms=matches(), ts=teamStats(), ps=playerStats();
  const goals = ms.reduce((s,m)=>s+m.hs+m.as,0);
  const top = ps.slice().sort((a,b)=>b.g-a.g)[0];
  const avgAtt = ms.length? Math.round(verifiedRecords().attendance.filter(a=>matchIds().has(a.id)).length/ms.length*10)/10 : 0;
  const items=[
    {l:"총 경기",v:ms.length,s:seasonLabel()+" · "+ts.length+"개 팀"},
    {l:"총 득점",v:goals,s:ms.length?"경기당 "+(Math.round(goals/ms.length*10)/10)+"골":"—"},
    {l:"등록 선수",v:ps.length,s:"경기당 평균 출석 "+avgAtt+"명"},
    {l:"득점왕",v:top?top.g:0,s:top?top.player:"—"}
  ];
  $("#kpis").innerHTML = items.map(i=>'<div class="card kpi"><div class="l">'+i.l+'</div><div class="v">'+i.v+'</div><div class="s">'+esc(i.s)+'</div></div>').join("");
  $("#dashSub").textContent = seasonLabel()+" · "+(comp==="ALL"?"전체 대회":comp)+" 기준 누계 요약";
}
function renderStanding(el, full){
  const ts=teamStats(), max=Math.max(1,...ts.map(t=>t.pts));
  const cols = full
    ? [{t:"#"},{t:"팀"},{t:"경기",n:1},{t:"승",n:1},{t:"무",n:1},{t:"패",n:1},{t:"득점",n:1},{t:"실점",n:1},{t:"득실",n:1},{t:"파울",n:1},{t:"승점",n:1},{t:"승률",n:1}]
    : [{t:"#"},{t:"팀"},{t:"경기",n:1},{t:"승·무·패",n:1},{t:"승점",n:1},{t:""}];
  const rows = ts.map((t,i)=>{
    const r=['<span class="rank'+(i<3?" top":"")+'">'+(i+1)+'</span>', teamChip(t.team)];
    if(full) r.push(t.p,t.w,t.d,t.l,t.gf,t.ga,(t.gf-t.ga>0?"+":"")+(t.gf-t.ga),t.f,"<b>"+t.pts+"</b>",pct(t.w,t.p)+"%");
    else r.push(t.p, t.w+"·"+t.d+"·"+t.l, "<b>"+t.pts+"</b>", '<div class="bar"><i style="width:'+(Math.max(0,t.pts)/max*100)+'%;background:'+teamColor(t.team)+'"></i></div>');
    return r;
  });
  el.innerHTML = tbl(cols, rows);
}
function seasonYears(){
  const s=new Set(); verifiedRecords().matches.forEach(m=>{ const y=String(m.date||"").slice(0,4); if(/^\d{4}$/.test(y)) s.add(y); });
  return [...s].sort().reverse();
}
function renderRecordSeasonSettings(){
  const btn=$("#seasonCfgBtn"), panel=$("#seasonPanel"), range=$("#recordSeasonRange");
  const y=recordYear||"";
  if(btn){
    btn.disabled=!y || !admin;
    btn.title=admin ? (y? y+"년 상·하반기 기간 설정":"시즌을 먼저 선택하세요") : "관리자 로그인 후 기간을 수정할 수 있습니다";
  }
  if(!y){
    if(range) range.textContent="시즌을 선택하면 상·하반기 설정 기간이 표시됩니다.";
    if(panel) panel.style.display="none";
    return;
  }
  const c=seasonCfg(y);
  if(range) range.textContent=y+"년 기준 · 상반기 "+c.h1s+" ~ "+c.h1e+" · 하반기 "+c.h2s+" ~ "+c.h2e+(admin?"":" · 기간 수정은 관리자 전용");
  if($("#h1s")) $("#h1s").value=c.h1s;
  if($("#h1e")) $("#h1e").value=c.h1e;
  if($("#h2s")) $("#h2s").value=c.h2s;
  if($("#h2e")) $("#h2e").value=c.h2e;
  if(!admin && panel) panel.style.display="none";
}

function matchGround(m){
  const direct=String(m.ground||m.field||m.venue||"").trim().toUpperCase();
  let x=direct.match(/(?:^|\s)([AB])(?:\s*구장)?$/i);
  if(x) return x[1].toUpperCase();
  const no=String(m.no||"").trim().toUpperCase().replace(/\s+/g,"");
  x=no.match(/([AB])$/);
  return x?x[1]:"";
}
function teamScorers(m, team, multiline=false){
  const totals={};
  verifiedRecords().goals.filter(g=>g.id===m.id).forEach(g=>{
    let gt=String(g.team||"").trim();
    if(!gt && g.player){
      const a=verifiedRecords().attendance.find(x=>x.id===m.id && x.player===g.player);
      gt=a?String(a.team||"").trim():"";
    }
    if(gt!==team || !g.player || num(g.g)<=0) return;
    const name=g.player;
    totals[name]=(totals[name]||0)+num(g.g);
  });
  const rows=Object.entries(totals)
    .sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]))
    .map(([name,g])=>esc(name)+" "+g+"골");
  /* 경기일별 상세 기록과 경기달력은 multiline=true로 득점자를 한 명씩 세로로 표시한다. */
  return rows.join(multiline?"<br>":", ");
}
function fixtureLogoHtml(team){
  const logo=teamLogo(team);
  return logo?'<img class="fixture-team-logo" src="'+logo+'" alt="'+esc(teamDisplayName(team))+' 로고">':'<span class="fixture-logo-fallback" aria-hidden="true">'+teamInitials(team)+'</span>';
}
function fixtureMomHtml(m){
  // 경기 ID가 같은 실제 MOM 기록만 표시한다. 중복 행은 이름을 한 번만 보여 준다.
  const matchId=String(m.id??'').trim();
  const names=[...new Set((verifiedRecords().moms||[])
    .filter(r=>matchId && String(r.id??'').trim()===matchId && num(r.mom)>0)
    .map(r=>String(r.player||'').trim())
    .filter(name=>name && !isOwnGoalPlayer(name)))];
  return '<div class="fixture-mom'+(names.length?'':' empty-mom')+'"><span class="fixture-mom-label">MOM</span>'+
    (names.length?names.map(name=>'<span class="fixture-mom-name">'+esc(name)+'</span>').join(''):'<span class="fixture-mom-name">미등록</span>')+'</div>';
}
function fixtureScoreRow(m,variant,showHighlights=true){
  const homeResult=matchResult(m,m.home),awayResult=homeResult==='W'?'L':homeResult==='L'?'W':homeResult;
  const teamCopy=(team,side,result)=>{
    const scorers=showHighlights?teamScorers(m,team,true):'';
    return '<div class="fixture-team-copy '+side+'" data-match-result="'+(result||'')+'"><div class="fixture-team-name">'+esc(teamDisplayName(team))+'</div>'+
      (showHighlights?'<div class="fixture-team-scorers'+(scorers?'':' none')+'">'+(scorers||'득점자 없음')+'</div>':'')+'</div>';
  };
  return '<div class="fixture-score-row '+variant+'">'+teamCopy(m.home,'home',homeResult)+
    '<div class="fixture-logo-wrap">'+fixtureLogoHtml(m.home)+'</div>'+
    '<div class="fixture-score-center"><div class="fixture-score-value">'+num(m.hs)+' <span>-</span> '+num(m.as)+'</div>'+(showHighlights?fixtureMomHtml(m):'')+'</div>'+
    '<div class="fixture-logo-wrap">'+fixtureLogoHtml(m.away)+'</div>'+teamCopy(m.away,'away',awayResult)+'</div>';
}
function groundMatchCard(m){
  const meta=[];
  if(m.round) meta.push(esc(m.round));
  if(m.no) meta.push(esc(m.no));
  const fouls=matchTeamFouls(m);
  if(fouls.home+fouls.away>0) meta.push("파울 "+fouls.home+":"+fouls.away);
  if(forfeitText(m)) meta.push(esc(forfeitText(m)));
  return '<div class="ground-match fixture-match-card match-detail-card"'+matchDetailAttrs(m)+'>'+
    '<div class="ground-match-meta">'+(meta.length?meta.map(x=>'<span>'+x+'</span>').join('<span>·</span>'):'<span>&nbsp;</span>')+'</div>'+
    fixtureScoreRow(m,'ground-fixture',false)+
    '</div>';
}
function groundPanel(code, list){
  const title=code+"구장";
  if(!list.length) return '<div class="ground-panel"><div class="ground-title">'+title+'</div><div class="ground-empty">해당 구장에 등록된 경기가 없습니다.</div></div>';
  const groups=[];
  list.forEach(m=>{
    const name=matchCompetition(m);
    let g=groups.find(x=>x.name===name);
    if(!g){ g={name,items:[]}; groups.push(g); }
    g.items.push(m);
  });
  return '<div class="ground-panel"><div class="ground-title">'+title+'</div><div class="ground-content">'+
    groups.map(g=>'<div class="comp-group"><div class="comp-title">'+esc(g.name)+'</div>'+g.items.map(groundMatchCard).join("")+'</div>').join("")+
    '</div></div>';
}

function dashboardMatchDates(){
  return [...new Set(recordBaseMatches().map(m=>normDate(m.date)).filter(Boolean))].sort().reverse();
}
function ensureDashboardDate(){
  if(!dashDate||!dashboardMatchDates().includes(dashDate)){
    const days=dashboardMatchDates();
    dashDate=days[0]||"";
  }
  return dashDate;
}
function renderDashboardDateControls(){
  const days=dashboardMatchDates();
  ensureDashboardDate();
  const options='<option value="">경기일 선택</option>'+days.map(d=>
    '<option value="'+esc(d)+'"'+(d===dashDate?' selected':'')+'>'+esc(d)+'</option>'
  ).join("");
  if($("#dashTopDateSel")) $("#dashTopDateSel").innerHTML=options;
  if($("#dashTopDate")) $("#dashTopDate").value=dashDate||"";
}
function setDashboardDate(date){
  dashDate=normDate(date);
  if(dashDate){
    selDay=dashDate;
    recordMode="DAY";
    recordDate=dashDate;
    recordYear=dashDate.slice(0,4);
  }
  renderDashboardDateControls();
  renderLeagueSummary();
  renderRecentMatches();
}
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
function tournamentCompName(v){
  const n=compCompact(v);
  if(n.includes("챔피언스리그") || n.includes("챔스") || n.includes("championsleague")) return "챔피언스리그";
  if(n.includes("커뮤니티실드") || n.includes("communityshield")) return "커뮤니티실드";
  if(n.includes("fa컵") || n.includes("facup")) return "FA컵";
  return "";
}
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
function selectedHalfContext(date){
  const d=normDate(date||"");
  return {date:d,year:d.slice(0,4),half:dateHalfKey(d)};
}
function sameSelectedHalf(m,ctx){
  const d=normDate(m.date);
  if(!d || d.slice(0,4)!==ctx.year) return false;
  if(!ctx.half) return true;
  return matchHalfKey(m)===ctx.half;
}
function leagueMatchesOnDate(date){
  const ctx=selectedHalfContext(date);
  if(!ctx.date || !/^\d{4}$/.test(ctx.year)) return [];
  const seen=new Set();
  return verifiedRecords().matches.filter(m=>{
    const d=normDate(m.date);
    if(d!==ctx.date || !sameSelectedHalf(m,ctx) || !(isRegularComp(m.comp) || isInterleagueComp(m.comp))) return false;
    /* 같은 경기가 중복 적재되어도 팀 경기 수에 한 번만 반영한다. */
    const pair=[String(m.home||"").trim(),String(m.away||"").trim()].sort().join("~");
    const key=[d,compCompact(m.comp),String(m.round||"").trim(),String(m.no||"").trim(),pair].join("|");
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function leagueMembership(date){
  const target=normDate(date||''),out={};if(!target)return out;
  squadSnapshot({date:target,comp:'정규리그'}).forEach(r=>{const group=normalizeLeagueGroup(r.group);if(group)out[r.team]=group;});
  verifiedRecords().matches.filter(m=>normDate(m.date)===target&&isLeagueFamilyComp(m.comp)).forEach(m=>{
    [m.home,m.away].filter(Boolean).forEach(team=>{
      const group=matchTeamGroup(m,team);
      if(group)out[team]=group;
      else if(!out[team]&&!squadAtMatch(m,team)&&!leagueCompetitionGroup(m.comp)&&!isInterleagueComp(m.comp)){
        const legacy=matchGround(m);if(legacy)out[team]=legacy;
      }
    });
  });
  return out;
}
const LEAGUE_TEAM_DISPLAY_PRIORITY = ["A특공대","풀파워","어우씨","D져스","이지스","F킬러"];
function leagueTeamDisplayOrder(name){
  const i=LEAGUE_TEAM_DISPLAY_PRIORITY.indexOf(String(name||"").trim());
  return i<0 ? 999 : i;
}
function groundTeamStats(code,date){
  const stats={}, member=leagueMembership(date), league=leagueMatchesOnDate(date);
  const get=team=>stats[team]||(stats[team]={team,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0});
  Object.keys(member).filter(t=>member[t]===code).forEach(get);
  league.forEach(m=>{
    if(!m.home || !m.away) return;
    const hs=num(m.hs), as=num(m.as);
    const H=member[m.home]===code?get(m.home):null;
    const A=member[m.away]===code?get(m.away):null;
    const hr=matchResult(m,m.home), ar=matchResult(m,m.away);
    if(H){ H.p++; H.gf+=hs; H.ga+=as; if(hr==="W"){H.w++;H.pts+=3;} else if(hr==="D"){H.d++;H.pts++;} else H.l++; }
    if(A){ A.p++; A.gf+=as; A.ga+=hs; if(ar==="W"){A.w++;A.pts+=3;} else if(ar==="D"){A.d++;A.pts++;} else A.l++; }
  });
  /* 경기결과 카드의 팀 배치는 리그별 성적순이 아니라 지정된 고정 우선순위로 표시한다. */
  return Object.values(stats).sort((a,b)=>
    leagueTeamDisplayOrder(a.team)-leagueTeamDisplayOrder(b.team) || a.team.localeCompare(b.team)
  );
}
function teamInitials(name){
  const chars=Array.from(String(name||"").replace(/\s+/g,""));
  return esc(chars.slice(0,2).join("")||"팀");
}
function leagueTeamCard(t,outcomes){
  const logo=teamLogo(t.team),labels={W:'승',D:'무',L:'패'};
  const sequence=outcomes.length?'<div class="league-team-form" data-export-ignore role="img" aria-label="경기 순서별 결과 '+outcomes.map(r=>labels[r]).join(' · ')+'">'+
    outcomes.map(r=>'<b data-result="'+r+'">'+labels[r]+'</b>').join('<span aria-hidden="true">-</span>')+'</div>':'';
  return '<div class="league-team-card">'+
    '<div class="league-crest'+(logo?' has-logo':'')+'" style="background:'+teamColor(t.team)+'">'+(logo?'<img src="'+logo+'" alt="">':teamInitials(t.team))+'</div>'+ 
    '<div class="league-team-name" title="'+esc(teamDisplayName(t.team))+'">'+esc(teamDisplayName(t.team))+'</div>'+
    '<div class="league-team-rule"></div>'+sequence+
    '<div class="league-team-wdl">'+t.w+'승 '+t.d+'무 '+t.l+'패</div>'+
    '<div class="league-team-goals">'+t.gf+'득 '+t.ga+'실</div>'+
  '</div>';
}
function overviewFixtureSequence(m){
  const round=String(m.round??'').normalize('NFKC').trim(),number=String(m.no??'').normalize('NFKC').trim();
  // Current records store the fixture order in 라운드 and the field code in 경기번호.
  const order=round.match(/^(\d+)\s*경기$/)?.[1]||number.match(/^(\d+)(?:\s*경기|\s*-?\s*[AB])?$/i)?.[1];
  return Number(order)||Number.MAX_SAFE_INTEGER;
}
function leagueZone(code,date){
  const list=groundTeamStats(code,date),leagueName=leagueGroupLabel(code);
  const matches=leagueMatchesOnDate(date).sort((a,b)=>overviewFixtureSequence(a)-overviewFixtureSequence(b));
  return '<div class="league-zone '+code.toLowerCase()+'">'+
    '<div class="league-zone-head">'+leagueSymbolHtml(code)+'<div><div class="league-zone-title">'+leagueName+'</div></div></div>'+
    (list.length?'<div class="league-team-grid">'+list.map(t=>{
      const outcomes=matches.filter(m=>m.home===t.team||m.away===t.team).map(m=>matchResult(m,t.team));
      return leagueTeamCard(t,outcomes);
    }).join("")+'</div>':'<div class="league-zone-empty">'+esc(date||"선택 날짜")+'의 '+leagueName+'(그룹 '+code+') 팀 기록이 없습니다.</div>')+
  '</div>';
}
function roundOrder(label){
  const n=compCompact(label);
  if(n.includes("예선")||n.includes("조별")) return 5;
  if(n.includes("64강")) return 10;
  if(n.includes("32강")) return 20;
  if(n.includes("16강")) return 30;
  if(n.includes("8강")||n.includes("준준결승")||n.includes("quarter")) return 40;
  if(n.includes("4강")||n.includes("준결승")||n.includes("semi")) return 50;
  if(n.includes("3·4")||n.includes("34위")||n.includes("3위")) return 55;
  if(n.includes("결승")||n==="final") return 60;
  const r=n.match(/(?:round|r)(\d+)/);
  if(r) return 100+parseInt(r[1],10);
  return 500;
}
function tournamentMatches(name,date){
  const target=normDate(date||""), year=target.slice(0,4);
  return verifiedRecords().matches.filter(m=>{
    const d=normDate(m.date);
    return d && d<=target && d.slice(0,4)===year && tournamentCompName(m.comp)===name;
  }).sort((a,b)=>normDate(a.date).localeCompare(normDate(b.date)) || String(a.no||"").localeCompare(String(b.no||""),undefined,{numeric:true}));
}
function tournamentRoundGroups(name,date){
  const ms=tournamentMatches(name,date), groups=[];
  ms.forEach(m=>{
    const label=String(m.round||"").trim() || normDate(m.date) || "경기";
    let g=groups.find(x=>x.label===label);
    if(!g){ g={label,order:roundOrder(label),date:normDate(m.date),items:[]}; groups.push(g); }
    g.items.push(m);
  });
  groups.sort((a,b)=>a.order-b.order || a.date.localeCompare(b.date) || a.label.localeCompare(b.label,undefined,{numeric:true}));
  return groups;
}
function tournamentMatchCard(m){
  const hs=num(m.hs), as=num(m.as), hr=matchResult(m,m.home), homeWin=hr==="W", awayWin=hr==="L";
  return '<div class="tournament-match">'+
    '<div class="tournament-match-date">'+esc(normDate(m.date))+(m.no?' · '+esc(m.no):'')+'</div>'+
    '<div class="tournament-team-row '+(homeWin?'winner':awayWin?'loser':'')+'"><div class="tournament-team-name">'+esc(m.home||'미정')+'</div><div class="tournament-team-score">'+hs+'</div></div>'+
    '<div class="tournament-team-row '+(awayWin?'winner':homeWin?'loser':'')+'"><div class="tournament-team-name">'+esc(m.away||'미정')+'</div><div class="tournament-team-score">'+as+'</div></div>'+
    '<div class="tournament-match-info">'+(hs===as?'무승부 · 승부차기/연장 결과는 비고 또는 라운드에 기록':'승자 '+esc(homeWin?m.home:m.away))+'</div>'+
  '</div>';
}
function tournamentBoard(name,date){
  const groups=tournamentRoundGroups(name,date), ms=tournamentMatches(name,date);
  if(!groups.length) return '<div class="tournament-board"><div class="tournament-head"><div class="tournament-name">'+esc(name)+'</div></div><div class="tournament-empty">선택일까지 등록된 토너먼트 경기가 없습니다.</div></div>';
  const last=ms[ms.length-1], winners=new Set(ms.filter(m=>num(m.hs)!==num(m.as)).map(m=>num(m.hs)>num(m.as)?m.home:m.away));
  return '<div class="tournament-board">'+
    '<div class="tournament-head"><div class="tournament-name">'+esc(name)+' 토너먼트</div><div class="tournament-meta">'+groups.length+'개 라운드 · '+ms.length+'경기 · '+esc(normDate(last.date))+'까지</div></div>'+
    '<div class="tournament-rounds">'+groups.map(g=>'<div class="tournament-round"><div class="tournament-round-title">'+esc(g.label)+'</div><div class="tournament-round-body">'+g.items.map(tournamentMatchCard).join('')+'</div></div>').join('')+'</div>'+
  '</div>';
}
function selectedTournamentNames(date){
  const target=normDate(date||"");
  const day=verifiedRecords().matches.filter(m=>normDate(m.date)===target).map(m=>tournamentCompName(m.comp)).filter(Boolean);
  const filtered=tournamentCompName(comp);
  if(filtered) return [filtered];
  return [...new Set(day)];
}
/* V3.25.52: shared presentation metadata for Overview and its export header. */
function dashboardResultHeaderInfo(date){
  const day=normDate(date||''),year=day.slice(0,4)||String(new Date().getFullYear());
  const list=uniqueRecordMatches(recordBaseMatches().filter(m=>normDate(m.date)===day));
  const key=day?selectedHalfContext(day).half:'';
  const halfName=key==='H1'?'상반기':key==='H2'?'하반기':list.length?'반기 확인 필요':'';
  const rounds=[...new Set(list.map(recordMatchRoundNumber).filter(n=>n>0))].sort((a,b)=>a-b);
  const round=rounds.length?'ROUND '+rounds[0]+(rounds.length>1?'–'+rounds[rounds.length-1]:''):'라운드 미등록';
  const weekday=day?['일','월','화','수','목','금','토'][new Date(day+'T12:00:00').getDay()]:'';
  const dateText=day?day.replace(/-0?/g,'.')+' ('+weekday+')':'경기일 미선택';
  return {date:day,year,half:halfName,round,dateText,brand:displaySettings().brandTitle||'GGFC'};
}
function renderDashboardResultHeader(date){
  const root=document.getElementById('dashResultHeader');if(!root)return;
  const info=dashboardResultHeaderInfo(date),secondary=headerLogo('secondary');
  const logos=secondary?'<img class="dashboard-result-secondary-logo" src="'+esc(secondary)+'" alt="추가 헤더 로고">':'';
  root.innerHTML=(logos?'<div class="dashboard-result-logos">'+logos+'</div>':'')+'<div class="dashboard-result-header-copy"><div class="dashboard-result-league">'+esc(info.year)+' '+esc(info.brand)+'</div><div class="dashboard-result-title-row"><h3 class="sec-t" id="dashLeagueSummaryTitle">'+esc(info.half?info.half+' 경기결과':'경기결과')+'</h3>'+(info.date?'<span class="dashboard-result-round">'+esc(info.round)+'</span>':'')+'</div><div class="dashboard-result-date" id="dashLeagueSummaryDate">'+esc(info.dateText)+'</div></div>';
  root.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;},{once:true}));
  decorateMenuHeader(root,'dash');
}
function renderLeagueSummary(){
  ensureDashboardDate();
  const box=$("#dashLeagueSummary");
  renderDashboardResultHeader(dashDate);
  if(!dashDate){
    box.innerHTML='<div class="empty">등록된 경기가 없습니다.</div>'; return;
  }
  const ctx=selectedHalfContext(dashDate), halfName=ctx.half==="H1"?"상반기":ctx.half==="H2"?"하반기":"선택 기간";
  box.innerHTML=(admin?'<div class="league-rule-note" data-dashboard-admin data-export-ignore><b>'+halfName+' 당일 집계:</b> 슈퍼리그/챌린지리그 팀 구성은 선택한 날짜에 유효한 <b>팀스쿼드 반기·그룹</b>을 기준으로 합니다. 슈퍼리그·챌린지리그·인터리그(기존 정규리그 포함) 결과를 합산하며, 날짜별 그룹 변경은 조회 날짜 변경 시 자동 반영됩니다. 토너먼트 대회는 상단 현황에 반영하지 않습니다.</div>':'')+
    '<div class="league-overview">'+leagueZone("A",dashDate)+leagueZone("B",dashDate)+'</div>';
}

function recordBaseMatches(){
  return verifiedRecords().matches.filter(m=>comp==="ALL" || matchCompetition(m)===comp);
}
function uniqueRecordMatches(list){
 const data=verifiedRecords(),byId=new Map(data.matches.map(m=>[String(m.id),m])),seen=new Set();
 return (list||[]).flatMap(m=>{const id=data.aliases.get(String(m.id));if(!id||seen.has(id))return [];seen.add(id);return [byId.get(id)];});
}
function recordDates(){
  return [...new Set(recordBaseMatches().map(m=>normDate(m.date)).filter(Boolean))].sort().reverse();
}
function recordYears(){
  return [...new Set(recordDates().map(d=>d.slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse();
}
function recordDatesForYear(year){
  return recordDates().filter(d=>!year || d.slice(0,4)===year).sort();
}
function setRecordYearDefaults(year){
  const dates=recordDatesForYear(year);
  if(dates.length){
    recordDate=dates[dates.length-1];
    recordStart=dates[0];
    recordEnd=dates[dates.length-1];
  }else{
    recordDate="";
    recordStart=year?year+"-01-01":"";
    recordEnd=year?year+"-12-31":"";
  }
}
function ensureRecordState(){
  const dates=recordDates(), latest=dates[0]||"", years=recordYears();
  if(!recordYear || !years.includes(recordYear)) recordYear=years[0]||(latest?latest.slice(0,4):"");
  const seasonDates=recordDatesForYear(recordYear);
  if(!recordDate || !seasonDates.includes(recordDate)) recordDate=(dashDate&&seasonDates.includes(dashDate))?dashDate:(seasonDates[seasonDates.length-1]||latest);
  if(!recordStart || !seasonDates.includes(recordStart)) recordStart=seasonDates[0]||(recordYear?recordYear+"-01-01":latest);
  if(!recordEnd || !seasonDates.includes(recordEnd)) recordEnd=seasonDates[seasonDates.length-1]||(recordYear?recordYear+"-12-31":latest);
}
function recordHalfSegmentList(year, halfMode){
  if(halfMode!=="H1" && halfMode!=="H2") return [];
  const c=seasonCfg(year);
  return (c.repSegments && Array.isArray(c.repSegments[halfMode])) ? c.repSegments[halfMode] : [];
}
function ensureRecordSegment(){
  if(recordMode!=="H1" && recordMode!=="H2"){ recordSegment="ALL"; return; }
  const list=recordHalfSegmentList(recordYear,recordMode);
  if(recordSegment!=="ALL"){
    const idx=parseInt(recordSegment,10)-1;
    if(!Number.isInteger(idx) || idx<0 || idx>=list.length) recordSegment="ALL";
  }
}
function recordSegmentOptionsHtml(year,halfMode){
  const list=recordHalfSegmentList(year,halfMode);
  const halfName=halfMode==="H1"?"상반기":"하반기";
  let html='<option value="ALL"'+(recordSegment==="ALL"?' selected':'')+'>'+halfName+' 전체</option>';
  html+=list.map((seg,i)=>{
    const mode=String(seg.mode||"REP").toUpperCase()==="IND"?"개별승점":"대표승점";
    const done=seg.complete===true?" · 완료":"";
    const text=(i+1)+'구간 · '+(seg.s||'-')+' ~ '+(seg.e||'-')+' · '+mode+done;
    return '<option value="'+(i+1)+'"'+(String(recordSegment)===String(i+1)?' selected':'')+'>'+esc(text)+'</option>';
  }).join("");
  return html;
}
function recordQueryInfo(){
  ensureRecordState();
  ensureRecordSegment();
  const dates=recordDates(), latest=dates[0]||"";
  let start="", end="", label="", basis="";
  if(recordMode==="LATEST"){
    start=end=latest; label=latest?"최근 경기일 "+latest:"최근 경기일"; basis="가장 최근에 등록된 경기일";
  }else if(recordMode==="DAY"){
    start=end=normDate(recordDate||dashDate||latest); label=start?start+" 단일 경기일":"단일 경기일"; basis="선택한 한 경기일";
  }else if(recordMode==="SEASON" || recordMode==="YEAR"){
    const c=seasonCfg(recordYear);
    start=c.h1s||recordYear+"-01-01"; end=c.h2e||recordYear+"-12-31";
    label=recordYear+" 시즌 전체"; basis="설정된 시즌 전체 "+start+" ~ "+end;
  }else if(recordMode==="H1" || recordMode==="H2"){
    const c=seasonCfg(recordYear);
    const halfName=recordMode==="H1"?"상반기":"하반기";
    const segs=recordHalfSegmentList(recordYear,recordMode);
    const segIdx=recordSegment!=="ALL" ? parseInt(recordSegment,10)-1 : -1;
    const seg=(segIdx>=0 && segIdx<segs.length)?segs[segIdx]:null;
    if(seg && seg.s && seg.e){
      start=normDate(seg.s); end=normDate(seg.e);
      label=recordYear+" 시즌 "+halfName+" "+(segIdx+1)+"구간";
      basis=halfName+" "+(segIdx+1)+"구간 "+start+" ~ "+end;
    }else{
      start=recordMode==="H1"?c.h1s:c.h2s; end=recordMode==="H1"?c.h1e:c.h2e;
      label=recordYear+" 시즌 "+halfName;
      basis=halfName+" 전체 "+start+" ~ "+end;
    }
  }else{
    start=normDate(recordStart); end=normDate(recordEnd);
    if(start&&end&&start>end){ const tmp=start; start=end; end=tmp; }
    label=(start||"시작 경기일")+" ~ "+(end||"종료 경기일"); basis="선택한 실제 경기일 구간";
  }
  const list=uniqueRecordMatches(recordBaseMatches().filter(m=>{
    const d=normDate(m.date);
    if(recordMode==='H1'||recordMode==='H2'){if(d.slice(0,4)!==String(recordYear)||matchHalfKey(m)!==recordMode)return false;if(recordSegment==='ALL')return true;}
    return d && (!start||d>=start) && (!end||d<=end);
  })).sort((a,b)=>normDate(b.date).localeCompare(normDate(a.date)) || String(a.no||"").localeCompare(String(b.no||""),undefined,{numeric:true}));
  if((recordMode==='H1'||recordMode==='H2')&&recordSegment==='ALL'&&list.length){start=[start,...list.map(m=>normDate(m.date))].filter(Boolean).sort()[0];end=[end,...list.map(m=>normDate(m.date))].filter(Boolean).sort().pop();}
  const resolvedMode=recordMode==="YEAR"?"SEASON":recordMode;
  const resolvedYear=String(recordYear||(end||start||latest||"").slice(0,4));
  return {start,end,label,basis,list,mode:resolvedMode,year:resolvedYear};
}
function renderRecordControls(){
  ensureRecordState();
  const dates=recordDates(), years=recordYears(), seasonDates=recordDatesForYear(recordYear);
  const modeEl=$("#recordMode"), yearEl=$("#recordYear"), dateEl=$("#recordDate"), dateSel=$("#recordDateSel"), segmentEl=$("#recordSegment");
  if(modeEl) modeEl.value=recordMode==="YEAR"?"SEASON":recordMode;
  if(yearEl) yearEl.innerHTML=(years.length?years:[String(new Date().getFullYear())]).map(y=>'<option value="'+esc(y)+'"'+(y===recordYear?' selected':'')+'>'+esc(y)+' 시즌</option>').join("");
  ensureRecordSegment();
  if(segmentEl && (recordMode==="H1" || recordMode==="H2")) segmentEl.innerHTML=recordSegmentOptionsHtml(recordYear,recordMode);
  if(dateEl) dateEl.value=recordDate||"";
  if(dateSel) dateSel.innerHTML='<option value="">등록 경기일 선택</option>'+seasonDates.slice().reverse().map(d=>'<option value="'+esc(d)+'"'+(d===recordDate?' selected':'')+'>'+esc(d)+'</option>').join("");
  const rangeOpts=seasonDates.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join("");
  if($("#recordStartSel")) $("#recordStartSel").innerHTML=(rangeOpts||'<option value="">경기일 없음</option>');
  if($("#recordEndSel")) $("#recordEndSel").innerHTML=(rangeOpts||'<option value="">경기일 없음</option>');
  if($("#recordStartSel")) $("#recordStartSel").value=recordStart||"";
  if($("#recordEndSel")) $("#recordEndSel").value=recordEnd||"";
  const needsYear=recordMode!=="LATEST";
  if($("#recordYearWrap")) $("#recordYearWrap").style.display=needsYear?"block":"none";
  if($("#recordSegmentWrap")) $("#recordSegmentWrap").style.display=(recordMode==="H1" || recordMode==="H2")?"block":"none";
  if($("#recordDateWrap")) $("#recordDateWrap").style.display=recordMode==="DAY"?"block":"none";
  if($("#recordRangeWrap")) $("#recordRangeWrap").style.display=recordMode==="RANGE"?"block":"none";
  renderRecordSeasonSettings();
  const info=recordQueryInfo();
  if($("#recordQueryNote")) $("#recordQueryNote").innerHTML='<b>조회 기준:</b> '+esc(info.basis)+' · 상·하반기 선택 시 저장된 구간 일정으로 세부 조회 가능 · 상단 대회 필터 '+(comp==="ALL"?'전체 대회':'「'+esc(comp)+'」')+' 적용 · 동일 경기 중복 행은 한 번만 계산합니다.';
}
function renderLinkedRecordControls(prefix){
  ensureRecordState();
  const years=recordYears(), seasonDates=recordDatesForYear(recordYear);
  const modeEl=$("#"+prefix+"RecordMode"), yearEl=$("#"+prefix+"RecordYear"), dateEl=$("#"+prefix+"RecordDate"), dateSel=$("#"+prefix+"RecordDateSel"), segmentEl=$("#"+prefix+"RecordSegment");
  if(!modeEl) return;
  modeEl.value=recordMode==="YEAR"?"SEASON":recordMode;
  if(yearEl) yearEl.innerHTML=(years.length?years:[String(new Date().getFullYear())]).map(y=>'<option value="'+esc(y)+'"'+(y===recordYear?' selected':'')+'>'+esc(y)+' 시즌</option>').join("");
  ensureRecordSegment();
  if(segmentEl && (recordMode==="H1" || recordMode==="H2")) segmentEl.innerHTML=recordSegmentOptionsHtml(recordYear,recordMode);
  if(dateEl) dateEl.value=recordDate||"";
  if(dateSel) dateSel.innerHTML='<option value="">등록 경기일 선택</option>'+seasonDates.slice().reverse().map(d=>'<option value="'+esc(d)+'"'+(d===recordDate?' selected':'')+'>'+esc(d)+'</option>').join("");
  const rangeOpts=seasonDates.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join("");
  const startEl=$("#"+prefix+"RecordStartSel"), endEl=$("#"+prefix+"RecordEndSel");
  if(startEl){ startEl.innerHTML=rangeOpts||'<option value="">경기일 없음</option>'; startEl.value=recordStart||""; }
  if(endEl){ endEl.innerHTML=rangeOpts||'<option value="">경기일 없음</option>'; endEl.value=recordEnd||""; }
  const needsYear=recordMode!=="LATEST";
  const yearWrap=$("#"+prefix+"RecordYearWrap"), segmentWrap=$("#"+prefix+"RecordSegmentWrap"), dateWrap=$("#"+prefix+"RecordDateWrap"), rangeWrap=$("#"+prefix+"RecordRangeWrap");
  if(yearWrap) yearWrap.style.display="block";
  if(segmentWrap) segmentWrap.style.display=(recordMode==="H1" || recordMode==="H2")?"block":"none";
  if(dateWrap) dateWrap.style.display=recordMode==="DAY"?"block":"none";
  if(rangeWrap) rangeWrap.style.display=recordMode==="RANGE"?"block":"none";
  const info=recordQueryInfo(), note=$("#"+prefix+"RecordQueryNote");
  if(note) note.innerHTML='<b>조회 기준:</b> '+esc(info.basis)+' · '+esc(info.label)+' · 상단 대회 필터 '+(comp==="ALL"?'전체 대회':'「'+esc(comp)+'」')+' 적용 · 상·하반기 기간은 종합기록의 경기 기록 조회에서 설정합니다.';
}
function scopedPeriodInfo(kind){
  ensureRecordState();
  const years=recordYears(), latest=recordDates()[0]||"";
  let mode=kind==="ranking"?rankingRangeMode:h2hRangeMode;
  let year=kind==="ranking"?rankingRangeYear:h2hRangeYear;
  let startSel=kind==="ranking"?rankingRangeStart:h2hRangeStart;
  let endSel=kind==="ranking"?rankingRangeEnd:h2hRangeEnd;
  let segment=kind==="ranking"?rankingRangeSegment:h2hRangeSegment;
  if(!year||!years.includes(year)) year=recordYear||years[0]||(latest?latest.slice(0,4):"");
  const dates=recordDatesForYear(year);
  if(!startSel||!dates.includes(startSel)) startSel=dates[0]||(year?year+"-01-01":"");
  if(!endSel||!dates.includes(endSel)) endSel=dates[dates.length-1]||(year?year+"-12-31":"");
  let start="",end="",label="",halfKey="",segmentIndex=-1;
  const c=seasonCfg(year);
  if(!mode){
    const ctx=latestDbPeriodContext(dates[dates.length-1]||latest);
    mode=(ctx&&ctx.year===year)?ctx.half:((dates[dates.length-1]||latest)>=c.h2s?"H2":"H1");
    segment=(ctx&&ctx.year===year)?ctx.segment:"ALL";
  }
  if(mode==="SEASON"){start=c.h1s;end=c.h2e;label=year+" 시즌 전체";segment="ALL";}
  else if(mode==="H1" || mode==="H2"){
    halfKey=mode;
    const segs=recordHalfSegmentList(year,mode);
    if(segment!=="ALL"){const i=parseInt(segment,10)-1;if(Number.isInteger(i)&&i>=0&&i<segs.length) segmentIndex=i;else segment="ALL";}
    if(segmentIndex>=0){const seg=segs[segmentIndex];start=normDate(seg.s);end=normDate(seg.e);label=year+" 시즌 "+(mode==="H2"?"하반기":"상반기")+" "+(segmentIndex+1)+"구간";}
    else {start=mode==="H2"?c.h2s:c.h1s;end=mode==="H2"?c.h2e:c.h1e;label=year+" 시즌 "+(mode==="H2"?"하반기":"상반기");}
  }
  else if(mode==="RANGE"){start=normDate(startSel);end=normDate(endSel);if(start&&end&&start>end){const x=start;start=end;end=x;}label=(start||"시작")+" ~ "+(end||"종료");segment="ALL";}
  else {mode="H1";halfKey="H1";start=c.h1s;end=c.h1e;label=year+" 시즌 상반기";}
  if(kind==="ranking"){rankingRangeMode=mode;rankingRangeYear=year;rankingRangeStart=startSel;rankingRangeEnd=endSel;rankingRangeSegment=segment||"ALL";}
  else {h2hRangeMode=mode;h2hRangeYear=year;h2hRangeStart=startSel;h2hRangeEnd=endSel;h2hRangeSegment=segment||"ALL";}
  const list=uniqueRecordMatches(recordBaseMatches().filter(m=>{const d=normDate(m.date);return d&&(!start||d>=start)&&(!end||d<=end);})).sort((a,b)=>normDate(b.date).localeCompare(normDate(a.date))||String(a.no||"").localeCompare(String(b.no||""),undefined,{numeric:true}));
  const latestInScope=list.map(m=>normDate(m.date)).filter(Boolean).sort().pop()||"";
  const activeHalf=halfKey||(latestInScope?(latestInScope>=c.h2s?"H2":"H1"):"");
  return {start,end,label,list,year,mode,half:activeHalf,segment:segment||"ALL",segmentIndex,asOf:latestInScope||end};
}
function rankingQueryInfo(){return scopedPeriodInfo("ranking");}
function memberDashboardHalfInfo(reference){
  const date=reference||ensureDashboardDate(),year=date.slice(0,4),cfg=seasonCfg(year),half=dateHalfKey(date)||(date>=cfg.h2s?'H2':'H1');
  const start=half==='H2'?cfg.h2s:cfg.h1s,end=half==='H2'?cfg.h2e:cfg.h1e;
  return {year,half,mode:half,start,end,asOf:end,exactScope:true,label:year+'년 '+(half==='H2'?'하반기':'상반기')+' 전체',list:uniqueRecordMatches(recordBaseMatches().filter(m=>normDate(m.date)>=start&&normDate(m.date)<=end))};
}
function dashboardRankingInfo(info){return admin?{...(info||rankingQueryInfo()),exactScope:true}:memberDashboardHalfInfo(latestMatchDate());}
function h2hQueryInfo(){return admin?scopedPeriodInfo('h2h'):memberDashboardHalfInfo();}
function dashboardStandingInfo(){
  if(admin)return recordQueryInfo();
  const ctx=latestDbPeriodContext();if(!ctx)return {...memberDashboardHalfInfo(),list:[]};
  const start=ctx.segmentStart||ctx.halfStart,end=ctx.segmentEnd||ctx.halfEnd;
  return {year:ctx.year,half:ctx.half,start,end,asOf:ctx.date,label:ctx.year+'년 '+(ctx.half==='H2'?'하반기':'상반기')+(ctx.segment==='ALL'?' 전체':' '+ctx.segment+'구간'),list:uniqueRecordMatches(recordBaseMatches().filter(m=>normDate(m.date)>=start&&normDate(m.date)<=end))};
}
function renderDashboardStanding(){
  const box=document.getElementById('exportTeamStandingSection');if(!box)return;
  const info=dashboardStandingInfo();
  box.innerHTML='<div class="record-period-head"><div class="record-period-heading"><div class="sec-t">팀 순위 및 누적 기록</div><span class="record-round-range">'+esc(recordRoundRangeLabel(info.list))+'</span></div><div class="record-period-label">'+esc(info.label)+' · '+esc(info.start)+' ~ '+esc(info.end)+'</div></div><div class="tablewrap record-standing-table">'+teamStandingGroupedHtml(info.list)+'</div>';
  highlightOverviewLeaders(box);
}
/* 랭킹 5종의 조회기간 표기는 세부 구간 날짜가 아니라 해당 시즌의 상/하반기를 명확하게 보여준다. */
function rankingHalfPeriodLabel(info){
  info=info||{};
  if(info.exactScope)return info.label;
  const year=String(info.year||"");
  let h=String(info.half||"");
  if(!h && (info.mode==="H1"||info.mode==="H2")) h=info.mode;
  if(!h && year){
    const c=seasonCfg(year), d=normDate(info.asOf||info.end||info.start||"");
    if(d) h=d>=c.h2s?"H2":"H1";
  }
  if(year && (h==="H1"||h==="H2")) return year+"년 "+(h==="H2"?"하반기":"상반기");
  return info.label||"조회 기간";
}
function renderDashboardPeriodControls(){
  const years=recordYears();
  const render=(kind)=>{
    const info=scopedPeriodInfo(kind), prefix=kind==="ranking"?"ranking":"h2h";
    const modeEl=$("#"+prefix+"RangeMode"), yearEl=$("#"+prefix+"RangeYear"), segmentEl=$("#"+prefix+"RangeSegment"), startEl=$("#"+prefix+"RangeStart"), endEl=$("#"+prefix+"RangeEnd");
    if(modeEl) modeEl.value=info.mode;
    if(yearEl) yearEl.innerHTML=(years.length?years:[info.year]).filter(Boolean).map(y=>'<option value="'+esc(y)+'"'+(y===info.year?' selected':'')+'>'+esc(y)+' 시즌</option>').join("");
    if(segmentEl && (info.mode==="H1"||info.mode==="H2")){
      const segs=recordHalfSegmentList(info.year,info.mode);
      const halfName=info.mode==="H2"?"하반기":"상반기";
      segmentEl.innerHTML='<option value="ALL"'+(info.segment==="ALL"?' selected':'')+'>'+halfName+' 전체</option>'+segs.map((seg,i)=>'<option value="'+(i+1)+'"'+(String(info.segment)===String(i+1)?' selected':'')+'>'+(i+1)+'구간 · '+esc(seg.s||'-')+' ~ '+esc(seg.e||'-')+'</option>').join('');
    }
    const segWrap=$$(kind==="ranking"?".ranking-segment-only":".h2h-segment-only"); segWrap.forEach(el=>el.style.display=(info.mode==="H1"||info.mode==="H2")?"block":"none");
    const dates=recordDatesForYear(info.year), opts=dates.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join("");
    if(startEl){startEl.innerHTML=opts||'<option value="">경기일 없음</option>';startEl.value=kind==="ranking"?rankingRangeStart:h2hRangeStart;}
    if(endEl){endEl.innerHTML=opts||'<option value="">경기일 없음</option>';endEl.value=kind==="ranking"?rankingRangeEnd:h2hRangeEnd;}
    const rangeOnly=$$(kind==="ranking"?".ranking-range-only":".h2h-range-only"); rangeOnly.forEach(el=>el.style.display=info.mode==="RANGE"?"block":"none");
    const note=$("#"+prefix+"RangeNote");
    if(note){
      if(kind==="ranking"){
        const scope=dashboardRankingInfo(info);
        note.textContent=scope.label+' · '+scope.list.length+'경기 · 선택 날짜와 대회 기준. 대표승점은 기간에 포함된 완료 구간의 점수와 개별승점 구간에서 선택한 경기의 승점(승 3·무 1·패 0)을 합산합니다.';
      }else{
        note.innerHTML='<b>'+esc(info.label)+'</b> · '+info.list.length+'경기 · DB 최종일 기준 기본조회 · 상단 대회 필터 '+(comp==="ALL"?'전체 대회':'「'+esc(comp)+'」')+' 적용';
      }
    }
  };
  render("ranking"); render("h2h");
}
function recordMatchRoundNumber(m){
  const no=String(m&&m.no||'').normalize('NFKC').trim();
  // 경기번호 13R-A의 13R을 최우선으로 사용한다. 1경기 / 1A는 라운드가 아니다.
  const hit=no.match(/^(\d+)\s*R(?:\s*[-–—_.]?\s*[AB])?$/i);
  return hit?Number(hit[1]):abilityMatchRoundNumber(m);
}
function recordRoundRangeLabel(list){
  const rows=uniqueRecordMatches(list||[]), rounds=rows.map(recordMatchRoundNumber).filter(n=>n>0);
  if(!rounds.length)return '라운드 미등록';
  const min=Math.min(...rounds), max=Math.max(...rounds), missing=rows.length-rounds.length;
  return (min===max?min+'R':min+'R ~ '+max+'R')+(missing?' · 미등록 '+missing+'경기':'');
}
function halfTeamRankingInfo(info){
  info=info||{};
  if(info.exactScope)return info;
  const dates=(info.list||[]).map(m=>normDate(m.date)).filter(Boolean).sort();
  const reference=normDate(info.asOf)||dates[dates.length-1]||normDate(info.end)||normDate(info.start);
  const year=String(info.year||(reference||'').slice(0,4));
  const cfg=seasonCfg(year);
  const explicit=/^(H1|H2)$/.test(info.mode)?info.mode:info.half;
  const half=/^(H1|H2)$/.test(explicit)?explicit:(dateHalfKey(reference)||(reference&&reference>=cfg.h2s?'H2':'H1'));
  const start=half==='H2'?cfg.h2s:cfg.h1s, end=half==='H2'?cfg.h2e:cfg.h1e;
  // 반기 전체 슈퍼·챌린지·인터리그 기록. 세부 구간이나 대회 필터로 누적 점수를 잘라내지 않는다.
  const list=uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>{
    const d=normDate(m.date);
    return /^20\d{2}$/.test(year)&&d.slice(0,4)===year&&matchHalfKey(m)===half&&isLeagueFamilyComp(m.comp);
  }));
  return {year,half,mode:half,start,end,asOf:end,list,label:year+'년 '+(half==='H2'?'하반기':'상반기')+' 전체'};
}
function halfTeamRanking(info){
  const scope=halfTeamRankingInfo(info), attendance=teamAttendanceCounts(scope.list);
  const detail=representativePointsDetailForList(scope.list,scope,{representativeOnly:true,includeIndividual:true});
  const map=new Map(statsFromMatches(scope.list).map(t=>[t.team,{...t}]));
  Object.keys(detail.totals).forEach(team=>{if(!scope.exactScope&&!map.has(team))map.set(team,{team,p:0,w:0,d:0,l:0,gf:0,ga:0,f:0,pts:0});});
  const teams=[...map.values()].map(t=>({...t,representative:num(detail.totals[t.team]),attendance:num(attendance[t.team])}));
  teams.sort((a,b)=>b.representative-a.representative || b.attendance-a.attendance || b.pts-a.pts || leagueTeamDisplayOrder(a.team)-leagueTeamDisplayOrder(b.team) || a.team.localeCompare(b.team,'ko'));
  const ranks=sharedRanks(teams,t=>[t.representative,t.attendance,t.pts].join('|'));
  return {scope,detail,teams,ranks};
}
function teamAttendanceCounts(list){
  /* 팀 누적 참석수는 경기 수가 아니라 "참석한 날짜" 기준으로 집계한다.
     같은 선수가 같은 날 같은 팀으로 여러 경기에 출전해도 참석 1회로 계산한다. */
  const matchesInScope=uniqueRecordMatches(list||[]);
  const dateByMatchId=new Map(matchesInScope.map(m=>[m.id,normDate(m.date)]));
  const seen=new Set(), totals={};
  verifiedRecords().attendance.forEach(a=>{
    const date=dateByMatchId.get(a.id);
    const team=String(a.team||"").trim(), player=String(a.player||"").trim();
    if(!date||!team||!player) return;
    const k=date+"|"+team+"|"+player;
    if(seen.has(k)) return;
    seen.add(k);
    totals[team]=(totals[team]||0)+1;
  });
  return totals;
}
function representativeSegmentQueryIncluded(seg,info,list,scoreMode){
  if(info?.exactScope){
    if(String(scoreMode||seg.mode||'REP').toUpperCase()==='IND')return !!seg.start&&!!seg.end&&(!info.end||seg.start<=info.end)&&(!info.start||seg.end>=info.start);
    return !!seg.start&&!!seg.end&&(!info.start||seg.start>=info.start)&&(!info.end||seg.end<=info.end);
  }
  const mode=String((info&&info.mode)||'').toUpperCase();
  const year=String((info&&info.year)||seg.year||'');
  if(year && seg.year!==year) return false;
  const cfg=seasonCfg(seg.year);
  const pointMode=String(scoreMode||seg.mode||'REP').toUpperCase()==='IND'?'IND':'REP';
  let asOf=normDate((info&&info.asOf)||(info&&info.end)||(info&&info.start));
  let activeHalf=String((info&&info.half)||'');
  if(!activeHalf && mode==='H1') activeHalf='H1';
  if(!activeHalf && mode==='H2') activeHalf='H2';
  if(!activeHalf && asOf) activeHalf=asOf>=cfg.h2s?'H2':'H1';
  /* 상반기 조회에서는 상반기 대표승점만, 하반기 조회에서는 하반기 대표승점만 사용한다.
     과거처럼 하반기에 상반기 대표승점을 이월해 합산하지 않는다. */
  if(activeHalf && seg.half!==activeHalf) return false;
  if(!asOf){
    if(activeHalf==='H1') asOf=cfg.h1e;
    else if(activeHalf==='H2') asOf=cfg.h2e;
  }
  if(!asOf){const dates=(list||[]).map(m=>normDate(m.date)).filter(Boolean).sort();asOf=dates.length?dates[dates.length-1]:'';}
  if(!asOf) return false;
  if(pointMode==='REP') return !!seg.end && seg.end<=asOf;
  return !!seg.start && seg.start<=asOf;
}
function representativeEligibleMatches(){
  /* 대표/구간승점은 관리자에게 확정된 시즌 운영 점수이므로 현재 화면의 대회 필터(comp)에 의해
     사라지면 안 된다. 전체 Excel DB에서 토너먼트만 제외하고 계산한다.
     이렇게 하면 과거 파일의 '정규리그' 표기가 조금 달라도 완료 구간이 0점이 되는 문제를 막는다. */
  return uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>!tournamentCompName(m.comp)));
}
function representativeLeagueMembershipForSegment(sourceList,year,asOf){
  const out=leagueMembershipForList(sourceList||[]);
  const teams=[...new Set((sourceList||[]).flatMap(m=>[m.home,m.away]).filter(Boolean))];
  const missing=()=>teams.filter(t=>!out[t]);
  if(!missing().length) return out;

  /* 구간 안에 그룹 값이 일부 비어 있으면 같은 시즌에서 해당 구간 종료일까지 가장 최근에
     기록된 Excel 그룹 값을 찾아 보완한다. */
  const history=uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>{
    const d=normDate(m.date);
    return d && d.slice(0,4)===String(year) && (!asOf || d<=asOf) && !tournamentCompName(m.comp);
  })).sort((a,b)=>normDate(b.date).localeCompare(normDate(a.date)));
  missing().forEach(team=>{
    for(const m of history){
      if(m.home!==team && m.away!==team) continue;
      const code=matchTeamGroup(m,team);
      if(code){out[team]=code;break;}
    }
  });

  /* 마지막 보완: 해당 구간 마지막 경기일의 기존 리그 판정 로직을 사용한다. */
  const dates=(sourceList||[]).map(m=>normDate(m.date)).filter(Boolean).sort();
  const fallback=dates.length?leagueMembership(dates[dates.length-1]):{};
  missing().forEach(team=>{if(fallback[team]) out[team]=fallback[team];});

  /* GGFC는 슈퍼/챌린지 각 3팀 운영이 기본이다. 엑셀의 일부 과거 행에서 그룹 셀이
     비어 있어 마지막까지 소속을 못 찾은 팀이 있을 때만, 이미 판정된 A/B 수를 기준으로
     남은 팀을 3:3이 되도록 보완한다. 명시된 그룹 값은 절대 덮어쓰지 않는다. */
  const unresolved=missing();
  const legacyOnly=(sourceList||[]).every(m=>!leagueCompetitionGroup(m.comp)&&!isInterleagueComp(m.comp)&&[m.home,m.away].every(t=>!squadAtMatch(m,t)));
  if(legacyOnly && teams.length===6 && unresolved.length){
    let aCount=teams.filter(t=>out[t]==="A").length;
    let bCount=teams.filter(t=>out[t]==="B").length;
    unresolved.slice().sort((a,b)=>leagueTeamDisplayOrder(a)-leagueTeamDisplayOrder(b)||a.localeCompare(b,"ko")).forEach(team=>{
      if(aCount<3 && (aCount<=bCount || bCount>=3)){out[team]="A";aCount++;}
      else {out[team]="B";bCount++;}
    });
  }
  return out;
}
function representativeRankPoints(year){
  return Number(year)>=2027?[7,4,2]:[5,3,1];
}
function representativeFinalSnapshotForSegment(year,seg,half=""){
  const start=normDate(seg&&seg.s), end=normDate(seg&&seg.e);
  const sourceList=uniqueRecordMatches(representativeEligibleMatches().filter(m=>{
    const d=normDate(m.date);
    return d&&d.slice(0,4)===String(year)&&d>=start&&d<=end&&(!half||matchHalfKey(m)===half);
  }));
  const membership=representativeLeagueMembershipForSegment(sourceList,String(year),end);
  const stats=statsFromMatches(sourceList);
  const rankPoints=representativeRankPoints(year);
  const finalPoints={}, finalStandings={A:[],B:[]};
  ["A","B"].forEach(code=>{
    const leagueTeams=stats.filter(t=>membership[t.team]===code)
      .sort((a,b)=>b.pts-a.pts || (b.gf-b.ga)-(a.gf-a.ga) || b.gf-a.gf || a.team.localeCompare(b.team));
    finalStandings[code]=leagueTeams.map((t,i)=>({rank:i+1,team:t.team,pts:t.pts,gd:t.gf-t.ga,gf:t.gf}));
    rankPoints.forEach((point,i)=>{const t=leagueTeams[i];if(t) finalPoints[t.team]=point;});
  });
  return {finalPoints,finalStandings,finalGames:sourceList.length,finalizedAt:new Date().toISOString()};
}
function representativeSegmentsWithFinalization(year,half,list,existing){
  const old=Array.isArray(existing)?existing:[];
  return (list||[]).map((seg,i)=>{
    const next=Object.assign({},seg);
    const mode=String(next.mode||'REP').toUpperCase()==='IND'?'IND':'REP';
    if(mode==='REP' && next.complete===true){
      const prev=old[i]||{};
      const same=normDate(prev.s)===normDate(next.s)&&normDate(prev.e)===normDate(next.e)&&String(prev.mode||'REP').toUpperCase()==='REP'&&prev.complete===true;
      if(same && prev.finalPoints && typeof prev.finalPoints==='object'){
        next.finalPoints=Object.assign({},prev.finalPoints);
        next.finalStandings=prev.finalStandings?JSON.parse(JSON.stringify(prev.finalStandings)):null;
        next.finalGames=Number(prev.finalGames||0);
        next.finalizedAt=String(prev.finalizedAt||'');
      }else{
        Object.assign(next,representativeFinalSnapshotForSegment(year,next,half));
      }
    }else{
      delete next.finalPoints; delete next.finalStandings; delete next.finalGames; delete next.finalizedAt;
    }
    return next;
  });
}
function representativePointsDetailForList(list,info,options){
  const queryList=uniqueRecordMatches(list||[]), totals={}, segments=[], representativeOnly=!!(options&&options.representativeOnly),includeIndividual=options?.includeIndividual===true;
  const explicitYear=String((info&&info.year)||"");
  const queryYears=[...new Set(queryList.map(m=>normDate(m.date).slice(0,4)).filter(y=>/^\d{4}$/.test(y)&&parseInt(y,10)>=2026))];
  /* 팀순위 조회에서 시즌이 명시되면 경기 유무와 관계없이 그 시즌의 저장 설정을 직접 읽는다. */
  const years=(explicitYear&&parseInt(explicitYear,10)>=2026?[explicitYear]:queryYears).sort();
  const eligibleAll=representativeEligibleMatches();
  const legacyRankPoints=representativeRankPoints(2026);

  years.forEach(y=>{
    const cfg=seasonCfg(y);
    const rankPoints=representativeRankPoints(y);
    ["H1","H2"].forEach(halfKey=>{
      const halfList=(cfg.repSegments&&cfg.repSegments[halfKey])||[];
      halfList.forEach((seg,segIndex)=>{
        const mode=String(seg&&seg.mode||"REP").toUpperCase()==="IND"?"IND":"REP";
        const descriptor={
          year:y,half:halfKey,index:segIndex+1,start:normDate(seg.s),end:normDate(seg.e),
          complete:seg.complete===true,enabled:cfg.repEnabled===true,mode
        };
        descriptor.inQuery=(!representativeOnly || mode==="REP" || includeIndividual) && representativeSegmentQueryIncluded(descriptor,info,queryList,mode);
        if(representativeOnly && mode!=="REP" && !includeIndividual){ segments.push(descriptor); return; }

        let sourceList=uniqueRecordMatches(eligibleAll.filter(m=>{
          const d=normDate(m.date);
          return d&&d.slice(0,4)===y&&d>=descriptor.start&&d<=descriptor.end&&matchHalfKey(m)===halfKey;
        }));

        /* 완료된 대표승점 구간은 관리자 확정값이므로, 과거 데이터의 대회명 표기 차이 등으로
           1차 대상 목록이 비어 버리면 동일 날짜 범위의 전체 비토너먼트 경기에서 한 번 더 복구한다. */
        if(mode==="REP" && descriptor.complete && !sourceList.length){
          sourceList=uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>{
            const d=normDate(m.date);
            return d&&d.slice(0,4)===y&&d>=descriptor.start&&d<=descriptor.end&&matchHalfKey(m)===halfKey&&!tournamentCompName(m.comp);
          }));
        }

        /* 개별승점 구간을 날짜/기간으로 조회할 때 선택 종료일 이후 경기는 포함하지 않는다. */
        const queryMode=String((info&&info.mode)||"").toUpperCase();
        const asOf=normDate((info&&info.end)||(info&&info.start));
        if(mode==="IND" && asOf && (queryMode==="DAY"||queryMode==="LATEST"||queryMode==="RANGE")){
          sourceList=sourceList.filter(m=>normDate(m.date)<=asOf);
        }
        // Individual points follow the actual selected fixtures, including partial segments.
        if(mode==='IND' && (info?.exactScope||includeIndividual)){const ids=new Set(queryList.map(m=>verifiedFixtureKey(m)));sourceList=sourceList.filter(m=>ids.has(verifiedFixtureKey(m)));}
        descriptor.games=sourceList.length;
        descriptor.leagues=[];
        if(!descriptor.enabled || !descriptor.inQuery){segments.push(descriptor);return;}
        if(mode==="REP" && !descriptor.complete){segments.push(descriptor);return;}

        /* 완료 시점에 저장한 순위를 사용한다. 구버전에서 확정한 2027년 이후 구간의 점수도 시즌 기준으로 표시한다. */
        if(mode==="REP" && descriptor.complete && seg.finalPoints && typeof seg.finalPoints==='object'){
          const finalPoints=Object.fromEntries(Object.entries(seg.finalPoints).map(([team,point])=>{
            const value=Number(point||0), legacyRank=legacyRankPoints.indexOf(value);
            return [team,legacyRank<0?value:rankPoints[legacyRank]];
          }));
          Object.entries(finalPoints).forEach(([team,point])=>{ totals[team]=(totals[team]||0)+point; });
          const standings=(seg.finalStandings&&typeof seg.finalStandings==='object')?seg.finalStandings:{};
          ["A","B"].forEach(code=>{
            const rows=Array.isArray(standings[code])?standings[code]:[];
            const awards=rows.slice(0,3).map(r=>({rank:Number(r.rank||0),team:r.team,appliedPoint:Number(finalPoints[r.team]||0),repPoint:Number(finalPoints[r.team]||0),pts:Number(r.pts||0),gd:Number(r.gd||0),gf:Number(r.gf||0)}));
            descriptor.leagues.push({code,label:leagueGroupLabel(code)||code,teams:rows.length,awards});
          });
          descriptor.games=Number(seg.finalGames||0);
          descriptor.finalizedAt=String(seg.finalizedAt||'');
          segments.push(descriptor);return;
        }

        const membership=representativeLeagueMembershipForSegment(sourceList,y,descriptor.end);
        const segmentStats=statsFromMatches(sourceList);
        ["A","B"].forEach(code=>{
          const leagueTeams=segmentStats
            .filter(t=>membership[t.team]===code)
            .sort((a,b)=>b.pts-a.pts || (b.gf-b.ga)-(a.gf-a.ga) || b.gf-a.gf || a.team.localeCompare(b.team));
          const awards=[];
          if(mode==="REP"){
            rankPoints.forEach((appliedPoint,i)=>{
              const t=leagueTeams[i]; if(!t) return;
              totals[t.team]=(totals[t.team]||0)+appliedPoint;
              awards.push({rank:i+1,team:t.team,appliedPoint,repPoint:appliedPoint,pts:t.pts,gd:t.gf-t.ga,gf:t.gf});
            });
          }else{
            leagueTeams.forEach((t,i)=>{
              const appliedPoint=Number(t.pts||0);
              totals[t.team]=(totals[t.team]||0)+appliedPoint;
              awards.push({rank:i+1,team:t.team,appliedPoint,individualPoint:appliedPoint,pts:t.pts,gd:t.gf-t.ga,gf:t.gf});
            });
          }
          descriptor.leagues.push({code,label:leagueGroupLabel(code)||code,teams:leagueTeams.length,awards});
        });
        segments.push(descriptor);
      });
    });
  });
  return {totals,segments};
}
function representativePointsForList(list,info){ return representativePointsDetailForList(list,info).totals; }
function renderRepresentativePointBreakdown(detail,info){
  const box=$("#dashRepresentativePointBreakdown"); if(!box) return;
  const year=parseInt((info&&info.year)||0,10);
  if(!year || year<2026){
    box.innerHTML='<div class="rep-breakdown-note" data-dashboard-admin data-export-ignore><span class="rep-status-chip off">미적용</span> 구간별 승점 운영은 2026년 기록부터 적용됩니다.</div>'; return;
  }
  const cfg=seasonCfg(String(year));
  if(!cfg.repEnabled){
    box.innerHTML='<div class="rep-breakdown-note" data-dashboard-admin data-export-ignore><span class="rep-status-chip off">OFF</span> '+year+'년 구간별 승점 운영이 꺼져 있습니다. 관리자 상단 <b>대표승점</b> 메뉴에서 적용할 수 있습니다.</div>'; return;
  }
  const segments=(detail&&detail.segments||[]).filter(x=>x.year===String(year));
  const relevant=segments.filter(x=>x.inQuery);
  if(!relevant.length){
    box.innerHTML='<div class="rep-breakdown-note" data-dashboard-admin data-export-ignore><span class="rep-status-chip off">0점</span> 현재 조회기간에 포함되는 승점 구간이 없습니다.</div>'; return;
  }
  const cards=relevant.map(seg=>{
    const title=(seg.half==="H2"?'하반기 ':'상반기 ')+seg.index+'구간';
    const isIndividual=seg.mode==="IND";
    const modeChip='<span class="rep-mode-chip'+(isIndividual?' ind':'')+'">'+(isIndividual?'개별승점':'대표승점')+'</span>';
    if(!isIndividual && !seg.complete){
      return '<div class="rep-segment-card"><div class="rep-segment-head"><span>'+title+' '+modeChip+' <span class="rep-status-chip off">미완료</span></span><span>'+esc(seg.start)+' ~ '+esc(seg.end)+' · '+seg.games+'경기</span></div><div class="rep-breakdown-note" data-dashboard-admin data-export-ignore>대표승점 구간은 관리자가 구간완료 처리하기 전까지 슈퍼리그·챌린지리그 모두 0점으로 처리됩니다.</div></div>';
    }
    const leagues=(seg.leagues||[]).map(l=>{
      const awards=l.awards&&l.awards.length?l.awards.map(a=>'<div class="rep-award-row"><span class="rep-award-rank">'+a.rank+'위</span><span class="rep-award-team">'+esc(teamDisplayName(a.team))+'</span><span class="rep-award-pts">+'+Number(a.appliedPoint||0)+'점</span><span class="muted">'+(isIndividual?'(경기 승점)':'(구간 승점 '+a.pts+')')+'</span></div>').join(''):'<div class="muted" style="font-size:11px">순위 산출 데이터 없음</div>';
      return '<div style="margin-top:7px"><div style="font-size:11px;font-weight:950;color:var(--pl-purple);margin-bottom:3px">'+esc(l.label)+'</div>'+awards+'</div>';
    }).join('');
    const state=isIndividual?'<span class="rep-status-chip">경기별 반영</span>':'<span class="rep-status-chip">완료</span>';
    return '<div class="rep-segment-card"><div class="rep-segment-head"><span>'+title+' '+modeChip+' '+state+'</span><span>'+esc(seg.start)+' ~ '+esc(seg.end)+' · '+seg.games+'경기</span></div>'+leagues+'</div>';
  }).join('');
  const totalPairs=Object.entries(detail.totals||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([t,p])=>esc(teamDisplayName(t))+' '+p+'점').join(' · ');
  const repComplete=relevant.filter(x=>x.mode!=="IND"&&x.complete).length;
  const repPending=relevant.filter(x=>x.mode!=="IND"&&!x.complete).length;
  const indCount=relevant.filter(x=>x.mode==="IND").length;
  box.innerHTML='<details class="rep-breakdown"><summary>구간별 승점 산출 내역 확인 '+(repComplete?'<span class="rep-status-chip">대표 완료 '+repComplete+'</span>':'')+(repPending?' <span class="rep-status-chip off">대표 미완료 '+repPending+'</span>':'')+(indCount?' <span class="rep-mode-chip ind">개별 '+indCount+'구간</span>':'')+'</summary><div class="rep-breakdown-note" data-dashboard-admin data-export-ignore>'+esc(info.label)+' 기준 · 대표승점은 조회 범위의 완료 구간 점수 + 개별승점 구간의 경기별 승점 · 다른 반기 이월 없음 · '+(totalPairs||'확정 적용승점 없음')+'</div><div class="rep-breakdown-grid">'+cards+'</div></details>';
}

function refreshRecordLinkedViews(){
  mobilePageSwipe?.invalidate();
  withRenderCalculationCache(()=>{
    if(activeView==='dash')renderRecentMatches();
    else if(activeView==='team')renderTeam();
    else if(activeView==='player')renderPlayer();
  });
}
function leagueMembershipForList(list){
  const ms=uniqueRecordMatches(list||[]).slice().sort((a,b)=>normDate(a.date).localeCompare(normDate(b.date)));
  const latest={};
  ms.forEach(m=>{
    const d=normDate(m.date);
    [m.home,m.away].filter(Boolean).forEach(team=>{
      const code=matchTeamGroup(m,team);
      if(code && (!latest[team] || d>=latest[team].date)) latest[team]={date:d,code};
    });
  });
  const dates=[...new Set(ms.map(m=>normDate(m.date)).filter(Boolean))].sort();
  const fallback=dates.length?leagueMembership(dates[dates.length-1]):{};
  const out={};
  const teams=[...new Set(ms.flatMap(m=>[m.home,m.away]).filter(Boolean))];
  teams.forEach(team=>{
    if(latest[team]) out[team]=latest[team].code;
    else if(fallback[team]) out[team]=fallback[team];
  });
  return out;
}
function teamStandingGroupedHtml(list){
  const ts=statsFromMatches(list), membership=leagueMembershipForList(list), attendanceTotals=teamAttendanceCounts(list);
  const groups={A:[],B:[]};
  ts.forEach(t=>{
    const code=membership[t.team] || "A";
    (groups[code==="B"?"B":"A"]).push(t);
  });
  const head='<thead><tr><th aria-label="리그"></th><th>순위</th><th>팀</th><th class="num">경기</th><th class="num">승점</th><th class="num">참석수</th><th class="num">승</th><th class="num">무</th><th class="num">패</th><th class="num">득점</th><th class="num">실점</th><th class="num">득실</th><th class="num">파울</th><th class="num">승률</th><th class="num">누적 감점</th></tr></thead>';
  let body='';
  ["A","B"].forEach(code=>{
    const rows=groups[code].slice(0,3);
    if(!rows.length) return;
    const logo=leagueLogo(code), label=leagueGroupLabel(code)||code;
    const emblem=logo?'<div class="league-standing-emblem"><img src="'+logo+'" alt="'+esc(label)+' 로고"></div>':'<div class="league-standing-emblem"><span class="league-standing-fallback">'+esc(label)+'</span></div>';
    rows.forEach((t,i)=>{
      const diff=t.gf-t.ga;
      body+='<tr class="'+(code==="B"&&i===0?'league-b-start':'')+'">'+
        (i===0?'<td class="league-standing-cell" rowspan="'+rows.length+'">'+emblem+'</td>':'')+
        '<td><span class="rank top league-standing-rank rank-'+(i+1)+'">'+(i+1)+'</span></td>'+
        '<td>'+teamChip(t.team)+'</td>'+
        '<td class="num">'+t.p+'</td><td class="num"><b>'+t.pts+'</b></td><td class="num"><b>'+Number(attendanceTotals[t.team]||0)+'</b></td>'+
        '<td class="num">'+t.w+'</td><td class="num">'+t.d+'</td><td class="num">'+t.l+'</td>'+
        '<td class="num">'+t.gf+'</td><td class="num">'+t.ga+'</td><td class="num">'+(diff>0?'+':'')+diff+'</td><td class="num">'+(t.f||0)+'</td>'+
        '<td class="num">'+pct(t.w,t.p)+'%</td><td class="num standing-deduction" title="조회기간 승점삭감 합계 · 승점에 반영됨">'+(t.pointDeduction?'-'+t.pointDeduction:'0')+'</td></tr>';
    });
  });
  if(!body) return '<div class="empty">선택한 조회 구간에 팀 순위 기록이 없습니다.</div>';
  return '<table class="team-league-standing">'+head+'<tbody>'+body+'</tbody></table>';
}
function teamStandingFromList(el,list){
  el.innerHTML=teamStandingGroupedHtml(list);
}
function queryRosterStats(list){
  const ps=queryPlayerStats(list), byName={}; ps.forEach(p=>byName[p.player]=p);
  const years=[...new Set((list||[]).map(m=>normDate(m.date).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))];
  const targetYear=years.length===1?years[0]:recordYear;
  const teamGames={}; uniqueRecordMatches(list||[]).forEach(m=>[m.home,m.away].forEach(t=>{if(t) teamGames[t]=(teamGames[t]||0)+1;}));
  const out=DB.roster.filter(r=>r.player && !isOwnGoalPlayer(r.player) && (!r.year || !targetYear || String(r.year)===targetYear)).map(r=>{
    const p=byName[r.player]||{att:0,g:0}, team=r.team||p.mainTeam||"-", tg=p.teamGames||0;
    return {year:r.year,team,no:r.no,player:r.player,pos:r.pos,memo:r.memo,att:p.att||0,g:p.g||0,teamGames:tg,rate:pct(p.att||0,tg)};
  });
  const known=new Set(out.map(r=>r.player));
  ps.filter(p=>!known.has(p.player)&&p.att>0).forEach(p=>out.push({year:targetYear||"",team:p.mainTeam,no:"",player:p.player,pos:"",memo:"명단 미등록",att:p.att,g:p.g,teamGames:p.teamGames,rate:p.attendanceRate}));
  return out.sort((a,b)=>(a.team||"").localeCompare(b.team||"")||b.att-a.att||b.g-a.g);
}

function statsFromMatches(list){
  list=uniqueRecordMatches(list);
  const t={}, foulIndex=personalTeamFoulIndex(list);
  const get=n=>t[n]||(t[n]={team:n,p:0,w:0,d:0,l:0,gf:0,ga:0,f:0,pts:0,grossPts:0,pointDeduction:0});
  list.forEach(m=>{
    if(!m.home||!m.away) return;
    const H=get(m.home), A=get(m.away), hs=num(m.hs), as=num(m.as);
    H.p++; A.p++; H.gf+=hs; H.ga+=as; A.gf+=as; A.ga+=hs; const fouls=matchTeamFouls(m,foulIndex); H.f+=fouls.home; A.f+=fouls.away;
    const hr=matchResult(m,m.home), ar=matchResult(m,m.away);
    if(hr==="W"){H.w++;H.pts+=3;} else if(hr==="D"){H.d++;H.pts++;} else H.l++;
    if(ar==="W"){A.w++;A.pts+=3;} else if(ar==="D"){A.d++;A.pts++;} else A.l++;
    H.pointDeduction+=matchPointDeduction(m,m.home);A.pointDeduction+=matchPointDeduction(m,m.away);
  });
  Object.values(t).forEach(row=>{row.grossPts=row.pts;row.pts-=row.pointDeduction;});
  return Object.values(t).sort((a,b)=>b.pts-a.pts || (b.gf-b.ga)-(a.gf-a.ga) || b.gf-a.gf || a.team.localeCompare(b.team));
}
function queryPlayerStats(list){
  const ms=uniqueRecordMatches(list||[]), ids=new Set(ms.map(m=>m.id)), M={};
  ms.forEach(m=>M[m.id]=m);
  const players={};
  const get=name=>players[name]||(players[name]={player:name,teams:{},att:0,w:0,d:0,l:0,g:0,a:0,sv:0,f:0,mom:0,pts:0});
  const seenAttendance=new Set();
  verifiedRecords().attendance.forEach(r=>{
    if(!r.player || isOwnGoalPlayer(r.player) || !ids.has(r.id)) return;
    const key=r.id+"|"+r.player;
    if(seenAttendance.has(key)) return;
    seenAttendance.add(key);
    const m=M[r.id]; if(!m) return;
    const P=get(r.player), team=String(r.team||"").trim();
    P.att++;
    if(team) P.teams[team]=(P.teams[team]||0)+1;
    const res=matchResult(m,team);
    if(res==="W"){P.w++;P.pts+=3;} else if(res==="D"){P.d++;P.pts++;} else if(res==="L") P.l++;
    applyPersonalPointDeduction(P,m,team);
  });
  verifiedRecords().goals.forEach(r=>{
    if(!r.player || isOwnGoalPlayer(r.player) || !ids.has(r.id)) return;
    const P=get(r.player); P.g+=num(r.g); P.a+=num(r.a);
  });
  playerSaveRows().forEach(r=>{
    if(!r.player || isOwnGoalPlayer(r.player) || !ids.has(r.id)) return;
    const P=get(r.player); P.sv+=num(r.saves);
  });
  (verifiedRecords().fouls||[]).forEach(r=>{
    if(!r.player || isOwnGoalPlayer(r.player) || !ids.has(r.id)) return;
    const P=get(r.player); P.f+=num(r.fouls);
  });
  (verifiedRecords().moms||[]).forEach(r=>{
    if(!r.player || isOwnGoalPlayer(r.player) || !ids.has(r.id)) return;
    const P=get(r.player); P.mom+=num(r.mom);
  });

  teamPlayerRecordLinks().matched.filter(r=>ids.has(r.id)).forEach(r=>{const P=get(r.player);['sot','keyPass','defSuccess'].forEach(k=>{if(r[k]!==null)P[k]=num(P[k])+num(r[k]);});});
  const years=[...new Set(ms.map(m=>normDate(m.date).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))];
  const targetYear=years.length===1?years[0]:recordYear;
  const roster=DB.roster.filter(r=>r.player && !isOwnGoalPlayer(r.player) && (!r.year || !targetYear || String(r.year)===targetYear));
  roster.forEach(r=>{
    const P=get(r.player), team=String(r.team||"").trim();
    if(team && P.teams[team]===undefined) P.teams[team]=0;
    if(team) P.rosterTeam=team;
    P.no=r.no;
  });

  const teamGames={};
  ms.forEach(m=>[m.home,m.away].forEach(team=>{ if(team) teamGames[team]=(teamGames[team]||0)+1; }));
  return Object.values(players).map(P=>{
    const main=Object.entries(P.teams).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]))[0];
    const mainTeam=(main&&main[1]>0)?main[0]:(P.rosterTeam||(main?main[0]:"-"));
    const games=playerOpportunityCount(P.player,ms,mainTeam);
    return Object.assign(P,{mainTeam,teamGames:games,attendanceRate:pct(P.att,games),winRate:pct(P.w,P.w+P.d+P.l)});
  });
}

/* ---------- V3.19: Matchday Story · Streak · Milestone · New Record · Achievement ---------- */
const V319_MILESTONES={
  att:[10,25,50,100,150,200,300],
  g:[10,25,50,75,100,150,200],
  a:[10,25,50,75,100],
  sv:[50,100,200,300,500],
  mom:[5,10,20,30,50]
};
const V319_ACHIEVEMENTS=[
  {id:'DEBUT',icon:'👟',name:'DEBUT',ko:'첫 출전',desc:'GGFC 공식 경기 첫 출전',test:s=>s.att>=1},
  {id:'REGULAR',icon:'🎽',name:'REGULAR',ko:'레귤러',desc:'통산 25경기 출전',test:s=>s.att>=25},
  {id:'FIFTY_CLUB',icon:'5️⃣',name:'FIFTY CLUB',ko:'50경기 클럽',desc:'통산 50경기 출전',test:s=>s.att>=50},
  {id:'CENTURY_CLUB',icon:'💯',name:'CENTURY CLUB',ko:'센추리 클럽',desc:'통산 100경기 출전',test:s=>s.att>=100},
  {id:'IRON_MAN',icon:'🦾',name:'IRON MAN',ko:'아이언맨',desc:'통산 200경기 출전',test:s=>s.att>=200},
  {id:'FIRST_GOAL',icon:'⚽',name:'FIRST GOAL',ko:'첫 골',desc:'GGFC 공식 경기 첫 득점',test:s=>s.g>=1},
  {id:'DOUBLE_DIGITS',icon:'🔟',name:'DOUBLE DIGITS',ko:'두 자릿수 득점',desc:'통산 10골',test:s=>s.g>=10},
  {id:'SNIPER',icon:'🎯',name:'SNIPER',ko:'스나이퍼',desc:'통산 25골',test:s=>s.g>=25},
  {id:'GOAL_MACHINE',icon:'🔥',name:'GOAL MACHINE',ko:'골 머신',desc:'통산 50골',test:s=>s.g>=50},
  {id:'GOAL_CENTURION',icon:'👑',name:'GOAL CENTURION',ko:'100골 클럽',desc:'통산 100골',test:s=>s.g>=100},
  {id:'CREATOR',icon:'🪄',name:'CREATOR',ko:'크리에이터',desc:'통산 10도움',test:s=>s.a>=10},
  {id:'PLAYMAKER',icon:'🎩',name:'PLAYMAKER',ko:'플레이메이커',desc:'통산 25도움',test:s=>s.a>=25},
  {id:'ASSIST_KING',icon:'🤝',name:'ASSIST KING',ko:'어시스트 킹',desc:'통산 50도움',test:s=>s.a>=50},
  {id:'SAFE_HANDS',icon:'🧤',name:'SAFE HANDS',ko:'세이프 핸즈',desc:'통산 50선방',test:s=>s.sv>=50},
  {id:'THE_WALL',icon:'🧱',name:'THE WALL',ko:'더 월',desc:'통산 100선방',test:s=>s.sv>=100},
  {id:'STAR_PLAYER',icon:'⭐',name:'STAR PLAYER',ko:'스타 플레이어',desc:'통산 MOM 5회',test:s=>s.mom>=5},
  {id:'SUPERSTAR',icon:'🌟',name:'SUPERSTAR',ko:'슈퍼스타',desc:'통산 MOM 10회',test:s=>s.mom>=10},
  {id:'WINNER',icon:'🏅',name:'WINNER',ko:'위너',desc:'통산 25승',test:s=>s.w>=25},
  {id:'CHAMPION',icon:'🏆',name:'CHAMPION',ko:'챔피언',desc:'통산 50승',test:s=>s.w>=50},
  {id:'DUAL_THREAT',icon:'⚡',name:'DUAL THREAT',ko:'듀얼 스렛',desc:'통산 20골 · 20도움',test:s=>s.g>=20&&s.a>=20}
];
let v319CareerCache={};
function v319DateMatches(cutoff,exclusive=false,start=''){
  const d=normDate(cutoff);
  return uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>{
    const md=normDate(m.date); if(!md||md<start)return false;
    return !d || (exclusive?md<d:md<=d);
  }));
}
function v319StoryDayMatches(date){
  const d=normDate(date);
  return uniqueRecordMatches((verifiedRecords().matches||[]).filter(m=>normDate(m.date)===d && (comp==='ALL'||matchCompetition(m)===comp)));
}
function v319CareerStatsMap(cutoff,exclusive=false,start=''){
  const d=normDate(cutoff), scope=start?'frame':'career';
  const key=[start,d,exclusive?'X':'I',(verifiedRecords().matches||[]).length,(verifiedRecords().attendance||[]).length,(verifiedRecords().goals||[]).length,playerSaveRows().length,(verifiedRecords().moms||[]).length].join('|');
  const cached=v319CareerCache[scope];
  if(cached?.key===key)return cached.map;
  const ms=v319DateMatches(d,exclusive,start), byId=new Map(ms.map(m=>[String(m.id),m])), ids=new Set(byId.keys()), out={};
  const get=name=>out[name]||(out[name]={player:name,att:0,w:0,d:0,l:0,g:0,a:0,sv:0,f:0,mom:0,pts:0});
  const seen=new Set();
  (verifiedRecords().attendance||[]).forEach(r=>{
    const name=String(r.player||'').trim(),id=String(r.id||''); if(!name||isOwnGoalPlayer(name)||!ids.has(id))return;
    const k=id+'|'+normalizePlayerMatchKey(name); if(seen.has(k))return;seen.add(k);
    const m=byId.get(id),P=get(name),res=matchResult(m,String(r.team||'').trim());P.att++;
    if(res==='W'){P.w++;P.pts+=3;}else if(res==='D'){P.d++;P.pts++;}else if(res==='L')P.l++;
    applyPersonalPointDeduction(P,m,String(r.team||'').trim());
  });
  (verifiedRecords().goals||[]).forEach(r=>{const name=String(r.player||'').trim(),id=String(r.id||'');if(!name||isOwnGoalPlayer(name)||!ids.has(id))return;const P=get(name);P.g+=num(r.g);P.a+=num(r.a);});
  playerSaveRows().forEach(r=>{const name=String(r.player||'').trim(),id=String(r.id||'');if(!name||isOwnGoalPlayer(name)||!ids.has(id))return;get(name).sv+=num(r.saves);});
  (verifiedRecords().fouls||[]).forEach(r=>{const name=String(r.player||'').trim(),id=String(r.id||'');if(!name||isOwnGoalPlayer(name)||!ids.has(id))return;get(name).f+=num(r.fouls);});
  (verifiedRecords().moms||[]).forEach(r=>{const name=String(r.player||'').trim(),id=String(r.id||'');if(!name||isOwnGoalPlayer(name)||!ids.has(id))return;get(name).mom+=num(r.mom);});
  if(!exclusive)v319CareerCache[scope]={key,map:out};
  return out;
}
function careerFrameStatsMap(cutoff){return v319CareerStatsMap(cutoff,false,abilityCareerStartDate());}
function v319AchievementList(stats){return V319_ACHIEVEMENTS.filter(a=>a.test(stats||{}));}
function playerAchievementCount(player,cutoff){return v319AchievementList(v319CareerStatsMap(cutoff)[player]||{}).length;}
function v319DayPlayerRows(date){
  const ms=v319StoryDayMatches(date),byId=new Map(ms.map(m=>[String(m.id),m])),ids=new Set(byId.keys()),out={};
  const get=name=>out[name]||(out[name]={player:name,teams:new Set(),matchIds:new Set(),w:0,d:0,l:0,g:0,a:0,sv:0,f:0,mom:0});
  const seen=new Set();
  (verifiedRecords().attendance||[]).forEach(r=>{
    const id=String(r.id||''),name=String(r.player||'').trim();if(!ids.has(id)||!name||isOwnGoalPlayer(name))return;
    const k=id+'|'+normalizePlayerMatchKey(name);if(seen.has(k))return;seen.add(k);
    const P=get(name),team=String(r.team||'').trim(),res=matchResult(byId.get(id),team);P.matchIds.add(id);if(team)P.teams.add(team);
    if(res==='W')P.w++;else if(res==='D')P.d++;else if(res==='L')P.l++;
  });
  (verifiedRecords().goals||[]).forEach(r=>{const id=String(r.id||''),name=String(r.player||'').trim();if(!ids.has(id)||!name||isOwnGoalPlayer(name))return;const P=get(name);P.g+=num(r.g);P.a+=num(r.a);});
  playerSaveRows().forEach(r=>{const id=String(r.id||''),name=String(r.player||'').trim();if(!ids.has(id)||!name||isOwnGoalPlayer(name))return;get(name).sv+=num(r.saves);});
  (verifiedRecords().fouls||[]).forEach(r=>{const id=String(r.id||''),name=String(r.player||'').trim();if(!ids.has(id)||!name||isOwnGoalPlayer(name))return;get(name).f+=num(r.fouls);});
  (verifiedRecords().moms||[]).forEach(r=>{const id=String(r.id||''),name=String(r.player||'').trim();if(!ids.has(id)||!name||isOwnGoalPlayer(name))return;get(name).mom+=num(r.mom);});
  return Object.values(out).map(P=>({...P,att:P.matchIds.size,teams:[...P.teams]}));
}
function v319PlayerDaySeries(player,cutoff){
  const name=String(player||'').trim(), ms=v319DateMatches(cutoff), byId=new Map(ms.map(m=>[String(m.id),m])), ids=new Set(byId.keys()), days=new Map(),seen=new Set();
  const get=date=>{if(!days.has(date))days.set(date,{date,w:0,d:0,l:0,g:0,a:0,mom:0,sv:0});return days.get(date);};
  (verifiedRecords().attendance||[]).forEach(r=>{
    const id=String(r.id||'');if(!ids.has(id)||normalizePlayerMatchKey(r.player)!==normalizePlayerMatchKey(name))return;
    const k=id+'|'+normalizePlayerMatchKey(name);if(seen.has(k))return;seen.add(k);
    const m=byId.get(id),D=get(normDate(m.date)),res=matchResult(m,String(r.team||'').trim());if(res==='W')D.w++;else if(res==='D')D.d++;else if(res==='L')D.l++;
  });
  const add=(rows,key,field)=>{(rows||[]).forEach(r=>{const id=String(r.id||'');if(!ids.has(id)||normalizePlayerMatchKey(r.player)!==normalizePlayerMatchKey(name))return;const m=byId.get(id);if(!m)return;get(normDate(m.date))[field]+=num(r[key]);});};
  add(verifiedRecords().goals,'g','g');add(verifiedRecords().goals,'a','a');add(verifiedRecords().moms,'mom','mom');add(playerSaveRows(),'saves','sv');
  return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function v319TailCount(rows,test){let n=0;for(let i=rows.length-1;i>=0;i--){if(!test(rows[i]))break;n++;}return n;}
function v319StreaksOnDate(date){
  const d=normDate(date), players=v319DayPlayerRows(d).map(x=>x.player), out=[];
  players.forEach(player=>{
    const rows=v319PlayerDaySeries(player,d);if(!rows.length||rows[rows.length-1].date!==d)return;
    const candidates=[
      {type:'득점',icon:'🔥',count:v319TailCount(rows,r=>r.g>0),min:2,text:'연속 득점'},
      {type:'공격P',icon:'⚡',count:v319TailCount(rows,r=>r.g+r.a>0),min:2,text:'연속 공격포인트'},
      {type:'무패',icon:'🛡️',count:v319TailCount(rows,r=>r.l===0),min:3,text:'연속 무패'},
      {type:'연승',icon:'🚀',count:v319TailCount(rows,r=>r.w>0&&r.d===0&&r.l===0),min:2,text:'연속 승리'},
      {type:'MOM',icon:'⭐',count:v319TailCount(rows,r=>r.mom>0),min:2,text:'연속 MOM'}
    ];
    candidates.filter(x=>x.count>=x.min).forEach(x=>out.push({...x,player}));
  });
  return out.sort((a,b)=>b.count-a.count||({MOM:5,'득점':4,'공격P':3,'연승':2,'무패':1}[b.type]||0)-({MOM:5,'득점':4,'공격P':3,'연승':2,'무패':1}[a.type]||0)||compareNamesKo(a.player,b.player));
}
function v319MilestonesOnDate(date){
  const d=normDate(date),before=v319CareerStatsMap(d,true),after=v319CareerStatsMap(d,false), players=new Set(v319DayPlayerRows(d).map(x=>x.player)),out=[];
  const meta={att:['출전','경기','👕'],g:['득점','골','⚽'],a:['도움','도움','🎯'],sv:['선방','선방','🧤'],mom:['MOM','회','⭐']};
  players.forEach(player=>{
    const prev=before[player]||{},cur=after[player]||{};
    Object.entries(V319_MILESTONES).forEach(([key,levels])=>levels.forEach(level=>{
      if(num(prev[key])<level&&num(cur[key])>=level){const [label,unit,icon]=meta[key];out.push({player,key,level,icon,label,text:'통산 '+level+(unit==='경기'?'경기':unit)+' 달성'});}
    }));
  });
  return out.sort((a,b)=>b.level-a.level||compareNamesKo(a.player,b.player));
}
function v319AchievementUnlocksOnDate(date){
  const d=normDate(date),before=v319CareerStatsMap(d,true),after=v319CareerStatsMap(d,false),players=new Set(v319DayPlayerRows(d).map(x=>x.player)),out=[];
  players.forEach(player=>{
    const prev=new Set(v319AchievementList(before[player]||{}).map(a=>a.id));
    v319AchievementList(after[player]||{}).filter(a=>!prev.has(a.id)).forEach(a=>out.push({player,...a}));
  });
  return out;
}
function v319MaxGroup(rows,keyFn,valueFn,filterFn=()=>true){
  const map=new Map();(rows||[]).filter(filterFn).forEach(r=>{const k=keyFn(r);if(!k)return;map.set(k,(map.get(k)||0)+num(valueFn(r)));});
  let best=null;map.forEach((value,key)=>{if(!best||value>best.value)best={key,value};});return best;
}
function v319NewRecordsOnDate(date){
  const d=normDate(date), day=v319StoryDayMatches(d), dayIds=new Set(day.map(m=>String(m.id))), beforeMatches=v319DateMatches(d,true), beforeIds=new Set(beforeMatches.map(m=>String(m.id))), out=[];
  const push=(icon,label,subject,value,previous,unit,player="")=>{if(value>0&&value>previous)out.push({icon,label,subject,value,previous,unit,player,text:(previous>0?'종전 '+previous+unit+' → ':'첫 기준 기록 · ')+value+unit});};
  const bestPlayerMetric=(rows,key,unit,icon,label)=>{
    const current=v319MaxGroup(rows,r=>dayIds.has(String(r.id))?String(r.id)+'|'+String(r.player||'').trim():'',r=>r[key],r=>!isOwnGoalPlayer(r.player));
    const previous=v319MaxGroup(rows,r=>beforeIds.has(String(r.id))?String(r.id)+'|'+String(r.player||'').trim():'',r=>r[key],r=>!isOwnGoalPlayer(r.player));
    if(current){const parts=current.key.split('|');push(icon,label,parts.slice(1).join('|'),current.value,previous?previous.value:0,unit,parts.slice(1).join('|'));}
  };
  bestPlayerMetric(verifiedRecords().goals,'g','골','⚽','한 경기 최다 득점');
  bestPlayerMetric(verifiedRecords().goals,'a','도움','🎯','한 경기 최다 도움');
  bestPlayerMetric(playerSaveRows(),'saves','선방','🧤','한 경기 최다 선방');
  const beforeTeamScores=beforeMatches.flatMap(m=>[{team:m.home,v:num(m.hs)},{team:m.away,v:num(m.as)}]),dayTeamScores=day.flatMap(m=>[{team:m.home,v:num(m.hs)},{team:m.away,v:num(m.as)}]);
  const prevTeam=Math.max(0,...beforeTeamScores.map(x=>x.v)),curTeam=dayTeamScores.sort((a,b)=>b.v-a.v)[0];if(curTeam)push('🚨','팀 한 경기 최다 득점',teamDisplayName(curTeam.team),curTeam.v,prevTeam,'골');
  const prevTotal=Math.max(0,...beforeMatches.map(m=>num(m.hs)+num(m.as))),curTotal=day.slice().sort((a,b)=>(num(b.hs)+num(b.as))-(num(a.hs)+num(a.as)))[0];if(curTotal)push('🎆','한 경기 최다 총득점',teamDisplayName(curTotal.home)+' vs '+teamDisplayName(curTotal.away),num(curTotal.hs)+num(curTotal.as),prevTotal,'골');
  const prevDiff=Math.max(0,...beforeMatches.map(m=>Math.abs(num(m.hs)-num(m.as)))),curDiff=day.slice().sort((a,b)=>Math.abs(num(b.hs)-num(b.as))-Math.abs(num(a.hs)-num(a.as)))[0];
  if(curDiff){const diff=Math.abs(num(curDiff.hs)-num(curDiff.as)),winner=num(curDiff.hs)>num(curDiff.as)?curDiff.home:num(curDiff.as)>num(curDiff.hs)?curDiff.away:'무승부';if(winner!=='무승부')push('📈','역대 최다 점수차 승리',teamDisplayName(winner),diff,prevDiff,'골 차');}
  return out.slice(0,6);
}
function v319UpcomingMilestone(player,stats){
  const meta={att:['출전','경기'],g:['득점','골'],a:['도움','도움'],sv:['선방','선방'],mom:['MOM','회']},candidates=[];
  Object.entries(V319_MILESTONES).forEach(([key,levels])=>{const cur=num(stats[key]),next=levels.find(x=>x>cur);if(next){const [label,unit]=meta[key];candidates.push({key,label,unit,current:cur,target:next,left:next-cur,ratio:cur/next});}});
  return candidates.sort((a,b)=>a.left-b.left||b.ratio-a.ratio)[0]||null;
}
function v319MatchdayStory(date){
  const d=normDate(date),rows=v319DayPlayerRows(d),matches=v319StoryDayMatches(d),milestones=v319MilestonesOnDate(d),records=v319NewRecordsOnDate(d),streaks=v319StreaksOnDate(d),unlocks=v319AchievementUnlocksOnDate(d),story=[];
  records.slice(0,2).forEach(x=>story.push({icon:x.icon,kicker:'NEW RECORD',player:x.player,title:x.subject,text:x.label+' · '+x.text}));
  milestones.slice(0,2).forEach(x=>story.push({icon:x.icon,kicker:'MILESTONE',player:x.player,title:x.player,text:x.text}));
  streaks.slice(0,2).forEach(x=>story.push({icon:x.icon,kicker:'STREAK',player:x.player,title:x.player,text:x.count+'경기일 '+x.text}));
  unlocks.slice(0,1).forEach(x=>story.push({icon:x.icon,kicker:'ACHIEVEMENT',player:x.player,title:x.player,text:x.name+' · '+x.ko+' 획득'}));
  if(rows.length){
    const scorer=rows.slice().sort((a,b)=>b.g-a.g||b.a-a.a||compareNamesKo(a.player,b.player))[0];if(scorer&&scorer.g>0)story.push({icon:'⚽',kicker:'TOP SCORER',player:scorer.player,title:scorer.player,text:d+' · '+scorer.g+'골'+(scorer.a?' · '+scorer.a+'도움':'')});
    const helper=rows.slice().sort((a,b)=>b.a-a.a||b.g-a.g||compareNamesKo(a.player,b.player))[0];if(helper&&helper.a>0&&(!scorer||helper.player!==scorer.player))story.push({icon:'🎯',kicker:'TOP ASSIST',player:helper.player,title:helper.player,text:d+' · '+helper.a+'도움'});
    const moms=rows.filter(r=>r.mom>0).sort((a,b)=>b.mom-a.mom||compareNamesKo(a.player,b.player));if(moms.length)story.push({icon:'⭐',kicker:'MOM',players:moms.slice(0,3).map(x=>x.player),title:moms.slice(0,3).map(x=>x.player).join(' · '),text:'오늘의 MOM '+moms.reduce((s,x)=>s+x.mom,0)+'회'});
  }
  if(matches.length){
    const big=matches.slice().sort((a,b)=>Math.abs(num(b.hs)-num(b.as))-Math.abs(num(a.hs)-num(a.as)))[0],diff=Math.abs(num(big.hs)-num(big.as));
    if(diff>0)story.push({icon:'🏟️',kicker:'MATCHDAY',title:teamDisplayName(big.home)+' '+num(big.hs)+' : '+num(big.as)+' '+teamDisplayName(big.away),text:'오늘 가장 큰 점수차 · '+diff+'골 차'});
  }
  return story.slice(0,8);
}
function storyPlayerLink(player,date){return playerCardLink(player,esc(player),{start:date,end:date,asOf:date,allCompetitions:true});}
function v319StoryItemHtml(x,date){
  const players=x.players||(x.player?[x.player]:[]);
  const title=players.length?players.map(name=>storyPlayerLink(name,date)).join(' '):esc(x.title);
  return '<article class="v319-story-item"><div class="v319-story-icon">'+esc(x.icon)+'</div><div><div class="v319-story-kicker">'+esc(x.kicker)+'</div><div class="v319-story-title">'+title+'</div><div class="v319-story-text">'+esc(x.text)+'</div></div></article>';
}
function v319InsightEmpty(text){return '<div class="v319-insight-empty">'+esc(text)+'</div>';}
function renderV319Story(selectedDate=dashDate){
  renderLongFormStories(normDate(selectedDate));
  const date=normDate(selectedDate),dateText=date?date.replace(/-/g,'.'):'—';
  const dateEls=['#matchdayStoryDate','#streakDate','#milestoneDate','#newRecordDate','#achievementUnlockDate'];dateEls.forEach(sel=>{const el=$(sel);if(el)el.textContent=dateText;});
  const story=$('#matchdayStory');if(story){const rows=v319MatchdayStory(date);story.innerHTML=rows.length?'<div class="v319-story-grid">'+rows.map(x=>v319StoryItemHtml(x,date)).join('')+'</div>':v319InsightEmpty('선택한 경기일에서 생성할 스토리가 없습니다.');}
  const streak=$('#streakBoard');if(streak){const rows=v319StreaksOnDate(date).slice(0,8);streak.innerHTML=rows.length?'<div class="v319-list">'+rows.map(x=>'<div class="v319-list-row"><span class="v319-list-icon">'+esc(x.icon)+'</span><div><b>'+storyPlayerLink(x.player,date)+'</b><small>'+esc(x.text)+'</small></div><strong>'+x.count+'일</strong></div>').join('')+'</div>':v319InsightEmpty('현재 이어지고 있는 주요 연속 기록이 없습니다.');}
  const milestone=$('#milestoneBoard');if(milestone){const rows=v319MilestonesOnDate(date);milestone.innerHTML=rows.length?'<div class="v319-list">'+rows.slice(0,8).map(x=>'<div class="v319-list-row"><span class="v319-list-icon">'+esc(x.icon)+'</span><div><b>'+storyPlayerLink(x.player,date)+'</b><small>'+esc(x.label)+' milestone</small></div><strong>'+x.level+'</strong></div>').join('')+'</div>':v319InsightEmpty('이 경기일에 새로 달성한 통산 마일스톤이 없습니다.');}
  const record=$('#newRecordBoard');if(record){const rows=v319NewRecordsOnDate(date);record.innerHTML=rows.length?'<div class="v319-list">'+rows.map(x=>'<div class="v319-list-row"><span class="v319-list-icon">'+esc(x.icon)+'</span><div><b>'+(x.player?storyPlayerLink(x.player,date):esc(x.subject))+'</b><small>'+esc(x.label)+'</small></div><strong>'+x.value+esc(x.unit)+'</strong></div>').join('')+'</div>':v319InsightEmpty('이 경기일에 경신된 역대 기록이 없습니다.');}
  const achieve=$('#achievementUnlockBoard');if(achieve){const rows=v319AchievementUnlocksOnDate(date);achieve.innerHTML=rows.length?'<div class="v319-achievement-grid">'+rows.slice(0,10).map(x=>'<div class="v319-achievement"><span>'+esc(x.icon)+'</span><div><b>'+esc(x.name)+'</b><small>'+storyPlayerLink(x.player,date)+' · '+esc(x.ko)+'</small></div></div>').join('')+'</div>':v319InsightEmpty('이 경기일에 새로 해금된 Achievement가 없습니다.');}
}
let insightDate='';
function renderInsights(){
  if(!renderCalculationCache)return withRenderCalculationCache(renderInsights);
  const dates=[...new Set(recordBaseMatches().map(m=>normDate(m.date)).filter(Boolean))].sort().reverse();
  if(!dates.includes(insightDate))insightDate=dates.includes(dashDate)?dashDate:(dates[0]||'');
  const select=document.getElementById('insightDate');
  select.innerHTML=dates.length?dates.map(date=>'<option value="'+esc(date)+'">'+esc(date)+'</option>').join(''):'<option value="">경기 기록 없음</option>';
  select.value=insightDate;select.disabled=!dates.length;
  select.onchange=()=>{insightDate=select.value;renderV319Story(insightDate);};
  document.getElementById('insightLatest').onclick=()=>{insightDate=dates[0]||'';select.value=insightDate;renderV319Story(insightDate);};
  renderV319Story(insightDate);
}
function v319AchievementHtml(player,cutoff,compact=false){
  const stats=v319CareerStatsMap(cutoff)[player]||{},list=v319AchievementList(stats),next=v319UpcomingMilestone(player,stats),chips=list.map(a=>'<span class="v319-badge" title="'+esc(a.desc)+'"><i>'+esc(a.icon)+'</i>'+esc(a.name)+'</span>').join('');
  if(compact)return '<span class="v319-badge-count" title="Achievement '+list.length+'개">🏅 '+list.length+'</span>';
  return '<div class="v319-player-achievements">'+(chips?'<div class="v319-badges">'+chips+'</div>':v319InsightEmpty('아직 해금된 Achievement가 없습니다.'))+(next?'<div class="v319-next-milestone"><b>NEXT MILESTONE</b><span>'+esc(next.label)+' '+next.current+' / '+next.target+(next.unit==='경기'?'경기':next.unit)+'</span><div><i style="width:'+Math.max(2,Math.min(100,next.ratio*100))+'%"></i></div></div>':'')+'</div>';
}
function playerListAchievements(player,cutoff){
  const list=v319AchievementList(v319CareerStatsMap(cutoff)[player]||{});
  return '<details class="player-list-achievements"><summary>ACHIEVEMENT · '+list.length+'</summary><div class="v319-badges">'+(list.length?list.map(a=>'<span class="v319-badge" title="'+esc(a.desc)+'">'+esc(a.icon+' '+a.name)+'</span>').join(''):'<span class="muted">달성 기록 없음</span>')+'</div></details>';
}

function renderPlayerAchievementBoard(players,cutoff){
  const box=$('#playerAchievementBoard');if(!box)return;
  const rows=(players||[]).map(p=>{const stats=v319CareerStatsMap(cutoff)[p.player]||{},list=v319AchievementList(stats);return {player:p.player,count:list.length,list};}).sort((a,b)=>b.count-a.count||compareNamesKo(a.player,b.player));
  box.innerHTML=rows.length?'<div class="v319-player-achievement-grid">'+rows.map(r=>'<article class="v319-player-achievement-card"><header>'+playerCardLink(r.player,'<b>'+esc(r.player)+'</b>',{asOf:cutoff,allCompetitions:true})+'<span>🏅 '+r.count+'</span></header><div class="v319-badges">'+(r.list.length?r.list.slice(-6).reverse().map(a=>'<span class="v319-badge" title="'+esc(a.desc)+'"><i>'+esc(a.icon)+'</i>'+esc(a.name)+'</span>').join(''):'<span class="muted">첫 Achievement를 기다리는 중</span>')+'</div></article>').join('')+'</div>':v319InsightEmpty('표시할 선수가 없습니다.');
}
// Career frame progression is cosmetic: no OVR, ability or match-stat writes.
const CAREER_FRAME_METRICS=[
  {key:'att',label:'누적 출전',unit:'경기'}, {key:'g',label:'누적 득점',unit:'골'},
  {key:'a',label:'누적 도움',unit:'도움'}, {key:'sv',label:'누적 선방',unit:'선방'},
  {key:'mom',label:'누적 MOM',unit:'회'}, {key:'w',label:'누적 승리',unit:'승'}
];
const CAREER_FRAME_TIERS=[
  {id:'IRON',name:'IRON',title:'커리어의 시작',thresholds:null,design:'classic'},
  {id:'BRONZE',name:'BRONZE',title:'첫 번째 커리어 발자취',thresholds:[20,10,10,40,2,10],design:'classic'},
  {id:'SILVER',name:'SILVER',title:'쌓여 가는 존재감',thresholds:[50,25,25,100,5,25],design:'stadium'},
  {id:'GOLD',name:'GOLD',title:'팀을 빛내는 커리어',thresholds:[100,50,50,200,10,50],design:'aurum'},
  {id:'PLATINUM',name:'PLATINUM',title:'꾸준함으로 증명한 클래스',thresholds:[125,62,62,275,13,62],design:'neon'},
  {id:'DIAMOND',name:'DIAMOND',title:'단단하게 빛나는 존재감',thresholds:[150,75,75,350,17,75],design:'diamond'},
  {id:'MASTER',name:'MASTER',title:'경험으로 완성한 커리어',thresholds:[175,87,87,425,21,87],design:'ruby'},
  {id:'CHALLENGE',name:'CHALLENGE',title:'GGFC에 남긴 발자취',thresholds:[200,100,100,500,25,100],design:'sapphire'}
];
let careerFrameSettingsDirty=false;
let analysisStartSettingsDirty=false;
let careerFrameCardContext=null;
function validateCareerFrameThresholds(value,counts={}){
  const tiers=CAREER_FRAME_TIERS.slice(1),required=tiers.map(t=>counts[t.id]??1);
  if(required.some(n=>!Number.isInteger(n)||n<1||n>6))return '충족 조건 수는 1~6개여야 합니다.';
  if(required.some((n,i)=>i>0&&required[i-1]>n))return '상위 등급의 충족 조건 수는 하위 등급 이상이어야 합니다.';
  for(const tier of tiers){
    if(!Array.isArray(value?.[tier.id])||value[tier.id].length!==CAREER_FRAME_METRICS.length)return '모든 등급의 여섯 조건을 입력해 주세요.';
    for(const n of value[tier.id])if(!Number.isInteger(n)||n<1||n>1000000)return '조건은 1~1,000,000 사이의 정수로 입력해 주세요.';
  }
  for(let i=0;i<CAREER_FRAME_METRICS.length;i++){
    if(tiers.some((t,j)=>j>0&&value[tiers[j-1].id][i]>value[t.id][i]))return CAREER_FRAME_METRICS[i].label+' 조건은 상위 등급일수록 같거나 커야 합니다.';
  }
  return '';
}
function careerFrameTiers(){
  const source=DB.settings||{},stored=source.careerFrameThresholds||{},counts=source.careerFrameRequiredCounts||{},designs=source.careerFrameDesigns||{};
  const valid=a=>Array.isArray(a)&&a.length===6&&a.every(n=>Number.isInteger(n)&&n>=1&&n<=1000000);
  const thresholds={};
  for(const t of CAREER_FRAME_TIERS.slice(1))if(valid(stored[t.id]))thresholds[t.id]=stored[t.id].slice();
  // Read old settings without overwriting them. Preserve custom BRONZE/SILVER/GOLD/LEGEND values.
  if(!thresholds.CHALLENGE&&valid(stored.LEGEND))thresholds.CHALLENGE=stored.LEGEND.slice();
  if(!thresholds.BRONZE&&thresholds.SILVER)thresholds.BRONZE=CAREER_FRAME_TIERS[1].thresholds.map((n,i)=>Math.max(1,Math.min(n,Math.floor(thresholds.SILVER[i]/2))));
  for(const id of ['BRONZE','SILVER','GOLD','CHALLENGE'])if(!thresholds[id])thresholds[id]=CAREER_FRAME_TIERS.find(t=>t.id===id).thresholds.slice();
  ['PLATINUM','DIAMOND','MASTER'].forEach((id,j)=>{
    if(!thresholds[id])thresholds[id]=thresholds.GOLD.map((n,i)=>Math.floor(n+(thresholds.CHALLENGE[i]-n)*(j+1)/4));
  });
  const count=id=>Number.isInteger(counts[id])&&counts[id]>=1&&counts[id]<=6?counts[id]:1;
  const upperCount=counts.CHALLENGE??counts.LEGEND??count('GOLD');
  return CAREER_FRAME_TIERS.map(t=>{
    let required=count(t.id);
    if(counts[t.id]===undefined&&['PLATINUM','DIAMOND','MASTER','CHALLENGE'].includes(t.id))required=upperCount;
    const oldDesign=t.id==='IRON'?designs.NORMAL:t.id==='CHALLENGE'?designs.LEGEND:null;
    const chosen=designs[t.id]||oldDesign||(t.id==='IRON'?source.playerCardDesign:null)||t.design;
    return {...t,required,thresholds:t.thresholds?thresholds[t.id]:null,design:Object.hasOwn(CARD_DESIGN_LABELS,chosen)?chosen:t.design};
  });
}
function careerDesignLabel(id){return CARD_DESIGN_LABELS[id]||CARD_DESIGN_LABELS.classic;}
function renderCareerFrameSettings(tiers=careerFrameTiers(),force=false){
  const fields=document.getElementById('careerFrameSettingsFields');if(!fields)return;
  const start=document.getElementById('careerFrameStartNote');
  if(start)start.textContent='등급 집계 시작일 '+abilityCareerStartDate()+' · 능력치 계산 기준에서 변경할 수 있습니다. 각 등급에서 지정한 개수만큼 조건을 충족하면 승급합니다.';
  if(careerFrameSettingsDirty&&admin&&!force)return;
  if(!admin)careerFrameSettingsDirty=false;
  invalidateCareerPreview();
  const previewDate=document.getElementById('careerFramePreviewDate');if(previewDate&&!previewDate.value)previewDate.value=recordDates()[0]||'';
  fields.innerHTML=tiers.map(tier=>'<fieldset class="career-frame-settings-tier"><legend>'+tier.name+'</legend><div class="career-tier-options"><label>카드 디자인<select id="frame-design-'+tier.id+'" data-frame-design="'+tier.id+'"'+(!admin?' disabled':'')+'>'+Object.entries(CARD_DESIGN_LABELS).map(([id,label])=>'<option value="'+id+'"'+(id===tier.design?' selected':'')+'>'+label+'</option>').join('')+'</select></label><button type="button" class="btn" data-frame-preview="'+tier.id+'"'+(!admin?' disabled':'')+'>디자인 미리보기</button>'+(tier.thresholds?'<label>승급에 필요한 조건 수 <select id="frame-count-'+tier.id+'"'+(!admin?' disabled':'')+'>'+[1,2,3,4,5,6].map(n=>'<option value="'+n+'"'+(n===(tier.required||1)?' selected':'')+'>'+n+'개'+(n===1?' (하나만)':n===6?' (모두)':' 이상')+'</option>').join('')+'</select></label>':'<p class="note">기본 등급 · 승급 조건 없음</p>')+'</div>'+(tier.thresholds?'<div class="career-frame-settings-inputs">'+CAREER_FRAME_METRICS.map((metric,i)=>'<label for="frame-'+tier.id+'-'+metric.key+'">'+metric.label+' ('+metric.unit+')<input id="frame-'+tier.id+'-'+metric.key+'" data-frame-tier="'+tier.id+'" data-frame-metric="'+i+'" type="number" min="1" max="1000000" step="1" required value="'+tier.thresholds[i]+'"'+(!admin?' disabled':'')+'></label>').join('')+'</div>':'')+'</fieldset>').join('');
  ['careerFrameSettingsSave','careerFrameSettingsDefault','careerFrameSettingsCancel','careerFrameSettingsPreview'].forEach(id=>{const button=document.getElementById(id);if(button)button.disabled=!admin;});
  const status=document.getElementById('careerFrameSettingsStatus');if(status)status.textContent='8단계 등급 기준과 카드 디자인입니다. 같은 기준을 여러 등급에 지정하면 충족한 가장 높은 등급이 적용됩니다.';
}
function readCareerFrameSettingsForm(){
  const thresholds={},counts={},designs={};
  CAREER_FRAME_TIERS.forEach(tier=>{
    designs[tier.id]=document.getElementById('frame-design-'+tier.id)?.value||tier.design;
    if(!tier.thresholds)return;
    thresholds[tier.id]=CAREER_FRAME_METRICS.map(metric=>{const raw=document.getElementById('frame-'+tier.id+'-'+metric.key)?.value.trim();return raw?Number(raw):NaN;});
    counts[tier.id]=Number(document.getElementById('frame-count-'+tier.id)?.value);
  });
  return {thresholds,counts,designs};
}
function saveCareerFrameSettings(){
  const status=document.getElementById('careerFrameSettingsStatus');
  if(!admin||!GGFC.canEdit()){if(status)status.textContent='관리자 인증과 서버 연결을 확인해 주세요.';return false;}
  const {thresholds,counts,designs}=readCareerFrameSettingsForm();
  const error=validateCareerFrameThresholds(thresholds,counts)||(!CAREER_FRAME_TIERS.every(t=>Object.hasOwn(CARD_DESIGN_LABELS,designs[t.id]))?'카드 디자인을 다시 선택해 주세요.':'');
  if(error){status.textContent=error;return false;}
  DB.settings=DB.settings||{};
  const keys=['careerFrameThresholds','careerFrameRequiredCounts','careerFrameDesigns'],previous=keys.map(k=>DB.settings[k]);
  [thresholds,counts,designs].forEach((value,i)=>DB.settings[keys[i]]=value);
  try{const result=save();if(!result?.cloudPending)throw result?.error||new Error('공유 저장을 시작하지 못했습니다.');}
  catch(error){keys.forEach((k,i)=>{if(previous[i]===undefined)delete DB.settings[k];else DB.settings[k]=previous[i];});status.textContent='저장 실패: '+error.message;return false;}
  careerFrameSettingsDirty=false;cardDesignSettingsDirty=false;renderAll();
  status.textContent='등급 기준과 8개 등급별 디자인을 적용했습니다. 상단의 공유 저장 완료 표시를 확인해 주세요.';
  toast('등급 기준과 카드 디자인을 적용했습니다. 공유 저장 상태를 확인해 주세요.');return true;
}
function careerFrameState(stats,tiers=careerFrameTiers()){
  const values=CAREER_FRAME_METRICS.map(m=>Math.max(0,num(stats?.[m.key])));
  let index=0;
  tiers.forEach((tier,i)=>{if(tier.thresholds&&tier.thresholds.filter((target,j)=>values[j]>=target).length>=tier.required)index=i;});
  const tier=tiers[index],next=tiers[index+1]||null;
  const routes=CAREER_FRAME_METRICS.map((metric,i)=>({...metric,value:values[i],target:next?.thresholds[i]||null,remaining:next?Math.max(0,next.thresholds[i]-values[i]):0}));
  const earned=tier.thresholds?CAREER_FRAME_METRICS.filter((m,i)=>values[i]>=tier.thresholds[i]).map(m=>m.label):[];
  return {tier,next,routes,earned};
}
function careerFrameListHtml(state){
  if(!state)return '';
  const count=state.next?.required||1;
  const ratios=state.routes.map(r=>r.target?Math.min(1,r.value/r.target):1).sort((a,b)=>b-a);
  const percent=state.next?Math.floor(ratios.slice(0,count).reduce((a,b)=>a+b,0)/count*100):100;
  return '<div class="career-list-progress" title="등급 집계 시작일부터 조회 종료일까지 · 다음 등급에 필요한 상위 '+count+'개 조건 달성률의 평균"><span class="career-list-grade" data-tier="'+state.tier.id+'">'+state.tier.name+'</span><small>'+(state.next?state.next.name+' '+percent+'% · '+state.routes.filter(r=>r.remaining===0).length+'/'+count+'개 충족':'최고 등급 · 100%')+'</small><progress max="100" value="'+percent+'" aria-label="승급 진행률 '+percent+'%"></progress></div>';
}
function invalidateCareerPreview(){
  const box=document.getElementById('careerFramePreview');if(box){box.innerHTML='';box.hidden=true;}
}
function previewCareerFrameSettings(){
  const box=document.getElementById('careerFramePreview');if(!admin||!box)return;
  const {thresholds,counts,designs}=readCareerFrameSettingsForm(),error=validateCareerFrameThresholds(thresholds,counts);
  box.hidden=false;
  if(error){box.textContent=error;return;}
  const input=document.getElementById('careerFramePreviewDate');
  const cutoff=normDate(input.value)||recordDates()[0]||'';input.value=cutoff;
  const proposed=CAREER_FRAME_TIERS.map(t=>({...t,required:counts[t.id]||1,design:designs[t.id],thresholds:t.thresholds?thresholds[t.id]:null}));
  const current=careerFrameTiers(),stats=careerFrameStatsMap(cutoff);
  const names=[...new Set([...Object.keys(stats),...(DB.roster||[]).map(r=>r.player)].filter(n=>n&&!isOwnGoalPlayer(n)))].sort(compareNamesKo);
  const changes=names.map(name=>({name,before:careerFrameState(stats[name],current).tier,after:careerFrameState(stats[name],proposed).tier})).filter(x=>x.before.id!==x.after.id||x.before.design!==x.after.design);
  const rank=tier=>CAREER_FRAME_TIERS.findIndex(t=>t.id===tier.id),up=changes.filter(x=>rank(x.after)>rank(x.before)).length,down=changes.filter(x=>rank(x.after)<rank(x.before)).length,skinOnly=changes.length-up-down;
  box.innerHTML='<p><b>'+esc(cutoff||'최신 기록')+' 기준 · 등급 집계 시작일 '+abilityCareerStartDate()+' · '+names.length+'명 비교</b><br>승급 '+up+'명 · 하향 '+down+'명 · 디자인만 변경 '+skinOnly+'명 · 변경 없음 '+(names.length-changes.length)+'명</p><p class="note">저장 전 비교입니다. 실제 등급과 능력치는 변경되지 않습니다. 선수카드는 현재 저장된 기준으로 열립니다.</p>'+(changes.length?tbl([{t:'선수'},{t:'현재 등급 / 디자인'},{t:'변경 후 등급 / 디자인'},{t:'변경'}],changes.map(x=>[playerCardLink(x.name,esc(x.name),{asOf:cutoff,end:cutoff,allCompetitions:true}),esc(x.before.name+' / '+careerDesignLabel(x.before.design)),esc(x.after.name+' / '+careerDesignLabel(x.after.design)),rank(x.after)>rank(x.before)?'승급':rank(x.after)<rank(x.before)?'하향':'디자인'])):'<p>등급이나 디자인이 바뀌는 선수가 없습니다.</p>');
}
function renderCareerFrame(player,cutoff){
  careerFrameCardContext={player,cutoff};
  const stats=careerFrameStatsMap(cutoff)[player]||{},state=careerFrameState(stats);
  const card=document.querySelector('#playerCardContainer .ggfc-player-card');
  if(card){card.dataset.careerTier=state.tier.id;applyPlayerCardDesign(card);}
  const badge=document.getElementById('playerCardFrameBadge');
  if(badge){badge.textContent=state.tier.name;badge.title=state.tier.title;}
  const box=document.getElementById('playerCardFrameProgress');
  if(!box)return;
  const date=normDate(cutoff)||'전체 기록';
  const next=state.next?'<p class="career-frame-next"><b>'+state.next.name+'</b>까지 아래 6개 조건 중 <b>'+state.next.required+'개</b>를 달성하세요. (현재 '+state.routes.filter(r=>r.remaining===0).length+'개 충족)</p><div class="career-frame-routes">'+state.routes.map(route=>{
    return '<div class="career-frame-route"><span>'+route.label+'</span><b>'+route.value+' / '+route.target+' '+route.unit+'</b><progress max="'+route.target+'" value="'+Math.min(route.value,route.target)+'" aria-label="'+route.label+' '+route.value+' / '+route.target+'"></progress><small>'+route.remaining+' '+route.unit+' 남음</small></div>';
  }).join('')+'</div>':'<p class="career-frame-complete">최고 등급 CHALLENGE 달성 · 앞으로 쌓는 기록도 통산 업적에 계속 반영됩니다.</p>';
  const rules=careerFrameTiers().slice(1).map(tier=>'<li><b>'+tier.name+' ('+tier.required+'개)</b><span>'+CAREER_FRAME_METRICS.map((m,i)=>m.label.replace('누적 ','')+' '+tier.thresholds[i]+m.unit).join(' / ')+'</span></li>').join('');
  box.dataset.careerTier=state.tier.id;
  box.innerHTML='<header><span>CAREER FRAME</span><strong>'+state.tier.name+'</strong></header><p class="career-frame-title">'+state.tier.title+'</p><p class="career-frame-basis">'+esc(date)+' 기준 · 등급 집계 시작일 '+abilityCareerStartDate()+'</p><p class="career-frame-earned">'+(state.earned.length?'현재 등급 달성 근거: '+state.earned.join(' · '):'아직 BRONZE 기준에 도달하지 않았습니다.')+'</p>'+next+'<details class="career-frame-rules"><summary>등급 기준 전체 보기</summary><p>IRON은 기본 등급입니다. 각 등급은 관리자가 정한 충족 조건 수를 만족하면 적용됩니다. 누적 업적 개수나 능력치 점수는 사용하지 않습니다.</p><ul>'+rules+'</ul><p>출전은 경기 ID당 1회입니다. 같은 날 여러 경기에 출전하면 경기 수만큼 집계합니다. 등급 집계 시작일 이후부터 카드 기준일까지 모든 대회의 기록을 사용합니다. 시작일 당일 경기부터 포함하며, 과거 날짜 조회와 기록 정정 시 해당 기록에 맞춰 다시 계산합니다. 프레임은 OVR·능력치에 영향을 주지 않습니다.</p></details>';
}
function renderPlayerCardAchievements(player,cutoff){
  const box=$('#playerCardAchievements');if(box)box.innerHTML=v319AchievementHtml(player,cutoff,false);
  renderCareerFrame(player,cutoff);
}

function sharedRanks(list,valueFn){
  let previous, rank=0;
  return list.map((item,i)=>{
    const value=valueFn(item);
    if(i===0 || value!==previous) rank=i+1;
    previous=value;
    return rank;
  });
}
function dashboardTop20(players,kind){
  const list=players.filter(p=>kind==='attendance'?p.teamGames>0:num(p[kind])>0).slice();
  list.sort(kind==='attendance'?(a,b)=>b.attendanceRate-a.attendanceRate||compareNamesKo(a.player,b.player):(a,b)=>num(b[kind])-num(a[kind])||a.att-b.att||compareNamesKo(a.player,b.player));
  return {rows:list.slice(0,20),remaining:Math.max(0,list.length-20),total:list.length};
}
function dashboardRankingPlayer(p,i,ranking,info){
  return playerCardLink(p.player,'<b>'+esc(p.player)+'</b>',info)+(i===19&&ranking.remaining>0?' <span class="ranking-more" title="TOP 20 외 랭킹 대상 선수 '+ranking.remaining+'명">외 '+ranking.remaining+'명</span>':'');
}
function dashboardRankingScopeText(info){
  const wholeHalf=(info.mode==='H1'||info.mode==='H2')&&(!info.segment||info.segment==='ALL');
  return (wholeHalf?info.year+'년 '+(info.mode==='H2'?'하반기':'상반기')+' 전체 라운드 누적 기록':info.label+' · 선택 범위 누적 기록')+' · '+recordRoundRangeLabel(info.list)+' · '+info.list.length+'경기'+(comp!=='ALL'?' · '+comp:'')+' · 등록된 경기 기준';
}
function renderDashboardQueryRankings(info){
  // 관리자는 선택 범위, 회원은 선택 경기일의 반기 전체를 동일하게 적용한다.
  info=dashboardRankingInfo(info);
  const list=info.list||[], period=info.label+" · "+list.length+"경기 기준";
  if($("#dashScorerQueryNote")) $("#dashScorerQueryNote").textContent=period+" · 득점 ↓ · 경기수 ↑ · 동률이면 이름순";
  if($("#dashAttendanceQueryNote")) $("#dashAttendanceQueryNote").textContent=period+" · 출석률은 경기일별 소속팀의 참가 가능 경기 수 대비 실제 출전 횟수입니다. 출석률이 같으면 경기수·득점과 관계없이 이름순";

  if($("#dashPlayerPointQueryNote")) $("#dashPlayerPointQueryNote").textContent=period+" · 실제 출석 경기의 승점 합계 − 해당 경기·팀의 승점삭감 · 승점·경기수·득점 동률이면 이름순";
  if($("#dashTeamFoulQueryNote")) $("#dashTeamFoulQueryNote").textContent=period+" · 누적 파울 ↑ · 경기수 ↓ · 동률이면 팀 이름순. 팀파울 = 개인파울 합계 + 추가 파울 (구양식은 기존 규칙 유지)";

  const players=queryPlayerStats(list);
  const scorerRanking=dashboardTop20(players,'g'),scorers=scorerRanking.rows;
  $("#dashScorers").innerHTML=tbl(
    [{t:"#"},{t:"선수"},{t:"경기",n:1},{t:"득점",n:1}],
    scorers.map((p,i)=>['<span class="rank'+(i<3?' top':'')+'">'+(i+1)+'</span>',dashboardRankingPlayer(p,i,scorerRanking,info),p.att,'<b>'+p.g+'</b>'])
  );

  const attendanceRanking=dashboardTop20(players,'attendance'),attendance=attendanceRanking.rows;
  const attendanceRanks=sharedRanks(attendance,p=>p.attendanceRate);
  $("#dashAttendanceRank").innerHTML=tbl(
    [{t:"#"},{t:"선수"},{t:"출석",n:1},{t:"팀 경기",n:1},{t:"출석률",n:1}],
    attendance.map((p,i)=>['<span class="rank'+(attendanceRanks[i]<=3?' top':'')+'">'+attendanceRanks[i]+'</span>',dashboardRankingPlayer(p,i,attendanceRanking,info),p.att,p.teamGames,'<b>'+p.attendanceRate+'%</b>'])
  );

  const assistRanking=dashboardTop20(players,'a');
  $('#dashAssists').innerHTML=tbl([{t:'#'},{t:'선수'},{t:'경기',n:1},{t:'도움',n:1}],assistRanking.rows.map((p,i)=>['<span class="rank'+(i<3?' top':'')+'">'+(i+1)+'</span>',dashboardRankingPlayer(p,i,assistRanking,info),p.att,'<b>'+p.a+'</b>']));
  $('#dashAssistQueryNote').textContent=period+' · 도움 ↓ · 경기수 ↑ · 동률이면 이름순';
  $('#dashRankingScope').textContent=dashboardRankingScopeText(info);

  const ranking=halfTeamRanking(info), {teams,ranks:teamPointRanks,scope}=ranking;
  const basis=scope.label+' · '+recordRoundRangeLabel(scope.list)+' · '+scope.list.length+'경기';
  if($("#dashTeamPointPeriod")) $("#dashTeamPointPeriod").textContent=basis;
  if($("#dashTeamPointQueryNote")) $("#dashTeamPointQueryNote").textContent='대표승점 → 누적 참석수 → 누적 승점 순으로 정렬합니다. 현재 선택한 기간의 누적값입니다. 완료된 대표승점 구간 점수에 조회 범위의 개별승점 구간 경기 승점을 매 경기 합산합니다. 참석수는 같은 날·같은 팀·같은 선수를 1명으로 계산하며 다른 날짜의 참석은 합산합니다. 누적 승점은 승 3점·무 1점·패 0점의 합계에서 선택 기간의 승점삭감을 차감합니다. 개별승점 구간은 기존 승점삭감을 포함한 경기 승점을 합산하고 감점액을 한 번 더 빼지 않습니다. 확정된 대표승점 구간은 재확정 전까지 유지됩니다. 세 기준이 같으면 공동순위입니다.';
  $("#dashTeamPointRank").innerHTML=tbl(
    [{t:"#"},{t:"팀"},{t:"대표승점",n:1},{t:"누적 참석수",n:1},{t:"누적 승점",n:1},{t:"득실차",n:1}],
    teams.map((t,i)=>['<span class="rank'+(teamPointRanks[i]<=3?' top':'')+'">'+teamPointRanks[i]+'</span>',teamChip(t.team),'<span class="rep-point'+(t.representative?'':' zero')+'">'+t.representative+'</span>','<b>'+t.attendance+'</b>','<b>'+t.pts+'</b>',(t.gf-t.ga>0?'+':'')+(t.gf-t.ga)])
  );
  highlightOverviewLeaders(document.getElementById('dashTeamPointRank'));
  ['dashScorers','dashAttendanceRank','dashTeamPointRank'].forEach(id=>document.querySelectorAll('#'+id+' .team-chip').forEach(chip=>{const name=chip.textContent.trim();chip.setAttribute('aria-label',name);chip.title=name;}));
  renderRepresentativePointBreakdown(ranking.detail,scope);

  const playerPointsAll=players.filter(p=>p.att>0).sort((a,b)=>b.pts-a.pts || b.att-a.att || b.g-a.g || compareNamesKo(a.player,b.player));
  const playerPoints=playerPointsAll.slice(0,5);
  const playerPointRanks=sharedRanks(playerPoints,p=>p.pts);
  let tiedBeyond=0;
  if(playerPoints.length===5){
    const fifthPts=playerPoints[4].pts;
    tiedBeyond=playerPointsAll.slice(5).filter(p=>p.pts===fifthPts).length;
  }
  $("#dashPlayerPointRank").innerHTML=tbl(
    [{t:"#"},{t:"선수"},{t:"경기",n:1},{t:"승점",n:1}],
    playerPoints.map((p,i)=>{
      const extra=(i===4 && tiedBeyond>0)?' <span class="muted" style="font-size:12px">외 '+tiedBeyond+'명</span>':'';
      return ['<span class="rank'+(playerPointRanks[i]<=3?' top':'')+'">'+playerPointRanks[i]+'</span>',playerCardLink(p.player,'<b>'+esc(p.player)+'</b>',info)+extra,p.att,'<b>'+p.pts+'</b>'];
    })
  );

  const foulTeams=statsFromMatches(list).sort((a,b)=>a.f-b.f || b.p-a.p || compareNamesKo(teamDisplayName(a.team),teamDisplayName(b.team)) || compareNamesKo(a.team,b.team));
  const foulRanks=sharedRanks(foulTeams,t=>t.f);
  $("#dashTeamFoulRank").innerHTML=tbl(
    [{t:"#"},{t:"팀"},{t:"경기",n:1},{t:"파울",n:1}],
    foulTeams.map((t,i)=>['<span class="rank'+(foulRanks[i]<=3?' top':'')+'">'+foulRanks[i]+'</span>',teamChip(t.team),t.p,'<b>'+t.f+'</b>'])
  );
}
function headToHeadTeams(list){
  const fromMatches=[...new Set((list||[]).flatMap(m=>[m.home,m.away]).filter(Boolean))];
  const known=LEAGUE_TEAM_DISPLAY_PRIORITY.filter(t=>fromMatches.includes(t));
  const extras=fromMatches.filter(t=>!known.includes(t)).sort((a,b)=>teamDisplayName(a).localeCompare(teamDisplayName(b),"ko"));
  return known.concat(extras);
}
function headToHeadTeamHtml(team,header){
  const logo=teamLogo(team), name=teamDisplayName(team);
  const icon=logo?'<img src="'+logo+'" alt="'+esc(name)+' 로고">':'<span class="h2h-fallback">'+teamInitials(team)+'</span>';
  return header
    ? '<div class="headtohead-team-head">'+icon+'<span>'+esc(name)+'</span></div>'
    : '<div class="headtohead-row-team">'+icon+'<span>'+esc(name)+'</span></div>';
}
function renderHeadToHead(info){
  const box=$("#dashHeadToHead"); if(!box) return;
  info=info||h2hQueryInfo();
  const list=uniqueRecordMatches(info.list||[]), teams=headToHeadTeams(list);
  const period=$("#dashHeadToHeadPeriod");
  if(period) period.textContent=info.label+(list.length?' · '+list.length+'경기':'');
  if(teams.length<2){ box.innerHTML='<div class="empty">상대전적을 계산할 팀간 경기 기록이 부족합니다.</div>'; return; }
  const matrix={};
  teams.forEach(a=>{ matrix[a]={}; teams.forEach(b=>matrix[a][b]={w:0,d:0,l:0}); });
  list.forEach(m=>{
    if(!m.home||!m.away||!matrix[m.home]||!matrix[m.away]) return;
    const hr=matchResult(m,m.home), ar=matchResult(m,m.away);
    if(hr==="W") matrix[m.home][m.away].w++; else if(hr==="D") matrix[m.home][m.away].d++; else if(hr==="L") matrix[m.home][m.away].l++;
    if(ar==="W") matrix[m.away][m.home].w++; else if(ar==="D") matrix[m.away][m.home].d++; else if(ar==="L") matrix[m.away][m.home].l++;
  });
  const head='<thead><tr><th>팀 명</th>'+teams.map(t=>'<th>'+headToHeadTeamHtml(t,true)+'</th>').join('')+'</tr></thead>';
  const body='<tbody>'+teams.map(row=>'<tr><th>'+headToHeadTeamHtml(row,false)+'</th>'+teams.map(col=>{
    if(row===col) return '<td class="headtohead-cell diagonal">-</td>';
    const x=matrix[row][col];
    return '<td class="headtohead-cell"><span class="w">'+x.w+'승</span> <span class="d">'+x.d+'무</span> <span class="l">'+x.l+'패</span></td>';
  }).join('')+'</tr>').join('')+'</tbody>';
  box.innerHTML='<table class="headtohead-table" aria-label="팀간 상대전적 승패표">'+head+body+'</table>';
}

function recordAttendanceBlock(list){
  const ids=new Set(list.map(m=>m.id)), byTeam={};
  verifiedRecords().attendance.filter(a=>ids.has(a.id)).forEach(a=>{
    if(!a.team||!a.player) return;
    const arr=byTeam[a.team]||(byTeam[a.team]=[]);
    if(!arr.includes(a.player)) arr.push(a.player);
  });
  list.forEach(m=>[m.home,m.away].filter(Boolean).forEach(t=>{if(squadAtMatch(m,t)&&!byTeam[t])byTeam[t]=[];}));
  if(!Object.keys(byTeam).length) return '';

  const date=normDate((list[0]||{}).date), membership=leagueMembership(date);
  const teamGroup=team=>{
    if(membership[team]) return membership[team];
    for(const m of list){
      if(m.home!==team && m.away!==team) continue;
      const g=matchTeamGroup(m,team); if(g) return g;
      const ground=matchGround(m); if(ground) return ground;
    }
    return "A";
  };
  const grouped={A:[],B:[]};
  Object.entries(byTeam).forEach(([team,players])=>grouped[teamGroup(team)==="B"?"B":"A"].push([team,players]));
  ["A","B"].forEach(code=>grouped[code].sort((a,b)=>leagueTeamDisplayOrder(a[0])-leagueTeamDisplayOrder(b[0]) || a[0].localeCompare(b[0])));
  const col=code=>'<div class="record-attendance-league"><div class="record-attendance-league-title">'+leagueGroupLabel(code)+'</div>'+
    (grouped[code].length?grouped[code].map(([team,players])=>
      '<div class="record-attendance-item">'+teamChip(team)+' <span class="muted">('+players.length+'명 출석)</span>'+
      '<button type="button" class="record-attendance-toggle" aria-expanded="false" aria-label="'+esc(teamDisplayName(team)+' 출석 명단')+'" data-export-ignore></button>'+
      '<br><span class="squad-names">'+squadAttendanceHtml(list,team)+'</span></div>'
    ).join(""):'<div class="record-attendance-item muted">출석 기록 없음</div>')+'</div>';
  return '<div class="record-attendance"><div class="record-attendance-title export-section-head"><span>출석 명단 <small>굵은 이름: 실제 출석</small></span></div><div class="record-attendance-grid">'+col("A")+col("B")+'</div></div>';
}
function recordDayBlock(date,list,open){
  const A=list.filter(m=>matchGround(m)==="A"), B=list.filter(m=>matchGround(m)==="B"), unassigned=list.filter(m=>!matchGround(m));
  A.push(...unassigned);
  const goals=list.reduce((s,m)=>s+num(m.hs)+num(m.as),0), fouls=totalTeamFouls(list);
  return '<details class="record-day"'+playerCardQueryAttrs({start:date,end:date})+(open?' open':'')+'><summary><span class="ts-switch-track record-day-switch" aria-hidden="true"><i></i></span><span class="record-day-date">'+esc(date)+'</span><span class="record-day-meta">'+list.length+'경기 · '+goals+'골 · 파울 '+fouls+'회</span></summary><div class="record-day-body">'+
    '<div class="ground-grid">'+groundPanel("A",A)+groundPanel("B",B)+'</div>'+recordAttendanceBlock(list)+'</div></details>';
}
function renderRecentMatches(){
  renderRecordControls();
  const info=recordQueryInfo(), list=info.list, box=$("#dashRecent");
  renderDashboardPeriodControls();
  renderDashboardQueryRankings();
  renderHeadToHead();
  if($("#dashRecentNote")) $("#dashRecentNote").textContent=info.label;
  if(!list.length){
    box.innerHTML='<div class="empty">'+esc(info.label)+'에 현재 대회 필터와 일치하는 경기가 없습니다.</div><div class="record-export-section" id="exportTeamStandingSection"></div>';renderDashboardStanding();return;
  }
  const ids=new Set(list.map(m=>m.id));
  const dates=[...new Set(list.map(m=>normDate(m.date)).filter(Boolean))].sort().reverse();
  const teams=[...new Set(list.flatMap(m=>[m.home,m.away]).filter(Boolean))];
  const goals=list.reduce((s,m)=>s+num(m.hs)+num(m.as),0), fouls=totalTeamFouls(list);
  const att=verifiedRecords().attendance.filter(a=>ids.has(a.id));
  const uniquePlayers=new Set(att.map(a=>a.player).filter(Boolean)).size;
  const summaries=[
    {l:"경기일",v:dates.length,s:dates.length>1?dates[dates.length-1]+" ~ "+dates[0]:dates[0]},
    {l:"총 경기",v:list.length,s:teams.length+"개 팀"},
    {l:"총 득점",v:goals,s:"파울 "+fouls+"회"},
    {l:"출석 선수",v:uniquePlayers,s:"연인원 "+att.length+"명"}
  ];
  const standingHtml=teamStandingGroupedHtml(list);
  const byDate=dates.map(d=>({date:d,items:list.filter(m=>normDate(m.date)===d).sort((a,b)=>String(a.no||"").localeCompare(String(b.no||""),undefined,{numeric:true}))}));
  box.innerHTML='<div class="record-analysis-note" data-dashboard-admin data-export-ignore><b>'+esc(info.label)+'</b>의 경기 결과를 누적 집계합니다. 승점은 승 3점·무 1점·패 0점이며, 몰수패가 입력된 팀은 점수와 관계없이 패배·상대팀은 승리로 계산합니다. 경기일별 상세에는 A·B구장 결과, 팀별 득점자, 스코어 아래의 MOM 선수와 출석 명단이 표시됩니다. 참석수는 같은 날짜·같은 팀·같은 선수의 중복 출전을 1회로 계산합니다.</div>'+ 
    '<div class="record-summary-grid" data-dashboard-admin data-export-ignore>'+summaries.map(x=>'<div class="record-summary-item"><div class="l">'+esc(x.l)+'</div><div class="v">'+x.v+'</div><div class="s">'+esc(x.s||'—')+'</div></div>').join('')+'</div>'+ 
    '<div class="record-export-section" id="exportDayDetailsSection"><div class="record-period-head"><div class="sec-t">경기일별 상세 기록</div><div class="record-period-label" data-dashboard-admin data-export-ignore>최신 경기일부터 표시 · 날짜를 눌러 펼치기 · 대진을 눌러 상세기록 보기</div></div>'+ 
    '<div class="record-day-list">'+byDate.map((x,i)=>recordDayBlock(x.date,x.items,i===0)).join('')+'</div></div>'+ 
    '<div class="record-export-section" id="exportTeamStandingSection"><div class="record-period-head"><div class="record-period-heading"><div class="sec-t">팀 순위 및 누적 기록</div><span class="record-round-range">'+esc(recordRoundRangeLabel(list))+'</span></div><div class="record-period-label">'+esc(info.start||'')+(info.end&&info.end!==info.start?' ~ '+esc(info.end):'')+'</div></div>'+ 
    '<div class="tablewrap record-standing-table">'+standingHtml+'</div></div>';
  renderDashboardStanding();
}
function renderDash(){
  ensureDashboardDate();
  renderDashboardDateControls();
  renderLeagueSummary();
  renderRecentMatches();
  if($("#dashSub")) $("#dashSub").textContent="경기결과 · 팀순위 · 개인순위 · 출석 · 상대전적";
}
function matchCard(m){
  const pending=matchCompletionReason(m);
  if(pending)return '<div class="match fixture-match-card"><div class="top"><span>'+esc(m.date)+'</span><span class="pill">'+esc(pending)+'</span></div><div>'+teamChip(m.home)+' <b>'+(matchScore(m.hs)??'—')+' : '+(matchScore(m.as)??'—')+'</b> '+teamChip(m.away)+'</div></div>';
  const fouls=matchTeamFouls(m);
  return '<div class="match fixture-match-card">'+
    '<div class="top"><span class="pill">'+esc(matchCompetition(m))+'</span>'+(m.round?'<span class="pill">'+esc(m.round)+'</span>':'')+(m.no?'<span class="pill">'+esc(m.no)+' 경기</span>':'')+(matchHalfKey(m)?'<span class="pill">'+halfLabel(matchHalfKey(m))+'</span>':'')+(forfeitText(m)?'<span class="pill l">'+esc(forfeitText(m))+'</span>':'')+'<span>'+esc(m.date||"")+'</span><span class="muted">파울 '+fouls.home+':'+fouls.away+'</span></div>'+
    fixtureScoreRow(m,'calendar-fixture')+
    '</div>';
}
function calendarDayLabel(list,date){
  const labels=list.map(m=>{
    const round=recordMatchRoundNumber(m),roundLabel=round>0?round+'R':String(m.round||'').trim();
    if(!(isRegularComp(m.comp)||isInterleagueComp(m.comp)))return [m.comp||'경기',roundLabel].filter(Boolean).join('-');
    const year=date.slice(0,4),cfg=seasonCfg(year),half=matchHalfKey(m)||abilityHalfForDate(year,date);
    const index=(cfg.repSegments?.[half]||[]).findIndex(s=>normDate(s.s)<=date&&normDate(s.e)>=date);
    return [(index>=0?(index+1)+'구간':'구간 미지정'),roundLabel||'라운드 미지정'].join('-');
  });
  return [...new Set(labels)].join(' · ');
}
function renderCal(){
  const y=calRef.getFullYear(), mo=calRef.getMonth();
  $("#calMonth").textContent = y+"년 "+(mo+1)+"월";
  const first=new Date(y,mo,1), start=first.getDay(), days=new Date(y,mo+1,0).getDate();
  const byDate={}; scheduleMatches().forEach(m=>{ (byDate[m.date]||(byDate[m.date]=[])).push(m); });
  let h = ["일","월","화","수","목","금","토"].map(d=>'<div class="wd">'+d+'</div>').join("");
  for(let i=0;i<start;i++) h+='<div class="day blank"></div>';
  for(let d=1;d<=days;d++){
    const key = y+"-"+String(mo+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
    const list = byDate[key];
    h += '<button class="day'+(list?" has":"")+(selDay===key?" sel":"")+'" '+(list?'data-d="'+key+'"':"disabled")+'>'+
      '<span class="d">'+d+'</span>'+(list? '<span class="tag">'+esc(calendarDayLabel(list,key))+'</span>':'')+'</button>';
  }
  $("#cal").innerHTML = h;
  $$("#cal .day.has").forEach(b=> b.onclick=()=>{ selDay=b.dataset.d; renderCal(); renderDay(); });
  renderDay();
}
function renderDay(){
  const list = selDay? scheduleMatches().filter(m=>m.date===selDay) : [];
  $("#dayTitle").textContent = selDay? selDay+" 경기 기록" : "경기 상세";
  if(!selDay){ $("#dayDetail").innerHTML='<div class="empty">달력에서 파란색으로 표시된 날짜를 선택하세요.</div>'; return; }
  const att = verifiedRecords().allAttendance.filter(a=>list.some(m=>m.id===a.id));
  const byTeam={};
  att.forEach(a=>{
    if(!a.team || !a.player) return;
    const arr=byTeam[a.team]||(byTeam[a.team]=[]);
    if(!arr.includes(a.player)) arr.push(a.player);
  });
  $("#dayDetail").innerHTML = list.map(matchCard).join("") +
    (Object.keys(byTeam).length? '<div class="sec-t" style="margin-top:20px">출석 명단</div>'+
      Object.entries(byTeam).map(([t,ps])=>'<div style="font-size:13px;margin-bottom:8px">'+teamChip(t)+' <span class="muted">('+ps.length+'명)</span><br><span class="muted">'+esc(ps.join(", "))+'</span></div>').join("") : "");
}
const TEAM_RECORD_COLORS={
  "A특공대":"#7B2CBF",
  "풀파워":"#1976D2",
  "어우씨":"#B8862B",
  "D져스":"#42464D",
  "이지스":"#FF5F9E",
  "F킬러":"#00A86B"
};
function teamRecordColor(name){
  const key=String(name||"").trim();
  return TEAM_RECORD_COLORS[key]||teamColor(key);
}
function renderTeamPointsChart(list,info){
  const box=$("#teamPointsChart"), period=$("#teamPointsChartPeriod");
  if(!box) return;
  const ms=uniqueRecordMatches((list||[]).filter(m=>normDate(m.date))).slice().sort((a,b)=>
    normDate(a.date).localeCompare(normDate(b.date)) || String(a.no||"").localeCompare(String(b.no||""),undefined,{numeric:true})
  );
  const dates=[...new Set(ms.map(m=>normDate(m.date)).filter(Boolean))];
  const present=[...new Set(ms.flatMap(m=>[m.home,m.away]).filter(Boolean))];
  const teams=LEAGUE_TEAM_DISPLAY_PRIORITY.filter(t=>present.includes(t)).concat(
    present.filter(t=>!LEAGUE_TEAM_DISPLAY_PRIORITY.includes(t)).sort((a,b)=>teamDisplayName(a).localeCompare(teamDisplayName(b),"ko"))
  );
  if(period) period.textContent=(info&&info.label?info.label+" · ":"")+dates.length+"개 경기일";
  if(!dates.length || !teams.length){
    box.innerHTML='<div class="team-points-chart-empty">선택한 조회 구간에 표시할 팀 경기 기록이 없습니다.</div>';
    return;
  }

  const series=teams.map(team=>{
    let total=0;
    const vals=dates.map(date=>{
      ms.filter(m=>normDate(m.date)===date && (m.home===team||m.away===team)).forEach(m=>{
        const r=matchResult(m,team);
        if(r==="W") total+=3; else if(r==="D") total+=1;
        total-=matchPointDeduction(m,team);
      });
      return total;
    });
    return {team,vals,color:teamRecordColor(team)};
  });
  const maxVal=Math.max(3,...series.flatMap(s=>s.vals));
  const yMax=Math.max(3,Math.ceil(maxVal/3)*3),yMin=Math.min(0,Math.floor(Math.min(0,...series.flatMap(s=>s.vals))/3)*3);
  /* 마지막 팀 로고와 승점을 표시할 공간을 우측에 확보합니다. */
  const width=Math.max(860,210+Math.max(1,dates.length-1)*92), height=410;
  const left=58,right=150,top=30,bottom=64, plotW=width-left-right, plotH=height-top-bottom;
  const x=i=>dates.length===1?left+plotW/2:left+(plotW*i/(dates.length-1));
  const y=v=>top+plotH-((v-yMin)/(yMax-yMin))*plotH;
  const ticks=[];
  const tickStep=Math.max(1,Math.ceil((yMax-yMin)/6));
  for(let v=yMin;v<=yMax;v+=tickStep) ticks.push(v);
  if(ticks[ticks.length-1]!==yMax) ticks.push(yMax);
  const fmtDate=d=>{ const p=String(d||"").split("-"); return p.length===3?(Number(p[1])+"/"+Number(p[2])):d; };
  const grid=ticks.map(v=>
    '<line class="team-points-chart-grid" x1="'+left+'" y1="'+y(v)+'" x2="'+(width-right)+'" y2="'+y(v)+'" stroke="rgba(255,255,255,.13)" stroke-width="1"/>'+
    '<text class="team-points-chart-axis" x="'+(left-10)+'" y="'+(y(v)+4)+'" text-anchor="end" fill="rgba(255,255,255,.72)" font-size="12">'+v+'</text>'
  ).join("");
  const xlabels=dates.map((d,i)=>
    '<line class="team-points-chart-grid" x1="'+x(i)+'" y1="'+top+'" x2="'+x(i)+'" y2="'+(top+plotH)+'" stroke="rgba(255,255,255,.055)" stroke-width="1"/>'+
    '<text class="team-points-chart-axis" x="'+x(i)+'" y="'+(height-27)+'" text-anchor="middle" fill="rgba(255,255,255,.78)" font-size="12">'+esc(fmtDate(d))+'</text>'
  ).join("");
  const paths=series.map(s=>{
    const pts=s.vals.map((v,i)=>x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
    const circles=s.vals.map((v,i)=>'<circle class="team-points-chart-dot" cx="'+x(i)+'" cy="'+y(v)+'" r="4.2" fill="'+s.color+'" stroke="#241c2a" stroke-width="2"><title>'+esc(teamDisplayName(s.team))+' · '+esc(dates[i])+' · 누적 '+v+'점</title></circle>').join('');
    const under=s.team==="D져스"?'<polyline class="team-points-chart-halo" points="'+pts+'" fill="none" stroke="rgba(0,0,0,.65)" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>':'';
    return under+'<polyline points="'+pts+'" fill="none" stroke="'+s.color+'" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>'+circles;
  }).join("");

  /* 마지막 지점의 로고/승점이 서로 겹치지 않도록 라벨 Y 위치를 보정합니다. */
  const minGap=38, minLabelY=top+18, maxLabelY=top+plotH-18;
  const endLabels=series.map(s=>({
    team:s.team,
    color:s.color,
    value:s.vals[s.vals.length-1]||0,
    anchorY:y(s.vals[s.vals.length-1]||0),
    labelY:y(s.vals[s.vals.length-1]||0)
  })).sort((a,b)=>a.labelY-b.labelY || leagueTeamDisplayOrder(a.team)-leagueTeamDisplayOrder(b.team));
  if(endLabels.length){
    endLabels[0].labelY=Math.max(minLabelY,endLabels[0].labelY);
    for(let i=1;i<endLabels.length;i++) endLabels[i].labelY=Math.max(endLabels[i].labelY,endLabels[i-1].labelY+minGap);
    if(endLabels[endLabels.length-1].labelY>maxLabelY){
      endLabels[endLabels.length-1].labelY=maxLabelY;
      for(let i=endLabels.length-2;i>=0;i--) endLabels[i].labelY=Math.min(endLabels[i].labelY,endLabels[i+1].labelY-minGap);
      if(endLabels[0].labelY<minLabelY){
        const shift=minLabelY-endLabels[0].labelY;
        endLabels.forEach(e=>e.labelY+=shift);
      }
    }
  }
  const lastX=x(dates.length-1);
  const logoX=width-right+18, logoSize=32, scoreX=logoX+logoSize+9;
  const endpointLabels=endLabels.map(e=>{
    const logo=teamLogo(e.team);
    const connector='<path d="M '+(lastX+6).toFixed(1)+' '+e.anchorY.toFixed(1)+' L '+(logoX-7)+' '+e.labelY.toFixed(1)+'" fill="none" stroke="'+e.color+'" stroke-width="1.7" stroke-dasharray="3 3" opacity=".8"/>';
    const logoHtml=logo
      ? '<image href="'+esc(logo)+'" x="'+logoX+'" y="'+(e.labelY-logoSize/2)+'" width="'+logoSize+'" height="'+logoSize+'" preserveAspectRatio="xMidYMid meet"><title>'+esc(teamDisplayName(e.team))+'</title></image>'
      : '<g><circle cx="'+(logoX+logoSize/2)+'" cy="'+e.labelY+'" r="'+(logoSize/2)+'" fill="'+e.color+'" stroke="rgba(255,255,255,.65)"/><text x="'+(logoX+logoSize/2)+'" y="'+(e.labelY+4)+'" text-anchor="middle" fill="'+(e.team==="D져스"?'#241c2a':'#fff')+'" font-size="11" font-weight="900">'+esc(Array.from(teamDisplayName(e.team))[0]||'?')+'</text></g>';
    const score='<text class="team-points-chart-value" x="'+scoreX+'" y="'+(e.labelY+5)+'" fill="#fff" font-size="15" font-weight="900" paint-order="stroke" stroke="#241c2a" stroke-width="4" stroke-linejoin="round">'+e.value+'점</text>';
    return connector+logoHtml+score;
  }).join('');

  const svg='<div class="team-points-chart-wrap"><svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="팀별 일자별 승점 누적 그래프">'+
    '<rect class="team-points-chart-surface" x="0" y="0" width="'+width+'" height="'+height+'" rx="14" fill="#241c2a"/>'+
    grid+xlabels+
    '<line class="team-points-chart-grid" x1="'+left+'" y1="'+(top+plotH)+'" x2="'+(width-right)+'" y2="'+(top+plotH)+'" stroke="rgba(255,255,255,.34)" stroke-width="1.2"/>'+
    '<text class="team-points-chart-axis" x="18" y="'+(top+plotH/2)+'" transform="rotate(-90 18 '+(top+plotH/2)+')" text-anchor="middle" fill="rgba(255,255,255,.74)" font-size="12">누적 승점</text>'+
    paths+endpointLabels+'</svg></div>';
  const legend='<div class="team-points-chart-legend">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+teamChip(s.team)+'</span>').join('')+'</div>';
  box.innerHTML=svg+legend;
}
function teamScorersForMatches(list,team){
  const ids=new Set(list.filter(m=>m.home===team||m.away===team).map(m=>m.id)),players=new Map();
  const get=name=>{const key=normalizePlayerMatchKey(name);if(!players.has(key))players.set(key,{player:name,g:0,appearances:new Set()});return players.get(key);};
  for(const r of verifiedRecords().goals||[])if(ids.has(r.id)&&r.team===team&&!isOwnGoalPlayer(r.player))get(r.player).g+=num(r.g);
  for(const r of verifiedRecords().attendance||[])if(ids.has(r.id)&&r.team===team&&!isOwnGoalPlayer(r.player))get(r.player).appearances.add(r.id);
  return [...players.values()].filter(p=>p.g>0).map(({player,g,appearances})=>({player,g,att:appearances.size})).sort((a,b)=>b.g-a.g||a.att-b.att||a.player.localeCompare(b.player,'ko'));
}
function renderTeam(){
  renderLinkedRecordControls("team");
  const info=recordQueryInfo(), list=info.list||[];
  if($("#teamPeriodLabel")) $("#teamPeriodLabel").textContent=info.label+" · "+list.length+"경기";
  teamStandingFromList($("#teamTable"),list);
  renderTeamPointsChart(list,info);
  const ts=statsFromMatches(list).slice().sort((a,b)=>leagueTeamDisplayOrder(a.team)-leagueTeamDisplayOrder(b.team) || teamDisplayName(a.team).localeCompare(teamDisplayName(b.team),"ko"));
  $("#teamCards").innerHTML = ts.map(t=>{
    const top=teamScorersForMatches(list,t.team).slice(0,3);
    return '<div class="card"><div style="font-weight:650;margin-bottom:2px">'+teamChip(t.team)+'</div>'+ 
      '<div class="muted" style="font-size:12.5px;margin-bottom:14px">'+esc(info.label)+' · '+t.p+'경기 · 승점 '+t.pts+' · 승률 '+pct(t.w,t.p)+'%</div>'+ 
      '<div class="bar" style="margin-bottom:14px"><i style="width:'+pct(t.w,t.p)+'%;background:'+teamRecordColor(t.team)+'"></i></div>'+ 
      '<div class="sec-t" style="margin-bottom:6px">조회 구간 주요 득점 <small>해당 팀 출전 기록</small></div>'+ 
      (top.length?top.map(p=>'<div style="font-size:13px;display:flex;justify-content:space-between"><span>'+esc(p.player)+'</span><span class="muted">'+p.g+'골 · '+p.att+'출석</span></div>').join(""):'<div class="muted" style="font-size:13px">기록 없음</div>')+'</div>';
  }).join("")||'';
}
function playerRecordSearchQuery(){return normalizePlayerMatchKey($('#memberPlayerSearch')?.value||'');}
function filterPlayerRecordRows(){
 const query=playerRecordSearchQuery(),rows=[...document.querySelectorAll('#playerTable tbody tr')];let count=0;
 const match=name=>!query||normalizePlayerMatchKey(name).includes(query);
 rows.forEach(row=>{row.hidden=!match(row.dataset.playerName||'');if(!row.hidden)count++;});
 document.querySelectorAll('#goalkeeperAnalysis tbody tr').forEach(row=>row.hidden=!match(row.cells[0]?.textContent||''));
 $('#playerRecordSearchStatus').textContent=(query?'검색 결과 ':'전체 ')+count+'명 / '+rows.length+'명';
 $('#playerRecordSearchClear').disabled=!query;
 let empty=$('#playerSearchEmpty');if(!empty){empty=document.createElement('p');empty.id='playerSearchEmpty';empty.className='empty';$('#playerTable').after(empty);}empty.textContent='검색한 이름과 일치하는 선수가 없습니다.';empty.hidden=!query||count>0;
}
function bindPlayerRecordSearch(){
 const input=$('#memberPlayerSearch'),clear=$('#playerRecordSearchClear');
 const update=()=>{filterPlayerRecordRows();const table=$('#playerTable');if(table){table.scrollTop=0;table.scrollLeft=0;}};
 if(input){input.oninput=update;input.oncompositionupdate=()=>{requestAnimationFrame(update);};input.oncompositionend=update;input.onsearch=update;}
 if(clear)clear.onclick=()=>{input.value='';update();input.focus();};
}

function playerSquadDisplayTeam(player,info={}){
  const teams=squadPlayerTeams(squadQueryContext(info),player);
  // Missing/ambiguous squad membership must not silently resurrect an old match team.
  return teams.length?teams.join(' · '):'-';
}
let playerSeasonSelection='';
function playerSeasonQuery(){
  const years=recordYears();
  const year=years.includes(playerSeasonSelection)?playerSeasonSelection:(years[0]||'');
  const select=$("#playerRecordYear");
  select.innerHTML=years.length?years.map(y=>'<option value="'+y+'">'+y+' 시즌</option>').join(''):'<option value="">시즌 없음</option>';
  select.value=year;
  select.disabled=!years.length;
  if(!year)return {year,start:'',end:'',list:[],mode:'SEASON'};
  const {h1s:start,h2e:end}=seasonCfg(year);
  const list=uniqueRecordMatches(recordBaseMatches().filter(m=>{
    const date=normDate(m.date);
    return date.slice(0,4)===year&&date>=start&&date<=end;
  }));
  return {year,start,end,list,mode:'SEASON'};
}
function renderPlayer(){
  if(!renderCalculationCache)return withRenderCalculationCache(renderPlayer);
  bindPlayerRecordSearch();
  const info=playerSeasonQuery(), list=info.list;

  const draftNames=draftPlayerNameSet(info.year);
  const search='',matchesName=()=>true;
  const cardInfo=resolvePlayerCardQuery(info),careerCutoff=cardInfo.asOf;
  const frameStats=careerFrameStatsMap(careerCutoff),careerMap=v319CareerStatsMap(careerCutoff);
  const allPlayers=queryPlayerStats(list).filter(p=>draftPlayerVisible(p.player,draftNames)).map(p=>{const achievements=v319AchievementList(careerMap[p.player]||{});const roster=playerCardRoster(p.player,info)||{};const abilityYearForCard=(careerCutoff||String(info.year||'')).slice(0,4)||abilityYearList()[0], ability=abilitySystemEnabled()&&/^20\d{2}$/.test(abilityYearForCard)?playerAbilityRecordAtDate(p.player,abilityYearForCard,abilityHalfForDate(abilityYearForCard,careerCutoff),careerCutoff,true):null;return Object.assign(p,{displayTeam:playerSquadDisplayTeam(p.player,cardInfo,p.mainTeam),frameState:careerFrameState(frameStats[p.player]),achievements,achievementCount:achievements.length,shirtNumber:roster.no??"",position:roster.pos||"",careerCutoff,ability});}).sort((a,b)=>String(a.player||"").localeCompare(String(b.player||""),"ko-KR"));
  const ps=allPlayers.filter(p=>matchesName(p.player)),emptySearch='<div class="empty">검색한 이름과 일치하는 선수가 없습니다.</div>';
  if($('#playerRecordSearchClear'))$('#playerRecordSearchClear').disabled=!String($('#memberPlayerSearch')?.value||'');
  $("#playerTable").innerHTML=tbl(
    [{t:"선수"},{t:"카드 등급 · 승급 진행률"},{t:"주 소속"},{t:"등번호",n:1},{t:"포지션"},{t:"CURRENT",n:1},{t:"BASE",n:1},{t:"FORM"},{t:"SB"},{t:"팀경기",n:1},{t:"출석",n:1},{t:"출석률",n:1},{t:"승",n:1},{t:"무",n:1},{t:"패",n:1},{t:"승률",n:1},{t:"득점",n:1},{t:"어시스트",n:1},{t:"개인파울",n:1},{t:"유효슛",n:1},{t:"키패스",n:1},{t:"수비성공",n:1},{t:"선방",n:1},{t:"MOM",n:1},{t:"승점",n:1},{t:"ACHIEVEMENT"}],
    ps.map(p=>[playerCardLink(p.player,playerFaceChip(p.player,false,info.year),info),careerFrameListHtml(p.frameState),'<span class="muted">'+teamChip(p.displayTeam)+'</span>',esc(String(p.shirtNumber??'')||'—'),esc(p.position||'—'),p.ability?'<b>'+p.ability.currentOvr+'</b>':'—',p.ability?fmtAbility(p.ability.baseOvrRaw):'—',p.ability?'<span class="ability-form-inline '+(p.ability.form.level>0?'hot':p.ability.form.level<0?'cold':'normal')+'">'+esc(p.ability.form.status.icon)+' '+abilityFormValue(p.ability.form)+'</span>':'—',p.ability?(p.ability.measured?(p.ability.partialMeasurement?'PARTIAL':'MEASURED'):'68P'):'—',p.teamGames,p.att,'<b>'+p.attendanceRate+'%</b>',p.w,p.d,p.l,p.winRate+'%',p.g,p.a||0,p.f||0,p.sot??'—',p.keyPass??'—',p.defSuccess??'—',p.sv||0,p.mom||0,'<b>'+p.pts+'</b>',playerListAchievements(p.player,careerCutoff)])
  );
  $('#playerTable').querySelectorAll('tbody tr').forEach((row,i)=>row.dataset.playerName=ps[i].player);
  if(search&&!ps.length)$('#playerTable').innerHTML=emptySearch;

  filterPlayerRecordRows();
}

function analysisPairTeams(ms,ids){
 const key=renderCalculationCache?JSON.stringify(ms.map(m=>detailMatchKey(m.id))):null;
 if(key!==null&&renderCalculationCache.pairs.has(key))return renderCalculationCache.pairs.get(key);
  const teamOf=new Map(); analysisAttendance(ms).forEach(r=>{
    const id=detailMatchKey(r.id),team=String(r.team||'').trim();
    if(!ids.has(id)||!r.player||!team)return;
    const key=JSON.stringify([id,normalizePlayerMatchKey(r.player)]);if(!teamOf.has(key))teamOf.set(key,new Set());teamOf.get(key).add(team);
  });

 if(key!==null)renderCalculationCache.pairs.set(key,teamOf);
 return teamOf;
}
function pairStats(a,b,list){
  const ms=uniqueRecordMatches(list||chemMatches()), ids=new Set(ms.map(m=>detailMatchKey(m.id)));
  const goal=analysisGoalLookup(ms);
  const teamOf=analysisPairTeams(ms,ids);
  const tog={p:0,w:0,d:0,l:0,ag:0,bg:0,rows:[]};
  const vs ={p:0,aw:0,d:0,bw:0,ag:0,bg:0,rows:[]};
  ms.slice().sort((x,y)=>(y.date||"").localeCompare(x.date||"")).forEach(m=>{
    const at=teamOf.get(JSON.stringify([detailMatchKey(m.id),normalizePlayerMatchKey(a)])),bt=teamOf.get(JSON.stringify([detailMatchKey(m.id),normalizePlayerMatchKey(b)]));
    if(at?.size!==1||bt?.size!==1)return;
    const ta=[...at][0],tb=[...bt][0];
    if(![m.home,m.away].includes(ta)||![m.home,m.away].includes(tb))return;
    const ag=goal(m.id,ta,a), bg=goal(m.id,tb,b);
    const resOf=t=>matchResult(m,t);
    const r=resOf(ta); if(!r) return;
    if(ta===tb){ tog.p++; tog[r.toLowerCase()]++; tog.ag+=ag; tog.bg+=bg; tog.rows.push({m,team:ta,r,ag,bg}); }
    else { vs.p++; if(r==="W") vs.aw++; else if(r==="D") vs.d++; else vs.bw++; vs.ag+=ag; vs.bg+=bg; vs.rows.push({m,ta,tb,r,ag,bg}); }
  });
  return {tog,vs};
}

/* ---------- V3.21.5 CHEMISTRY MAP HUB + 3-STEP BRANCH NETWORK ---------- */
function chemistryNemesis(target,list){
  const names=chemPlayers().filter(name=>name!==target);
  const rows=names.map(name=>{
    const stats=pairStats(target,name,list||chemMatches()), vs=stats.vs;
    if(!vs.p)return null;
    return {name,p:vs.p,w:vs.aw,d:vs.d,l:vs.bw,gf:vs.ag,ga:vs.bg,pain:vs.bw-vs.aw};
  }).filter(Boolean);
  rows.sort((a,b)=>b.pain-a.pain||b.l-a.l||b.p-a.p||(a.gf-a.ga)-(b.gf-b.ga)||compareNamesKo(a.name,b.name));
  return rows[0]||null;
}
function chemistryMapBestBranches(target,partners,depth=2){
  const maxDepth=depth===3?3:2;
  const primaryNames=new Set((partners||[]).map(x=>x.name).filter(Boolean));
  const cache=new Map(),links=[],extras=new Map();
  const analysis=name=>{if(!cache.has(name))cache.set(name,chemistry(name));return cache.get(name);};
  const bestTwo=name=>{
    const all=analysis(name).mates.filter(x=>x.name&&x.name!==name);
    const qualified=all.filter(x=>x.p>=2);
    return (qualified.length?qualified:all).slice(0,2);
  };
  const addExtra=(name,level)=>{
    if(!name||name===target||primaryNames.has(name))return;
    if(!extras.has(name))extras.set(name,{name,level,sources:[],score:0,p:0});
    else extras.get(name).level=Math.min(extras.get(name).level,level);
  };
  const addLink=(from,toRow,level,rank)=>{
    if(!from||!toRow?.name)return null;
    const link={from,to:toRow.name,score:toRow.score,p:toRow.p,depth:level,rank};
    links.push(link);
    addExtra(toRow.name,level);
    if(!primaryNames.has(toRow.name)&&toRow.name!==target){
      const ex=extras.get(toRow.name);
      ex.sources.push({from,score:toRow.score,p:toRow.p,depth:level,rank});
      if(toRow.score>ex.score){ex.score=toRow.score;ex.p=toRow.p;}
    }
    return link;
  };

  // 2단계: 기준선수의 BEST 12명 각각이 자신의 BEST #1·#2를 선택합니다.
  const stage2=[];
  (partners||[]).forEach(row=>{
    bestTwo(row.name).forEach((top,i)=>{const link=addLink(row.name,top,2,i+1);if(link)stage2.push(link);});
  });

  // 3단계: 2단계에서 새롭게 바깥에 나타난 선수의 BEST #1·#2를 확장합니다.
  // 이미 중앙/핵심 12명 안에 있는 선수는 2단계에서 자신의 BEST #1이 이미 계산되어 있어 중복 확장을 피합니다.
  if(maxDepth>=3){
    const frontier=[...new Set(stage2.map(x=>x.to).filter(name=>name&&name!==target&&!primaryNames.has(name)))];
    frontier.forEach(from=>{
      addExtra(from,2);
      bestTwo(from).forEach((top,i)=>addLink(from,top,3,i+1));
    });
  }

  // BEST #1 피지목 횟수로 CHEMISTRY HUB를 계산합니다. 동률은 연결점수 합 → 동행경기 합 → 이름순입니다.
  const hubMap=new Map();
  links.filter(link=>link.rank===1).forEach(link=>{
    if(!hubMap.has(link.to))hubMap.set(link.to,{name:link.to,count:0,scoreSum:0,pSum:0,sources:new Set()});
    const row=hubMap.get(link.to);row.count++;row.scoreSum+=num(link.score);row.pSum+=num(link.p);row.sources.add(link.from);
  });
  const hubs=[...hubMap.values()].map(x=>({name:x.name,count:x.count,scoreSum:x.scoreSum,pSum:x.pSum,avgScore:x.count?Math.round(x.scoreSum/x.count):0,sources:[...x.sources]}));
  hubs.sort((a,b)=>b.count-a.count||b.scoreSum-a.scoreSum||b.pSum-a.pSum||compareNamesKo(a.name,b.name));
  const hub=hubs[0]||null;
  const extraRows=[...extras.values()].sort((a,b)=>a.level-b.level||b.sources.length-a.sources.length||b.score-a.score||compareNamesKo(a.name,b.name));
  return {links,extras:extraRows,hub,depth:maxDepth};
}
function chemistryMapModel(target,depth=chemDepth){
  const analysis=chemistry(target), qualified=analysis.mates.filter(x=>x.p>=2);
  const source=(qualified.length>=6?qualified:analysis.mates).slice(0,12);
  const maxTogether=Math.max(1,...source.map(x=>x.p));
  const scores=source.map(x=>Math.max(0,Math.min(100,num(x.score))));
  const minScore=scores.length?Math.min(...scores):0, maxScore=scores.length?Math.max(...scores):100;
  const branches=chemistryMapBestBranches(target,source,depth);
  return {analysis,partners:source,maxTogether,minScore,maxScore,bestLinks:branches.links,bestExtras:branches.extras,hub:branches.hub,depth:branches.depth,nemesis:chemistryNemesis(target,chemMatches())};
}
function chemistryMapForceLayout(nodes,cx,cy,W,H,maxP,relativeSize){
  const total=nodes.length;
  const points=nodes.map((row,i)=>{
    const angle=-Math.PI/2+(Math.PI*2*i/total)+(i%2?0.055:-0.055);
    const closeness=row.p/maxP;
    const radius=(105+(1-closeness)*65)*1.30;
    const tx=cx+Math.cos(angle)*radius*1.42, ty=cy+Math.sin(angle)*radius*.76;
    return {row,i,r:relativeSize(row.score),x:tx,y:ty,tx,ty};
  });
  const centerSafe=112;
  for(let step=0;step<180;step++){
    const cool=1-step/180;
    points.forEach(p=>{
      const spring=.028+.010*(1-cool);
      p.x+=(p.tx-p.x)*spring;p.y+=(p.ty-p.y)*spring;
      const dx=p.x-cx,dy=p.y-cy,dist=Math.hypot(dx,dy)||1,minCenter=centerSafe+p.r;
      if(dist<minCenter){const push=(minCenter-dist)*.42;p.x+=dx/dist*push;p.y+=dy/dist*push;}
    });
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      const a=points[i],b=points[j];let dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy)||.001;
      const minDist=a.r+b.r+46;
      if(dist<minDist){const overlap=minDist-dist,push=overlap*(.30+.18*cool),ux=dx/dist,uy=dy/dist;a.x-=ux*push;a.y-=uy*push;b.x+=ux*push;b.y+=uy*push;}
      else if(dist<minDist+55){const push=(minDist+55-dist)*.006*cool,ux=dx/dist,uy=dy/dist;a.x-=ux*push;a.y-=uy*push;b.x+=ux*push;b.y+=uy*push;}
    }
    points.forEach(p=>{const padX=p.r+50,padTop=p.r+42,padBottom=p.r+62;p.x=Math.max(padX,Math.min(W-padX,p.x));p.y=Math.max(padTop,Math.min(H-padBottom,p.y));});
  }
  for(let pass=0;pass<90;pass++){
    let moved=false;
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      const a=points[i],b=points[j];let dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy)||.001;
      const minDist=a.r+b.r+47;
      if(dist<minDist){const push=(minDist-dist)/2+.35,ux=dx/dist,uy=dy/dist;a.x-=ux*push;a.y-=uy*push;b.x+=ux*push;b.y+=uy*push;moved=true;}
    }
    points.forEach(p=>{const padX=p.r+50,padTop=p.r+42,padBottom=p.r+62;p.x=Math.max(padX,Math.min(W-padX,p.x));p.y=Math.max(padTop,Math.min(H-padBottom,p.y));});
    if(!moved)break;
  }
  return points;
}
function chemistryMapExtraLayout(extras,links,primaryPositions,cx,cy,W,H){
  if(!(extras||[]).length)return [];
  const primaryByName=new Map((primaryPositions||[]).map(p=>[p.row.name,p])),placed=new Map(primaryByName),all=[];
  const levels=[2,3];
  levels.forEach(level=>{
    const rows=(extras||[]).filter(row=>(row.level||2)===level);
    if(!rows.length)return;
    const points=rows.map((row,i)=>{
      const refs=(links||[]).filter(l=>l.to===row.name).map(l=>placed.get(l.from)).filter(Boolean);
      let ax=0,ay=0,weight=0;
      refs.forEach(p=>{const score=p.row?num(p.row.score):50,w=1+Math.max(0,score)/100;ax+=p.x*w;ay+=p.y*w;weight+=w;});
      if(weight){ax/=weight;ay/=weight;}else{const a=-Math.PI/2+Math.PI*2*i/Math.max(1,rows.length);ax=cx+Math.cos(a)*(level===2?230:330);ay=cy+Math.sin(a)*(level===2?165:235);}
      let dx=ax-cx,dy=ay-cy,d=Math.hypot(dx,dy);
      if(d<35){const a=-Math.PI/2+Math.PI*2*i/Math.max(1,rows.length);dx=Math.cos(a);dy=Math.sin(a);d=1;}
      const avgDist=refs.length?refs.reduce((sum,p)=>sum+Math.hypot(p.x-cx,p.y-cy),0)/refs.length:(level===2?220:330);
      const targetDist=level===2?Math.max(292,avgDist+118):Math.max(405,avgDist+110);
      const tx=cx+dx/d*targetDist,ty=cy+dy/d*targetDist;
      return {row,i,r:level===2?22:19,x:tx,y:ty,tx,ty,level};
    });
    const fixed=[...placed.values()];
    for(let step=0;step<170;step++){
      const cool=1-step/170;
      points.forEach(p=>{p.x+=(p.tx-p.x)*(.023+.011*(1-cool));p.y+=(p.ty-p.y)*(.023+.011*(1-cool));});
      for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
        const a=points[i],b=points[j];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.001;
        const min=(a.r+b.r)+(level===2?30:28);if(d<min){const push=(min-d)*(.36+.12*cool),ux=dx/d,uy=dy/d;a.x-=ux*push;a.y-=uy*push;b.x+=ux*push;b.y+=uy*push;}
      }
      points.forEach(p=>{
        fixed.forEach(q=>{let dx=p.x-q.x,dy=p.y-q.y,d=Math.hypot(dx,dy)||.001;const qr=q.r||30,min=p.r+qr+44;if(d<min){const push=(min-d)*.50;p.x+=dx/d*push;p.y+=dy/d*push;}});
        const dcx=p.x-cx,dcy=p.y-cy,dc=Math.hypot(dcx,dcy)||1,minCenter=level===2?255:355;if(dc<minCenter){const push=(minCenter-dc)*.32;p.x+=dcx/dc*push;p.y+=dcy/dc*push;}
        const padX=64,padTop=52,padBottom=62;p.x=Math.max(padX,Math.min(W-padX,p.x));p.y=Math.max(padTop,Math.min(H-padBottom,p.y));
      });
    }
    points.forEach(p=>{all.push(p);placed.set(p.row.name,p);});
  });
  return all;
}
function chemistryHubBadge(name,hub,x,y,width=100){
  if(!hub||hub.name!==name)return '';
  const w=Math.max(94,width),h=19;
  return '<g class="chem-map-hub-badge" aria-hidden="true"><rect x="'+(x-w/2).toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+w+'" height="'+h+'" rx="9.5"/><text x="'+x.toFixed(1)+'" y="'+(y+13).toFixed(1)+'">CHEMISTRY HUB ×'+hub.count+'</text></g>';
}
function chemistryMapSvg(target,model,centerPhoto){
  const depth=model.depth===3?3:2;
  const W=depth===3?1220:1040,H=depth===3?820:700,cx=W/2,cy=depth===3?365:325,nodes=model.partners;
  if(!nodes.length)return '<div class="empty chemistry-map-empty">함께 뛴 선수 기록이 없어 CHEMISTRY MAP을 만들 수 없습니다.</div>';
  const maxP=model.maxTogether;
  const minScore=Number.isFinite(model.minScore)?model.minScore:0, maxScore=Number.isFinite(model.maxScore)?model.maxScore:100;
  const relativeSize=score=>{const safe=Math.max(0,Math.min(100,num(score))),t=maxScore>minScore?(safe-minScore)/(maxScore-minScore):.5;return 25+t*19;};
  const positions=chemistryMapForceLayout(nodes,cx,cy,W,H,maxP,relativeSize);
  const primaryByName=new Map(positions.map(p=>[p.row.name,p]));
  const extraPositions=chemistryMapExtraLayout(model.bestExtras||[],model.bestLinks||[],positions,cx,cy,W,H);
  const extraByName=new Map(extraPositions.map(p=>[p.row.name,p]));
  const pointFor=name=>name===target?{x:cx,y:cy,r:60}:primaryByName.get(name)||extraByName.get(name)||null;
  const bestLines=(model.bestLinks||[]).map(link=>{
    const a=pointFor(link.from),b=pointFor(link.to);if(!a||!b)return '';
    const score=Math.max(0,Math.min(100,num(link.score)));
    const width=(1.3+score/100*(link.depth===3?2.7:3.5)).toFixed(2),opacity=(link.depth===3?.28:.34)+score/100*(link.depth===3?.36:.44);
    return '<line class="chem-map-best-link chem-rank-'+(link.rank||1)+' chem-depth-'+link.depth+'" data-chem-depth="'+link.depth+'" data-chem-a="'+esc(link.from)+'" data-chem-b="'+esc(link.to)+'" x1="'+a.x.toFixed(1)+'" y1="'+a.y.toFixed(1)+'" x2="'+b.x.toFixed(1)+'" y2="'+b.y.toFixed(1)+'" style="--chem-line-opacity:'+opacity.toFixed(2)+';stroke-width:'+width+';opacity:'+opacity.toFixed(2)+'"><title>'+link.depth+'단계 · '+esc(link.from)+'의 BEST #'+(link.rank||1)+' → '+esc(link.to)+' · '+link.p+'경기 · 커플점수 '+link.score+'</title></line>';
  }).join('');
  const centerLines=positions.map(({row,x,y})=>{
    const width=(1.4+Math.max(0,Math.min(100,row.score))/100*7).toFixed(2),opacity=(.28+Math.max(0,Math.min(100,row.score))/100*.58).toFixed(2);
    return '<line class="chem-map-link'+(row.name===model.partners[0]?.name?' is-base-best-link':'')+'" data-chem-a="'+esc(target)+'" data-chem-b="'+esc(row.name)+'" x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" style="--chem-line-opacity:'+opacity+';stroke-width:'+width+';opacity:'+opacity+'"><title>'+esc(target)+' + '+esc(row.name)+' · '+row.p+'경기 · 커플점수 '+row.score+'</title></line>';
  }).join('');
  const extraNodes=extraPositions.map(({row,x,y,r,level})=>{
    const name=String(row.name||'?').trim(),fontSize=name.length>=5?9:name.length===4?10:11.2,count=(row.sources||[]).length;
    const hubClass=model.hub?.name===row.name?' is-chemistry-hub':'';
    return '<g class="chem-map-best-node chem-level-'+level+hubClass+'" data-chem-focus="'+esc(row.name)+'" role="button" tabindex="0" aria-label="'+esc(row.name)+' 선수 중심으로 보기">'+
      '<circle class="chem-map-best-node-ring" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(r+3)+'"/><circle class="chem-map-best-node-fill" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r+'"/>'+
      '<text class="chem-map-best-node-name" style="font-size:'+fontSize+'px" x="'+x.toFixed(1)+'" y="'+(y+3.8).toFixed(1)+'">'+esc(name)+'</text>'+
      '<rect class="chem-map-best-badge-bg" x="'+(x-31).toFixed(1)+'" y="'+(y+r+7).toFixed(1)+'" width="62" height="17" rx="8.5"/>'+
      '<text class="chem-map-best-badge" x="'+x.toFixed(1)+'" y="'+(y+r+19).toFixed(1)+'">BEST '+[...new Set((row.sources||[]).map(s=>s.rank||1))].sort().join('/')+(level===3?' · L3':'')+(count>1?' ×'+count:'')+'</text>'+chemistryHubBadge(name,model.hub,x,y-r-29,108)+'</g>';
  }).join('');
  const partnerNodes=positions.map(({row,x,y,r})=>{
    const name=String(row.name||'?').trim(),fontSize=name.length>=5?10.2:name.length===4?11.4:12.8,hubClass=model.hub?.name===row.name?' is-chemistry-hub':'';
    return '<g class="chem-map-node'+hubClass+(row.name===model.partners[0]?.name?' is-base-best':'')+'" data-chem-focus="'+esc(row.name)+'" role="button" tabindex="0" aria-label="'+esc(row.name)+' 선수 중심으로 보기">'+
      '<circle class="chem-map-node-ring" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(r+4).toFixed(1)+'"/><circle class="chem-map-name-avatar" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(1)+'"/>'+
      '<text class="chem-map-name-avatar-text" style="font-size:'+fontSize+'px" x="'+x.toFixed(1)+'" y="'+(y+(row.name===model.partners[0]?.name?-7:4.5)).toFixed(1)+'">'+esc(name)+'</text>'+
      '<rect class="chem-map-score-bg" x="'+(x-25).toFixed(1)+'" y="'+(y+r-2).toFixed(1)+'" width="50" height="21" rx="10.5"/><text class="chem-map-score" x="'+x.toFixed(1)+'" y="'+(y+r+12).toFixed(1)+'">'+row.score+' ♥</text>'+
      '<text class="chem-map-games" x="'+x.toFixed(1)+'" y="'+(y+r+34).toFixed(1)+'">'+row.p+'경기</text>'+(row.name===model.partners[0]?.name?'<rect class="chem-base-best-bg" x="'+(x-43)+'" y="'+(y+5)+'" width="86" height="17" rx="10"/><text class="chem-base-best-label" x="'+x+'" y="'+(y+17)+'">기준 BEST #1</text>':'')+chemistryHubBadge(name,model.hub,x,y-r-31,108)+'</g>';
  }).join('');
  const centerR=53,centerClip='chemCenterClip';
  const centerFallback='<circle class="chem-map-center-fallback" cx="'+cx+'" cy="'+cy+'" r="'+centerR+'"/><text class="chem-map-center-initials" x="'+cx+'" y="'+(cy+7)+'">'+esc(String(target||'?').trim().slice(0,2))+'</text>';
  const centerAvatar=centerFallback+(centerPhoto
    ?'<defs><clipPath id="'+centerClip+'"><circle cx="'+cx+'" cy="'+cy+'" r="'+centerR+'"/></clipPath></defs><image href="'+esc(centerPhoto)+'" x="'+(cx-centerR)+'" y="'+(cy-centerR)+'" width="'+(centerR*2)+'" height="'+(centerR*2)+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+centerClip+')" class="chem-map-photo"/>'
    :'');
  const centerHubClass=model.hub?.name===target?' is-chemistry-hub':'';
  return '<svg class="chemistry-map-svg depth-'+depth+'" data-chem-center="'+esc(target)+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(target)+' 선수 Chemistry Map">'+
    '<circle class="chem-map-orbit chem-map-orbit-one" cx="'+cx+'" cy="'+cy+'" r="180"/><circle class="chem-map-orbit chem-map-orbit-two" cx="'+cx+'" cy="'+cy+'" r="255"/>'+(depth===3?'<circle class="chem-map-orbit chem-map-orbit-three" cx="'+cx+'" cy="'+cy+'" r="390"/>':'')+bestLines+centerLines+extraNodes+partnerNodes+
    '<g class="chem-map-center'+centerHubClass+'" tabindex="0" aria-label="기준선수 '+esc(target)+'"><circle class="chem-map-center-ring" cx="'+cx+'" cy="'+cy+'" r="60"/>'+centerAvatar+
    '<rect class="chem-map-center-label-bg" x="'+(cx-75)+'" y="'+(cy+65)+'" width="150" height="35" rx="17.5"/><text class="chem-map-center-name" x="'+cx+'" y="'+(cy+88)+'">'+esc(target)+'</text>'+chemistryHubBadge(target,model.hub,cx,cy-91,116)+'</g></svg>';
}
function chemistryMapSideHtml(target,model){
  const partners=(model.analysis.mates.filter(x=>x.p>=2).length?model.analysis.mates.filter(x=>x.p>=2):model.analysis.mates).slice(0,3),medals=['🥇','🥈','🥉'];
  const partnerHtml=partners.length?partners.map((x,i)=>'<button type="button" class="chem-side-partner" data-chem-other="'+esc(x.name)+'"><span class="chem-side-rank">'+medals[i]+'</span><span class="chem-side-person"><b class="chem-side-name">'+esc(x.name)+'</b><small>'+x.p+'경기 · '+x.w+'승 '+x.d+'무 '+x.l+'패 · 승률 '+x.rate+'%</small></span><strong>'+x.score+'</strong></button>').join(''):'<div class="chem-side-empty">2경기 이상 함께 뛴 파트너가 없습니다.</div>';
  const n=model.nemesis;
  const nemesisHtml=n?'<button type="button" class="chem-nemesis" data-chem-other="'+esc(n.name)+'"><span class="chem-nemesis-icon">⚔</span><span class="chem-side-person"><b class="chem-side-name">'+esc(n.name)+'</b><small>맞대결 '+n.p+'경기 · '+esc(target)+' 기준 <b>'+n.w+'승 '+n.d+'무 '+n.l+'패</b><br>득점 '+n.gf+' : '+n.ga+'</small></span><span class="chem-nemesis-tag">NEMESIS</span></button>':'<div class="chem-side-empty">맞대결 기록이 없습니다.</div>';
  const h=model.hub;
  const hubHtml=h?'<section class="chem-side-section chem-hub-section"><h3>CHEMISTRY HUB</h3><button type="button" class="chem-hub-card" data-chem-map-focus="'+esc(h.name)+'"><span class="chem-hub-icon">HUB</span><span class="chem-side-person"><b class="chem-side-name">'+esc(h.name)+'</b><small>BEST #1 선택 <b>'+h.count+'회</b> · 평균 커플점수 '+h.avgScore+'<br>'+model.depth+'단계 지도에서 가장 많이 선택된 선수</small></span><strong>×'+h.count+'</strong></button></section>':'';
  return '<section class="chem-side-profile"><span class="chem-side-eyebrow">'+esc(String(target).toUpperCase())+' CHEMISTRY</span>'+playerFaceChip(target,true)+'<div class="chem-side-base"><b>'+model.analysis.base+'경기</b><span>출전</span><b>'+model.analysis.baseRate+'%</b><span>승률</span><b>'+model.analysis.baseGoals+'골</b><span>득점</span></div></section>'+hubHtml+
    '<section class="chem-side-section"><h3>BEST PARTNER</h3>'+partnerHtml+'</section><section class="chem-side-section nemesis-section"><h3>NEMESIS</h3>'+nemesisHtml+'<p>맞대결에서 선택 선수에게 가장 어려웠던 상대를 패배 우위 → 패배 수 → 맞대결 수 순으로 계산합니다.</p></section>';
}
function bindChemistryMapInteractions(){
  const map=$('#chemistryMap'),side=$('#chemistryMapSide');
  const focus=name=>{if(!name||name===chemSel)return;chemSel=name;chemOther='';renderChem();requestAnimationFrame(()=>$('#chemistryMap')?.scrollIntoView({block:'nearest',behavior:'smooth'}));};
  const setLineFocus=name=>{
    const svg=map?.querySelector('.chemistry-map-svg');if(!svg)return;
    const center=svg.getAttribute('data-chem-center')||'',connected=new Set(name?[name]:[]);svg.classList.toggle('chem-line-focus-mode',!!name);
    svg.querySelectorAll('.chem-map-link,.chem-map-best-link').forEach(line=>{
      const a=line.getAttribute('data-chem-a')||'',b=line.getAttribute('data-chem-b')||'';
      const active=!!name&&(a===name||b===name||(name===center&&(a===center||b===center)));line.classList.toggle('chem-link-active',active);if(active){connected.add(a);connected.add(b);}
    });
    const status=$('#chemFocusStatus');if(status)status.textContent=name?name+' · 직접 연결 선수 '+Math.max(0,connected.size-1)+'명 강조':'선수에 커서를 올리면 직접 연결된 선수만 강조됩니다.';
    svg.querySelectorAll('.chem-map-node,.chem-map-best-node,.chem-map-center').forEach(node=>{const player=node.getAttribute('data-chem-focus')||center;node.classList.toggle('chem-node-active',!!name&&connected.has(player));node.classList.toggle('chem-node-selected',!!name&&player===name);node.style.opacity=name&&!connected.has(player)?'.10':'1';});
  };
  if(map){
    map.querySelectorAll('[data-chem-focus]').forEach(el=>{
      const name=el.getAttribute('data-chem-focus')||'',run=()=>focus(name);
      el.addEventListener('click',run);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();run();}});
      el.addEventListener('mouseenter',()=>setLineFocus(name));el.addEventListener('mouseleave',()=>setLineFocus(''));el.addEventListener('focus',()=>setLineFocus(name));el.addEventListener('blur',()=>setLineFocus(''));
    });
    const centerNode=map.querySelector('.chem-map-center');
    if(centerNode){const centerName=map.querySelector('.chemistry-map-svg')?.getAttribute('data-chem-center')||'';centerNode.addEventListener('mouseenter',()=>setLineFocus(centerName));centerNode.addEventListener('mouseleave',()=>setLineFocus(''));centerNode.addEventListener('focus',()=>setLineFocus(centerName));centerNode.addEventListener('blur',()=>setLineFocus(''));}
  }
  if(side){
    side.querySelectorAll('[data-chem-map-focus]').forEach(el=>el.addEventListener('click',()=>focus(el.getAttribute('data-chem-map-focus'))));
    side.querySelectorAll('[data-chem-other]').forEach(el=>el.addEventListener('click',()=>{
      const name=el.getAttribute('data-chem-other');if(!name||name===chemSel)return;
      chemOther=name;const input=$('#chemOther');if(input)input.value=name;renderPair(chemSel,chemOther);updateChemCompareButton();$('#chemPair')?.scrollIntoView({block:'nearest',behavior:'smooth'});
    }));
  }
}
function fitChemistryMap(map){
  const svg=map.querySelector('svg');if(!svg)return;
  svg.querySelectorAll('image').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
  const boxes=[...svg.querySelectorAll(':scope > g')].map(g=>g.getBBox()).filter(b=>b.width&&b.height);
  if(!boxes.length)return;
  const pad=28,x=Math.min(...boxes.map(b=>b.x))-pad,y=Math.min(...boxes.map(b=>b.y))-pad;
  const width=Math.max(...boxes.map(b=>b.x+b.width))-x+pad,height=Math.max(...boxes.map(b=>b.y+b.height))-y+pad;
  svg.setAttribute('viewBox',[x,y,width,height].join(' '));svg.style.aspectRatio=width+'/'+height;
}
let chemistryZoom=100,chemistryZoomObserver=null,chemistryPan={x:0,y:0},chemistryGestureUntil=0;
function paintChemistryViewport(){
  const map=$('#chemistryMap'),svg=map?.querySelector('svg');
  $('#chemZoomValue').textContent=Math.round(chemistryZoom)+'%';
  $('#chemZoomOut').disabled=!svg||chemistryZoom<=50;$('#chemZoomIn').disabled=!svg||chemistryZoom>=200;
  if(!svg){if(map)map.style.height='';return;}
  const base=map.clientWidth,vb=svg.viewBox.baseVal,height=base*vb.height/vb.width;
  map.style.height=(height+2)+'px';svg.style.width=base+'px';svg.style.height=height+'px';
  svg.style.transformOrigin='0 0';svg.style.transform='translate('+chemistryPan.x+'px,'+chemistryPan.y+'px) scale('+(chemistryZoom/100)+')';
}
function setChemistryZoom(value,reset=false,anchor=null){
  const map=$('#chemistryMap'),next=Math.max(50,Math.min(200,value)),ratio=next/chemistryZoom;
  const point=anchor||{x:(map?.clientWidth||0)/2,y:(map?.clientHeight||0)/2};
  chemistryPan=reset?{x:0,y:0}:{x:point.x-(point.x-chemistryPan.x)*ratio,y:point.y-(point.y-chemistryPan.y)*ratio};
  chemistryZoom=next;paintChemistryViewport();
}
function bindChemistryZoom(){
  const map=$('#chemistryMap');
  $('#chemZoomIn').onclick=()=>setChemistryZoom(chemistryZoom+25);
  $('#chemZoomOut').onclick=()=>setChemistryZoom(chemistryZoom-25);
  $('#chemZoomFit').onclick=()=>setChemistryZoom(100,true);
  if(!map.dataset.gestureBound){
    map.dataset.gestureBound='true';const pointers=new Map();let gesture=null,moved=false;
    const local=e=>{const r=map.getBoundingClientRect();return {x:e.clientX-r.left-map.clientLeft,y:e.clientY-r.top-map.clientTop};};
    const geometry=()=>{const points=[...pointers.values()];return points.length>1?{x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2,d:Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y)}:{...points[0],d:0};};
    map.addEventListener('wheel',e=>{if(!map.querySelector('svg'))return;e.preventDefault();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?map.clientHeight:1);setChemistryZoom(chemistryZoom*Math.exp(-delta*.0015),false,local(e));},{passive:false});
    map.addEventListener('pointerdown',e=>{
      if(!map.querySelector('svg')||(e.pointerType==='mouse'&&e.button!==0))return;
      if(!pointers.size)moved=false;
      pointers.set(e.pointerId,local(e));gesture=geometry();
      if(pointers.size>1)moved=true;
      e.target.setPointerCapture?.(e.pointerId);map.classList.add('is-panning');
    });
    map.addEventListener('pointermove',e=>{
      if(!pointers.has(e.pointerId))return;
      const previous=pointers.get(e.pointerId),point=local(e);pointers.set(e.pointerId,point);const current=geometry();
      if(!moved&&Math.hypot(current.x-gesture.x,current.y-gesture.y)<4)return;
      moved=true;e.preventDefault();
      if(current.d&&gesture.d)setChemistryZoom(chemistryZoom*current.d/Math.max(1,gesture.d),false,gesture);
      chemistryPan.x+=current.x-gesture.x;chemistryPan.y+=current.y-gesture.y;
      gesture=current;paintChemistryViewport();
    });
    const finish=e=>{if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);if(moved)chemistryGestureUntil=performance.now()+500;gesture=pointers.size?geometry():null;if(!pointers.size)map.classList.remove('is-panning');};
    map.addEventListener('pointerup',finish);map.addEventListener('pointercancel',finish);map.addEventListener('lostpointercapture',finish);
    map.addEventListener('click',e=>{if(e.detail&&performance.now()<chemistryGestureUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
    map.addEventListener('dragstart',e=>e.preventDefault());
  }
  if(!chemistryZoomObserver){let width=0;chemistryZoomObserver=new ResizeObserver(entries=>{const next=entries[0].contentRect.width;if(next&&Math.abs(next-width)>1){width=next;paintChemistryViewport();}});chemistryZoomObserver.observe(map);}
  setChemistryZoom(100,true);
}
let chemistryMapCache=null;
function renderChemistryMap(){
  if(!renderCalculationCache)return withRenderCalculationCache(renderChemistryMap);
  const map=$('#chemistryMap'),side=$('#chemistryMapSide'),note=$('#chemMapNote'),depthSel=$('#chemDepth');if(!map||!side)return;
  chemDepth=chemDepth===3?3:2;if(depthSel)depthSel.value=String(chemDepth);
  if(!chemSel){map.innerHTML='<div class="empty chemistry-map-empty">분석할 선수를 선택해 주세요.</div>';side.innerHTML='';bindChemistryZoom();return;}
  const recordLinks=teamPlayerRecordLinks();
  const key=JSON.stringify([chemSel,chemDepth,comp,chemYear,chemMatches().map(match=>match.id)]);
  if(chemistryMapCache?.recordLinks!==recordLinks||chemistryMapCache.key!==key){
    chemistryMapCache={recordLinks,key,model:chemistryMapModel(chemSel,chemDepth)};
  }
  const cache=chemistryMapCache,photo=playerPhoto(chemSel);
  if(cache.photo!==photo||!cache.svg){
    cache.photo=photo;
    cache.svg=chemistryMapSvg(chemSel,cache.model,photo);
  }
  // Refit and rebind the fresh SVG for the current viewport and font geometry.
  map.innerHTML=cache.svg;fitChemistryMap(map);side.innerHTML=chemistryMapSideHtml(chemSel,cache.model);
  if(note){
    const period=chemYear==='ALL'?'전체 연도':chemYear+'년';
    note.textContent=chemDepth===3
      ?period+' · 기준선수 BEST 12명 → 각자의 BEST #1·#2 → 바깥 선수의 BEST #1·#2까지 3단계로 확장합니다. BEST #1 피지목 횟수가 가장 많은 선수를 CHEMISTRY HUB로 표시합니다.'
      :period+' · 기준선수 BEST 12명 → 각 선수의 전체 기록 BEST #1·#2까지 2단계로 표시합니다. BEST #1 피지목 횟수가 가장 많은 선수를 CHEMISTRY HUB로 표시합니다.';
  }
  bindChemistryMapInteractions();bindChemistryZoom();if(typeof bindDuoMap==='function')bindDuoMap();
}

function normalizePlayerPhotoUrl(src){
  let v=String(src||'').trim().replace(/&amp;/g,'&').replace(/^['"]|['"]$/g,'').trim();
  if(!v)return '';
  const formula=photoFormulaArgument(v);
  if(formula){if(formula.url===null)return '';v=formula.url.trim();}
  if(/^=|^#(?:VALUE!|REF!|N\/A|NAME\?|SPILL!|BLOCKED!)/i.test(v))return '';
  if(/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(v))return v;
  if(/^www\./i.test(v))v='https://'+v;
  // Accept repository-relative images; reject executable, local, and unknown URL schemes.
  if(/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:/i.test(v))return '';
  if(/[\u0000-\u001f\u007f]/.test(v))return '';
  if(!/^https?:|^\/\//i.test(v)&&!/[\/]|\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#]|$)/i.test(v))return '';
  if(v.includes('\\'))return '';
  try{
    const u=new URL(v,location.href);
    if(!['https:','http:'].includes(u.protocol) || u.username || u.password)return '';
    if(u.hostname==='github.com'){
      const p=u.pathname.split('/');
      if(p[3]==='blob' && p.length>=6){u.hostname='raw.githubusercontent.com';p.splice(3,1);u.pathname=p.join('/');}
    }
    if(u.hostname==='drive.google.com'||u.hostname==='www.drive.google.com'){
      const m=u.pathname.match(/\/file\/d\/([^/]+)/), id=m?m[1]:u.searchParams.get('id');
      if(!id||!/^[\w-]+$/.test(id))return '';
      const image=new URL('https://drive.google.com/thumbnail');
      image.searchParams.set('id',id);image.searchParams.set('sz','w800');
      const key=u.searchParams.get('resourcekey');if(key)image.searchParams.set('resourcekey',key);
      return image.href;
    }
    if(u.hostname==='dropbox.com'||u.hostname==='www.dropbox.com'){
      u.searchParams.delete('dl');u.searchParams.set('raw','1');
    }
    return u.href;
  }catch(e){return '';}
}

function updatePlayerCardPhotoStatus(){
  const box=document.getElementById('playerCardPhotoStatus'),wrap=document.getElementById('playerCardPhotoWrap');if(!box||!wrap)return;
  box.hidden=!admin;
  const img=wrap.querySelector('img'),kind=wrap.dataset.photoKind==='uploaded'?'관리자 업로드 사진':wrap.dataset.photoKind==='cutout'?'사진(URL) 배경삭제':'사진(URL)',state=wrap.dataset.photoState;
  if(state==='loading')box.textContent=kind+' · 사진을 불러오는 중입니다.';
  else if(state==='loaded')box.textContent=kind+' · 표시 완료';
  else if(state==='original-fallback')box.textContent='배경삭제 사진 연결 실패 · 기존 사진으로 전환 중입니다.';
  else if(state==='unavailable')box.textContent='사진을 불러오지 못했습니다. 엑셀 URL과 공개 설정을 확인해 주세요.';
  else box.textContent='등록된 사진 URL이 없습니다.';
}
function playerPhotoCandidates(source){
  const first=normalizePlayerPhotoUrl(source);if(!first)return [];
  const urls=[first];
  try{
    const u=new URL(first);
    if(u.hostname==='drive.google.com'&&u.searchParams.has('id')){
      const backup=new URL('https://drive.google.com/uc');
      backup.searchParams.set('export','view');backup.searchParams.set('id',u.searchParams.get('id'));
      const key=u.searchParams.get('resourcekey');if(key)backup.searchParams.set('resourcekey',key);
      urls.push(backup.href);
    }
  }catch(e){}
  return [...new Set(urls)];
}
function handlePlayerPhotoError(img){
  if(!img.isConnected)return;
  const sources=playerPhotoCandidates(img.dataset.playerPhotoSource||'');
  const next=(Number(img.dataset.photoIndex)||0)+1;
  if(next<sources.length){img.dataset.photoIndex=String(next);img.src=sources[next];return;}
  const wrapper=img.parentElement||img.parentNode;
  const fallback=img.dataset.playerPhotoFallback;delete img.dataset.playerPhotoFallback;
  if(fallback&&playerPhotoCandidates(fallback).length){
    img.dataset.playerPhotoSource=fallback;img.dataset.photoIndex='0';
    if(wrapper){wrapper.dataset.photoKind='original';wrapper.dataset.photoState='original-fallback';wrapper.title='배경삭제 사진을 불러오지 못해 기존 사진(URL)을 표시합니다.';}
    img.src=playerPhotoCandidates(fallback)[0];if(wrapper?.id==='playerCardPhotoWrap')updatePlayerCardPhotoStatus();return;
  }
  if(wrapper){wrapper.title='사진을 불러오지 못했습니다. 사진 링크와 공개 설정을 확인해 주세요.';wrapper.dataset.photoState='unavailable';}
  img.remove();if(wrapper?.id==='playerCardPhotoWrap')updatePlayerCardPhotoStatus();
}
function playerPhoto(name,year=chemYear){
  const uploaded=uploadedPlayerPhoto(name);if(uploaded)return uploaded;
  const row=selectPlayerRoster(name,year==='ALL'?'':year);
  return normalizePlayerPhotoUrl(row?.photo||'');
}
function playerFaceChip(name,large,year=chemYear){
  const nm=String(name||""), photo=playerPhoto(nm,year);
  const initial=esc(Array.from(nm.replace(/\s+/g,"")).slice(0,1).join("")||"선");
  const image=photo?'<img src="'+esc(photo)+'" data-player-photo-source="'+esc(photo)+'" data-photo-index="0" alt="'+esc(nm)+' 선수 사진" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="handlePlayerPhotoError(this)">':'';
  return '<span class="player-face-chip'+(large?' large':'')+'"><span class="player-face"><span class="player-face-fallback">'+initial+'</span>'+image+'</span><span class="player-face-name">'+esc(nm)+'</span></span>';
}

function monthlyPlayerStats(player){
  const all=matches().filter(m=>{
    const d=normDate(m.date);
    return d && (chemYear==="ALL" || d.slice(0,4)===chemYear);
  });
  const M={}; all.forEach(m=>M[m.id]=m);
  const ids=new Set(all.map(m=>m.id));
  const bucket={};
  const get=ym=>bucket[ym]||(bucket[ym]={month:ym,att:0,w:0,d:0,l:0,g:0,pts:0,teams:{},teamGames:0,attendanceRate:0,winRate:0});
  const seen=new Set();
  verifiedRecords().attendance.forEach(r=>{
    if(!r.player || r.player!==player || !ids.has(r.id)) return;
    const key=r.id+"|"+r.player;
    if(seen.has(key)) return;
    seen.add(key);
    const m=M[r.id]; if(!m) return;
    const ym=normDate(m.date).slice(0,7); if(!ym) return;
    const B=get(ym), team=String(r.team||"").trim();
    B.att++;
    if(team) B.teams[team]=(B.teams[team]||0)+1;
    const res=matchResult(m,team);
    if(res==="W"){B.w++;B.pts+=3;} else if(res==="D"){B.d++;B.pts++;} else if(res==="L") B.l++;
    applyPersonalPointDeduction(B,m,team);
  });
  verifiedRecords().goals.forEach(r=>{
    if(!r.player || r.player!==player || !ids.has(r.id)) return;
    const m=M[r.id]; if(!m) return;
    const ym=normDate(m.date).slice(0,7); if(!ym) return;
    get(ym).g+=num(r.g);
  });
  let months=[];
  if(chemYear!=="ALL") months=Array.from({length:12},(_,i)=>chemYear+"-"+String(i+1).padStart(2,"0"));
  else {
    const existing=[...new Set(all.map(m=>normDate(m.date).slice(0,7)).filter(Boolean))].sort();
    months=existing;
  }
  months.forEach(ym=>{
    const B=get(ym);
    let main=Object.entries(B.teams).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"ko-KR"))[0];
    let mainTeam=main?main[0]:"";
    if(!mainTeam){
      const y=ym.slice(0,4);
      const rr=DB.roster.find(r=>r.player===player && (!r.year || String(r.year)===y));
      mainTeam=rr?String(rr.team||"").trim():"";
    }
    B.mainTeam=mainTeam;
    const monthEnd=new Date(Date.UTC(Number(ym.slice(0,4)),Number(ym.slice(5,7)),0)).toISOString().slice(0,10);
    const cutoff=[monthEnd,squadQueryContext().date].sort()[0];
    B.displayTeam=playerSquadDisplayTeam(player,{asOf:cutoff});
    B.teamGames=playerOpportunityCount(player,all.filter(m=>normDate(m.date).slice(0,7)===ym),mainTeam);
    B.attendanceRate=pct(B.att,B.teamGames);
    B.winRate=pct(B.w,B.w+B.d+B.l);
  });
  return months.map(ym=>bucket[ym]).filter(Boolean);
}
function monthlyMetricInfo(){
  return {
    att:{label:"경기수",unit:"경기",pct:false},
    g:{label:"득점",unit:"골",pct:false},
    wdl:{label:"승·무·패",unit:"경기",pct:false,multi:true},
    pts:{label:"승점",unit:"점",pct:false},
    winRate:{label:"승률",unit:"%",pct:true},
    attendanceRate:{label:"출석률",unit:"%",pct:true}
  }[monthlyMetric] || {label:"득점",unit:"골",pct:false};
}
function monthlyLineChart(rows){
  const info=monthlyMetricInfo();
  if(!rows.length) return '<div class="empty">월별 그래프를 표시할 경기 기록이 없습니다.</div>';
  const W=Math.max(760,rows.length*72), H=info.multi?330:300, L=48,R=24,T=info.multi?55:30,B=54, cw=W-L-R,ch=H-T-B;
  const x=i=>L+(rows.length===1?cw/2:(cw*i/(rows.length-1)));

  if(info.multi){
    const series=[
      {key:"w",label:"승",cls:"monthly-chart-win",color:"#00a85a",shift:-4,labelDy:-11},
      {key:"d",label:"무",cls:"monthly-chart-draw",color:"#f28c28",shift:0,labelDy:4},
      {key:"l",label:"패",cls:"monthly-chart-loss",color:"#e90052",shift:4,labelDy:16}
    ];
    const allVals=series.flatMap(S=>rows.map(r=>num(r[S.key])));
    let max=Math.max(1,...allVals);
    max=Math.max(1,Math.ceil(max*1.2));
    const y=v=>T+ch-(Math.max(0,Math.min(max,v))/max)*ch;
    let grid='';
    for(let i=0;i<=4;i++){
      const yy=T+ch*i/4, val=Math.round(max*(1-i/4));
      grid+='<line class="monthly-chart-grid" x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'"></line>'+ 
        '<text class="monthly-chart-axis" x="'+(L-8)+'" y="'+(yy+4)+'" text-anchor="end">'+val+'</text>';
    }
    const legend='<g class="monthly-chart-legend">'+series.map((S,i)=>{
      const lx=L+i*88, ly=22;
      return '<line class="'+S.cls+'" x1="'+lx+'" y1="'+ly+'" x2="'+(lx+22)+'" y2="'+ly+'" stroke="'+S.color+'"></line>'+ 
        '<circle class="'+S.cls+'" cx="'+(lx+11)+'" cy="'+ly+'" r="3.5" fill="'+S.color+'"></circle>'+
        '<text x="'+(lx+30)+'" y="'+ly+'" fill="'+S.color+'">'+S.label+'</text>';
    }).join('')+'</g>';
    const axisLabels=rows.map((r,i)=>{
      const lab=chemYear==="ALL"?r.month:r.month.slice(5)+"월";
      return '<text class="monthly-chart-axis" x="'+x(i)+'" y="'+(H-20)+'" text-anchor="middle">'+esc(lab)+'</text>';
    }).join('');
    const lines=series.map((S,si)=>{
      const vals=rows.map(r=>num(r[S.key]));
      const pts=rows.map((r,i)=>(x(i)+S.shift)+','+y(vals[i])).join(' ');
      const poly=rows.length>1?'<polyline class="monthly-chart-line '+S.cls+'" style="animation-delay:'+(si*90)+'ms" points="'+pts+'"></polyline>':'';
      const points=rows.map((r,i)=>{
        const delay=170+i*45+si*70, val=vals[i], xx=x(i)+S.shift, yy=y(val);
        return '<circle class="monthly-chart-dot '+S.cls+'" style="animation-delay:'+delay+'ms" cx="'+xx+'" cy="'+yy+'" r="3.5"><title>'+esc(r.month)+' · '+S.label+' '+val+'경기</title></circle>'+ 
          '<text class="monthly-chart-value '+S.cls+'" style="animation-delay:'+(delay+35)+'ms" x="'+xx+'" y="'+Math.max(12,Math.min(H-B-2,yy+S.labelDy))+'">'+val+'</text>';
      }).join('');
      return poly+points;
    }).join('');
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(chemSel)+' 월별 승 무 패 그래프">'+grid+legend+lines+axisLabels+'</svg>';
  }

  const vals=rows.map(r=>num(r[monthlyMetric]));
  let max=info.pct?100:Math.max(1,...vals);
  if(!info.pct) max=Math.max(1,Math.ceil(max*1.15));
  const min=monthlyMetric==='pts'?Math.min(0,Math.floor(Math.min(...vals)*1.15)):0;
  const y=v=>T+ch-((Math.max(min,Math.min(max,v))-min)/(max-min))*ch;
  const pts=rows.map((r,i)=>x(i)+','+y(vals[i])).join(' ');
  const area=rows.length>1?L+','+y(0)+' '+pts+' '+x(rows.length-1)+','+y(0):'';
  let grid='';
  for(let i=0;i<=4;i++){
    const yy=T+ch*i/4, val=Math.round(max-(max-min)*i/4);
    grid+='<line class="monthly-chart-grid" x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'"></line>'+ 
      '<text class="monthly-chart-axis" x="'+(L-8)+'" y="'+(yy+4)+'" text-anchor="end">'+val+(info.pct?'%':'')+'</text>';
  }
  const labels=rows.map((r,i)=>{
    const lab=chemYear==="ALL"?r.month:r.month.slice(5)+"월";
    const delay=180+i*45;
    return '<text class="monthly-chart-axis" x="'+x(i)+'" y="'+(H-20)+'" text-anchor="middle">'+esc(lab)+'</text>'+ 
      '<circle class="monthly-chart-dot" style="animation-delay:'+delay+'ms" cx="'+x(i)+'" cy="'+y(vals[i])+'" r="3.5"><title>'+esc(r.month)+' · '+info.label+' '+vals[i]+info.unit+'</title></circle>'+ 
      '<text class="monthly-chart-value" style="animation-delay:'+(delay+40)+'ms" x="'+x(i)+'" y="'+Math.max(14,y(vals[i])-10)+'">'+vals[i]+(info.pct?'%':'')+'</text>';
  }).join('');
  return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(chemSel)+' 월별 '+info.label+' 그래프">'+ 
    '<defs><linearGradient id="monthlyArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#37003c"/><stop offset="100%" stop-color="#37003c" stop-opacity="0"/></linearGradient></defs>'+grid+ 
    (rows.length>1?'<polygon class="monthly-chart-area" points="'+area+'"></polygon><polyline class="monthly-chart-line" points="'+pts+'"></polyline>':'')+labels+'</svg>';
}
function renderMonthlyPlayerStats(){
  const chart=$("#monthlyChart"); if(!chart) return;
  const rows=monthlyPlayerStats(chemSel);
  const active=rows.filter(r=>r.att||r.g||r.teamGames);
  const shown=chemYear==="ALL"?active:rows;
  const total=active.reduce((a,r)=>({att:a.att+r.att,g:a.g+r.g,pts:a.pts+r.pts,w:a.w+r.w,d:a.d+r.d,l:a.l+r.l,teamGames:a.teamGames+r.teamGames}),{att:0,g:0,pts:0,w:0,d:0,l:0,teamGames:0});
  const overallWin=pct(total.w,total.w+total.d+total.l), overallAtt=pct(total.att,total.teamGames);
  $("#monthlyStatNote").textContent=(chemYear==="ALL"?"전체 기록의 실제 경기 월":"선택 연도의 1월~12월")+" · "+chemSel+" 기준";
  $("#monthlySummary").innerHTML=[
    ["경기수",total.att+"경기"],["득점",total.g+"골"],["승점",total.pts+"점"],["승률",overallWin+"%"],["출석률",overallAtt+"%"]
  ].map(x=>'<div class="monthly-summary-item"><div class="k">'+x[0]+'</div><div class="v">'+x[1]+'</div></div>').join('');
  chart.innerHTML=monthlyLineChart(shown);
  $("#monthlyStatTable").innerHTML=shown.length?tbl(
    [{t:"월"},{t:"주 소속"},{t:"경기",n:1},{t:"승",n:1},{t:"무",n:1},{t:"패",n:1},{t:"승률",n:1},{t:"득점",n:1},{t:"승점",n:1},{t:"팀 경기",n:1},{t:"출석률",n:1}],
    shown.map(r=>[esc(r.month),r.displayTeam&&r.displayTeam!=='-'?teamChip(r.displayTeam):'<span class="muted">—</span>',r.att,r.w,r.d,r.l,r.winRate+'%',r.g,r.pts,r.teamGames,r.attendanceRate+'%'])
  ):'<div class="empty">월별 STATISTICS를 계산할 기록이 없습니다.</div>';
}

function renderPair(a,b){
  const box=$("#chemPair");
  if(!a||!b||a===b){ box.innerHTML='<div class="muted" style="font-size:12.5px">상대 선수를 고르면 두 선수의 동행 기록과 맞대결 기록을 비교해 보여줍니다.</div>'; return; }
  const {tog,vs}=pairStats(a,b);
  const rate=pct(tog.w,tog.p);
  const chip=(t)=>teamChip(t);
  const head='<div class="sec-t chem-pair-title" style="margin:0 0 10px">'+playerFaceChip(a,false)+' <span class="muted">vs</span> '+playerFaceChip(b,false)+' <span>상세 분석</span></div>';
  const t1='<div style="font-size:13.5px;margin-bottom:6px"><b>같은 팀 동행</b> '+tog.p+'경기 · '+tog.w+'·'+tog.d+'·'+tog.l+' · 승률 <b>'+rate+'%</b> · '+esc(a)+' '+tog.ag+'골 / '+esc(b)+' '+tog.bg+'골</div>';
  const t2='<div style="font-size:13.5px;margin-bottom:10px"><b>맞대결</b> '+vs.p+'경기 · '+esc(a)+' '+vs.aw+'승 · 무 '+vs.d+' · '+esc(b)+' '+vs.bw+'승 · '+esc(a)+' '+vs.ag+'골 / '+esc(b)+' '+vs.bg+'골</div>';
  const rowsT=tog.rows.slice(0,10).map(x=>[esc(x.m.date), esc(x.m.comp||""), (x.m.no?esc(x.m.no):"")+(x.m.round?" / "+esc(x.m.round):""), chip(x.team),
    x.r==="W"?'<b style="color:#46A171">승</b>':x.r==="D"?'<b>무</b>':'<b style="color:#E56458">패</b>', x.ag+"골", x.bg+"골"]);
  const rowsV=vs.rows.slice(0,10).map(x=>[esc(x.m.date), esc(x.m.comp||""), (x.m.no?esc(x.m.no):"")+(x.m.round?" / "+esc(x.m.round):""), chip(x.ta)+' <span class="muted">vs</span> '+chip(x.tb),
    x.r==="W"?'<b style="color:#46A171">'+esc(a)+' 승</b>':x.r==="D"?'<b>무승부</b>':'<b style="color:#E56458">'+esc(b)+' 승</b>', x.ag+"골", x.bg+"골"]);
  box.innerHTML = head + t1 + t2 +
    '<div class="grid g2">'+
      '<div><div class="muted" style="font-size:12.5px;margin-bottom:6px">같은 팀으로 뛰 경기</div><div class="tablewrap">'+
        (rowsT.length? tbl([{t:"날짜"},{t:"대회"},{t:"경기/라운드"},{t:"팀"},{t:"결과",n:1},{t:esc(a),n:1},{t:esc(b),n:1}], rowsT) : '<div class="empty">함께 뛰 경기가 없습니다.</div>')+'</div></div>'+
      '<div><div class="muted" style="font-size:12.5px;margin-bottom:6px">서로 다른 팀으로 만난 경기</div><div class="tablewrap">'+
        (rowsV.length? tbl([{t:"날짜"},{t:"대회"},{t:"경기/라운드"},{t:"대결"},{t:"결과",n:1},{t:esc(a),n:1},{t:esc(b),n:1}], rowsV) : '<div class="empty">맞대결 기록이 없습니다.</div>')+'</div></div>'+
    '</div>';
}
function renderChem(){
  if(!renderCalculationCache)return withRenderCalculationCache(renderChem);
  const ys = yearList(), ysel = $("#chemYear");
  if(chemYear!=="ALL" && !ys.includes(chemYear)) chemYear="ALL";
  ysel.innerHTML = '<option value="ALL"'+(chemYear==="ALL"?" selected":"")+'>전체 연도</option>'+
    ys.map(y=>'<option'+(y===chemYear?" selected":"")+'>'+esc(y)+'</option>').join("");
  const names = chemPlayers();
  const sel = $("#chemPlayer"), otherInput = $("#chemOther");
  const playerSuggest=$("#chemPlayerSuggest"), otherSuggest=$("#chemOtherSuggest");
  if(!names.length){
    chemSel='';chemOther='';updateChemCompareButton();
    sel.value='';
    if(playerSuggest){playerSuggest.innerHTML='';playerSuggest.classList.remove("on");}
    $("#chemSum").innerHTML='<span class="muted">해당 조건의 경기 기록이 없습니다.</span>';
    otherInput.value='';
    if(otherSuggest){otherSuggest.innerHTML='';otherSuggest.classList.remove("on");}
    $("#chemPair").innerHTML='';
    if($("#monthlySummary")) $("#monthlySummary").innerHTML='';
    if($("#monthlyChart")) $("#monthlyChart").innerHTML='<div class="empty">월별 STATISTICS를 표시할 선수가 없습니다.</div>';
    if($("#monthlyStatTable")) $("#monthlyStatTable").innerHTML='';
    $("#chemMate").innerHTML='<div class="empty">데이터가 없습니다.</div>';
    $("#chemCoach").innerHTML='<div class="empty">데이터가 없습니다.</div>';
    if($("#chemistryMap")) $("#chemistryMap").innerHTML='<div class="empty chemistry-map-empty">CHEMISTRY MAP을 표시할 선수가 없습니다.</div>';
    if($("#chemistryMapSide")) $("#chemistryMapSide").innerHTML=''; return;
  }
  if(!chemSel || !names.includes(chemSel)) chemSel = names.includes(DB.settings?.analysisStartPlayer)?DB.settings.analysisStartPlayer:names[0];
  sel.value = chemSel;
  if(playerSuggest){playerSuggest.innerHTML='';playerSuggest.classList.remove("on");}
  const others = names.filter(n=>n!==chemSel);
  if(chemOther && !others.includes(chemOther)) chemOther="";
  otherInput.value = chemOther || '';
  if(otherSuggest){otherSuggest.innerHTML='';otherSuggest.classList.remove("on");}
  const c = chemistry(chemSel);
  $("#chemSum").innerHTML = '<div class="chem-selected-summary">'+playerFaceChip(chemSel,true)+'<span>· '+(chemYear==="ALL"?"전체 연도":chemYear+"년")+
    ' 기준 <b>'+c.base+'경기</b> 출전 · 승률 <b>'+c.baseRate+'%</b> ('+c.bw+'·'+c.bd+'·'+c.bl+') · 득점 <b>'+c.baseGoals+'골</b> (경기당 '+c.baseGpg+'골)</span></div>';
  $("#chemSum").innerHTML+='<p class="chem-goal-scope">베스트 커플 득점은 <b>두 선수가 같은 경기·같은 팀으로 함께 출석한 경기</b>에서의 각 선수 득점입니다. 상대팀으로 만났거나 한 선수만 출석한 경기의 골은 제외되어, 위의 전체 출석경기 득점과 다를 수 있습니다.</p>';
  $("#chemSum").innerHTML+='<p class="chem-goal-scope">경기일에 유효한 팀스쿼드와 선수 시작일을 적용합니다. 스쿼드만으로 출석이나 득점을 추가하지 않습니다. 출석팀 불일치·시작일 이전 기록은 분석에서 제외하며 관리자가 원본을 확인할 수 있습니다.</p>';
  $("#chemSum").innerHTML+='<details class="chem-record-method"><summary>신규 기록 보너스 · DUO 계산 기준</summary>'+newRecordMethodHtml()+'</details>';
  const squadIssues=squadRecordIssues(chemMatches(),[chemSel,chemOther]);
  if(squadIssues.length)$("#chemSum").innerHTML+='<p class="chem-goal-scope">선택 선수의 스쿼드·시작일 확인 대상 '+squadIssues.length+'건이 있습니다. 원본 확인 전 분석 결과는 잠정값입니다.</p>';
  if($("#monthlyMetric")) $("#monthlyMetric").value=monthlyMetric;
  renderChemistryMap();
  renderMonthlyPlayerStats();
  const bar = v => '<div class="bar"><i style="width:'+Math.min(v,100)+'%;background:'+(v>=60?"#46A171":v>=40?"#2783DE":"#D5803B")+'"></i></div>';
  const main = c.mates.filter(x=>x.p>=2);
  const rowsM = (main.length>=10? main : main.concat(c.mates.filter(x=>x.p<2))).slice(0,10);
  $("#chemMate").innerHTML = rowsM.length? tbl(
    [{t:"동료"},{t:"동행",n:1},{t:"승·무·패",n:1},{t:"승률",n:1},{t:"출석률",n:1},{t:"동행 중 본인 득점",n:1},{t:"동행 중 동료 득점",n:1},{t:"신규 기록 · 동행 합계"},{t:"기록 보너스",n:1},{t:"커플점수",n:1},{t:""}],
    rowsM.map(x=>[playerFaceChip(x.name,false), x.p+"경기", x.w+"·"+x.d+"·"+x.l, x.rate+"%", x.att+"%", x.tg+"골", x.mg+"골", esc(partnerRecordSummary(x)), "+"+x.appliedRecordBonus.toFixed(2), "<b>"+x.score+"</b>", bar(x.score)]))
    : '<div class="empty">2경기 이상 함께 뛰어 분석할 조합이 없습니다.</div>';
  $("#chemCoach").innerHTML = c.coaches.length? tbl(
    [{t:"감독"},{t:"동행",n:1},{t:"승·무·패",n:1},{t:"승률",n:1},{t:"출석률",n:1},{t:"본인 득점",n:1},{t:"감독점수",n:1},{t:""}],
    c.coaches.slice(0,10).map(x=>[esc(x.name), x.p+"경기", x.w+"·"+x.d+"·"+x.l, x.rate+"%", x.att+"%", x.tg+"골", "<b>"+x.score+"</b>", bar(x.score)]))
    : '<div class="empty">해당 경기일에 적용되는 팀스쿼드 감독 기록이 없습니다.</div>';
  renderPair(chemSel, chemOther);
  updateChemCompareButton();
}
function rosterStats(){
  const ps = playerStats(), byName = {};
  ps.forEach(p=>byName[p.player]=p);
  const teamGames={};
  matches().forEach(m=>{ [m.home,m.away].forEach(t=>{ if(t) teamGames[t]=(teamGames[t]||0)+1; }); });
  const out = DB.roster.filter(r=>r.player&&!isOwnGoalPlayer(r.player)).map(r=>{
    const p = byName[r.player] || {att:0,g:0};
    const tg = p.teamGames || 0;
    return { year:r.year, team:playerSquadDisplayTeam(r.player), no:r.no, player:r.player, pos:r.pos, memo:r.memo, photo:r.photo||"",
      att:p.att||0, g:p.g||0, teamGames:tg, rate:pct(p.att||0, tg) };
  });
  const known = new Set(out.map(r=>r.player));
  ps.filter(p=>!known.has(p.player) && p.att>0).forEach(p=>out.push({
    year:"", team:playerSquadDisplayTeam(p.player), no:"", player:p.player, pos:"", memo:"명단 미등록", photo:"",
    att:p.att, g:p.g, teamGames:p.teamGames, rate:pct(p.att,p.teamGames) }));
  return out.sort((a,b)=> (a.team||"").localeCompare(b.team||"") || b.att-a.att || b.g-a.g);
}
function autoHalf(m){
  const d=String(m.date||""), y=d.slice(0,4);
  if(!/^\d{4}$/.test(y)) return "";
  const c=seasonCfg(y);
  if(d>=c.h1s && d<=c.h1e) return "\uc0c1\ubc18\uae30";
  if(d>=c.h2s && d<=c.h2e) return "\ud558\ubc18\uae30";
  return "";
}
function buildRecordXlsx(){
  if(verifiedRecords().issues.some(r=>r.blocked))throw new Error("충돌 경기를 먼저 수정해 주세요. 원본 보관은 JSON 백업을 사용하세요.");
  assertMatchMetadata(scheduleMatches(),{requireSquads:true});
  const mrows=[];
  scheduleMatches().slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")).forEach(m=>{
    [[m.home,m.away,m.hs,m.as,exportAdditionalFouls(m,m.home)],[m.away,m.home,m.as,m.hs,exportAdditionalFouls(m,m.away)]].forEach(([t,o,gf,ga,f])=>{
      if(!t) return;
      const att = verifiedRecords().allAttendance.filter(a=>a.id===m.id && a.team===t);
      const coach = squadStaffAtMatch(m,t).directors.join(", ");
      const sc = verifiedRecords().allRecords.goals.filter(g=>g.id===m.id && g.team===t && g.g>0)
        .map(g=>g.player+" "+g.g).join(", ");
      const ac = verifiedRecords().allRecords.goals.filter(g=>g.id===m.id && g.team===t && num(g.a)>0)
        .map(g=>g.player+" "+num(g.a)).join(", ");
      const pf = verifiedRecords().allRecords.fouls.filter(g=>g.id===m.id && g.team===t && num(g.fouls)>0)
        .map(g=>g.player+" "+num(g.fouls)).join(", ");
      const sv = verifiedKeeperEntries(true).filter(g=>g.id===m.id && g.team===t).map(g=>g.text).join(", ");
      const mom = verifiedRecords().allRecords.moms.filter(g=>g.id===m.id && g.team===t && num(g.mom)>0)
        .map(g=>g.player+(num(g.mom)>1?" "+num(g.mom):"")).join(", ");
      mrows.push(uniRow(m.date, m.comp, halfLabel(matchHalfKey(m)), m.round||"", m.no||"", t, coach, o, gf, ga, f, att.map(a=>a.player), sc, isForfeitTeam(m,t)?"몰수패":"", matchTeamGroup(m,t), ac||(m[t===m.home?'hAssistsRecorded':'aAssistsRecorded']===true?'0':''), pf, sv, mom, "", matchPointDeduction(m,t),matchYoutubeUrls(m).join("\n")));
    });
  });
  const registered=draftPlayerNameSet();
  const rs = rosterStats().filter(r=>draftPlayerVisible(r.player,registered));
  return [
    { name:UNI.name, head:UNI.head, rows:mrows },
    exportAllTimeSheet(),
    ...exportAllTimeAwardSheets(),
    exportLeadershipSheet(),
    window.GGFCManagers.exportChampionships(),
    { name:"선수명단", head:"연도,팀,등번호,선수,영문이름,포지션,비고,사진(URL),사진(URL) 배경삭제,시즌,시작일자,출석,팀경기수,출석률,득점누계,어시스트누계,개인파울누계,선방누계,MOM누계",
      rows: rs.map(r=>{
        const raw=(DB.roster||[]).find(x=>String(x.player||"").trim()===String(r.player||"").trim() && String(x.year||"").trim()===String(r.year||"").trim()) ||
                  (DB.roster||[]).find(x=>String(x.player||"").trim()===String(r.player||"").trim()) || {};
        const psAll=playerStats().find(p=>p.player===r.player)||{};
        return [r.year||"", r.team||"", r.no||"", r.player, raw.engName||"", r.pos||"", r.memo||"", r.photo||"", raw.photoCutout||"", raw.season||"", raw.startDate||"", r.att, r.teamGames, r.rate+"%", r.g, psAll.a||0, psAll.f||0, psAll.sv||0, psAll.mom||0].map(String);
      }) },
    { name:"팀스쿼드", head:"날짜,대회,반기,그룹,팀,감독,코치,"+Array.from({length:15},(_,i)=>'선수'+(i+1)).join(','),
      rows:squadRows().map(r=>[r.date,r.comp,halfLabel(r.half),r.group,r.team,r.members.find(x=>x.role==='감독')?.player||'',r.members.find(x=>x.role==='코치')?.player||'',...Array.from({length:15},(_,i)=>r.members.filter(x=>x.role==='선수')[i]?.player||'')]) },
    { name:"스페셜기록", head:SCHEMA.specials.head,
      rows: DB.specials.map(s=>[s.date||"", s.player||"", s.type||"", s.memo||""]) }
  ];
}
function logoSettingRow(type,key,label){
  ensureLogoSettings();
  const src=type==="team"?teamLogo(key):type==="league"?leagueLogo(key):headerLogo(key);
  const editable=type!=="header";
  const shownLabel=type==="team"?teamDisplayName(key):type==="league"?leagueGroupLabel(key):label;
  return '<div class="logo-row logo-row-editable" data-logo-row="'+type+'|'+esc(key)+'">'+
    '<div class="logo-preview">'+(src?'<img src="'+src+'" alt="">':esc(type==="league"?key:type==="header"?'HEAD':'LOGO'))+'</div>'+ 
    '<div class="logo-row-main">'+
      (editable?'<input class="logo-name-input" type="text" maxlength="30" value="'+esc(shownLabel)+'" data-logo-name="1" data-logo-type="'+type+'" data-logo-key="'+esc(key)+'"'+(admin?'':' disabled')+'>':'<div class="logo-row-name">'+esc(label)+'</div>')+
      (type==="team" && shownLabel!==key?'<div class="logo-key-note">DB 원본명: '+esc(key)+'</div>':'')+
    '</div>'+ 
    '<div class="logo-row-actions">'+
      (editable?'<button class="btn sm" data-logo-name-save="1" data-logo-type="'+type+'" data-logo-key="'+esc(key)+'"'+(admin?'':' disabled')+'>이름 저장</button>':'')+
      '<button class="btn sm" data-logo-pick="1" data-logo-type="'+type+'" data-logo-key="'+esc(key)+'"'+(admin?'':' disabled')+'>'+(src?'변경':'등록')+'</button>'+ 
      (src?'<button class="btn sm" data-logo-remove="1" data-logo-type="'+type+'" data-logo-key="'+esc(key)+'"'+(admin?'':' disabled')+'>삭제</button>':'')+'</div>'+ 
  '</div>';
}
function saveLogoDisplayName(type,key,input){
  if(!admin){ toast("관리자 로그인 후 수정할 수 있습니다."); return; }
  const value=String(input&&input.value||"").trim();
  if(!value){ toast("표시명을 입력해 주세요."); return; }
  ensureLogoSettings();
  if(type==="league"){
    if(key==="A") DB.settings.display.leagueA=value;
    else if(key==="B") DB.settings.display.leagueB=value;
  }else if(type==="team"){
    if(value===key) delete DB.settings.teamNames[key];
    else DB.settings.teamNames[key]=value;
  }
  save(); renderAll(); toast(value+" 표시명을 저장했습니다.");
}
function renderLogoManager(){
  const box=$("#logoManager"); if(!box) return;
  ensureLogoSettings();
  const teams=teamList();
  box.innerHTML='<div class="logo-manager-group"><div class="logo-manager-title">헤더 로고</div><div class="logo-manager-grid">'+
    logoSettingRow("header","brand","기본 헤더 로고")+logoSettingRow("header","secondary","추가 헤더 로고 · 상단 오른쪽")+'</div></div>'+ 
    '<div class="logo-manager-group"><div class="logo-manager-title">리그 로고 · 리그명</div><div class="logo-manager-grid">'+
    logoSettingRow("league","A",leagueGroupLabel("A"))+logoSettingRow("league","B",leagueGroupLabel("B"))+'</div></div>'+ 
    '<div class="logo-manager-group"><div class="logo-manager-title">팀 로고 · 팀명</div><div class="logo-manager-grid">'+
    (teams.length?teams.map(t=>logoSettingRow("team",t,teamDisplayName(t))).join(""):'<div class="muted">등록된 팀이 없습니다.</div>')+'</div></div>';
  box.querySelectorAll("[data-logo-pick]").forEach(b=>b.onclick=()=>openLogoPicker(b.dataset.logoType,b.dataset.logoKey));
  box.querySelectorAll("[data-logo-remove]").forEach(b=>b.onclick=()=>removeLogo(b.dataset.logoType,b.dataset.logoKey));
  box.querySelectorAll("[data-logo-name-save]").forEach(b=>b.onclick=()=>{
    const inp=box.querySelector('[data-logo-name="1"][data-logo-type="'+b.dataset.logoType+'"][data-logo-key="'+CSS.escape(b.dataset.logoKey)+'"]');
    saveLogoDisplayName(b.dataset.logoType,b.dataset.logoKey,inp);
  });
  box.querySelectorAll("[data-logo-name]").forEach(inp=>inp.onkeydown=e=>{ if(e.key==="Enter"){
    e.preventDefault(); saveLogoDisplayName(inp.dataset.logoType,inp.dataset.logoKey,inp);
  }});
}
let logoTarget=null;
function openLogoPicker(type,key){
  if(!admin){ toast("로고 등록은 관리자만 가능합니다."); return; }
  logoTarget={type,key};
  const input=$("#logoFilepick"); input.value=""; input.click();
}
function removeLogo(type,key){
  if(!admin) return;
  ensureLogoSettings();
  if(type==="team") delete DB.settings.teamLogos[key];
  else if(type==="league") DB.settings.leagueLogos[key]="";
  else if(type==="header") DB.settings[key==="secondary"?"headerLogoSecondary":"headerLogo"]="";
  save(); renderAll(); toast("로고를 삭제했습니다.");
}
function resizedLogoData(file){
  return new Promise((resolve,reject)=>{
    const rd=new FileReader();
    rd.onerror=()=>reject(new Error("이미지 파일을 읽지 못했습니다."));
    rd.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error("지원하지 않는 이미지 형식입니다."));
      img.onload=()=>{
        const max=240, scale=Math.min(1,max/Math.max(img.width||1,img.height||1));
        const w=Math.max(1,Math.round(img.width*scale)), h=Math.max(1,Math.round(img.height*scale));
        const cv=document.createElement("canvas"); cv.width=w; cv.height=h;
        const ctx=cv.getContext("2d"); ctx.clearRect(0,0,w,h); ctx.drawImage(img,0,0,w,h);
        resolve(cv.toDataURL("image/png"));
      };
      img.src=rd.result;
    };
    rd.readAsDataURL(file);
  });
}

function recordDataIssues(){
  const totals=new Map();
  (verifiedRecords().goals||[]).forEach(r=>{
    const key=JSON.stringify([r.id,r.team]);totals.set(key,(totals.get(key)||0)+num(r.g));
  });
  return uniqueRecordMatches(verifiedRecords().matches||[]).filter(m=>!forfeitTeamNames(m).length).map(m=>{
    const homeGoals=totals.get(JSON.stringify([m.id,m.home]))||0, awayGoals=totals.get(JSON.stringify([m.id,m.away]))||0;
    return {match:m,homeGoals,awayGoals};
  }).filter(x=>num(x.match.hs)!==x.homeGoals||num(x.match.as)!==x.awayGoals)
    .sort((a,b)=>normDate(a.match.date).localeCompare(normDate(b.match.date))||String(a.match.no).localeCompare(String(b.match.no),undefined,{numeric:true}));
}
let recordValidationCache=null;
function recordValidationIssues(){
  const records=verifiedRecords();
  if(recordValidationCache?.records===records)return recordValidationCache;
  const scores=recordDataIssues(), metadata=matchMetadataIssues(), squad=squadRecordIssues(), integrity=records.issues;
  recordValidationCache={records,scores,metadata,squad,integrity,count:scores.length+metadata.length+squad.length+integrity.length};
  return recordValidationCache;
}
function syncRecordValidationAlert(audit){
  const button=$("#lockBtn"),label=$("#lockButtonLabel"),badge=$("#recordDataAlert");
  const {count}=audit||withRenderCalculationCache(recordValidationIssues);
  badge.hidden=!count;
  badge.textContent=count>99?'99+':count||'';
  if(count)button.setAttribute('aria-label',label.textContent+' · 기록 일치 점검 '+count+'건');
  else button.removeAttribute('aria-label');
}
function renderRecordDataValidation(){
  const summary=$('#dataValidationSummary'), details=$('#dataValidationDetails'), table=$('#dataValidationTable');
  if(!summary||!details||!table)return;
  const audit=recordValidationIssues(),{scores:issues,metadata:metadataIssues,squad:squadIssues,integrity}=audit;
  syncRecordValidationAlert(audit);
  summary.textContent=issues.length
    ? '팀 점수와 득점자 합계가 다른 경기 '+issues.length+'건입니다. 원본 기록지에서 점수와 득점자 입력을 확인해 주세요. 자책골은 팀 득점에 포함하며, 몰수승·패 경기는 점검에서 제외합니다.'
    : (verifiedRecords().matches.length?'팀 점수와 득점자 합계가 일치합니다. 자책골 포함 · 몰수승·패 경기 제외':'점검할 경기 기록이 없습니다. 통합 기록지를 업로드해 주세요.');
  details.style.display=issues.length?'':'none';
  table.innerHTML=tbl([{t:'경기일'},{t:'대회 · 라운드 · 경기번호'},{t:'대진'},{t:'팀 점수'},{t:'득점자 합계'}],issues.map(({match:m,homeGoals,awayGoals})=>[
    esc(normDate(m.date)),esc([m.comp,m.round,m.no].filter(Boolean).join(' · ')),esc(m.home+' : '+m.away),num(m.hs)+' : '+num(m.as),homeGoals+' : '+awayGoals
  ]));
  const pending=audit.records.pending;
  if(pending.length){summary.textContent+=' 예정·미완료 '+pending.length+'경기는 공식 집계에서 제외합니다.';details.style.display='';table.innerHTML+='<h4>예정·미완료 경기</h4>'+tbl([{t:'경기일'},{t:'경기 ID'},{t:'대진'},{t:'제외 사유'}],pending.map(r=>[esc(r.date),esc(r.id),esc(r.team),esc(r.reason)]));}
  if(metadataIssues.length){
    summary.textContent+=' 반기·그룹 분류 확인 '+metadataIssues.length+'건.';details.style.display='';
    table.innerHTML+='<h4>팀스쿼드 반기·그룹 확인</h4>'+tbl([{t:'경기일'},{t:'대회'},{t:'팀'},{t:'확인 내용'}],metadataIssues.map(x=>[esc(x.date),esc(x.comp),esc(x.team),esc(x.reason)]));
  }
  if(squadIssues.length){
    summary.textContent+=' 스쿼드·시작일 확인 '+squadIssues.length+'건 (경기일·팀·선수별 중복 제외).';details.style.display='';
    table.innerHTML+='<h4>스쿼드·시작일 확인</h4><p>출석 원본은 유지합니다. 시작일 이전 또는 해당 팀 스쿼드에 없는 출석은 커플 분석에서 제외하며, 팀을 임의로 변경하지 않습니다. 용병 출전이라면 해당 날짜 스쿼드에 반영해 주세요.</p>'+tbl([{t:'경기일'},{t:'선수'},{t:'출석팀'},{t:'스쿼드 소속'},{t:'확인 내용'}],squadIssues.map(r=>[r.date,esc(r.player),esc(r.team),esc(r.assigned),esc(r.reason)]));
  }

  const deductions=verifiedRecords().matches.flatMap(m=>[m.home,m.away].map(team=>({m,team,points:matchPointDeduction(m,team)}))).filter(r=>r.points>0);
  if(deductions.length){details.style.display='';summary.textContent+=' 승점삭감 '+deductions.length+'건.';table.innerHTML+='<h4>팀 누적 승점삭감</h4><p>승점삭감은 해당 날짜를 포함하는 팀 누적승점에 한 번 적용합니다. 해당 경기·팀의 출석 선수 각각의 개인 누적승점에도 같은 점수를 차감합니다. 대진 결과와 능력치는 유지합니다. 확정된 대표승점 구간의 순위까지 변경하려면 해당 구간을 확인하고 다시 확정하세요.</p>'+tbl(['날짜','경기','팀','삭감점수'].map(t=>({t})),deductions.map(r=>[esc(r.m.date),esc(r.m.no+' / '+r.m.round),esc(r.team),r.points]));}
  const legacy=audit.records.matches.filter(m=>m.hExtraFouls===undefined||m.aExtraFouls===undefined);
  if(integrity.length){details.style.display='';summary.textContent+=' 경기 연결·중복 확인 '+integrity.length+'건.';table.innerHTML+='<h4>공통 계산 검증</h4><p>충돌 경기는 모든 계산에서 보류합니다. JSON 백업에 원본은 남아 있습니다. 원본 Excel/JSON에서 중복·충돌을 수정하고 재업로드하세요.</p>'+tbl(['날짜','경기 ID','팀','확인 내용'].map(t=>({t})),integrity.map(r=>[esc(r.date),esc(r.id),esc(r.team),esc(r.reason)]));}
  if(legacy.length){details.style.display='';table.innerHTML+='<p>구양식 팀파울 '+legacy.length+'경기는 기존 규칙으로 유지됩니다. 추가 파울 열이 있는 최신 Excel을 업로드하면 개인파울+추가 파울 합산으로 전환됩니다.</p>';}
}
// On-demand, browser-only image checks. Never writes player records or URLs.
let photoAuditState={signature:'',rows:[],running:false,run:0,cancel:new Set(),checked:0,total:0,finished:'',notice:''};
function photoAuditSourceRows(){
 const rows=draftRosterRows('ALL'),year=rows.map(r=>String(r.year||'').match(/20\d{2}/)?.[0]).filter(Boolean).sort().pop()||String(new Date().getFullYear());
 return [...new Set(rows.map(r=>String(r.player||'').trim()).filter(Boolean))].sort(compareNamesKo).map(name=>{
  const r=playerCardRoster(name,{year})||{};
  return {name,year,cutout:String(r.photoCutout||'').trim(),original:String(r.photo||'').trim()};
 });
}
function photoAuditStop(render=true){
 const state=photoAuditState;state.run++;state.running=false;
 [...state.cancel].forEach(fn=>fn());state.cancel.clear();
 state.rows.forEach(r=>['cutout','original'].forEach(k=>{if(['waiting','loading'].includes(r[k].status))r[k].status='stopped';}));
 if(render){state.notice="점검을 중단했습니다. 다시 점검할 수 있습니다.";renderPlayerPhotoAudit();}
}
function photoAuditProbe(url,token,timeoutMs=8000){
 return new Promise(resolve=>{
  const image=new Image();let settled=false,timer;
  const finish=status=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=image.onerror=null;photoAuditState.cancel.delete(cancel);if(status!=='ok')image.removeAttribute('src');resolve(status);};
  const cancel=()=>finish('stopped');photoAuditState.cancel.add(cancel);
  image.referrerPolicy='no-referrer';image.onload=()=>finish(image.naturalWidth>0?'ok':'error');image.onerror=()=>finish('error');
  timer=setTimeout(()=>finish('timeout'),timeoutMs);
  if(token!==photoAuditState.run||!admin)cancel();else image.src=url;
 });
}
async function startPlayerPhotoAudit(){
 if(!admin||photoAuditState.running)return;
 renderPlayerPhotoAudit();const state=photoAuditState,token=++state.run,jobs=new Map();
 state.running=true;state.finished='';state.notice='';state.checked=0;
 state.rows.forEach(row=>['cutout','original'].forEach(key=>{
  const cell=row[key];cell.status=!cell.raw?'empty':!cell.url?'invalid':'waiting';
  if(cell.url){if(!jobs.has(cell.url))jobs.set(cell.url,[]);jobs.get(cell.url).push(cell);}
 }));
 const queue=[...jobs];state.total=queue.length;let next=0;renderPlayerPhotoAudit();
 const worker=async()=>{while(next<queue.length&&token===state.run&&admin){
  const [url,cells]=queue[next++];cells.forEach(c=>c.status='loading');renderPlayerPhotoAudit();
  if(token!==state.run)break;
  const status=await photoAuditProbe(url,token);
  if(token!==state.run||!admin)break;
  cells.forEach(c=>c.status=status);state.checked++;renderPlayerPhotoAudit();
 }};
 await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
 if(token!==state.run||!admin)return;
 state.running=false;state.finished=new Date().toLocaleString('ko-KR');renderPlayerPhotoAudit();
}
function renderPlayerPhotoAudit(){
 const box=document.getElementById('playerPhotoAudit');if(!box)return;box.hidden=!admin;if(!admin)return;
 const state=photoAuditState,source=photoAuditSourceRows(),signature=JSON.stringify(source);
 if(signature!==state.signature){
  const had=!!state.signature;photoAuditStop(false);state.signature=signature;state.checked=0;state.total=0;state.finished='';
  state.notice=had?'선수 사진 정보가 변경되었습니다. 다시 점검해 주세요.':'';
  state.rows=source.map(row=>({name:row.name,year:row.year,...Object.fromEntries(['cutout','original'].map(k=>[k,{raw:row[k],url:normalizePlayerPhotoUrl(row[k]),status:row[k]?'idle':'empty'}]))}));
 }
 const bad=s=>['error','timeout','invalid'].includes(s),issue=r=>bad(r.cutout.status)||bad(r.original.status)||(!r.cutout.raw&&!r.original.raw);
 const failLinks=state.rows.reduce((n,r)=>n+Number(bad(r.cutout.status))+Number(bad(r.original.status)),0),missing=state.rows.filter(r=>!r.cutout.raw&&!r.original.raw).length;
 const start=document.getElementById('photoAuditStart'),stop=document.getElementById('photoAuditStop'),filter=document.getElementById('photoAuditIssuesOnly');
 start.disabled=state.running||!state.rows.length;stop.disabled=!state.running;start.onclick=startPlayerPhotoAudit;stop.onclick=()=>photoAuditStop();filter.onchange=renderPlayerPhotoAudit;
 document.getElementById('photoAuditStatus').textContent=state.rows.length+'명 · '+(state.running?'점검 중 '+state.checked+'/'+state.total+'개 URL':state.finished?'점검 완료 · '+state.finished:state.checked?'점검 중단 · '+state.checked+'/'+state.total+'개 URL':'점검 대기')+' · 실패/확인 필요 '+failLinks+'개 · 사진 미등록 '+missing+'명'+(state.notice?' · '+state.notice:'');
 const labels={idle:'점검 전',empty:'미등록',invalid:'주소 형식 확인',waiting:'대기',loading:'점검 중',ok:'정상',error:'불러오기 실패',timeout:'시간초과',stopped:'중단'};
 const cell=c=>'<span class="photo-audit-badge photo-audit-'+c.status+'">'+labels[c.status]+'</span>'+(c.url&&/^https?:/i.test(c.url)?'<a class="photo-audit-url" href="'+esc(c.url)+'" target="_blank" rel="noopener noreferrer" title="'+esc(c.url)+'">'+esc(c.url)+'</a>':c.raw?'<span class="photo-audit-url">'+esc(c.url?.startsWith('data:')?'내장 이미지':c.raw)+'</span>':'');
 const shown=filter.checked?state.rows.filter(issue):state.rows;
 document.getElementById('photoAuditResults').innerHTML=shown.length?tbl([{t:'선수'},{t:'사진(URL) 배경삭제'},{t:'사진(URL)'},{t:'확인 내용'}],shown.map(r=>{
  const note=bad(r.cutout.status)&&r.original.status==='ok'?'일반 사진으로 대체 가능':!r.cutout.raw&&!r.original.raw?'사진 URL 미등록':r.cutout.status==='ok'?'배경삭제 사진 사용':!r.cutout.raw&&r.original.status==='ok'?'일반 사진 사용':bad(r.cutout.status)||bad(r.original.status)?'URL·공개 상태 확인 후 다시 점검':'';
  return [esc(r.name),cell(r.cutout),cell(r.original),note];
 })):'<p class="note">'+(state.running?'점검 중입니다. 실패가 확인되면 여기에 표시됩니다.':state.finished?'확인이 필요한 선수가 없습니다.':state.rows.length?'점검 시작을 누르거나 전체 표시로 전환하세요.':'선수명단을 먼저 업로드하세요.')+'</p>';
}

function renderData(){
  $("#dataStat").innerHTML = tbl([{t:"데이터"},{t:"건수",n:1},{t:"비고"}],[
    ["경기", verifiedRecords().matches.length, '<span class="muted">'+esc(compList().join(", ")||"—")+'</span>'],
    ["출석(연인원)", verifiedRecords().attendance.length, '<span class="muted">'+teamList().length+'개 팀</span>'],
    ["득점/어시스트", verifiedRecords().goals.length, '<span class="muted">총 '+verifiedRecords().goals.reduce((s,g)=>s+num(g.g),0)+'골 · '+verifiedRecords().goals.reduce((s,g)=>s+num(g.a),0)+'도움</span>'],
    ["개인파울", (verifiedRecords().fouls||[]).length, '<span class="muted">총 '+(verifiedRecords().fouls||[]).reduce((s,g)=>s+num(g.fouls),0)+'회 · 경기·팀별 합계로 팀파울 반영</span>'],
    ["선방", playerSaveRows().length, '<span class="muted">총 '+playerSaveRows().reduce((s,g)=>s+num(g.saves),0)+'회</span>'],
    ["MOM", (verifiedRecords().moms||[]).length, '<span class="muted">총 '+(verifiedRecords().moms||[]).reduce((s,g)=>s+num(g.mom),0)+'회 · 선수 능력치 반영</span>'],
    ["SoccerBee", (DB.soccerbee||[]).length, '<span class="muted">측정 이력 '+(DB.soccerbee||[]).length+'건</span>'],
    ["선수명단", DB.roster.length, '<span class="muted">'+esc([...new Set(DB.roster.map(r=>r.year).filter(Boolean))].join(", ")||"—")+'</span>'],
    ["앱 공유 카운트", teamPlayerRecordLinks().matched.length, "확인 필요 "+teamPlayerRecordLinks().issues.length+"행"],
    ["팀스쿼드", squadRows().length, '<span class="muted">적용일별 감독·코치·선수 명단</span>'],
    ["역대 운영진", leadershipRows().length, "운영년도·기수별 운영진 · 진행 중 기수 우선 표시"],
    ["우승기록", window.GGFCManagers.championshipCount(), "감독 기록의 우승 집계 · 엑셀 우승기록 시트"],
    ["역대기록", allTimeRows().length, "2019~2025 보관 자료 · 전체 누적에서 2026년 이후 득점·출전 자동 가산"],
    ["스페셜 기록", DB.specials.length, '<span class="muted">우승·MVP 등</span>']
  ]);
  $("#sheetSpec").innerHTML = tbl([{t:"시트명"},{t:"열 구성 (1행 헤더 고정)"},{t:"설명"}],
    TEMPLATE.map(t=>['<b>'+esc(t.name)+'</b>', '<code>'+esc(t.head)+'</code>', '<span class="muted">'+esc(t.desc)+'</span>']));
  ["#upAll","#clearBtn","#importJson","#sampleBtn"].forEach(s=>$(s).disabled=!admin);
  syncAbilityAdminControls();
  window.GGFCMatchRecords?.renderBatchControls();
  renderRecordDataValidation();
}
function renderCardSettings(){
  if(!admin)return;
  renderCareerFrameSettings();renderPlayerCardDesignSettings();renderAnalysisStartSettings();
}
function renderScreenSettings(){
  if(!admin)return;
  renderDisplaySettings();renderLogoManager();window.GGFCStartup?.renderSettings();window.GGFCMusicSettings?.render();window.GGFCStadiumTheme?.render();
}
let activeView=location.hash==='#home'?'home':'dash';
let memberPreviewActive=false,memberPreviewTarget='',memberPreviewRestoring=false;
/* Weekly Best 5: deterministic match-day selection, never writes awards or abilities. */
let best5Date='',best5Group='ALL';
const BEST5_GROUPS=[{id:'ALL',label:'전체'},{id:'A',label:'슈퍼리그'},{id:'B',label:'챌린지리그'}];
function best5SquadGroup(m,team){return normalizeLeagueGroup(squadAtMatch(m,team)?.group);}
const BEST5_ROLES=[{id:'PV',name:'PIVO',label:'공격',weights:{g:40,a:20,sot:5,keyPass:5}},{id:'AL',name:'ALA · L',label:'중앙·왼쪽',weights:{g:25,a:30,keyPass:10,defSuccess:5}},{id:'AL',name:'ALA · R',label:'중앙·오른쪽',weights:{g:25,a:30,keyPass:10,defSuccess:5}},{id:'FS',name:'FIXO',label:'수비',weights:{g:10,a:15,defSuccess:30,keyPass:5,clean:10}}];
function best5MatchList(date){return uniqueRecordMatches(recordBaseMatches().filter(m=>normDate(m.date)===date&&[m.hs,m.as].every(v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v)))));}
function best5Model(date,group='ALL'){
 group=BEST5_GROUPS.some(g=>g.id===group)?group:'ALL';
 const list=best5MatchList(date),byId=new Map(list.map(m=>[detailMatchKey(m.id),m])),appearances=new Map(),players=new Map();
 analysisAttendance(list).forEach(r=>{const id=detailMatchKey(r.id),m=byId.get(id),name=String(r.player||'').trim(),team=String(r.team||'').trim();if(!m||!name||isOwnGoalPlayer(name)||![m.home,m.away].includes(team))return;const key=JSON.stringify([id,name]);if(!appearances.has(key))appearances.set(key,{id,name,teams:new Set()});appearances.get(key).teams.add(team);});
 [...appearances.values()].filter(r=>r.teams.size===1).forEach(r=>{const team=[...r.teams][0],m=byId.get(r.id),result=matchResult(m,team);if(!result||(group!=='ALL'&&best5SquadGroup(m,team)!==group))return;if(!players.has(r.name))players.set(r.name,{name:r.name,games:0,w:0,d:0,l:0,teams:new Set(),appearances:new Map(),g:0,a:0,mom:0,f:0,fGames:new Set(),records:{}});const p=players.get(r.name);p.games++;p[result.toLowerCase()]++;p.teams.add(team);p.appearances.set(r.id,team);});
 const canonical=new Map([...players].map(([name,p])=>[normalizePlayerMatchKey(name),p]));
 const target=r=>{const p=canonical.get(normalizePlayerMatchKey(r.player));return p&&p.appearances.get(detailMatchKey(r.id))===String(r.team||'').trim()?p:null;};
 (verifiedRecords().goals||[]).forEach(r=>{const p=target(r);if(p){p.g+=num(r.g);p.a+=num(r.a);}});
 (verifiedRecords().moms||[]).forEach(r=>{const p=target(r);if(p)p.mom+=num(r.mom);});
 (verifiedRecords().fouls||[]).forEach(r=>{const p=target(r);if(p&&r.fouls!==null&&r.fouls!==undefined){p.f+=num(r.fouls);p.fGames.add(detailMatchKey(r.id));}});
 explicitPerformanceRows().forEach(r=>{const p=target(r);if(!p)return;for(const key of ['sot','keyPass','defSuccess','saves']){if(r[key]===null||r[key]===undefined)continue;const x=p.records[key]||(p.records[key]={total:0,ids:new Set()});x.total+=num(r[key]);x.ids.add(detailMatchKey(r.id));}});
 const keeper=goalkeeperStats(list),all=[...players.values()].sort((a,b)=>compareNamesKo(a.name,b.name));
 const cap=(x,max)=>Math.max(0,Math.min(1,x/max));
 all.forEach(p=>{
  p.position=normalizeAbilityPosition(playerCardRoster(p.name,{year:date.slice(0,4),asOf:date})?.pos);p.result=20*(p.w+.5*p.d)/p.games;p.momPoints=10*cap(p.mom/p.games,1);
  const measure=(key,limit)=>{const r=p.records[key];return r?cap(r.total/r.ids.size,limit)*r.ids.size/p.games:0;};
  p.field=BEST5_ROLES.map(role=>{const base={g:cap(p.g/p.games,role.id==='FS'?1:2),a:cap(p.a/p.games,1),sot:measure('sot',3),keyPass:measure('keyPass',2),defSuccess:measure('defSuccess',role.id==='FS'?4:3),clean:p.fGames.size?(1-cap(p.f/p.fGames.size,2))*p.fGames.size/p.games:0};const parts=[{label:'팀 결과',points:p.result},{label:'MOM',points:p.momPoints},...Object.entries(role.weights).map(([key,weight])=>({label:({g:'득점',a:'도움',sot:'유효슛',keyPass:'키패스',defSuccess:'수비성공',clean:'파울 관리'})[key],points:weight*base[key]}))];return {score:parts.reduce((s,r)=>s+r.points,0),parts,positionMatch:p.position===role.id};});
  p.gk=keeper.players.find(k=>normalizePlayerMatchKey(k.player)===normalizePlayerMatchKey(p.name));
  const rows=(p.gk?.rows||[]).filter(r=>p.appearances.get(detailMatchKey(r.id))===r.team),good=rows.filter(r=>r.minutes!==null&&!r.warning),paired=good.filter(r=>r.saves!==null);
  const minutes=good.reduce((s,r)=>s+r.minutes,0),ga=good.reduce((s,r)=>s+r.ga,0),pm=paired.reduce((s,r)=>s+r.minutes,0),sv=paired.reduce((s,r)=>s+r.saves,0),pga=paired.reduce((s,r)=>s+r.ga,0),rate=sv+pga?sv/(sv+pga):null;
  const parts=[{label:'팀 결과',points:p.result/2},{label:'선방률',points:rate===null?0:40*rate*Math.min(pm/30,1)},{label:'실점/15분',points:minutes?30*(1-cap(15*ga/minutes,4))*Math.min(minutes/30,1):0},{label:'선방/15분',points:pm?20*cap(15*sv/pm,5)*Math.min(pm/30,1):0}];
  p.keeper={score:parts.reduce((s,r)=>s+r.points,0),parts,minutes,ga,pairedMinutes:pm,saveRate:rate,ga15:minutes?15*ga/minutes:null,saves15:pm?15*sv/pm:null,evidence:rows.some(r=>r.minutes>0||r.saves>0),complete:minutes>=30&&pm===minutes&&rate!==null&&good.length===rows.length&&!rows.some(r=>r.warning),warnings:rows.filter(r=>r.warning).length};
 });
 const evidence=all.filter(p=>p.keeper.evidence),gkPool=evidence.length?evidence:all.filter(p=>p.position==='GR');
 gkPool.sort((a,b)=>b.keeper.score-a.keeper.score||b.keeper.pairedMinutes-a.keeper.pairedMinutes||b.keeper.minutes-a.keeper.minutes||compareNamesKo(a.name,b.name));
 const goalkeeper=gkPool[0]||null,candidates=all.filter(p=>p!==goalkeeper);
 // Maximum total role score, with no duplicate player. Position is a tie-break only.
 const dp=Array(16).fill(null);dp[0]={score:0,fit:0,picks:Array(4).fill(null)};
 candidates.forEach(p=>{const prev=dp.slice();for(let mask=0;mask<16;mask++){const state=prev[mask];if(!state)continue;for(let i=0;i<4;i++){if(mask&(1<<i))continue;const next=mask|(1<<i),score=state.score+p.field[i].score,fit=state.fit+Number(p.field[i].positionMatch),current=dp[next];if(!current||score>current.score+1e-9||(Math.abs(score-current.score)<1e-9&&fit>current.fit)){const picks=state.picks.slice();picks[i]=p;dp[next]={score,fit,picks};}}}});
 const best=dp.filter(Boolean).sort((a,b)=>b.picks.filter(Boolean).length-a.picks.filter(Boolean).length||b.score-a.score||b.fit-a.fit)[0];
 const slots=BEST5_ROLES.map((role,i)=>({role,player:best.picks[i],score:best.picks[i]?.field[i].score,parts:best.picks[i]?.field[i].parts}));slots.push({role:{id:'GR',name:'GOLEIRO',label:'골키퍼'},player:goalkeeper,score:goalkeeper?.keeper.score,parts:goalkeeper?.keeper.parts});
 const usedIds=new Set(all.flatMap(p=>[...p.appearances.keys()]));
 return {date,group,list:group==='ALL'?list:list.filter(m=>usedIds.has(detailMatchKey(m.id))),all,slots,keeper,selected:slots.filter(s=>s.player).length,goalkeeper};
}
function best5MethodHtml(){return '<details class="best5-method"><summary>Weekly Best 5 선정 기준 · 점수 계산 보기</summary><p>전체·슈퍼리그·챌린지리그를 각각 독립적으로 선정합니다. 리그별 결과는 경기일 당시 팀스쿼드의 그룹을 따르며 인터리그 실적도 포함합니다. 그룹 미등록 선수는 전체 결과에만 포함합니다. 전체와 리그별 결과에 같은 선수가 선정될 수 있습니다. 명칭은 Weekly Best 5이며 조회·집계 단위는 선택한 경기일입니다.</p><p>당일·선택 대회의 실제 출전 선수만 대상입니다. 통산 능력치, 카드 등급, 사커비는 사용하지 않습니다. 기록 기반의 GGFC 초기 선정 규칙이며 운영상 참고 지표입니다. 기록이 추가되거나 수정되면 다시 계산하고 업적·OVR에 자동 가산하지 않습니다.</p><p>필드 공통: 팀 결과 20×(승+0.5×무)/출전경기 + MOM 10×min(MOM/경기,1). 아래 지표는 가중치×min(경기당 기록/기준,1)입니다. 미기록 항목은 가산하지 않고, 기록 경기만 있는 항목은 기록률(기록경기/출전경기)을 곱합니다. 파울 관리는 10×(1−min(기록경기당 파울/2,1))×기록률입니다.</p>'+tbl([{t:'역할'},{t:'득점'},{t:'도움'},{t:'유효슛'},{t:'키패스'},{t:'수비성공'},{t:'파울 관리'}],[['PV','40 / 기준2','20 / 기준1','5 / 기준3','5 / 기준2','—','—'],['AL × 2','25 / 기준2','30 / 기준1','—','10 / 기준2','5 / 기준3','—'],['FS','10 / 기준1','15 / 기준1','—','5 / 기준2','30 / 기준4','최대10']])+'<p>골키퍼: 팀 결과 최대10 + 선방률×40 + (1−min(실점/15분÷4,1))×30 + min(선방/15분÷5,1)×20. 세 키퍼 지표에는 각각 사용한 기록시간/30분(최대1)을 곱합니다. 선방률은 선방/(선방+키퍼실점)입니다. 선방과 실점·시간이 같은 경기·팀·선수에 연결된 경우만 선방률·선방/15분을 계산합니다. 실점 합계 불일치 경기는 BEST 5의 키퍼 비율 점수에서 제외합니다.</p><p>골키퍼는 실제 시간 또는 양수 선방 기록이 있는 선수 중 선정합니다. 그 기록이 전혀 없으면 당일 출전한 명단상 GR/GK를 잠정 후보로 사용합니다. 둘 다 없으면 골키퍼 칸을 비웁니다. 골키퍼 선정 후 필드 4자리는 중복 없이 역할 점수 합계가 가장 높은 조합을 선택합니다. 동점은 명단 포지션 일치 수, 이름순 순회 결과로 결정하며 골키퍼 동점은 연결시간·수행시간·이름순입니다. 좌우 AL 배치는 실제 활동 위치를 의미하지 않습니다.</p><p>득점·도움은 경기당 횟수이며 필드 출전시간이 없어 분당 평가는 하지 않습니다. 미기록은 실제 0과 다릅니다. 기록이 충분한 선수에게 가산 기회가 더 많으므로 일부 기록만 있는 날의 결과는 잠정값입니다. 30분 기준·배점은 고정된 초기 운영값입니다.</p></details>';}
function renderBest5(){
 const root=document.getElementById('best5Content'),select=document.getElementById('best5Date');if(!root||!select)return;
 const dates=[...new Set(recordBaseMatches().map(m=>normDate(m.date)).filter(Boolean))].sort().reverse();if(!dates.includes(best5Date))best5Date=dates[0]||'';
 select.innerHTML=dates.length?dates.map(d=>'<option value="'+esc(d)+'"'+(d===best5Date?' selected':'')+'>'+esc(d)+'</option>').join(''):'<option value="">경기 기록 없음</option>';select.disabled=!dates.length;select.onchange=()=>{best5Date=select.value;renderBest5();};document.getElementById('best5Latest').onclick=()=>{best5Date=dates[0]||'';renderBest5();};
 const selections=BEST5_GROUPS.map(g=>({...g,data:best5Model(best5Date,g.id)}));
 const current=selections.find(g=>g.id===best5Group)||selections[0],data=current.data,query={year:best5Date.slice(0,4),start:best5Date,end:best5Date,asOf:best5Date},n=v=>Number(v).toFixed(1),record=(p,key)=>p.records[key]?p.records[key].total+'회 · '+p.records[key].ids.size+'/'+p.games+'경기 기록':'미기록';
 const teamBadges=p=>[...p.teams].map(team=>{const src=teamLogo(team),label=teamDisplayName(team);return '<span class="best5-team-entry">'+(src?'<img class="best5-team-logo" src="'+esc(src)+'" alt="'+esc(label)+' 로고">':'<span class="best5-team-initial" aria-hidden="true">'+esc(label.slice(0,1))+'</span>')+'<span>'+esc(label)+'</span></span>';}).join('');
 const token=(slot,i)=>{const p=slot.player;return '<div class="best5-position best5-pos-'+i+'"><span class="best5-role">'+slot.role.name+'</span>'+(p?playerCardLink(p.name,playerFaceChip(p.name,true,query.year),query)+'<span class="best5-team">'+teamBadges(p)+'</span><strong>'+n(slot.score)+' <small>기록점수</small></strong>':'<span class="best5-vacant">미선정</span><small>출전·포지션 기록 확인</small>')+'</div>';};
 const explanation=slot=>{const p=slot.player;if(!p)return '<article class="best5-reason"><h3>'+slot.role.name+' · 미선정</h3><p>해당 역할을 배치할 출전 후보가 부족합니다. 골키퍼는 수행기록 또는 출전 선수의 GR/GK 포지션을 확인하세요.</p></article>';
 const incomplete=['sot','keyPass','defSuccess'].some(k=>(p.records[k]?.ids.size||0)<p.games),gk=slot.role.id==='GR';
 return '<article class="best5-reason"><header><span>'+slot.role.name+'</span><h3>'+playerCardLink(p.name,esc(p.name),query)+'</h3><b>'+n(slot.score)+'점</b></header><details class="best5-score-details"><summary>상세 점수계산 보기</summary><p>'+p.games+'경기 · '+p.w+'승 '+p.d+'무 '+p.l+'패 · '+p.g+'골 '+p.a+'도움 · MOM '+p.mom+'회</p><p>'+(gk?'키퍼 시간 '+(p.gk?.gkGames?n(p.gk.minutes)+'분':'미기록')+' · 키퍼실점 '+(p.gk?.gkGames?p.gk.ga+'골':'미기록')+' · 선방 '+record(p,'saves'):'유효슛 '+record(p,'sot')+'<br>키패스 '+record(p,'keyPass')+'<br>수비성공 '+record(p,'defSuccess'))+'</p><ul>'+slot.parts.map(x=>'<li>'+x.label+' <b>'+n(x.points)+'점</b></li>').join('')+'</ul><p class="best5-proof">'+(gk?'골키퍼 후보 중 가장 높은 기록점수입니다. '+(p.keeper.complete?'선방·실점·시간 연결 완료.':'잠정 선정 · 선방/실점 연결 또는 30분 표본이 부족합니다. ')+(p.keeper.warnings?'실점 배정 불일치 경기는 비율 점수에서 제외했습니다.':''):'필드 4자리의 역할별 합계가 가장 높은 조합에 포함됩니다. 명단 포지션 '+esc(p.position||'미등록')+' · 배치 '+slot.role.id+'. '+(incomplete?'신규 기록 일부 미입력으로 잠정 평가입니다.':''))+'</p></details></article>';};
 const switcher='<div class="best5-groups" role="group" aria-label="Weekly Best 5 리그 선택">'+selections.map(g=>'<button type="button" class="best5-group" data-best5-group="'+g.id+'" aria-pressed="'+(g.id===current.id)+'" aria-controls="best5Selection"><span>'+g.label+'</span><strong>'+g.data.selected+' / 5</strong><small>후보 '+g.data.all.length+'명</small></button>').join('')+'</div>';
 const unknown=data.group==='ALL'?data.all.filter(p=>[...p.appearances].some(([id,team])=>!best5SquadGroup(data.list.find(m=>detailMatchKey(m.id)===id),team))).length:0;
 root.innerHTML=switcher+'<div id="best5Selection"><div class="best5-summary"><div><span>WEEKLY BEST 5 · '+esc(current.label)+'</span><h2>'+esc(best5Date||'경기 기록 없음')+'</h2><p>'+esc(comp==='ALL'?'전체 대회':comp)+' · '+data.list.length+'경기 · 후보 '+data.all.length+'명</p></div><b>'+data.selected+' / 5 <small>선정</small></b></div><p class="best5-notice">'+esc(current.label)+' 선정 · 기록 업로드 후 자동 계산 · 1–2–1 + GK 배치 · 이름을 누르면 선수카드가 열립니다. 미기록 지표와 짧은 표본이 있으면 잠정 선정으로 보세요.</p><p class="best5-scope-note">선택한 경기일·대회 기준 · 리그별 선정은 팀스쿼드 그룹 기준이며 인터리그 실적을 포함합니다.'+(unknown?' 그룹 미확인 후보 '+unknown+'명은 해당 출전 기록을 전체 선정에만 반영합니다.':'')+'</p><div class="best5-pitch" role="group" aria-label="'+esc(current.label)+' Weekly Best 5 풋살장"><div class="best5-field-lines" aria-hidden="true"><i class="best5-circle"></i><i class="best5-box top"></i><i class="best5-box bottom"></i></div>'+data.slots.map(token).join('')+'</div><div class="best5-section-title"><h2>WHY Weekly Best 5?</h2><p>'+esc(current.label)+' · 당일 실적과 역할별 기여 점수</p></div><div class="best5-reasons">'+data.slots.map(explanation).join('')+'</div>'+'</div>'+best5MethodHtml()+'<details class="best5-audit"><summary>전체 경기일 골키퍼 기록 연결 점검 · '+data.keeper.issues.length+'건 확인 필요</summary>'+goalkeeperTableHtml(data.keeper,query)+goalkeeperMethodHtml()+(data.keeper.issues.length?'<ul>'+data.keeper.issues.map(r=>'<li>'+esc(r.team+' · '+r.no+' / '+r.round+' · '+r.reason)+'</li>').join('')+'</ul>':'')+'</details>';
 root.querySelectorAll('[data-best5-group]').forEach(button=>button.onclick=()=>{best5Group=button.dataset.best5Group;renderBest5();root.querySelector('[data-best5-group="'+best5Group+'"]')?.focus({preventScroll:true});});
}

/* V3.25.25 — menu publication settings; data authorization remains in Firebase. */
const MEMBER_MENUS=[
 {id:'squad',label:'팀 스쿼드'}, {id:'insights',label:'주간 레코드'},
 {id:'dash',label:'경기 결과'}, {id:'interleague',label:'인터리그 승률 현황'}, {id:'player',label:'선수 명단'},
 {id:'goalkeeper',label:'골레이로 랭킹'}, {id:'ability',label:'선수 OVR 현황'},
 {id:'chem',label:'베스트 듀오'}, {id:'best5',label:'주간 베스트 5'},
 {id:'maker',label:'팀 메이커'}, {id:'alltime',label:'GG 역대 기록'},
 {id:'leadership',label:'GG 역대 운영진'}, {id:'manager',label:'감독 기록'}, {id:'team',label:'팀 상태',defaultOpen:false}, {id:'home',label:'홈'}
];
const ADMIN_MENUS=[
 {id:'menus',label:'메뉴 공개 관리'}, {id:'photos',label:'선수 사진 관리'}, {id:'cardsettings',label:'선수 카드 설정'}, {id:'screensettings',label:'화면 설정'}, {id:'soccerbeeroster',label:'사커비 측정 명단'}, {id:'counterreviews',label:'경기기록 공유 참여 현황'}, {id:'abilityguide',label:'능력치 운영 안내'}, {id:'abilityaudit',label:'능력치 변동 분석'},
 {id:'abilitycfg',label:'선수 능력치 설정'}, {id:'rep',label:'대표승점 설정'}, {id:'data',label:'데이터 관리'}, {id:'thumbnail',label:'유튜브 썸네일'},
 {id:'appointmentstudio',label:'감독·코치 선임 발표'}
];
let menuEditorDraft=null,menuSettingsDirty=false;
let menuStartupPending=true;
const menuInitialRoute=location.hash.slice(1);
function canonicalMenu(v){return v==='cal'?'dash':v==='tactics'?'maker':v;}
function normalizedMenuOrder(raw,items){
 const known=items.map(m=>m.id),seen=new Set();
 return [...(Array.isArray(raw)?raw:[]),...known].filter(id=>known.includes(id)&&!seen.has(id)&&seen.add(id));
}
const LEGACY_MENU_LABELS={squad:['Team Squad'],insights:['Record Stories'],dash:['Overview','주간 경기 결과'],interleague:['Interleague Stats'],player:['Player Stats'],ability:['Player Ratings'],chem:['Player Analysis'],best5:['Weekly Best 5'],maker:['Team Maker'],alltime:['All-Time Records'],leadership:['역대 운영진','Leadership History'],team:['Team Stats']};
function navigationSettings(raw=DB.settings?.menuNavigation){
 raw=raw&&typeof raw==='object'?raw:{};const labels={};
 for(const m of [...MEMBER_MENUS,...ADMIN_MENUS]){const s=raw.labels?.[m.id];if(typeof s==='string'&&s.trim()&&!LEGACY_MENU_LABELS[m.id]?.some(label=>label.toLowerCase()===s.trim().toLowerCase()))labels[m.id]=s.trim().slice(0,32);}
 return {order:normalizedMenuOrder(raw.order,MEMBER_MENUS),adminOrder:normalizedMenuOrder(raw.adminOrder,ADMIN_MENUS),labels,home:MEMBER_MENUS.some(m=>m.id===raw.home)?raw.home:'dash'};
}
function menuLabel(id,nav=navigationSettings()){id=canonicalMenu(id);return nav.labels[id]||[...MEMBER_MENUS,...ADMIN_MENUS].find(m=>m.id===id)?.label||'GGFC';}
function orderedMenus(adminGroup=false,nav=navigationSettings()){const list=adminGroup?ADMIN_MENUS:MEMBER_MENUS;return (adminGroup?nav.adminOrder:nav.order).map(id=>list.find(m=>m.id===id));}
function memberMenuOpen(id){
 const item=MEMBER_MENUS.find(m=>m.id===canonicalMenu(id));if(!item)return false;
 const setting=DB.settings?.menuVisibility?.[item.id];return typeof setting==='boolean'?setting:item.defaultOpen!==false;
}
function memberMenuAvailable(id){
 const item=MEMBER_MENUS.find(m=>m.id===canonicalMenu(id));
 return !!item&&(!!window.GGFCOperator?.active||memberMenuOpen(item.id));
}
function menuViewAllowed(v){const id=canonicalMenu(v);return [...MEMBER_MENUS,...ADMIN_MENUS].some(m=>m.id===id)&&(admin||(id==='thumbnail'&&window.GGFCOperator?.active)||memberMenuAvailable(id)||(memberPreviewActive&&id===memberPreviewTarget&&MEMBER_MENUS.some(m=>m.id===id)));}
function menuFallbackView(){
 if(document.documentElement.classList.contains('ggfc-mobile')&&memberMenuAvailable('home'))return 'home';
 const nav=navigationSettings();if(memberMenuAvailable(nav.home))return nav.home;
 return orderedMenus(false,nav).find(m=>memberMenuAvailable(m.id))?.id||(admin?'dash':'closed');
}
function resolveMenuView(v){return menuViewAllowed(v)?(v==='cal'?'dash':v):menuFallbackView();}
function initialMenuView(){
 return resolveMenuView(menuInitialRoute||(memberMenuAvailable('home')?'home':menuFallbackView()));
}
function applyMenuStartup(){
 if(!menuStartupPending)return;menuStartupPending=false;
 activeView=initialMenuView();history.replaceState(null,'','#'+activeView);
}
const MENU_HEADER_COPY={
 home:['',''],
 dash:['',''],
 squad:['TEAM SQUAD','팀 전력, 감독·코치와 스쿼드 이력을 확인하세요.'],
 insights:['MATCHDAY RECORDS','경기일별 주요 기록과 새로 세운 기록을 확인하세요.'],
 interleague:['INTERLEAGUE','슈퍼·챌린지리그의 맞대결 전적을 비교하세요.'],
 player:['PLAYER ROSTER','선수별 출석과 경기 기록을 확인하세요.'],
 goalkeeper:['GOALKEEPER RANKING','골레이로의 실점과 선방 기록을 비교하세요.'],
 ability:['PLAYER RATINGS','선수별 현재 OVR과 최근 능력치 변화를 확인하세요.'],
 chem:['PLAYER CHEMISTRY','최고의 파트너를 찾고 선수들의 기록을 비교하세요.'],
 best5:['WEEKLY BEST 5','경기일별 베스트 5와 리그별 활약을 확인하세요.'],
 maker:['TEAM MAKER','참석 선수로 팀을 편성하고 전술을 구성하세요.'],
 leadership:['LEADERSHIP',''],
 manager:['MANAGER RECORDS','시즌별 감독의 전적과 우승 이력을 확인하세요.'],
 team:['TEAM STANDINGS','팀별 승점, 승무패와 득실을 확인하세요.'],
 menus:['MENU SETTINGS','메뉴의 공개 여부와 표시 순서를 관리합니다.'],
 photos:['PLAYER PHOTOS','앱에 표시할 선수 사진을 관리합니다.'],
 cardsettings:['PLAYER CARDS','선수카드의 등급과 디자인을 설정합니다.'],
 screensettings:['DISPLAY SETTINGS','앱 테마와 화면에 표시할 로고를 설정합니다.'],
 soccerbeeroster:['SOCCERBEE MEASUREMENTS','라운드별 측정 대상과 완료 여부를 관리합니다.'],
 appointmentstudio:['APPOINTMENT STUDIO','팀명과 선임자 이름을 입력해 등록 이미지를 불러오고 발표 포스터를 만듭니다.'],
 counterreviews:['SHARED MATCH RECORDS','선수별 공유 저장 참여율과 대진별 내역을 확인합니다.'],
 abilityguide:['RATING GUIDE','능력치 계산 구조와 적용 요율을 확인합니다.'],
 abilityaudit:['RATING ANALYSIS','선수의 능력치가 변한 이유를 확인합니다.'],
 abilitycfg:['RATING SETTINGS','능력치 계산 기준과 적용 범위를 설정합니다.'],
 rep:['REPRESENTATIVE POINTS','반기별 구간과 승점 방식을 설정합니다.'],
 data:['DATA MANAGEMENT','엑셀 기록지를 업로드하고 공유 기록을 관리합니다.'],
 thumbnail:['YOUTUBE THUMBNAILS','경기 결과로 유튜브 썸네일을 만듭니다.']
};
function menuHeaderIcon(id){
 const iconId=id==='alltime'?'best5':id;
 return document.querySelector('#tabs button[data-v="'+iconId+'"] .sidebar-menu-icon');
}
function decorateMenuHeader(header,id){
 const copy=MENU_HEADER_COPY[id];
 if(!header||!copy||header.querySelector(':scope > .menu-header-art'))return;
 const icon=menuHeaderIcon(id);
 if(!icon)return;
 const [kicker,description]=copy;
 const art=document.createElement('span');
 art.className='menu-header-art';
 art.setAttribute('aria-hidden','true');
 art.setAttribute('data-export-ignore','');
 art.append(icon.cloneNode(true));
 if(kicker){
  const label=document.createElement('span');
  label.className='menu-header-kicker';
  label.textContent=kicker;
  header.prepend(label);
 }
 if(description){
  const summary=document.createElement('p');
  summary.className='menu-header-description';
  summary.textContent=description;
  header.append(summary);
 }
 header.append(art);
}
let menuNavigationSignature="";
function syncMenuNavigation(){
 const nav=navigationSettings(),tabs=document.getElementById('tabs'),adminTitle=tabs.querySelector('.sidebar-admin-title');
  const signature=JSON.stringify([nav,admin,!!window.GGFCOperator?.active,memberPreviewActive,memberPreviewTarget,MEMBER_MENUS.map(m=>memberMenuOpen(m.id)),displaySettings().brandTitle,headerLogo(),headerLogo('secondary')]);
 if(signature===menuNavigationSignature)return;
 menuNavigationSignature=signature;
 orderedMenus(false,nav).forEach(m=>{
  const b=tabs.querySelector('[data-v="'+m.id+'"]');if(b)tabs.insertBefore(b,adminTitle);
 });
 orderedMenus(true,nav).forEach(m=>{const b=tabs.querySelector('[data-v="'+m.id+'"]');if(b)tabs.append(b);});
 document.querySelectorAll('#tabs button[data-v], [data-mobile-tab]').forEach(el=>{
  const id=el.dataset.v||el.dataset.mobileTab,allowed=menuViewAllowed(id);el.hidden=!allowed;
  if(el.dataset.v){el.style.display=allowed?'':'none';el.querySelector('span:last-child').textContent=menuLabel(id,nav);}
  else{let label=el.querySelector('.nav-menu-label');if(!label){const icon=el.querySelector('span')?.cloneNode(true);label=document.createElement('span');label.className='nav-menu-label';el.replaceChildren(...(icon?[icon]:[]),label);}label.textContent=menuLabel(id,nav);}
  el.title=menuLabel(id,nav);
 });
 document.querySelectorAll('section.view').forEach(el=>{
  const v=el.id.replace(/^v-/,''),id=canonicalMenu(v);el.hidden=v==='closed'?false:!menuViewAllowed(v);
  const header=el.querySelector(':scope > .head, :scope > .home-layout > .home-intro');
  const heading=header?.querySelector('h1,h2');if(heading){if(!heading.dataset.originalHeading)heading.dataset.originalHeading=heading.textContent;heading.textContent=nav.labels[id]||heading.dataset.originalHeading;}
  decorateMenuHeader(header,id);
 });
 const general=tabs.querySelector('.sidebar-group-title');if(general)general.hidden=!admin&&!MEMBER_MENUS.some(m=>memberMenuAvailable(m.id));
 const temp=tabs.querySelector('.sidebar-temp-title');if(temp)temp.hidden=true;
 adminTitle.hidden=!admin;
 const top=document.getElementById('topMenuNav');if(top){
  top.innerHTML=orderedMenus(false,nav).filter(m=>menuViewAllowed(m.id)).map(m=>'<button type="button" data-top-menu="'+m.id+'" title="'+esc(menuLabel(m.id,nav))+'">'+(tabs.querySelector('[data-v="'+m.id+'"] .sidebar-menu-icon')?.outerHTML.replace('sidebar-menu-icon','sidebar-menu-icon top-menu-icon')||'')+'<span>'+esc(menuLabel(m.id,nav))+'</span></button>').join('');
 }
 const brand=document.getElementById('topBrandName');if(brand)brand.textContent=displaySettings().brandTitle||'GGFC';
}
let recordTableScrollRefresh=null;
function selectMenuView(v){
 const id=canonicalMenu(v);
 document.querySelectorAll('#tabs button[data-v], [data-top-menu]').forEach(el=>{const active=(el.dataset.v||el.dataset.topMenu)===id;el.classList.toggle('on',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
 const top=document.getElementById('topMenuNav'),button=top?.querySelector('.on');
 if(button){
  const bar=top.getBoundingClientRect(),item=button.getBoundingClientRect();
  if(item.left<bar.left||item.right>bar.right)top.scrollLeft+=(item.left+item.right-bar.left-bar.right)/2;
 }
 // Measure the small navigation before revealing a potentially long, unlaid-out view.
 document.querySelectorAll('section.view').forEach(el=>el.classList.toggle('on',el.id==='v-'+id));syncMobileNav(id);recordTableScrollRefresh?.();
syncMemberPreviewUI();
}
function menuDraft(){
 if(!menuEditorDraft)menuEditorDraft={navigation:navigationSettings(),mobileSwipe:mobileSwipeSettings(),visibility:Object.fromEntries(MEMBER_MENUS.map(m=>[m.id,memberMenuOpen(m.id)]))};return menuEditorDraft;
}
function menuDraftChanged(){menuSettingsDirty=true;const status=document.getElementById('menuEditorStatus');if(status){status.textContent='저장 전 변경';status.classList.add('changed');}GGFC.refreshUI();}
function menuDraftHomeOptions(){
 const d=menuDraft(),options=orderedMenus(false,d.navigation).filter(m=>d.visibility[m.id]);
 if(!options.some(m=>m.id===d.navigation.home))d.navigation.home=options[0]?.id||'';
 const select=document.getElementById('menuHomeSelect');if(select){select.disabled=!options.length;select.innerHTML=options.length?options.map(m=>'<option value="'+m.id+'"'+(m.id===d.navigation.home?' selected':'')+'>'+esc(menuLabel(m.id,d.navigation))+'</option>').join(''):'<option value="">공개된 메뉴 없음</option>';}
}
function renderMenuManagement(){
 const root=document.getElementById('menuManagement');if(!root||!admin)return;
 if(!menuSettingsDirty)menuEditorDraft=null;const d=menuDraft();
 const row=(m,i,isAdmin)=>'<div class="menu-editor-row" data-menu-row="'+m.id+'" data-menu-group="'+(isAdmin?'admin':'member')+'"><button class="menu-drag" type="button" aria-label="'+esc(menuLabel(m.id,d.navigation))+' 순서 이동" title="잡아서 위아래로 이동">⠿</button><div class="menu-editor-name"><label for="menuName-'+m.id+'">'+esc(m.label)+'</label><input id="menuName-'+m.id+'" data-menu-name="'+m.id+'" value="'+esc(menuLabel(m.id,d.navigation))+'" maxlength="32" aria-label="'+esc(m.label)+' 메뉴 이름"></div><div class="menu-move-buttons"><button type="button" data-menu-move="'+m.id+'" data-direction="-1" aria-label="'+esc(m.label)+' 위로">↑</button><button type="button" data-menu-move="'+m.id+'" data-direction="1" aria-label="'+esc(m.label)+' 아래로">↓</button></div>'+(isAdmin?'<span class="menu-locked-badge">관리자 전용</span>':'<button type="button" class="menu-publish-toggle" role="switch" aria-checked="'+d.visibility[m.id]+'" aria-label="'+esc(m.label)+' 열람모드 공개" data-menu-publish="'+m.id+'"><span class="menu-publish-track" aria-hidden="true"><i></i></span><span>'+(d.visibility[m.id]?'공개':'비공개')+'</span></button>')+(isAdmin?'':'<button class="btn sm menu-preview-button" type="button" data-menu-preview="'+m.id+'">열람 미리보기</button>')+'</div>';
 root.innerHTML='<div class="menu-publish-summary"><strong id="menuOpenCount">'+MEMBER_MENUS.filter(m=>d.visibility[m.id]).length+' / '+MEMBER_MENUS.length+' 메뉴 공개</strong><span>손잡이를 드래그하거나 ↑↓로 순서를 이동하세요. 이름·첫 화면·공개 여부를 편집한 뒤 설정 저장을 누르세요.</span></div><label class="menu-home-label" for="menuHomeSelect">접속 시 첫 화면<select id="menuHomeSelect"></select><small>모바일은 공개된 홈을 먼저 엽니다. PC와 홈이 비공개인 모바일은 이 설정을 사용합니다.</small></label><div class="menu-editor-list" data-menu-list="member">'+orderedMenus(false,d.navigation).map((m,i)=>row(m,i,false)).join('')+'</div><details class="menu-publish-locked"><summary>관리자 전용 메뉴 · 이름과 순서 변경</summary><p>이 메뉴는 공개되지 않습니다. 관리자 메뉴 안에서 순서를 변경할 수 있습니다.</p><div class="menu-editor-list" data-menu-list="admin">'+orderedMenus(true,d.navigation).map((m,i)=>row(m,i,true)).join('')+'</div></details><div class="menu-editor-actions"><span id="menuEditorStatus" role="status">'+(menuSettingsDirty?'저장 전 변경':'현재 저장된 설정')+'</span><div><button type="button" class="btn" id="menuEditorReload">저장값 다시 불러오기</button><button type="button" class="btn primary" id="menuEditorSave">설정 저장</button></div></div><p class="note" id="menuMoveAnnouncement" aria-live="polite"></p>';
 const swipe=d.mobileSwipe;
 root.insertAdjacentHTML('afterbegin','<fieldset class="ggfc-ui-settings"><legend>모바일 메뉴 스와이프</legend><label><input id="menuSwipeEnabled" type="checkbox" '+(swipe.enabled?'checked':'')+'> 좌우 스와이프로 메뉴 이동</label><label>민감도<select id="menuSwipeSensitivity"><option value="low">낮음 · 길게 밀기</option><option value="normal">보통 · 기존 기준</option><option value="high">높음 · 짧게 밀기</option></select></label><p class="note">모든 회원에게 적용됩니다. 표 가로 스크롤, 버튼, 입력칸, 그래프 및 세로 스크롤은 우선 보호합니다. 아래 설정 저장 버튼으로 적용하세요.</p></fieldset>');
 document.getElementById('menuSwipeSensitivity').value=swipe.sensitivity;
 document.getElementById('menuSwipeEnabled').onchange=e=>{if(!admin)return;d.mobileSwipe.enabled=e.target.checked;menuDraftChanged();};
 document.getElementById('menuSwipeSensitivity').onchange=e=>{if(!admin)return;d.mobileSwipe.sensitivity=e.target.value;menuDraftChanged();};
 menuDraftHomeOptions();bindMenuEditor();
}
function setMemberMenuOpen(id,open){
 if(!admin||!GGFC.canEdit()){toast('관리자 인증과 서버 연결을 확인해 주세요.');return false;}
 if(!MEMBER_MENUS.some(m=>m.id===id)||typeof open!=='boolean')return false;
 const d=menuDraft();d.visibility[id]=open;menuDraftChanged();menuDraftHomeOptions();
 const b=document.querySelector('[data-menu-publish="'+id+'"]');if(b){b.setAttribute('aria-checked',String(open));b.lastElementChild.textContent=open?'공개':'비공개';}
 document.getElementById('menuOpenCount').textContent=MEMBER_MENUS.filter(m=>d.visibility[m.id]).length+' / '+MEMBER_MENUS.length+' 메뉴 공개';return true;
}
function moveMenuDraft(id,beforeId=null,direction=0){
 if(!admin||!GGFC.canEdit())return false;const d=menuDraft(),key=ADMIN_MENUS.some(m=>m.id===id)?'adminOrder':'order',order=d.navigation[key],from=order.indexOf(id);if(from<0)return false;
 let to=direction?Math.max(0,Math.min(order.length-1,from+direction)):beforeId===null?order.length:order.indexOf(beforeId);if(to<0||to===from)return false;
 order.splice(from,1);if(!direction&&to>from)to--;order.splice(to,0,id);menuDraftChanged();
 const list=document.querySelector('[data-menu-list="'+(key==='order'?'member':'admin')+'"]');order.forEach(x=>{const r=list?.querySelector('[data-menu-row="'+x+'"]');if(r)list.append(r);});
 menuDraftHomeOptions();const note=document.getElementById('menuMoveAnnouncement');if(note)note.textContent=menuLabel(id,d.navigation)+' · '+(order.indexOf(id)+1)+'번째로 이동 · 저장 전';return true;
}
function saveMenuEditor(){
 if(!admin||!GGFC.canEdit()){toast('관리자 인증과 서버 연결을 확인해 주세요.');return false;}
 const d=menuDraft();for(const m of [...MEMBER_MENUS,...ADMIN_MENUS]){const label=d.navigation.labels[m.id];if(label!==undefined&&(!label.trim()||label.trim().length>32)){toast('메뉴 이름은 공백을 제외하고 1~32자로 입력하세요.');document.getElementById('menuName-'+m.id)?.focus();return false;}}
 const nav=navigationSettings(d.navigation);if(!MEMBER_MENUS.some(m=>d.visibility[m.id]))nav.home='';
 const previous={navigation:DB.settings.menuNavigation,visibility:DB.settings.menuVisibility,mobileSwipe:DB.settings.mobileSwipe};DB.settings.mobileSwipe=mobileSwipeSettings(d.mobileSwipe);DB.settings.menuNavigation=nav;DB.settings.menuVisibility={...d.visibility};
 try{const result=save();if(!result.cloudPending)throw result.error||new Error('저장 실패');}catch(e){if(previous.mobileSwipe===undefined)delete DB.settings.mobileSwipe;else DB.settings.mobileSwipe=previous.mobileSwipe;if(previous.navigation===undefined)delete DB.settings.menuNavigation;else DB.settings.menuNavigation=previous.navigation;if(previous.visibility===undefined)delete DB.settings.menuVisibility;else DB.settings.menuVisibility=previous.visibility;toast('저장하지 못했습니다. 다시 시도하세요.');return false;}
 menuSettingsDirty=false;menuEditorDraft=null;syncMenuNavigation();selectMenuView(activeView);renderMenuManagement();toast('메뉴 설정 적용 · 공유 저장 중');return true;
}
function bindMenuEditor(){
 const root=document.getElementById('menuManagement');
 root.querySelectorAll('[data-menu-preview]').forEach(b=>b.onclick=()=>startMemberPreview(b.dataset.menuPreview));
 root.querySelectorAll('[data-menu-name]').forEach(input=>input.oninput=()=>{if(!admin)return;menuDraft().navigation.labels[input.dataset.menuName]=input.value;menuDraftChanged();menuDraftHomeOptions();});
 root.querySelectorAll('[data-menu-publish]').forEach(b=>b.onclick=()=>setMemberMenuOpen(b.dataset.menuPublish,!menuDraft().visibility[b.dataset.menuPublish]));
 root.querySelectorAll('[data-menu-move]').forEach(b=>b.onclick=()=>{moveMenuDraft(b.dataset.menuMove,null,Number(b.dataset.direction));b.focus({preventScroll:true});});
 document.getElementById('menuHomeSelect').onchange=e=>{menuDraft().navigation.home=e.target.value;menuDraftChanged();};
 document.getElementById('menuEditorSave').onclick=saveMenuEditor;
 document.getElementById('menuEditorReload').onclick=()=>{menuSettingsDirty=false;menuEditorDraft=null;renderMenuManagement();GGFC.refreshUI();};
 root.querySelectorAll('.menu-drag').forEach(handle=>{
  let drag=null;
  handle.onpointerdown=e=>{if(e.button!==0||!admin||!GGFC.canEdit())return;e.preventDefault();handle.focus({preventScroll:true});const row=handle.closest('[data-menu-row]');drag={id:row.dataset.menuRow,group:row.dataset.menuGroup,y:e.clientY,moved:false};handle.setPointerCapture(e.pointerId);row.classList.add('menu-dragging');};
  handle.onpointermove=e=>{if(!drag)return;if(Math.abs(e.clientY-drag.y)>5)drag.moved=true;if(!drag.moved)return;
   const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-menu-row]');root.querySelectorAll('.menu-drop-target').forEach(r=>r.classList.remove('menu-drop-target'));if(row&&row.dataset.menuGroup===drag.group&&row.dataset.menuRow!==drag.id)row.classList.add('menu-drop-target');
   if(e.clientY<150)window.scrollBy(0,-18);else if(e.clientY>innerHeight-100)window.scrollBy(0,18);
  };
  handle.onpointerup=e=>{if(!drag)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-menu-row]');if(drag.moved&&target&&target.dataset.menuGroup===drag.group&&target.dataset.menuRow!==drag.id){const siblings=[...target.parentElement.querySelectorAll('[data-menu-row]')],next=e.clientY>target.getBoundingClientRect().top+target.offsetHeight/2?siblings[siblings.indexOf(target)+1]?.dataset.menuRow||null:target.dataset.menuRow;moveMenuDraft(drag.id,next);}
   root.querySelectorAll('.menu-dragging,.menu-drop-target').forEach(r=>r.classList.remove('menu-dragging','menu-drop-target'));drag=null;
  };
  handle.onpointercancel=()=>{drag=null;root.querySelectorAll('.menu-dragging,.menu-drop-target').forEach(r=>r.classList.remove('menu-dragging','menu-drop-target'));};
  handle.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();moveMenuDraft(handle.closest('[data-menu-row]').dataset.menuRow,null,e.key==='ArrowUp'?-1:1);handle.focus({preventScroll:true});}};
 });
}
function renderMenusClosed(){const root=document.getElementById('closedMenuMessage');if(root)root.textContent='현재 공개된 메뉴가 없습니다. 메뉴가 공개되면 여기에서 확인하실 수 있습니다.';}

const deferredMemberViews=new Set(['dash','player','ability']);
let pendingMenuRender=null;
function cancelMenuRender(){
  if(!pendingMenuRender)return;
  const {panel,status,frame,task}=pendingMenuRender;
  pendingMenuRender=null;
  cancelAnimationFrame(frame);clearTimeout(task);
  panel.removeAttribute('aria-busy');status.remove();
}
function deferMenuRender(id){
  const panel=document.getElementById('v-'+id),status=document.createElement('p');
  status.className='card menu-render-status';
  status.setAttribute('role','status');
  status.textContent='화면을 준비하고 있습니다…';
  panel.setAttribute('aria-busy','true');panel.prepend(status);
  const pending={panel,status,frame:0,task:0};
  pendingMenuRender=pending;
  // Let the selected menu and loading feedback paint before running the existing renderer.
  pending.frame=requestAnimationFrame(()=>{
    pending.frame=requestAnimationFrame(()=>{
      pending.task=setTimeout(()=>{
        if(pendingMenuRender!==pending||activeView!==id)return;
        cancelMenuRender();
        renderMenuContent(id);mobilePageSwipe?.rendered(id);recordTableScrollRefresh?.();
      },0);
    });
  });
}
function renderActiveView(v,options={}){
  mobilePageSwipe?.cancel();cancelMenuRender();
  const next=resolveMenuView(v);
  if(next!==v){
    history.replaceState(null,'','#'+next);
    if(document.getElementById('playerCardMask')?.classList.contains('on'))closePlayerCard();
  }
  if(activeView==='abilityaudit'&&next!==activeView)window.GGFCAbilityAudit?.stop(true);
  const openingAllTime=next==='alltime'&&activeView!==next;
  if(openingAllTime)atState.scope=AT_DEFAULT_SCOPE;
  activeView=next;syncMenuNavigation();selectMenuView(next);
  const deferred=options.interactive&&deferredMemberViews.has(next);
  if(!openingAllTime&&(options.swipePrepared||deferred)&&mobilePageSwipe?.isPrepared(next))return;
  if(deferred){deferMenuRender(next);return;}
  renderMenuContent(next);
  mobilePageSwipe?.rendered(next);
}
// Analysis assets are requested only by an administrator opening this menu.
const ABILITY_AUDIT_ASSETS={ui:'assets/ggfc-ability-audit.js?v=ea770180c492b4b9',css:'assets/ggfc-ability-audit.css?v=7d12106e52d3279e',worker:'assets/ggfc-ability-audit-worker.js?v=d5035cf50a17d8ea'};
let abilityAuditLoader=null;
function renderAbilityAudit(){
 const root=document.getElementById('abilityAuditRoot');
 if(!root||!admin||activeView!=='abilityaudit')return;
 if(window.GGFCAbilityAudit){window.GGFCAbilityAudit.render(root,ABILITY_AUDIT_ASSETS);return;}
 root.textContent='분석 메뉴를 준비하고 있습니다…';
 if(!abilityAuditLoader){
  abilityAuditLoader=new Promise((resolve,reject)=>{
   if(!document.getElementById('abilityAuditStyle')){const link=document.createElement('link');link.id='abilityAuditStyle';link.rel='stylesheet';link.href=ABILITY_AUDIT_ASSETS.css;document.head.appendChild(link);}
   const script=document.createElement('script');script.src=ABILITY_AUDIT_ASSETS.ui;script.onload=resolve;script.onerror=()=>{script.remove();abilityAuditLoader=null;reject(Error('분석 메뉴 파일을 불러오지 못했습니다. 앱 업데이트 확인 후 다시 시도해 주세요.'));};document.head.appendChild(script);
  });
 }
 abilityAuditLoader.then(()=>{if(admin&&activeView==='abilityaudit')window.GGFCAbilityAudit.render(root,ABILITY_AUDIT_ASSETS);}).catch(e=>{if(admin&&activeView==='abilityaudit')root.textContent=e.message;});
}

let appointmentStudioLoader=null;
function appointmentStudioImageSources(slot,value,season){
 if(slot==='logo')return [teamLogo(allTimeAwardTeamName(value))].filter(Boolean);
 const key=normalizePlayerMatchKey(value);
 const archive=allTimeRows();
 const names=new Set([...DB.roster,...archive].filter(row=>normalizePlayerMatchKey(row.player)===key).map(row=>row.player));
 const name=names.has(value)?value:names.size===1?[...names][0]:value;
 const direct=uploadedPlayerPhoto(name);
 if(names.size>1&&!names.has(name))return direct?[direct]:[];
 const year=season.match(/(?:19|20|21)\d{2}/)?.[0]||'';
 const roster=selectPlayerRoster(name,year);
 const older=archive.find(row=>row.player===name);
 return [...new Set([direct,roster?.photoCutout,roster?.photo,older?.photoCutout,older?.photo].flatMap(playerPhotoCandidates))];
}
function appointmentStudioTitleCounts(slot,name){
 if(slot==='logo'){
  const team=teamRecordTeamKey(allTimeAwardTeamName(name));
  const counts={league:0,champs:0,fa:0};
  for(const row of allTimeTeamTitleRecords().rows){
   const field=allTimeTitleCompetition(row.title)?.field;
   if(field&&teamRecordTeamKey(allTimeAwardTeamName(row.team))===team)counts[field]++;
  }
  return counts;
 }
 const key=normalizePlayerMatchKey(name);
 const archived=allTimeRows().find(row=>normalizePlayerMatchKey(row.player)===key);
 const counts={league:archived?.league||0,champs:archived?.champs||0,fa:archived?.fa||0};
 for(const {field,people} of allTimeRecentChampionships()){
  if(field&&people.has(key))counts[field]++;
 }
 return counts;
}
function renderAppointmentStudio(){
 const root=document.getElementById('appointmentStudioRoot');
 if(!root||!admin||!GGFC.authorized||activeView!=='appointmentstudio')return;
 if(window.GGFCAppointmentStudio){
  window.GGFCAppointmentStudio.mount(root,{resolveSources:appointmentStudioImageSources,
   resolveTitles:appointmentStudioTitleCounts,authorized:()=>admin&&GGFC.authorized});
  return;
 }
 if(appointmentStudioLoader)return;
 const status=document.createElement('p');
 status.setAttribute('role','status');
 status.textContent='선임 발표 편집기를 불러오고 있습니다…';
 root.replaceChildren(status);
 const script=document.createElement('script');
 appointmentStudioLoader=script;
 script.src='assets/ggfc-appointment-studio.js?v=dcea87d96f130ad5';
 script.onload=()=>{
  appointmentStudioLoader=null;
  if(window.GGFCAppointmentStudio)renderAppointmentStudio();
 };
 script.onerror=()=>{
  script.remove();appointmentStudioLoader=null;
  if(!admin||!GGFC.authorized)return;
  status.textContent='선임 발표 편집기를 불러오지 못했습니다. ';
  const retry=document.createElement('button');
  retry.type='button';retry.className='btn';retry.textContent='다시 시도';retry.onclick=renderAppointmentStudio;
  if(root.contains(status))status.append(retry);
 };
 document.head.append(script);
}

function renderMenuContent(next){
  if(next==='appointmentstudio')return renderAppointmentStudio();
  if(tournamentViews.render(next))return;
  const renderers={home:()=>window.GGFCHome.render(),manager:()=>window.GGFCManagers.render(),thumbnail:()=>window.GGFCThumbnail?.render(),abilityaudit:renderAbilityAudit,photos:renderPlayerPhotoManager,cardsettings:renderCardSettings,screensettings:renderScreenSettings,interleague:renderInterleagueStats,menus:renderMenuManagement,closed:renderMenusClosed,goalkeeper:renderGoalkeeperRanking,leadership:renderLeadership,alltime:renderAllTimeRecords,maker:renderTeamBalance,tactics:renderTeamTactics,best5:renderBest5,insights:renderInsights,dash:renderDash,team:renderTeam,squad:renderTeamSquad,player:renderPlayer,ability:renderAbility,chem:renderChem,data:renderData,rep:renderRepresentativeAdminView,abilitycfg:renderAbilityConfig,abilityguide:renderAbilityGuide,soccerbeeroster:renderSoccerBeeMeasurementRoster,counterreviews:()=>window.GGFCSharedRecordStatus?.render()};
  const result=withRenderCalculationCache(renderers[next]);
  tournamentViews.annotate(next);
  return result;
}
// Recheck calculation inputs on every render, including edits made in place.
// Store only bounded, cloned derived results; never write cached results to the DB.
let menuAbilityCache=null;
function menuAbilitySignature(){
 const settings=DB.settings||{};
 const roster=(DB.roster||[]).map(r=>{const {photo,photoCutout,...fields}=r;return [fields,!!String(photo||'').trim()];});
 return JSON.stringify([recordToday(),DB.matches,DB.attendance,DB.goals,DB.saves,DB.fouls,DB.moms,DB.specials,roster,DB.soccerbee,settings.seasons,settings.teamSquads,settings.appTeamPlayerRecords,liveCounterTeamPlayerRecords,settings.goalkeeperEntries,settings.ability,comp]);
}
function withRenderCalculationCache(render){
  if(renderCalculationCache)return render();
  const previous=renderCalculationCache,oldDate=normDate,oldName=normalizePlayerMatchKey;
  const oldRoster=selectPlayerRoster,oldHalf=abilityHalfInfo,oldMatches=abilityMatches,oldAbility=playerAbilityRecordAtDate;
  const oldCanonical=soccerBeeCanonicalPlayerMap,oldSbBase=soccerBeeAbilityBaseMap,oldSbLatest=soccerBeeLatestMap,oldActiveSb=soccerBeeActiveAbilityBaseMap;
  const oldLinks=teamPlayerRecordLinks,oldSlump=slumpAppearanceData,oldSaves=playerSaveRows;
  const oldProfile=playerOvrProfile,oldGoal=analysisGoalLookup,oldPerformance=explicitPerformanceRows,oldChemMatches=chemMatches;
  const oldForm=abilityPerformanceForm;
  const memoize=fn=>{const cache=new Map();return value=>{
    if(value!==null&&typeof value==='object')return fn(value);
    if(!cache.has(value))cache.set(value,fn(value));return cache.get(value);
  };};
  renderCalculationCache={attendance:new Map(),rounds:new Map(),abilityRecordIndexes:new WeakMap(),chemistry:new Map(),pairs:new Map(),config:null,ability:null};
  const memoArgs=(fn,copy=value=>value)=>{const cache=new Map();return (...args)=>{
    const key=JSON.stringify(args);if(!cache.has(key))cache.set(key,fn(...args));return copy(cache.get(key));
  };};
  normDate=memoize(oldDate);normalizePlayerMatchKey=memoize(oldName);
  // Object identity avoids repeatedly serializing the full ability configuration.
  const profiles=new Map(),forms=new Map();
  abilityPerformanceForm=(player,rounds,cfg,includeDefaults=false)=>{
    if(!forms.has(cfg))forms.set(cfg,new Map());const entries=forms.get(cfg),key=JSON.stringify([player,rounds.at(-1)?.date||'',includeDefaults]);
    if(!entries.has(key))entries.set(key,oldForm(player,rounds,cfg,includeDefaults));return entries.get(key);
  };
  playerOvrProfile=(player,year,cfg)=>{
    cfg=cfg||abilityConfig();const key=JSON.stringify([player,year]);
    if(!profiles.has(cfg))profiles.set(cfg,new Map());const entries=profiles.get(cfg);
    if(!entries.has(key))entries.set(key,oldProfile(player,year,cfg));return entries.get(key);
  };
  analysisGoalLookup=memoArgs(oldGoal);
  explicitPerformanceRows=memoArgs(oldPerformance);
  chemMatches=memoArgs(oldChemMatches,value=>value.slice());
  selectPlayerRoster=memoArgs(oldRoster,value=>value?{...value}:value);
  abilityHalfInfo=memoArgs(oldHalf,value=>({...value}));
  abilityMatches=memoArgs(oldMatches,value=>value.slice());
  // The top-riser comparison passes an explicit date; the season list passes ''.
  // Resolve that omitted date exactly as the existing calculator does, so both
  // callers can reuse the same result (including its full-precision values).
  const abilityMemo=new Map();
  let checkedAbilityInputs=false;
  const sharedAbilityResults=()=>{
    if(!checkedAbilityInputs){
      ensureAbilityData();const signature=menuAbilitySignature();
      if(!menuAbilityCache||menuAbilityCache.db!==DB||menuAbilityCache.signature!==signature){
        if(menuAbilityCache)invalidateVerifiedRecords();
        squadLookupCache={source:null,length:0,scopes:new Map(),teams:new Map(),players:new Map()};
        participationStartCache={source:null,length:0,dates:new Map()};
        menuAbilityCache={db:DB,signature,results:new Map(),cutoffs:new Map()};
      }
      checkedAbilityInputs=true;
    }
    return menuAbilityCache.results;
  };
  playerAbilityRecordAtDate=(player,year,half,cutoffDate,includeCarry=true)=>{
    const shared=sharedAbilityResults();
    const name=String(player||'').trim(),request=JSON.stringify([name,year,half]);
    let cutoff=normDate(cutoffDate);
    if(!cutoffDate){
      cutoff=menuAbilityCache.cutoffs.get(request);
      if(!cutoff){const info=abilityHalfInfo(year,half),dates=playerAbilityRoundRows(name,info).map(r=>r.date);cutoff=normDate(cutoffDate||dates[dates.length-1]||info.end);if(menuAbilityCache.cutoffs.size>=384)menuAbilityCache.cutoffs.delete(menuAbilityCache.cutoffs.keys().next().value);menuAbilityCache.cutoffs.set(request,cutoff);}
    }
    const key=JSON.stringify([name,year,half,cutoff,includeCarry]);
    if(!abilityMemo.has(key)){
      if(shared.has(key))abilityMemo.set(key,structuredClone(shared.get(key)));
      else{
        const result=oldAbility(player,year,half,cutoffDate,includeCarry);
        if(shared.size>=384)shared.delete(shared.keys().next().value);
        shared.set(key,structuredClone(result));abilityMemo.set(key,result);
      }
    }
    return abilityMemo.get(key);
  };
  soccerBeeCanonicalPlayerMap=memoArgs(oldCanonical);
  soccerBeeAbilityBaseMap=memoArgs(oldSbBase);
  soccerBeeActiveAbilityBaseMap=memoArgs(oldActiveSb);
  soccerBeeLatestMap=memoArgs(oldSbLatest);
  teamPlayerRecordLinks=memoArgs(oldLinks);
  slumpAppearanceData=memoArgs(oldSlump);
  playerSaveRows=memoArgs(oldSaves,value=>value.slice());
  try{return render();}
  finally{
   renderCalculationCache=previous;normDate=oldDate;normalizePlayerMatchKey=oldName;
   selectPlayerRoster=oldRoster;abilityHalfInfo=oldHalf;abilityMatches=oldMatches;playerAbilityRecordAtDate=oldAbility;
   soccerBeeCanonicalPlayerMap=oldCanonical;soccerBeeAbilityBaseMap=oldSbBase;soccerBeeLatestMap=oldSbLatest;soccerBeeActiveAbilityBaseMap=oldActiveSb;
   teamPlayerRecordLinks=oldLinks;slumpAppearanceData=oldSlump;playerSaveRows=oldSaves;
   abilityPerformanceForm=oldForm;playerOvrProfile=oldProfile;analysisGoalLookup=oldGoal;explicitPerformanceRows=oldPerformance;chemMatches=oldChemMatches;
  }
}
function renderAll(){
  mobilePageSwipe?.invalidate();
  invalidateVerifiedRecords();recordCalculationNotice();
  const cs=compList();if(comp!=='ALL'&&!cs.includes(comp))comp='ALL';
  const champions=GGFCCompetitionTheme;
  $('#compFilter').innerHTML='<option value="ALL">전체 대회</option>'+
    cs.map(c=>'<option value="'+esc(c)+'">'+esc(c==='챔피언스리그'?c+' · 기존 기록':c)+'</option>').join('')+
    '<option value="'+champions.option+'">챔피언스리그</option>';
  $('#compFilter').value=champions.active?champions.option:comp;
  window.GGFCMusic?.configure(DB.settings?.backgroundMusic,DB.settings?.audioVolumes);
  renderDisplaySettings();renderActiveView(activeView);
  if(desktopSidebarOpen())syncRecordValidationAlert();
  GGFC.refreshUI();
}

/* ---------- events ---------- */
$("#abilityHalfSections").addEventListener("click",handleAbilitySortClick);
$("#abilityHalfSections").addEventListener("change",handleAbilitySortChange);
document.addEventListener("click",e=>{
  if(e.target.closest('#playerCardClose')){closePlayerCard();return;}
  const player=e.target.closest(".player-card-link");
  if(player){
    e.preventDefault();
    const scope=player.closest('[data-card-query]');let query=null;
    if(scope){try{query=JSON.parse(scope.dataset.cardQuery);}catch(err){query=null;}}
    openPlayerCard(player.dataset.player||player.textContent,query);return;
  }
  if(e.target.matches('#playerCardMask, #playerCardMask .player-card-dialog, #playerCardStage, #playerCardMask .player-card-upper, #playerCardMask .player-card-visuals, #playerCardMask .player-card-portrait-column'))closePlayerCard();
});
document.addEventListener('keydown',e=>{
  const mask=$('#playerCardMask');if(!mask.classList.contains('on'))return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closePlayerCard();return;}
  if(e.key!=='Tab')return;
  const controls=[...mask.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled&&el.getClientRects().length),first=controls[0],last=controls.at(-1);
  if(!first){e.preventDefault();mask.querySelector('.player-card-dialog').focus();}
  else if(e.shiftKey&&(document.activeElement===first||!controls.includes(document.activeElement))){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&(document.activeElement===last||!controls.includes(document.activeElement))){e.preventDefault();first.focus();}
},true);
function goTab(v,options={}){
  mobilePageSwipe?.cancel();
  if(memberPreviewActive&&MEMBER_MENUS.some(m=>m.id===canonicalMenu(v)))memberPreviewTarget=canonicalMenu(v);
  if(!options.startup)menuStartupPending=false;
  const next=resolveMenuView(v);
  if(next!==v)history.replaceState(null,'','#'+next);
  if(typeof closeMemberSidebar==='function')closeMemberSidebar(true);
  if(activeView!==next)renderActiveView(next,options);
  else{syncMenuNavigation();selectMenuView(next);}
  return next;
}
function openMenuFromNavigation(id){
  if(window.scrollY)window.scrollTo({top:0,behavior:'instant'});
  location.hash=goTab(id,{interactive:true});
}
$("#tabs").onclick=e=>{const b=e.target.closest('button[data-v]');if(b)openMenuFromNavigation(b.dataset.v);};
window.addEventListener('hashchange',()=>{
  const id=location.hash.slice(1);
  if(id!==activeView)goTab(id,{interactive:true});
});
$("#compFilter").onchange = e=>{
  const chosen=e.target.value, theme=GGFCCompetitionTheme;
  const wasChampions=theme.active, champions=chosen===theme.option;
  theme.set(champions);
  tournamentViews.enable(champions);
  if(champions||(wasChampions&&chosen===comp)){
    mobilePageSwipe?.invalidate();
    renderActiveView(activeView);
    return;
  }
  comp=chosen;dashDate="";renderAll();
};
$("#prevM").onclick=()=>{ calRef=new Date(calRef.getFullYear(),calRef.getMonth()-1,1); renderCal(); };
$("#nextM").onclick=()=>{ calRef=new Date(calRef.getFullYear(),calRef.getMonth()+1,1); renderCal(); };
$("#todayBtn").onclick=()=>{ calRef=new Date(); renderCal(); };
function normalizeChemSearch(v){return String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').trim();}
function chemSuggestionNames(kind,query){
  const q=normalizeChemSearch(query), names=chemPlayers().filter(n=>kind!=='other'||n!==chemSel);
  if(!q) return names.slice(0,8);
  return names.filter(n=>normalizeChemSearch(n).includes(q)).sort((a,b)=>{
    const aa=normalizeChemSearch(a),bb=normalizeChemSearch(b),as=aa.startsWith(q)?0:1,bs=bb.startsWith(q)?0:1;
    return as-bs||aa.indexOf(q)-bb.indexOf(q)||a.localeCompare(b,'ko');
  }).slice(0,10);
}
function renderChemSuggestions(kind){
  const input=$(kind==='base'?'#chemPlayer':'#chemOther'), box=$(kind==='base'?'#chemPlayerSuggest':'#chemOtherSuggest');
  if(!input||!box) return;
  const q=String(input.value||'').trim(), matches=chemSuggestionNames(kind,q);
  if(!document.activeElement||document.activeElement!==input){box.classList.remove('on');return;}
  box.innerHTML=matches.length?matches.map(n=>{
    const exact=normalizeChemSearch(n)===normalizeChemSearch(q);
    return '<button type="button" class="chem-suggestion-btn'+(exact?' active':'')+'" data-chem-kind="'+kind+'" data-chem-name="'+esc(n)+'" role="option"><span>'+esc(n)+'</span><span class="chem-suggestion-match">'+(exact?'정확히 일치':'부분 일치')+'</span></button>';
  }).join(''):'<div class="chem-suggestion-empty">입력한 글자가 포함된 선수가 없습니다.</div>';
  box.classList.add('on');
}
function selectChemSuggestion(kind,name){
  const names=chemPlayers(), v=String(name||'').trim();
  if(!names.includes(v)) return;
  if(kind==='base'){chemSel=v;if(chemOther===chemSel)chemOther='';}
  else {if(v===chemSel)return;chemOther=v;}
  renderChem();
}
function applyTypedChemPlayer(kind){
  const names=chemPlayers(), el=$(kind==='base'?'#chemPlayer':'#chemOther');
  const raw=String(el.value||'').trim();
  if(kind==='other'&&!raw){chemOther='';renderChem();return;}
  let v=names.find(n=>normalizeChemSearch(n)===normalizeChemSearch(raw));
  if(!v){const m=chemSuggestionNames(kind,raw);if(m.length===1)v=m[0];}
  if(!v){toast('검색 결과에서 선수를 선택해 주세요.');renderChemSuggestions(kind);return;}
  if(kind==='base'){chemSel=v;if(chemOther===chemSel)chemOther='';}
  else {if(v===chemSel){toast('상대 선수는 기준 선수와 다른 선수를 선택하세요.');return;}chemOther=v;}
  renderChem();
}
['base','other'].forEach(kind=>{
  const el=$(kind==='base'?'#chemPlayer':'#chemOther');
  if(!el)return;
  el.addEventListener('input',()=>renderChemSuggestions(kind));
  el.addEventListener('focus',()=>renderChemSuggestions(kind));
  el.addEventListener('change',()=>applyTypedChemPlayer(kind));
  el.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();applyTypedChemPlayer(kind);}
    else if(e.key==='Escape'){const box=$(kind==='base'?'#chemPlayerSuggest':'#chemOtherSuggest');if(box)box.classList.remove('on');}
  });
});
document.addEventListener('mousedown',e=>{
  const b=e.target.closest('.chem-suggestion-btn');
  if(b){e.preventDefault();selectChemSuggestion(b.dataset.chemKind,b.dataset.chemName);return;}
  if(!e.target.closest('.chem-search-wrap')) $$('.chem-suggestions').forEach(x=>x.classList.remove('on'));
});
$('#chemYear').onchange=e=>{chemYear=e.target.value;renderChem();};
const chemDepthSelect=$('#chemDepth');if(chemDepthSelect)chemDepthSelect.onchange=e=>{chemDepth=e.target.value==='3'?3:2;renderChemistryMap();};
$('#monthlyMetric').onchange=e=>{monthlyMetric=e.target.value;renderMonthlyPlayerStats();};

/* ---------- 대표승점 상단 관리자 메뉴 ---------- */
function representativeAdminYears(){
  ensureLogoSettings();
  const s=new Set(seasonYears().filter(y=>parseInt(y,10)>=2026));
  Object.keys((DB.settings&&DB.settings.seasons)||{}).forEach(y=>{if(/^\d{4}$/.test(y)&&parseInt(y,10)>=2026)s.add(y);});
  const current=String(new Date().getFullYear()); if(parseInt(current,10)>=2026) s.add(current);
  if(!s.size) s.add("2026");
  return [...s].sort().reverse();
}
function repHalfName(half){return half==="H2"?"하반기":"상반기";}
function repHalfContainer(half){return $(half==="H2"?"#repAdminH2Segments":"#repAdminH1Segments");}
function repHalfCountEl(half){return $(half==="H2"?"#repAdminH2Count":"#repAdminH1Count");}
function representativeSeasonExactPayload(y,source){
  const raw=source||((DB.settings&&DB.settings.seasons&&DB.settings.seasons[y])||{}), c=seasonCfg(y);
  const cleanHalf=(half)=>{
    const arr=raw.repSegments&&Array.isArray(raw.repSegments[half])?raw.repSegments[half]:[];
    const count=Math.max(1,Math.min(4,parseInt(raw.repCounts&&raw.repCounts[half],10)||arr.length||(c.repCounts&&c.repCounts[half])||3));
    return Array.from({length:count},(_,i)=>{
      const x=arr[i]||((c.repSegments&&c.repSegments[half]&&c.repSegments[half][i])||{});
      return {s:normDate(x.s||""),e:normDate(x.e||""),complete:x.complete===true,mode:String(x.mode||"REP").toUpperCase()==="IND"?"IND":"REP",finalPoints:(x.finalPoints&&typeof x.finalPoints==="object")?Object.assign({},x.finalPoints):null,finalStandings:(x.finalStandings&&typeof x.finalStandings==="object")?JSON.parse(JSON.stringify(x.finalStandings)):null,finalGames:Number(x.finalGames||0),finalizedAt:String(x.finalizedAt||"")};
    });
  };
  const h1=cleanHalf("H1"),h2=cleanHalf("H2");
  return {h1s:normDate(raw.h1s||c.h1s||y+"-01-01"),h1e:normDate(raw.h1e||c.h1e||y+"-06-30"),h2s:normDate(raw.h2s||c.h2s||y+"-07-01"),h2e:normDate(raw.h2e||c.h2e||y+"-12-31"),repEnabled:raw.repEnabled===true,repCounts:{H1:h1.length,H2:h2.length},repSegments:{H1:h1,H2:h2},repSavedAt:raw.repSavedAt||new Date().toISOString()};
}
/* 저장 버튼에서는 seasonCfg의 자동분할/정규화를 거치지 않고 현재 편집값을 시즌 전용 키에 마지막으로 직접 기록한다. */
function saveRepresentativeSeasonBackupExact(y,source){
  try{
    const payload=representativeSeasonExactPayload(y,source); payload.repSavedAt=new Date().toISOString();
    localStorage.setItem(REP_SETTINGS_YEAR_PREFIX+y,JSON.stringify({version:5,year:y,season:payload,savedAt:payload.repSavedAt}));
    let snap={version:5,seasons:{},savedAt:payload.repSavedAt};
    try{const old=JSON.parse(localStorage.getItem(REP_SETTINGS_KEY)||"null");if(old&&old.seasons&&typeof old.seasons==="object") snap=old;}catch(e){}
    snap.version=5;snap.seasons=snap.seasons||{};snap.seasons[y]=payload;snap.savedAt=payload.repSavedAt;
    localStorage.setItem(REP_SETTINGS_KEY,JSON.stringify(snap));
    return true;
  }catch(e){console.error(y+"년 대표승점 정확 저장 실패:",e);return false;}
}
function representativeEditorSegments(half){
  const box=repHalfContainer(half); if(!box) return [];
  return $$(".rep-admin-segment",box).map(card=>({
    s:normDate(card.querySelector('[data-rep-date="start"]')?.value),
    e:normDate(card.querySelector('[data-rep-date="end"]')?.value),
    complete:card.querySelector('[data-rep-complete]')?.checked===true,
    mode:String(card.querySelector('[data-rep-mode]')?.value||"REP").toUpperCase()==="IND"?"IND":"REP"
  }));
}
function captureRepresentativeAdminDraft(y){
  y=String(y||repAdminYear||$("#repAdminYear")?.value||""); if(!y) return null;
  const cfg=seasonCfg(y), h1=representativeEditorSegments("H1"), h2=representativeEditorSegments("H2");
  if(!h1.length && !h2.length) return repAdminDrafts[y]||null;
  const c1=Math.max(1,Math.min(4,parseInt($("#repAdminH1Count")?.value,10)||h1.length||cfg.repCounts.H1));
  const c2=Math.max(1,Math.min(4,parseInt($("#repAdminH2Count")?.value,10)||h2.length||cfg.repCounts.H2));
  const fill=(half,list,count)=>Array.from({length:count},(_,i)=>list[i]||((cfg.repSegments&&cfg.repSegments[half]&&cfg.repSegments[half][i])||splitRangeIntoCount(half==="H2"?cfg.h2s:cfg.h1s,half==="H2"?cfg.h2e:cfg.h1e,count)[i]));
  const draft={h1s:cfg.h1s,h1e:cfg.h1e,h2s:cfg.h2s,h2e:cfg.h2e,repEnabled:$("#repAdminEnabled")?.checked===true,repCounts:{H1:c1,H2:c2},repSegments:{H1:fill("H1",h1,c1),H2:fill("H2",h2,c2)}};
  repAdminDrafts[y]=JSON.parse(JSON.stringify(draft)); return draft;
}
function representativeAdminRenderCfg(y){
  const stored=seasonCfg(y), draft=repAdminDrafts[y]; if(!draft) return stored;
  return {h1s:draft.h1s||stored.h1s,h1e:draft.h1e||stored.h1e,h2s:draft.h2s||stored.h2s,h2e:draft.h2e||stored.h2e,repEnabled:draft.repEnabled===true,repCounts:{H1:draft.repCounts?.H1||stored.repCounts.H1,H2:draft.repCounts?.H2||stored.repCounts.H2},repSegments:{H1:(draft.repSegments?.H1||stored.repSegments.H1),H2:(draft.repSegments?.H2||stored.repSegments.H2)}};
}
function representativeEditorSegmentsSafe(half,cfg){
  const editor=representativeEditorSegments(half), countEl=repHalfCountEl(half);
  const expected=Math.max(1,Math.min(4,parseInt(countEl&&countEl.value,10)||(cfg.repCounts&&cfg.repCounts[half])||editor.length||1));
  const stored=(cfg.repSegments&&Array.isArray(cfg.repSegments[half]))?cfg.repSegments[half]:[];
  const defaults=splitRangeIntoCount(half==="H2"?cfg.h2s:cfg.h1s,half==="H2"?cfg.h2e:cfg.h1e,expected);
  return Array.from({length:expected},(_,i)=>{
    /* 카드 자체가 DOM에서 누락된 경우에만 기존 저장값으로 보완한다. 입력칸을 비운 것은 검증에서 그대로 잡는다. */
    if(editor[i]) return editor[i];
    const x=stored[i]||defaults[i]||{};
    return {s:normDate(x.s||''),e:normDate(x.e||''),complete:x.complete===true,mode:String(x.mode||'REP').toUpperCase()==='IND'?'IND':'REP'};
  });
}
function representativeHalfSignature(list){
  return JSON.stringify((list||[]).map(x=>({s:normDate(x&&x.s),e:normDate(x&&x.e),complete:x&&x.complete===true,mode:String(x&&x.mode||'REP').toUpperCase()==='IND'?'IND':'REP'})));
}
function representativeSegmentCard(seg,index,half){
  const done=seg&&seg.complete===true, halfLabel=repHalfName(half), mode=String(seg&&seg.mode||"REP").toUpperCase()==="IND"?"IND":"REP";
  const year=repAdminYear||String(new Date().getFullYear()), cfg=seasonCfg(year);
  const rankPointLabel=representativeRankPoints(year).map((point,i)=>(i+1)+'위 '+point).join(' / ');
  const minDate=half==="H2"?cfg.h2s:cfg.h1s, maxDate=half==="H2"?cfg.h2e:cfg.h1e;
  return '<div class="rep-admin-segment'+(done?' complete':'')+'" data-rep-admin-index="'+index+'" data-rep-half="'+half+'">'+
    '<div class="rep-admin-segment-head"><span>'+halfLabel+' '+index+'구간</span><span><span class="rep-mode-chip'+(mode==='IND'?' ind':'')+'" data-rep-mode-chip>'+(mode==='IND'?'개별승점':'대표승점')+'</span> <span class="rep-status-chip'+(done?'':' off')+'" data-rep-status>'+(done?'완료':'미완료')+'</span></span></div>'+
    '<div class="rep-admin-segment-dates">'+
      '<div class="record-field"><label>'+index+'구간 시작일</label><input type="date" data-rep-date="start" min="'+esc(minDate)+'" max="'+esc(maxDate)+'" value="'+esc(seg&&seg.s||'')+'"></div>'+
      '<div class="record-field"><label>'+index+'구간 종료일</label><input type="date" data-rep-date="end" min="'+esc(minDate)+'" max="'+esc(maxDate)+'" value="'+esc(seg&&seg.e||'')+'"></div>'+
    '</div>'+
    '<div class="record-field rep-admin-segment-mode"><label>승점 방식</label><select data-rep-mode><option value="REP"'+(mode==='REP'?' selected':'')+'>대표승점 · 리그별 '+rankPointLabel+'</option><option value="IND"'+(mode==='IND'?' selected':'')+'>개별승점 · 경기 승 3 / 무 1 / 패 0</option></select></div>'+
    '<div class="rep-admin-segment-foot"><label class="rep-admin-complete"><input type="checkbox" data-rep-complete'+(done?' checked':'')+'> 구간완료</label><span class="muted" style="font-size:11px">대표승점은 완료 후 반영 · 개별승점은 경기별 즉시 반영</span></div>'+
  '</div>';
}

function drawRepresentativeAdminSegments(half,list){
  const box=repHalfContainer(half); if(!box) return;
  box.innerHTML=(list||[]).map((seg,i)=>representativeSegmentCard(seg,i+1,half)).join('');
}
function updateRepresentativeAdminStatus(){
  const badge=$("#repAdminStatus"), enabled=$("#repAdminEnabled")?.checked===true;
  if(badge){badge.textContent=enabled?'구간별 승점 적용':'구간별 승점 미적용';badge.classList.toggle('on',enabled);}
}
function renderRepresentativeAdminView(){
  const yearEl=$("#repAdminYear"); if(!yearEl) return;
  const years=representativeAdminYears();
  if(!repAdminYear || !years.includes(repAdminYear)) repAdminYear=recordYear&&years.includes(recordYear)?recordYear:years[0];
  yearEl.innerHTML=years.map(y=>'<option value="'+esc(y)+'"'+(y===repAdminYear?' selected':'')+'>'+esc(y)+' 시즌</option>').join('');
  const cfg=representativeAdminRenderCfg(repAdminYear);
  if($("#repAdminEnabled")) $("#repAdminEnabled").checked=cfg.repEnabled===true;
  if($("#repAdminH1Count")) $("#repAdminH1Count").value=cfg.repCounts.H1;
  if($("#repAdminH2Count")) $("#repAdminH2Count").value=cfg.repCounts.H2;
  drawRepresentativeAdminSegments("H1",cfg.repSegments.H1);
  drawRepresentativeAdminSegments("H2",cfg.repSegments.H2);
  if($("#repAdminH1Range")) $("#repAdminH1Range").textContent=cfg.h1s+' ~ '+cfg.h1e;
  if($("#repAdminH2Range")) $("#repAdminH2Range").textContent=cfg.h2s+' ~ '+cfg.h2e;
  updateRepresentativeAdminStatus();
  const note=$("#repAdminPeriodNote"); if(note) note.textContent=repAdminYear+' 시즌 · 상반기 '+cfg.repCounts.H1+'구간 / 하반기 '+cfg.repCounts.H2+'구간 (각 최대 4구간) · 각 구간별 대표/개별 승점 선택 · 날짜/방식 변경 시 완료 상태 자동 해제 · 저장 시 별도 백업까지 자동 저장';
  [yearEl,$("#repAdminEnabled"),$("#repAdminH1Count"),$("#repAdminH2Count"),$("#repAdminH1CountApply"),$("#repAdminH2CountApply"),$("#repAdminH1AutoSplit"),$("#repAdminH2AutoSplit"),$("#repAdminSave"),$("#repAdminReset")].filter(Boolean).forEach(el=>el.disabled=!admin);
  $$('#repAdminH1Segments input, #repAdminH1Segments select, #repAdminH2Segments input, #repAdminH2Segments select').forEach(el=>el.disabled=!admin);
}
function resizeRepresentativeAdminSegments(half,autoSplit=false){
  if(!admin) return;
  const y=repAdminYear||$("#repAdminYear")?.value; if(!y) return;
  const cfg=seasonCfg(y), countEl=repHalfCountEl(half);
  const count=Math.max(1,Math.min(4,parseInt(countEl?.value,10)||1));
  if(countEl) countEl.value=count;
  const start=half==="H2"?cfg.h2s:cfg.h1s, end=half==="H2"?cfg.h2e:cfg.h1e;
  const current=representativeEditorSegments(half), defaults=splitRangeIntoCount(start,end,count);
  const countChanged=current.length!==count;
  const next=(autoSplit||countChanged)?defaults:current;
  drawRepresentativeAdminSegments(half,next);
  captureRepresentativeAdminDraft(y);
  const other=half==="H2"?"H1":"H2", otherCount=representativeEditorSegments(other).length || cfg.repCounts[other];
  if($("#repAdminPeriodNote")) $("#repAdminPeriodNote").textContent=y+' 시즌 · '+repHalfName(half)+' '+count+'구간 / '+repHalfName(other)+' '+otherCount+'구간'+((autoSplit||countChanged)?' · '+repHalfName(half)+' 날짜 자동분할됨 (모두 미완료)':'');
}
function validateRepresentativeAdminSegments(y,half,list,cfg){
  if(!list.length) return repHalfName(half)+' 구간을 1개 이상 설정하세요.';
  const hs=half==="H2"?cfg.h2s:cfg.h1s, he=half==="H2"?cfg.h2e:cfg.h1e;
  for(let i=0;i<list.length;i++){
    const seg=list[i], s=normDate(seg.s), e=normDate(seg.e);
    if(!s||!e) return repHalfName(half)+' '+(i+1)+'구간의 시작일과 종료일을 입력하세요.';
    if(s>e) return repHalfName(half)+' '+(i+1)+'구간 시작일이 종료일보다 늦습니다.';
    if(s<hs||e>he) return repHalfName(half)+' '+(i+1)+'구간은 '+hs+' ~ '+he+' 안에서 설정하세요.';
    if(!['REP','IND'].includes(String(seg.mode||'REP').toUpperCase())) return repHalfName(half)+' '+(i+1)+'구간의 승점 방식을 선택하세요.';
    if(i>0 && s<=normDate(list[i-1].e)) return repHalfName(half)+' '+(i+1)+'구간이 이전 구간과 겹치거나 날짜 순서가 올바르지 않습니다.';
  }
  return '';
}
/* 저장 전에 과거 버전에서 남은 범위 밖 날짜를 자동 보정한다.
   단순히 범위를 넘은 날짜는 반기 경계로 보정하고, 그 결과 겹침/역전이 생기면
   해당 반기 전체를 현재 구간 수대로 다시 균등 분할한다. */
function normalizeRepresentativeAdminSegmentsForSave(half,list,cfg){
  const hs=half==="H2"?cfg.h2s:cfg.h1s, he=half==="H2"?cfg.h2e:cfg.h1e;
  let changed=false;
  const clipped=(list||[]).slice(0,4).map(seg=>{
    let s=normDate(seg.s), e=normDate(seg.e);
    const os=s, oe=e;
    if(s&&s<hs) s=hs;
    if(e&&e>he) e=he;
    if(s!==os||e!==oe) changed=true;
    const stillSame=s===os&&e===oe;
    return {s,e,complete:stillSame&&seg.complete===true,mode:String(seg.mode||'REP').toUpperCase()==='IND'?'IND':'REP'};
  });
  /* 겹침/역전은 자동 재분할하지 않는다. 저장 검증에서 사용자에게 정확히 알려주고,
     이미 입력한 다른 구간 일정과 완료 상태를 임의로 지우지 않는다. */
  return {list:clipped,changed,rebuilt:false};
}
if($("#repAdminYear")) $("#repAdminYear").onchange=e=>{if(repAdminYear) captureRepresentativeAdminDraft(repAdminYear);repAdminYear=e.target.value;renderRepresentativeAdminView();};
if($("#repAdminEnabled")) $("#repAdminEnabled").onchange=()=>{updateRepresentativeAdminStatus();captureRepresentativeAdminDraft(repAdminYear);};
if($("#repAdminH1CountApply")) $("#repAdminH1CountApply").onclick=()=>resizeRepresentativeAdminSegments("H1",false);
if($("#repAdminH2CountApply")) $("#repAdminH2CountApply").onclick=()=>resizeRepresentativeAdminSegments("H2",false);
if($("#repAdminH1AutoSplit")) $("#repAdminH1AutoSplit").onclick=()=>{resizeRepresentativeAdminSegments("H1",true);toast('상반기를 설정한 구간 수대로 자동분할했습니다. 상반기 구간완료는 모두 해제되었습니다.');};
if($("#repAdminH2AutoSplit")) $("#repAdminH2AutoSplit").onclick=()=>{resizeRepresentativeAdminSegments("H2",true);toast('하반기를 설정한 구간 수대로 자동분할했습니다. 하반기 구간완료는 모두 해제되었습니다.');};
["H1","H2"].forEach(half=>{const box=repHalfContainer(half);if(box) box.addEventListener('change',e=>{
  if(!admin) return;
  const card=e.target.closest('.rep-admin-segment'); if(!card) return;
  const check=card.querySelector('[data-rep-complete]'), status=card.querySelector('[data-rep-status]');
  if((e.target.matches('[data-rep-date]') || e.target.matches('[data-rep-mode]')) && check && check.checked){
    check.checked=false;
    toast(repHalfName(half)+' '+card.dataset.repAdminIndex+'구간 '+(e.target.matches('[data-rep-mode]')?'승점 방식':'날짜')+'이 변경되어 구간완료가 해제되었습니다.');
  }
  if(e.target.matches('[data-rep-mode]')){
    const chip=card.querySelector('[data-rep-mode-chip]'), isInd=e.target.value==='IND';
    if(chip){chip.textContent=isInd?'개별승점':'대표승점';chip.classList.toggle('ind',isInd);}
  }
  const done=check&&check.checked===true; card.classList.toggle('complete',done);
  if(status){status.textContent=done?'완료':'미완료';status.classList.toggle('off',!done);}
  captureRepresentativeAdminDraft(repAdminYear||$("#repAdminYear")?.value);

  /* '구간완료'는 단순 화면 체크가 아니라 운영 확정 동작이다.
     완료/해제 체크 즉시 시즌 설정을 저장하고 종합기록 팀순위를 재계산한다.
     날짜/방식 변경은 기존대로 완료 상태만 해제하고 사용자가 저장 버튼으로 확정한다. */
  if(e.target.matches('[data-rep-complete]')){
    if(done && $("#repAdminEnabled")) $("#repAdminEnabled").checked=true;
    updateRepresentativeAdminStatus();

    /* 구간완료는 저장 버튼을 우회하지 않고 현재 시즌 설정에 즉시 확정한다.
       상·하반기 입력을 검증한 뒤 다른 완료 구간의 확정값도 함께 보존한다. */
    const y=repAdminYear||$("#repAdminYear")?.value;
    if(y){
      const cfg=seasonCfg(y);
      let h1=representativeEditorSegmentsSafe("H1",cfg).slice(0,4);
      let h2=representativeEditorSegmentsSafe("H2",cfg).slice(0,4);
      const err=validateRepresentativeAdminSegments(y,"H1",h1,cfg)||validateRepresentativeAdminSegments(y,"H2",h2,cfg);
      if(err){
        if(check) check.checked=!done;
        card.classList.toggle('complete',!done);
        if(status){status.textContent=!done?'완료':'미완료';status.classList.toggle('off',done);}
        captureRepresentativeAdminDraft(y);toast(err);return;
      }
      h1=representativeSegmentsWithFinalization(y,"H1",h1,cfg.repSegments.H1);
      h2=representativeSegmentsWithFinalization(y,"H2",h2,cfg.repSegments.H2);
      const currentIndex=Math.max(0,(parseInt(card.dataset.repAdminIndex,10)||1)-1);
      const targetList=half==="H2"?h2:h1;
      const targetSeg=targetList[currentIndex];
      if(targetSeg){
        if(done && String(targetSeg.mode||'REP').toUpperCase()==='REP') Object.assign(targetSeg,representativeFinalSnapshotForSegment(y,targetSeg,half));
        else { delete targetSeg.finalPoints; delete targetSeg.finalStandings; delete targetSeg.finalGames; delete targetSeg.finalizedAt; }
      }
      DB.settings=DB.settings||{}; DB.settings.seasons=DB.settings.seasons||{};
      const prev=DB.settings.seasons[y]||{};
      DB.settings.seasons[y]=Object.assign({},prev,{
        h1s:cfg.h1s,h1e:cfg.h1e,h2s:cfg.h2s,h2e:cfg.h2e,
        repEnabled:($("#repAdminEnabled")?.checked===true)||done,
        repCounts:{H1:Math.max(1,Math.min(4,h1.length||1)),H2:Math.max(1,Math.min(4,h2.length||1))},
        repSegments:{H1:h1,H2:h2},
        repSavedAt:new Date().toISOString()
      });
      delete DB.settings.seasons[y].repCount; delete DB.settings.seasons[y].repList;
      const result=save();
      repAdminDrafts[y]=JSON.parse(JSON.stringify(DB.settings.seasons[y]));
      if(!result.cloudPending && !result.databaseSaved && !result.representativeSaved){toast('대표승점 설정을 저장하지 못했습니다. 저장공간을 확인해주세요.');return;}
      applyLatestDbPeriodDefaults(true);
      renderDashboardPeriodControls();
      renderDashboardQueryRankings(rankingQueryInfo());
      renderHeadToHead();
      toast(y+'년 '+repHalfName(half)+' '+card.dataset.repAdminIndex+'구간을 '+(done?'완료 처리하고 해당 반기 대표승점을 반영했습니다.':'미완료로 변경했습니다.'));
    }
  }
});});
if($("#repAdminSave")) $("#repAdminSave").onclick=()=>{
  if(!admin){toast('관리자 모드에서만 저장할 수 있습니다.');return;}
  const y=repAdminYear||$("#repAdminYear")?.value; if(!y) return;
  const cfg=seasonCfg(y), draftBeforeSave=captureRepresentativeAdminDraft(y);
  const h1Raw=(draftBeforeSave&&draftBeforeSave.repSegments&&draftBeforeSave.repSegments.H1)||representativeEditorSegmentsSafe("H1",cfg), h2Raw=(draftBeforeSave&&draftBeforeSave.repSegments&&draftBeforeSave.repSegments.H2)||representativeEditorSegmentsSafe("H2",cfg);
  const h1Fix=normalizeRepresentativeAdminSegmentsForSave("H1",h1Raw,cfg);
  const h2Fix=normalizeRepresentativeAdminSegmentsForSave("H2",h2Raw,cfg);
  let h1=h1Fix.list, h2=h2Fix.list;
  if(h1Fix.changed) drawRepresentativeAdminSegments("H1",h1);
  if(h2Fix.changed) drawRepresentativeAdminSegments("H2",h2);
  let err=validateRepresentativeAdminSegments(y,"H1",h1,cfg); if(!err) err=validateRepresentativeAdminSegments(y,"H2",h2,cfg); if(err){toast(err);return;}
  /* 완료된 대표승점 구간은 저장 시점의 최종 팀 승점 순위를 스냅샷으로 확정한다. */
  h1=representativeSegmentsWithFinalization(y,"H1",h1,cfg.repSegments&&cfg.repSegments.H1);
  h2=representativeSegmentsWithFinalization(y,"H2",h2,cfg.repSegments&&cfg.repSegments.H2);
  DB.settings=DB.settings||{seasons:{}}; DB.settings.seasons=DB.settings.seasons||{};
  const prev=DB.settings.seasons[y]||{};
  const hasActiveSegment=h1.concat(h2).some(seg=>seg.mode==='IND' || seg.complete===true);
  let enabled=$("#repAdminEnabled")?.checked===true;
  /* 구간완료까지 했는데 시즌 적용 체크가 꺼져 있어 팀순위가 0점이 되는 상황을 방지한다. */
  if(hasActiveSegment && !enabled){
    enabled=true;
    if($("#repAdminEnabled")) $("#repAdminEnabled").checked=true;
    updateRepresentativeAdminStatus();
  }
  const next=Object.assign({},prev,{
    /* 선택한 시즌의 반기 기간과 모든 구간 설정을 한 묶음으로 저장한다. */
    h1s:cfg.h1s,h1e:cfg.h1e,h2s:cfg.h2s,h2e:cfg.h2e,
    repEnabled:enabled,
    repCounts:{H1:Math.min(4,h1.length),H2:Math.min(4,h2.length)},
    repSegments:{H1:h1.slice(0,4),H2:h2.slice(0,4)},
    repSavedAt:new Date().toISOString()
  });
  delete next.repCount; delete next.repList;
  DB.settings.seasons[y]=next;
  /* 선택한 시즌은 시즌별 전용 키에도 즉시 저장한다. 다른 시즌으로 이동하거나 프로그램을 다시 열어도 유지된다. */
  const expectedH1=representativeHalfSignature(h1), expectedH2=representativeHalfSignature(h2);
  /* 현재 화면의 상/하반기 값을 exact payload로 먼저 저장하고, 전체 DB 저장 뒤 다시 한 번 마지막 쓰기를 수행한다. */
  const seasonBackupSaved=saveRepresentativeSeasonBackupExact(y,next);
  let saveResult=save();
  saveRepresentativeSeasonBackupExact(y,next);
  repAdminDrafts[y]=JSON.parse(JSON.stringify(next));
  let postCfg=seasonCfg(y);
  let exactHalves=representativeHalfSignature(postCfg.repSegments.H1)===expectedH1 && representativeHalfSignature(postCfg.repSegments.H2)===expectedH2;
  /* 저장 직후 한쪽 반기가 기본분할로 되돌아간 흔적이 있으면 원본 next를 다시 덮어써 복구한다.
     특히 상반기 저장이 하반기 설정을 리셋하는 문제를 방지한다. */
  if(!exactHalves){
    console.warn('대표승점 반기 설정 불일치 감지 · 원본으로 자동 복구', {year:y,expectedH1,expectedH2,post:postCfg.repSegments});
    DB.settings.seasons[y]=JSON.parse(JSON.stringify(next));
    saveRepresentativeSeasonBackupExact(y,next);
    try{ localStorage.setItem(KEY,JSON.stringify(DB)); }catch(e){ console.error('대표승점 자동 복구 DB 저장 실패',e); }
    postCfg=seasonCfg(y);
    exactHalves=representativeHalfSignature(postCfg.repSegments.H1)===expectedH1 && representativeHalfSignature(postCfg.repSegments.H2)===expectedH2;
  }
  const verified=exactHalves && (saveResult.cloudPending || (seasonBackupSaved && representativeSettingsPersistedForYear(y)));
  if(!verified){
    toast(y+'년 구간별 승점 설정 저장에 실패했습니다. 브라우저 저장공간을 확인해주세요.');
    console.error('대표승점 설정 저장 검증 실패', {year:y,saveResult,exactHalves});
    return;
  }
  /* 저장 직후 DB 최종일이 속한 반기·구간으로 모든 기본 조회를 다시 동기화한다. */
  applyLatestDbPeriodDefaults(true);
  repAdminDrafts[y]=JSON.parse(JSON.stringify(next));
  renderRepresentativeAdminView();
  renderDashboardPeriodControls();
  const refreshedRankingInfo=rankingQueryInfo();
  renderDashboardQueryRankings(refreshedRankingInfo);
  const autoFixed=h1Fix.changed||h2Fix.changed;
  if(saveResult.databaseSaved){
    toast(y+'년 구간별 승점 설정을 저장했습니다.'+(hasActiveSegment?' 대표/개별 구간 설정 적용도 활성화되었습니다.':'')+(autoFixed?' 범위를 벗어난 기존 날짜는 상·하반기 안으로 자동 보정했습니다.':''));
  }else{
    /* 전체 DB 저장이 용량 문제로 실패해도 대표승점 전용 저장은 유지된다. */
    toast(y+'년 구간별 승점 설정을 저장했습니다. (대표승점 설정 전용 저장 사용)'+(hasActiveSegment?' 대표/개별 구간 설정 활성화.':'')+(autoFixed?' 범위 밖 날짜 자동 보정 완료.':''));
  }
};
if($("#repAdminReset")) $("#repAdminReset").onclick=()=>{
  if(!admin) return;
  const y=repAdminYear||$("#repAdminYear")?.value; if(!y) return;
  if(!confirm(y+'년 구간별 승점 설정을 초기화하시겠습니까?')) return;
  DB.settings=DB.settings||{seasons:{}}; DB.settings.seasons=DB.settings.seasons||{};
  const prev=DB.settings.seasons[y]||{};
  const next=Object.assign({},prev); delete next.repEnabled; delete next.repCount; delete next.repList; delete next.repCounts; delete next.repSegments;
  DB.settings.seasons[y]=next; delete repAdminDrafts[y]; save(); renderRepresentativeAdminView(); renderDashboardQueryRankings(); toast(y+'년 구간별 승점 설정을 초기화했습니다.');
};

$("#seasonCfgBtn").onclick=()=>{
  if(!admin){ toast("기간 설정은 관리자만 가능합니다."); return; }
  if(!recordYear){ toast("시즌을 먼저 선택하세요."); return; }
  const el=$("#seasonPanel"); el.style.display = el.style.display==="none"? "block":"none";
};
function fillRepresentativeSegmentsFromHalfDates(){
  const halves={H1:{s:normDate($("#h1s")?.value),e:normDate($("#h1e")?.value)},H2:{s:normDate($("#h2s")?.value),e:normDate($("#h2e")?.value)}};
  ["H1","H2"].forEach(h=>{
    const r=splitRangeIntoThree(halves[h].s,halves[h].e);
    r.forEach((seg,i)=>{const n=i+1,sEl=$("#rp"+h+"S"+n+"S"),eEl=$("#rp"+h+"S"+n+"E"),cEl=$("#rp"+h+"S"+n+"Complete"),stEl=$("#rp"+h+"S"+n+"Status");if(sEl)sEl.value=seg.s;if(eEl)eEl.value=seg.e;if(cEl)cEl.checked=false;if(stEl){stEl.textContent="미완료";stEl.classList.add("off");}});
  });
}
const repAutoSplit=$("#repAutoSplit");
if(repAutoSplit) repAutoSplit.onclick=()=>{
  if(!admin){toast("대표승점 구간 설정은 관리자만 가능합니다.");return;}
  fillRepresentativeSegmentsFromHalfDates();
  toast("대표승점 구간을 다시 나눴습니다. 자동분할된 구간은 모두 미완료 상태입니다. 확인 후 저장하세요.");
};
function updateRepresentativeCompleteVisual(h,i){
  const cEl=$("#rp"+h+"S"+i+"Complete"), stEl=$("#rp"+h+"S"+i+"Status");
  if(!cEl||!stEl) return;
  stEl.textContent=cEl.checked?"완료":"미완료";
  stEl.classList.toggle("off",!cEl.checked);
}
["H1","H2"].forEach(h=>{
  for(let i=1;i<=3;i++){
    const cEl=$("#rp"+h+"S"+i+"Complete"), sEl=$("#rp"+h+"S"+i+"S"), eEl=$("#rp"+h+"S"+i+"E");
    if(cEl) cEl.onchange=()=>updateRepresentativeCompleteVisual(h,i);
    [sEl,eEl].filter(Boolean).forEach(el=>el.addEventListener("change",()=>{
      if(cEl && cEl.checked){ cEl.checked=false; updateRepresentativeCompleteVisual(h,i); toast((h==="H1"?"상반기":"하반기")+" "+i+"구간 날짜가 변경되어 구간완료가 해제되었습니다."); }
    }));
  }
});
function validateRepresentativeSegments(repSegments,h1s,h1e,h2s,h2e){
  const ranges={H1:{s:h1s,e:h1e},H2:{s:h2s,e:h2e}};
  for(const h of ["H1","H2"]){
    const arr=repSegments[h]||[];
    if(arr.length!==3) return halfLabel(h)+" 대표승점 구간이 3개가 아닙니다.";
    for(let i=0;i<3;i++){
      const seg=arr[i], s=normDate(seg.s), e=normDate(seg.e), base=ranges[h];
      if(!s||!e) return halfLabel(h)+" "+(i+1)+"구간 날짜를 입력하세요.";
      if(s>e) return halfLabel(h)+" "+(i+1)+"구간의 시작일이 종료일보다 늦습니다.";
      if(s<base.s||e>base.e) return halfLabel(h)+" "+(i+1)+"구간은 해당 "+halfLabel(h)+" 기간 안에 있어야 합니다.";
      if(i>0 && s<=normDate(arr[i-1].e)) return halfLabel(h)+" 대표승점 구간이 서로 겹칩니다.";
    }
  }
  return "";
}
$("#seasonSave").onclick=()=>{
  if(!recordYear || !admin) return;
  DB.settings = DB.settings||{seasons:{}}; DB.settings.seasons = DB.settings.seasons||{};
  const h1s=normDate($("#h1s").value), h1e=normDate($("#h1e").value), h2s=normDate($("#h2s").value), h2e=normDate($("#h2e").value);
  if(!h1s||!h1e||!h2s||!h2e||h1s>h1e||h2s>h2e){toast("상·하반기 시작/종료 날짜를 확인하세요.");return;}
  const prev=DB.settings.seasons[recordYear]||{};
  DB.settings.seasons[recordYear]=Object.assign({},prev,{h1s,h1e,h2s,h2e});
  save(); applyLatestDbPeriodDefaults(true); refreshRecordLinkedViews(); renderLeagueSummary(); renderDashboardPeriodControls(); renderDashboardQueryRankings(); renderHeadToHead(); renderRepresentativeAdminView(); renderAbility(); toast(recordYear+"년 상·하반기 기간을 저장했습니다.");
};
$("#seasonReset").onclick=()=>{
  if(!recordYear || !admin) return;
  DB.settings=DB.settings||{seasons:{}}; DB.settings.seasons=DB.settings.seasons||{};
  const prev=DB.settings.seasons[recordYear]||{};
  DB.settings.seasons[recordYear]=Object.assign({},prev,{h1s:recordYear+"-01-01",h1e:recordYear+"-06-30",h2s:recordYear+"-07-01",h2e:recordYear+"-12-31"});
  save(); applyLatestDbPeriodDefaults(true); refreshRecordLinkedViews(); renderLeagueSummary(); renderRecordSeasonSettings(); renderDashboardPeriodControls(); renderDashboardQueryRankings(); renderHeadToHead(); renderAbility(); toast(recordYear+"년 상·하반기 기간을 기본값(1~6월 · 7~12월)으로 되돌렸습니다. 대표승점 설정은 유지됩니다.");
};
$("#dashTopDate").onchange=e=>setDashboardDate(e.target.value);
$("#dashTopDateSel").onchange=e=>setDashboardDate(e.target.value);
$("#dashTopLatest").onclick=()=>{ dashDate=dashboardMatchDates()[0]||""; setDashboardDate(dashDate); };
$("#dashRecent").addEventListener('click',event=>{
  const toggle=event.target.closest('.record-attendance-toggle');
  if(toggle)toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
});
$("#recordMode").onchange=e=>{ recordMode=e.target.value; recordSegment="ALL"; refreshRecordLinkedViews(); };
$("#recordYear").onchange=e=>{
  recordYear=e.target.value;
  recordSegment="ALL";
  setRecordYearDefaults(recordYear);
  if($("#seasonPanel")) $("#seasonPanel").style.display="none";
  refreshRecordLinkedViews();
};
$("#recordSegment").onchange=e=>{ recordSegment=e.target.value||"ALL"; refreshRecordLinkedViews(); };
$("#recordDate").onchange=e=>{ recordDate=normDate(e.target.value); refreshRecordLinkedViews(); };
$("#recordDateSel").onchange=e=>{ if(e.target.value) recordDate=normDate(e.target.value); refreshRecordLinkedViews(); };
$("#recordStartSel").onchange=e=>{ recordStart=normDate(e.target.value); };
$("#recordEndSel").onchange=e=>{ recordEnd=normDate(e.target.value); };
$("#recordApply").onclick=()=>{
  recordStart=normDate($("#recordStartSel").value)||recordStart;
  recordEnd=normDate($("#recordEndSel").value)||recordEnd;
  recordDate=normDate($("#recordDate").value)||recordDate;
  refreshRecordLinkedViews();
};
$("#recordLatest").onclick=()=>{ applyLatestDbPeriodDefaults(true); refreshRecordLinkedViews(); renderDashboardPeriodControls(); renderDashboardQueryRankings(); renderHeadToHead(); renderAbility(); };
function bindDashboardPeriodEvents(){
  const bind=(kind)=>{
    const refresh=()=>{renderDashboardPeriodControls();if(kind==='ranking')renderDashboardQueryRankings();else renderHeadToHead();};
    const prefix=kind==="ranking"?"ranking":"h2h";
    const mode=$("#"+prefix+"RangeMode"), year=$("#"+prefix+"RangeYear"), segment=$("#"+prefix+"RangeSegment"), start=$("#"+prefix+"RangeStart"), end=$("#"+prefix+"RangeEnd"), apply=$("#"+prefix+"RangeApply");
    if(mode) mode.onchange=e=>{if(kind==="ranking"){rankingRangeMode=e.target.value;rankingRangeSegment="ALL";}else{h2hRangeMode=e.target.value;h2hRangeSegment="ALL";}refresh();};
    if(year) year.onchange=e=>{if(kind==="ranking"){rankingRangeYear=e.target.value;rankingRangeStart="";rankingRangeEnd="";rankingRangeSegment="ALL";}else{h2hRangeYear=e.target.value;h2hRangeStart="";h2hRangeEnd="";h2hRangeSegment="ALL";}refresh();};
    if(segment) segment.onchange=e=>{if(kind==="ranking")rankingRangeSegment=e.target.value||"ALL";else h2hRangeSegment=e.target.value||"ALL";refresh();};
    if(start) start.onchange=e=>{if(kind==="ranking")rankingRangeStart=e.target.value;else h2hRangeStart=e.target.value;refresh();};
    if(end) end.onchange=e=>{if(kind==="ranking")rankingRangeEnd=e.target.value;else h2hRangeEnd=e.target.value;refresh();};
    if(apply) apply.onclick=()=>{if(start){if(kind==="ranking")rankingRangeStart=start.value;else h2hRangeStart=start.value;}if(end){if(kind==="ranking")rankingRangeEnd=end.value;else h2hRangeEnd=end.value;}refresh();};
  };
  bind("ranking");bind("h2h");
}
bindDashboardPeriodEvents();

function bindLinkedRecordEvents(prefix){
  const mode=$("#"+prefix+"RecordMode"), year=$("#"+prefix+"RecordYear"), segment=$("#"+prefix+"RecordSegment"), date=$("#"+prefix+"RecordDate"), dateSel=$("#"+prefix+"RecordDateSel");
  const start=$("#"+prefix+"RecordStartSel"), end=$("#"+prefix+"RecordEndSel"), apply=$("#"+prefix+"RecordApply"), latestBtn=$("#"+prefix+"RecordLatest");
  if(mode) mode.onchange=e=>{ recordMode=e.target.value; recordSegment="ALL"; refreshRecordLinkedViews(); };
  if(year) year.onchange=e=>{ recordYear=e.target.value; if(recordMode==="LATEST")recordMode="SEASON"; recordSegment="ALL"; setRecordYearDefaults(recordYear); if($("#seasonPanel")) $("#seasonPanel").style.display="none"; refreshRecordLinkedViews(); };
  if(segment) segment.onchange=e=>{ recordSegment=e.target.value||"ALL"; refreshRecordLinkedViews(); };
  if(date) date.onchange=e=>{ recordDate=normDate(e.target.value); refreshRecordLinkedViews(); };
  if(dateSel) dateSel.onchange=e=>{ if(e.target.value) recordDate=normDate(e.target.value); refreshRecordLinkedViews(); };
  if(start) start.onchange=e=>{ recordStart=normDate(e.target.value); };
  if(end) end.onchange=e=>{ recordEnd=normDate(e.target.value); };
  if(apply) apply.onclick=()=>{ if(start) recordStart=normDate(start.value)||recordStart; if(end) recordEnd=normDate(end.value)||recordEnd; if(date) recordDate=normDate(date.value)||recordDate; refreshRecordLinkedViews(); };
  if(latestBtn) latestBtn.onclick=()=>{ applyLatestDbPeriodDefaults(true); refreshRecordLinkedViews(); renderDashboardPeriodControls(); renderDashboardQueryRankings(); renderHeadToHead(); renderAbility(); };
}
bindLinkedRecordEvents("team");
$("#playerRecordYear").onchange=e=>{
  if(!admin)return;
  playerSeasonSelection=e.target.value;
  refreshRecordLinkedViews();
};

function setAdmin(v){
  const authenticated=!!v&&GGFC.authorized;
  if(!authenticated){memberPreviewActive=false;memberPreviewTarget='';window.GGFC_MEMBER_PREVIEW=false;}
  v=authenticated&&!memberPreviewActive;
  const enteringAdmin=v&&!admin&&!memberPreviewRestoring;
  if(enteringAdmin){applyLatestDbPeriodDefaults();resetDashboardRankingDefaults();}
  admin=v;if(!v){window.GGFCAbilityAudit?.stop(true);photoAuditStop(false);const photoAuditBox=document.getElementById("playerPhotoAudit");if(photoAuditBox)photoAuditBox.hidden=true;}syncAbilityAdminControls();
  if(!v){window.GGFCAppointmentStudio?.unmount();document.getElementById('appointmentStudioRoot')?.replaceChildren();}
  document.body.classList.toggle("admin-mode", !!v);
  if(!v) $("#seasonPanel").style.display="none";
  $("#lockBadge").className="badge "+(v?"open":"locked");
  $("#lockBadge").textContent = v? "🔓 관리자 모드" : "🔒 열람 모드";
  $("#lockButtonLabel").textContent = v? "로그아웃" : "관리자 로그인";

  /* 데이터 관리와 대표승점 설정 탭은 관리자에게만 노출한다. */
  const dataTab=$("#dataTab") || $$("#tabs button").find(x=>x.dataset.v==="data");
  const repTab=$("#repTab") || $$("#tabs button").find(x=>x.dataset.v==="rep");
  const abilityCfgTab=$("#abilityCfgTab") || $$("#tabs button").find(x=>x.dataset.v==="abilitycfg");
  if(dataTab) dataTab.style.display=v?"":"none";
  if(repTab) repTab.style.display=v?"":"none";
  if(abilityCfgTab) abilityCfgTab.style.display=v?"":"none";
  $("#abilityGuideTab").style.display=v?"":"none";$("#v-abilityguide").hidden=!v;
  [$("#soccerbeeUpload"),$("#soccerbeeClear")].forEach(e=>{if(e)e.hidden=!v;});

  /* 랭킹 설명 문구는 관리자 모드에서만 표시한다. */
  $$(".admin-ranking-note").forEach(el=>el.style.display=v?"block":"none");

  renderAll();
}
$("#lockBtn").onclick=()=>{
  if(typeof closeMemberSidebar==='function') closeMemberSidebar(true,true);
  GGFC.loginOrLogout();
};
$("#pwCancel").onclick=()=>GGFC.closeLogin();
$("#adminLoginForm").onsubmit=e=>{e.preventDefault();GGFC.signIn();};
$("#pwShow").onclick=()=>GGFC.togglePassword();
document.addEventListener('keydown',e=>{if(e.key==='Escape' && $('#mask').classList.contains('on'))GGFC.closeLogin();});
$("#mask").onclick=e=>{if(e.target===$("#mask"))GGFC.closeLogin();};

if($("#abilityYear")) $("#abilityYear").onchange=e=>{if(!admin)return;abilityYear=e.target.value;abilityAsOfDate="";renderAbility();};
if($("#abilityHalf")) $("#abilityHalf").onchange=e=>{if(!admin)return;abilityHalf=e.target.value;renderAbility();};
if($("#abilityAsOfDate")) $("#abilityAsOfDate").onchange=e=>{if(!admin)return;
  const d=normDate(e.target.value); abilityAsOfDate=d;
  if(d&&/^\d{4}/.test(d)) abilityYear=d.slice(0,4);
  renderAbility();
};
if($("#abilityDateLatest")) $("#abilityDateLatest").onclick=()=>{if(!admin)return;
  const ds=abilityYearGameDates(abilityYear);
  abilityAsOfDate=ds[0]||"";
  renderAbility();
  toast(abilityAsOfDate?abilityAsOfDate+" 최신 경기 기준으로 전환했습니다.":"선택 시즌에 경기 기록이 없습니다.");
};
if($("#abilityRefresh")) $("#abilityRefresh").onclick=()=>{if(!admin)return;renderAbility();toast(abilityAsOfDate?abilityAsOfDate+" 경기 종료 기준으로 선수 능력치를 다시 계산했습니다.":"선수 능력치를 다시 계산했습니다.");};
if($("#abilitySystemEnabled")) $("#abilitySystemEnabled").onchange=e=>{
  if(!admin){e.target.checked=abilitySystemEnabled();return;} ensureAbilityData();DB.settings.ability.enabled=!!e.target.checked;save();renderAll();toast(e.target.checked?"선수 능력치 시스템을 선수카드에 적용합니다.":"선수 능력치 시스템을 비활성화했습니다. Draft 수동 능력치는 사용하지 않습니다.");
};
if($("#soccerbeeUpload")) $("#soccerbeeUpload").onclick=()=>{if(!admin){toast("관리자 모드에서만 업로드할 수 있습니다.");return;}$("#soccerbeeFilepick").click();};
if($("#soccerbeeFilepick")) $("#soccerbeeFilepick").onchange=async e=>{
  if(!admin||!GGFC.canEdit()){e.target.value="";return;}
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{
    const n=await importSoccerBeeXlsx(await f.arrayBuffer()), result=importSoccerBeeXlsx.lastResult||{};
    save();renderAll();
    const miss=(result.unmatched||[]);
    toast("SoccerBee 엑셀 동기화 완료 · "+n+"건 적용 · 엑셀에서 빠진 기존 "+(result.removed||0)+"건 삭제 · 최신 적용 "+(result.latest||0)+"명");
    if(miss.length) console.warn("SoccerBee 선수명 미매칭:",miss);
  }catch(err){toast("SoccerBee 불러오기 실패: "+err.message);}
};
if($("#soccerbeeClear")) $("#soccerbeeClear").onclick=()=>{if(!admin)return;if(confirm("SoccerBee 측정 이력을 모두 삭제할까요? 경기기록과 선수명단은 유지됩니다.")){ensureAbilityData();DB.soccerbee=[];save();renderAll();toast("SoccerBee DB를 초기화했습니다.");}};

$("#logoFilepick").onchange=async e=>{
  if(!GGFC.canEdit()){e.target.value="";return;}
  const f=e.target.files[0],target=logoTarget; e.target.value="";
  logoTarget=null;
  if(!f || !target) return;
  if(!admin)return;
  try{
    const data=await resizedLogoData(f);
    ensureLogoSettings();
    if(target.type==="team") DB.settings.teamLogos[target.key]=data;
    else if(target.type==="league") DB.settings.leagueLogos[target.key]=data;
    else if(target.type==="header") DB.settings[target.key==="secondary"?"headerLogoSecondary":"headerLogo"]=data;
    const label=target.type==="team"?teamDisplayName(target.key):target.type==="league"?leagueGroupLabel(target.key):target.key==="secondary"?"추가 헤더":"헤더";
    save(); renderAll(); toast(label+" 로고를 등록했습니다.");
  }catch(err){ toast("로고 등록 실패: "+err.message); }
};

let pendKind=null;
$("#tplAll").onclick=()=>{ downloadBlob("GGFC_통합_기록지_양식.xlsx", buildXlsx()); toast("통합 엑셀 양식(경기기록·팀스쿼드·선수명단·스페셜기록)을 내려받았습니다."); };
$("#expXlsx").onclick=()=>{try{downloadBlob("GGFC_기록_"+ymd(new Date())+".xlsx",buildXlsx(buildRecordXlsx()));toast("반기·그룹은 팀스쿼드에 포함하여 엑셀로 내보냈습니다.");}catch(e){toast(e.message);}};
$("#upAll").onclick=()=>{if(!GGFC.canEdit()){toast("관리자 인증과 서버 연결이 필요합니다.");return;} pendKind="__all"; $("#filepick").accept=".xlsx,.csv,.txt"; $("#filepick").click(); };
$("#importJson").onclick=()=>{if(!GGFC.canEdit()){toast("관리자 인증과 서버 연결이 필요합니다.");return;} pendKind="__json"; $("#filepick").accept=".json"; $("#filepick").click(); };
$("#filepick").onchange=async e=>{
  if(!GGFC.canEdit()){e.target.value="";return;}
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  try{
    let msg="";
    if(pendKind==="__json"){
      DB=GGFC.normalizeDB(JSON.parse(await f.text()),true);
      msg="JSON 데이터를 불러왔습니다.";
    } else if(/\.xlsx$/i.test(f.name)){
      const done = await importXlsx(await f.arrayBuffer());
      if(done.tournaments){
        await reviewTournamentWorkbook(done);
        return;
      }
      msg="엑셀 반영 완료 — "+done.join(" · ")+" 시트";
    } else {
      msg=importCsvFile(await f.text());
    }
    const latest=latestMatchDate();
    if(latest){ focusDashboardDate(latest); applyLatestDbPeriodDefaults(true); }
    save(); renderAll();
    const issues=recordDataIssues();
    toast(msg+(latest?" · "+latest+" 기록 표시":"")+(issues.length?" · "+issues.length+"경기 점수 확인 필요 (데이터 관리)":""));
  }catch(err){ toast("불러오기 실패: "+err.message); }
};
$("#exportJson").onclick=()=>{ download("GGFC_기록_"+ymd(new Date())+".json", JSON.stringify(DB,null,2), "application/json"); toast("JSON 파일을 내려받았습니다."); };
$("#clearBtn").onclick=()=>{if(!GGFC.canEdit()){toast("관리자 인증과 서버 연결이 필요합니다.");return;} if(confirm("모든 기록을 삭제할까요? 되돌릴 수 없습니다.")){ DB=blankDB(); dashDate=""; recordMode="LATEST"; recordYear=""; recordDate=""; recordStart=""; recordEnd=""; rankingRangeMode="";rankingRangeYear="";rankingRangeSegment="ALL";h2hRangeMode="";h2hRangeYear="";h2hRangeSegment="ALL";latestDbPeriodSignature=""; save(); renderAll(); toast("전체 기록을 삭제했습니다."); } };
$("#sampleBtn").onclick=()=>{if(!GGFC.canEdit()){toast("관리자 인증과 서버 연결이 필요합니다.");return;} DB=sampleData(); dashDate=""; recordMode="LATEST"; recordYear=""; recordDate=""; recordStart=""; recordEnd=""; rankingRangeMode="";rankingRangeYear="";rankingRangeSegment="ALL";h2hRangeMode="";h2hRangeYear="";h2hRangeSegment="ALL";latestDbPeriodSignature=""; applyLatestDbPeriodDefaults(true); save(); renderAll(); toast("샘플 데이터를 불러왔습니다."); };

/* ---------- sample ---------- */
function sampleData(){
  const teams=["A특공대","풀파워","어우씨","D져스","이지스","라스트원"];
  const coaches={"A특공대":"박감독","풀파워":"정감독","어우씨":"최감독","D져스":"강감독","이지스":"윤감독","라스트원":"조감독"};
  const squads={
    "A특공대":["김철수","송재희","이한결","박도윤","장민석"],
    "풀파워":["이영호","최준영","오세훈","한지훈","권태현"],
    "어우씨":["정우성","배진우","신동혁","고상철","유재현"],
    "D져스":["윤성민","임재훈","노경환","서지호","문태일"],
    "이지스":["강백호","백승우","홍민기","차은우","남기훈"],
    "라스트원":["조현우","황인범","손흥규","김진수","양현종"]
  };
  const dates=["2026-03-07","2026-03-21","2026-04-11","2026-04-25","2026-05-09","2026-05-23","2026-06-13"];
  const M=[],A=[],G=[]; let n=0; let seed=7;
  const rnd=()=>{ seed=(seed*9301+49297)%233280; return seed/233280; };
  dates.forEach((d,di)=>{
    const order=teams.slice(); const pairs=[[order[0],order[1]],[order[2],order[3]],[order[4],order[5]]];
    const shift=di%3;
    const rot=teams.slice(shift).concat(teams.slice(0,shift));
    const ps=[[rot[0],rot[1]],[rot[2],rot[3]],[rot[4],rot[5]]];
    const compName = di===4? "FA컵" : di===6? "회장배" : "정규리그";
    ps.forEach(([h,a],pi)=>{
      const id="M"+String(++n).padStart(3,"0"); const gno=String(Math.floor(pi/2)+1)+(pi%2===0?"A":"B");
      const hs=Math.floor(rnd()*5), as=Math.floor(rnd()*5);
      M.push({id,date:d,comp:compName,no:gno,half:(di<4?"\uc0c1\ubc18\uae30":"\ud558\ubc18\uae30"),round:"R"+(di+1),home:h,away:a,hs,as,hf:Math.floor(rnd()*7),af:Math.floor(rnd()*7),homeGroup:(teams.indexOf(h)<4?"A":"B"),awayGroup:(teams.indexOf(a)<4?"A":"B")});
      [[h,hs],[a,as]].forEach(([t,sc])=>{
        const sq=squads[t].filter(()=>rnd()>0.18);
        (sq.length?sq:squads[t].slice(0,4)).forEach(p=>A.push({id,team:t,player:p,coach:coaches[t]}));
        let left=sc;
        while(left>0){ const p=squads[t][Math.floor(rnd()*squads[t].length)]; const g=Math.min(left,1+Math.floor(rnd()*2));
          const ex=G.find(x=>x.id===id&&x.player===p); if(ex) ex.g+=g; else G.push({id,team:t,player:p,g,a:0}); left-=g; }
      });
    });
  });
  const S=[
    {date:"2026-06-13",player:"김철수",type:"우승",memo:"2026 회장배 우승"},
    {date:"2026-05-09",player:"정우성",type:"MVP",memo:"FA컵 MVP"},
    {date:"2026-04-25",player:"송재희",type:"개근",memo:"상반기 전 경기 출석"}
  ];
  const R=[]; const pos=["FW","MF","MF","DF","GK"];
  teams.forEach(t=>squads[t].forEach((p,i)=>R.push({year:"2026",team:t,no:String(7+i),player:p,pos:pos[i]||"MF",memo:i===0?"\uc8fc\uc7a5":""})));
  return {matches:M,attendance:A,goals:G,saves:[],fouls:[],moms:[],soccerbee:[],specials:S,roster:R,settings:{seasons:{}}};
}


/* ---------- V3.19.2: high-resolution, aligned single-page matchday poster ---------- */
function exportSafeName(v){
  return String(v||'GGFC').trim().replace(/[\\/:*?"<>|]+/g,'_').replace(/\s+/g,'_').slice(0,80)||'GGFC';
}
let dashboardRendererPromise=null;
function loadDashboardRenderer(){
  if(typeof window.html2canvas==='function') return Promise.resolve(window.html2canvas);
  if(dashboardRendererPromise) return dashboardRendererPromise;
  dashboardRendererPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    let done=false;
    const finish=err=>{
      if(done) return;
      done=true; clearTimeout(timer); script.onload=script.onerror=null;
      if(err){script.remove();reject(err);} else resolve(window.html2canvas);
    };
    const failure=()=>finish(new Error('이미지 저장 모듈을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'));
    const timer=setTimeout(failure,12000);
    script.src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    script.onload=()=>typeof window.html2canvas==='function'?finish():failure();
    script.onerror=failure;
    document.head.appendChild(script);
  }).catch(err=>{dashboardRendererPromise=null;throw err;});
  return dashboardRendererPromise;
}
function settleExportResource(node,timeout,isReady){
  return new Promise(resolve=>{
    let done=false;
    const finish=()=>{
      if(done) return;
      done=true; clearTimeout(timer);
      node.removeEventListener('load',finish); node.removeEventListener('error',finish);
      resolve();
    };
    const timer=setTimeout(finish,timeout);
    node.addEventListener('load',finish); node.addEventListener('error',finish);
    if(isReady&&isReady()) finish();
  });
}
async function waitDashboardImages(root){
  await Promise.all([...root.querySelectorAll('img')].map(img=>settleExportResource(img,7000,()=>img.complete)));
}
function dashboardImagePlaceholder(){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180"><rect width="180" height="180" rx="16" fill="#eef3fa"/><path d="M90 26l48 18v42c0 31-21 54-48 66-27-12-48-35-48-66V44z" fill="#d5dfed"/><text x="90" y="87" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#355477">이미지</text><text x="90" y="109" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#355477">없음</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
async function embedDashboardImages(root){
  // Embed readable images so the renderer cannot silently omit a remote logo.
  await waitDashboardImages(root);
  const groups=new Map();
  root.querySelectorAll('img').forEach(img=>{
    const url=img.currentSrc||img.src;
    if(!groups.has(url)) groups.set(url,[]);
    groups.get(url).push(img);
  });
  let unavailable=0;
  for(const [url,images] of groups){
    const img=images.find(x=>x.complete&&x.naturalWidth>0);
    let embedded=url,canvas=null;
    try{
      if(!img) throw new Error('Image unavailable');
      if(!/^data:/i.test(url)){
        canvas=root.ownerDocument.createElement('canvas');
        const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const ctx=canvas.getContext('2d');
        if(!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        embedded=canvas.toDataURL('image/png');
        if(!embedded.startsWith('data:image/')) throw new Error('Image conversion failed');
      }
    }catch(err){unavailable++;embedded=dashboardImagePlaceholder();}
    finally{if(canvas){canvas.width=0;canvas.height=0;}}
    images.forEach(image=>{image.src=embedded;});
  }
  await waitDashboardImages(root);
  return unavailable;
}
function cleanDashboardSnapshot(root){
  root.querySelectorAll('[data-dashboard-admin],[data-export-ignore],.admin-ranking-note,script').forEach(node=>node.remove());
  root.querySelectorAll('*').forEach(node=>{
    [...node.attributes].forEach(attr=>{if(/^on/i.test(attr.name)) node.removeAttribute(attr.name);});
    node.removeAttribute('autofocus');
    if(node.tagName==='IMG'){
      const src=node.currentSrc||node.src;
      node.removeAttribute('srcset'); node.removeAttribute('sizes');
      node.loading='eager'; node.decoding='sync'; node.crossOrigin='anonymous';
      node.src=src;
    }
  });
  // Expand dates only in the snapshot; never change the user's live UI or query.
  root.querySelectorAll('details.record-day').forEach(node=>{node.open=true;});
}
async function containDashboardLogoImages(root){
  // html2canvas does not reliably paint object-fit. Bake transparent contain padding
  // into each export-only image at 6x its layout size so the raster stays proportional.
  const cache=new Map();
  for(const img of root.querySelectorAll('img')){
    if(!img.naturalWidth||!img.naturalHeight)continue;
    const width=Math.max(1,img.clientWidth),height=Math.max(1,img.clientHeight);
    const key=img.src+'|'+width+'x'+height;
    if(!cache.has(key)){
      const canvas=root.ownerDocument.createElement('canvas');
      canvas.width=Math.ceil(width*6);canvas.height=Math.ceil(height*6);
      const ctx=canvas.getContext('2d');if(!ctx)continue;
      const scale=Math.min(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
      if(img.classList.contains('poster-hero-art'))ctx.drawImage(img,0,0,canvas.width,canvas.height);
      else ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      cache.set(key,canvas.toDataURL('image/png'));canvas.width=canvas.height=0;
    }
    img.src=cache.get(key);img.dataset.exportContained='true';
  }
  await waitDashboardImages(root);
}
function posterCrownHtml(){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 20"><path d="M2 5l5 4 5-7 5 7 5-4-3 12H5Z" fill="#d9a93d" stroke="#9b6d13" stroke-width="1.3"/><path d="M5 19h14" stroke="#9b6d13" stroke-width="2"/></svg>';
  return '<img class="poster-crown" src="data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)+'" alt="1위 왕관">';
}
function highlightOverviewLeaders(root){
  if(!root)return;
  root.querySelectorAll('tbody tr').forEach(row=>{
    const rank=row.querySelector('.rank');if(!rank||rank.textContent.trim()!=='1')return;
    row.classList.add('overview-leader');
    if(!rank.querySelector('.overview-rank-medal')){
      const mark=row.closest('.team-league-standing')?posterGoldMedalHtml():posterCrownHtml();
      rank.innerHTML=mark.replace(/poster-medal|poster-crown/g,'overview-rank-medal')+'<span class="overview-rank-number">1</span>';
    }
  });
}
function posterGoldMedalHtml(){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 28"><path d="M4 1h6l5 12-6 3Z" fill="#386ca6"/><path d="M14 1h6l-5 15-6-3Z" fill="#d74858"/><circle cx="12" cy="18" r="9" fill="#e4b23f" stroke="#a77716" stroke-width="1.4"/><circle cx="12" cy="18" r="6.4" fill="#f8d575" stroke="#d5a332"/><path d="m9.5 16 2.5-2v8m-2.5 0h5" fill="none" stroke="#8f6112" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  return '<img class="poster-medal" src="data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)+'" alt="1위 금메달">';
}
function highlightPosterLeaders(root){
  root.querySelectorAll('.poster-standing-table tbody tr,.poster-rank-team tbody tr').forEach(row=>{
    const cells=[...row.cells],rank=cells.find(cell=>!cell.classList.contains('poster-standing-league'));
    if(rank&&rank.textContent.trim()==='1'){row.classList.add('poster-leader');rank.innerHTML=(row.closest('.poster-standing-table')?posterGoldMedalHtml():posterCrownHtml())+'<span>1</span>';}
  });
}
function posterTable(source,selector,indices,labels){
  const table=source.querySelector(selector+' table');
  if(!table)return '<div class="poster-empty">기록 없음</div>';
  const head='<thead><tr>'+labels.map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead>';
  const cellHtml=(cell,i)=>{
    if(selector==='#dashAttendanceRank'&&i===4){const value=Number((cell?.textContent||'').trim().replace('%',''));return Number.isFinite(value)?String(Math.round(value))+'%':'—';}
    const more=cell?.querySelector('.ranking-more');
    return more?esc(cell.querySelector('.player-card-link')?.textContent.trim()||'')+' <span class="poster-more">'+esc(more.textContent.trim())+'</span>':esc(cell?.textContent.trim()||'—');
  };
  const body=[...table.querySelectorAll('tbody tr')].map(row=>'<tr>'+indices.map(i=>'<td>'+cellHtml(row.cells[i],i)+'</td>').join('')+'</tr>').join('');
  return '<table>'+head+'<tbody>'+body+'</tbody></table>';
}
function posterTeamIcon(team,extra=''){
  const src=teamLogo(team),name=teamDisplayName(team);
  if(src)return '<img class="poster-team-icon '+extra+'" src="'+src+'" alt="'+esc(name)+'">';
  return '<span class="poster-team-icon poster-initial '+extra+'">'+teamInitials(team)+'</span>';
}
function posterLeagueIcon(code){
  const src=leagueLogo(code),name=leagueGroupLabel(code);
  return src?'<img class="poster-league-logo" src="'+src+'" alt="'+esc(name)+'">':'<strong class="poster-league-name">'+esc(name)+'</strong>';
}
function posterMatchHtml(m){
  // Reuse the program's escaped, one-scorer-per-line presentation.
  const home=teamScorers(m,m.home,true),away=teamScorers(m,m.away,true);
  const forfeit=forfeitText(m),competition=matchCompetition(m);
  const kind=competition==='슈퍼리그'?'super':competition==='챌린지리그'?'challenge':competition==='인터리그'?'inter':'other';
  return '<article class="poster-match" data-match-id="'+esc(m.id)+'"><div class="poster-match-meta"><span class="poster-competition competition-'+kind+'">'+esc(competition)+'</span></div><div class="poster-match-line">'+
    '<div class="poster-match-copy home"><b class="poster-match-team">'+esc(teamDisplayName(m.home))+'</b><div class="poster-scorers">'+home+'</div></div>'+posterTeamIcon(m.home)+
    '<div class="poster-match-center"><b class="poster-score">'+num(m.hs)+' <span>-</span> '+num(m.as)+'</b>'+fixtureMomHtml(m)+'</div>'+posterTeamIcon(m.away)+
    '<div class="poster-match-copy away"><b class="poster-match-team">'+esc(teamDisplayName(m.away))+'</b><div class="poster-scorers">'+away+'</div></div></div>'+
    (forfeit?'<div class="poster-forfeit">'+esc(forfeit)+'</div>':'')+'</article>';
}
function posterStandingHtml(source){
  const table=source.querySelector('.team-league-standing');
  if(!table)return '<div class="poster-empty">선택한 조회기간에 기록이 없습니다.</div>';
  const labels=['리그','순위','팀명','경기수','승점','승','무','패','득점','실점','득실차','참석수','누적 감점'];
  const head='<thead><tr>'+labels.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead>';
  const body=[...table.querySelectorAll('tbody tr')].map(row=>{
    const cells=[...row.cells];let league='';
    if(cells[0]?.classList.contains('league-standing-cell')){
      const cell=cells.shift();league='<td class="poster-standing-league" rowspan="'+cell.rowSpan+'">'+cell.innerHTML+'</td>';
    }
    // Same values as the on-screen table; order follows the supplied design.
    return '<tr>'+league+[0,1,2,3,5,6,7,8,9,10,4,13].map((i,n)=>'<td class="'+(n===1?'poster-standing-team':'')+'">'+cells[i].innerHTML+'</td>').join('')+'</tr>';
  }).join('');
  return '<table class="poster-standing-table">'+head+'<tbody>'+body+'</tbody></table>';
}
function posterAttendanceHtml(list){
  const teams=headToHeadTeams(list);
  if(!teams.length)return '<div class="poster-empty">참석 기록 없음</div>';
  return '<table class="poster-attendance-table"><thead><tr><th>팀</th><th>감독</th><th>코치</th><th>선수 명단</th></tr></thead><tbody>'+teams.map(team=>{
    const members=squadAttendanceMembers(list,team);
    const names=rows=>rows.map(p=>'<span class="'+(p.att?'present':'absent')+'">'+esc(p.player)+'</span>').join(' ');
    return '<tr><th>'+posterTeamIcon(team)+'<span>'+esc(teamDisplayName(team))+'</span></th><td>'+names(members.filter(p=>p.role==='감독'))+'</td><td>'+names(members.filter(p=>p.role==='코치'))+'</td><td>'+names(members.filter(p=>!['감독','코치'].includes(p.role)))+'</td></tr>';
  }).join('')+'</tbody></table>';
}
function buildReferencePoster(doc,source){
  const meta=dashboardResultHeaderInfo(dashDate),date=meta.date,year=meta.year;
  const dayMatches=uniqueRecordMatches(recordBaseMatches().filter(m=>normDate(m.date)===date)).sort((a,b)=>String(a.no||'').localeCompare(String(b.no||''),undefined,{numeric:true}));
  const half=meta.half,round=meta.round==='라운드 미등록'?'MATCH DAY':meta.round;
  const brand=meta.brand;
  const title=String(brand).replace(/\s*풋살리그/g,'').trim()||'GGFC';
  const dateText=meta.date?meta.date.replace(/-/g,'.')+' '+(meta.dateText.match(/\([^)]*\)$/)?.[0]||''):meta.dateText;
  const posterTitle=title;
  const venue=typeof DB.settings?.posterVenue==='string'?DB.settings.posterVenue.trim():'갈매풋살장';
  const primaryLogo=headerLogo(),secondLogo=headerLogo('secondary');
  const headerLogos='<div class="poster-header-logos">'+(primaryLogo?'<img class="poster-brand-logo poster-primary-logo" src="'+esc(primaryLogo)+'" alt="기본 헤더 로고">':'<span class="poster-brand-logo poster-primary-logo poster-brand-fallback">GGFC</span>')+(secondLogo?'<img class="poster-brand-logo poster-secondary-logo" src="'+esc(secondLogo)+'" alt="추가 헤더 로고">':'')+'</div>';
  const lanes=['A','B'].map(code=>{
    const teams=groundTeamStats(code,date);
    const cards=teams.length?teams.map(t=>'<div class="poster-league-team">'+posterTeamIcon(t.team,'card-icon')+'<b>'+esc(teamDisplayName(t.team))+'</b><div>'+t.w+'승 '+t.d+'무 '+t.l+'패</div><div>'+t.gf+'득 '+t.ga+'실</div></div>').join(''):'<div class="poster-empty">팀 기록 없음</div>';
    const games=dayMatches.filter(m=>(matchGround(m)||'A')===code);
    return '<section class="poster-lane lane-'+code+'"><div class="poster-league-mark">'+posterLeagueIcon(code)+'</div><div class="poster-team-cards">'+cards+'</div><div class="poster-games">'+(games.length?games.map(posterMatchHtml).join(''):'<div class="poster-empty">등록 경기 없음</div>')+'</div></section>';
  }).join('');
  const period=source.querySelector('#exportTeamStandingSection .record-period-label')?.textContent.trim()||'';
  const range=source.querySelector('#exportTeamStandingSection .record-round-range')?.textContent.trim()||'';
  const rankingPeriod=source.querySelector('#dashRankingScope')?.textContent||'';
  const h2h=source.querySelector('#dashHeadToHead table')?.outerHTML||'<div class="poster-empty">상대전적 기록 없음</div>';
  const panel=(cls,title,html)=>'<section class="poster-rank-panel '+cls+'"><h3>'+title+'</h3>'+html+'</section>';
  const root=doc.createElement('article');root.id='ggfc-reference-poster';root.className='ggfc-reference-poster';
  root.innerHTML='<header class="poster-hero poster-dark"><img class="poster-hero-art" src="assets/ggfc-poster-header.svg" alt="">'+headerLogos+'<div class="poster-hero-title">'+esc(year)+' '+esc(posterTitle)+'</div><div class="poster-hero-subtitle"><span>'+esc(half)+'</span> 경기결과</div><div class="poster-round"><span>'+esc(round)+'</span></div><div class="poster-date"><div>'+esc(dateText)+'</div>'+(venue?'<div class="poster-venue"><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 26C8 21 2 16 2 10a10 10 0 0 1 20 0c0 6-6 11-10 16Z"/><circle cx="12" cy="10" r="5"/></svg><span>'+esc(venue)+'</span></div>':'')+'</div></header>'+
    '<div class="poster-results">'+lanes+'</div>'+
    '<section class="poster-statistics poster-dark"><section class="poster-team-standing"><h3>#팀순위 <span>(구간'+(range?' · '+esc(range):'')+')</span></h3><div class="poster-period">'+esc(period)+'</div>'+posterStandingHtml(source)+'</section>'+
    '<div class="poster-ranking-guide"><div class="poster-ranking-period">'+esc(rankingPeriod)+'</div></div><div class="poster-rankings">'+
      panel('poster-rank-attendance','#출석랭킹 <span>TOP 20</span>',posterTable(source,'#dashAttendanceRank',[0,1,2,3,4],['순위','이름','출석','팀경기','출석률']))+
      panel('poster-rank-scorers','#득점랭킹 <span>TOP 20</span>',posterTable(source,'#dashScorers',[0,1,2,3],['순위','이름','경기','득점']))+
      panel('poster-rank-assists','#도움랭킹 <span>TOP 20</span>',posterTable(source,'#dashAssists',[0,1,2,3],['순위','이름','경기','도움']))+'</div><div class="poster-ranking-summary">'+
      panel('poster-rank-team','#팀순위 <span>(누적)</span>',posterTable(source,'#dashTeamPointRank',[0,1,2,3,4,5],['순위','팀명','대표','참석','승점','득실']))+
      panel('poster-rank-player','#개인순위 <span>(승점)</span>',posterTable(source,'#dashPlayerPointRank',[0,1,2,3],['순위','이름','경기','승점']))+
      panel('poster-rank-fouls','#파울순위',posterTable(source,'#dashTeamFoulRank',[0,1,2,3],['순위','팀명','경기','파울']))+'</div></section>'+
    '<section class="poster-attendance"><h3>#참석자</h3><div class="poster-attendance-note">'+esc(dateText)+' · 진한 이름: 참석 / 연한 이름: 미참석</div>'+posterAttendanceHtml(dayMatches)+'</section>'+
    '<section class="poster-headtohead poster-dark"><h3>#상대전적</h3><div class="poster-period">'+esc(source.querySelector('#dashHeadToHeadPeriod')?.textContent||'')+'</div>'+h2h+'</section>';
  highlightPosterLeaders(root);
  cleanDashboardSnapshot(root);
  // Normalise UI-only classes without altering any live node or database value.
  root.querySelectorAll('[style]').forEach(node=>node.removeAttribute('style'));
  root.querySelectorAll('button.player-card-link').forEach(button=>{const span=doc.createElement('span');span.textContent=button.textContent;button.replaceWith(span);});
  // Substitute default league badges when the user has not registered a logo.
  root.querySelectorAll('.league-standing-fallback').forEach(node=>{
    const code=node.textContent.trim()===leagueGroupLabel('B')?'B':'A';node.parentElement.innerHTML=posterLeagueIcon(code);
  });
  return root;
}

function resizeDashboardPosterText(root){
  // Measure before typography changes. Keep every table/cell at its fitted size;
  // grow only the surrounding poster sections when larger labels need more room.
  const win=root.ownerDocument.defaultView;
  const fonts=[root,...root.querySelectorAll('*')].map(node=>[node,parseFloat(win.getComputedStyle(node).fontSize)]);
  const tables=[...root.querySelectorAll('table')].map(table=>{
    const fitted=table.closest('[data-content-scale]')?.firstElementChild;
    const scale=parseFloat(fitted?.style.transform.match(/scale\(([^)]+)\)/)?.[1])||1;
    const rect=table.getBoundingClientRect();
    return {table,width:rect.width/scale,height:rect.height/scale,cells:[...table.querySelectorAll('th,td')].map(cell=>{
      const box=cell.getBoundingClientRect(),style=win.getComputedStyle(cell),rowStyle=win.getComputedStyle(cell.parentElement);
      return {cell,left:(box.left-rect.left)/scale,top:(box.top-rect.top)/scale,width:box.width/scale,height:box.height/scale,background:style.backgroundColor==='rgba(0, 0, 0, 0)'?rowStyle.backgroundColor:style.backgroundColor};
    })};
  });
  tables.forEach(({table,width,height,cells})=>{
    table.classList.add('poster-fixed-table');
    Object.assign(table.style,{position:'relative',display:'block',width:width+'px',height:height+'px'});
    table.querySelectorAll('thead,tbody,tfoot,tr').forEach(node=>Object.assign(node.style,{display:'block',height:'0',position:'static'}));
    cells.forEach(({cell,left,top,width,height,background})=>{
      const content=root.ownerDocument.createElement('div');content.className='poster-cell-content';
      while(cell.firstChild)content.appendChild(cell.firstChild);cell.appendChild(content);
      Object.assign(cell.style,{position:'absolute',display:'block',left:left+'px',top:top+'px',width:width+'px',height:height+'px',padding:'0',backgroundColor:background});
    });
  });
  // Relative to V3.25.59: hero text -20%, all other text -10%.
  // The fitted table/cell dimensions above remain unchanged.
  fonts.forEach(([node,size])=>{
    const multiplier=node.closest('.poster-hero')?1.2*.8:1.2*.9;
    if(Number.isFinite(size))node.style.fontSize=(size*multiplier)+'px';
  });
  root.classList.add('poster-larger-text');
  // The hero and results may become taller; this never changes a table's scale.
  const hero=root.querySelector('.poster-hero');
  hero.style.height='134px';
  hero.querySelectorAll('.poster-hero-title,.poster-hero-subtitle,.poster-round span').forEach(node=>{let size=parseFloat(win.getComputedStyle(node).fontSize);while(node.scrollWidth>node.clientWidth+1&&size>12){size-=.25;node.style.fontSize=size+'px';}});
  const lanes=[...root.querySelectorAll('.poster-lane')];
  const equalHeight=nodes=>{
    nodes=nodes.filter(Boolean);nodes.forEach(node=>node.style.height='auto');
    const height=Math.max(0,...nodes.map(node=>node.offsetHeight));nodes.forEach(node=>node.style.height=height+'px');
  };
  equalHeight([...root.querySelectorAll('.poster-league-team b')]);
  equalHeight([...root.querySelectorAll('.poster-league-team')]);
  equalHeight(lanes.map(lane=>lane.querySelector('.poster-team-cards')));
  const games=lanes.map(lane=>[...lane.querySelectorAll('.poster-match')]);
  for(let i=0;i<Math.max(0,...games.map(rows=>rows.length));i++)equalHeight(games.map(rows=>rows[i]));
  const sections=[...lanes,...root.querySelectorAll('.poster-statistics,.poster-attendance,.poster-headtohead')];
  sections.forEach(section=>{
    const scale=num(section.dataset.contentScale)||1;
    section.style.height=Math.max(section.offsetHeight,Math.ceil(section.firstElementChild.scrollHeight*scale)+24)+'px';
  });
  const laneHeight=Math.max(...lanes.map(lane=>lane.offsetHeight));
  lanes.forEach(lane=>lane.style.height=laneHeight+'px');
  root.querySelector('.poster-results').style.height=(laneHeight+3)+'px';
  root.style.height='auto';
  root.dataset.typographyScale='1.08';
  root.dataset.heroTypographyScale='0.96';
}
function fitDashboardPoster(root){
  // html2canvas clones the already fitted snapshot. Do not enlarge or fit twice.
  if(root.dataset.typographyScale==='1.08')return;
  // Keep the previous fit scale; result enlargement must not shrink the whole page.
  root.classList.remove('poster-enlarged-results');root.style.height='';
  const results=root.querySelector('.poster-results');if(results)results.style.height='';
  root.querySelectorAll('.poster-lane').forEach(lane=>lane.style.height='');
  const sections=[...root.querySelectorAll('.poster-lane,.poster-statistics,.poster-attendance,.poster-headtohead')];
  sections.forEach(section=>{
    let inner=section.querySelector(':scope > .poster-fit-content');
    if(!inner){inner=root.ownerDocument.createElement('div');inner.className='poster-fit-content';while(section.firstChild)inner.appendChild(section.firstChild);section.appendChild(inner);}
    inner.style.transform='none';
  });
  root.querySelectorAll('.poster-rank-panel tbody tr').forEach(row=>row.style.height='');
  const lanes=[...root.querySelectorAll('.poster-lane')];
  const equalHeight=nodes=>{
    nodes=nodes.filter(Boolean);nodes.forEach(n=>n.style.height='auto');
    const height=Math.ceil(Math.max(0,...nodes.map(n=>n.getBoundingClientRect().height)));
    nodes.forEach(n=>n.style.height=height+'px');
  };
  const layout=scale=>{
    // Expand the layout width before scaling: tables always fill their full column.
    sections.forEach(section=>section.firstElementChild.style.width=((section.clientWidth-20)/scale)+'px');
    root.querySelectorAll('.poster-league-team,.poster-league-team b,.poster-team-cards,.poster-match').forEach(n=>n.style.height='auto');
    equalHeight([...root.querySelectorAll('.poster-league-team b')]);
    equalHeight([...root.querySelectorAll('.poster-league-team')]);
    equalHeight(lanes.map(n=>n.querySelector('.poster-team-cards')));
    const games=lanes.map(n=>[...n.querySelectorAll('.poster-match')]);
    for(let i=0;i<Math.max(0,...games.map(rows=>rows.length));i++)equalHeight(games.map(rows=>rows[i]));
    const rankingRows=[...root.querySelectorAll('.poster-rankings > .poster-rank-panel')].map(n=>[...n.querySelectorAll('tbody tr')]);
    for(let i=0;i<Math.max(0,...rankingRows.map(rows=>rows.length));i++)equalHeight(rankingRows.map(rows=>rows[i]));
    return sections.every(section=>{
      const inner=section.firstElementChild;
      return inner.scrollHeight*scale<=section.clientHeight-20&&inner.scrollWidth*scale<=section.clientWidth-19;
    });
  };
  // One shared scale keeps all names and statistics at the same visible font size.
  let scale=1;
  if(!layout(scale)){
    let low=.05,high=1;
    for(let i=0;i<12;i++){const mid=(low+high)/2;if(layout(mid))low=mid;else high=mid;}
    scale=low;layout(scale);
  }
  // Reserve space for both ranking rows; never stretch TOP 20 over the summary tables.
  const statistics=root.querySelector('.poster-statistics'),rankings=root.querySelector('.poster-rankings');
  if(statistics&&rankings){
    const columns=[...rankings.children].map(column=>[...column.querySelectorAll('tbody tr')]);
    const count=Math.max(0,...columns.map(rows=>rows.length));
    const spare=(statistics.clientHeight-20)/scale-statistics.firstElementChild.scrollHeight;
    const extra=count?Math.max(0,Math.min(4,(spare-4)/count)):0;
    columns.forEach(rows=>rows.forEach(row=>row.style.height=(row.getBoundingClientRect().height+extra)+'px'));
  }
  sections.forEach(section=>{
    section.firstElementChild.style.transform='scale('+scale+')';
    section.firstElementChild.style.transformOrigin='top left';
    section.dataset.contentScale=scale.toFixed(4);
  });
  root.classList.add('poster-enlarged-results');
  lanes.forEach(lane=>lane.firstElementChild.style.transform='none');
  root.querySelectorAll('.poster-league-team,.poster-league-team b,.poster-team-cards,.poster-match').forEach(n=>n.style.height='auto');
  equalHeight([...root.querySelectorAll('.poster-league-team b')]);
  equalHeight([...root.querySelectorAll('.poster-league-team')]);
  equalHeight(lanes.map(lane=>lane.querySelector('.poster-team-cards')));
  const enlargedGames=lanes.map(lane=>[...lane.querySelectorAll('.poster-match')]);
  for(let i=0;i<Math.max(0,...enlargedGames.map(rows=>rows.length));i++)equalHeight(enlargedGames.map(rows=>rows[i]));
  const laneHeight=Math.max(565,Math.ceil(Math.max(0,...lanes.map(lane=>lane.firstElementChild.scrollHeight))*scale)+20);
  lanes.forEach(lane=>{lane.style.height=laneHeight+'px';lane.firstElementChild.style.transform='scale('+scale+')';});
  if(results)results.style.height=(laneHeight+3)+'px';
  root.style.height=(2047+laneHeight-565)+'px';
  resizeDashboardPosterText(root);
}
async function createDashboardExportSnapshot(source){
  if(!source.getBoundingClientRect().width)throw new Error('종합기록 화면을 연 뒤 다시 저장해 주세요.');
  const frame=document.createElement('iframe');frame.title='종합기록 이미지 준비';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-100000px;top:0;width:428px;height:2047px;border:0;pointer-events:none';document.body.appendChild(frame);
  try{
    const doc=frame.contentDocument;doc.documentElement.lang='ko';
    const base=doc.createElement('base');base.href=document.baseURI;doc.head.appendChild(base);
    const style=doc.createElement('link');style.rel='stylesheet';style.href=new URL('assets/ggfc-export.css?v=f614bdabbb5ddf90',document.baseURI).href;
    const ready=settleExportResource(style,12000,()=>!!style.sheet);doc.head.appendChild(style);await ready;
    if(!style.sheet)throw new Error('출력 스타일을 불러오지 못했습니다.');
    const root=buildReferencePoster(doc,source);doc.body.appendChild(root);
    const fonts=await Promise.all([doc.fonts.load('700 28px GGFCTitle'),doc.fonts.load('400 10px GGFCBody'),doc.fonts.load('700 10px GGFCBody')]);
    if(fonts.some(list=>!list.length))throw new Error('출력 글꼴을 불러오지 못했습니다.');
    // Canvas text is measured in the calling document, so register export fonts there too.
    for(const [family,file,weight] of [['GGFCTitle','GmarketSansTTFBold.woff','700'],['GGFCBody','GGFCBody.woff','100 900']]){
      if(![...document.fonts].some(face=>face.family===family&&face.status==='loaded')){
        const face=new FontFace(family,'url("'+new URL('assets/fonts/'+file,document.baseURI).href+'")',{weight});
        document.fonts.add(await face.load());
      }
    }
    const unavailableImages=await embedDashboardImages(root);
    // Fit each section independently; every row remains in the single fixed-size poster.
    fitDashboardPoster(root);
    await containDashboardLogoImages(root);
    const height=root.offsetHeight;frame.style.height=height+'px';
    return {root,frame,width:428,height,viewportWidth:428,viewportHeight:height,unavailableImages,cleanup:()=>frame.remove()};
  }catch(err){frame.remove();throw err;}
}
async function renderDashboardPng(renderer,snapshot){
  let lastError;
  for(const scale of [6,4]){
    let canvas;
    try{
      const width=snapshot.width*scale,height=snapshot.height*scale;
      canvas=await renderer(snapshot.root,{scale,backgroundColor:'#f3f5f8',useCORS:true,allowTaint:false,logging:false,imageTimeout:8000,removeContainer:true,scrollX:0,scrollY:0,windowWidth:snapshot.viewportWidth,windowHeight:snapshot.viewportHeight,width:snapshot.width,height:snapshot.height,onclone:async doc=>{
        await Promise.all([doc.fonts.load('700 28px GGFCTitle'),...[400,700,800,900].map(weight=>doc.fonts.load(weight+' 10px GGFCBody'))]);
        await doc.fonts.ready;fitDashboardPoster(doc.getElementById('ggfc-reference-poster'));
      }});
      if(!canvas||canvas.width!==width||canvas.height!==height)throw new Error('고해상도 출력 크기를 확인할 수 없습니다.');
      const ctx=canvas.getContext('2d');
      if(!ctx||!ctx.getImageData(width-1,height-1,1,1).data[3])throw new Error('출력 이미지가 비어 있습니다.');
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?.size?resolve(b):reject(new Error('PNG 변환에 실패했습니다.')),'image/png'));
      return {blob,width,height,compatibility:scale!==6};
    }catch(err){lastError=err;}
    finally{if(canvas){canvas.width=0;canvas.height=0;}}
  }
  throw lastError;
}
let dashboardExportBusy=false;
async function exportDashboardAsPng(button){
  if(!admin){toast('이미지 저장은 관리자 모드에서만 사용할 수 있습니다.');return;}
  if(dashboardExportBusy) return;
  const source=document.getElementById('v-dash');
  if(!source){toast('종합기록 화면을 찾을 수 없습니다.');return;}
  const label=button.textContent;
  const brand=exportSafeName(displaySettings().brandTitle||'GGFC');
  const stamp=exportSafeName(normDate(dashDate||'')||ymd(new Date()));
  const mobile=document.documentElement.classList.contains('ggfc-mobile')||window.matchMedia('(max-width: 820px)').matches;
  dashboardExportBusy=true;button.disabled=true;button.textContent='이미지 준비 중…';button.setAttribute('aria-busy','true');
  let snapshot;
  try{
    // Compose a fixed-size poster without changing the live query or stored records.
    snapshot=await createDashboardExportSnapshot(source);
    const renderer=await loadDashboardRenderer();
    button.textContent='이미지 만드는 중…';
    const result=await renderDashboardPng(renderer,snapshot);
    downloadBlob(brand+'_종합기록_'+stamp+'.png',result.blob);
    toast('종합기록 PNG 한 장을 저장했습니다. ('+result.width+' × '+result.height+'px)'+(result.compatibility?' · 기기 호환 해상도로 저장':'')+(snapshot.unavailableImages?' · 불러오지 못한 이미지는 대체 표시했습니다.':''));
  }catch(err){console.error(err);toast('이미지 저장 실패: '+err.message);}
  finally{
    if(snapshot) snapshot.cleanup();
    button.disabled=false;button.textContent=label;button.removeAttribute('aria-busy');dashboardExportBusy=false;
  }
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-export-dashboard]');
  if(!button) return;
  e.preventDefault();e.stopPropagation();
  exportDashboardAsPng(button);
},true);


/* ---------- administrator display-name settings ---------- */
const displayNameSave=$("#displayNameSave");
if(displayNameSave) displayNameSave.onclick=()=>{
  if(!admin){ toast("관리자 로그인 후 수정할 수 있습니다."); return; }
  const venue=String($("#posterVenueInput").value||"").trim();
  const brand=String($("#brandTitleInput").value||"").trim();
  const leagueA=String($("#leagueANameInput").value||"").trim();
  const leagueB=String($("#leagueBNameInput").value||"").trim();
  if(!brand || !leagueA || !leagueB){ toast("표시명 3개를 모두 입력해 주세요."); return; }
  DB.settings.posterVenue=venue;
  ensureLogoSettings();
  DB.settings.display={brandTitle:brand,leagueA,leagueB};
  save(); renderAll(); toast("화면 표시명을 저장했습니다.");
};
const displayNameReset=$("#displayNameReset");
if(displayNameReset) displayNameReset.onclick=()=>{
  if(!admin){ toast("관리자 로그인 후 수정할 수 있습니다."); return; }
  ensureLogoSettings();
  DB.settings.posterVenue='갈매풋살장';
  DB.settings.display={brandTitle:"GGFC",leagueA:"슈퍼리그",leagueB:"챌린지리그"};
  save(); renderAll(); toast("기본 표시명으로 복원했습니다.");
};

document.getElementById('careerFrameSettingsFields').addEventListener('click',e=>{
  const button=e.target.closest('[data-frame-preview]');if(!button||!admin)return;
  document.getElementById('cardDesignTier').value=button.dataset.framePreview;renderPlayerCardDesignSettings(true);
  document.getElementById('cardDesignSettings').scrollIntoView({behavior:'smooth',block:'center'});
});
document.querySelectorAll('[data-panel-toggle]').forEach(panel=>{
  const key='ggfc.panel.'+panel.dataset.panelToggle;
  try{panel.open=localStorage.getItem(key)==='open';}catch{}
  panel.addEventListener('toggle',()=>{
    try{localStorage.setItem(key,panel.open?'open':'closed');}catch{}
    if(panel.open&&panel.dataset.panelToggle==='ability-history')drawPlayerCardHistory();
    if(panel.open&&panel.dataset.panelToggle==='soccerbee-history')drawPlayerSoccerBeeHistory();
  });
});
document.getElementById('careerFrameSettingsPreview').onclick=previewCareerFrameSettings;
document.getElementById('careerFramePreviewDate').oninput=invalidateCareerPreview;
document.getElementById('careerFrameSettingsSave').onclick=saveCareerFrameSettings;
document.getElementById('careerFrameSettingsFields').addEventListener('input',e=>{
  if(e.target.dataset.frameDesign){document.getElementById('cardDesignTier').value=e.target.dataset.frameDesign;renderPlayerCardDesignSettings(true);}
  careerFrameSettingsDirty=true;invalidateCareerPreview();GGFC.refreshUI();document.getElementById('careerFrameSettingsStatus').textContent='변경한 기준은 아직 저장되지 않았습니다.';
});
document.getElementById('careerFrameSettingsDefault').onclick=()=>{
  if(!admin)return;renderCareerFrameSettings(CAREER_FRAME_TIERS,true);careerFrameSettingsDirty=true;renderPlayerCardDesignSettings(true);GGFC.refreshUI();
  document.getElementById('careerFrameSettingsStatus').textContent='기본값을 입력했습니다. 적용하려면 기준 저장을 눌러 주세요.';
};
document.getElementById('careerFrameSettingsCancel').onclick=()=>{
  if(!admin)return;careerFrameSettingsDirty=false;cardDesignSettingsDirty=false;renderCareerFrameSettings(careerFrameTiers(),true);renderPlayerCardDesignSettings(true);GGFC.refreshUI();
};

function renderAnalysisStartSettings(){
  if(analysisStartSettingsDirty&&admin)return;
  if(!admin)analysisStartSettingsDirty=false;
  const select=document.getElementById('analysisStartPlayer');if(!select)return;
  const current=DB.settings?.analysisStartPlayer||'';
  const names=[...new Set([...(DB.roster||[]).map(r=>r.player),...(verifiedRecords().attendance||[]).map(r=>r.player),current].filter(n=>n&&!isOwnGoalPlayer(n)))].sort(compareNamesKo);
  select.innerHTML='<option value="">자동 선택 (이름순)</option>'+names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');select.value=current;select.disabled=!admin;
  document.getElementById('analysisStartSave').disabled=!admin;
}
document.getElementById('analysisStartSave').onclick=()=>{
  const status=document.getElementById('analysisStartStatus');
  if(!admin||!GGFC.canEdit()){status.textContent='관리자 인증과 서버 연결을 확인해 주세요.';return;}
  DB.settings=DB.settings||{};const previous=DB.settings.analysisStartPlayer,value=document.getElementById('analysisStartPlayer').value;
  DB.settings.analysisStartPlayer=value;
  try{const result=save();if(!result?.cloudPending)throw result?.error||new Error('공유 저장을 시작하지 못했습니다.');}
  catch(error){if(previous===undefined)delete DB.settings.analysisStartPlayer;else DB.settings.analysisStartPlayer=previous;status.textContent='저장 실패: '+error.message;return;}
  analysisStartSettingsDirty=false;chemSel='';chemOther='';status.textContent='첫 선수 설정을 적용했습니다. 상단의 공유 저장 완료를 확인해 주세요.';
};

document.getElementById('analysisStartPlayer').onchange=()=>{
  analysisStartSettingsDirty=document.getElementById('analysisStartPlayer').value!==(DB.settings?.analysisStartPlayer||'');
  document.getElementById('analysisStartStatus').textContent=analysisStartSettingsDirty?'아직 저장되지 않은 설정입니다.':'';GGFC.refreshUI();
};
document.getElementById('analysisStartCancel').onclick=()=>{if(!admin)return;analysisStartSettingsDirty=false;renderAnalysisStartSettings();document.getElementById('analysisStartStatus').textContent='저장된 설정으로 되돌렸습니다.';GGFC.refreshUI();};

function initRecordTableScrolling(){
  const entries=[];let frame=0;
  const update=()=>{
    frame=0;if(document.body.classList.contains('swipe-active'))return;
    const states=entries.map(({box})=>{
      const width=box.clientWidth;
      if(!width)return {wide:false};
      const total=box.scrollWidth,left=box.scrollLeft;
      return {wide:total>width+2,left:left<2,right:left+width>=total-2};
    });
    entries.forEach(({bar,buttons},i)=>{
      const state=states[i];if(bar.hidden===state.wide)bar.hidden=!state.wide;
      if(!state.wide)return;
      if(buttons[0].disabled!==state.left)buttons[0].disabled=state.left;
      if(buttons[1].disabled!==state.right)buttons[1].disabled=state.right;
    });
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  recordTableScrollRefresh=schedule;
  const ids=['chemMate','chemCoach','monthlyStatTable','playerTable','dashTeamPointRank','dashPlayerPointRank','dashTeamFoulRank'];
  ids.forEach(id=>{
    const box=document.getElementById(id);if(!box||box.dataset.scrollReady)return;box.dataset.scrollReady='1';
    const bar=document.createElement('div');bar.className='record-scroll-controls';bar.dataset.exportIgnore='';
    bar.innerHTML='<span>좌우로 이동하여 전체 항목 보기</span><button type="button" class="btn sm" aria-label="표 왼쪽으로 이동">←</button><button type="button" class="btn sm" aria-label="표 오른쪽으로 이동">→</button>';box.before(bar);
    const buttons=bar.querySelectorAll('button');
    entries.push({box,bar,buttons});
    buttons.forEach((b,i)=>b.onclick=()=>{box.scrollBy({left:(i?1:-1)*Math.max(180,box.clientWidth*.7),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
    box.addEventListener('scroll',schedule,{passive:true});new ResizeObserver(schedule).observe(box);new MutationObserver(schedule).observe(box,{childList:true,subtree:true});schedule();
  });
}

/* ---------- boot ---------- */
// setAdmin already renders the loaded database once.
load();
activeView=initialMenuView();
setAdmin(false);
initMemberUI();initMemberPreviewUI();initRecordTableScrolling();GGFC.start();

/* Release 3.25.61: bounded participation growth and evidence-based match FORM. */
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
// The displayed GR assessment uses official appearances and the same verified
// counters as the legacy engine. This role index is discarded with the source cache.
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
function abilityPolicyHtml(c){
 const p=c.growthPolicy;
 return '<div class="callout"><span>ℹ️</span><span><b>현재 기록지 기준 · 성장 + 최근 경기력</b><br>SHO/PAS '+c.initialSkills.fallbackSho+'/'+c.initialSkills.fallbackPas+' 시작 · 출석 가산 연간 축당 '+p.attendanceAxisCap+'점 한도 · 최근 실제 출전 '+c.form.window+'경기 FORM ±'+p.formLimit+' OVR · 최소 '+p.minimumMatches+'경기 · 개인파울은 페어플레이 통계만 반영합니다.</span></div>';
}

function abilityPolicyGuideHtml(c){
 const p=c.growthPolicy,table=(heads,rows)=>'<div class="tablewrap">'+tbl(heads.map(t=>({t})),rows)+'</div>';
 const steps=rows=>(rows||[]).map(x=>x.min+'회 이상: '+x.value).join(' · ');
 const dribble=abilityDribbleGrowthForDate(c,c.dribbleGrowth?.effectiveFrom);
 return abilityPolicyHtml(c)+
 '<h3>기록지 기반 BASE 성장</h3><p>'+c.initialSkills.careerStartYear+'년부터 실제 기록을 시간순으로 다시 계산합니다. 시즌마다 초기화하지 않습니다. SHO '+c.initialSkills.fallbackSho+' / PAS '+c.initialSkills.fallbackPas+'로 시작하고 SoccerBee 초기값과 유효 재측정을 반영합니다.</p>'+
 table(['항목','현재 적용 요율'],[['득점 → SHO','1골당 '+c.goalPerGoal],['도움 → PAS',steps(c.assistSteps)],['선방 → DEF',steps(c.saveSteps)],['유효슛 → SHO',c.teamRecords.sot.rate+' / 일자 기본 상한 '+c.teamRecords.sot.cap],['키패스 → PAS',c.teamRecords.keyPass.rate+' / 일자 기본 상한 '+c.teamRecords.keyPass.cap],['수비성공 → DEF',c.teamRecords.defSuccess.rate+' / 일자 기본 상한 '+c.teamRecords.defSuccess.cap],['MOM','PAC 제외 각 축 '+c.mom.firstSeasonBonus.sho+' · 성장 완화 적용']])+
 '<p>경기 기록 성장 = 해당 축 기록 가산 × 승점 배율 × 현재 능력 성장률 × FORM 성장 배율. 출석은 별도로 실제 명단 출석일당 한 번 반영하고, 각 능력치의 연간 출석 기여는 '+p.attendanceAxisCap+'점을 넘지 않습니다. 공식 출석이 없는 활동 기록에 출석 보너스를 주지 않습니다. 기록 가산은 초기에도 반영하지만 '+p.minimumMatches+'경기 전 평가는 잠정입니다.</p>'+
 (c.soccerbee.policy2026?'<p>2026년 1월 1일부터 드리블 성공 1회당 0.06점에 DRI 성장률을 적용합니다. 경기일 최대 0.24점, 연간 최대 3.00점을 BASE DRI에 더합니다.</p>':
 '<p>드리블 성공의 기본 요율은 1회당 '+DRIBBLE_GROWTH.perSuccess+'점에 DRI 성장률을 적용하며, 경기일 최대 '+DRIBBLE_GROWTH.dayCap+'점, 연간 최대 '+DRIBBLE_GROWTH.yearCap.toFixed(2)+'점을 BASE DRI에 더합니다.</p>'+
 (dribble===DRIBBLE_GROWTH?'':'<p>'+esc(dribble.effectiveFrom)+' 이후 경기에는 드리블 성공당 '+dribble.perSuccess+'점, 경기일 최대 '+dribble.dayCap+'점, 연간 최대 '+dribble.yearCap.toFixed(2)+'점이 적용됩니다.</p>'))+
 '<p>드리블 성공 가산은 성공 횟수와 현재 DRI 성장률로 계산합니다.</p>'+
 table(['축','출석 1일 기본 가산','연간 출석 기여 한도'],['pac','sho','pas','dri','def','phy'].map(k=>[k.toUpperCase(),c.attendance[k],c.attendance[k]>0?p.attendanceAxisCap:0]))+
 '<h3>최근 실제 출전 '+c.form.window+'경기 FORM</h3><p>경기일 5회가 아니라 실제 경기ID '+c.form.window+'개를 사용합니다. 최소 '+p.minimumMatches+'경기 이후 최근 '+c.form.window+'경기와 그 직전 최대 '+p.baselineGames+'경기(최소 '+p.minimumBaseline+'경기)를 비교합니다. 최근 가중치는 35/25/20/12/8%입니다. 과거 경기당 평균 '+p.smoothingMatches+'경기 분량을 섞어 적은 표본의 우연을 완화합니다.</p>'+
 '<p>SHO 흐름은 득점 40%·유효슛 60%, PAS 흐름은 도움 40%·키패스 60%, 필드 DEF 흐름은 수비성공으로 봅니다. 역할 비중은 PV 55/30/15, AL 35/35/30, FS 15/25/60%입니다. 골키퍼는 선방률 70%·15분당 실점 30%이며 선방·실점·시간과 두 기간 합계 '+p.minimumKeeperShots+'회 이상 상대 유효슛을 확인합니다.</p>'+
 '<p>등록 포지션이 GR이면 공식 출석 경기에서 키퍼와 필드를 구분합니다. 키퍼 기록 공란은 필드로 보고 입력 오류는 확인 대상으로 둡니다. 역할별 FORM을 따로 계산하고, 최근 전체 출전 중 평가 가능한 역할이 60% 이상이면 그 경기 수 비율로 합산합니다. 혼합 FORM은 화면과 CURRENT OVR에 반영합니다.</p>'+
 '<p>각 항목은 두 기간 모두 '+Math.round(p.coverage*100)+'% 이상 기록되어야 하며 역할별 비중 '+Math.round(p.roleCoverage*100)+'% 이상이 확인돼야 합니다. 표시 FORM은 출전 명단에 있는 선수의 미기록 유효슛·키패스·수비성공·선방에 기본 0회를 사용합니다. 득점·도움·골키퍼 실점과 시간은 원래의 기록 요건을 적용하며, 양 기간 모두 0인 지표는 하락으로 보지 않습니다.</p>'+
 '<p>평소 대비 성과 변화 '+Math.round(p.fullFormChange*100)+'%에서 FORM 최대 ±'+p.formLimit+' OVR에 도달하는 선형 보정입니다. 드문 득점·도움의 기준 분모는 최소 경기당 0.25회, 유효슛·키패스는 0.5회, 수비성공은 1회로 두어 1건 차이의 비율 폭증을 줄입니다. 최근 MOM은 1회 '+p.formMom+' OVR, 최대 +1 OVR를 더하되 총 FORM 범위는 넘지 않습니다. 자료 부족은 FORM 0·평가 보류입니다.</p>'+
 '<h3>장기 하락과 페어플레이</h3><p>FORM이 '+p.sustainedTrigger+' 이하인 상태가 '+p.sustainedDays+'개 실제 출전 경기일 지속되면, '+p.sustainedInterval+'개 출전 경기일 간격으로 확인된 하락 축만 '+p.sustainedAxisDrop+'점씩 BASE 조정합니다. 연간 포지션 가중 OVR 차감은 '+p.sustainedSeasonCap+'점 이내입니다. 기존 LONG FORM·SLUMP 차감과 중복 적용하지 않습니다. 결석·개인파울로 BASE나 FORM을 깎지 않습니다. 파울 횟수는 페어플레이 기록으로만 표시합니다.</p>'+
 '<p>최종 CURRENT OVR = 포지션 가중 BASE 원점수 + FORM, '+c.scoreMin+'~'+c.scoreMax+' 범위. 순위는 CURRENT 원점수 내림차순이며 BASE와 FORM을 함께 표시합니다. 점수는 실력·참여·최근 상태가 함께 반영된 운영 점수입니다.</p>';
}
function abilityPolicySoccerbeeHtml(c){
 const sb=c.soccerbee,table=(heads,rows)=>'<div class="tablewrap">'+tbl(heads.map(t=>({t})),rows)+'</div>';
 if(sb.activeModel==='v2'){
  const names={highAccelPerMin:'분당 고강도 가속',decelPerMin:'분당 감속',highDecelPerMin:'분당 고강도 감속'};
  return '<h3>SoccerBee V2 · 유효 측정 유지</h3><p>유효 지표가 2개 이상이고 가중치 합이 70% 이상인 축을 평가합니다. 최근 측정이 기준을 충족하지 않으면 마지막 유효값을 유지합니다. 유효 이력이 없는 축은 기존 미측정 초기값을 적용합니다.</p><p>'+
   (sb.policy2026?'2026년 1월 1일부터 측정 지수를 PAC·PHY 68~87점, DRI·DEF 68~78점으로 환산합니다. 78점은 DRI·DEF 측정 상한으로, 경기 성장에는 최종 능력치 상한을 적용합니다.':'측정 지수 0~100점을 68~87점으로 환산합니다.')+
   ' 재측정 변화에는 기존 배율 '+sb.retestMultiplier+'를 적용합니다. 에너지점수는 참고 기록으로 표시합니다.</p>'+
   table(['축','측정 지표와 비중'],Object.entries(sb.livePlan.weights).map(([axis,weights])=>[axis.toUpperCase(),
    Object.entries(weights).map(([metric,weight])=>esc(names[metric]||abilityMetricLabel(metric))+' '+Number((weight*100).toFixed(2))+'%').join(' · ')]));
 }
 return '<h3>SoccerBee · 유효 측정 유지</h3><p>연 2~3회 측정해도 새 측정 전까지 마지막 유효 기준을 유지합니다. 미측정 축은 '+Object.entries(c.unassessed).map(([k,v])=>k.toUpperCase()+' '+v+'P').join(' · ')+'입니다. 첫 유효 측정은 해당 축의 초기값만 교체하고 경기 성장분은 유지합니다. 재측정 변화 = (새 평가 − 직전 유효 평가) × '+sb.retestMultiplier+'.</p><p>고정 기준표로 0~100 지수를 계산한 뒤 '+sb.abilityMin+'~'+sb.abilityMax+'로 환산합니다. 측정하지 않았다는 이유로 감점하지 않습니다. 업로드 파일에 없는 측정은 기존 업로드 정책대로 제거되므로 유지할 이력을 함께 포함하세요.</p><p>에너지점수는 참고 기록이며 능력치 평가에서 제외됩니다.</p>'+
 table(['축','측정 지표와 비중'],Object.entries(sb.weights).map(([k,w])=>[k.toUpperCase(),abilityWeightText(w)]))+
 '<details><summary>SoccerBee 원본 기준표</summary>'+table(['지표',...sb.scorePoints.map(x=>x+'점')],Object.entries(sb.criteria).filter(([k])=>k!=='energy').map(([k,v])=>[abilityMetricLabel(k),...v]))+'</details>';
}

function abilityFormDateLabel(record){
 const date=record.form?.asOf;
 return date&&date<record.cutoffDate?' · '+date+' 기준':'';
}
function abilityFormValue(f){return !f?.ready?'평가 보류':(f.modifier>0?'+':'')+Number(num(f.modifier).toFixed(2))+' OVR'+(f.mixed?.partial?' · 부분 평가':'');}

/* Local presentation preview. Authentication and published menu settings stay intact. */
function syncMemberPreviewUI(){
 const button=document.getElementById('memberPreviewToggle'),bar=document.getElementById('memberPreviewBar'),exit=document.getElementById('memberPreviewExit');
 if(!button||!bar)return;
 const member=MEMBER_MENUS.some(m=>m.id===canonicalMenu(activeView)),authenticated=GGFC.authorized;
 button.hidden=!(authenticated&&(admin||memberPreviewActive));
 button.parentElement.hidden=button.hidden;
 button.disabled=!memberPreviewActive&&!member;
 button.textContent=memberPreviewActive?'관리자 보기':member?'열람 미리보기':'관리자 전용 메뉴';
 button.title=memberPreviewActive?'관리자 화면으로 돌아가기':member?'현재 메뉴를 일반 열람 화면으로 확인':'일반 열람모드에는 표시되지 않는 메뉴입니다';
 button.setAttribute('aria-pressed',String(memberPreviewActive));
 bar.hidden=!memberPreviewActive;document.body.classList.toggle('member-preview',memberPreviewActive);
 if(memberPreviewActive)document.getElementById('memberPreviewStatus').textContent='열람 미리보기 · '+menuLabel(activeView)+(memberMenuOpen(activeView)?'':' · 현재 비공개 메뉴');
 const badge=document.getElementById('lockBadge');if(memberPreviewActive&&badge)badge.textContent='열람 미리보기';
 if(exit)exit.disabled=!authenticated;
}
function startMemberPreview(view=activeView){
 const target=canonicalMenu(view);
 if(!admin||!GGFC.authorized||!MEMBER_MENUS.some(m=>m.id===target))return false;
 if(GGFC.editing||GGFC.pending){toast('저장 중이거나 수정 중인 내용을 마친 뒤 미리보기를 열어 주세요.');return false;}
 if(typeof closePlayerCard==='function')closePlayerCard();
 closeMemberSidebar(false);memberPreviewTarget=target;memberPreviewActive=true;window.GGFC_MEMBER_PREVIEW=true;
 activeView=target;history.replaceState(null,'','#'+target);setAdmin(true);syncMemberPreviewUI();
 document.getElementById(document.body.classList.contains('sidebar-open')?'sidebarDismiss':'memberPreviewExit').focus({preventScroll:true});return true;
}
function endMemberPreview(){
 if(!memberPreviewActive)return;
 closeMemberSidebar(false);memberPreviewActive=false;memberPreviewTarget='';window.GGFC_MEMBER_PREVIEW=false;
 memberPreviewRestoring=true;
 try{setAdmin(true);}finally{memberPreviewRestoring=false;}
 syncMemberPreviewUI();document.getElementById(document.body.classList.contains('sidebar-open')?'sidebarPin':'memberPreviewToggle').focus({preventScroll:true});
}
function initMemberPreviewUI(){
 document.getElementById('memberPreviewToggle').onclick=()=>memberPreviewActive?endMemberPreview():startMemberPreview();
 document.getElementById('memberPreviewExit').onclick=endMemberPreview;
 syncMemberPreviewUI();
}
