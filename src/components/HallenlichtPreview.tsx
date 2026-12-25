import {MarkdownView} from './VisualEditor';
import type {Field} from '../schemas/schema';

type Hall={name?:string;street?:string;city?:string;changing?:string;showers?:string};
type Training={hall1?:Hall;hall2?:Hall;intro?:string;notice?:string;
 times?:{day:string;group:string;time:string;hall:string}[]};

function halls(data:Training):Record<string,Hall> {
 return {'1':data.hall1||{},'2':data.hall2||{}};
}

// Names follow the unsaved draft while stored keys remain compatible with existing schedules.
export function trainingFields(fields:Field[],data:Training):Field[] {
 const venues=halls(data);
 return fields.map(field=>{
  if(field.name==='hall1'||field.name==='hall2'){
   return {...field,label:venues[field.name.slice(-1)].name||field.label};
  }
  if(field.name!=='times')return field;
  return {...field,fields:field.fields?.map(f=>f.name!=='hall'?f:{
   ...f,options:{...f.options,values:Object.entries(venues).map(([name,hall])=>({name,label:hall.name||'Spiellokal '+name}))}
  })};
 });
}

export function TrainingPreview({data}:{data:Training}){
 const venues=halls(data);
 return <>
  <h1>Training &amp; Spiellokale</h1>
  <div className="grid preview-grid">
   <section className="box">
    <h2 className="clock">Trainingszeiten</h2>
    <div className="table-scroll"><table className="training">
     <thead><tr><th>Tag</th><th>Gruppe</th><th>Beginn</th><th>Trainingsort</th></tr></thead>
     <tbody>{data.times?.map((t,i)=><tr key={i}><td>{t.day}</td><td>{t.group}</td><td>{t.time}</td>
      <td>{venues[t.hall]?.name||'Spielort offen'}</td></tr>)}</tbody>
    </table></div>
    {data.notice&&<p className="notice">{data.notice}</p>}
    <div className="membership"><h3>Probetraining &amp; Mitgliedschaft</h3>
     <MarkdownView value={data.intro||''}/><a aria-disabled="true">Informationen zur Mitgliedschaft →</a>
    </div>
   </section>
   <section className="box"><h2 className="pin">Unsere Spiellokale</h2>
    {Object.entries(venues).map(([id,h])=><section className="hall" key={id}>
     <h3>{h.name}</h3><p>{[h.street,h.city].filter(Boolean).join(' · ')}</p>
     <p>{[h.changing,h.showers].filter(Boolean).join(' · ')}</p>
     <a aria-disabled="true">Route planen ↗</a>
    </section>)}
   </section>
  </div>
 </>;
}

export function MembershipPreview({data}:{data:{intro?:string;fees?:{category:string;note?:string;amount:number}[]}}){
 return <><h1>Vereinsmitgliedschaft</h1><div className="grid preview-grid">
  <section className="box"><h2>Jahresbeiträge</h2><div className="fees">
   {data.fees?.map((fee,i)=><div key={i}><div><p>{fee.category}</p><p>{fee.note}</p></div>
    <strong>{Number(fee.amount).toLocaleString('de-DE',{minimumFractionDigits:Number(fee.amount)%1?2:0})}€</strong></div>)}
  </div></section>
  <section className="box"><h2>Mitglied werden</h2><p><a aria-disabled="true">Komm zum Probetraining →</a></p>
   <MarkdownView value={data.intro||''}/><a className="button button--card" aria-disabled="true">Beitrittserklärung und Einzugsermächtigung</a>
  </section>
 </div></>;
}
