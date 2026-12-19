import React,{useEffect,useState} from 'react';
import {api} from '../services/auth';
import type {ReviewDraft} from './DraftReview';

/** Only the server can approve a saved, versioned draft. Never approves unsaved form data. */
export function DraftReadiness({draft,uid,permissions,disabled=false,refresh,onBusy}:{draft?:ReviewDraft;uid:string;permissions:string[];disabled?:boolean;refresh:()=>Promise<void>;onBusy?:(busy:boolean)=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setMessage('');},[draft?.id,draft?.version]);
 if(!draft)return null;
 const can=draft.owner_id===uid&&permissions.includes(draft.module+'.read')&&permissions.includes(draft.module+'.'+draft.operation);
 async function change(){
  if(!draft||!can||disabled||busy)return;
  setBusy(true);onBusy?.(true);setMessage('');
  try{await api('draft-ready',{id:draft.id,expectedVersion:draft.version,ready:!draft.ready_for_publication});await refresh();}
  catch(e){setMessage(String(e));}finally{setBusy(false);onBusy?.(false);}
 }
 return <div className="draft-readiness toolbar"><span className={'tag draft-state '+(draft.ready_for_publication?'ready':'editing')}>{draft.ready_for_publication?'Freigabebereit':'In Bearbeitung'}</span>{can&&<button type="button" disabled={disabled||busy} onClick={change}>{busy?'Prüfung läuft …':draft.ready_for_publication?'Freigabe zurückziehen':'Zur Freigabe bereitstellen'}</button>}{can&&disabled&&!busy&&<small>Erst Änderungen speichern oder Bearbeitung abschließen.</small>}{message&&<p role="alert">{message}</p>}</div>;
}
