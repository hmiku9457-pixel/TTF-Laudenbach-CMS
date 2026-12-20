import {rankingHeader,rankingParts} from './player-import.mjs';
/** Locate only questionable rating cells using the actual header and row bounding boxes.
 *  No fixed screenshot resolution, rank number or position based matching. */
export function rankingRatingCells(data){
 const header=data.lines?.find(l=>rankingHeader(l.text));
 const field=header?.words?.find(w=>/^q[-–]?ttr$/i.test(w.text));
 if(!field)return [];
 const b=field.bbox,w=b.x1-b.x0;
 if(w<10)return [];
 return (data.lines||[]).flatMap(l=>{
  const parts=rankingParts(l.text.trim());
  if(!parts?.uncertain)return [];
  const h=l.bbox.y1-l.bbox.y0;
  if(h<5||l.bbox.y0<=b.y1)return [];
  return [{original:l.text.trim(),prefix:parts.prefix,rect:{left:Math.max(0,Math.floor(b.x0-w*.14)),right:Math.ceil(b.x1-w*.12),top:Math.max(0,Math.floor(l.bbox.y0-h*.3)),bottom:Math.ceil(l.bbox.y1+h*.5)}}];
 }).slice(0,20);
}
// Only accept an independently agreeing reading; partial or conflicting numbers stay visibly unresolved.
export function agreedRating(readings){
 const valid=readings.filter(x=>/^\d{3,4}$/.test(x.text.trim()));
 return valid.length===readings.length&&valid.length>=2&&new Set(valid.map(x=>x.text.trim())).size===1&&valid.some(x=>x.confidence>=55)?valid[0].text.trim():'';
}
export async function refineRankingRatings(worker,data,crop){
 const cells=rankingRatingCells(data);
 if(!cells.length)return data.text;
 let text=data.text;
 // Tesseract PSM 7 = a single line of text, numeric characters only.
 try{
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789'});
  for(const cell of cells){
   const readings=[];
   for(const threshold of [null,150]){
    const image=await crop(cell.rect,threshold);
    const result=await worker.recognize(image);
    readings.push({text:result.data.text,confidence:result.data.confidence});
   }
   const rating=agreedRating(readings);
   if(rating)text=text.replace(cell.original,cell.prefix+' '+rating);
  }
  return text;
 }finally{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});}
}
