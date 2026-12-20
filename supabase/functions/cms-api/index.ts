import {MEDIA_LIMIT,stagedReferences,detectMime,extension,safeFilename,isPublicMediaPath,containsMediaReference} from '../_shared/media.mjs';
// Authenticated CMS API. GitHub credentials remain server-side.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import {createGitHubClient,GitHubAppError,readFailure,writeFailure} from '../_shared/github-app.mjs';
import {resolveTarget,decodeContent} from '../_shared/content-contract.mjs';
import {readSport,sportFields,verifySportBase} from '../_shared/sport-data.mjs';
import {planDrafts,selectionAllowed,readLiveRanking} from '../_shared/publication.mjs';
import {createMediaResolver,canDeleteMedia,planMediaDeletion} from '../_shared/media-publication.mjs';
import {cachedGit,inspectDraft,duplicateTargets,failureStatus} from '../_shared/draft-review.mjs';
import {readRepoRanking,readSourceLinks,draftResultOverlay} from '../_shared/ranking-data.mjs';
import {operationsStatus} from '../_shared/operations.mjs';
import {seedRoster,rosterErrors} from '../_shared/roster.mjs';
// A request-local resolver uses service-only Storage access; no file bytes or signed URLs leave a release preview.
function releaseMedia(client:any,github:any,head:string,uid:string,rights:Set<string>,requirePublish=false){
 return createMediaResolver({github,head,actor:uid,rights,requirePublish,load:async(id:string)=>{
  const {data,error}=await client.from('media_uploads').select('id,owner_id,storage_path,filename,mime_type,size_bytes,status').eq('id',id).maybeSingle();
  if(error)throw Error('Medienprüfung nicht verfügbar.');return data;
 },download:async(row:any)=>{const {data,error}=await client.storage.from('draft-media').download(row.storage_path);if(error||!data)throw Error('Private Mediendatei nicht verfügbar.');return new Uint8Array(await data.arrayBuffer());}});
}
async function cleanupPublishedMedia(client:any,filter:{owner?:string;ids?:string[]}){
 try{
  let q=client.from('media_uploads').select('id,storage_path,owner_id,mime_type').eq('status','published').is('purged_at',null).limit(30);
  if(filter.owner)q=q.eq('owner_id',filter.owner);else if(filter.ids?.length)q=q.in('id',filter.ids);else return;
  const {data,error}=await q;if(error)return;
  const rows=(data||[]).filter((r:any)=>extension(r.mime_type)&&r.storage_path===r.owner_id+'/'+r.id+'.'+extension(r.mime_type));if(!rows.length)return;
  const {error:removed}=await client.storage.from('draft-media').remove(rows.map((r:any)=>r.storage_path));if(!removed)await client.from('media_uploads').update({purged_at:new Date().toISOString()}).in('id',rows.map((r:any)=>r.id)).eq('status','published');
 }catch{/* Retry on the author's next Mediathek load. Git already contains committed files. */}
}
const allowed = new Set(['https://cms.ttf-laudenbach.de','https://hmiku9457-pixel.github.io','http://localhost:5173','http://127.0.0.1:5173']);
const maxBytes=600000;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuidPattern.test(v);
function sessionId(token:string):string|null{
 try{const p=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');const value=JSON.parse(atob(p.padEnd(Math.ceil(p.length/4)*4,'='))).session_id;return isUuid(value)?value:null;}catch{return null;}
}
function temporaryPassword(){const bytes=crypto.getRandomValues(new Uint8Array(24));return 'Aa!'+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function validPassword(value:unknown):value is string{return typeof value==='string'&&value.length>=12&&new TextEncoder().encode(value).length<=72;}

async function body(req:Request){
 if(!(req.headers.get('content-type')||'').includes('application/json'))throw Error('content-type');
 if(!req.body)throw Error('body');
 const reader=req.body.getReader(), chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes){await reader.cancel();throw Error('size');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 const parsed=JSON.parse(new TextDecoder().decode(bytes));if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('body');return parsed;
}
Deno.serve(async (req)=>{
 const origin=req.headers.get('origin')||'';
 const headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed.has(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization, apikey, content-type, x-client-info';headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';}
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!allowed.has(origin))return json({error:'Origin nicht erlaubt'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 const route=new URL(req.url).pathname.split('/cms-api/').pop();
 if(!((req.method==='GET'&&['me','drafts','content','collection','administration','publications','sports','ranking-data','operations','audit','media','media-usage','media-draft-preview','editorial-shell'].includes(route||''))||(req.method==='POST'&&['drafts','discard-draft','admin-mutate','account-create','password-reset','change-password','preview-publication','publish','draft-checks','draft-ready','media-upload','media-mark','media-remove','media-delete-preview','media-delete-publish'].includes(route||''))))return json({error:'Nicht implementiert'},404);
 try{
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return json({error:'Anmeldung erforderlich'},401);
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!service)return json({error:'Backend nicht eingerichtet'},503);
 const client=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await client.auth.getUser(token);
 if(authError||!auth.user)return json({error:'Ungültige Sitzung'},401);
 const uid=auth.user.id;
 const {data:profile,error}=await client.from('profiles').select('id,display_name,active,must_change_password,password_operation_at').eq('id',uid).maybeSingle();
 if(error)return json({error:'Profilprüfung fehlgeschlagen'},500);
 if(!profile?.active)return json({error:'Konto nicht freigeschaltet'},403);
 // Only decode the session claim after Auth has validated the token. Check its current database session.
 const sid=sessionId(token);if(!sid)return json({error:'Sitzung ungültig. Bitte neu anmelden.'},401);
 const {data:sessionCurrent,error:sessionError}=await client.rpc('cms_session_valid',{p_user:uid,p_session:sid});
 if(sessionError)return json({error:'Sitzungsprüfung fehlgeschlagen'},500);
 if(!sessionCurrent)return json({error:'Sitzung beendet. Bitte neu anmelden.'},401);

 if(route==='me'){
 const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
 if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 return json({profile:{id:profile.id,display_name:profile.display_name,active:profile.active,must_change_password:profile.must_change_password,passwordPending:Boolean(profile.password_operation_at&&Date.now()-new Date(profile.password_operation_at).getTime()<300000)},permissions:(permissions||[]).map((p:{code:string})=>p.code),productionWrites:false});}

 if(route==='change-password'){
   let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
   if(typeof b.currentPassword!=='string'||new TextEncoder().encode(b.currentPassword).length>72||!validPassword(b.newPassword)||b.currentPassword===b.newPassword||!auth.user.email)return json({error:'Neues Passwort: mindestens 12 Zeichen, maximal 72 UTF-8-Bytes und nicht das alte Passwort.'},400);
   // Reauthenticate using the current password with a separate non-service client. No password is logged or stored by the CMS.
   const anon=Deno.env.get('SUPABASE_ANON_KEY');if(!anon)return json({error:'Passwortprüfung noch nicht eingerichtet'},503);
   const checkClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data:verified,error:verifyError}=await checkClient.auth.signInWithPassword({email:auth.user.email,password:b.currentPassword});
   if(verifyError||verified.user?.id!==uid)return json({error:'Aktuelles Passwort ist falsch oder die Anmeldung ist nicht mehr gültig'},401);
   // Revoke only the extra verification session, not the user's current session.
   await checkClient.auth.signOut({scope:'local'}).catch(()=>{});
   const {data:operation,error:prep}=await client.rpc('cms_password_prepare',{p_actor:uid,p_target:uid,p_kind:'self',p_revision:null,p_session:sid});
   if(prep||!operation)return json({error:prep?.code==='40001'?'Passwortvorgang läuft bereits. Bitte später erneut versuchen.':'Sitzung ungültig oder Passwortwechsel nicht erlaubt'},prep?.code==='40001'?409:403);
   const {error:updateError}=await client.auth.admin.updateUserById(uid,{password:b.newPassword});
   const {error:finishError}=await client.rpc('cms_password_finish',{p_actor:uid,p_target:uid,p_operation:operation,p_success:!updateError});
   if(updateError||finishError)return json({error:'Passwortwechsel konnte nicht vollständig abgeschlossen werden. Bitte abmelden und erneut anmelden; bei Problemen Administrator kontaktieren.'},500);
   return json({changed:true,signInAgain:true});
 }
 if(profile.must_change_password)return json({error:'Passwortwechsel erforderlich; Administrator kontaktieren'},403);
 if(route==='editorial-shell'){
  const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
  if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
  if(!(permissions||[]).some((p:{code:string})=>['news.read','pages.read'].includes(p.code)))return json({error:'Keine Berechtigung'},403);
  try{
   const git=createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId:Deno.env.get('CMS_GITHUB_APP_ID')||'',installationId:Deno.env.get('CMS_GITHUB_INSTALLATION_ID')||'',privateKey:Deno.env.get('CMS_GITHUB_PRIVATE_KEY')||'',allowWrites:false});
   const revision=await git.head();const paths=['navigation','settings','sponsors','documents'];
   const rows=await Promise.all(paths.map(k=>git.read('content/site/'+k+'.json',revision)));
   if(rows.some(r=>!r))throw Error('Website-Konfiguration fehlt');
   return json(Object.fromEntries(paths.map((k,i)=>[k,JSON.parse(rows[i]!.text)])));
  }catch{return json({error:'Veröffentlichte Seiteneinstellungen nicht verfügbar'},502);}
 }
 if(['media','media-upload','media-usage','media-mark','media-remove','media-draft-preview','media-delete-preview','media-delete-publish'].includes(route||'')){
 const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
 if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 const rights=new Set((permissions||[]).map((p:{code:string})=>p.code));
 if(!rights.has('media.read')||(route==='media-upload'&&!rights.has('media.create')))return json({error:'Keine Medienberechtigung'},403);
 const storage=client.storage.from('draft-media');
 const git=()=>createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId:Deno.env.get('CMS_GITHUB_APP_ID')||'',installationId:Deno.env.get('CMS_GITHUB_INSTALLATION_ID')||'',privateKey:Deno.env.get('CMS_GITHUB_PRIVATE_KEY')||'',allowWrites:false});
 if(route==='media-draft-preview'){
  const id=new URL(req.url).searchParams.get('draftId');if(!isUuid(id))return json({error:'Ungültiger Entwurf'},400);
  const {data:visible,error:e}=await client.rpc('cms_list_drafts',{p_user:uid});if(e)return json({error:'Entwurf nicht verfügbar'},403);
  const draft=(visible||[]).find((d:any)=>d.id===id);if(!draft)return json({error:'Entwurf nicht verfügbar'},403);
  const refs=stagedReferences(draft.content);if(refs.invalid||refs.ids.length>30)return json({error:'Ungültige oder zu viele Medienreferenzen'},400);if(!refs.ids.length)return json({items:[]});
  const {data:rows,error:re}=await client.from('media_uploads').select('id,filename,mime_type,size_bytes,storage_path').in('id',refs.ids).eq('owner_id',draft.owner_id).eq('status','staged');
  if(re||rows?.length!==refs.ids.length)return json({error:'Private Entwurfsmedien nicht verfügbar'},409);
  const signed=await storage.createSignedUrls(rows.map((r:any)=>r.storage_path),900);if(signed.error)return json({error:'Private Vorschauen derzeit nicht verfügbar'},502);
  const urls=new Map((signed.data||[]).map((r:any)=>[r.path,r.signedUrl]));
  return json({items:rows.map((r:any)=>({ref:'cms-media:'+r.id,filename:r.filename,mime_type:r.mime_type,size_bytes:r.size_bytes,private:true,reviewOnly:true,preview:urls.get(r.storage_path)||null}))});
 }
 if(route==='media-delete-preview'||route==='media-delete-publish'){
  let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
  if(typeof b.ref!=='string'||!b.ref.startsWith('/')||!isPublicMediaPath(b.ref.slice(1))||b.ref.length>500)return json({error:'Ungültiger Medienpfad'},400);
  const {data:marks,error:markError}=await client.from('media_deletion_marks').select('owner_id,public_ref,source_blob_sha').eq('public_ref',b.ref).limit(1000);
  if(markError)return json({error:'Löschvormerkung nicht verfügbar'},500);
  const authorized=(marks||[]).filter((m:any)=>canDeleteMedia(rights,uid,m.owner_id));
  const mark=route==='media-delete-publish'?authorized.find((m:any)=>m.owner_id===b.markOwner&&m.source_blob_sha===b.blobSha):authorized.find((m:any)=>m.owner_id===uid)||authorized[0];
  if(!mark)return json({error:'Keine passende Löschvormerkung oder Freigabeberechtigung.'},403);
  const {data:setting,error:se}=await client.from('cms_settings').select('value').eq('key','production_writes_enabled').single();if(se)return json({error:'Publikationskonfiguration nicht verfügbar'},500);
  const enabled=setting.value===true;
  const {data:rows,error:re}=await client.from('drafts').select('operation,content').neq('operation','delete').limit(1000);
  if(re||(rows||[]).length>=1000)return json({error:'Entwurfsverwendungen können nicht vollständig geprüft werden.'},409);
  const github=git();let head,plan;
  try{head=await github.head();plan=await planMediaDeletion(github,head,mark,rows||[]);await github.prepare(plan,head);}catch(e){return json({error:failureStatus(e).reason},409);}
  const config={owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId:Deno.env.get('CMS_GITHUB_APP_ID')||'',installationId:Deno.env.get('CMS_GITHUB_INSTALLATION_ID')||'',privateKey:Deno.env.get('CMS_GITHUB_PRIVATE_KEY')||'',allowWrites:true};
  let writer:ReturnType<typeof createGitHubClient>|undefined;
  if(enabled){try{writer=createGitHubClient(config);await writer.checkWriteAccess();}catch(e){return json({error:writeFailure(e).message},502);}}
  if(route==='media-delete-preview')return json({head,enabled,ref:b.ref,markOwner:mark.owner_id,blobSha:mark.source_blob_sha,files:plan.map((p:any)=>({path:p.path,operation:p.operation}))});
  if(!enabled)return json({error:'Live-Veröffentlichung noch gesperrt'},403);
  if(b.head!==head||!isUuid(b.idempotencyKey))return json({error:'Vorschau veraltet; erneut prüfen'},409);
  const {data:job,error:je}=await client.rpc('cms_begin_media_deletion',{p_user:uid,p_owner:mark.owner_id,p_ref:b.ref,p_encoded:encodeURI(b.ref),p_sha:mark.source_blob_sha,p_head:head,p_idempotency:b.idempotencyKey});
  if(je)return json({error:je.code==='23503'?'Datei wird inzwischen in einem Entwurf verwendet.':je.code==='42501'?'Keine Löschfreigabe.':'Vormerkung geändert oder Veröffentlichung noch offen.'},je.code==='42501'?403:409);
  const {error:fe}=await client.from('publication_files').insert(plan.map((p:any)=>({job_id:job,path:p.path,operation:p.operation,blob_sha:p.baseRevision})));
  let state='failed',commit=null,code=fe?'files_not_recorded':null;
  if(!fe){try{const result=await writer!.commit(plan,head,'CMS: freigegebene Medienlöschung '+job);state=result.state;commit=result.candidateCommit;code=result.errorCode??null;}catch(e){code=writeFailure(e).code;}}
  const {data:finished,error:finishError}=await client.rpc('cms_finish_publication',{p_job:job,p_state:state,p_commit:commit,p_error:code});
  if(finishError||!finished)return json({error:'Veröffentlichungsstatus unklar. Nicht erneut ausführen; Verlauf prüfen.',job},500);
  return json({job,state,commit,errorCode:code});
 }
 if(route==='media-mark'){
  if(!rights.has('media.delete'))return json({error:'Keine Berechtigung zum Vormerken einer Löschung'},403);
  let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
  if(typeof b.ref!=='string'||!b.ref.startsWith('/')||!isPublicMediaPath(b.ref.slice(1))||typeof b.mark!=='boolean'||b.ref.length>500)return json({error:'Ungültiger Medienpfad'},400);
  let blobSha=null;
  if(b.mark){try{const github=git(),items=await github.listMedia(await github.head());blobSha=items.find((x:any)=>x.ref===b.ref)?.blob_sha;if(!blobSha)return json({error:'Bilddatei wurde nicht im öffentlichen Repository gefunden'},404);}catch{return json({error:'GitHub-Prüfung derzeit nicht verfügbar'},502);}}
  const {error:e}=await client.rpc('cms_mark_media_deletion',{p_user:uid,p_ref:b.ref,p_sha:blobSha,p_mark:b.mark});
  if(e)return json({error:'Vormerkung konnte nicht gespeichert werden'},e.code==='42501'?403:500);
  return json({marked:b.mark});
 }
 if(route==='media-remove'){
  if(!rights.has('media.create')&&!rights.has('media.delete'))return json({error:'Keine Berechtigung zum Entfernen privater Uploads'},403);
  let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
  if(typeof b.ref!=='string'||!b.ref.startsWith('cms-media:')||!isUuid(b.ref.slice(10)))return json({error:'Ungültige private Medienreferenz'},400);
  const id=b.ref.slice(10);
  const {data:prepared,error:e}=await client.rpc('cms_prepare_media_removal',{p_user:uid,p_media:id});
  if(e)return json({error:e.code==='23503'?'Das Bild wird noch in einem gespeicherten Entwurf verwendet. Zuerst sämtliche Zuordnungen entfernen und Entwürfe speichern.':e.code==='42501'?'Nur eigene private Uploads dürfen entfernt werden.':'Entfernen konnte nicht vorbereitet werden.'},e.code==='23503'?409:e.code==='42501'?403:500);
  const row=prepared?.[0];if(!row)return json({error:'Entfernung konnte nicht vorbereitet werden'},500);
  if(!row.already_purged){
   const {error:removeError}=await storage.remove([row.storage_path]);if(removeError)return json({error:'Datei ist gesperrt; Storage-Entfernung noch offen. Bitte erneut versuchen.'},502);
   const {error:finishError}=await client.from('media_uploads').update({purged_at:new Date().toISOString()}).eq('id',id).eq('owner_id',uid).eq('status','deleted');
   if(finishError)return json({error:'Datei wurde entfernt; Abschluss noch offen. Bitte erneut versuchen.'},502);
  }
  return json({removed:true});
 }
 if(route==='media-usage'){
  const ref=new URL(req.url).searchParams.get('ref')||'';
  const privateRef=ref.startsWith('cms-media:');
  if(privateRef){if(!isUuid(ref.slice(10)))return json({error:'Ungültige Referenz'},400);const {data:own,error:e}=await client.from('media_uploads').select('id').eq('id',ref.slice(10)).eq('owner_id',uid).maybeSingle();if(e||!own)return json({error:'Keine Berechtigung'},403);}
  else if(!ref.startsWith('/')||!isPublicMediaPath(ref.slice(1))||ref.length>500)return json({error:'Ungültige Referenz'},400);
  // Only own draft names and an aggregate number of other drafts are exposed.
  const {data:rows,error:e}=await client.from('drafts').select('owner_id,module,object_key,content,operation').neq('operation','delete').limit(1000);
  if(e)return json({error:'Entwurfsverwendungen können nicht ermittelt werden'},500);
  const used=(rows||[]).filter(d=>containsMediaReference(d.content,ref));
  const result={ownDrafts:used.filter(d=>d.owner_id===uid).map(d=>({module:d.module,key:d.object_key})),otherDraftCount:used.filter(d=>d.owner_id!==uid).length,draftScanComplete:(rows||[]).length<1000,locations:[] as string[],publicScanComplete:privateRef};
  if(!privateRef){try{const github=git(),usage=await github.mediaUsage(ref,await github.head());result.locations=usage.locations;result.publicScanComplete=usage.complete;}catch{/* Incomplete scan is shown explicitly. */}}
  return json(result);
 }
 if(route==='media'){
  await cleanupPublishedMedia(client,{owner:uid});
  const {data:rows,error:mediaError}=await client.from('media_uploads').select('id,filename,mime_type,size_bytes,storage_path,status,purged_at').eq('owner_id',uid).is('purged_at',null).in('status',['staged','deleted']).order('created_at',{ascending:false}).limit(1000);
  if(mediaError)return json({error:'Medien konnten nicht geladen werden'},500);
  const items:any[]=[];let publicError='';
  const privateRows=rows||[];
  const signed=privateRows.some(r=>r.status==='staged')?await storage.createSignedUrls(privateRows.filter(r=>r.status==='staged').map(r=>r.storage_path),900):{data:[],error:null};
  if(signed.error)publicError='Private Vorschauen derzeit nicht verfügbar.';
  const urls=new Map((signed.data||[]).map((r:any)=>[r.path,r.signedUrl]));
  for(const r of privateRows)items.push({ref:'cms-media:'+r.id,filename:r.filename,mime_type:r.mime_type,size_bytes:r.size_bytes,private:true,removalPending:r.status==='deleted',preview:urls.get(r.storage_path)||null});
  try{
   const github=createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId:Deno.env.get('CMS_GITHUB_APP_ID')||'',installationId:Deno.env.get('CMS_GITHUB_INSTALLATION_ID')||'',privateKey:Deno.env.get('CMS_GITHUB_PRIVATE_KEY')||'',allowWrites:false});
   const published=await github.listMedia(await github.head());
   const {data:marks,error:marksError}=await client.from('media_deletion_marks').select('owner_id,public_ref,source_blob_sha').limit(1000);
   if(marksError)publicError+=(publicError?' ':'')+'Löschvormerkungen konnten nicht geladen werden.';
   else if((marks||[]).length===1000)publicError+=(publicError?' ':'')+'Löschvormerkungen möglicherweise unvollständig.';
   items.push(...published.map((m:any)=>({...m,markedByMe:(marks||[]).some(r=>r.public_ref===m.ref&&r.owner_id===uid),marked:(marks||[]).some(r=>r.public_ref===m.ref),canReleaseDeletion:(marks||[]).some(r=>r.public_ref===m.ref&&r.source_blob_sha===m.blob_sha&&canDeleteMedia(rights,uid,r.owner_id)),markStale:(marks||[]).some(r=>r.public_ref===m.ref&&r.source_blob_sha!==m.blob_sha)})));
  }catch{publicError+=(publicError?' ':'')+'Veröffentlichte Medien konnten nicht geladen werden.';}
  return json({items,publicError});
 }
 const mime=(req.headers.get('content-type')||'').toLowerCase();
 if(!extension(mime)||!req.body)return json({error:'Nur JPEG, PNG, WebP, GIF und PDF erlaubt.'},400);
 if(Number(req.headers.get('content-length'))>MEDIA_LIMIT)return json({error:'Maximal 15 MiB pro Datei.'},413);
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MEDIA_LIMIT){await reader.cancel();return json({error:'Maximal 15 MiB pro Datei.'},413);}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 if(!total||detectMime(bytes)!==mime)return json({error:'Dateiinhalt entspricht nicht dem angegebenen Dateityp.'},400);
 const id=crypto.randomUUID(),path=uid+'/'+id+'.'+extension(mime),filename=safeFilename(new URL(req.url).searchParams.get('name'),mime);
 const {error:uploadError}=await storage.upload(path,bytes.buffer,{contentType:mime,upsert:false,cacheControl:'0'});
 if(uploadError)return json({error:'Datei konnte nicht gespeichert werden.'},502);
 const {error:insertError}=await client.from('media_uploads').insert({id,owner_id:uid,storage_path:path,filename,mime_type:mime,size_bytes:total,status:'staged'});
 if(insertError){await storage.remove([path]);return json({error:'Datei konnte nicht registriert werden.'},500);}
 return json({ref:'cms-media:'+id,filename,mime_type:mime,size_bytes:total,private:true},201);
 }
 if(route==='administration'||route==='admin-mutate'||route==='account-create'||route==='password-reset'){
 const {data:allowedAdmin,error:adminError}=await client.rpc('cms_admin_allowed',{p_actor:uid});
 if(adminError)return json({error:'Administrationsprüfung fehlgeschlagen'},500);
 if(!allowedAdmin)return json({error:'Nur Administratoren dürfen Benutzer und Rollen verwalten'},403);
 if(route==='account-create'||route==='password-reset'){
   let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
   if(!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<1)return json({error:'Bitte Verwaltung neu laden'},400);
   if(route==='account-create'){
     if(typeof b.email!=='string'||b.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)||typeof b.displayName!=='string'||b.displayName.trim().length<1||b.displayName.trim().length>80||!Array.isArray(b.roleIds)||b.roleIds.length<1||b.roleIds.length>100||!b.roleIds.every(isUuid)||b.emailConfirmed!==true)return json({error:'E-Mail, Name, mindestens eine Rolle und manuelle Identitätsbestätigung erforderlich'},400);
     const {data:state,error:stateErr}=await client.rpc('cms_admin_state',{p_actor:uid});
     if(stateErr)return json({error:'Keine Berechtigung'},403);
     if(state.revision!==b.expectedRevision)return json({error:'Verwaltung wurde verändert. Bitte neu laden.'},409);
     if(!b.roleIds.every((id:string)=>state.roles.some((r:{id:string})=>r.id===id)))return json({error:'Unbekannte Rolle'},400);
     const password=temporaryPassword();
     const {data:created,error:createError}=await client.auth.admin.createUser({email:b.email.trim().toLowerCase(),password,email_confirm:true});
     if(createError||!created.user)return json({error:'Konto konnte nicht angelegt werden. E-Mail-Adresse und ggf. bestehendes Konto prüfen.'},409);
     const {data:createdProfile,error:profileError}=await client.rpc('cms_account_create_profile',{p_actor:uid,p_new_user:created.user.id,p_name:b.displayName,p_roles:b.roleIds,p_revision:b.expectedRevision,p_session:sid});
     if(profileError)return json({error:'Auth-Konto angelegt, CMS-Profil nicht bestätigt. Bitte Verwaltung neu laden, Konto freischalten und ein neues temporäres Passwort erzeugen.'},409);
     return json({id:created.user.id,revision:createdProfile.revision,temporaryPassword:password},201);
   }
   if(!isUuid(b.userId)||b.userId===uid)return json({error:'Wähle ein anderes bestehendes Konto. Das eigene Passwort wird über Mein Passwort geändert.'},400);
   const {data:target,error:targetError}=await client.auth.admin.getUserById(b.userId);
   if(targetError||!target.user||!target.user.email)return json({error:'Benutzerkonto nicht gefunden'},404);
   const {data:operation,error:prep}=await client.rpc('cms_password_prepare',{p_actor:uid,p_target:b.userId,p_kind:'reset',p_revision:b.expectedRevision,p_session:sid});
   if(prep||!operation)return json({error:prep?.code==='40001'?'Verwaltung geändert oder Passwortvorgang läuft. Bitte neu laden.':'Passwortreset nicht erlaubt oder Profil fehlt'},prep?.code==='40001'?409:403);
   const password=temporaryPassword();
   const {error:updateError}=await client.auth.admin.updateUserById(b.userId,{password});
   const {error:finishError}=await client.rpc('cms_password_finish',{p_actor:uid,p_target:b.userId,p_operation:operation,p_success:!updateError});
   if(updateError||finishError)return json({error:'Passwortreset nicht vollständig abgeschlossen. Konto bleibt eingeschränkt; später erneut zurücksetzen.'},500);
   return json({id:b.userId,temporaryPassword:password});
 }

 if(route==='administration'){
   const {data:state,error:stateError}=await client.rpc('cms_admin_state',{p_actor:uid});
   if(stateError)return json({error:stateError.code==='42501'?'Keine Berechtigung':'Verwaltung konnte nicht geladen werden'},stateError.code==='42501'?403:500);
   // Only the fields needed for administration leave the trusted backend.
   const users: {id:string;email:string;confirmed:boolean;createdAt:string}[]=[];
   for(let page=1;page<=10;page++){
     const {data,error}=await client.auth.admin.listUsers({page,perPage:100});
     if(error)return json({error:'Benutzerkonten konnten nicht geladen werden'},500);
     users.push(...data.users.map(u=>({id:u.id,email:u.email||'',confirmed:Boolean(u.email_confirmed_at),createdAt:u.created_at})));
     if(data.users.length<100)break;
     if(page===10)return json({error:'Zu viele Konten für die aktuelle Verwaltungsansicht'},503);
   }
   return json({...state,users});
 }
 let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
 if(!['role-save','role-delete','user-save'].includes(b.command)||!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<1||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))return json({error:'Ungültige Verwaltungsänderung'},400);
 if(b.command==='user-save'){
   if(typeof b.payload.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.payload.id)||typeof b.payload.active!=='boolean')return json({error:'Ungültiges Benutzerkonto'},400);
   const {data,error}=await client.auth.admin.getUserById(b.payload.id);
   if(error||!data?.user)return json({error:'Benutzerkonto nicht gefunden'},404);
   if(b.payload.active&&!data.user.email_confirmed_at)return json({error:'E-Mail-Adresse muss vor der Freischaltung bestätigt sein'},400);
 }
 const {data,error}=await client.rpc('cms_admin_mutate',{p_actor:uid,p_command:b.command,p_payload:b.payload,p_revision:b.expectedRevision});
 if(error){const code=error.code;return json({error:code==='40001'?'Verwaltung wurde verändert. Bitte neu laden.':code==='42501'?'Geschützte Änderung nicht erlaubt':code==='23503'?'Rolle ist zugewiesen oder Konto existiert nicht':code==='22023'?'Ungültige Angaben oder Berechtigungen':'Verwaltungsänderung fehlgeschlagen'},code==='40001'?409:code==='42501'?403:code==='23503'?409:code==='22023'?400:code==='23503'?409:500);}
 return json(data);
 }

 if(route==='audit'||route==='operations'){
  const {data:perms,error:pe}=await client.rpc('cms_permissions',{p_user:uid});
  if(pe)return json({error:'Rechteprüfung fehlgeschlagen'},500);
  const rights=new Set<string>((perms||[]).map((p:{code:string})=>p.code));
  if(route==='audit'){
   if(!rights.has('audit.read'))return json({error:'Keine Berechtigung'},403);
   const params=new URL(req.url).searchParams,before=params.get('before'),group=params.get('group')||'all';
   if((before!==null&&(!/^\d+$/.test(before)||!Number.isSafeInteger(Number(before))))||!['all','draft','publication','administration','import'].includes(group))return json({error:'Ungültiger Filter'},400);
   const {data,error}=await client.rpc('cms_audit_page',{p_user:uid,p_before:before===null?null:Number(before),p_group:group});
   if(error)return json({error:error.code==='42501'?'Keine Berechtigung':'Aktivitäten konnten nicht geladen werden'},error.code==='42501'?403:500);
   const items=(data||[]).slice(0,50);return json({items,next:(data||[]).length>50?items.at(-1)?.id:null});
  }
  const visible=['results','tables','schedules','ranking','teams'].some(m=>rights.has(m+'.read'))||rights.has('audit.read')||rights.has('publications.read');
  if(!visible)return json({imports:[],dataUpdates:[],website:null});
  const appId=Deno.env.get('CMS_GITHUB_APP_ID'),installationId=Deno.env.get('CMS_GITHUB_INSTALLATION_ID'),privateKey=Deno.env.get('CMS_GITHUB_PRIVATE_KEY');
  if(!appId||!installationId||!privateKey)return json({error:'GitHub nicht eingerichtet'},503);
  try{const git=createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId,installationId,privateKey});return json(await operationsStatus(git,rights));}
  catch{return json({error:'Betriebsstatus nicht verfügbar'},502);}
 }
 if(route==='draft-checks'||route==='draft-ready'){
  let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
  const requested=route==='draft-ready'?[{id:b.id,version:b.expectedVersion}]:b.items;
  if(!Array.isArray(requested)||requested.length<1||requested.length>20||requested.some((x:any)=>!isUuid(x.id)||!Number.isSafeInteger(x.version)||x.version<1)||new Set(requested.map((x:any)=>x.id)).size!==requested.length)return json({error:'Ungültige Entwurfsauswahl'},400);
  const {data:visible,error:ve}=await client.rpc('cms_list_drafts',{p_user:uid});
  if(ve)return json({error:'Entwürfe konnten nicht geladen werden'},500);
  const ds=(visible||[]).filter((d:any)=>requested.some((x:any)=>x.id===d.id));
  if(ds.length!==requested.length)return json({error:'Entwurf nicht verfügbar'},403);
  if(ds.some((d:any)=>!requested.some((x:any)=>x.id===d.id&&x.version===d.version)))return json({error:'Entwurf wurde geändert. Bitte aktualisieren.'},409);
  if(route==='draft-ready'){
   const d=ds[0];if(d.owner_id!==uid||typeof b.ready!=='boolean')return json({error:'Nur der Autor darf den Status ändern'},403);
   // Withdrawal requires no network read; approving always checks current source.
   if(!b.ready){const {data,error}=await client.rpc('cms_set_draft_readiness',{p_user:uid,p_id:d.id,p_version:d.version,p_ready:false});return error?json({error:'Statusänderung nicht erlaubt oder Versionskonflikt'},409):json({draft:data});}
  }
  const appId=Deno.env.get('CMS_GITHUB_APP_ID'),installationId=Deno.env.get('CMS_GITHUB_INSTALLATION_ID'),privateKey=Deno.env.get('CMS_GITHUB_PRIVATE_KEY');
  if(!appId||!installationId||!privateKey)return json({error:'GitHub nicht eingerichtet'},503);
  const git=cachedGit(createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId,installationId,privateKey}));
  const head=await git.head();
  const {data:mediaPermissions,error:mpe}=await client.rpc('cms_permissions',{p_user:uid});if(mpe)return json({error:'Rechteprüfung fehlgeschlagen'},500);
  const mediaRights=new Set<string>((mediaPermissions||[]).map((p:{code:string})=>p.code));
  const checks=await Promise.all(ds.map((d:any)=>inspectDraft(git,head,d,releaseMedia(client,git,head,uid,mediaRights))));
  if(route==='draft-checks')return json({head,checks});
  if(!['editing','ready'].includes(checks[0].status))return json({error:checks[0].reason,checks},409);
  const d=ds[0];const {data,error}=await client.rpc('cms_set_draft_readiness',{p_user:uid,p_id:d.id,p_version:d.version,p_ready:true});
  return error?json({error:'Statusänderung nicht erlaubt oder Versionskonflikt'},409):json({draft:data});
 }
 if(route==='publications'||route==='preview-publication'||route==='publish'){
 const {data:perms,error:pe}=await client.rpc('cms_permissions',{p_user:uid});
 if(pe)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 const rights=new Set<string>((perms||[]).map((p:{code:string})=>p.code));
 const {data:setting,error:se}=await client.from('cms_settings').select('value').eq('key','production_writes_enabled').single();
 if(se)return json({error:'Publikationskonfiguration nicht verfügbar'},500);
 const enabled=setting.value===true;
 if(route==='publications'){
   // A later production build can include a CMS commit plus generated follow-up commits.
   // Never infer live status from repository main or workflow success alone.
   let live=null;try{const r=await fetch('https://www.ttf-laudenbach.de/cms-stand.json',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)});if(r.ok){const m=await r.json();if(m.mode==='production'&&/^[a-f0-9]{40}$/.test(m.commit))live={commit:m.commit,mode:m.mode};}}catch{/* Unknown live status is not a successful publication. */}
   if(live){const {error}=await client.rpc('cms_mark_publication_live',{p_commit:live.commit});if(error)return json({error:'Live-Status konnte nicht gespeichert werden'},500);}
   const loadJobs=()=>{
    let q=client.from('publication_jobs').select('id,actor_id,state,base_revision,commit_sha,error_code,created_at,updated_at').order('created_at',{ascending:false}).limit(100);
    if(!rights.has('publications.read'))q=q.eq('actor_id',uid);
    return q;
   };
   const initial=await loadJobs();if(initial.error)return json({error:'Verlauf konnte nicht geladen werden'},500);
   let data=initial.data||[],runs:any[]=[];
   if(data.some((j:any)=>j.state==='committed')){
    try{
     const git=createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId:Deno.env.get('CMS_GITHUB_APP_ID')!,installationId:Deno.env.get('CMS_GITHUB_INSTALLATION_ID')!,privateKey:Deno.env.get('CMS_GITHUB_PRIVATE_KEY')!});
     if(live){
      const deployed=live.commit;
      const pending=[...new Set<string>(data.filter((j:any)=>j.state==='committed'&&/^[a-f0-9]{40}$/.test(j.commit_sha)).map((j:any)=>j.commit_sha))];
      let changed=false;
      // Small batches limit parallel API requests. Failed comparisons remain pending.
      for(let i=0;i<pending.length;i+=5){
       const confirmed=await Promise.all(pending.slice(i,i+5).map(async commit=>({commit,included:await git.containsCommit(commit,deployed).catch(()=>false)})));
       for(const entry of confirmed)if(entry.included){
        const {error}=await client.rpc('cms_mark_publication_live',{p_commit:entry.commit});
        if(error)return json({error:'Live-Status konnte nicht gespeichert werden'},500);
        changed=true;
       }
      }
      if(changed){const refreshed=await loadJobs();if(refreshed.error)return json({error:'Verlauf konnte nicht geladen werden'},500);data=refreshed.data||[];}
     }
     if(data.some((j:any)=>j.state==='committed'))runs=(await Promise.all(['deploy-pages.yml','ranglisten-screenshot-import.yml'].map(n=>git.workflowRuns(n,30).catch(()=>[])))).flat();
    }catch{/* Failed repository verification never marks a job as live. */}
   }
   let last=client.from('publication_jobs').select('id,commit_sha,updated_at').eq('state','published').order('updated_at',{ascending:false}).limit(1);
   if(!rights.has('publications.read'))last=last.eq('actor_id',uid);
   const {data:lastPublished,error:lastError}=await last;if(lastError)return json({error:'Verlauf konnte nicht geladen werden'},500);
   return json({enabled,live,lastPublished:lastPublished?.[0]||null,jobs:(data||[]).map((j:any)=>{const run=runs.find(r=>r.head===j.commit_sha);return {...j,liveVerified:j.state==='published',deploymentStatus:run?.conclusion||run?.status||null,deploymentRunId:run?.id||null};})});
 }
 let b;try{b=await body(req);}catch{return json({error:'Ungültige Anfrage'},400);}
 if(!Array.isArray(b.items)||b.items.length<1||b.items.length>20||b.items.some((x:any)=>!isUuid(x.id)||!Number.isSafeInteger(x.version)||x.version<1)||new Set(b.items.map((x:any)=>x.id)).size!==b.items.length)return json({error:'Ungültige Entwurfsauswahl'},400);
 const {data:ds,error:de}=await client.from('drafts').select('*').in('id',b.items.map((x:any)=>x.id));
 if(de)return json({error:'Entwürfe konnten nicht geladen werden'},500);
 if(ds.length!==b.items.length||ds.some((d:any)=>!selectionAllowed(d,uid,rights)))return json({error:'Keine Freigabeberechtigung'},403);
 if(ds.some((d:any)=>!b.items.some((x:any)=>x.id===d.id&&x.version===d.version)))return json({error:'Versionskonflikt',checks:ds.filter((d:any)=>!b.items.some((x:any)=>x.id===d.id&&x.version===d.version)).map((d:any)=>({id:d.id,status:'conflict',reason:d.object_key+': Entwurf wurde geändert.'}))},409);
 if(ds.some((d:any)=>!d.ready_for_publication))return json({error:'Nicht alle Entwürfe sind zur Freigabe bereit.',checks:ds.filter((d:any)=>!d.ready_for_publication).map((d:any)=>({id:d.id,status:'editing',reason:'Nicht zur Freigabe bereitgestellt.'}))},409);
 const appId=Deno.env.get('CMS_GITHUB_APP_ID'),installationId=Deno.env.get('CMS_GITHUB_INSTALLATION_ID'),privateKey=Deno.env.get('CMS_GITHUB_PRIVATE_KEY');
 if(!appId||!installationId||!privateKey)return json({error:'GitHub nicht eingerichtet'},503);
 const config={owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId,installationId,privateKey};
 const github=cachedGit(createGitHubClient({...config,allowWrites:false}));
 let head,plan;
 const duplicates=duplicateTargets(ds);if(duplicates.length)return json({error:'Mehrere Entwürfe für dasselbe Inhaltsobjekt ausgewählt.',checks:duplicates},409);
 try{
 head=await github.head();const resolver=releaseMedia(client,github,head,uid,rights,true);const checks=await Promise.all(ds.map((d:any)=>inspectDraft(github,head,d,resolver)));
 if(checks.some(c=>c.status!=='ready'))return json({error:'Mindestens ein Entwurf kann nicht veröffentlicht werden.',checks},409);
 try{plan=await planDrafts(github,head,ds,resolver);await github.prepare(plan,head);}
 catch(e){const failure=failureStatus(e);return json({error:'Sammelprüfung: '+failure.reason,checks:checks.map(c=>{const ids=(e as any)?.draftIds;const ranking=ds.some((d:any)=>d.module==='ranking');const affected=ids?.includes(c.id)||ranking||(!ids&&!ranking&&checks.some(other=>other.id!==c.id&&c.files?.some(f=>f!=='content/site/sport-overrides.json'&&other.files?.includes(f))));return {...c,status:affected?'conflict':c.status,reason:affected?failure.reason:'Einzelprüfung bestanden; keine eindeutige Konfliktzuordnung.'};})},409);}
 }catch(e){return json({error:failureStatus(e).reason},409);}
 // Confirm that the installation actually grants Contents write before starting any publication job.
 // The preview remains read-only against the website repository.
 let writer:ReturnType<typeof createGitHubClient>|undefined;
 if(enabled){
  try{writer=createGitHubClient({...config,allowWrites:true});await writer.checkWriteAccess();}
  catch(e){const failure=writeFailure(e);return json({error:failure.message,code:failure.code},502);}
 }
 if(route==='preview-publication')return json({head,enabled,files:plan.map((p:any)=>({path:p.path,operation:p.operation,media:p.binary===true}))});
 if(!enabled)return json({error:'Live-Veröffentlichung noch gesperrt'},403);
 if(b.head!==head||!isUuid(b.idempotencyKey))return json({error:'Vorschau veraltet; erneut prüfen'},409);
 const {data:job,error:je}=await client.rpc('cms_begin_publication',{p_user:uid,p_items:b.items,p_head:head,p_idempotency:b.idempotencyKey});
 if(je)return json({error:je.code==='42501'?'Keine Freigabe':'Versionskonflikt oder offene Veröffentlichung'},je.code==='42501'?403:409);
 // Once a job exists, no blind retries. Persist the files before making a repository change.
 const {error:fe}=await client.from('publication_files').insert(plan.map((p:any)=>({job_id:job,path:p.path,operation:p.operation,blob_sha:p.blobSha??null})));
 let state='failed',commit=null,code=fe?'files_not_recorded':null;
 if(!fe){try{
    const result=await writer!.commit(plan,head,'CMS: redaktionelle Freigabe '+job);
    state=result.state;commit=result.candidateCommit;code=result.errorCode??null;
 }catch(e){code=writeFailure(e).code;}}
 const {data:finished,error:finishError}=await client.rpc('cms_finish_publication',{p_job:job,p_state:state,p_commit:commit,p_error:code});
 if(finishError||!finished)return json({error:'Veröffentlichungsstatus unklar. Nicht erneut ausführen; Verlauf prüfen.',job},500);
 if(state==='committed')await cleanupPublishedMedia(client,{ids:[...new Set<string>(ds.flatMap((d:any)=>stagedReferences(d.content).ids))]});
 return json({job,state,commit,errorCode:code});
 }
 if(route==='sports'||route==='ranking-data'){
 const module=route==='ranking-data'?'ranking':new URL(req.url).searchParams.get('module')||'';
 if(module!=='ranking'&&!Object.hasOwn(sportFields,module))return json({error:'Ungültiges Sportmodul'},400);
 const {data:perms,error:pe}=await client.rpc('cms_permissions',{p_user:uid});
 if(pe||!(perms||[]).some((p:{code:string})=>p.code===module+'.read'))return json({error:'Keine Berechtigung'},403);
 const appId=Deno.env.get('CMS_GITHUB_APP_ID'),installationId=Deno.env.get('CMS_GITHUB_INSTALLATION_ID'),privateKey=Deno.env.get('CMS_GITHUB_PRIVATE_KEY');
 if(!appId||!installationId||!privateKey)return json({error:'GitHub nicht eingerichtet'},503);
 try{const git=cachedGit(createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId,installationId,privateKey}));const head=await git.head();
 if(module==='ranking'){
  const ranking=await readRepoRanking(git,head);
  let resultDraft;
  if((perms||[]).some((p:{code:string})=>p.code==='results.read')){
   const {data:visible,error}=await client.rpc('cms_list_drafts',{p_user:uid});
   if(!error)resultDraft=(visible||[]).find((d:any)=>d.owner_id===uid&&d.module==='results'&&d.object_key==='results:batch');
  }
  if(resultDraft&&resultDraft.base_revision!==head){
   try{await verifySportBase(git,head,resultDraft);resultDraft={...resultDraft,base_revision:head};}catch{/* Incompatible result drafts stay excluded from ranking. */}
  }
  return json({head,ranking,resultOverlay:draftResultOverlay(ranking,head,resultDraft)});
 }
 const requestedDraft=new URL(req.url).searchParams.get('draftId');
 let draftCheck;
 if(requestedDraft){
  if(!isUuid(requestedDraft))return json({error:'Ungültiger Entwurf'},400);
  const {data:visible,error}=await client.rpc('cms_list_drafts',{p_user:uid});
  if(error)return json({error:'Entwürfe konnten nicht geladen werden'},500);
  const d=(visible||[]).find((d:any)=>d.id===requestedDraft&&d.module===module);
  if(!d)return json({error:'Entwurf nicht verfügbar'},403);
  if(d.base_revision!==head)draftCheck=await inspectDraft(git,head,d);
 }
 return json({...await readSport(git,head,module),draftCheck});}catch{return json({error:'Sportdaten konnten nicht geladen werden'},502);}
 }
 if(route==='content'||route==='collection'){
 const urlParams=new URL(req.url).searchParams;
 const module=urlParams.get('module')||'',key=urlParams.get('key')||'';
 const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
 if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 if(!(permissions||[]).some((p:{code:string})=>p.code===module+'.read'))return json({error:'Keine Berechtigung'},403);
 let target:string|null=null;
 if(route==='content'){try{target=resolveTarget(module,key);}catch{return json({error:'Ungültiges Objekt'},400);}}
 else if(!((module==='news'&&key==='news')||(module==='pages'&&key==='custom_pages')))return json({error:'Ungültige Sammlung'},400);
 const appId=Deno.env.get('CMS_GITHUB_APP_ID'),installationId=Deno.env.get('CMS_GITHUB_INSTALLATION_ID'),privateKey=Deno.env.get('CMS_GITHUB_PRIVATE_KEY');
 if(!appId||!installationId||!privateKey)return json({error:'GitHub-Leseanbindung noch nicht eingerichtet'},503);
 // Only a read-scoped token is requested; repository writes remain disabled.
 try{
   const github=createGitHubClient({owner:'hmiku9457-pixel',repo:'TTF-Laudenbach',appId,installationId,privateKey,allowWrites:false});
   const revision=await github.head();
   if(route==='collection')return json({items:await github.listCollection(key,revision),revision});
   const source=await github.read(target!,revision);
   const sourceSeeds=module==='link-management'?await readSourceLinks(github,revision):undefined;
   if(!source)return json({exists:false,baseRevision:null,headRevision:revision,content:sourceSeeds?{sources:sourceSeeds}:{},sourceSeeds,body:''});
   let decoded;try{decoded=decodeContent(target!,source.text);}catch{throw new GitHubAppError('content_format');}
   if(module==='teams'&&key==='teams:single'){
     try{
       const [adult,youth]=await Promise.all([github.read('assets/data/spielerHerren.json',revision),github.read('assets/data/spielerJugend19.json',revision)]);
       if(!adult||!youth)throw Error('Missing roster');
       if(decoded.content.roster){decoded.content.roster.sourceRevisions={adult:adult.sha,youth:youth.sha};return json({exists:true,baseRevision:source.sha,headRevision:revision,...decoded});}
       const rosterSeed=seedRoster(decoded.content,JSON.parse(adult.text),JSON.parse(youth.text),{adult:adult.sha,youth:youth.sha});
       return json({exists:true,baseRevision:source.sha,headRevision:revision,...decoded,rosterSeed});
     }catch{throw new GitHubAppError('content_format');}
   }
   return json({exists:true,baseRevision:source.sha,headRevision:revision,...decoded,sourceSeeds});
 }catch(err){
   const failure=readFailure(err);
   // Explicit allowlisted diagnostic only: no exception body, private key, token, or content.
   console.warn(JSON.stringify({event:'cms.github.read.failure',stage:failure.stage,status:failure.status}));
   return json({error:failure.message,code:'github_'+failure.stage},502);
 }
 }
 if(req.method==='GET'){
 const {data,error}=await client.rpc('cms_list_drafts',{p_user:uid});if(error)return json({error:'Entwürfe konnten nicht geladen werden'},500);
 const ids=[...new Set<string>((data||[]).map((d:any)=>d.owner_id))];const authors=ids.length?await client.from('profiles').select('id,display_name').in('id',ids):{data:[]};
 const names=new Map((authors.data||[]).map((p:any)=>[p.id,p.display_name]));return json({drafts:(data||[]).map((d:any)=>({...d,author_name:names.get(d.owner_id)||'Unbekannter Autor'}))});}
 let b;try{b=await body(req);}catch{return json({error:'Ungültige oder zu große Anfrage'},400);}
 if(!Number.isSafeInteger(b.expectedVersion)||b.expectedVersion<0)return json({error:'Entwurfsversion erforderlich'},400);
 let result;
 if(route==='drafts'){
 if(typeof b.module!=='string'||typeof b.objectKey!=='string'||typeof b.operation!=='string'||(b.baseRevision!=null&&typeof b.baseRevision!=='string')||!b.content||typeof b.content!=='object'||Array.isArray(b.content))return json({error:'Ungültiger Entwurf'},400);
 const refs=stagedReferences(b.content);
 if(refs.has&&b.operation!=='delete'){
  if(refs.invalid||refs.ids.length>200)return json({error:'Ungültige private Medienreferenzen'},400);
  const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
  if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
  if(!(permissions||[]).some((p:{code:string})=>p.code==='media.read'))return json({error:'Keine Medienberechtigung'},403);
  const {data:files,error:mediaError}=await client.from('media_uploads').select('id').in('id',refs.ids).eq('owner_id',uid).eq('status','staged');
  if(mediaError||files?.length!==refs.ids.length)return json({error:'Eine private Mediendatei fehlt oder gehört einem anderen Benutzer.'},400);
 }
 if(b.module==='teams'&&b.content.roster!==undefined&&rosterErrors(b.content.roster).length)return json({error:'Ungültige Mannschaftsmeldung: '+rosterErrors(b.content.roster).join(' ')},400);
 if(b.importSource!==undefined&&b.importSource!=='screenshot-text')return json({error:'Ungültige Importquelle'},400);
 result=await client.rpc(b.importSource==='screenshot-text'?'cms_save_import_draft':'cms_save_draft',{p_user:uid,p_module:b.module,p_key:b.objectKey,p_content:b.content,p_operation:b.operation,p_base:b.baseRevision??null,p_version:b.expectedVersion});
 }else{
 if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id))return json({error:'Ungültige ID'},400);
 result=await client.rpc('cms_discard_draft',{p_user:uid,p_id:b.id,p_version:b.expectedVersion});}
 if(result.error){const code=result.error.code;return json({error:code==='40001'?'Versionskonflikt':code==='42501'?'Keine Berechtigung':code==='22023'?'Ungültiger Entwurf':code==='23503'?'Eine Mediendatei wurde entfernt oder zur Löschung gesperrt. Bitte Zuordnung korrigieren.':'Entwurf konnte nicht verarbeitet werden'},code==='40001'?409:code==='42501'?403:code==='22023'?400:code==='23503'?409:500);}
 return json({draft:result.data});
 }catch{return json({error:'Interner Fehler'},500);}
});
