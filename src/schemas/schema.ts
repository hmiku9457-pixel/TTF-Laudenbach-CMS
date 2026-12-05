import {parse} from 'yaml';
import raw from './pages-cms.yml?raw';
export type Field={name:string;label?:string;type:string;required?:boolean;hidden?:boolean;default?:any;description?:string;list?:boolean|Record<string,unknown>;fields?:Field[];blockKey?:string;blocks?:{name:string;component:string}[];options?:{values?:(string|{name:string;label:string})[];maxlength?:number;format?:string;time?:boolean;media?:string|boolean;[key:string]:unknown};pattern?:{regex:string;message?:string}};
export type Collection={name:string;label:string;type:string;path?:string;format?:string;fields?:Field[];items?:Collection[];operations?:{create?:boolean;delete?:boolean;rename?:boolean}};
const schema=parse(raw) as {content:Collection[];components:Record<string,Field>};
export const components=schema.components;
export const collections=schema.content.flatMap(c=>c.type==='group'?(c.items||[]):[c]);
export function defaultValue(f:Field,ignoreList=false):any{
 if(f.default!==undefined)return structuredClone(f.default);
 if(f.list&&!ignoreList)return [];
 if(f.type==='object')return defaults(f.fields||[]);
 if(f.type==='boolean')return false;
 if(f.type==='number')return null;
 if(f.type==='block')return [];
 if(f.type==='select'){const v=f.options?.values?.[0];return typeof v==='string'?v:v?.name??'';}
 return '';
}
export function defaults(fields:Field[]){return Object.fromEntries(fields.map(f=>[f.name,defaultValue(f)]));}
export function validate(fields:Field[],data:any,prefix=''):string[]{
 const errors:string[]=[];
 for(const f of fields){const v=data?.[f.name],name=prefix+(f.label||f.name);
 if(f.required&&(v===undefined||v===null||v===''||(Array.isArray(v)&&!v.length)))errors.push(name+': Pflichtfeld');
 if(v===undefined||v===null||v==='')continue;
 const one=(item:any)=>{
 if(f.type==='object')errors.push(...validate(f.fields||[],item,name+' / '));
 else if(f.type==='block'){const b=f.blocks?.find(b=>b.name===item?.[f.blockKey||'type']);if(!b)errors.push(name+': Unbekannter Baustein');else errors.push(...validate(components[b.component]?.fields||[],item,name+' / '));}
 else if(typeof item==='string'){if(f.options?.maxlength&&item.length>f.options.maxlength)errors.push(name+': zu lang');if(f.pattern&&!new RegExp(f.pattern.regex).test(item))errors.push(name+': '+(f.pattern.message||'Ungültiges Format'));}
 };
 if(f.list||f.type==='block'){if(!Array.isArray(v))errors.push(name+': Liste erwartet');else v.forEach(one);}else one(v);
 }return errors;
}
export function moduleFor(c:Collection):string{
 if(c.name==='news')return 'news';
 if(c.name==='albums')return 'galleries';
 if(c.name==='navigation')return 'navigation';
 if(c.name==='links')return 'links';
 if(c.name==='teams')return 'teams';
 return 'pages';
}
export const editorial=collections.filter(c=>c.path?.startsWith('content/site/')||c.path?.startsWith('content/news')||c.path?.startsWith('content/custom-pages'));
