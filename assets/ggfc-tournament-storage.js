/* Candidate repository for the independent Champions League Firebase branch. */
const GGFCTournamentStorage = (() => {
  const path = 'ggfc/tournaments/v1/events';
  const publicPath = 'ggfc/tournaments/v1/publicEvents';
  const version = 1;
  const maxBytes = 8 * 1024 * 1024;
  const mixedLimit = 15 * 1024 * 1024;
  const counters = ['goals','assists','fouls','mom'];
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);
  const fail = (code, message) => Object.assign(new Error(message), {code});
  const bytes = value => new TextEncoder().encode(value).length;
  const stableJson = value => JSON.stringify(value, (key, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
  const issuesHaveErrors = issues => issues.some(issue => issue.severity === 'ERROR');
  const fixtureIds = event => new Set(event.fixtures.map(fixture => fixture.id));

  // Keep the plain text needed for export. Excel formulas and the workbook stay in the preview.
  const {sourceFields}=typeof module==='object' && module.exports ? require('./ggfc-tournament-db.js') : GGFCTournamentDb;
  function eventData(event) {
    const {eventId, schemaVersion, competition, season, half, format} = event || {};
    if (!validId(eventId) || schemaVersion !== version || competition !== 'CHAMPIONS' ||
        format !== 'SIX_TEAM_KNOCKOUT' || !Number.isInteger(season) || season < 1900 || season > 9999 ||
        !['H1', 'H2'].includes(half) || !Array.isArray(event.seeds) || !Array.isArray(event.fixtures)) {
      throw fail('INVALID_EVENT', '챔스 대회 형식을 확인해 주세요.');
    }
    const first = ({seed, team, bye}) => ({seed, team, bye});
    const side = data => {
      if (!data) return null;
      const {team, opponent, score, against, penaltyScore, extraFouls, pointDeduction, forfeit, seed, bye,
        nextMatchNo, goals, assists, fouls, mom, keeper, lineup, youtube, sourceText} = data;
      const records = (items = []) => items.map(({player, count, kind}) => ({player, count, kind}));
      const originals=Object.fromEntries(Object.keys(sourceFields).flatMap(field=>{
        const value=sourceText?.[field];
        return typeof value==='string' && value.length<=32767 ? [[field,value]] : [];
      }));
      return {team, opponent, score, against, penaltyScore, extraFouls, pointDeduction, forfeit, seed, bye, nextMatchNo,
        goals: records(goals), assists: records(assists), fouls: records(fouls), mom: records(mom),
        keeper, lineup: Array.isArray(lineup) ? lineup.map(name => typeof name === 'string' ? name : null) : null, youtube,
        ...(Object.keys(originals).length?{sourceText:originals}:{})};
    };
    const seeds = event.seeds.map(first).sort((a,b)=>a.seed-b.seed);
    const fixtures = event.fixtures.map(({id, eventId, matchNo, date, round, home, away}) =>
      ({id, eventId, matchNo, date, round, home:side(home), away:side(away)})).sort((a,b)=>a.id.localeCompare(b.id));
    const ids = fixtureIds({fixtures});
    const completedFixtureIds = [...new Set(event.completedFixtureIds || [])].sort();
    if (completedFixtureIds.some(id=>!ids.has(id))) throw fail('INVALID_COMPLETION', '대회에 속한 경기만 완료로 승인할 수 있습니다.');
    const sourceRows = (event.sourceRows || []).filter(row => Number.isSafeInteger(row) && row > 0).sort((a,b)=>a-b);
    return {schemaVersion, eventId, competition, season, half, format, seeds, fixtures, completedFixtureIds, sourceRows};
  }

  function payload(event) {
    return stableJson({seeds:event.seeds, fixtures:event.fixtures, completedFixtureIds:event.completedFixtureIds, sourceRows:event.sourceRows});
  }

  function toWire(event, expectedRevision, approved) {
    const {schemaVersion,eventId,competition,season,half,format} = event;
    return {schemaVersion,eventId,competition,season,half,format,revision:expectedRevision+1,
      payload:payload(event),updatedBy:approved.uid,updatedAt:approved.timestamp,checkedLeagueRevision:approved.leagueRevision};
  }

  function assembleMixedUpdate(league, batch) {
    const updates = {'ggfc/v3':league,...batch.updates};
    const size = bytes(JSON.stringify(updates));
    return {updates,size,limit:mixedLimit,valid:size<=mixedLimit};
  }

  function compareEvent(event, current) {
    const next = eventData(event);
    const before = current ? eventData(current) : null;
    // Source row positions do not affect whether the underlying tournament changed.
    const fingerprint = value => {
      const {sourceRows, ...content} = value;
      return stableJson(content);
    };
    const existing = new Map((before?.fixtures || []).map(fixture=>[fixture.id,fixture]));
    const nextIds = fixtureIds(next);
    const changes = [];
    for (const fixture of next.fixtures) {
      const old = existing.get(fixture.id);
      if (stableJson(old) !== stableJson(fixture)) changes.push({id:fixture.id, before:old || null, after:fixture});
    }
    const removed = [...existing.keys()].filter(id=>!nextIds.has(id));
    return {next, changed:!before || fingerprint(before) !== fingerprint(next), changes, removed};
  }

  function create({connection, engine, keeperEntries, youtubeUrls = ()=>[], waitMs = 12000}) {
    const pending = new Map();
    const message = {
      disabled:'챔스 저장 경로는 아직 운영 승인 전입니다.',
      offline:'서버 연결 후 다시 확인해 주세요.',
      denied:'챔스 저장 권한을 확인해 주세요.'
    };
    function access(writing = false) {
      const context = connection();
      if (!context.enabled) throw fail('STORAGE_DISABLED',message.disabled);
      if (!context.online || !context.publicRef) throw fail('STORAGE_OFFLINE',message.offline);
      if (writing && (!context.canWrite || !context.uid || !context.ref || !context.update)) throw fail('STORAGE_DENIED',message.denied);
      return context;
    }

    function publicEvent(event, revision) {
      const {eventId,schemaVersion,competition,season,half,format,seeds}=event;
      const completed = new Set(event.completedFixtureIds);
      const side = (record, publish)=>{
        const {team,opponent,score,against,penaltyScore,extraFouls,pointDeduction,seed,bye,nextMatchNo}=record;
        const forfeit=engine.forfeitFlag(record.forfeit);
        const result={team,opponent,score,against,penaltyScore,extraFouls,pointDeduction,seed,bye,nextMatchNo,
          forfeit:forfeit===null?'UNKNOWN':forfeit?'Y':'N'};
        if (!publish) return result;
        for (const field of counters) result[field]=record[field];
        result.zero=Object.fromEntries(counters.filter(field=>/^\s*0\s*$/.test(record.sourceText?.[field] ?? '')).map(field=>[field,true]));
        result.lineup=record.lineup;
        if (record.keeper) {
          const {rows,invalid}=keeperEntries(record.keeper,record);
          if (invalid) result.keeperInvalid=true;
          else result.keepers=rows;
        }
        result.videos=youtubeUrls(record.youtube).map(url=>{
          const parsed=new URL(url);
          const id=parsed.searchParams.get('v')||parsed.pathname.split('/').filter(Boolean).at(-1);
          return /^[-_A-Za-z0-9]{1,32}$/.test(id||'')?'https://youtu.be/'+id:null;
        }).filter(Boolean).slice(0,14);
        return result;
      };
      const fixtures=event.fixtures.map(({id,matchNo,date,round,home,away})=>{
        const approved=completed.has(id);
        return {matchNo,date,round,approved,sides:{home:side(home,approved),away:side(away,approved)}};
      });
      return {eventId,schemaVersion,competition,season,half,format,revision,seeds,fixtures};
    }

    function writePair(event, expectedRevision, approved) {
      const full=toWire(event,expectedRevision,approved);
      return {[path+'/'+event.eventId]:full,[publicPath+'/'+event.eventId]:JSON.parse(JSON.stringify(publicEvent(event,full.revision)))};
    }

    function fromWire(raw, eventId) {
      if (raw == null) return null;
      if (raw.eventId !== eventId || !Number.isSafeInteger(raw.revision) || raw.revision < 1 ||
          typeof raw.payload !== 'string' || bytes(raw.payload) > maxBytes) {
        throw fail('STORAGE_CORRUPT', '서버의 챔스 대회 형식을 확인해 주세요.');
      }
      const {schemaVersion, competition, season, half, format, revision, updatedAt, updatedBy} = raw;
      let decoded;
      try { decoded=JSON.parse(raw.payload); }
      catch(error){throw fail('STORAGE_CORRUPT','저장된 챔스 원본 형식을 확인해 주세요.');}
      if (!decoded || typeof decoded!=='object') throw fail('STORAGE_CORRUPT','저장된 챔스 원본 형식을 확인해 주세요.');
      const {seeds,fixtures,completedFixtureIds,sourceRows} = decoded;
      const event = eventData({eventId,schemaVersion,competition,season,half,format,seeds,fixtures,completedFixtureIds,sourceRows});
      if (issuesHaveErrors(engine.validateTournamentBracket(event,{completedFixtureIds:event.completedFixtureIds}))) {
        throw fail('STORAGE_CORRUPT','서버의 챔스 대진을 확인해 주세요.');
      }
      return {...event, revision, updatedAt, updatedBy};
    }

    function fromPublic(raw, eventId) {
      if (!raw || raw.eventId!==eventId || !Number.isSafeInteger(raw.revision) || raw.revision<1 || !raw.seeds) {
        throw fail('STORAGE_CORRUPT','공개 챔스 기록 형식을 확인해 주세요.');
      }
      const side = record=>{
        const {team,opponent,score,against,penaltyScore,extraFouls,pointDeduction,seed,bye,nextMatchNo,forfeit}=record;
        const positions=Object.keys(record.lineup||{});
        if ((record.lineup&&typeof record.lineup!=='object') || positions.some(index=>!/^(?:[0-9]|1[0-3])$/.test(index)||
          (record.lineup[index]!=null&&typeof record.lineup[index]!=='string'))) {
          throw fail('STORAGE_CORRUPT','공개 챔스 출전명단 형식을 확인해 주세요.');
        }
        const lineup=positions.length?Array.from({length:Math.max(...positions.map(Number))+1},(_,index)=>record.lineup[index]??null):null;
        const stats=Object.fromEntries(counters.map(field=>[field,Object.values(record[field]||{})]));
        const sourceText=Object.fromEntries(counters.filter(field=>record.zero?.[field]===true).map(field=>[field,'0']));
        const keeper=record.keeperInvalid===true?'기록 확인 필요':Object.values(record.keepers||{}).map(({name,conceded,minutes})=>name+' '+conceded+'('+minutes+')').join(', ');
        return {...stats,team,opponent,score,against,penaltyScore,extraFouls,pointDeduction,seed,bye,nextMatchNo,forfeit,
          lineup,sourceText,keeper,youtube:Object.values(record.videos||{}).join('\n')};
      };
      const completedFixtureIds=[];
      const fixtures=Object.values(raw.fixtures||{}).map(({matchNo,date,round,sides,approved})=>{
        const id=eventId+':'+matchNo;
        if (approved===true) completedFixtureIds.push(id);
        return {id,eventId,matchNo,date,round,home:side(sides.home),away:side(sides.away)};
      });
      const event=eventData({...raw,eventId,seeds:Object.values(raw.seeds),fixtures,completedFixtureIds,sourceRows:[]});
      if (issuesHaveErrors(engine.validateTournamentBracket(event,{completedFixtureIds}))) throw fail('STORAGE_CORRUPT','공개 챔스 대진을 확인해 주세요.');
      return {...event,revision:raw.revision};
    }

    async function loadTournamentEvent(eventId) {
      if (!validId(eventId)) throw fail('INVALID_EVENT','대회ID를 확인해 주세요.');
      const snapshot = await access(true).ref.child(eventId).get();
      return fromWire(snapshot.val(),eventId);
    }

    async function loadTournamentEvents() {
      const snapshot = await access().publicRef.get();
      const events=[], rejected=[];
      for (const [id,value] of Object.entries(snapshot.val() || {})) {
        try { events.push(fromPublic(value,id)); }
        catch(error){ rejected.push(id); }
      }
      events.sort((a,b)=>b.season-a.season || b.half.localeCompare(a.half) || a.eventId.localeCompare(b.eventId));
      return {events,rejected};
    }

    function validateTournamentStorage(event) {
      const normalized = eventData(event);
      const issues = engine.validateTournamentBracket(normalized,{completedFixtureIds:normalized.completedFixtureIds});
      // Check recorded downstream teams against the proposed scores before approval.
      // The trial carries no completion state into the stored event.
      const proposed = engine.validateTournamentBracket(normalized,{completedFixtureIds:normalized.fixtures.map(match=>match.id)});
      const discovered = new Set(issues.map(item=>stableJson(item)));
      for (const item of proposed) {
        if (item.severity === 'ERROR' && !discovered.has(stableJson(item))) issues.push(item);
      }
      const size = bytes(payload(normalized));
      if (size > maxBytes) throw fail('STORAGE_TOO_LARGE','대회 기록의 공유 저장 한도를 넘었습니다.');
      return {valid:!issuesHaveErrors(issues),issues,bytes:size};
    }

    async function writeEvent(event, expectedRevision, approved) {
      const ref = approved.ref.child(event.eventId);
      const current = fromWire((await ref.get()).val(),event.eventId);
      const difference = compareEvent(event,current);
      if (!difference.changed) {
        const published=(await approved.publicRef.child(event.eventId).get()).val();
        let mirrored=null;
        try { mirrored=fromPublic(published,event.eventId); } catch(error) {}
        if (mirrored?.revision===current.revision) return {status:'UNCHANGED',event:current};
      }
      if ((current?.revision || 0) !== expectedRevision) throw fail('STORAGE_CONFLICT','다른 관리자가 대회를 변경했습니다. 미리보기를 다시 확인해 주세요.');
      if (difference.removed.length) throw fail('FIXTURE_REMOVAL','이미 저장된 대진이 파일에서 빠져 있습니다. 기존 대진을 포함한 파일을 사용해 주세요.');
      const live=access(true);
      if (live.uid!==approved.uid || live.leagueRevision!==approved.leagueRevision) throw fail('LEAGUE_CONFLICT','공유 리그 기록이 변경됐습니다. 파일을 다시 확인해 주세요.');
      try { await live.update(writePair(event,expectedRevision,approved)); }
      catch (error) {
        if (!/permission/i.test(String(error.code||''))) throw error;
        const latest=fromWire((await ref.get()).val(),event.eventId);
        if (connection().leagueRevision!==approved.leagueRevision) throw fail('LEAGUE_CONFLICT','공유 리그 기록이 변경됐습니다. 파일을 다시 확인해 주세요.');
        if ((latest?.revision||0)!==expectedRevision) throw fail('STORAGE_CONFLICT','다른 관리자가 대회를 변경했습니다. 미리보기를 다시 확인해 주세요.');
        throw error;
      }
      return {status:'SAVED',event:{...event,revision:expectedRevision+1}};
    }

    async function saveTournamentEvent(event, expectedRevision) {
      const context = access(true);
      if (!Number.isSafeInteger(context.leagueRevision) || context.leagueRevision < 1) {
        throw fail('LEAGUE_CONFLICT','공유 리그 기록을 먼저 확인해 주세요.');
      }
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw fail('INVALID_REVISION','미리보기의 저장 버전을 확인해 주세요.');
      const normalized = eventData(event);
      if (!validateTournamentStorage(normalized).valid) throw fail('INVALID_BRACKET','대진 또는 경기 완료 검증 오류를 수정해 주세요.');
      if (pending.has(normalized.eventId)) return {status:'UNCONFIRMED', event:null};
      const write = writeEvent(normalized,expectedRevision,context).finally(()=>pending.delete(normalized.eventId));
      pending.set(normalized.eventId,write);
      let timer;
      try {
        return await Promise.race([
          write,
          new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'UNCONFIRMED',event:null}),waitMs);})
        ]);
      } finally {
        clearTimeout(timer);
      }
    }

    function planMixedBatch(selections, expectedLeagueRevision) {
      const context=access(true);
      if (!Number.isSafeInteger(expectedLeagueRevision) || expectedLeagueRevision<1 || context.leagueRevision!==expectedLeagueRevision) {
        throw fail('LEAGUE_CONFLICT','공유 리그 기록이 변경됐습니다. 파일을 다시 확인해 주세요.');
      }
      const ids=new Set();
      const candidates=selections.map(({event,expectedRevision})=>{
        const normalized=eventData(event);
        if (ids.has(normalized.eventId) || !Number.isSafeInteger(expectedRevision) || expectedRevision<0) {
          throw fail('INVALID_EVENT','미리보기의 대회와 저장 버전을 확인해 주세요.');
        }
        ids.add(normalized.eventId);
        if (!validateTournamentStorage(normalized).valid) throw fail('INVALID_BRACKET','대진 또는 경기 완료 검증 오류를 수정해 주세요.');
        return {event:normalized,expectedRevision};
      });
      if (!candidates.length) throw fail('INVALID_EVENT','함께 저장할 챔스 대회가 없습니다.');
      return {uid:context.uid,leagueRevision:expectedLeagueRevision,candidates,
        updates:Object.fromEntries(candidates.flatMap(({event,expectedRevision})=>Object.entries(writePair(event,expectedRevision,context))))};
    }

    async function prepareMixedBatch(selections, expectedLeagueRevision) {
      const plan=planMixedBatch(selections,expectedLeagueRevision),context=access(true);
      await Promise.all(plan.candidates.map(async ({event,expectedRevision})=>{
        const previous=fromWire((await context.ref.child(event.eventId).get()).val(),event.eventId);
        if ((previous?.revision || 0)!==expectedRevision) throw fail('STORAGE_CONFLICT','다른 관리자가 대회를 변경했습니다. 미리보기를 다시 확인해 주세요.');
        if (compareEvent(event,previous).removed.length) throw fail('FIXTURE_REMOVAL','이미 저장된 대진이 파일에서 빠져 있습니다. 기존 대진을 포함한 파일을 사용해 주세요.');
      }));
      return plan;
    }

    return {loadTournamentEvents,loadTournamentEvent,saveTournamentEvent,validateTournamentStorage,planMixedBatch,prepareMixedBatch};
  }

  return Object.freeze({path,publicPath,create,compareEvent,assembleMixedUpdate});
})();
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentStorage;
