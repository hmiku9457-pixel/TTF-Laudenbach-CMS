import test from 'node:test';
import assert from 'node:assert/strict';
import {seedRoster,rosterExports,rosterErrors,movePlayer,removePlayer,removeTeam} from '../supabase/functions/_shared/roster.mjs';
import {makeDryRunPlan} from '../supabase/functions/_shared/content-contract.mjs';
const seed=()=>seedRoster({herren1:{captain:'Test Eins',photo:'team.jpg'}},{'Herren 1':[{name:'Test Eins',qttr:'1234',rang:'1.1'},{name:'Test Zwei',qttr:null}],'Herren 2':[{name:'Test Drei',qttr:'1000'}]},{'Jugend 19 1':[{name:'Test Zwei',qttr:null}]},{adult:'a'.repeat(40),youth:'b'.repeat(40)});
test('seed preserves existing QTTR, metadata and avoids ambiguous double assignments',()=>{
 const r=seed();assert.equal(r.players.length,3);assert.equal(r.teams.length,3);
 assert.deepEqual(rosterErrors(r),[]);assert.equal(r.players[0].qttr,1234);assert.equal(r.teams[0].photo,'team.jpg');assert.equal(r.teams[0].captainId,r.players[0].id);
 const p=r.players[1];assert.equal(p.teamId,null);assert.deepEqual(p.importConflict,['herren1','jugend1']);assert.equal(p.qttr,null);
});
test('move and reorder use one team reference; removing captain clears assignment',()=>{
 let r=seed();const [a,b,c]=r.players;
 r=movePlayer(r,a.id,'herren2',c.id);assert.equal(r.teams[0].captainId,null);assert.deepEqual(r.players.filter(p=>p.teamId==='herren2').map(p=>p.id),[a.id,c.id]);
 r=movePlayer(r,b.id,'herren2',a.id);assert.deepEqual(r.players.filter(p=>p.teamId==='herren2').map(p=>p.id),[b.id,a.id,c.id]);assert.equal(r.players.find(p=>p.id===b.id).importConflict,undefined);
 r=removeTeam(r,'herren2');assert.equal(r.players.length,3);assert.ok(r.players.every(p=>p.teamId===null));
 r=removePlayer(r,c.id);assert.equal(r.players.length,2);assert.deepEqual(rosterErrors(r),[]);
});
test('validation rejects duplicate ids, invalid assignments and noninteger QTTR',()=>{
 const r=seed();r.players.push({...r.players[0]});r.players[1].teamId='unknown';r.players[2].qttr=1.5;assert.equal(rosterErrors(r).length,3);
});
test('new roster cannot be published using legacy singleton adapter',()=>{
 assert.throws(()=>makeDryRunPlan([{module:'teams',objectKey:'teams:single',operation:'update',baseRevision:'a'.repeat(40),currentRevision:'a'.repeat(40),content:{roster:seed()}}]),/migration/);
});

test('provisional lineups round-trip independently without changing player lists',()=>{
 const original=seed();
 const r=movePlayer(original,original.players[1].id,'jugend1');
 const baseline=rosterExports(r);
 for(const team of r.teams){
   assert.equal(baseline.metadata[team.id].lineupProvisional,undefined);
   team.lineupProvisional=true;
   const {metadata,adult,youth}=rosterExports(r);
   assert.deepEqual(adult,baseline.adult);
   assert.deepEqual(youth,baseline.youth);
   assert.deepEqual(r.teams.filter(t=>metadata[t.id].lineupProvisional).map(t=>t.id),[team.id]);
   assert.equal(seedRoster(metadata,adult,youth,r.sourceRevisions).teams.find(t=>t.id===team.id).lineupProvisional,true);
   team.lineupProvisional=false;
   assert.equal(rosterExports(r).metadata[team.id].lineupProvisional,false);
 }
});
