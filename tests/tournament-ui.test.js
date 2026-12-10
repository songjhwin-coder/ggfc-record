const test=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../assets/ggfc-tournament-engine.js');
const {selectEvent,tournamentModel}=require('../assets/ggfc-tournament-ui.js');
const {collect:playerRecords}=require('../assets/ggfc-tournament-stats.js');

function sample(eventId='CL-TEST',season=2026,half='H2'){
  const side=(team,score,lineup,goals)=>({team,score,penaltyScore:null,lineup,goals,assists:[],mom:[]});
  return {
    eventId,season,half,format:'SIX_TEAM_KNOCKOUT',
    seeds:['A','B','C','D','E','F'].map((team,i)=>({team,seed:i+1,bye:i<2})),
    fixtures:[
      {id:eventId+':6R-A',eventId,matchNo:'6R-A',date:season+'-11-20',round:'R6',
        home:side('E',3,['선수 A'],[{kind:'PLAYER',player:'선수 A',count:2},{kind:'BENEFIT',player:'베네핏',count:1}]),
        away:side('D',0,null,[])},
      {id:eventId+':6R-B',eventId,matchNo:'6R-B',date:season+'-11-21',round:'R6',
        home:side('F',5,['선수 B'],[{kind:'PLAYER',player:'선수 B',count:5}]),away:side('C',0,null,[])}
    ],
    completedFixtureIds:[eventId+':6R-A']
  };
}

test('season, half and stable ID select only the tournament in the chosen period',()=>{
  const events=[sample('B',2026,'H2'),sample('A',2026,'H2'),sample('H',2026,'H1'),sample('Y',2025,'H2')];
  assert.deepEqual(selectEvent(events).years,[2026,2025]);
  assert.equal(selectEvent(events,{year:2025}).event.eventId,'Y');
  assert.equal(selectEvent(events,{year:2026,half:'H1',eventId:'A'}).event.eventId,'H');
  assert.equal(selectEvent(events,{year:2026,half:'H2',eventId:'A'}).event.eventId,'A');
  assert.equal(selectEvent([]).event,null);
});

test('an unapproved score does not enter the completed totals or produce a champion',()=>{
  const event=sample();
  const model=tournamentModel(event,engine);
  assert.equal(model.bracket.matches.length,5);
  assert.equal(model.title,null);
  assert.equal(model.goals,3);
  assert.equal(model.completed.length,1);
  assert.equal(model.recent[0].matchNo,'6R-A');
  assert.equal(model.next.matchNo,'6R-B');
  assert.equal(model.unresolved.length,4);
});

test('player stats exclude special goals and mark partial lineup coverage from actual recorded teams',()=>{
  const model=tournamentModel(sample(),engine);
  const records=playerRecords(model);
  assert.equal(records.rows.length,1);
  assert.equal(records.rows[0].name,'선수 A');
  assert.equal(records.rows[0].goals,2);
  assert.equal(records.rows[0].appearances,1);
  assert.equal(records.recorded.appearances,1);
  assert.equal(records.specialGoals,1);
  assert.equal(records.possible,2);
});
