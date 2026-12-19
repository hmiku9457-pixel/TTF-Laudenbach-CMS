import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {api,uploadMediaFile} from '../services/auth';
import {MEDIA_LIMIT,isPublicMediaPath} from '../../supabase/functions/_shared/media.mjs';

export type MediaItem={ref:string;filename:string;mime_type:string;size_bytes:number;private:boolean;preview?:string|null};
type Catalog={items:MediaItem[];loading:boolean;error:string;canRead:boolean;canUpload:boolean;reload:()=>Promise<void>};
const MediaContext=createContext<Catalog>({items:[],loading:false,error:'',canRead:false,canUpload:false,reload:async()=>{}});
export const useMedia=()=>useContext(MediaContext);
export function MediaProvider({permissions,active,children}:{permissions:string[];active:boolean;children:React.ReactNode}){
 const canRead=permissions.includes('media.read'),canUpload=canRead&&permissions.includes('media.create');
 const [items,setItems]=useState<MediaItem[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const request=useRef(0);
 async function reload(){
  if(!canRead)return;const id=++request.current;setLoading(true);setError('');
  try{const r=await api('media');if(id===request.current){setItems(r.items||[]);setError(r.publicError||'');}}
  catch(e){if(id===request.current)setError(String(e));}finally{if(id===request.current)setLoading(false);}
 }
 useEffect(()=>{if(!active||!canRead)return;void reload();const timer=window.setInterval(()=>void reload(),12*60*1000);return()=>{window.clearInterval(timer);request.current++;};},[active,canRead]);
 return <MediaContext.Provider value={{items,loading,error,canRead,canUpload,reload}}>{children}</MediaContext.Provider>;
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
 const filtered=items.filter(m=>m.filename.toLocaleLowerCase().includes(search.toLocaleLowerCase())&&(filter==='all'||filter==='private'&&m.private||filter==='published'&&!m.private));
 return <><div className="toolbar"><input aria-label="Medien suchen" placeholder="Medien suchen" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Medienstatus" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Alle Medien</option><option value="private">Meine Uploads</option><option value="published">Veröffentlicht</option></select><span className="muted">{filtered.length} Dateien</span></div>
 <div className="media-grid">{filtered.map(m=><button type="button" className={'media-card '+(selected.includes(m.ref)?'selected':'')} key={m.ref} onClick={()=>onSelect(m.ref)} aria-pressed={selected.includes(m.ref)}><Thumb refPath={m.ref}/><div className="media-caption"><strong title={m.filename}>{m.filename}</strong><small>{size(m.size_bytes)} · {m.private?'Privat':'Live'}</small></div>{selected.includes(m.ref)&&<span className="media-selected">✓</span>}</button>)}</div>{!filtered.length&&<p className="muted">Keine passenden Medien.</p>}</>;
}
export function MediaPickerDialog({multiple=false,pdf=false,scope,onClose,onSelect}:{multiple?:boolean;pdf?:boolean;scope?:string;onClose:()=>void;onSelect:(refs:string[])=>void}){
 const c=useMedia(),[selected,setSelected]=useState<string[]>([]);
 const items=c.items.filter(m=>{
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
export function ProductionMedia(){
 const c=useMedia(),[selected,setSelected]=useState('');
 const item=c.items.find(i=>i.ref===selected);
 return <section><div className="page-head"><h1>Mediathek</h1><button type="button" onClick={()=>void c.reload()} disabled={c.loading}>Aktualisieren</button></div><p className="notice">Neue Uploads bleiben privat. Veröffentlichung neuer Dateien folgt mit Paket D.4.</p><MediaUpload/>{c.loading&&<p role="status">Medien werden geladen …</p>}{c.error&&<p role="alert">{c.error}</p>}<CatalogGrid items={c.items} selected={[]} onSelect={setSelected}/>{item&&<Modal title={item.filename} onClose={()=>setSelected('')}><Thumb refPath={item.ref} large/><p>{size(item.size_bytes)} · {item.private?'Privater Upload':'Veröffentlicht'}</p>{item.mime_type==='application/pdf'&&mediaUrl(item.ref,c.items)&&<a href={mediaUrl(item.ref,c.items)} target="_blank" rel="noopener noreferrer">PDF öffnen</a>}<p>Medienreferenz: <code>{item.ref}</code></p></Modal>}</section>;
}
