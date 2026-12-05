import {mkdir,copyFile,readdir} from 'node:fs/promises';
const target='public/ocr';await mkdir(target+'/core',{recursive:true});
await copyFile('node_modules/tesseract.js/dist/worker.min.js',target+'/worker.min.js');
const dir='node_modules/tesseract.js-core';
const names=(await readdir(dir)).filter(n=>/^tesseract-core.*\.wasm(?:\.js)?$/.test(n));
if(names.filter(n=>n.endsWith('.wasm.js')).length<4)throw Error('Missing OCR core variants');
for(const n of names)await copyFile(dir+'/'+n,target+'/core/'+n);
