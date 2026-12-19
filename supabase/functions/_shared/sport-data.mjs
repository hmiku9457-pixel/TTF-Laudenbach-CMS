export const sportTeams=['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'];
export const sportFields={results:['ergebnis'],schedules:['datum','uhrzeit','spielort'],tables:['rang','partien','siege','unentschieden','niederlagen','spiele','spieleDifferenz','punkte']};
const file=(team,kind)=>'assets/data/'+(kind==='tables'?'tabelle':'spiele')+team+'.json';
const key=(r,kind)=>kind==='tables'?r.mannschaft:JSON.stringify([r.datum,r.heim,r.gast]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const tableEditable=['siege','unentschieden','niederlagen','spiele'];
const count=v=>/^\d{1,3}$/.test(String(v??'')),pair=v=>/^\d{1,4}:\d{1,4}$/.test(String(v??''));
export function deriveTable(rows){
 const errors=[],normalized=rows.map((r,i)=>{
  const label=r.mannschaft||'Zeile '+(i+1);
  if(!['siege','unentschieden','niederlagen'].every(f=>count(r[f]))||!pair(r.spiele)){errors.push(label+': S/U/N und Spielverhältnis müssen vollständige nichtnegative Zahlen sein.');return {...r,partien:'',spieleDifferenz:'',punkte:'',rang:''};}
  const [s,u,n]=['siege','unentschieden','niederlagen'].map(f=>Number(r[f])),[a,b]=r.spiele.split(':').map(Number);
  const games=s+u+n;if(games===0&&(a||b)||games>0&&a+b===0)errors.push(label+': Spielverhältnis passt nicht zur Partienzahl.');
  if(a+b>20*games)errors.push(label+': Spielverhältnis überschreitet die mögliche Spielanzahl.');
  return {...r,siege:String(s),unentschieden:String(u),niederlagen:String(n),partien:String(games),spiele:a+':'+b,spieleDifferenz:a-b>0?'+'+(a-b):String(a-b),punkte:(2*s+u)+':'+(2*n+u)};
 });
 if(errors.length)return {rows:normalized,errors};
 // Existing seven TTBW league snapshots sort by plus points, minus points,
 // match difference, won individual games; exact ties retain source order.
 const rankKey=r=>{const [p,m]=r.punkte.split(':').map(Number),[a,b]=r.spiele.split(':').map(Number);return [-p,m,b-a,-a];};
 const cmp=(a,b)=>{const x=rankKey(a),y=rankKey(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
 const sorted=normalized.slice().sort(cmp).map((r,i)=>({...r,rang:String(i+1)}));
 const ties=sorted.filter((r,i)=>i>0&&cmp(r,sorted[i-1])===0).map(r=>r.mannschaft);
 return {rows:sorted,errors,ties};
}
export function sportIssues(module,rows){
 if(module==='tables')return deriveTable(rows).errors;
 return rows.flatMap(r=>sportFields[module].filter(f=>!valid(f,r[f])&&!(module==='schedules'&&r[f]==='')).map(f=>(r.heim||'')+' – '+(r.gast||'')+': '+f+' ungültig'));
}

export async function readSport(git,head,module){
 const teams={};
 await Promise.all(sportTeams.map(async t=>{
  const r=await git.read(file(t,module),head);if(!r)throw Error('Sportdatei fehlt: '+t);
  const rows=JSON.parse(r.text);if(!Array.isArray(rows))throw Error('Ungültige Sportdatei');
  teams[t]={revision:r.sha,rows};
 }));
 return {head,teams};
}
function valid(field,v){
 if(field==='ergebnis')return v===null||typeof v==='string'&&/^\d{1,2}:\d{1,2}$/.test(v)&&v.split(':').map(Number).every(n=>n<=20)&&v!=='0:0';
 if(field==='datum')return typeof v==='string'&&/^(Mo|Di|Mi|Do|Fr|Sa|So)\., \d{2}\.\d{2}\.\d{4}$/.test(v)&&(()=>{let [d,m,y]=v.slice(-10).split('.').map(Number);let date=new Date(Date.UTC(y,m-1,d));return date.getUTCDate()===d&&date.getUTCMonth()===m-1&&date.getUTCFullYear()===y&&v.startsWith(['So','Mo','Di','Mi','Do','Fr','Sa'][date.getUTCDay()]+'.');})();
 if(field==='uhrzeit')return typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 if(field==='spielort')return typeof v==='string'&&v.length<=10;
 if(['spiele','punkte'].includes(field))return typeof v==='string'&&/^\d{1,4}:\d{1,4}$/.test(v);
 if(field==='spieleDifferenz')return typeof v==='string'&&/^[+-]?\d{1,4}$/.test(v);
 return typeof v==='string'&&/^\d{1,4}$/.test(v);
}
export function sportChanges(module,base,next,team){
 const fields=module==='tables'?tableEditable:sportFields[module];
 return next.flatMap((r,i)=>{
  const changes=Object.fromEntries(fields.filter(f=>!same(r[f],base[i][f])).map(f=>[f,r[f]]));
  return Object.keys(changes).length?[{team,key:key(base[i],module),changes}]:[];
 });
}
const isSportModule=m=>Object.hasOwn(sportFields,m);
const isDerby=r=>[r.heim,r.gast].every(x=>String(x).toLowerCase().startsWith('ttf laudenbach'));
const mirrorTeams=(module,entry,row)=>module==='tables'?(entry.team==='Herren2'||entry.team==='Herren3'?['Herren2','Herren3']:[entry.team]):isDerby(row)?sportTeams.filter(t=>t.startsWith('Jugend')===entry.team.startsWith('Jugend')):[entry.team];
const summaryPaths=['assets/data/spieleStartseite.json','assets/data/startseiteSpiele.json'];
const matchesSummary=(r,entry,module)=>key(r,module)===entry.key&&(!r.klasse||!(/^[EJ] /.test(r.klasse))||r.klasse.startsWith(entry.team.startsWith('Jugend')?'J ':'E '));
function assertSportDraft(d){
 const m=d.module,c=d.content;
 if(!isSportModule(m)||d.operation!=='update'||typeof d.base_revision!=='string'||!/^[a-f0-9]{40}$/.test(d.base_revision))throw Error('Ungültige Sportdatenbasis.');
 if(!Array.isArray(c?.changes)||!c.changes.length||c.changes.length>500)throw Error('Keine gültigen Sportdatenänderungen vorhanden.');
 for(const e of c.changes){
  if(!e||!sportTeams.includes(e.team)||typeof e.key!=='string'||!e.changes||typeof e.changes!=='object'||Array.isArray(e.changes)||!Object.keys(e.changes).length||Object.entries(e.changes).some(([field,val])=>!sportFields[m].includes(field)||!valid(field,val)))throw Error('Ungültige Sportdatenänderung.');
  if(m==='tables'&&!Object.keys(e.changes).some(f=>tableEditable.includes(f)))throw Error('Rang, Partien, Differenz und Punkte werden automatisch berechnet.');
 }
}
/**
 * A draft's immutable base is an old Git commit, not a global lock. Compare
 * every intended target to the exact old file at that commit. Never infer
 * identity via team names alone or silently apply a changed match date.
 */
export async function verifySportBase(git,head,draft){
 assertSportDraft(draft);
 if(draft.base_revision===head)return;
 const module=draft.module,base=draft.base_revision,cache=new Map();
 const get=async(path,ref)=>{
  const id=path+'@'+ref;
  if(!cache.has(id))cache.set(id,(async()=>{const r=await git.read(path,ref);if(!r)throw Error('Versionskonflikt: frühere oder aktuelle Sportdatei nicht verfügbar: '+path);const arr=JSON.parse(r.text);if(!Array.isArray(arr))throw Error('Versionskonflikt: ungültige Sportdatei: '+path);return arr;})());
  return cache.get(id);
 };
 const conflict=(e,path,what)=>{throw Error('Versionskonflikt: '+e.team+' · '+e.key+' · '+what+' ('+path.split('/').at(-1)+'). Entwurf bleibt erhalten.');};
 const find=(rows,e)=>rows.filter(r=>key(r,module)===e.key);
 const check=(old,current,e,path,fields)=>{
  for(const field of fields){
   // Identical independently applied values are compatible, but table rows
   // use all raw counters as a unit (their totals/rank depend on each other).
   if(!same(old[field],current[field])&&!(Object.hasOwn(e.changes,field)&&same(e.changes[field],current[field])))conflict(e,path,field+' wurde inzwischen geändert');
  }
 };
 for(const e of draft.content.changes){
  const origin=file(e.team,module);
  const old=find(await get(origin,base),e),now=find(await get(origin,head),e);
  if(old.length!==1||now.length!==1)conflict(e,origin,'Begegnung/Zeile wurde geändert, entfernt oder ist nicht eindeutig');
  const fields=module==='tables'?tableEditable:Object.keys(e.changes);
  check(old[0],now[0],e,origin,fields);
  for(const t of mirrorTeams(module,e,old[0])){
   if(t===e.team)continue;
   const path=file(t,module),prev=find(await get(path,base),e),next=find(await get(path,head),e);
   if(module==='tables'||prev.length||next.length){
    if(prev.length!==1||next.length!==1)conflict(e,path,'gespiegelte Zeile wurde geändert, entfernt oder ist nicht eindeutig');
    check(prev[0],next[0],e,path,fields);
   }
  }
  if(module!=='tables')for(const path of summaryPaths){
   const prev=(await get(path,base)).filter(r=>matchesSummary(r,e,module)),next=(await get(path,head)).filter(r=>matchesSummary(r,e,module));
   // The start-page projection may omit a match at a later point; only
   // compare rows that the publication will actually overwrite.
   if(!next.length)continue;
   if(prev.length>1||next.length!==1)conflict(e,path,'gespiegelte Begegnung nicht eindeutig');
   check(prev[0]||old[0],next[0],e,path,fields);
  }
 }
}
export async function planSport(git,head,drafts){
 const loaded=new Map(),changed=new Set(),registryChanges=[];
 async function get(path){if(!loaded.has(path)){const r=await git.read(path,head);if(!r)throw Error('Sportdatei fehlt: '+path);const rows=JSON.parse(r.text);loaded.set(path,{...r,rows,originalRows:structuredClone(rows)});}return loaded.get(path);}
 const registryPath='content/site/sport-overrides.json';
 const registrySource=await git.read(registryPath,head);
 const registry=registrySource?JSON.parse(registrySource.text):{version:1,overrides:[]};
 for(const d of drafts){
  const module=d.module,c=d.content;
  await verifySportBase(git,head,d);
  for(const entry of c.changes){
   const targets=module==='tables'?(entry.team==='Herren2'||entry.team==='Herren3'?['Herren2','Herren3']:[entry.team]):sportTeams;
   let found=false;const sourceData=await get(file(entry.team,module)),originalIndex=sourceData.originalRows.findIndex(r=>key(r,module)===entry.key),original=sourceData.originalRows[originalIndex];
   if(!original||sourceData.originalRows.filter(r=>key(r,module)===entry.key).length!==1)throw Error('Sportdatenzeile nicht eindeutig gefunden.');
   if(module==='schedules'&&entry.changes.datum&&entry.changes.datum!==original.datum&&(original.ergebnis||sourceData.rows[originalIndex]?.ergebnis))throw Error('Termin einer gespielten Begegnung separat prüfen.');
   for(const team of targets){
    if(module!=='tables'&&team!==entry.team&&(team.startsWith('Jugend')!==entry.team.startsWith('Jugend')||![original.heim,original.gast].every(x=>String(x).toLowerCase().startsWith('ttf laudenbach'))))continue;
    const path=file(team,module),data=await get(path);
    const matches=data.originalRows.flatMap((r,i)=>key(r,module)===entry.key?[data.rows[i]]:[]);
    if(matches.length>1)throw Error('Begegnung nicht eindeutig.');
    if(!matches.length){if(team===entry.team||module==='tables')throw Error('Sportdatenzeile nicht gefunden.');continue;}
    if(team===entry.team)found=true;
    for(const row of matches){
      for(const [field,value] of Object.entries(entry.changes)){
       if(module==='tables'&&!tableEditable.includes(field))continue;
       const ident=[path,entry.key,field].join('|');
       const conflict=registryChanges.find(x=>x.ident===ident&&!same(x.value,value));if(conflict)throw Object.assign(Error('Widersprüchliche Änderungen: '+team+' · '+entry.key+' · '+field),{draftIds:[conflict.draftId,d.id]});
       if(!registryChanges.some(x=>x.ident===ident))registryChanges.push({ident,path,key:entry.key,field,value,draftId:d.id});row[field]=value;
      }
      if(module==='results')row.status=row.ergebnis?'gespielt':'geplant';
    }
    changed.add(path);
   }
   if(!found)throw Error('Begegnung nicht gefunden.');
   if(module!=='tables')for(const path of ['assets/data/spieleStartseite.json','assets/data/startseiteSpiele.json']){
    const data=await get(path);for(const row of data.originalRows.flatMap((r,i)=>key(r,module)===entry.key&&(!r.klasse||!(/^[EJ] /.test(r.klasse))||r.klasse.startsWith(entry.team.startsWith('Jugend')?'J ':'E '))?[data.rows[i]]:[])){Object.assign(row,entry.changes);if(module==='results')row.status=row.ergebnis?'gespielt':'geplant';changed.add(path);for(const [field,value] of Object.entries(entry.changes))registryChanges.push({ident:[path,entry.key,field].join('|'),path,key:entry.key,field,value});}
   }
  }
 }
 for(const x of registryChanges){registry.overrides=registry.overrides.filter(y=>y.ident!==x.ident);const {draftId,...override}=x;registry.overrides.push(override);}
 // Remap protected identity after an explicitly changed fixture date.
 for(const x of registryChanges.filter(x=>x.field==='datum')){
   const parts=JSON.parse(x.key);parts[0]=x.value;const newKey=JSON.stringify(parts);
   for(const y of registry.overrides.filter(y=>y.path===x.path&&y.key===x.key)){y.key=newKey;y.ident=[y.path,y.key,y.field].join('|');}
 }
 for(const path of changed)if(path.includes('/tabelle')){
   const data=loaded.get(path),result=deriveTable(data.rows);
   if(result.errors.length)throw Error(path+': '+result.errors.join(' '));
   data.rows=result.rows;
 }

 for(const path of changed)if(/\/spiele(?:Herren|Jugend)/.test(path)){const keys=loaded.get(path).rows.map(r=>key(r,'schedules'));if(new Set(keys).size!==keys.length)throw Error(path+': Terminänderung erzeugt doppelte Begegnung.');}
 const plan=[...changed].map(path=>({path,operation:'update',baseRevision:loaded.get(path).sha,content:JSON.stringify(loaded.get(path).rows,null,2)+'\n'}));
 plan.push({path:registryPath,operation:registrySource?'update':'create',baseRevision:registrySource?.sha??null,content:JSON.stringify(registry,null,2)+'\n'});
 return plan;
}
