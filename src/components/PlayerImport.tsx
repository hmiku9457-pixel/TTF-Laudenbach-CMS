import React,{useEffect,useState} from 'react';
import {OcrInput} from './OcrInput';
import {parsePlayerRows,importMatches,playerName,playerNameKey} from './player-import.mjs';
import type {Roster} from './TeamEditor';

type Item={id:string;firstName:string;lastName:string;qttr:string;target:string;include:boolean;ratingUncertain?:string};
export function PlayerImport({roster,locked,onApply,onBusy,onPending}:{roster:Roster;locked:boolean;onApply:(r:Roster)=>void;onBusy:(busy:boolean)=>void;onPending:(summary:string)=>void}){
 const [text,setText]=useState(''),[items,setItems]=useState<Item[]>([]),[unrecognized,setUnrecognized]=useState<string[]>([]),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{const summary=items.length?items.map(r=>(r.include?'✓ ':'○ ')+playerName(r)+' · QTTR '+(r.qttr||'—')+' · '+(r.target==='new'?'Neuer Spieler':roster.players.find(p=>p.id===r.target)?playerName(roster.players.find(p=>p.id===r.target)!):'Nicht zugeordnet')).join('\n'):text.trim();onPending(summary);},[text,items]);
 const updateText=(v:string)=>{setText(v);setItems([]);setUnrecognized([]);setConfirmed(false);onPending(v.trim()?'OCR-Spielertext noch nicht übernommen':'');};
 const build=()=>{const parsed=parsePlayerRows(text);setUnrecognized(parsed.unrecognized);setItems(parsed.rows.map(row=>{const matches=importMatches(row,roster.players);return {...row,id:crypto.randomUUID(),target:matches.length===1?matches[0].id:matches.length>1?'':'new',include:false};}));setConfirmed(false);setMessage(parsed.rows.length?'':'Keine Spieler erkannt. Bitte OCR-Text prüfen oder Zeilen ergänzen.');onPending(text.trim()?'OCR-Spielerimport noch nicht übernommen':'');};
 const patch=(id:string,v:Partial<Item>)=>{setItems(old=>old.map(r=>r.id===id?{...r,...v}:r));setConfirmed(false);onPending('OCR-Spielerimport noch nicht übernommen');};
 const chosen=items.filter(r=>r.include);
 const validRow=(r:Item)=>Boolean(r.target&&(r.target==='new'?r.firstName.trim()&&r.lastName.trim()&&!importMatches(r,roster.players).length:roster.players.some(p=>p.id===r.target))&&(!r.qttr||/^\d{1,4}$/.test(r.qttr))&&(!r.ratingUncertain||/^\d{3,4}$/.test(r.qttr)));
 const keys=chosen.map(r=>r.target==='new'?'new:'+playerNameKey(playerName(r)):r.target);
 const valid=chosen.length>0&&chosen.every(validRow)&&new Set(keys).size===keys.length;
 function apply(){
  if(locked||busy||!confirmed||!valid)return;
  const players=roster.players.map(p=>{const row=chosen.find(r=>r.target===p.id);return row&&row.qttr!==''?{...p,qttr:Number(row.qttr)}:p;});
  for(const row of chosen.filter(r=>r.target==='new'))players.push({id:crypto.randomUUID(),firstName:row.firstName.trim(),lastName:row.lastName.trim(),qttr:row.qttr===''?null:Number(row.qttr),teamId:null,secondaryTeamId:null,jes:false,inactive:false});
  onApply({...roster,players});setItems([]);setText('');setUnrecognized([]);setConfirmed(false);onPending('');setMessage(chosen.length+' Spieler übernommen. Jetzt Entwurf speichern.');
 }
 return <section className="panel player-import">
  <h2>Spielerimport aus Screenshot</h2>
  {!locked&&<><OcrInput profile="players" onText={updateText} onBusy={v=>{setBusy(v);onBusy(v);}}/>
   <label className="field">OCR-Text korrigieren<textarea aria-label="Spieler OCR-Text" value={text} disabled={busy} rows={5} onChange={e=>updateText(e.target.value)} placeholder="Q-TTR-Rangliste oder Thomas Muster 1234"/></label>
   <div className="toolbar"><button type="button" disabled={busy||!text.trim()} onClick={build}>Spieler erkennen und abgleichen</button><button type="button" disabled={busy} onClick={()=>{setItems(v=>[...v,{id:crypto.randomUUID(),firstName:'',lastName:'',qttr:'',target:'new',include:false}]);setConfirmed(false);onPending('OCR-Spielerimport noch nicht übernommen');}}>+ Zeile ergänzen</button></div>
   {unrecognized.length>0&&<details className="notice"><summary>{unrecognized.length} nicht eindeutig erkannte Zeilen – bitte prüfen</summary><ul>{unrecognized.map((line,i)=><li key={i}>{line}</li>)}</ul></details>}
   {items.length>0&&<><div className="toolbar"><span className="tag saved">{items.length} Spieler erkannt</span><button type="button" onClick={()=>{setItems(old=>old.map(r=>({...r,include:r.target!==''&&r.target!=='new'&&!r.ratingUncertain&&/^\d{3,4}$/.test(r.qttr)&&roster.players.some(p=>p.id===r.target&&p.qttr!==Number(r.qttr))})));setConfirmed(false);}}>Geänderte, zugeordnete Spieler auswählen</button><button type="button" onClick={()=>{setItems(old=>old.map(r=>({...r,include:false})));setConfirmed(false);}}>Auswahl aufheben</button></div><div className="table-scroll"><table className="player-import-table"><thead><tr><th>Übernehmen</th><th>Vorname</th><th>Nachname</th><th>QTTR</th><th>Zuordnung</th><th>Bisher</th><th/></tr></thead><tbody>
    {items.map(row=>{const target=roster.players.find(p=>p.id===row.target);return <tr key={row.id}><td><input aria-label={'Import '+playerName(row)+' übernehmen'} type="checkbox" checked={row.include} onChange={e=>patch(row.id,{include:e.target.checked})}/></td><td><input aria-label={'Import Vorname '+row.id} value={row.firstName} onChange={e=>patch(row.id,{firstName:e.target.value})}/></td><td><input aria-label={'Import Nachname '+row.id} value={row.lastName} onChange={e=>patch(row.id,{lastName:e.target.value})}/></td><td><input aria-label={'Import QTTR '+playerName(row)} inputMode="numeric" value={row.qttr} onChange={e=>patch(row.id,{qttr:e.target.value})}/>{row.ratingUncertain&&<small className="danger">{/^\d{3,4}$/.test(row.qttr)?'Korrigierter Wert – prüfen':'Unleserlich: '+row.ratingUncertain+' – bitte korrigieren'}</small>}</td><td><select aria-label={'Import Zuordnung '+playerName(row)} value={row.target} onChange={e=>patch(row.id,{target:e.target.value})}><option value="">Bitte zuordnen</option><option value="new">Neuer Spieler</option>{[...roster.players].sort((a,b)=>playerName(a).localeCompare(playerName(b),'de')).map(p=><option key={p.id} value={p.id}>{playerName(p)}{p.inactive?' (inaktiv)':''}</option>)}</select>{row.include&&!validRow(row)&&<small className="danger">Bitte Angaben oder Zuordnung prüfen.</small>}</td><td>{target?(target.qttr??'—'):'—'}</td><td><button type="button" aria-label={'Importzeile '+playerName(row)+' entfernen'} onClick={()=>{setItems(old=>old.filter(r=>r.id!==row.id));setConfirmed(false);}}>×</button></td></tr>;})}
   </tbody></table></div><p className="muted">Bestehende Spieler werden nur beim QTTR aktualisiert; leere Importwerte lassen den bisherigen QTTR unverändert. Neue Spieler bleiben ohne Mannschaftszuordnung. Inaktiv-Status, JES, Namen und bestehende Zuordnungen werden nicht automatisch verändert.</p>
   <label className="check"><input type="checkbox" checked={confirmed} disabled={!valid} onChange={e=>setConfirmed(e.target.checked)}/>Alle ausgewählten Werte und Zuordnungen anhand des Originals geprüft.</label><button type="button" className="draft-save" disabled={!valid||!confirmed||busy} onClick={apply}>Geprüfte Spieler übernehmen ({chosen.length})</button></>}
  </>}
  {locked&&<p className="muted">Entwurf bearbeiten, um Spieler zu importieren.</p>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
