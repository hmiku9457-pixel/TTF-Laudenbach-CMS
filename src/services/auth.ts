import {createClient} from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase=url&&key?createClient(url,key,{auth:{flowType:'pkce'}}):null;
export async function api(path:string,body?:unknown){
 if(!supabase)throw Error('Supabase noch nicht konfiguriert');
 const {data,error}=await supabase.auth.getSession();if(error||!data.session)throw Error('Nicht angemeldet');
 const r=await fetch(url+'/functions/v1/cms-api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:key,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const result=await r.json();if(!r.ok)throw Error(result.error||'API-Fehler '+r.status);return result;
}
