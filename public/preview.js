// The fragment contains only a browser-local object URL. Draft contents are
// never transmitted to the static host or embedded in the HTTP request.
const message=document.getElementById('message');
const frame=document.getElementById('preview');
try{
  const source=new URL(decodeURIComponent(location.hash.slice(1)));
  if(source.protocol!=='blob:'||source.origin!==location.origin)throw Error('Ungültige Vorschau');
  fetch(source.href).then(response=>{
    if(!response.ok)throw Error('Vorschau nicht verfügbar');
    return response.blob();
  }).then(blob=>{
    if(blob.type.split(';')[0]!=='text/html')throw Error('Ungültige Vorschau');
    const url=URL.createObjectURL(blob);
    frame.src=url;
    frame.hidden=false;
    message.hidden=true;
    window.addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});
  }).catch(()=>{message.textContent='Die private Vorschau ist nicht mehr verfügbar. Bitte öffne eine neue Simulation aus dem CMS.';});
}catch{
  message.textContent='Die private Vorschau ist nicht mehr verfügbar. Bitte öffne eine neue Simulation aus dem CMS.';
}
