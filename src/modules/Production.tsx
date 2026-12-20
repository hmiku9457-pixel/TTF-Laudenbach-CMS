import {version as appVersion} from '../../package.json';
import React,{useEffect,useState,useRef} from 'react';
import {editorial,moduleFor,defaults,validate,type Collection} from '../schemas/schema';
import {Fields} from '../components/FieldEditor';
import {MediaProvider,ProductionMedia,DraftMediaPreview} from '../components/ProductionMedia';
import {stagedReferences} from '../../supabase/functions/_shared/media.mjs';
import {GalleryEditor} from '../components/GalleryEditor';
import {EditorialCanvas} from '../components/EditorialCanvas';
import {api} from '../services/auth';
import {Administration} from './Administration';
import {PasswordChange} from '../components/PasswordChange';
import {Workspace,WorkspaceList} from '../components/Workspace';
import {CompactEditor} from '../components/CompactEditors';
import {ProductionSports,ProductionRanking,ProductionLinks,type ResultTarget} from './ProductionSports';
import {DraftReview,type ReviewDraft} from '../components/DraftReview';
import {DraftReadiness} from '../components/DraftReadiness';
import {EditorHeader} from '../components/EditorHeader';
import {AuditLog} from '../components/AuditLog';
import {Operations} from '../components/Operations';
import {Loading} from '../components/Loading';
import {UnsavedDialogProvider,useUnsavedPrompt,useEditorGuard,type GuardSink,type Change} from '../components/UnsavedDialog';
import {summarizeChanges} from '../components/change-summary.mjs';
import {TeamEditor} from '../components/TeamEditor';
import {rosterErrors} from '../../supabase/functions/_shared/roster.mjs';
type Draft=ReviewDraft;
type Source={exists:boolean;baseRevision:string|null;content:any;body:string;rosterSeed?:any};
type Me={profile:{id:string;display_name:string;active:boolean;must_change_password:boolean};permissions:string[]};
function canonical(value:any):string{return JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);}
function ProductionEditor({collection,me,drafts,refresh,initialRecord,openedDraft,onGuard,sectionNavigation}:{collection:Collection;me:Me;drafts:Draft[];refresh:()=>Promise<void>;initialRecord?:string;openedDraft?:string;onGuard:GuardSink;sectionNavigation?:React.ReactNode}){

 const module=moduleFor(collection),isCollection=collection.type==='collection',fields=collection.fields||[];
 const [records,setRecords]=useState<string[]>([]),[collectionLoading,setCollectionLoading]=useState(isCollection),[collectionError,setCollectionError]=useState('');
 const [record,setRecord]=useState(isCollection?(initialRecord||''):'single'),[newRecord,setNewRecord]=useState(''),[source,setSource]=useState<Source|null>(null),[data,setData]=useState<any>({});
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false);
 const [importBusy,setImportBusy]=useState(false),[importPending,setImportPending]=useState(''),[teamReset,setTeamReset]=useState(0);
 const prompt=useUnsavedPrompt();
 const key=collection.name+':'+record;
 const ownDraft=drafts.find(d=>d.owner_id===me.profile.id&&d.module===module&&d.object_key===key);
 const foreignDraft=openedDraft?drafts.find(d=>d.id===openedDraft&&d.owner_id!==me.profile.id&&d.module===module&&d.object_key===key):undefined;
 const draft=foreignDraft||ownDraft;
 const fromSource=(r:Source,d?:Draft)=>{
   const content=d?.content??(r.exists?r.content:defaults(fields));
   if(module==='teams'&&r.content.roster&&!content.roster){
     const roster={...r.content.roster,teams:r.content.roster.teams.map((t:any)=>content[t.id]?{...t,...content[t.id],captainId:content[t.id].captain===t.captain?t.captainId:null}:t)};
     return {...content,roster};
   }
   return content;
 };
 const has=(a:string)=>me.permissions.includes(module+'.'+a);
 const operation=source?.exists?'update':'create';
 const rosterConflict=Boolean(module==='teams'&&draft?.content?.roster&&source?.content?.roster&&canonical(draft.content.roster.sourceRevisions)!==canonical(source.content.roster.sourceRevisions));
 const conflict=Boolean(draft&&source&&(draft.base_revision!==source.baseRevision||rosterConflict));
 const canEdit=Boolean(source&&(module!=='teams'||source.content.roster)&&!foreignDraft&&!conflict&&has(operation)&&draft?.operation!=='delete');
 const canDiscard=Boolean(draft&&!foreignDraft&&has(draft.operation));
 const baseline=source?fromSource(source,draft):{};
 const dirty=Boolean(source&&editing&&canonical(data)!==canonical(baseline));
 const locked=busy||!editing||!canEdit;
 const errors=source?(module==='teams'&&data.roster?rosterErrors(data.roster):validate(fields,data)):[];
 const changes:Change[]=[...(dirty?summarizeChanges(baseline,data,moduleLabel(module)):[]),...(importPending?[{label:'Spielerimport',before:'—',after:importPending}]:[])];
 const working=busy||importBusy,hasChanges=dirty||Boolean(importPending);
 useEditorGuard(onGuard,hasChanges,working,changes);
 const resetImport=()=>{setImportPending('');setTeamReset(v=>v+1);};
 const ownItems=Array.from(new Set([...records,...drafts.filter(d=>d.owner_id===me.profile.id&&d.module===module&&d.object_key.startsWith(collection.name+':')).map(d=>d.object_key.split(':')[1]),...(record?[record]:[])])).sort();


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
     if(!alive)return;const normalized=module==='teams'&&r.rosterSeed&&!r.content.roster?{...r,content:{...r.content,roster:r.rosterSeed}}:r;setSource(normalized);setData(fromSource(normalized,draft));
   }).catch(e=>{if(alive)setError(e.message);});
   return()=>{alive=false;};
 },[key]);

 const choose=async(r:string)=>{
   if(r===record||working)return false;
   if(hasChanges&&!await prompt(changes))return false;
   resetImport();
   setEditing(false);setSource(null);setRecord(r);return true;
 };
 const cancelEditing=async()=>{
   if(working||hasChanges&&!await prompt(changes))return;
   resetImport();
   setData(baseline);setEditing(false);setError('');setMessage('');
 };
 async function save(op:'create'|'update'|'delete'){
   if(!source||working||importPending||foreignDraft||conflict||!has(op)||(module==='teams'&&errors.length>0)||(op!=='delete'&&(!editing||!canEdit||!dirty)))return;
   setBusy(true);setError('');
   try{
     await api('drafts',{module,objectKey:key,operation:op,content:op==='delete'?{}:data,baseRevision:source.baseRevision,expectedVersion:draft?.version||0});
     await refresh();setEditing(false);setMessage(op==='delete'?'Löschentwurf gespeichert. Keine Live-Änderung.':'Entwurf privat in Supabase gespeichert.');
   }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function discardDraft(){
   if(!draft||!source||working||!canDiscard)return;
   if(hasChanges?!await prompt(changes,{confirmText:'Entwurf verwerfen',description:'Ungespeicherte Änderungen und den bereits gespeicherten privaten Entwurf entfernen?'}):!window.confirm('Gespeicherten Entwurf verwerfen?'))return;
   resetImport();
   setBusy(true);setError('');
   try{await api('discard-draft',{id:draft.id,expectedVersion:draft.version});await refresh();setData(fromSource(source));setEditing(false);setMessage('Entwurf verworfen.');}
   catch(e){setError(String(e));}finally{setBusy(false);}
 }

 const header=<>
  <EditorHeader title={moduleLabel(module)} navigation={sectionNavigation} revision={source?.baseRevision} version={source?draft?.version:undefined} mode={source?(editing&&canEdit?'edit':'read'):undefined}
   meta={source&&isCollection&&record?<span className="tag editor-record" title={record}>{data.title||record}</span>:undefined}
   actions={source?<>
       {!editing&&canEdit&&<button disabled={busy} onClick={()=>{setEditing(true);setError('');setMessage('');}}>{source.exists||draft?'Entwurf bearbeiten':'Entwurf erstellen'}</button>}
       {editing&&<button disabled={working} onClick={cancelEditing}>Bearbeitung abbrechen</button>}
       <button className="draft-save" disabled={locked||importBusy||!!importPending||!dirty||(module==='teams'&&errors.length>0)} onClick={()=>save(operation)}>Entwurf speichern</button>
       {isCollection&&!foreignDraft&&source.exists&&has('delete')&&<button disabled={busy||conflict||draft?.operation==='delete'} onClick={()=>{if(window.confirm('Löschung nur als privaten Entwurf vormerken?'))save('delete');}}>Löschung vormerken</button>}
       {draft&&canDiscard&&<button disabled={working} onClick={discardDraft}>Entwurf verwerfen</button>}
       <DraftReadiness statusLast={module==='galleries'||module==='teams'} draft={draft} uid={me.profile.id} permissions={me.permissions} disabled={working||hasChanges} refresh={refresh} onBusy={setBusy}/>
   </>:undefined}/>
   {isCollection&&(collectionError?<p role="alert" className="notice">{collectionError}</p>:<p role="status" className="muted">{collectionLoading?'GitHub-Einträge werden geladen …':records.length===0?'Keine bestehenden Einträge in GitHub vorhanden.':records.length+' '+(records.length===1?'Eintrag':'Einträge')+' aus GitHub geladen.'}</p>)}
   {error&&<p role="alert" className="notice">{error}</p>}
   {conflict&&<p className="notice">GitHub-Daten wurden seit der Entwurfserstellung geändert. Kein Speichern/Publizieren ohne erneute Konfliktprüfung. Entwurf kann verworfen werden.</p>}
  {source&&<>
     {foreignDraft&&<p className="notice">Fremder Entwurf · schreibgeschützt</p>}
     {draft?.operation==='delete'&&<p className="notice">Löschentwurf gespeichert.</p>}
  </>}
  {message&&<p role="status">{message}</p>}
 </>;
 const editor=<>{source?<>
     {module==='galleries'?<GalleryEditor data={data} liveData={source.content} locked={locked} onChange={setData}/>:module==='news'||module==='pages'?<EditorialCanvas collection={collection} data={data} locked={locked} onChange={value=>{if(!locked)setData(value);}}/>:module==='teams'&&data.roster?<TeamEditor key={teamReset} onImportBusy={setImportBusy} onImportPending={setImportPending} roster={data.roster} locked={locked} quickEditable={canEdit&&!busy} onQuickChange={roster=>{if(canEdit&&!busy){setEditing(true);setData({...data,roster});}}} onChange={roster=>{if(!locked)setData({...data,roster});}}/>:module==='links'||module==='navigation'?<CompactEditor fields={fields} data={data} locked={locked} navigation={module==='navigation'} onChange={value=>{if(!locked)setData(value);}}/>:<fieldset className="panel content-fields" disabled={locked}>
       <legend>Inhalte{locked?' (schreibgeschützt)':''}</legend>
       <Fields mode="production" fields={fields} value={data} onChange={value=>{if(!locked)setData(value);}}/>
     </fieldset>}
     {source.body&&<details className="panel"><summary>Bestehender Legacy-Markdown-Body (unverändert)</summary><pre>{source.body}</pre></details>}
     {errors.length>0&&editing&&<details className="panel"><summary>{errors.length} Validierungshinweise{module==='teams'?' (vor dem Speichern korrigieren)':' (Entwürfe dürfen unvollständig sein)'}</summary><ul>{errors.map((e,i)=><li key={i}>{e}</li>)}</ul></details>}
   </>:record&&!error?<Loading label="Inhalte werden geladen …"/>:null}</>;
 return <DraftMediaPreview draftId={foreignDraft&&stagedReferences(foreignDraft.content).has?foreignDraft.id:undefined}><section>{header}
 {isCollection?<Workspace list={<WorkspaceList label="Einträge" selected={record} disabled={busy||collectionLoading||Boolean(foreignDraft)} onSelect={choose} items={ownItems.map(r=>{const d=drafts.find(d=>d.owner_id===me.profile.id&&d.object_key===collection.name+':'+r&&d.module===module);return {id:r,label:d?.content?.title||r.replace(/[-_]/g,' '),detail:r,tag:d?'Entwurf':undefined};})} extra={has('create')&&!foreignDraft&&<div className="new-entry"><input aria-label="Neuer Slug" value={newRecord} onChange={e=>setNewRecord(e.target.value.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/\s+/g,'-'))} placeholder="Titel / Dateiname"/><button type="button" disabled={busy||collectionLoading||!/^[a-z0-9][a-z0-9_-]{0,119}$/.test(newRecord)||ownItems.includes(newRecord)} onClick={async()=>{if(await choose(newRecord))setNewRecord('');}}>+ Neuer Eintrag</button></div>}/>}>{editor}</Workspace>:editor}</section></DraftMediaPreview>;
}
const navGroups=[
 {label:'Arbeitsplatz',items:[['dashboard','Übersicht','▦'],['drafts','Entwürfe','▤']]},
 {label:'Redaktion',items:[['news','News','▧'],['galleries','Galerien','▩'],['media','Mediathek','▧'],['pages','Webseitentexte','≡'],['navigation','Navigation','☷'],['links','Links','↗']]},
 {label:'Spielbetrieb',items:[['teams','Mannschaften','♟'],['results','Ergebnisse','≡'],['tables','Tabellen','▦'],['schedules','Spielpläne','▤'],['ranking','Ewige Rangliste','★'],['link-management','Quellenlinks','↗']]},
 {label:'Verwaltung',items:[['administration','Benutzer & Rollen','⚙'],['audit','Aktivitätenprotokoll','≡'],['password','Mein Passwort','◇']]}
];
const sportModules=['results','tables','schedules','ranking','link-management'];
const moduleLabel=(m:string)=>navGroups.flatMap(g=>g.items).find(i=>i[0]===m)?.[1]||m;
const operationLabel={create:'Neuer Eintrag',update:'Bearbeitung',delete:'Löschung'};
export function Production(props:{me:Me;onSignOut:()=>void;onPasswordChanged:()=>void}){return <UnsavedDialogProvider><ProductionWorkspace {...props}/></UnsavedDialogProvider>;}
function ProductionWorkspace({me,onSignOut,onPasswordChanged}:{me:Me;onSignOut:()=>void;onPasswordChanged:()=>void}){
 const canAdmin=me.permissions.includes('users.manage')&&me.permissions.includes('roles.manage');
 const [page,setPage]=useState('dashboard'),[collection,setCollection]=useState(''),[drafts,setDrafts]=useState<Draft[]>([]),[error,setError]=useState(''),[ready,setReady]=useState(false),[collapsed,setCollapsed]=useState(false);
 const [resultTarget,setResultTarget]=useState<ResultTarget|undefined>(undefined);
 const [target,setTarget]=useState<{record:string;id:string}|null>(null),[draftFilter,setDraftFilter]=useState('all'),[visit,setVisit]=useState(0);
 const [activeUsers,setActiveUsers]=useState<number|null>(null),[missingScores,setMissingScores]=useState<number|null>(null),[missingReports,setMissingReports]=useState<number|null>(null),[releaseEnabled,setReleaseEnabled]=useState(false),[dashboardRefresh,setDashboardRefresh]=useState(0);
 const [publication,setPublication]=useState<any>(null);
 const prompt=useUnsavedPrompt();
 const guard=useRef({dirty:false,changes:[] as Change[],busy:false});
 const onGuard:GuardSink=(dirty,changes=[],busy=false)=>{guard.current={dirty,changes,busy};};
 const refresh=async()=>{try{const r=await api('drafts');setDrafts(r.drafts||[]);setReady(true);setError('');}catch(e){setError(String(e));throw e;}};
 useEffect(()=>{refresh().catch(()=>{});const listener=(e:BeforeUnloadEvent)=>{if(guard.current.dirty||guard.current.busy){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',listener);return()=>window.removeEventListener('beforeunload',listener);},[]);
 useEffect(()=>{if(!canAdmin||page!=='dashboard')return;let alive=true;api('administration').then(r=>{if(alive)setActiveUsers(Array.isArray(r.profiles)?r.profiles.filter((p:any)=>p.active).length:null);}).catch(()=>{if(alive)setActiveUsers(null);});return()=>{alive=false;};},[canAdmin,page,dashboardRefresh]);
 useEffect(()=>{if(page!=='dashboard')return;let active=true;
 if(me.permissions.includes('results.read'))api('sports?module=results').then(r=>{const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});const missing=new Set<string>();for(const t of Object.values(r.teams) as any[])for(const f of t.rows){const m=/(\d{2})\.(\d{2})\.(\d{4})/.exec(f.datum||'');if(m&&m[3]+'-'+m[2]+'-'+m[1]<today&&!f.ergebnis)missing.add(JSON.stringify([f.datum,f.heim,f.gast]));}if(active)setMissingScores(missing.size);}).catch(()=>{});
 if(me.permissions.includes('ranking.read'))api('ranking-data').then(r=>{if(active)setMissingReports(r.ranking.begegnungen.filter((f:any)=>['fehlt','ergebnis-fehlt'].includes(f.status)).length);}).catch(()=>{});
 api('publications').then(r=>{if(active){setReleaseEnabled(r.enabled);setPublication(r);}}).catch(()=>{if(active)setPublication(null);});
 return()=>{active=false;};},[page,me.profile.id,dashboardRefresh]);
 const allowed=(m:string)=>['dashboard','drafts','password'].includes(m)||m==='administration'&&canAdmin||m==='audit'&&me.permissions.includes('audit.read')||m==='media'&&me.permissions.includes('media.read')||(sportModules.includes(m)||editorial.some(c=>moduleFor(c)===m))&&me.permissions.includes(m+'.read');
 const leave=async()=>!guard.current.dirty&&!guard.current.busy||await prompt(guard.current.changes,{busy:guard.current.busy});
 const go=async(m:string)=>{if(!allowed(m)||!await leave())return;onGuard(false);setPage(m);setCollection('');setTarget(null);setResultTarget(undefined);setVisit(v=>v+1);if(m==='drafts'||m==='dashboard')refresh().catch(()=>{});};
 const open=async(d:Draft)=>{if(!allowed(d.module)||!await leave())return;const [name,record]=d.object_key.split(':');if(!sportModules.includes(d.module)&&!editorial.some(c=>c.name===name&&moduleFor(c)===d.module))return;onGuard(false);setPage(d.module);setCollection(name);setResultTarget(undefined);setTarget({record,id:d.id});setVisit(v=>v+1);};
 const openResult=async(r:ResultTarget)=>{if(!allowed('results')||!await leave())return;onGuard(false);setPage('results');setCollection('');setTarget(null);setResultTarget(r);setVisit(v=>v+1);};
 const selected=editorial.filter(c=>moduleFor(c)===page),c=selected.find(x=>x.name===collection)||selected[0];
 const mine=drafts.filter(d=>d.owner_id===me.profile.id),other=drafts.filter(d=>d.owner_id!==me.profile.id);
 const visibleModules=navGroups.flatMap(g=>g.items).filter(([id])=>allowed(id)&&(sportModules.includes(id)||editorial.some(c=>moduleFor(c)===id)));
 const dashboardKpis:{label:string;value:string|number;action?:()=>void;warning?:boolean;loading?:boolean}[]=[
  {label:'Eigene Entwürfe',value:mine.length,action:()=>{setDraftFilter('own');go('drafts');},loading:!ready},
  {label:'Sichtbare Entwürfe',value:drafts.length,action:()=>{setDraftFilter('all');go('drafts');},loading:!ready},
  {label:'Freigabebereite Entwürfe',value:drafts.filter(d=>d.ready_for_publication).length,action:()=>{setDraftFilter('all');go('drafts');},loading:!ready},
  {label:canAdmin?'Aktive Benutzer':'Redaktionsbereiche',value:canAdmin?(activeUsers??'—'):visibleModules.length},
  {label:'Veröffentlichungen',value:releaseEnabled?'Freigegeben':'Gesperrt',warning:!releaseEnabled},
  ...(me.permissions.includes('results.read')?[{label:'Fehlende Ergebnisse',value:missingScores??'—',action:()=>go('results'),warning:typeof missingScores==='number'&&missingScores>0}]:[]),
  ...(me.permissions.includes('ranking.read')?[{label:'Offene Spielberichte',value:missingReports??'—',action:()=>go('ranking'),warning:typeof missingReports==='number'&&missingReports>0}]:[])
 ];
 return <MediaProvider permissions={me.permissions} active={['media','galleries','news','pages','teams','drafts'].includes(page)}><div className={'shell production-shell '+(collapsed?'nav-collapsed':'')}><aside className="cms-sidebar"><div className="brand-row"><div className="brand">{collapsed?'TTF':'TTF Laudenbach'}{!collapsed&&<small>Content Management System</small>}</div><button className="nav-toggle" type="button" aria-label={collapsed?'Navigation ausklappen':'Navigation einklappen'} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?'»':'«'}</button></div>
 <nav aria-label="Hauptnavigation">{navGroups.map(g=>{const items=g.items.filter(([id])=>allowed(id));return items.length?<div className="nav-group" key={g.label}>{!collapsed&&<small>{g.label}</small>}{items.map(([id,label,icon])=><button type="button" key={id} title={label} aria-label={label} aria-current={page===id?'page':undefined} onClick={()=>go(id)} className={page===id?'active':''}><span className="nav-icon" aria-hidden="true">{icon}</span>{!collapsed&&<span>{label}</span>}</button>)}</div>:null;})}</nav>
 <div className="sidebar-bottom"><button type="button" title="Abmelden" aria-label="Abmelden" onClick={async()=>{if(await leave())onSignOut();}}><span className="nav-icon" aria-hidden="true">↪</span>{!collapsed&&'Abmelden'}</button><div className={'release-status '+(releaseEnabled?'released':'locked')} title={releaseEnabled?'Live-Veröffentlichung freigegeben':'Live-Veröffentlichung gesperrt'} aria-label={releaseEnabled?'Live-Veröffentlichung freigegeben':'Live-Veröffentlichung gesperrt'}><span className="release-dot" aria-hidden="true"/>{!collapsed&&<span>{releaseEnabled?'Live-Veröffentlichung freigegeben':'Live-Veröffentlichung gesperrt'}</span>}</div>{!collapsed&&<div className="version">v{appVersion} · {String(import.meta.env.VITE_BUILD_SHA||'lokal').slice(0,7)}</div>}</div></aside>
 <main className="cms-main">{error&&<p role="alert">{error}</p>}
 {page==='dashboard'?<><div className="page-head"><div><h1>Übersicht</h1><p>Angemeldet als {me.profile.display_name||'CMS-Benutzer'}.</p></div><button onClick={()=>{refresh().catch(()=>{});setDashboardRefresh(v=>v+1);}}>Aktualisieren</button></div><div className="kpi-grid">
 {dashboardKpis.map(({label,value,action,warning,loading})=>{const className='kpi-card'+(action?' kpi-interactive':'')+(warning?' kpi-warning':'');const content=<><small>{label}</small><strong className={typeof value==='string'?'kpi-text':''}>{loading?'…':String(value)}</strong>{action&&<span className="kpi-arrow" aria-hidden="true">↗</span>}</>;return action?<button type="button" className={className} key={label} onClick={action}>{content}</button>:<div className={className} key={label}>{content}</div>;})}</div>
 <Operations permissions={me.permissions} refreshKey={dashboardRefresh} publication={publication} onDrafts={()=>{setDraftFilter('all');go('drafts');}}/>
 </>:page==='password'?<PasswordChange onDone={onPasswordChanged}/>:page==='administration'&&canAdmin?<Administration actorId={me.profile.id} onGuard={onGuard}/>:page==='audit'&&allowed('audit')?<AuditLog key={visit} permissions={me.permissions}/>:page==='media'&&allowed('media')?<ProductionMedia/>:page==='drafts'?<DraftReview key={visit+draftFilter} initialFilter={draftFilter} drafts={drafts} uid={me.profile.id} displayName={me.profile.display_name} permissions={me.permissions} refresh={refresh} open={open} openModule={go} labelFor={moduleLabel} titleFor={d=>d.content?.title||editorial.find(c=>c.name===d.object_key.split(':')[0])?.label||moduleLabel(d.module)} supported={d=>sportModules.includes(d.module)||editorial.some(c=>moduleFor(c)===d.module&&c.name===d.object_key.split(':')[0])}/>:sportModules.includes(page)&&allowed(page)&&ready?React.createElement(page==='ranking'?ProductionRanking:page==='link-management'?ProductionLinks:ProductionSports,{key:page+visit,module:page,permissions:me.permissions,uid:me.profile.id,drafts,refresh,openedDraft:target?.id,onGuard,resultTarget,onOpenResult:openResult}):c&&allowed(page)&&ready?<><ProductionEditor key={c.name+':'+visit} collection={c} me={me} drafts={drafts} refresh={refresh} initialRecord={target?.record} openedDraft={target?.id} onGuard={onGuard} sectionNavigation={selected.length>1?<div className="toolbar compact-tabs">{selected.map(x=><button key={x.name} className={x.name===c.name?'chosen':''} onClick={async()=>{if(await leave()){onGuard(false);setCollection(x.name);setTarget(null);setVisit(v=>v+1);}}}>{x.label}</button>)}</div>:undefined}/></>:!ready?<Loading label="Entwürfe werden geladen …"/>:null}</main></div></MediaProvider>;
}
