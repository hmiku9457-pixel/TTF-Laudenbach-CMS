import assert from 'node:assert/strict';
import {suggestions,validateSelection,payload,groupFixtures,autoSelection} from '../assets/js/features/ranglisten-import.mjs';
const people=[{name:'Peter Pflüger',eligible:true},{name:'Steffen Wolfert (ehem. Fahrbach)',eligible:true},{name:'Clara C',eligible:true},{name:'Unbekannt U',eligible:false}];
assert.equal(suggestions('Pflüger, Peter / Wolfert Steffen',people).join(','),'Peter Pflüger,Steffen Wolfert (ehem. Fahrbach)');
assert.equal(suggestions('Peter / andere Spieler',people).length,0);
const g={status:'fehlt',heim:'TTF Laudenbach',gast:'SG Garnberg II'};
const names=people.slice(0,3).map(p=>p.name);
assert.equal(validateSelection(g,names,people,true),'');
assert.notEqual(validateSelection(g,names,people,false),'');
assert.notEqual(validateSelection(g,[...names,people[3].name],people,true),'');
assert.notEqual(validateSelection(g,[names[0],names[0],names[1]],people,true),'');
assert.notEqual(validateSelection({...g,status:'erfasst'},names,people,true),'');
assert.equal(validateSelection({...g,status:'erfasst',editable:true},names,people,true),'');
assert.equal(JSON.parse(payload('2026/27',new Map([['k',{key:'k',players:names,confirmed:true,revision:null}]]))).reports.length,1);
console.log('Ranglisten-Import: Namensvorschläge und Validierung bestanden');

const fixtures=[
 {key:'v',teams:[5],datum:'2026-11-28',heim:'A',gast:'B',status:'fehlt'},
 {key:'i-late',teams:[1],datum:'2026-12-04',heim:'A',gast:'C',status:'fehlt'},
 {key:'derby',teams:[3,2],datum:'2026-09-19',heim:'TTF Laudenbach III',gast:'TTF Laudenbach II',status:'fehlt'},
 {key:'i-early',teams:[1],datum:'2026-11-28',heim:'D',gast:'A',status:'fehlt'},
 {key:'done',teams:[4],datum:'2026-11-27',heim:'A',gast:'E',status:'erfasst'}
];
assert.deepEqual(groupFixtures(fixtures).map(g=>g.team),[1,2,5]);
assert.deepEqual(groupFixtures(fixtures)[0].fixtures.map(g=>g.key),['i-early','i-late']);
assert.deepEqual(groupFixtures(fixtures).flatMap(g=>g.fixtures).filter(g=>g.key==='derby').length,1);
assert.deepEqual(groupFixtures(fixtures,'fehlt','3').map(g=>[g.team,g.fixtures[0].key]),[[3,'derby']]);
assert.deepEqual(groupFixtures(fixtures,'erfasst').map(g=>g.team),[4]);
assert.deepEqual(groupFixtures(fixtures,'all').map(g=>g.team),[1,2,4,5]);
assert.deepEqual(groupFixtures(fixtures,'fehlt','4'),[]);
console.log('Ranglisten-Import: Mannschaftsgruppen, Sortierung, Filter und Vereinsduell bestanden');

const ocr='Pflüger, Peter / Wolfert Steffen / Unbekannt U / Clara C / Clara C';
let selection=autoSelection(ocr,people);
assert.deepEqual([...selection.selected],names);
assert.deepEqual([...selection.automatic],names);
selection=autoSelection(ocr,people,new Map([[names[0],false],[names[1],true]]));
assert.deepEqual([...selection.selected].sort(),[names[1],names[2]].sort());
assert.deepEqual([...selection.automatic],[names[2]]);
assert.deepEqual([...autoSelection('',people,new Map([[names[1],true]])).selected],[names[1]]);
assert.deepEqual([...autoSelection('Peter Pflüger',[...people,{name:'Peter Pfluger',eligible:true}]).selected],[]);
assert.deepEqual([...autoSelection('Unbekannt U',people,new Map([['Unbekannt U',true]])).selected],[]);
console.log('Ranglisten-Import: automatische Vorauswahl, Mehrdeutigkeit und manuelle Korrekturen bestanden');
