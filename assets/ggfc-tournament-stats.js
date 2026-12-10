/* Tournament-only aggregates from approved fixtures. */
const GGFCTournamentStats = (() => {
  const playerFields = ['goals','assists','fouls','mom'];
  const fields = [...playerFields,'appearances','keeper'];
  const identity = (team,name) => JSON.stringify([team,name]);
  const amount = value => Number.isSafeInteger(value) && value >= 0;
  const known = () => Object.fromEntries(fields.map(field=>[field,0]));
  const labels = {OWN_GOAL:'자책골',BENEFIT:'베네핏',BENEFIT_GOAL:'베네핏골'};

  function keeperEntries(value, side) {
    if (!value) return {rows:[],invalid:false};
    if (typeof value!=='string') return {rows:[],invalid:true};
    const rows = new Map();
    const tokens = value.split(/[,;\n]+/).map(token=>token.trim()).filter(Boolean);
    for (const token of tokens) {
      const match = /^(.+?)\s*[-:：]?\s*(\d+)\s*(?:골)?\s*\(\s*(\d+(?:\.\d+)?(?::\d{1,2})?)\s*(?:분)?\s*\)$/.exec(token);
      if (!match) return {rows:[],invalid:true};
      const name = match[1].trim().replace(/[-:：]\s*$/,'');
      const parts = match[3].split(':').map(Number);
      const minutes = parts[0] + (parts[1] ?? 0)/60;
      const conceded = Number(match[2]);
      const lineup = side.lineup?.filter(Boolean);
      if (!name || !amount(conceded) || !Number.isFinite(minutes) || minutes<=0 ||
          (parts.length>1 && (!Number.isInteger(parts[0]) || parts[1]>=60)) ||
          (lineup?.length && lineup.filter(player=>player===name).length!==1)) {
        return {rows:[],invalid:true};
      }
      const previous=rows.get(name) || {name,conceded:0,minutes:0};
      rows.set(name,{name,conceded:previous.conceded+conceded,minutes:previous.minutes+minutes});
    }
    const confirmed=[...rows.values()];
    const invalid=!confirmed.length || !amount(side.against) || confirmed.reduce((sum,entry)=>sum+entry.conceded,0)!==side.against;
    return {rows:invalid?[]:confirmed,invalid};
  }

  function collect(model) {
    const recorded=known(), totals=known(), players=new Map(), teams=new Map();
    const ambiguous=new Set(), unsureKeeper=[];
    const special=Object.fromEntries(Object.keys(labels).map(kind=>[kind,0]));
    const fixtures=[...new Map(model.completed.map(match=>[match.id,model.actual.get(match.id)])).values()];
    for (const seed of model.event.seeds) teams.set(seed.team,{...seed,matches:0,goals:0,against:0,scored:0,conceded:0,lineups:0});
    // Equal spellings on different teams stay separate. Repeated names in the same lineup require an ID.
    for (const fixture of fixtures) for (const side of [fixture.home,fixture.away]) {
      const names=side.lineup?.filter(Boolean) || [];
      const seen=new Set();
      for (const name of names) {
        if (seen.has(name)) ambiguous.add(identity(side.team,name));
        seen.add(name);
      }
    }
    function player(team,name) {
      const key=identity(team,name);
      if (ambiguous.has(key)) return null;
      if (!players.has(key)) players.set(key,{name,team,...known(),keeperConceded:0,keeperMinutes:0});
      return players.get(key);
    }
    let regularGoals=0, penalties=0, specialGoals=0;
    for (const fixture of fixtures) for (const side of [fixture.home,fixture.away]) {
      const team=teams.get(side.team);
      team.matches++;
      if (amount(side.score)) {team.scored++;team.goals+=side.score;regularGoals+=side.score;}
      if (amount(side.against)) {team.conceded++;team.against+=side.against;}
      if (amount(side.penaltyScore)) penalties+=side.penaltyScore;
      const lineup=new Set(side.lineup?.filter(Boolean));
      if (lineup.size) {
        recorded.appearances++;team.lineups++;
        for (const name of lineup) {
          const entry=player(side.team,name);
          if (entry) {entry.appearances++;totals.appearances++;}
        }
      }
      for (const field of playerFields) {
        const entries=side[field] || [];
        if (entries.length || (field==='goals' && side.score===0) || /^\s*0\s*$/.test(side.sourceText?.[field] ?? '')) recorded[field]++;
        for (const item of entries) {
          if (!amount(item.count)) continue;
          if (item.kind!=='PLAYER') {
            if (field==='goals') {
              specialGoals+=item.count;
              if (Object.hasOwn(special,item.kind)) special[item.kind]+=item.count;
            }
            continue;
          }
          totals[field]+=item.count;
          const entry=item.player && player(side.team,item.player);
          if (entry) entry[field]+=item.count;
        }
      }
      const keeper=keeperEntries(side.keeper,side);
      if (keeper.invalid) unsureKeeper.push({fixtureId:fixture.id,team:side.team});
      if (keeper.rows.length) recorded.keeper++;
      for (const reading of keeper.rows) {
        const entry=player(side.team,reading.name);
        if (!entry) continue;
        entry.keeper++;
        entry.keeperConceded+=reading.conceded;
        entry.keeperMinutes+=reading.minutes;
        totals.keeper++;
      }
    }
    return {rows:[...players.values()],teams:[...teams.values()],recorded,totals,possible:fixtures.length*2,
      regularGoals,specialGoals,special,penalties,ambiguous:[...ambiguous].map(key=>JSON.parse(key)),unsureKeeper};
  }

  function ranking(rows, field) {
    const ranked=rows.filter(row=>row[field]>0);
    const collator=new Intl.Collator('ko');
    ranked.sort((a,b)=>b[field]-a[field]||collator.compare(a.name,b.name)||collator.compare(a.team,b.team));
    let rank=0;
    return ranked.map((row,index)=>{
      if (!index || row[field]!==ranked[index-1][field]) rank=index+1;
      return {...row,rank};
    });
  }

  return Object.freeze({collect,ranking,labels,keeperEntries});
})();
if (typeof window === 'object') window.GGFCTournamentStats = GGFCTournamentStats;
if (typeof module === 'object' && module.exports) module.exports = GGFCTournamentStats;
