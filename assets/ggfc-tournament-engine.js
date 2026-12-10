/* Independent six-team Champions League bracket. */
const GGFCTournamentEngine = (() => {
  const formatName = 'SIX_TEAM_KNOCKOUT';
  const rounds = [
    {matchNo:'6R-A', round:'R6', sources:[5, 4]},
    {matchNo:'6R-B', round:'R6', sources:[6, 3]},
    {matchNo:'4R-A', round:'R4', sources:[1, '6R-A']},
    {matchNo:'4R-B', round:'R4', sources:['6R-B', 2]},
    {matchNo:'2R-A', round:'R2', sources:['4R-A', '4R-B']}
  ];
  const byNumber = new Map(rounds.map(slot => [slot.matchNo, slot]));
  const destinations = new Map();
  for (const {matchNo, sources} of rounds) {
    sources.forEach((source, i) => {
      if (typeof source === 'string') destinations.set(source, {matchNo, slot:i === 0 ? 'HOME' : 'AWAY'});
    });
  }
  const noForfeit = new Set(['', '-', 'N', 'NO', 'FALSE', '0', '정상', '해당없음']);
  const yesForfeit = new Set(['몰수패', '기권패', 'FORFEIT', 'O', 'Y', 'YES', '예', '1', 'TRUE']);
  const nonNegativeInteger = value => Number.isSafeInteger(value) && value >= 0;
  const teamName = value => typeof value === 'string' && value.trim() === value && value.length > 0;
  const errorsIn = issues => issues.some(issue => issue.severity === 'ERROR');
  const issue = (severity, code, detail = {}) => ({severity, code, ...detail});

  function validateTournamentSeeds(seeds) {
    if (!Array.isArray(seeds)) return [issue('ERROR', 'SEEDS_REQUIRED')];
    const issues = [];
    const teams = new Set(), ranks = new Set();
    if (seeds.length !== 6) issues.push(issue('ERROR', 'SEED_COUNT', {actual:seeds.length, expected:6}));
    for (const entry of seeds) {
      const {seed, team, bye} = entry || {};
      if (!teamName(team)) issues.push(issue('ERROR', 'INVALID_SEED_TEAM', {seed}));
      else if (teams.has(team)) issues.push(issue('ERROR', 'DUPLICATE_SEED_TEAM', {team}));
      else teams.add(team);
      if (!Number.isInteger(seed) || seed < 1 || seed > 6) issues.push(issue('ERROR', 'SEED_RANGE', {team, seed}));
      else {
        if (ranks.has(seed)) issues.push(issue('ERROR', 'DUPLICATE_SEED', {team, seed}));
        else ranks.add(seed);
        if (bye != null && bye !== (seed <= 2)) issues.push(issue('ERROR', 'BYE_SEED_MISMATCH', {team, seed}));
      }
    }
    return issues;
  }

  function forfeitFlag(value) {
    const key = String(value ?? '').normalize('NFKC').replace(/\s/g, '').toUpperCase();
    if (noForfeit.has(key)) return false;
    if (yesForfeit.has(key)) return true;
    return null;
  }

  function resolveTournamentWinner(fixture, {completed = false, forfeitDecision = null} = {}) {
    const {id, home, away} = fixture || {};
    const issues = [];
    const note = (severity, code, detail) => issues.push(issue(severity, code, {fixtureId:id, ...detail}));
    const outcome = (status, regularResult = null, winner = null, loser = null, decidedBy = null) => ({
      status, completed:completed === true, regularResult, winner, loser, decidedBy, issues
    });
    if (!teamName(home?.team) || !teamName(away?.team) || home.team === away.team) {
      note('ERROR', 'INVALID_TEAMS');
      return outcome('INVALID');
    }
    for (const [slot, team] of [['HOME', home], ['AWAY', away]]) {
      for (const [field, code] of [['score','INVALID_SCORE'], ['against','INVALID_SCORE'], ['penaltyScore','INVALID_PK']]) {
        if (team[field] != null && !nonNegativeInteger(team[field])) note('ERROR', code, {slot, field});
      }
    }
    if ((home.score != null && away.against != null && home.score !== away.against) ||
        (away.score != null && home.against != null && away.score !== home.against)) note('ERROR', 'SCORE_MISMATCH');
    if (errorsIn(issues)) return outcome('INVALID');

    const hasScores = home.score != null && away.score != null;
    const regularResult = !hasScores ? null : home.score === away.score ? 'DRAW' : home.score > away.score ? 'HOME_WIN' : 'AWAY_WIN';
    const pkCount = Number(home.penaltyScore != null) + Number(away.penaltyScore != null);
    if (pkCount && regularResult && regularResult !== 'DRAW') {
      note('ERROR', 'UNEXPECTED_PK');
      return outcome('INVALID', regularResult);
    }
    if (pkCount === 1) note('WARNING', 'PARTIAL_PK');
    if (completed !== true) {
      note('PENDING', 'COMPLETION_REQUIRED');
      return outcome('PENDING', regularResult);
    }

    const homeForfeit = forfeitFlag(home.forfeit), awayForfeit = forfeitFlag(away.forfeit);
    if (homeForfeit !== false || awayForfeit !== false) {
      const singleForfeit = homeForfeit != null && awayForfeit != null && homeForfeit !== awayForfeit;
      if (!singleForfeit || !forfeitDecision) {
        note('PENDING', 'FORFEIT_REVIEW_REQUIRED');
        return outcome('COMPLETED', regularResult);
      }
      const winner = homeForfeit ? away.team : home.team;
      const loser = homeForfeit ? home.team : away.team;
      if (forfeitDecision.fixtureId !== id || forfeitDecision.winnerTeam !== winner || pkCount) {
        note('ERROR', 'FORFEIT_DECISION_CONFLICT');
        return outcome('INVALID', regularResult);
      }
      return outcome('RESOLVED', regularResult, winner, loser, 'FORFEIT');
    }
    if (!hasScores) {
      note('PENDING', 'SCORE_REQUIRED');
      return outcome('COMPLETED');
    }
    if (regularResult !== 'DRAW') {
      const homeWon = regularResult === 'HOME_WIN';
      return outcome('RESOLVED', regularResult, homeWon ? home.team : away.team, homeWon ? away.team : home.team, 'REGULAR_SCORE');
    }
    if (pkCount < 2 || home.penaltyScore === away.penaltyScore) {
      note('PENDING', pkCount < 2 ? 'PK_REQUIRED' : 'PK_TIED');
      return outcome('COMPLETED', regularResult);
    }
    const homeWon = home.penaltyScore > away.penaltyScore;
    return outcome('RESOLVED', regularResult, homeWon ? home.team : away.team, homeWon ? away.team : home.team, 'PENALTIES');
  }

  function indexFixtures(event, issues) {
    const index = new Map();
    if (!Array.isArray(event.fixtures)) {
      issues.push(issue('ERROR', 'FIXTURES_REQUIRED', {eventId:event.eventId}));
      return index;
    }
    for (const fixture of event.fixtures) {
      const {id, eventId, matchNo, round} = fixture || {};
      if (!byNumber.has(matchNo)) {
        issues.push(issue('ERROR', 'UNKNOWN_FIXTURE', {fixtureId:id, matchNo}));
        continue;
      }
      if (eventId !== event.eventId || id !== event.eventId + ':' + matchNo) {
        issues.push(issue('ERROR', 'FIXTURE_ID_MISMATCH', {fixtureId:id, matchNo}));
        continue;
      }
      if (!index.has(matchNo)) index.set(matchNo, []);
      const group = index.get(matchNo);
      group.push(fixture);
      if (round !== byNumber.get(matchNo).round) issues.push(issue('ERROR', 'FIXTURE_ROUND_MISMATCH', {fixtureId:id, matchNo}));
      if (group.length === 2) issues.push(issue('ERROR', 'DUPLICATE_FIXTURE', {fixtureId:id, matchNo}));
    }
    return index;
  }

  function checkFixtureLinks(fixture, expected, outcome, target, entryIssues) {
    const matchNo = fixture.matchNo;
    const note = (code, detail) => entryIssues.push(issue('ERROR', code, {fixtureId:fixture.id, matchNo, ...detail}));
    for (const [i, side] of [fixture.home, fixture.away].entries()) {
      const slot = i === 0 ? 'HOME' : 'AWAY';
      const actual = side?.team;
      if (expected[i] != null && expected[i] !== actual) note('SLOT_TEAM_CONFLICT', {slot, expected:expected[i], actual});
      const nextMatchNo = side?.nextMatchNo;
      if (nextMatchNo == null || nextMatchNo === '') continue;
      if (!target || target.matchNo !== nextMatchNo) note('NEXT_MATCH_CONFLICT', {slot, expected:target?.matchNo ?? null, actual:nextMatchNo});
      else if (outcome.winner && actual !== outcome.winner) note('NEXT_MATCH_ON_LOSER', {slot, team:actual});
    }
    if (fixture.home?.nextMatchNo && fixture.away?.nextMatchNo) note('NEXT_MATCH_ON_BOTH_TEAMS');
  }

  function createTournamentBracket(event, {completedFixtureIds = [], approvedForfeits = []} = {}) {
    const eventId = event?.eventId;
    const base = {eventId:eventId ?? null, format:event?.format ?? null, byes:[], matches:[], issues:[]};
    if (!event || event.format !== formatName) {
      base.issues.push(issue('ERROR', 'UNSUPPORTED_FORMAT'));
      return base;
    }
    if (typeof eventId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(eventId)) {
      base.issues.push(issue('ERROR', 'INVALID_EVENT_ID'));
      return base;
    }
    const seedIssues = validateTournamentSeeds(event.seeds);
    const seeds = errorsIn(seedIssues) ? new Map() : new Map(event.seeds.map(({seed, team}) => [seed, team]));
    const fixtureIssues = [];
    const fixtures = indexFixtures(event, fixtureIssues);
    base.byes = [1, 2].filter(seed => seeds.has(seed)).map(seed => ({
      seed, team:seeds.get(seed), type:'BYE',
      next:seed === 1 ? {matchNo:'4R-A', slot:'HOME'} : {matchNo:'4R-B', slot:'AWAY'}
    }));
    const completedIds = new Set(completedFixtureIds);
    const forfeits = new Map();
    for (const decision of approvedForfeits) {
      if (forfeits.has(decision.fixtureId) && forfeits.get(decision.fixtureId).winnerTeam !== decision.winnerTeam) {
        const matchNo = String(decision.fixtureId).slice(eventId.length + 1);
        if (decision.fixtureId === eventId + ':' + matchNo) fixtureIssues.push(issue('ERROR', 'DUPLICATE_FORFEIT_DECISION', {fixtureId:decision.fixtureId, matchNo}));
      } else forfeits.set(decision.fixtureId, decision);
    }
    const winners = new Map();
    const attachedIssues = [];
    for (const {matchNo, round, sources} of rounds) {
      const id = eventId + ':' + matchNo;
      const target = destinations.get(matchNo);
      const slots = sources.map(source => typeof source === 'number' ? {
        seed:source, team:seeds.get(source) ?? null
      } : {winnerOf:eventId + ':' + source, team:winners.get(source) ?? null});
      const expected = slots.map(slot => slot.team);
      const group = fixtures.get(matchNo) || [];
      const entryIssues = fixtureIssues.filter(problem => problem.matchNo === matchNo);
      const played = group.length === 1 ? group[0] : null;
      const completed = !!played && completedIds.has(id);
      let outcome = {status:'PENDING', completed, regularResult:null, winner:null, loser:null, decidedBy:null};
      if (played && !errorsIn(entryIssues)) {
        const resolved = resolveTournamentWinner(played, {completed, forfeitDecision:forfeits.get(id)});
        const upstreamPending = expected.some(team => team == null);
        const {issues, ...result} = resolved;
        entryIssues.push(...issues);
        checkFixtureLinks(played, expected, upstreamPending ? outcome : result, target, entryIssues);
        outcome = result;
        if (upstreamPending && !errorsIn(entryIssues)) {
          entryIssues.push(issue('PENDING', 'UPSTREAM_PENDING', {fixtureId:id, matchNo}));
          outcome = {...outcome, status:completed ? 'COMPLETED' : 'PENDING', winner:null, loser:null, decidedBy:null};
        }
      }
      if (!played && !errorsIn(entryIssues)) entryIssues.push(issue('PENDING', 'FIXTURE_REQUIRED', {fixtureId:id, matchNo}));
      if (errorsIn(entryIssues)) outcome = {...outcome, status:'INVALID', winner:null, loser:null, decidedBy:null};
      if (outcome.winner) winners.set(matchNo, outcome.winner);
      const recordedSide = side => side ? {team:side.team, score:side.score ?? null, penaltyScore:side.penaltyScore ?? null, nextMatchNo:side.nextMatchNo ?? null} : null;
      const record = played ? {id:played.id, date:played.date ?? null, home:recordedSide(played.home), away:recordedSide(played.away)} : null;
      base.matches.push({id, matchNo, round, slots, record, next:target ? {...target} : null, ...outcome, issues:entryIssues});
      attachedIssues.push(...entryIssues);
    }
    base.issues = [...seedIssues, ...fixtureIssues.filter(problem => !byNumber.has(problem.matchNo)), ...attachedIssues];
    return base;
  }

  function validateTournamentBracket(event, options) {
    return createTournamentBracket(event, options).issues;
  }

  function getTournamentChampion(bracket) {
    if (errorsIn(bracket.issues)) return null;
    const final = bracket.matches.find(match => match.matchNo === '2R-A');
    return final?.status === 'RESOLVED' ? {champion:final.winner, runnerUp:final.loser, fixtureId:final.id} : null;
  }

  function getTournamentProgress(bracket) {
    const {matches, byes} = bracket;
    const resolved = matches.filter(match => match.status === 'RESOLVED').length;
    const invalid = matches.filter(match => match.status === 'INVALID').length;
    return {scheduledMatches:matches.length, recordedMatches:matches.filter(match=>match.record).length,
      resolvedMatches:resolved, pendingMatches:matches.length - resolved - invalid, invalidMatches:invalid,
      byes:byes.length, status:errorsIn(bracket.issues) ? 'INVALID' : getTournamentChampion(bracket) ? 'RESOLVED' : 'PENDING'};
  }

  return Object.freeze({createTournamentBracket, resolveTournamentWinner, validateTournamentSeeds,
    validateTournamentBracket, getTournamentProgress, getTournamentChampion, forfeitFlag});
})();
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentEngine;
