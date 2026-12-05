import React from 'react';
import {MediaPicker} from '../modules/Media';
import {MarkdownEditor} from './MarkdownEditor';
import {components,defaultValue,defaults,type Field} from '../schemas/schema';
type Props={field:Field;value:any;onChange:(v:any)=>void;single?:boolean;mode?:'demo'|'production'};
export function Fields({fields,value,onChange,mode='demo'}:{fields:Field[];value:any;onChange:(v:any)=>void;mode?:'demo'|'production'}){
 return <>{fields.filter(f=>!f.hidden).map(f=><FieldEditor key={f.name} field={f} mode={mode} value={value?.[f.name]} onChange={v=>onChange({...value,[f.name]:v})}/>)}</>;
}
export function FieldEditor({field:f,value,onChange,single=false,mode='demo'}:Props){
 const name=f.label||f.name;
 const list=(!single&&Boolean(f.list))||f.type==='block';
 if(list){const arr=Array.isArray(value)?value:[];const change=(i:number,v:any)=>onChange(arr.map((a,j)=>i===j?v:a));const move=(i:number,d:number)=>{const a=[...arr];[a[i],a[i+d]]=[a[i+d],a[i]];onChange(a);};
 return <fieldset><legend>{name}{f.required?' *':''}</legend>{f.description&&<small>{f.description}</small>}{arr.map((v,i)=><div className="list-item" key={i}><div className="toolbar"><b>{i+1}. {f.type==='block'?v?.[f.blockKey||'type']:name}</b><button type="button" disabled={!i} onClick={()=>move(i,-1)}>↑</button><button type="button" disabled={i===arr.length-1} onClick={()=>move(i,1)}>↓</button><button type="button" onClick={()=>onChange(arr.filter((_,j)=>i!==j))}>Entfernen</button></div>{f.type==='block'?<Fields mode={mode} fields={components[f.blocks?.find(b=>b.name===v?.[f.blockKey||'type'])?.component||'']?.fields||[]} value={v} onChange={x=>change(i,x)}/>:<FieldEditor single mode={mode} field={f} value={v} onChange={x=>change(i,x)}/>}</div>)}
 {f.type==='block'?<div className="toolbar">{f.blocks?.map(b=><button type="button" key={b.name} onClick={()=>onChange([...arr,{...defaults(components[b.component]?.fields||[]),[f.blockKey||'type']:b.name}])}>+ {components[b.component]?.label||b.name}</button>)}</div>:<button type="button" onClick={()=>onChange([...arr,defaultValue(f,true)])}>+ Eintrag</button>}</fieldset>;}
 if(f.type==='object')return <fieldset><legend>{name}</legend><Fields mode={mode} fields={f.fields||[]} value={value||{}} onChange={onChange}/></fieldset>;
 if(f.type==='rich-text')return <div className="field"><span>{name}{f.required?' *':''}</span>{f.description&&<small>{f.description}</small>}<MarkdownEditor value={value??''} onChange={onChange} maxLength={f.options?.maxlength}/></div>;
 if(['image','file'].includes(f.type))return <div className="field"><span>{name}{f.required?' *':''}</span>{f.description&&<small>{f.description}</small>}{mode==='demo'?<MediaPicker pdf={f.type==='file'} value={value??''} onChange={onChange}/>:<input value={value??''} onChange={e=>onChange(e.target.value)} placeholder="Bestehender Medienpfad (Upload folgt)"/>}</div>;
 const common={value:value??'',onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>onChange(e.target.value)};
 return <label className="field"><span>{name}{f.required?' *':''}</span>{f.description&&<small>{f.description}</small>}
 {f.type==='boolean'?<input type="checkbox" checked={Boolean(value)} onChange={e=>onChange(e.target.checked)}/>:f.type==='select'?<select {...common}><option value="">Bitte auswählen</option>{f.options?.values?.map(v=>{const key=typeof v==='string'?v:v.name;return <option value={key} key={key}>{typeof v==='string'?v:v.label}</option>;})}</select>:f.type==='text'?<textarea {...common} rows={3} maxLength={f.options?.maxlength}/>:f.type==='number'?<input type="number" value={value??''} onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))}/>:<input {...common} type={f.type==='date'?(f.options?.time?'datetime-local':'date'):'text'} maxLength={f.options?.maxlength} placeholder={['image','file'].includes(f.type)?'Dateipfad (Upload folgt)':''}/>}</label>;
}
