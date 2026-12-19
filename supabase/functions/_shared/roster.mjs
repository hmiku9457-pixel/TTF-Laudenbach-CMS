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
     const team={...(metadata[id]||{}),id,youth:index===1,name:(index?'Jugend ':'Herren ')+match[1],captain:clean(metadata[id]?.captain),captainId:null};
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
       const player={id:'legacy-'+encodeURIComponent(key),firstName,lastName:rest.join(' '),qttr:Number.isSafeInteger(qttr)&&qttr>=0?qttr:null,teamId:id,jes:false,secondaryTeamId:null,legacy:{...row}};
       players.push(player);byName.set(key,player);
     }
   }
 }
 for(const [id,value] of Object.entries(metadata)){
   if(/^(herren|jugend)\d+$/.test(id)&&!teams.some(t=>t.id===id))teams.push({...value,id,youth:id.startsWith('jugend'),name:(id.startsWith('herren')?'Herren ':'Jugend ')+id.match(/\d+$/)[0],captain:clean(value.captain),captainId:null});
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
   if(p?.secondaryTeamId&&(!p.jes||!p.teamId||p.teamId===p.secondaryTeamId||!teamIds.has(p.secondaryTeamId)||isYouth(r.teams.find(t=>t.id===p.teamId))===isYouth(r.teams.find(t=>t.id===p.secondaryTeamId))))errors.push('JES darf maximal einer Jugend- und einer Herrenmannschaft zugeordnet sein.');
   if(p&&p.qttr!==null&&(!Number.isSafeInteger(p.qttr)||p.qttr<0))errors.push('QTTR muss eine nichtnegative ganze Zahl oder leer sein.');
 }
 for(const t of r.teams)if(t?.captainId&&!r.players.some(p=>p?.id===t.captainId&&isMember(p,t.id)))errors.push('Mannschaftsführer muss der Mannschaft angehören.');
 return [...new Set(errors)];
}
export const isYouth=t=>Boolean(t&&(t.youth??t.id.startsWith('jugend')));
export const isMember=(p,id)=>p.teamId===id||p.secondaryTeamId===id;
export function membersOf(r,id){
 const ps=r.players.filter(p=>isMember(p,id)),order=r.teams.find(t=>t.id===id)?.memberOrder||[];
 return [...ps].sort((a,b)=>(order.indexOf(a.id)<0?1e6:order.indexOf(a.id))-(order.indexOf(b.id)<0?1e6:order.indexOf(b.id)));
}
function updateMembership(r,p,ids,beforeId=null,target=null){
 const next={...p,teamId:ids[0]??null,secondaryTeamId:ids[1]??null};delete next.importConflict;
 const players=r.players.filter(x=>x.id!==p.id);
 const i=beforeId?players.findIndex(x=>x.id===beforeId&&isMember(x,target)):-1;
 players.splice(i<0?players.length:i,0,next);
 const teams=r.teams.map(t=>{
   let order=membersOf(r,t.id).map(x=>x.id).filter(x=>x!==p.id);
   if(ids.includes(t.id)){
     const previous=membersOf(r,t.id).findIndex(x=>x.id===p.id);
     const pos=t.id===target?(beforeId?order.indexOf(beforeId):order.length):previous;
     order.splice(pos<0?order.length:pos,0,p.id);
   }
   return {...t,memberOrder:order,...(t.captainId===p.id&&!ids.includes(t.id)?{captainId:null,captain:''}:{})};
 });
 return {...r,players,teams};
}
/** @param {string|null} beforeId */
export function movePlayer(r,id,teamId,beforeId=null){
 const p=r.players.find(x=>x.id===id),target=r.teams.find(t=>t.id===teamId);
 if(!p||id===beforeId||teamId!==null&&!target)return r;
 const current=[p.teamId,p.secondaryTeamId].filter(Boolean);
 const ids=teamId===null?[]:p.jes?[...current.filter(x=>x===teamId||isYouth(r.teams.find(t=>t.id===x))!==isYouth(target)),...(!current.includes(teamId)?[teamId]:[])]:[teamId];
 return updateMembership(r,p,[...new Set(ids)],beforeId,teamId);
}
export function removeMembership(r,id,teamId){
 const p=r.players.find(x=>x.id===id);if(!p)return r;
 return updateMembership(r,p,[p.teamId,p.secondaryTeamId].filter(x=>x&&x!==teamId));
}
export function removeTeam(r,id){
 let next=r;for(const p of r.players)if(isMember(p,id))next=removeMembership(next,p.id,id);
 return {...next,teams:next.teams.filter(t=>t.id!==id)};
}
export function removePlayer(r,id){
 return {...r,players:r.players.filter(p=>p.id!==id),teams:r.teams.map(t=>({...t,memberOrder:(t.memberOrder||[]).filter(x=>x!==id),...(t.captainId===id?{captainId:null,captain:''}:{})}))};
}
// Derive existing website formats without changing historic reports.
export function rosterExports(r){
 const errors=rosterErrors(r);if(errors.length)throw Error(errors.join(' '));
 if(r.players.some(p=>p.importConflict?.length))throw Error('Alle mehrfach importierten Spieler müssen vor der Veröffentlichung geprüft werden.');
 const adult={},youth={},metadata={};
 for(const t of r.teams){
   const match=/^(herren|jugend)([1-9]\d*)$/.exec(t.id);
   if(!match||isYouth(t)!==(match[1]==='jugend'))throw Error('Neue Mannschaften oder geänderte Mannschaftsarten benötigen eine öffentliche Seitenzuordnung.');
   const no=match[2];
   const rows=membersOf(r,t.id).map((p,i)=>({...p.legacy,rang:no+'.'+(i+1),position:String(i+1),name:clean(p.firstName+' '+p.lastName),qttr:p.qttr===null?null:String(p.qttr),...(p.jes&&isYouth(t)===false?{status:'JES'}:{})}));
   (isYouth(t)?youth:adult)[(isYouth(t)?'Jugend 19 ':'Herren ')+no]=rows;
   const {id,name,memberOrder,youth:young,captainId,...meta}=t;metadata[id]=meta;
 }
 return {metadata:{...metadata,roster:r},adult,youth};
}
