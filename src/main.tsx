import React from 'react';
import {createRoot} from 'react-dom/client';
import './styles/main.css';
const element=document.getElementById('root')!;
// Keep a build marker in the entrypoint checked by the Pages deployment workflow.
element.dataset.build=String(import.meta.env.VITE_BUILD_SHA||'lokal');
const root=createRoot(element);
const local=['localhost','127.0.0.1','[::1]'].includes(window.location.hostname);
if(window.location.protocol!=='https:'&&!local){
 // Do not initialize the Auth SDK or request credentials on an insecure origin.
 root.render(<main className="login panel"><h1>HTTPS-Verbindung erforderlich</h1><p>Die CMS-Anmeldung ist nur über eine verschlüsselte Verbindung verfügbar. Bitte warte gegebenenfalls auf das HTTPS-Zertifikat.</p><a className="button" href="https://cms.ttf-laudenbach.de/">Sichere CMS-Adresse öffnen</a></main>);
}else{
 import('./App').then(({default:App})=>root.render(<App/>)).catch(()=>root.render(<main className="login panel"><h1>CMS konnte nicht geladen werden</h1><p>Bitte Seite neu laden.</p></main>));
}
