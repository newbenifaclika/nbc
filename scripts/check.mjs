import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('public/index.html'),js=read('public/app.js'),worker=read('src/worker.js'),schema=read('schema.sql');
const checks=[
  ['No duplicate frontend files at repository root',!['index.html','app.css','app.js','sw.js','manifest.webmanifest'].some(file=>fs.existsSync(path.join(root,file)))],
  ['Cloudflare configuration has no placeholders',!/PASTE_YOUR|ID_REAL|YOUR_DATABASE_ID/.test(read('wrangler.jsonc'))],
  ['No Supabase in frontend',!/supabase/i.test(js+html)],
  ['No lyrics feature',!/lyrics|letra/i.test(js+html)],
  ['No sharing feature',!/navigator\.share|shareTrack|shareAlbum|shareArtist/i.test(js+html)],
  ['D1 schema has tracks',/CREATE TABLE IF NOT EXISTS tracks/.test(schema)],
  ['Worker has R2 media range',/range: request\.headers/.test(worker)],
  ['Worker has signed session',/HttpOnly; Secure; SameSite=Strict/.test(worker)],
  ['Storage guard enabled',/STORAGE_SOFT_LIMIT_BYTES/.test(worker)],
  ['Progressive song rendering',/SONGS_PAGE=50/.test(js)],
  ['Media Session enabled',/mediaSession/.test(js)],
  ['Media responses omit Vary: Range',!/headers\.set\(\s*['"]Vary['"]\s*,\s*['"]Range['"]\s*\)/.test(worker)],
  ['No askConfirm typo in frontend',!/\baskConfirm\b/.test(js)],
];
let failed=0;for(const [name,ok] of checks){console.log(`${ok?'✓':'✗'} ${name}`);if(!ok)failed++}
const forbidden=[];for(const file of fs.readdirSync(path.join(root,'public'))){if(/\.(mp3|wav|m4a|ogg|jpe?g|png|webp)$/i.test(file))forbidden.push(file)}
console.log(`${forbidden.length?'✗':'✓'} No user media in public/`);if(forbidden.length){console.log(forbidden);failed++}
process.exitCode=failed?1:0;
