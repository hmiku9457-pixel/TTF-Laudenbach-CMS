import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,verify} from 'node:crypto';import {appJwt,createGitHubClient} from '../supabase/functions/_shared/github-app.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const pem=privateKey.export({type:'pkcs1',format:'pem'});
const sha=c=>c.repeat(40);
test('GitHub app JWT is signed, short-lived, and uses app ID',()=>{const token=appJwt('123',pem,1000);const [header,payload,signature]=token.split('.');assert.equal(JSON.parse(Buffer.from(payload,'base64url')).iss,'123');assert.equal(JSON.parse(Buffer.from(payload,'base64url')).exp,1540);assert.ok(verify('RSA-SHA256',Buffer.from(header+'.'+payload),publicKey,Buffer.from(signature,'base64url')));});
function mock({conflict=false,uncertain=false}={}){const calls=[];let heads=0;const fetchImpl=async(url,opt)=>{const p=new URL(url).pathname,m=opt.method,body=opt.body&&JSON.parse(opt.body);calls.push({p,m,body});let value;
 if(p.includes('/access_tokens'))value={token:'mock',expires_at:'2099-01-01T00:00:00Z'};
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
