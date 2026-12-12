// FitScan on Cloudflare Pages: open only with an invite code.
//
// Settings of the Pages project (Settings › Variables and Secrets, for Production and Preview), never in the repo:
//   INVITE_CODES  "name:code,name2:code2" – one code per friend; remove a friend's entry and they are locked out at once
//   COOKIE_SECRET a long random string – signs the access cookie
// Without either of them everything stays locked (fail closed).
//
// The cookie holds the friend's name and HMAC-SHA256(name:code, COOKIE_SECRET). Every request checks that this name
// still has this code in INVITE_CODES. The home-screen app on an iPhone keeps its own cookies, apart from Safari, so the
// code is typed in there once more: access works through the form, never through a link alone.
//
// Open without the cookie: the access page and its form (/__access), the web app manifest and the icons (browsers fetch
// the manifest without cookies, Android would find no icon and offer no install; they give nothing away). Everything
// else – the app, its scripts, sw.js, the data files – only with a valid cookie.

const COOKIE = 'fs_access';
const MAX_AGE = 400 * 24 * 3600;                       // 400 days, the longest a browser keeps a cookie
const PUBLIC = p => p === '/manifest.webmanifest' || p.startsWith('/icons/');
const enc = new TextEncoder();
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');   // codes: case and spaces do not matter (phone keyboards)

function codes(env) {
  const m = new Map();
  for (const part of String(env.INVITE_CODES || '').split(',')) {
    const i = part.indexOf(':'); if (i < 1) continue;
    const name = part.slice(0, i).trim().toLowerCase(), code = norm(part.slice(i + 1));
    if (/^[a-z0-9._-]{1,40}$/.test(name) && code.length >= 4) m.set(name, code);
  }
  return m;
}
async function sign(name, code, env) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.COOKIE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(name + ':' + code));
  return [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {                                  // compare without giving away how much matched
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const ready = env => !!(env.COOKIE_SECRET && env.COOKIE_SECRET.length >= 16 && codes(env).size);

async function allowed(req, env) {
  if (!ready(env)) return false;
  const raw = (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const v = raw.slice(COOKIE.length + 1), dot = v.lastIndexOf('.');
  if (dot < 1) return false;
  const name = v.slice(0, dot), code = codes(env).get(name);
  return !!code && same(v.slice(dot + 1), await sign(name, code, env));
}

// Where to go after the code: a path on this site only.
const safeNext = n => typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') && !/^\/__(access|logout)/.test(n) ? n : '/';

async function login(req, env) {
  const json = (req.headers.get('Accept') || '').includes('application/json');
  let f; try { f = await req.formData(); } catch { f = new FormData(); }
  const given = norm(f.get('code')), next = safeNext(f.get('next'));
  let name = null;
  if (ready(env) && given) for (const [n, c] of codes(env)) if (same(given, c)) { name = n; break; }
  if (!name) {
    await new Promise(r => setTimeout(r, 800));        // a brake on guessing
    const error = ready(env) ? 'wrong' : 'setup';
    return json ? Response.json({ ok: false, error }, { status: 401, headers: { 'Cache-Control': 'no-store' } }) : page(req, 401, error);
  }
  const cookie = `${COOKIE}=${name}.${await sign(name, codes(env).get(name), env)}; Max-Age=${MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`;
  const h = new Headers({ 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
  if (json) { h.set('Content-Type', 'application/json'); return new Response(JSON.stringify({ ok: true, next }), { headers: h }); }
  h.set('Location', next); return new Response(null, { status: 303, headers: h });
}

export async function onRequest(ctx) {
  const { request: req, env } = ctx, path = new URL(req.url).pathname;
  if (path === '/__access') {
    if (req.method === 'POST') return login(req, env);
    return (await allowed(req, env)) ? Response.redirect(new URL('/', req.url), 303) : page(req, 401);
  }
  if (path === '/__logout') return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store',
    'Set-Cookie': `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax` } });
  if (PUBLIC(path) || await allowed(req, env)) return ctx.next();
  // Locked: pages get the access page right at their own address (no redirect – the link, its ?query and #hash stay as
  // they are and the code leads back there), files a plain 401. Never 200, so no service worker or cache keeps it.
  const wantsPage = req.headers.get('Sec-Fetch-Mode') === 'navigate' || (req.headers.get('Accept') || '').includes('text/html');
  return wantsPage && (req.method === 'GET' || req.method === 'HEAD') ? page(req, 401)
    : new Response('Locked', { status: 401, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
}

// ---------- The access page: blue like the launch screen, one field, one button ----------
const TXT = {
  de: { title: 'FitScan', lead: 'Nur mit Einladung. Gib den Zugangscode ein, den du bekommen hast.', ph: 'Zugangscode', go: 'Weiter',
    wrong: 'Dieser Code passt nicht. Schau noch mal in die Nachricht mit der Einladung.', setup: 'Der Zugang ist noch nicht eingerichtet.',
    net: 'Keine Verbindung. Bitte gleich noch mal versuchen.', app: 'Die App auf dem Home-Bildschirm fragt einmal selbst nach dem Code – derselbe wie in Safari. Danach merkt sie ihn sich.' },
  en: { title: 'FitScan', lead: 'Invite only. Enter the access code you were given.', ph: 'Access code', go: 'Continue',
    wrong: 'This code does not match. Have another look at the invite message.', setup: 'Access is not set up yet.',
    net: 'No connection. Please try again in a moment.', app: 'The home-screen app asks for the code once by itself – the same one as in Safari. After that it remembers it.' },
};
function page(req, status, error = '') {
  const L = /^de\b/i.test(req.headers.get('Accept-Language') || 'de') ? 'de' : 'en', T = TXT[L];
  const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">
<meta name="theme-color" content="#2563eb"><title>FitScan</title>
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%;background:#2563eb;color:#fff;font:16px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:calc(32px + env(safe-area-inset-top)) 28px calc(32px + env(safe-area-inset-bottom));text-align:center}
svg{width:84px;height:84px;animation:in .55s cubic-bezier(.2,.8,.2,1) both}
h1{font:650 28px/1 -apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,sans-serif;letter-spacing:-.02em;animation:in .55s .06s cubic-bezier(.2,.8,.2,1) both}
p{max-width:320px;opacity:.86}
form{width:100%;max-width:320px;display:grid;gap:12px;margin-top:10px;animation:in .55s .12s cubic-bezier(.2,.8,.2,1) both}
input{width:100%;padding:16px;border:0;border-radius:16px;background:rgba(255,255,255,.16);color:#fff;font:600 22px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.14em;text-align:center;outline:none;transition:background .2s}
input::placeholder{color:rgba(255,255,255,.55);letter-spacing:.02em;font:500 18px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
input:focus{background:rgba(255,255,255,.24)}
button{padding:16px;border:0;border-radius:16px;background:#fff;color:#2563eb;font:650 17px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;cursor:pointer;transition:transform .12s,opacity .2s}
button:active{transform:scale(.98)}button:disabled{opacity:.6}
.err{min-height:1.45em;font-size:15px;font-weight:600;color:#fff}.err:not(:empty){animation:shake .35s}
.app{font-size:14px;opacity:.78;background:rgba(255,255,255,.1);padding:12px 14px;border-radius:14px}
[hidden]{display:none}
@keyframes in{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
@keyframes shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><main>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><path d="M8.5 16v-3M12 16V8M15.5 16v-5"/></svg>
<h1>${T.title}</h1><p>${T.lead}</p>
<form method="post" action="/__access" id="f" novalidate>
<input name="code" id="c" placeholder="${T.ph}" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="${T.ph}" required>
<input type="hidden" name="next" id="n" value="/">
<button id="b">${T.go}</button>
<div class="err" id="e" role="alert">${error ? T[error] : ''}</div>
</form>
<p class="app" id="a" hidden>${T.app}</p>
</main><script>
(()=>{const f=document.getElementById('f'),c=document.getElementById('c'),b=document.getElementById('b'),e=document.getElementById('e'),T=${JSON.stringify({ wrong: T.wrong, setup: T.setup, net: T.net })};
const q=new URLSearchParams(location.search),pre=q.get('code');q.delete('code');
const s=q.toString(),here=/^\\/__(access|logout)/.test(location.pathname)?'/':location.pathname+(s?'?'+s:'')+location.hash;
document.getElementById('n').value=here;
if(pre)c.value=pre;
if(navigator.standalone||matchMedia('(display-mode: standalone)').matches)document.getElementById('a').hidden=false;
if(!pre&&!matchMedia('(pointer: coarse)').matches)c.focus();
f.onsubmit=async ev=>{ev.preventDefault();if(!c.value.trim()){c.focus();return;}b.disabled=true;e.textContent='';
try{const r=await fetch('/__access',{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams(new FormData(f)),credentials:'same-origin'}),j=await r.json();
if(j.ok){try{localStorage.setItem('fitscan-code',c.value.trim())}catch(x){}
const to=j.next||'/';if(to===location.pathname+location.search+location.hash)location.reload();else location.replace(to);return;}
e.textContent=T[j.error]||T.wrong;c.select();}catch(x){e.textContent=T.net;}b.disabled=false;};})();
</script></body></html>`;
  return new Response(req.method === 'HEAD' ? null : html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' } });
}
