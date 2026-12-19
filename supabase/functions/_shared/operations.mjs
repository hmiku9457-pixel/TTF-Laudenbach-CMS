import {sportTeams} from './sport-data.mjs';
const definitions=[
 {id:'assistant-import.yml',label:'ChatGPT-Altimport',mode:'Stillgelegt laut Projektkonzept',kind:'sport'},
 {id:'scraper.yml',label:'Legacy-Scraper',mode:'Stillgelegt laut Projektkonzept',kind:'sport'},
 {id:'screenshot-import.yml',label:'Legacy-Screenshotbank',mode:'Nur bei Importdatei / manueller Auslösung',kind:'sport'},
 {id:'ranglisten-screenshot-import.yml',label:'Ranglisten-Berichte',mode:'Bei bestätigter Importdatei',kind:'ranking'},
 {id:'ewige-rangliste-import.yml',label:'Historischer Ranglistenimport',mode:'Bei Master-CSV / manueller Auslösung',kind:'ranking'}
];
export async function operationsStatus(git,rights){
 const head=await git.head(),audit=rights.has('audit.read'),sports=['results','tables','schedules','teams'].some(m=>rights.has(m+'.read')),ranking=rights.has('ranking.read');
 const tasks=[];
 if(rights.has('results.read')||rights.has('schedules.read'))tasks.push({label:'Spielplan und Ergebnisse',paths:sportTeams.map(t=>'assets/data/spiele'+t+'.json')});
 if(rights.has('tables.read'))tasks.push({label:'Tabellen',paths:sportTeams.map(t=>'assets/data/tabelle'+t+'.json')});
 if(rights.has('teams.read'))tasks.push({label:'Mannschaftsmeldungen',paths:['content/site/teams.json','assets/data/spielerHerren.json','assets/data/spielerJugend19.json']});
 if(ranking)tasks.push({label:'Ewige Rangliste (Quelldaten)',paths:['content/ewige-rangliste']});
 const workflow=async (definition)=>{try{return {...definition,runs:await git.workflowRuns(definition.id,10),available:true};}catch{return {...definition,runs:[],available:false};}};
 const [imports,dataUpdates,website]=await Promise.all([
  Promise.all(definitions.filter(x=>audit||(x.kind==='sport'?sports:ranking)).map(workflow)),
  Promise.all(tasks.map(async x=>{const dates=await Promise.allSettled(x.paths.map(p=>git.lastDataChange(p,head)));const available=dates.every(r=>r.status==='fulfilled'&&r.value);return {label:x.label,changedAt:available?dates.map(r=>r.value).sort().at(-1):null,available};})),
  rights.has('publications.read')||audit?workflow({id:'deploy-pages.yml',label:'Vereinswebseite',mode:'Website-Deployment'}):null
 ]);
 return {head,checkedAt:new Date().toISOString(),imports,dataUpdates,website};
}
