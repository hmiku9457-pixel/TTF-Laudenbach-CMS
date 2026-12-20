const collator=new Intl.Collator('de',{sensitivity:'base',numeric:true});
const byName=(a,b)=>collator.compare(a.lastName??'',b.lastName??'')||collator.compare(a.firstName??'',b.firstName??'');
/** Presentation-only ordering. The original roster and member order are never mutated. */
export function sortMasterPlayers(players,key,direction){
 const sign=direction==='asc'?1:-1;
 return [...players].sort((a,b)=>{
  let comparison=0;
  if(key==='qttr'){
   const aMissing=!Number.isFinite(a.qttr),bMissing=!Number.isFinite(b.qttr);
   if(aMissing!==bMissing)return aMissing?1:-1;
   if(!aMissing)comparison=a.qttr-b.qttr;
  }else if(key==='jes'||key==='inactive'){
   comparison=Number(Boolean(a[key]))-Number(Boolean(b[key]));
  }else{
   comparison=collator.compare(a[key]??'',b[key]??'');
  }
  return comparison*sign||byName(a,b);
 });
}
