// OCR preselection is a draft; appearances require explicit user confirmation.
const normalize=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();
function nameVariants(person){
 const words=normalize(person.name.replace(/\s*\(.*?\)\s*/g,'')).split(' ');
 if(words.length<2)return [];
 return [...new Set([words.join(' '),[words.at(-1),...words.slice(0,-1)].join(' ')])];
}
export function suggestions(text,people){
 const hay=' '+normalize(text)+' ';
 return [...new Set(people.filter(p=>nameVariants(p).some(s=>hay.includes(' '+s+' '))).map(p=>p.name))];
}
export function autoSelection(text,people,manual=new Map()){
 const hay=' '+normalize(text)+' ',owners=new Map();
 for(const p of people)for(const variant of nameVariants(p)){
  if(!owners.has(variant))owners.set(variant,new Set());
  owners.get(variant).add(p.name);
 }
 const automatic=new Set();
 for(const p of people){
  if(!p.eligible||manual.has(p.name))continue;
  const variants=nameVariants(p).filter(v=>hay.includes(' '+v+' '));
  if(variants.length&&variants.every(v=>owners.get(v).size===1))automatic.add(p.name);
 }
 const selected=new Set([...automatic,...[...manual].filter(([name,on])=>on&&people.some(p=>p.name===name&&p.eligible)).map(([name])=>name)]);
 return {automatic,selected};
}
export function validateSelection(fixture,names,people,confirmed){
 if(!fixture||!(fixture.status==='fehlt'||fixture.editable))return 'Keine bearbeitbare Begegnung ausgewählt.';
 if(!confirmed)return 'Vollständige tatsächliche TTF-Aufstellung bestätigen.';
 const internal=[fixture.heim,fixture.gast].every(n=>n.toLowerCase().startsWith('ttf laudenbach'));
 if(names.length<3||names.length>(internal?12:6))return 'Für diese Begegnung 3–'+(internal?12:6)+' Spieler auswählen. Sonderfälle separat prüfen.';
 if(new Set(names).size!==names.length||names.some(n=>!people.some(p=>p.name===n&&p.eligible)))return 'Spieler nicht eindeutig zugeordnet.';
 return '';
}
export function payload(season,reports){
 return JSON.stringify({schemaVersion:1,saison:season,reports:[...reports.values()]},null,2);
}

export function groupFixtures(rows,filter='fehlt',team='all'){
 const groups=new Map();
 for(const g of rows){
  if(filter!=='all'&&g.status!==filter)continue;
  if(team!=='all'&&!g.teams.includes(Number(team)))continue;
  // A club derby is one encounter. In the all-team view list it once,
  // under the lower team number; a team filter can find it on either side.
  const owner=team==='all'?Math.min(...g.teams):Number(team);
  if(!groups.has(owner))groups.set(owner,[]);
  groups.get(owner).push(g);
 }
 return [...groups].sort(([a],[b])=>a-b).map(([team,fixtures])=>({team,fixtures:fixtures.sort((a,b)=>a.datum.localeCompare(b.datum)||a.heim.localeCompare(b.heim,'de')||a.gast.localeCompare(b.gast,'de'))}));
}
