import React,{type ReactNode} from 'react';

type Props={
 title:string;
 revision?:string|null;
 version?:number;
 mode?:'read'|'edit';
 meta?:ReactNode;
 navigation?:ReactNode;
 actions?:ReactNode;
 actionsClass?:string;
};

/** Shared heading and draft toolbar for the production content editors. */
export function EditorHeader({title,revision,version,mode,meta,navigation,actions,actionsClass=''}:Props){
 return <header className="editor-header">
  <div className="editor-title">
   <h1>{title}</h1>
   {(revision!==undefined||version!==undefined||mode||meta)&&<div className="editor-metadata">
    {mode&&<span className={'tag editor-mode '+(mode==='edit'?'saved':'')} title={mode==='edit'?'Änderungen werden nur als privater Entwurf gespeichert.':'Inhalt ist schreibgeschützt.'}>{mode==='edit'?'Entwurfsmodus':'Lesemodus'}</span>}
    {revision!==undefined&&<span className="tag" title={revision||'Neues Objekt'}>Basis: {revision?revision.slice(0,7):'Neues Objekt'}</span>}
    {version!==undefined&&<span className="tag saved">Entwurf v{version}</span>}
    {meta}
   </div>}
  </div>
  {navigation&&<div className="editor-section-navigation">{navigation}</div>}
  {actions&&<div className={'toolbar panel editor-actions '+actionsClass} role="group" aria-label="Entwurfsaktionen">{actions}</div>}
 </header>;
}
