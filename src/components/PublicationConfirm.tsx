import React,{useId,useLayoutEffect,useRef} from 'react';

/** A CMS-styled confirmation; cancelling or pressing Escape never starts a publication. */
export function PublicationConfirm({title,description,confirmText,onConfirm,onCancel,children,danger=false,disabled=false}:{
 title:string;description:string;confirmText:string;onConfirm:()=>void;onCancel:()=>void;children?:React.ReactNode;danger?:boolean;disabled?:boolean;
}){
 const headingId=useId(),descriptionId=useId(),dialog=useRef<HTMLDialogElement>(null),submitted=useRef(false);
 useLayoutEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
 return <dialog ref={dialog} className="publication-confirm" aria-labelledby={headingId} aria-describedby={descriptionId} onCancel={e=>{e.preventDefault();onCancel();}}>
  <h2 id={headingId}>{title}</h2><p id={descriptionId}>{description}</p>
  {children&&<div className="publication-confirm-content">{children}</div>}
  <div className="toolbar publication-confirm-actions">
   <button type="button" autoFocus onClick={onCancel}>Abbrechen</button>
   <button type="button" className={'push-right '+(danger?'danger-outline':'draft-save')} disabled={disabled} onClick={()=>{if(submitted.current||disabled)return;submitted.current=true;onConfirm();}}>{confirmText}</button>
  </div>
 </dialog>;
}
