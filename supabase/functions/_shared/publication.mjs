import {readRepoRanking} from './ranking-data.mjs';
import {validateEditorial} from './editorial-validation.mjs';
import {planSport} from './sport-data.mjs';
import {rosterExports} from './roster.mjs';
import {resolveTarget,decodeContent,makeDryRunPlan,encodeContent} from './content-contract.mjs';
export const selectionAllowed=(d,uid,rights)=>rights.has(d.module+'.read')&&rights.has(d.module+'.publish')&&(d.owner_id===uid||rights.has(d.module+'.publish_others'));
export async function readLiveRanking(head,strict=true){
 const base='https://www.ttf-laudenbach.de/';
 const get=async path=>{const r=await fetch(base+path,{signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('Live-Stand nicht verfügbar.');return r.json();};
 const [marker,data]=await Promise.all([get('cms-stand.json'),get('assets/data/ranglistenImportStatus.json')]);
 if(marker.mode!=='production'||(strict&&marker.commit!==head)||data.schemaVersion!==1)throw Error('Vereinswebseite und GitHub sind nicht auf demselben Stand.');return data;
}
export async function planDrafts(github,head,drafts){
 const items=[],derived=[],sport=[];
 for(const d of drafts){
  if(['results','tables','schedules'].includes(d.module)){sport.push(d);continue;}
  const path=resolveTarget(d.module,d.object_key);
  const old=await github.read(path,head);
  if(d.module==='teams'&&d.content?.roster){
   const r=d.content.roster;
   if(d.base_revision!==old?.sha||d.operation!=='update')throw Error('Mannschaftsrevision geändert.');
   const paths=['assets/data/spielerHerren.json','assets/data/spielerJugend19.json'];
   const files=await Promise.all(paths.map(p=>github.read(p,head)));
   if(files[0]?.sha!==r.sourceRevisions?.adult||files[1]?.sha!==r.sourceRevisions?.youth)throw Error('Mannschaftsmeldungen wurden geändert.');
   const out=rosterExports(r);
   // Every existing public team must remain represented; creating/deleting public pages is separate.
   const before=[Object.keys(JSON.parse(files[0].text)).sort(),Object.keys(JSON.parse(files[1].text)).sort()];
   if(JSON.stringify(before)!==JSON.stringify([Object.keys(out.adult).sort(),Object.keys(out.youth).sort()]))throw Error('Änderung der öffentlichen Mannschaftsstruktur benötigt eine Seitenmigration.');
   derived.push({path,content:encodeContent(path,out.metadata),operation:'update',baseRevision:old.sha},...paths.map((path,i)=>({path,content:encodeContent(path,i?out.youth:out.adult),operation:'update',baseRevision:files[i].sha})));
   continue;
  }
  // Import inboxes need additional verification and are never raw-published.
  if(d.module==='ranking'){
   if(d.base_revision!==head||d.operation!=='update')throw Error('Ranglistenbasis geändert.');
   const status=await readRepoRanking(github,head),c=d.content;
   if(c.schemaVersion!==1||c.saison!==status.saison||!Array.isArray(c.reports)||!c.reports.length||c.reports.length>100)throw Error('Ungültiger Ranglistenentwurf.');
   const keys=new Set();
   for(const r of c.reports){
    const fixture=status.begegnungen.find(f=>f.key===r.key);
    if(!fixture||keys.has(r.key)||!fixture.ergebnis||!(fixture.status==='fehlt'||fixture.editable)||fixture.revision!==r.revision||r.confirmed!==true||!Array.isArray(r.players)||r.players.length<3||r.players.length>([fixture.heim,fixture.gast].every(x=>x.toLowerCase().startsWith('ttf laudenbach'))?12:6)||new Set(r.players).size!==r.players.length||r.players.some(n=>!status.spieler.some(p=>p.name===n&&p.eligible)))throw Error('Spielbericht nicht eindeutig oder nicht bestätigt: '+(fixture?fixture.heim+' – '+fixture.gast+' · '+fixture.datum:r.key));
    keys.add(r.key);
   }
   // The existing rank workflow validates the source and computes the delta. Do not mix it with an unrelated atomic publication.
   if(drafts.length!==1)throw Error('Ranglistenimport einzeln veröffentlichen (separater Prüfworkflow).');
   if(old){const previous=JSON.parse(JSON.parse(old.text).payload);if(previous.reports.some(r=>status.begegnungen.find(f=>f.key===r.key)?.status==='fehlt'))throw Error('Vorheriger Ranglistenimport noch nicht bestätigt.');}
   items.push({module:d.module,objectKey:d.object_key,operation:old?'update':'create',content:{schemaVersion:1,saison:c.saison,reports:c.reports.map(r=>({key:r.key,players:r.players,confirmed:true,revision:r.revision}))},baseRevision:old?.sha??null,currentRevision:old?.sha??null,priorImportCompleted:true});
   continue;
  }
  if(d.operation!=='delete'){
   if(!d.content||typeof d.content!=='object'||!Object.keys(d.content).length)throw Error('Inhalt fehlt: '+d.object_key);
   if(d.module==='link-management'){const s=d.content.sources;if(!Array.isArray(s)||!s.length||s.some(r=>!['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].includes(r.team)||['schedule','table','report'].some(k=>typeof r[k]!=='string'||r[k]&&!/^https:\/\/[^\s]+$/.test(r[k])))||new Set(s.map(r=>r.team)).size!==s.length)throw Error('Ungültige Quellenlinks.');}else validateEditorial(d);
  }
  items.push({module:d.module,objectKey:d.object_key,operation:d.operation,content:d.content,baseRevision:d.base_revision,currentRevision:old?.sha??null,body:old?decodeContent(path,old.text).body:''});
 }
 const plan=[...makeDryRunPlan(items),...derived,...(sport.length?await planSport(github,head,sport.sort((a,b)=>Number(a.module==='schedules')-Number(b.module==='schedules'))):[])];if(new Set(plan.map(p=>p.path)).size!==plan.length)throw Error('Überlappende Veröffentlichungsdateien.');return plan;
}
