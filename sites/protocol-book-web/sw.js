// network first, cache as fallback: pages already opened work without reception
const C='pb-61boa1';self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['index.html','finder.html','moments.html','Heebo.ttf','fx.js','unlock.js','icon.png','img/book-cover.jpg','img/book-3d.webp'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x.indexOf('pb-')===0).map(x=>caches.delete(x))))));
// weak reception: after 3.5 seconds a saved copy is used if there is one (the network answer still refreshes the cache)
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||/\.mp4(\?|$)/.test(e.request.url)||/\/api\//.test(e.request.url)||new URL(e.request.url).origin!==location.origin)return;
const net=fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r});
e.respondWith(new Promise(res=>{let done=false;const fb=()=>caches.match(e.request,{ignoreSearch:true}).then(m=>{if(m&&!done){done=true;res(m)}return m});
const t=setTimeout(fb,3500);net.then(r=>{clearTimeout(t);if(!done){done=true;res(r)}}).catch(()=>{clearTimeout(t);fb().then(m=>{if(!done){done=true;res(m||Response.error())}})})}))});