import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {PublicationConfirm} from './PublicationConfirm';
import {api,uploadMediaFile} from '../services/auth';
import {MEDIA_LIMIT,isPublicMediaPath} from '../../supabase/functions/_shared/media.mjs';

export type MediaItem={ref:string;filename:string;mime_type:string;size_bytes:number;private:boolean;preview?:string|null;marked?:boolean;markedByMe?:boolean;markStale?:boolean;removalPending?:boolean;reviewOnly?:boolean;canReleaseDeletion?:boolean};
type Catalog={items:MediaItem[];loading:boolean;error:string;canRead:boolean;canUpload:boolean;canMark:boolean;canRemove:boolean;reload:()=>Promise<void>};
const MediaContext=createContext<Catalog>({items:[],loading:false,error:'',canRead:false,canUpload:false,canMark:false,canRemove:false,reload:async()=>{}});
export const useMedia=()=>useContext(MediaContext);
export function MediaProvider({permissions,active,children}:{permissions:string[];active:boolean;children:React.ReactNode}){
 const canRead=permissions.includes('media.read'),canUpload=canRead&&permissions.includes('media.create'),canMark=canRead&&permissions.includes('media.delete'),canRemove=canUpload||canMark;
 const [items,setItems]=useState<MediaItem[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const request=useRef(0);
 async function reload(){
  if(!canRead)return;const id=++request.current;setLoading(true);setError('');
  try{const r=await api('media');if(id===request.current){setItems(r.items||[]);setError(r.publicError||'');}}
  catch(e){if(id===request.current)setError(String(e));}finally{if(id===request.current)setLoading(false);}
 }
 useEffect(()=>{if(!active||!canRead)return;void reload();const timer=window.setInterval(()=>void reload(),12*60*1000);return()=>{window.clearInterval(timer);request.current++;};},[active,canRead]);
 return <MediaContext.Provider value={{items,loading,error,canRead,canUpload,canMark,canRemove,reload}}>{children}</MediaContext.Provider>;
}
// A reviewer's signed previews are scoped to this one opened draft, never to the media picker/catalog.
export function DraftMediaPreview({draftId,children}:{draftId?:string;children:React.ReactNode}){
 const catalog=useMedia(),[loaded,setLoaded]=useState<{id:string;items:MediaItem[]}|null>(null),[error,setError]=useState('');
 useEffect(()=>{setLoaded(null);setError('');if(!draftId||!catalog.canRead)return;let alive=true;const fetchItems=()=>api('media-draft-preview?draftId='+encodeURIComponent(draftId)).then(r=>{if(alive)setLoaded({id:draftId,items:r.items||[]});}).catch(e=>{if(alive)setError(e.message);});void fetchItems();const timer=window.setInterval(fetchItems,12*60*1000);return()=>{alive=false;window.clearInterval(timer);};},[draftId,catalog.canRead]);
 const items=loaded&&loaded.id===draftId?[...catalog.items,...loaded.items.filter(x=>!catalog.items.some(m=>m.ref===x.ref))]:catalog.items;
 return <MediaContext.Provider value={{...catalog,items}}>{draftId&&error&&<p role="alert" className="notice">{error}</p>}{children}</MediaContext.Provider>;
}
export function mediaUrl(ref:string,items:MediaItem[]=[]){
 if(typeof ref!=='string')return '';
 if(ref.startsWith('cms-media:'))return items.find(m=>m.ref===ref)?.preview||'';
 let clean=ref.replace(/^https:\/\/www\.ttf-laudenbach\.de\//,'').replace(/^\//,'');
 try{clean=decodeURIComponent(clean);}catch{return '';}
 if(!isPublicMediaPath(clean))return '';
 return 'https://www.ttf-laudenbach.de/'+clean.split('/').map(s=>encodeURIComponent(s)).join('/');
}
export function Thumb({refPath,alt='',large=false}:{refPath:string;alt?:string;large?:boolean}){
 const {items}=useMedia();const url=mediaUrl(refPath,items);
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[url]);
 return <div className={'media-thumb '+(large?'media-large':'')}>{url&&!failed&&!/\.pdf$/i.test(refPath)&&items.find(m=>m.ref===refPath)?.mime_type!=='application/pdf'?<img src={url} alt={alt} loading={large?'eager':'lazy'} onError={()=>setFailed(true)} referrerPolicy="no-referrer"/>:<span>{/\.pdf$/i.test(refPath)||items.find(m=>m.ref===refPath)?.mime_type==='application/pdf'?'PDF':refPath.startsWith('cms-media:')?'Private Datei':'Keine Vorschau'}</span>}</div>;
}
export const filename=(ref:string,items:MediaItem[]=[])=>items.find(m=>m.ref===ref)?.filename||ref.split('/').at(-1)||ref;
const size=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB';
async function optimise(file:File,original:boolean){
 if(!['image/jpeg','image/png','image/webp','image/gif','application/pdf'].includes(file.type))throw Error('Nicht unterstützter Dateityp');
 if(original||!['image/jpeg','image/png','image/webp'].includes(file.type))return file;
 if(file.size>35*1024*1024)throw Error('Ausgangsbild zu groß (maximal 35 MiB)');
 const img=await createImageBitmap(file);
 try{
  const scale=Math.min(1,2400/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Bildoptimierung nicht verfügbar');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const mime=file.type==='image/jpeg'?'image/jpeg':'image/webp';
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,.84));
  if(!blob)throw Error('Bildoptimierung fehlgeschlagen');
  if(scale===1&&blob.size>=file.size)return file;
  const ext=blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png';
  return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:blob.type});
 }finally{img.close();}
}
export function MediaUpload({onUploaded}:{onUploaded?:(refs:string[])=>void}){
 const catalog=useMedia(),[original,setOriginal]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[errors,setErrors]=useState<string[]>([]);
 const upload=async(files:File[])=>{if(busy||!files.length||!catalog.canUpload)return;setBusy(true);setErrors([]);const refs:string[]=[],fail:string[]=[];
  for(let i=0;i<files.length;i++){setStatus('Datei '+(i+1)+' von '+files.length+': '+files[i].name);try{const file=await optimise(files[i],original);if(file.size>MEDIA_LIMIT||!file.size)throw Error('Maximal 15 MiB pro Datei');const r=await uploadMediaFile(file);refs.push(r.ref);}catch(e){fail.push(files[i].name+': '+String(e));}}
  await catalog.reload();onUploaded?.(refs);setErrors(fail);setStatus(refs.length+' von '+files.length+' Dateien gespeichert');setBusy(false);
 };
 if(!catalog.canUpload)return null;
 return <div className="media-upload" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void upload(Array.from(e.dataTransfer.files));}}>
 <div><strong>Medien hochladen</strong><small>Mehrere Dateien auswählen oder hier ablegen · max. 15 MiB je Datei</small></div>
 <label className="media-check"><input type="checkbox" checked={original} disabled={busy} onChange={e=>setOriginal(e.target.checked)}/> Original unkomprimiert hochladen</label>
 <input aria-label="Medien hochladen" type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" multiple disabled={busy} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void upload(files);}}/>
 <small>{original?'Originaldateien bleiben unverändert.':'Standard: Fotos bis 2400 px, Qualität 84 %. GIF und PDF bleiben unverändert.'}</small>
 {status&&<p role="status">{status}</p>}{errors.length>0&&<ul role="alert">{errors.map((e,i)=><li key={i}>{e}</li>)}</ul>}</div>;
}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;d?.showModal();return()=>{d?.close();};},[]);
 return <dialog ref={ref} className="media-dialog" onCancel={e=>{e.preventDefault();onClose();}}><div className="media-dialog-bar"><h2>{title}</h2><button type="button" onClick={onClose}>Schließen</button></div>{children}</dialog>;
}
function CatalogGrid({items,selected,onSelect}:{items:MediaItem[];selected:string[];onSelect:(ref:string)=>void}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const filtered=items.filter(m=>m.filename.toLocaleLowerCase().includes(search.toLocaleLowerCase())&&(filter==='all'||filter==='private'&&m.private||filter==='published'&&!m.private||filter==='marked'&&Boolean(m.marked||m.removalPending)));
 return <><div className="toolbar"><input aria-label="Medien suchen" placeholder="Medien suchen" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Medienstatus" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Alle Medien</option><option value="private">Meine Uploads</option><option value="published">Veröffentlicht</option><option value="marked">Löschvormerkungen</option></select><span className="muted">{filtered.length} Dateien</span></div>
 <div className="media-grid">{filtered.map(m=><button type="button" className={'media-card '+(selected.includes(m.ref)?'selected':'')} key={m.ref} onClick={()=>onSelect(m.ref)} aria-pressed={selected.includes(m.ref)}><Thumb refPath={m.ref}/><div className="media-caption"><strong title={m.filename}>{m.filename}</strong><small>{size(m.size_bytes)} · {m.removalPending?'Entfernung offen':m.private?'Privat':'Live'}</small>{m.marked&&<span className="status-tag status-delete">Zur Löschung vorgemerkt</span>}</div>{selected.includes(m.ref)&&<span className="media-selected">✓</span>}</button>)}</div>{!filtered.length&&<p className="muted">Keine passenden Medien.</p>}</>;
}
export function MediaPickerDialog({multiple=false,pdf=false,scope,onClose,onSelect}:{multiple?:boolean;pdf?:boolean;scope?:string;onClose:()=>void;onSelect:(refs:string[])=>void}){
 const c=useMedia(),[selected,setSelected]=useState<string[]>([]);
 const items=c.items.filter(m=>{
  if(m.removalPending||m.reviewOnly)return false;
  if(pdf)return m.mime_type==='application/pdf';
  if(!m.mime_type.startsWith('image/'))return false;
  if(m.private)return true;
  if(scope==='gallery_images')return m.ref.startsWith('/assets/images/gallery/');
  if(scope==='site_images')return m.ref.startsWith('/assets/images/site/')&&m.mime_type!=='image/gif';
  return true;
 });
 return <Modal title={pdf?'Dokument auswählen':'Bilder auswählen'} onClose={onClose}>{(scope==='gallery_images'||scope==='site_images')&&<p className="muted">Vorhandene Dateien werden auf die zum Webseitenbereich passenden Pfade eingeschränkt. Neue private Uploads kannst du ebenfalls auswählen.</p>}<MediaUpload onUploaded={refs=>setSelected(prev=>multiple?[...new Set([...prev,...refs])]:refs.slice(-1))}/>{c.loading&&<p role="status">Medien werden geladen …</p>}{c.error&&<p role="alert">{c.error}</p>}<CatalogGrid items={items} selected={selected} onSelect={ref=>setSelected(s=>multiple?s.includes(ref)?s.filter(x=>x!==ref):[...s,ref]:[ref])}/>
 <div className="toolbar media-dialog-footer"><button type="button" className="primary" disabled={!selected.some(r=>items.some(m=>m.ref===r))} onClick={()=>{onSelect(selected.filter(r=>items.some(m=>m.ref===r)));onClose();}}>Auswahl übernehmen ({selected.filter(r=>items.some(m=>m.ref===r)).length})</button></div></Modal>;
}
export function MediaField({value,onChange,pdf=false,scope}:{value:string;onChange:(v:string)=>void;pdf?:boolean;scope?:string}){
 const c=useMedia(),[open,setOpen]=useState(false);
 return <div className="media-field">{value&&!pdf&&typeof value==='string'&&<Thumb refPath={value}/>}<div><input value={typeof value==='string'?value:''} onChange={e=>onChange(e.target.value)} placeholder="Medienpfad"/>{c.canRead&&<button type="button" onClick={()=>setOpen(true)}>Aus Mediathek wählen</button>}</div>{open&&<MediaPickerDialog pdf={pdf} scope={scope} onClose={()=>setOpen(false)} onSelect={r=>onChange(r[0]||'')}/>}</div>;
}
type Usage={ownDrafts:{module:string;key:string}[];otherDraftCount:number;draftScanComplete:boolean;locations:string[];publicScanComplete:boolean};
export function MediaActions({refPath,localReferences=false,onRemoved,hideMark=false,openModule,permissions=[],queueReview=false}:{refPath:string;localReferences?:boolean;onRemoved?:()=>void;hideMark?:boolean;openModule?:(module:string)=>void;permissions?:string[];queueReview?:boolean}){
 const c=useMedia(),item=c.items.find(i=>i.ref===refPath);
 const [usage,setUsage]=useState<Usage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[release,setRelease]=useState<any>(null),[confirmRelease,setConfirmRelease]=useState<any>(null);
 useEffect(()=>{setUsage(null);setError('');setMessage('');setRelease(null);setConfirmRelease(null);},[refPath]);
 if(!item||!c.canRead||item.reviewOnly)return null;
 const check=async()=>{setBusy(true);setError('');try{setUsage(await api('media-usage?ref='+encodeURIComponent(refPath)));}catch(e){setError(String(e));}finally{setBusy(false);}};
 const mark=async()=>{if(!c.canMark)return;setBusy(true);setError('');setRelease(null);try{await api('media-mark',{ref:refPath,mark:!item.markedByMe});await c.reload();setMessage(item.markedByMe?'Eigene Vormerkung aufgehoben.':'Löschvormerkung gespeichert. Unter Entwürfe → Vorgemerkte Medienlöschungen prüfen und veröffentlichen.');}catch(e){setError(String(e));}finally{setBusy(false);}};
 const remove=async()=>{if(!c.canRemove||localReferences)return;if(!window.confirm('Privaten Upload endgültig entfernen? Gespeicherte Entwürfe werden zuvor geprüft.'))return;setBusy(true);setError('');try{await api('media-remove',{ref:refPath});await c.reload();onRemoved?.();}catch(e){setError(String(e));await c.reload();}finally{setBusy(false);}};
 const previewDeletion=async()=>{if(!item.canReleaseDeletion||localReferences)return;setBusy(true);setError('');setMessage('');setRelease(null);try{const result=await api('media-delete-preview',{ref:refPath});setRelease(result);}catch(e){setError(String(e));}finally{setBusy(false);}};
 const mayPublishDeletion=Boolean(!busy&&release?.enabled&&release.ref===refPath&&!localReferences&&item.canReleaseDeletion);
 const publishDeletion=async()=>{const approved=confirmRelease;setConfirmRelease(null);if(!approved||approved!==release||!mayPublishDeletion){setError('Löschprüfung hat sich geändert. Bitte erneut prüfen.');return;}setBusy(true);setError('');try{const r=await api('media-delete-publish',{ref:refPath,head:approved.head,markOwner:approved.markOwner,blobSha:approved.blobSha,idempotencyKey:crypto.randomUUID()});setRelease(null);await c.reload();if(r.state==='committed'){setMessage('Lösch-Commit erstellt. Live-Deployment noch nicht bestätigt.');onRemoved?.();}else setMessage('Status: '+r.state+' – Verlauf prüfen.');}catch(e){setError(String(e));setRelease(null);}finally{setBusy(false);}};
 return <div className="media-actions-panel"><div className="toolbar">{queueReview&&item.canReleaseDeletion&&<span className={'tag draft-state '+(release?'ready':error?'invalid':busy?'checking':'editing')}>{release?'Geprüft – freigabebereit':error?'Prüfung fehlgeschlagen':busy?'Wird geprüft':'Zur Prüfung'}</span>}<button type="button" disabled={busy} onClick={check}>Verwendungen prüfen</button>{!item.private&&c.canMark&&!hideMark&&<button type="button" disabled={busy} onClick={mark}>{item.markedByMe?'Löschvormerkung aufheben':'Zur Löschung vormerken'}</button>}{!item.private&&item.canReleaseDeletion&&<button type="button" disabled={busy||localReferences} className="danger-outline" onClick={previewDeletion}>Löschung prüfen</button>}{item.private&&c.canRemove&&<button type="button" className="danger-outline" disabled={busy||localReferences} onClick={remove}>{item.removalPending?'Entfernung erneut versuchen':'Privaten Upload entfernen'}</button>}</div>
 {item.marked&&<p className="notice">Zur Löschung vorgemerkt{item.markStale?' · Datei wurde seit der Vormerkung geändert':''}. Eine endgültige Löschung erfordert eine erneute Verwendungsprüfung und eine gesonderte Freigabe.</p>}
 {release&&<div className="panel"><strong>Löschung geprüft</strong><p>Keine bekannten Verwendungen. Geprüfter Git-Stand: {release.head.slice(0,7)}</p><p>{release.ref}</p><button type="button" className="danger-outline" disabled={!mayPublishDeletion} onClick={()=>{if(mayPublishDeletion)setConfirmRelease(release);}}>Löschung veröffentlichen</button>{!release.enabled&&<p>Live-Veröffentlichung gesperrt.</p>}</div>}
 {confirmRelease&&<PublicationConfirm title="Medienlöschung bestätigen" description="Diese öffentliche Datei wird endgültig von der aktuellen Vereinswebseite entfernt. Der bisherige Git-Verlauf bleibt erhalten." confirmText="Löschung jetzt veröffentlichen" danger disabled={!mayPublishDeletion||confirmRelease!==release} onConfirm={publishDeletion} onCancel={()=>setConfirmRelease(null)}><strong>{item.filename}</strong><p className="publication-confirm-path">{refPath}</p></PublicationConfirm>}
 {!item.private&&localReferences&&item.marked&&<p className="muted">Zuerst die aktuelle Zuordnung entfernen und den Inhaltsentwurf veröffentlichen.</p>}
 {item.private&&localReferences&&<p className="muted">Dieses Foto ist im aktuellen Album-Dokument noch zugeordnet. Zuordnungen entfernen und Entwurf speichern, anschließend in der Mediathek entfernen.</p>}
 {item.removalPending&&<p className="notice">Storage-Entfernung noch offen. Das Bild ist nicht erneut auswählbar.</p>}
 {usage&&<div className="media-usage"><strong>Bekannte Verwendungen</strong>{usage.ownDrafts.map((d,i)=><div key={i}>Eigener Entwurf: {d.key}</div>)}{usage.otherDraftCount>0&&<div>{usage.otherDraftCount} fremde Entwürfe (geschützt)</div>}{usage.locations.map(s=>{const target=s==='content/site/albums.json'?'galleries':s.startsWith('content/news/')?'news':s==='content/site/teams.json'?'teams':s.startsWith('content/site/')||s.startsWith('content/custom-pages/')?'pages':null;return <div className="toolbar" key={s}><span>{s}</span>{target&&openModule&&permissions.includes(target+'.read')&&<button type="button" onClick={()=>openModule(target)}>{target==='galleries'?'Galerien':target==='news'?'News':target==='teams'?'Mannschaften':'Webseitentexte'} öffnen</button>}</div>;})}{!usage.ownDrafts.length&&!usage.otherDraftCount&&!usage.locations.length&&<p>Keine bekannten Verwendungen gefunden.</p>}{(!usage.publicScanComplete||!usage.draftScanComplete)&&<p className="notice">Prüfung nicht vollständig. Keine Löschfreigabe.</p>}{!item.private&&<small>Relative Dateinamen werden konservativ berücksichtigt. Die endgültige Prüfung findet vor der Veröffentlichung statt.</small>}</div>}
 {busy&&<p role="status">Prüfung läuft …</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}</div>;
}
export function MediaDeletionQueue({permissions,onPublished,openModule}:{permissions:string[];onPublished:()=>void;openModule:(module:string)=>void}){
 const c=useMedia(),[message,setMessage]=useState('');
 if(!c.canRead)return null;
 const marked=c.items.filter(item=>!item.private&&item.marked);
 return <section className="panel media-deletion-queue" aria-label="Vorgemerkte Medienlöschungen"><div className="toolbar"><h2>Vorgemerkte Medienlöschungen ({marked.length})</h2><button className="push-right" type="button" disabled={c.loading} onClick={()=>void c.reload()}>Medien aktualisieren</button></div>
 <p className="muted">Löschung prüfen, dann veröffentlichen. Wird ein Bild noch verwendet, muss zuerst die jeweilige Inhaltsänderung veröffentlicht werden.</p>
 {c.loading&&<p role="status">Löschvormerkungen werden geladen …</p>}{c.error&&<p role="alert">{c.error}</p>}{message&&<p role="status">{message}</p>}
 {!marked.length&&!c.loading&&!c.error&&<p>Keine vorgemerkten Medienlöschungen.</p>}
 {marked.map(item=><article className="deletion-queue-row" key={item.ref}><div className="deletion-queue-thumb"><Thumb refPath={item.ref} alt={item.filename}/></div><div className="deletion-queue-content"><strong>{item.filename}</strong><small className="deletion-queue-path">{item.ref}</small><div className="toolbar"><span className="tag">{item.markedByMe?'Eigene Vormerkung':'Fremde Vormerkung'}</span>{!item.canReleaseDeletion&&<span className={'tag '+(item.markStale?'draft-state conflict':'draft-state editing')}>{item.markStale?'Datei geändert – neu vormerken':'Freigaberecht erforderlich'}</span>}{item.ref.startsWith('/assets/images/gallery/')&&permissions.includes('galleries.read')&&<button type="button" onClick={()=>openModule('galleries')}>Galerien öffnen</button>}{item.ref.startsWith('/assets/images/news/')&&permissions.includes('news.read')&&<button type="button" onClick={()=>openModule('news')}>News öffnen</button>}</div><MediaActions refPath={item.ref} queueReview permissions={permissions} openModule={openModule} onRemoved={()=>{setMessage(item.filename+': Lösch-Commit erstellt. Bestätigung im Veröffentlichungsverlauf prüfen.');onPublished();}}/></div></article>)}
 </section>;
}
export function ProductionMedia(){
 const c=useMedia(),[selected,setSelected]=useState('');
 const item=c.items.find(i=>i.ref===selected);
 return <section><div className="page-head"><h1>Mediathek</h1><button type="button" onClick={()=>void c.reload()} disabled={c.loading}>Aktualisieren</button></div><p className="notice">Neue Uploads bleiben privat, bis ein Entwurf, der sie verwendet, veröffentlicht wird. Öffentliche Dateien können nach gesonderter Prüfung zur Löschung freigegeben werden.</p><MediaUpload/>{c.loading&&<p role="status">Medien werden geladen …</p>}{c.error&&<p role="alert">{c.error}</p>}<CatalogGrid items={c.items} selected={[]} onSelect={setSelected}/>{item&&<Modal title={item.filename} onClose={()=>setSelected('')}><Thumb refPath={item.ref} large/><p>{size(item.size_bytes)} · {item.private?'Privater Upload':'Veröffentlicht'}</p>{item.mime_type==='application/pdf'&&mediaUrl(item.ref,c.items)&&<a href={mediaUrl(item.ref,c.items)} target="_blank" rel="noopener noreferrer">PDF öffnen</a>}<p>Medienreferenz: <code>{item.ref}</code></p><MediaActions refPath={item.ref} onRemoved={()=>setSelected('')}/></Modal>}</section>;
}
