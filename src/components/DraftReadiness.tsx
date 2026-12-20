import React,{useEffect,useState} from 'react';
import {api} from '../services/auth';
import type {ReviewDraft} from './DraftReview';

/** Only the server can approve a saved, versioned draft. Never approves unsaved form data. */
export function DraftReadiness({draft,uid,permissions,disabled=false,refresh,onBusy,statusLast=false}:{draft?:ReviewDraft;uid:string;permissions:string[];disabled?:boolean;refresh:()=>Promise<void>;onBusy?:(busy:boolean)=>void;statusLast?:boolean}){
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
 const statusTag=<span className={'tag draft-state '+(draft.ready_for_publication?'ready':'editing')}>{draft.ready_for_publication?'Freigabebereit':'In Bearbeitung'}</span>;
 return <div className="draft-readiness toolbar">{!statusLast&&statusTag}{can&&<button type="button" disabled={disabled||busy} onClick={change}>{busy?'Prüfung läuft …':draft.ready_for_publication?'Freigabe zurückziehen':'Zur Freigabe bereitstellen'}</button>}{statusLast&&statusTag}{can&&disabled&&!busy&&<small>Erst Änderungen speichern oder Bearbeitung abschließen.</small>}{message&&<p role="alert">{message}</p>}</div>;
}
