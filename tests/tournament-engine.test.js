const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createTournamentBracket, resolveTournamentWinner, validateTournamentSeeds,
  validateTournamentBracket, getTournamentProgress, getTournamentChampion
} = require('../assets/ggfc-tournament-engine.js');

function fixture(eventId, matchNo, round, home, away, scores, penalties = [], next = []) {
  const [a, b] = scores;
  return {
    id:eventId + ':' + matchNo, eventId, matchNo, round, date:'2026-11-20',
    home:{team:home, score:a, against:b, penaltyScore:penalties[0] ?? null, nextMatchNo:next[0] ?? null},
    away:{team:away, score:b, against:a, penaltyScore:penalties[1] ?? null, nextMatchNo:next[1] ?? null}
  };
}

function event(eventId = 'TEST-1') {
  return {
    eventId, format:'SIX_TEAM_KNOCKOUT',
    seeds:['A','B','C','D','E','F'].map((team,i)=>({team, seed:i+1, bye:i<2})),
    fixtures:[
      fixture(eventId,'6R-A','R6','E','D',[3,3],[2,0],['4R-A']),
      fixture(eventId,'6R-B','R6','F','C',[5,1],[],['4R-B']),
      fixture(eventId,'4R-A','R4','A','E',[1,3],[],[null,'2R-A']),
      fixture(eventId,'4R-B','R4','F','B',[3,2],[],['2R-A']),
      fixture(eventId,'2R-A','R2','E','F',[4,4],[0,2])
    ]
  };
}

const completed = input => ({completedFixtureIds:input.fixtures.map(match=>match.id)});
const match = (bracket,no) => bracket.matches.find(item=>item.matchNo===no);
function checkIssue(issues, code, severity) {
  const item = issues.find(problem=>problem.code===code);
  assert.ok(item, code + ' missing');
  assert.equal(item.severity,severity);
  return item;
}

test('six-team rules assign both byes and all five matches and round connections', () => {
  const input = event();
  const bracket = createTournamentBracket(input, completed(input));
  assert.deepEqual(bracket.byes,[
    {seed:1,team:'A',type:'BYE',next:{matchNo:'4R-A',slot:'HOME'}},
    {seed:2,team:'B',type:'BYE',next:{matchNo:'4R-B',slot:'AWAY'}}
  ]);
  assert.deepEqual(bracket.matches.map(f=>[f.matchNo,...f.slots.map(s=>s.team),f.winner]),[
    ['6R-A','E','D','E'], ['6R-B','F','C','F'], ['4R-A','A','E','E'], ['4R-B','F','B','F'], ['2R-A','E','F','F']
  ]);
  assert.deepEqual(bracket.matches.map(f=>f.next),[
    {matchNo:'4R-A',slot:'AWAY'},{matchNo:'4R-B',slot:'HOME'},{matchNo:'2R-A',slot:'HOME'},{matchNo:'2R-A',slot:'AWAY'},null
  ]);
  assert.deepEqual(bracket.issues,[]);
  assert.deepEqual(getTournamentProgress(bracket),{scheduledMatches:5,recordedMatches:5,resolvedMatches:5,pendingMatches:0,invalidMatches:0,byes:2,status:'RESOLVED'});
  assert.deepEqual(getTournamentChampion(bracket),{champion:'F',runnerUp:'E',fixtureId:'TEST-1:2R-A'});
});

test('zero is a PK score and shootouts keep both regulation draws', () => {
  const input = event();
  const bracket = createTournamentBracket(input, completed(input));
  const opening = match(bracket,'6R-A'), final = match(bracket,'2R-A');
  assert.equal(opening.regularResult,'DRAW');
  assert.equal(opening.record.away.penaltyScore,0);
  assert.equal(opening.decidedBy,'PENALTIES');
  assert.equal(opening.record.home.score,3);
  assert.equal(final.regularResult,'DRAW');
  assert.equal(final.record.home.penaltyScore,0);
  assert.equal(final.winner,'F');
  assert.equal(final.record.away.score,4);
  assert.equal(match(bracket,'4R-A').decidedBy,'REGULAR_SCORE');
  assert.equal(match(bracket,'4R-A').regularResult,'AWAY_WIN');
});

test('fixture array and seed array order do not change the bracket', () => {
  const input = event();
  const shuffled = {...input, fixtures:input.fixtures.toReversed(), seeds:input.seeds.toReversed()};
  assert.deepEqual(createTournamentBracket(shuffled, completed(shuffled)),createTournamentBracket(input, completed(input)));
});

test('visible scores without explicit completion cannot advance or crown either team', () => {
  const input = event();
  const bracket = createTournamentBracket(input);
  assert.equal(getTournamentProgress(bracket).resolvedMatches,0);
  assert.equal(getTournamentChampion(bracket),null);
  const opening = match(bracket,'6R-A');
  assert.equal(opening.regularResult,'DRAW');
  assert.equal(opening.status,'PENDING');
  assert.equal(opening.winner,null);
  checkIssue(opening.issues,'COMPLETION_REQUIRED','PENDING');
  const approved = completed(input);
  approved.completedFixtureIds.pop();
  const finalPending = createTournamentBracket(input,approved);
  assert.equal(getTournamentProgress(finalPending).resolvedMatches,4);
  assert.equal(getTournamentChampion(finalPending),null);
});

test('missing, one-sided and tied penalties keep a completed match unresolved', () => {
  for (const [values, pending, warning] of [
    [[null,null],'PK_REQUIRED',false],
    [[2,null],'PK_REQUIRED',true],
    [[0,0],'PK_TIED',false]
  ]) {
    const input = fixture('TEST-1','6R-A','R6','E','D',[0,0],values);
    const outcome = resolveTournamentWinner(input,{completed:true});
    assert.equal(outcome.status,'COMPLETED');
    assert.equal(outcome.regularResult,'DRAW');
    assert.equal(outcome.winner,null);
    checkIssue(outcome.issues,pending,'PENDING');
    assert.equal(outcome.issues.some(i=>i.severity==='WARNING'&&i.code==='PARTIAL_PK'),warning);
  }
});

test('malformed PK, missing scores and a shootout on a normal win are distinct', () => {
  for (const invalid of [-1,1.5,'0']) {
    const outcome = resolveTournamentWinner(fixture('TEST-1','6R-A','R6','E','D',[2,2],[invalid,0]));
    assert.equal(outcome.status,'INVALID');
    checkIssue(outcome.issues,'INVALID_PK','ERROR');
  }
  const win = resolveTournamentWinner(fixture('TEST-1','6R-A','R6','E','D',[2,1],[0,3]),{completed:true});
  assert.equal(win.status,'INVALID');
  checkIssue(win.issues,'UNEXPECTED_PK','ERROR');
  const noScores = resolveTournamentWinner(fixture('TEST-1','6R-A','R6','E','D',[null,0]),{completed:true});
  assert.equal(noScores.status,'COMPLETED');
  checkIssue(noScores.issues,'SCORE_REQUIRED','PENDING');
});

test('forfeit requires an exact approved decision and does not fabricate a score', () => {
  const input = fixture('TEST-1','6R-A','R6','E','D',[null,null]);
  input.home.forfeit='몰수패';
  const requested = resolveTournamentWinner(input,{completed:true});
  assert.equal(requested.winner,null);
  checkIssue(requested.issues,'FORFEIT_REVIEW_REQUIRED','PENDING');
  const approved={fixtureId:input.id,winnerTeam:'D'};
  assert.equal(resolveTournamentWinner(input,{forfeitDecision:approved}).winner,null);
  const ruling = resolveTournamentWinner(input,{completed:true,forfeitDecision:approved});
  assert.equal(ruling.winner,'D');
  assert.equal(ruling.loser,'E');
  assert.equal(ruling.decidedBy,'FORFEIT');
  assert.equal(ruling.regularResult,null);
  const wrong = resolveTournamentWinner(input,{completed:true,forfeitDecision:{...approved,winnerTeam:'E'}});
  checkIssue(wrong.issues,'FORFEIT_DECISION_CONFLICT','ERROR');
  input.away.forfeit='Y';
  const double = resolveTournamentWinner(input,{completed:true,forfeitDecision:approved});
  assert.equal(double.winner,null);
});

test('approved forfeits propagate only through their own fixture and conflicting approvals block advancement', () => {
  const input=event();
  input.fixtures[0]=fixture(input.eventId,'6R-A','R6','E','D',[null,null],[],['4R-A']);
  input.fixtures[0].away.forfeit='Y';
  const options=completed(input);
  const decision={fixtureId:input.fixtures[0].id,winnerTeam:'E'};
  const pending=createTournamentBracket(input,options);
  assert.equal(match(pending,'4R-A').slots[1].team,null);
  const approved=createTournamentBracket(input,{...options,approvedForfeits:[decision]});
  assert.equal(match(approved,'4R-A').slots[1].team,'E');
  assert.equal(match(approved,'6R-A').record.home.score,null);
  assert.equal(getTournamentChampion(approved).champion,'F');
  const ambiguous=createTournamentBracket(input,{...options,approvedForfeits:[decision,{...decision,winnerTeam:'D'}]});
  checkIssue(ambiguous.issues,'DUPLICATE_FORFEIT_DECISION','ERROR');
  assert.equal(getTournamentChampion(ambiguous),null);
});

test('downstream participants in conflicting slots block advancement and preserve the record', () => {
  const input = event();
  input.fixtures[2].away.team='D';
  const original = structuredClone(input);
  const bracket = createTournamentBracket(input,completed(input));
  const semi = match(bracket,'4R-A'), final = match(bracket,'2R-A');
  assert.equal(semi.record.away.team,'D');
  assert.equal(semi.record.away.score,3);
  assert.equal(semi.slots[1].team,'E');
  assert.equal(semi.winner,null);
  checkIssue(semi.issues,'SLOT_TEAM_CONFLICT','ERROR');
  assert.equal(final.slots[0].team,null);
  checkIssue(final.issues,'UPSTREAM_PENDING','PENDING');
  assert.equal(getTournamentChampion(bracket),null);
  assert.deepEqual(input,original);
});

test('a pending predecessor blocks a submitted future result even when seat identities look plausible', () => {
  const input = event();
  const options = completed(input);
  options.completedFixtureIds.shift();
  const bracket = createTournamentBracket(input,options);
  assert.equal(match(bracket,'4R-A').slots[1].team,null);
  assert.equal(match(bracket,'4R-A').status,'COMPLETED');
  assert.equal(match(bracket,'4R-A').winner,null);
  assert.equal(match(bracket,'4R-B').winner,'F');
  assert.equal(getTournamentChampion(bracket),null);
});

test('AL on a losing team, a different round, or a final is rejected', () => {
  const losingSide = event();
  losingSide.fixtures[0].home.nextMatchNo=null;
  losingSide.fixtures[0].away.nextMatchNo='4R-A';
  checkIssue(validateTournamentBracket(losingSide,completed(losingSide)),'NEXT_MATCH_ON_LOSER','ERROR');
  const wrongRoute = event();
  wrongRoute.fixtures[0].home.nextMatchNo='4R-B';
  checkIssue(validateTournamentBracket(wrongRoute,completed(wrongRoute)),'NEXT_MATCH_CONFLICT','ERROR');
  const finalLink = event();
  finalLink.fixtures.at(-1).away.nextMatchNo='2R-A';
  const bracket=createTournamentBracket(finalLink, completed(finalLink));
  checkIssue(bracket.issues,'NEXT_MATCH_CONFLICT','ERROR');
  assert.equal(getTournamentChampion(bracket),null);
});

test('duplicate rank and team and a bad bye flag are invalid', () => {
  const input = event();
  input.seeds[3]={...input.seeds[3],team:'C',seed:3,bye:true};
  const issues = validateTournamentSeeds(input.seeds);
  for (const code of ['DUPLICATE_SEED','DUPLICATE_SEED_TEAM','BYE_SEED_MISMATCH']) checkIssue(issues,code,'ERROR');
  const bracket = createTournamentBracket(input,completed(input));
  assert.equal(getTournamentProgress(bracket).status,'INVALID');
  assert.equal(getTournamentChampion(bracket),null);
  assert.equal(bracket.byes.length,0);
});

test('events use independent identity and completion sets even for the same match numbers', () => {
  const a = event('TEST-A'), b = event('TEST-B');
  assert.equal(getTournamentChampion(createTournamentBracket(b,completed(a))),null);
  assert.equal(getTournamentChampion(createTournamentBracket(b,completed(b))).fixtureId,'TEST-B:2R-A');
  b.fixtures[0]=a.fixtures[0];
  const crossEvent = createTournamentBracket(b,completed(b));
  checkIssue(crossEvent.issues,'FIXTURE_ID_MISMATCH','ERROR');
  assert.equal(match(crossEvent,'6R-A').record,null);
  assert.equal(getTournamentProgress(crossEvent).recordedMatches,4);
  assert.equal(getTournamentChampion(crossEvent),null);
});

test('missing fixtures remain bracket slots, duplicate fixtures never count twice', () => {
  const input = event();
  input.fixtures=[];
  const empty = createTournamentBracket(input,{completedFixtureIds:['TEST-1:6R-A']});
  assert.deepEqual(getTournamentProgress(empty),{scheduledMatches:5, recordedMatches:0, resolvedMatches:0,pendingMatches:5,invalidMatches:0,byes:2,status:'PENDING'});
  assert.equal(match(empty,'6R-A').completed,false);
  const duplicate = event();
  duplicate.fixtures.push({...duplicate.fixtures[0]});
  const bracket = createTournamentBracket(duplicate,completed(duplicate));
  checkIssue(bracket.issues,'DUPLICATE_FIXTURE','ERROR');
  assert.equal(getTournamentProgress(bracket).recordedMatches,4);
  assert.equal(getTournamentChampion(bracket),null);
});

test('engine reads frozen inputs and does not expose stored fixtures by reference', () => {
  const input=event();
  const freeze=value=>{
    if (value && typeof value==='object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  };
  const approvals=freeze(completed(input));
  const before=structuredClone(input);
  const bracket=createTournamentBracket(freeze(input),approvals);
  match(bracket,'6R-A').record.home.score=9;
  assert.deepEqual(input,before);
  assert.equal(getTournamentChampion(bracket).champion,'F');
});
