import React,{useEffect,useRef,useState} from 'react';
import {createWorker,type Worker} from 'tesseract.js';
const allowed=new Set(['image/png','image/jpeg','image/webp']);
export function OcrInput({onText}:{onText:(text:string)=>void}){
 const [files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const running=useRef(false),worker=useRef<Worker|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;worker.current?.terminate().catch(()=>{});};},[]);
 function add(input:File[]){if(running.current)return;const valid=input.filter(f=>allowed.has(f.type)&&f.size<=15*1024*1024);setFiles(old=>[...old,...valid].slice(0,12));setStatus(valid.length!==input.length?'Nur PNG/JPEG/WebP bis 15 MB, maximal 12 Bilder.':'');}
 useEffect(()=>{const paste=(e:ClipboardEvent)=>{const imgs=Array.from(e.clipboardData?.files||[]).filter(f=>allowed.has(f.type));if(imgs.length&&!running.current){e.preventDefault();add(imgs);}};document.addEventListener('paste',paste);return()=>document.removeEventListener('paste',paste);},[]);
 async function recognize(){
 if(!files.length||running.current)return;running.current=true;setBusy(true);setStatus('OCR wird geladen …');
 const base=new URL(import.meta.env.BASE_URL,document.baseURI);
 try{
 const w=await createWorker('deu+eng',1,{workerPath:new URL('ocr/worker.min.js',base).href,corePath:new URL('ocr/core/',base).href,workerBlobURL:false,logger:m=>{if(mounted.current)setStatus(m.status+' · '+Math.round((m.progress||0)*100)+' %');}});
 worker.current=w;if(!mounted.current){await w.terminate();return;}
 const texts=[];for(const f of files){if(!mounted.current)return;setStatus('Erkenne '+f.name);const res=await w.recognize(f);texts.push(res.data.text);}
 if(mounted.current){onText(texts.join('\n\n'));setStatus('Texterkennung abgeschlossen. Inhalt fachlich prüfen.');}
 }catch(e){if(mounted.current)setStatus('OCR fehlgeschlagen: '+(e instanceof Error?e.message:String(e)));}
 finally{await worker.current?.terminate().catch(()=>{});worker.current=null;running.current=false;if(mounted.current)setBusy(false);}
 }
 return <div className="panel"><h2>Screenshots</h2><p>Bilder bleiben im Browser. OCR-Code wird lokal ausgeliefert; beim ersten Start werden Sprachmodelle geladen. Erkannte Werte vor der Übernahme sorgfältig prüfen.</p><div className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(Array.from(e.dataTransfer.files));}}><b>Bilder ablegen oder per Strg+V einfügen</b><label className="field">Dateien wählen<input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} onChange={e=>{add(Array.from(e.target.files||[]));e.target.value='';}}/></label></div>{files.map((f,i)=><div className="toolbar" key={i}><span>{f.name} · {(f.size/1024).toFixed(0)} KB</span><button disabled={busy} onClick={()=>setFiles(old=>old.filter((_,j)=>i!==j))}>Entfernen</button></div>)}<div className="toolbar"><button disabled={busy||!files.length} onClick={recognize}>Texterkennung starten</button><button disabled={busy||!files.length} onClick={()=>setFiles([])}>Alles entfernen</button></div><p role="status">{status}</p></div>;
}
