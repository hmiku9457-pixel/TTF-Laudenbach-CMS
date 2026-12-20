// Parse common roster screenshots; all recognised rows require explicit review.
export const playerName=p=>[p.firstName,p.lastName].filter(Boolean).join(' ').trim();
export const playerNameKey=(s)=>String(s??'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
export function parsePlayerRows(text){
 const rows=[],unrecognized=[];
 for(const raw of String(text??'').split(/\r?\n/)){
  let line=raw.trim().replace(/^\d{1,2}[.]\d{1,2}[.)]?\s+/,'').replace(/^\d{1,2}[.)]\s+/,'').trim();
  if(!line)continue;
  // Header lines, repeated column names, never treat them as players.
  if(/^(?:name|spieler(?:in)?|nachname|vorname|q-?ttr|ttr|position|rang|aufstellung|mannschaftsmeldung)(?:\s|$)/i.test(line)||/^(?:Herren|Damen|Jugend)\s+(?:\d+|[IVX]+)\s*$/i.test(line))continue;
  // Last column is QTTR; optional dash means unknown. Require a name with at least two words.
  const match=/^(.+?)\s+(\d{3,4}|[-–—])\s*$/.exec(line);
  if(!match){unrecognized.push(raw.trim());continue;}
  let name=match[1].trim().replace(/[|;]+$/,'').trim();
  if(!/^[\p{L}\p{M}][\p{L}\p{M}\s,.'’\-]*$/u.test(name)){unrecognized.push(raw.trim());continue;}
  let firstName,lastName;
  if(name.includes(',')){const parts=name.split(',');if(parts.length!==2){unrecognized.push(raw.trim());continue;}[lastName,firstName]=parts.map(s=>s.trim());}
  else {const [first,...rest]=name.split(/\s+/);firstName=first;lastName=rest.join(' ');}
  if(!firstName||!lastName){unrecognized.push(raw.trim());continue;}
  rows.push({firstName,lastName,qttr:/^\d+$/.test(match[2])?match[2]:''});
 }
 return {rows,unrecognized};
}
export function importMatches(row,players){
 const key=playerNameKey(playerName(row));
 return players.filter(p=>playerNameKey(playerName(p))===key);
}
