import {validateGalleryManifest} from './gallery.mjs';
import {stagedReferences} from './media.mjs';
import {MAX_PUBLICATION_BYTES,MAX_PUBLICATION_MEDIA} from './media-publication.mjs';
import {readRepoRanking,rankingReportIssues} from './ranking-data.mjs';
import {validateEditorial} from './editorial-validation.mjs';
import {planSport} from './sport-data.mjs';
import {rosterExports} from './roster.mjs';
import {resolveTarget,decodeContent,makeDryRunPlan,encodeContent} from './content-contract.mjs';
export const selectionAllowed=(d,uid,rights)=>rights.has(d.module+'.read')&&rights.has(d.module+'.publish')&&(d.owner_id===uid?rights.has(d.module+'.publish_self'):rights.has(d.module+'.publish_others'));
export async function readLiveRanking(head,strict=true){
 const base='https://www.ttf-laudenbach.de/';
 const get=async path=>{const r=await fetch(base+path,{signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('Live-Stand nicht verfügbar.');return r.json();};
 const [marker,data]=await Promise.all([get('cms-stand.json'),get('assets/data/ranglistenImportStatus.json')]);
 if(marker.mode!=='production'||(strict&&marker.commit!==head)||data.schemaVersion!==1)throw Error('Vereinswebseite und GitHub sind nicht auf demselben Stand.');return data;
}
export async function planDrafts(github,head,drafts,resolveMedia){
 const items=[],derived=[],sport=[],media=new Map();
 for(const initial of drafts){
  let d=initial;
  if(d.operation!=='delete'&&stagedReferences(d.content).has){
   if(!resolveMedia)throw Error(d.object_key+': Private Medien benötigen eine Medienprüfung.');
   const result=await resolveMedia(d);d=result.draft;
   for(const f of result.files){const old=media.get(f.path);if(old&&old.blobSha!==f.blobSha)throw Error('Medienkonflikt: '+f.path);media.set(f.path,f);}
  }
  if(d.module==='galleries'&&d.operation!=='delete')validateGalleryManifest(d.content);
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
   const status=await readRepoRanking(github,head),c=d.content;
   const issues=rankingReportIssues(status,head,d);if(issues.length)throw Error(issues.join(' · '));
   // The existing rank workflow validates the source and computes the delta. Do not mix it with an unrelated atomic publication.
   if(drafts.length!==1)throw Error('Ranglistenimport einzeln veröffentlichen (separater Prüfworkflow).');
   if(old){const previous=JSON.parse(JSON.parse(old.text).payload);if(previous.reports.some(r=>status.begegnungen.find(f=>f.key===r.key)?.status==='fehlt'))throw Error('Vorheriger Ranglistenimport noch nicht bestätigt.');}
   items.push({module:d.module,objectKey:d.object_key,operation:old?'update':'create',content:{schemaVersion:1,saison:c.saison,reports:c.reports.map(r=>({key:r.key,players:r.players,confirmed:true,revision:r.revision}))},baseRevision:old?.sha??null,currentRevision:old?.sha??null,priorImportCompleted:true});
   continue;
  }
  if(d.operation!=='delete'){
   if(!d.content||typeof d.content!=='object'||!Object.keys(d.content).length)throw Error('Inhalt fehlt: '+d.object_key);
   if(d.module==='link-management'){const s=d.content.sources;if(!Array.isArray(s)||!s.length||s.some(r=>!['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'].includes(r.team)||['schedule','table'].some(k=>typeof r[k]!=='string'||r[k]&&!/^https:\/\/[^\s]+$/.test(r[k])))||s.some(r=>r.report!==undefined&&(typeof r.report!=='string'||r.report&&!/^https:\/\/[^\s]+$/.test(r.report)))||new Set(s.map(r=>r.team)).size!==s.length)throw Error('Ungültige Quellenlinks.');}else validateEditorial(d);
  }
  items.push({module:d.module,objectKey:d.object_key,operation:d.operation,content:d.content,baseRevision:d.base_revision,currentRevision:old?.sha??null,body:old?decodeContent(path,old.text).body:''});
 }
 if(media.size>MAX_PUBLICATION_MEDIA||[...media.values()].reduce((sum,f)=>sum+f.content.byteLength,0)>MAX_PUBLICATION_BYTES)throw Error('Medienpaket zu groß (maximal 30 Dateien / 30 MiB).');
 const plan=[...makeDryRunPlan(items),...derived,...media.values(),...(sport.length?await planSport(github,head,sport.sort((a,b)=>Number(a.module==='schedules')-Number(b.module==='schedules'))):[])];if(new Set(plan.map(p=>p.path)).size!==plan.length)throw Error('Überlappende Veröffentlichungsdateien.');return plan;
}
