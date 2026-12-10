/* Read-only Champions League workbook validation. */
const GGFCTournamentDb = (() => {
  const playerHeaders = Array.from({length: 14}, (_, i) => '선수' + (i + 1));
  const headers = Object.freeze([
    '날짜', '대회', '반기', '라운드', '경기번호', '팀', '상대팀', '득점', '실점',
    '추가 파울', '승점삭감', '몰수패', '득점자', '도움', '개인파울', '키퍼실점', 'PK', 'MOM',
    '득점자 열 검사', ...playerHeaders, '유튜브 링크', '대회ID', '시드순위', '부전승', '다음경기번호'
  ]);
  const format = new Map([
    ['6R-A', {round: 'R6', home: [5], away: [4]}],
    ['6R-B', {round: 'R6', home: [6], away: [3]}],
    ['4R-A', {round: 'R4', home: [1], away: [4, 5]}],
    ['4R-B', {round: 'R4', home: [3, 6], away: [2]}],
    ['2R-A', {round: 'R2', home: [1, 4, 5], away: [2, 3, 6]}]
  ]);
  const text = value => String(value ?? '').normalize('NFKC').trim();
  const key = value => text(value).replace(/\s+/g, '').toUpperCase();
  const knownHeaders = new Set(headers.map(key));
  const sourceFields = Object.freeze({
    competition:'대회',half:'반기',round:'라운드',team:'팀',opponent:'상대팀',forfeit:'몰수패',
    goals:'득점자',assists:'도움',fouls:'개인파울',keeper:'키퍼실점',mom:'MOM',check:'득점자 열 검사',youtube:'유튜브 링크'
  });
  const competitionKeys = new Set(['챔스', '챔피언스리그', 'GGFC챔피언스리그', 'CHAMPIONS', 'CHAMPIONSLEAGUE']);
  const roundNames = new Map([
    ['6강', 'R6'], ['6R', 'R6'], ['R6', 'R6'],
    ['4강', 'R4'], ['4R', 'R4'], ['R4', 'R4'], ['준결승', 'R4'],
    ['결승', 'R2'], ['2강', 'R2'], ['2R', 'R2'], ['R2', 'R2'], ['FINAL', 'R2']
  ]);
  const specialNames = new Map([
    ['자책', 'OWN_GOAL'], ['자책골', 'OWN_GOAL'], ['OG', 'OWN_GOAL'], ['OWNGOAL', 'OWN_GOAL'],
    ['베네핏', 'BENEFIT'], ['베네핏골', 'BENEFIT_GOAL'], ['BENEFIT', 'BENEFIT'], ['어드밴티지', 'BENEFIT']
  ]);

  function isTournamentSheet(name, header = []) {
    if (competitionKeys.has(key(name))) return true;
    const fields = new Set(header.map(key));
    return fields.has('대회ID') && ['시드순위', '부전승', '다음경기번호'].some(name => fields.has(name));
  }

  function findHeaderIndex(rows) {
    let index = -1;
    let highest = 0;
    rows.forEach(({cells}, i) => {
      const score = new Set(cells.map(key).filter(name => knownHeaders.has(name))).size;
      if (score <= highest) return;
      highest = score;
      index = i;
    });
    return index;
  }

  function normalizeDate(value, date1904) {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
    const raw = text(value);
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const serial = Math.floor(Number(raw));
      if (!Number.isSafeInteger(serial) || serial < (date1904 ? 0 : 1) || serial > 2958465 || (!date1904 && serial === 60)) return null;
      const origin = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
      const offset = !date1904 && serial > 60 ? serial - 1 : serial;
      const date = new Date(origin + offset * 86400000).toISOString().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    }
    const parts = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(raw);
    if (!parts) return null;
    const iso = [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-');
    const parsed = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
  }

  function normalizeTournamentRow(source, columns, context) {
    const get = field => source.cells[columns.get(key(field))] ?? null;
    const read = field => text(get(field));
    const issue = (severity, code, field, message) => context.issues.push({severity, code, field, message, rows: [source.rowNumber]});
    const integer = (field, code) => {
      const raw = get(field);
      if (raw == null || typeof raw === 'string' && !text(raw)) return null;
      const value = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(text(raw)) ? Number(text(raw)) : NaN;
      if (Number.isSafeInteger(value) && value >= 0) return value;
      issue('ERROR', code, field, field + '은(는) 0 이상의 정수여야 합니다.');
      return null;
    };
    const entries = field => {
      const result = [];
      for (const token of read(field).split(/[\r\n,\/;·|]+/)) {
        for (const {player: parsed, g} of context.parseScorers(token)) {
          // The legacy parser strips a terminal 골 unit. Keep the explicit benefit label.
          const player = parsed === '베네핏' && key(token).startsWith('베네핏골') ? '베네핏골' : parsed;
          const kind = specialNames.get(key(player).replace(/[._-]/g, '')) || 'PLAYER';
          const same = result.find(entry => entry.player === player);
          if (same) same.count += g;
          else result.push({player, count: g, kind});
        }
      }
      return result;
    };
    const date = normalizeDate(get('날짜'), context.date1904);
    const competition = key(get('대회'));
    const half = {H1: 'H1', H2: 'H2', 상반기: 'H1', 하반기: 'H2'}[key(get('반기'))] || null;
    const eventId = read('대회ID');
    const matchNo = key(get('경기번호'));
    const nextMatchNo = key(get('다음경기번호')) || null;
    const round = roundNames.get(key(get('라운드'))) || null;
    const team = read('팀');
    const opponent = read('상대팀');
    const score = integer('득점', 'INVALID_SCORE');
    const against = integer('실점', 'INVALID_SCORE');
    const penaltyScore = integer('PK', 'INVALID_PK');
    const extraFouls = integer('추가 파울', 'INVALID_EXTRA_FOULS');
    const pointDeduction = integer('승점삭감', 'INVALID_DEDUCTION');
    const seed = integer('시드순위', 'INVALID_SEED');
    const bye = key(get('부전승'));
    const forfeit = key(get('몰수패'));
    const roster = playerHeaders.map(read);
    const players = roster.filter(Boolean);
    const goals = entries('득점자');
    const assists = entries('도움');
    const fouls = entries('개인파울');
    const mom = entries('MOM');
    const sourceText = Object.fromEntries(Object.entries(sourceFields).flatMap(([field,header])=>{
      const value=get(header);
      return value==null || value==='' ? [] : [[field,String(value)]];
    }));

    if (!date) issue('ERROR', 'INVALID_DATE', '날짜', '유효한 경기 날짜를 입력하세요.');
    if (!competitionKeys.has(competition)) issue('ERROR', 'INVALID_COMPETITION', '대회', '챔스 대회명인지 확인하세요.');
    if (!eventId) issue('ERROR', 'MISSING_EVENT_ID', '대회ID', '대회ID가 필요합니다.');
    else if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(eventId)) issue('ERROR', 'INVALID_EVENT_ID', '대회ID', '대회ID는 영문·숫자·하이픈·밑줄로 입력하세요.');
    if (!half) issue('ERROR', 'INVALID_HALF', '반기', '상반기 또는 하반기를 입력하세요.');
    const eventDate = /^CL-(\d{4})-(H[12])(?:[-_].+)?$/i.exec(eventId);
    if (date && half && (half !== (+date.slice(5, 7) <= 6 ? 'H1' : 'H2') || eventDate && (eventDate[1] !== date.slice(0, 4) || eventDate[2].toUpperCase() !== half))) {
      issue('ERROR', 'DATE_HALF_MISMATCH', '반기', '날짜·반기·대회ID의 시즌이 일치하지 않습니다.');
    }
    if (!format.has(matchNo)) issue('ERROR', 'INVALID_MATCH_NO', '경기번호', '6R-A·6R-B·4R-A·4R-B·2R-A 중 하나를 입력하세요.');
    if (!round || format.has(matchNo) && format.get(matchNo).round !== round) issue('ERROR', 'ROUND_MISMATCH', '라운드', '경기번호에 맞는 라운드를 입력하세요.');
    if (!team || !opponent || team === opponent) issue('ERROR', 'INVALID_TEAMS', '팀', '서로 다른 두 팀이 필요합니다.');
    if (seed === null || seed < 1 || seed > 6) issue('ERROR', 'SEED_RANGE', '시드순위', '시드순위는 1~6이어야 합니다.');
    if (bye !== 'Y' && bye !== 'N') issue('ERROR', 'INVALID_BYE', '부전승', '부전승은 Y 또는 N이어야 합니다.');
    else if (seed !== null && seed >= 1 && seed <= 6 && (bye === 'Y') !== (seed <= 2)) issue('ERROR', 'BYE_SEED_MISMATCH', '부전승', '시드 1·2위만 부전승 표기를 사용할 수 있습니다.');
    if (nextMatchNo && (!format.has(nextMatchNo) || nextMatchNo === matchNo)) issue('ERROR', 'INVALID_NEXT_MATCH', '다음경기번호', '유효한 다음경기번호를 입력하세요.');
    if (score !== null && goals.reduce((sum, goal) => sum + goal.count, 0) !== score) {
      issue('WARNING', 'SCORER_TOTAL', '득점자', '득점자 합계가 팀 득점과 일치하지 않습니다.');
    }
    if (!players.length) issue('PENDING', 'MISSING_ROSTER', '출전명단', '출전명단이 입력되지 않았습니다.');
    if (context.registeredPlayers) {
      const recordedNames = new Set([...players, ...[...goals, ...assists, ...fouls, ...mom].filter(entry => entry.kind === 'PLAYER').map(entry => entry.player)]);
      for (const name of recordedNames) {
        if (!context.registeredPlayers.has(key(name))) issue('WARNING', 'UNREGISTERED_PLAYER', '선수', '등록 명단에서 확인되지 않은 선수: ' + name);
      }
    }
    return {
      rowNumber: source.rowNumber, eventId, date, half, round, matchNo, team, opponent,
      score, against, penaltyScore, extraFouls, pointDeduction, forfeit: forfeit || null,
      seed, bye: bye === 'Y' ? true : bye === 'N' ? false : null, nextMatchNo,
      goals, assists, fouls, mom, keeper: read('키퍼실점') || null, sourceText,
      lineup: players.length ? roster.map(name => name || null) : null,
      youtube: read('유튜브 링크') || null
    };
  }

  function groupBy(rows, field) {
    const groups = new Map();
    for (const row of rows) {
      const value = row[field];
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(row);
    }
    return groups;
  }

  function buildTournamentSeeds(rows, issue) {
    const seeds = [];
    const owners = new Map();
    for (const [team, appearances] of groupBy(rows.filter(row => row.team && row.seed >= 1 && row.seed <= 6), 'team')) {
      const ranks = new Set(appearances.map(row => row.seed));
      if (ranks.size !== 1) {
        issue('ERROR', 'INCONSISTENT_SEED', appearances, team + '의 시드가 경기마다 다릅니다.');
        continue;
      }
      const [{seed, bye}] = appearances;
      if (owners.has(seed)) issue('ERROR', 'DUPLICATE_SEED', [...owners.get(seed), ...appearances], '시드 ' + seed + '에 서로 다른 팀이 배정됐습니다.');
      else owners.set(seed, appearances);
      const consistentBye = appearances.every(row => row.bye === bye);
      seeds.push({team, seed, bye: consistentBye ? bye : null});
    }
    return seeds.sort((a, b) => a.seed - b.seed || a.team.localeCompare(b.team, 'ko'));
  }

  function buildTournamentFixtures(rows, issue) {
    const matches = groupBy(rows, 'matchNo');
    const fixtures = [];
    for (const [matchNo, slot] of format) {
      const pair = matches.get(matchNo);
      if (!pair) continue;
      if (new Set(pair.map(row => row.team)).size !== pair.length) issue('ERROR', 'DUPLICATE_MATCH_ROW', pair, '같은 경기의 팀 행이 중복됐습니다.');
      if (pair.length !== 2) {
        issue('ERROR', 'MATCH_ROW_COUNT', pair, '한 경기에 두 팀의 행이 각각 하나씩 필요합니다.');
        continue;
      }
      const [a, b] = pair;
      const reciprocal = a.team && b.team && a.team !== b.team && a.team === b.opponent && b.team === a.opponent;
      if (!reciprocal) issue('ERROR', 'OPPONENT_MISMATCH', pair, '두 행의 팀과 상대팀이 서로 일치하지 않습니다.');
      const sameFixture = a.date && a.date === b.date && a.half && a.half === b.half && a.round === slot.round && b.round === slot.round;
      if (!sameFixture) issue('ERROR', 'FIXTURE_METADATA_MISMATCH', pair, '두 행의 날짜·반기·라운드가 일치해야 합니다.');
      if (a.score !== null && b.against !== null && a.score !== b.against || b.score !== null && a.against !== null && b.score !== a.against) {
        issue('ERROR', 'SCORE_MISMATCH', pair, '자기 팀 득점과 상대 행 실점이 일치하지 않습니다.');
      }
      const hasScore = pair.every(row => row.score !== null && row.against !== null);
      if (!hasScore) issue('PENDING', 'MISSING_SCORE', pair, '득점 또는 실점 입력을 기다리고 있습니다.');
      const pkCount = pair.filter(row => row.penaltyScore !== null).length;
      if (pkCount === 1) issue('PENDING', 'PARTIAL_PK', pair, '한 팀의 PK 점수만 입력됐습니다.');
      if (hasScore && pkCount > 0 && a.score !== b.score) issue('ERROR', 'UNEXPECTED_PK', pair, '정규 득점이 동점인 경기만 PK를 입력할 수 있습니다.');
      if (hasScore && a.score === b.score && (pkCount === 0 || pkCount === 2 && a.penaltyScore === b.penaltyScore)) {
        issue('PENDING', 'UNRESOLVED_PK', pair, '동점 경기의 PK 결과가 미확정입니다.');
      }
      const home = pair.find(row => slot.home.includes(row.seed));
      const away = pair.find(row => slot.away.includes(row.seed));
      if (!home || !away) issue('ERROR', 'SEED_SLOT_MISMATCH', pair, '입력된 시드가 이 라운드의 대진 슬롯과 맞지 않습니다.');
      if (!reciprocal || !sameFixture || !home || !away) continue;
      const side = ({rowNumber, eventId, date, half, round, matchNo, ...fields}) => fields;
      fixtures.push({id: home.eventId + ':' + matchNo, eventId: home.eventId, matchNo, date: home.date, round: slot.round, home: side(home), away: side(away)});
    }
    return fixtures;
  }

  function validateTournamentRows(rows, issues) {
    const events = [];
    const ordered = [...groupBy(rows.filter(row => row.eventId), 'eventId')].sort(([a], [b]) => a.localeCompare(b));
    for (const [eventId, records] of ordered) {
      const issue = (severity, code, affected, message) => issues.push({
        severity, code, eventId, matchNo: affected.every(row => row.matchNo === affected[0]?.matchNo) ? affected[0]?.matchNo : undefined,
        rows: affected.map(row => row.rowNumber).sort((a, b) => a - b), message
      });
      const periods = new Set(records.filter(row => row.date && row.half).map(row => row.date.slice(0, 4) + '-' + row.half));
      if (periods.size > 1) issue('ERROR', 'EVENT_PERIOD_MISMATCH', records, '같은 대회ID의 시즌 또는 반기가 서로 다릅니다.');
      const seeds = buildTournamentSeeds(records, issue);
      const fixtures = buildTournamentFixtures(records, issue);
      const [period] = periods;
      events.push({schemaVersion: 1, eventId, competition: 'CHAMPIONS', season: periods.size === 1 ? Number(period.slice(0, 4)) : null,
        half: periods.size === 1 ? period.slice(5) : null, format: 'SIX_TEAM_KNOCKOUT', seeds, fixtures});
    }
    return events;
  }

  function summarize(rows, events) {
    const fixtures = events.flatMap(event => event.fixtures);
    const sides = fixtures.flatMap(fixture => [fixture.home, fixture.away]);
    const goals = sides.flatMap(side => side.goals);
    return {
      rows: rows.length, events: events.length, teams: events.reduce((n, event) => n + event.seeds.length, 0), fixtures: fixtures.length,
      penaltyFixtures: fixtures.filter(fixture => fixture.home.penaltyScore !== null && fixture.away.penaltyScore !== null).length,
      goals: sides.reduce((n, side) => n + (side.score ?? 0), 0),
      playerGoals: goals.filter(goal => goal.kind === 'PLAYER').reduce((n, goal) => n + goal.count, 0),
      specialGoals: goals.filter(goal => goal.kind !== 'PLAYER').reduce((n, goal) => n + goal.count, 0),
      penalties: sides.reduce((n, side) => n + (side.penaltyScore ?? 0), 0)
    };
  }

  function parseTournamentSheet({name, rows, date1904 = false}, {parseScorers, registeredPlayers} = {}) {
    if (typeof parseScorers !== 'function') throw new TypeError('득점자 파서가 필요합니다.');
    const index = findHeaderIndex(rows);
    const sourceHeader = rows[index];
    const issues = [];
    const columns = new Map();
    for (const [i, value] of (sourceHeader?.cells || []).entries()) {
      const field = key(value);
      if (!field) continue;
      if (columns.has(field)) issues.push({severity: 'ERROR', code: 'DUPLICATE_HEADER', field: text(value), rows: [sourceHeader.rowNumber], message: '중복 헤더: ' + text(value)});
      else columns.set(field, i);
    }
    for (const header of headers) {
      if (!columns.has(key(header))) issues.push({severity: 'ERROR', code: 'MISSING_HEADER', field: header, rows: sourceHeader ? [sourceHeader.rowNumber] : [], message: '필수 헤더 누락: ' + header});
    }
    const copy = ({rowNumber, cells, originalCells}) => ({rowNumber, cells: cells.slice(), ...(originalCells && {originalCells: originalCells.map(cell => ({...cell}))})});
    const sourceRows = rows.slice(index + 1).filter(row => row.cells.some(value => text(value))).map(copy);
    const context = {issues, date1904, parseScorers, registeredPlayers: registeredPlayers?.length ? new Set(registeredPlayers.map(key)) : null};
    const normalized = issues.length ? [] : sourceRows.map(source => normalizeTournamentRow(source, columns, context));
    const events = validateTournamentRows(normalized, issues);
    if (!issues.length && !sourceRows.length) issues.push({severity: 'PENDING', code: 'NO_RECORDS', rows: [], message: '챔스 경기 입력을 기다리고 있습니다.'});
    return {name, schemaVersion: 1, valid: !issues.some(issue => issue.severity === 'ERROR'), sourceHeader: sourceHeader ? copy(sourceHeader) : null, sourceRows,
      issues, events, summary: {...summarize(sourceRows, events), columns: headers.filter(header => columns.has(key(header))).length}};
  }

  return Object.freeze({headers, sourceFields, isTournamentSheet, parseTournamentSheet});
})();
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentDb;
