export const STORAGE_KEY='ttf-cms-demo-v1';
export function emptyState(){return {drafts:{},published:{},history:[]};}
export function loadState(storage){try{const v=JSON.parse(storage.getItem(STORAGE_KEY)||'null');return v&&v.drafts&&v.published&&Array.isArray(v.history)?v:emptyState();}catch{return emptyState();}}
export function saveDraft(state,key,content,expectedVersion){const old=state.drafts[key];if((old?.version||0)!==expectedVersion)throw Error('Entwurf wurde zwischenzeitlich geändert.');return {...state,drafts:{...state.drafts,[key]:{content:structuredClone(content),version:expectedVersion+1}}};}
export function discard(state,key){const drafts={...state.drafts};delete drafts[key];return {...state,drafts};}
export function publishDemo(state,key,version){const d=state.drafts[key];if(!d||d.version!==version)throw Error('Entwurfsversion stimmt nicht überein.');const next=discard(state,key);return {...next,published:{...state.published,[key]:structuredClone(d.content)},history:[{key,date:new Date().toISOString(),status:'Nur Demo – nicht live'},...state.history]};}
