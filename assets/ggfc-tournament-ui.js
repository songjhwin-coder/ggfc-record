/* Champions League views. The existing record DB is read only for brand assets. */
const GGFCTournamentUI = (() => {
  const stats = typeof module==='object' && module.exports ? require('./ggfc-tournament-stats.js') : window.GGFCTournamentStats;
  const rounds = {R6:'6강', R4:'4강', R2:'결승'};
  const panels = {home:'대회 홈', bracket:'대진표', matches:'경기 결과', players:'선수 기록', teams:'팀 정보'};
  const halfLabels = {H1:'상반기', H2:'하반기'};
  const metricLabels = {goals:'득점', assists:'도움', appearances:'출전', fouls:'개인파울', mom:'MOM',keeper:'키퍼실점'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const score = value => Number.isFinite(value) ? escape(value) : '–';
  const crestFallback = '<span class="cl-shield" aria-hidden="true">GG</span>';
  const trophy = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6h20v11c0 9-4 14-10 14s-10-5-10-14V6ZM14 11H5v4c0 7 4 11 10 12m19-16h9v4c0 7-4 11-10 12M24 31v8M14 43h20m-17 0 2-4h10l2 4"/><path d="m24 11 1.7 4.5H30l-3.6 2.7 1.4 4.6-3.8-2.9-3.8 2.9 1.4-4.6-3.6-2.7h4.3Z" stroke-width="1.6"/></svg>';
  const icon = {
    home:'<path d="M3 10 12 3l9 7v10H3zM9 20v-6h6v6"/>',
    bracket:'<path d="M3 4h6v5H3zm0 11h6v5H3zm12-6h6v6h-6zM9 6h3v12H9m3-6h3"/>',
    matches:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-11 5h6"/>',
    players:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    teams:'<path d="M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6zM9 12l2 2 4-4"/>'
  };
  const navIcon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon[name]+'</svg>';
  const fixtureDate = value => value ? escape(value.replace(/-/g,'.')) : '일정 미정';

  function selectEvent(events, current = {}) {
    const years = [...new Set(events.map(event=>event.season))].sort((a,b)=>b-a);
    const year = years.includes(current.year) ? current.year : years[0];
    const inYear = events.filter(event=>event.season===year);
    const halves = [...new Set(inYear.map(event=>event.half))].sort().reverse();
    const half = halves.includes(current.half) ? current.half : halves[0];
    const candidates = inYear.filter(event=>event.half===half);
    const event = candidates.find(event=>event.eventId===current.eventId) || candidates[0] || null;
    return {years,year,halves,half,candidates,event};
  }

  function tournamentModel(event, engine) {
    const bracket = engine.createTournamentBracket(event,{completedFixtureIds:event.completedFixtureIds || []});
    const title = engine.getTournamentChampion(bracket);
    const progress = engine.getTournamentProgress(bracket);
    const completed = bracket.matches.filter(match=>match.record && match.completed && match.status!=='INVALID');
    const actual = new Map(event.fixtures.map(fixture=>[fixture.id, fixture]));
    const recent = completed.slice().reverse().sort((a,b)=>(b.record.date || '').localeCompare(a.record.date || ''));
    const goals = completed.reduce((sum,{record})=>sum+(record.home.score ?? 0)+(record.away.score ?? 0),0);
    const next = bracket.matches.find(match=>match.status==='PENDING' && match.slots.every(slot=>slot.team));
    const unresolved = bracket.matches.filter(match=>match.status!=='RESOLVED');
    return {event,bracket,title,progress,completed,actual,recent,goals,next,unresolved};
  }

  function create({load,engine,teamLogo,teamLabel,youtubeUrls,currentView,navigate,canNavigate,canReview=()=>false,adminLogin,exports}) {
    const hosts = new Map();
    const screens = {home:'home',dash:'matches'};
    let active = false, loading = null, events = null, loadError = null, selection = {}, rejected = [];
    let model = null, records = null, mode = null, roundFilter = 'ALL', playerMetric = 'goals', dialog = null;
    let saving=false, exportSize='1600x1600', exportMessage='';

    function choose(values) {
      selection=selectEvent(events || [],values);
      if (selection.event!==model?.event) {
        model=selection.event ? tournamentModel(selection.event,engine) : null;
        records=model?stats.collect(model):null;
        exportMessage='';
      }
    }

    function reload(paint = true) {
      if (loading) return;
      loadError=null;
      loading=Promise.resolve().then(load).then(result=>{
        events=result.events;
        rejected=result.rejected;
        choose({year:selection.year,half:selection.half,eventId:selection.event?.eventId});
      }).catch(error=>{loadError=error;}).finally(()=>{
        loading=null;
        if (active) refreshVisible();
      });
      if (paint) refreshVisible();
    }

    function enable(next) {
      if (active===next) return;
      active=next;
      if (active && events===null && !loading && !loadError) reload(false);
      if (!active && dialog) dialog.close();
    }

    async function invalidateEvents() {
      if (loading) await loading;
      events=null;
      loadError=null;
      if (active) reload();
    }

    function label(team) {
      return team ? teamLabel(team) || team : '미확정';
    }

    function crest(team, big = false) {
      const url = team ? teamLogo(team) : '';
      const size = big ? ' cl-crest-lg' : '';
      return '<span class="cl-crest'+size+'">'+(/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(url)
        ? '<img src="'+escape(url)+'" alt="" decoding="async">'+crestFallback.replace(' aria-hidden',' hidden aria-hidden') : crestFallback)+'</span>';
    }

    function teamCell(team, side) {
      return '<span class="cl-team cl-team-'+side+'">'+crest(team)+'<span>'+escape(label(team))+'</span></span>';
    }

    function penalties(record) {
      if (!record || record.home.penaltyScore==null && record.away.penaltyScore==null) return '';
      return '<span class="cl-pk">PK '+score(record.home.penaltyScore)+' : '+score(record.away.penaltyScore)+'</span>';
    }

    function status(match) {
      if (match.status==='INVALID') return '기록 확인 필요';
      if (match.winner) return label(match.winner)+(match.matchNo==='2R-A'?' 우승':' 진출');
      if (match.completed) return '승자 미확정';
      return match.slots.every(slot=>slot.team) ? '경기 미확정' : '대진 미확정';
    }

    function matchCard(match, mini = false) {
      const [left,right] = match.slots.map((slot,i)=>slot.team || (i===0 ? match.record?.home.team : match.record?.away.team));
      const record=match.record;
      const top='<span class="cl-match-top"><span class="cl-round-tag">'+rounds[match.round]+'</span><span>'+escape(match.matchNo)+'</span>'+
        (mini?'':'<span class="cl-match-date">'+fixtureDate(record?.date)+'</span>')+'</span>';
      if (mini) {
        const side = (team,value)=>'<span class="cl-bracket-team'+(match.winner ? team===match.winner?' is-winner':' is-eliminated' : '')+'">'+
          crest(team)+'<span>'+escape(label(team))+'</span><strong>'+score(value)+'</strong></span>';
        const fixture=model.actual.get(match.id);
        const scorers=[...(fixture?.home.goals || []),...(fixture?.away.goals || [])].map(row=>escape(row.player)+' '+score(row.count)).join(' · ');
        return '<button type="button" class="cl-bracket-card" data-cl-detail="'+escape(match.matchNo)+'">'+top+side(left,record?.home.score)+
          side(right,record?.away.score)+penalties(record)+(scorers?'<span class="cl-bracket-scorers" title="'+scorers+'">'+scorers+'</span>':'')+'</button>';
      }
      return '<button type="button" class="cl-match" data-cl-detail="'+escape(match.matchNo)+'">'+top+
        '<span class="cl-score-line">'+teamCell(left,'home')+'<span class="cl-score-stack"><strong>'+score(record?.home.score)+' : '+score(record?.away.score)+'</strong>'+penalties(record)+'</span>'+
        teamCell(right,'away')+'</span><span class="cl-match-end"><span>'+escape(status(match))+'</span><span>상세 보기 <span aria-hidden="true">›</span></span></span></button>';
    }

    function accessState() {
      if (loading) return '<p class="cl-empty" role="status">챔스 대회 기록을 불러오는 중입니다.</p>';
      if (loadError?.code==='STORAGE_DISABLED') return '<div class="cl-empty">아직 공개된 챔스 대회가 없습니다.</div>';
      if (loadError) return '<div class="cl-empty">대회 기록을 불러오지 못했습니다. <button type="button" data-cl-reload>다시 시도</button></div>';
      if (rejected.length) return '<div class="cl-empty">현재 표시할 수 있는 챔스 대회가 없습니다. <button type="button" data-cl-reload>다시 시도</button></div>';
      return '<div class="cl-empty">조회할 수 있는 챔스 대회가 없습니다.</div>';
    }

    function switcher(event) {
      if (!event) return '';
      const option = (value,title,current)=>'<option value="'+escape(value)+'"'+(value===current?' selected':'')+'>'+escape(title)+'</option>';
      return '<div class="cl-filters"><label>시즌<select data-cl-select="year">'+selection.years.map(year=>option(year,year+' 시즌',selection.year)).join('')+
        '</select></label><label>반기<select data-cl-select="half">'+selection.halves.map(half=>option(half,halfLabels[half],selection.half)).join('')+
        '</select></label><label>대회<select data-cl-select="eventId">'+selection.candidates.map(item=>option(item.eventId,item.name ? item.name+' · '+item.eventId : item.eventId,event.eventId)).join('')+
        '</select></label><button type="button" class="cl-refresh" data-cl-reload aria-label="챔스 대회 새로고침">↻</button></div>';
    }

    function hero(view) {
      const event=model?.event;
      const subtitle=event ? event.season+' 시즌 · '+halfLabels[event.half]+' · '+event.eventId : '챔피언스리그 대회 기록';
      const title=view==='home' ? event?.name || 'GGFC 챔피언스리그' : panels[view];
      const state=model?.title ? '대회 종료' : model?.progress.status==='INVALID' ? '기록 검토 중' : '진행 중';
      const eyebrow=view==='matches'?'MATCH RESULTS':'GGFC CHAMPIONS LEAGUE';
      const adminButton=adminLogin?.visible()?'<button type="button" class="cl-state cl-admin-button" data-cl-admin>챔스 관리자</button>':'';
      return '<header class="cl-hero"><div class="cl-hero-copy"><span class="cl-eyebrow">'+eyebrow+'</span><h1>'+escape(title)+'</h1><p>'+escape(subtitle)+'</p></div>'+
        '<div class="cl-hero-actions">'+(model?'<span class="cl-state">'+state+'</span>':'')+adminButton+'</div></header>';
    }

    function nav(screen) {
      return '<nav class="cl-nav" aria-label="챔피언스리그 메뉴">'+Object.entries(panels).map(([id,title])=>
        '<button type="button" data-cl-tab="'+id+'" aria-pressed="'+(screen===id)+'">'+navIcon(id)+'<span>'+title+'</span></button>').join('')+'</nav>';
    }

    function metrics(items) {
      return '<dl class="cl-metrics">'+items.map(([title,value])=>'<div><dt>'+escape(title)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl>';
    }

    function home() {
      const {title,bracket,completed,goals,recent,next,unresolved}=model;
      const final=bracket.matches.at(-1);
      const standing=title ? '<section class="cl-winner"><div class="cl-winner-identity">'+crest(title.champion,true)+
        '<div><span class="cl-eyebrow">CHAMPIONS</span><h2>'+escape(label(title.champion))+'</h2><p>준우승 '+escape(label(title.runnerUp))+'</p></div></div><span class="cl-trophy">'+trophy+'</span></section>'+matchCard(final)
        : '<section class="cl-winner cl-inprogress"><div><span class="cl-eyebrow">TOURNAMENT PROGRESS</span><h2>'+(model.progress.status==='INVALID'?'대회 기록 검토 중':'대회 진행 중')+'</h2>'+
          '<p>'+(unresolved.length?'현재 '+rounds[unresolved[0].round]+' · 미확정 대진 '+unresolved.length+'경기':'결승 결과 확인 중')+'</p></div><span class="cl-trophy">'+trophy+'</span></section>'+
          (next?'<h2 class="cl-heading">다음 경기 · '+rounds[next.round]+'</h2>'+matchCard(next):'');
      const summary=[['참가팀',model.event.seeds.length+'팀'],['예정 경기',bracket.matches.length+'경기'],['완료 경기',completed.length+'경기'],['일반 득점',completed.length?goals+'골':'–']];
      if (!title) summary.push(['남은 경기',(bracket.matches.length-completed.length)+'경기']);
      const tiles=metrics(summary);
      return '<div class="cl-home-grid"><div class="cl-home-lead">'+standing+'</div><div class="cl-home-summary"><h2 class="cl-heading">대회 요약</h2>'+tiles+'</div></div>'+
        '<section><div class="cl-section-heading"><h2>최근 경기</h2><button type="button" data-cl-tab="matches">전체 보기 ›</button></div>'+
        (recent.length?'<div class="cl-match-grid">'+recent.slice(0,3).map(match=>matchCard(match)).join('')+'</div>':'<p class="cl-empty">아직 완료된 경기가 없습니다.</p>')+'</section>';
    }

    function seedCard(seed, direct = false) {
      return '<div class="cl-seed'+(direct?' cl-bye-card':'')+'">'+crest(seed.team)+'<div><strong>'+escape(label(seed.team))+'</strong><small>시드 '+score(seed.seed)+
        (seed.seed<=2?' · 부전승':'')+'</small></div></div>';
    }

    function bracket() {
      const matches=Object.fromEntries(model.bracket.matches.map(match=>[match.matchNo,match]));
      const whole=mode==='zoom' || mode==='full';
      const rendered = whole ? '<div class="cl-board-wrap" tabindex="0" aria-label="전체 대진표 가로 스크롤"><div class="cl-board'+(mode==='zoom'?' is-zoomed':'')+'">'+
        '<div class="cl-stage"><h3>6강</h3><div class="cl-stage-matches cl-opening">'+
        [seedCard(model.event.seeds.find(seed=>seed.seed===1) || {seed:1},true),matchCard(matches['6R-A'],true),matchCard(matches['6R-B'],true),seedCard(model.event.seeds.find(seed=>seed.seed===2) || {seed:2},true)].join('')+
        '</div></div><div class="cl-wire" aria-hidden="true"><i></i><i></i></div><div class="cl-stage"><h3>4강</h3><div class="cl-stage-matches">'+
        matchCard(matches['4R-A'],true)+matchCard(matches['4R-B'],true)+'</div></div><div class="cl-wire cl-wire-final" aria-hidden="true"><i></i></div>'+
        '<div class="cl-stage"><h3>결승</h3><div class="cl-stage-matches">'+matchCard(matches['2R-A'],true)+'</div></div></div></div>' :
        Object.entries(rounds).map(([round,title])=>'<section class="cl-round-list"><h3>'+title+'</h3><div class="cl-match-grid">'+
          model.bracket.matches.filter(match=>match.round===round).map(match=>matchCard(match)).join('')+'</div></section>').join('');
      const dates=[...new Set(model.event.fixtures.map(match=>match.date).filter(Boolean))].sort();
      const note=dates.length ? fixtureDate(dates[0])+(dates.length>1?' ~ '+fixtureDate(dates.at(-1)):'') : '일정 미정';
      return '<div class="cl-section-heading cl-bracket-heading"><div><h2>챔피언스리그 대진표</h2><p>'+note+
        (model.title?' · <strong class="cl-bracket-champ">CHAMPIONS '+escape(label(model.title.champion))+'</strong>':' · 우승 미확정')+'</p></div></div>'+
        '<div class="cl-segment" aria-label="대진표 보기"><button type="button" data-cl-mode="full" aria-pressed="'+whole+'">전체 대진표</button>'+
        '<button type="button" data-cl-mode="rounds" aria-pressed="'+!whole+'">라운드별</button>'+
        (whole?'<button type="button" data-cl-mode="'+(mode==='zoom'?'full':'zoom')+'">'+(mode==='zoom'?'기본 크기':'확대')+'</button>':'')+'</div>'+
        rendered + '<h2 class="cl-heading">참가팀 · 확정 시드</h2><div class="cl-seeds">'+model.event.seeds.map(seed=>seedCard(seed)).join('')+'</div>';
    }

    function results() {
      const matches = model.bracket.matches.filter(match=>roundFilter==='ALL'||match.round===roundFilter).slice().reverse();
      return '<div class="cl-section-heading"><h2>경기 결과</h2><span>'+matches.length+'경기</span></div>'+
        '<div class="cl-segment" aria-label="경기 라운드">'+Object.entries({ALL:'전체',...rounds}).map(([id,title])=>
          '<button type="button" data-cl-round="'+id+'" aria-pressed="'+(roundFilter===id)+'">'+title+'</button>').join('')+'</div>'+
        '<div class="cl-results-list">'+matches.map(match=>matchCard(match)).join('')+'</div>';
    }

    function players() {
      const data=records;
      const keeper=playerMetric==='keeper';
      const entries=keeper?data.rows.filter(row=>row.keeper>0).sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.team.localeCompare(b.team,'ko')):stats.ranking(data.rows,playerMetric);
      const total=field=>data.recorded[field]?data.totals[field]:field==='appearances'?'미확정':'미입력';
      const controls='<div class="cl-segment" aria-label="선수 기록 종류">'+Object.entries(metricLabels).map(([key,title])=>
        '<button type="button" data-cl-metric="'+key+'" aria-pressed="'+(playerMetric===key)+'">'+title+'</button>').join('')+'</div>';
      const table=entries.length?'<table class="cl-table"><thead><tr>'+(keeper?'':'<th scope="col">순위</th>')+'<th scope="col">선수</th><th scope="col">팀</th>'+
        (keeper?'<th scope="col">기록 경기</th><th scope="col">키퍼실점</th><th scope="col">수행시간</th>':'<th scope="col">'+metricLabels[playerMetric]+'</th>')+
        '</tr></thead><tbody>'+entries.map(entry=>'<tr>'+(keeper?'':'<td>'+entry.rank+'</td>')+'<th scope="row">'+escape(entry.name)+'</th><td>'+teamCell(entry.team,'away')+
          (keeper?'</td><td>'+entry.keeper+'</td><td>'+entry.keeperConceded+'골</td><td>'+escape(new Intl.NumberFormat('ko',{maximumFractionDigits:2}).format(entry.keeperMinutes))+'분':
            '</td><td>'+score(entry[playerMetric]))+'</td></tr>').join('')+'</tbody></table>':
        '<p class="cl-empty">'+metricLabels[playerMetric]+(playerMetric==='appearances'?' 명단 미입력 · 출전 경기수 미확정':' 기록 미입력')+'</p>';
      const summary=Object.entries(metricLabels).filter(([field])=>field!=='keeper').map(([field,title])=>[title,total(field)]);
      summary.push(['일반 득점',data.regularGoals+'골'],['특수 득점',data.specialGoals+'골'],['PK 성공',data.penalties+'회']);
      const special=Object.entries(stats.labels).filter(([kind])=>data.special[kind]>0).map(([kind,label])=>label+' '+data.special[kind]+'골');
      return '<div class="cl-section-heading"><h2>챔스 선수 기록</h2><span>선택 대회</span></div>'+
        '<div class="cl-stat-totals">'+metrics(summary)+'</div>'+
        (special.length?'<p class="cl-data-note">'+escape(special.join(' · '))+'</p>':'')+controls+table+
        (data.possible>0 && data.recorded[playerMetric]<data.possible?'<p class="cl-data-note">기록이 확인된 팀별 경기 '+data.recorded[playerMetric]+' / '+data.possible+' · 입력분 기준</p>':'')+
        (keeper?'<p class="cl-data-note">키퍼실점과 수행시간은 입력된 기록 기준입니다. 선방은 미확정입니다.'+
          (data.unsureKeeper.length?' 실점 배정·수행시간 확인 필요 '+data.unsureKeeper.length+'건.':'')+'</p>':'')+
        (data.ambiguous.length?'<p class="cl-data-note">같은 팀에서 선수 식별이 필요한 이름 '+data.ambiguous.length+'건은 개인 순위에서 제외했습니다.</p>':'')+
        '<p class="cl-data-note">출석률 · 출전 기반 개인 승점 · 능력치 반영은 미확정입니다.</p>';
    }

    function teams() {
      const rows=records.teams.map(team=>{
        return '<article class="cl-team-summary">'+seedCard(team)+metrics([['완료 경기',team.matches+'경기'],
          ['일반 득점',team.scored?team.goals+'골':'미확정'],['일반 실점',team.conceded?team.against+'골':'미확정']])+'</article>';
      });
      return '<h2 class="cl-heading">참가팀</h2><div class="cl-team-summaries">'+rows.join('')+'</div>';
    }

    function detail(matchNo, trigger) {
      const match=model?.bracket.matches.find(item=>item.matchNo===matchNo);
      if (!match || dialog) return;
      const fixture=model.actual.get(match.id);
      const counts = (items, special = false)=>items?.filter(row=>(row.kind!=='PLAYER')===special).map(row=>escape(row.player)+' '+score(row.count)).join(', ') || '미입력';
      function side(team) {
        if (!team) return '<p class="cl-empty">대진 미확정</p>';
        const rows=[['일반 득점 / 실점',score(team.score)+' / '+score(team.against)],['득점자',counts(team.goals)],['특수 득점',counts(team.goals,true)],
          ['도움',counts(team.assists)],['개인파울',counts(team.fouls)],['추가 파울',team.extraFouls==null?'미입력':score(team.extraFouls)],
          ['MOM',counts(team.mom)],['키퍼실점',escape(team.keeper || '미입력')],['실제 출전 선수',team.lineup?.filter(Boolean).map(escape).join(', ') || '미입력']];
        return '<section class="cl-detail-side"><h3>'+teamCell(team.team,'away')+'</h3><dl>'+rows.map(([field,value])=>'<div><dt>'+field+'</dt><dd>'+value+'</dd></div>').join('')+'</dl></section>';
      }
      const urls = fixture ? youtubeUrls([fixture.home.youtube,fixture.away.youtube].filter(Boolean)) : [];
      const node=document.createElement('dialog');
      node.className='cl-dialog';node.setAttribute('aria-labelledby','cl-detail-title');
      node.innerHTML='<header><div><span class="cl-eyebrow">'+rounds[match.round]+' · '+escape(match.matchNo)+'</span><h2 id="cl-detail-title">경기 상세</h2></div>'+
        '<form method="dialog"><button type="submit" aria-label="경기 상세 닫기">닫기 ×</button></form></header>'+
        '<div class="cl-detail-score">'+teamCell(match.slots[0].team || fixture?.home.team,'home')+'<span class="cl-score-stack"><strong>'+score(fixture?.home.score)+' : '+score(fixture?.away.score)+'</strong>'+penalties(match.record)+'</span>'+
        teamCell(match.slots[1].team || fixture?.away.team,'away')+'</div><p class="cl-detail-date">'+fixtureDate(fixture?.date)+' · '+escape(status(match))+'</p>'+
        '<div class="cl-detail-grid">'+side(fixture?.home)+side(fixture?.away)+'</div><footer>'+
        (urls.length?[...new Set(urls)].map((url,i)=>'<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">유튜브 영상 '+(i+1)+' ↗</a>').join(''):'<span>유튜브 링크 미입력</span>')+'</footer>';
      node.addEventListener('close',()=>{node.remove();dialog=null;if(trigger.isConnected)trigger.focus();},{once:true});
      document.body.append(node);dialog=node;node.showModal();
    }

    const renderers={home,bracket,matches:results,players,teams};
    function exportControls() {
      if (!exports) return '';
      const disabled=saving?' disabled':'';
      return '<div class="cl-exports" aria-label="챔스 내보내기">'+
        '<button type="button" data-cl-export="xlsx"'+disabled+'>챔스 Excel</button>'+
        (exports.canCombine()?'<button type="button" data-cl-export="combined"'+disabled+'>통합 Excel · 챔스 포함</button>':'')+
        '<label><span class="cl-export-label">PNG 해상도</span><select data-cl-size aria-label="PNG 해상도"'+disabled+'>'+
        Object.keys(exports.sizes).map(size=>'<option value="'+size+'"'+(exportSize===size?' selected':'')+'>'+size.replace('x',' × ')+'</option>').join('')+
        '</select></label><button type="button" data-cl-export="png"'+disabled+'>대진표 PNG</button>'+
        '<span class="cl-export-status" role="status">'+escape(exportMessage)+'</span></div>';
    }

    async function exportSelection(kind) {
      if (saving || !model || !exports) return;
      const current=model;
      saving=true;exportMessage='파일을 준비하는 중입니다.';refreshVisible();
      let message;
      try {
        message=await exports.save(kind,current,events,exportSize);
      } catch (error) {
        message=error.message || '파일을 저장하지 못했습니다.';
      } finally {
        saving=false;
        exportMessage=model===current?message:'';
        if (active) refreshVisible();
      }
    }

    function filterChanged(control) {
      if (!events) return;
      const field=control.dataset.clSelect;
      if (field==='year') choose({year:Number(control.value)});
      if (field==='half') choose({year:selection.year,half:control.value});
      if (field==='eventId') choose({year:selection.year,half:selection.half,eventId:control.value});
      roundFilter='ALL';
      refreshVisible();
      document.querySelector('#v-'+currentView()+' [data-cl-select="'+field+'"]')?.focus({preventScroll:true});
    }

    function interaction(event,view) {
      const button=event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-cl-admin')) {adminLogin?.open();return;}
      if (button.hasAttribute('data-cl-reload')) {reload();return;}
      if (button.dataset.clExport) {exportSelection(button.dataset.clExport);return;}
      const {clTab,clMode,clRound,clMetric,clDetail}=button.dataset;
      if (clDetail) {detail(clDetail,button);return;}
      if (clTab) screens[view]=clTab;
      if (clMode) mode=clMode;
      if (clRound) roundFilter=clRound;
      if (clMetric) playerMetric=clMetric;
      if (!clTab && !clMode && !clRound && !clMetric) return;
      render(view);
      const selector=clTab?'data-cl-tab':clMode?'data-cl-mode':clRound?'data-cl-round':'data-cl-metric';
      hosts.get(view)?.querySelector('['+selector+'="'+(clTab||clMode||clRound||clMetric)+'"]')?.focus({preventScroll:true});
    }

    function render(view) {
      if (!active || !Object.hasOwn(screens,view)) return false;
      const container=document.getElementById('v-'+view);
      if (!container) return false;
      if (!hosts.has(view)) {
        const host=document.createElement('div');
        host.className='cl-view';
        host.addEventListener('click',event=>interaction(event,view));
        host.addEventListener('change',event=>{
          if(event.target.matches('[data-cl-select]'))filterChanged(event.target);
          if(event.target.matches('[data-cl-size]'))exportSize=event.target.value;
        });
        host.addEventListener('error',event=>{
          if (event.target.matches('.cl-crest img')) {
            event.target.hidden=true;
            if (event.target.nextElementSibling) event.target.nextElementSibling.hidden=false;
          }
        },true);
        container.append(host);hosts.set(view,host);
      }
      if (mode===null) mode=matchMedia('(max-width: 820px)').matches?'rounds':'full';
      const screen=screens[view];
      const warning=rejected.length?'<p class="cl-data-note" role="status">확인이 필요한 대회 '+rejected.length+'건'+
        (canReview()?' · '+rejected.map(escape).join(', '):'')+'</p>':'';
      const refreshWarning=loadError&&model?'<p class="cl-data-note" role="status">새로고침에 실패해 마지막으로 확인한 대회를 표시합니다.</p>':'';
      hosts.get(view).innerHTML=hero(screen)+switcher(model?.event)+nav(screen)+warning+refreshWarning+
        (model?exportControls():'')+'<div class="cl-content">'+(model?renderers[screen]():accessState())+'</div>';
      return true;
    }

    function annotate(view) {
      if (!active || !['ability','chem','alltime'].includes(view)) return;
      const container=document.getElementById('v-'+view);
      if (!container) return;
      let note=container.querySelector(':scope > .cl-context-note');
      if (!note) {
        note=document.createElement('aside');
        note.className='cl-context-note';
        note.addEventListener('click',event=>{
          const button=event.target.closest('[data-cl-jump]');
          if (!button||!canNavigate(button.dataset.clJump)) return;
          screens[button.dataset.clJump]=button.dataset.clTarget;navigate(button.dataset.clJump);render(button.dataset.clJump);
        });
        const heading=container.querySelector(':scope > .head');
        if (heading) heading.after(note);else container.prepend(note);
      }
      const message=view==='ability' ? '선수 OVR은 기존 기록 기준으로 표시됩니다.' : view==='chem' ?
        '현재 분석은 기존 통산 기록을 기준으로 합니다.' : model?.title ?
        model.event.season+' '+halfLabels[model.event.half]+' · 우승 '+label(model.title.champion)+' · 준우승 '+label(model.title.runnerUp) :
        '챔스 대회 결과는 독립 기록에서 확인할 수 있습니다.';
      const jump=['home','dash'].find(canNavigate);
      note.innerHTML='<strong>챔피언스리그</strong><span>'+escape(message)+'</span>'+
        (jump&&view!=='ability'?'<button type="button" data-cl-jump="'+jump+'" data-cl-target="'+(view==='chem'?'players':'matches')+'">'+(view==='chem'?'챔스 선수 기록':'챔스 경기 결과')+' ›</button>':'');
    }

    function refreshVisible() {
      const view=currentView();
      if (!render(view)) annotate(view);
    }
    return {enable,render,annotate,refreshVisible,invalidateEvents};
  }

  return Object.freeze({create,selectEvent,tournamentModel});
})();
if (typeof window === 'object') window.GGFCTournamentUI = GGFCTournamentUI;
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentUI;
