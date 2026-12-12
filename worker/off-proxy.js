// FitScan → Open Food Facts. Adds products that are missing there with FitScan's one app account, so people using
// the app need no account of their own. The account's name and password are secrets of this worker (OFF_USER,
// OFF_PASS) and never appear in the app's public code.
//
// It is careful with a shared database: it only creates products that do not exist yet (nothing anyone entered is
// overwritten), checks every value (barcode check digit, ranges, energy against the macros), takes requests only from
// the app's own site, and limits how much one address can send. Each install sends a random id (app_uuid), so Open
// Food Facts' moderators can block a single troublemaker without blocking FitScan.
//
// POST /product  JSON { code, name, name_de?, brand?, qty?, unit?, n: { kcal, p, c, f, sug, fib?, salt, sat? }, src, uuid, ver }
// POST /image    form { code, field: front | nutrition | ingredients | other, file, uuid, ver }
// → JSON { ok: true } | { ok: false, error: 'exists' | 'invalid' | 'rate' | 'forbidden' | 'off' | ..., msg }

const OFF = 'https://world.openfoodfacts.org';
const SITES = ['https://fitscan-3f3.pages.dev'];
const PREVIEW = /^https:\/\/[a-z0-9-]+\.fitscan-3f3\.pages\.dev$/;   // dev.… and the other preview builds of Cloudflare Pages
const LIMIT = { n: 30, ms: 60 * 60 * 1000 };   // requests per address and hour (per worker instance; a brake, not a wall)
const MAX_IMAGE = 6 * 1024 * 1024;

const hits = new Map();
function limited(ip, now = Date.now()) {
  const a = (hits.get(ip) || []).filter(x => now - x < LIMIT.ms);
  a.push(now); hits.set(ip, a);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.at(-1) > LIMIT.ms) hits.delete(k);
  return a.length > LIMIT.n;
}
const allowed = (origin, env) => SITES.includes(origin) || PREVIEW.test(origin) || String(env.EXTRA_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(origin)
  || (env.DEV === '1' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
const fail = (error, msg = '', status = 400) => Object.assign(new Error(msg || error), { error, status });
const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = allowed(origin, env);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : SITES[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST' || !ok) return json({ ok: false, error: 'forbidden' }, 403, cors);
    if (!env.OFF_USER || !env.OFF_PASS) return json({ ok: false, error: 'setup', msg: 'OFF_USER / OFF_PASS missing' }, 500, cors);
    if (limited(req.headers.get('CF-Connecting-IP') || 'local')) return json({ ok: false, error: 'rate' }, 429, cors);
    const path = new URL(req.url).pathname;
    try {
      if (path === '/product') return json(await addProduct(await req.json(), env), 200, cors);
      if (path === '/image') return json(await addImage(await req.formData(), env), 200, cors);
      return json({ ok: false, error: 'notfound' }, 404, cors);
    } catch (e) {
      return json({ ok: false, error: e.error || 'server', msg: String(e.message || e).slice(0, 200) }, e.status || 500, cors);
    }
  },
};

// ---------- Checks ----------
function gtinOk(c) {
  if (!/^\d{8}$|^\d{12,14}$/.test(c)) return false;
  const d = c.split('').map(Number), check = d.pop();
  const sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0);
  return (10 - sum % 10) % 10 === check;
}
function code(c) {
  c = String(c || '').trim();
  if (!gtinOk(c)) throw fail('invalid', 'barcode');
  if (/^(2|02|04)/.test(c.padStart(13, '0'))) throw fail('invalid', 'in-store barcode');   // shop-internal numbers
  return c;
}
const text = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (x, lo, hi, name) => { const v = +x; if (!Number.isFinite(v) || v < lo || v > hi) throw fail('invalid', name); return Math.round(v * 100) / 100; };
const meta = b => ({ uuid: /^[0-9a-f-]{36}$/i.test(b.uuid || '') ? b.uuid : '', ver: text(b.ver, 12) || '?' });

function nutrition(n = {}) {
  const o = { kcal: num(n.kcal, 0, 900, 'kcal'), p: num(n.p, 0, 100, 'protein'), c: num(n.c, 0, 100, 'carbs'), f: num(n.f, 0, 100, 'fat'),
    sug: num(n.sug ?? 0, 0, 100, 'sugar'), salt: num(n.salt ?? 0, 0, 100, 'salt') };
  if (n.fib != null && n.fib !== '') o.fib = num(n.fib, 0, 100, 'fiber');
  if (n.sat != null && n.sat !== '') o.sat = num(n.sat, 0, 100, 'saturated fat');
  if (o.sug > o.c + 0.5) throw fail('invalid', 'sugar above carbs');
  if (o.sat != null && o.sat > o.f + 0.5) throw fail('invalid', 'saturated above fat');
  if (o.p + o.c + o.f + (o.fib || 0) + o.salt > 105) throw fail('invalid', 'more than 100 g');
  const calc = 4 * o.p + 4 * o.c + 9 * o.f + 2 * (o.fib || 0);
  if (Math.abs(o.kcal - calc) > Math.max(40, 0.25 * calc)) throw fail('invalid', 'energy does not fit the nutrients');
  return o;
}

// ---------- Open Food Facts ----------
const ua = (env, ver) => `FitScan/${ver} (${env.CONTACT || 'https://github.com/CorneliusKauffmann/fitscan'})`;
async function exists(c, env, ver) {
  const r = await fetch(`${OFF}/api/v2/product/${c}.json?fields=code`, { headers: { 'User-Agent': ua(env, ver) } });
  if (r.status === 404) return false;
  if (!r.ok) throw fail('off', 'lookup HTTP ' + r.status, 502);
  return (await r.json()).status === 1;
}
async function offPost(path, form, env, ver) {
  form.set('user_id', env.OFF_USER); form.set('password', env.OFF_PASS);
  const r = await fetch(OFF + path, { method: 'POST', body: form, headers: { 'User-Agent': ua(env, ver) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429 || r.status >= 500) throw fail('off', 'HTTP ' + r.status, 502);
  if (!r.ok) throw fail('off', 'HTTP ' + r.status + ' ' + (j.status_verbose || ''), r.status === 403 ? 500 : 400);
  return j;
}
const app = (form, m) => { form.set('app_name', 'FitScan'); form.set('app_version', m.ver); if (m.uuid) form.set('app_uuid', m.uuid); };

export async function addProduct(b, env) {
  const c = code(b.code), m = meta(b), n = nutrition(b.n);
  const name = text(b.name, 80), nameDe = text(b.name_de, 80), brand = text(b.brand, 60), lang = b.lang === 'en' ? 'en' : 'de';
  if (name.length < 2) throw fail('invalid', 'name');
  if (await exists(c, env, m.ver)) return { ok: false, error: 'exists' };   // never overwrite what is there
  const f = new FormData();
  f.set('code', c); f.set('lc', 'de'); f.set('cc', 'de'); f.set('lang', 'de');
  f.set(`product_name_${lang}`, name); if (lang !== 'de' && nameDe) f.set('product_name_de', nameDe);
  if (brand) f.set('add_brands', brand);
  if (b.qty) { const q = num(b.qty, 1, 50000, 'quantity'); f.set('quantity', `${q} ${b.unit === 'ml' ? 'ml' : 'g'}`); }
  f.set('nutrition_data_per', '100g');
  const put = (k, v, unit = 'g') => { if (v == null) return; f.set(`nutriment_${k}`, String(v)); f.set(`nutriment_${k}_unit`, unit); };
  put('energy-kcal', n.kcal, 'kcal'); put('fat', n.f); put('saturated-fat', n.sat); put('carbohydrates', n.c); put('sugars', n.sug);
  put('fiber', n.fib); put('proteins', n.p); put('salt', n.salt);
  app(f, m);
  f.set('comment', `FitScan ${m.ver} – ${b.src === 'ai' ? 'values read from the package photo by AI, checked by the user' : 'values typed in from the package by the user'}`);
  const j = await offPost('/cgi/product_jqm2.pl', f, env, m.ver);
  if (j.status !== 1) throw fail('off', j.status_verbose || 'not saved', 502);
  return { ok: true };
}

const FIELDS = { front: 'front_de', nutrition: 'nutrition_de', ingredients: 'ingredients_de', other: 'other' };
export async function addImage(fd, env) {
  const c = code(fd.get('code')), m = meta({ uuid: fd.get('uuid'), ver: fd.get('ver') }), field = FIELDS[fd.get('field')], file = fd.get('file');
  if (!field) throw fail('invalid', 'field');
  if (!file || typeof file === 'string' || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > MAX_IMAGE || file.size < 2000) throw fail('invalid', 'image');
  if (!(await exists(c, env, m.ver))) throw fail('invalid', 'no such product');   // photos only for products that are there
  const f = new FormData();
  f.set('code', c); f.set('imagefield', field); f.set(`imgupload_${field}`, file, `${c}_${field}.jpg`);
  app(f, m);
  const j = await offPost('/cgi/product_image_upload.pl', f, env, m.ver);
  if (j.status && !/ok/i.test(String(j.status))) throw fail('off', String(j.error || j.status), 502);
  return { ok: true };
}
