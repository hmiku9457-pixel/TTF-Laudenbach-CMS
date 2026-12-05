// Server-only adapter. No active publication endpoint or production credentials.
// node:crypto works in Node tests and Deno Node compatibility; verify on real Edge runtime.
import {createPrivateKey,sign} from 'node:crypto';
import {Buffer} from 'node:buffer';
const API='https://api.github.com';
const b64=x=>Buffer.from(x).toString('base64url');
export function appJwt(appId,pem,now=Math.floor(Date.now()/1000)){
 if(!/^\d+$/.test(String(appId)))throw Error('Invalid app ID');
 const data=b64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+b64(JSON.stringify({iat:now-60,exp:now+540,iss:String(appId)}));
 return data+'.'+sign('RSA-SHA256',Buffer.from(data),createPrivateKey(pem)).toString('base64url');
}
export function createGitHubClient({owner,repo,appId,installationId,privateKey,fetchImpl=fetch,allowWrites=false}){
 if(!/^[A-Za-z0-9_.-]+$/.test(owner)||!/^[A-Za-z0-9_.-]+$/.test(repo)||!/^\d+$/.test(String(installationId)))throw Error('Invalid configuration');
 const root='/repos/'+owner+'/'+repo;
 let token=null,expires=0;
 async function raw(path,method,auth,body){
  const res=await fetchImpl(API+path,{method,headers:{Authorization:'Bearer '+auth,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json','User-Agent':'TTF-Laudenbach-CMS'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!res.ok){const e=new Error('GitHub HTTP '+res.status);e.status=res.status;throw e;}return await res.json();
 }
 async function access(){
  if(token&&expires>Date.now()+60000)return token;
  const r=await raw('/app/installations/'+installationId+'/access_tokens','POST',appJwt(appId,privateKey),{repositories:[repo],permissions:{contents:allowWrites?'write':'read',actions:'read'}});
  if(typeof r.token!=='string')throw Error('Installation token missing');token=r.token;expires=Date.parse(r.expires_at);return token;
 }
 async function call(path,method='GET',body){
  if(method!=='GET'&&!allowWrites)throw Error('Repository writes disabled');
  return raw(root+path,method,await access(),body);
 }
 const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
 function allowedPath(path){
  return /^(content\/news\/[a-z0-9][a-z0-9_-]{0,119}\.md|content\/custom-pages\/[a-z0-9][a-z0-9_-]{0,119}\.md|content\/site\/(albums|navigation|links|teams|club|training|membership|sponsors|documents|newsletter|layouts|settings|legal)\.json|content\/(screenshot-import|ranglisten-import)\/aktuell\.json)$/.test(path);
 }
 async function head(){const r=await call('/git/ref/heads/main');if(!sha(r.object?.sha))throw Error('Invalid main ref');return r.object.sha;}
 async function read(path,ref){
  if(!allowedPath(path)||!sha(ref))throw Error('Invalid file reference');
  try{const r=await call('/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+ref);if(r.type!=='file'||!sha(r.sha)||r.encoding!=='base64'||typeof r.content!=='string')throw Error('Unsupported file response');return {sha:r.sha,text:Buffer.from(r.content,'base64').toString('utf8')};}
  catch(e){if(e.status===404)return null;throw e;}
 }
 async function listCollection(module,ref){
  if(!sha(ref)||!['news','custom_pages'].includes(module))throw Error('Invalid collection');
  const dir=module==='news'?'content/news':'content/custom-pages';
  const r=await call('/contents/'+dir+'?ref='+ref);
  if(!Array.isArray(r)||r.length>=1000)throw Error('Collection requires pagination');
  return r.filter(f=>f.type==='file'&&/^[a-z0-9][a-z0-9_-]{0,119}\.md$/.test(f.name)).map(f=>f.name.slice(0,-3)).sort();
 }
 async function prepare(plan,expectedHead){
  if(!Array.isArray(plan)||!plan.length||!sha(expectedHead))throw Error('Invalid plan');
  if(await head()!==expectedHead)throw Error('Branch changed before publication');
  const seen=new Set();
  for(const p of plan){
   if(!allowedPath(p.path)||seen.has(p.path)||!['create','update','delete'].includes(p.operation)||p.operation!=='delete'&&typeof p.content!=='string')throw Error('Invalid publication file');
   if(p.operation==='delete'&&!/^content\/(news|custom-pages)\//.test(p.path))throw Error('Singleton deletion denied');
   seen.add(p.path);const current=await read(p.path,expectedHead);
   if((current?.sha??null)!==p.baseRevision||p.operation==='create'&&current||p.operation!=='create'&&!current)throw Error('File revision changed');
  }
  return plan.map(p=>({path:p.path,operation:p.operation}));
 }
 async function commit(plan,expectedHead,message){
  if(!allowWrites)throw Error('Repository writes disabled');
  await prepare(plan,expectedHead);
  const old=await call('/git/commits/'+expectedHead);
  if(!sha(old.tree?.sha))throw Error('Invalid base tree');
  const tree=[];
  for(const p of plan){
   if(p.operation==='delete'){tree.push({path:p.path,mode:'100644',type:'blob',sha:null});continue;}
   const b=await call('/git/blobs','POST',{content:Buffer.from(p.content).toString('base64'),encoding:'base64'});
   if(!sha(b.sha))throw Error('Invalid blob response');
   tree.push({path:p.path,mode:'100644',type:'blob',sha:b.sha});
  }
  const t=await call('/git/trees','POST',{base_tree:old.tree.sha,tree});if(!sha(t.sha))throw Error('Invalid tree response');
  const c=await call('/git/commits','POST',{message:String(message).slice(0,200),tree:t.sha,parents:[expectedHead]});if(!sha(c.sha))throw Error('Invalid commit response');
  if(await head()!==expectedHead)return {state:'conflict',candidateCommit:c.sha};
  try{const r=await call('/git/refs/heads/main','PATCH',{sha:c.sha,force:false});if(r.object?.sha!==c.sha)return {state:'uncertain',candidateCommit:c.sha};return {state:'committed',candidateCommit:c.sha};}
  catch{return {state:'uncertain',candidateCommit:c.sha};} // Never retry blindly; reconcile head/ancestor/workflow.
 }
 return {head,read,listCollection,prepare,commit};
}
