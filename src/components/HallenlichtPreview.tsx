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

function VenueName({name}:{name?:string}){
 const town=name?.match(/ (Weikersheim|Laudenbach)$/)?.[1];
 return town?<><span className="venue-long">{name}</span><span className="venue-short">{town}</span></>:<>{name||'Spielort offen'}</>;
}

export function TrainingPreview({data}:{data:Training}){
 const venues=halls(data);
 return <>
  <header className="box page-banner" data-symbol="training">
   <h1>Training &amp; Spiellokale</h1><p>Trainiere mit uns in Weikersheim und Laudenbach.</p>
  </header>
  <div className="grid preview-grid">
   <section className="box full-width">
    <h2 className="clock">Trainingszeiten</h2>
    <div className="table-scroll"><table className="training">
     <thead><tr><th>Tag</th><th>Gruppe</th><th>Beginn</th><th>Trainingsort</th></tr></thead>
     <tbody>{data.times?.map((t,i)=><tr key={i}><td>{t.day}</td><td>{t.group}</td><td>{t.time}</td>
      <td><VenueName name={venues[t.hall]?.name}/></td></tr>)}</tbody>
    </table></div>
    {data.notice&&<p className="notice">{data.notice}</p>}
    <div className="membership"><h3>Probetraining &amp; Mitgliedschaft</h3>
     <MarkdownView value={data.intro||''}/><a aria-disabled="true">Informationen zur Mitgliedschaft →</a>
    </div>
   </section>

    {Object.entries(venues).map(([id,h])=><section className="box hall" key={id}>
     <h3>{h.name}</h3><p>{[h.street,h.city].filter(Boolean).join(' · ')}</p>
     <p>{[h.changing,h.showers].filter(Boolean).join(' · ')}</p>
     <a aria-disabled="true">Route planen ↗</a>
    </section>)}
  </div>
 </>;
}


type Fee={category:string;note?:string;amount:number};
function FeeCard({fee}:{fee:Fee}){
 let category=fee.category, note=(fee.note||'').replace(/^\(|\)$/g,''), symbol='membership';
 if(category==='Schüler und Jugendliche bis einschließlich 18 Jahre'){
  note=[category,note].filter(Boolean).join(' · ');
  category='Jugend';symbol='youth';
 }else if(category==='Familienbeitrag'){
  category='Familien';symbol='club';
 }else if(note==='Passiv'||note==='Aktiv'){
  symbol=note==='Aktiv'?'activity':'support';
  note+='e Mitgliedschaft';
 }
 const price=Number(fee.amount);
 return <article className="fee">
  <span className="member-icon" data-symbol={symbol} aria-hidden="true"/>
  <h3>{category}</h3>
  <strong>{Number.isFinite(price)?price.toLocaleString('de-DE',{minimumFractionDigits:price%1?2:0,maximumFractionDigits:2}):'–'} €</strong>
  <small>pro Jahr</small><p>{note}</p>
 </article>;
}

export function MembershipPreview({data}:{data:{intro?:string;fees?:Fee[]}}){
 return <div className="grid member-page">
  <header className="box full-width page-banner" data-symbol="membership">
   <h1>Vereinsmitgliedschaft</h1><p>Ob am Tisch oder als Unterstützung – bei uns bist du willkommen.</p>
  </header>
  <section className="box full-width">
   <h2>Deine Mitgliedschaft. Dein Beitrag.</h2>
   <p>Tischtennis, Gemeinschaft und Vereinsleben zu fairen Jahresbeiträgen.</p>
   <div className="fees">{data.fees?.map((fee,i)=><FeeCard key={i} fee={fee}/>)}</div>
   <div className="fee-description"><MarkdownView value={data.intro||''}/></div>
  </section>
  <div className="grid full-width member-actions">
   <section className="box trial">
    <span className="member-icon" data-symbol="calendar" aria-hidden="true"/>
    <h2>Erst einmal ausprobieren?</h2>
    <p>Komm zum Probetraining und lerne unseren Verein persönlich kennen.</p>
    <a className="button" aria-disabled="true">Trainingszeiten ansehen →</a>
   </section>
   <section className="box">
    <span className="member-icon" data-symbol="documents" aria-hidden="true"/>
    <h2>Du möchtest Mitglied werden?</h2>
    <p>Hier findest du unsere Beitrittserklärung und Einzugsermächtigung.</p>
    <a className="button" data-symbol="download" aria-disabled="true">Beitrittsformular herunterladen</a>
   </section>
   <section className="box full-width member-contact">
    <span className="member-icon" data-symbol="chat" aria-hidden="true"/>
    <div><h2>Noch Fragen zur Mitgliedschaft?</h2><p>Wir helfen dir gerne weiter.</p></div>
    <a aria-disabled="true">Kontakt →</a>
   </section>
  </div>
 </div>;
}

export function SponsorsPreview({data}:{data:{items?:{name:string}[]}}){
 return <>
  <header className="box page-banner" data-symbol="sponsors"><h1>Sponsoren</h1></header>
  <div className="grid-button sponsors">{data.items?.map((s,i)=>
   <a className="button button--card" aria-disabled="true" key={i}>{s.name}</a>)}</div>
 </>;
}
