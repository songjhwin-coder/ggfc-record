/* Administrative review of the independent tournament and existing league imports. */
const GGFCTournamentUpload = (() => {
  const fields = ['attendance','goals','saves','fouls','moms'];
  const labels = {
    COMPLETION_REQUIRED:'경기 완료 확인 대기', FIXTURE_REQUIRED:'대진 입력 대기', UPSTREAM_PENDING:'이전 라운드 승자 확인 대기',
    FORFEIT_REVIEW_REQUIRED:'몰수패 판정 근거 확인 필요', SCORE_REQUIRED:'경기 점수 미입력', INVALID_SCORE:'점수 형식 오류',
    SCORE_MISMATCH:'득점·실점 불일치', PARTIAL_PK:'한쪽 PK 점수만 입력됨', PK_REQUIRED:'PK 점수 입력 대기', PK_TIED:'PK 동점',
    UNEXPECTED_PK:'일반 경기 결과와 PK 입력이 맞지 않음', INVALID_PK:'PK 점수 형식 오류',
    SLOT_TEAM_CONFLICT:'이전 경기 승자와 후속 대진 참가팀 불일치', NEXT_MATCH_CONFLICT:'다음 경기번호 불일치',
    NEXT_MATCH_ON_LOSER:'패배 팀 행에 다음 경기번호가 입력됨', NEXT_MATCH_ON_BOTH_TEAMS:'두 팀 모두 다음 경기번호가 입력됨',
    INVALID_TEAMS:'대진 팀 확인 필요', FIXTURE_ID_MISMATCH:'대회 또는 경기 식별자 불일치', FIXTURE_ROUND_MISMATCH:'대진 라운드 불일치',
    DUPLICATE_FIXTURE:'같은 대진의 중복 기록', SEED_COUNT:'참가 시드 수 확인 필요', SEED_RANGE:'시드 순위 범위 오류',
    DUPLICATE_SEED:'시드 순위 중복', DUPLICATE_SEED_TEAM:'시드 팀 중복', BYE_SEED_MISMATCH:'시드와 부전승 불일치'
  };
  const recordFields = {
    team:'팀', opponent:'상대팀', score:'득점', against:'실점', penaltyScore:'PK', extraFouls:'추가 파울',
    pointDeduction:'승점삭감', forfeit:'몰수패', seed:'시드', bye:'부전승', nextMatchNo:'다음 경기',
    goals:'득점자', assists:'도움', fouls:'개인파울', mom:'MOM', keeper:'키퍼실점', lineup:'출전명단', youtube:'유튜브',sourceText:'Excel 원문'
  };
  const canonical = value => JSON.stringify(value,(key,item)=>{
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]]));
  });
  const matchKey = (date, a, b) => JSON.stringify([
    String(date || '').slice(0,10),...([a,b].map(name=>String(name || '').normalize('NFKC').trim()).sort())
  ]);
  const championMatches = (db, classify) => (db.matches || []).filter(match=>classify(match.comp)==='챔피언스리그');

  function validateLegacyReplacement(before, after, classify) {
    const snapshot = db=>{
      const matches = championMatches(db,classify);
      const ids = new Set(matches.map(m=>String(m.id)));
      const associated = rows => (rows || []).filter(row=>ids.has(String(row.id)));
      return {matches,records:fields.map(field=>associated(db[field])),keeper:associated(db.settings?.goalkeeperEntries)};
    };
    if (canonical(snapshot(before)) !== canonical(snapshot(after))) {
      throw Object.assign(new Error('기존 경기 DB의 챔스 대진 또는 연결 기록이 달라집니다. 이관 여부를 먼저 확인해 주세요.'),{code:'LEGACY_TOURNAMENT_CONFLICT'});
    }
  }

  function findLegacyCollisions(db, event, classify) {
    const existing = new Map(championMatches(db,classify).map(match=>[matchKey(match.date,match.home,match.away),match.id]));
    return event.fixtures.flatMap(fixture=>{
      const id = existing.get(matchKey(fixture.date,fixture.home.team,fixture.away.team));
      return id == null ? [] : [{fixtureId:fixture.id,legacyId:id}];
    });
  }

  function previewEvent(report, event) {
    const field = report.sourceHeader.cells.findIndex(cell=>String(cell).normalize('NFKC').replace(/\s/g,'').toUpperCase()==='대회ID');
    const sourceRows = report.sourceRows.filter(row=>String(row.cells[field] || '').normalize('NFKC').trim()===event.eventId).map(row=>row.rowNumber);
    return {...event,sourceRows};
  }

  function preserveCompletions(event, previous, storage) {
    if (!previous) return [];
    const {changes} = storage.compareEvent(event,previous);
    const record = fixture=>{
      const withoutSource=({sourceText,...side})=>side;
      return {...fixture,home:withoutSource(fixture.home),away:withoutSource(fixture.away)};
    };
    const changed = new Set(changes.filter(({before,after})=>!before || canonical(record(before))!==canonical(record(after))).map(change=>change.id));
    return previous.completedFixtureIds.filter(id=>!changed.has(id));
  }

  function element(tag, text, attributes = {}) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  }

  function describeFixtureChange({before, after}) {
    const changes = [];
    if (before.date !== after.date) changes.push('경기일 '+before.date+' → '+after.date);
    if (before.round !== after.round) changes.push('라운드 '+before.round+' → '+after.round);
    for (const side of ['home','away']) {
      const team = after[side].team;
      const changed = Object.keys(recordFields).filter(field=>canonical(before[side][field])!==canonical(after[side][field]));
      if (changed.length) changes.push(team+' · '+changed.map(field=>recordFields[field]).join(', '));
    }
    return changes.join(' / ');
  }

  async function open(workbook, {store, storage, legacy, guard, enabled, onSaved}) {
    const dialog = element('dialog',null,{'aria-labelledby':'ggfcTournamentReviewHeading'});
    dialog.style.cssText = 'width:min(44rem,94vw);max-height:85vh;overflow:auto;padding:1.2rem;border:1px solid #aaa;border-radius:.8rem;color:var(--ink,#161616);background:var(--card,#fff)';
    const close = element('button','닫기',{type:'button',class:'btn'});
    close.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.append(element('h2','챔스 Excel 가져오기 검토',{id:'ggfcTournamentReviewHeading'}),close);
    if (!enabled) dialog.append(element('p','별도 챔스 저장 경로 운영 승인 전 · 미리보기만 가능'));
    document.body.append(dialog);
    dialog.showModal();

    const IDs = new Set(), duplicates = new Set();
    for (const report of workbook.tournaments) for (const event of report.events) {
      if (IDs.has(event.eventId)) duplicates.add(event.eventId);
      IDs.add(event.eventId);
    }
    const hasInputErrors = workbook.tournaments.some(report=>!report.valid) || duplicates.size>0;
    const legacyStatus = element('p',null,{role:'status'});
    const sizeStatus = element('p',null,{role:'status'});
    const mixedSelections = [];
    let mixedButton = null;
    let pending = false;
    function updateMixedButton(){
      if(!mixedButton)return;
      mixedButton.disabled=true;
      if(!enabled || hasInputErrors || pending || !mixedSelections.length ||
        mixedSelections.some(entry=>!entry.ready()) || mixedButton.dataset.finished==='1'){
        sizeStatus.textContent='';return;
      }
      try{
        const {valid,size,limit}=legacy.measure(mixedSelections.map(entry=>entry.select()));
        const format=byteCount=>byteCount.toLocaleString('ko-KR')+' 바이트';
        sizeStatus.textContent='전체 저장 용량 '+format(size)+' / '+format(limit)+(valid?'':' · 허용 용량 초과');
        mixedButton.disabled=!valid;
      }catch(error){sizeStatus.textContent=error.message===legacyStatus.textContent?'':error.message;}
    }
    function approve(button, status, action) {
      button.addEventListener('click',async ()=>{
        if (pending) return;
        pending = true;
        close.disabled = true;
        button.disabled = true;
        const inputs=[...dialog.querySelectorAll('input[type="checkbox"]:enabled')];
        for(const input of inputs) input.disabled=true;
        status.textContent = '서버 확인 중…';
        try {
          const result = await action();
          status.textContent = result.message;
          if (result.allowRetry) button.disabled = false;
          else button.dataset.finished = '1';
        } catch(error) {
          status.textContent = error.message;
          button.disabled = ['STORAGE_CONFLICT','LEAGUE_CONFLICT','LEGACY_TOURNAMENT_CONFLICT','MIXED_REJECTED'].includes(error.code);
          if(button.disabled && button===mixedButton)button.dataset.finished='1';
        } finally {
          for(const input of inputs) input.disabled=false;
          close.disabled = false;
          pending = false;
          if(button===mixedButton&&button.dataset.finished!=='1')updateMixedButton();
        }
      });
    }

    for (const report of workbook.tournaments) {
      const count = severity=>report.issues.filter(issue=>issue.severity===severity).length;
      dialog.append(element('h3',report.name+' · '+report.summary.fixtures+'경기'),
        element('p','오류 '+count('ERROR')+' · 경고 '+count('WARNING')+' · 미확정 '+count('PENDING')));
      const details = element('details');
      details.append(element('summary','입력 검증 내용'));
      if (report.issues.length) {
        const list = element('ul');
        for (const issue of report.issues) {
          list.append(element('li',(issue.rows.length?issue.rows.join(', ')+'행 · ':'')+issue.message));
        }
        details.append(list);
        dialog.append(details);
      }
      if (!report.valid) continue;
      for (const found of report.events) {
        const event = previewEvent(report,found);
        const section = element('section');
        const status = element('p',null,{role:'status'});
        section.append(element('h4',event.eventId),status);
        dialog.append(section);
        if (duplicates.has(event.eventId)) {
          status.textContent = '여러 시트에 같은 대회ID가 있습니다.';
          continue;
        }
        let previous = null;
        let block = hasInputErrors || !!legacy?.error;
        try {
          guard(event);
          if (enabled) previous = await store.loadTournamentEvent(event.eventId);
        } catch(error) {
          block = true;
          status.textContent = error.message;
        }
        const initiallyCompleted = new Set(preserveCompletions(event,previous,storage));
        const difference = storage.compareEvent(event,previous);
        if (!status.textContent) status.textContent = previous ? '저장 버전 '+previous.revision+' · 변경 대진 '+difference.changes.length+'건' : '신규 대회';
        if (difference.removed.length) {
          status.textContent = '파일에 빠진 기존 대진 '+difference.removed.join(', ')+' · 저장 차단';
          block = true;
        }
        const list = element('ul');
        const inputs = [];
        const score = row=>row ? row.home.team+' '+(row.home.score??'–')+':'+(row.away.score??'–')+' '+row.away.team+
          (row.home.penaltyScore != null || row.away.penaltyScore != null ? ' · PK '+(row.home.penaltyScore??'–')+':'+(row.away.penaltyScore??'–') : '') : '신규';
        for (const fixture of event.fixtures) {
          const item = element('li');
          const label = element('label');
          const input = element('input',null,{type:'checkbox'});
          input.checked = initiallyCompleted.has(fixture.id);
          inputs.push({input,id:fixture.id});
          const change = difference.changes.find(change=>change.id===fixture.id);
          label.append(input,document.createTextNode(' '+fixture.matchNo+' 완료 확인 · '+score(fixture)));
          item.append(label);
          if (change?.before) {
            item.append(element('div','저장본 '+score(change.before)+' → 업로드 '+score(change.after)));
            item.append(element('div','변경 항목 '+describeFixtureChange(change)));
          }
          list.append(item);
        }
        const result = element('p',null,{role:'status'});
        const validation = element('details');
        validation.append(element('summary','대진 판정 검증'));
        const log = element('ul');
        validation.append(log);
        const button = element('button','챔스 대회 승인 및 저장',{type:'button',class:'btn primary'});
        const selected = ()=>({...event,completedFixtureIds:inputs.filter(({input})=>input.checked).map(({id})=>id)});
        let ready=false;
        const validate = ()=>{
          try {
            const selection = selected();
            const report = store.validateTournamentStorage(selection);
            log.replaceChildren(...report.issues.map(issue=>element('li',(issue.fixtureId || issue.matchNo || '대회')+' · '+(labels[issue.code] || issue.code))));
            result.textContent = report.valid ? '대진 검증 완료 · 완료로 선택한 경기 '+selection.completedFixtureIds.length+'건' : '대진 오류를 확인해 주세요.';
            ready = enabled && !block && report.valid;
            button.disabled = !ready || pending || !!button.dataset.finished;
          } catch(error) {
            result.textContent = error.message;
            ready = false;
            button.disabled = true;
          }
          updateMixedButton();
        };
        for (const {input} of inputs) input.addEventListener('change',validate);
        section.append(list,result,validation);
        if(legacy){
          mixedSelections.push({ready:()=>ready,select:()=>({event:selected(),expectedRevision:previous?.revision || 0})});
        }else{
          approve(button,status,async ()=>{
            guard(event);
            const {status: saved, event: confirmed} = await store.saveTournamentEvent(selected(),previous?.revision || 0);
            if (saved==='SAVED') onSaved?.();
            return {message:saved==='UNCONFIRMED' ? '저장 여부 미확인 · 이 창을 다시 열어 서버 버전을 비교해 주세요.' :
              (saved==='UNCHANGED' ? '이미 같은 기록이 저장되어 있습니다.' : '챔스 저장 확인 완료 · 버전 '+confirmed.revision)};
          });
          section.append(button);
        }
        validate();
      }
    }
    if (legacy) {
      const section = element('section');
      section.append(element('h3','기존 경기기록'),legacyStatus);
      if (legacy.error) legacyStatus.textContent = legacy.error;
      else {
        section.append(element('p','경기 '+legacy.before.matches+' → '+legacy.after.matches+' · 출석 '+legacy.before.attendance+' → '+legacy.after.attendance+
          ' · 득점 기록 '+legacy.before.goals+' → '+legacy.after.goals));
        section.append(element('p','정규리그와 검토한 챔스 대회를 한 번에 저장합니다.'));
        mixedButton = element('button','정규리그·챔스 통합 승인 및 저장',{type:'button',class:'btn primary'});
        approve(mixedButton,legacyStatus,()=>{
          const selections=mixedSelections.map(entry=>entry.select());
          for(const {event} of selections)guard(event);
          return legacy.commit(selections);
        });
        section.append(sizeStatus,mixedButton);
        updateMixedButton();
      }
      dialog.append(section);
    }
    // Keep a pending response visible during a confirmation.
    dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault();});
  }

  return Object.freeze({open,validateLegacyReplacement,findLegacyCollisions,preserveCompletions});
})();
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentUpload;
