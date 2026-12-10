const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../assets/ggfc-tournament-engine.js');
const storage = require('../assets/ggfc-tournament-storage.js');
const upload = require('../assets/ggfc-tournament-upload.js');
const {keeperEntries}=require('../assets/ggfc-tournament-stats.js');

function makeEvent(eventId = 'CL-TEST', season = 2026, half = 'H2') {
  const side = (team,opponent,score,against) => ({team,opponent,score,against,penaltyScore:null,goals:[],lineup:null});
  return {eventId,season,half, schemaVersion:1,competition:'CHAMPIONS',format:'SIX_TEAM_KNOCKOUT',
    seeds:['A','B','C','D','E','F'].map((team,i)=>({team,seed:i+1,bye:i<2})),
    fixtures:[{eventId,id:eventId+':6R-A',matchNo:'6R-A',round:'R6',date:season+'-11-20',
      home:{...side('E','D',3,1),nextMatchNo:'4R-A'},away:side('D','E',1,3)}],
    completedFixtureIds:[eventId+':6R-A'], sourceRows:[2,3]};
}

class Snapshot {
  constructor(value){this.value=value ?? null;}
  exists(){return this.value!==null;}
  val(){return structuredClone(this.value);}
}
function isolatedServer() {
  const byId=new Map(),publicById=new Map();
  const legacy={ggfc:{v3:{meta:{revision:398},records:{matches:[{id:'L1'}],attendance:[{id:'L1'}],goals:[]},settings:{display:'GGFC'}}}};
  const server={legacy,byId,publicById,reads:0,writes:0,abortNext:false,loseAcknowledgement:false,gate:null,enabled:true,online:true};
  const operationError=()=>Object.assign(new Error('Network unavailable'),{code:'NETWORK_ERROR'});
  const collection=map=>({get:async()=>{server.reads++;return new Snapshot(Object.fromEntries(map));},
    child:id=>({get:async()=>{server.reads++;return new Snapshot(map.get(id));}})});
  const update=async updates=>{
    if(server.gate)await server.gate;
    if(server.abortNext){server.abortNext=false;throw operationError();}
    for(const [path,raw] of Object.entries(updates)){
      if(!path.startsWith(storage.path+'/'))continue;
      const id=raw.eventId,publicRecord=updates[storage.publicPath+'/'+id];
      if(raw.revision!==(byId.get(id)?.revision||0)+1 || raw.checkedLeagueRevision!==legacy.ggfc.v3.meta.revision || raw.revision!==publicRecord?.revision){
        throw Object.assign(new Error('Permission denied'),{code:'PERMISSION_DENIED'});
      }
      byId.set(id,structuredClone(raw));publicById.set(id,structuredClone(publicRecord));server.writes++;
    }
    if(server.loseAcknowledgement){server.loseAcknowledgement=false;throw operationError();}
  };
  server.context=()=>({ref:collection(byId),publicRef:collection(publicById),update,leagueRevision:legacy.ggfc.v3.meta.revision,
    enabled:server.enabled,online:server.online,canWrite:true,uid:'admin-1',timestamp:1000});
  server.open=(waitMs,overlay={})=>storage.create({engine,keeperEntries,waitMs,connection:()=>({...server.context(),...overlay})});
  return server;
}

test('Champions-only creates one event and repeating the same workbook three times writes once',async()=>{
  const server=isolatedServer(), service=server.open();
  const current=JSON.stringify(server.legacy);
  const input=makeEvent();
  const before=structuredClone(input);
  for(let i=0;i<3;i++){
    const result=await service.saveTournamentEvent(input,i?1:0);
    assert.equal(result.status,i?'UNCHANGED':'SAVED');
    assert.equal(result.event.revision,1);
  }
  assert.equal(server.writes,1);
  assert.equal(server.byId.size,1);
  assert.equal((await service.loadTournamentEvent(input.eventId)).fixtures.length,1);
  assert.equal(JSON.stringify(server.legacy),current);
  assert.deepEqual(input,before);
});

test('a second event and refresh keep both years, their rounds, and completion state',async()=>{
  const server=isolatedServer(), service=server.open();
  const one=makeEvent(), two=makeEvent('CL-OTHER',2027,'H1');
  await service.saveTournamentEvent(one,0);
  await service.saveTournamentEvent(two,0);
  const {events:restored,rejected}=await server.open().loadTournamentEvents();
  assert.deepEqual(rejected,[]);
  assert.deepEqual(restored.map(e=>[e.eventId,e.season,e.half,e.revision]),[['CL-OTHER',2027,'H1',1],['CL-TEST',2026,'H2',1]]);
  assert.deepEqual(restored[1].completedFixtureIds,one.completedFixtureIds);
});

test('event update shows differences and existing fixtures cannot be silently removed',async()=>{
  const service=isolatedServer().open();
  const next=makeEvent();
  const {event:prior}=await service.saveTournamentEvent(next,0);
  const modified=structuredClone(next);
  modified.fixtures[0].home.score=4;
  modified.fixtures[0].away.against=4;
  const difference=storage.compareEvent(modified,prior);
  assert.equal(difference.changes[0].before.home.score,3);
  assert.equal(difference.changes[0].after.home.score,4);
  assert.equal((await service.saveTournamentEvent(modified,1)).event.revision,2);
  const missing={...modified,fixtures:[],completedFixtureIds:[]};
  await assert.rejects(service.saveTournamentEvent(missing,2),{code:'FIXTURE_REMOVAL'});
  assert.equal((await service.loadTournamentEvent(next.eventId)).fixtures.length,1);
});

test('bad score and wrong completion key are rejected before any server write',async()=>{
  const server=isolatedServer(), service=server.open();
  const bad=makeEvent();
  bad.fixtures[0].home.score=-1;
  await assert.rejects(service.saveTournamentEvent(bad,0),{code:'INVALID_BRACKET'});
  const badApproval=makeEvent();
  badApproval.completedFixtureIds=['CL-OTHER:6R-A'];
  await assert.rejects(service.saveTournamentEvent(badApproval,0),{code:'INVALID_COMPLETION'});
  assert.equal(server.writes,0);
});

test('proposed upstream score conflicts block storage even before completion is approved',async()=>{
  const server=isolatedServer(), service=server.open(), input=makeEvent();
  input.completedFixtureIds=[];
  input.fixtures.push({eventId:input.eventId,id:input.eventId+':4R-A',matchNo:'4R-A',round:'R4',date:'2026-11-20',
    home:{team:'A',score:0,against:1,penaltyScore:null},away:{team:'D',score:1,against:0,penaltyScore:null}});
  assert.ok(service.validateTournamentStorage(input).issues.some(issue=>issue.code==='SLOT_TEAM_CONFLICT'));
  await assert.rejects(service.saveTournamentEvent(input,0),{code:'INVALID_BRACKET'});
  assert.equal(server.writes,0);
});

test('two administrators cannot overwrite a newer conflicting revision',async()=>{
  const server=isolatedServer(), a=server.open(), b=server.open();
  const old=makeEvent();
  await a.saveTournamentEvent(old,0);
  const x=structuredClone(old), y=structuredClone(old);
  x.fixtures[0].home.extraFouls=1;
  y.fixtures[0].home.extraFouls=2;
  const outcomes=await Promise.allSettled([a.saveTournamentEvent(x,1),b.saveTournamentEvent(y,1)]);
  assert.deepEqual(outcomes.map(r=>r.status).sort(),['fulfilled','rejected']);
  assert.ok(outcomes.some(r=>r.reason?.code==='STORAGE_CONFLICT'));
  assert.equal((await a.loadTournamentEvent(old.eventId)).revision,2);
  assert.equal(server.writes,2);
});

test('transport error before commit and lost acknowledgement preserve retry safety',async()=>{
  const server=isolatedServer(), service=server.open(), input=makeEvent();
  server.abortNext=true;
  await assert.rejects(service.saveTournamentEvent(input,0),{code:'NETWORK_ERROR'});
  assert.equal(await service.loadTournamentEvent(input.eventId),null);
  server.loseAcknowledgement=true;
  await assert.rejects(service.saveTournamentEvent(input,0),{code:'NETWORK_ERROR'});
  assert.equal((await server.open().saveTournamentEvent(input,0)).status,'UNCHANGED');
  assert.equal(server.writes,1);
});

test('offline and production disabled state do not invoke the database and timeout does not duplicate writes',async()=>{
  const server=isolatedServer(), service=server.open(10), input=makeEvent();
  server.enabled=false;
  await assert.rejects(service.loadTournamentEvent(input.eventId),{code:'STORAGE_DISABLED'});
  server.enabled=true;
  server.online=false;
  await assert.rejects(service.saveTournamentEvent(input,0),{code:'STORAGE_OFFLINE'});
  assert.equal(server.reads,0);
  server.online=true;
  let release;
  server.gate=new Promise(resolve=>{release=resolve;});
  assert.equal((await service.saveTournamentEvent(input,0)).status,'UNCONFIRMED');
  assert.equal((await service.saveTournamentEvent(input,0)).status,'UNCONFIRMED');
  assert.equal(server.writes,0);
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await server.open().loadTournamentEvent(input.eventId)).revision,1);
  assert.equal(server.writes,1);
});

test('member can load public tournaments but the private storage adapter denies access',async()=>{
  const server=isolatedServer(), service=server.open(), member=server.open(undefined,{canWrite:false,uid:'member'});
  const input=makeEvent();
  await service.saveTournamentEvent(input,0);
  assert.equal((await member.loadTournamentEvents()).events[0].revision,1);
  await assert.rejects(member.loadTournamentEvent(input.eventId),{code:'STORAGE_DENIED'});
  await assert.rejects(member.saveTournamentEvent(input,1),{code:'STORAGE_DENIED'});
  assert.equal(server.writes,1);
});

test('a bad public event is reported without hiding other events; private originals stay out of the public copy',async()=>{
  const server=isolatedServer();
  const service=storage.create({engine,keeperEntries,connection:server.context,youtubeUrls:()=>['https://www.youtube.com/watch?v=ABCxyz01234&si=private-token']});
  const original=makeEvent();
  original.fixtures[0].home.sourceText={check:'non-public text',assists:'0'};
  original.fixtures[0].home.lineup=[null,'선수 A',null];
  original.fixtures[0].home.keeper='선수 A 1(15)';
  await service.saveTournamentEvent(original,0);
  const raw=server.publicById.get(original.eventId);
  const full=server.byId.get(original.eventId);
  assert.match(full.payload,/non-public text/);
  assert.ok(!/sourceRows|sourceText|non-public text|admin-1|private-token/.test(JSON.stringify(raw)));
  assert.deepEqual(raw.fixtures[0].sides.home.videos,['https://youtu.be/ABCxyz01234']);
  assert.deepEqual(raw.fixtures[0].sides.home.keepers,[{name:'선수 A',conceded:1,minutes:15}]);
  server.publicById.set('BROKEN',{eventId:'BROKEN',revision:1});
  const brokenRoster=structuredClone(raw);
  brokenRoster.eventId='BROKEN-ROSTER';
  brokenRoster.fixtures[0].sides.home.lineup={999999999:'invalid slot'};
  server.publicById.set(brokenRoster.eventId,brokenRoster);
  const {events,rejected}=await service.loadTournamentEvents();
  assert.deepEqual(rejected,['BROKEN','BROKEN-ROSTER']);
  assert.equal(events[0].fixtures[0].home.sourceText.assists,'0');
  assert.deepEqual(events[0].fixtures[0].home.lineup,[null,'선수 A',null]);
  const pending=makeEvent('PENDING');
  pending.completedFixtureIds=[];
  pending.fixtures[0].home.lineup=['미승인 선수'];
  await service.saveTournamentEvent(pending,0);
  assert.ok(!/미승인 선수|videos|lineup/.test(JSON.stringify(server.publicById.get('PENDING'))));
});

test('the mixed limit counts UTF-8 and private plus public wire data before writing',()=>{
  const league={value:'한글'}, small={updates:{'private/event':{payload:'{"notes":"원문"}'},'public/event':{value:''}}};
  const first=storage.assembleMixedUpdate(league,small);
  assert.equal(first.size,Buffer.byteLength(JSON.stringify(first.updates),'utf8'));
  assert.ok(first.size>JSON.stringify(first.updates).length);
  small.updates['public/event'].value='x'.repeat(first.limit-first.size);
  const exact=storage.assembleMixedUpdate(league,small);
  assert.equal(exact.size,exact.limit);
  assert.equal(exact.valid,true);
  small.updates['public/event'].value+='!';
  const oversized=storage.assembleMixedUpdate(league,small);
  assert.equal(oversized.size,oversized.limit+1);
  assert.equal(oversized.valid,false);
});

test('a legacy league revision race rejects a pending tournament write',async()=>{
  const server=isolatedServer(), service=server.open(100), input=makeEvent();
  let release;
  server.gate=new Promise(resolve=>{release=resolve;});
  const saving=service.saveTournamentEvent(input,0);
  await new Promise(resolve=>setImmediate(resolve));
  server.legacy.ggfc.v3.meta.revision++;
  release();
  await assert.rejects(saving,{code:'LEAGUE_CONFLICT'});
  assert.equal(server.writes,0);
});

test('legacy fixture and linked records are protected and cross-source overlaps are detected',()=>{
  const classify=label=>label==='챔스'?'챔피언스리그':'';
  const old={matches:[{id:'L1',date:'2026-11-20',home:'D',away:'E',comp:'챔스',hs:1,as:3}],
    attendance:[{id:'L1',player:'Player'}],goals:[],settings:{goalkeeperEntries:[]}};
  const unchanged=structuredClone(old);
  assert.doesNotThrow(()=>upload.validateLegacyReplacement(old,unchanged,classify));
  const removed={...unchanged,matches:[]};
  assert.throws(()=>upload.validateLegacyReplacement(old,removed,classify),{code:'LEGACY_TOURNAMENT_CONFLICT'});
  assert.throws(()=>upload.validateLegacyReplacement(old,{...unchanged,attendance:[]},classify),{code:'LEGACY_TOURNAMENT_CONFLICT'});
  assert.deepEqual(upload.findLegacyCollisions(old,makeEvent(),classify),[{fixtureId:'CL-TEST:6R-A',legacyId:'L1'}]);
  assert.deepEqual(upload.findLegacyCollisions(old,makeEvent('CL-TEST2',2027),classify),[]);
});
