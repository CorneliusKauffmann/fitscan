// Simulation with the app's own code (bodyscan.js, run in node): NHANES 2017-18 adults (DXA), camera errors drawn from BodyM
// (a person part that stays, a scan part drawn from the differences between two photo sets of one person).
// node v5_sim.js > v5_sim.log   (needs data/v5_sim_in.json from v5_consts.py)
const fs = require('fs'), path = require('path');
const ROOT = process.env.FITSCAN_ROOT || path.join(__dirname, '..', '..'), DATA = process.env.FITSCAN_DATA || path.join(__dirname, 'data');
const src = fs.readFileSync(path.join(ROOT, 'bodyscan.js'), 'utf8').split('// ---------- Guided capture')[0];
const clampBf = x => Number.isFinite(x) ? Math.min(60, Math.max(3, x)) : null, avg = a => a.reduce((s, x) => s + x, 0) / a.length;
const BS = new Function('clampBf', 'avg', src + ';return BS;')(clampBf, avg);
const IN = JSON.parse(fs.readFileSync(path.join(DATA, 'v5_sim_in.json'), 'utf8'));
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => { let u, v, r; do { u = rnd() * 2 - 1; v = rnd() * 2 - 1; r = u * u + v * v; } while (!r || r >= 1); return u * Math.sqrt(-2 * Math.log(r) / r); };
const pick = a => a[Math.floor(rnd() * a.length)];
const sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); }, q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
// v3 (the app until fitscan-v25): one scan's camera waist straight into the model
const V3 = { m: [-138.578251, -0.044194, 68.917082, -21.15486, -14.640185, -26.465089, 0.720688], f: [190.351493, 0.02805, -14.396075, 17.992803, -26.066661, -19.923012, -0.122284] };
const v3 = (p, wt, w) => clampBf([1, p.age, Math.log(p.height), Math.log(wt), Math.log(w), p.height / w, wt / (p.height / 100) ** 2].reduce((s, v, i) => s + v * V3[p.sex][i], 0));
const D = (i) => '2026-12-' + String(5 + i).padStart(2, '0');
function scenario(name, fn, reps = 6) {
  for (const sex of ['m', 'f']) {
    const acc = {};
    for (let r = 0; r < reps; r++) for (const t of IN.test[sex]) {
      const p = { sex, height: t.height, age: t.age }, kind = rnd() < 0.5 ? 'good' : 'everyday';
      const out = fn(p, t, kind);
      for (const [k, v] of Object.entries(out)) (acc[k] ||= []).push(v);
    }
    const parts = Object.entries(acc).map(([k, a]) => k.startsWith('err') ? `${k}: Mittel ${avg(a).toFixed(2)} SD ${sd(a).toFixed(2)} |${avg(a.map(Math.abs)).toFixed(2)}|`
      : k.startsWith('cov') ? `${k}: ${(avg(a) * 100).toFixed(1)} %` : `${k}: Median ${q(a.map(Math.abs), 0.5).toFixed(2)} 90 % ${q(a.map(Math.abs), 0.9).toFixed(2)} 99 % ${q(a.map(Math.abs), 0.99).toFixed(2)}`);
    console.log(`${name} [${sex}]\n   ` + parts.join('\n   '));
  }
}
const cam = (t, sex, kind, name, extraBias = 0) => { const P = IN.pools[`${name}|${sex}|${kind}`], b = P.mean + P.sdb * gauss() + extraBias * gauss(); return () => Math.log(t.waist) + b + pick(P.dif) / Math.SQRT2; };
const res = (p, t, obs) => { const tr = BS.track(p, obs), e = BS.fromWaist(p, t.weight, tr.waist, { sdW: tr.sd }); return { bf: e.bf, se: e.se, tr }; };
const ob = (t, d, ln, mode) => ({ d, wt: t.weight, ln, mode });

scenario('A  App bisher (v3, jeder Scan für sich)', (p, t, kind) => { const c = cam(t, p.sex, kind, 'old'), a = v3(p, t.weight, Math.exp(c())), b = v3(p, t.weight, Math.exp(c())); return { err1: a - t.bf, 'Sprung Scan 1→2': b - a }; });
scenario('B  Neu, ohne Maßband: mehrere Scans am selben Tag (hingestellt, ganzer Körper)', (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), obs = [], r = [];
  for (let i = 0; i < 5; i++) { obs.push(ob(t, D(0), c(), 'userF')); r.push(res(p, t, obs)); }
  return { err1: r[0].bf - t.bf, err2: r[1].bf - t.bf, err5: r[4].bf - t.bf, 'Sprung Scan 1→2': r[1].bf - r[0].bf, 'Sprung Scan 2→3': r[2].bf - r[1].bf, 'Sprung Scan 4→5': r[4].bf - r[3].bf,
    cov1: +(Math.abs(r[0].bf - t.bf) < 1.96 * r[0].se), cov5: +(Math.abs(r[4].bf - t.bf) < 1.96 * r[4].se) };
});
scenario('C  Neu, mit einem Maßband-Wert (Fehler 1,5 %), dann Scans', (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), obs = [ob(t, D(0), c(), 'userF')], r0 = res(p, t, obs); obs.push(ob(t, D(0), Math.log(t.waist) + 0.015 * gauss(), 'tape')); const r = [res(p, t, obs)];
  for (let i = 0; i < 3; i++) { obs.push(ob(t, D(0), c(), 'userF')); r.push(res(p, t, obs)); }
  return { 'err nach Maßband': r[0].bf - t.bf, 'err +3 Scans': r[3].bf - t.bf, 'Sprung durch das Maßband': r[0].bf - r0.bf, 'Sprung Scan danach': r[1].bf - r[0].bf, 'Sprung Scan 2 danach': r[2].bf - r[1].bf, cov: +(Math.abs(r[3].bf - t.bf) < 1.96 * r[3].se) };
});
scenario('D  Neu, Spiegel + Oberkörper (Alltagsfehler, dazu 8 % eigene Abweichung und 3 % je Scan), ohne und mit Maßband', (p, t) => {
  const c0 = cam(t, p.sex, 'everyday', 'new', 0.08), c = () => c0() + 0.03 * gauss(), obs = [], r = [];
  for (let i = 0; i < 3; i++) { obs.push({ ...ob(t, D(0), c(), 'mirrorU'), sd: 0.03 }); r.push(res(p, t, obs)); }
  obs.push(ob(t, D(0), Math.log(t.waist) + 0.015 * gauss(), 'tape')); const rt = res(p, t, obs); obs.push({ ...ob(t, D(1), c(), 'mirrorU'), sd: 0.03 }); const r5 = res(p, t, obs);
  return { err1: r[0].bf - t.bf, err3: r[2].bf - t.bf, 'err mit Maßband': rt.bf - t.bf, 'Sprung Scan 1→2': r[1].bf - r[0].bf, 'Sprung Scan 2→3': r[2].bf - r[1].bf, 'Sprung Scan nach Maßband': r5.bf - rt.bf, cov1: +(Math.abs(r[0].bf - t.bf) < 1.96 * r[0].se), cov3: +(Math.abs(r[2].bf - t.bf) < 1.96 * r[2].se) };
});
// E: a real change – the waist shrinks by 6 % over 12 weeks at the same weight, one scan a week. How much of it shows?
for (const withTape of [false, true]) scenario('E  Taille wirklich −6 % in 12 Wochen bei gleichem Gewicht, 1 Scan pro Woche' + (withTape ? ', Maßband am Anfang und am Ende' : ''), (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), obs = [], day = i => new Date(Date.UTC(2026, 8, 1 + i * 7)).toISOString().slice(0, 10);
  if (withTape) obs.push(ob(t, day(0), Math.log(t.waist) + 0.015 * gauss(), 'tape'));
  let first = null, mid = null;
  for (let i = 0; i <= 12; i++) { obs.push(ob(t, day(i), c() + Math.log(1 - 0.06 * i / 12), 'userF')); if (i === 0) first = res(p, t, obs); if (i === 6) mid = res(p, t, obs); }
  if (withTape) obs.push(ob(t, day(12), Math.log(t.waist * 0.94) + 0.015 * gauss(), 'tape'));
  const last = res(p, t, obs), truth = BS.fromWaist(p, t.weight, t.waist * 0.94).bf - BS.fromWaist(p, t.weight, t.waist).bf;
  // as the history shows it afterwards (smoothed): first week vs. last week
  const sm = last.tr.steps, i0 = withTape ? 1 : 0, shown = BS.fromWaist(p, t.weight, sm.at(-1).waist).bf - BS.fromWaist(p, t.weight, sm[i0].waist).bf;
  return { 'err wahre Änderung (Punkte)': truth, 'err gezeigte Änderung im Verlauf': shown, 'err Ergebnis am Ende gegen DXA-Modell mit wahrer Taille': last.bf - BS.fromWaist(p, t.weight, t.waist * 0.94).bf };
}, 2);
// F: nothing changes for 12 weeks, one scan a week: how much does the result wander from week to week?
scenario('F  12 Wochen ohne Änderung, 1 Scan pro Woche', (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), obs = [], day = i => new Date(Date.UTC(2026, 8, 1 + i * 7)).toISOString().slice(0, 10), r = [];
  for (let i = 0; i <= 12; i++) { obs.push(ob(t, day(i), c(), 'userF')); r.push(res(p, t, obs).bf); }
  return { 'Sprung Woche 6→7': r[7] - r[6], 'Sprung Woche 11→12': r[12] - r[11], 'Spanne über Woche 4–12': Math.max(...r.slice(4)) - Math.min(...r.slice(4)) };
}, 2);
