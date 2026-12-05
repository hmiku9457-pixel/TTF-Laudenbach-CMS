// Draft edge function: only read-only current-user lookup. No production writes.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
const allowed = new Set(['https://cms.ttf-laudenbach.de','https://hmiku9457-pixel.github.io','http://localhost:5173','http://127.0.0.1:5173']);
Deno.serve(async (req)=>{
 const origin=req.headers.get('origin')||'';
 const headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed.has(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization, apikey, content-type, x-client-info';headers['Access-Control-Allow-Methods']='GET, OPTIONS';}
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!allowed.has(origin))return json({error:'Origin nicht erlaubt'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='GET'||!new URL(req.url).pathname.endsWith('/cms-api/me'))return json({error:'Nicht implementiert'},404);
 try{
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return json({error:'Anmeldung erforderlich'},401);
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!service)return json({error:'Backend nicht eingerichtet'},503);
 const client=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await client.auth.getUser(token);
 if(authError||!auth.user)return json({error:'Ungültige Sitzung'},401);
 const {data:profile,error}=await client.from('profiles').select('id,display_name,active,must_change_password').eq('id',auth.user.id).maybeSingle();
 if(error)return json({error:'Profilprüfung fehlgeschlagen'},500);
 if(!profile?.active)return json({error:'Konto nicht freigeschaltet'},403);
 const {data:permissions,error:permissionError}=await client.rpc('cms_permissions',{p_user:auth.user.id});
 if(permissionError)return json({error:'Rechteprüfung fehlgeschlagen'},500);
 return json({profile,permissions:(permissions||[]).map((p:{code:string})=>p.code),productionWrites:false});
 }catch{return json({error:'Interner Fehler'},500);}
});
