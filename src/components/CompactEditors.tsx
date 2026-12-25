import React,{useState} from 'react';
import {defaultValue,type Field} from '../schemas/schema';
import {Fields} from './FieldEditor';
import {Workspace,WorkspaceList} from './Workspace';

function labelFor(field:Field,item:any){
 const v=field.fields?.find(f=>f.name==='target')?.options?.values?.find(v=>typeof v!=='string'&&v.name===item?.target);
 return item?.label||item?.name||(typeof v==='object'?v.label:item?.target)||'Neuer Eintrag';
}
function ListEditor({field,items,onChange,locked}:{field:Field;items:any[];onChange:(items:any[])=>void;locked:boolean}){
 const [index,setIndex]=useState(0);
 const i=Math.min(index,items.length-1),entry=items[i];
 const change=(x:any)=>onChange(items.map((item,k)=>k===i?x:item));
 const move=(d:number)=>{const copy=[...items];[copy[i],copy[i+d]]=[copy[i+d],copy[i]];onChange(copy);setIndex(i+d);};
 const children=field.fields?.find(f=>f.name==='children');
 return <Workspace list={<WorkspaceList label={field.label||field.name} items={items.map((item,k)=>({id:String(k),label:labelFor(field,item),detail:item?.url||undefined,tag:item?.children?.length?String(item.children.length)+' Unterpunkte':undefined}))} selected={String(i)} onSelect={v=>setIndex(Number(v))} extra={<button type="button" disabled={locked} onClick={()=>{onChange([...items,defaultValue(field,true)]);setIndex(items.length);}}>+ Eintrag</button>}/>}>
 {entry?<><div className="toolbar editor-subhead"><strong>{labelFor(field,entry)}</strong><div className="push-right toolbar"><button type="button" aria-label="Nach oben" disabled={locked||i===0} onClick={()=>move(-1)}>↑</button><button type="button" aria-label="Nach unten" disabled={locked||i===items.length-1} onClick={()=>move(1)}>↓</button><button type="button" className="danger" disabled={locked} onClick={()=>{if(window.confirm('Diesen Eintrag entfernen?')){onChange(items.filter((_,k)=>k!==i));setIndex(Math.max(0,i-1));}}}>Entfernen</button></div></div><fieldset disabled={locked} className="content-fields compact-fields"><Fields mode="production" fields={(field.fields||[]).filter(f=>f.name!=='children')} value={entry} onChange={change}/></fieldset>
 {children&&<div className="nested-editor"><ListEditor key={i} field={children} items={Array.isArray(entry.children)?entry.children:[]} onChange={v=>change({...entry,children:v})} locked={locked}/></div>}</>:<p className="muted">Noch kein Eintrag vorhanden.</p>}
 </Workspace>;
}
export function CompactEditor({fields,data,onChange,locked,navigation=false}:{fields:Field[];data:any;onChange:(v:any)=>void;locked:boolean;navigation?:boolean}){
 const [tab,setTab]=useState(fields[0]?.name||'');
 const f=fields.find(f=>f.name===tab)||fields[0];
 const menu=fields.find(f=>f.name==='menu'),footer=fields.find(f=>f.name==='footer');
 const [previewOpen,setPreviewOpen]=useState<number|null>(null);
 return <div className="compact-editor">
 {navigation&&menu&&footer&&<div className="navigation-preview"><div className="toolbar"><strong>Live-Vorschau</strong><small>Lokaler Entwurfsstand · keine Live-Änderung</small></div><div className="preview-brand">
  <img width="40" height="40" alt="TTF Laudenbach" src="https://www.ttf-laudenbach.de/assets/images/TTF-Laudenbach_Logo.png"/>
  <strong>Tischtennisfreunde Laudenbach e.V.</strong>
 </div>
 <details className="preview-toggle"><summary>☰ Navigation</summary></details>
 <div className="preview-menu">{(data.menu||[]).map((item:any,i:number)=><div className="preview-menu-item" key={i}><button type="button" aria-expanded={item.children?.length?previewOpen===i:undefined} onClick={()=>setPreviewOpen(previewOpen===i?null:i)}>{labelFor(menu,item)}{item.children?.length?' ▾':''}</button>{previewOpen===i&&!!item.children?.length&&<div className="preview-submenu">{item.children.map((c:any,j:number)=><span key={j}>{labelFor(menu.fields!.find(f=>f.name==='children')!,c)}</span>)}</div>}</div>)}</div><div className="preview-footer"><span>© {data.copyright||''}</span>{(data.footer||[]).map((item:any,i:number)=><span key={i}>{labelFor(footer,item)}</span>)}{data.show_sponsors&&<span>Sponsoren</span>}</div></div>}
 <div className="compact-tabs" role="group" aria-label="Bereiche">{fields.map(f=><button type="button" key={f.name} aria-pressed={f.name===tab} className={f.name===tab?'chosen':''} onClick={()=>setTab(f.name)}>{f.label||f.name}{f.list?' ('+(data[f.name]?.length||0)+')':''}</button>)}</div>
 {f&&(f.list?<ListEditor key={f.name} field={f} items={Array.isArray(data[f.name])?data[f.name]:[]} onChange={v=>{if(!locked)onChange({...data,[f.name]:v});}} locked={locked}/>:<fieldset disabled={locked} className="content-fields compact-fields"><Fields mode="production" fields={[f]} value={data} onChange={onChange}/></fieldset>)}
 </div>;
}
