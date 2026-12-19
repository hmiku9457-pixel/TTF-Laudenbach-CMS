import React,{useEffect,useState} from 'react';
import {editorial,moduleFor,defaults,validate,type Collection} from '../schemas/schema';
import {Fields} from '../components/FieldEditor';
import {api} from '../services/auth';
import {Administration} from './Administration';
import {PasswordChange} from '../components/PasswordChange';
type Draft={id:string;owner_id:string;module:string;object_key:string;content:any;base_revision:string|null;version:number;operation:'create'|'update'|'delete'};
type Source={exists:boolean;baseRevision:string|null;content:any;body:string};
type Me={profile:{id:string;display_name:string;active:boolean;must_change_password:boolean};permissions:string[]};
function ProductionEditor({collection,me,drafts,refresh}:{collection:Collection;me:Me;drafts:Draft[];refresh:()=>Promise<void>}){
 const module=moduleFor(collection),isCollection=collection.type==='collection',fields=collection.fields||[];
 const [records,setRecords]=useState<string[]>([]),[collectionLoading,setCollectionLoading]=useState(isCollection),[collectionError,setCollectionError]=useState('');
 const [record,setRecord]=useState(isCollection?'':'single'),[newRecord,setNewRecord]=useState(''),[source,setSource]=useState<Source|null>(null),[data,setData]=useState<any>({});
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false);
 const key=collection.name+':'+record;
 const draft=drafts.find(d=>d.owner_id===me.profile.id&&d.module===module&&d.object_key===key);
 const has=(a:string)=>me.permissions.includes(module+'.'+a);
 const operation=source?.exists?'update':'create';
 const conflict=Boolean(draft&&source&&draft.base_revision!==source.baseRevision);
 const canEdit=Boolean(source&&!conflict&&has(operation)&&draft?.operation!=='delete');
 const canDiscard=Boolean(draft&&has(draft.operation));
 const baseline=source?(draft?.content??(source.exists?source.content:defaults(fields))):{};
 const dirty=Boolean(source&&editing&&JSON.stringify(data)!==JSON.stringify(baseline));
 const locked=busy||!editing||!canEdit;
 const errors=source?validate(fields,data):[];

 useEffect(()=>{
   if(!isCollection)return;
   let alive=true;setCollectionLoading(true);setCollectionError('');
   api('collection?module='+encodeURIComponent(module)+'&key='+encodeURIComponent(collection.name))
    .then(r=>{if(!alive)return;if(!Array.isArray(r.items)||!r.items.every((item:unknown)=>typeof item==='string'))throw Error('Ungültige Inhaltsliste');setRecords(r.items);setRecord(current=>current||r.items[0]||'');})
    .catch(e=>{if(alive)setCollectionError(e.message);}).finally(()=>{if(alive)setCollectionLoading(false);});
   return()=>{alive=false;};
 },[collection.name]);

 useEffect(()=>{
   let alive=true;setSource(null);setEditing(false);setError('');setMessage('');
   if(record)api('content?module='+encodeURIComponent(module)+'&key='+encodeURIComponent(key)).then((r:Source)=>{
     if(!alive)return;setSource(r);setData(draft?.content??(r.exists?r.content:defaults(fields)));
   }).catch(e=>{if(alive)setError(e.message);});
   return()=>{alive=false;};
 },[key]);

 const choose=(r:string)=>{
   if(r===record)return;
   if(dirty&&!window.confirm('Ungespeicherte Eingaben verwerfen?'))return;
   setEditing(false);setSource(null);setRecord(r);
 };
 const cancelEditing=()=>{
   if(dirty&&!window.confirm('Ungespeicherte Eingaben verwerfen?'))return;
   setData(baseline);setEditing(false);setError('');setMessage('');
 };
 async function save(op:'create'|'update'|'delete'){
   if(!source||busy||conflict||!has(op)||(op!=='delete'&&(!editing||!canEdit||!dirty)))return;
   setBusy(true);setError('');
   try{
     await api('drafts',{module,objectKey:key,operation:op,content:op==='delete'?{}:data,baseRevision:source.baseRevision,expectedVersion:draft?.version||0});
     await refresh();setEditing(false);setMessage(op==='delete'?'Löschentwurf gespeichert. Keine Live-Änderung.':'Entwurf privat in Supabase gespeichert.');
   }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function discardDraft(){
   if(!draft||!source||busy||!canDiscard||!window.confirm('Entwurf und ungespeicherte Änderungen verwerfen?'))return;
   setBusy(true);setError('');
   try{await api('discard-draft',{id:draft.id,expectedVersion:draft.version});await refresh();setData(source.exists?source.content:defaults(fields));setEditing(false);setMessage('Entwurf verworfen.');}
   catch(e){setError(String(e));}finally{setBusy(false);}
 }

 return <section>
   <h1>{collection.label}</h1><p>{collection.path}</p>
   {isCollection&&<div className="panel toolbar">
     <select aria-label="Eintrag" value={record} disabled={busy||collectionLoading} onChange={e=>choose(e.target.value)}>
       <option value="">{collectionLoading?'Einträge werden geladen …':'Eintrag wählen'}</option>
       {Array.from(new Set([...records,...drafts.filter(d=>d.module===module&&d.object_key.startsWith(collection.name+':')).map(d=>d.object_key.split(':')[1]),...(record?[record]:[])])).sort().map(r=><option key={r}>{r}</option>)}
     </select>
     {has('create')&&<><input aria-label="Neuer Slug" value={newRecord} onChange={e=>setNewRecord(e.target.value)} placeholder="neuer-dateiname"/><button disabled={busy||!/^[a-z0-9][a-z0-9_-]{0,119}$/.test(newRecord)||records.includes(newRecord)} onClick={()=>{choose(newRecord);setNewRecord('');}}>+ Neuer Eintrag</button></>}
   </div>}
   {isCollection&&(collectionError?<p role="alert" className="notice">{collectionError}</p>:<p role="status">{collectionLoading?'GitHub-Einträge werden geladen …':records.length===0?'Keine bestehenden Einträge in GitHub vorhanden.':records.length+' '+(records.length===1?'Eintrag':'Einträge')+' aus GitHub geladen.'}</p>)}
   {error&&<p role="alert" className="notice">{error}</p>}
   {conflict&&<p className="notice">GitHub-Daten wurden seit der Entwurfserstellung geändert. Kein Speichern/Publizieren ohne erneute Konfliktprüfung. Entwurf kann verworfen werden.</p>}
   {source?<><p>Basis: {source.baseRevision||'Neues Objekt'} {draft?' · Entwurf v'+draft.version:''}</p>
     {draft?.operation==='delete'&&<p className="notice">Löschentwurf gespeichert.</p>}
     <div className="toolbar">
       <strong>{editing&&canEdit?'Entwurfsmodus':'Lesemodus'}</strong>
       {editing&&canEdit?<span>Änderungen werden nur als privater Entwurf gespeichert.</span>:<span>{canEdit?'Inhalt ist schreibgeschützt, bis du einen Entwurf bearbeitest.':'Dieser Inhalt kann derzeit nicht bearbeitet werden.'}</span>}
       {!editing&&canEdit&&<button disabled={busy} onClick={()=>{setEditing(true);setError('');setMessage('');}}>{source.exists||draft?'Entwurf bearbeiten':'Entwurf erstellen'}</button>}
       {editing&&<button disabled={busy} onClick={cancelEditing}>Bearbeitung abbrechen</button>}
     </div>
     <fieldset className="panel content-fields" disabled={locked}>
       <legend>Inhalte{locked?' (schreibgeschützt)':''}</legend>
       <Fields mode="production" fields={fields} value={data} onChange={value=>{if(!locked)setData(value);}}/>
     </fieldset>
     {source.body&&<details className="panel"><summary>Bestehender Legacy-Markdown-Body (unverändert)</summary><pre>{source.body}</pre></details>}
     {errors.length>0&&editing&&<details className="panel"><summary>{errors.length} Validierungshinweise (Entwürfe dürfen unvollständig sein)</summary><ul>{errors.map((e,i)=><li key={i}>{e}</li>)}</ul></details>}
     <div className="toolbar panel">
       <button disabled={locked||!dirty} onClick={()=>save(operation)}>Entwurf speichern</button>
       {isCollection&&source.exists&&has('delete')&&<button disabled={busy||conflict||draft?.operation==='delete'} onClick={()=>{if(window.confirm('Löschung nur als privaten Entwurf vormerken?'))save('delete');}}>Löschung vormerken</button>}
       {draft&&canDiscard&&<button disabled={busy} onClick={discardDraft}>Entwurf verwerfen</button>}
       <button disabled title="GitHub-Publikation wird erst nach Integrationstests freigegeben">Veröffentlichen (noch deaktiviert)</button>
     </div>
     <p role="status">{message}</p>
   </>:record&&!error?<p>Inhalte werden geladen …</p>:null}
 </section>;
}
export function Production({me,onSignOut,onPasswordChanged}:{me:Me;onSignOut:()=>void;onPasswordChanged:()=>void}){
 const groups=[['news','News'],['galleries','Galerien'],['navigation','Navigation'],['pages','Webseitentexte'],['links','Links'],['teams','Mannschaften']];
 const allowed=groups.filter(([m])=>me.permissions.includes(m+'.read'));
 const canAdmin=me.permissions.includes('users.manage')&&me.permissions.includes('roles.manage');
 const [page,setPage]=useState('dashboard'),[collection,setCollection]=useState(''),[drafts,setDrafts]=useState<Draft[]>([]),[error,setError]=useState(''),[ready,setReady]=useState(false);
 const refresh=async()=>{try{const r=await api('drafts');setDrafts(r.drafts||[]);setReady(true);}catch(e){setError(String(e));throw e;}};
 useEffect(()=>{refresh().catch(()=>{});},[]);
 const selected=editorial.filter(c=>moduleFor(c)===page),c=selected.find(x=>x.name===collection)||selected[0];
 return <div className="shell"><aside><div className="brand">TTF Laudenbach <small>CMS · Entwicklungsumgebung</small></div><nav><button onClick={()=>setPage('dashboard')}>Übersicht</button>{allowed.map(([id,label])=><button key={id} onClick={()=>{setPage(id);setCollection('');}} className={page===id?'active':''}>{label}</button>)}<button onClick={()=>setPage('drafts')}>Entwürfe</button>{canAdmin&&<button className={page==='administration'?'active':''} onClick={()=>setPage('administration')}>Benutzer &amp; Rollen</button>}<button className={page==='password'?'active':''} onClick={()=>setPage('password')}>Mein Passwort</button><button onClick={onSignOut}>Abmelden</button></nav><div className="version">v0.3.0 · {import.meta.env.VITE_BUILD_SHA||'lokal'}</div></aside><main><div className="banner">Geschützte Entwicklungsumgebung · Produktive GitHub-Schreiboperationen deaktiviert</div>{error&&<p role="alert">{error}</p>}{page==='dashboard'?<><h1>Übersicht</h1><p>Angemeldet als {me.profile.display_name||'CMS-Benutzer'}.</p><div className="panel">{drafts.length} sichtbare Entwürfe. Veröffentlichung, Medienupload und Sportdaten folgen nach Backend-Integration.</div></>:page==='password'?<PasswordChange onDone={onPasswordChanged}/>:page==='administration'&&canAdmin?<Administration actorId={me.profile.id}/>:page==='drafts'?<><h1>Entwürfe</h1><div className="panel">{drafts.length?drafts.map(d=><p key={d.id}>{d.object_key} · v{d.version} · {d.operation}{d.owner_id!==me.profile.id?' · Fremder Entwurf (lesend)':''}</p>):'Keine Entwürfe'}</div></>:c&&allowed.some(([m])=>m===page)&&ready?<>{selected.length>1&&<div className="panel toolbar">{selected.map(x=><button key={x.name} onClick={()=>setCollection(x.name)}>{x.label}</button>)}</div>}<ProductionEditor key={c.name} collection={c} me={me} drafts={drafts} refresh={refresh}/></>:!ready?<p>Entwürfe werden geladen …</p>:null}</main></div>;
}
