const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {headers, isTournamentSheet, parseTournamentSheet} = require('../assets/ggfc-tournament-db.js');

const app = fs.readFileSync(path.join(__dirname, '../assets/ggfc-app.js'), 'utf8');
const scorerSource = /^function parseScorers\([^]*?^\}/m.exec(app)[0];
const parseScorers = vm.runInThisContext('(' + scorerSource + ')');
const registeredPlayers = ['선수갑', '선수을', '선수병', '선수정'];
const seed = {A: 1, B: 2, C: 3, D: 4, E: 5, F: 6};
const findColumn = name => headers.indexOf(name);
const row = (no, round, team, opponent, score, against, pk, goals, next = null) => ({
  날짜: '2026-11-20', 대회: '챔스', 반기: '하반기', 라운드: round, 경기번호: no, 팀: team, 상대팀: opponent,
  득점: score, 실점: against, PK: pk, 득점자: goals, 대회ID: 'CL-2026-H2',
  시드순위: seed[team], 부전승: seed[team] <= 2 ? 'Y' : 'N', 다음경기번호: next
});

function workbook() {
  const data = [
    row('6R-A', '6강', 'E', 'D', 3, 3, 2, '선수갑, 선수을 2골', '4R-A'),
    row('6R-A', '6강', 'D', 'E', 3, 3, 0, '선수병3'),
    row('6R-B', '6강', 'F', 'C', 5, 1, null, '선수갑5', '4R-B'),
    row('6R-B', '6강', 'C', 'F', 1, 5, null, '선수정'),
    row('4R-A', '4강', 'A', 'E', 1, 3, null, '선수을'),
    row('4R-A', '4강', 'E', 'A', 3, 1, null, '선수병2, OG', '2R-A'),
    row('4R-B', '4강', 'F', 'B', 3, 2, null, '선수갑, 선수을2', '2R-A'),
    row('4R-B', '4강', 'B', 'F', 2, 3, null, '베네핏, 선수병'),
    row('2R-A', '결승', 'E', 'F', 4, 4, 0, '베네핏골, 선수갑, 선수을, 선수정'),
    row('2R-A', '결승', 'F', 'E', 4, 4, 2, '선수병(3), 선수정')
  ];
  return {
    name: '챔스',
    rows: [{rowNumber: 1, cells: [...headers]}, ...data.map((values, i) => ({
      rowNumber: i + 2, cells: headers.map(header => values[header] ?? null)
    }))]
  };
}

function set(sheet, index, field, value) {
  sheet.rows[index].cells[findColumn(field)] = value;
}

function inspect(sheet = workbook()) {
  return parseTournamentSheet(sheet, {parseScorers, registeredPlayers});
}

function checkIssue(report, code, severity) {
  const issue = report.issues.find(issue => issue.code === code);
  assert.ok(issue, code + ' missing');
  assert.equal(issue.severity, severity);
  return issue;
}

test('38 columns, ten team rows, six seeded teams and five physical fixtures', () => {
  const report = inspect();
  assert.equal(report.valid, true);
  assert.deepEqual(report.summary, {columns: 38, rows: 10, events: 1, teams: 6, fixtures: 5, penaltyFixtures: 2, goals: 29, playerGoals: 26, specialGoals: 3, penalties: 4});
  const [event] = report.events;
  assert.equal(event.eventId, 'CL-2026-H2');
  assert.deepEqual(event.seeds.map(x=>[x.seed,x.bye]), [[1,true],[2,true],[3,false],[4,false],[5,false],[6,false]]);
  assert.deepEqual(event.fixtures.map(f=>[f.matchNo,f.home.team,f.away.team]), [
    ['6R-A','E','D'], ['6R-B','F','C'], ['4R-A','A','E'], ['4R-B','F','B'], ['2R-A','E','F']
  ]);
  assert.equal(event.fixtures[0].id, 'CL-2026-H2:6R-A');
  const special = event.fixtures.flatMap(f=>[...f.home.goals,...f.away.goals]).filter(g=>g.kind!=='PLAYER');
  assert.deepEqual(special.map(g=>g.kind), ['OWN_GOAL','BENEFIT','BENEFIT_GOAL']);
  assert.equal(report.issues.filter(x=>x.code==='MISSING_ROSTER').length, 10);
  assert.equal(event.fixtures[0].home.lineup, null);
});

test('row and column order cannot change fixture ids, slots or normalized data', () => {
  const ordered = inspect();
  const shuffled = workbook();
  const perm = headers.map((_,i)=>i).filter(i=>i%2===1).reverse().concat(headers.map((_,i)=>i).filter(i=>i%2===0));
  shuffled.rows = [shuffled.rows[0], ...shuffled.rows.slice(1).reverse()].map((row,i)=>({
    rowNumber: i+4, cells: perm.map(j=>row.cells[j])
  }));
  const actual = inspect(shuffled);
  assert.deepEqual(actual.events, ordered.events);
  assert.deepEqual(actual.summary, ordered.summary);
  assert.equal(actual.sourceRows[0].rowNumber, 5);
  assert.deepEqual(actual.sourceRows[0].cells, shuffled.rows[1].cells);
});

test('retains coordinate provenance and reads without changing frozen input', () => {
  const data = workbook();
  data.rows[1].rowNumber = 18;
  data.rows[1].originalCells = [Object.freeze({ref:'S18',formula:'CHECK()',value:'정상'})];
  Object.freeze(data.rows[1].originalCells);
  for (const row of data.rows) { Object.freeze(row.cells); Object.freeze(row); }
  Object.freeze(data.rows);
  const report = inspect(data);
  assert.equal(report.sourceRows[0].rowNumber, 18);
  assert.deepEqual(report.sourceRows[0].originalCells, data.rows[1].originalCells);
  assert.notEqual(report.sourceRows[0].cells, data.rows[1].cells);
});

test('blank score differs from zero; PK 0 and MOM from their own headers', () => {
  const data = workbook();
  set(data,1,'득점',0);
  set(data,2,'실점',0);
  set(data,1,'득점자',null);
  set(data,1,'실점',null);
  set(data,2,'득점',null);
  set(data,1,'PK',null);
  set(data,1,'MOM','선수정');
  set(data,1,'선수3','선수갑');
  const report = inspect(data);
  const {home,away} = report.events[0].fixtures[0];
  assert.equal(home.score,0);
  assert.equal(home.penaltyScore,null);
  assert.equal(away.score,null);
  assert.equal(away.penaltyScore,0);
  assert.equal(home.mom[0].player,'선수정');
  assert.deepEqual(home.lineup.slice(0,3),[null,null,'선수갑']);
  checkIssue(report,'MISSING_SCORE','PENDING');
  checkIssue(report,'PARTIAL_PK','PENDING');
});

test('date serials in both Excel calendars and calendar/date errors', () => {
  const day = Date.UTC(2026,10,20);
  for (const date1904 of [false,true]) {
    const origin = date1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,30);
    const data = workbook();
    data.date1904 = date1904;
    data.rows.slice(1).forEach((_,i)=>set(data,i+1,'날짜',(day-origin)/86400000));
    assert.equal(inspect(data).events[0].fixtures[0].date,'2026-11-20');
  }
  const bad = workbook();
  set(bad,1,'날짜','2026-02-30');
  set(bad,2,'반기','상반기');
  const report = inspect(bad);
  checkIssue(report,'INVALID_DATE','ERROR');
  checkIssue(report,'DATE_HALF_MISMATCH','ERROR');
  checkIssue(report,'FIXTURE_METADATA_MISMATCH','ERROR');
});

test('safely detects tournament-only signatures and catches raw duplicate/missing headers', () => {
  assert.equal(isTournamentSheet(' 챔 스 '),true);
  assert.equal(isTournamentSheet('대회 결과 백업',headers),true);
  assert.equal(isTournamentSheet('경기기록',headers.filter(x=>!['대회ID','시드순위','부전승','다음경기번호','PK'].includes(x))),false);
  const data = workbook();
  data.rows[0].cells[findColumn('MOM')] = ' p k ';
  const report = inspect(data);
  checkIssue(report,'MISSING_HEADER','ERROR');
  checkIssue(report,'DUPLICATE_HEADER','ERROR');
  assert.equal(report.valid,false);
  assert.equal(report.events.length,0);
  assert.equal(report.sourceRows.length,10);
});

test('identifies invalid scores, one-sided/illegal PK, opponent and score discrepancies', () => {
  const data = workbook();
  set(data,1,'PK',-2);
  set(data,3,'PK',1.5);
  set(data,2,'실점',9);
  set(data,4,'득점','1.2');
  set(data,5,'상대팀','F');
  set(data,6,'PK',1);
  const report = inspect(data);
  for (const code of ['INVALID_PK','INVALID_SCORE','SCORE_MISMATCH','OPPONENT_MISMATCH','UNEXPECTED_PK']) checkIssue(report,code,'ERROR');
  assert.equal(report.issues.filter(i=>i.code==='INVALID_PK').length,2);
  checkIssue(report,'PARTIAL_PK','PENDING');
});

test('ties need valid PK outcome and a normal non-PK zero draw has no winner assigned', () => {
  const data = workbook();
  set(data,1,'PK',null);
  set(data,2,'PK',null);
  set(data,9,'PK',2);
  const report = inspect(data);
  assert.equal(report.issues.filter(i=>i.code==='UNRESOLVED_PK').length,2);
  for (const fixture of report.events[0].fixtures) assert.equal(Object.hasOwn(fixture,'winner'),false);
});

test('rejects missing event, invalid bracket metadata, repeated team rows and seed errors', () => {
  const missing = workbook();
  set(missing,1,'대회ID',null);
  set(missing,3,'다음경기번호','999');
  set(missing,4,'부전승','M');
  set(missing,5,'부전승','N');
  set(missing,7,'시드순위',7);
  set(missing,6,'시드순위',4);
  set(missing,8,'시드순위',1);
  missing.rows.push({...missing.rows[10], rowNumber: 22});
  const report = inspect(missing);
  for (const code of ['MISSING_EVENT_ID','MATCH_ROW_COUNT','INVALID_NEXT_MATCH','INVALID_BYE','BYE_SEED_MISMATCH','SEED_RANGE','INCONSISTENT_SEED','DUPLICATE_SEED','DUPLICATE_MATCH_ROW']) checkIssue(report,code,'ERROR');
  assert.ok(checkIssue(report,'DUPLICATE_MATCH_ROW','ERROR').rows.includes(22));
});

test('independent warnings for unregistered players and scorer sum despite a passing Excel formula', () => {
  const data = workbook();
  set(data,1,'득점자','미등록 2골');
  set(data,1,'득점자 열 검사','정상');
  set(data,1,'도움','보조선수1');
  const report = inspect(data);
  assert.equal(report.valid,true);
  checkIssue(report,'SCORER_TOTAL','WARNING');
  assert.equal(report.issues.filter(i=>i.code==='UNREGISTERED_PLAYER').length,2);
});
