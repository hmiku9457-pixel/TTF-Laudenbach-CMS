import {Loading} from './Loading';
import React,{useEffect,useRef,useState} from 'react';
import {createWorker,type Worker} from 'tesseract.js';
const allowed=new Set(['image/png','image/jpeg','image/webp']);
function ScreenshotPreview({file}:{file:File}){
 const [url,setUrl]=useState('');const modal=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const src=URL.createObjectURL(file);setUrl(src);return()=>URL.revokeObjectURL(src);},[file]);
 return url?<><button type="button" className="ocr-thumbnail" aria-label={'Screenshot '+file.name+' vergrößern'} onClick={()=>modal.current?.showModal()}><img src={url} alt={'Screenshot '+file.name}/></button><dialog ref={modal} className="ocr-fullscreen" aria-label={'Screenshot '+file.name}><button type="button" onClick={()=>modal.current?.close()}>Schließen</button><img src={url} alt={'Vergrößerter Screenshot '+file.name}/></dialog></>:null;
}
export function OcrInput({onText,onBusy}:{onText:(text:string)=>void;onBusy?:(busy:boolean)=>void}){
 const [files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const running=useRef(false),worker=useRef<Worker|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;worker.current?.terminate().catch(()=>{});};},[]);
 function add(input:File[]){if(running.current)return;const valid=input.filter(f=>allowed.has(f.type)&&f.size<=15*1024*1024);setFiles(old=>[...old,...valid].slice(0,12));setStatus(valid.length!==input.length?'Nur PNG/JPEG/WebP bis 15 MB, maximal 12 Bilder.':'');}
 useEffect(()=>{const paste=(e:ClipboardEvent)=>{const imgs=Array.from(e.clipboardData?.files||[]).filter(f=>allowed.has(f.type));if(imgs.length&&!running.current){e.preventDefault();add(imgs);}};document.addEventListener('paste',paste);return()=>document.removeEventListener('paste',paste);},[]);
 async function recognize(){
 if(!files.length||running.current)return;running.current=true;setBusy(true);onBusy?.(true);setStatus('OCR wird geladen …');
 const base=new URL(import.meta.env.BASE_URL,document.baseURI);
 try{
 let timeout:ReturnType<typeof setTimeout>|undefined;let abort:(e:unknown)=>void=()=>{};const failed=new Promise<never>((_,reject)=>{abort=reject;timeout=setTimeout(()=>reject(new Error('Zeitlimit der Texterkennung erreicht. Bitte weniger Bilder wählen.')),180000);});
 try{
 const start=createWorker('deu+eng',1,{workerPath:new URL('ocr/worker.min.js',base).href,corePath:new URL('ocr/core/',base).href,langPath:new URL('ocr/lang/',base).href,workerBlobURL:false,errorHandler:err=>abort(new Error(String(err))),logger:m=>{if(mounted.current)setStatus(m.status+' · '+Math.round((m.progress||0)*100)+' %');}});
 start.then(w=>{if(!running.current||!mounted.current)w.terminate().catch(()=>{});}).catch(()=>{});
 const w=await Promise.race([start,failed]);worker.current=w;if(!mounted.current){await w.terminate();return;}
 const texts=[];for(const f of files){if(!mounted.current)return;setStatus('Erkenne '+f.name);const res=await Promise.race([w.recognize(f),failed]);texts.push(res.data.text);}
 if(mounted.current){onText(texts.join('\n\n'));setStatus('Texterkennung abgeschlossen. Inhalt fachlich prüfen.');}
 }finally{clearTimeout(timeout);}
 }catch(e){if(mounted.current)setStatus('OCR fehlgeschlagen: '+(e instanceof Error?e.message:String(e)));}
 finally{await worker.current?.terminate().catch(()=>{});worker.current=null;running.current=false;if(mounted.current){setBusy(false);onBusy?.(false);}}
 }
 return <div className="panel"><h2>Screenshots</h2><p>Bilder bleiben im Browser. OCR-Code und Sprachmodelle werden mit dem CMS ausgeliefert. Erkannte Werte vor der Übernahme sorgfältig prüfen.</p><div className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(Array.from(e.dataTransfer.files));}}><b>Bilder ablegen oder per Strg+V einfügen</b><label className="field">Dateien wählen<input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} onChange={e=>{add(Array.from(e.target.files||[]));e.target.value='';}}/></label></div>{files.map((f,i)=><div className="toolbar ocr-file" key={f.name+f.lastModified+i}><ScreenshotPreview file={f}/><span>{f.name} · {(f.size/1024).toFixed(0)} KB</span><button disabled={busy} onClick={()=>setFiles(old=>old.filter((_,j)=>i!==j))}>Entfernen</button></div>)}<div className="toolbar"><button disabled={busy||!files.length} onClick={recognize}>Texterkennung starten</button><button disabled={busy||!files.length} onClick={()=>setFiles([])}>Alles entfernen</button></div>{busy?<Loading label={status||"Texterkennung läuft …"}/>:<p role="status">{status}</p>}</div>;
}
