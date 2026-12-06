/* Shared detail dialogs. Match-only layout and counters retain the existing calculation pipeline. */
let ggfcDetailState=null;
let ggfcDetailCloseTimer=0;
const MATCH_DETAIL_NAV_KEY='ggfcMatchDetail';
let matchDetailNavigation=null,matchDetailPendingBack=null,matchDetailNavigationSerial=0,matchDetailFromHistory=false;
const DETAIL_RECORD_KINDS=[['attendance','출석'],['goals','득점·도움'],['fouls','개인파울'],['saves','선방'],['moms','MOM']];
const COMPARE_ABILITIES=[['ovr','OVR'],['pac','PAC'],['sho','SHO'],['pas','PAS'],['dri','DRI'],['def','DEF'],['phy','PHY']];

function detailMatchKey(value){return String(value??'').trim();}
function detailResultLabel(result){return {W:'승',D:'무',L:'패'}[result]||'미확인';}
function detailMatchPoints(m,team){const r=matchResult(m,team);return r==='W'?3:r==='D'?1:0;}
function detailMatchRows(kind,m){
  const id=detailMatchKey(m.id);
  return id?(kind==='saves'?playerSaveRows():(verifiedRecords()[kind]||[])).filter(r=>detailMatchKey(r.id)===id):[];
}
function matchDetailData(m){
  const source=Object.fromEntries(DETAIL_RECORD_KINDS.map(([kind])=>[kind,detailMatchRows(kind,m)]));
  const validTeams=new Set([m.home,m.away].map(t=>String(t||'').trim()).filter(Boolean));
  const attendanceTeams=new Map();
  source.attendance.forEach(r=>{
    const name=String(r.player||'').trim(),team=String(r.team||'').trim();
    if(!name||!validTeams.has(team))return;
    if(!attendanceTeams.has(name))attendanceTeams.set(name,new Set());
    attendanceTeams.get(name).add(team);
  });
  const resolveTeam=(r,kind)=>{
    const explicit=String(r.team||'').trim();
    if(explicit)return validTeams.has(explicit)?explicit:'';
    // 팀파울 집계와 동일하게 소속팀이 명시되지 않은 개인파울은 별도 확인 대상으로 둔다.
    if(kind==='fouls')return '';
    const teams=attendanceTeams.get(String(r.player||'').trim());
    return teams?.size===1?[...teams][0]:'';
  };
  const applied=matchTeamFouls(m),unassigned=[];
  const teams=[m.home,m.away].map((team,index)=>{
    const members=new Map(),coaches=new Set(),assistants=new Set();
    const get=name=>{
      if(!members.has(name))members.set(name,{player:name,att:false,g:0,a:0,f:0,sv:0,mom:0,ownGoal:isOwnGoalPlayer(name)});
      return members.get(name);
    };
    const squad=squadAtMatch(m,team);
    (squad?.members||[]).forEach(r=>{get(r.player).squad=true;get(r.player).role=r.role;if(r.role==='감독')coaches.add(r.player);if(r.role==='코치')assistants.add(r.player);});
    DETAIL_RECORD_KINDS.forEach(([kind])=>source[kind].forEach(r=>{
      if(resolveTeam(r,kind)!==String(team||'').trim())return;
      const name=String(r.player||'').trim();if(!name)return;
      const row=get(name);
      if(kind==='attendance')row.att=true;
      if(kind==='goals'){row.g+=num(r.g);row.a+=num(r.a);}
      if(kind==='fouls')row.f+=num(r.fouls);
      if(kind==='saves'){row.sv+=num(r.saves);if(teamRecordValuePresent(r.saves))row.saveRecorded=true;}
      if(kind==='moms')row.mom+=num(r.mom);
    }));
    teamPlayerRecordLinks().matched.filter(r=>r.id===m.id&&r.team===team).forEach(r=>{const P=get(r.player);P.appFields=r.appFields||[];P.counterFields=r.counterFields||[];P.sharedRecordValues=r.sharedValues;['sot','keyPass','dribbleSuccess','defSuccess'].forEach(k=>{if(teamRecordValuePresent(r[k]))P[k]=num(P[k])+num(r[k]);});});
    members.forEach(r=>{
      r.keeperSource=matchCounterGoalkeeperSource(m,team,r.player);r.keeper=!!r.keeperSource;r.saveAllowed=matchCounterSaveAllowed(m,team,r.player);
      r.recordValues={sot:r.sot??null,keyPass:r.keyPass??null,dribbleSuccess:r.dribbleSuccess??null,defSuccess:r.defSuccess??null,saves:r.saveRecorded?r.sv:null};r.sharedRecordValues=r.sharedRecordValues||{...r.recordValues};
    });
    const rows=[...members.values()].sort((a,b)=>Number(a.ownGoal)-Number(b.ownGoal)||compareNamesKo(a.player,b.player));
    const totals=rows.reduce((sum,r)=>{
      for(const key of ['g','a','f','sv','mom','sot','keyPass','dribbleSuccess','defSuccess'])sum[key]=num(sum[key])+num(r[key]);
      if(r.att&&!r.ownGoal)sum.att++;
      if(r.ownGoal)sum.ownGoal+=r.g;
      return sum;
    },{att:0,g:0,a:0,f:0,sv:0,mom:0,ownGoal:0});
    return {team,rows,totals,coaches:[...coaches].sort(compareNamesKo),assistants:[...assistants].sort(compareNamesKo),squadDate:squad?.date||'',result:matchResult(m,team),points:detailMatchPoints(m,team),score:num(index===0?m.hs:m.as),rawFouls:exportAdditionalFouls(m,team),fouls:index===0?applied.home:applied.away,group:matchTeamGroup(m,team)};
  });
  DETAIL_RECORD_KINDS.forEach(([kind,label])=>source[kind].forEach(r=>{
    if(!resolveTeam(r,kind)||!String(r.player||'').trim())unassigned.push({kind,label,row:r});
  }));
  return {match:m,teams,unassigned};
}
function detailMetricGrid(items){
  return '<dl class="detail-metrics">'+items.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
}
function matchRecordRowAttrs(m,team,r){
  return ' data-match-record-row="'+esc(appTeamRecordKey(m,team,r.player))+'" data-match-record-player="'+esc(r.player)+'" data-match-record-team="'+esc(team)+'"';
}
function matchPlayerNameButton(m,team,row){
  const key=appTeamRecordKey(m,team,row.player);
  return '<button type="button" class="match-player-edit-trigger" data-match-player-edit="'+esc(key)+'" aria-label="'+esc(row.player+' 기록 보기')+'">'+esc(row.player)+'</button>';
}
function detailPlayerTable(team,m,counters){
  const players=team.rows.filter(r=>r.att&&!r.ownGoal);
  if(!players.length)return '<div class="detail-empty">이 경기에 출석한 선수가 없습니다.</div>';
  const records=window.GGFCMatchRecords;
  const hint=counters?'선수 이름을 눌러 기록을 수정하세요. 표는 좌우로 밀어 볼 수 있습니다.':'';
  const countKeys=['sot','keyPass','dribbleSuccess','defSuccess','saves'],otherKeys=['g','a','f','mom'];
  const title=teamDisplayName(team.team)+' 선수별 '+(counters?'경기 기록':'상세 기록');
  return (hint?'<p class="detail-scroll-hint">'+hint+'</p>':'')+'<div class="detail-table-wrap" tabindex="0" aria-label="'+esc(title)+' 표"><table class="detail-table"><caption class="detail-visually-hidden">'+esc(title)+'</caption><thead><tr><th scope="col">선수</th>'+
    (counters?'<th scope="col">유효슛</th><th scope="col">키패스</th><th scope="col" title="공을 소유한 채 상대를 제친 뒤 공격을 이어간 횟수">드리블 성공</th><th scope="col">수비성공</th><th scope="col">선방</th>':'')+
    '<th scope="col">득점</th><th scope="col">도움</th><th scope="col">개인파울</th><th scope="col">MOM</th><th scope="col">승점</th></tr></thead><tbody>'+players.map(r=>{
    const name=counters&&records?.canEdit(m,r)
      ? matchPlayerNameButton(m,team.team,r)
      : esc(r.player);
    const keeper=r.keeper?' <small class="match-keeper-badge" title="'+(r.keeperSource==='MATCH'?'경기 지정 골키퍼':'선수명단 골키퍼')+'">GK</small>':'';
    return '<tr'+(counters?matchRecordRowAttrs(m,team.team,r):'')+'><th scope="row" class="squad-present">'+name+keeper+
      (r.role&&r.role!=='선수'?' <small>('+esc(r.role)+')</small>':'')+'</th>'+
      (counters?countKeys.map(k=>'<td>'+(records?.cellHtml(m,team.team,r,k,false)??esc(r.recordValues[k]??'—'))+'</td>').join(''):'')+
      otherKeys.map(k=>'<td>'+r[k]+'</td>').join('')+'<td>'+team.points+'</td></tr>';
  }).join('')+'</tbody><tfoot><tr><th scope="row">합계</th>'+
    [...(counters?['sot','keyPass','dribbleSuccess','defSuccess','sv']:[]),...otherKeys].map(k=>'<td>'+players.reduce((sum,r)=>sum+num(r[k]),0)+'</td>').join('')+
    '<td>'+players.length*team.points+'</td></tr></tfoot></table></div>';
}
function detailUnassignedHtml(items){
  if(!items.length)return '';
  const contents=({kind,row:r})=>kind==='attendance'?'출석':kind==='goals'?'득점 '+num(r.g)+' · 도움 '+num(r.a):kind==='fouls'?'개인파울 '+num(r.fouls):kind==='saves'?'선방 '+num(r.saves):'MOM '+num(r.mom);
  return '<section class="detail-section"><h3>소속팀·선수 확인이 필요한 기록</h3><p class="detail-note">아래 기록은 팀이나 선수를 확정할 수 없어 선수별 표에 포함하지 않았습니다.</p><div class="detail-table-wrap"><table class="detail-table"><thead><tr><th>구분</th><th>등록팀</th><th>선수</th><th>기록</th></tr></thead><tbody>'+items.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+esc(x.row.team||'미등록')+'</td><td>'+esc(x.row.player||'미등록')+'</td><td>'+esc(contents(x))+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function matchYoutubeEmbedUrl(value){
  const safe=normalizeMatchYoutubeUrl(value);if(!safe)return '';
  const u=new URL(safe),parts=u.pathname.split('/').filter(Boolean);
  const id=u.hostname==='youtu.be'?parts[0]:u.pathname==='/watch'?u.searchParams.get('v'):parts[1];
  if(!/^[-_A-Za-z0-9]{11}$/.test(id||''))return '';
  const embed=new URL('https://www.youtube-nocookie.com/embed/'+id);
  embed.searchParams.set('playsinline','1');embed.searchParams.set('autoplay','0');
  const raw=u.searchParams.get('start')||u.searchParams.get('t')||new URLSearchParams(u.hash.slice(1)).get('t')||'';
  const time=raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  const seconds=/^\d+$/.test(raw)?Number(raw):time?Number(time[1]||0)*3600+Number(time[2]||0)*60+Number(time[3]||0):0;
  if(Number.isSafeInteger(seconds)&&seconds>0)embed.searchParams.set('start',String(seconds));
  return embed.href;
}
function matchYoutubeIframeHtml(url,number=''){
  const embed=matchYoutubeEmbedUrl(url);return embed?'<div class="match-youtube-player"><iframe class="match-youtube-frame" src="'+esc(embed)+'" title="유튜브 경기 영상'+number+'" width="800" height="450" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share" allowfullscreen></iframe></div>':'';
}
function matchVideoDockHtml(match){
  const videos=matchYoutubeUrls(match).filter(url=>matchYoutubeEmbedUrl(url));if(!videos.length)return '';
  return '<div class="match-video-dock" aria-label="고정 경기 영상">'+matchYoutubeIframeHtml(videos[0])+(videos.length>1?'<label class="match-video-picker">영상 선택<select data-match-video-select aria-label="경기 영상 선택">'+videos.map((url,i)=>'<option value="'+esc(url)+'">영상 '+(i+1)+'</option>').join('')+'</select></label>':'')+'</div>';
}
function matchYoutubeButtonsHtml(match,showPlayers=true){
  const urls=matchYoutubeUrls(match);if(!urls.length)return '';
  return '<section class="match-youtube-videos" aria-label="경기 영상">'+urls.map((url,i)=>{
    const embed=matchYoutubeEmbedUrl(url),number=urls.length>1?' '+(i+1):'';
    return '<div class="match-youtube-card">'+(showPlayers&&embed?matchYoutubeIframeHtml(url,number):'')+'<div class="match-youtube-actions"><a class="match-youtube-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="유튜브 경기 영상'+number+' 새 창에서 보기"><svg viewBox="0 0 24 18" aria-hidden="true"><rect x="1" y="1" width="22" height="16" rx="4" fill="currentColor"/><path d="m10 5 6 4-6 4z" fill="#cf233c"/></svg><span>유튜브에서 보기'+number+'</span></a></div></div>';
  }).join('')+'</section>';
}
function stopMatchYoutubePlayers(){
  document.querySelectorAll('#ggfcDetailBody .match-youtube-frame').forEach(frame=>frame.remove());
}
const matchLandscape=matchMedia('(orientation: landscape) and (min-width: 400px)');
const matchMobileLayout=matchMedia('(max-width: 820px), (orientation: landscape) and (max-height: 600px) and (pointer: coarse)');
function compactMatchRecords(hasVideo){
  return hasVideo&&matchLandscape.matches&&document.documentElement.classList.contains('ggfc-mobile');
}
function matchTeamPlayerListHtml(data){
  return '<div class="match-player-list" aria-label="팀별 경기 참석 선수">'+data.teams.map(team=>{
    const players=team.rows.filter(row=>row.att&&!row.ownGoal);
    return '<section><h3>'+teamChip(team.team)+'</h3>'+
      (players.length?players.map(row=>matchPlayerNameButton(data.match,team.team,row)).join(''):
      '<p class="detail-note">출석 선수 없음</p>')+'</section>';
  }).join('')+'</div>';
}
function matchDetailHtml(data){
  const video=matchVideoDockHtml(data.match);
  const divider='<div class="match-split-handle" role="separator" tabindex="0" aria-label="영상과 경기 기록 너비 조절" aria-orientation="vertical" aria-controls="matchRecordScroll" title="좌우로 드래그하여 너비 조절"><span aria-hidden="true">↔</span></div>';
  return video+divider+'<div class="match-record-scroll" id="matchRecordScroll" tabindex="0" aria-label="경기 결과와 선수별 기록">'+matchDetailRecordsHtml(data,'',compactMatchRecords(!!video))+'</div>';
}
function matchDetailPlayerEditorHtml(data,playerKey){
  if(!playerKey)return '';
  for(const team of data.teams){
    const row=team.rows.find(r=>appTeamRecordKey(data.match,team.team,r.player)===playerKey);
    if(row)return window.GGFCMatchRecords?.playerEditorHtml(data.match,team.team,row)||'';
  }
  return '';
}
function matchDetailRecordsHtml(data,playerKey,compact=false){
  const mobile=document.documentElement.classList.contains('ggfc-mobile'),editor=matchDetailPlayerEditorHtml(data,playerKey);
  if(mobile&&editor)return editor;
  if(compact)return matchTeamPlayerListHtml(data);
  const m=data.match,round=recordMatchRoundNumber(m),ground=matchGround(m);
  const meta=[normDate(m.date),matchCompetition(m),halfLabel(matchHalfKey(m)),round?round+'R':'',m.round,m.no,ground?ground+'구장':''].filter(Boolean);
  const summary='<div class="match-detail-summary"><div class="detail-match-meta">'+meta.map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>'+
    '<div class="detail-scoreboard">'+data.teams.map((t,i)=>
      (i===1?'<div class="detail-score"><b>'+num(m.hs)+' <span>:</span> '+num(m.as)+'</b>'+fixtureMomHtml(m)+'</div>':'')+
      '<div class="detail-score-team">'+fixtureLogoHtml(t.team)+'<strong>'+esc(teamDisplayName(t.team))+'</strong><span class="detail-team-result">'+detailResultLabel(t.result)+' · 승점 '+t.points+(t.group?' · '+esc(leagueGroupLabel(t.group)):'')+'</span>'+
      '<div class="detail-scorers"><span>득점자</span><b>'+(teamScorers(m,t.team,true)||'없음')+'</b></div></div>'
    ).join('')+'</div>'+matchYoutubeButtonsHtml(m,false)+(window.GGFCMatchRecords?.permissionMarkerHtml()||'')+(forfeitText(m)?'<p class="detail-notice">'+esc(forfeitText(m))+' · 승패와 승점은 몰수패 판정을 적용합니다.</p>':'');
  const teamSections=counters=>'<div class="detail-team-columns">'+data.teams.map(t=>{
    const opening='<section class="detail-section"><h3>'+teamChip(t.team)+'</h3>';
    return opening+'<p class="detail-note">감독: '+esc(t.coaches.join(', ')||'미등록')+' · 코치: '+esc(t.assistants.join(', ')||'미등록')+(t.squadDate?' · '+esc(t.squadDate)+' 스쿼드 기준':' · 해당 경기일 이전 팀스쿼드 없음')+'</p>'+detailMetricGrid([
      ['팀 득점',t.score],['도움',t.totals.a],['적용 팀파울',t.fouls],['개인파울 합계',t.totals.f],...(counters?[['선방',t.totals.sv]]:[]),['MOM',t.totals.mom]
    ])+'<p class="detail-foul-note">팀파울 = 개인파울 + 추가 파울 · 추가 파울 '+t.rawFouls+'</p>'+detailPlayerTable(t,m,counters)+(t.totals.ownGoal?'<p class="detail-note">자책골·베네핏 표기 '+t.totals.ownGoal+'골은 등록된 팀의 득점 기록에 포함됩니다.</p>':'')+
    (t.totals.g!==t.score?'<p class="detail-notice">팀 점수 '+t.score+'골 / 등록 득점자 합계 '+t.totals.g+'골</p>':'')+'</section>';
  }).join('')+'</div>';
  const otherRecords='<p class="detail-note">선수 기록표와 합계는 이 경기의 출석 명단을 기준으로 표시합니다.</p>'+detailUnassignedHtml(data.unassigned)+(m.memo||m.note?'<section class="detail-section"><h3>비고</h3><p class="detail-note detail-prewrap">'+esc([m.memo,m.note].filter(Boolean).join('\n'))+'</p></section>':'');
  const inputHeader='<p class="match-zero-guide">미기록은 기본 0회입니다. 모두 실제 0회이면 확정을 누른 뒤 공유 저장하세요. 기록이 있으면 횟수를 입력하고 공유 저장하세요.</p>';
  const start='<div class="match-player-records" tabindex="0" aria-label="양 팀 선수별 경기 기록">';
  return mobile?summary+'</div>'+start+inputHeader+teamSections(true)+otherRecords+'</div>':
    summary+'<div class="match-detail-readonly" aria-label="경기 상세 기록">'+teamSections(false)+otherRecords+'</div></div>'+
    start+(editor||matchTeamPlayerListHtml(data))+'</div>';
}
function matchDetailAttrs(m){
  if(!detailMatchKey(m.id))return '';
  const label=[m.date,m.no,teamDisplayName(m.home)+' 대 '+teamDisplayName(m.away),'경기 상세기록 보기'].filter(Boolean).join(' · ');
  return ' role="button" tabindex="0" data-match-detail-id="'+esc(detailMatchKey(m.id))+'" aria-haspopup="dialog" aria-label="'+esc(label)+'"';
}
function detailMotionEnabled(){return !matchMedia('(prefers-reduced-motion: reduce)').matches;}
function syncGGFCDetailViewport(){
  const dialog=document.getElementById('ggfcDetailDialog');if(!dialog?.open)return;
  dialog.style.setProperty('--ggfc-detail-viewport',Math.round(window.visualViewport?.height||innerHeight)+'px');
  const handle=dialog.querySelector('.match-split-handle');
  const bounds=handle&&matchSplitBounds(handle);
  if(matchSplitDrag&&bounds?.available!==matchSplitDrag.bounds.available)finishMatchSplitDrag();
  if(bounds)setMatchSplitAria(handle,bounds,bounds.ratio);
}
window.addEventListener('resize',syncGGFCDetailViewport,{passive:true});
window.visualViewport?.addEventListener('resize',syncGGFCDetailViewport,{passive:true});
function showGGFCDetail(kind,title,html,trigger){
  const dialog=document.querySelector('#ggfcDetailDialog'),wasOpen=dialog.open;
  finishMatchSplitDrag();
  clearTimeout(ggfcDetailCloseTimer);ggfcDetailCloseTimer=0;
  dialog.classList.remove('detail-leaving','detail-entering');
  if(!wasOpen)ggfcDetailState={kind,trigger:trigger||document.activeElement,overflow:document.body.style.overflow};
  else ggfcDetailState.kind=kind;
  dialog.classList.toggle('detail-match-fullscreen',kind==='match');
  if(kind!=='match')releaseMatchDetailNavigation();
  document.querySelector('#ggfcDetailTitle').textContent=title;
  const header=dialog.querySelector('.ggfc-detail-header'),body=document.querySelector('#ggfcDetailBody');
  if(header.parentElement!==dialog)dialog.prepend(header);
  body.classList.remove('detail-refreshing');body.innerHTML=html;body.scrollTop=0;
  if(kind==='match')body.querySelector('.match-video-dock')?.append(header);
  const close=dialog.querySelector('#ggfcDetailClose');
  close.setAttribute('aria-label',title+' 닫기');
  if(!wasOpen){dialog.showModal();document.body.style.overflow='hidden';}
  if(kind==='match'){
    rememberMatchDetailNavigation();
    const back=header.querySelector('[data-match-back]');
    (back.getClientRects().length?back:close).focus({preventScroll:true});
  }
  syncGGFCDetailViewport();
  if(detailMotionEnabled()){
    const target=wasOpen?body:dialog;void target.offsetWidth;
    target.classList.add(wasOpen?'detail-refreshing':'detail-entering');
  }
}
function finishGGFCDetailClose(){
  stopMatchYoutubePlayers();
  clearTimeout(ggfcDetailCloseTimer);ggfcDetailCloseTimer=0;
  const dialog=document.querySelector('#ggfcDetailDialog');
  dialog.classList.remove('detail-entering','detail-leaving');
  if(dialog.open)dialog.close();
  restoreGGFCDetailState();
}
function closeGGFCDetail(){
  const dialog=document.querySelector('#ggfcDetailDialog');
  if(!dialog.open||dialog.classList.contains('detail-leaving'))return;
  finishMatchSplitDrag();
  stopMatchYoutubePlayers();
  if(!detailMotionEnabled()){finishGGFCDetailClose();return;}
  dialog.classList.remove('detail-entering');dialog.classList.add('detail-leaving');
  // animationend 미발생 시에도 닫기와 스크롤 복원이 완료되도록 한다.
  ggfcDetailCloseTimer=setTimeout(finishGGFCDetailClose,260);
}

function openMatchDetail(id,trigger){
  const key=detailMatchKey(id),m=(verifiedRecords().matches||[]).find(x=>key&&detailMatchKey(x.id)===key);
  if(!m){toast('해당 경기 기록을 찾을 수 없습니다.');return false;}
  showGGFCDetail('match','경기 상세기록',matchDetailHtml(matchDetailData(m)),trigger);
  Object.assign(ggfcDetailState,{matchId:m.id,fixtureKey:verifiedFixtureKey(m),playerEditKey:'',playerListScroll:null});
  return true;
}
function matchRecordScrollAreas(panel){
  return [panel,...panel.querySelectorAll('.match-detail-summary,.match-player-records,.detail-table-wrap')];
}
function matchRecordScrollOffsets(panel){
  return matchRecordScrollAreas(panel).map(e=>[e.scrollLeft,e.scrollTop]);
}
function refreshMatchDetailRecords(offsets){
  if(ggfcDetailState?.kind!=='match')return;
  const m=verifiedRecords().matches.find(m=>verifiedFixtureKey(m)===ggfcDetailState.fixtureKey),panel=document.querySelector('#ggfcDetailBody .match-record-scroll');
  if(!panel)return;if(!m){closeGGFCDetail();return;}
  if(offsets===undefined)offsets=matchRecordScrollOffsets(panel);
  panel.innerHTML=matchDetailRecordsHtml(matchDetailData(m),ggfcDetailState.playerEditKey,compactMatchRecords(!!panel.parentElement.querySelector('.match-video-dock')));
  matchRecordScrollAreas(panel).forEach((e,i)=>{[e.scrollLeft,e.scrollTop]=offsets?.[i]||[0,0];});
}
function selectMatchPlayer(button){
  const panel=button.closest('.match-record-scroll'),state=ggfcDetailState;
  if(!panel||state?.kind!=='match')return;
  if(button.hasAttribute('data-match-player-edit')){
    state.playerListScroll=matchRecordScrollOffsets(panel);
    state.playerEditKey=button.dataset.matchPlayerEdit;
    const mobile=document.documentElement.classList.contains('ggfc-mobile');
    const [outer,summary]=state.playerListScroll;
    refreshMatchDetailRecords(mobile?null:[outer,summary]);
    const editor=panel.querySelector('.match-player-editor');
    if(!mobile)editor?.scrollIntoView({block:'nearest'});
    editor?.focus({preventScroll:true});
  }else{
    const playerKey=state.playerEditKey,offsets=state.playerListScroll;
    const mobile=document.documentElement.classList.contains('ggfc-mobile');
    if(!mobile&&offsets){
      const summary=panel.querySelector('.match-detail-summary');
      if(summary)offsets[1]=[summary.scrollLeft,summary.scrollTop];
    }
    state.playerEditKey='';state.playerListScroll=null;
    refreshMatchDetailRecords(offsets);
    const trigger=[...panel.querySelectorAll('[data-match-player-edit]')].find(el=>el.dataset.matchPlayerEdit===playerKey);
    trigger?.focus({preventScroll:true});
  }
}
let matchLayoutFrame=0;
function scheduleMatchLayoutRefresh(){
  if(ggfcDetailState?.kind!=='match'||matchLayoutFrame)return;
  matchLayoutFrame=requestAnimationFrame(()=>{
    matchLayoutFrame=0;
    const panel=document.querySelector('#ggfcDetailBody .match-record-scroll');
    if(!panel)return;
    const mobile=document.documentElement.classList.contains('ggfc-mobile');
    if(!mobile||!panel.querySelector('.match-player-editor'))refreshMatchDetailRecords();
    syncGGFCDetailViewport();
  });
}
matchMobileLayout.addEventListener('change',scheduleMatchLayoutRefresh);
matchLandscape.addEventListener('change',scheduleMatchLayoutRefresh);

let matchSplitDrag=null;
function matchSplitBounds(handle){
  if(!handle.offsetWidth)return null;
  const body=handle.parentElement,available=body.clientWidth-handle.offsetWidth;
  if(available<=0)return null;
  const styles=getComputedStyle(body);
  return {
    available,
    ratio:(handle.previousElementSibling||body.querySelector('.match-detail-summary')).offsetWidth/available,
    min:parseFloat(styles.getPropertyValue('--match-split-min-video'))/available,
    max:1-parseFloat(styles.getPropertyValue('--match-split-min-records'))/available
  };
}
function setMatchSplitAria(handle,bounds,ratio){
  handle.setAttribute('aria-valuemin',Math.round(bounds.min*100));
  handle.setAttribute('aria-valuemax',Math.round(bounds.max*100));
  handle.setAttribute('aria-valuenow',Math.round(ratio*100));
}
function resizeMatchSplit(handle,bounds,ratio){
  const next=Math.max(bounds.min,Math.min(bounds.max,ratio));
  handle.parentElement.style.setProperty('--match-split-ratio',next);
  setMatchSplitAria(handle,bounds,next);
}
function finishMatchSplitDrag(event){
  if(!matchSplitDrag||(event&&event.pointerId!==matchSplitDrag.id))return;
  const {handle,id}=matchSplitDrag;
  matchSplitDrag=null;
  handle.parentElement?.classList.remove('match-split-dragging');
  if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
}
function rememberMatchDetailNavigation(){
  if(matchDetailNavigation||matchDetailPendingBack)return;
  const token=Date.now()+'-'+(++matchDetailNavigationSerial);history.pushState({...history.state,[MATCH_DETAIL_NAV_KEY]:token},'',location.href);matchDetailNavigation=token;matchDetailFromHistory=false;
}
function releaseMatchDetailNavigation(){
  const token=matchDetailNavigation;matchDetailNavigation=null;
  if(!matchDetailFromHistory&&token&&history.state?.[MATCH_DETAIL_NAV_KEY]===token){matchDetailPendingBack=token;history.back();}
  matchDetailFromHistory=false;
}
window.addEventListener('popstate',e=>{
  if(matchDetailPendingBack){matchDetailPendingBack=null;if(ggfcDetailState?.kind==='match'&&document.getElementById('ggfcDetailDialog').open)rememberMatchDetailNavigation();}
  else if(matchDetailNavigation&&e.state?.[MATCH_DETAIL_NAV_KEY]!==matchDetailNavigation){matchDetailFromHistory=true;closeGGFCDetail();}
  if(!matchDetailNavigation&&history.state?.[MATCH_DETAIL_NAV_KEY]){const state={...history.state};delete state[MATCH_DETAIL_NAV_KEY];history.replaceState(state,'');}
});

function comparisonScope(){
  const list=uniqueRecordMatches(chemMatches());
  const dates=list.map(m=>normDate(m.date)).filter(Boolean).sort();
  return {list,start:dates[0]||'',end:dates[dates.length-1]||'',label:[chemYear==='ALL'?'전체 연도':chemYear+'년',comp==='ALL'?'전체 대회':comp,seasonYear!=='ALL'?seasonLabel():''].filter(Boolean).join(' · ')};
}
function playerComparisonData(a,b){
  const scope=comparisonScope(),stats=queryPlayerStats(scope.list),cutoff=scope.end,year=cutoff.slice(0,4);
  const draftNames=draftPlayerNameSet(year),abilityOn=abilitySystemEnabled(),half=year?abilityHalfForDate(year,cutoff):'';
  const players=[a,b].map(name=>{
    const stat=stats.find(p=>p.player===name)||{player:name,mainTeam:'',att:0,w:0,d:0,l:0,g:0,a:0,f:0,sv:0,mom:0,pts:0,teamGames:0,attendanceRate:0,winRate:0};
    const draft=draftPlayerVisible(name,draftNames);
    const ability=abilityOn&&cutoff&&draft?playerAbilityRecordAtDate(name,year,half,cutoff,true):null;
    return {name,stat,roster:selectPlayerRoster(name,year)||{},ability,abilityNote:!abilityOn?'능력치 시스템 꺼짐':!cutoff?'기준 경기 없음':!draft?'Draft 미등록':'누적 능력치'};
  });
  return {scope,players,cutoff,year,pair:pairStats(a,b,scope.list)};
}
function comparisonRow(label,a,b,options={}){
  const available=v=>v!==null&&v!==undefined&&Number.isFinite(Number(v));
  const format=v=>available(v)?(options.decimals!==undefined?Number(v).toFixed(options.decimals):String(v))+(options.unit||''):'—';
  const max=options.max||Math.max(1,available(a)?Number(a):0,available(b)?Number(b):0);
  const width=v=>available(v)?Math.max(0,Math.min(100,Number(v)/max*100)):0;
  const equal=available(a)&&available(b)&&Number(a)===Number(b),diff=available(a)&&available(b)?Math.round((Number(a)-Number(b))*100)/100:null;
  const suffix=options.unit==='%'?'%p':(options.unit||'');
  const summary=diff===null?'':equal?'동일':'기준 '+(diff>0?'+':'')+diff+suffix;
  return '<div class="compare-row"><div class="compare-value base"><b>'+format(a)+'</b><span class="compare-track" aria-hidden="true"><i style="width:'+width(a)+'%"></i></span></div><div class="compare-label"><strong>'+esc(label)+'</strong><small>'+esc(summary)+'</small></div><div class="compare-value other"><b>'+format(b)+'</b><span class="compare-track" aria-hidden="true"><i style="width:'+width(b)+'%"></i></span></div></div>';
}
function comparisonRadar(players){
  const keys=COMPARE_ABILITIES.slice(1),cx=160,cy=155,r=100;
  const point=(i,f)=>{const theta=-Math.PI/2+i*Math.PI/3;return [cx+Math.cos(theta)*r*f,cy+Math.sin(theta)*r*f];};
  const polygon=f=>keys.map((_,i)=>point(i,f).join(',')).join(' ');
  let shapes=[.25,.5,.75,1].map(f=>'<polygon class="compare-radar-grid" points="'+polygon(f)+'" fill="none" stroke="#d6e0ec" stroke-width="1"/>').join('');
  shapes+=keys.map(([key,label],i)=>{const [x,y]=point(i,1),[lx,ly]=point(i,1.27);return '<line class="compare-radar-grid" x1="'+cx+'" y1="'+cy+'" x2="'+x+'" y2="'+y+'" stroke="#d6e0ec"/><text x="'+lx+'" y="'+ly+'" text-anchor="middle" dominant-baseline="middle" fill="#405875" font-size="12" font-weight="750">'+label+'</text>';}).join('');
  players.forEach((p,index)=>{
    if(!p.ability)return;
    const color=index===0?'#245a93':'#cf2947',points=keys.map(([key],i)=>point(i,Math.max(0,Math.min(100,Math.floor(num(p.ability[key]))))/100).join(',')).join(' ');
    shapes+='<polygon class="'+(index===0?'compare-radar-base':'compare-radar-other')+'" points="'+points+'" fill="'+color+'" fill-opacity=".12" stroke="'+color+'" stroke-width="2.2"'+(index===1?' stroke-dasharray="6 3"':'')+'><title>'+esc(p.name)+'</title></polygon>';
  });
  return '<svg class="compare-radar" viewBox="0 0 320 310" role="img" aria-label="'+esc(players[0].name+'와 '+players[1].name+'의 6개 능력치 비교, 0부터 100')+'">'+shapes+'</svg>';
}
function comparisonPairHtml(data){
  const {tog,vs}=data.pair,[a,b]=data.players;
  const matchRows=(rows,opposed)=>rows.length?'<div class="detail-table-wrap"><table class="detail-table"><thead><tr><th>날짜 / 경기</th><th>대진 / 스코어</th><th>기준 선수 결과</th><th>'+esc(a.name)+' 득점</th><th>'+esc(b.name)+' 득점</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.m.date)+'<small>'+esc([matchCompetition(x.m),x.m.no,x.m.round].filter(Boolean).join(' · '))+'</small></td><td>'+esc(teamDisplayName(x.m.home))+' '+num(x.m.hs)+' : '+num(x.m.as)+' '+esc(teamDisplayName(x.m.away))+'</td><td>'+detailResultLabel(x.r)+'</td><td>'+num(x.ag)+'</td><td>'+num(x.bg)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="detail-empty">'+(opposed?'맞대결':'같은 팀 출석')+' 기록이 없습니다.</p>';
  return '<section class="detail-section"><h3>함께 뛴 경기와 맞대결</h3><div class="compare-pair-grid"><div><h4>같은 팀 출석</h4><b>'+tog.p+'경기</b><p>'+tog.w+'승 '+tog.d+'무 '+tog.l+'패 · 승률 '+(tog.p?pct(tog.w,tog.p)+'%':'—')+'</p><p>'+esc(a.name)+' '+tog.ag+'골 / '+esc(b.name)+' '+tog.bg+'골</p></div><div><h4>서로 다른 팀 출석</h4><b>'+vs.p+'경기</b><p>'+esc(a.name)+' '+vs.aw+'승 · 무 '+vs.d+' · '+esc(b.name)+' '+vs.bw+'승</p><p>'+esc(a.name)+' '+vs.ag+'골 / '+esc(b.name)+' '+vs.bg+'골</p></div></div><details class="compare-match-list"><summary>같은 팀 출석 경기 전체 '+tog.p+'건</summary>'+matchRows(tog.rows,false)+'</details><details class="compare-match-list"><summary>맞대결 경기 전체 '+vs.p+'건</summary>'+matchRows(vs.rows,true)+'</details></section>';
}
function playerComparisonHtml(data){
  const [a,b]=data.players,sa=a.stat,sb=b.stat;
  const metrics=[['경기수','att','경기'],['승','w','승'],['무','d','무'],['패','l','패'],['득점','g','골'],['도움','a','회'],['개인파울','f','회'],['MOM','mom','회'],['승점','pts','점']];
  const controls=analysisPlayerControls(data.players,'compare'),identity=analysisPlayerIdentity(data.players,data.year);
  const rate=(p,key,denominator)=>denominator?num(p[key]):null;
  const perGame=(p,key)=>p.att?num(p[key])/p.att:null;
  const stats=metrics.map(([label,key,unit])=>comparisonRow(label,num(sa[key]),num(sb[key]),{unit})).join('')+
    comparisonRow('득점+도움',sa.g+sa.a,sb.g+sb.a,{unit:'회'})+
    comparisonRow('경기당 득점',perGame(sa,'g'),perGame(sb,'g'),{decimals:2})+
    comparisonRow('경기당 도움',perGame(sa,'a'),perGame(sb,'a'),{decimals:2})+
    comparisonRow('경기당 파울',perGame(sa,'f'),perGame(sb,'f'),{decimals:2})+
    comparisonRow('승률',rate(sa,'winRate',sa.att),rate(sb,'winRate',sb.att),{unit:'%',max:100})+
    comparisonRow('출석률',rate(sa,'attendanceRate',sa.teamGames),rate(sb,'attendanceRate',sb.teamGames),{unit:'%',max:100});
  const abilities=COMPARE_ABILITIES.map(([key,label])=>comparisonRow(label,a.ability?Math.floor(num(a.ability[key])):null,b.ability?Math.floor(num(b.ability[key])):null,{max:100})).join('');
  return controls+'<p class="detail-scope"><b>'+esc(data.scope.label)+'</b><span>'+esc(data.scope.start)+' ~ '+esc(data.scope.end)+' · 조회 경기 '+data.scope.list.length+'경기</span></p>'+identity+
    '<section class="detail-section"><h3>누적 경기 기록 비교</h3><p class="detail-note">두 선수에게 동일한 조회 기간을 적용합니다. 가운데 차이는 기준 선수 값에서 상대 선수 값을 뺀 수치입니다.</p><div class="compare-stat-columns">'+stats+'</div><p class="detail-note">출석률: 주 소속팀 경기수 대비 출석 · '+esc(a.name)+' '+sa.att+'/'+sa.teamGames+'경기 / '+esc(b.name)+' '+sb.att+'/'+sb.teamGames+'경기. 경기수는 출석 명단 기준입니다.</p></section>'+
    '<section class="detail-section"><h3>능력치 비교</h3><p class="detail-note">'+esc(data.cutoff||'기준일 없음')+' 기준 · 능력치는 기존 시스템의 누적값입니다. 경기기록의 조회 대회와 별도로 전체 기록을 반영합니다.</p><div class="compare-ability-layout"><div>'+comparisonRadar(data.players)+'<p class="compare-radar-legend"><span class="base">실선 · '+esc(a.name)+'</span><span class="other">점선 · '+esc(b.name)+'</span></p></div><div>'+abilities+'</div></div><p class="detail-note">'+data.players.map(p=>esc(p.name)+': '+esc(p.abilityNote)).join(' / ')+'</p></section>'+analysisEventsHtml(data)+comparisonPairHtml(data);
}
function coupleScoreBreakdown(rate,attendance,gpg,bonus=0){
  const winPoints=num(rate)*.5,attendancePoints=num(attendance)*.3,goalPoints=Math.min(num(gpg)*33,100)*.2;
  const baseTotal=winPoints+attendancePoints+goalPoints,recordPoints=Math.min(Math.max(0,100-baseTotal),Math.max(0,Math.min(8,num(bonus)))),total=Math.min(100,baseTotal+recordPoints);
  return {winPoints,attendancePoints,goalPoints,baseTotal,recordPoints,total,score:Math.round(total)};
}
function analysisPlayerControls(players,prefix){
 const names=chemPlayers(),listId=prefix+'PlayerNames',input=(id,value)=>'<input type="text" id="'+id+'" value="'+esc(value)+'" list="'+listId+'" autocomplete="off" placeholder="선수 이름 입력" data-analysis-input="'+prefix+'">';
 return '<div class="compare-controls"><label>기준 선수'+input(prefix+'BasePlayer',players[0].name)+'</label><label>상대 선수'+input(prefix+'OtherPlayer',players[1].name)+'</label><button type="button" class="btn primary" id="'+prefix+'Refresh">'+(prefix==='couple'?'분석 적용':'비교 적용')+'</button><button type="button" class="btn" id="'+prefix+'Swap">선수 바꾸기 ⇄</button><datalist id="'+listId+'">'+names.map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist></div><p class="detail-note">이름을 입력한 뒤 Enter 또는 적용 버튼을 누르세요. 이름 일부가 한 선수와만 일치하면 자동 선택합니다.</p>';
}
function analysisTypedName(value){
 const key=normalizePlayerMatchKey(value),names=chemPlayers();if(!key)return '';
 const exact=names.find(n=>normalizePlayerMatchKey(n)===key);if(exact)return exact;
 const hits=names.filter(n=>normalizePlayerMatchKey(n).includes(key));return hits.length===1?hits[0]:'';
}
function analysisEventStats(list,names){
 const allowed=new Set(analysisAttendance(list).map(r=>JSON.stringify([String(r.id),r.team,normalizePlayerMatchKey(r.player)]))),result={};
 const rows=teamPlayerRecordLinks().matched,saves=playerSaveRows();
 names.forEach(name=>{const out={};for(const key of ['sot','keyPass','defSuccess','saves']){
 const entries=(key==='saves'?saves:rows).filter(r=>normalizePlayerMatchKey(r.player)===normalizePlayerMatchKey(name)&&allowed.has(JSON.stringify([String(r.id),r.team,normalizePlayerMatchKey(r.player)]))&&r[key]!==null&&r[key]!==undefined);
 const count=new Set(entries.map(r=>String(r.id))).size,total=entries.reduce((v,r)=>v+num(r[key]),0);out[key]={total:count?total:null,games:count,perGame:count?total/count:null};}result[name]=out;});return result;
}
function analysisEventsHtml(data,paired=false){
 const names=data.players.map(p=>p.name),list=paired?data.pair.tog.rows.map(r=>r.m):data.scope.list,stats=analysisEventStats(list,names);
 return '<section class="detail-section"><h3>'+ (paired?'같은 팀 동행':'조회기간')+' · 신규 기록 비교</h3><p class="detail-note">유효슛·키패스·수비성공은 앱 공유 카운트, 선방은 연결된 선방 기록을 사용합니다. 빈칸은 미기록(—)이며 기록된 0회와 구분합니다. 평균 분모는 해당 항목을 기록한 경기 수입니다.'+(paired?' 두 선수가 같은 경기·같은 팀으로 함께 출석한 경기만 포함합니다.':'')+'</p><div class="compare-stat-columns">'+[['sot','유효슛'],['keyPass','키패스'],['defSuccess','수비성공'],['saves','선방']].map(([k,label])=>{const a=stats[names[0]][k],b=stats[names[1]][k];return comparisonRow(label+' 합계',a.total,b.total,{unit:'회'})+comparisonRow(label+' 기록 경기',a.games,b.games,{unit:'경기'})+comparisonRow(label+' / 기록 경기',a.perGame,b.perGame,{decimals:2});}).join('')+'</div></section>';
}
function analysisPlayerIdentity(players,year){
  return '<div class="compare-players">'+players.map((p,i)=>'<div class="compare-player '+(i?'other':'base')+'"><span class="compare-role">'+(i?'상대 선수':'기준 선수')+'</span>'+playerFaceChip(p.name,true,year)+'<p>'+esc(teamDisplayName(p.stat.mainTeam||p.roster.team||'소속 미등록'))+' · '+esc(p.roster.pos||'포지션 미등록')+'</p></div>').join('')+'</div>';
}
function coupleAnalysisData(a,b){
  const scope=comparisonScope(),stats=queryPlayerStats(scope.list),year=scope.end.slice(0,4);
  const players=[a,b].map((name,i)=>{
    const analysis=chemistry(name,scope.list),partner=i===0?b:a,relation=analysis.mates.find(p=>p.name===partner)||null;
    const parts=relation?coupleScoreBreakdown(relation.rate,relation.att,relation.gpg,relation.recordBonus):null;
    return {name,partner,analysis,relation,parts,stat:stats.find(p=>p.player===name)||{},roster:selectPlayerRoster(name,year)||{}};
  });
  return {scope,players,year,pair:pairStats(a,b,scope.list)};
}
function coupleScoreCard(p,index){
  const parts=p.parts,components=[['winPoints','승률',50],['attendancePoints','동행 비율',30],['goalPoints','득점',20],['recordPoints','신규 기록',8]];
  const amount=key=>parts?Number(parts[key]).toFixed(2):'—';
  const change=p.relation?p.relation.diff:null;
  return '<article class="couple-score-card '+(index?'other':'base')+'"><h3>'+esc(p.name)+' 기준</h3><div class="couple-score-total"><b>'+(parts?parts.score:'—')+'</b><span>/ 100점</span></div>'+
    '<p class="detail-note">'+(p.relation?'같은 팀 '+p.relation.p+'경기 · 전체 출석 '+p.analysis.base+'경기':'같은 팀 출석 기록이 없어 점수를 산출하지 않습니다.')+'</p>'+
    '<div class="couple-score-bar" aria-hidden="true">'+components.map(([key])=>'<i class="'+key+'" style="width:'+(parts?parts[key].toFixed(2):0)+'%"></i>').join('')+'</div>'+
    '<dl class="couple-components">'+components.map(([key,label,max])=>'<div><dt><span class="couple-key '+key+'"></span>'+label+'</dt><dd>'+amount(key)+' <small>/ '+max+'점</small></dd></div>').join('')+'</dl>'+
    '<p class="couple-score-insight">'+(change===null?'함께 뛴 경기가 등록되면 득점 변화를 분석합니다.':'동행 시 경기당 '+p.relation.gpg.toFixed(2)+'골 · 전체 평균 '+p.analysis.baseGpg.toFixed(2)+'골<br>전체 평균 대비 <b>'+(change>0?'+':'')+change.toFixed(2)+'골/경기</b>')+'</p></article>';
}
function coupleAnalysisHtml(data){
  const [a,b]=data.players,relation=(p,key)=>p.relation?p.relation[key]:null,part=(p,key)=>p.parts?p.parts[key]:null;
  const rows=[
    comparisonRow('동행 경기',relation(a,'p'),relation(b,'p'),{unit:'경기'}),
    comparisonRow('전체 출석',a.analysis.base,b.analysis.base,{unit:'경기'}),
    comparisonRow('동행 승률',relation(a,'rate'),relation(b,'rate'),{unit:'%',max:100}),
    comparisonRow('동행 비율',relation(a,'att'),relation(b,'att'),{unit:'%',max:100}),
    comparisonRow('전체 출석경기 득점',a.analysis.baseGoals,b.analysis.baseGoals,{unit:'골'}),
    comparisonRow('같은 팀 동행 득점',relation(a,'tg'),relation(b,'tg'),{unit:'골'}),
    comparisonRow('동행 경기당 득점',relation(a,'gpg'),relation(b,'gpg'),{decimals:2}),
    comparisonRow('승률 기여',part(a,'winPoints'),part(b,'winPoints'),{unit:'점',decimals:2,max:50}),
    comparisonRow('동행 비율 기여',part(a,'attendancePoints'),part(b,'attendancePoints'),{unit:'점',decimals:2,max:30}),
    comparisonRow('득점 기여',part(a,'goalPoints'),part(b,'goalPoints'),{unit:'점',decimals:2,max:20}),
    comparisonRow('커플점수',a.parts?a.parts.score:null,b.parts?b.parts.score:null,{unit:'점',max:100})
  ].join('');
  return analysisPlayerControls(data.players,'couple')+'<p class="detail-scope"><b>'+esc(data.scope.label)+'</b><span>'+esc(data.scope.start)+' ~ '+esc(data.scope.end)+' · 조회 경기 '+data.scope.list.length+'경기</span></p>'+analysisPlayerIdentity(data.players,data.year)+
    '<p class="detail-note">베스트 커플과 같은 계산식입니다. 동행 비율과 본인 득점을 각 선수 기준으로 계산하므로 두 점수는 다를 수 있습니다.</p>'+
    '<div class="couple-score-grid">'+data.players.map(coupleScoreCard).join('')+'</div>'+
    '<section class="detail-section"><h3>커플점수 구성 비교</h3><p class="detail-note">전체 출석경기 득점은 위 조회기간의 전체 출석경기 기준입니다. 같은 팀 동행 득점은 경기일에 적용되는 팀스쿼드와 시작일을 확인하여 두 선수가 같은 경기·같은 팀으로 함께 출석한 경기만 합산하며, 상대팀으로 만난 경기와 단독 출석경기는 제외합니다. 승률·득점 기여는 동행 경기로 계산하고, 동행 비율의 분모는 맞대결을 포함한 전체 출석 경기입니다.</p><div class="compare-stat-columns">'+rows+'</div></section>'+
    '<section class="detail-section couple-formula">'+newRecordMethodHtml()+'<h3>기본 점수 계산 기준</h3><ol><li><b>승률 기여, 최대 50점</b> = 동행 승률(%) × 0.5</li><li><b>동행 비율 기여, 최대 30점</b> = (동행 경기 ÷ 해당 선수의 전체 출석 경기 × 100) × 0.3</li><li><b>득점 기여, 최대 20점</b> = min(동행 경기당 본인 득점 × 33, 100) × 0.2</li></ol><p class="detail-note">기존 베스트 커플과 동일하게 승률·동행 비율은 소수 첫째 자리, 경기당 득점은 소수 둘째 자리 값을 사용합니다. 기본 기여 점수와 신규 보너스를 합하고 100점 상한 적용 후 정수로 반올림합니다.</p></section>'+analysisEventsHtml(data,true)+comparisonPairHtml(data);
}
function openCoupleAnalysis(a=chemSel,b=chemOther,trigger){
  const names=chemPlayers();
  if(!a||!b||a===b||!names.includes(a)||!names.includes(b)){toast('기준 선수와 서로 다른 상대 선수를 선택하세요.');return false;}
  showGGFCDetail('couple','커플점수 분석',coupleAnalysisHtml(coupleAnalysisData(a,b)),trigger);return true;
}
function applyCoupleAnalysis(swap=false){
  const left=document.querySelector('#coupleBasePlayer'),right=document.querySelector('#coupleOtherPlayer');
  const a=analysisTypedName(swap?right.value:left.value),b=analysisTypedName(swap?left.value:right.value);
  if(openCoupleAnalysis(a,b)){
    chemSel=a;chemOther=b;renderChem();
    document.querySelector(swap?'#coupleSwap':'#coupleRefresh').focus({preventScroll:true});
  }
}

function updateChemCompareButton(){
  const button=document.querySelector('#chemCompareOpen');if(!button)return;
  const names=chemPlayers(),valid=chemSel&&chemOther&&chemSel!==chemOther&&names.includes(chemSel)&&names.includes(chemOther);
  button.disabled=!valid;
  const coupleButton=document.querySelector('#chemCoupleOpen');if(coupleButton)coupleButton.disabled=!valid;
  const note=document.querySelector('#chemCompareNote');
  if(note)note.textContent=valid?'선수 비교 분석 또는 커플점수 분석을 선택해 별도 창에서 확인하세요.':'기준 선수와 다른 상대 선수를 선택하면 비교할 수 있습니다.';
}
function openPlayerComparison(a=chemSel,b=chemOther,trigger){
  const names=chemPlayers();
  if(!a||!b||a===b||!names.includes(a)||!names.includes(b)){toast('기준 선수와 서로 다른 상대 선수를 선택하세요.');return false;}
  const data=playerComparisonData(a,b);
  showGGFCDetail('comparison','선수 비교 분석',playerComparisonHtml(data),trigger);return true;
}
function applyPlayerComparison(swap=false){
  const left=document.querySelector('#compareBasePlayer'),right=document.querySelector('#compareOtherPlayer');
  const a=analysisTypedName(swap?right.value:left.value),b=analysisTypedName(swap?left.value:right.value);
  if(openPlayerComparison(a,b)){
    chemSel=a;chemOther=b;renderChem();
    document.querySelector(swap?'#compareSwap':'#compareRefresh').focus({preventScroll:true});
  }
}

document.addEventListener('click',e=>{
  if(e.target.closest('[data-match-back]')){closeGGFCDetail();return;}
  const player=e.target.closest('[data-match-player-edit],[data-match-player-list]');
  if(player){selectMatchPlayer(player);return;}
  const match=e.target.closest('[data-match-detail-id]');
  if(match){e.preventDefault();openMatchDetail(match.dataset.matchDetailId,match);return;}
  if(e.target.closest('#chemCompareOpen')){openPlayerComparison(chemSel,chemOther,document.querySelector('#chemCompareOpen'));return;}
  if(e.target.closest('#chemCoupleOpen')){openCoupleAnalysis(chemSel,chemOther,document.querySelector('#chemCoupleOpen'));return;}
  if(e.target.closest('#coupleRefresh')){applyCoupleAnalysis();return;}
  if(e.target.closest('#coupleSwap')){applyCoupleAnalysis(true);return;}
  if(e.target.closest('#compareRefresh')){applyPlayerComparison();return;}
  if(e.target.closest('#compareSwap')){applyPlayerComparison(true);return;}
  if(e.target.closest('#ggfcDetailClose'))closeGGFCDetail();
});
document.addEventListener('keydown',e=>{
  if(e.repeat||!['Enter',' '].includes(e.key))return;
  const card=e.target.closest('[data-match-detail-id][role="button"]');
  if(card&&e.target===card){e.preventDefault();openMatchDetail(card.dataset.matchDetailId,card);}
});
const ggfcDetailDialog=document.querySelector('#ggfcDetailDialog');
const ggfcDetailBody=document.querySelector('#ggfcDetailBody');
ggfcDetailBody.addEventListener('pointerdown',e=>{
  const handle=e.target.closest('.match-split-handle');
  if(!handle||matchSplitDrag||!e.isPrimary||e.button!==0)return;
  const bounds=matchSplitBounds(handle);
  if(!bounds)return;
  handle.setPointerCapture(e.pointerId);
  matchSplitDrag={handle,id:e.pointerId,startX:e.clientX,bounds};
  ggfcDetailBody.classList.add('match-split-dragging');
  e.preventDefault();
});
ggfcDetailBody.addEventListener('pointermove',e=>{
  const drag=matchSplitDrag;
  if(drag?.id!==e.pointerId)return;
  resizeMatchSplit(drag.handle,drag.bounds,drag.bounds.ratio+(e.clientX-drag.startX)/drag.bounds.available);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])ggfcDetailBody.addEventListener(event,finishMatchSplitDrag);
ggfcDetailBody.addEventListener('keydown',e=>{
  if(!e.target.matches('.match-split-handle')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  const bounds=matchSplitBounds(e.target);
  if(!bounds)return;
  const next=e.key==='Home'?bounds.min:e.key==='End'?bounds.max:bounds.ratio+(e.key==='ArrowLeft'?-.05:.05);
  e.preventDefault();
  resizeMatchSplit(e.target,bounds,next);
});
ggfcDetailDialog.addEventListener('cancel',e=>{e.preventDefault();closeGGFCDetail();});
ggfcDetailDialog.addEventListener('animationend',e=>{
  if(e.target!==ggfcDetailDialog)return;
  if(e.animationName==='ggfc-detail-out'&&ggfcDetailDialog.classList.contains('detail-leaving'))finishGGFCDetailClose();
  if(e.animationName==='ggfc-detail-in')ggfcDetailDialog.classList.remove('detail-entering');
});
ggfcDetailDialog.addEventListener('click',e=>{
  if(e.target!==ggfcDetailDialog)return;
  const bounds=ggfcDetailDialog.getBoundingClientRect();
  if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)closeGGFCDetail();
});
function restoreGGFCDetailState(){
  finishMatchSplitDrag();
  stopMatchYoutubePlayers();
  clearTimeout(ggfcDetailCloseTimer);ggfcDetailCloseTimer=0;
  ggfcDetailDialog.classList.remove('detail-entering','detail-leaving');
  document.querySelector('#ggfcDetailBody').classList.remove('detail-refreshing');
  ggfcDetailDialog.style.removeProperty('--ggfc-detail-viewport');
  ggfcDetailDialog.classList.remove('detail-match-fullscreen');
  const header=ggfcDetailDialog.querySelector('.ggfc-detail-header');
  if(header.parentElement!==ggfcDetailDialog)ggfcDetailDialog.prepend(header);
  releaseMatchDetailNavigation();
  const state=ggfcDetailState;ggfcDetailState=null;
  if(!state)return;
  document.body.style.overflow=state.overflow;
  const target=state.trigger?.isConnected?state.trigger:document.querySelector('#mainContent');
  if(target)target.focus({preventScroll:true});
}
ggfcDetailDialog.addEventListener('close',()=>{
  // close 이벤트가 늦게 전달되어도 다시 연 창의 상태를 지우지 않는다.
  if(!ggfcDetailDialog.open)restoreGGFCDetailState();
});

document.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||!e.target.matches('[data-analysis-input]'))return;e.preventDefault();if(e.target.dataset.analysisInput==='couple')applyCoupleAnalysis();else applyPlayerComparison();});
