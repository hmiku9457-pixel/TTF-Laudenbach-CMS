// Conservative OCR parsers. Never infer a score or invent a fixture.
export const TEAMS = ['Herren1','Herren2','Herren3','Herren4','Herren5','Jugend1','Jugend2'];
export const FIELDS = ['rang','mannschaft','partien','siege','unentschieden','niederlagen','spiele','spieleDifferenz','punkte'];
export const norm = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[|]/g,' ').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export const isoDate = s => { const m=String(s).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0') : String(s).slice(0,10); };
export const matchKey = g => [isoDate(g.datum),norm(g.heim),norm(g.gast)].join('|');
export const canonical = t => t==='Herren3'?'Herren2':t;
const validScore = s => /^\d{1,2}:\d{1,2}$/.test(s) && s.split(':').map(Number).every(n=>n<=20) && s!=='0:0';
const signature = rows => rows.map(r=>norm(r.mannschaft)).sort().join('|');
const lines = text => String(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const today = () => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); };
function dateMatches(iso,m) {
  if(!m) return false;
  const [year,month,day]=iso.split('-');
  return Number(day)===Number(m[1]) && Number(month)===Number(m[2]) && (!m[3] || year.endsWith(m[3]));
}
// OCR may lose a colon or confuse the Roman team suffix II/III with l/I.
export function normalizeGameScore(value){
  const s=String(value??'').trim().replace(/\s*:\s*/g,':');
  if(!validScore(s))return '';
  return s.split(':').map(Number).join(':');
}
export function parseGames(text,schedules,scope='auto',now=today()) {
  const fixtures=TEAMS.filter(t=>scope==='auto'||scope===t).flatMap(team=>(schedules[team]||[]).map(g=>({...g,team})));
  const matches=[],drafts=[],warnings=[];
  let date=null;
  for(const raw of lines(text)){
    const line=norm(raw);
    const iso=line.match(/(?:^|\s)(\d{4})-(\d{2})-(\d{2})(?=\s|$)/);
    const explicit=iso?[iso[0],iso[3],iso[2],iso[1]]:line.match(/(?:^|\s)(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4}|\d{2})?(?=\s|$)/);
    if(explicit)date=explicit;
    if(!date)continue;
    // Keep digits in the score untouched: normalize Roman suffixes only in team-name matching.
    const candidates=[], shifted=[];
    const year=date[3]?.length===4?date[3]:date[3]?.length===2?'20'+date[3]:null;
    const screenshotDate=year?year+'-'+date[2].padStart(2,'0')+'-'+date[1].padStart(2,'0'):null;
    for(const g of fixtures){
      const exact=dateMatches(isoDate(g.datum),date), oldDate=isoDate(g.datum);
      const days=screenshotDate?Math.abs(Date.parse(screenshotDate)-Date.parse(oldDate))/86400000:Infinity;
      const canShift=!exact&&!g.ergebnis&&screenshotDate<=now&&days<=30&&days>0;
      if((!exact&&!canShift)||oldDate>now)continue;
      const namePattern=name=>esc(norm(name)).replace(/\b[ivx]+\b/g,m=>m.replace(/i/g,'[il1]'));
      const pattern=new RegExp('(?:^| )'+namePattern(g.heim)+' (?:- |vs\.? |: )?'+namePattern(g.gast)+'(?: (.*))?$');
      const m=line.match(pattern);
      if(!m)continue;
      const tail=(m[1]||'').trim();
      if(!tail||/^[-–—]+$/.test(tail))continue;
      const scoreMatch=tail.match(/^(\d{1,2}\s*:\s*\d{1,2}|\d{1,4}\s*:|\d{1,4})(?=\s|$)/);
      const rawScore=scoreMatch?scoreMatch[1].replace(/\s/g,''):tail;
      let ergebnis=normalizeGameScore(rawScore),note='';
      if(!ergebnis&&/^\d{2}$/.test(rawScore)&&validScore(rawScore[0]+':'+rawScore[1])){
        ergebnis=rawScore[0]+':'+rawScore[1];note='Fehlender Doppelpunkt ergänzt – Original prüfen';
      }
      if(!ergebnis)note='Ergebnis unvollständig – bitte am Screenshot ergänzen';
      const entry={team:g.team,datum:exact?oldDate:screenshotDate,heim:g.heim,gast:g.gast,ergebnis,rawScore,note,old:g.ergebnis||''};
      if(exact)candidates.push(entry);else shifted.push({...entry,previousDatum:oldDate});
    }
    const pool=candidates.length?candidates:shifted;
    const unique=[...new Map(pool.map(g=>[canonical(g.team)+'|'+matchKey(g)+'|'+(g.previousDatum||''),g])).values()];
    if(unique.length===1){const g=unique[0];drafts.push(g);if(g.ergebnis&&!g.previousDatum)matches.push(g);}
    else if(unique.length>1)warnings.push('Mehrdeutige Begegnung: '+raw);
    else if(explicit&&line.includes('ttf laudenbach')&&/\d\s*(?:[v✓]+)?$/.test(line))warnings.push('Nicht sicher zugeordnet: '+raw);
  }
  return {matches,drafts,warnings};
}
export function applyGameEdits(parsed,edits={},confirmedDates={}){
  const matches=[],warnings=[...parsed.warnings],drafts=(parsed.drafts||[]).map(g=>{
    const id=canonical(g.team)+'|'+matchKey(g),manual=Object.hasOwn(edits,id);
    const value=manual?String(edits[id]).trim():(g.ergebnis||g.rawScore);
    const ergebnis=manual?normalizeGameScore(value):g.ergebnis;
    const dateConfirmed=!g.previousDatum||confirmedDates[id]===g.previousDatum;
    const dateIssue=!dateConfirmed?'Terminabweichung bestätigen ('+g.previousDatum+' → '+g.datum+')':'';
    const scoreIssue=!ergebnis?'Ergebnis ergänzen (OCR: '+g.rawScore+')':g.old&&g.old!==ergebnis?'Abweichendes vorhandenes Ergebnis – Original prüfen':'';
    const issue=[dateIssue,scoreIssue].filter(Boolean).join(' · ');
    if(issue)warnings.push(g.heim+' – '+g.gast+' ('+g.datum+'): '+issue);
    else matches.push({...g,ergebnis});
    return {...g,id,value,ergebnis,manual,issue,dateConfirmed,dateIssue,scoreIssue};
  });
  return {matches,drafts,warnings};
}
// Expose row and field diagnostics for the editor; keep the same import constraints.
export function tableIssues(rows,previous){
  const issues=[], add=(row,fields,message)=>issues.push({team:row?.mannschaft||'',fields,message});
  if(!previous?.length || rows.length!==previous.length || signature(rows)!==signature(previous)){
    add(null,[],'Unvollständige oder abweichende Mannschaftsliste');return issues;
  }
  const ranks=new Map(),old=new Map(previous.map(r=>[norm(r.mannschaft),r]));
  const counts=['partien','siege','unentschieden','niederlagen'];
  for(const r of rows){
    const missing=FIELDS.filter(k=>typeof r[k]!=='string'||!r[k].trim());
    if(missing.length)add(r,missing,'Fehlende Tabellenwerte');
    const rank=Number(r.rang),name=norm(r.mannschaft);
    if(!/^\d+$/.test(r.rang)||rank<1||rank>rows.length){
      add(r,['rang'],'Ungültiger Rang');
    }else if(ranks.has(rank)){
      add(r,['rang'],'Doppelte Platzierung');add(ranks.get(rank),['rang'],'Doppelte Platzierung');
    }else ranks.set(rank,r);
    const badCounts=counts.filter(k=>!/^\d{1,2}$/.test(r[k]));
    if(badCounts.length)add(r,badCounts,'Ungültige Anzahl Partien/S/U/N');
    else if(Number(r.partien)!==Number(r.siege)+Number(r.unentschieden)+Number(r.niederlagen))add(r,counts,'Partien stimmen nicht mit S/U/N überein');
    const validGames=/^\d{1,3}:\d{1,3}$/.test(r.spiele);
    if(!validGames)add(r,['spiele'],'Ungültiges Spielverhältnis (Format z. B. 71:51)');
    if(!/^\d{1,3}:\d{1,3}$/.test(r.punkte))add(r,['punkte'],'Ungültige Punkte');
    if(!/^[+-]?\d{1,3}$/.test(r.spieleDifferenz))add(r,['spieleDifferenz'],'Spieledifferenz fehlt oder ist ungültig');
    else if(validGames){
      const [a,b]=r.spiele.split(':').map(Number);
      if(a-b!==Number(r.spieleDifferenz))add(r,['spiele','spieleDifferenz'],'Spieledifferenz stimmt nicht');
    }
    const prior=old.get(name);
    if(!prior)continue;
    const regressed=counts.filter(k=>/^\d{1,2}$/.test(r[k])&&Number(r[k])<Number(prior[k]));
    if(regressed.length)add(r,regressed,'Älterer oder widersprüchlicher Tabellenstand');
    if(validGames){
      const [a,b]=r.spiele.split(':').map(Number),[pa,pb]=prior.spiele.split(':').map(Number);
      if(a<pa||b<pb)add(r,['spiele'],'Älterer oder widersprüchlicher Spielestand (bisher '+prior.spiele+')');
    }
  }
  return issues;
}
export function validateTable(rows,previous){
  const issue=tableIssues(rows,previous)[0];
  return issue?(issue.team?issue.team+': ':'')+issue.message:'';
}
// Recovery uses known team names and arithmetic, never guessed missing score digits.
const teamOCR = s => norm(s).replace(/\b[il1]{1,4}\b/g,m=>'i'.repeat(m.length));
const signed = n => n>0?'+'+n:String(n);
const pairOK = s => /^\d{1,3}:\d{1,3}$/.test(s);
function countOptions(tokens, prior) {
  const digits=tokens.join('').replace(/[.,]/g,'');
  if(!/^\d{4,8}$/.test(digits))return [];
  const out=[];
  function walk(offset,parts){
    if(parts.length===4){
      if(offset!==digits.length)return;
      const [g,w,d,l]=parts.map(Number);
      if(g===w+d+l && parts.every((v,i)=>Number(v)>=Number(prior[['partien','siege','unentschieden','niederlagen'][i]])))out.push(parts.map(v=>String(Number(v))));
      return;
    }
    for(let n=1;n<=2;n++){
      const s=digits.slice(offset,offset+n);
      if(s.length===n && !(n===2&&s[0]==='0'))walk(offset+n,[...parts,s]);
    }
  }
  // An already separated row must not be reinterpreted if it contradicts the totals.
  if(tokens.length===4 && tokens.every(t=>/^\d{1,2}$/.test(t))){
    const [g,w,d,l]=tokens.map(Number);
    return g===w+d+l&&tokens.every((v,i)=>Number(v)>=Number(prior[['partien','siege','unentschieden','niederlagen'][i]]))?[tokens.map(v=>String(Number(v)))]:[];
  }
  walk(0,[]);return [...new Map(out.map(a=>[a.join(','),a])).values()];
}
// Match a known club name independently of the promotion/relegation icon and rank.
function splitKnownRow(raw,previous){
  const words=raw.trim().split(/\s+/), hits=[];
  for(const prior of previous){
    const name=teamOCR(prior.mannschaft), n=prior.mannschaft.trim().split(/\s+/).length;
    for(let i=0;i<=Math.min(4,words.length-n-1);i++){
      if(teamOCR(words.slice(i,i+n).join(' '))!==name)continue;
      const tail=words.slice(i+n).join(' ');
      if(!/^\d/.test(tail))continue;
      const prefix=words.slice(0,i).join(' ');
      const rank=prefix.match(/(?:^|\s)(\d{1,2})[.)]?$/);
      hits.push({prior,rawName:words.slice(i,i+n).join(' '),rank:rank?String(Number(rank[1])):'',tail});
    }
  }
  // Prefer the longest matching team name (e.g. II over the first team).
  hits.sort((a,b)=>b.rawName.length-a.rawName.length);
  if(!hits.length||hits[1]?.rawName.length===hits[0].rawName.length)return null;
  return hits[0];
}
function recoverRow(raw,hit,rankHint){
  const {prior,rawName,rank,tail}=hit;
  const repairs=[], row={rang:rank,mannschaft:prior.mannschaft,partien:'',siege:'',unentschieden:'',niederlagen:'',spiele:'',spieleDifferenz:'',punkte:''};
  if(!rank)repairs.push('Rang im OCR-Text unlesbar');
  if(norm(rawName)!==norm(prior.mannschaft))repairs.push('Mannschaftsname abgeglichen');
  const tokens=tail.replace(/[–—−]/g,'-').replace(/\s*:\s*/g,':').replace(/([+-])\s+(\d)/g,'$1$2').trim().split(/\s+/);
  if(tokens.length<4)return {row,repairs:[...repairs,'Zahlenspalten fehlen']};
  const points=tokens.pop(),diffRaw=tokens.pop(),score=tokens.pop();
  // OCR sometimes attaches an icon-like digit before an otherwise readable signed value.
  const diff=diffRaw.replace(/^\d([+-]\d{1,3})$/,'$1');
  if(diff!==diffRaw)repairs.push('Störzeichen vor Differenz entfernt');
  const opts=countOptions(tokens,prior);
  if(opts.length===1){
    ['partien','siege','unentschieden','niederlagen'].forEach((k,i)=>row[k]=opts[0][i]);
    if(tokens.join(' ')!==opts[0].join(' '))repairs.push('Zusammengezogene S/U/N-Spalten getrennt');
  }else repairs.push('Partien/S/U/N nicht eindeutig: '+tokens.join(' '));
  const diffKnown=/^[+-]?\d{1,3}$/.test(diff);
  const magnitude=diffKnown?Math.abs(Number(diff)):null;
  const hasSign=/^[+-]/.test(diff);
  if(pairOK(score)){
    row.spiele=score;
    const [a,b]=score.split(':').map(Number);
    if(diffKnown && (hasSign?Number(diff)===a-b:magnitude===Math.abs(a-b))){
      row.spieleDifferenz=signed(a-b);
      if(diff!==row.spieleDifferenz)repairs.push('Vorzeichen der Differenz ergänzt');
    }else if(!diffKnown){row.spieleDifferenz=signed(a-b);repairs.push('Differenz aus lesbarem Spielverhältnis berechnet');}
    else {row.spieleDifferenz=diff;repairs.push('Spielverhältnis und Differenz widersprechen sich');}
  }else if(/^\d{2,6}$/.test(score)){
    const [pa,pb]=prior.spiele.split(':').map(Number), choices=[], plausible=[];
    for(let i=1;i<score.length;i++){
      const a=score.slice(0,i),b=score.slice(i);
      if(a.length>3||b.length>3|| (a.length>1&&a.startsWith('0'))||(b.length>1&&b.startsWith('0')))continue;
      if(Number(a)<pa||Number(b)<pb)continue;
      const delta=Number(a)-Number(b);
      const games=opts.length===1?Number(opts[0][0]):null;
      const advance=games===null?null:games-Number(prior.partien);
      // A maximum of 20 individual games per encounter is a conservative upper bound.
      if(advance!==null && (Number(a)+Number(b)-pa-pb>20*advance))continue;
      plausible.push([Number(a),Number(b)]);
      if(diffKnown&&(hasSign?delta===Number(diff):Math.abs(delta)===magnitude))choices.push([Number(a),Number(b)]);
    }
    if(choices.length===1){
      const [a,b]=choices[0];row.spiele=a+':'+b;row.spieleDifferenz=signed(a-b);repairs.push('Fehlender Doppelpunkt im Spielverhältnis ergänzt');
    }else if(plausible.length===1 && (!diffKnown||!hasSign)){
      const [a,b]=plausible[0];row.spiele=a+':'+b;row.spieleDifferenz=signed(a-b);
      repairs.push('Spielverhältnis aus vorhandenen Ziffern getrennt; Differenz abweichend/unlesbar – Original prüfen');
    }else {row.spieleDifferenz=hasSign?diff:'';repairs.push('Spielverhältnis unlesbar: '+score);}
  }else {row.spieleDifferenz=diffKnown&&hasSign?diff:'';repairs.push('Spielverhältnis unlesbar: '+score);}
  if(pairOK(points))row.punkte=points;
  else if(opts.length===1){
    const [g,w,d,l]=opts[0].map(Number),[pw,pl]=prior.punkte.split(':').map(Number);
    if(pw===2*Number(prior.siege)+Number(prior.unentschieden)&&pl===2*Number(prior.niederlagen)+Number(prior.unentschieden)){
      const calculated=(2*w+d)+':'+(2*l+d);
      // Never silently override an intact pair; malformed input remains a reviewed suggestion.
      row.punkte=calculated;repairs.push('Punkte aus S/U/N berechnet ('+points+') – Original prüfen');
    }else repairs.push('Punkte unlesbar: '+points);
  }else repairs.push('Punkte unlesbar: '+points);
  return {row,repairs,raw,rankHint};
}
export function recoverTable(text,tables,scope='auto'){
  const source=lines(text), candidates=[];
  for(const team of TEAMS.filter(t=>scope==='auto'||scope===t)){
    const previous=tables[team]||[];
    if(!previous.length)continue;
    const recognized=[],used=new Set();
    for(const raw of source){
      const hit=splitKnownRow(raw,previous);
      if(!hit||used.has(hit.prior.mannschaft))continue;
      used.add(hit.prior.mannschaft);recognized.push(recoverRow(raw,hit,recognized.length+1));
    }
    if(recognized.length>=Math.min(3,previous.length))candidates.push({team:canonical(team),previous,recognized});
  }
  const unique=[...new Map(candidates.map(c=>[c.team,c])).values()].sort((a,b)=>b.recognized.length-a.recognized.length);
  const best=unique[0];
  if(!best||unique[1]?.recognized.length===best.recognized.length)return null;
  const {team,previous,recognized}=best;
  // Only infer unreadable ranks when all teams are present in order and the
  // readable ranks anchor the sequence. Never reorder a partial screenshot.
  const readable=recognized.filter(e=>e.row.rang);
  const mismatches=recognized.filter((e,i)=>e.row.rang&&Number(e.row.rang)!==i+1);
  if(recognized.length===previous.length&&readable.length>=Math.ceil(previous.length/2)){
    const truncated=mismatches.length===1&&String(mismatches[0].rankHint).length===2&&mismatches[0].row.rang.length===1&&String(mismatches[0].rankHint).includes(mismatches[0].row.rang);
    if(!mismatches.length||truncated)for(const e of recognized){
      const expected=String(e.rankHint);
      if(e.row.rang!==expected){e.row.rang=expected;e.repairs.push('Rang anhand der vollständigen Reihenfolge ergänzt');}
    }
  }
  const missing=previous.filter(r=>!recognized.some(e=>e.row.mannschaft===r.mannschaft));
  for(const p of missing)recognized.push({row:{rang:'',mannschaft:p.mannschaft,partien:'',siege:'',unentschieden:'',niederlagen:'',spiele:'',spieleDifferenz:'',punkte:''},repairs:['Zeile nicht erkannt'],raw:''});
  const rows=recognized.map(e=>e.row);
  return {team,rows,old:previous,entries:recognized,problem:validateTable(rows,previous),recognizedCount:rows.length-missing.length};
}

export function parseTables(text,tables,scope='auto'){
  const rawRows=[];
  for(const raw of lines(text)){
    // click-TT: Rang, Name, Partien, S, U, N, Spiele, Differenz, Punkte.
    const m=raw.replace(/[–—−]/g,'-').replace(/\s*:\s*/g,':').match(/^(\d{1,2})[.)]?\s+(.+?)\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,3}:\d{1,3})\s+([+-]?\s*\d{1,3})\s+(\d{1,3}:\d{1,3})\s*$/);
    if(!m) continue;
    const [,rang,mannschaft,partien,siege,unentschieden,niederlagen,spiele,diff,punkte]=m;
    const n=Number(diff.replace(/\s/g,''));
    rawRows.push({rang,mannschaft,partien,siege,unentschieden,niederlagen,spiele,spieleDifferenz:n>0?'+'+n:String(n),punkte});
  }
  if(!rawRows.length) return recoveryResult(text,tables,scope,[]);
  const candidates=[], problems=[];
  for(const team of TEAMS.filter(t=>scope==='auto'||scope===t)){
    const previous=tables[team]||[];
    const names=new Map(previous.map(r=>[norm(r.mannschaft),r.mannschaft]));
    const relevant=rawRows.filter(r=>names.has(norm(r.mannschaft)));
    const rows=relevant.map(r=>({...r,mannschaft:names.get(norm(r.mannschaft))})).sort((a,b)=>Number(a.rang)-Number(b.rang));
    const problem=validateTable(rows,previous);
    if(!problem && relevant.length===rawRows.length) candidates.push({team:canonical(team),rows,old:previous});
    else if(relevant.length) problems.push({team,count:relevant.length,total:previous.length,problem:problem||'Weitere Tabellenzeilen erkannt'});
  }
  const unique=[...new Map(candidates.map(t=>[t.team,t])).values()];
  if(unique.length===1) return {tables:unique,warnings:[]};
  const best=problems.sort((a,b)=>b.count-a.count)[0];
  return recoveryResult(text,tables,scope,[unique.length>1?'Tabellenzuordnung mehrdeutig':best?best.team+': '+best.count+'/'+best.total+' Zeilen – '+best.problem:'Keine Tabelle zu den bekannten Mannschaften passend']);
}
function recoveryResult(text,tables,scope,warnings){
  const draft=recoverTable(text,tables,scope);
  if(!draft)return {tables:[],warnings};
  const notes=draft.entries.flatMap(e=>e.repairs.map(msg=>e.row.mannschaft+': '+msg));
  // Even valid automatic repairs are prominently disclosed for manual review.
  if(!draft.problem)return {tables:[{team:draft.team,rows:draft.rows.slice().sort((a,b)=>Number(a.rang)-Number(b.rang)),old:draft.old}],warnings:[],repairs:notes,draft};
  return {tables:[],warnings:[draft.team+': '+draft.recognizedCount+'/'+draft.rows.length+' Mannschaften erkannt – '+draft.problem],repairs:notes,draft};
}
// Spieledifferenz is always derived, never a manually editable source value.
// Keep the original OCR disagreement visible so the user can check the score.
export function scoreDifference(value){
  const s=String(value??'').trim().replace(/\s*:\s*/g,':');
  if(!pairOK(s))return '';
  const [a,b]=s.split(':').map(Number);
  return signed(a-b);
}
export function applyDraftEdits(draft,edits={}){
  const entries=draft.entries.map(e=>{
    const manual=edits[e.row.mannschaft]||{},row={...e.row};
    for(const k of FIELDS)if(k!=='mannschaft'&&k!=='spieleDifferenz'&&Object.hasOwn(manual,k))row[k]=String(manual[k]).trim();
    row.spiele=String(row.spiele??'').trim().replace(/\s*:\s*/g,':');
    const repairs=[...e.repairs],derived=scoreDifference(row.spiele);
    if(derived&&row.spieleDifferenz!==derived)repairs.push('Spieledifferenz aus '+row.spiele+' neu berechnet ('+derived+') – Spielverhältnis am Original prüfen');
    row.spieleDifferenz=derived;
    if(Object.keys(manual).some(k=>k!=='spieleDifferenz'))repairs.push('Manuell korrigiert');
    return {...e,row,repairs};
  });
  const rows=entries.map(e=>e.row),issues=tableIssues(rows,draft.old);
  return {...draft,entries,rows,issues,problem:validateTable(rows,draft.old)};
}
export function buildBatch(results){
  const m=new Map(),t=new Map(),badM=new Set(),badT=new Set(),warnings=results.flatMap(r=>r.warnings||[]);
  for(const result of results){
    for(const g of result.matches||[]){
      const k=canonical(g.team)+'|'+matchKey(g);
      if(g.old && g.old!==g.ergebnis){badM.add(k);warnings.push('Vorhandenes Ergebnis weicht ab: '+g.heim+' – '+g.gast);continue;}
      if(m.has(k)&&(m.get(k).ergebnis!==g.ergebnis||(m.get(k).previousDatum||'')!==(g.previousDatum||''))){badM.add(k);warnings.push('Widersprüchliche Screenshots: '+g.heim+' – '+g.gast);}
      m.set(k,g);
    }
    for(const row of result.tables||[]){
      const k=canonical(row.team);
      if(t.has(k)&&JSON.stringify(t.get(k).rows)!==JSON.stringify(row.rows)){badT.add(k);warnings.push('Widersprüchliche Tabellen: '+k);}
      t.set(k,row);
    }
  }
  const matches=[...m].filter(([k,g])=>!badM.has(k)&&g.old!==g.ergebnis).map(([,g])=>g);
  const tables=[...t].filter(([k,row])=>!badT.has(k)&&JSON.stringify(row.rows)!==JSON.stringify(row.old)).map(([,row])=>row);
  return {matches,tables,warnings:[...new Set(warnings)],unchanged:m.size+t.size-matches.length-tables.length-badM.size-badT.size};
}
export function exportBatch(batch){
  return JSON.stringify({schemaVersion:1,matches:batch.matches.map(({team,datum,heim,gast,ergebnis,previousDatum})=>({team,datum,heim,gast,ergebnis,...(previousDatum?{previousDatum}:{})})),tables:batch.tables.map(({team,rows})=>({team,rows}))},null,2);
}

export function scheduleDate(value){
 const iso=isoDate(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
 const [y,m,d]=iso.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d));
 if(dt.toISOString().slice(0,10)!==iso)return '';
 return ['So','Mo','Di','Mi','Do','Fr','Sa'][dt.getUTCDay()]+'.,'+' '+String(d).padStart(2,'0')+'.'+String(m).padStart(2,'0')+'.'+y;
}
// Recognize only known home/away pairings. Changes require explicit confirmation;
// incomplete date/time or ambiguous pairings remain manual review items.
export function parseSchedules(text,schedules,scope='auto'){
 const fixtures=TEAMS.filter(t=>scope==='auto'||t===scope).flatMap(team=>(schedules[team]||[]).map(g=>({...g,team})));
 const drafts=[],warnings=[];let date=null;
 for(const raw of lines(text)){
  const line=norm(raw),d=line.match(/\b(\d{4})-(\d{2})-(\d{2})\b/),de=line.match(/\b(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4}|\d{2})?(?=\s|$)/);
  if(d)date={day:d[3],month:d[2],year:d[1]};else if(de)date={day:de[1],month:de[2],year:de[3]?(de[3].length===2?'20'+de[3]:de[3]):''};
  const namePattern=name=>esc(norm(name)).replace(/\b[ivx]+\b/g,m=>m.replace(/i/g,'[il1]'));
  const found=fixtures.flatMap(g=>{const m=line.match(new RegExp('(?:^| )'+namePattern(g.heim)+' (?:- |vs\\.? |: )?'+namePattern(g.gast)+'(?: |$)'));return m?[{g,m}]:[];});
  if(!found.length){if(line.includes('ttf laudenbach')&&date)warnings.push('Nicht sicher zugeordnet: '+raw);continue;}
  const exact=found.filter(({g})=>date&&dateMatches(isoDate(g.datum),[null,date.day,date.month,date.year]));
  const pool=exact.length?exact:found;
  const unique=[...new Map(pool.map(x=>[(x.g.team.startsWith('Jugend')?'J':'H')+'|'+matchKey(x.g),x])).values()];
  if(unique.length!==1){warnings.push('Mehrdeutige Spielpaarung: '+raw);continue;}
  const {g,m}=unique[0],prefix=line.slice(0,m.index).trim(),time=prefix.match(/\b([01]?\d|2[0-3])\s*:\s*([0-5]\d)\b/);
  const ownDate=date&&(date.year||exact.length)?scheduleDate((date.year||isoDate(g.datum).slice(0,4))+'-'+date.month.padStart(2,'0')+'-'+date.day.padStart(2,'0')):'';
  const after=time?prefix.slice(time.index+time[0].length).trim():'';
  const venue=/^\d{1,2}$/.test(after)?after:g.spielort||'';
  drafts.push({team:g.team,key:JSON.stringify([g.datum,g.heim,g.gast]),datum:ownDate,uhrzeit:time?time[1].padStart(2,'0')+':'+time[2]:'',spielort:venue,old:g,raw,note:!ownDate||!time?'Datum oder Uhrzeit ergänzen.':!exact.length?'Terminabweichung anhand des Originals prüfen.':''});
 }
 return {drafts,warnings};
}
