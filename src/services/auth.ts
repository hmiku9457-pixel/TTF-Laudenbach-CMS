import {createClient} from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// Match the SDK's existing default key so sessions from earlier CMS builds still work.
const storageKey=url?'sb-'+new URL(url).hostname.split('.')[0]+'-auth-token':'';
const noticeKey='ttf-cms-auth-notice';
export const supabase=url&&key?createClient(url,key,{auth:{flowType:'pkce',storageKey}}):null;

export class ApiError extends Error {
 constructor(message:string,public readonly status:number,public readonly details?:any){super(message);this.name='ApiError';}
}

export function takeAuthNotice(){
 try{const message=sessionStorage.getItem(noticeKey)||'';sessionStorage.removeItem(noticeKey);return message;}catch{return '';}
}

let logoutTask:Promise<void>|null=null;
export function signOutCms(notice=''):Promise<void>{
 if(logoutTask)return logoutTask;
 logoutTask=(async()=>{
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
     if(supabase){
       // The pinned SDK can return {error} without emitting SIGNED_OUT. A slow or
       // revoked session must never prevent this browser from returning to login.
       await Promise.race([
         supabase.auth.signOut({scope:'local'}),
         new Promise<void>(resolve=>{timer=setTimeout(resolve,3000);})
       ]);
     }
   }catch{/* Local cleanup is still required. */}
   finally{
     clearTimeout(timer);
     // Remove only this project's auth storage, never all origin data (other CMS/demo data).
     if(storageKey)try{localStorage.removeItem(storageKey);localStorage.removeItem(storageKey+'-code-verifier');}catch{/* Memory-only SDK storage is cleared by reload. */}
     try{if(notice)sessionStorage.setItem(noticeKey,notice);else sessionStorage.removeItem(noticeKey);}catch{/* Notice is optional. */}
     // A fresh app/SDK instance also removes stale in-memory session and profile state.
     window.location.replace(window.location.pathname+window.location.search);
   }
 })();
 return logoutTask;
}
export async function api(path:string,body?:unknown){
 if(!supabase)throw Error('Supabase noch nicht konfiguriert');
 const {data,error}=await supabase.auth.getSession();if(error||!data.session)throw new ApiError('Nicht angemeldet',401);
 const r=await fetch(url+'/functions/v1/cms-api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:key,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const result=await r.json().catch(()=>({}));if(!r.ok)throw new ApiError(result.error||result.message||'API-Fehler '+r.status,r.status,result);return result;
}

export async function uploadMediaFile(file:File){
 if(!supabase)throw Error('Supabase noch nicht konfiguriert');
 const {data,error}=await supabase.auth.getSession();if(error||!data.session)throw new ApiError('Nicht angemeldet',401);
 const r=await fetch(url+'/functions/v1/cms-api/media-upload?name='+encodeURIComponent(file.name),{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:key,'Content-Type':file.type},body:file});
 const result=await r.json().catch(()=>({}));if(!r.ok)throw new ApiError(result.error||result.message||'Upload-Fehler '+r.status,r.status,result);return result;
}
