// Canonical CMS draft roster. The legacy scraper files remain untouched until
// the publishing/migration package switches the public website to this model.
const groups=[['Herren','herren'],['Jugend 19','jugend']];
const clean=s=>String(s??'').trim();
const nameKey=s=>clean(s).normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('de');
export function seedRoster(metadata,adult,youth,sourceRevisions){
 const teams=[],players=[],byName=new Map();
 for(const [index,source] of [adult,youth].entries()){
   const [label,prefix]=groups[index];
   if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Ungültige Mannschaftsmeldung');
   for(const [group,rows] of Object.entries(source)){
     const match=new RegExp('^'+label+' (\\d+)$').exec(group);
     if(!match||!Array.isArray(rows))throw Error('Unbekannte Mannschaftsmeldung');
     const id=prefix+match[1];
     const team={...(metadata[id]||{}),id,name:(index?'Jugend ':'Herren ')+match[1],captain:clean(metadata[id]?.captain),captainId:null};
     teams.push(team);
     for(const row of rows){
       const name=clean(row.name),key=nameKey(name);
       if(!name)throw Error('Spieler ohne Namen');
       const existing=byName.get(key);
       if(existing){
         existing.importConflict=[...new Set([...(existing.importConflict||[]),existing.teamId,id].filter(Boolean))];
         existing.teamId=null;
         if(existing.qttr!==null&&String(existing.qttr)!==String(row.qttr??''))existing.qttr=null;
         continue;
       }
       const [firstName,...rest]=name.split(/\s+/);
       const qttr=row.qttr==null||row.qttr===''?null:Number(row.qttr);
       const player={id:'legacy-'+encodeURIComponent(key),firstName,lastName:rest.join(' '),qttr:Number.isSafeInteger(qttr)&&qttr>=0?qttr:null,teamId:id,legacy:{...row}};
       players.push(player);byName.set(key,player);
     }
   }
 }
 for(const [id,value] of Object.entries(metadata)){
   if(/^(herren|jugend)\d+$/.test(id)&&!teams.some(t=>t.id===id))teams.push({...value,id,name:(id.startsWith('herren')?'Herren ':'Jugend ')+id.match(/\d+$/)[0],captain:clean(value.captain),captainId:null});
 }
 for(const t of teams){
   const p=byName.get(nameKey(t.captain));if(p?.teamId===t.id)t.captainId=p.id;
 }
 return {version:1,sourceRevisions,teams,players};
}
export function rosterErrors(r){
 const errors=[];
 if(!r||r.version!==1||!Array.isArray(r.teams)||!Array.isArray(r.players)||!r.sourceRevisions||!['adult','youth'].every(k=>/^[a-f0-9]{40}$/.test(r.sourceRevisions[k]||'')))return ['Ungültiges Mannschaftsdatenmodell'];
 const teamIds=new Set(),playerIds=new Set(),names=new Set();
 for(const t of r.teams){
   if(!t||typeof t.id!=='string'||!t.id||teamIds.has(t.id)||typeof t.name!=='string'||!t.name.trim())errors.push('Mannschafts-ID und Name müssen eindeutig und vorhanden sein.');
   else teamIds.add(t.id);
   if(t&&names.has(nameKey(t.name)))errors.push('Mannschaftsname mehrfach vorhanden.');
   if(t)names.add(nameKey(t.name));
 }
 for(const p of r.players){
   if(!p||typeof p.id!=='string'||!p.id||playerIds.has(p.id)||typeof p.firstName!=='string'||typeof p.lastName!=='string'||!clean(p.firstName+' '+p.lastName))errors.push('Spieler-ID und Name müssen vorhanden sein; IDs dürfen nicht doppelt vorkommen.');
   else playerIds.add(p.id);
   if(p&&p.teamId!==null&&!teamIds.has(p.teamId))errors.push('Spieler ist einer unbekannten Mannschaft zugeordnet.');
   if(p&&p.qttr!==null&&(!Number.isSafeInteger(p.qttr)||p.qttr<0))errors.push('QTTR muss eine nichtnegative ganze Zahl oder leer sein.');
 }
 for(const t of r.teams)if(t?.captainId&&!r.players.some(p=>p?.id===t.captainId&&p.teamId===t.id))errors.push('Mannschaftsführer muss der Mannschaft angehören.');
 return [...new Set(errors)];
}
/** @param {string|null} beforeId */
export function movePlayer(roster,id,teamId,beforeId=null){
 if(teamId!==null&&!roster.teams.some(t=>t.id===teamId))return roster;
 const p=roster.players.find(x=>x.id===id);if(!p||id===beforeId)return roster;
 const players=roster.players.filter(x=>x.id!==id);
 const next={...p,teamId};delete next.importConflict;
 const i=beforeId?players.findIndex(x=>x.id===beforeId&&x.teamId===teamId):-1;
 players.splice(i<0?players.length:i,0,next);
 const teams=roster.teams.map(t=>t.captainId===id&&t.id!==teamId?{...t,captainId:null,captain:''}:t);
 return {...roster,players,teams};
}
export function removeTeam(roster,id){
 return {...roster,teams:roster.teams.filter(t=>t.id!==id),players:roster.players.map(p=>p.teamId===id?{...p,teamId:null}:p)};
}
export function removePlayer(roster,id){
 return {...roster,players:roster.players.filter(p=>p.id!==id),teams:roster.teams.map(t=>t.captainId===id?{...t,captainId:null,captain:''}:t)};
}
