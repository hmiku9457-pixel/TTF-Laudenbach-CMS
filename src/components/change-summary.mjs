const labels={roster:'Spielerstamm',players:'Spieler',teams:'Mannschaften',firstName:'Vorname',lastName:'Nachname',qttr:'QTTR',jes:'JES',inactive:'Inaktiv',teamId:'Mannschaft',secondaryTeamId:'Weitere Mannschaft',memberOrder:'Aufstellung',lineupProvisional:'Vorläufige Aufstellung',captain:'Mannschaftsführer',captainId:'Mannschaftsführer',title:'Titel',body:'Text',text:'Text',description:'Beschreibung',name:'Name',date:'Datum',end_date:'Enddatum',images:'Bilder',albums:'Alben',active:'Aktiv',schedule:'Spielplan',table:'Tabelle',sources:'Quellenlinks',ergebnis:'Ergebnis',datum:'Datum',uhrzeit:'Uhrzeit',spielort:'Spielort',reports:'Spielberichte',confirmed:'Bestätigt',expectedResult:'Ergebnis',roleIds:'Rollen',displayName:'Anzeigename',permissions:'Berechtigungen',email:'E-Mail'};
const label=k=>labels[k]||k.replace(/_/g,' ');
const name=v=>v?.title||[v?.firstName,v?.lastName].filter(Boolean).join(' ')||v?.name||v?.team||v?.mannschaft||(v?.heim&&v?.gast?[v.datum,v.heim+' – '+v.gast].filter(Boolean).join(' · '):'')||v?.key||v?.id||'';
const identity=v=>v?.id??v?.key??v?.team??v?.mannschaft;
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const format=v=>v==null||v===''?'—':typeof v==='boolean'?(v?'Ja':'Nein'):Array.isArray(v)?v.map(format).join(', ')||'—':typeof v==='object'?Object.entries(v).filter(([k])=>!['id','key','revision','sourceRevisions','schemaVersion'].includes(k)).map(([k,x])=>label(k)+': '+format(x)).join(' · ')||'—':String(v);
export function summarizeChanges(before,after,root=''){
 const result=[];
 const walk=(a,b,path)=>{
  if(canonical(a)===canonical(b))return;
  if(Array.isArray(a)&&Array.isArray(b)){
   if([...a,...b].every(v=>v&&typeof v==='object'&&identity(v)!=null)&&new Set(a.map(identity)).size===a.length&&new Set(b.map(identity)).size===b.length){
    const am=new Map(a.map(v=>[identity(v),v])),bm=new Map(b.map(v=>[identity(v),v]));
    for(const id of new Set([...am.keys(),...bm.keys()]))walk(am.get(id),bm.get(id),[path,name(am.get(id)||bm.get(id))].filter(Boolean).join(' · '));
    if(a.length===b.length&&a.every(v=>bm.has(identity(v)))&&a.some((v,i)=>identity(v)!==identity(b[i])))result.push({label:path+' · Reihenfolge',before:a.map(name).join(', '),after:b.map(name).join(', ')});
    return;
   }
   if(a.length===b.length&&a.every(v=>v&&typeof v==='object')&&b.every(v=>v&&typeof v==='object')){a.forEach((v,i)=>walk(v,b[i],[path,name(v)||String(i+1)].filter(Boolean).join(' · ')));return;}
  }
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
   for(const k of new Set([...Object.keys(a),...Object.keys(b)]))walk(a[k],b[k],[path,label(k)].filter(Boolean).join(' · '));return;
  }
  result.push({label:path||'Inhalt',before:format(a),after:format(b)});
 };
 walk(before,after,root);return result;
}
