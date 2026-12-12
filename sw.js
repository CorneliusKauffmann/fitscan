// Raise together with APP_VERSION in index.html (shown on the launch screen).
const V='fitscan-v58', ML='fitscan-ml-1', BD='fitscan-body-1', SHELL=['./','index.html','style.css','i18n.js','foods.js','chains.js','icons.js','emoji.js','core.js','ui.js','diary.js','food.js','progress.js','body.js','bodyscan.js','mfpgrab.js','importer.js','mealscan.js','bodyai.js','gymfig.js','gymex.js','gym.js','gymstats.js','hair3d.js','body3d.js','bodyfig.js','gdrive.js','mfp.html','share.js','welcome.js','settings.js','manifest.webmanifest','vendor/chart.umd.min.js','vendor/zxing-reader.min.js','vendor/zxing_reader.wasm','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png'];
// The site sits behind an invite code (functions/_middleware.js). So that this worker never locks anyone out or keeps a
// locked page: only real files are kept – status 200 from this site – never the access page (401), never a redirect;
// pages come from the network first (a removed code takes effect at the next start), the cache is only for offline;
// /__access and /__logout always go to the network.
const OK=r=>!!r&&r.status===200&&r.type==='basic';
// Cloudflare Pages answers index.html and mfp.html with a redirect to the address without .html. A followed redirect may
// not be handed to a page later, so it is kept as a plain response of its own.
const clean=async r=>r.redirected?new Response(await r.blob(),{status:r.status,statusText:r.statusText,headers:r.headers}):r;
const keep=(c,k,r)=>clean(r).then(x=>c.put(k,x));
// cache:'reload' – take the files from the server, never from the browser's HTTP cache, otherwise a new version can be
// filled with the old files and keep showing them until the next update. One missing file: the update waits.
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(SHELL.map(u=>fetch(new Request(u,{cache:'reload'})).then(r=>{if(!OK(r))throw new Error(u+' '+r.status);return keep(c,u,r);})))));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!==ML&&k!==BD&&k!=='fitscan-img').map(k=>caches.delete(k)))));self.clients.claim();});
// Pages: the network first – what it says goes, the access page too. Offline, or no answer within 5 s: the kept copy.
function page(e,u){
  const key=u.origin+u.pathname;
  const net=fetch(e.request).then(r=>{if(OK(r)&&!r.redirected){const cp=r.clone();caches.open(V).then(c=>c.put(key,cp)).catch(()=>{});}return r;});
  const kept=()=>caches.match(key).then(r=>r||caches.match(e.request,{ignoreSearch:true})).then(r=>r||caches.match('./'));
  return Promise.race([net.catch(()=>null),new Promise(r=>setTimeout(()=>r('slow'),5000))]).then(async r=>{
    if(r&&r!=='slow')return r;
    return (await kept())||net;   // nothing kept: wait for the network after all
  });
}
// Files: the kept copy first (fast, offline), else the network – kept only when it is a real file.
const file=(e,cache,opt)=>caches.open(cache).then(c=>c.match(e.request,opt).then(r=>r||fetch(e.request).then(res=>{if(OK(res))keep(c,e.request,res.clone()).catch(()=>{});return res;})));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url); if(e.request.method!=='GET')return;
 if(u.origin===location.origin){
  if(/^\/__(access|logout)\b/.test(u.pathname))return;   // the access gate: never answered here
  if(e.request.mode==='navigate'){e.respondWith(page(e,u));return;}
  // body-scan models (MediaPipe ~25 MB, the cut-out network + runtime ~24 MB): own cache that survives app updates, fetched once on first use
  if(u.pathname.includes('/vendor/mediapipe/')||u.pathname.includes('/vendor/onnx/')){e.respondWith(file(e,ML,{ignoreSearch:true}));return;}
  // the 3D body (~0.7 MB per sex, body/m.bin, body/f.bin): its own cache as well – raise BD when tools/body_build.py changes them
  if(u.pathname.includes('/body/')){e.respondWith(file(e,BD,{ignoreSearch:true}));return;}
  e.respondWith(file(e,V,{ignoreSearch:true}));return;
 }
 if(u.hostname==='images.openfoodfacts.org'){e.respondWith(caches.open('fitscan-img').then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(res=>{c.put(e.request,res.clone());return res;}))));}
});
