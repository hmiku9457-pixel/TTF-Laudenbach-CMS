// Parse common roster screenshots and the Q-TTR ranking table. All rows require explicit review.
export const playerName=p=>[p.firstName,p.lastName].filter(Boolean).join(' ').trim();
export const playerNameKey=(s)=>String(s??'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
export const rankingHeader=s=>/\brang\b.*\bspieler\b.*\bverein\b.*\bq\s*[-–]?\s*ttr\b/i.test(s);
// Positions and national ranks are NOT ratings. Only read the field following the club.
export function rankingParts(s){
 const m=/^\s*((?:[\d?NIl|]{1,3}\s+)?\d{1,3}(?:[.,]\d{3})+|(?:[\d?NIl|]{1,3}\s+)?\d{4,8})\s+(?:[mwd]\s+)?(?:[|()○●]\s*)*(.+?)\s+(TTF\s+Laudenbach)\b\s*(.*?)\s*$/iu.exec(s);
 if(!m)return null;
 const rating=m[4].replace(/^[\s~|:]+/,'').replace(/[\s@○●◯•®©~|]+$/,'').trim();
 const qttr=/^\d{3,4}$/.test(rating)?rating:'';
 return {name:m[2].trim(),qttr,rating,uncertain:!qttr&&!/^[-–—]$/.test(rating),prefix:s.slice(0,s.toLocaleLowerCase('de').lastIndexOf(m[3].toLocaleLowerCase('de'))+m[3].length).trim()};
}
function nameParts(name){
 if(!/^[\p{L}\p{M}][\p{L}\p{M}\s,.'’\-]*$/u.test(name))return null;
 let firstName,lastName;
 if(name.includes(',')){const parts=name.split(',');if(parts.length!==2)return null;[lastName,firstName]=parts.map(s=>s.trim());}
 else {const [first,...rest]=name.split(/\s+/);firstName=first;lastName=rest.join(' ');}
 return firstName&&lastName?{firstName,lastName}:null;
}
export function parsePlayerRows(text){
 const rows=[],unrecognized=[];
 for(const raw of String(text??'').split(/\r?\n/)){
  const line=raw.trim();
  if(!line||rankingHeader(line))continue;
  const ranking=rankingParts(line);
  if(ranking){
   const parts=nameParts(ranking.name);
   if(!parts){unrecognized.push(line);continue;}
   rows.push({...parts,qttr:ranking.qttr,...(ranking.uncertain?{ratingUncertain:ranking.rating||'nicht erkannt'}:{})});
   continue;
  }
  const short=line.replace(/^\d{1,2}[.]\d{1,2}[.)]?\s+/,'').replace(/^\d{1,2}[.)]\s+/,'').trim();
  if(/^(?:name|spieler(?:in)?|nachname|vorname|q-?ttr|ttr|position|rang|aufstellung|mannschaftsmeldung)(?:\s|$)/i.test(short)||/^(?:Herren|Damen|Jugend)\s+(?:\d+|[IVX]+)\s*$/i.test(short))continue;
  const match=/^(.+?)\s+(\d{3,4}|[-–—])\s*$/.exec(short);
  if(!match){unrecognized.push(line);continue;}
  const parts=nameParts(match[1].trim().replace(/[|;]+$/,'').trim());
  if(!parts){unrecognized.push(line);continue;}
  rows.push({...parts,qttr:/^\d+$/.test(match[2])?match[2]:''});
 }
 return {rows,unrecognized};
}
export function importMatches(row,players){
 const key=playerNameKey(playerName(row));
 return players.filter(p=>playerNameKey(playerName(p))===key);
}
