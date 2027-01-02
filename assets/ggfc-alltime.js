/* Historical snapshots: independent of active roster, league filters and career ratings. */
const AT_METRICS=[{key:'goals',label:'통합 득점',unit:'골'},{key:'games',label:'통합 경기수',unit:'경기'},{key:'titles',label:'통합 우승',unit:'회'},{key:'league',label:'리그 우승',unit:'회'},{key:'fa',label:'FA컵 우승',unit:'회'},{key:'champs',label:'챔스 우승',unit:'회'}];
const AT_DEFAULT_SCOPE='historicTeamTitles';
const atState={metric:'goals',search:'',scope:AT_DEFAULT_SCOPE};
const atSeasonState={year:'',search:'',open:false};
const AT_DRAFT_HEAD='선수명,등번호,영문이름,생년,포지션,OVR,PAC,SHO,PAS,DRI,DEF,PHY,주요내용,연혁,우승경력,작년기록,카드등급';
function atHeader(v){return String(v||'').normalize('NFKC').replace(/\s/g,'');}
const AT_AWARD_SHEETS={
 winningManagers:{name:'18~25 우승감독',label:'우승감독',subtitle:'대회별 우승 횟수',columns:{
  name:['감독','감독명'],league:['정규리그','리그우승'],fa:['FA컵','FA컵우승'],champs:['챔스','챔스우승']
 }},
 gallondor:{name:'갈롱도르',label:'갈롱도르',subtitle:'연도별 수상 기록',columns:{
  year:['년도','연도'],name:['이름','수상자','선수','선수명']
 }},
 bestManagers:{name:'감독상',label:'베스트 감독',subtitle:'연도별 감독상',optional:['team'],columns:{
  year:['년도','연도'],director:['감독','감독명'],team:['팀명','팀','소속팀']
 }},
 historicTeamTitles:{name:'18~25 팀 우승기록',label:'팀 우승기록',subtitle:'팀별·대회별 우승',optional:['director'],columns:{
  title:['우승명','대회'],year:['년도','연도'],segment:['구간'],half:['상하반기','반기'],team:['우승팀','팀'],director:['우승감독','감독','감독명']
 }}
};
function allTimeAwardSheetKind(name){
 const normalized=atHeader(name).replace(/[〜～]/g,'~');
 return Object.keys(AT_AWARD_SHEETS).find(kind=>atHeader(AT_AWARD_SHEETS[kind].name)===normalized)||'';
}
function validateAllTimeAwardHeaders(kind,headers){
 const sheet=AT_AWARD_SHEETS[kind],keys=new Set(headers.map(v=>atHeader(v).toUpperCase()));
 const missing=Object.entries(sheet.columns).filter(([field,aliases])=>!sheet.optional?.includes(field)&&!aliases.some(v=>keys.has(atHeader(v).toUpperCase())));
 if(missing.length)throw Error(sheet.name+' 시트의 필수 열을 확인하세요. '+missing.map(([,aliases])=>aliases[0]).join(', '));
}
function allTimeAwardYear(value,error){
 const match=String(value).match(/^((?:19|20|21)\d{2})\s*년?$/);
 if(!match)throw Error(error+'년도를 네 자리로 입력하세요.');
 return Number(match[1]);
}
function applyAllTimeAwardRows(kind,objects){
 const sheet=AT_AWARD_SHEETS[kind];
 if(objects.length)validateAllTimeAwardHeaders(kind,Object.keys(objects[0]));
 const rows=objects.map((source,index)=>{
  const values=new Map(Object.entries(source).map(([header,value])=>[atHeader(header).toUpperCase(),String(value??'').trim()]));
  const row=Object.fromEntries(Object.entries(sheet.columns).map(([field,aliases])=>[
   field,aliases.map(header=>values.get(atHeader(header).toUpperCase())).find(Boolean)||''
  ]));
  const error=sheet.name+' '+(index+1)+'번째 기록 · ';
  if(kind==='winningManagers'){
   if(!row.name)throw Error(error+'감독 이름을 입력하세요.');
   for(const field of ['league','fa','champs'])row[field]=atCount(row[field],error+sheet.columns[field][0],0);
  }else{
   row.year=allTimeAwardYear(row.year,error);
   if(kind==='bestManagers'){
    const half=normHalf(values.get('상하반기')||values.get('반기'));
    if(half)row.half=half;
   }
   if(kind==='gallondor'&&!row.name)throw Error(error+'수상자 이름이나 비고를 입력하세요.');
   if(kind==='historicTeamTitles'&&(!row.title||!row.team))throw Error(error+'우승명과 우승팀을 입력하세요.');
  }
  return row;
 });
 DB.settings.historicalAwards={...DB.settings.historicalAwards,[kind]:{rows,source:sheet.name}};
 return rows.length;
}
function allTimeAwardRows(kind){
 const rows=DB.settings?.historicalAwards?.[kind]?.rows;
 return Array.isArray(rows)?rows:[];
}
function exportAllTimeAwardSheets(){
 return Object.entries(AT_AWARD_SHEETS).filter(([kind])=>DB.settings?.historicalAwards?.[kind]).map(([kind,sheet])=>({
  name:sheet.name,head:Object.values(sheet.columns).map(aliases=>aliases[0]).join(','),
  rows:allTimeAwardRows(kind).filter(row=>kind!=='bestManagers'||!normHalf(row.half))
   .map(row=>Object.keys(sheet.columns).map(field=>row[field]??''))
 }));
}
function validateAllTimeHeaders(headers){
 const set=new Set(headers.map(atHeader));
 const outside=[...set].filter(h=>/^((?:19|20)\d{2})(경기수|득점)$/.test(h)&&(+h.slice(0,4)<2019||+h.slice(0,4)>2025));
 if(outside.length)throw Error('역대기록은 2019~2025년 보관 자료입니다. '+outside.join(', ')+' 열은 제외하고 2026년 이후 기록은 경기기록 시트에 입력하세요.');
 const missing=['통합경기수','통합득점','리그우승','FA컵우승','챔스우승'].filter(k=>!set.has(k));
 if(!['선수','선수명','이름'].some(k=>set.has(k)))missing.unshift('선수');
 if(missing.length)throw Error('역대기록 필수 열 확인: '+missing.join(', '));
}
function atCount(value,label,blank=null){
 const raw=String(value??'').trim();if(!raw||raw==='-')return blank;
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw))throw Error('역대기록 '+label+': 0 이상의 정수를 입력하세요 ('+raw+'). 엑셀 수식 오류도 확인하세요.');
 const n=Number(raw.replace(/,/g,''));if(!Number.isSafeInteger(n))throw Error('역대기록 '+label+': 수치가 너무 큽니다.');return n;
}
function atSavedJoin(value){
 const joined=String(value??'').trim();
 return /^(?:[-—–]|0|미입력|미기재|미등록)$/.test(joined)?'':joined;
}
function applyAllTimeRows(objs){
 if(objs.length)validateAllTimeHeaders(Object.keys(objs[0]));
 const rows=[],seen=new Set(),years=new Set(),warnings=[];
 for(const o of objs){
  const player=String(pick(o,'선수','선수명','이름')).normalize('NFKC').trim(),key=normalizePlayerMatchKey(player);
  if(!player||isOwnGoalPlayer(player)||/^(전체경기수|총경기수|전체|총계|합계|소계)$/.test(atHeader(player)))continue;
  if(seen.has(key))throw Error('역대기록 선수 이름 중복: '+player+'. 동명이인은 구분된 이름을 사용하세요.');seen.add(key);
  const annual=[];
  for(const [header,value] of Object.entries(o)){const m=atHeader(header).match(/^((?:19|20)\d{2})(경기수|득점)$/);if(m){years.add(m[1]);annual.push({year:m[1],key:m[2]==='경기수'?'games':'goals',value:atCount(value,player+' '+header)});}}
  const total=(header,key)=>{const v=atCount(pick(o,header),player+' '+header),valid=annual.filter(r=>r.key===key&&r.value!==null),sum=valid.reduce((s,r)=>s+r.value,0);if(v!==null){if(valid.length&&sum!==v)warnings.push(player+' · '+header+': 입력 '+v+' / 연도별 합계 '+sum+' (입력값 적용)');return v;}return valid.length?sum:null;};
  const league=atCount(pick(o,'리그우승'),player+' 리그 우승',0),fa=atCount(pick(o,'FA컵우승'),player+' FA컵 우승',0),champs=atCount(pick(o,'챔스우승'),player+' 챔스 우승',0);
  const joined=['입단','입단일','입단일자','입단연도','입단년도'].map(header=>atSavedJoin(pick(o,header))).find(Boolean)||'';
  rows.push({player,joined,games:total('통합경기수','games'),goals:total('통합득점','goals'),league,fa,champs,titles:league+fa+champs,career:String(pick(o,'통합우승경력')||''),photo:readPlayerPhotoCell(o),photoCutout:readPlayerPhotoCell(o,true)});
 }
 DB.settings=DB.settings||{};
 DB.settings.allTimeRecords={rows,warnings,sourceRows:objs,headers:objs.length?Object.keys(objs[0]):[],years:[...years].sort(),updatedAt:new Date().toISOString()};
 return rows.length;
}
function allTimeRows(){const rows=DB.settings?.allTimeRecords?.rows;return Array.isArray(rows)?rows:[];}
function exportAllTimeSheet(){
 const data=DB.settings?.allTimeRecords||{},headers=data.headers?.length?data.headers:['No.','선수','입단','통합 경기수','통합 득점','리그 우승','FA컵 우승','챔스 우승','통합 우승 경력','사진(URL)','사진(URL) 배경삭제'];
 return {name:'역대기록',head:headers.join(','),rows:(data.sourceRows||[]).map(r=>headers.map(h=>r[h]??''))};
}
function atRanked(){
 const key=atState.metric;let previous=null,rank=0;
 const rows=atDisplayRows(),firstYears=rows.some(row=>!atSavedJoin(row.joined))?atFirstAppearanceYears():new Map();
 return rows.slice().sort((a,b)=>(b[key]??-1)-(a[key]??-1)||compareNamesKo(a.player,b.player)).map((r,i)=>{const value=r[key];if(value!==null&&value!==undefined){if(value!==previous)rank=i+1;previous=value;}return {...r,joined:atSavedJoin(r.joined)||firstYears.get(normalizePlayerMatchKey(r.player)),rank:value==null?null:rank};});
}
function atFirstAppearanceYears(records=verifiedRecords()){
 const yearsByMatch=new Map(records.matches.map(match=>[match.id,normDate(match.date).slice(0,4)]));
 const firstYears=new Map();
 for(const row of records.attendance){
  const key=normalizePlayerMatchKey(row.player),year=yearsByMatch.get(row.id);
  if(!key||!year||isOwnGoalPlayer(row.player))continue;
  if(!firstYears.has(key)||year<firstYears.get(key))firstYears.set(key,year);
 }
 return firstYears;
}
function atPhoto(p,fallbackPhoto=''){
 const candidates=(DB.roster||[]).filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(p.player)).sort((a,b)=>String(b.year||'').localeCompare(String(a.year||'')));
 const rosterPhoto=candidates.map(r=>normalizePlayerPhotoUrl(r.photo)).find(Boolean),rosterCutout=candidates.map(r=>normalizePlayerPhotoUrl(r.photoCutout)).find(Boolean);
 const uploaded=uploadedPlayerPhoto(p.player);
 const urls=(uploaded?[uploaded]:[p.photo,p.photoCutout,rosterPhoto,rosterCutout]).map(normalizePlayerPhotoUrl).filter(Boolean);
 const local=normalizePlayerPhotoUrl(fallbackPhoto),photo=urls[0]||local;
 const fallback=(local!==photo&&local)||urls.find(u=>u!==photo);
 return '<span class="at-avatar"><span aria-hidden="true">'+esc(p.player.slice(0,1))+'</span>'+(photo?'<img src="'+esc(photo)+'" '+(fallback?'data-at-fallback="'+esc(fallback)+'"':'')+' alt="'+esc(p.player)+' 사진" loading="lazy" referrerpolicy="no-referrer" onerror="atPhotoError(this)">':'')+'</span>';
}
function atPhotoError(img){const fallback=img.dataset.atFallback;delete img.dataset.atFallback;if(fallback){img.src=fallback;return;}img.hidden=true;}
function historicalPersonPhoto(player,fallbackPhoto=''){
 const key=normalizePlayerMatchKey(player),archive=allTimeRows().find(row=>normalizePlayerMatchKey(row.player)===key);
 return atPhoto({...archive,player},fallbackPhoto);
}
function gallondorRecordNote(name){
 return /^(코로나(?:19)?|미시상|미개최|취소|없음|[-—])$/.test(atHeader(name));
}
function bestManagerAwardNote(name){
 if(!name||/^(미정|\?+)$/.test(atHeader(name)))return '미정';
 return gallondorRecordNote(name)?name:'';
}
function bestManagerAwardsByYear(rows){
 const years=new Map();
 for(const row of rows){
  const year=Number(row.year), key=normalizePlayerMatchKey(row.director);
  if(!years.has(year))years.set(year,new Map());
  // Archived half-season winners do not establish the annual award.
  const annual=years.get(year);
  if(!normHalf(row.half)&&!annual.has(key))annual.set(key,row);
 }
 return [...years].sort(([a],[b])=>b-a).map(([year,entries])=>{
  const directors=[...entries.values()], awarded=directors.filter(row=>!bestManagerAwardNote(row.director));
  return {year,directors:awarded.length?awarded:directors.slice(0,1),awarded:awarded.length>0};
 });
}
const AT_AWARD_PORTRAITS=new Set(['신인철','이준일','김범준','김용호','남진전','신성민','이성진','강동훈','진기현','김호진']);
function allTimeAwardPerson(name,{useBundledPhoto=true}={}){
 const key=normalizePlayerMatchKey(name);
 const photo=useBundledPhoto&&AT_AWARD_PORTRAITS.has(key)?'assets/ggfc-award-photos/'+encodeURIComponent(key)+'.png':'';
 return '<span class="at-award-person">'+historicalPersonPhoto(name,photo)+'<span>'+esc(name)+'</span></span>';
}
function atValue(v){return v==null?'—':Number(v).toLocaleString('ko-KR');}
function allTimeWinningManagers(rows){
 const totals=new Map();
 for(const row of rows){
  const director=String(row.director||'').trim();
  const key=bestManagerAwardNote(director)?'':normalizePlayerMatchKey(director);
  const field=allTimeTitleCompetition(row.title)?.field||'other';
  if(!totals.has(key))totals.set(key,{name:key?director:'',league:0,fa:0,champs:0,other:0,total:0});
  const entry=totals.get(key);
  entry[field]++;
  entry.total++;
 }
 return [...totals.values()].sort((a,b)=>Number(!a.name)-Number(!b.name)||b.total-a.total||compareNamesKo(a.name,b.name));
}
function allTimeAwardTeamName(team){
 const settings=DB.settings||{},names=settings.teamNames||{},logos=settings.teamLogos||{};
 const key=teamRecordTeamKey(team),keys=[...new Set([...Object.keys(logos),...Object.keys(names)])];
 if(keys.includes(team))return team;
 return keys.find(name=>teamRecordTeamKey(name)===key||teamRecordTeamKey(names[name])===key)||team;
}
const AT_TEAM_TITLE_COMPETITIONS=[
 {field:'league',label:'정규리그',aliases:['정규리그','리그','LEAGUE']},
 {field:'champs',label:'챔스',aliases:['챔스','챔피언스리그','챔피언스컵','UCL']},
 {field:'fa',label:'FA컵',aliases:['FA컵','FACUP']}
];
function allTimeTitleCompetition(title){
 const key=atHeader(tournamentCompName(title)||title).toUpperCase();
 return AT_TEAM_TITLE_COMPETITIONS.find(({aliases})=>aliases.includes(key))||
  (isRegularComp(title)?AT_TEAM_TITLE_COMPETITIONS[0]:null);
}
function allTimeRecentChampionships(){
 // Archive sources account for titles through 2025.
 const today=recordToday(),titles=new Map();
 for(const row of window.GGFCManagers.championshipRows()){
  if(row.date<'2026-01-01'||row.date>today)continue;
  const team=allTimeAwardTeamName(row.team),competition=allTimeTitleCompetition(row.name);
  const title=competition?.label||row.name;
  const key=JSON.stringify([row.date,row.half,teamRecordTeamKey(team),atHeader(title).toUpperCase()]);
  if(!titles.has(key))titles.set(key,{title,year:Number(row.date.slice(0,4)),half:halfLabel(row.half),team,
   director:row.director,field:competition?.field,people:new Map()});
  const {people}=titles.get(key);
  for(const name of [row.director,row.coach,...(row.players||[])]){
   const person=normalizePlayerMatchKey(name);
   if(person&&!isOwnGoalPlayer(name)&&!people.has(person))people.set(person,name);
  }
 }
 return [...titles.values()];
}
function allTimeTeamTitleRecords(){
 const archive=allTimeAwardRows('historicTeamTitles').filter(row=>row.year<2026);
 const recent=allTimeRecentChampionships();
 const sources=[archive.length?AT_AWARD_SHEETS.historicTeamTitles.name:'',recent.length?'우승기록':''].filter(Boolean);
 return {rows:[...archive,...recent],sources};
}
function atTitleTeams(rows){
 const teams=new Map();
 for(const row of rows){
  const name=allTimeAwardTeamName(row.team),key=teamRecordTeamKey(name);
  if(!teams.has(key))teams.set(key,{name,rows:[]});
  teams.get(key).rows.push(row);
 }
 return [...teams.values()].sort((a,b)=>b.rows.length-a.rows.length||compareNamesKo(teamDisplayName(a.name),teamDisplayName(b.name)));
}
function atTitleGroups(team){
 const groups=new Map(AT_TEAM_TITLE_COMPETITIONS.map(({label})=>[label,[]]));
 for(const row of team.rows){
  const label=allTimeTitleCompetition(row.title)?.label||row.title;
  if(!groups.has(label))groups.set(label,[]);
  groups.get(label).push(row);
 }
 return groups;
}
function allTimeTeamTitlesHtml(rows){
 const ordered=atTitleTeams(rows);
 const crests='<ul class="at-title-crests" aria-label="우승팀">'+ordered.map(team=>{
  const name=esc(teamDisplayName(team.name)),logo=teamLogo(team.name);
  return '<li>'+(logo?'<img class="team-logo-sm" src="'+esc(logo)+'" alt="'+name+'">':'<span class="at-crest-fallback">'+name+'</span>')+'</li>';
 }).join('')+'</ul>';
 return crests+'<div class="at-title-teams" aria-label="팀별 우승기록">'+ordered.map(team=>{
  const groups=atTitleGroups(team);
  const sections=[...groups].map(([label,titles])=>{
   const seasons=titles.slice().sort((a,b)=>b.year-a.year).map(row=>{
    const segment=row.segment&&(/^\d+$/.test(row.segment)?row.segment+'구간':row.segment);
    const detail=[row.half,segment].filter(Boolean).join(' · ');
    return '<li><span class="at-title-period"><b>'+esc(row.year)+'년</b>'+(detail?'<span>'+esc(detail)+'</span>':'')+'</span>'+
     (row.director?'<strong class="at-title-director" title="우승 감독">'+esc(row.director)+'</strong>':'')+'</li>';
   }).join('');
   return '<section class="at-title-competition" data-at-title-competition="'+esc(label)+'"><h5>'+esc(label)+'<span>'+titles.length+'회</span></h5>'+
    (seasons?'<ul aria-label="'+esc(label)+' 우승 시즌">'+seasons+'</ul>':'')+'</section>';
  }).join('');
  return '<article class="at-title-team"><header><h4>'+teamChip(team.name)+'</h4><strong>통합 '+team.rows.length+'회</strong></header>'+
   '<div class="at-title-competitions">'+sections+'</div></article>';
 }).join('')+'</div>';
}
function allTimeAwardsHtml(kind){
 const sheet=AT_AWARD_SHEETS[kind];
 const isChampionship=kind==='historicTeamTitles'||kind==='winningManagers';
 const {rows,sources}=isChampionship?allTimeTeamTitleRecords():{rows:allTimeAwardRows(kind),sources:[sheet.name]};
 if(!rows.length){
  const importHint=isChampionship?'「18~25 팀 우승기록」 또는 「우승기록」':'「'+sheet.name+'」';
  return '<section class="at-empty"><b>'+sheet.label+' 기록이 없습니다.</b>'+
   (admin?'<p>데이터 관리에서 '+importHint+' 시트가 포함된 엑셀을 업로드하세요.</p>':'')+'</section>';
 }
 const head='<div class="at-table-caption at-award-caption at-hall-panel-title"><h3>'+sheet.label+'</h3><span>'+esc(sources.join(' · '))+' 시트</span></div>';
 if(kind==='historicTeamTitles')return head+allTimeTeamTitlesHtml(rows);
 const managers=kind==='winningManagers'?allTimeWinningManagers(rows):[];
 let columns,display,bestIndex=-1;
 if(kind==='winningManagers'){
  const competitions=[['league','정규리그'],['fa','FA컵'],['champs','챔스']];
  if(managers.some(row=>row.other))competitions.push(['other','기타 대회']);
  columns=['감독',...competitions.map(([,label])=>label),'합계'];
  display=managers.map(row=>[row.name?allTimeAwardPerson(row.name):'<span class="at-award-pending">감독 미기재</span>',
   ...competitions.map(([field])=>atValue(row[field])),'<b>'+atValue(row.total)+'</b>']);
 }else if(kind==='bestManagers'){
  columns=['연도','감독'];
  const recipient=({director,team})=>{
   const note=bestManagerAwardNote(director);
   if(note)return '<span class="at-award-pending">'+esc(note)+'</span>';
   const teamName=team?teamDisplayName(allTimeAwardTeamName(team)):'';
   return '<div class="at-best-manager">'+allTimeAwardPerson(director,{useBundledPhoto:false})+
    (teamName?'<small class="at-best-manager-team">'+esc(teamName)+'</small>':'')+'</div>';
  };
  const ordered=bestManagerAwardsByYear(rows);
  bestIndex=ordered.findIndex(({awarded})=>awarded);
  display=ordered.map(({year,directors})=>[esc(year),directors.length?directors.map(recipient).join(''):
   '<span class="at-award-pending">연간 수상자 미등록</span>']);
 }else{
  columns=['연도','수상자','비고'];
  display=rows.slice().sort((a,b)=>b.year-a.year).map(row=>{
   const note=gallondorRecordNote(row.name);
   return [esc(row.year),note?'—':allTimeAwardPerson(row.name),note?esc(row.name):'—'];
  });
 }
 const table='<div class="at-table-wrap at-award-wrap" tabindex="0" role="region" aria-label="'+sheet.label+' 표"><table class="at-table at-award-table" data-at-award="'+kind+'">'+
  '<thead><tr>'+columns.map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead>'+
  '<tbody>'+display.map((row,i)=>'<tr'+(i===bestIndex?' class="at-award-highlight"':'')+'>'+row.map((cell,index)=>index===0?'<th scope="row">'+cell+'</th>':'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 if(kind==='bestManagers'){
  if(bestIndex<0)return head+table;
  const [year,director]=display[bestIndex];
  const feature='<article class="at-award-feature" aria-label="최근 베스트 감독"><div class="at-award-feature-main">'+
   '<span class="at-award-feature-tag">'+year+'년 · 베스트 감독</span>'+director+'</div></article>';
  return head+'<div class="at-award-layout">'+feature+table+'</div>';
 }
 const note=kind==='winningManagers'&&display.length<rows.length?'<p class="at-footnote">한 감독의 여러 우승 기록을 대회별로 합산합니다.</p>':'';
 if(kind==='winningManagers'&&!managers[0].name)return head+table+note;
 const feature='<article class="at-award-feature" aria-label="'+sheet.label+' 대표 기록">'+
  '<div class="at-award-feature-main"><span class="at-award-feature-tag">'+
  (kind==='winningManagers'?'WINNING MANAGERS':display[0][0]+'년 · 갈롱도르')+'</span>'+
  (kind==='winningManagers'?display[0][0]:display[0][1]==='—'?'<strong>'+display[0][2]+'</strong>':display[0][1])+'</div>'+
  (kind==='winningManagers'?'<dl class="at-award-feature-stats">'+columns.slice(1).map((label,index)=>
   '<div><dt>'+label+'</dt><dd>'+display[0][index+1]+'</dd></div>').join('')+'</dl>':'')+'</article>';
 return head+'<div class="at-award-layout">'+feature+'<div>'+table+note+'</div></div>';
}
function atResultsHtml(){
 const ranked=atRanked(),metric=AT_METRICS.find(m=>m.key===atState.metric),query=normalizePlayerMatchKey(atState.search),filtered=ranked.filter(p=>normalizePlayerMatchKey(p.player).includes(query)),top=ranked.filter(p=>p.rank!==null).slice(0,3);
 return '<div class="at-rank-layout"><div class="at-podium">'+top.map((p,i)=>'<article class="at-podium-card place-'+Math.min(2,p.rank-1)+'"><span class="at-rank">'+atMedal(p.rank)+p.rank+'위</span>'+atPhoto(p)+'<h3>'+esc(p.player)+'</h3><strong>'+atValue(p[metric.key])+' <small>'+metric.unit+'</small></strong><p>'+metric.label+'</p></article>').join('')+'</div><div class="at-ranking-panel"><div class="at-table-caption"><h3>'+metric.label+' · 전체 랭킹</h3><span>검색 '+filtered.length+' / 전체 '+ranked.length+'명</span></div><div class="at-table-wrap" tabindex="0" role="region" aria-label="역대기록 랭킹 표 · 좌우 스크롤 가능"><table class="at-table"><thead><tr><th scope="col">순위</th><th scope="col">선수</th><th scope="col">입단</th>'+AT_METRICS.map(m=>'<th scope="col" '+(m.key===metric.key?'class="at-active"':'')+'>'+m.label+'</th>').join('')+'</tr></thead><tbody>'+filtered.map(p=>'<tr><td>'+atMedal(p.rank)+'<b>'+ (p.rank===null?'—':p.rank)+'</b></td><th scope="row"><span class="at-player">'+atPhoto(p)+'<span>'+esc(p.player)+'</span></span></th><td>'+esc(p.joined||'—')+'</td>'+AT_METRICS.map(m=>'<td '+(m.key===metric.key?'class="at-active"':'')+'>'+atMetricCell(p,m.key)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(filtered.length?'':'<p class="empty">검색 결과가 없습니다.</p>')+'</div></div></div>';
}
function atDraftPlayers(year){
 const players=new Map();
 for(const player of draftRosterRows(year)){
  const key=normalizePlayerMatchKey(player.player),current=players.get(key);
  if(!current||(!current.year&&player.year))players.set(key,player);
 }
 return [...players.values()].filter(player=>atHeader(player.season)==='출전')
  .sort((a,b)=>compareNamesKo(a.player,b.player));
}
function atDraftExportHtml(){
 const hasBirths=atDraftBirths.read().size>0;
 const years=draftRosterRows().filter(row=>atHeader(row.season)==='출전')
  .flatMap(row=>[String(row.year||''),String(row.startDate||'').slice(0,4)]);
 const latest=[recordToday().slice(0,4),latestMatchDate().slice(0,4),...years]
  .filter(value=>/^(?:19|20|21)\d{2}$/.test(value)).sort().at(-1);
 return '<details class="at-draft-export" data-export-ignore><summary>드래프트 선수 Excel 내보내기</summary>'+
  '<form id="atDraftExport"><label>대상 시즌 <input name="year" type="number" value="'+esc(latest)+'" min="1900" max="2199" step="1" required></label>'+
  '<button class="btn sm" type="submit">출전 선수 Excel 다운로드</button></form>'+
  '<p>대상 시즌의 ‘출전’ 선수만 내보냅니다. 주요내용에는 회장 이력, 갈롱도르·베스트 감독상 수상 연도와 역대 항목별 공동 5위까지 표시합니다.</p>'+
  '<p>카드등급은 OVR과 같은 기준일까지 선수카드의 등급 기준으로 계산합니다.</p>'+
  '<p>'+(hasBirths?'생년은 이 브라우저에서 가져온 선수명단을 사용합니다. 생년이 없거나 서로 다른 경우 빈칸으로 표시합니다.':
   '저장된 생년이 없습니다. 이 브라우저의 데이터 관리에서 생년이 있는 통합 엑셀을 한 번 불러오면 자동 반영됩니다.')+'</p></details>';
}
// Birth years are local to the importing administrator. The shared roster is public.
// Persist years in sorted roster order, without names or full dates. Reject stale rosters.
const atDraftBirths=(()=>{
 let memory;
 function scope(database){
  if(!admin||window.GGFC_MEMBER_PREVIEW||!database.settings?.rosterUpdatedAt)return null;
  const uid=GGFC.authorizedUid;
  if(!uid)return null;
  const keys=[...new Set(database.roster.filter(r=>r.source!=='MATCH_ONLY'&&r.player).map(r=>normalizePlayerMatchKey(r.player)).filter(Boolean))].sort();
  const checksum=crc32(new TextEncoder().encode(JSON.stringify(keys)));
  return {id:'ggfc:draft-years:'+String(window.GGFC_CONFIG?.databaseURL||location.origin)+':'+uid,
   version:database.settings.rosterUpdatedAt+'|'+checksum,keys};
 }
 function birthYear(value){
  const year=/^((?:19|20)\d{2})(?:년|[-./]\d{1,2}[-./]\d{1,2}|\d{4})?$/.exec(atHeader(value))?.[1];
  return year&&year<=recordToday().slice(0,4)?year:'';
 }
 function capture(sheets,database){
  if(!sheets.some(s=>['roster','rosterDraft','unified','matches'].includes(s.kind)))return;
  const context=scope(database);
  if(!context)return;
  const {id,version,keys}=context,values=new Map();
  for(const {kind,objs} of sheets){
   if(kind!=='roster'&&kind!=='rosterDraft')continue;
   for(const row of objs){
    const key=normalizePlayerMatchKey(pick(row,'선수','선수명','이름','성명'));
    const year=birthYear(pick(row,'생년','생년월일','출생연도','출생년도'));
    if(!key||!year)continue;
    // Conflicting years under the same player key cannot safely be assigned.
    values.set(key,values.has(key)&&values.get(key)!==year?'':year);
   }
  }
  const years=keys.map(key=>values.get(key)||'');
  memory={id,version,years};
  try{localStorage.setItem(id,JSON.stringify({version,years}));}
  catch{ /* Storage blocked or full. Use this session's data only. */ }
 }
 function read(){
  const result=new Map(),context=scope(DB);
  if(!context)return result;
  const {id,version,keys}=context;
  let data=memory;
  if(data?.id!==id||data.version!==version){
   try{data=JSON.parse(localStorage.getItem(id));}catch{return result;}
  }
  if(data?.version!==version||!Array.isArray(data.years)||data.years.length!==keys.length)return result;
  keys.forEach((key,i)=>{
   const year=birthYear(data.years[i]);
   if(year)result.set(key,year);
  });
  return result;
 }
 return {capture,read};
})();

function atDraftAttendanceRate(records){
 const archive=DB.settings?.allTimeRecords?.sourceRows||[];
 const total=archive.find(row=>/^(전체|총)경기수$/.test(atHeader(pick(row,'선수','선수명','이름'))));
 const archivedGames=Number(pick(total||{},'통합경기수'));
 const modern=records.matches.filter(m=>normDate(m.date)>='2026-01-01');
 // Use the same denominator as the archive, plus the player's verified team opportunities.
 const opportunities=new Map(queryPlayerStats(modern).map(p=>[normalizePlayerMatchKey(p.player),p.teamGames]));
 return row=>{
  const key=normalizePlayerMatchKey(row.player);
  if(row.baseGames>0&&!(archivedGames>0)){
   if(modern.length)return '';
   const source=archive.find(item=>normalizePlayerMatchKey(pick(item,'선수','선수명','이름'))===key);
   const raw=String(pick(source||{},'통합출석율','통합출석률')).trim();
   const value=Number(raw.replace(/%$/,'')),percent=value<=1&&!raw.endsWith('%')?value*100:value;
   return raw&&percent>=0&&percent<=100?' ('+Math.round(percent)+'%)':'';
  }
  const games=opportunities.get(key);
  if(modern.length&&!games)return '';
  const possible=(archivedGames||0)+(games||0);
  return possible>=row.games&&possible>0?' ('+Math.round(row.games*100/possible)+'%)':'';
 };
}
function atDraftHighlights(history,records){
 const notes=new Map(),players=[...history.values()];
 const add=(name,line)=>{
  const key=normalizePlayerMatchKey(name);
  if(!key)return;
  if(!notes.has(key))notes.set(key,new Set());
  notes.get(key).add(line);
 };
 for(const {term,members} of leadershipRows()){
  const number=atHeader(term).match(/^(?:제)?(\d+)(?:기|대)?$/)?.[1];
  if(number)for(const member of members){
   if(atHeader(member.role)==='회장')add(member.player,'✨ GGFC '+number+'대 회장');
  }
 }
 for(const award of allTimeAwardRows('gallondor').slice().sort((a,b)=>a.year-b.year)){
  if(award.year&&!bestManagerAwardNote(award.name))add(award.name,'🏅 '+award.year+'년 갈롱도르');
 }
 for(const {year,directors,awarded} of bestManagerAwardsByYear(allTimeAwardRows('bestManagers')).reverse()){
  if(!year||!awarded)continue;
  for(const {director} of directors)add(director,'🏆 '+year+'년 베스트 감독상');
 }
 // Compute ranks before filtering the export roster. Equal values share 1, 2, 2, 4, ...
 function topFive(rows,metric,label,suffix=()=>''){
  const sorted=rows.filter(row=>row[metric]>0).sort((a,b)=>b[metric]-a[metric]);
  const ranks=sharedRanks(sorted,row=>row[metric]);
  for(let i=0;i<sorted.length&&ranks[i]<=5;i++){
   const row=sorted[i];
   add(row.player||row.name,label+' '+ranks[i]+'위'+suffix(row));
  }
 }
 const managers=allTimeWinningManagers(allTimeTeamTitleRecords().rows).filter(row=>row.name);
 topFive(players,'goals','⚽ 최다 득점');
 topFive(managers,'total','🏆 최다 우승 감독');
 topFive(players,'games','⚽ 최다 참석',atDraftAttendanceRate(records));
 topFive(players,'titles','🏆 최다 우승 선수');
 return new Map([...notes].map(([key,lines])=>[key,[...lines].join('\n')]));
}
function atDraftSheet(players,year){
 const records=verifiedRecords(),firstYears=atFirstAppearanceYears(records);
 const history=new Map(atCombinedRows().map(row=>[normalizePlayerMatchKey(row.player),row]));
 const birthYears=atDraftBirths.read(),highlights=atDraftHighlights(history,records);
 const lastYear=String(Number(year)-1);
 const previous=new Map(queryPlayerStats(records.matches.filter(match=>normDate(match.date).startsWith(lastYear+'-')))
  .map(row=>[normalizePlayerMatchKey(row.player),row]));
 const cutoff=[year+'-12-31',recordToday()].sort()[0],ratingYear=cutoff.slice(0,4);
 const half=abilityHalfForDate(ratingYear,cutoff);
 const frameStats=careerFrameStatsMap(cutoff),frameTiers=careerFrameTiers();
 const rows=players.map(player=>{
  const name=String(player.player).trim(),key=normalizePlayerMatchKey(name);
  const historic=history.get(key),last=previous.get(key);
  const joined=atSavedJoin(historic?.joined)||firstYears.get(key);
  const joinedYear=String(joined||'').match(/^(?:19|20|21)\d{2}/)?.[0]||'';
  const historyText=[joinedYear&&'입단 '+joinedYear,historic?.games!=null&&'경기수 '+historic.games,
   historic?.goals!=null&&'득점 '+historic.goals].filter(Boolean).join(', ');
  const titleText=[['league','리그'],['champs','챔스'],['fa','FA컵']]
   .filter(([field])=>historic?.[field]>0).map(([field,label])=>label+' '+historic[field]+'회').join(', ');
  const lastText=last&&(last.teamGames||last.att||last.g)?
   ['경기수 '+last.att,'득점 '+last.g,last.teamGames&&'출석률 '+last.attendanceRate+'%'].filter(Boolean).join(', '):'';
  const rating=playerAbilityRecordAtDate(name,ratingYear,half,cutoff,true);
  return [name,player.no||'',player.engName||'',birthYears.get(key)||'',player.pos||rating.position||'',rating.currentOvr,
   ...['pac','sho','pas','dri','def','phy'].map(skill=>rating.display[skill]),
   highlights.get(key)||player.memo||'',historyText,titleText,lastText,careerFrameState(frameStats[name],frameTiers).tier.name];
 });
 return {name:'Data Base',head:AT_DRAFT_HEAD,rows};
}
function atDownloadDraft(form){
 if(!admin||!GGFC.authorized||window.GGFC_MEMBER_PREVIEW)return;
 const button=form.querySelector('button[type="submit"]');
 if(button.disabled)return;
 const year=form.elements.year.value;
 if(!/^(?:19|20|21)\d{2}$/.test(year)){toast('대상 시즌을 네 자리 연도로 입력하세요.');return;}
 const players=atDraftPlayers(year);
 if(!players.length){toast('선수명단에서 출전으로 표시된 선수가 없습니다.');return;}
 button.disabled=true;
 try{
  const sheet=withRenderCalculationCache(()=>atDraftSheet(players,year));
  const layout={widths:[15,10,26,10,11,9,8,8,8,8,8,8,34,42,32,40,16],wrapColumn:12};
  downloadBlob('GGFC_'+year+'_드래프트_선수명단.xlsx',buildXlsx([sheet],layout));
  const missing=sheet.rows.filter(row=>!row[3]).length;
  toast('출전 선수 '+sheet.rows.length+'명 Excel 다운로드'+(missing?' · 생년 미확인 '+missing+'명':''));
 }catch(error){toast(error.message||'드래프트 Excel을 만들지 못했습니다.');}
 finally{button.disabled=false;}
}
function atArchiveSeasonColumns(){
 const columns=new Map();
 const archive=DB.settings?.allTimeRecords;
 for(const header of archive?.headers||Object.keys(archive?.sourceRows?.[0]||{})){
  const match=/^(2019|202[0-5])년?(경기수|득점|출석률|출석율)$/.exec(atHeader(header));
  if(!match)continue;
  const [,year,label]=match;
  if(!columns.has(year))columns.set(year,{});
  const metric=label==='경기수'?'games':label==='득점'?'goals':'attendanceRate';
  columns.get(year)[metric]=header;
 }
 return columns;
}

function atArchiveSeasonRecords(columns){
 const names=new Map(allTimeRows().map(row=>[normalizePlayerMatchKey(row.player),row.player]));
 const readCount=value=>{
  const text=String(value??'').trim().replace(/,/g,'');
  return /^\d+$/.test(text)?Number(text):null;
 };
 return (DB.settings?.allTimeRecords?.sourceRows||[]).flatMap(row=>{
  const player=names.get(normalizePlayerMatchKey(pick(row,'선수','선수명','이름')));
  if(!player)return [];
  const games=readCount(row[columns.games]),goals=readCount(row[columns.goals]);
  const raw=String(row[columns.attendanceRate]??'').trim();
  const explicitPercent=raw.endsWith('%');
  const value=raw?Number(raw.replace(/%$/,'')):NaN;
  const percent=!explicitPercent&&value<=1?value*100:value;
  const attendanceRate=Number.isFinite(percent)&&percent>=0&&percent<=100?Math.round(percent*10)/10:null;
  return games===null&&goals===null&&attendanceRate===null?[]:[{player,games,goals,attendanceRate}];
 });
}

function atCurrentSeasonRecords(records,year){
 const matches=records.matches.filter(match=>normDate(match.date).slice(0,4)===year);
 if(!matches.length)return [];
 const {players}=atModernRecords({...records,matches});
 const opportunities=new Map();
 for(const {player,teamGames} of queryPlayerStats(matches)){
  if(!teamGames)continue;
  const key=normalizePlayerMatchKey(player);
  opportunities.set(key,Math.max(opportunities.get(key)||0,teamGames));
  if(!players.has(key))players.set(key,{player,games:0,goals:0});
 }
 return [...players].map(([key,player])=>{
  const teamGames=opportunities.get(key);
  return {...player,attendanceRate:teamGames?pct(player.games,teamGames):null};
 });
}

function atSeasonResultsHtml(rows,year){
 const query=normalizePlayerMatchKey(atSeasonState.search);
 const filtered=rows.filter(row=>normalizePlayerMatchKey(row.player).includes(query));
 if(!filtered.length)return '<div class="at-empty"><b>'+(rows.length?'검색 결과가 없습니다.':'표시할 시즌 기록이 없습니다.')+'</b></div>';
 return '<div class="at-table-wrap" tabindex="0" role="region" aria-label="'+esc(year)+'년 선수별 경기수·득점·출석률">'+
  '<table class="at-table"><thead><tr><th scope="col">선수</th><th scope="col">경기수</th><th scope="col">득점</th><th scope="col">출석률</th></tr></thead><tbody>'+
  filtered.map(row=>'<tr><th scope="row">'+esc(row.player)+'</th><td>'+atValue(row.games)+'</td><td>'+atValue(row.goals)+'</td><td>'+
   (row.attendanceRate===null?'—':atValue(row.attendanceRate)+'%')+'</td></tr>').join('')+'</tbody></table></div>';
}

function renderAllTimeSeasonPanel(root){
 const records=verifiedRecords(),archiveColumns=atArchiveSeasonColumns();
 const currentYears=records.matches.map(match=>normDate(match.date).slice(0,4)).filter(year=>year>='2026');
 const years=[...new Set([...archiveColumns.keys(),...currentYears])].sort((a,b)=>b.localeCompare(a));
 if(!years.includes(atSeasonState.year))atSeasonState.year=years[0]||'';
 const anchor=root.querySelector('.at-filters');
 const controls=years.length?
  '<div class="at-season-controls"><label for="atSeasonYear">시즌<select id="atSeasonYear">'+
  years.map(year=>'<option value="'+esc(year)+'"'+(year===atSeasonState.year?' selected':'')+'>'+esc(year)+'년</option>').join('')+
  '</select></label><label for="atSeasonSearch">선수 이름<input type="search" id="atSeasonSearch" placeholder="시즌 선수 검색" value="'+esc(atSeasonState.search)+'"></label></div>'+
  '<p id="atSeasonSource" class="at-season-source"></p><div id="atSeasonResults"></div>':
  '<div class="at-empty"><b>등록된 시즌 기록이 없습니다.</b></div>';
 const markup='<details class="at-season"'+(atSeasonState.open?' open':'')+'><summary>시즌별 기록</summary>'+controls+'</details>';
 if(anchor)anchor.insertAdjacentHTML('beforebegin',markup);
 else root.insertAdjacentHTML('beforeend',markup);
 const panel=root.querySelector('.at-season');
 const yearSelect=panel.querySelector('#atSeasonYear'),search=panel.querySelector('#atSeasonSearch');
 const source=panel.querySelector('#atSeasonSource'),results=panel.querySelector('#atSeasonResults');
 let rows=null;
 const updateTable=()=>{results.innerHTML=atSeasonResultsHtml(rows,atSeasonState.year);};
 const loadSeason=()=>{
  const year=atSeasonState.year,columns=archiveColumns.get(year);
  rows=withRenderCalculationCache(()=>columns?atArchiveSeasonRecords(columns):atCurrentSeasonRecords(records,year));
  rows.sort((a,b)=>(b.games??-1)-(a.games??-1)||(b.goals??-1)-(a.goals??-1)||compareNamesKo(a.player,b.player));
  source.textContent=columns?'통합 엑셀 역대기록 · 미입력은 —로 표시':'경기기록 · 완료 경기 기준';
  updateTable();
 };
 panel.ontoggle=()=>{
  if(!panel.isConnected)return;
  atSeasonState.open=panel.open;
  if(panel.open&&yearSelect&&rows===null)loadSeason();
 };
 if(!yearSelect)return;
 yearSelect.onchange=()=>{atSeasonState.year=yearSelect.value;loadSeason();};
 search.oninput=()=>{atSeasonState.search=search.value;if(rows)updateTable();};
 if(panel.open)loadSeason();
}

// Export the entire roster, independent of the ranking, search and season controls.
function atPosterData(){
 const records=verifiedRecords(),firstYears=atFirstAppearanceYears(records);
 const archive=atArchiveSeasonColumns();
 const years=new Set(archive.keys());
 for(const match of records.matches){
  const year=normDate(match.date).slice(0,4);
  if(year>='2026')years.add(year);
 }
 const players=new Map(atCombinedRows().map(row=>[normalizePlayerMatchKey(row.player),row]));
 const seasons=[...years].sort((a,b)=>b.localeCompare(a)).map(year=>{
  const rows=archive.has(year)?atArchiveSeasonRecords(archive.get(year)):atCurrentSeasonRecords(records,year);
  const byName=new Map();
  for(const row of rows){
   const key=normalizePlayerMatchKey(row.player);
   byName.set(key,row);
   // A registered player can have opportunities but no appearances yet.
   if(!players.has(key))players.set(key,{player:row.player,games:0,goals:0});
  }
  return {year,byName};
 });
 const rows=[...players].map(([key,row])=>{
  const joined=atSavedJoin(row.joined)||firstYears.get(key)||'';
  return {...row,entry:String(joined).match(/^(?:19|20|21)\d{2}/)?.[0]||'',
   seasons:seasons.map(season=>season.byName.get(key))};
 }).sort((a,b)=>compareNamesKo(a.player,b.player));
 return {years:seasons.map(season=>season.year),rows};
}

function atDrawRecordPoster(ctx,{years,rows},crest){
 const width=1712,margin=20,tableWidth=width-2*margin;
 const top=196,footer=76,header=82;
 const groups=Math.ceil(rows.length/36);
 const perGroup=Math.ceil(rows.length/groups);
 const rowHeight=(ctx.canvas.height*width/ctx.canvas.width-top-footer-groups*header)/rows.length;
 ctx.scale(ctx.canvas.width/width,ctx.canvas.width/width);
 const ink='#17191e',gold='#e9cb91',muted='#56606b',white='#fff';
 function fill(x,y,w,h,color){
  ctx.fillStyle=color;
  ctx.fillRect(x,Math.round(y),w,Math.round(y+h)-Math.round(y));
 }
 function label(value,x,y,w,size,color=ink,weight=600,align='center'){
  if(value==null||value==='')return;
  ctx.font=weight+' '+size+'px GGFCRecord, "Malgun Gothic", sans-serif';
  ctx.fillStyle=color;
  ctx.textAlign=align;
  ctx.textBaseline='middle';
  ctx.fillText(String(value),x+(align==='center'?w/2:align==='right'?w:0),y,w-4);
 }
 const height=top+groups*header+rows.length*rowHeight+footer;
 fill(0,0,width,height,white);
 fill(0,0,width,top-18,ink);
 fill(0,top-24,width,6,'#c39e6d');
 const titleX=crest?192:40;
 if(crest)ctx.drawImage(crest,38,23,130,130);
 label('GGFC    /    ALL-TIME RECORDS',titleX,47,820,26,gold,700,'left');
 label('GG풋살리그 역대 선수기록',titleX,113,1000,61,white,800,'left');
 const range=years.length>1?years.at(-1)+' – '+years[0]:years[0]||'통합 기록';
 label(range,1160,67,506,51,gold,800,'right');
 label('선수 '+rows.length+'명   ·   가나다순',1160,128,506,27,white,600,'right');

 // Group headings repeat down the page so a zoomed phone view retains context.
 const totalWidth=years.length?460:tableWidth;
 const seasonWidth=(tableWidth-totalWidth)/(years.length||1);
 const totalCells=[42,108,60,55,55,46,46,48].map(n=>n*totalWidth/460);
 const yearCells=[.28,.08,.23,.08,.33].map(n=>n*seasonWidth);
 function cells(x,y,widths,values,size,color,weight){
  widths.forEach((w,i)=>{
   label(values[i],x,y,w,size,color,weight);
   x+=w;
  });
 }
 function headings(y){
  fill(margin,y,tableWidth,header,ink);
  fill(margin,y,totalWidth,header,'#463723');
  label('선수 정보',margin,y+22,totalWidth*210/460,23,gold,700);
  label('통합 기록',margin+totalWidth*210/460,y+22,totalWidth*250/460,23,gold,700);
  cells(margin,y+60,totalCells,['No.','선수','입단','경기','득점','리그','챔스','FA컵'],21,white,700);
  years.forEach((year,i)=>{
   const x=margin+totalWidth+i*seasonWidth;
   if(i%2===0)fill(x,y,seasonWidth,header,'#303641');
   label(year+' 시즌',x,y+22,seasonWidth,26,gold,700);
   cells(x,y+60,yearCells,['경기','/','득점','/','출석률'],19,white,700);
  });
 }
 let y=top;
 rows.forEach((row,index)=>{
  if(index%perGroup===0){headings(y);y+=header;}
  const center=y+rowHeight/2;
  const size=Math.min(25,rowHeight*.68);
  if(index%2)fill(margin,y,tableWidth,rowHeight,'#f2f4f7');
  fill(margin,y,totalWidth,rowHeight,index%2?'#f4ede1':'#fffaf1');
  const values=[index+1,row.player,row.entry,row.games,row.goals,row.league||'',row.champs||'',row.fa||''];
  let x=margin;
  totalCells.forEach((w,i)=>{
   const title=i>=5;
   label(values[i],x,center,w,i===0?size*.82:size,title?'#80551c':i===0?muted:ink,i===1||title?800:600);
   x+=w;
  });
  row.seasons.forEach((stat,i)=>{
   const left=margin+totalWidth+i*seasonWidth;
   fill(left,y,2,rowHeight,'#c0c7cf');
   if(!stat)return;
   const rate=stat.attendanceRate;
   const values=[stat.games??'—','/',stat.goals??'—','/',rate==null?'—':Math.round(rate)+'%'];
   cells(left,center,yearCells,values,Math.min(size,23),ink,600);
  });
  y+=rowHeight;
  fill(margin,y-1,tableWidth,1,'#d9dee3');
 });
 fill(margin,y,tableWidth,3,'#c39e6d');
 label('통합 기록의 리그·챔스·FA컵은 우승 횟수입니다.',margin+6,y+38,950,23,muted,600,'left');
 label('GGFC   /   RECORD',width-margin-450,y+38,444,24,ink,800,'right');
}

function atTeamPosterData(){
 const {rows}=allTimeTeamTitleRecords();
 const teams=atTitleTeams(rows).map(team=>({
  name:teamDisplayName(team.name),src:teamLogo(team.name),groups:atTitleGroups(team)
 }));
 const columns=[...new Set(teams.flatMap(team=>[...team.groups.keys()]))];
 const years=rows.map(row=>Number(row.year)).sort((a,b)=>a-b);
 const range=years[0]===years.at(-1)?String(years[0]):years[0]+'–'+years.at(-1);
 return {teams,columns,range,count:rows.length};
}

function atTitlePeriod(row){
 const half=String(row.half||'').replace(/반기$/,'');
 const segment=String(row.segment||'').replace(/구간$/,'');
 const detail=[half,segment].filter(Boolean).join('·');
 return detail?String(row.year).slice(-2)+'('+detail+')':String(row.year);
}

function atDrawTeamPoster(ctx,data,crest){
 const {teams,columns,range,count}=data;
 const width=1600,height=ctx.canvas.height*width/ctx.canvas.width;
 ctx.scale(ctx.canvas.width/width,ctx.canvas.width/width);
 const gold='#f8d55c',white='#ffffff',silver='#e0e3e8';
 function box(x,y,w,h,color){
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
 }
 function text(value,x,y,size,maxWidth,color=white,weight=800,align='left'){
  ctx.fillStyle=color;
  ctx.font=weight+' '+size+'px GGFCRecord, "Malgun Gothic", sans-serif';
  ctx.textAlign=align;
  ctx.textBaseline='middle';
  ctx.fillText(String(value),x,y,maxWidth);
 }
 function emblem(img,name,x,y,size){
  if(!img){
   ctx.beginPath();
   ctx.arc(x,y,size*.42,0,2*Math.PI);
   ctx.fillStyle='#33353a';
   ctx.fill();
   ctx.strokeStyle='#cfb786';
   ctx.lineWidth=3;
   ctx.stroke();
   text(name,x,y,size*.17,size*.75,white,800,'center');
   return;
  }
  const scale=size/Math.max(img.naturalWidth,img.naturalHeight);
  const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  ctx.drawImage(img,x-w/2,y-h/2,w,h);
 }
 const shade=ctx.createRadialGradient(790,380,80,790,600,height*.82);
 shade.addColorStop(0,'#3b3b3b');
 shade.addColorStop(1,'#18181a');
 box(0,0,width,height,shade);
 emblem(crest,'GGFC',378,177,219);
 text('GG리그 ('+range+')',536,90,62,930);
 text('CHAMPIONS',531,179,99,930,white,900);
 text('RECORDS',531,276,99,930,white,900);
 const crestRows=Math.ceil(teams.length/6);
 const perLine=Math.ceil(teams.length/crestRows);
 teams.forEach((team,index)=>{
  const line=Math.floor(index/perLine);
  const n=Math.min(perLine,teams.length-line*perLine);
  const step=Math.min(300,1540/n);
  emblem(team.logo,team.name,width/2+(index%perLine-(n-1)/2)*step,520+line*280,Math.min(255,step*.98));
 });
 const start=776+(crestRows-1)*280;
 box(72,start-64,1456,2,'#777369');
 text('GGFC   /   역대 팀 우승기록',73,start-32,30,730,silver,700);
 text(teams.length+'개 팀   ·   통합 '+count+'회',1528,start-32,31,730,white,700,'right');
 const step=(height-start-50)/teams.length;
 const cellWidth=940/columns.length;
 teams.forEach((team,i)=>{
  const y=start+i*step;
  box(148,y,1380,step-18,'#1a1a1c');
  box(148,y,1380,step-77,'#101012');
  emblem(team.logo,team.name,158,y+(step-18)/2,170);
  text(team.name,270,y+(step-77)/2,60,300,white,900);
  columns.forEach((label,j)=>{
   const titles=team.groups.get(label)||[];
   const x=588+cellWidth*j,center=y+(step-77)/2;
   box(x,y,cellWidth*.59,step-77,'#202023');
   text(label==='정규리그'?'리그':label,x+cellWidth*.295,center,47,cellWidth*.51,white,800,'center');
   text(titles.length||'–',x+cellWidth*.795,center,76,cellWidth*.36,gold,900,'center');
   const periods=titles.slice().sort((a,b)=>a.year-b.year).map(atTitlePeriod);
   const lines=periods.length>4?2:1;
   const perRow=Math.ceil(periods.length/lines);
   for(let line=0;line<lines;line++){
    const dates=periods.slice(line*perRow,(line+1)*perRow).join(', ');
    text(dates,x+cellWidth/2,y+step-48+(line-(lines-1)/2)*27,lines===1?29:24,cellWidth-12,silver,600,'center');
   }
  });
 });
}

async function atPosterImage(src){
 if(!src)return null;
 const image=new Image();
 image.src=src;
 try{await image.decode();return image;}catch{return null;}
}

async function atPosterPng(width,height,scales,draw){
 let error;
 for(const scale of scales){
  const canvas=document.createElement('canvas');
  try{
   canvas.width=width*scale;
   canvas.height=height*scale;
   const ctx=canvas.getContext('2d');
   if(!ctx)continue;
   draw(ctx);
   if(!ctx.getImageData(0,canvas.height-1,1,1).data[3])continue;
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(blob?.size)return {blob,width:canvas.width,height:canvas.height};
  }catch(err){error=err;}
  finally{canvas.width=canvas.height=0;}
 }
 throw error||Error('이미지를 만들 메모리가 부족합니다. 다른 창을 닫고 다시 시도해 주세요.');
}

let atPosterBusy=false;
async function atSaveRecordPoster(button,teamMode=false){
 if(!admin||atPosterBusy)return;
 const original=button.textContent;
 atPosterBusy=true;
 button.disabled=true;
 button.textContent='이미지 생성 중…';
 let font;
 try{
  const data=withRenderCalculationCache(teamMode?atTeamPosterData:atPosterData);
  const count=teamMode?data.teams.length:data.rows.length;
  if(!count)throw Error('저장할 기록이 없습니다.');
  const crest=atPosterImage(document.querySelector('[data-card-center-src]')?.dataset.cardCenterSrc||'icons/ggfc-club-emblem.png');
  if(window.FontFace){
   font=await new FontFace('GGFCRecord','url("assets/fonts/GGFCBody.woff")',{weight:'100 900'}).load().catch(()=>null);
   if(font)document.fonts.add(font);
  }
  const logo=await crest;
  let result,filename,missing=0;
  if(teamMode){
   await Promise.all(data.teams.map(async team=>{team.logo=await atPosterImage(team.src);}));
   missing=data.teams.filter(team=>!team.logo).length;
   const height=826+count*186+280*(Math.ceil(count/6)-1);
   result=await atPosterPng(1600,height,[2,1.5,1],ctx=>atDrawTeamPoster(ctx,data,logo));
   filename='GGFC_팀우승기록_'+data.range+'.png';
  }else{
   const height=Math.min(2047,Math.max(240,Math.round(86+count*13.5)));
   result=await atPosterPng(428,height,[6,5,4,3,2],ctx=>atDrawRecordPoster(ctx,data,logo));
   filename='GGFC_역대선수기록_'+data.years.slice().reverse().join('_')+'.png';
  }
  if(!admin)return;
  downloadBlob(filename,result.blob);
  toast('전체 '+count+(teamMode?'개 팀':'명')+' 저장 완료 · '+result.width+' × '+result.height+'px'+
   (missing?' · 로고 '+missing+'개는 팀명으로 표시했습니다.':''));
 }catch(error){toast('이미지 저장 실패 · '+error.message);}
 finally{
  if(font)document.fonts.delete(font);
  atPosterBusy=false;
  button.disabled=false;
  button.textContent=original;
 }
}

function renderAllTimeRecords(){
 const root=document.getElementById('allTimeContent');if(!root)return;
 if(!admin&&atState.scope==='archive')atState.scope='total';
 const tabs=['historicTeamTitles','winningManagers','gallondor','bestManagers'].map(kind=>{
  const {label,subtitle}=AT_AWARD_SHEETS[kind];
  return [kind,label,subtitle];
 });
 tabs.push(['total','전체 누적 기록','2019~2025 + 2026년 이후']);
 if(admin)tabs.push(['archive','2019~2025 역대기록','기존 자료 · 별도 보관']);
 const subnav='<div class="at-subnav at-history-nav'+(admin?' at-history-nav-admin':'')+'" role="group" aria-label="GG 역대 기록 종류">'+tabs.map(([kind,label,subtitle])=>
  '<button type="button" data-at-scope="'+kind+'" aria-pressed="'+(atState.scope===kind)+'"><b>'+label+'</b><small>'+subtitle+'</small></button>'
 ).join('')+'</div>';
 root.onclick=e=>{const scopeButton=e.target.closest('[data-at-scope]');if(scopeButton){const scope=scopeButton.dataset.atScope;if(scope==='archive'&&!admin)return;atState.scope=scope;renderAllTimeRecords();root.querySelector('[data-at-scope="'+atState.scope+'"]')?.focus({preventScroll:true});return;}const b=e.target.closest('[data-at-metric]');if(!b)return;atState.metric=b.dataset.atMetric;renderAllTimeRecords();root.querySelector('[data-at-metric="'+atState.metric+'"]').focus({preventScroll:true});};
 root.oninput=e=>{if(e.target.id==='atSearch'){atState.search=e.target.value;document.getElementById('atResults').innerHTML=atResultsHtml();}};
 root.onsubmit=e=>{if(e.target.id==='atDraftExport'){e.preventDefault();atDownloadDraft(e.target);}};
 if(Object.hasOwn(AT_AWARD_SHEETS,atState.scope)){
  root.innerHTML=subnav+allTimeAwardsHtml(atState.scope);
  const crests=root.querySelector('.at-title-crests');
  if(admin&&atState.scope==='historicTeamTitles'&&crests){
   const button=document.createElement('button');
   button.type='button';
   button.className='btn primary at-save-team-poster';
   button.dataset.exportIgnore='';
   button.textContent='팀 우승기록 이미지 저장';
   button.onclick=()=>atSaveRecordPoster(button,true);
   crests.before(button);
  }
  return;
 }
 const data=DB.settings?.allTimeRecords,live=atModernRecords(),rows=atDisplayRows(live),archive=atState.scope==='archive';
 const archiveHero=archive?'<div class="at-hero at-hero-archive"><div><span>GGFC · HISTORICAL ARCHIVE</span><h3>2019~2025 · 역대기록</h3><p>현재 선수명단 등록 여부와 관계없이 기록이 있는 모든 선수를 표시합니다.</p></div><strong>'+rows.length+'<small>역대 선수</small></strong></div>':'';
 const scope=archive?'2019~2025 역대기록 시트의 원본 통합값입니다. 2026년 이후 경기기록은 이 화면에 더하지 않습니다.':'기존 2019~2025 통합값에 2026-01-01 이후 경기기록의 득점과 출전 경기수를 더합니다. 출석은 경기당 1회이며 같은 날 여러 경기는 각각 셉니다.';
 root.innerHTML=subnav+(rows.length?archiveHero+(admin?'<div class="at-scope"><b>집계 기준 · '+(archive?'2019~2025 원본 보관':'과거 기록 + 경기기록 자동 가산')+'</b><p>'+scope+' 시즌·대회 조회 필터의 영향을 받지 않습니다.</p><p>'+(archive?'기존 우승 기록도 원본대로 유지합니다.':'2026년 이후 우승은 우승기록 시트에 기재된 감독·코치·선수에게 대회당 1회 반영합니다. 경기기록 최종일: '+esc(live.lastDate||'기록 없음')+'.')+'</p>'+(!archive&&!allTimeRows().length?'<p>2019~2025 자료가 아직 없습니다. 현재는 2026년 이후 기록만 표시합니다.</p>':'')+'</div>':'')+'<div class="at-filters" role="group" aria-label="역대기록 순위 기준">'+AT_METRICS.map(m=>'<button type="button" data-at-metric="'+m.key+'" aria-pressed="'+(m.key===atState.metric)+'">'+m.label+'</button>').join('')+'</div><label class="at-search">선수 이름 검색<input type="search" id="atSearch" placeholder="전체 역대 선수 검색" value="'+esc(atState.search)+'"></label><div id="atResults">'+atResultsHtml()+'</div><p class="at-footnote">동일 기록은 공동 순위(1·2·2·4), 동점 내 이름순으로 표시합니다. 상단은 정렬된 첫 3명입니다. 우승 합계는 리그 + FA컵 + 챔스이며 빈 우승 칸은 0회입니다. 기존 경기수·득점이 미입력이면 전체 누적도 —로 표시하고 2026년 이후분은 별도 안내합니다. 사진이 없거나 불러오지 못하면 이름 첫 글자를 표시합니다.</p>':'<div class="at-empty"><b>'+(archive?'2019~2025 역대기록이 없습니다.':'아직 등록된 기록이 없습니다.')+'</b><p>관리자 모드 → 데이터 관리에서 역대기록, 경기기록 또는 우승기록 시트가 포함된 엑셀을 업로드하세요.</p></div>');
 const warnings=[...(data?.warnings||[]),...(!archive?live.warnings:[])];
 if(!archive)renderAllTimeSeasonPanel(root);
 if(admin&&!archive){
  if(rows.length){
   const saveButton=document.createElement('button');
   saveButton.type='button';
   saveButton.className='btn primary at-save-poster';
   saveButton.dataset.exportIgnore='';
   saveButton.textContent='전체 역대기록 이미지 저장';
   saveButton.onclick=()=>atSaveRecordPoster(saveButton);
   root.querySelector('.at-season').before(saveButton);
  }
  const filters=root.querySelector('.at-filters');
  if(filters)filters.insertAdjacentHTML('beforebegin',atDraftExportHtml());
  else root.insertAdjacentHTML('beforeend',atDraftExportHtml());
 }
 if(admin&&warnings.length)root.insertAdjacentHTML('beforeend','<details class="at-audit"><summary>관리자 · 원본 수치 확인 '+warnings.length+'건</summary><ul>'+warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></details>');
 if(admin&&archive)root.insertAdjacentHTML('beforeend','<p class="at-admin-note">보관 자료 관리: 엑셀 역대기록 시트에 2019~2025 값만 입력해 재업로드하세요. 해당 시트가 없으면 기존 자료를 유지하고, 헤더만 있는 빈 시트는 보관 자료를 비웁니다. 내보내기도 보관 원본만 사용하므로 2026년 이후분이 중복 가산되지 않습니다.</p>');
}

/* Derive additions each time; never write combined totals into the archive. */
function atModernRecords(records=verifiedRecords()){
 const matchesById=new Map(),ambiguous=new Set(),warnings=[],players=new Map();let lastDate='';
 for(const m of records.matches||[]){
  const date=normDate(m.date),id=detailMatchKey(m.id),home=String(m.home||'').trim(),away=String(m.away||'').trim();
  if(!id||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'2026-01-01'||!home||!away)continue;
  const round=String(m.round||'').trim(),no=String(m.no||'').trim();
  const key=JSON.stringify([date,compCompact(m.comp),round,no,[home,away].sort(),round||no?'':id]);
  if(matchesById.has(id)&&matchesById.get(id).key!==key)ambiguous.add(id);
  matchesById.set(id,{key,date,teams:new Set([home,away])});
  if(date>lastDate)lastDate=date;
 }
 for(const id of ambiguous){matchesById.delete(id);warnings.push('경기ID '+id+'가 여러 경기에 연결되어 2026년 이후 집계에서 제외했습니다.');}
 const ensure=name=>{const key=normalizePlayerMatchKey(name);if(!players.has(key))players.set(key,{player:String(name).normalize('NFKC').trim(),games:0,goals:0});return players.get(key);};
 const resolve=r=>{const m=matchesById.get(detailMatchKey(r.id));return m&&m.teams.has(String(r.team||'').trim())?m:null;};
 const attendanceSeen=new Set();
 for(const r of records.attendance||[]){
  const m=resolve(r),name=normalizePlayerMatchKey(r.player);if(!m||!name||isOwnGoalPlayer(r.player))continue;
  const key=JSON.stringify([m.key,name]);if(attendanceSeen.has(key))continue;attendanceSeen.add(key);ensure(r.player).games++;
 }
 // First sum goal entries per imported match ID; duplicate aliases for the same
 // fixture are reconciled once, rather than counting the fixture twice.
 const goalsByFixture=new Map();
 for(const r of records.goals||[]){
  const m=resolve(r),name=normalizePlayerMatchKey(r.player),g=Number(r.g);if(!m||!name||isOwnGoalPlayer(r.player)||!Number.isSafeInteger(g)||g<=0)continue;
  const key=JSON.stringify([m.key,String(r.team||'').trim(),name]);if(!goalsByFixture.has(key))goalsByFixture.set(key,{player:r.player,counts:new Map()});
  const counts=goalsByFixture.get(key).counts,id=detailMatchKey(r.id);counts.set(id,(counts.get(id)||0)+g);
 }
 for(const item of goalsByFixture.values()){
  const values=[...item.counts.values()];ensure(item.player).goals+=Math.max(...values);
  if(new Set(values).size>1)warnings.push(item.player+' · 중복 경기의 득점값이 달라 큰 값 1건을 적용했습니다. 경기기록을 확인하세요.');
 }
 return {players,lastDate,warnings};
}
function atDisplayRows(live){
 if(atState.scope==='archive')return allTimeRows();
 return atCombinedRows(live);
}
function atCombinedRows(live){
 live=live||atModernRecords();const combined=new Map();
 for(const p of allTimeRows())combined.set(normalizePlayerMatchKey(p.player),{...p,baseGames:p.games,baseGoals:p.goals,addedGames:0,addedGoals:0});
 const ensure=(key,name)=>{
  if(!combined.has(key))combined.set(key,{player:name,joined:'',games:0,goals:0,baseGames:0,baseGoals:0,league:0,fa:0,champs:0,titles:0,career:'',photo:'',photoCutout:'',addedGames:0,addedGoals:0});
  return combined.get(key);
 };
 for(const [key,p] of live.players){
  const row=ensure(key,p.player);row.addedGames=p.games;row.addedGoals=p.goals;
  row.games=row.baseGames==null?null:row.baseGames+p.games;row.goals=row.baseGoals==null?null:row.baseGoals+p.goals;
 }
 for(const {field,people} of allTimeRecentChampionships()){
  if(!field)continue;
  for(const [key,name] of people){
   const row=ensure(key,name);
   row[field]++;
   row.titles++;
  }
 }
 return [...combined.values()];
}
function atMetricCell(p,key){
 if(atState.scope==='archive'||!['games','goals'].includes(key))return atValue(p[key]);
 const base=key==='games'?p.baseGames:p.baseGoals,added=key==='games'?p.addedGames:p.addedGoals;
 return '<b>'+atValue(p[key])+'</b><small class="at-breakdown">19~25 '+atValue(base)+'<br>26~ +'+atValue(added)+'</small>';
}

function atMedal(rank){
 const medals={1:['금메달','#d4aa3c','#fff0a0'],2:['은메달','#91a4b5','#e7eff6'],3:['동메달','#b97853','#f4c69f']},m=medals[rank];if(!m)return '';
 return '<svg class="at-medal" viewBox="0 0 32 40" role="img" aria-label="'+m[0]+'"><path d="M6 1h9l4 16-7 4z" fill="#183f65"/><path d="M17 1h9l-6 20-7-4z" fill="#3c8592"/><circle cx="16" cy="25" r="13" fill="'+m[1]+'"/><circle cx="16" cy="25" r="10" fill="none" stroke="'+m[2]+'" stroke-width="1.4"/><text x="16" y="30" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">'+rank+'</text></svg>';
}

/* Workbook-owned leadership history; independent of player membership and match filters. */
function validateLeadershipHeaders(headers){
 const h=headers.map(atHeader);
 if(!h.some(k=>['운영년도','운영연도'].includes(k))||!h.includes('기수')||!h.some(k=>/^이름\(직무\)\d*$/.test(k)))throw Error('역대 운영진: 운영년도, 기수, 이름(직무)1~8 열을 확인하세요.');
}
function leadershipPeriod(value){
 const text=String(value||'').normalize('NFKC').trim(),clean=text.replace(/\s|년/g,'').replace(/[～〜–—]/g,'~');
 const m=clean.match(/^((?:19|20|21)\d{2})(?:[~\-]((?:19|20|21)\d{2}|현재|진행중)?)?$/);
 if(!m)throw Error('역대 운영진 운영년도 형식 확인: '+text+' (예: 2024~2025, 2026~)');
 const start=Number(m[1]),open=/[~\-]/.test(clean)&&(!m[2]||['현재','진행중'].includes(m[2])),end=open?null:Number(m[2]||m[1]);
 if(end!==null&&end<start)throw Error('역대 운영진 종료년도가 시작년도보다 빠릅니다: '+text);
 return {period:text,start,end,open};
}
function applyLeadershipRows(objs){
 if(objs.length)validateLeadershipHeaders(Object.keys(objs[0]));
 const rows=[],seen=new Map();
 for(const o of objs){
  const columns=Object.keys(o).filter(k=>/^이름\(직무\)\d*$/.test(atHeader(k))).sort((a,b)=>num(a.match(/\d+$/)?.[0])-num(b.match(/\d+$/)?.[0]));
  const values=columns.map(k=>String(o[k]||'').normalize('NFKC').trim()).filter(Boolean);
  if(!values.length)continue; // Keep empty future placeholders in the export source, not in the dashboard.
  const term=String(pick(o,'기수')||'').trim();if(!term)throw Error('역대 운영진: 기수를 입력하세요.');
  const period=leadershipPeriod(pick(o,'운영년도','운영연도')),members=[],memberKeys=new Set();
  for(const value of values){
   const m=value.match(/^(.+?)\s*\(([^()]+)\)\s*$/);if(!m)throw Error('역대 운영진: 이름(직무) 형식으로 입력하세요 — '+term+' '+value);
   const player=m[1].trim(),role=m[2].trim(),key=normalizePlayerMatchKey(player)+'|'+role;
   if(!memberKeys.has(key)){memberKeys.add(key);members.push({player,role});}
  }
  const row={...period,term,members},key=period.start+'|'+term,signature=JSON.stringify(row);
  if(seen.has(key)){if(seen.get(key)!==signature)throw Error('역대 운영진의 같은 기수·시작년도에 서로 다른 내용이 있습니다: '+term);continue;}
  seen.set(key,signature);rows.push(row);
 }
 DB.settings=DB.settings||{};DB.settings.leadershipHistory={rows,sourceRows:objs,headers:objs.length?Object.keys(objs[0]):[],updatedAt:new Date().toISOString()};
 return rows.length;
}
function leadershipRows(){return Array.isArray(DB.settings?.leadershipHistory?.rows)?DB.settings.leadershipHistory.rows:[];}
function exportLeadershipSheet(){
 const data=DB.settings?.leadershipHistory||{},headers=data.headers?.length?data.headers:['운영년도','기수',...Array.from({length:8},(_,i)=>'이름(직무)'+(i+1))];
 return {name:'역대 운영진',head:headers.join(','),rows:(data.sourceRows||[]).map(r=>headers.map(k=>r[k]??''))};
}
function leadershipView(year=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()))){
 const rows=leadershipRows().slice().sort((a,b)=>b.start-a.start||num(b.term.replace(/\D/g,''))-num(a.term.replace(/\D/g,'')));
 const current=rows.find(r=>r.start<=year&&(r.end===null||r.end>=year))||null;
 return {year,current,rows:current?[current,...rows.filter(r=>r!==current)]:rows};
}
const LEADERSHIP_ROLE_ICONS={
 회장:'m3 7 4.5 4L12 4l4.5 7L21 7l-2 11H5L3 7Zm3 14h12',
 단장:'M3 7h18v13H3zM8 7V4h8v3M3 12h18m-11 0v2h4v-2',
 총감독:'M3 5h18v13H3zM8 18v3m8-3v3M7 14l4-4 3 2 3-4',
 감독:'M3 5h18v14H3zM12 5v14M3 9h3v6H3m18-6h-3v6h3M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 코치:'M14 5h6v6l-7 1-3 6a4 4 0 1 1-5-6l3-1 2-6h4Zm3 0v4m4-7h2',
 총무:'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5',
 부총무:'M6 3h12v18H6zm3 5h6m-6 4h4m-3 4 1.5 1.5L15 14',
 부회장:'M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Zm-3 9 2 2 4-4'
};
function leadershipRoleHtml(member){
 const role=String(member.role||''),key=role.normalize('NFKC').split(/[·/,&]/).map(value=>value.replace(/\s+/g,'')).find(value=>Object.hasOwn(LEADERSHIP_ROLE_ICONS,value));
 const path=LEADERSHIP_ROLE_ICONS[key]||'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a8 5 0 0 1 16 0v2';
 return '<span class="lh-role'+(key==='회장'?' is-president':'')+'"><svg class="lh-role-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+path+'"/></svg>'+esc(role)+'</span>';
}
function renderLeadership(){
 const root=document.getElementById('leadershipContent');if(!root)return;
 const view=leadershipView(),current=view.current,unique=new Set(view.rows.flatMap(r=>r.members.map(m=>normalizePlayerMatchKey(m.player))));
 document.getElementById('leadershipHeadDescription').textContent=current?
  current.period+' · '+current.term+' 운영진이 함께합니다.':'GGFC를 함께 만들어 온 역대 운영진을 소개합니다.';
 if(!view.rows.length){root.innerHTML='<div class="at-empty"><b>등록된 운영진 이력이 없습니다.</b><p>역대 운영진 시트가 포함된 통합 Excel을 업로드하면 표시됩니다.</p></div>';return;}
 const kpis=[['현재 운영기수',current?.term||'확인 필요'],['현재 운영진',current?current.members.length+'명':'—'],['운영 이력',view.rows.length+'개 기수'],['함께한 운영진',unique.size+'명']];
 root.innerHTML=(admin?'<div class="lh-kpis">'+kpis.map(([label,value])=>'<div><span>'+label+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div>':'')+'<div class="lh-history">'+view.rows.map(r=>{
  const active=r===current,status=active?'진행 중':r.start>view.year?'예정':'역대 운영진';
  return '<section class="lh-term '+(active?'is-current':'')+'"><header><div><span class="lh-term-label">'+esc(r.period)+'</span><h3>'+esc(r.term)+' 운영진</h3></div><span class="lh-status">'+status+'</span></header><div class="lh-members">'+r.members.map(m=>'<article class="lh-person">'+historicalPersonPhoto(m.player)+'<div>'+leadershipRoleHtml(m)+'<h4>'+esc(m.player)+'</h4></div></article>').join('')+'</div></section>';
 }).join('')+'</div>'+(admin?'<p class="note">역대 운영진 시트의 운영년도·기수·이름(직무)를 읽습니다. 사진은 선수명단과 역대기록의 동일 이름으로 연결합니다. 운영년도 2026~는 종료년도 미정이며 현재 연도에 해당하는 최신 기수를 진행 중으로 표시합니다. 명단이 없는 행은 표시하지 않습니다.</p>':'');
}
