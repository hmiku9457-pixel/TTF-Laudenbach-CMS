import React,{createContext,useContext,useLayoutEffect,useRef,useState} from 'react';
export type Change={label:string;before:string;after:string};
export type GuardSink=(dirty:boolean,changes?:Change[],busy?:boolean)=>void;
type Options={busy?:boolean;confirmText?:string;description?:string};
type Prompt=(changes:Change[],options?:Options)=>Promise<boolean>;
const Context=createContext<Prompt>(async()=>false);
export const useUnsavedPrompt=()=>useContext(Context);
export function useEditorGuard(onGuard:GuardSink|undefined,dirty:boolean,busy:boolean,changes:Change[]){
 useLayoutEffect(()=>{onGuard?.(dirty,changes,busy);return()=>onGuard?.(false);});
}
export function UnsavedDialogProvider({children}:{children:React.ReactNode}){
 const [request,setRequest]=useState<{changes:Change[];options:Options}|null>(null),resolve=useRef<((v:boolean)=>void)|null>(null),dialog=useRef<HTMLDialogElement>(null);
 const prompt:Prompt=(changes,options={})=>{if(resolve.current)return Promise.resolve(false);return new Promise<boolean>(done=>{resolve.current=done;setRequest({changes,options});});};
 useLayoutEffect(()=>{if(request&&!dialog.current?.open)dialog.current?.showModal();else if(!request&&dialog.current?.open)dialog.current.close();},[request]);
 const finish=(answer:boolean)=>{const done=resolve.current;resolve.current=null;setRequest(null);done?.(answer);};
 return <Context.Provider value={prompt}>{children}<dialog ref={dialog} className="unsaved-dialog" aria-labelledby="unsaved-heading" onCancel={e=>{e.preventDefault();finish(false);}}>
 {request&&<><h2 id="unsaved-heading">{request.options.busy?'Vorgang läuft':'Ungespeicherte Änderungen'}</h2><p>{request.options.description||(request.options.busy?'Bitte warte, bis der laufende Vorgang abgeschlossen ist.':'Die folgenden Änderungen sind noch nicht gespeichert. Möchtest du sie verwerfen?')}</p>
 {request.changes.length>0&&<div className="unsaved-changes"><table><thead><tr><th>Änderung</th><th>Bisher</th><th>Neu</th></tr></thead><tbody>{request.changes.map((c,i)=><tr key={i}><th scope="row">{c.label}</th><td>{c.before}</td><td>{c.after}</td></tr>)}</tbody></table></div>}
 <div className="toolbar"><button autoFocus onClick={()=>finish(false)}>Weiter bearbeiten</button>{!request.options.busy&&<button className="danger push-right" onClick={()=>finish(true)}>{request.options.confirmText||'Änderungen verwerfen'}</button>}</div></>}
 </dialog></Context.Provider>;
}
