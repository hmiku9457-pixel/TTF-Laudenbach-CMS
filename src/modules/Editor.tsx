import React,{useState} from 'react';
import {Fields} from '../components/FieldEditor';
import {defaults,validate,type Collection} from '../schemas/schema';
export function Editor({collection,state,onSave,onPublish,onDiscard}:{collection:Collection;state:any;onSave:(key:string,v:any,version:number)=>void;onPublish:(key:string,version:number)=>void;onDiscard:(key:string)=>void}){
 const c=collection,fields=c.fields||[];
 const [record,setRecord]=useState(c.type==='collection'?'beispiel':'single');
 const key=c.name+':'+record;
 const sample=(recordName:string)=>({...defaults(fields),...(c.name==='news'&&recordName==='beispiel'?{title:'Beispiel-News',publish_at:'2026-12-05T12:00',summary:'Synthetischer Demo-Artikel',image:'/demo/bild.jpg',image_alt:'Beispielbild',sections:[{type:'text',alignment:'left',body:'Dies ist ein **Demo-Artikel**.'}]}:{})});
 const initial=()=>state.drafts[key]?.content??state.published[key]??sample(record);
 const [data,setData]=useState<any>(initial);
 const [message,setMessage]=useState('');
 const [newName,setNewName]=useState('');
 const version=state.drafts[key]?.version||0;
 const dirty=JSON.stringify(data)!==JSON.stringify(initial());
 const errors=validate(fields,data);
 const records=Array.from(new Set(['beispiel',...Object.keys({...state.drafts,...state.published}).filter(k=>k.startsWith(c.name+':')).map(k=>k.slice(c.name.length+1))]));
 const select=(name:string)=>{if(dirty&&!window.confirm('Ungespeicherte Eingaben verwerfen?'))return;setRecord(name);const k=c.name+':'+name;setData(state.drafts[k]?.content??state.published[k]??sample(name));setMessage('');};
 return <section><header className="page-head"><div><h1>{c.label}</h1><p>{c.path} · Demo-Editor</p></div><span className="status">{dirty?'Ungespeichert':version?'Entwurf gespeichert':state.published[key]?'Demo veröffentlicht':'Beispieldaten'}</span></header>
 {c.type==='collection'&&<div className="panel toolbar"><select aria-label="Eintrag" value={record} onChange={e=>select(e.target.value)}>{Array.from(new Set([...records,record])).map(r=><option key={r}>{r}</option>)}</select><input aria-label="Neuer Eintrag" placeholder="Neuer Dateiname" value={newName} onChange={e=>setNewName(e.target.value)}/><button disabled={!/^[a-zA-Z0-9_-]+$/.test(newName)||records.includes(newName)} onClick={()=>{select(newName);setNewName('');}}>+ Neu</button></div>}
 <div className="panel"><Fields fields={fields} value={data} onChange={setData}/></div>
 {errors.length>0&&<div className="panel notice"><b>Validierung</b><ul>{errors.map((e,i)=><li key={i}>{e}</li>)}</ul></div>}
 <details className="panel"><summary>Strukturvorschau (JSON, kein Webseiten-Rendering)</summary><pre>{JSON.stringify(data,null,2)}</pre></details>
 <div className="panel toolbar"><button className="draft-save" onClick={()=>{onSave(key,data,version);setMessage('Lokal als Demo-Entwurf gespeichert.');}}>Entwurf speichern</button><button disabled={!version||dirty||errors.length>0} onClick={()=>{onPublish(key,version);setMessage('Nur Demo-Veröffentlichung – kein GitHub-Schreibzugriff.');}}>Demo veröffentlichen</button><button disabled={!version} onClick={()=>{if(window.confirm('Demo-Entwurf verwerfen?')){onDiscard(key);setData(state.published[key]??sample(record));setMessage('Entwurf verworfen.');}}}>Entwurf verwerfen</button></div><p role="status">{message}</p></section>;
}
