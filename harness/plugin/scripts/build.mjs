import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),out=path.resolve(root,'harness/plugin/vendor');
await fs.mkdir(out,{recursive:true});
for(const [source,name]of [['harness-crypto.js','harness-crypto.cjs'],['harness-course.js','harness-course.cjs']])await fs.copyFile(path.join(root,source),path.join(out,name));
await fs.mkdir(path.join(out,'server'),{recursive:true});for(const file of ['index.cjs','store.cjs','validation.cjs'])await fs.copyFile(path.join(root,'harness/server',file),path.join(out,'server',file));
console.log('Built standalone Academy bundle assets; no links to repository runtime files.');
