const test=require('node:test');
const assert=require('node:assert/strict');
const {headers}=require('../assets/ggfc-tournament-db.js');
const engine=require('../assets/ggfc-tournament-engine.js');
const storage=require('../assets/ggfc-tournament-storage.js');
const upload=require('../assets/ggfc-tournament-upload.js');
const {tournamentModel}=require('../assets/ggfc-tournament-ui.js');
const {exportTournamentSheet,posterData,verifyPng,sizes}=require('../assets/ggfc-tournament-export.js');

function fixture() {
  const id='CL-2026-H2';
  const eventId=id;
  const testTeam=(team,opponent,seed,pk,nextMatchNo,more={})=>({team,opponent,seed,score:3,against:3,
    penaltyScore:pk,bye:false,nextMatchNo,goals:[],...more});
  const match={id:id+':6R-A',eventId,matchNo:'6R-A',round:'R6',date:'2026-11-20',
    home:testTeam('E','D',5,2,'4R-A',{sourceText:{team:' Ｅ ',goals:'동현2, 베네핏',assists:'0'},
      lineup:['동현',null,'승우'],youtube:'https://youtu.be/MadeUp00001'}),
    away:testTeam('D','E',4,0,null)};
  return {eventId,season:2026,half:'H2',format:'SIX_TEAM_KNOCKOUT',
    seeds:['A','B','C','D','E','F'].map((team,i)=>({seed:i+1,team,bye:i<2})),fixtures:[match]};
}

test('writes 38 columns and preserves raw text, sparse lineup, typed zero and empty PK',()=>{
  const event=fixture();
  let sheet=exportTournamentSheet([event],headers);
  assert.equal(sheet.name,'챔스');
  assert.deepEqual(sheet.head.split(','),headers);
  assert.equal(sheet.rows.length,2);
  assert.ok(sheet.rows.every(row=>row.length===38));
  assert.equal(sheet.rows[0][5],' Ｅ ');
  assert.equal(sheet.rows[0][12],'동현2, 베네핏');
  assert.equal(sheet.rows[0][13],'0');
  assert.equal(sheet.rows[1][16],0);
  assert.deepEqual(sheet.rows[0].slice(19,22),['동현','','승우']);
  assert.deepEqual(sheet.rows[0].slice(33),['https://youtu.be/MadeUp00001','CL-2026-H2',5,'N','4R-A']);
  event.fixtures[0].away.penaltyScore=null;
  sheet=exportTournamentSheet([event],headers);
  assert.equal(sheet.rows[1][16],'');
  assert.equal(sheet.rows[1][37],'');
});

test('poster carries five slots, four advancement edges and no unapproved winner or score',()=>{
  const event=fixture();
  const model=tournamentModel(event,engine);
  const poster=posterData(model);
  assert.equal(poster.champion,null);
  assert.equal(poster.matches.length,5);
  assert.deepEqual(poster.matches[2].sources,[1,'6R-A']);
  assert.deepEqual(poster.matches[4].sources,['4R-A','4R-B']);
  assert.equal(poster.matches.filter(match=>match.accepted).length,0);
  event.completedFixtureIds=[event.fixtures[0].id];
  const approved=posterData(tournamentModel(event,engine));
  assert.deepEqual(approved.matches[0].sides.map(side=>side.pk),[2,0]);
  assert.equal(approved.matches[0].winner,'E');
});

test('storage keeps approved completion for format-only changes and retains exportable text',()=>{
  const before={...fixture(),schemaVersion:1,competition:'CHAMPIONS',completedFixtureIds:['CL-2026-H2:6R-A']};
  const after=structuredClone(before);
  after.fixtures[0].home.sourceText.team='E';
  const change=storage.compareEvent(after,before);
  assert.equal(change.changed,true);
  assert.equal(change.next.fixtures[0].home.sourceText.assists,'0');
  assert.deepEqual(upload.preserveCompletions(after,before,storage),before.completedFixtureIds);
  after.fixtures[0].home.penaltyScore=4;
  assert.deepEqual(upload.preserveCompletions(after,before,storage),[]);
});

test('checks PNG signature and physical dimensions for each supported size',()=>{
  const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,0,0,0,0,0]);
  for(const [width,height] of Object.values(sizes)){
    const view=new DataView(bytes.buffer);
    view.setUint32(16,width);view.setUint32(20,height);
    assert.equal(verifyPng(bytes,width,height),true);
    assert.equal(verifyPng(bytes,width+1,height),false);
  }
  bytes[0]=0;
  assert.equal(verifyPng(bytes,1080,1920),false);
});
