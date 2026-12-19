// Build the editor's current-season fixtures from the same commit as the sport editors.
// The Python website importer remains authoritative for applying confirmed reports.
import {createHash} from 'node:crypto';
import {sportTeams} from './sport-data.mjs';
const norm=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ');
const fold=v=>norm(v).toLowerCase().replace(/ß/g,'ss').replace(/ς/g,'σ');
const aliases={'peter pfüger':'Peter Pflüger','steffen wolfert':'Steffen Wolfert (ehem. Fahrbach)'};
const canonical=v=>aliases[fold(v)]||norm(v);
const playerKey=v=>fold(canonical(v));
const sha=v=>createHash('sha256').update(v,'utf8').digest('hex');
const sortJson=v=>Array.isArray(v)?'['+v.map(sortJson).join(', ')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+': '+sortJson(v[k])).join(', ')+'}':JSON.stringify(v);
function iso(v){const s=String(v),m=s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):s.slice(0,10);}
const fixtureKey=r=>JSON.stringify([iso(r.datum),fold(r.heim),fold(r.gast)]);
export function fixtureToken(row){return sha(fixtureKey(row)).slice(0,32);}
export function eventRevision(event){return sha(sortJson(event));}
async function load(git,path,head,optional=false){const file=await git.read(path,head);if(!file){if(optional)return null;throw Error('Quelle fehlt: '+path);}return JSON.parse(file.text);}
export function sourceLinks(links){
 return sportTeams.map(team=>({team,schedule:links.spielplaene?.find(x=>x.id==='spiele'+team)?.url||'',table:links.tabellen?.find(x=>x.id==='tabelle'+team)?.url||''}));
}
export async function readSourceLinks(git,head){return sourceLinks(await load(git,'assets/data/links.json',head));}
export function buildRanking({games,season,cutoff,roster,summary,links,delta,archive,history=[],today}){
 const start=season.slice(0,4)+'-07-01',end='20'+season.slice(-2)+'-06-30',fixtures=new Map(),events=new Map(),people=new Map(),owners=new Map();
 const ensure=name=>{const n=canonical(name),k=playerKey(n);if(!people.has(k))people.set(k,{name:n,teams:new Set(),ids:new Set(),master:false});return people.get(k);};
 for(const p of summary.spieler||[])ensure(p.name).master=Number(p.master)>0;
 for(const [team,players] of Object.entries(roster||{}))for(const p of players)ensure(p.name).teams.add(team);
 for(const e of [...(delta?.begegnungen||[]),...(archive?.begegnungen||[]),...history])for(const p of e.spieler||[]){const person=ensure(typeof p==='string'?p:p.name);if(p.personId){const id=String(p.personId);person.ids.add(id);if(!owners.has(id))owners.set(id,new Set());owners.get(id).add(playerKey(person.name));}}
 for(const [source,items] of [['archive',archive?.begegnungen||[]],['delta',delta?.begegnungen||[]]])for(const event of items){const k=fixtureKey(event);if(events.has(k))throw Error('Doppelter Spielbericht im Ranglistenbestand.');events.set(k,{source,event});}
 for(const [i,rows] of games.entries())for(const row of rows){const datum=iso(row.datum);if(datum<start||datum>end||datum>today)continue;const k=fixtureKey(row),old=fixtures.get(k);if(old){if((old.ergebnis||null)!==(row.ergebnis||null))throw Error('Widersprüchliche Ergebnisse eines Vereinsderbys.');old.teams.push(i+1);}else fixtures.set(k,{datum,heim:row.heim,gast:row.gast,ergebnis:row.ergebnis||null,teams:[i+1]});}
 const begegnungen=[...fixtures.entries()].map(([key,g])=>{const entry=events.get(key),status=entry?'erfasst':g.datum<=cutoff?'master':g.ergebnis?'fehlt':'ergebnis-fehlt',editable=!!entry&&entry.source==='delta'&&g.datum>cutoff&&entry.event.quelle?.typ==='nutzer-screenshot'&&String(entry.event.id).startsWith('reviewed-');return {...g,key:sha(key).slice(0,32),status,editable,revision:editable?eventRevision(entry.event):null,previousPlayers:editable?[...new Set(entry.event.spieler.map(p=>canonical(typeof p==='string'?p:p.name)))]:[]};}).sort((a,b)=>a.datum.localeCompare(b.datum)||a.heim.localeCompare(b.heim,'de'));
 return {schemaVersion:1,saison:season,masterStichtag:cutoff,begegnungen,spielplanLinks:Object.fromEntries(sourceLinks(links).filter(x=>x.team.startsWith('Herren')).map(x=>[x.team.slice(-1),x.schedule])),spieler:[...people.values()].map(p=>({name:p.name,teams:[...p.teams].sort(),eligible:(p.master||p.ids.size>0)&&p.ids.size<=1&&[...p.ids].every(id=>owners.get(id)?.size===1)})).sort((a,b)=>a.name.localeCompare(b.name,'de')),standings:summary.spieler||[]};
}
export async function readRepoRanking(git,head){
 const [links,summary,active,roster,...games]=await Promise.all([load(git,'assets/data/links.json',head),load(git,'assets/data/ewigeRangliste.json',head),load(git,'content/ewige-rangliste/aktiver-master.json',head),load(git,'assets/data/spielerHerren.json',head),...sportTeams.slice(0,5).map(t=>load(git,'assets/data/spiele'+t+'.json',head))]);
 const m=links.spielplaene?.find(x=>x.id==='spieleHerren1')?.url?.match(/\/(\d{2})--(\d{2})\//);
 if(!m||Number(m[2])!==Number(m[1])+1)throw Error('Saison aus Datenquellen nicht eindeutig.');
 const slug='20'+m[1]+'-'+m[2],season='20'+m[1]+'/'+m[2];
 const [delta,archive]=await Promise.all([load(git,'content/ewige-rangliste/delta/'+slug+'.json',head,true),load(git,'content/ewige-rangliste/saison-archiv/'+slug+'.json',head,true)]);
 const years=(summary.saisons||[]).filter(s=>/^20\d{2}-\d{2}\.json$/.test(s)&&s!==slug+'.json').slice(0,40);
 const prior=await Promise.all(years.flatMap(s=>['delta','saison-archiv'].map(dir=>load(git,'content/ewige-rangliste/'+dir+'/'+s,head,true))));
 return buildRanking({games,season,cutoff:active.stichtag,roster,summary,links,delta,archive,history:prior.flatMap(x=>x?.begegnungen||[]),today:new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})});
}

// An author's result draft is a planning input, never a published score.
// Only an exact current source revision and known senior fixture can be used.
export function draftResultOverlay(status,head,draft){
 if(!draft||draft.module!=='results'||draft.operation!=='update')return {results:{},warning:''};
 if(draft.base_revision!==head)return {results:{},warning:'Dein Ergebnisentwurf basiert auf einem älteren Stand. Vor der Übernahme bitte dort prüfen.'};
 const results={},ambiguous=new Set();
 for(const entry of Array.isArray(draft.content?.changes)?draft.content.changes:[]){
  if(!/^Herren[1-5]$/.test(entry.team)||typeof entry.key!=='string'||!Object.hasOwn(entry.changes||{},'ergebnis'))continue;
  const score=entry.changes.ergebnis;
  if(score!==null&&!(typeof score==='string'&&/^\d{1,2}:\d{1,2}$/.test(score)&&score.split(':').map(Number).every(n=>n<=20)&&score!=='0:0'))continue;
  let key;try{const parts=JSON.parse(entry.key);if(!Array.isArray(parts)||parts.length!==3||!parts.every(x=>typeof x==='string'))continue;key=fixtureToken({datum:parts[0],heim:parts[1],gast:parts[2]});}catch{continue;}
  const f=status.begegnungen.find(f=>f.key===key&&f.teams.includes(Number(entry.team.slice(-1))));
  if(!f||f.ergebnis===score)continue;
  if(Object.hasOwn(results,key)&&results[key]!==score){ambiguous.add(key);continue;}
  results[key]=score;
 }
 for(const k of ambiguous)delete results[k];
 return {results,warning:ambiguous.size?'Widersprüchliche Ergebnisse im eigenen Entwurf. Bitte im Ergebniseditor korrigieren.':''};
}

export function rankingReportIssues(status,head,draft){
 const c=draft.content;
 if(draft.operation!=='update'||c?.schemaVersion!==1||c.saison!==status.saison||!Array.isArray(c.reports)||!c.reports.length||c.reports.length>100)return ['Ungültiger Ranglistenentwurf.'];
 const keys=new Set(),problems=[];
 for(const r of c.reports){
  if(!r||typeof r.key!=='string'){problems.push('Ungültiger Spielbericht.');continue;}
  const f=status.begegnungen.find(f=>f.key===r.key),label=f?f.heim+' – '+f.gast+' · '+f.datum:String(r.key);
  if(!f||keys.has(r.key)){problems.push(label+': Begegnung nicht eindeutig.');continue;}
  keys.add(r.key);
  if(!f.ergebnis){problems.push(label+': Ergebnis muss zuerst veröffentlicht werden. Der Spielbericht bleibt gespeichert.');continue;}
  if(typeof r.expectedResult==='string'){
   if(r.expectedResult!==f.ergebnis){problems.push(label+': Ergebnis wurde geändert ('+f.ergebnis+'). Spielbericht erneut prüfen.');continue;}
  }else if(draft.base_revision!==head){problems.push(label+': älterer Spielbericht ohne Ergebnisbindung. Bitte erneut prüfen.');continue;}
  if(!(f.status==='fehlt'||f.editable)||f.revision!==r.revision){problems.push(label+': Spielbericht oder Revision wurde geändert.');continue;}
  const max=[f.heim,f.gast].every(x=>x.toLowerCase().startsWith('ttf laudenbach'))?12:6;
  if(r.confirmed!==true||!Array.isArray(r.players)||r.players.length<3||r.players.length>max||new Set(r.players).size!==r.players.length||r.players.some(n=>!status.spieler.some(p=>p.name===n&&p.eligible)))problems.push(label+': Spielbericht nicht eindeutig oder nicht bestätigt.');
 }
 return problems;
}
