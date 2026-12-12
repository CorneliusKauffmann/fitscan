// Raise together with APP_VERSION in index.html (shown on the launch screen).
const V='fitscan-v56', ML='fitscan-ml-1', BD='fitscan-body-1', SHELL=['./','index.html','style.css','i18n.js','foods.js','chains.js','icons.js','emoji.js','core.js','ui.js','diary.js','food.js','progress.js','body.js','bodyscan.js','mfpgrab.js','importer.js','mealscan.js','bodyai.js','gymfig.js','gymex.js','gym.js','gymstats.js','hair3d.js','body3d.js','bodyfig.js','gdrive.js','mfp.html','share.js','welcome.js','settings.js','manifest.webmanifest','vendor/chart.umd.min.js','vendor/zxing-reader.min.js','vendor/zxing_reader.wasm','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png'];
// cache:'reload' – take the files from the server, never from the browser's HTTP cache (GitHub Pages: max-age 10 min),
// otherwise a new version can be filled with the old files and keep showing them until the next update.
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!==ML&&k!==BD&&k!=='fitscan-img').map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url); if(e.request.method!=='GET')return;
 // body-scan models (MediaPipe ~25 MB, the cut-out network + runtime ~24 MB): own cache that survives app updates, fetched once on first use
 if(u.origin===location.origin&&(u.pathname.includes('/vendor/mediapipe/')||u.pathname.includes('/vendor/onnx/'))){e.respondWith(caches.open(ML).then(c=>c.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{if(res.ok)c.put(e.request,res.clone());return res;}))));return;}
 // the 3D body (~0.7 MB per sex, body/m.bin, body/f.bin): its own cache as well – raise BD when tools/body_build.py changes them
 if(u.origin===location.origin&&u.pathname.includes('/body/')){e.respondWith(caches.open(BD).then(c=>c.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{if(res.ok)c.put(e.request,res.clone());return res;}))));return;}
 if(u.origin===location.origin){e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{const cp=res.clone();caches.open(V).then(c=>c.put(e.request,cp));return res;}).catch(()=>caches.match('index.html'))));return;}
 if(u.hostname==='images.openfoodfacts.org'){e.respondWith(caches.open('fitscan-img').then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(res=>{c.put(e.request,res.clone());return res;}))));}
});
