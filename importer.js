'use strict';
/* FitScan – import weight, body measurements and daily nutrition from other apps.
   Understands MyFitnessPal exports (ZIP or CSV), Apple Health (export.zip / export.xml), and generic CSV/JSON exports
   (Withings, Fitbit, Google Fit, Lose It!, Samsung Health, FitScan's own body CSV …). Import only adds data – nothing is deleted. */
const LB = 0.45359237, ST = 6.35029318, INCH = 2.54;

// ---------- ZIP (reads entries lazily from the File; ZIP64 for big Apple Health exports; deflate via DecompressionStream) ----------
const u64 = (v, o) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;
async function zipEntries(file, count = x => x) {
  const tailLen = Math.min(file.size, 65557), tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1; for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip');
  let n = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if ((n === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) && eocd >= 20 && tail.getUint32(eocd - 20, true) === 0x07064b50) {
    const off64 = u64(tail, eocd - 12), z = new DataView(await file.slice(off64, off64 + 56).arrayBuffer());
    if (z.getUint32(0, true) !== 0x06064b50) throw new Error('zip');
    n = u64(z, 32); cdSize = u64(z, 40); cdOff = u64(z, 48);
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer()), out = [];
  for (let i = 0, p = 0; i < n && p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50; i++) {
    const method = cd.getUint16(p + 10, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true);
    let csize = cd.getUint32(p + 20, true), off = cd.getUint32(p + 42, true);
    const size = cd.getUint32(p + 24, true), name = new TextDecoder().decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl));
    for (let x = p + 46 + nl; x + 4 <= p + 46 + nl + xl; x += 4 + cd.getUint16(x + 2, true)) { // ZIP64 extra field: sizes/offset beyond 4 GB
      if (cd.getUint16(x, true) !== 1) continue; let q = x + 4;
      if (size === 0xffffffff) q += 8;
      if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
      if (off === 0xffffffff) off = u64(cd, q);
    }
    p += 46 + nl + xl + cd.getUint16(p + 32, true);
    if (name.endsWith('/')) continue;
    out.push({ name, stream: async () => {
      const h = new DataView(await file.slice(off, off + 30).arrayBuffer()), start = off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const raw = count(file.slice(start, start + csize).stream());
      if (method === 0) return raw;
      if (method === 8) { if (typeof DecompressionStream === 'undefined') throw new Error('nozip'); return raw.pipeThrough(new DecompressionStream('deflate-raw')); }
      throw new Error('zip');
    } });
  }
  return out;
}
// UTF-8, falling back to Windows-1252 (CSV files saved by Excel on Windows).
const streamText = async s => { const b = await new Response(s).arrayBuffer();
  let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { txt = new TextDecoder('windows-1252').decode(b); }
  return txt.replace(/^\uFEFF/, ''); };

// ---------- CSV ----------
function parseCSV(text) {
  const first = text.slice(0, 4000).split(/\r?\n/).filter(l => l.trim()).slice(0, 5);
  const count = (l, ch) => { let q = false, c = 0; for (const x of l) { if (x === '"') q = !q; else if (!q && x === ch) c++; } return c; };
  const delim = [',', ';', '\t'].map(d => [d, Math.min(...first.map(l => count(l, d)))]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// ---------- Dates ----------
const pad2 = x => String(x).padStart(2, '0');
function validYMD(y, m, d) {
  if (y < 100) y += 2000;
  const dt = new Date(y, m - 1, d, 12);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d || y < 1970) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}
const timeKey = (h, mi, s) => h == null ? '~' : `${pad2(h)}:${pad2(mi || 0)}:${pad2(s || 0)}`;
// Returns (string) => { d: 'YYYY-MM-DD', k: 'HH:MM:SS' | '~' } | null. Day/month order is guessed from the whole column.
function dateParser(samples) {
  const RE = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})\b(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i;
  let dmy = null, sep = null;
  for (const s of samples) { const m = RE.exec(String(s).trim()); if (!m) continue; sep ||= String(s).trim()[m[1].length];
    if (+m[1] > 12) { dmy = true; break; } if (+m[2] > 12) { dmy = false; break; } }
  if (dmy == null) dmy = sep !== '/';
  return raw => {
    const s = String(raw ?? '').trim(); if (!s) return null; let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s))) {
      if (m[4] != null && /T.*(Z|[+-]\d\d:?\d\d)$/.test(s)) { const dt = new Date(s); if (!isNaN(dt)) return { d: iso(dt), k: timeKey(dt.getHours(), dt.getMinutes(), dt.getSeconds()) }; }
      const d = validYMD(+m[1], +m[2], +m[3]); return d && { d, k: timeKey(m[4], m[5], m[6]) };
    }
    if ((m = RE.exec(s))) {
      let h = m[4] != null ? +m[4] : null; if (h != null && m[7]) h = h % 12 + (/pm/i.test(m[7]) ? 12 : 0);
      const d = dmy ? validYMD(+m[3], +m[2], +m[1]) : validYMD(+m[3], +m[1], +m[2]); return d && { d, k: timeKey(h, m[5], m[6]) };
    }
    if (/^\d{10}(\d{3})?$/.test(s)) { const dt = new Date(s.length === 10 ? s * 1000 : +s); return { d: iso(dt), k: timeKey(dt.getHours(), dt.getMinutes(), dt.getSeconds()) }; }
    if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s)) { const dt = new Date(s); if (!isNaN(dt) && dt.getFullYear() >= 1970) return { d: iso(dt), k: /\d:\d\d/.test(s) ? timeKey(dt.getHours(), dt.getMinutes(), dt.getSeconds()) : '~' }; }
    return null;
  };
}

// ---------- Column detection ----------
const MEAS_RE = { waist: /waist|taille|bauchumfang/, hip: /\bhips?\b|hüfte|hueft/, chest: /chest|brust/, shoulder: /shoulder|schulter/, forearm: /forearm|unterarm/, arm: /bicep|upper ?arm|oberarm|\barms?\b/, thigh: /thigh|oberschenkel/, calf: /\bcalf\b|\bcalves\b|\bwaden?\b/, neck: /\bneck\b|\bhals\b/,
  bf: /body ?fat|körperfett|koerperfett|fat ?ratio|fat ?percent|fat ?%|fett ?%|fettanteil|^fat$|^bf\b/ };
const unitOf = h => /\blbs?\b|pound|pfund/.test(h) ? 'lb' : /\bst\b|stone/.test(h) ? 'st' : /\bkg\b|kilo/.test(h) ? 'kg' : null;
const lenUnitOf = h => /\(in\)|\binch|\bzoll\b|"/.test(h) ? 'in' : /\bmm\b/.test(h) ? 'mm' : /\bcm\b/.test(h) ? 'cm' : null;
const normHead = h => { h = String(h).trim().toLowerCase().replace(/^\uFEFF/, ''); return /^[a-z_]+(\.[a-z_]+)+$/.test(h) ? h.split('.').pop() : h; };
const numCell = v => { const x = parseFloat(String(v ?? '').trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
function pickDateCol(H) {
  const score = h => h === 'date' || h === 'datum' ? 5 : /^(date|datum)\b/.test(h) ? 4 : /start_?time|^day\b|^tag\b/.test(h) ? 3 : /date|datum/.test(h) ? 2 : /time|zeit|timestamp/.test(h) ? 1 : 0;
  let best = -1, bs = 0; H.forEach((h, i) => { const s = score(h); if (s > bs) { bs = s; best = i; } }); return best;
}
function pickWeightCol(H) {
  const ok = H.map((h, i) => [h, i]).filter(([h]) => /weight|gewicht|body ?mass|^kg$|^lbs?$/.test(h) && !/goal|ziel|target|change|diff|delta|änderung|bmi|lean|fat|fett|muscle|muskel|bone|knochen|water|wasser|trend|\bmin\b|\bmax\b|unit|einheit/.test(h));
  return (ok.find(([h]) => !/average|avg|mittel|durchschnitt/.test(h)) || ok[0] || [])[1] ?? -1;
}

function emptyResult() { return { w: [], m: [], food: [], src: new Set() }; }

// A table (array of rows) → weights, measurements or (MyFitnessPal-style) nutrition per meal.
function readTable(rows, res, fname = '') {
  let hi = -1, H, dc;
  for (let i = 0; i < Math.min(rows.length, 10); i++) { const h = rows[i].map(normHead), d = pickDateCol(h); if (d >= 0 && h.length > 1) { hi = i; H = h; dc = d; break; } }
  if (hi < 0) return;
  const data = rows.slice(hi + 1), parse = dateParser(data.slice(0, 400).map(r => r[dc]));
  const col = re => H.findIndex(h => re.test(h));
  const kc = col(/^(calories|kalorien|energy|energie|kcal)\b/), pc = col(/^protein/), cc = col(/^(carbohydrates|carbs|kohlenhydrate)/), fc = col(/^(fat|fett)\b(?! ?%| ?ratio| ?mass)/);
  if (kc >= 0 && [pc, cc, fc].filter(x => x >= 0).length >= 2) { // nutrition table
    const mc = col(/^(meal|mahlzeit)/), fib = col(/^(fiber|fibre|ballaststoffe)/), sug = col(/^(sugar|zucker)/), na = col(/^(sodium|natrium)/), naG = na >= 0 && /\(g\)/.test(H[na]);
    for (const r of data) { const dt = parse(r[dc]); if (!dt) continue; const v = i => i >= 0 ? Math.max(0, numCell(r[i]) || 0) : 0;
      const n = { kcal: v(kc), p: v(pc), c: v(cc), f: v(fc), fib: v(fib), sug: v(sug), salt: v(na) * 2.5 / (naG ? 1 : 1000) };
      if (n.kcal > 0 || n.p + n.c + n.f > 0) res.food.push({ d: dt.d, meal: mc >= 0 ? mealOf(r[mc] || '') : 'snacks', n }); }
    if (/nutrition-summary/i.test(fname)) res.src.add('MyFitnessPal');
    return;
  }
  if (kc >= 0 && !(/weight|gewicht/.test(H.join(' ')))) return; // activity/exercise data, not body data
  const wc = pickWeightCol(H);
  let wu = wc >= 0 ? unitOf(H[wc]) : null;
  if (wc >= 0 && !wu) { const cells = data.slice(0, 50).map(r => String(r[wc] || '').toLowerCase()).join(' '); wu = /\d\s*lbs?\b/.test(cells) ? 'lb' : /\d\s*kg\b/.test(cells) ? 'kg' : null; }
  const mcols = Object.entries(MEAS_RE).map(([k, re]) => [k, H.findIndex((h, i) => i !== wc && i !== dc && re.test(h))]).filter(x => x[1] >= 0);
  if (wc < 0 && !mcols.length) return;
  const bfFrac = mcols.some(([k, i]) => k === 'bf' && data.every(r => { const x = numCell(r[i]); return x == null || x <= 1; }));
  // A separate time column (e.g. Fitbit) helps pick the morning weigh-in when there are several per day.
  const tc = H.findIndex((h, i) => i !== dc && /^(time|zeit|uhrzeit)$/.test(h));
  for (const r of data) {
    const dt = parse(r[dc]); if (!dt) continue;
    if (tc >= 0 && dt.k === '~') { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(r[tc] || '').trim()); if (m) dt.k = timeKey(+m[1], m[2], m[3]); }
    if (wc >= 0) { const x = numCell(r[wc]); if (x > 0) res.w.push({ ...dt, v: x, u: wu }); }
    for (const [k, i] of mcols) { let x = numCell(r[i]); if (!(x > 0)) continue;
      if (k === 'bf') { if (bfFrac) x *= 100; res.m.push({ ...dt, key: k, v: x, u: '%' }); }
      else res.m.push({ ...dt, key: k, v: x, u: lenUnitOf(H[i]) || (wu === 'lb' ? 'in' : wu === 'kg' ? 'cm' : null) }); }
  }
  if (/measurement-summary|myfitnesspal/i.test(fname)) res.src.add('MyFitnessPal');
}

// JSON: any array of flat objects (e.g. Fitbit weight-*.json) is treated like a table.
function readJSON(text, res, fname) {
  let j; try { j = JSON.parse(text); } catch { return; }
  if (isObj(j) && (j.app === 'fitscan' || (j.entries && j.goals))) throw new Error('fitscan-backup');
  const arrays = Array.isArray(j) ? [j] : isObj(j) ? Object.values(j).filter(Array.isArray) : [];
  for (const a of arrays) { const objs = a.filter(isObj); if (!objs.length) continue;
    const keys = [...new Set(objs.flatMap(Object.keys))];
    readTable([keys, ...objs.map(o => keys.map(k => o[k] == null || typeof o[k] === 'object' ? '' : String(o[k])))], res, fname); }
}

// Apple Health export.xml can be hundreds of MB – scan it as a stream.
// Besides weight and body measurements it reads nutrition that apps such as MyFitnessPal write to Health.
const HK_DIET = { DietaryEnergyConsumed: 'kcal', DietaryProtein: 'p', DietaryCarbohydrates: 'c', DietaryFatTotal: 'f', DietaryFiber: 'fib', DietarySugar: 'sug', DietarySodium: 'salt' };
const mealOf = s => /break|früh|frueh|morning/i.test(s) ? 'breakfast' : /lunch|mittag/i.test(s) ? 'lunch' : /dinner|abend|supper/i.test(s) ? 'dinner' : 'snacks';
const mealAt = time => { const h = +time.slice(0, 2) + time.slice(3, 5) / 60; return h < 10.5 ? 'breakfast' : h < 15 ? 'lunch' : h >= 17 && h < 22 ? 'dinner' : 'snacks'; };
const xmlText = s => String(s ?? '').replace(/&(amp|apos|quot|lt|gt);/g, (_, e) => ({ amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' }[e]));
async function readHealthXml(stream, res) {
  const rd = stream.pipeThrough(new TextDecoderStream()).getReader(), n0 = res.w.length + res.m.length;
  const RE = /<Record type="HKQuantityTypeIdentifier(BodyMass|BodyFatPercentage|WaistCircumference|Dietary(?:EnergyConsumed|Protein|Carbohydrates|FatTotal|Fiber|Sugar|Sodium))"[^>]*>/g;
  const attr = (tag, a) => (new RegExp(`\\s${a}="([^"]*)"`).exec(tag) || [])[1];
  const diet = new Map(); // `day|source` → [{ meal, time, key, v }]
  let buf = '';
  for (;;) {
    const { value, done } = await rd.read(); if (value) buf += value;
    let m, end = 0, hold = -1; RE.lastIndex = 0;
    while ((m = RE.exec(buf))) {
      let body = '';
      if (m[1][0] === 'D' && !m[0].endsWith('/>')) { // nutrition records carry the meal in <MetadataEntry> children
        const close = buf.indexOf('</Record>', RE.lastIndex);
        if (close < 0 && !done) { hold = m.index; break; }
        if (close >= 0) { body = buf.slice(RE.lastIndex, close); RE.lastIndex = close + 9; }
      }
      end = RE.lastIndex;
      const sd = attr(m[0], 'startDate') || '', d = validYMD(+sd.slice(0, 4), +sd.slice(5, 7), +sd.slice(8, 10)), x = numCell(attr(m[0], 'value')), u = (attr(m[0], 'unit') || '').toLowerCase();
      if (!d || !(x > 0)) continue; const k = /\d\d:\d\d:\d\d/.exec(sd.slice(10))?.[0] || '~';
      if (m[1] === 'BodyMass') res.w.push({ d, k, v: x, u: u === 'lb' ? 'lb' : u === 'st' ? 'st' : u === 'g' ? 'g' : 'kg' });
      else if (m[1] === 'BodyFatPercentage') res.m.push({ d, k, key: 'bf', v: x <= 1 ? x * 100 : x, u: '%' });
      else if (m[1] === 'WaistCircumference') res.m.push({ d, k, key: 'waist', v: x, u: u === 'in' ? 'in' : u === 'm' ? 'm' : 'cm' });
      else {
        const key = HK_DIET[m[1]], g = u === 'mg' ? x / 1000 : u === 'mcg' || u === 'µg' ? x / 1e6 : x;
        const v = key === 'kcal' ? (u === 'kj' ? x / 4.184 : x) : key === 'salt' ? (u === 'g' ? x : x / 1000) * 2.5 : g;
        let meal = null;
        for (const [, mk, mv] of body.matchAll(/<MetadataEntry key="([^"]*)" value="([^"]*)"/g)) if (/meal|mahlzeit/i.test(mk) || /breakfast|lunch|dinner|snack/i.test(mv)) { meal = mealOf(mv); break; }
        const id = d + '|' + xmlText(attr(m[0], 'sourceName') || 'Apple Health');
        (diet.get(id) || diet.set(id, []).get(id)).push({ meal, time: k, key, v });
      }
    }
    if (done) break;
    buf = hold >= 0 ? buf.slice(hold) : buf.slice(Math.max(end, buf.lastIndexOf('<')));
  }
  // Several apps may write nutrition for the same day – keep the one that logged the most calories, so nothing is counted twice.
  const best = new Map();
  for (const [id, recs] of diet) { const d = id.slice(0, 10), src = id.slice(11), kcal = recs.reduce((a, r) => a + (r.key === 'kcal' ? r.v : 0), 0);
    if (!best.has(d) || kcal > best.get(d).kcal) best.set(d, { src, recs, kcal }); }
  for (const [d, { src, recs }] of best) {
    // Without meal metadata the time of day decides – unless the app wrote everything at one time (a daily total).
    const byTime = new Set(recs.map(r => r.time)).size > 1, meals = {};
    for (const r of recs) { const meal = r.meal || (byTime && r.time !== '~' ? mealAt(r.time) : 'snacks'); const n = meals[meal] ||= {}; n[r.key] = (n[r.key] || 0) + r.v; }
    for (const [meal, n] of Object.entries(meals)) if (n.kcal > 0 || (n.p || 0) + (n.c || 0) + (n.f || 0) > 0) res.food.push({ d, meal, n });
    res.src.add(src);
  }
  if (res.w.length + res.m.length > n0 || best.size) res.src.add('Apple Health');
}

async function readImportFiles(files, onProgress = () => {}) {
  const res = emptyResult(), total = files.reduce((a, f) => a + f.size, 0) || 1; let done = 0;
  const count = st => st.pipeThrough(new TransformStream({ transform(c, ctl) { done += c.byteLength; onProgress(Math.min(1, done / total)); ctl.enqueue(c); } }));
  const one = async (name, getStream) => {
    const n = name.toLowerCase(), base = n.split('/').pop();
    if (base.startsWith('._') || n.includes('__macosx')) return;
    if (base.endsWith('.xml')) return readHealthXml(await getStream(), res);
    if (!/\.(csv|txt|tsv|json)$/.test(base)) return;
    const text = await streamText(await getStream());
    if (base.endsWith('.json')) readJSON(text, res, base); else readTable(parseCSV(text), res, base);
  };
  for (const f of files) {
    const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) { for (const e of await zipEntries(f, count)) if (!/export_cda\.xml$/i.test(e.name)) await one(e.name, e.stream); }
    else await one(f.name || 'data.csv', async () => count(f.stream()));
  }
  return res;
}

// ---------- Merge ----------
const toKg = (v, u) => u === 'lb' ? v * LB : u === 'st' ? v * ST : u === 'g' ? v / 1000 : v;
const toCm = (v, u) => u === 'in' ? v * INCH : u === 'mm' ? v / 10 : u === 'm' ? v * 100 : v;
function guessWeightUnit(res) {
  const vals = res.w.filter(r => !r.u).map(r => r.v).sort((a, b) => a - b); if (!vals.length) return 'kg';
  const med = vals[vals.length >> 1], ws = Object.keys(S.weights).sort(), ref = ws.length ? S.weights[ws.at(-1)] : S.profile?.weight;
  if (ref) return Math.abs(med - ref) <= Math.abs(med * LB - ref) ? 'kg' : 'lb';
  return med > 130 ? 'lb' : 'kg';
}
// Collapse to one value per day (earliest weigh-in of the day) and drop implausible values.
function mergeImport(res, wu) {
  const end = today(), W = new Map(), M = new Map(), F = new Map();
  for (const r of res.w) { const kg = toKg(r.v, r.u || wu); if (r.d > end || !(kg >= 25 && kg <= 350)) continue;
    const o = W.get(r.d); if (!o || r.k < o.k) W.set(r.d, { kg: Math.round(kg * 100) / 100, k: r.k }); }
  for (const r of res.m) { const v = r.key === 'bf' ? r.v : toCm(r.v, r.u || (wu === 'lb' ? 'in' : 'cm')); if (r.d > end || !(r.key === 'bf' ? v >= 2 && v <= 75 : v >= 10 && v <= 300)) continue;
    const day = M.get(r.d) || M.set(r.d, {}).get(r.d), o = day[r.key]; if (!o || r.k < o.k) day[r.key] = { v: r1(v), k: r.k }; }
  for (const r of res.food) { if (r.d > end) continue; const day = F.get(r.d) || F.set(r.d, {}).get(r.d), n = day[r.meal] ||= Object.fromEntries(NKEYS.map(k => [k, 0]));
    for (const k of NKEYS) n[k] += r.n[k] || 0; }
  return { W, M, F };
}

// ---------- UI ----------
// A guided import: pick the app, then follow numbered steps that show exactly where to tap.
// Waiting for the MyFitnessPal email is remembered (S.settings.importPending), so the diary can offer to continue later.
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MFP_URL = 'https://www.myfitnesspal.com/';
const IMPORT_ACCEPT = '.zip,.csv,.txt,.tsv,.json,.xml,application/zip,text/csv,application/json,text/xml';
let importBack = () => importHelpSheet();
const tapPath = (...steps) => `<span class="tap-path">${steps.map(s => `<span class="tap">${s}</span>`).join(I('chevR', 'tap-sep'))}</span>`;
const gStep = (n, title, body = '') => `<li class="g-step"><span class="g-n">${n}</span><div class="grow"><b>${title}</b>${body ? `<div class="sub">${body}</div>` : ''}</div></li>`;
const guideList = steps => `<ol class="card guide">${steps.map((s, i) => gStep(i + 1, ...s)).join('')}</ol>`;
const guideHead = (title, sub) => sheetHead(title, sub).replace('<header class="sh-head">', `<header class="sh-head"><button class="icon-plain g-back" id="gBack" aria-label="${t('Zurück')}">${I('chevL')}</button>`);
const filePicker = (label = t('Datei auswählen'), cls = '') => `<label class="btn block ${cls}">${I('upload')}${label}<input type="file" class="imFile" accept="${IMPORT_ACCEPT}" multiple hidden></label>`;
const bindPickers = sh => $$('.imFile', sh).forEach(i => i.onchange = e => { const fs = [...e.target.files]; e.target.value = ''; importOtherApp(fs); });
const importPending = () => { const p = S.settings.importPending; return p && daysBetween(p.at, today()) <= 14 ? p : null; };
const setPending = app => { S.settings.importPending = app ? { app, at: today() } : null; save(); };
const importResumeText = p => p.app === 'mfpw' ? t('Daten aus Safari einfügen oder den Assistenten fortsetzen') : t('E-Mail mit dem Export angekommen? Dann jetzt die Datei auswählen.');
const resumeImport = () => { const p = importPending(); p?.app === 'mfpw' ? mfpFree(p.step || 0) : mfpGuide(2); };

function importHelpSheet() {
  importBack = importHelpSheet;
  const p = importPending();
  openSheet(`${sheetHead(t('Aus anderer App importieren'), t('Von welcher App kommen deine Daten?'))}
    ${p ? `<button class="card banner" id="imResume"><span class="banner-ic">${I('download')}</span><span class="grow"><b>${t('MyFitnessPal-Import fortsetzen')}</b><span class="sub">${importResumeText(p)}</span></span>${I('chevR', 'chev')}</button>` : ''}
    <div class="card list">${navRow('imMfp', 'utensils', 'MyFitnessPal', t('Gewicht kostenlos, mit Premium auch Ernährung und Körpermaße'))}
      ${navRow('imHealth', 'heart', 'Apple Health', t('Kostenlos – auch für MyFitnessPal ohne Premium'))}
      ${navRow('imFileGuide', 'file', t('Andere App oder Datei'), t('Withings, Fitbit, Google Fit, Lose It!, CSV …'))}</div>
    <p class="hint">${t('Es wird nichts gelöscht: Die Daten werden zu deinen bestehenden Einträgen hinzugefügt. Vor dem Übernehmen siehst du eine Vorschau.')}</p>`, sh => {
    if ($('#imResume', sh)) $('#imResume', sh).onclick = resumeImport;
    $('#imMfp', sh).onclick = mfpStart;
    $('#imHealth', sh).onclick = healthGuide;
    $('#imFileGuide', sh).onclick = fileGuide;
  });
}

function mfpGuide(step = 1) {
  importBack = () => mfpGuide(step);
  if (step === 1) {
    openSheet(`${guideHead('MyFitnessPal', t('Schritt 1 von 2 · Export anfordern'))}
      <button class="card banner" id="gFree"><span class="banner-ic">${I('scale')}</span><span class="grow"><b>${t('Kein Premium?')}</b><span class="sub">${t('Dann gibt es diesen Export nicht. Deinen Gewichtsverlauf holst du trotzdem kostenlos – FitScan führt dich durch.')}</span></span>${I('chevR', 'chev')}</button>
      ${guideList([
        [t('In der MyFitnessPal-App das Export-Symbol antippen'), `${t('Ansicht {a} oder {b} öffnen, dann oben rechts das Export-Symbol ({ic}) antippen.', { a: '<span class="tap">' + t('Fortschritt') + '</span>', b: '<span class="tap">' + t('Ernährung') + '</span>', ic: I('share', 'tap-ic') })}<br><b>${t('Nicht in den Kontoeinstellungen suchen – dort gibt es keinen Export.')}</b>`],
        [t('E-Mail-Adresse prüfen, Zeitraum so weit zurück wie möglich wählen und „Export“ tippen'), t('MyFitnessPal schickt dir dann eine E-Mail mit einer ZIP-Datei (Ernährung, Fortschritt, Training).')],
        [t('Hierher zurückkommen und „Export angefordert“ tippen'), t('FitScan merkt sich, dass du auf die E-Mail wartest.')]])}
      <div class="stack"><button class="btn block" id="gNext">${t('Export angefordert – weiter')}</button>
        <button class="btn plain block" id="gHave">${t('Ich habe die Datei schon')}</button></div>`, sh => {
      $('#gBack', sh).onclick = mfpStart;
      $('#gFree', sh).onclick = () => mfpFree(0);
      $('#gNext', sh).onclick = () => { setPending('mfp'); mfpGuide(2); };
      $('#gHave', sh).onclick = () => mfpGuide(2);
    });
    return;
  }
  openSheet(`${guideHead('MyFitnessPal', t('Schritt 2 von 2 · Datei importieren'))}
    ${guideList([
      [t('Auf die E-Mail von MyFitnessPal warten'), t('Meist dauert es nur Minuten, manchmal einige Stunden. Du kannst FitScan solange schließen – im Tagebuch erscheint ein Hinweis, um hier weiterzumachen.')],
      [t('In der E-Mail auf den Download-Link tippen'), t('Safari lädt eine ZIP-Datei in den Ordner „Downloads“. Nicht entpacken – FitScan liest die ZIP-Datei direkt.')],
      [t('Zurück zu FitScan und die Datei auswählen'), tapPath(t('Datei auswählen'), t('Durchsuchen'), 'Downloads', t('ZIP-Datei antippen'))]])}
    <div class="stack">${filePicker()}<button class="btn plain block" id="gLater">${t('Später weitermachen')}</button></div>
    <p class="hint center">${t('Keine E-Mail bekommen? Schau im Spam-Ordner nach oder')} <button class="link-btn inline" id="gAgain">${t('fordere den Export neu an')}</button>.</p>`, sh => {
    $('#gBack', sh).onclick = () => mfpGuide(1);
    $('#gAgain', sh).onclick = () => mfpGuide(1);
    $('#gLater', sh).onclick = () => { setPending('mfp'); closeSheet(); toast(t('FitScan erinnert dich im Tagebuch')); rerender(); };
    bindPickers(sh);
  });
}

function healthGuide() {
  importBack = healthGuide;
  openSheet(`${guideHead('Apple Health', t('Gewicht, Körpermaße und Ernährung aus der Health-App'))}
    <div class="card list"><div class="row-item iconed"><span class="row-ic">${I('utensils')}</span><span class="grow"><span class="nm">${t('Nutzt du MyFitnessPal?')}</span>
      <span class="sub">${t('Einmalig in MyFitnessPal die Verbindung zu Health einschalten und Ernährung und Gewicht erlauben:')}<br>${tapPath(t('Mehr'), t('Apps & Geräte'), 'Apple Health')}<br>${t('Einträge vor dem Verbinden überträgt MyFitnessPal eventuell nicht – für die ganze Historie ist der MyFitnessPal-Export besser.')}</span></span></div></div>
    ${guideList([
      [t('Health-App öffnen'), isIOS ? '' : t('Nur auf dem iPhone möglich.')],
      [t('Alle Daten exportieren'), `${tapPath(t('Profilbild oben rechts'), t('Alle Gesundheitsdaten exportieren'), t('Exportieren'))}<br>${t('Das kann ein paar Minuten dauern.')}`],
      [t('Im Teilen-Menü sichern'), tapPath(t('In Dateien sichern'), t('Auf meinem iPhone'), t('Sichern'))],
      [t('Zurück zu FitScan und „Export.zip“ auswählen'), t('Große Exporte brauchen etwas, FitScan zeigt den Fortschritt an.')]])}
    <div class="stack">${isIOS ? `<a class="btn block secondary" href="x-apple-health://">${I('heart')}${t('Health-App öffnen')}</a>` : ''}${filePicker()}</div>`, sh => {
    $('#gBack', sh).onclick = importHelpSheet;
    bindPickers(sh);
  });
}

function fileGuide() {
  importBack = fileGuide;
  openSheet(`${guideHead(t('Andere App oder Datei'), t('Exportiere deine Daten in der alten App und wähle die Datei hier aus.'))}
    <div class="card list"><div class="row-item iconed"><span class="row-ic">${I('scale')}</span><span class="grow"><span class="nm">${t('Was FitScan lesen kann')}</span><span class="sub">${t('Withings, Fitbit, Google Fit, Lose It!, Samsung Health oder jede CSV-Datei mit Datum und Gewicht, Körpermaßen oder Kalorien und Makros.')}</span></span></div>
      <div class="row-item iconed"><span class="row-ic">${I('file')}</span><span class="grow"><span class="nm">${t('ZIP-Dateien nicht entpacken')}</span><span class="sub">${t('Du kannst auch mehrere Dateien auf einmal auswählen.')}</span></span></div></div>
    <div class="stack">${filePicker()}</div>`, sh => {
    $('#gBack', sh).onclick = importHelpSheet;
    bindPickers(sh);
  });
}

const hideToast = () => $('#toast').classList.remove('show');
const importError = msg => { hideToast(); openSheet(`${sheetHead(t('Import nicht möglich'))}<p class="lead">${esc(msg)}</p><div class="stack"><button class="btn block secondary" id="ieBack">${t('Andere Datei wählen')}</button></div>`, sh => $('#ieBack', sh).onclick = () => importBack()); };

async function importOtherApp(files) {
  if (!files.length) return;
  closeSheet(); toast(t('Datei wird gelesen …'));
  let res, last = 0;
  const progress = f => { const now = Date.now(); if (now - last < 700) return; last = now; toast(t('Datei wird gelesen … {p} %', { p: Math.round(f * 100) })); };
  try { res = await readImportFiles(files, progress); }
  catch (e) {
    const msg = { nozip: 'Dein Browser kann diese ZIP-Datei nicht öffnen. Tippe in der Dateien-App auf die ZIP-Datei, um sie zu entpacken, und wähle dann die Datei daraus aus.',
      'fitscan-backup': 'Das ist ein FitScan-Backup – bitte „Backup importieren“ verwenden.' }[e.message];
    return importError(t(msg || 'Datei konnte nicht gelesen werden'));
  }
  if (!res.w.length && !res.m.length && !res.food.length) return importError(t('Keine Gewichts-, Körper- oder Ernährungsdaten gefunden'));
  hideToast(); importPreview(res, files);
}

function importPreview(res, files) {
  const unitW = res.w.some(r => !r.u), unitM = res.m.some(r => !r.u);
  let wu = guessWeightUnit(res), keep = true, withFood = true, mg;
  const src = [...res.src].join(', ') || [...files].map(f => f.name).join(', ');
  openSheet(`${sheetHead(t('Daten importieren'), esc(src))}<div id="ipBody"></div>
    <p class="hint">${t('Es wird nichts gelöscht: Die Daten werden zu deinen bestehenden Einträgen hinzugefügt.')}</p>
    <div class="stack"><button class="btn block" id="ipGo">${t('Importieren')}</button></div>`, sh => {
    const upd = () => {
      mg = mergeImport(res, wu);
      const wd = [...mg.W.keys()].sort(), md = [...mg.M.keys()].sort(), fd = [...mg.F.keys()].sort();
      const conflictW = wd.filter(d => S.weights[d] != null && Math.abs(S.weights[d] - mg.W.get(d).kg) > 0.05).length;
      const conflictM = md.filter(d => Object.entries(mg.M.get(d)).some(([k, o]) => S.measures[d]?.[k] != null && Math.abs(S.measures[d][k] - o.v) > 0.05)).length;
      const foodNew = fd.filter(d => !isLogged(d)).length, keys = MEAS.filter(([k]) => md.some(d => mg.M.get(d)[k])).map(([, l]) => t(l));
      const range = ds => ds.length > 1 ? `${fmtYear(ds[0])} – ${fmtYear(ds.at(-1))}` : ds.length ? fmtYear(ds[0]) : '';
      const unitLbl = u => [unitW && (u === 'kg' ? 'kg' : 'lb'), unitM && (u === 'kg' ? 'cm' : 'in')].filter(Boolean).join(' · ');
      $('#ipBody', sh).innerHTML = `<div class="card list">
        ${wd.length ? `<div class="row-item iconed"><span class="row-ic">${I('scale')}</span><span class="grow"><span class="nm">${pl(wd.length, '{n} Tag Gewicht', '{n} Tage Gewicht')}</span><span class="sub">${range(wd)}</span></span><span class="row-val">${de(mg.W.get(wd[0]).kg, 1)} → ${de(mg.W.get(wd.at(-1)).kg, 1)} kg</span></div>` : ''}
        ${md.length ? `<div class="row-item iconed"><span class="row-ic">${I('ruler')}</span><span class="grow"><span class="nm">${pl(md.length, '{n} Tag Körpermaße', '{n} Tage Körpermaße')}</span><span class="sub">${esc(keys.join(', '))} · ${range(md)}</span></span></div>` : ''}
        ${fd.length ? `<label class="row-item iconed"><span class="row-ic">${I('utensils')}</span><span class="grow"><span class="nm">${pl(foodNew, '{n} Tag Ernährung', '{n} Tage Ernährung')}</span><span class="sub">${t('Kalorien und Makros pro Mahlzeit als Schnelleintrag')}${fd.length > foodNew ? ' · ' + pl(fd.length - foodNew, '{n} Tag übersprungen, dort hast du schon Einträge', '{n} Tage übersprungen, dort hast du schon Einträge') : ''}</span></span><input type="checkbox" class="switch" id="ipF" ${withFood && foodNew ? 'checked' : ''} ${foodNew ? '' : 'disabled'}></label>` : ''}
      </div>
      ${unitW || unitM || conflictW + conflictM ? `<div class="card list">
        ${unitW || unitM ? `<div class="row-item"><span class="grow"><span class="nm">${t('Einheit in der Datei')}</span><span class="sub">${t('Prüfe die Werte oben')}</span></span>${seg('ipU', [['kg', unitLbl('kg')], ['lb', unitLbl('lb')]], wu, 'sm')}</div>` : ''}
        ${conflictW + conflictM ? `<div class="row-item"><span class="grow"><span class="nm">${pl(Math.max(conflictW, conflictM), '{n} Tag steht schon in FitScan', '{n} Tage stehen schon in FitScan')}</span><span class="sub">${t('mit anderen Werten')}</span></span>${seg('ipK', [['1', t('Behalten')], ['0', t('Ersetzen')]], keep ? '1' : '0', 'sm')}</div>` : ''}
      </div>` : ''}`;
      if ($('#ipF', sh)) $('#ipF', sh).onchange = e => withFood = e.target.checked;
      bindSeg(sh, 'ipU', v => { wu = v; upd(); });
      bindSeg(sh, 'ipK', v => keep = v === '1');
      $('#ipGo', sh).disabled = !(wd.length || md.length || foodNew);
    };
    upd();
    $('#ipGo', sh).onclick = () => applyImport(mg, { keep, withFood, label: [...res.src][0] || t('Import') });
  });
}
const pl = (n, one, many) => t(n === 1 ? one : many, { n: de(n) });
const fmtYear = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' });

function applyImport({ W, M, F }, { keep, withFood, label }) {
  const undo = { w: {}, m: {}, days: [] }; let nW = 0, nM = 0;
  for (const [d, { kg }] of W) { if (S.weights[d] != null && (keep || S.weights[d] === kg)) continue; undo.w[d] = S.weights[d]; S.weights[d] = kg; nW++; }
  for (const [d, day] of M) { const cur = S.measures[d], nx = { ...cur }; let ch = false;
    for (const [k, { v }] of Object.entries(day)) { if (nx[k] != null && (keep || nx[k] === v)) continue; nx[k] = v; ch = true; }
    if (ch) { undo.m[d] = cur; S.measures[d] = nx; nM++; } }
  if (withFood && F.size) {
    S.settings.planStart ||= Object.keys(S.entries).filter(isLogged).sort()[0] || today(); // keep the check-in schedule unchanged
    for (const [d, meals] of F) { if (isLogged(d)) continue;
      S.entries[d] = MEALS.filter(([m]) => meals[m]).map(([m]) => { const n = Object.fromEntries(NKEYS.map(k => [k, Math.round(meals[m][k] * 10) / 10]));
        return { id: uid(), meal: m, g: 100, label: 'Schnelleintrag', quick: true, imported: label, food: { id: 'quick:' + uid(), name: label, brand: '', img: '', cat: '', src: 'quick', n, serving: null, code: '' } }; });
      undo.days.push(d); }
  }
  S.settings.importPending = null; save(); closeSheet(); if (nW || nM) goProgress('body'); else go('diary');
  const parts = [nW && pl(nW, '{n} Gewichtswert', '{n} Gewichtswerte'), nM && pl(nM, '{n} Tag Maße', '{n} Tage Maße'), undo.days.length && pl(undo.days.length, '{n} Tag Ernährung', '{n} Tage Ernährung')].filter(Boolean);
  if (!parts.length) return toast(t('Alles schon vorhanden – nichts geändert'));
  undoable(t('Importiert: {x}', { x: parts.join(', ') }), () => {
    for (const [d, v] of Object.entries(undo.w)) v == null ? delete S.weights[d] : S.weights[d] = v;
    for (const [d, v] of Object.entries(undo.m)) v == null ? delete S.measures[d] : S.measures[d] = v;
    for (const d of undo.days) delete S.entries[d];
    save(); rerender(); toast(t('Import rückgängig gemacht'));
  });
}

// MyFitnessPal entry: Premium users take the official export, everyone else the free weight wizard.
function mfpStart() {
  importBack = mfpStart;
  openSheet(`${guideHead('MyFitnessPal', t('Wie möchtest du übertragen?'))}
    <p class="sec-l">${t('Ohne Premium: dein Gewichtsverlauf')}</p>
    <div class="card list wrap">${navRow('mcPc', 'monitor', t('Mit einem Computer'), t('Am einfachsten: ein Klick am Computer, dann den Code mit dem Handy scannen'))}
      ${navRow('mcFree', 'scale', t('Nur mit dem iPhone'), t('Ein Assistent in Safari führt dich – etwas mehr Tipparbeit'))}</div>
    <p class="sec-l">${t('Mit Premium: alles')}</p>
    <div class="card list wrap">${navRow('mcPrem', 'star', t('Ja, ich habe Premium'), t('Alles übertragen: Ernährung, Gewicht und Körpermaße – per Export-Datei'))}</div>
    <p class="hint">${t('Woran du Premium erkennst: In der MyFitnessPal-App gibt es dann beim Fortschritt oben rechts ein Export-Symbol.')}</p>`, sh => {
    $('#gBack', sh).onclick = importHelpSheet;
    $('#mcFree', sh).onclick = () => mfpFree(0);
    $('#mcPc', sh).onclick = () => mfpPc(0);
    $('#mcPrem', sh).onclick = () => mfpGuide(1);
  });
}

// ---------- Free weight route ----------
// The setup happens in Safari on mfp.html, a helper page that stays visible and tests the bookmark before use.
// FitScan only starts it and, when the user comes back, offers one big "Paste" button.
const MFP_HELPER = new URL('mfp.html', location.href).href;
const helperLink = mode => (isIOS ? 'x-safari-' : '') + MFP_HELPER + '?start=' + mode; // iOS 17+: always the real Safari, not an in-app view
let mfpAway = null;
const mfpSetStep = (step, away = false) => { S.settings.importPending = { app: 'mfpw', at: today(), step, ...(away ? { left: Date.now() } : {}) }; save(); };

function mfpFree(step = 0) {
  importBack = () => mfpFree(step);
  mfpSetStep(step);
  const away = () => { mfpAway = step; mfpSetStep(step, true); };
  const body = step === 0 ? `
      <h2 class="wz-title">${t('Dein Gewichtsverlauf aus MyFitnessPal')}</h2>
      <div class="card list wrap">
        <div class="row-item iconed"><span class="row-ic">${I('compass')}</span><span class="grow"><span class="nm">${t('Ein Assistent in Safari führt dich')}</span><span class="sub">${t('Er bleibt neben MyFitnessPal offen und zeigt dir jeden Tipp. Ein Test prüft, ob alles klappt.')}</span></span></div>
        <div class="row-item iconed"><span class="row-ic">${I('clock')}</span><span class="grow"><span class="nm">${t('Etwa 2 Minuten')}</span><span class="sub">${t('Die Einrichtung brauchst du nur beim ersten Mal.')}</span></span></div>
        <div class="row-item iconed"><span class="row-ic">${I('check')}</span><span class="grow"><span class="nm">${t('Deine Daten bleiben bei dir')}</span><span class="sub">${t('Kein Passwort nötig – alles läuft mit deiner Anmeldung in Safari, nichts geht an fremde Server.')}</span></span></div></div>
      <p class="hint">${t('Übertragen wird dein Gewicht. Ernährungsdaten gibt MyFitnessPal nur mit Premium heraus.')}</p>
      <div class="stack"><a class="btn block big" id="wzGo" href="${helperLink('1')}" target="_blank" rel="noopener">${t('Assistent in Safari öffnen')}</a>
        <a class="btn plain block" id="wzSkip" href="${helperLink('data')}" target="_blank" rel="noopener">${t('Ich habe das Lesezeichen schon')}</a></div>`
    : `
      <h2 class="wz-title">${t('Zurück aus Safari?')}</h2>
      <p class="lead">${t('Wenn du im FitScan-Fenster auf MyFitnessPal „Kopieren“ getippt hast, tippe jetzt auf „Einfügen“. Fragt das iPhone nach, bestätige mit „Einfügen erlauben“.')}</p>
      <div class="stack"><button class="btn block big" id="wzPaste">${I('download')}${t('Einfügen')}</button>
        <a class="btn block secondary" id="wzAgain" href="${helperLink('resume')}" target="_blank" rel="noopener">${I('compass')}${t('Weiter im Assistenten in Safari')}</a>
        ${filePicker(t('Gesicherte Datei auswählen'), 'plain')}</div>
      <p class="hint">${t('Meldet das FitScan-Fenster „Keine Gewichtseinträge gefunden“, tippe dort auf „Diagnose kopieren“ und schick sie an den Entwickler.')}</p>`;
  openSheet(`${guideHead(t('Gewicht aus MyFitnessPal'), t('Kostenlos, auch ohne Premium'))}${body}`, sh => {
    $('#gBack', sh).onclick = () => step ? mfpFree(0) : mfpStart();
    if (step === 0) { $('#wzGo', sh).onclick = away; $('#wzSkip', sh).onclick = away; return; }
    $('#wzPaste', sh).onclick = importFromClipboard;
    $('#wzAgain', sh).onclick = away;
    bindPickers(sh);
  });
}
// Back from Safari: show the paste screen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || mfpAway == null) return;
  mfpAway = null; setTimeout(() => mfpFree(1), 300);
});
// FitScan was closed by iOS while the user was in Safari: continue with the paste screen (within 30 min).
function resumeMfpWizard() {
  const p = S.settings.importPending;
  if (p?.app !== 'mfpw' || !p.left || Date.now() - p.left > 30 * 60e3) return false;
  setTimeout(() => mfpFree(1), 500); return true;
}
const csvFile = text => new File([text], 'MyFitnessPal-Gewicht.csv', { type: 'text/csv' });
async function importFromClipboard() {
  let text = ''; try { text = await navigator.clipboard.readText(); } catch {}
  if (/^\s*date\s*,\s*weight/i.test(text)) return importOtherApp([csvFile(text)]);
  const why = text.startsWith('javascript:') ? t('In der Zwischenablage ist noch der Code, nicht dein Verlauf. Hast du im Fenster auf MyFitnessPal „Kopieren“ getippt?')
    : t('FitScan konnte die Zwischenablage nicht lesen. Füge die Daten hier ein: Feld gedrückt halten › „Einfügen“.');
  openSheet(`${sheetHead(t('Einfügen'), '')}<p class="lead">${why}</p>
    <textarea class="code-box" id="cpIn" rows="5" placeholder="Date,Weight …"></textarea>
    <div class="stack"><button class="btn block" id="cpGo">${t('Übernehmen')}</button><button class="btn plain block" id="cpBack">${t('Zurück')}</button></div>`, sh => {
    $('#cpBack', sh).onclick = () => mfpFree(1);
    $('#cpGo', sh).onclick = () => { const v = $('#cpIn', sh).value; /^\s*date\s*,\s*weight/i.test(v) ? importOtherApp([csvFile(v)]) : toast(t('Das sind keine Gewichtsdaten von MyFitnessPal')); };
  });
}

// ---------- Free weight route with a computer ----------
// pc.html runs the same bookmarklet on a computer (drag it to the bookmarks bar – no editing) and shows the history as
// animated QR codes; FitScan reads them with the camera. Nothing goes through a server.
const PC_URL = new URL('pc.html', location.href).href, PC_SHORT = PC_URL.replace(/^https?:\/\//, '');
// A QR-looking picture for the illustrations (not a real code).
function fakeQr(seed) {
  let s = seed; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280, d = [];
  const fin = (x, y) => [[0, 0], [14, 0], [0, 14]].find(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const f = fin(x, y), on = f ? (dx => (dy => dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx % 6 === 0 || dy % 6 === 0 || (dx > 1 && dx < 5 && dy > 1 && dy < 5)))(y - f[1]))(x - f[0]) : rnd() > .52;
    if (on) d.push(`M${x} ${y}h1v1h-1z`);
  }
  return `<svg viewBox="-1 -1 23 23" shape-rendering="crispEdges"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><path d="${d.join('')}" fill="#101828"/></svg>`;
}
// Two steps, one at a time: open the page on the computer, then scan its code.
function mfpPc(step = 0) {
  importBack = () => mfpPc(step);
  const head = guideHead(t('Mit einem Computer'), t('Schritt {a} von {b}', { a: step + 1, b: 2 }));
  if (step === 0) {
    openSheet(`${head}
      <div class="pc-art pa-send" aria-hidden="true"><div class="pa-lap"><div class="pa-scr"><span class="pa-url">${PC_SHORT.replace(/^www\./, '')}</span><i class="pa-ln" style="top:28px;width:56%"></i><i class="pa-ln" style="top:40px;width:72%"></i><i class="pa-ln" style="top:50px;width:48%"></i><span class="pa-btn"></span></div><div class="pa-base"></div></div>
        <div class="pa-ph"><div><span class="pa-share">${I('share')}</span></div></div><span class="pa-fly">${I('share')}</span></div>
      <h2 class="wz-title">${t('Öffne am Computer diese Seite')}</h2>
      <span class="pc-url pc-url-big" style="--n:${PC_SHORT.length}">${PC_SHORT}</span>
      <p class="lead" style="margin-top:12px">${t('Sie führt dich dort Schritt für Schritt: einen Knopf in die Lesezeichenleiste ziehen, MyFitnessPal öffnen, einmal klicken. Etwa 1 Minute.')}</p>
      <div class="stack"><button class="btn block secondary" id="pcShare">${I('share')}${t('Link an den Computer schicken')}</button>
        <button class="btn block big" id="pcNext">${t('Die Seite ist offen – weiter')}</button></div>
      <p class="hint">${t('Tipp: Schick dir den Link per E-Mail oder AirDrop, dann musst du ihn am Computer nicht abtippen.')}</p>`, sh => {
      $('#gBack', sh).onclick = mfpStart;
      $('#pcNext', sh).onclick = () => mfpPc(1);
      $('#pcShare', sh).onclick = async () => {
        if (navigator.share) { try { await navigator.share({ title: 'FitScan Export', text: t('Am Computer öffnen:'), url: PC_URL }); return; } catch (e) { if (e.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(PC_URL); toast(t('Link kopiert')); } catch { toast(PC_SHORT); }
      };
    });
    return;
  }
  openSheet(`${head}
    <div class="pc-art pa-scan" aria-hidden="true"><div class="pa-lap"><div class="pa-scr"><span class="pa-qr q1">${fakeQr(7)}</span><span class="pa-qr q2">${fakeQr(31)}</span><span class="pa-qr q3">${fakeQr(59)}</span></div><div class="pa-base"></div></div>
      <div class="pa-ph"><div><span class="pa-cam">${fakeQr(31)}</span><i class="pa-frame"></i><i class="pa-beam"></i><span class="pa-dots"><i></i><i></i><i></i></span></div></div></div>
    <h2 class="wz-title">${t('Am Ende den Code scannen')}</h2>
    <p class="lead">${t('Folge am Computer den Schritten. Zum Schluss zeigt er einen Code, der alle paar Sekunden wechselt.')}</p>
    <p class="lead">${t('Tippe dann auf „Code scannen“ und halte das Handy ruhig davor, etwa 30 cm entfernt – bis alle Teile da sind.')}</p>
    <div class="stack"><button class="btn block big" id="pcScan">${I('scan')}${t('Code scannen')}</button></div>`, sh => {
    $('#gBack', sh).onclick = () => mfpPc(0);
    $('#pcScan', sh).onclick = () => { closeSheet(); qrImport(); };
  });
}
// Full-screen QR reader: collects the parts of one transfer, then hands the weights to the normal import preview.
function qrImport() {
  zxPrepare();
  const col = FSW.collector(), el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'qrscan', className: 'bscan' }));
  el.innerHTML = `<video id="qrVideo" playsinline muted autoplay></video><div class="qr-frame"></div>
    <div class="bs-top"><button class="glass-btn" id="qrClose" aria-label="${t('Schließen')}">${I('x')}</button><div class="bs-dots" id="qrDots"></div><span style="width:42px"></span></div>
    <div class="bs-card"><span class="bs-step" id="qrStep">${t('Code vom Computer')}</span><b id="qrTitle">${t('Kamera auf den Code richten')}</b><span class="bs-msg" id="qrMsg">${t('Etwa 30 cm Abstand, ruhig halten.')}</span></div>`;
  const c = document.createElement('canvas'), cx = c.getContext('2d', { willReadFrequently: true }), v = $('#qrVideo', el);
  let stream = null, timer = 0, busy = false, closed = false, wrong = 0;
  const stop = () => { closed = true; clearInterval(timer); stream?.getTracks().forEach(x => x.stop()); el.remove(); };
  $('#qrClose', el).onclick = stop;
  const finish = list => {
    stop();
    if (!list?.length) return toast(t('Der Code war beschädigt – bitte nochmal scannen'));
    navigator.vibrate?.(60);
    setPending(null);
    importOtherApp([csvFile('Date,Weight\n' + list.map(x => `${x.d},${x.kg} kg`).join('\n') + '\n')]);
  };
  const tick = async () => {
    if (busy || closed || v.readyState < 2 || !v.videoWidth) return; busy = true;
    try {
      const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      cx.drawImage(v, 0, 0, c.width, c.height);
      const rs = await ZXingWASM.readBarcodes(cx.getImageData(0, 0, c.width, c.height), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 });
      for (const r of rs) {
        const res = col.add(r.text);
        if (!res) { if (++wrong > 2) $('#qrMsg', el).textContent = t('Das ist kein FitScan-Code. Scanne den Code auf der FitScan-Seite am Computer.'); continue; }
        wrong = 0; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 250);
        $('#qrDots', el).innerHTML = Array.from({ length: res.total }, (_, k) => `<i class="${res.have.includes(k + 1) ? 'done' : ''}"></i>`).join('');
        $('#qrTitle', el).textContent = res.done ? t('Fertig!') : t('{a} von {b} Teilen', { a: res.got, b: res.total });
        $('#qrMsg', el).textContent = res.done ? '' : t('Weiter draufhalten – die Codes wechseln von selbst.');
        if (res.done) return finish(res.list);
      }
    } catch (e) { console.warn(e); } finally { busy = false; }
  };
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (closed) return stream.getTracks().forEach(x => x.stop());
      v.srcObject = stream; await v.play().catch(() => {});
      timer = setInterval(tick, 180);
    } catch (e) {
      $('#qrTitle', el).textContent = t('Das hat nicht geklappt');
      $('#qrMsg', el).textContent = e.name === 'NotAllowedError' ? t('Kein Kamerazugriff. Erlaube die Kamera in den iPhone-Einstellungen für FitScan bzw. Safari und versuche es nochmal.') : t('Keine Kamera gefunden.');
    }
  })();
}
