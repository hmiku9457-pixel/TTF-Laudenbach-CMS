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
 return sportTeams.map(team=>({team,schedule:links.spielplaene?.find(x=>x.id==='spiele'+team)?.url||'',table:links.tabellen?.find(x=>x.id==='tabelle'+team)?.url||'',report:''}));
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
