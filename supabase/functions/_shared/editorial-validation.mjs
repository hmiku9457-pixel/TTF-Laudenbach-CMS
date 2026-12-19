import schema from './editorial-schema.mjs';
function validate(fields,data,errors,path=''){
 if(!data||typeof data!=='object'||Array.isArray(data)){errors.push(path+'Objekt erwartet');return;}
 for(const f of fields||[]){
  const name=path+(f.label||f.name),v=data[f.name];
  if(v==null||v===''||Array.isArray(v)&&!v.length){if(f.required)errors.push(name+': Pflichtfeld');continue;}
  const values=f.list||f.type==='block'?v:[v];
  if(!Array.isArray(values)){errors.push(name+': Liste erwartet');continue;}
  for(const x of values){
   if(f.type==='object')validate(f.fields,x,errors,name+' / ');
   else if(f.type==='block'){const b=f.blocks?.find(b=>b.name===x?.[f.blockKey||'type']);if(!b)errors.push(name+': Unbekannter Baustein');else validate(schema.components[b.component]?.fields,x,errors,name+' / ');}
   else if(f.type==='number'&&(typeof x!=='number'||!Number.isFinite(x)))errors.push(name+': Zahl erwartet');
   else if(f.type==='boolean'&&typeof x!=='boolean')errors.push(name+': Wahrheitswert erwartet');
   else if(typeof x==='string'){if(f.options?.maxlength&&x.length>f.options.maxlength)errors.push(name+': zu lang');if(f.pattern&&!new RegExp(f.pattern.regex).test(x))errors.push(name+': ungültiges Format');}
   else if(!['number','boolean','image','file'].includes(f.type))errors.push(name+': Text erwartet');
  }
 }
}
export function validateEditorial(d){
 const c=schema.collections.find(c=>c.name===d.object_key.split(':')[0]);if(!c)return;
 const errors=[];validate(c.fields,d.content,errors);
 if(errors.length)throw Error(errors.slice(0,8).join('; '));
}
