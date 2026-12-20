import React,{useState} from 'react';
const teams=['Herren I','Herren II','Herren III','Herren IV','Herren V','Jugend I','Jugend II'];
type Source={team:string;schedule:string;table:string;report:string};
const empty=teams.map(team=>({team,schedule:'',table:'',report:''}));
function valid(v:string){if(!v)return true;try{return new URL(v).protocol==='https:';}catch{return false;}}
export function LinkManagement({state,onSave,onPublish}:{state:any;onSave:(k:string,v:any,n:number)=>void;onPublish:(k:string,n:number)=>void}){
 const k='sources:single', version=state.drafts[k]?.version||0, [rows,setRows]=useState<Source[]>(()=>state.drafts[k]?.content?.sources||state.published[k]?.sources||empty);
 const dirty=JSON.stringify(rows)!==JSON.stringify(state.drafts[k]?.content?.sources||state.published[k]?.sources||empty);
 const ok=rows.every(r=>valid(r.schedule)&&valid(r.table)&&valid(r.report));const [status,setStatus]=useState('');
 return <section><h1>Link Management</h1><p>Entwurf einer zentralen technischen Quellenübersicht. Keine automatischen HTTP-Prüfungen oder Änderungen am bestehenden Scraper.</p>{rows.map((r,i)=><div className="panel" key={r.team}><h2>{r.team}</h2>{(['schedule','table','report'] as const).map(f=><label className="field" key={f}>{({schedule:'Spielplan',table:'Tabelle',report:'Berichtsquelle'})[f]}<input value={r[f]} type="url" onChange={e=>setRows(old=>old.map((a,j)=>j===i?{...a,[f]:e.target.value}:a))}/>{r[f]&&!valid(r[f])&&<small>Nur gültige HTTPS-Adresse</small>}</label>)}</div>)}<div className="toolbar"><button className="draft-save" disabled={!ok} onClick={()=>{onSave(k,{sources:rows},version);setStatus('Demo-Entwurf gespeichert.');}}>Entwurf speichern</button><button disabled={!version||dirty||!ok} onClick={()=>{onPublish(k,version);setStatus('Nur Demo-Veröffentlichung.');}}>Demo veröffentlichen</button></div><p role="status">{status}</p></section>;
}
