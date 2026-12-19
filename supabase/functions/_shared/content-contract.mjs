import {parse,stringify} from 'yaml';
// Pure content adapter. Does NOT perform network or repository writes.
const fixed={
 galleries:{'albums:single':'content/site/albums.json'},
 navigation:{'navigation:single':'content/site/navigation.json'},
 'link-management':{'sources:single':'content/site/sources.json'},
 links:{'links:single':'content/site/links.json'},
 teams:{'teams:single':'content/site/teams.json'},
 pages:Object.fromEntries(['club','training','membership','sponsors','documents','newsletter','layouts','settings','legal'].map(n=>[n+':single','content/site/'+n+'.json'])),
 results:{'results:batch':'content/screenshot-import/aktuell.json'},
 tables:{'tables:batch':'content/screenshot-import/aktuell.json'},
 schedules:{'schedules:batch':'content/screenshot-import/aktuell.json'},
 ranking:{'ranking:batch':'content/ranglisten-import/aktuell.json'}
};
export function resolveTarget(module,key){
 if(typeof module!=='string'||typeof key!=='string')throw Error('Invalid target');
 const news=module==='news'&&/^news:([a-z0-9][a-z0-9_-]{0,119})$/.exec(key);
 if(news)return 'content/news/'+news[1]+'.md';
 const page=module==='pages'&&/^custom_pages:([a-z0-9][a-z0-9_-]{0,119})$/.exec(key);
 if(page)return 'content/custom-pages/'+page[1]+'.md';
 if(Object.hasOwn(fixed,module)&&Object.hasOwn(fixed[module],key))return fixed[module][key];
 throw Error('Target not allowed');
}
export function decodeContent(path,text){
 if(path.endsWith('.json')){const content=JSON.parse(text);if(!content||typeof content!=='object'||Array.isArray(content))throw Error('Expected object');return {content,body:''};}
 const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(text);
 if(!match)throw Error('Invalid frontmatter');
 const content=parse(match[1],{uniqueKeys:true});
 if(!content||typeof content!=='object'||Array.isArray(content))throw Error('Expected frontmatter object');
 return {content,body:match[2]};
}
export function encodeContent(path,content,body=''){
 if(!content||typeof content!=='object'||Array.isArray(content))throw Error('Expected object');
 if(path.endsWith('.json'))return JSON.stringify(content,null,2)+'\n';
 return '---\n'+stringify(content,{lineWidth:0})+'---\n'+body;
}
export function wrapImport(module,payload){
 if(!payload||payload.schemaVersion!==1)throw Error('Unknown import format');
 if(module==='ranking'){if(typeof payload.saison!=='string'||!Array.isArray(payload.reports)||!payload.reports.length||payload.reports.some(r=>r?.confirmed!==true))throw Error('Unconfirmed reports');}
 else if(['results','tables','schedules'].includes(module)){if(!Array.isArray(payload.matches)||!Array.isArray(payload.tables)||!payload.matches.length&&!payload.tables.length)throw Error('Empty import');}
 else throw Error('Not an import module');
 const serialized=JSON.stringify(payload,null,2);
 if(serialized.length>250000)throw Error('Import exceeds existing server limit');
 return {payload:serialized};
}
export function compareRevision(expected,current){
 if(expected===null&&current===null)return 'new';
 if(typeof expected==='string'&&expected===current&&/^[a-f0-9]{40}$/.test(expected))return 'unchanged';
 return 'conflict';
}
export function makeDryRunPlan(items){
 const paths=new Set();
 return items.map(x=>{
 const path=resolveTarget(x.module,x.objectKey);
 if(paths.has(path))throw Error('Overlapping publication paths; merge or serialize jobs');
 paths.add(path);
 if(compareRevision(x.baseRevision,x.currentRevision)==='conflict')throw Error('Revision conflict: '+path);
 if(!['create','update','delete'].includes(x.operation))throw Error('Invalid operation');
 if(x.operation==='create'&&x.currentRevision!==null||x.operation!=='create'&&x.currentRevision===null)throw Error('Operation/revision mismatch');
 if(x.operation==='delete'&&(!path.startsWith('content/news/')&&!path.startsWith('content/custom-pages/')))throw Error('Singleton/import cannot be deleted');
 if(x.module==='teams'&&x.content?.roster)throw Error('CMS roster requires website migration before publication');
 const isImport=['results','tables','schedules','ranking'].includes(x.module);
 if(isImport&&(x.priorImportCompleted!==true))throw Error('Previous import not confirmed');
 const content=x.operation==='delete'?null:encodeContent(path,isImport?wrapImport(x.module,x.content):x.content,x.body||'');
 return {path,content,operation:x.operation,baseRevision:x.baseRevision};
 });
}
