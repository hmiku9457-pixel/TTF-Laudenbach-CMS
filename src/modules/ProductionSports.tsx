import React,{useEffect,useState,useRef} from 'react';
import {api} from '../services/auth';
import {sportTeams,sportFields,sportChanges,deriveTable,tableEditable,sportIssues} from '../../supabase/functions/_shared/sport-data.mjs';
import {parseGames,parseSchedules,scheduleDate,parseTables,isoDate,normalizeGameScore} from '../../assets/js/features/screenshot-import.mjs';
import {autoSelection,validateSelection,groupFixtures} from '../../assets/js/features/ranglisten-import.mjs';
import {OcrInput} from '../components/OcrInput';
import {ScheduleCalendar} from '../components/ScheduleCalendar';
import {Workspace,WorkspaceList} from '../components/Workspace';
import {useRemainingViewport} from '../components/useRemainingViewport';
import {DraftReadiness} from '../components/DraftReadiness';
import {Loading} from '../components/Loading';
import {useEditorGuard,useUnsavedPrompt,type GuardSink,type Change} from '../components/UnsavedDialog';
import {summarizeChanges} from '../components/change-summary.mjs';
import {EditorHeader} from '../components/EditorHeader';
import {SportDraftSummary} from '../components/SportDraftSummary';
import type {ReviewDraft} from '../components/DraftReview';
type Draft=ReviewDraft;
export type ResultTarget={team:string;datum:string;heim:string;gast:string};
type Props={resultTarget?:ResultTarget;onOpenResult?:(target:ResultTarget)=>void;module:string;permissions:string[];uid:string;drafts:Draft[];refresh:()=>Promise<void>;openedDraft?:string;onGuard:GuardSink};
const labels:Record<string,string>={results:'Ergebnisse',tables:'Tabellen',schedules:'Spielpläne',ranking:'Ewige Rangliste','link-management':'Quellenlinks',ergebnis:'Ergebnis',datum:'Datum',uhrzeit:'Uhrzeit',spielort:'Spielort',rang:'Rang',partien:'Partien',siege:'S',unentschieden:'U',niederlagen:'N',spiele:'Spiele',spieleDifferenz:'Differenz',punkte:'Punkte'};
const teamName=(s:string)=>s.replace(/(\D)(\d)/,'$1 $2');
const k=(r:any,m:string)=>m==='tables'?r.mannschaft:JSON.stringify([r.datum,r.heim,r.gast]);

type ImportRow={id:string;fixture:string;score:string;datum:string;uhrzeit:string;spielort:string;include:boolean;note:string};
const shared=(t:string)=>t==='Herren3'?'Herren2':t;
const gameIdentity=(r:any)=>JSON.stringify([r.datum,r.heim,r.gast]);
// Postgres jsonb may return object fields in a different order than the request.
const canonical=(value:any)=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const same=(a:any,b:any)=>canonical(a)===canonical(b);
const berlinToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
function missingResult(row:any,today:string){
 const date=isoDate(row.datum);
 return !String(row.ergebnis??'').trim()&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<today;
}
function ImportReview({module,base,rows,onApply,locked,onBusy,onPending}:{module:string;base:Record<string,any[]>;rows:Record<string,any[]>;onApply:(next:Record<string,any[]>)=>void;locked:boolean;onBusy:(v:boolean)=>void;onPending:(v:string)=>void}){
 const [raw,setRaw]=useState(''),[recognized,setRecognized]=useState(false),[items,setItems]=useState<ImportRow[]>([]),[table,setTable]=useState<{team:string;rows:any[]}|null>(null),[warnings,setWarnings]=useState<string[]>([]),[confirm,setConfirm]=useState(false),[scope,setScope]=useState('auto'),[unchangedHidden,setUnchangedHidden]=useState(0);
 useEffect(()=>{onPending(!locked?(table?table.rows.map(r=>[r.mannschaft,...Object.entries(r).filter(([k])=>k!=='mannschaft').map(([k,v])=>k+': '+v)].join(' · ')).join('\n'):items.length?items.map(r=>[r.include?'✓':'○',r.fixture,r.score,r.datum,r.uhrzeit,r.spielort].filter(Boolean).join(' · ')).join('\n'):raw.trim()):'');},[raw,items,table,locked]);
 const isSchedule=module==='schedules',isTable=module==='tables';
 const options=sportTeams.flatMap(t=>(base[t]||[]).flatMap((r,i)=>isSchedule||isoDate(r.datum)<=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})?[{team:t,key:JSON.stringify([t,gameIdentity(r)]),identity:(t.startsWith('Jugend')?'J':'H')+gameIdentity(r),row:r,current:rows[t]?.[i]||r,index:i}]:[]));
 const blank=():ImportRow=>({id:crypto.randomUUID(),fixture:'',score:'',datum:'',uhrzeit:'',spielort:'',include:true,note:''});
 function recognize(text=raw){
  setConfirm(false);setRecognized(true);setUnchangedHidden(0);
  if(!isTable){
   const found=isSchedule?parseSchedules(text,base,scope):parseGames(text,base,scope);setWarnings(found.warnings);
   const seen=new Set<string>();
   const detected:ImportRow[]=(found.drafts||[]).map((g:any)=>{
    const match=options.find(x=>x.team===g.team&&(isSchedule?gameIdentity(x.row)===g.key:isoDate(x.row.datum)===(g.previousDatum||g.datum)&&x.row.heim===g.heim&&x.row.gast===g.gast));
    const key=match?.key||'',dup=!!match&&seen.has(match.identity);if(match)seen.add(match.identity);
    const score=g.ergebnis||g.rawScore||'',old=match?.current?.ergebnis;
    const m={...blank(),fixture:key,score,datum:g.datum||'',uhrzeit:g.uhrzeit||'',spielort:g.spielort||'',include:!!key&&!dup&&(isSchedule?!!g.datum&&!!g.uhrzeit&&(!match?.row.ergebnis||g.datum===match.row.datum):!!normalizeGameScore(score)&&normalizeGameScore(score)!==old),note:[dup?'Mehrfach erkannt – nur eine Zeile übernehmen':'',g.previousDatum?'Abweichender Termin: '+g.datum+' (Spielplan separat korrigieren)':'',isSchedule?g.note:''].filter(Boolean).join(' · ')};
    return m;
   });
   // Filter only at recognition time: a row manually selected for an edit
   // must stay visible even when its initial values equal the current fixture.
   const relevant=detected.filter(m=>{const state=inspect(m);return !state.valid||state.changed;});setUnchangedHidden(detected.length-relevant.length);setItems(relevant);
  }else{const r:any=parseTables(text,base,scope);setWarnings([...r.warnings,...(r.repairs||[])]);const found=r.tables[0]||r.draft;setTable(found?{team:shared(found.team),rows:found.rows.map((x:any)=>({...x}))}:null);}
 }
 function edit(id:string,p:Partial<ImportRow>){setConfirm(false);setItems(v=>v.map(r=>r.id===id?{...r,...p}:r));}
 function inspect(m:ImportRow){
  const x=options.find(o=>o.key===m.fixture);
  if(!x)return {x,valid:false,changed:false,status:'Prüfung erforderlich',note:'Begegnung auswählen.'};
  if(isSchedule){
   const date=scheduleDate(m.datum),time=m.uhrzeit,venue=m.spielort;
   const valid=!!date&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&venue.length<=10&&!(x.row.ergebnis&&date!==x.row.datum);
   const changed=valid&&(date!==x.current.datum||time!==x.current.uhrzeit||venue!==(x.current.spielort||''));
   return {x,valid,changed,status:!valid?'Prüfung erforderlich':changed?'Terminänderung':'Unverändert',note:!valid?(x.row.ergebnis&&date!==x.row.datum?'Datum eines gespielten Spiels nicht verschieben.':'Datum/Uhrzeit ergänzen oder korrigieren.'):'Bisher: '+x.current.datum+' · '+x.current.uhrzeit+' · '+(x.current.spielort||'—')};
  }
  const score=normalizeGameScore(m.score),old=normalizeGameScore(x.current.ergebnis),valid=!!score,changed=valid&&score!==old;
  return {x,valid,changed,status:!valid?'Prüfung erforderlich':!changed?'Unverändert':old?'Korrektur':'Neues Ergebnis',note:!valid?'Ergebnis vollständig ergänzen.':old?'Aktueller Wert: '+old:'Noch kein Ergebnis erfasst.'};
 }
 const checked=items.map(m=>({m,...inspect(m)}));
 const chosen=checked.filter(r=>r.m.include&&r.changed&&r.valid);
 const duplicates=new Set(chosen.map(r=>r.x?.identity)).size!==chosen.length;
 const invalid=checked.some(r=>r.m.include&&!r.valid)||duplicates;
 const reviewed=table?deriveTable(table.rows):null;
 const tableChanged=!!table&&!!reviewed&&!reviewed.errors.length&&reviewed.rows.some((r:any)=>tableEditable.some(f=>!same(r[f],rows[table.team]?.find(x=>x.mannschaft===r.mannschaft)?.[f])));
 function accept(){
  if(locked||!confirm)return;const next=structuredClone(rows);
  if(!isTable){
   if(invalid||!chosen.length)return;
   for(const {m,x} of chosen){if(!x)continue;const fields=isSchedule?{datum:scheduleDate(m.datum),uhrzeit:m.uhrzeit,spielort:m.spielort}:{ergebnis:normalizeGameScore(m.score)};
    // A derby occurs in two team lists; update both, but never mix youth and adult fixtures.
    for(const t of sportTeams){if(t!==x.team&&(t.startsWith('Jugend')!==x.team.startsWith('Jugend')||![x.row.heim,x.row.gast].every(n=>String(n).toLowerCase().startsWith('ttf laudenbach'))))continue;
     base[t]?.forEach((r,i)=>{if(gameIdentity(r)===gameIdentity(x.row))next[t][i]={...next[t][i],...fields};});}
   }
  }else if(table&&reviewed&&tableChanged){for(const r of reviewed.rows){const t=shared(table.team);const targets=t==='Herren2'?['Herren2','Herren3']:[t];for(const team of targets){const i=next[team]?.findIndex(x=>x.mannschaft===r.mannschaft);if(i>=0)next[team][i]={...next[team][i],...r};}}}else return;
  onApply(next);setRaw('');setConfirm(false);setRecognized(false);setItems([]);setTable(null);
 }
 const canApply=confirm&&(isTable?tableChanged:!invalid&&chosen.length>0);
 return <div className="import-review"><h2>Screenshot-Import</h2><p>1. Screenshot laden · 2. Zuordnen und korrigieren · 3. Geprüfte Daten übernehmen</p>{locked?<p className="notice">Zum Importieren zuerst den Entwurfsmodus aktivieren.</p>:<>
 <OcrInput onBusy={onBusy} onText={v=>{setRaw(v);recognize(v);}}/>
 <label className="field">Erkannter / eingefügter Text (bearbeitbar)<textarea aria-label="OCR-Text" value={raw} onChange={e=>{setRaw(e.target.value);setRecognized(false);setConfirm(false);}} rows={5}/></label>
 <div className="toolbar"><label>Zuordnung <select value={scope} onChange={e=>{setScope(e.target.value);setRecognized(false);}}><option value="auto">Automatisch (alle Mannschaften)</option>{sportTeams.map(t=><option key={t} value={t}>{teamName(t)}</option>)}</select></label><button onClick={()=>recognize()}>Daten erkennen und zuordnen</button></div>
 {recognized&&<section className="panel"><h3>Korrektur und Prüfung</h3>{warnings.length>0&&<details><summary>{warnings.length} Hinweise zur Texterkennung</summary><ul>{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
 {!isTable?<><p>Begegnung und Werte kontrollieren. {isSchedule?'Unveränderte erkannte Partien werden ausgeblendet.':'Bereits erfasste, identisch erkannte Ergebnisse werden ausgeblendet.'}</p>{unchangedHidden>0&&<p className="muted">{unchangedHidden} {isSchedule?(unchangedHidden===1?'unveränderte Partie':'unveränderte Partien'):(unchangedHidden===1?'unverändertes Ergebnis':'unveränderte Ergebnisse')} ausgeblendet.</p>}{checked.map(({m,x,valid,changed,status,note})=><div className={'import-game '+(isSchedule?'schedule-import':'')} key={m.id}><label className="check"><input type="checkbox" checked={m.include&&(changed||!valid)} disabled={!changed&&valid} onChange={e=>edit(m.id,{include:e.target.checked})}/>Übernehmen</label><label className="field">Begegnung<select value={m.fixture} onChange={e=>{const target=options.find(o=>o.key===e.target.value);edit(m.id,{fixture:e.target.value,include:true,...(isSchedule&&target?{datum:m.datum||target.current.datum,uhrzeit:m.uhrzeit||target.current.uhrzeit,spielort:m.spielort||target.current.spielort||''}:{})});}}><option value="">Bitte zuordnen</option>{options.map(x=><option key={x.key} value={x.key}>{teamName(x.team)} · {x.row.datum} · {x.row.heim} – {x.row.gast}</option>)}</select></label>
 {isSchedule?<div className="schedule-review-fields"><label className="field">Datum<input type="date" value={isoDate(m.datum)} onChange={e=>edit(m.id,{datum:e.target.value,include:true})}/></label><label className="field">Uhrzeit<input type="time" value={m.uhrzeit} onChange={e=>edit(m.id,{uhrzeit:e.target.value,include:true})}/></label><label className="field">Spielort<input value={m.spielort} onChange={e=>edit(m.id,{spielort:e.target.value,include:true})}/></label></div>:<label className="field">Ergebnis<input value={m.score} onChange={e=>edit(m.id,{score:e.target.value,include:true})} placeholder="9:3"/></label>}
 <div className="import-status"><span className={'tag draft-state '+(!valid?'invalid':changed?'ready':'editing')}>{status}</span><small>{note}{m.note?' · '+m.note:''}</small></div><button onClick={()=>{setItems(v=>v.filter(x=>x.id!==m.id));setConfirm(false);}}>Entfernen</button></div>)}
 {!items.length&&<p>{unchangedHidden>0?(isSchedule?'Keine Terminänderungen erkannt.':'Keine neuen oder abweichenden Ergebnisse erkannt.'):'Keine eindeutige Begegnung erkannt. Text korrigieren oder manuell zuordnen.'}</p>}<button onClick={()=>{setItems(v=>[...v,blank()]);setConfirm(false);}}>+ Begegnung manuell zuordnen</button>{duplicates&&<p role="alert">Doppelte Begegnung in der Auswahl.</p>}</>:<>{!table&&<label className="field">Tabelle manuell zuordnen<select value="" onChange={e=>{if(e.target.value)setTable({team:e.target.value,rows:structuredClone(rows[e.target.value])});setConfirm(false);}}><option value="">Bitte wählen</option>{sportTeams.filter(t=>t!=='Herren3').map(t=><option key={t} value={t}>{teamName(t)}</option>)}</select></label>}{table&&<><h4>{teamName(table.team)}</h4><div className="table-scroll"><table><thead><tr><th>Mannschaft</th>{tableEditable.map(f=><th key={f}>{labels[f]}</th>)}</tr></thead><tbody>{table.rows.map((r,i)=><tr key={r.mannschaft}><td>{r.mannschaft}</td>{tableEditable.map(f=><td key={f}><input aria-label={r.mannschaft+' '+labels[f]} value={r[f]??''} onChange={e=>{setConfirm(false);setTable({...table,rows:table.rows.map((x,j)=>i===j?{...x,[f]:e.target.value}:x)});}}/></td>)}</tr>)}</tbody></table></div>{reviewed?.errors.map(e=><p role="alert" key={e}>{e}</p>)}</>}</>}
 <p role="status">{isTable?(tableChanged?'Tabellenänderungen erkannt.':reviewed?.errors.length?'Tabellenwerte korrigieren.':'Keine Tabellenänderung erkannt.'):(chosen.length+' ausgewählte Änderung(en)'+(invalid?' · Auswahl enthält noch ungültige Zuordnungen oder Werte.':chosen.length?' · Original prüfen und bestätigen.':' · Keine neuen Änderungen zur Übernahme.'))}</p>
 <label className="check notice"><input type="checkbox" checked={confirm} disabled={isTable?!tableChanged:!chosen.length||invalid} onChange={e=>setConfirm(e.target.checked)}/>Alle ausgewählten Werte und Zuordnungen anhand des Originals geprüft.</label><button disabled={!canApply} onClick={accept}>Geprüfte Werte in Entwurf übernehmen</button></section>}
 </>}</div>;
}
export function ProductionSports({module,permissions,uid,drafts,refresh,openedDraft,onGuard,resultTarget}:Props){
 const [source,setSource]=useState<any>(null),[rows,setRows]=useState<Record<string,any[]>>({}),[team,setTeam]=useState(resultTarget?.team||'Herren1'),[error,setError]=useState(''),[message,setMessage]=useState(''),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[ocrBusy,setOcrBusy]=useState(false);
 const [calendar,setCalendar]=useState(false);
 const [selectedRow,setSelectedRow]=useState<number|null>(null);
 const rowRef=useRef<HTMLTableRowElement>(null);
 useEffect(()=>{
   if(calendar||selectedRow===null)return;
   rowRef.current?.scrollIntoView({block:'center'});
   rowRef.current?.focus({preventScroll:true});
 },[calendar,selectedRow,team]);
 const importUsed=useRef(false);
 const [importPending,setImportPending]=useState(''),[importReset,setImportReset]=useState(0);
 const draft=(openedDraft&&drafts.find(d=>d.id===openedDraft))||drafts.find(d=>d.module===module&&d.owner_id===uid);
 const foreign=Boolean(draft&&draft.owner_id!==uid),stale=Boolean(source&&draft&&source.head!==draft.base_revision);
 const compatible=Boolean(stale&&source.draftCheck?.compatibleBase&&source.draftCheck.version===draft?.version&&source.draftCheck.checkedHead===source.head&&['ready','editing'].includes(source.draftCheck.status));
 const conflict=stale&&!compatible,canEdit=permissions.includes(module+'.update')&&!foreign&&!stale;
 const base:Record<string,any[]>=source?Object.fromEntries(Object.entries(source.teams).map(([id,x]:any)=>[id,x.rows])):{};
 const changes=source?sportTeams.flatMap(t=>sportChanges(module,base[t]||[],rows[t]||[],t)):[];
 const dirty=editing&&!same(changes,draft?.content?.changes||[]);
 const invalid=source?sportTeams.filter(t=>changes.some(c=>c.team===t)).flatMap(t=>module==='tables'?deriveTable(rows[t]).errors:sportIssues(module,rows[t].filter((r,i)=>changes.some(c=>c.team===t&&c.key===k(base[t][i],module))))):[];
 const prompt=useUnsavedPrompt();
 const savedRows=dirty?Object.fromEntries(Object.entries(base).map(([t,list])=>[t,list.map(r=>({...r,...draft?.content?.changes?.find((c:any)=>c.team===t&&c.key===k(r,module))?.changes}))])):{};
 const pendingChanges:Change[]=dirty?sportTeams.flatMap(t=>(rows[t]||[]).flatMap((r,i)=>{
  const prior=savedRows[t]?.[i];return prior?summarizeChanges(prior,r,teamName(t)+' · '+(r.mannschaft||[r.datum,r.heim+' – '+r.gast].join(' · '))):[];
 })):[];
 const importChanges:Change[]=importPending?[{label:'Screenshot-Import (noch nicht übernommen)',before:'—',after:importPending}]:[];
 useEditorGuard(onGuard,dirty||!!importPending,busy||ocrBusy,[...pendingChanges,...importChanges]);
 useEffect(()=>{let active=true;api('sports?module='+module+(draft?'&draftId='+encodeURIComponent(draft.id):'')).then(s=>{if(!active)return;setSource(s);const v=Object.fromEntries(Object.entries(s.teams).map(([id,x]:any)=>[id,x.rows.map((r:any)=>({...r}))]));if(draft&&(draft.base_revision===s.head||(s.draftCheck?.compatibleBase&&s.draftCheck.version===draft.version&&s.draftCheck.checkedHead===s.head&&['ready','editing'].includes(s.draftCheck.status))))for(const c of draft.content.changes||[]){const row=v[c.team]?.find((r:any)=>k(r,module)===c.key);if(row)Object.assign(row,c.changes);}setRows(v);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[module]);
 const patch=(team:string,i:number,f:string,v:any)=>setRows(old=>{const next={...old,[team]:old[team].map((r,j)=>i===j?{...r,[f]:v}:r)};if(module==='tables'&&(team==='Herren2'||team==='Herren3')){const other=team==='Herren2'?'Herren3':'Herren2',name=old[team][i].mannschaft;next[other]=old[other].map(r=>r.mannschaft===name?{...r,[f]:v}:r);}else if(module!=='tables'){const original=base[team][i];if([original.heim,original.gast].every(n=>String(n).toLowerCase().startsWith('ttf laudenbach')))for(const t of sportTeams){if(t!==team&&t.startsWith('Jugend')===team.startsWith('Jugend'))next[t]=old[t].map((r,j)=>gameIdentity(base[t][j])===gameIdentity(original)?{...r,[f]:v}:r);}}return next;});
 async function save(){setBusy(true);setError('');try{await api('drafts',{module,objectKey:module+':batch',operation:'update',content:{changes},baseRevision:source.head,expectedVersion:draft?.version||0,...(importUsed.current?{importSource:'screenshot-text'}:{})});importUsed.current=false;await refresh();setEditing(false);setMessage('Privater Entwurf gespeichert.');}catch(e){setError(String(e));}finally{setBusy(false);}}
 async function discard(){if(!draft||foreign||busy||ocrBusy)return;if(dirty||importPending?!await prompt([...pendingChanges,...importChanges],{confirmText:'Entwurf verwerfen',description:'Ungespeicherte Änderungen und den gespeicherten Entwurf entfernen?'}):!window.confirm('Entwurf verwerfen?'))return;setBusy(true);try{await api('discard-draft',{id:draft.id,expectedVersion:draft.version});await refresh();setRows(structuredClone(base));setImportPending('');setImportReset(v=>v+1);importUsed.current=false;setEditing(false);}catch(e){setError(String(e));}finally{setBusy(false);}}
 const today=berlinToday();
 const missingCount=(t:string)=>module==='results'?(rows[t]||[]).filter(r=>missingResult(r,today)).length:0;
 const targetMatches=source&&resultTarget&&module==='results'?(base[resultTarget.team]||[]).flatMap((r,i)=>isoDate(r.datum)===isoDate(resultTarget.datum)&&r.heim===resultTarget.heim&&r.gast===resultTarget.gast?[i]:[]):[];
 const targetIndex=targetMatches.length===1?targetMatches[0]:-1;
 const resultCard=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(source&&targetIndex>=0&&canEdit&&!(rows[resultTarget!.team]?.[targetIndex]?.ergebnis))setEditing(true);},[source,targetIndex,canEdit]);
 useEffect(()=>{if(resultTarget&&team===resultTarget.team&&targetIndex>=0){resultCard.current?.scrollIntoView({block:'center'});if(editing)resultCard.current?.querySelector('input')?.focus({preventScroll:true});}},[source,targetIndex,team,editing]);
 const tableView=module==='tables'&&team!=='import'?deriveTable(rows[team]||[]):null;
 const locked=!editing||!canEdit||busy||ocrBusy;
 const columns=module==='tables'?['rang','mannschaft',...sportFields.tables.filter(f=>f!=='rang')]:['datum','uhrzeit','heim','gast','spielort'];
 const field=(r:any,i:number,f:string)=><input aria-label={labels[f]+' '+(r.mannschaft||r.heim)+' '+i} disabled={locked} value={r[f]??''} onChange={e=>patch(team,i,f,e.target.value===''&&f==='ergebnis'?null:e.target.value)}/>;
 return <section><EditorHeader title={labels[module]} revision={source?.head} version={source?draft?.version:undefined} mode={source?(editing&&canEdit?'edit':'read'):undefined} meta={source?<span className="tag">{changes.length} geänderte Zeilen</span>:undefined} actions={source?<><button disabled={!canEdit||busy||editing} onClick={()=>setEditing(true)}>Entwurf bearbeiten</button><button className="draft-save" disabled={locked||!!importPending||!changes.length||!dirty||!!invalid.length} onClick={save}>Entwurf speichern</button>{draft&&!foreign&&<button disabled={busy||ocrBusy||!permissions.includes(module+'.update')} onClick={discard}>Entwurf verwerfen</button>}<DraftReadiness draft={draft} uid={uid} permissions={permissions} disabled={busy||ocrBusy||dirty||!!importPending} refresh={refresh} onBusy={setBusy}/></>:undefined}/>
 {error&&<p role="alert" className="notice">{error}</p>}{compatible&&<p className="notice">Der Repository-Stand hat sich geändert. Deine betroffenen Daten wurden erfolgreich geprüft. Dieser gespeicherte Entwurf kann weiterhin zur Freigabe bereitgestellt und veröffentlicht werden. Die weitere Bearbeitung bleibt auf dem älteren Stand gesperrt.</p>}{conflict&&<div className="notice"><b>Entwurf auf älterem Stand – bitte prüfen</b><p>{source.draftCheck?.reason||'Die Kompatibilität konnte noch nicht bestätigt werden. Bitte aktualisieren.'}</p>{draft&&<SportDraftSummary draft={draft} source={source}/>}</div>}{foreign&&<p className="notice">Fremder Entwurf – Lesemodus.</p>}
 {!source&&!error&&<Loading label="Sportdaten werden geladen …"/>}{source&&<>{resultTarget&&targetIndex<0&&<p role="alert" className="notice">Die ausgewählte Begegnung wurde im aktuellen Spielplan nicht eindeutig gefunden. Bitte manuell auswählen.</p>}{invalid.length>0&&<div role="alert" className="notice"><b>Bitte Eingaben korrigieren</b><ul>{[...new Set(invalid)].slice(0,12).map(e=><li key={e}>{e}</li>)}</ul></div>}
 {module==='schedules'&&<>
  <div className="toolbar compact-tabs" role="group" aria-label="Spielplanansicht">
   <button type="button" className={!calendar?'chosen':''} aria-pressed={!calendar} onClick={()=>setCalendar(false)}>Liste</button>
   <button type="button" className={calendar?'chosen':''} aria-pressed={calendar} disabled={busy||ocrBusy} onClick={()=>setCalendar(true)}>Kalender</button>
  </div>
  <div hidden={!calendar}><ScheduleCalendar rows={rows} today={today} onOpen={async(t,index)=>{
    if(importPending&&!await prompt(importChanges))return;
    setImportPending('');setTeam(t);setSelectedRow(index);setCalendar(false);
  }}/></div>
 </>}
 <div hidden={module==='schedules'&&calendar}>
 <Workspace list={<WorkspaceList label="Mannschaften" selected={team} onSelect={async t=>{if(ocrBusy||t===team)return;if(importPending&&!await prompt(importChanges))return;setImportPending('');setSelectedRow(null);setTeam(t);}} disabled={busy||ocrBusy} items={[{id:'import',label:'Screenshot-Import',detail:'Automatische Zuordnung & Korrektur'},...sportTeams.map(t=>{const current=changes.filter(c=>c.team===t),saved=(draft?.content?.changes||[]).filter((c:any)=>c.team===t),changed=!stale&&!same(current,saved);return {id:t,label:teamName(t),detail:String(rows[t]?.length||0)+' Zeilen',tag:conflict&&saved.length?'Versionskonflikt':changed?'Ungespeichert':saved.length?(draft?.ready_for_publication?'Freigabebereit':saved.length+' im Entwurf'):undefined,tagStyle:changed?'changed':saved.length?'saved':undefined,extraTag:missingCount(t)>0?missingCount(t)+' Ergebnis'+(missingCount(t)===1?' fehlt':'se fehlen'):undefined,extraTagStyle:'missing'};})]}/>}>
 {team==='import'?<ImportReview key={importReset} onPending={setImportPending} module={module} base={base} rows={rows} locked={!editing||!canEdit||busy} onBusy={setOcrBusy} onApply={next=>{importUsed.current=true;setRows(next);setMessage('Geprüfte Daten übernommen. Jetzt Entwurf speichern.');}}/>:module==='results'?<div><h2>{teamName(team)}</h2><div className="result-cards">{(rows[team]||[]).map((r,i)=>{const missing=missingResult(r,today),targeted=resultTarget?.team===team&&targetIndex===i;return <div className={'panel result-card'+(missing?' result-missing':'')+(targeted?' result-target':'')} ref={targeted?resultCard:undefined} key={i}><div className="result-card-head"><small>{r.datum} · {r.uhrzeit||'—'}</small><span className={'tag '+(missing?'missing':r.ergebnis?'accent':'')}>{r.ergebnis?'Erfasst':missing?'Ergebnis fehlt':'Offen'}</span></div><div className="result-card-match"><strong>{r.heim}</strong><span aria-hidden="true">–</span><strong>{r.gast}</strong><label className="result-score">{field(r,i,'ergebnis')}</label></div>{targeted&&<small>Aus der Ewigen Rangliste geöffnet</small>}</div>})}</div></div>:<div className="panel table-scroll"><h2>{teamName(team)}</h2>{tableView?.ties?.length? <p className="muted">Vollständiger Gleichstand: bisherige Reihenfolge bleibt erhalten ({tableView.ties.join(', ')}).</p>:null}<table className={'sport-table sport-'+module}><colgroup>{columns.map(f=><col key={f} className={'sport-col-'+f}/>)}</colgroup><thead><tr>{columns.map(f=><th key={f} scope="col">{labels[f]||({mannschaft:'Mannschaft',heim:'Heim',gast:'Gast'} as Record<string,string>)[f]||f}</th>)}</tr></thead><tbody>{(tableView?.rows||rows[team]||[]).map((r:any,i:number)=>{const idx=module==='tables'?rows[team].findIndex(x=>x.mannschaft===r.mannschaft):i;return <tr key={i} {...(module==='schedules'&&idx===selectedRow?{ref:rowRef,tabIndex:-1,className:'calendar-selection'}:{})}>{columns.map(f=><td className={'sport-cell-'+f} key={f}>{['mannschaft','heim','gast'].includes(f)?r[f]:module==='tables'&&!tableEditable.includes(f)?<span className="computed-value" title="Automatisch berechnet">{r[f]||'—'}</span>:field(r,idx,f)}</td>)}</tr>;})}</tbody></table></div>}</Workspace></div>
 <p role="status">{message}</p></>}</section>;
}
export function ProductionRanking({permissions,uid,drafts,refresh,openedDraft,onGuard,onOpenResult}:Props){
 const workspace=useRemainingViewport<HTMLDivElement>();
 const [source,setSource]=useState<any>(null),[fixture,setFixture]=useState(''),[selected,setSelected]=useState<string[]>([]),[confirmed,setConfirmed]=useState(false),[raw,setRaw]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[ocrBusy,setOcrBusy]=useState(false),[reports,setReports]=useState<any[]>([]),[filter,setFilter]=useState('open'),[search,setSearch]=useState(''),[rankSearch,setRankSearch]=useState(''),[onlyChanges,setOnlyChanges]=useState(false);
 const importedSelection=useRef(false),importedReports=useRef(new Set<string>());
 const draft=(openedDraft&&drafts.find(d=>d.id===openedDraft))||drafts.find(d=>d.module==='ranking'&&d.owner_id===uid);
 const foreign=Boolean(draft&&draft.owner_id!==uid),conflict=Boolean(source&&draft&&draft.content?.saison!==source.ranking?.saison),can=permissions.includes('ranking.update')&&!foreign&&!conflict;
 const dirty=!!source&&!same(reports,draft?.content?.reports||[]);
 useEffect(()=>{let alive=true;api('ranking-data').then(s=>{if(alive){setSource(s);setReports(draft?.content?.reports||[]);}}).catch(e=>{if(alive)setMessage(String(e));});return()=>{alive=false;};},[]);
 const published=source?.ranking,overlay=foreign?{}:source?.resultOverlay?.results||{};
 const data=published?{...published,begegnungen:published.begegnungen.map((f:any)=>{
  if(!Object.hasOwn(overlay,f.key))return f;
  const ergebnis=overlay[f.key];return {...f,ergebnis,publishedResult:f.ergebnis,fromDraft:true,status:['fehlt','ergebnis-fehlt'].includes(f.status)?ergebnis?'fehlt':'ergebnis-fehlt':f.status};
 })}:null;
 const visible=(data?.begegnungen||[]).filter((f:any)=>filter==='all'||(filter==='open'?['fehlt','ergebnis-fehlt'].includes(f.status)||reports.some(r=>r.key===f.key):f.status===filter)),g=visible.find((x:any)=>x.key===fixture),people=data?.spieler||[],error=validateSelection(g,selected,people,confirmed);
 const pendingSelection=Boolean(can&&g&&g.ergebnis&&(g.status==='fehlt'||g.editable)&&(raw.trim()||!same([...selected].sort(),[...(reports.find(r=>r.key===fixture)?.players||g.previousPlayers||[])].sort())));
 const prompt=useUnsavedPrompt();
 const describe=(list:any[])=>list.map(r=>{const f=data?.begegnungen.find((x:any)=>x.key===r.key);return {key:r.key,name:f?[f.datum,f.heim+' – '+f.gast].join(' · '):r.key,players:r.players,confirmed:r.confirmed,expectedResult:r.expectedResult};});
 const pendingReportChanges:Change[]=dirty?summarizeChanges(describe(draft?.content?.reports||[]),describe(reports),'Spielberichte'):[];
 const selectionChanges:Change[]=pendingSelection?[...summarizeChanges(reports.find(r=>r.key===fixture)?.players||g.previousPlayers||[],selected,(g?.heim||'')+' – '+(g?.gast||'')+' · Noch nicht vorgemerkte Spieler'),...(raw.trim()?[{label:'OCR-Text des Spielberichts',before:'—',after:raw}]:[])]:[];
 useEditorGuard(onGuard,dirty||pendingSelection,busy||ocrBusy,[...pendingReportChanges,...selectionChanges]);
 async function choose(id:string,force=false){if(ocrBusy)return;if(!force&&pendingSelection&&id!==fixture&&!await prompt(selectionChanges))return;importedSelection.current=false;setFixture(id);setSelected(reports.find(r=>r.key===id)?.players||data?.begegnungen.find((f:any)=>f.key===id)?.previousPlayers||[]);setConfirmed(false);setRaw('');setSearch('');}
 useEffect(()=>{if(fixture&&!visible.some((f:any)=>f.key===fixture)){setFixture('');setSelected([]);setConfirmed(false);setRaw('');}},[filter,source,fixture]);
 const reportProblem=(r:any)=>{
  const f=data?.begegnungen.find((f:any)=>f.key===r.key);
  if(!f)return 'Begegnung nicht mehr vorhanden.';
  if(f.fromDraft)return f.ergebnis&&r.expectedResult===f.ergebnis?'Abhängig vom Ergebnisentwurf – Ergebnis zuerst veröffentlichen.':'Ergebnisentwurf geändert – Bericht erneut prüfen.';
  if(!f.ergebnis)return 'Ergebnis fehlt – zuerst erfassen.';
  if(r.expectedResult!==undefined&&r.expectedResult!==f.ergebnis)return 'Ergebnis geändert – Bericht erneut prüfen.';
  if(r.expectedResult===undefined&&draft?.base_revision!==source?.head)return 'Älterer Bericht – erneut prüfen.';
  if(!(f.status==='fehlt'||f.editable)||f.revision!==r.revision)return 'Bereits erfasst oder Bericht geändert – erneut prüfen.';
  return '';
 };
 const previewReports=reports.filter(r=>r.key!==fixture).concat(g&&(g.status==='fehlt'||g.editable)&&selected.length?[{key:fixture,players:selected}]:reports.filter(r=>r.key===fixture));
 const delta=new Map<string,number>();for(const report of previewReports){const f=data?.begegnungen.find((x:any)=>x.key===report.key);if(!f||!(f.status==='fehlt'||f.editable))continue;for(const n of f.previousPlayers||[])delta.set(n,(delta.get(n)||0)-1);for(const n of new Set<string>(report.players))delta.set(n,(delta.get(n)||0)+1);}
 const rankRows=(data?.standings||[]).map((p:any)=>({...p,next:Number(p.spiele)+(delta.get(p.name)||0)}));for(const [name,n] of delta)if(!rankRows.some((p:any)=>p.name===name))rankRows.push({name,spiele:0,rang:null,next:n});
 rankRows.sort((a:any,b:any)=>b.next-a.next||a.name.localeCompare(b.name,'de'));let last=-1,rank=0;rankRows.forEach((p:any,i:number)=>{if(p.next!==last)rank=i+1;last=p.next;p.nextRank=rank;});
 async function save(){setBusy(true);try{await api('drafts',{module:'ranking',objectKey:'ranking:batch',operation:'update',content:{schemaVersion:1,saison:data.saison,reports},baseRevision:draft?.base_revision??source.head,expectedVersion:draft?.version||0,...(reports.some(r=>importedReports.current.has(r.key))?{importSource:'screenshot-text'}:{})});importedReports.current.clear();await refresh();setMessage('Ranglistenentwurf gespeichert.');}catch(e){setMessage(String(e));}finally{setBusy(false);}}
 const status:Record<string,string>={fehlt:'Spielbericht fehlt','ergebnis-fehlt':'Ergebnis fehlt',erfasst:'Erfasst',master:'Historischer Bestand'};
 const changedRows=rankRows.filter((p:any)=>p.next!==Number(p.spiele)||p.rang!==p.nextRank),shownRows=rankRows.filter((p:any)=>(!onlyChanges||delta.has(p.name)||p.nextRank!==p.rang)&&p.name.toLowerCase().includes(rankSearch.toLowerCase()));
 return <section><EditorHeader title="Ewige Rangliste" revision={data?source.head:undefined} version={data?draft?.version:undefined} mode={data?(can?'edit':'read'):undefined}
 meta={data?<><span className="tag">{data.saison}</span><span className="tag saved">{reports.length} vorgemerkte Berichte</span><span className={'tag '+(data.begegnungen.some((f:any)=>f.status==='fehlt')?'missing':'')}>{data.begegnungen.filter((f:any)=>f.status==='fehlt').length} Berichte fehlen</span><span className={'tag '+(data.begegnungen.some((f:any)=>f.status==='ergebnis-fehlt')?'missing':'')}>{data.begegnungen.filter((f:any)=>f.status==='ergebnis-fehlt').length} Ergebnisse fehlen</span>{data.begegnungen.some((f:any)=>f.fromDraft)&&<span className="tag accent">Eigene Ergebnisentwürfe berücksichtigt</span>}</>:undefined} actionsClass="ranking-actions" actions={data?<><label>Filter <select disabled={busy||ocrBusy} value={filter} onChange={async e=>{const value=e.target.value;if(pendingSelection&&!await prompt(selectionChanges))return;importedSelection.current=false;setFilter(value);setFixture('');setSelected([]);setConfirmed(false);setRaw('');}}><option value="open">Alle offenen Begegnungen</option><option value="fehlt">Fehlende Berichte (Ergebnis vorhanden)</option><option value="ergebnis-fehlt">Fehlende Ergebnisse</option><option value="all">Alle Spiele</option></select></label><button className="draft-save" disabled={!can||busy||ocrBusy||pendingSelection||!reports.length||!dirty} onClick={save}>Entwurf speichern</button>{draft&&!foreign&&<button disabled={busy||ocrBusy} onClick={async()=>{if(dirty||pendingSelection?!await prompt([...pendingReportChanges,...selectionChanges],{confirmText:'Entwurf verwerfen',description:'Ungespeicherte Änderungen und den gespeicherten Entwurf entfernen?'}):!window.confirm('Entwurf verwerfen?'))return;setBusy(true);try{await api('discard-draft',{id:draft.id,expectedVersion:draft.version});await refresh();setReports([]);importedReports.current.clear();choose('',true);}catch(e){setMessage(String(e));}finally{setBusy(false);}}}>Entwurf verwerfen</button>}
 <DraftReadiness statusLast draft={draft} uid={uid} permissions={permissions} disabled={busy||ocrBusy||dirty||pendingSelection} refresh={refresh} onBusy={setBusy}/></>:undefined}/>
 {!source&&!message&&<Loading label="Ranglistendaten werden geladen …"/>}{conflict&&<p className="notice">Saison geändert; Entwurf derzeit schreibgeschützt.</p>}{data&&<>
 {source?.resultOverlay?.warning&&!foreign&&<p className="notice">{source.resultOverlay.warning}</p>}

 {reports.some(r=>reportProblem(r))&&<div className="notice"><b>Hinweise zu vorgemerkten Berichten</b><ul>{reports.filter(r=>reportProblem(r)).map(r=>{const f=data.begegnungen.find((x:any)=>x.key===r.key);return <li key={r.key}>{f?f.heim+' – '+f.gast:r.key}: {reportProblem(r)}</li>})}</ul></div>}
 <div className="ranking-workspace" ref={workspace}><div className="panel ranking-list">{groupFixtures(visible,'all').map((group:any)=><div key={group.team}><div className="ranking-team-head"><h3>Herren {group.team}</h3>{data.spielplanLinks?.[group.team]&&<a href={data.spielplanLinks[group.team]} target="_blank" rel="noreferrer">Spielplan öffnen</a>}</div>{group.fixtures.map((f:any)=><button disabled={busy||ocrBusy} key={f.key} className={'workspace-item '+(fixture===f.key?'selected':'')} onClick={()=>choose(f.key)}><span><b>{f.heim} – {f.gast}</b><small>{f.datum} · {f.ergebnis||'—'}</small><span className="ranking-fixture-tags"><span className={'tag '+(['fehlt','ergebnis-fehlt'].includes(f.status)?'missing':f.status==='erfasst'?'accent':'')}>{status[f.status]||f.status}</span>{reports.some(r=>r.key===f.key)&&<span className="tag saved">Vorgemerkt</span>}{f.fromDraft&&<span className="tag accent">Ergebnisentwurf</span>}</span></span></button>)}</div>)}{!visible.length&&<p>Keine Begegnungen für diesen Filter.</p>}</div>
 <div className="panel">{!g?<p>Bitte eine Begegnung auswählen.</p>:<><h2>{g.heim} – {g.gast}</h2><div className="toolbar ranking-fixture-meta"><span>{g.datum} · {g.ergebnis||'—'}</span><span className={'tag '+(['fehlt','ergebnis-fehlt'].includes(g.status)?'missing':g.status==='erfasst'?'accent':'')}>{status[g.status]||g.status}</span>{reports.some(r=>r.key===g.key)&&<span className="tag saved">Vorgemerkt</span>}</div>
 {g.fromDraft&&<p className="notice">Ergebnis aus deinem privaten Entwurf. Spielbericht vorbereiten und speichern; vor der Ranglistenfreigabe muss das Ergebnis veröffentlicht sein.</p>}
 {g.status==='ergebnis-fehlt'&&<div className="notice"><p>Zuerst das Ergebnis im Ergebniseditor erfassen und als Entwurf speichern.</p>{permissions.includes('results.read')&&onOpenResult&&sportTeams.includes('Herren'+Math.min(...g.teams))&&<button disabled={busy||ocrBusy} onClick={()=>onOpenResult({team:'Herren'+Math.min(...g.teams),datum:g.datum,heim:g.heim,gast:g.gast})}>{permissions.includes('results.update')?'Ergebnis erfassen':'Ergebnis öffnen'}</button>}</div>}
 {g.status==='erfasst'&&!g.editable&&<p>Dieser Spielbericht ist bereits im Ranglistenbestand enthalten und kann nicht erneut hinzugefügt werden.</p>}
 {can&&(g.status==='fehlt'||g.editable)&&g.ergebnis&&<><OcrInput key={g.key} onBusy={setOcrBusy} onText={v=>{importedSelection.current=true;setRaw(v);setSelected([...autoSelection(v,people).selected]);setConfirmed(false);}}/><label className="field">OCR-Text korrigieren<textarea value={raw} onChange={e=>{setRaw(e.target.value);setConfirmed(false);}} rows={3}/></label><button disabled={busy||ocrBusy} onClick={()=>{importedSelection.current=true;setSelected([...autoSelection(raw,people).selected]);setConfirmed(false);}}>Spieler erkennen</button><h3>Aufstellung prüfen und korrigieren ({selected.length})</h3><input aria-label="Spieler filtern" placeholder="Spieler suchen" value={search} onChange={e=>setSearch(e.target.value)}/><div className="ranking-people">{people.filter((p:any)=>p.eligible&&(selected.includes(p.name)||p.name.toLowerCase().includes(search.toLowerCase()))).sort((a:any,b:any)=>Number(selected.includes(b.name))-Number(selected.includes(a.name))).map((p:any)=><label className="check" key={p.name}><input type="checkbox" checked={selected.includes(p.name)} disabled={busy||ocrBusy} onChange={e=>{setSelected(v=>e.target.checked?[...v,p.name]:v.filter(n=>n!==p.name));setConfirmed(false);}}/>{p.name}</label>)}</div><label className="check notice"><input type="checkbox" checked={confirmed} disabled={busy||ocrBusy} onChange={e=>setConfirmed(e.target.checked)}/>Tatsächliche vollständige Aufstellung bestätigt</label><button disabled={busy||ocrBusy||!!error} onClick={()=>{if(importedSelection.current)importedReports.current.add(g.key);setReports(v=>[...v.filter(r=>r.key!==g.key),{key:g.key,players:selected,confirmed:true,revision:g.revision,expectedResult:g.ergebnis}]);setRaw('');setMessage('Bericht vorgemerkt. Entwurf speichern.');}}>Bericht vormerken</button>{confirmed&&error&&<p role="alert">{error}</p>}</>}
 {can&&reports.some(r=>r.key===g.key)&&<button disabled={busy||ocrBusy} onClick={()=>{importedReports.current.delete(g.key);setReports(v=>v.filter(r=>r.key!==g.key));setSelected([]);setConfirmed(false);setRaw('');}}>Vormerkung entfernen</button>}{foreign&&<p>Vorgemerkte Spieler: {reports.find(r=>r.key===g.key)?.players?.join(', ')||'—'}</p>}</>}</div>
 <section className="panel ranking-preview" aria-labelledby="ranking-preview-title">
 <div className="ranking-preview-controls">
  <h2 id="ranking-preview-title">Live-Preview der Rangliste</h2>
  <div className="ranking-preview-summary"><span>{rankRows.length} Spieler</span><span className={'tag '+(changedRows.length?'accent':'')}>{changedRows.length} Änderungen</span></div>
  <div className="podium-preview" aria-label="Voraussichtliche Top 3">
   {rankRows.filter((p:any)=>p.nextRank<=3).map((p:any)=><div key={p.name} data-rank={p.nextRank}>
    <strong>{p.nextRank}. {p.name}</strong><span>{p.next} Einsätze</span>
   </div>)}
  </div>
  <input aria-label="Rangliste durchsuchen" placeholder="Spieler suchen" value={rankSearch} onChange={e=>setRankSearch(e.target.value)}/>
  <label className="check"><input type="checkbox" checked={onlyChanges} onChange={e=>setOnlyChanges(e.target.checked)}/>Nur betroffene Spieler</label>
 </div>
 <div className="ranking-preview-scroll">
  <table className="ranking-preview-table" aria-label="Voraussichtliche Ewige Rangliste">
   <colgroup><col className="ranking-pos-col"/><col/><col className="ranking-games-col"/></colgroup>
   <thead><tr><th scope="col">Rang</th><th scope="col">Spieler</th><th scope="col">Einsätze</th></tr></thead>
   <tbody>{shownRows.map((p:any)=>{
    const difference=p.next-Number(p.spiele),rankChanged=p.rang!==p.nextRank,changed=difference!==0||rankChanged;
    return <tr className={changed?'changed':''} key={p.name}>
     <td className="rank-position"><strong>{p.nextRank}.</strong>{rankChanged&&p.rang!=null&&<small>vorher {p.rang}.</small>}</td>
     <td className="rank-player">{p.name}</td>
     <td className="rank-count">{difference!==0?<><span>{p.spiele} → <strong>{p.next}</strong></span><small className={'rank-delta '+(difference>0?'positive':'negative')}>{difference>0?'+':''}{difference}</small></>:<strong>{p.next}</strong>}</td>
    </tr>;
   })}</tbody>
  </table>
  {!shownRows.length&&<p className="ranking-preview-empty">{rankRows.length?'Keine passenden Spieler.':'Ranglistenbestand fehlt.'}</p>}
 </div>
 </section></div></>}<p role="status">{message}</p></section>;
}

type SourceLink={team:string;schedule:string;table:string;report?:string};
const sourceLinkFields=['schedule','table'] as const;
// The seven fixed teams remain accessible even before a sources.json file exists.
// Preserve legacy fields and compare normalized rows, not jsonb object key order.
function sourceLinkRows(values:unknown):SourceLink[]{
 const links=Array.isArray(values)?values:[];
 return sportTeams.map(team=>{
  const row=links.find(r=>r?.team===team);
  return {...row,team,schedule:row?.schedule??'',table:row?.table??''};
 });
}

export function ProductionLinks({permissions,uid,drafts,refresh,openedDraft,onGuard}:Props){
 const draft=(openedDraft&&drafts.find(d=>d.id===openedDraft&&d.module==='link-management'&&d.object_key==='sources:single'))||drafts.find(d=>d.module==='link-management'&&d.object_key==='sources:single'&&d.owner_id===uid);
 const [source,setSource]=useState<any>(null),[rows,setRows]=useState<SourceLink[]>([]),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[team,setTeam]=useState(sportTeams[0]);
 const op=source?.exists?'update':'create',foreign=Boolean(draft&&draft.owner_id!==uid),conflict=Boolean(source&&draft&&draft.base_revision!==source.baseRevision);
 const canEdit=Boolean(source&&permissions.includes('link-management.'+op)&&!foreign&&!conflict&&draft?.operation!=='delete');
 const canDiscard=Boolean(draft&&!foreign&&permissions.includes('link-management.'+draft.operation));
 const baseline=source?sourceLinkRows(draft?.content?.sources??source.content?.sources??source.sourceSeeds):[];
 const shown=editing?rows:baseline;
 const dirty=Boolean(source&&editing&&!same(rows,baseline));
 const locked=busy||!editing||!canEdit;
 const valid=shown.every(r=>sourceLinkFields.every(f=>!r[f]||/^https:\/\/[^\s]+$/.test(r[f])));
 // Initializing a new source file from its suggested links is an explicit save,
 // not an unsaved change just from opening the read-only editor.
 const canSave=!locked&&valid&&(dirty||!source?.exists&&!draft);
 const entry=shown.find(r=>r.team===team);
 const prompt=useUnsavedPrompt();
 const pendingChanges:Change[]=dirty?summarizeChanges(baseline.map(r=>({...r,team:teamName(r.team)})),rows.map(r=>({...r,team:teamName(r.team)})),'Quellenlinks'):[];
 useEditorGuard(onGuard,dirty,busy,pendingChanges);
 useEffect(()=>{let alive=true;api('content?module=link-management&key=sources:single').then(s=>{if(alive)setSource(s);}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[]);
 function begin(){if(!canEdit||busy)return;setRows(baseline);setEditing(true);setError('');setMessage('');}
 async function cancel(){if(busy||dirty&&!await prompt(pendingChanges))return;setEditing(false);setError('');setMessage('');}
 async function save(){
  if(!canSave)return;
  setBusy(true);setError('');setMessage('');
  try{
   await api('drafts',{module:'link-management',objectKey:'sources:single',operation:op,content:{sources:rows},baseRevision:source.baseRevision,expectedVersion:draft?.version||0});
   await refresh();setEditing(false);setMessage('Quellenentwurf gespeichert.');
  }catch(e){setError(String(e));}finally{setBusy(false);}
 }
 async function discard(){
  if(!draft||!canDiscard||busy)return;
  if(dirty?!await prompt(pendingChanges,{confirmText:'Entwurf verwerfen',description:'Ungespeicherte Änderungen und gespeicherten Entwurf entfernen?'}):!window.confirm('Entwurf verwerfen?'))return;
  setBusy(true);setError('');setMessage('');
  try{await api('discard-draft',{id:draft.id,expectedVersion:draft.version});await refresh();setEditing(false);setMessage('Entwurf verworfen.');}
  catch(e){setError(String(e));}finally{setBusy(false);}
 }
 function adoptMissing(){
  if(locked)return;
  const seeds=sourceLinkRows(source.sourceSeeds);
  setRows(old=>old.map(r=>{const seed=seeds.find(s=>s.team===r.team)!;return {...r,schedule:r.schedule||seed.schedule,table:r.table||seed.table};}));
 }
 return <section><EditorHeader title="Quellenlinks" revision={source?.baseRevision} version={source?draft?.version:undefined} mode={source?(editing&&canEdit?'edit':'read'):undefined} actionsClass="sources-actions"
 actions={source?<>
    {!editing&&canEdit&&<button disabled={busy} onClick={begin}>Entwurf bearbeiten</button>}
    {editing&&<button disabled={busy} onClick={cancel}>Bearbeitung abbrechen</button>}
    {canEdit&&source.sourceSeeds&&<button disabled={locked} onClick={adoptMissing}>Fehlende Quellenlinks übernehmen</button>}
    <button className="draft-save" disabled={!canSave} onClick={save}>Entwurf speichern</button>
    {draft&&canDiscard&&<button disabled={busy} onClick={discard}>Entwurf verwerfen</button>}
    <DraftReadiness draft={draft} uid={uid} permissions={permissions} disabled={busy||dirty} refresh={refresh} onBusy={setBusy}/>
 </>:undefined}/>
  {error&&<p role="alert" className="notice">{error}</p>}
  {source?<>
   {foreign&&<p className="notice">Fremder Entwurf · schreibgeschützt</p>}
   {conflict&&<p className="notice">GitHub-Daten wurden seit der Entwurfserstellung geändert. Bearbeitung gesperrt; Entwurf bitte prüfen.</p>}
   {!valid&&editing&&<p role="alert" className="notice">Quellenlinks müssen gültige HTTPS-URLs sein oder leer bleiben.</p>}
   <div className="compact-editor">
    <Workspace list={<WorkspaceList label="Mannschaften" selected={team} onSelect={setTeam} disabled={busy} items={shown.map(r=>({
     id:r.team,label:teamName(r.team),detail:sourceLinkFields.filter(f=>Boolean(r[f])).length+' von 2 Quellenlinks',
     tag:editing&&!same(r,baseline.find(b=>b.team===r.team))?'Ungespeichert':undefined,tagStyle:'changed'
    }))}/>}>
     {entry&&<><div className="toolbar editor-subhead"><strong>{teamName(entry.team)}</strong></div>
      <fieldset disabled={locked} className="content-fields compact-fields">
       {sourceLinkFields.map(f=><label className="field" key={f}>{f==='schedule'?'Spielplan':'Tabelle'}<input aria-label={entry.team+' '+f} title={entry[f]} type="url" value={entry[f]} onChange={e=>{if(!locked)setRows(old=>old.map(r=>r.team===team?{...r,[f]:e.target.value}:r));}}/></label>)}
      </fieldset>
     </>}
    </Workspace>
   </div>
  </>:!error?<Loading label="Inhalte werden geladen …"/>:null}
  <p role="status">{message}</p>
 </section>;
}
