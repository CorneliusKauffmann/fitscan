// KI-Blick (bodyai.js): what the combination of camera model and AI view can do, simulated with the app's own code.
// People: NHANES 2017-18 adults with DXA (the test set of v5, not used for fitting). Camera: v5's error pools from BodyM
// (a person part that stays, a scan part per scan). AI view: there is no published validation of a general vision model
// against DXA, so its error is a scenario, not a measurement: a person part (sd sigmaB, correlated rho with the camera
// model's own person error, because both know weight and height), a part per scan (0.8) and per answer (1.5), integer
// answers, one answer per scan (as the app asks) – exactly as BA.pool and BA.combine receive them.
// node v6_sim.js > v6_sim.log   (needs data/v5_sim_in.json from v5_consts.py; writes v6_sim.json)
const fs = require('fs'), path = require('path');
const ROOT = process.env.FITSCAN_ROOT || path.join(__dirname, '..', '..'), DATA = process.env.FITSCAN_DATA || path.join(__dirname, 'data');
const clampBf = x => Number.isFinite(x) ? Math.min(60, Math.max(3, x)) : null, avg = a => a.reduce((s, x) => s + x, 0) / a.length;
const BS = new Function('clampBf', 'avg', fs.readFileSync(path.join(ROOT, 'bodyscan.js'), 'utf8').split('// ---------- Guided capture')[0] + ';return BS;')(clampBf, avg);
const BA = new Function('MS', 'LANG', fs.readFileSync(path.join(ROOT, 'bodyai.js'), 'utf8').split('// ---------- UI')[0] + ';return BA;')({ provider: () => 'gemini' }, 'de');
const SYS0 = BA.ERR.sys;
const IN = JSON.parse(fs.readFileSync(path.join(DATA, 'v5_sim_in.json'), 'utf8'));
let seed = 20261206; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => { let u, v, r; do { u = rnd() * 2 - 1; v = rnd() * 2 - 1; r = u * u + v * v; } while (!r || r >= 1); return u * Math.sqrt(-2 * Math.log(r) / r); };
const pick = a => a[Math.floor(rnd() * a.length)];
const sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); };
const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };

// people: the camera model's own error with the TRUE waist (what no tape or camera can fix: muscle vs fat), FFMI
const people = { m: [], f: [] };
for (const sex of ['m', 'f']) {
  for (const t of IN.test[sex]) {
    const p = { sex, height: t.height, age: t.age }, e0 = BS.fromWaist(p, t.weight, t.waist, { sport: !!t.vig });
    if (!e0) continue;
    people[sex].push({ ...t, p, res0: e0.bf - t.bf, ffmi: t.weight * (1 - t.bf / 100) / (t.height / 100) ** 2 });
  }
  const P = people[sex], s0 = sd(P.map(x => x.res0)), mu = avg(P.map(x => x.bf));
  const fq = [0.2, 0.8].map(f => q(P.map(x => x.ffmi), f));
  for (const x of P) { x.z0 = x.res0 / s0; x.mu = mu; x.grp = x.ffmi >= fq[1] ? 'musc' : x.ffmi <= fq[0] ? 'low' : 'mid'; }
}

// one camera scan (as v5_sim: a person part of the waist error + a scan part), the app's track + model
const camFn = (t, sex) => { const kind = rnd() < 0.5 ? 'good' : 'everyday', P = IN.pools[`new|${sex}|${kind}`], b = P.mean + P.sdb * gauss(); return () => Math.log(t.waist) + b + pick(P.dif) / Math.SQRT2; };
const scan = (x, c, ref) => { const tr = BS.track(x.p, [{ d: '2026-12-06', wt: x.weight, ln: c(), mode: 'userF', sd: 0 }]); return BS.fromWaist(x.p, x.weight, tr.waist, { sdW: tr.sd, sport: !!x.vig, ref }); };
// AI person part for a scenario
const aiPerson = (x, sc) => {
  const shrink = sc.shrink || 0, base = -shrink * (x.bf - x.mu) + (sc.bias || 0) + (sc.muscBias && x.grp === 'musc' ? sc.muscBias : 0);
  const sdN = Math.sqrt(Math.max(0, sc.sigma ** 2 - (shrink * 7) ** 2));   // shrinkage is part of sigma (bf sd ≈ 7)
  return base + sdN * (sc.rho * x.z0 + Math.sqrt(1 - sc.rho ** 2) * gauss());
};
// the answers to one scan's pictures → BA.pool (what the app does with them)
const aiScan = (x, pers, n = 1) => { const ph = 0.8 * gauss(); return BA.pool(Array.from({ length: n }, () => ({ usable: true, bf: Math.round(x.bf + pers + ph + 1.5 * gauss()), confidence: 'medium', clothing: 'minimal', lighting: 'even' }))); };

function run(sc, opt = {}) {
  const reps = opt.reps || 4, rows = [];
  if (opt.sys) BA.ERR.sys = opt.sys;
  for (const sex of ['m', 'f']) for (let r = 0; r < reps; r++) for (const x of people[sex]) {
    const c = camFn(x, sex), A = scan(x, c), pers = sc ? aiPerson(x, sc) : 0;
    const B = sc ? aiScan(x, pers, opt.n || 1) : null, F = B ? BA.combine(A, B) : A;
    const row = { sex, grp: x.grp, err: F.bf - x.bf, errA: A.bf - x.bf, errB: B ? B.bf - x.bf : NaN, cov: Math.abs(F.bf - x.bf) <= 1.96 * F.se, se: F.se, w: F.ai?.w ?? 0, dis: !!F.ai?.disagree };
    if (opt.repeat) { const A2 = scan(x, c), B2 = sc ? aiScan(x, pers, opt.n || 1) : null, F2 = B2 ? BA.combine(A2, B2) : A2; row.diff = F2.bf - F.bf; }
    if (opt.ref) {   // a DXA value on day 0 (its own error 1 point), then a later scan of an unchanged body
      // the app: the camera alone (offset from its raw estimate); for comparison: both matched and blended as without one
      const dxa = x.bf + gauss(), off = dxa - A.bf, A1 = scan(x, c, off);
      row.errRef = A1.bf - x.bf; row.covRef = Math.abs(A1.bf - x.bf) <= 1.96 * A1.se;
      const B1 = B && aiScan(x, pers, opt.n || 1); if (B1) { const w = F.ai?.w ?? 0; row.errRefMix = (1 - w) * A1.bf + w * (B1.bf + dxa - B.bf) - x.bf; }
    }
    rows.push(row);
  }
  BA.ERR.sys = SYS0;
  return rows;
}
const stats = (rows, k = 'err', cov = 'cov') => { const e = rows.map(r => r[k]).filter(Number.isFinite); return e.length ? { n: e.length, sd: +sd(e).toFixed(2), mae: +avg(e.map(Math.abs)).toFixed(2), bias: +avg(e).toFixed(2), p90: +q(e.map(Math.abs), 0.9).toFixed(2), cov: cov && rows[0][cov] !== undefined ? +(avg(rows.map(r => +r[cov])) * 100).toFixed(1) : undefined } : null; };
const by = (rows, f) => { const o = {}; for (const r of rows) (o[f(r)] ||= []).push(r); return o; };
const OUT = { meta: { people: { m: people.m.length, f: people.f.length }, sys: SYS0, err: BA.ERR }, base: {}, scen: [], grid: [], groups: {}, ref: {}, repeat: {}, n: [] };
const log = (...a) => console.log(...a);

// 1. Where the camera model fails: its own error with the TRUE waist, by muscularity (FFMI fifths within sex)
log('1  Kameramodell mit der WAHREN Taille: Fehler nach Muskelmasse (FFMI-Fünftel je Geschlecht)');
for (const sex of ['m', 'f']) for (const g of ['low', 'mid', 'musc']) {
  const e = people[sex].filter(x => x.grp === g).map(x => x.res0);
  OUT.groups[`true|${sex}|${g}`] = { n: e.length, bias: +avg(e).toFixed(2), mae: +avg(e.map(Math.abs)).toFixed(2), sd: +sd(e).toFixed(2) };
  log(`   ${sex} ${g.padEnd(4)} n ${e.length}  Mittel ${avg(e).toFixed(2)}  |Fehler| ${avg(e.map(Math.abs)).toFixed(2)}  SD ${sd(e).toFixed(2)}`);
}

// 2. Camera alone vs with the AI view, scenarios for the AI
const SCEN = [
  { k: 'cam', name: 'Nur Kamera (wie bisher)', sc: null },
  { k: 's3', name: 'KI-Fehler 3 (so gut wie spezialisierte Foto-Apps)', sc: { sigma: 3, rho: 0.3 } },
  { k: 's4', name: 'KI-Fehler 4', sc: { sigma: 4, rho: 0.3 } },
  { k: 's5', name: 'KI-Fehler 5 (unsere Annahme)', sc: { sigma: 5, rho: 0.3 } },
  { k: 's6', name: 'KI-Fehler 6', sc: { sigma: 6, rho: 0.3 } },
  { k: 's7', name: 'KI-Fehler 7 (schlechter als angenommen)', sc: { sigma: 7, rho: 0.3 } },
  { k: 's5r6', name: 'KI-Fehler 5, stärker mit der Kamera verknüpft (rho 0,6)', sc: { sigma: 5, rho: 0.6 } },
  { k: 's5sh', name: 'KI-Fehler 5, zieht zur Mitte (schlanke zu hoch, runde zu niedrig)', sc: { sigma: 5, rho: 0.3, shrink: 0.3 } },
  { k: 's5b3', name: 'KI-Fehler 5, liest alle 3 Punkte zu hoch', sc: { sigma: 5, rho: 0.3, bias: 3 } },
  { k: 's5mb', name: 'KI-Fehler 5, hält Muskulöse für 3 Punkte fetter', sc: { sigma: 5, rho: 0.3, muscBias: 3 } },
];
log('\n2  Ein Scan, Fehler gegen DEXA (Punkte). SD, mittlerer |Fehler|, 90 % der Fehler unter, Bereich trifft (Ziel 95 %)');
for (const s of SCEN) {
  const rows = run(s.sc), o = { k: s.k, name: s.name, sc: s.sc, all: {}, grp: {} };
  for (const [sex, R] of Object.entries(by(rows, r => r.sex))) {
    o.all[sex] = stats(R); o.all[sex].w = +avg(R.map(r => r.w)).toFixed(2); o.all[sex].dis = +(avg(R.map(r => +r.dis)) * 100).toFixed(1);
    if (s.sc) o.all[sex].ai = stats(R, 'errB', null);
    for (const [g, G] of Object.entries(by(R, r => r.grp))) o.grp[`${sex}|${g}`] = stats(G, 'err', null);
  }
  OUT.scen.push(o);
  log(`   ${s.name}`);
  for (const sex of ['m', 'f']) { const a = o.all[sex]; log(`      ${sex}: SD ${a.sd}  |F| ${a.mae}  90 % ${a.p90}  Bereich ${a.cov} %  Gewicht KI ${a.w}${a.ai ? `  (KI allein SD ${a.ai.sd})` : ''}  Widerspruch ${a.dis} %   muskulös ${o.grp[sex + '|musc'].bias}/${o.grp[sex + '|musc'].mae}  wenig Muskeln ${o.grp[sex + '|low'].bias}/${o.grp[sex + '|low'].mae}`); }
}

// 3. Which assumed AI error (ERR.sys) is safest when nobody knows the true one: grid, regret against the best choice
log('\n3  Angenommener KI-Fehler in der App (Zeilen) gegen den wahren (Spalten): SD des Ergebnisses, beide Geschlechter');
const TRUE = [3, 4, 5, 6, 7, 8], ASSUMED = [3, 4, 4.5, 5, 5.5, 6, 7];
const camSd = { m: OUT.scen[0].all.m.sd, f: OUT.scen[0].all.f.sd };
const G = {};
for (const a of ASSUMED) for (const tr of TRUE) { const rows = run({ sigma: tr, rho: 0.3 }, { sys: a, reps: 2 }), R = by(rows, r => r.sex); G[`${a}|${tr}`] = { m: +sd(R.m.map(r => r.err)).toFixed(3), f: +sd(R.f.map(r => r.err)).toFixed(3), cov: +(avg(rows.map(r => +r.cov)) * 100).toFixed(1) }; }
log('   ' + 'ann.\\wahr'.padEnd(10) + TRUE.map(t => String(t).padStart(14)).join(''));
for (const a of ASSUMED) log('   ' + String(a).padEnd(10) + TRUE.map(t => `${((G[a + '|' + t].m + G[a + '|' + t].f) / 2).toFixed(2)} (${G[a + '|' + t].cov}%)`.padStart(14)).join(''));
log(`   nur Kamera: ${((camSd.m + camSd.f) / 2).toFixed(2)}`);
const regret = {};
for (const a of ASSUMED) regret[a] = Math.max(...TRUE.map(t => { const v = x => (G[x + '|' + t].m + G[x + '|' + t].f) / 2; return v(a) - Math.min(...ASSUMED.map(v)); }));
log('   größter Nachteil gegenüber der jeweils besten Annahme: ' + ASSUMED.map(a => `${a}: ${regret[a].toFixed(2)}`).join('  '));
OUT.grid = { TRUE, ASSUMED, G, camSd, regret };

// 4. Answers per scan (median): 1, 3, 5
log('\n4  Antworten je Scan (KI-Fehler 5)');
for (const n of [1, 3, 5]) { const rows = run({ sigma: 5, rho: 0.3 }, { n, repeat: true, reps: 3 }), s = stats(rows), d = stats(rows, 'diff', null); OUT.n.push({ n, sd: s.sd, cov: s.cov, diffSd: d.sd }); log(`   ${n}: SD ${s.sd}  Bereich ${s.cov} %  zwei Scans hintereinander: SD Unterschied ${d.sd}`); }

// 5. Two scans in a row (same body) and after a DXA reference
log('\n5  Wiederholung und DEXA-Abgleich');
for (const s of [SCEN[0], SCEN[3], SCEN[5]]) {
  const rows = run(s.sc, { repeat: true, ref: true, reps: 3 });
  for (const [sex, R] of Object.entries(by(rows, r => r.sex))) {
    const d = stats(R, 'diff', null), f = stats(R, 'errRef', 'covRef'), mix = s.sc ? stats(R, 'errRefMix', null) : null;
    OUT.repeat[`${s.k}|${sex}`] = d; OUT.ref[`${s.k}|${sex}`] = f; if (mix) OUT.ref[`${s.k}|${sex}|mix`] = mix;
    log(`   ${s.name} [${sex}]: zwei Scans hintereinander SD ${d.sd} (90 % unter ${d.p90});  nach DEXA-Abgleich (Kamera allein, wie die App): SD ${f.sd}, |F| ${f.mae}, Bereich ${f.cov} %${mix ? `;  KI trotzdem eingerechnet: SD ${mix.sd}` : ''}`);
  }
}
fs.writeFileSync(path.join(__dirname, 'v6_sim.json'), JSON.stringify(OUT, null, 1));
