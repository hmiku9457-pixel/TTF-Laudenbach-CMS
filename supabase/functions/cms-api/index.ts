// Draft Edge Function; no GitHub credentials or publication endpoints.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
const allowed = new Set(['https://cms.ttf-laudenbach.de','https://hmiku9457-pixel.github.io','http://localhost:5173','http://127.0.0.1:5173']);
const maxBytes=600000;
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
 if(!((req.method==='GET'&&['me','drafts'].includes(route||''))||(req.method==='POST'&&['drafts','discard-draft'].includes(route||''))))return json({error:'Nicht implementiert'},404);
 try{
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return json({error:'Anmeldung erforderlich'},401);
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!service)return json({error:'Backend nicht eingerichtet'},503);
 const client=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await client.auth.getUser(token);
 if(authError||!auth.user)return json({error:'Ungültige Sitzung'},401);
 const uid=auth.user.id;
 const {data:profile,error}=await client.from('profiles').select('id,display_name,active,must_change_password').eq('id',uid).maybeSingle();
 if(error)return json({error:'Profilprüfung fehlgeschlagen'},500);
 if(!profile?.active)return json({error:'Konto nicht freigeschaltet'},403);
 if(route==='me'){
 const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:uid});
 if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 return json({profile,permissions:(permissions||[]).map((p:{code:string})=>p.code),productionWrites:false});}
 if(profile.must_change_password)return json({error:'Passwortwechsel erforderlich; Administrator kontaktieren'},403);
 if(req.method==='GET'){
 const {data,error}=await client.rpc('cms_list_drafts',{p_user:uid});return error?json({error:'Entwürfe konnten nicht geladen werden'},500):json({drafts:data||[]});}
 let b;try{b=await body(req);}catch{return json({error:'Ungültige oder zu große Anfrage'},400);}
 if(!Number.isSafeInteger(b.expectedVersion)||b.expectedVersion<0)return json({error:'Entwurfsversion erforderlich'},400);
 let result;
 if(route==='drafts'){
 if(typeof b.module!=='string'||typeof b.objectKey!=='string'||typeof b.operation!=='string'||(b.baseRevision!=null&&typeof b.baseRevision!=='string')||!b.content||typeof b.content!=='object'||Array.isArray(b.content))return json({error:'Ungültiger Entwurf'},400);
 result=await client.rpc('cms_save_draft',{p_user:uid,p_module:b.module,p_key:b.objectKey,p_content:b.content,p_operation:b.operation,p_base:b.baseRevision??null,p_version:b.expectedVersion});
 }else{
 if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id))return json({error:'Ungültige ID'},400);
 result=await client.rpc('cms_discard_draft',{p_user:uid,p_id:b.id,p_version:b.expectedVersion});}
 if(result.error){const code=result.error.code;return json({error:code==='40001'?'Versionskonflikt':code==='42501'?'Keine Berechtigung':code==='22023'?'Ungültiger Entwurf':'Entwurf konnte nicht verarbeitet werden'},code==='40001'?409:code==='42501'?403:code==='22023'?400:500);}
 return json({draft:result.data});
 }catch{return json({error:'Interner Fehler'},500);}
});
