const CACHE='nbc-cloudflare-v43';
const SHELL=['/','/index.html','/app.css','/theme.js','/app.js','/manifest.webmanifest','/album-draft.js','/playback-tools.js','/audio-runtime.js','/icons/app-maskable-512.png?v=6','/icons/app-192.png?v=6','/icons/app-512.png?v=6','/icons/favicon-32.png?v=6','/icons/app-192.png','/icons/app-512.png','/icons/apple-touch-180.png?v=6','/icons/apple-touch-180.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(path=>new Request(path,{cache:'no-cache'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/media/'))return;
  event.respondWith((async()=>{
    try{
      const fresh=await fetch(req);
      if(fresh.ok&&fresh.status===200){const copy=fresh.clone();caches.open(CACHE).then(cache=>cache.put(req,copy)).catch(()=>{})}
      return fresh;
    }catch{
      return (await caches.match(req))||(await caches.match('/index.html'));
    }
  })());
});
