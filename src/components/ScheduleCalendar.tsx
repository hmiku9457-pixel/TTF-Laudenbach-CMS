import React,{useState} from 'react';
import {isoDate} from '../../assets/js/features/screenshot-import.mjs';
import {sportTeams} from '../../supabase/functions/_shared/sport-data.mjs';
import './ScheduleCalendar.css';

type Fixture={datum:string;uhrzeit:string;heim:string;gast:string;spielort:string;ergebnis?:string|null};
type Props={rows:Record<string,Fixture[]>;today:string;onOpen:(team:string,index:number)=>void};
const label=(id:string)=>id.replace(/(\d+)$/,' $1');
const iso=(date:Date)=>date.toISOString().slice(0,10);
const format=(date:Date,options:Intl.DateTimeFormatOptions)=>date.toLocaleDateString('de-DE',{...options,timeZone:'UTC'});

export function ScheduleCalendar({rows,today,onOpen}:Props){
 const [month,setMonth]=useState(today.slice(0,7));
 const [filter,setFilter]=useState('');
 const [year,number]=month.split('-').map(Number);
 const day=(n:number,offset=0)=>new Date(Date.UTC(year,number-1+offset,n));
 const mondayOffset=(day(1).getUTCDay()+6)%7;
 const size=Math.ceil((mondayOffset+day(0,1).getUTCDate())/7)*7;
 const seen=new Set<string>();
 let invalid=0;
 const games=sportTeams.filter(t=>!filter||filter===t).flatMap(team=>(rows[team]||[]).flatMap((row,index)=>{
   const date=isoDate(row.datum);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||iso(new Date(date))!==date){invalid++;return [];}
   if(date.slice(0,7)!==month)return [];
   const home=/^TTF Laudenbach\b/i.test(row.heim);
   const derby=home&&/^TTF Laudenbach\b/i.test(row.gast);
   if(derby){
     const key=JSON.stringify([team.startsWith('Jugend'),date,row.heim,row.gast,row.uhrzeit,row.spielort]);
     if(seen.has(key))return [];
     seen.add(key);
   }
   const time=String(row.uhrzeit||'').trim().replace(/\s+/g,' ');
   return [{date,team,index,row,home,derby,time}];
 })).sort((a,b)=>a.time.padStart(5,'0').localeCompare(b.time.padStart(5,'0')));
 return <section className="panel schedule-calendar" aria-label="Spielkalender">
  <div className="toolbar">
   <button type="button" aria-label="Vorheriger Monat" onClick={()=>setMonth(iso(day(1,-1)).slice(0,7))}>‹</button>
   <h2 aria-live="polite">{format(day(1),{month:'long',year:'numeric'})}</h2>
   <button type="button" aria-label="Nächster Monat" onClick={()=>setMonth(iso(day(1,1)).slice(0,7))}>›</button>
   <button type="button" onClick={()=>setMonth(today.slice(0,7))}>Heute</button>
   <select aria-label="Mannschaft im Kalender" value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">Alle Mannschaften</option>
    {sportTeams.map(t=><option key={t} value={t}>{label(t)}</option>)}
   </select>
   <span role="status" className="muted">{games.length===0?'Keine Spiele in diesem Monat':games.length===1?'1 Spiel':games.length+' Spiele'}</span>
  </div>
  {invalid>0&&<p className="notice">Partien ohne gültiges Datum im Spielplan prüfen ({invalid}).</p>}
  <div className="fixture-month">
   {['Mo','Di','Mi','Do','Fr','Sa','So'].map(d=><strong className="fixture-weekday" key={d}>{d}</strong>)}
   {Array.from({length:size},(_,i)=>{
     const date=day(i+1-mondayOffset),key=iso(date);
     if(!key.startsWith(month))return <div key={key} className="fixture-blank"/>;
     const matches=games.filter(g=>g.date===key);
     return <div key={key} className={'fixture-day'+(matches.length?' has-games':'')} aria-current={key===today?'date':undefined}>
      <time dateTime={key}><span>{format(date,{weekday:'short'})} </span>{date.getUTCDate()}<span>. {format(date,{month:'long'})}</span></time>
      {matches.map(({team,index,row,home,derby,time})=>{
        const title=[format(date,{dateStyle:'long'}),time,row.heim+' – '+row.gast,row.spielort?'Spielort '+row.spielort:'',row.ergebnis].filter(Boolean).join(' · ');
        return <button type="button" className={'fixture-event '+(home?'home':'away')} key={team+':'+index}
          title={title} aria-label={label(team)+' · '+title+' · Im Spielplan öffnen'} onClick={()=>onOpen(team,index)}>
          <b>{time||'Zeit offen'} · {derby?'Intern':home?'Heim':'Auswärts'}</b>
          <strong>{derby?(team.startsWith('Jugend')?'Jugend':'Herren'):label(team)}</strong>
          <span>{derby?row.heim+' – '+row.gast:home?row.gast:row.heim}</span>
          {row.ergebnis&&<b>{row.ergebnis}</b>}
        </button>;
      })}
     </div>;
   })}
  </div>
 </section>;
}
