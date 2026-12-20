import {version as appVersion} from '../package.json';
import {Loading} from './components/Loading';
import React,{useEffect,useState} from 'react';
import type {Session} from '@supabase/supabase-js';
import {editorial,moduleFor} from './schemas/schema';
import {loadState,saveDraft,publishDemo,discard,STORAGE_KEY} from './services/demo.mjs';
import {supabase,api,ApiError,signOutCms,takeAuthNotice} from './services/auth';
import {Editor} from './modules/Editor';
import {Sports} from './modules/Sports';
import {MediaLibrary} from './modules/Media';
import {Roles} from './modules/Roles';
import {LinkManagement} from './modules/LinkManagement';
import {clearMedia} from './services/media';
import {Production} from './modules/Production';
import {PasswordChange} from './components/PasswordChange';
const groups=[['dashboard','Übersicht'],['news','News'],['galleries','Galerien'],['media','Medienverwaltung'],['navigation','Navigation'],['pages','Webseitentexte'],['links','Links'],['teams','Mannschaften'],['sports','Screenshot-Import'],['ranking','Ewige Rangliste'],['link-management','Link Management'],['users','Benutzer & Rollen'],['publications','Veröffentlichungen']];
function Demo(){
 const [page,setPage]=useState('dashboard'),[collection,setCollection]=useState(''),[state,setState]=useState<any>(()=>loadState(localStorage));
 const [status,setStatus]=useState('');
 const store=(next:any)=>{localStorage.setItem(STORAGE_KEY,JSON.stringify(next));setState(next);};
 const save=(key:string,v:any,version:number)=>{const latest=loadState(localStorage);try{store(saveDraft(latest,key,v,version));}catch(e){setStatus(String(e));throw e;}};
 const pub=(key:string,version:number)=>store(publishDemo(loadState(localStorage),key,version));
 const selected=editorial.filter(c=>moduleFor(c)===page);
 const c=selected.find(c=>c.name===collection)||selected[0];
 return <div className="shell"><aside><div className="brand">TTF Laudenbach <small>Content Management System · Demo</small></div><nav>{groups.map(([id,label])=><button key={id} className={page===id?'active':''} onClick={()=>{setPage(id);setCollection('');setStatus('');}}>{label}</button>)}</nav><div className="version">v{appVersion} · {import.meta.env.VITE_BUILD_SHA||'lokal'}</div></aside><main><div className="banner">DEMO · Nur synthetische Daten im Browser · Kein Zugriff auf produktive Systeme <a href="#">Demo verlassen</a></div>{status&&<p role="alert">{status}</p>}{page==='dashboard'?<><h1>Übersicht</h1><p>Funktionale Vorschau des neuen Redaktionssystems.</p><div className="cards">{groups.slice(1).map(([id,label])=><button key={id} className="panel tile" onClick={()=>setPage(id)}>{label}</button>)}</div><div className="panel"><h2>Lokaler Stand</h2><p>{Object.keys(state.drafts).length} Entwürfe · {state.history.length} simulierte Veröffentlichungen</p><button onClick={()=>{if(window.confirm('Alle lokalen Demo-Daten löschen?')){localStorage.removeItem(STORAGE_KEY);localStorage.removeItem('ttf-cms-demo-roles-v1');clearMedia().catch(e=>setStatus(String(e)));setState(loadState(localStorage));}}}>Demo zurücksetzen</button></div></>:c?<>{selected.length>1&&<div className="toolbar panel">{selected.map(x=><button key={x.name} className={c.name===x.name?'chosen':''} onClick={()=>setCollection(x.name)}>{x.label}</button>)}</div>}<Editor key={c.name} collection={c} state={state} onSave={save} onPublish={pub} onDiscard={key=>store(discard(loadState(localStorage),key))}/></>:page==='sports'||page==='ranking'?<Sports key={page} ranking={page==='ranking'} onStage={(k,v)=>save(k,v,state.drafts[k]?.version||0)}/>:page==='media'?<MediaLibrary/>:page==='users'?<Roles/>:page==='link-management'?<LinkManagement state={state} onSave={save} onPublish={pub}/>:page==='publications'?<><h1>Veröffentlichungen</h1><div className="panel"><h2>Entwürfe</h2>{Object.keys(state.drafts).length?Object.keys(state.drafts).map(k=><p key={k}>{k} · Version {state.drafts[k].version}</p>):<p>Keine Entwürfe</p>}<h2>Demo-Verlauf</h2>{state.history.map((h:any,i:number)=><p key={i}>{h.key} · {h.status} · {h.date}</p>)}</div></>:<><h1>{groups.find(g=>g[0]===page)?.[1]}</h1><div className="panel">Dieses Modul ist für die Backend-Anbindung vorgesehen. Noch keine produktive Funktion.</div></>}</main></div>;
}
export default function App(){
 const [demo,setDemo]=useState(location.hash==='#demo'),[session,setSession]=useState<Session|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[message,setMessage]=useState(takeAuthNotice),[profile,setProfile]=useState<any>(null),[signingOut,setSigningOut]=useState(false);
 useEffect(()=>{const hash=()=>setDemo(location.hash==='#demo');window.addEventListener('hashchange',hash);return()=>window.removeEventListener('hashchange',hash);},[]);
 useEffect(()=>{
  if(!supabase)return;
  let alive=true,authEventSeen=false;
  const applySession=(s:Session|null)=>{
   if(!alive)return;
   setSession(s);
   // Same-user refresh/focus events must not unmount the workspace while /me revalidates.
   // Sign-out or account changes still clear the previous user's profile immediately.
   setProfile((p:any)=>s&&p?.profile?.id===s.user.id?p:null);
  };
  const {data}=supabase.auth.onAuthStateChange((_event,s)=>{authEventSeen=true;applySession(s);});
  supabase.auth.getSession().then(({data})=>{if(!authEventSeen)applySession(data.session);}).catch(()=>{});
  return()=>{alive=false;data.subscription.unsubscribe();};
 },[]);
 const logout=(notice='')=>{setSigningOut(true);setProfile(null);setPassword('');void signOutCms(notice);};
 useEffect(()=>{let alive=true;if(session&&!signingOut){api('me').then(p=>{if(!alive)return;if(p.profile?.id===session.user.id)setProfile(p);else logout('Deine Sitzung konnte nicht bestätigt werden. Bitte melde dich erneut an.');}).catch(e=>{if(!alive)return;if(e instanceof ApiError&&(e.status===401||e.status===403)){logout(e.status===403?'Konto nicht freigeschaltet. Bitte Administrator kontaktieren.':'Deine Sitzung ist beendet. Bitte melde dich erneut an.');}else setMessage(e.message);});}return()=>{alive=false;};},[session,signingOut]);
 if(demo)return <Demo/>;
 const client=supabase;
 if(signingOut)return <main className="login"><div className="panel"><Loading label="Du wirst abgemeldet …"/></div></main>;
 if(client&&session&&profile?.profile?.id===session.user.id&&profile.profile.active&&!profile.profile.must_change_password)return <Production key={session.user.id+':'+[...profile.permissions].sort().join('|')} me={profile} onSignOut={()=>logout()} onPasswordChanged={()=>logout('Passwort geändert. Bitte mit dem neuen Passwort anmelden.')}/>;
 return <main className="login"><div className="panel"><h1>TTF Laudenbach Content Management System</h1><p>Redaktionssystem · v{appVersion}</p>{!client?<><p>Supabase ist noch nicht konfiguriert. Produktive Anmeldung und Veröffentlichung sind deaktiviert.</p><a className="button" href="#demo">Lokale Demo öffnen</a></>:session?<>{profile?.profile?.id===session.user.id&&profile.profile.must_change_password?<PasswordChange required pending={Boolean(profile.profile.passwordPending)} onDone={()=>logout('Passwort geändert. Bitte mit dem neuen Passwort anmelden.')}/>:<Loading label="Freigabe und Rechte werden geprüft."/>}<button onClick={()=>logout()}>Abmelden</button></>:<><form onSubmit={async e=>{e.preventDefault();const {error}=await client.auth.signInWithPassword({email,password});setMessage(error?.message||'');setPassword('');}}><label className="field">E-Mail<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field">Passwort<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button>Anmelden</button></form><p>Passwort vergessen? Bitte an den Administrator wenden.</p><a href="#demo">Lokale Demo</a></>}<p role="status">{message}</p></div></main>;
}
