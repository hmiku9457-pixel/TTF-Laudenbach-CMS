import React,{createContext,useContext,useLayoutEffect,useRef,useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ReactMarkdown,{defaultUrlTransform} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {MediaPickerDialog,mediaUrl,useMedia,Thumb,type MediaItem} from './ProductionMedia';
import {components,type Field} from '../schemas/schema';

export const EditorialContext=createContext({visual:false,locked:false});
const escapeText=(s:string)=>s.replace(/\\/g,'\\\\').replace(/([*_`\[\]<>])/g,'\\$1');
const destination=(s:string)=>'<'+s.replace(/[<>\n\r]/g,'')+'>';
function inline(n:Node):string{
 if(n.nodeType===Node.TEXT_NODE)return escapeText(n.textContent||'').replace(/\u00a0/g,' ');
 if(!(n instanceof HTMLElement))return '';
 const v=Array.from(n.childNodes).map(inline).join(''),tag=n.tagName;
 if(tag==='BR')return '  \n';
 if(tag==='STRONG'||tag==='B'||n.style.fontWeight==='bold'||Number(n.style.fontWeight)>=600)return v.trim()?(v.match(/^\s*/)?.[0]||'')+'**'+v.trim()+'**'+(v.match(/\s*$/)?.[0]||''):v;
 if(tag==='EM'||tag==='I'||n.style.fontStyle==='italic')return v.trim()?(v.match(/^\s*/)?.[0]||'')+'*'+v.trim()+'*'+(v.match(/\s*$/)?.[0]||''):v;
 if(tag==='DEL'||tag==='S')return '~~'+v+'~~';
 if(tag==='CODE')return '`'+(n.textContent||'').replace(/`/g,'\\`')+'`';
 if(tag==='A'){const href=n.getAttribute('href')||'';return defaultUrlTransform(href)?'['+v+']('+destination(href)+')':v;}
 if(tag==='IMG'||n.dataset.mediaRef)return '!['+escapeText(n.getAttribute('alt')||n.dataset.alt||'')+']('+destination(n.dataset.mediaRef||'')+')';
 return v;
}
function block(n:Node):string{
 if(!(n instanceof HTMLElement))return inline(n);
 const tag=n.tagName,v=Array.from(n.childNodes).map(inline).join('').trim();
 if(/^H[1-6]$/.test(tag))return '#'.repeat(Number(tag[1]))+' '+v+'\n\n';
 if(tag==='UL'||tag==='OL')return Array.from(n.children).map((li,i)=>{
  const inner=Array.from(li.childNodes).filter(x=>!(x instanceof HTMLElement&&['UL','OL'].includes(x.tagName))).map(inline).join('').trim();
  const nested=Array.from(li.children).filter(x=>['OL','UL'].includes(x.tagName)).map(x=>block(x).trimEnd().split('\n').map(l=>'  '+l).join('\n')).join('\n');
  return (tag==='UL'?'- ':String(i+1)+'. ')+inner+(nested?'\n'+nested:'');
 }).join('\n')+'\n\n';
 if(tag==='TABLE'){
  const rows=Array.from(n.querySelectorAll('tr')).map(r=>Array.from(r.querySelectorAll('th,td')).map(c=>inline(c).trim().replace(/\|/g,'\\|').replace(/\n/g,' ')));
  if(!rows.length)return '';const width=Math.max(...rows.map(r=>r.length));
  const row=(r:string[])=>'| '+Array.from({length:width},(_,i)=>r[i]||'').join(' | ')+' |';
  return [row(rows[0]),row(Array(width).fill('---')),...rows.slice(1).map(row)].join('\n')+'\n\n';
 }
 if(tag==='BLOCKQUOTE')return Array.from(n.childNodes).map(block).join('').trim().split('\n').map(s=>'> '+s).join('\n')+'\n\n';
 if(tag==='PRE')return '\n```\n'+(n.textContent||'').trimEnd()+'\n```\n\n';
 if(tag==='HR')return '\n---\n\n';
 if(tag==='DIV'&&Array.from(n.children).some(c=>['DIV','P','UL','OL','TABLE','H1','H2','H3','H4','H5','H6'].includes(c.tagName)))return Array.from(n.childNodes).map(block).join('');
 if(tag==='P'||tag==='DIV')return v+'\n\n';
 return inline(n);
}
export function serializeEditor(el:HTMLElement){return Array.from(el.childNodes).map(block).join('').trim();}
export function MarkdownView({value,editable=false,mediaItems}:{value:string;editable?:boolean;mediaItems?:MediaItem[]}){
 const catalog=useMedia();const items=mediaItems||catalog.items;return <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={(url,key)=>key==='src'?url:defaultUrlTransform(url)} components={{
 img:({src,alt})=>{const url=mediaUrl(src||'',items);return url?<img src={url} alt={alt||''} data-media-ref={src} referrerPolicy="no-referrer"/>:<span data-media-ref={src} data-alt={alt||''} contentEditable={false}>[Bild: {alt||src||'ohne Beschreibung'}]</span>;},
 a:({href,children})=><a href={href} target={editable?undefined:'_blank'} rel="noopener noreferrer">{children}</a>
 }}>{value||''}</ReactMarkdown>;
}
export function VisualText({value,onChange,maxLength,allowMedia}:{value:string;onChange:(s:string)=>void;maxLength?:number;allowMedia:boolean}){
 const {locked}=useContext(EditorialContext),media=useMedia(),ref=useRef<HTMLDivElement>(null),last=useRef<string|null>(null),selection=useRef<Range|null>(null),replaceImage=useRef<HTMLElement|null>(null),[raw,setRaw]=useState(false),[picker,setPicker]=useState(false),[error,setError]=useState('');
 const html=renderToStaticMarkup(<MarkdownView value={value||''} editable mediaItems={media.items}/>);
 // React does not own the children while the user is editing; keep the caret in place.
 useLayoutEffect(()=>{
  if(!raw&&ref.current){
   if(last.current!==value){ref.current.innerHTML=html;last.current=value;}
   // Resolve private previews as the media catalog arrives or signed URLs renew,
   // without replacing the document or losing the user's caret.
   for(const node of Array.from(ref.current.querySelectorAll<HTMLElement>('[data-media-ref]'))){
    const path=node.dataset.mediaRef||'',url=mediaUrl(path,media.items);
    if(node instanceof HTMLImageElement&&url&&node.getAttribute('src')!==url)node.src=url;
    else if(node.tagName==='SPAN'&&url&&!node.querySelector('img')){
     const img=document.createElement('img');img.src=url;img.alt=node.dataset.alt||'';img.dataset.mediaRef=path;img.referrerPolicy='no-referrer';node.replaceChildren(img);
    }
   }
  }
 },[value,raw,html,media.items]);
 function changed(){if(locked||!ref.current)return;const next=serializeEditor(ref.current);if(maxLength&&next.length>maxLength){setError('Maximal '+maxLength+' Zeichen.');last.current=null;ref.current.innerHTML=html;return;}setError('');last.current=next;onChange(next);}
 function cmd(command:string,arg?:string){if(locked||!ref.current)return;ref.current.focus();if(selection.current&&ref.current.contains(selection.current.commonAncestorContainer)){const sel=window.getSelection();sel?.removeAllRanges();sel?.addRange(selection.current);selection.current=null;}document.execCommand(command,false,arg);changed();}
 function addImage(path:string){if(!ref.current)return;const target=replaceImage.current;replaceImage.current=null;if(target&&ref.current.contains(target)){const alt=target.getAttribute('alt')||target.dataset.alt||target.querySelector('img')?.alt||'';const span=document.createElement('span');span.dataset.mediaRef=path;span.dataset.alt=alt;span.contentEditable='false';const url=mediaUrl(path,media.items);if(url){const img=document.createElement('img');img.src=url;img.alt=alt;img.dataset.mediaRef=path;img.referrerPolicy='no-referrer';span.appendChild(img);}else span.textContent='[Bild: '+(alt||path)+']';target.replaceWith(span);changed();return;}const alt=window.prompt('Bildbeschreibung (Alt-Text)','');if(alt===null)return;const el=document.createElement('span');el.dataset.mediaRef=path;el.dataset.alt=alt;el.contentEditable='false';const url=mediaUrl(path,media.items);if(url){const img=document.createElement('img');img.src=url;img.alt=alt;img.dataset.mediaRef=path;el.appendChild(img);}else el.textContent='[Bild: '+(alt||path)+']';cmd('insertHTML',el.outerHTML+' ');}
 const tool=(label:string,action:()=>void)=><button type="button" disabled={locked} onMouseDown={e=>e.preventDefault()} onClick={action}>{label}</button>;
 return <div className="visual-text"><div className="toolbar visual-toolbar">
 {!raw&&<>{tool('Fett',()=>cmd('bold'))}{tool('Kursiv',()=>cmd('italic'))}{tool('Überschrift',()=>cmd('formatBlock','h2'))}{tool('Absatz',()=>cmd('formatBlock','p'))}{tool('Liste',()=>cmd('insertUnorderedList'))}{tool('Nummeriert',()=>cmd('insertOrderedList'))}{tool('Link',()=>{const url=window.prompt('Link-Adresse','https://');if(url&&/^https?:\/\/[^\s]+$/i.test(url))cmd('createLink',url);})}{tool('Tabelle',()=>cmd('insertHTML','<table><thead><tr><th>Spalte 1</th><th>Spalte 2</th></tr></thead><tbody><tr><td>Text</td><td>Text</td></tr></tbody></table><p><br></p>'))}{allowMedia&&media.canRead&&tool('Bild',()=>{const sel=window.getSelection();if(sel?.rangeCount&&ref.current?.contains(sel.getRangeAt(0).commonAncestorContainer))selection.current=sel.getRangeAt(0).cloneRange();setPicker(true);})}</>}
 <button type="button" disabled={locked} onClick={()=>{last.current=null;setRaw(v=>!v);}}>{raw?'Visuell bearbeiten':'Markdown-Quelltext'}</button></div>
 {raw?<textarea rows={7} value={value||''} maxLength={maxLength} disabled={locked} onChange={e=>onChange(e.target.value)}/>:<div className="visual-surface markdown-preview" ref={ref} role="textbox" aria-label="Visueller Texteditor" aria-multiline="true" aria-readonly={locked} contentEditable={!locked} suppressContentEditableWarning onInput={changed} onClick={e=>{const target=e.target as HTMLElement;if(target.closest('a'))e.preventDefault();if(!locked&&allowMedia&&media.canRead&&target.closest('[data-media-ref]')){const node=target.closest<HTMLElement>('[data-media-ref]')!;replaceImage.current=node.parentElement?.dataset.mediaRef?node.parentElement:node;setPicker(true);e.preventDefault();}}} onPaste={e=>{e.preventDefault();cmd('insertText',e.clipboardData.getData('text/plain'));}} onDrop={e=>e.preventDefault()}/>}
 {error&&<small role="alert">{error}</small>}
 {picker&&!locked&&<MediaPickerDialog onClose={()=>{setPicker(false);replaceImage.current=null;}} onSelect={r=>addImage(r[0])}/>}</div>;
}
function PreviewFields({fields,data}:{fields:Field[];data:any}){
 return <>{fields.filter(f=>!f.hidden).map(f=>{
  const v=data?.[f.name];if(v==null||v===''||Array.isArray(v)&&!v.length)return null;
  if(f.type==='block')return <div className="preview-blocks" key={f.name}>{(Array.isArray(v)?v:[]).map((b:any,i:number)=>{
   const type=b[f.blockKey||'type'];if(type==='divider')return <hr key={i}/>;if(type==='spacer')return <div key={i} style={{height:24}}/>;
   const fs=components[f.blocks?.find(x=>x.name===type)?.component||'']?.fields||[];
   if(String(type).startsWith('fixed_'))return <p className="muted" key={i}>{components[f.blocks?.find(x=>x.name===type)?.component||'']?.label||type} · Fester Webseitenbereich</p>;
   return <div key={i} className={['two_columns','three_columns'].includes(type)?'preview-columns':''}><PreviewFields fields={fs} data={b}/></div>;
  })}</div>;
  if(f.type==='object')return <div key={f.name}>{(f.list&&Array.isArray(v)?v:[v]).map((obj:any,i:number)=><div key={i}><PreviewFields fields={f.fields||[]} data={obj}/></div>)}</div>;
  if(f.type==='rich-text')return <div className="markdown-preview" key={f.name}><MarkdownView value={String(v)}/></div>;
  if(f.type==='image')return <div key={f.name}>{(Array.isArray(v)?v:[v]).map((ref:string,i:number)=><Thumb key={i} refPath={ref} large/>)}</div>;
  if(f.type==='boolean'||f.type==='select'||['image_alt','alt','width','nav_label','publish_at','published','auto_menu','url','path'].includes(f.name))return null;
  if(f.name==='title')return <h2 key={f.name}>{String(v)}</h2>;
  return <p key={f.name}>{Array.isArray(v)?v.join(' · '):String(v)}</p>;
 })}</>;
}
export function DocumentPreview({fields,data}:{fields:Field[];data:any}){return <aside className="panel document-preview"><h2>Live-Vorschau</h2><p className="muted">Inhaltsvorschau · nicht das exakte Webseitenlayout</p><PreviewFields fields={fields} data={data}/></aside>;}
