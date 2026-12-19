import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionAllowed,planDrafts} from '../supabase/functions/_shared/publication.mjs';
import {seedRoster,movePlayer,removeMembership,membersOf,rosterErrors,rosterExports} from '../supabase/functions/_shared/roster.mjs';
import {planSport,sportChanges,sportTeams} from '../supabase/functions/_shared/sport-data.mjs';
const a='a'.repeat(40),b='b'.repeat(40);
test('own and foreign publish require different rights',()=>{
 const d={module:'news',owner_id:'one'};
 const rights=new Set(['news.read','news.publish']);
 assert.equal(selectionAllowed(d,'one',rights),true);assert.equal(selectionAllowed(d,'two',rights),false);
 rights.add('news.publish_others');assert.equal(selectionAllowed(d,'two',rights),true);rights.delete('news.publish');assert.equal(selectionAllowed(d,'two',rights),false);
});
test('JES can have one youth and one adult team; order stays independent',()=>{
 let r=seedRoster({}, {'Herren 1':[{name:'A B',qttr:'123'}],'Herren 2':[{name:'C D'}]},{'Jugend 19 1':[{name:'E F'}]},{adult:a,youth:b});
 const p=r.players[0];p.jes=true;r=movePlayer(r,p.id,'jugend1');assert.equal(membersOf(r,'herren1')[0].id,p.id);assert.equal(membersOf(r,'jugend1').length,2);
 r=movePlayer(r,p.id,'herren2');assert.equal(membersOf(r,'herren1').length,0);assert.equal(membersOf(r,'jugend1').length,2);
 assert.deepEqual(rosterErrors(r),[]);const out=rosterExports(r);assert.equal(out.youth['Jugend 19 1'].length,2);assert.equal(out.adult['Herren 2'].at(-1).status,'JES');
 r=removeMembership(r,p.id,'herren2');assert.equal(membersOf(r,'jugend1').length,2);assert.equal(membersOf(r,'herren2').length,1);
});
test('direct sport changes are limited to allowlisted fields and shared league tables update together',async()=>{
 const row={rang:'1',mannschaft:'TTF',punkte:'2:0'};
 const git={read:async path=>path.endsWith('overrides.json')?null:{sha:b,text:JSON.stringify([row])}};
 const changes=sportChanges('tables',[row],[{...row,punkte:'4:0'}],'Herren2');
 const d={module:'tables',operation:'update',base_revision:a,content:{changes}};
 const plan=await planSport(git,a,[d]);
 assert.equal(plan.length,3);assert.equal(JSON.parse(plan.find(x=>x.path.includes('Herren3')).content)[0].punkte,'4:0');
 await assert.rejects(planSport(git,b,[d]));
 await assert.rejects(planSport(git,a,[{...d,content:{changes:[{...changes[0],changes:{mannschaft:'bad'}}]}}]));
});
test('preview blocks overlapping and stale editorial drafts',async()=>{
 const git={read:async()=>({sha:a,text:'---\ntitle: Test\npublish_at: 2026-12-19\n---\nBody'})};
 const d={module:'news',object_key:'news:test',operation:'update',base_revision:a,content:{title:'Test',publish_at:'2026-12-19',image:'test.jpg',image_alt:'Test',sections:[{type:'text',alignment:'left',body:'Test'}]}};
 const p=await planDrafts(git,b,[d]);assert.ok(p[0].content.endsWith('Body'));await assert.rejects(planDrafts(git,b,[d,d]));await assert.rejects(planDrafts(git,b,[{...d,base_revision:b}]));
});
