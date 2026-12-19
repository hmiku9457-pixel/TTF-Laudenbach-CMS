import React from 'react';
import type {ReviewDraft,Check} from './DraftReview';
export const summaryModules=['results','schedules','tables'];
type SportSource={head:string;teams:Record<string,{rows:any[]}>};
const fields:Record<string,string>={ergebnis:'Ergebnis',datum:'Datum',uhrzeit:'Uhrzeit',spielort:'Spielort',siege:'Siege',unentschieden:'Unentschieden',niederlagen:'Niederlagen',spiele:'Spielverhältnis',rang:'Rang',partien:'Partien',spieleDifferenz:'Differenz',punkte:'Punkte'};
const value=(v:unknown)=>v==null||v===''?'—':typeof v==='object'?JSON.stringify(v):String(v);
const teamName=(s:string)=>s.replace(/(\D)(\d)/,'$1 $2');
function matchInfo(key:string){
 try{const [datum,heim,gast]=JSON.parse(key);return [String(datum),String(heim)+' – '+String(gast)];}
 catch{return ['',key];}
}
export function SportDraftSummary({draft,source,check}:{draft:ReviewDraft;source?:SportSource|null;check?:Check}){
 if(!summaryModules.includes(draft.module)||!Array.isArray(draft.content?.changes))return null;
 const changes=draft.content.changes.filter((c:any)=>c&&typeof c.team==='string'&&typeof c.key==='string'&&c.changes&&typeof c.changes==='object');
 if(!changes.length)return <p className="muted">Keine Sportdatenänderungen im Entwurf.</p>;
 const comparable=source&&(source.head===draft.base_revision||(check?.compatibleBase&&check.version===draft.version&&check.checkedHead===source.head&&['ready','editing'].includes(check.status)));
 const teams=[...new Set<string>(changes.map((c:any)=>c.team))];
 return <div className="sport-draft-summary">
  <strong>{changes.length} geänderte {changes.length===1?'Zeile':'Zeilen'} · {teams.length} {teams.length===1?'Mannschaft':'Mannschaften'}</strong>
  {!comparable&&<small>{source?'Abweichende Basis – nur Entwurfswerte angezeigt.':source===null?'Quellstand nicht verfügbar – nur Entwurfswerte angezeigt.':'Vorher-Werte werden geladen …'}</small>}
  {teams.map(team=><div key={team} className="sport-summary-team"><b>{teamName(team)}</b>{changes.filter((c:any)=>c.team===team).map((c:any,i:number)=>{
   const [date,name]=draft.module==='tables'?['',c.key]:matchInfo(c.key);
   const originals=comparable?(source.teams[team]?.rows||[]).filter(r=>draft.module==='tables'?r.mannschaft===c.key:JSON.stringify([r.datum,r.heim,r.gast])===c.key):[];
   const original=originals.length===1?originals[0]:undefined;
   return <div className="sport-summary-row" key={c.key+':'+i}><span>{date&&<small>{date}</small>}{name}</span><div className="sport-summary-values">{Object.entries(c.changes).map(([field,next])=><span className="sport-summary-value" key={field}><small>{fields[field]||field}</small> {original&&Object.hasOwn(original,field)?<><span className="sport-old-value">{value(original[field])}</span> → </>:null}<b>{value(next)}</b></span>)}</div></div>;
  })}</div>)}
  {draft.module==='tables'&&<small>Rang, Partien, Differenz und Punkte werden automatisch neu berechnet.</small>}
 </div>;
}
