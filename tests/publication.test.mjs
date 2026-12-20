import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionAllowed,planDrafts} from '../supabase/functions/_shared/publication.mjs';
import {seedRoster,movePlayer,removeMembership,membersOf,rosterErrors,rosterExports} from '../supabase/functions/_shared/roster.mjs';
import {planSport,sportChanges,sportTeams,deriveTable} from '../supabase/functions/_shared/sport-data.mjs';
const a='a'.repeat(40),b='b'.repeat(40);
test('own and foreign publish require different rights',()=>{
 const d={module:'news',owner_id:'one'};
 const rights=new Set(['news.read','news.publish']);
 assert.equal(selectionAllowed(d,'one',rights),false);assert.equal(selectionAllowed(d,'two',rights),false);
 rights.add('news.publish_self');assert.equal(selectionAllowed(d,'one',rights),true);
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
 const row={rang:'1',mannschaft:'TTF',partien:'1',siege:'1',unentschieden:'0',niederlagen:'0',spiele:'9:3',spieleDifferenz:'+6',punkte:'2:0'};
 const git={read:async path=>path.endsWith('overrides.json')?null:{sha:b,text:JSON.stringify([row])}};
 const changes=sportChanges('tables',[row],[{...row,siege:'2',spiele:'18:6'}],'Herren2');
 const d={module:'tables',operation:'update',base_revision:a,content:{changes}};
 const plan=await planSport(git,a,[d]);
 assert.equal(plan.length,3);assert.equal(JSON.parse(plan.find(x=>x.path.includes('Herren3')).content)[0].punkte,'4:0');
 assert.equal((await planSport(git,b,[d])).length,3);
 await assert.rejects(planSport(git,a,[{...d,content:{changes:[{...changes[0],changes:{mannschaft:'bad'}}]}}]));
});
test('preview blocks overlapping and stale editorial drafts',async()=>{
 const git={read:async()=>({sha:a,text:'---\ntitle: Test\npublish_at: 2026-12-19\n---\nBody'})};
 const d={module:'news',object_key:'news:test',operation:'update',base_revision:a,content:{title:'Test',publish_at:'2026-12-19',image:'test.jpg',image_alt:'Test',sections:[{type:'text',alignment:'left',body:'Test'}]}};
 const p=await planDrafts(git,b,[d]);assert.ok(p[0].content.endsWith('Body'));await assert.rejects(planDrafts(git,b,[d,d]));await assert.rejects(planDrafts(git,b,[{...d,base_revision:b}]));
});

test('table positions and totals are calculated, invalid inputs rejected',()=>{
 const rows=[{mannschaft:'A',rang:'7',siege:'1',unentschieden:'1',niederlagen:'0',spiele:'17:10'},{mannschaft:'B',rang:'1',siege:'2',unentschieden:'0',niederlagen:'0',spiele:'18:5'}];
 const derived=deriveTable(rows);
 assert.deepEqual(derived.errors,[]);assert.deepEqual(derived.rows.map(r=>[r.mannschaft,r.rang,r.punkte,r.partien,r.spieleDifferenz]),[['B','1','4:0','2','+13'],['A','2','3:1','2','+7']]);
 assert.equal(sportChanges('tables',rows,[{...rows[0],rang:'1'},rows[1]],'Herren1').length,0);
 assert.ok(deriveTable([{...rows[0],siege:'-1'}]).errors.length);
 assert.ok(deriveTable([{...rows[0],siege:'0',unentschieden:'0',spiele:'9:0'}]).errors.length);
});

test('draft review separates readiness, conflicts and duplicate content targets',async()=>{
 const {inspectDraft,duplicateTargets}=await import('../supabase/functions/_shared/draft-review.mjs');
 const git={read:async()=>({sha:a,text:'---\ntitle: Test\npublish_at: 2026-12-19\n---\nBody'})};
 const d={id:'one',module:'news',object_key:'news:test',version:1,operation:'update',base_revision:a,content:{title:'Test',publish_at:'2026-12-19',image:'test.jpg',image_alt:'Test',sections:[{type:'text',alignment:'left',body:'Test'}]}};
 assert.equal((await inspectDraft(git,b,d)).status,'editing');
 assert.equal((await inspectDraft(git,b,{...d,ready_for_publication:true})).status,'ready');
 assert.equal((await inspectDraft(git,b,{...d,base_revision:b})).status,'conflict');
 assert.deepEqual(duplicateTargets([d,{...d,id:'two'}]).map(c=>c.id),['one','two']);
});
test('ranking distinguishes unreported results from absent results and retains link sources',async()=>{
 const {buildRanking,sourceLinks}=await import('../supabase/functions/_shared/ranking-data.mjs');
 const games=[[{datum:'Sa., 12.12.2026',heim:'TTF Laudenbach',gast:'A',ergebnis:'9:4'},{datum:'Sa., 12.12.2026',heim:'B',gast:'TTF Laudenbach',ergebnis:null}]];
 const links={spielplaene:[{id:'spieleHerren1',url:'https://example.invalid/schedule'}],tabellen:[{id:'tabelleHerren1',url:'https://example.invalid/table'}]};
 const r=buildRanking({games,season:'2026/27',cutoff:'2026-09-18',roster:{},summary:{spieler:[]},links,delta:null,archive:null,today:'2026-12-19'});
 assert.deepEqual(r.begegnungen.map(x=>x.status).sort(),['ergebnis-fehlt','fehlt']);assert.equal(sourceLinks(links)[0].schedule,'https://example.invalid/schedule');assert.equal(sourceLinks(links)[0].table,'https://example.invalid/table');
});

test('ranking may be prepared using own result draft but publication requires matching published score',async()=>{
 const {buildRanking,draftResultOverlay,rankingReportIssues}=await import('../supabase/functions/_shared/ranking-data.mjs');
 const row={datum:'Sa., 12.12.2026',heim:'TTF Laudenbach',gast:'A',ergebnis:null},players=['A B','C D','E F'];
 const info={games:[[row]],season:'2026/27',cutoff:'2026-09-18',roster:{},summary:{spieler:players.map(name=>({name,master:5,spiele:5}))},links:{},delta:null,archive:null,today:'2026-12-19'};
 const current=buildRanking(info),id=current.begegnungen[0].key;
 const resultDraft={module:'results',operation:'update',base_revision:a,content:{changes:[{team:'Herren1',key:JSON.stringify([row.datum,row.heim,row.gast]),changes:{ergebnis:'9:4'}}]}};
 assert.deepEqual(draftResultOverlay(current,a,resultDraft).results,{[id]:'9:4'});
 assert.deepEqual(draftResultOverlay(current,b,resultDraft).results,{});
 const draft={module:'ranking',operation:'update',base_revision:a,content:{schemaVersion:1,saison:'2026/27',reports:[{key:id,players,confirmed:true,expectedResult:'9:4',revision:null}]}};
 assert.match(rankingReportIssues(current,a,draft)[0],/zuerst veröffentlicht/);
 const published=buildRanking({...info,games:[[{...row,ergebnis:'9:4'}]]});
 assert.deepEqual(rankingReportIssues(published,b,draft),[]);
 assert.match(rankingReportIssues(buildRanking({...info,games:[[{...row,ergebnis:'4:9'}]]}),b,draft)[0],/geändert/);
 assert.match(rankingReportIssues(published,b,{...draft,content:{...draft.content,reports:[{...draft.content.reports[0],expectedResult:undefined}]}})[0],/älterer Spielbericht/);
});
test('schedule derby is updated in both files even when both rankings carry a mirrored draft change',async()=>{
 const row={datum:'Sa., 16.01.2027',heim:'TTF Laudenbach III',gast:'TTF Laudenbach II',ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const git={read:async path=>path.endsWith('overrides.json')?null:{sha:b,text:JSON.stringify(path.includes('Herren2')||path.includes('Herren3')||path.includes('Startseite')?[row]:[])}};
 const changes=['Herren2','Herren3'].flatMap(t=>sportChanges('schedules',[row],[{...row,datum:'Sa., 23.01.2027',uhrzeit:'19:45'}],t));
 const plan=await planSport(git,a,[{id:'x',module:'schedules',operation:'update',base_revision:a,content:{changes}}]);
 assert.equal(JSON.parse(plan.find(x=>x.path.includes('Herren2')).content)[0].datum,'Sa., 23.01.2027');
 assert.equal(JSON.parse(plan.find(x=>x.path.includes('Herren3')).content)[0].uhrzeit,'19:45');
});

test('operational status respects module rights and never invents missing workflow or file timestamps',async()=>{
 const {operationsStatus}=await import('../supabase/functions/_shared/operations.mjs');
 const requested=[];
 const git={head:async()=>a,workflowRuns:async id=>{requested.push(id);if(id==='scraper.yml')throw Error('unavailable');return []},lastDataChange:async path=>path.includes('Herren4')?null:'2026-12-19T10:00:00Z'};
 const status=await operationsStatus(git,new Set(['results.read']));
 assert.equal(status.dataUpdates.length,1);assert.equal(status.dataUpdates[0].changedAt,null);
 assert.equal(status.imports.find(i=>i.id==='scraper.yml').available,false);
 assert.equal(status.website,null);assert.ok(!requested.includes('ranglisten-screenshot-import.yml'));
});

test('older results and schedules survive unrelated publications but refuse overlap, missing identity and conflicting mirrors',async()=>{
 const x={datum:'Sa., 12.12.2026',heim:'TTF Laudenbach III',gast:'TSV Beispiel',ergebnis:null,uhrzeit:'18:30',spielort:'1'};
 const unrelated={...x,gast:'Andere Mannschaft',ergebnis:null};
 const draft={id:'result',module:'results',operation:'update',base_revision:a,content:{changes:sportChanges('results',[x],[{...x,ergebnis:'9:4'}],'Herren3')}};
 const makeGit=(now,old=[x,unrelated])=>({read:async(path,ref)=>path.endsWith('overrides.json')?null:{sha:ref,text:JSON.stringify(path.includes('Herren3')||path.toLowerCase().includes('startseite')?(ref===a?old:now):[])}});
 const plan=await planSport(makeGit([{...x,uhrzeit:'19:00'},{...unrelated,ergebnis:'9:2'}]),b,[draft]);
 const rows=JSON.parse(plan.find(x=>x.path.includes('Herren3')).content);
 assert.equal(rows[0].ergebnis,'9:4');assert.equal(rows[0].uhrzeit,'19:00');assert.equal(rows[1].ergebnis,'9:2');
 await assert.rejects(planSport(makeGit([{...x,ergebnis:'4:9'},unrelated]),b,[draft]),/Versionskonflikt.*ergebnis/);
 await assert.rejects(planSport(makeGit([{...x,datum:'So., 13.12.2026'},unrelated]),b,[draft]),/Versionskonflikt/);
 assert.ok((await planSport(makeGit([{...x,ergebnis:'9:4'},unrelated]),b,[draft])).length);
 const schedule={id:'date',module:'schedules',operation:'update',base_revision:a,content:{changes:sportChanges('schedules',[x],[{...x,uhrzeit:'20:00'}],'Herren3')}};
 const scheduled=await planSport(makeGit([{...x,ergebnis:'9:4'},unrelated]),b,[schedule]);
 assert.equal(JSON.parse(scheduled.find(x=>x.path.includes('Herren3')).content)[0].ergebnis,'9:4');
 const derby={...x,gast:'TTF Laudenbach II'};
 const derbyDraft={...draft,content:{changes:sportChanges('results',[derby],[{...derby,ergebnis:'9:4'}],'Herren3')}};
 const derbyGit={read:async(path,ref)=>path.endsWith('overrides.json')?null:{sha:ref,text:JSON.stringify(path.includes('Herren3')?[derby]:path.includes('Herren2')?[ref===a?derby:{...derby,ergebnis:'4:9'}]:[])}};
 await assert.rejects(planSport(derbyGit,b,[derbyDraft]),/Versionskonflikt.*ergebnis/);
});

test('older table draft merges other rows and refuses a changed counter in the same row',async()=>{
 const first={mannschaft:'A',rang:'1',siege:'1',unentschieden:'0',niederlagen:'0',spiele:'9:3'},second={...first,mannschaft:'B',rang:'2'};
 const draft={id:'table',module:'tables',operation:'update',base_revision:a,content:{changes:sportChanges('tables',[first],[{...first,siege:'2',spiele:'18:6'}],'Herren2')}};
 const git=now=>({read:async(path,ref)=>path.endsWith('overrides.json')?null:{sha:ref,text:JSON.stringify(ref===a?[first,second]:now)}});
 const p=await planSport(git([first,{...second,siege:'2',spiele:'18:5'}]),b,[draft]);
 assert.equal(JSON.parse(p.find(x=>x.path.includes('Herren3')).content).find(x=>x.mannschaft==='B').spiele,'18:5');
 await assert.rejects(planSport(git([{...first,niederlagen:'1',spiele:'13:12'},second]),b,[draft]),/Versionskonflikt/);
});

test('private media references and temporary URLs cannot escape draft storage',async()=>{
 const {stagedReferences,detectMime,isPublicMediaPath,publicCatalog,safeFilename}=await import('../supabase/functions/_shared/media.mjs');
 const id='00000000-0000-0000-0000-000000000123',ref='cms-media:'+id;
 assert.deepEqual(stagedReferences({image:ref,sections:[{body:'![Foto](<'+ref+'>)'}]}),{ids:[id],invalid:false,has:true});
 assert.equal(stagedReferences({image:'cms-media:invalid'}).invalid,true);
 assert.equal(stagedReferences({image:'https://abc.supabase.co/storage/v1/object/sign/draft-media/file?token=redacted'}).invalid,true);
 await assert.rejects(planDrafts({read:()=>{throw Error('must not read or publish');}},a,[{module:'galleries',object_key:'albums:single',operation:'update',content:{albums:[{images:[ref]}]}}]),/Medienprüfung/);
 assert.equal(detectMime(Uint8Array.from([137,80,78,71,13,10,26,10])), 'image/png');
 assert.equal(detectMime(new TextEncoder().encode('<svg>bad</svg>')), '');
 assert.equal(detectMime(new TextEncoder().encode('%PDF-1.6')), 'application/pdf');
 assert.equal(isPublicMediaPath('assets/images/gallery/Foto 1.jpg'),true);
 assert.equal(isPublicMediaPath('assets/images/../private.png'),false);
 assert.equal(isPublicMediaPath('assets/images/a.svg'),false);
 assert.equal(publicCatalog([{type:'blob',path:'assets/images/a.jpg',size:10},{type:'blob',path:'assets/data/config.json'}]).length,1);
 assert.equal(safeFilename('../Foto.jpg','image/webp'),'Foto.webp');
});

test('inactive albums are preserved in source but excluded from the public albums list',async()=>{
 const {galleryAlbums,splitAlbums,validateGalleryManifest}=await import('../supabase/functions/_shared/gallery.mjs');
 const img='/assets/images/gallery/test/a.jpg',src={albums:[{id:'one',title:'Aktiv',images:[img]},{id:'two',title:'Album 2',images:[img]}]};
 const all=galleryAlbums(src);const changed=splitAlbums(src,all.map(x=>x.id==='two'?{...x,active:false}:x));
 assert.deepEqual(changed.albums,[src.albums[0]]);assert.deepEqual(changed.inactive_albums,[src.albums[1]]);
 validateGalleryManifest(changed);
 const plan=await planDrafts({read:async()=>({sha:b,text:JSON.stringify(src)})},a,[{module:'galleries',object_key:'albums:single',operation:'update',content:changed,base_revision:b}]);
 assert.deepEqual(JSON.parse(plan[0].content),changed);
 assert.deepEqual(splitAlbums(changed,galleryAlbums(changed).map(x=>({...x,active:true}))).albums,src.albums);
 assert.throws(()=>validateGalleryManifest({...changed,inactive_albums:[src.albums[0]]}),/eindeutige/);
 assert.throws(()=>validateGalleryManifest({...changed,inactive_albums:[{id:'bad',title:'Falscher Pfad',images:['/assets/images/news/b.jpg']}]}),/Galerieordner/);
});

test('media usage finds private identifiers, encoded paths and relative references',async()=>{
 const {containsMediaReference}=await import('../supabase/functions/_shared/media.mjs');
 const ref='cms-media:00000000-0000-0000-0000-000000000123';
 assert.equal(containsMediaReference({body:'![Foto](<'+ref+'>)'},ref),true);
 assert.equal(containsMediaReference({body:'cms-media:00000000-0000-0000-0000-000000000124'},ref),false);
 assert.equal(containsMediaReference('<img src="/assets/images/site/Mein%20Bild.jpg">','/assets/images/site/Mein Bild.jpg'),true);
 assert.equal(containsMediaReference('<img src="../Mein Bild.jpg">','/assets/images/site/Mein Bild.jpg'),true);
});

test('D.4 private uploads are resolved, deduplicated and planned atomically without exposing signed links',async()=>{
 const {createMediaResolver,mediaDestination,gitBlobSha}=await import('../supabase/functions/_shared/media-publication.mjs');
 const id='00000000-0000-0000-0000-000000000123',owner='00000000-0000-0000-0000-000000000124',ref='cms-media:'+id;
 const bytes=Uint8Array.of(255,216,255,1,2),row={id,owner_id:owner,status:'staged',mime_type:'image/jpeg',size_bytes:bytes.length,filename:'Test Foto.jpg',storage_path:owner+'/'+id+'.jpg'};
 const path=mediaDestination(row,'galleries'),rights=new Set(['media.read','media.publish','media.publish_others']);let downloads=0;
 const git={read:async()=>({sha:b,text:'{"albums":[]}'}),listMedia:async()=>[]};
 const resolver=createMediaResolver({github:git,head:a,load:async()=>row,download:async()=>{downloads++;return bytes;},rights,actor:'reviewer',requirePublish:true});
 const draft={owner_id:owner,module:'galleries',object_key:'albums:single',operation:'update',content:{albums:[{id:'one',title:'Test',images:[ref],image_descriptions:[{src:ref,alt:'Foto'}]}]},base_revision:b};
 const plan=await planDrafts(git,a,[draft],resolver);assert.equal(downloads,1);assert.equal(plan.length,2);
 const content=JSON.parse(plan.find(x=>x.path==='content/site/albums.json').content);assert.deepEqual(content.albums[0].images,['/'+path]);assert.equal(content.albums[0].image_descriptions[0].src,'/'+path);
 const file=plan.find(x=>x.binary);assert.equal(file.path,path);assert.deepEqual(file.content,bytes);assert.equal(file.blobSha,gitBlobSha(bytes));assert.equal(draft.content.albums[0].images[0],ref);
 const other=createMediaResolver({github:git,head:a,load:async()=>row,download:async()=>bytes,rights:new Set(['media.read']),actor:'reviewer',requirePublish:true});await assert.rejects(planDrafts(git,a,[draft],other),/Freigabeberechtigung/);
 await assert.rejects(planDrafts(git,a,[{...draft,owner_id:'wrong'}],resolver),/Entwurfsautor/);
 const reused=createMediaResolver({github:{...git,listMedia:async()=>[{ref:'/'+path,blob_sha:gitBlobSha(bytes)}]},head:a,load:async()=>row,download:async()=>bytes,rights,actor:'reviewer',requirePublish:true});assert.equal((await planDrafts(git,a,[draft],reused)).length,1);
 const conflict=createMediaResolver({github:{...git,listMedia:async()=>[{ref:'/'+path,blob_sha:'f'.repeat(40)}]},head:a,load:async()=>row,download:async()=>bytes,rights,actor:'reviewer',requirePublish:true});await assert.rejects(planDrafts(git,a,[draft],conflict),/abweichender Revision/);
});
test('D.4 public deletion rejects references, incomplete scans and obsolete blob marks',async()=>{
 const {planMediaDeletion}=await import('../supabase/functions/_shared/media-publication.mjs');
 const ref='/assets/images/gallery/test.jpg',mark={public_ref:ref,source_blob_sha:b};
 const git={listMedia:async()=>[{ref,blob_sha:b}],mediaUsage:async()=>({complete:true,locations:[]})};
 assert.deepEqual(await planMediaDeletion(git,a,mark,[]),[{path:ref.slice(1),content:null,operation:'delete',baseRevision:b,mediaDeletion:true}]);
 await assert.rejects(planMediaDeletion(git,a,mark,[{operation:'update',content:{image:ref}}]),/Entwurf/);
 await assert.rejects(planMediaDeletion({...git,mediaUsage:async()=>({complete:false,locations:[]})},a,mark,[]),/unvollständig/);
 await assert.rejects(planMediaDeletion({...git,mediaUsage:async()=>({complete:true,locations:['content/site/albums.json']})},a,mark,[]),/verwendet/);
 await assert.rejects(planMediaDeletion(git,a,{...mark,source_blob_sha:a},[]),/geändert/);
});

test('news expiration is optional, inclusive and cannot precede publication',async()=>{
 const {validateEditorial}=await import('../supabase/functions/_shared/editorial-validation.mjs');
 const d={object_key:'news:test',content:{title:'Test',publish_at:'2026-12-19T13:00',image:'test.jpg',image_alt:'Test',sections:[{type:'text',alignment:'left',body:'Test'}]}};
 for(const expires_at of [undefined,'','2026-12-19','2026-12-20'])assert.doesNotThrow(()=>validateEditorial({...d,content:{...d.content,expires_at}}));
 for(const expires_at of ['2026-12-18','2026-02-30','invalid','2026-12-20T12:00'])assert.throws(()=>validateEditorial({...d,content:{...d.content,expires_at}}),/Enddatum/);
});
