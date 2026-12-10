const test=require('node:test');
const assert=require('node:assert/strict');
const {collect,ranking}=require('../assets/ggfc-tournament-stats.js');
const entry=(player,count,kind='PLAYER')=>({player,count,kind});
const side=(team,score,against,more={})=>({team,score,against,...more});
function report(home,away) {
  const event={seeds:[{team:home.team,seed:6},{team:away.team,seed:3}]};
  const actual=new Map([['1',{id:'1',home,away}],['2',{id:'2',home:side(home.team,8,2,{lineup:['미승인']}),away}]]);
  return collect({event,actual,completed:[{id:'1'},{id:'1'}]});
}

test('counts approved fixtures once and keeps team, special and penalty goals apart',()=>{
  const data=report(side('A',5,5,{penaltyScore:0,goals:[entry('동명이인',2),entry('자책골',1,'OWN_GOAL'),entry('베네핏',1,'BENEFIT'),entry('베네핏골',1,'BENEFIT_GOAL')]}),
    side('B',5,5,{penaltyScore:2,goals:[entry('동명이인',5)],assists:[entry('동명이인',3)],fouls:[entry('동명이인',2)],mom:[entry('동명이인',1)]}));
  assert.equal(data.regularGoals,10);
  assert.equal(data.totals.goals,7);
  assert.deepEqual(data.special,{OWN_GOAL:1,BENEFIT:1,BENEFIT_GOAL:1});
  assert.equal(data.specialGoals,3);
  assert.equal(data.penalties,2);
  assert.deepEqual(data.rows.map(row=>[row.name,row.team,row.goals,row.appearances]),[['동명이인','A',2,0],['동명이인','B',5,0]]);
  assert.equal(data.recorded.appearances,0);
  assert.equal(data.totals.assists,3);
  assert.equal(data.totals.fouls,2);
  assert.equal(data.totals.mom,1);
  assert.deepEqual(data.teams.map(t=>[t.matches,t.goals,t.against]),[[1,5,5],[1,5,5]]);
});

test('only lineup names prove appearances, and repeated full names within a team require identification',()=>{
  const data=report(side('A',2,0,{lineup:['선수 1','공통','공통',null],goals:[entry('공통',2)],sourceText:{assists:'0'}}),
    side('B',0,2,{lineup:['공통']}));
  assert.deepEqual(data.ambiguous,[['A','공통']]);
  assert.deepEqual(data.rows.map(row=>[row.name,row.team,row.appearances]),[['선수 1','A',1],['공통','B',1]]);
  assert.equal(data.recorded.assists,1);
  assert.equal(data.recorded.appearances,2);
  assert.equal(data.totals.goals,2);
  assert.deepEqual(ranking(data.rows,'goals'),[]);
});

test('only valid keeper entries contribute and they never imply saves or attendance',()=>{
  const data=report(side('A',2,0,{keeper:'키퍼: 0(7:30)'}),side('B',0,2,{lineup:['키퍼'],keeper:'키퍼 1(15분)'}));
  const keeper=data.rows.find(row=>row.team==='A');
  assert.deepEqual([keeper.keeper,keeper.keeperConceded,keeper.keeperMinutes,keeper.appearances],[1,0,7.5,0]);
  assert.equal(keeper.saves,undefined);
  assert.deepEqual(data.unsureKeeper,[{fixtureId:'1',team:'B'}]);
  assert.equal(data.recorded.appearances,1);
  assert.equal(data.recorded.keeper,1);
});

test('uses competition ranking and deterministic name/team order for ties',()=>{
  const rows=[
    {name:'라',team:'A',goals:3,assists:1},{name:'다',team:'B',goals:5,assists:0},
    {name:'나',team:'A',goals:5,assists:2},{name:'가',team:'B',goals:0,assists:2}
  ];
  assert.deepEqual(ranking(rows,'goals').map(x=>[x.name,x.rank]),[['나',1],['다',1],['라',3]]);
  assert.deepEqual(ranking(rows,'assists').map(x=>[x.name,x.rank]),[['가',1],['나',1],['라',3]]);
  assert.equal(rows[0].rank,undefined);
});
