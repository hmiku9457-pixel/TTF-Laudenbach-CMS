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

test('Q-TTR table ignores both ranking columns, gender, club and status icons',()=>{
 const input=[
  'Rang D-Rang Spieler Verein Q-TTR',
  '? 86078 m Christian Muster TTF Laudenbach 1318',
  'n 97397 m | Dieter Beispiel TTF Laudenbach 1281',
  '14 122192 w | Anna Beispiel TTF Laudenbach 1201',
  '15 134539 m | Stefan Muster TTF Laudenbach N62',
  '16 140380 m Jan Beispiel TTF Laudenbach ~~ 1143 @',
  '21 173756 m | Michael Beispiel TTF Laudenbach 1038 ●',
  '22 174564 m Emil Beispiel TTF Laudenbach —',
  '23 175885 m Fremder Spieler TSV Beispiel 1031'
 ].join('\n');
 const r=parsePlayerRows(input);
 assert.equal(r.rows.length,7);
 assert.deepEqual(r.rows.map(x=>x.qttr),['1318','1281','1201','','1143','1038','']);
 assert.equal(r.rows[3].ratingUncertain,'N62');
 assert.ok(!r.rows[6].ratingUncertain);
 assert.equal(r.unrecognized.length,1);
});
import {rankingRatingCells,agreedRating,refineRankingRatings} from '../src/components/player-ocr.mjs';
test('Q-TTR refinement isolates the score cell and accepts only agreeing readings',async()=>{
 const original='15 134539 m Stefan Muster TTF Laudenbach N62';
 const data={text:'Rang D-Rang Spieler Verein Q-TTR\n'+original,lines:[
  {text:'Rang D-Rang Spieler Verein Q-TTR',words:[{text:'Q-TTR',bbox:{x0:700,y0:30,x1:760,y1:48}}]},
  {text:original,bbox:{x0:30,y0:750,x1:730,y1:766}}
 ]};
 const cells=rankingRatingCells(data);assert.equal(cells.length,1);assert.deepEqual(cells[0].rect,{left:691,right:753,top:745,bottom:774});
 const readings=[{text:'1162',confidence:91},{text:'1162',confidence:70}];
 assert.equal(agreedRating(readings),'1162');
 assert.equal(agreedRating([{text:'1162',confidence:98},{text:'162',confidence:97}]),'');
 assert.equal(agreedRating([{text:'11',confidence:98},{text:'11',confidence:97}]),'');
 let calls=0,parameters=[];
 const worker={setParameters:async x=>parameters.push(x),recognize:async()=>({data:readings[calls++]})};
 const refined=await refineRankingRatings(worker,data,async (rect,threshold)=>{assert.deepEqual(rect,cells[0].rect);assert.ok(threshold===null||threshold===150);return new Uint8Array([0]);});
 assert.equal(parsePlayerRows(refined).rows[0].qttr,'1162');
 assert.equal(parameters.at(-1).tessedit_char_whitelist,'');
});

import {sortMasterPlayers} from '../src/components/player-sort.mjs';
test('Spielerstamm sortiert alle fünf Datenfelder in beide Richtungen, ohne Meldungen zu verändern',()=>{
 const players=[
  {id:'a',firstName:'Zoe',lastName:'Meier',qttr:950,jes:true,inactive:false,teamId:'herren1'},
  {id:'b',firstName:'Anna',lastName:'Zorn',qttr:1200,inactive:true,teamId:'herren2'},
  {id:'c',firstName:'Ben',lastName:'Abel',qttr:null,teamId:null}
 ];
 const original=JSON.stringify(players);
 const order=(key,dir)=>sortMasterPlayers(players,key,dir).map(p=>p.id).join('');
 assert.equal(order('firstName','asc'),'bca');assert.equal(order('firstName','desc'),'acb');
 assert.equal(order('lastName','asc'),'cab');assert.equal(order('lastName','desc'),'bac');
 assert.equal(order('qttr','asc'),'abc');assert.equal(order('qttr','desc'),'bac');
 assert.equal(order('jes','asc'),'cba');assert.equal(order('jes','desc'),'acb');
 assert.equal(order('inactive','asc'),'cab');assert.equal(order('inactive','desc'),'bca');
 assert.equal(JSON.stringify(players),original);
});
