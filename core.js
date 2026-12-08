'use strict';
/* FitScan – core: state, storage, calculations, Open Food Facts. All data stays on the device (localStorage). */
const MEALS = [['breakfast', 'Frühstück'], ['lunch', 'Mittagessen'], ['dinner', 'Abendessen'], ['snacks', 'Snacks']];
const KEY = 'fitscan.v1';
try { if (!localStorage.getItem(KEY) && localStorage.getItem('naehrwerk.v1')) localStorage.setItem(KEY, localStorage.getItem('naehrwerk.v1')); } catch {}

// ---------- Utils ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = x => Math.round(x || 0), r1 = x => Math.round((x || 0) * 10) / 10;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const iso = d => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const fmtDate = s => new Date(s + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = s => new Date(s + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = s => new Date(s + 'T12:00:00').toLocaleDateString(LOC(), { day: 'numeric', month: 'numeric' });
const de = (x, d = 0) => (x ?? 0).toLocaleString(LOC(), { maximumFractionDigits: d, minimumFractionDigits: d });
const signed = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + de(Math.abs(x), d);
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const num = (v, min = 0, max = 1e5) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : 0; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const mealName = id => t(MEALS.find(m => m[0] === id)?.[1] || 'Snacks');

// Shop prices typed into product names ("… 500g 2.49€ 1kg 4.98€") are removed. (Defined before the state: load() uses it.)
const cleanName = s => String(s).replace(/\s*\d+[.,]\d\d\s?€/g, '').replace(/\s*€\s?\d+[.,]\d\d/g, '').replace(/\s+1\s?(kg|l)\s*$/i, '').replace(/\s{2,}/g, ' ').trim();

// ---------- State ----------
const DEFAULT = () => ({ profile: null, goals: { kcal: 2200, p: 140, c: 240, f: 75, manual: false }, entries: {}, weights: {},
  foods: {}, products: {}, fixes: {}, recipes: {}, recents: [], favorites: {}, water: {}, measures: {}, workouts: {}, checkins: [], scanHistory: [], fast: null, fastLog: [],
  gym: { sessions: [], plans: [], custom: {}, active: null, rest: 120 }, trash: [], offQueue: [],
  settings: { theme: 'light', lang: null } });
// ---------- Trash ----------
// Whatever is deleted stays TRASH_DAYS in the trash (Profile › Settings › Trash) and can be put back from there; the
// undo in the toast does the same and takes it out again. An item holds what was removed, by kind:
// e {day: [entries]}, water {day: ml}, wo {day: [workouts]}, w {day: kg}, bf {day: measures of that day},
// gs [gym sessions], plans [plans]; i = where a single one stood; all = the whole state (Delete all data).
// label is written when deleting, ic its icon.
const TRASH_DAYS = 30, DAY_MS = 864e5;
function trashPut(label, data, ic = 'trash') { const it = { id: uid(), at: Date.now(), label, ic, data }; S.trash.unshift(it); return it; }
function trashRestore(it) {
  if (it.data?.all) return trashRestoreAll(it);
  const d = it.data || {}, same = (a, b) => a === b || (a?.id != null && a.id === b?.id);
  const back = (arr, xs) => xs.forEach(x => { if (!arr.some(y => same(y, x))) arr.splice(xs.length === 1 && d.i != null ? Math.min(d.i, arr.length) : arr.length, 0, x); });
  for (const [day, es] of Object.entries(d.e || {})) back(S.entries[day] ||= [], es);
  for (const [day, ws] of Object.entries(d.wo || {})) back(S.workouts[day] ||= [], ws);
  for (const [day, ml] of Object.entries(d.water || {})) if (!(S.water[day] > 0)) S.water[day] = ml;
  for (const [day, kg] of Object.entries(d.w || {})) if (S.weights[day] == null) S.weights[day] = kg;
  // a body-fat value measured again since then wins; the tape measures of the day are merged
  for (const [day, m] of Object.entries(d.bf || {})) { const cur = S.measures[day] || {}; S.measures[day] = cur.bf != null ? { ...m, ...cur } : { ...cur, ...m }; }
  if (d.gs) back(S.gym.sessions, d.gs);
  if (d.plans) back(S.gym.plans, d.plans);
  S.trash = S.trash.filter(x => x.id !== it.id);
}
// Everything at once (after Delete all data): the old state comes back as it was; what was entered since then is
// kept as well (the newer weight of a day wins), and so is the trash.
function trashRestoreAll(it) {
  const o = JSON.parse(JSON.stringify(it.data.all)), cur = S, byId = (a, b) => b.forEach(x => { if (!a.some(y => y === x || (y?.id != null && y.id === x?.id))) a.push(x); });
  for (const k of ['entries', 'workouts']) { o[k] ||= {}; for (const [day, xs] of Object.entries(cur[k] || {})) byId(o[k][day] ||= [], xs); }
  for (const k of ['weights', 'foods', 'products', 'fixes', 'recipes', 'favorites']) o[k] = { ...(o[k] || {}), ...(cur[k] || {}) };
  o.water ||= {}; for (const [day, ml] of Object.entries(cur.water || {})) if (ml > 0) o.water[day] = ml;
  o.measures ||= {}; for (const [day, m] of Object.entries(cur.measures || {})) o.measures[day] = { ...(o.measures[day] || {}), ...m };
  o.gym ||= { sessions: [], plans: [], custom: {} }; byId(o.gym.sessions ||= [], cur.gym.sessions); byId(o.gym.plans ||= [], cur.gym.plans);
  o.gym.custom = { ...(o.gym.custom || {}), ...cur.gym.custom }; o.gym.active = cur.gym.active || o.gym.active || null;
  o.profile ||= cur.profile; o.settings = { ...(o.settings || {}), theme: cur.settings.theme, lang: cur.settings.lang };
  o.trash = cur.trash.filter(x => x.id !== it.id);
  S = sanitize(o);
}
// the days an item touches, for its line in the trash
const trashDays = it => { const d = it.data || {}; if (d.all) return [...new Set([...Object.keys(d.all.entries || {}).filter(k => d.all.entries[k]?.length), ...Object.keys(d.all.weights || {})])].sort(); return [...new Set([...['e', 'wo', 'water', 'w', 'bf'].flatMap(k => Object.keys(d[k] || {})), ...(d.gs || []).map(s => s.d)])].sort(); };
function sanitize(o) {
  const d = DEFAULT(); if (!isObj(o)) o = {};
  const s = Object.assign(d, o);
  for (const k of ['goals', 'entries', 'weights', 'foods', 'products', 'fixes', 'recipes', 'favorites', 'settings', 'water', 'measures', 'workouts']) if (!isObj(s[k])) s[k] = DEFAULT()[k];
  for (const [id, x] of Object.entries(s.fixes)) if (!isObj(x) || !isObj(x.n)) delete s.fixes[id];
  // products saved before names were cleaned: shop prices out of the name (the original stays for the data check)
  for (const p of Object.values(s.products)) if (isObj(p) && /€/.test(p.name || '') && !p.rawName) { p.rawName = p.name; p.name = cleanName(p.name) || p.name; }
  for (const k of ['recents', 'checkins', 'scanHistory', 'fastLog', 'offQueue']) if (!Array.isArray(s[k])) s[k] = [];
  for (const k of ['kcal', 'p', 'c', 'f']) s.goals[k] = Number.isFinite(+s.goals[k]) ? +s.goals[k] : DEFAULT().goals[k];
  if (!isObj(s.profile)) s.profile = null;
  for (const [dk, w] of Object.entries(s.weights)) { const x = +w; if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !(x > 0)) delete s.weights[dk]; else s.weights[dk] = x; }
  for (const [dk, es] of Object.entries(s.entries)) { if (!Array.isArray(es)) { delete s.entries[dk]; continue; } s.entries[dk] = es.filter(e => isObj(e) && isObj(e.food) && isObj(e.food.n) && Number.isFinite(+e.g)); }
  s.recents = s.recents.filter(f => isObj(f) && isObj(f.n));
  for (const [dk, ws] of Object.entries(s.workouts)) { const ok = Array.isArray(ws) ? ws.filter(w => isObj(w) && +w.min > 0 && Number.isFinite(+w.kcal)) : []; if (ok.length) s.workouts[dk] = ok; else delete s.workouts[dk]; }
  // training: finished workouts, plans, own exercises and the workout running right now
  const g = s.gym = isObj(s.gym) ? s.gym : DEFAULT().gym, okEx = en => isObj(en) && typeof en.x === 'string' && Array.isArray(en.sets);
  const okSet = x => isObj(x) && Number.isFinite(+x.r) && (x.w == null || Number.isFinite(+x.w));
  for (const k of ['sessions', 'plans']) if (!Array.isArray(g[k])) g[k] = [];
  if (!isObj(g.custom)) g.custom = {};
  for (const [id, c] of Object.entries(g.custom)) if (!isObj(c) || !c.name) delete g.custom[id];
  g.sessions = g.sessions.filter(x => isObj(x) && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && Array.isArray(x.ex)).map(x => ({ ...x, t0: +x.t0 || new Date(x.d + 'T12:00:00').getTime(), ex: x.ex.filter(okEx).map(en => ({ ...en, sets: en.sets.filter(okSet) })).filter(en => en.sets.length) })).filter(x => x.ex.length);
  g.plans = g.plans.filter(p => isObj(p) && p.id && Array.isArray(p.ex)).map(p => ({ ...p, name: String(p.name || ''), ex: p.ex.filter(x => isObj(x) && typeof x.x === 'string') }));
  if (g.active && !(isObj(g.active) && +g.active.t0 > 0 && Array.isArray(g.active.ex))) g.active = null;
  if (g.active) g.active.ex = g.active.ex.filter(okEx).map(en => ({ ...en, sets: en.sets.filter(x => isObj(x)) }));
  g.rest = +g.rest >= 0 ? +g.rest : 120;
  // the trash: well-formed items younger than TRASH_DAYS; older ones are gone for good
  s.trash = Array.isArray(s.trash) ? s.trash.filter(x => isObj(x) && isObj(x.data) && +x.at > 0 && Date.now() - x.at < TRASH_DAYS * DAY_MS) : [];
  if (s.fast && !(+s.fast.start > 0 && +s.fast.start <= Date.now())) s.fast = null;
  s.fastLog = s.fastLog.filter(x => x && Number.isFinite(+x.h));
  const st = s.settings;
  st.waterGoal ||= 2500; st.glass ||= 250; st.fastTarget ||= 16;
  st.continuousScan ??= false; st.beep ??= true; st.showWater ??= true; st.showFasting ??= !!(s.fast || s.fastLog.length);
  if (s.profile && st.onboarded == null) st.onboarded = true;
  // v6: new light design – earlier versions defaulted to dark, so switch everyone to light once.
  if (st.ui !== 6) { st.theme = 'light'; st.ui = 6; }
  if (!['light', 'dark', 'system'].includes(st.theme)) st.theme = 'light';
  // v46: workouts raise the day's calorie goal by default – switched on once; turning it off later stays off.
  if (st.woGoal !== 1) { st.addExercise = true; st.woGoal = 1; }
  s.version = 3;
  return s;
}
function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return DEFAULT(); } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast(t('Speicher voll – bitte Backup exportieren')); } if (typeof GD !== 'undefined') GD.changed(); }
let S = load();

// ---------- Nutrition ----------
const NKEYS = ['kcal', 'p', 'c', 'f', 'fib', 'sug', 'salt'];
const nutr = (food, g) => { const k = (+g || 0) / 100, n = food?.n || {}, o = {}; for (const key of NKEYS) o[key] = (+n[key] || 0) * k; return o; };
function dayTotals(date) {
  const tot = Object.fromEntries(NKEYS.map(k => [k, 0]));
  for (const e of S.entries[date] || []) { const n = nutr(e.food, e.g); for (const k in tot) tot[k] += n[k]; }
  return tot;
}
const isLogged = d => (S.entries[d] || []).length > 0;
function streak() { let n = 0, d = today(); if (!isLogged(d)) d = addDays(d, -1); while (isLogged(d)) { n++; d = addDays(d, -1); } return n; }
function mealDefault() { const h = new Date().getHours(); return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snacks'; }

// ---------- Corrections ----------
// Product data can be wrong: Open Food Facts is filled in by volunteers, and a recipe can change while the barcode
// stays the same. The user's corrections (from the package) are kept per food id and win wherever a food is shown or logged.
const withFix = f => { const x = f && S.fixes[f.id]; return x ? { ...f, ...x, n: { ...x.n }, fixed: true } : f; };
// Energy from the macros (EU label factors: protein/carbs 4, fat 9, fibre 2, alcohol 7 kcal per g).
const kcalFromMacros = n => 4 * (+n.p || 0) + 4 * (+n.c || 0) + 9 * (+n.f || 0) + 2 * (+n.fib || 0) + 7 * (+n.alc || 0);
// Signs that the data may not match the package – a list of reasons, empty when nothing stands out.
function dataDoubts(f) {
  if (!f || f.fixed || !['off', 'base'].includes(f.src)) return [];
  const n = f.n || {}, out = [], kc = +n.kcal || 0, m = kcalFromMacros(n);
  // energy that doesn't fit the macros (generous: polyols, rounding and alcohol-free labels differ a little)
  if (kc > 40 && Math.abs(m - kc) > Math.max(40, kc * 0.25)) out.push('kcal');
  if (kc > 900 || (+n.p || 0) + (+n.c || 0) + (+n.f || 0) + (+n.fib || 0) + (+n.salt || 0) > 102 || (+n.sug || 0) > (+n.c || 0) + 0.5
    || (+f.micro?.['saturated-fat'] || 0) > (+n.f || 0) + 0.5) out.push('impossible');
  // prices in the name: the entry was typed from a shelf label or receipt, not from the package
  if (/\d[.,]\d\d\s?€|€\s?\d/.test(f.rawName || f.name || '')) out.push('sloppy');
  return out;
}

function addEntry(food, g, label, meal, date = ui.date, extra = {}) {
  food = withFix(food);
  const snap = { id: food.id, name: food.name, brand: food.brand || '', img: food.img || '', cat: food.cat || '', n: food.n, serving: food.serving || null, src: food.src, code: food.code || '' };
  if (food.micro) snap.micro = food.micro; if (food.ns) snap.ns = food.ns; if (food.nova) snap.nova = food.nova;
  const e = { id: uid(), meal, g, label, food: snap, ...extra };
  (S.entries[date] ||= []).push(e);
  if (food.src !== 'quick') S.recents = [snap, ...S.recents.filter(x => x.id !== snap.id)].slice(0, 40);
  save(); return e;
}
const defaultPortion = f => f.serving?.g ? { g: f.serving.g, label: `1 × ${f.serving.label}`, unit: 'serv', qty: 1 } : { g: 100, label: '100 g', unit: 'g', qty: 100 };

// ---------- Goals (Mifflin-St Jeor) ----------
const ACT = [[1.2, 'Kaum aktiv', 'Bürojob, wenig Sport'], [1.375, 'Leicht aktiv', '1–3× Sport pro Woche'], [1.55, 'Mäßig aktiv', '3–5× Sport pro Woche'], [1.725, 'Sehr aktiv', '6–7× Sport pro Woche'], [1.9, 'Extrem aktiv', 'Körperliche Arbeit und Sport']];
const GOALS = [['lose', 'Abnehmen', 'Fett verlieren, Muskeln erhalten'], ['maintain', 'Gewicht halten', 'Gesund essen, Form halten'], ['gain', 'Aufbauen', 'Muskeln und Gewicht zulegen']];
const goalDelta = p => p.goal === 'maintain' ? 0 : (p.goal === 'lose' ? -1 : 1) * p.rate * 7700 / 7;
const kcalFloor = p => p.sex === 'm' ? 1500 : 1200;
function macrosFor(kcal, weight, goal) { const p = Math.round(weight * (goal === 'lose' ? 2.0 : 1.8)), f = Math.round(kcal * 0.27 / 9); return { kcal, p, f, c: Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4)) }; }
function computeGoals(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161), tdee = bmr * p.activity;
  const kcal = Math.max(kcalFloor(p), Math.round((tdee + goalDelta(p)) / 10) * 10);
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), ...macrosFor(kcal, p.weight, p.goal) };
}

// ---------- Weight trend & expenditure ----------
function weightSeries() {
  const ds = Object.keys(S.weights).sort(); if (!ds.length) return [];
  const end = ds.at(-1) > today() ? ds.at(-1) : today(), out = []; let trend = null, last = null;
  // After a break of more than 3 weeks (e.g. imported history from another app) the trend restarts instead of lagging behind.
  // The smoothing runs per day, not per weigh-in: weighed once a week, a weigh-in counts like 7 days, so the trend keeps up.
  for (let d = ds[0]; d <= end; d = addDays(d, 1)) { const w = S.weights[d]; if (w != null) { const gap = last ? daysBetween(last, d) : 0; trend = trend == null || gap > 21 ? w : trend + (1 - 0.9 ** gap) * (w - trend); last = d; } out.push({ d, w: w ?? null, t: trend }); }
  return out;
}
const trendAt = (series, d) => { const s = series.length ? series[daysBetween(series[0].d, d)] : null; return s?.d === d ? s.t : series.find(x => x.d === d)?.t ?? null; };
const weeklyRate = series => series.length < 8 ? null : series.at(-1).t - series.at(-8).t;
// Energy expenditure from real data: what you ate minus what your body stored.
// The weight change is the least-squares slope through every weigh-in of the window (robust against single
// heavy or light days); its standard error gives an honest uncertainty range. 7,700 kcal ≈ 1 kg body mass.
// Days logged at under half the usual intake are treated as incomplete and left out.
function estimateTDEE(end = today(), windows = [28, 21, 14]) {
  const allW = Object.keys(S.weights); if (allW.length < 4) return null;
  for (const N of windows) {
    const start = addDays(end, -N), kc = [];
    for (let d = addDays(start, 1); d <= end; d = addDays(d, 1)) if (isLogged(d)) kc.push(dayTotals(d).kcal);
    const med = kc.length ? [...kc].sort((a, b) => a - b)[kc.length >> 1] : 0, days = kc.filter(k => k >= med * 0.5);
    const pts = allW.filter(d => d >= start && d <= end).sort().map(d => [daysBetween(start, d), S.weights[d]]);
    if (days.length < N * 0.7 || pts.length < Math.max(4, N * 0.4) || pts.at(-1)[0] - pts[0][0] < N * 0.6) continue;
    const n = pts.length, mx = avg(pts.map(p => p[0])), my = avg(pts.map(p => p[1]));
    const sxx = pts.reduce((a, [x]) => a + (x - mx) ** 2, 0), slope = pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / sxx;
    const rss = pts.reduce((a, [x, y]) => a + (y - my - slope * (x - mx)) ** 2, 0), seSlope = Math.sqrt(Math.max(rss / Math.max(1, n - 2), 0.04) / sxx);
    const avgIn = avg(days), sdIn = Math.sqrt(avg(days.map(k => (k - avgIn) ** 2))), se = 1.25 * Math.hypot(seSlope * 7700, sdIn / Math.sqrt(days.length) * 0.5); // ×1.25: water swings last several days, so neighbouring weigh-ins are not independent
    const tdee = avgIn - slope * 7700;
    return { tdee: Math.round(tdee / 10) * 10, avgIn: Math.round(avgIn), change: slope * N, rate: slope * 7, N, logged: days.length, weighed: n,
      se: Math.round(se), lo: Math.round((tdee - 1.645 * se) / 10) * 10, hi: Math.round((tdee + 1.645 * se) / 10) * 10 };
  }
  return null;
}
// How far along the data collection is, for the "not enough data yet" state (target: 14 days).
function tdeeProgress(end = today()) {
  let logged = 0, weighed = 0; for (let i = 0; i < 14; i++) { const d = addDays(end, -i); if (isLogged(d)) logged++; if (S.weights[d] != null) weighed++; }
  return { logged, weighed, need: 14 };
}
// Resting metabolic rate: Katch-McArdle from lean mass when a recent body-fat value exists (more accurate for
// lean or very muscular people), otherwise Mifflin-St Jeor.
function restingRate(w = weightSeries().at(-1)?.t || S.profile?.weight) {
  const p = S.profile; if (!p || !w) return null;
  const bfd = Object.keys(S.measures).filter(k => S.measures[k].bf != null).sort().pop();
  if (bfd && daysBetween(bfd, today()) <= 120) return { kcal: Math.round(370 + 21.6 * w * (1 - S.measures[bfd].bf / 100)), how: 'lean' };
  return { kcal: Math.round(10 * w + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161)), how: 'formula' };
}
function insights() {
  const days = n => Array.from({ length: n }, (_, i) => addDays(today(), -i)), g = S.goals;
  const stat = arr => { const tt = arr.filter(isLogged).map(dayTotals), a = k => avg(tt.map(x => x[k])) || 0;
    return { n: tt.length, kcal: a('kcal'), p: a('p'), adh: tt.filter(x => Math.abs(x.kcal - g.kcal) <= g.kcal * 0.1).length, ph: tt.filter(x => x.p >= g.p * 0.9).length }; };
  return { cur: stat(days(7)), prev: stat(days(14).slice(7)) };
}

// ---------- Weekly check-in ----------
function checkinData() {
  if (!S.profile) return null;
  const ws = weightSeries(), w = ws.at(-1)?.t || S.profile.weight, est = estimateTDEE();
  const tdee = est ? est.tdee : computeGoals({ ...S.profile, weight: w }).tdee;
  const kcal = Math.max(kcalFloor(S.profile), Math.round((tdee + goalDelta(S.profile)) / 10) * 10);
  return { est, tdee, kcal, macros: macrosFor(kcal, w, S.profile.goal), old: { ...S.goals }, source: est ? 'data' : 'formula', rate: weeklyRate(ws) };
}
function checkinDue() {
  if (!S.profile) return false;
  const last = S.checkins.at(-1)?.date || S.settings.planStart || Object.keys(S.entries).sort()[0];
  return !!last && daysBetween(last, today()) >= 7;
}

// ---------- Open Food Facts ----------
const MICROS = [['saturated-fat', 'Gesättigte Fettsäuren', 'g', 1], ['sodium', 'Natrium', 'mg', 1000], ['cholesterol', 'Cholesterin', 'mg', 1000], ['potassium', 'Kalium', 'mg', 1000], ['calcium', 'Calcium', 'mg', 1000],
  ['magnesium', 'Magnesium', 'mg', 1000], ['iron', 'Eisen', 'mg', 1000], ['zinc', 'Zink', 'mg', 1000], ['vitamin-a', 'Vitamin A', 'µg', 1e6], ['vitamin-c', 'Vitamin C', 'mg', 1000], ['vitamin-d', 'Vitamin D', 'µg', 1e6],
  ['vitamin-e', 'Vitamin E', 'mg', 1000], ['vitamin-b12', 'Vitamin B12', 'µg', 1e6], ['vitamin-b6', 'Vitamin B6', 'mg', 1000], ['folates', 'Folat', 'µg', 1e6], ['caffeine', 'Koffein', 'mg', 1000]];
const NS_COL = { a: '#038141', b: '#85bb2f', c: '#fecb02', d: '#ee8100', e: '#e63e11' };
const OFF_FIELDS = 'code,product_name,product_name_de,generic_name_de,brands,image_front_small_url,image_front_url,nutriments,serving_size,serving_quantity,quantity,countries_tags,nutriscore_grade,nova_group,completeness';
function parseOFF(p, code) {
  if (!p) return null;
  const nm = p.nutriments || {}, n = k => { const x = parseFloat(nm[k]); return isFinite(x) ? x : 0; };
  let kcal = n('energy-kcal_100g'); if (!kcal && n('energy_100g')) kcal = n('energy_100g') / 4.184;
  const name = p.product_name_de || p.product_name || p.generic_name_de || 'Unbenanntes Produkt', sq = parseFloat(p.serving_quantity);
  const brand = Array.isArray(p.brands) ? p.brands.join(', ') : (p.brands || '');
  const f = { id: 'off:' + (p.code || code), src: 'off', code: p.code || code, name: cleanName(name) || name.trim(), rawName: name.trim(), brand: brand.split(',').slice(0, 2).join(', ').trim(), img: p.image_front_small_url || p.image_front_url || '',
    cat: '', quantity: p.quantity || '', n: { kcal: r1(kcal), p: n('proteins_100g'), c: n('carbohydrates_100g'), f: n('fat_100g'), sug: n('sugars_100g'), fib: n('fiber_100g'), salt: n('salt_100g') },
    serving: sq > 0 ? { g: sq, label: p.serving_size ? 'Portion: ' + String(p.serving_size).replace(/^1 (portion|serving)\s*/i, '').replace(/^\((.*)\)$/, '$1') : 'Portion' } : null,
    hasNutr: !!(kcal || nm.proteins_100g != null) };
  const alc = n('alcohol_100g'); if (alc > 0) f.n.alc = r1(alc * 0.789); // % vol → g per 100 g (only for the energy check)
  const mic = {}; for (const [k] of MICROS) { const v = parseFloat(nm[k + '_100g']); if (isFinite(v) && v > 0) mic[k] = v; }
  if (Object.keys(mic).length) f.micro = mic;
  if (/^[a-e]$/.test(p.nutriscore_grade || '')) f.ns = p.nutriscore_grade;
  if (p.nova_group) f.nova = +p.nova_group;
  f.de = Array.isArray(p.countries_tags) && p.countries_tags.includes('en:germany');
  f.compl = +p.completeness || 0;
  return f;
}
// ---------- Product codes (GTIN) ----------
// Valid EAN-8 / UPC-A / EAN-13 / GTIN-14 check digit (weights 3,1,3,… from the right, check digit excluded).
function gtinOk(c) {
  if (!/^(\d{8}|\d{12,14})$/.test(c)) return false;
  let s = 0; for (let i = c.length - 2, w = 3; i >= 0; i--, w = 4 - w) s += +c[i] * w;
  return (10 - s % 10) % 10 === +c[c.length - 1];
}
// UPC-E (8 digits: number system, 6 data, check) → UPC-A (12 digits).
function upcEtoA(c) {
  if (!/^[01]\d{7}$/.test(c)) return '';
  const [ns, d1, d2, d3, d4, d5, d6, ck] = c, l = +d6;
  const body = l <= 2 ? d1 + d2 + d6 + '0000' + d3 + d4 + d5 : l === 3 ? d1 + d2 + d3 + '00000' + d4 + d5 : l === 4 ? d1 + d2 + d3 + d4 + '00000' + d5 : d1 + d2 + d3 + d4 + d5 + '0000' + d6;
  return ns + body + ck;
}
// UPC-A (12 digits) → UPC-E (8 digits) where the number allows it, else ''. Some OFF entries exist only under the short form.
function upcAtoE(a) {
  if (!/^[01]\d{11}$/.test(a)) return '';
  const ns = a[0], m = a.slice(1, 6), p = a.slice(6, 11); let e = '';
  if (/^\d\d[012]00$/.test(m) && p.startsWith('00')) e = m[0] + m[1] + p.slice(2) + m[2];
  else if (m.endsWith('00') && p.startsWith('000')) e = m.slice(0, 3) + p.slice(3) + '3';
  else if (m.endsWith('0') && p.startsWith('0000')) e = m.slice(0, 4) + p[4] + '4';
  else if (p.startsWith('0000') && +p[4] >= 5) e = m + p[4];
  e = e && ns + e + a[11];
  return e && upcEtoA(e) === a ? e : '';
}
// One spelling per product: UPC-A gets a leading 0 (13 digits, as Open Food Facts stores it).
const normCode = c => { c = String(c).replace(/\D/g, ''); return c.length === 12 ? '0' + c : c; };
const sameCode = (a, b) => !!a && !!b && String(a).replace(/^0+/, '') === String(b).replace(/^0+/, '');
// A camera/photo reading → normalized product code, or '' for anything that is not a valid EAN/UPC (lot numbers, carton codes, misreads).
function productCode(raw, format = '') {
  let c = String(raw).trim(); if (!/^\d{8,14}$/.test(c)) return '';
  if (/upc_?e/i.test(format) && c.length === 8) c = upcEtoA(c);
  if (c.length === 14 && c[0] === '0') c = c.slice(1);
  return gtinOk(c) && c.length !== 14 ? normCode(c) : '';
}
// Retries on rate limits, server errors and network hiccups (OFF is occasionally overloaded); 10 s per attempt.
async function offFetch(url, tries = 3) {
  for (let i = 0; ; i++) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctl.signal });
      if ((r.status === 429 || r.status >= 500) && i < tries - 1) throw new Error('HTTP ' + r.status);
      return r;
    } catch (e) {
      if (i >= tries - 1 || !navigator.onLine) throw e;
      await new Promise(res => setTimeout(res, 800 * 2 ** i));
    } finally { clearTimeout(to); }
  }
}
async function lookupBarcode(code) {
  code = normCode(code);
  const custom = Object.values(S.foods).find(f => sameCode(f.code, code)); if (custom) return { product: custom, cached: true };
  const hit = S.products[code] || Object.values(S.products).find(p => sameCode(p.code, code));
  if (hit) return { product: hit, cached: true };
  const get = async c => {
    const res = await offFetch(`https://world.openfoodfacts.org/api/v2/product/${c}.json?fields=${OFF_FIELDS}&lc=de`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json(); return j.status === 1 && j.product ? j.product : null;
  };
  const short = code.length === 13 && code[0] === '0' ? upcAtoE(code.slice(1)) : '';
  const p = await get(code) || (short ? await get(short) : null);
  if (!p) return { product: null };
  const prod = parseOFF(p, code); S.products[code] = prod; save();
  return { product: prod, cached: false };
}
const dedupe = arr => { const s = new Set(); return arr.filter(x => !s.has(x.id) && s.add(x.id)); };
async function searchOFF(q, signal) {
  const qs = encodeURIComponent(q), F = `&fields=${OFF_FIELDS}`;
  const sal = async extra => { const r = await fetch(`https://search.openfoodfacts.org/search?q=${qs}${extra}&langs=de,en&page_size=30${F}`, { signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.json()).hits || []; };
  const cgi = async () => { const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${qs}&search_simple=1&json=1&page_size=30&countries_tags_en=germany&lc=de${F}`, { signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.json()).products || []; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const tries = [async () => { let h = await sal('%20countries_tags:%22en:germany%22'); if (h.length < 5) h = h.concat(await sal('')); return h; }, cgi,
    async () => { await wait(1200); return sal(''); }, async () => { await wait(2000); return cgi(); }];
  let err;
  for (const tryFn of tries) {
    try { const list = dedupe((await tryFn()).map(p => parseOFF(p)).filter(x => x && x.hasNutr)); return rank(list, q); }
    catch (e) { if (e?.name === 'AbortError') throw e; err = e; }
  }
  throw err || new Error('offline');
}

// ---------- Search & ranking ----------
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/['’`´]/g, '');
// Words people use for the same thing (normalized: lower case, no umlauts). A query word matches a food if any word
// of its group is in the food's text, so "Nudeln ungekocht" finds "Nudeln roh" and "Spaghetti" finds plain pasta.
const SYN = [['roh', 'ungekocht', 'trocken', 'uncooked'], ['gekocht', 'gegart', 'cooked'],
  ['nudel', 'pasta', 'teigwaren', 'spaghetti', 'penne', 'fusilli', 'makkaroni', 'maccheroni', 'tagliatelle', 'farfalle', 'rigatoni', 'linguine'],
  ['kartoffel', 'erdapfel'], ['hahnchen', 'huhn', 'huhnchen', 'chicken', 'geflugel'], ['hackfleisch', 'hack'], ['joghurt', 'jogurt', 'yoghurt'],
  ['quark', 'topfen'], ['haferflocken', 'oats', 'porridge'], ['mohre', 'karotte', 'rubli'], ['blumenkohl', 'karfiol'],
  ['sahne', 'rahm'], ['brotchen', 'semmel', 'schrippe', 'weckle', 'weckerl', 'rundstuck'],
  ['laugenbrotchen', 'brezelbrotchen', 'laugensemmel', 'laugenweckle', 'laugenweckerl'], ['pfannkuchen', 'eierkuchen', 'palatschinken'], ['frikadelle', 'bulette', 'fleischpflanzerl']];
const SYN_MAP = new Map(); for (const g of SYN) for (const w of g) SYN_MAP.set(w, g);
// Each query word becomes its alternatives: itself, simple singulars (Nudeln → nudel, Möhren → mohre) and their synonyms.
const singulars = w => { const a = [w]; for (const e of ['n', 'en', 'e', 's']) if (w.endsWith(e) && w.length - e.length >= 4) a.push(w.slice(0, -e.length)); return a; };
function queryWords(q) {
  return norm(q).split(/\s+/).filter(Boolean).map(w => {
    const a = new Set(singulars(w));
    for (const x of [...a]) for (const y of SYN_MAP.get(x) || []) a.add(y);
    return [...a];
  });
}
const wordHits = (text, qw) => qw.reduce((n, alts) => n + (alts.some(a => text.includes(a)) ? 1 : 0), 0);
// How a basic is prepared; ignored when checking whether a food simply *is* what was searched ("Nudeln roh" for "Spaghetti").
const PREP = new Set(['roh', 'ungekocht', 'trocken', 'uncooked', 'gekocht', 'gegart', 'cooked', 'gebraten']);
// German compounds name the thing by their last part: a "Weizenbrötchen" is a Brötchen, a "Semmelknödel" is a Knödel.
// So a name whose first word merely starts with the query ("Semmel" → Semmelknödel) is only a loose match – unless the
// rest names just a part or form of the same thing (Hähnchenbrust, Rinderhack, Toastbrot, Eigelb) – and one whose first
// word ends with it or a synonym ("Semmel" → Kaisersemmel, Weizenbrötchen) is the thing that was searched.
const PART = new Set(['brust', 'brustfilet', 'filet', 'schenkel', 'flugel', 'keule', 'hack', 'steak', 'schnitzel', 'fleisch', 'braten', 'gelb', 'weiss', 'brot', 'scheiben', 'streifen', 'wurfel']);
const looseCompound = (first, nq) => {
  if (nq.includes(' ') || !first.startsWith(nq) || first.length <= nq.length + 2) return false;   // "nudeln" for "nudel" is the same word
  const rest = first.slice(nq.length);
  return !PART.has(rest) && !PART.has(rest.replace(/^(en|er|es|n|s|e)/, ''));
};
function scoreFood(f, q) {
  const nq = norm(q).trim(), name = norm(f.name), brand = norm(f.brand), qw = queryWords(q), first = name.split(/\s+/)[0];
  let s = 0;
  if (name === nq) s += 100; else if (name.startsWith(nq)) s += looseCompound(first, nq) ? 25 : 60; else if (new RegExp('\\b' + nq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(name)) s += 40;
  else if (qw.length === 1) {   // inside a word only: as its last part it is the thing itself
    const own = singulars(nq), head = qw[0].filter(a => a.length >= 4 && first.length > a.length && first.endsWith(a));
    if (head.length) s += (head.some(a => own.includes(a)) ? 45 : 40) * (f.cat === 'Gerichte' ? 0.5 : 1);
  }
  if (wordHits(name + ' ' + brand, qw) === qw.length) s += 25;
  if (f.src === 'base' && !f.brand) {
    s += 15;   // plain basics (rice, pasta, apple) before branded and restaurant items
    // the basic itself: one word apart from preparation, and that word is the query word or a synonym (Tomate for Tomaten)
    const core = name.split(/\s+/).filter(w => !PREP.has(w)), qcore = qw.filter(alts => !PREP.has(alts[0]));
    if (core.length === 1 && qcore.length === 1 && singulars(core[0]).some(w => qcore[0].includes(w))) s += 70;
  }
  const words = nq.split(/\s+/).filter(Boolean);
  if (brand && words.some(w => brand.includes(w))) s += 15;
  if (f.de) s += 20;
  if (f.n && f.n.kcal > 0) s += 10;
  if (f.img) s += 5; if (f.serving?.g) s += 5; if (f.ns) s += 3; s += Math.min(10, (f.compl || 0) * 10);
  if (f.src === 'custom' || f.src === 'recipe') s += 30;
  const rc = S.recents.findIndex(r => r.id === f.id); if (rc >= 0) s += 30 - rc * 0.5;
  if (S.favorites[f.id]) s += 25;
  return s - Math.max(0, name.length - 40) * 0.3;
}
const rank = (list, q) => list.map(f => [scoreFood(f, q), f]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
// Every query word must match (or a synonym of it). If nothing matches all, foods that match all but one word are shown,
// so an extra word ("Nudeln ungekocht Hartweizen") does not empty the list.
const searchPool = () => dedupe([...Object.values(S.recipes).map(recipeFood), ...Object.values(S.foods), ...Object.values(S.products), ...BASE_FOODS, ...CHAIN_FOODS].filter(Boolean));
function localSearch(q, pool = searchPool()) {
  const qw = queryWords(q); if (!qw.length) return [];
  const hit = pool.map(f => [wordHits(norm(f.name + ' ' + (f.brand || '') + ' ' + (f.cat || '') + ' ' + (f.kw || '')), qw), f]);
  const best = hit.reduce((m, x) => Math.max(m, x[0]), 0);
  const need = best === qw.length ? best : qw.length > 1 && best >= qw.length - 1 ? best : Infinity;
  return rank(hit.filter(x => x[0] >= need).map(x => x[1]), q).slice(0, 40);
}

// ---------- Similar foods (when the search finds little) ----------
// Edit distance with swapped neighbours counting as one typo (nudlen → nudeln).
function editDist(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
// How well a query word fits a word of a food name, 0…1: contained = 1, otherwise by typos, also against the start of
// a longer word ("nudl" ~ "nudeln", "hänchen" ~ "hähnchenbrust").
// The name word may also be the query word minus an ending ("nudeln" for "nudelnsalat" no, "nudel" for "nudeln" yes);
// typos are only looked for in words with the same first letter (rarely mistyped, and it keeps this fast).
function wordSim(a, b) {
  if (a.length < 3) return a === b ? 1 : 0;
  if (b.includes(a) || (b.length >= 4 && b.length >= a.length - 2 && a.includes(b))) return 1;
  if (a[0] !== b[0]) return 0;
  const d = Math.min(editDist(a, b), editDist(a, b.slice(0, a.length)), editDist(a, b.slice(0, a.length + 1)));
  return Math.max(0, 1 - d / a.length);
}
// Query words with typo-tolerant synonyms: "ungekoht" is close to "ungekocht", so "roh" counts as well.
function fuzzyWords(q) {
  return queryWords(q).map(alts => {
    const a = new Set(alts);
    if (!alts.some(x => SYN_MAP.has(x))) for (const [k, g] of SYN_MAP) if (k.length >= 4 && wordSim(alts[0], k) >= 0.8) g.forEach(y => a.add(y));
    return [...a];
  });
}
// The most similar foods: each query word scores its best fitting word in the food's name and brand; a food needs at
// least one close word (≥ 0.7) – a food word, not just "roh" or "gekocht" – and is ranked by the sum, preparation words
// counting half. Plain nonsense ("xyz") finds nothing. Each distinct word is compared once per search.
function similarFoods(q, exclude = []) {
  const qw = fuzzyWords(q); if (!qw.length) return [];
  const prep = qw.map(alts => alts.some(x => PREP.has(x))), anyCore = prep.includes(false), memo = qw.map(() => new Map());
  const sim = (k, w) => { let v = memo[k].get(w); if (v === undefined) { v = 0; for (const a of qw[k]) { const s = wordSim(a, w); if (s > v) v = s; if (v === 1) break; } memo[k].set(w, v); } return v; };
  const skip = new Set(exclude.map(f => f.id)), out = [];
  for (const f of searchPool()) {
    if (skip.has(f.id)) continue;
    const words = norm(f.name + ' ' + (f.brand || '') + ' ' + (f.kw || '')).split(/[^a-z0-9]+/).filter(w => w.length > 1); if (!words.length) continue;
    let sum = 0, top = 0;
    qw.forEach((_, k) => { let b = 0; for (const w of words) { const s = sim(k, w); if (s > b) b = s; if (b === 1) break; } sum += prep[k] ? b / 2 : b; if (!prep[k] || !anyCore) top = Math.max(top, b); });
    if (top >= 0.7) out.push([sum, f]);
  }
  out.sort((x, y) => y[0] - x[0]); const cut = out.length ? out[Math.min(39, out.length - 1)][0] : 0;   // the closest ~40, ties kept
  return out.filter(x => x[0] >= cut).map(([s, f]) => [s, scoreFood(f, q), f]).sort((x, y) => y[0] - x[0] || y[1] - x[1]).slice(0, 20).map(x => x[2]);
}
function recipeFood(r) {
  if (!r) return null;
  const tot = Object.fromEntries(NKEYS.map(k => [k, 0])); let g = 0;
  for (const it of r.items) { const n = nutr(it.food, it.g); for (const k in tot) tot[k] += n[k]; g += it.g; }
  const per100 = {}; for (const k in tot) per100[k] = g ? r1(tot[k] / g * 100) : 0;
  const portions = r.portions || 1;
  return { id: r.id, src: 'recipe', name: r.name, cat: 'Gericht', brand: t('{n} Zutaten · {k} kcal/Portion', { n: r.items.length, k: de(tot.kcal / portions) }), n: per100, serving: { g: g / portions, label: 'Portion' } };
}
function pushScan(code) { S.scanHistory = [{ code, t: Date.now() }, ...S.scanHistory.filter(h => h.code !== code)].slice(0, 100); save(); }

// ---------- Export ----------
const csv = rows => '﻿' + rows.map(r => r.map(x => { const s = String(x ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n');
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

// ---------- Demo data ----------
function seedDemo() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const F = n => BASE_FOODS.find(f => f.name === n);
  const plans = { breakfast: [['Haferflocken', 70], ['Milch 1,5%', 250], ['Banane', 120], ['Heidelbeeren', 80]], lunch: [['Hähnchenbrust gebraten', 160], ['Reis weiß gekocht', 220], ['Brokkoli', 180], ['Olivenöl', 10]],
    dinner: [['Vollkornbrot', 100], ['Gouda', 40], ['Kochschinken', 40], ['Tomate', 120], ['Skyr', 150]], snacks: [['Apfel', 180], ['Mandeln', 25], ['Proteinriegel', 60]] };
  S.profile ||= { name: 'Alex', sex: 'm', born: `${new Date().getFullYear() - 33}-03-14`, age: 32, height: 182, weight: 86, goalWeight: 80, activity: 1.375, goal: 'lose', rate: 0.5 };
  const c = computeGoals(S.profile); if (!S.goals.manual) S.goals = { kcal: c.kcal, p: c.p, c: c.c, f: c.f, manual: false };
  const start = addDays(today(), -42); let w = 86.4;
  const push = (d, meal, f, g) => S.entries[d].push({ id: uid(), meal, g, label: g + ' g', unit: 'g', qty: g, food: { id: f.id, name: f.name, cat: f.cat, n: f.n, src: 'base', serving: f.serving } });
  for (let i = 0; i <= 42; i++) {
    const d = addDays(start, i); S.entries[d] = [];
    for (const m in plans) for (const [n, g] of plans[m]) { if ((m === 'snacks' && rnd() < 0.3) || (i === 42 && (m === 'dinner' || m === 'snacks'))) continue; push(d, m, F(n), Math.round(g * (0.8 + rnd() * 0.45))); }
    if (rnd() < 0.25 && i < 42) push(d, 'dinner', F('Pizza Margherita'), 175);
    w += -0.075 + (rnd() - 0.5) * 0.08; const noisy = w + (rnd() - 0.5) * 0.9 + (i % 7 === 6 ? 0.4 : 0);
    if (rnd() < 0.85 || i === 42) S.weights[d] = r1(noisy);
    S.water[d] = Math.round((1500 + rnd() * 1500) / 250) * 250;
    if (i % 7 === 0) S.measures[d] = { waist: r1(94 - i * 0.07 + (rnd() - .5) * .6), hip: r1(102 - i * 0.04), chest: r1(104 - i * 0.02), arm: r1(36 + (rnd() - .5) * .3), bf: r1(22 - i * 0.05) };
  }
  S.profile.weight = S.weights[today()];
  S.recents = dedupe([...Object.values(plans).flat().map(([n]) => F(n)), F('Pizza Margherita'), ...S.recents]).slice(0, 40);
  S.settings.planStart = start; S.checkins = []; S.settings.onboarded = true; save();
}
