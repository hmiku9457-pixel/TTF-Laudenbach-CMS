import React,{useEffect,useState} from 'react';
import {api} from '../services/auth';
import {stagedReferences} from '../../supabase/functions/_shared/media.mjs';
import {PublicationPanel} from './PublicationPanel';
import {MediaDeletionQueue} from './ProductionMedia';
import {SportDraftSummary,summaryModules} from './SportDraftSummary';
export type ReviewDraft={id:string;owner_id:string;author_name?:string;module:string;object_key:string;content:any;base_revision:string|null;version:number;operation:'create'|'update'|'delete';updated_at?:string;ready_for_publication?:boolean};
export type Check={id:string;version?:number;status:string;reason?:string;checkedHead?:string;compatibleBase?:boolean};
export const stateLabels:Record<string,string>={editing:'In Bearbeitung',ready:'Freigabebereit',invalid:'Unvollständig / ungültig',conflict:'Versionskonflikt',unavailable:'Prüfung nicht verfügbar',checking:'Wird geprüft'};
export function DraftReview({drafts,uid,displayName,permissions,refresh,open,labelFor,titleFor,supported,openModule,initialFilter='all'}:{initialFilter?:string;drafts:ReviewDraft[];uid:string;displayName:string;permissions:string[];refresh:()=>Promise<void>;open:(d:ReviewDraft)=>void;labelFor:(m:string)=>string;titleFor:(d:ReviewDraft)=>string;supported:(d:ReviewDraft)=>boolean;openModule:(module:string)=>void}){
 const [checks,setChecks]=useState<Record<string,Check>>({}),[filter,setFilter]=useState(initialFilter),[busy,setBusy]=useState(''),[message,setMessage]=useState(''),[nonce,setNonce]=useState(0);
 const [publicationNonce,setPublicationNonce]=useState(0);
 const [sportSources,setSportSources]=useState<Record<string,any>>({});
 const signature=drafts.map(d=>d.id+':'+d.version).sort().join('|');
 const mine=drafts.filter(d=>d.owner_id===uid),other=drafts.filter(d=>d.owner_id!==uid);
 const visible=filter==='own'?mine:filter==='other'?other:drafts;
 useEffect(()=>{let alive=true;setChecks({});(async()=>{
  for(let i=0;i<drafts.length;i+=20){const chunk=drafts.slice(i,i+20);try{const r=await api('draft-checks',{items:chunk.map(d=>({id:d.id,version:d.version}))});if(alive)setChecks(old=>({...old,...Object.fromEntries((r.checks||[]).map((c:Check)=>[c.id,c]))}));}
  catch(e){if(alive)setChecks(old=>({...old,...Object.fromEntries(chunk.map(d=>[d.id,{id:d.id,version:d.version,status:'unavailable',reason:String(e)}]))}));}}
 })();return()=>{alive=false;};},[signature,nonce]);
 useEffect(()=>{let alive=true;setSportSources({});for(const module of summaryModules.filter(m=>drafts.some(d=>d.module===m))){
  if(!permissions.includes(module+'.read')){setSportSources(old=>({...old,[module]:null}));continue;}
  api('sports?module='+module).then(r=>{if(alive)setSportSources(old=>({...old,[module]:r}));}).catch(()=>{if(alive)setSportSources(old=>({...old,[module]:null}));});
 }return()=>{alive=false;};},[signature,nonce,permissions.join('|')]);
 const groups=new Map<string,ReviewDraft[]>();for(const d of visible){const key=d.module+'|'+d.object_key;groups.set(key,[...(groups.get(key)||[]),d]);}
 async function readiness(d:ReviewDraft,ready:boolean){setBusy(d.id);setMessage('');try{await api('draft-ready',{id:d.id,expectedVersion:d.version,ready});await refresh();setMessage(ready?'Entwurf zur Freigabe bereitgestellt.':'Entwurf zurück in Bearbeitung.');}catch(e){setMessage(String(e));setNonce(x=>x+1);}finally{setBusy('');}}
 return <><div className="page-head"><h1>Entwürfe</h1><button onClick={()=>{refresh().catch(()=>{});setNonce(x=>x+1);}}>Aktualisieren</button></div><div className="toolbar compact-tabs">{[['all','Alle',drafts.length],['own','Eigene',mine.length],['other','Fremde',other.length]].map(([id,label,count])=><button key={id} className={filter===id?'chosen':''} aria-pressed={filter===id} onClick={()=>setFilter(String(id))}>{label} ({count})</button>)}</div>
 <div className="draft-list">{[...groups.entries()].map(([key,ds])=><section className="draft-group panel" key={key}><div className="toolbar"><h3>{titleFor(ds[0])}</h3><span className="tag accent">{labelFor(ds[0].module)}</span><span className="tag push-right">{ds.length} {ds.length===1?'Entwurf':'Entwürfe'}</span></div><small>{ds[0].object_key}</small>{ds.map(d=>{const check=checks[d.id],state=check?.version===d.version?check.status:'checking',own=d.owner_id===uid,mayEdit=own&&permissions.includes(d.module+'.'+d.operation);return <div className="draft-row" key={d.id}><div><strong>{d.content?.title||titleFor(d)}</strong><div className="toolbar"><span className="tag">{d.author_name||(own?displayName:'Unbekannter Autor')}</span><span className="tag">{own?'Eigener Entwurf':'Fremder Entwurf'}</span><span className={'tag draft-state '+state}>{stateLabels[state]||state}</span><small>v{d.version} · {{create:'Neuer Eintrag',update:'Bearbeitung',delete:'Löschung'}[d.operation]}</small>{d.updated_at&&<small>{new Date(d.updated_at).toLocaleString('de-DE')}</small>}</div>{check?.reason&&<p className="draft-reason">{check.reason}</p>}{d.operation!=='delete'&&stagedReferences(d.content).ids.length>0&&<small>Neue Medien: {stagedReferences(d.content).ids.length} · werden zusammen mit dem Inhalt freigegeben{!permissions.includes('media.publish')||!permissions.includes(own?'media.publish_self':'media.publish_others')?' · Medienfreigaberecht erforderlich':''}</small>}<SportDraftSummary draft={d} source={sportSources[d.module]} check={check}/></div><div className="toolbar"><button disabled={!supported(d)} onClick={()=>open(d)}>Öffnen</button>{mayEdit&&(d.ready_for_publication?<button disabled={!!busy} onClick={()=>readiness(d,false)}>Freigabe zurückziehen</button>:<button disabled={!!busy||state!=='editing'} onClick={()=>readiness(d,true)}>Zur Freigabe bereitstellen</button>)}</div></div>;})}</section>)}{!visible.length&&<p className="panel">Keine Entwürfe.</p>}</div><p role="status">{message}</p>
 <MediaDeletionQueue permissions={permissions} openModule={openModule} onPublished={()=>{setPublicationNonce(n=>n+1);setNonce(n=>n+1);}}/>
 <PublicationPanel reloadKey={publicationNonce} drafts={drafts} uid={uid} permissions={permissions} checks={checks} refresh={refresh} recheck={()=>setNonce(x=>x+1)}/></>;
}
