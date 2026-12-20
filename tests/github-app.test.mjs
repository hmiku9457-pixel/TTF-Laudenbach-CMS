import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,verify} from 'node:crypto';import {appJwt,createGitHubClient,GitHubAppError,readFailure,writeFailure} from '../supabase/functions/_shared/github-app.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const pem=privateKey.export({type:'pkcs1',format:'pem'});
const sha=c=>c.repeat(40);
test('GitHub app JWT is signed, short-lived, and uses app ID',()=>{const token=appJwt('123',pem,1000);const [header,payload,signature]=token.split('.');assert.equal(JSON.parse(Buffer.from(payload,'base64url')).iss,'123');assert.equal(JSON.parse(Buffer.from(payload,'base64url')).exp,1540);assert.ok(verify('RSA-SHA256',Buffer.from(header+'.'+payload),publicKey,Buffer.from(signature,'base64url')));});
function mock({conflict=false,uncertain=false}={}){const calls=[];let heads=0;const fetchImpl=async(url,opt)=>{const p=new URL(url).pathname,m=opt.method,body=opt.body&&JSON.parse(opt.body);calls.push({p,m,body});let value;
 if(p.includes('/access_tokens'))value={token:'mock',expires_at:'2099-01-01T00:00:00Z',permissions:{contents:body.permissions.contents}};
 else if(p.endsWith('/git/ref/heads/main'))value={object:{sha:conflict&&++heads>1?sha('f'):sha('a')}};
 else if(p.includes('/contents/'))value={type:'file',sha:sha('b'),encoding:'base64',content:'e30='};
 else if(p.includes('/git/commits/')&&m==='GET')value={tree:{sha:sha('c')}};
 else if(p.endsWith('/git/blobs'))value={sha:sha('d')};
 else if(p.endsWith('/git/trees'))value={sha:sha('e')};
 else if(p.endsWith('/git/commits'))value={sha:sha('9')};
 else if(p.endsWith('/git/refs/heads/main')&&m==='PATCH'){if(uncertain)throw Error('network');value={object:{sha:sha('9')}};}
 else throw Error('Unexpected '+p);
 return {ok:true,json:async()=>value};};return {calls,fetchImpl};}
const plan=[{path:'content/site/teams.json',operation:'update',baseRevision:sha('b'),content:'{"test":true}'}];
const config={owner:'test',repo:'test',appId:'123',installationId:'456',privateKey:pem};
test('dry-run reads only, repository writes disabled by default',async()=>{const m=mock(),c=createGitHubClient({...config,fetchImpl:m.fetchImpl});assert.equal((await c.prepare(plan,sha('a')))[0].path,plan[0].path);await assert.rejects(c.commit(plan,sha('a'),'test'));assert.equal(m.calls.filter(x=>x.m!=='GET'&&!x.p.includes('access_tokens')).length,0);await assert.rejects(c.prepare([{...plan[0],path:'.github/workflows/x.yml'}],sha('a')));});
test('atomic mock commit uses non-force and catches branch conflict',async()=>{const m=mock(),c=createGitHubClient({...config,fetchImpl:m.fetchImpl,allowWrites:true});assert.equal((await c.commit(plan,sha('a'),'test')).state,'committed');assert.equal(m.calls.find(x=>x.m==='PATCH').body.force,false);const n=mock({conflict:true}),d=createGitHubClient({...config,fetchImpl:n.fetchImpl,allowWrites:true});assert.equal((await d.commit(plan,sha('a'),'test')).state,'conflict');assert.equal(n.calls.some(x=>x.m==='PATCH'),false);});
test('uncertain response is not blindly retried',async()=>{const m=mock({uncertain:true}),c=createGitHubClient({...config,fetchImpl:m.fetchImpl,allowWrites:true});assert.equal((await c.commit(plan,sha('a'),'test')).state,'uncertain');assert.equal(m.calls.filter(x=>x.m==='PATCH').length,1);});

test('PEM pasted in multiline, escaped, or flattened form signs the same payload',()=>{
 const token=appJwt('123',pem,1000);
 assert.equal(appJwt(' 123 ',pem.replace(/\n/g,'\\n'),1000),token);
 assert.equal(appJwt('123',pem.replace(/\n/g,' '),1000),token);
 const other=privateKey.export({type:'pkcs8',format:'pem'});
 assert.equal(appJwt('123',other,1000),token);
 assert.throws(()=>appJwt('123','not a key'),err=>err instanceof GitHubAppError&&err.stage==='private_key');
});
test('installation failure is distinguished from a missing file and never leaks response body',async()=>{
 const fetchImpl=async()=>({ok:false,status:404,json:async()=>({secret:'never-show-this'})});
 const client=createGitHubClient({...config,fetchImpl});
 await assert.rejects(client.read('content/site/teams.json',sha('a')),err=>{
   const failure=readFailure(err);
   assert.equal(failure.stage,'installation_token');
   assert.equal(failure.status,404);
   assert.ok(!JSON.stringify(failure).includes('never-show-this'));
   return true;
 });
 const failure=readFailure(Error('secret that must not appear'));
 assert.equal(failure.stage,'unexpected');
 assert.ok(!JSON.stringify(failure).includes('secret that must not appear'));
});
test('read-only token is scoped to the website and read permissions',async()=>{
 const m=mock(),c=createGitHubClient({...config,repo:'TTF-Laudenbach',fetchImpl:m.fetchImpl});
 await c.head();
 assert.deepEqual(m.calls[0].body,{repositories:['TTF-Laudenbach'],permissions:{contents:'read',actions:'read'}});
});
test('collection listing reads allowed markdown names and ignores unrelated files and directories',async()=>{
 const fetchImpl=async(url)=>{
  const path=new URL(url).pathname;
  if(path.includes('/access_tokens'))return {ok:true,json:async()=>({token:'synthetic',expires_at:'2099-01-01T00:00:00Z'})};
  if(path.endsWith('/contents/content/news'))return {ok:true,json:async()=>[
   {type:'file',name:'training-bei-den-tischtennis-freunden-laudenbach.md'},
   {type:'file',name:'cms-anderungen-test.md'},{type:'file',name:'wochenruckblick.md'},{type:'file',name:'vierelemente-sponsort-jacken.md'},
   {type:'dir',name:'not-a-file.md'},{type:'file',name:'README.txt'}
  ]};
  throw Error('Unexpected mocked route');
 };
 const client=createGitHubClient({...config,fetchImpl});
 assert.deepEqual(await client.listCollection('news',sha('a')),['cms-anderungen-test','training-bei-den-tischtennis-freunden-laudenbach','vierelemente-sponsort-jacken','wochenruckblick']);
});
test('fixed roster data files are allowed by the migration adapter',async()=>{
 const m=mock(),c=createGitHubClient({...config,fetchImpl:m.fetchImpl,allowWrites:true});
 for(const path of ['assets/data/spielerHerren.json','assets/data/spielerJugend19.json']){
  assert.ok(await c.read(path,sha('a')));
  assert.ok(await c.prepare([{...plan[0],path}],sha('a')));
 }
 await assert.rejects(c.read('assets/data/other.json',sha('a')));
});

test('write preflight only requests scoped token and rejects missing Contents write permission',async()=>{
 const m=mock(),c=createGitHubClient({...config,repo:'TTF-Laudenbach',fetchImpl:m.fetchImpl,allowWrites:true});
 assert.equal(await c.checkWriteAccess(),true);
 assert.equal(m.calls.length,1);assert.deepEqual(m.calls[0].body,{repositories:['TTF-Laudenbach'],permissions:{contents:'write'}});
 const d=createGitHubClient({...config,allowWrites:true,fetchImpl:async()=>({ok:true,json:async()=>({token:'never-display-token',expires_at:'2099-01-01T00:00:00Z',permissions:{contents:'read'}})})});
 await assert.rejects(d.checkWriteAccess(),e=>writeFailure(e).code==='github_write_permission');
 const denied=createGitHubClient({...config,allowWrites:true,fetchImpl:async()=>({ok:false,status:422,json:async()=>({secret:'never-show-body'})})});
 await assert.rejects(denied.checkWriteAccess(),e=>{const f=writeFailure(e);assert.equal(f.code,'github_installation_token_422');assert.ok(!JSON.stringify(f).includes('never-show-body'));return true;});
});

test('D.4 binary files are base64 encoded into the same non-force Git commit, public media deletion uses exact blob revision',async()=>{
 const {gitBlobSha}=await import('../supabase/functions/_shared/media-publication.mjs');
 const bytes=Uint8Array.of(255,216,255,42),path='assets/images/gallery/cms/00000000-0000-0000-0000-000000000123-foto.jpg',old='assets/images/gallery/old.jpg';
 const m=mock();const fetchImpl=async(url,opt)=>{
  const p=new URL(url).pathname;
  if(p.includes('/git/trees/')&&opt.method==='GET')return {ok:true,json:async()=>({tree:[{type:'blob',path:old,sha:sha('b'),size:30}],truncated:false})};
  if(p.endsWith('/git/blobs')&&opt.method==='POST'){
   const body=JSON.parse(opt.body);if(body.content===Buffer.from(bytes).toString('base64')){m.calls.push({p,m:opt.method,body});return {ok:true,json:async()=>({sha:gitBlobSha(bytes)})};}
  }
  return m.fetchImpl(url,opt);
 };
 const c=createGitHubClient({...config,fetchImpl,allowWrites:true});
 const binary={path,operation:'create',content:bytes,binary:true,baseRevision:null,blobSha:gitBlobSha(bytes)},deletion={path:old,operation:'delete',content:null,mediaDeletion:true,baseRevision:sha('b')};
 await assert.rejects(c.prepare([{...binary,path:'.github/workflows/test.yml'}],sha('a')));
 await assert.rejects(c.prepare([{...deletion,baseRevision:sha('c')}],sha('a')));
 const r=await c.commit([...plan,binary,deletion],sha('a'),'D4 test');assert.equal(r.state,'committed');
 const tree=m.calls.find(x=>x.p.endsWith('/git/trees')&&x.m==='POST').body.tree;assert.ok(tree.some(x=>x.path===path&&x.sha===gitBlobSha(bytes)));assert.ok(tree.some(x=>x.path===old&&x.sha===null));assert.equal(m.calls.find(x=>x.m==='PATCH').body.force,false);
});

test('live confirmation accepts a verified descendant marker, not a diverged or older commit',async()=>{
 const base=sha('a'),deployed=sha('c');
 const m=mock();
 let comparison={base_commit:{sha:base},merge_base_commit:{sha:base},status:'ahead',ahead_by:1,behind_by:0};
 const client=createGitHubClient({...config,fetchImpl:async(url,opt)=>{
  const p=new URL(url).pathname;
  if(p.includes('/compare/')){
   assert.equal(p,'/repos/test/test/compare/'+base+'...'+deployed);
   return {ok:true,json:async()=>comparison};
  }
  return m.fetchImpl(url,opt);
 }});
 assert.equal(await client.containsCommit(base,base),true);
 assert.equal(await client.containsCommit(base,deployed),true);
 for(const invalid of [{status:'diverged',behind_by:1},{status:'behind',ahead_by:0,behind_by:1},{merge_base_commit:{sha:sha('b')}},{base_commit:{sha:sha('b')}},{ahead_by:0}]){
  const valid=comparison;comparison={...valid,...invalid};
  assert.equal(await client.containsCommit(base,deployed),false);comparison=valid;
 }
 await assert.rejects(client.containsCommit(base,'main'));
 const offline=createGitHubClient({...config,fetchImpl:async(url,opt)=>new URL(url).pathname.includes('/compare/')?{ok:false,status:404}:m.fetchImpl(url,opt)});
 await assert.rejects(offline.containsCommit(base,deployed));
});
