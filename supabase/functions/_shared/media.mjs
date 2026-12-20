// Media references are stable identifiers, never signed URLs or embedded file bytes.
export const MEDIA_LIMIT=15*1024*1024;
const prefix='cms-media:';
const refPattern=/cms-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-z-])/gi;
export function stagedReferences(value){
 const serialized=JSON.stringify(value)||'';
 const refs=[...serialized.matchAll(refPattern)].map(m=>m[1].toLowerCase());
 const signed=/storage\/v1\/(?:object|render\/image)\/sign\/draft-media/i.test(serialized);
 const invalid=signed||(serialized.match(/cms-media:/gi)||[]).length!==refs.length;
 return {ids:[...new Set(refs)],invalid,has:signed||serialized.toLowerCase().includes(prefix)};
}
export const isPublicMediaPath=path=>typeof path==='string'&&!path.includes('\\')&&!path.split('/').some(s=>s==='.'||s==='..'||!s)&&(/^(assets\/images\/).+\.(jpe?g|png|gif|webp)$/i.test(path)||/^pages\/dokumente\/.+\.pdf$/i.test(path));
export const publicCatalog=tree=>tree.filter(x=>x.type==='blob'&&isPublicMediaPath(x.path)).map(x=>({ref:'/'+x.path,filename:x.path.split('/').at(-1),mime_type:/\.pdf$/i.test(x.path)?'application/pdf':'image/'+(/\.jpe?g$/i.test(x.path)?'jpeg':x.path.split('.').at(-1).toLowerCase()),size_bytes:x.size||0,blob_sha:x.sha||null,private:false}));
export function detectMime(b){
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'image/png';
 const s=String.fromCharCode(...b.slice(0,12));
 if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'image/webp';
 if(s.startsWith('GIF87a')||s.startsWith('GIF89a'))return 'image/gif';
 if(s.startsWith('%PDF-'))return 'application/pdf';
 return '';
}
export const extension=mime=>({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','application/pdf':'pdf'})[mime];
export function safeFilename(raw,mime){
 const base=String(raw||'Datei').split(/[\/\\]/).at(-1).replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N}_. -]/gu,'_').trim().slice(0,120)||'Datei';
 return base+'.'+extension(mime);
}

// Conservative usage detection: exact path, percent-encoded path and relative
// filenames. An apparent hit is safe to overreport; absence is not a deletion approval.
export function containsMediaReference(value,ref){
 const serialized=typeof value==='string'?value:JSON.stringify(value)||'';
 if(ref.startsWith('cms-media:'))return stagedReferences(value).ids.includes(ref.slice(10).toLowerCase());
 if(!isPublicMediaPath(ref.slice(1)))return false;
 const basename=ref.split('/').at(-1).toLowerCase();
 const managed=/\/cms\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-/i.exec(ref);
 if(managed&&stagedReferences(value).ids.includes(managed[1].toLowerCase()))return true;
 let decoded=serialized;try{decoded=decodeURIComponent(serialized);}catch{}
 return [serialized,decoded].map(s=>s.toLowerCase()).some(s=>s.includes(ref.toLowerCase())||s.includes(ref.slice(1).toLowerCase())||s.includes(encodeURI(ref).toLowerCase())||Boolean(basename&&(s.includes(basename)||s.includes(encodeURIComponent(basename).toLowerCase()))));
}
