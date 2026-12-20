import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePlayerRows,importMatches} from '../src/components/player-import.mjs';
import {summarizeChanges} from '../src/components/change-summary.mjs';
import {rosterExports} from '../supabase/functions/_shared/roster.mjs';
test('player OCR parses two name layouts and never silently interprets ambiguous lines',()=>{
 const r=parsePlayerRows('Name QTTR\n1.1 Thomas Muster 1234\nMüller, Amélie 950\nHerren 1\n3. Jan Beispiel –\nUnklares 12:4');
 assert.deepEqual(r.rows,[{firstName:'Thomas',lastName:'Muster',qttr:'1234'},{firstName:'Amélie',lastName:'Müller',qttr:'950'},{firstName:'Jan',lastName:'Beispiel',qttr:''}]);
 assert.deepEqual(r.unrecognized,['Unklares 12:4']);
 assert.equal(importMatches(r.rows[1],[{id:'a',firstName:'AMÉLIE',lastName:'MÜLLER'}])[0].id,'a');
 assert.equal(importMatches(r.rows[1],[{firstName:'Amelie',lastName:'Müller'}]).length,0);
});
test('unsaved differences capture named rows, old and new values and reorder',()=>{
 const a=[{id:'1',firstName:'Max',lastName:'Test',qttr:900},{id:'2',firstName:'Anna',lastName:'Test',qttr:800}];
 const b=[{...a[1],qttr:850},{...a[0],inactive:true}];
 const changes=summarizeChanges(a,b,'Spieler');
 assert.equal(changes.length,3);
 assert.deepEqual(changes.find(c=>c.label.includes('QTTR')),{label:'Spieler · Anna Test · QTTR',before:'800',after:'850'});
 assert.ok(changes.some(c=>c.label.includes('Inaktiv')&&c.after==='Ja'));
 assert.ok(changes.some(c=>c.label.includes('Reihenfolge')));
});
test('inactive state is stored in roster but does not alter public teams',()=>{
 const roster={version:1,sourceRevisions:{adult:'a'.repeat(40),youth:'b'.repeat(40)},teams:[{id:'herren1',name:'Herren 1',captain:'',captainId:null}],players:[{id:'a',firstName:'Max',lastName:'Test',qttr:950,teamId:'herren1'}]};
 const inactive={...roster,players:[{...roster.players[0],inactive:true}]};
 const a=rosterExports(roster),b=rosterExports(inactive);
 assert.deepEqual(a.adult,b.adult);assert.deepEqual(a.youth,b.youth);assert.equal(b.metadata.roster.players[0].inactive,true);
});
