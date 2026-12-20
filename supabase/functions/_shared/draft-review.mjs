import {sportFields} from './sport-data.mjs';
import {planDrafts} from './publication.mjs';
import {GitHubAppError,readFailure} from './github-app.mjs';
export const draftLabel=d=>d.object_key+' · v'+d.version;
export function failureStatus(error){
 if(error instanceof GitHubAppError)return {status:'unavailable',reason:readFailure(error).message};
 const reason=String(error?.message||'Prüfung fehlgeschlagen');
 return {status:/konflikt|geändert|revision|überlapp|stale|changed|erneut|branch/i.test(reason)?'conflict':'invalid',reason};
}
export function cachedGit(git){
 const reads=new Map();
 return {...git,read(path,head){const id=path+'@'+head;if(!reads.has(id))reads.set(id,git.read(path,head));return reads.get(id);}};
}
export async function inspectDraft(git,head,draft,resolveMedia){
 try{const files=await planDrafts(git,head,[draft],resolveMedia);return {id:draft.id,version:draft.version,status:draft.ready_for_publication?'ready':'editing',reason:draft.base_revision!==head&&Object.hasOwn(sportFields,draft.module)?'Repository-Stand geändert; betroffene Zeilen und Felder erfolgreich geprüft. Kein Versionskonflikt.':'',checkedHead:head,compatibleBase:Object.hasOwn(sportFields,draft.module),files:files.map(f=>f.path)};}
 catch(error){return {id:draft.id,version:draft.version,...failureStatus(error)};}
}
export function duplicateTargets(drafts){
 const groups=new Map();
 for(const d of drafts){const key=d.module+'|'+d.object_key;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(d);}
 return [...groups.values()].filter(g=>g.length>1).flatMap(g=>g.map(d=>({id:d.id,version:d.version,status:'conflict',reason:'Mehrere ausgewählte Entwürfe ändern dasselbe Inhaltsobjekt: '+d.object_key})));
}
