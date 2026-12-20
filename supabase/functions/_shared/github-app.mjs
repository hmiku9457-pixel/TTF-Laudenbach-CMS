import {publicCatalog,containsMediaReference,isPublicMediaPath,MEDIA_LIMIT} from './media.mjs';
import {isManagedMediaPath,gitBlobSha} from './media-publication.mjs';
// Server-only adapter. No active publication endpoint or production credentials.
// node:crypto works in Node tests and Deno Node compatibility; verify on real Edge runtime.
import {createPrivateKey,sign} from 'node:crypto';
import {Buffer} from 'node:buffer';
const API='https://api.github.com';
const b64=x=>Buffer.from(x).toString('base64url');
// Never include keys, JWTs, response bodies, or request details in errors.
export class GitHubAppError extends Error{
 constructor(stage,status=0){super('GitHub '+stage+(status?' HTTP '+status:''));this.name='GitHubAppError';this.stage=stage;this.status=status;}
}
export function readFailure(err){
 const stage=err instanceof GitHubAppError?err.stage:'unexpected';
 const status=err instanceof GitHubAppError&&Number.isInteger(err.status)&&err.status>=400&&err.status<=599?err.status:0;
 const knownStages=['configuration','private_key','jwt_sign','installation_token','head','collection','read','content_format'];
 const safeStage=knownStages.includes(stage)?stage:'unexpected';
 const label=status?' (GitHub HTTP '+status+')':'';
 let message;
 switch(safeStage){
  case 'configuration':message='GitHub-Konfiguration: App ID oder Installation ID ungültig.';break;
  case 'private_key':message='GitHub-Konfiguration: Private Key konnte nicht eingelesen werden. Vollständigen PEM-Schlüssel in Supabase prüfen.';break;
  case 'jwt_sign':message='GitHub-App: Signatur für die Anmeldung konnte nicht erstellt werden.';break;
  case 'installation_token':message='GitHub-App: Installationstoken konnte nicht erstellt werden'+label+'. App ID, Private Key, Installation ID, ausgewähltes Repository und Leserechte prüfen.';break;
  case 'head':message='GitHub-App: Hauptbranch konnte nicht gelesen werden'+label+'. Repository-Installation und Contents-Leserecht prüfen.';break;
  case 'collection':message='GitHub-App: Inhaltsliste konnte nicht gelesen werden'+label+'.';break;
  case 'read':message='GitHub-App: Datei konnte nicht gelesen werden'+label+'.';break;
  case 'content_format':message='GitHub-App: Datei gelesen, aber Inhaltsformat wird nicht unterstützt.';break;
  default:message='GitHub-Leseanbindung: unerwarteter Fehler. Administrator kontaktieren.';
 }
 return {stage:safeStage,status,message};
}
// Only allowlisted stages and numeric HTTP statuses leave the server.
export function writeFailure(err){
 const stages=['configuration','private_key','jwt_sign','installation_token','write_permission','head','read','base_commit','blob','tree','commit','update_ref'];
 const stage=err instanceof GitHubAppError&&stages.includes(err.stage)?err.stage:'unexpected';
 const status=err instanceof GitHubAppError&&Number.isInteger(err.status)&&err.status>=400&&err.status<=599?err.status:0;
 const code='github_'+stage+(status?'_'+status:'');
 const label=status?' (GitHub HTTP '+status+')':'';
 const messages={installation_token:'GitHub-Schreibtoken konnte nicht erstellt werden. Contents: Read and write in der App und der Installation prüfen.',write_permission:'GitHub hat dem Installationstoken kein Contents-Schreibrecht erteilt. App-Berechtigung und Installation prüfen.',base_commit:'GitHub-Basiscommit konnte nicht gelesen werden.',blob:'GitHub-Dateiobjekt konnte nicht erstellt werden.',tree:'GitHub-Dateibaum konnte nicht erstellt werden.',commit:'GitHub-Commit konnte nicht erstellt werden.',update_ref:'GitHub-Branch-Aktualisierung nicht bestätigt. Nicht erneut veröffentlichen; Verlauf prüfen.'};
 return {code,stage,status,message:(messages[stage]||'GitHub-Schreibanbindung fehlgeschlagen: '+stage)+label};
}
function normalizePrivateKey(value){
 if(typeof value!=='string')throw new GitHubAppError('private_key');
 // Dashboard fields can preserve real line breaks, escape them, or collapse whitespace.
 const text=value.replace(/\\r\\n|\\n|\\r/g,'\n').trim();
 const match=/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]*?)-----END \1-----$/.exec(text);
 if(!match)throw new GitHubAppError('private_key');
 const body=match[2].replace(/\s/g,'');
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(body)||body.length%4!==0)throw new GitHubAppError('private_key');
 return '-----BEGIN '+match[1]+'-----\n'+body.match(/.{1,64}/g).join('\n')+'\n-----END '+match[1]+'-----\n';
}
export function appJwt(appId,pem,now=Math.floor(Date.now()/1000)){
 appId=String(appId).trim();
 if(!/^[1-9]\d*$/.test(appId))throw new GitHubAppError('configuration');
 let key;try{key=createPrivateKey(normalizePrivateKey(pem));}catch{throw new GitHubAppError('private_key');}
 try{const data=b64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+b64(JSON.stringify({iat:now-60,exp:now+540,iss:appId}));return data+'.'+sign('RSA-SHA256',Buffer.from(data),key).toString('base64url');}catch{throw new GitHubAppError('jwt_sign');}
}
export function createGitHubClient({owner,repo,appId,installationId,privateKey,fetchImpl=fetch,allowWrites=false}){
 installationId=String(installationId).trim();
 if(!/^[A-Za-z0-9_.-]+$/.test(owner)||!/^[A-Za-z0-9_.-]+$/.test(repo)||!/^[1-9]\d*$/.test(installationId))throw new GitHubAppError('configuration');
 const root='/repos/'+owner+'/'+repo;
 let token=null,expires=0;
 async function raw(path,method,auth,body,stage){
  let res;try{res=await fetchImpl(API+path,{method,headers:{Authorization:'Bearer '+auth,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json','User-Agent':'TTF-Laudenbach-CMS'},signal:AbortSignal.timeout(15000),...(body===undefined?{}:{body:JSON.stringify(body)})});}catch{throw new GitHubAppError(stage);}
  if(!res.ok)throw new GitHubAppError(stage,res.status);
  try{return await res.json();}catch{throw new GitHubAppError(stage);}
 }
 async function access(){
  if(token&&expires>Date.now()+60000)return token;
  const r=await raw('/app/installations/'+installationId+'/access_tokens','POST',appJwt(appId,privateKey),{repositories:[repo],permissions:allowWrites?{contents:'write'}:{contents:'read',actions:'read'}},'installation_token');
  if(typeof r.token!=='string'||!Number.isFinite(Date.parse(r.expires_at)))throw new GitHubAppError('installation_token');
  if(allowWrites&&r.permissions?.contents!=='write')throw new GitHubAppError('write_permission');token=r.token;expires=Date.parse(r.expires_at);return token;
 }
 async function call(path,method='GET',body,stage='repository'){
  if(method!=='GET'&&!allowWrites)throw Error('Repository writes disabled');
  return raw(root+path,method,await access(),body,stage);
 }
 const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
 function allowedPath(path){
  return /^assets\/data\/(?:spiele|tabelle)(?:Herren[1-5]|Jugend[12])\.json$/.test(path)||['assets/data/spieleStartseite.json','assets/data/startseiteSpiele.json','content/site/sport-overrides.json','content/site/sources.json','assets/data/spielerHerren.json','assets/data/spielerJugend19.json'].includes(path)||/^(content\/news\/[a-z0-9][a-z0-9_-]{0,119}\.md|content\/custom-pages\/[a-z0-9][a-z0-9_-]{0,119}\.md|content\/site\/(albums|navigation|links|teams|club|training|membership|sponsors|documents|newsletter|layouts|settings|legal)\.json|content\/(screenshot-import|ranglisten-import)\/aktuell\.json)$/.test(path);
 }
 async function head(){const r=await call('/git/ref/heads/main','GET',undefined,'head');if(!sha(r.object?.sha))throw new GitHubAppError('head');return r.object.sha;}
 // Verify ancestry against the observed deployed SHA, never against main alone.
 async function containsCommit(base,deployed){
  if(!sha(base)||!sha(deployed))throw Error('Invalid commit reference');
  if(base===deployed)return true;
  const r=await call('/compare/'+base+'...'+deployed+'?per_page=1','GET',undefined,'publication_compare');
  return r.base_commit?.sha===base&&r.merge_base_commit?.sha===base&&r.status==='ahead'&&r.behind_by===0&&Number.isInteger(r.ahead_by)&&r.ahead_by>0;
 }
 async function read(path,ref){
  if(!(allowedPath(path)||['assets/data/links.json','assets/data/ewigeRangliste.json','content/ewige-rangliste/aktiver-master.json'].includes(path)||/^content\/ewige-rangliste\/(?:delta|saison-archiv)\/20\d{2}-\d{2}\.json$/.test(path))||!sha(ref))throw Error('Invalid file reference');
  try{const r=await call('/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+ref,'GET',undefined,'read');if(r.type!=='file'||!sha(r.sha)||r.encoding!=='base64'||typeof r.content!=='string')throw new GitHubAppError('read');return {sha:r.sha,text:Buffer.from(r.content,'base64').toString('utf8')};}
  catch(e){if(e instanceof GitHubAppError&&e.stage==='read'&&e.status===404)return null;throw e;}
 }
 async function listCollection(module,ref){
  if(!sha(ref)||!['news','custom_pages'].includes(module))throw Error('Invalid collection');
  const dir=module==='news'?'content/news':'content/custom-pages';
  const r=await call('/contents/'+dir+'?ref='+ref,'GET',undefined,'collection');
  if(!Array.isArray(r)||r.length>=1000)throw new GitHubAppError('collection');
  return r.filter(f=>f.type==='file'&&/^[a-z0-9][a-z0-9_-]{0,119}\.md$/.test(f.name)).map(f=>f.name.slice(0,-3)).sort();
 }
 async function listMedia(ref){
  if(!sha(ref))throw Error("Invalid media revision");
  const r=await call("/git/trees/"+ref+"?recursive=1","GET",undefined,"collection");
  if(r.truncated||!Array.isArray(r.tree))throw new GitHubAppError("collection");
  return publicCatalog(r.tree);
 }
 async function mediaUsage(ref,headRevision){
  if(!sha(headRevision)||!isPublicMediaPath(ref.slice(1)))throw Error('Invalid media reference');
  const r=await call('/git/trees/'+headRevision+'?recursive=1','GET',undefined,'collection');
  if(r.truncated||!Array.isArray(r.tree))throw new GitHubAppError('collection');
  // Scan authored text and static routes, not generated bundles or binary content.
  const relevant=r.tree.filter(x=>x.type==='blob'&&(/^(content\/(site|news|custom-pages)\/.*\.(json|md)$)/i.test(x.path)||/^(?:index\.html|404\.html|\.pages\.yml|(?:pages|components|templates)\/.*\.html|assets\/(?:css|js|python|data)\/.*\.(css|js|mjs|py|json))$/i.test(x.path))&&!['assets/data/gallerie.json','assets/data/news.json'].includes(x.path));
  const files=relevant.filter(x=>sha(x.sha)&&Number(x.size)<=2097152).slice(0,220);
  const hits=[];let complete=files.length===relevant.length;
  for(let i=0;i<files.length;i+=8){
   await Promise.all(files.slice(i,i+8).map(async f=>{
    try{const b=await call('/git/blobs/'+f.sha,'GET',undefined,'read');if(b.encoding!=='base64'||typeof b.content!=='string')throw Error('Invalid source');const source=Buffer.from(b.content,'base64').toString('utf8');if(f.path.startsWith('pages/news/')&&source.startsWith('<!-- AUTO-GENERATED NEWS PAGE: DO NOT EDIT -->'))return;if(containsMediaReference(source,ref))hits.push(f.path);}
    catch{complete=false;}
   }));
  }
  return {locations:hits.sort(),complete};
 }
 async function prepare(plan,expectedHead){
  if(!Array.isArray(plan)||!plan.length||!sha(expectedHead))throw Error('Invalid plan');
  if(await head()!==expectedHead)throw Error('Branch changed before publication');
  const seen=new Set();let media;
  for(const p of plan){
   if(p.binary===true||p.mediaDeletion===true){
    if(seen.has(p.path)||!isPublicMediaPath(p.path))throw Error('Invalid media publication file');
    media??=await listMedia(expectedHead);const current=media.find(m=>m.ref==='/'+p.path);
    if(p.binary===true){if(p.mediaDeletion||p.operation!=='create'||!isManagedMediaPath(p.path)||p.baseRevision!==null||current||!(p.content instanceof Uint8Array)||p.content.byteLength<1||p.content.byteLength>MEDIA_LIMIT||gitBlobSha(p.content)!==p.blobSha)throw Error('Media revision or binary invalid');}
    else if(p.operation!=='delete'||p.content!==null||!sha(p.baseRevision)||current?.blob_sha!==p.baseRevision)throw Error('Media revision changed');
    seen.add(p.path);continue;
   }
   if(!allowedPath(p.path)||seen.has(p.path)||!['create','update','delete'].includes(p.operation)||p.operation!=='delete'&&typeof p.content!=='string')throw Error('Invalid publication file');
   if(p.operation==='delete'&&!/^content\/(news|custom-pages)\//.test(p.path))throw Error('Singleton deletion denied');
   seen.add(p.path);const current=await read(p.path,expectedHead);
   if((current?.sha??null)!==p.baseRevision||p.operation==='create'&&current||p.operation!=='create'&&!current)throw Error('File revision changed');
  }
  return plan.map(p=>({path:p.path,operation:p.operation}));
 }
 // Does not create files, commits, or repository refs. The short-lived token stays server-side.
 async function checkWriteAccess(){if(!allowWrites)throw new GitHubAppError('write_permission');await access();return true;}
 async function commit(plan,expectedHead,message){
  if(!allowWrites)throw Error('Repository writes disabled');
  await prepare(plan,expectedHead);
  const old=await call('/git/commits/'+expectedHead,'GET',undefined,'base_commit');
  if(!sha(old.tree?.sha))throw new GitHubAppError('base_commit');
  const tree=[];
  for(const p of plan){
   if(p.operation==='delete'){tree.push({path:p.path,mode:'100644',type:'blob',sha:null});continue;}
   const b=await call('/git/blobs','POST',{content:Buffer.from(p.content).toString('base64'),encoding:'base64'},'blob');
   if(!sha(b.sha)||p.binary===true&&b.sha!==p.blobSha)throw new GitHubAppError('blob');
   tree.push({path:p.path,mode:'100644',type:'blob',sha:b.sha});
  }
  const t=await call('/git/trees','POST',{base_tree:old.tree.sha,tree},'tree');if(!sha(t.sha))throw new GitHubAppError('tree');
  const c=await call('/git/commits','POST',{message:String(message).slice(0,200),tree:t.sha,parents:[expectedHead]},'commit');if(!sha(c.sha))throw new GitHubAppError('commit');
  if(await head()!==expectedHead)return {state:'conflict',candidateCommit:c.sha};
  try{const r=await call('/git/refs/heads/main','PATCH',{sha:c.sha,force:false},'update_ref');if(r.object?.sha!==c.sha)return {state:'uncertain',candidateCommit:c.sha,errorCode:'github_update_ref'};return {state:'committed',candidateCommit:c.sha};}
  catch(e){return {state:'uncertain',candidateCommit:c.sha,errorCode:writeFailure(e).code};} // Never retry blindly; reconcile head/ancestor/workflow.
 }
 // Fixed read-only diagnostics. These paths are never added to the write allowlist.
 const workflowNames=['assistant-import.yml','scraper.yml','screenshot-import.yml','ranglisten-screenshot-import.yml','ewige-rangliste-import.yml','deploy-pages.yml'];
 async function workflowRuns(name,limit=10){
  if(!workflowNames.includes(name)||!Number.isInteger(limit)||limit<1||limit>30)throw Error('Invalid workflow');
  const r=await call('/actions/workflows/'+name+'/runs?per_page='+limit,'GET',undefined,'workflow');
  if(!Array.isArray(r.workflow_runs))throw Error('Invalid workflow response');
  return r.workflow_runs.map(x=>({id:x.id,status:x.status,conclusion:x.conclusion,event:x.event,createdAt:x.created_at,updatedAt:x.updated_at,head:sha(x.head_sha)?x.head_sha:null}));
 }
 async function lastDataChange(path,ref){
  if(!sha(ref)||!(/^assets\/data\/(?:spiele|tabelle)(?:Herren[1-5]|Jugend[12])\.json$/.test(path)||['content/ewige-rangliste','content/site/teams.json','assets/data/spielerHerren.json','assets/data/spielerJugend19.json'].includes(path)))throw Error('Invalid status path');
  const entries=await call('/commits?sha='+ref+'&path='+encodeURIComponent(path)+'&per_page=1','GET',undefined,'history');
  const date=entries?.[0]?.commit?.committer?.date;
  return typeof date==='string'&&Number.isFinite(Date.parse(date))?date:null;
 }
 return {head,read,listCollection,listMedia,mediaUsage,prepare,checkWriteAccess,commit,workflowRuns,lastDataChange,containsCommit};
}
