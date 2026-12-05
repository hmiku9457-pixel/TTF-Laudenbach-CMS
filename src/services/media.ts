export type Media={id:string;name:string;type:string;size:number;blob:Blob;created:string};
const name='ttf-cms-demo-media-v1', store='media';
function db(){return new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore(store,{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function request<T>(mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode);const r=run(tx.objectStore(store));tx.oncomplete=()=>{d.close();resolve(r.result);};tx.onabort=tx.onerror=()=>{d.close();reject(tx.error||r.error);};});}
export const listMedia=()=>request<Media[]>('readonly',s=>s.getAll());
export const removeMedia=(id:string)=>request('readwrite',s=>s.delete(id));
export const clearMedia=()=>request('readwrite',s=>s.clear());
export const isAllowed=(f:File)=>['image/jpeg','image/png','image/webp','image/gif','application/pdf'].includes(f.type)&&f.size>0&&f.size<=15*1024*1024;
export async function uploadMedia(f:File){if(!isAllowed(f))throw Error('Dateityp oder Größe nicht unterstützt');const m:Media={id:crypto.randomUUID(),name:f.name,type:f.type,size:f.size,blob:f,created:new Date().toISOString()};await request('readwrite',s=>s.add(m));return m;}
