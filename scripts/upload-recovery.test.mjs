import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import {webcrypto} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const UUID='c49276c0-a03b-4db9-81dc-45717a51d72c';
function environment(){
  const files=new Map(),albums=new Map(),tracks=new Map();let bytes=0,puts=0,heads=0;
  const DB={prepare(sql){return {bind(...values){this.values=values;return this},async first(){
    if(sql.includes('app_settings'))return {value:String(bytes)};
    if(sql.includes('FROM albums WHERE id='))return albums.get(this.values[0])||null;
    if(sql.includes('FROM tracks WHERE id='))return tracks.get(this.values[0])||null;
    if(sql.includes('SELECT 1 AS used'))return [...albums.values()].some(a=>a.cover_key===this.values[0])?{used:1}:null;
    return null;
  },async all(){if(sql.includes('SELECT name FROM artists'))return {results:['Neggoneko','erizo eskizo','xAMMO','TGT','Perrancos','Dasito'].map(name=>({name}))};return {results:[...tracks.values()].filter(t=>t.album_id===this.values[0]).sort((a,b)=>a.track_number-b.track_number)}},
  async run(){if(sql.includes('app_settings'))bytes=Number(this.values[0]);return {success:true}},sql,values:[]}},
  async batch(statements){
    for(const s of statements)if(s.sql.startsWith('INSERT INTO albums')&&albums.has(s.values[0]))throw Error('UNIQUE constraint failed');
    for(const s of statements){const v=s.values;
      if(s.sql.startsWith('INSERT INTO albums'))albums.set(v[0],{id:v[0],title:v[1],cover_key:v[2]});
      if(s.sql.startsWith('INSERT INTO tracks'))tracks.set(v[0],{id:v[0],title:v[1],album_id:v[2],track_number:v[3],audio_key:v[5],cover_key:v[6]??null});
    }
  }};
  return {DB,MEDIA:{
    async head(key){heads++;return files.get(key)||null},
    async get(key,options={}){
      const obj=files.get(key);if(!obj)return null;
      const rangeHeader=options?.range?.get?.('Range');
      if(rangeHeader){
        const m=rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
        if(!m)throw new Error('10039: invalid range');
        const start=Number(m[1]),end=m[2]?Math.min(obj.size-1,Number(m[2])):obj.size-1;
        if(start>=obj.size||end<start)throw new Error('10039: range not satisfiable');
        return {...obj,body:obj.raw.slice(start,end+1),range:{offset:start,length:end-start+1}};
      }
      return {...obj,body:obj.raw};
    },
    async put(key,body,options){
      puts++;
      const raw=new Uint8Array(await new Response(body).arrayBuffer());
      const object={
        size:raw.byteLength,raw,httpEtag:`"etag-${puts}"`,etag:`etag-${puts}`,
        uploaded:new Date('2026-01-01T00:00:00Z'),
        customMetadata:options.customMetadata,
        writeHttpMetadata(h){if(options?.httpMetadata?.contentType)h.set('Content-Type',options.httpMetadata.contentType);if(options?.httpMetadata?.cacheControl)h.set('Cache-Control',options.httpMetadata.cacheControl)},
      };
      files.set(key,object);return object;
    },
    async delete(key){files.delete(key)}
  },
    ADMIN_PASSWORD:'test-password',SESSION_SECRET:'test-secret',STORAGE_SOFT_LIMIT_BYTES:100,
    state:{files,albums,tracks,get bytes(){return bytes},get puts(){return puts},get heads(){return heads}}
  };
}
async function session(env){
  const response=await worker.fetch(new Request('https://example.test/api/auth/login',{method:'POST',body:JSON.stringify({password:'test-password'})}),env);
  assert.equal(response.status,200);return response.headers.get('set-cookie').split(';')[0];
}
function post(path,cookie,body,headers={}){return new Request('https://example.test'+path,{method:'POST',headers:{Cookie:cookie,...headers},body})}
test('upload retry reuses R2 object and does not charge storage twice, including at the limit',async()=>{
  const env=environment(),cookie=await session(env);
  const path='/api/upload?kind=audio&name=test.mp3&upload_id='+UUID;
  const headers={'Content-Type':'audio/mpeg','X-File-Size':'100'};
  let response=await worker.fetch(post(path,cookie,new Uint8Array(100),headers),env);assert.equal(response.status,200);
  const first=await response.json();
  response=await worker.fetch(post(path,cookie,new Uint8Array(100),headers),env);
  assert.equal(response.status,200);const retried=await response.json();
  assert.equal(retried.key,first.key);assert.equal(retried.reused,true);assert.equal(env.state.puts,1);assert.equal(env.state.bytes,100);
});
test('upload identifiers are validated and cannot be reused for another file',async()=>{
  const env=environment(),cookie=await session(env);
  const path='/api/upload?kind=audio&name=test.mp3&upload_id='+UUID,headers={'Content-Type':'audio/mpeg','X-File-Size':'3'};
  assert.equal((await worker.fetch(post(path,cookie,new Uint8Array(3),headers),env)).status,200);
  assert.equal((await worker.fetch(post(path,cookie,new Uint8Array(2),{...headers,'X-File-Size':'2'}),env)).status,409);
  assert.equal((await worker.fetch(post(path.replace(UUID,'bad'),cookie,new Uint8Array(3),headers),env)).status,400);
});
test('album retry after a lost response returns the original album without duplicate tracks',async()=>{
  const env=environment(),cookie=await session(env);
  const data={upload_id:UUID,title:'Test album',cover_key:'covers/test.png',tracks:[{title:'One',artists:['Neggoneko'],audio_key:'audio/one.mp3'},{title:'Two',artists:['xAMMO'],audio_key:'audio/two.mp3'}]};
  const first=await worker.fetch(post('/api/albums',cookie,JSON.stringify(data)),env);assert.equal(first.status,201);
  const original=await first.json(),second=await worker.fetch(post('/api/albums',cookie,JSON.stringify(data)),env);
  assert.equal(second.status,200);assert.deepEqual((await second.json()).track_ids,original.track_ids);assert.equal(env.state.albums.size,1);assert.equal(env.state.tracks.size,2);
  data.tracks[0].audio_key='audio/different.mp3';
  assert.equal((await worker.fetch(post('/api/albums',cookie,JSON.stringify(data)),env)).status,409);
});
test('recovery endpoints still require authentication',async()=>{
  const env=environment();const response=await worker.fetch(post('/api/upload?kind=audio&name=a.mp3&upload_id='+UUID,'',new Uint8Array(1),{'X-File-Size':'1','Content-Type':'audio/mpeg'}),env);
  assert.equal(response.status,401);assert.equal(env.state.puts,0);
});

test('installed-app icons include correctly sized PNGs and a maskable version',async()=>{
  const {readFile}=await import('node:fs/promises');
  const manifest=JSON.parse(await readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
  assert.ok(manifest.icons.some(icon=>icon.purpose.includes('maskable')));
  for(const [name,size] of [['app-192.png',192],['app-512.png',512],['apple-touch-180.png',180]]){
    const png=await readFile(new URL('../public/icons/'+name,import.meta.url));
    assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
  }
});
test('draft metadata survives unavailable file storage and clearing cannot resurrect it',async()=>{
  const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
  const memory=new Map(),window={};
  runInNewContext(await readFile(new URL('../public/album-draft.js',import.meta.url),'utf8'),{
    window,indexedDB:{open(){throw Error('storage unavailable')}},
    localStorage:{getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)},setTimeout,clearTimeout,Date,JSON
  });
  const draft={version:1,id:UUID,title:'My album',cover:{key:'covers/saved.png',file:{name:'local.png'}},rows:[{title:'My track',artists:['xAMMO'],key:'audio/saved.mp3',file:{name:'local.mp3'},fileInfo:{name:'local.mp3',size:200}}]};
  const saved=await window.NBCAlbumDraft.save(draft);assert.equal(saved.persistent,true);assert.equal(saved.filesStored,false);
  const recovered=await window.NBCAlbumDraft.read();assert.equal(recovered.title,draft.title);assert.equal(recovered.rows[0].key,draft.rows[0].key);assert.equal(recovered.rows[0].file,null);
  await window.NBCAlbumDraft.clear();assert.equal((await window.NBCAlbumDraft.read()).cleared,true);
});

test('handleMedia omits Vary: Range and only calls head() when If-Range is present',async()=>{
  const env=environment(),cookie=await session(env);
  const up=await worker.fetch(post('/api/upload?kind=audio&name=range.mp3&upload_id='+UUID,cookie,new Uint8Array([0,1,2,3,4,5,6,7,8,9]),{'Content-Type':'audio/mpeg','X-File-Size':'10'}),env);
  assert.equal(up.status,200);
  const {url}=await up.json(),headsBefore=env.state.heads;

  const full=await worker.fetch(new Request('https://example.test'+url),env);
  assert.equal(full.status,200);
  assert.equal(full.headers.get('Vary'),null);
  assert.equal(full.headers.get('Accept-Ranges'),'bytes');
  assert.equal(full.headers.get('Content-Length'),'10');
  assert.equal(env.state.heads,headsBefore);

  const partial=await worker.fetch(new Request('https://example.test'+url,{headers:{Range:'bytes=0-3'}}),env);
  assert.equal(partial.status,206);
  assert.equal(partial.headers.get('Vary'),null);
  assert.equal(partial.headers.get('Content-Range'),'bytes 0-3/10');
  assert.equal(partial.headers.get('Content-Length'),'4');
  assert.equal((await partial.arrayBuffer()).byteLength,4);
  assert.equal(env.state.heads,headsBefore);

  const matched=await worker.fetch(new Request('https://example.test'+url,{headers:{Range:'bytes=0-3','If-Range':full.headers.get('ETag')}}),env);
  assert.equal(matched.status,206);
  assert.equal(matched.headers.get('Vary'),null);
  assert.equal(matched.headers.get('Content-Range'),'bytes 0-3/10');
  assert.equal(env.state.heads,headsBefore+1);

  const mismatched=await worker.fetch(new Request('https://example.test'+url,{headers:{Range:'bytes=0-3','If-Range':'"stale-etag"'}}),env);
  assert.equal(mismatched.status,200);
  assert.equal(mismatched.headers.get('Vary'),null);
  assert.equal(mismatched.headers.get('Content-Range'),null);
  assert.equal(mismatched.headers.get('Content-Length'),'10');
  assert.equal((await mismatched.arrayBuffer()).byteLength,10);
  assert.equal(env.state.heads,headsBefore+2);
});

test('invalid non-empty cover_key and malformed %ZZ URLs return 400 or 404 instead of 500',async()=>{
  const env=environment(),cookie=await session(env);
  env.state.tracks.set('t1',{id:'t1',title:'Existing',album_id:null,track_number:null,audio_key:'audio/existing.mp3',cover_key:null});
  env.state.albums.set('a1',{id:'a1',title:'Album',cover_key:'covers/ok.png'});
  env.state.tracks.set('t2',{id:'t2',title:'Album Track',album_id:'a1',track_number:1,audio_key:'audio/t2.mp3',cover_key:null});

  for(const badCover of ['../evil.png','/covers/abs.png','unknown/bad.png']){
    const cRes=await worker.fetch(post('/api/tracks',cookie,JSON.stringify({title:'Bad Cover',artists:['Neggoneko'],audio_key:'audio/ok.mp3',cover_key:badCover})),env);
    assert.equal(cRes.status,400);
    const uRes=await worker.fetch(new Request('https://example.test/api/tracks/t1',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({title:'Existing',artists:['Neggoneko'],cover_key:badCover})}),env);
    assert.equal(uRes.status,400);
    const aRes=await worker.fetch(new Request('https://example.test/api/albums/a1',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({title:'Album',cover_key:badCover,existing:[{id:'t2',title:'Album Track',artists:['Neggoneko'],track_number:1}]})}),env);
    assert.equal(aRes.status,400);
  }

  assert.equal((await worker.fetch(new Request('https://example.test/media/audio/%ZZ.mp3'),env)).status,404);
  assert.equal((await worker.fetch(new Request('https://example.test/api/tracks/%ZZ/play',{method:'POST'}),env)).status,400);
  for(const path of ['/api/tracks/%ZZ','/api/albums/%ZZ','/api/artists/%ZZ']){
    const res=await worker.fetch(new Request('https://example.test'+path,{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({title:'X'})}),env);
    assert.equal(res.status,400);
  }
});

test('mutating /api/* requests reject mismatched Origin with 403 while requests without Origin succeed',async()=>{
  const env=environment(),cookie=await session(env);
  env.state.tracks.set('t1',{id:'t1',title:'Existing',album_id:null,track_number:null,audio_key:'audio/existing.mp3',cover_key:null});

  for(const [method,path,body] of [
    ['POST','/api/tracks',{title:'Cross',artists:['Neggoneko'],audio_key:'audio/x.mp3'}],
    ['PUT','/api/tracks/t1',{title:'Updated',artists:['Neggoneko']}],
    ['DELETE','/api/tracks/t1',undefined],
    ['POST','/api/tracks/t1/play',undefined],
  ]){
    const res=await worker.fetch(new Request('https://example.test'+path,{
      method,
      headers:{Cookie:cookie,Origin:'https://evil.test','Content-Type':'application/json'},
      ...(body?{body:JSON.stringify(body)}:{}),
    }),env);
    assert.equal(res.status,403);
  }

  const ok=await worker.fetch(post('/api/tracks',cookie,JSON.stringify({title:'Allowed',artists:['Neggoneko'],audio_key:'audio/allowed.mp3'})),env);
  assert.equal(ok.status,201);
});
