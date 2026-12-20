import {createHash} from 'node:crypto';
import {MEDIA_LIMIT,stagedReferences,detectMime,extension,isPublicMediaPath,containsMediaReference} from './media.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const MAX_PUBLICATION_BYTES=30*1024*1024;
export const MAX_PUBLICATION_MEDIA=30;
export const mediaPermission=(rights,actor,owner)=>rights.has('media.read')&&rights.has('media.publish')&&rights.has(owner===actor?'media.publish_self':'media.publish_others');
export const canDeleteMedia=(rights,actor,owner)=>rights.has('media.delete')&&mediaPermission(rights,actor,owner);
export function mediaDestination(row,module){
 const ext=extension(row.mime_type);
 if(!uuid.test(row.id)||!ext)throw Error('Ungültiger privater Upload.');
 if(!['galleries','news','pages','teams'].includes(module))throw Error('Dieses Modul unterstützt keine neuen Mediendateien.');
 if(module==='galleries'&&!row.mime_type.startsWith('image/'))throw Error('Galerien benötigen Bilddateien.');
 if(['pages','teams'].includes(module)&&row.mime_type==='image/gif')throw Error('GIF ist für diesen Webseitenbereich nicht zulässig.');
 if(module==='teams'&&row.mime_type==='application/pdf')throw Error('Mannschaftsfotos benötigen Bilddateien.');
 const slug=String(row.filename||'datei').replace(/\.[^.]*$/,'').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).toLowerCase()||'datei';
 const dir=ext==='pdf'?'pages/dokumente/cms':module==='galleries'?'assets/images/gallery/cms':'assets/images/site/cms';
 return dir+'/'+row.id+'-'+slug+'.'+ext;
}
export const isManagedMediaPath=path=>/^(?:assets\/images\/(?:gallery|site)\/cms\/[0-9a-f-]{36}-[a-z0-9_-]+\.(?:jpg|png|gif|webp)|pages\/dokumente\/cms\/[0-9a-f-]{36}-[a-z0-9_-]+\.pdf)$/.test(path)&&isPublicMediaPath(path);
export function gitBlobSha(bytes){return createHash('sha1').update('blob '+bytes.byteLength+'\0').update(bytes).digest('hex');}
function substitute(value,paths){
 if(typeof value==='string')return value.replace(/cms-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-z-])/gi,(_,id)=>{const path=paths.get(id.toLowerCase());if(!path)throw Error('Unbekannte Medienreferenz.');return '/'+path;});
 if(Array.isArray(value))return value.map(v=>substitute(v,paths));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,substitute(v,paths)]));
 return value;
}
// Caller supplies a trusted, owner-checked row loader and immutable Storage download.
// A request-local cache prevents repeated downloads during single and batch checks.
export function createMediaResolver({github,head,load,download,actor,rights,requirePublish=false}){
 const rows=new Map(),bytes=new Map();let total=0;
 let catalog;
 const getRow=id=>{if(!rows.has(id))rows.set(id,Promise.resolve(load(id)));return rows.get(id);};
 async function getBytes(row){
  if(!bytes.has(row.id)){
   if(bytes.size>=MAX_PUBLICATION_MEDIA||total+Number(row.size_bytes)>MAX_PUBLICATION_BYTES)throw Error('Medienpaket zu groß (maximal 30 Dateien / 30 MiB). Bitte in mehreren Veröffentlichungen übertragen.');
   total+=Number(row.size_bytes);
   bytes.set(row.id,(async()=>{const data=await download(row);if(!(data instanceof Uint8Array)||data.byteLength!==Number(row.size_bytes)||detectMime(data)!==row.mime_type)throw Error('Private Mediendatei fehlt oder Dateityp/Größe stimmt nicht.');return data;})());
  }
  return bytes.get(row.id);
 }
 return async function resolve(draft){
  const refs=stagedReferences(draft.content);
  if(refs.invalid)throw Error('Ungültige private Medienreferenz oder temporärer Storage-Link.');
  if(!refs.ids.length)return {draft,files:[]};
  if(!rights.has('media.read')||requirePublish&&!mediaPermission(rights,actor,draft.owner_id))throw Error('Keine Medien-Freigabeberechtigung für diesen Entwurf.');
  const paths=new Map(),files=[];
  for(const id of refs.ids){
   const row=await getRow(id);
   const ext=extension(row?.mime_type),size=Number(row?.size_bytes);
   if(!row||row.id!==id||row.owner_id!==draft.owner_id||row.status!=='staged'||!ext||row.storage_path!==row.owner_id+'/'+id+'.'+ext||!Number.isSafeInteger(size)||size<=0||size>MEDIA_LIMIT)throw Error('Private Mediendatei fehlt oder gehört nicht dem Entwurfsautor.');
   const path=mediaDestination(row,draft.module),data=await getBytes(row);
   catalog??=github.listMedia(head);const existing=(await catalog).find(m=>m.ref==='/'+path);
   const sha=gitBlobSha(data);
   if(existing&&existing.blob_sha!==sha)throw Error('Medien-Dateipfad bereits mit abweichender Revision belegt: '+path);
   if(!existing)files.push({path,content:data,binary:true,operation:'create',baseRevision:null,blobSha:sha});
   paths.set(id,path);
  }
  const content=substitute(draft.content,paths);
  if(stagedReferences(content).has)throw Error('Nicht auflösbare private Medienreferenz.');
  return {draft:{...draft,content},files};
 };
}
export async function planMediaDeletion(github,head,mark,drafts){
 const ref=mark.public_ref;
 if(!ref?.startsWith('/')||!isPublicMediaPath(ref.slice(1)))throw Error('Ungültiger Medienpfad.');
 const current=(await github.listMedia(head)).find(m=>m.ref===ref);
 if(!current||current.blob_sha!==mark.source_blob_sha)throw Error('Datei fehlt oder wurde seit der Vormerkung geändert. Bitte neu vormerken.');
 if(drafts.some(d=>d.operation!=='delete'&&containsMediaReference(d.content,ref)))throw Error('Datei wird noch in mindestens einem gespeicherten Entwurf verwendet.');
 const usage=await github.mediaUsage(ref,head);
 if(!usage.complete)throw Error('Verwendungsprüfung unvollständig. Keine Löschfreigabe.');
 if(usage.locations.length)throw Error('Datei wird noch auf der Webseite verwendet: '+usage.locations.slice(0,8).join(', ')+'. Zuerst diese Inhalte ändern und veröffentlichen.');
 return [{path:ref.slice(1),content:null,operation:'delete',baseRevision:mark.source_blob_sha,mediaDeletion:true}];
}
