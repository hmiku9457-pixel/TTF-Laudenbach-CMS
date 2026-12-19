import {isPublicMediaPath} from './media.mjs';
// The public website already builds galleries exclusively from "albums".
// Extra inactive_albums stays in the source manifest, never in the gallery output.
export function galleryAlbums(data){
 return [...(Array.isArray(data?.albums)?data.albums:[]).map(a=>({...a,active:true})),...(Array.isArray(data?.inactive_albums)?data.inactive_albums:[]).map(a=>({...a,active:false}))];
}
export function splitAlbums(data,albums){
 const clean=({active,...a})=>a;
 const active=albums.filter(a=>a.active!==false).map(clean),inactive=albums.filter(a=>a.active===false).map(clean);
 const next={...data,albums:active};
 if(inactive.length||Object.hasOwn(data||{},'inactive_albums'))next.inactive_albums=inactive;
 return next;
}
export function validateGalleryManifest(data,{privateAllowed=false}={}){
 if(!Array.isArray(data?.albums)||data.inactive_albums!==undefined&&!Array.isArray(data.inactive_albums))throw Error('Galerien: Ungültige Albenliste.');
 const ids=new Set();
 for(const a of galleryAlbums(data)){
  if(typeof a.id!=='string'||!a.id.match(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)||ids.has(a.id)||typeof a.title!=='string'||!a.title.trim()||!Array.isArray(a.images))throw Error('Galerien: Album benötigt eindeutige ID, Titel und Bilderliste.');
  ids.add(a.id);const paths=new Set();
  for(const image of a.images){
   const raw=typeof image==='string'?image:image?.src;let path='';
   try{path=decodeURIComponent(raw||'');}catch{}
   if(privateAllowed&&/^cms-media:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)){}
   else if(!path.startsWith('/assets/images/gallery/')||!isPublicMediaPath(path.slice(1)))throw Error('Galerien: Bild gehört nicht zum veröffentlichten Galerieordner.');
   if(paths.has(path))throw Error('Galerien: Doppelte Bildzuordnung in '+a.title+'.');paths.add(path);
  }
  if(a.image_descriptions!==undefined&&!Array.isArray(a.image_descriptions))throw Error('Galerien: Ungültige Bildbeschreibungen.');
  for(const d of a.image_descriptions||[]){let src='';try{src=decodeURIComponent(d.src||'');}catch{}if(!paths.has(src)||typeof d.alt!=='string'||!d.alt.trim())throw Error('Galerien: Bildbeschreibungen müssen einem Foto zugeordnet sein.');}
 }
}
