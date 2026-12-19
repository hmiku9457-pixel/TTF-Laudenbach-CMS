import React,{useState,type ReactNode} from 'react';
export type WorkspaceItem={id:string;label:string;detail?:string;tag?:string;tagStyle?:string;extraTag?:string;extraTagStyle?:string;search?:string};
export function WorkspaceList({label,items,selected,onSelect,disabled=false,extra}:{label:string;items:WorkspaceItem[];selected:string;onSelect:(id:string)=>void;disabled?:boolean;extra?:ReactNode}){
 const [query,setQuery]=useState('');
 const filtered=items.filter(i=>[i.label,i.detail,i.tag,i.extraTag,i.search].filter(Boolean).join(' ').toLocaleLowerCase('de').includes(query.toLocaleLowerCase('de').trim()));
 return <div className="workspace-list"><div className="workspace-list-head"><strong>{label}</strong><span className="muted">{items.length}</span></div><input aria-label={label+' durchsuchen'} placeholder="Suchen …" value={query} onChange={e=>setQuery(e.target.value)}/>{extra}<div className="workspace-items" aria-label={label}>
 {filtered.map(i=><button type="button" className={'workspace-item '+(i.id===selected?'selected':'')} aria-pressed={i.id===selected} disabled={disabled} key={i.id} onClick={()=>onSelect(i.id)}><span><strong>{i.label}</strong>{i.detail&&<small>{i.detail}</small>}</span>{(i.tag||i.extraTag)&&<span className="workspace-tags">{i.tag&&<span className={'tag '+(i.tagStyle||'')}>{i.tag}</span>}{i.extraTag&&<span className={'tag '+(i.extraTagStyle||'')}>{i.extraTag}</span>}</span>}</button>)}
 {!filtered.length&&<p className="muted">Keine Einträge.</p>}
 </div></div>;
}
export function Workspace({list,children}:{list:ReactNode;children:ReactNode}){return <div className="workspace">{list}<div className="workspace-detail">{children}</div></div>;}
