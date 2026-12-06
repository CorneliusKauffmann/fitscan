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
// Since fitscan-v27 every scan stands on its own: BS.track only gets the takes of one session ("scan again") and a tape
// value of the same day. A "session" below is one such scan; two sessions never see each other.
const session = (p, t, c, n, mode = 'userF', sd = 0, tape = null) => {
  const obs = tape != null ? [ob(t, D(0), tape, 'tape')] : [];
  for (let i = 0; i < n; i++) obs.push({ ...ob(t, D(0), c(), mode), sd });
  return res(p, t, obs);
};
scenario('B  Neu (v27), ohne Maßband: zwei getrennte Scans am selben Tag (hingestellt, ganzer Körper)', (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), out = {};
  for (const n of [1, 2, 3]) {
    const a = session(p, t, c, n), b = session(p, t, c, n);
    Object.assign(out, { [`err Scan aus ${n} Aufnahme(n)`]: a.bf - t.bf, [`Unterschied zweier Scans aus je ${n} Aufnahme(n)`]: b.bf - a.bf, [`err Unterschied zweier Scans aus je ${n} Aufnahme(n) (SD)`]: b.bf - a.bf,
      [`cov ${n} Aufnahme(n)`]: +(Math.abs(a.bf - t.bf) < 1.96 * a.se) });
  }
  return out;
});
scenario('C  Neu (v27), mit einem Maßband-Wert am selben Tag (Fehler 1,5 %)', (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), tape = Math.log(t.waist) + 0.015 * gauss(), a = session(p, t, c, 1, 'userF', 0, tape), b = session(p, t, c, 1, 'userF', 0, tape);
  return { err: a.bf - t.bf, 'Unterschied zweier Scans': b.bf - a.bf, cov: +(Math.abs(a.bf - t.bf) < 1.96 * a.se) };
});
scenario('D  Neu (v27), Spiegel + Oberkörper (Alltagsfehler, dazu 8 % eigene Abweichung und 3 % je Aufnahme)', (p, t) => {
  const c0 = cam(t, p.sex, 'everyday', 'new', 0.08), c = () => c0() + 0.03 * gauss();
  const a = session(p, t, c, 1, 'mirrorU', 0.03), b = session(p, t, c, 1, 'mirrorU', 0.03), a3 = session(p, t, c, 3, 'mirrorU', 0.03);
  return { err1: a.bf - t.bf, err3: a3.bf - t.bf, 'Unterschied zweier Scans aus je 1 Aufnahme': b.bf - a.bf, cov1: +(Math.abs(a.bf - t.bf) < 1.96 * a.se), cov3: +(Math.abs(a3.bf - t.bf) < 1.96 * a3.se) };
});
// E: a real change – the waist shrinks by 6 % at the same weight. Two scans, one before and one after: how much shows?
for (const withTape of [false, true]) scenario('E  Taille wirklich −6 % bei gleichem Gewicht, ein Scan vorher und einer nachher' + (withTape ? ', jeweils mit Maßband am selben Tag' : ''), (p, t, kind) => {
  const c = cam(t, p.sex, kind, 'new'), t2 = { ...t, waist: t.waist * 0.94 }, c2 = () => c() + Math.log(0.94);
  const a = session(p, t, c, 1, 'userF', 0, withTape ? Math.log(t.waist) + 0.015 * gauss() : null), b = session(p, t2, c2, 1, 'userF', 0, withTape ? Math.log(t2.waist) + 0.015 * gauss() : null);
  const truth = BS.fromWaist(p, t.weight, t2.waist).bf - BS.fromWaist(p, t.weight, t.waist).bf;
  return { 'err wahre Änderung (Punkte)': truth, 'err gezeigte Änderung': b.bf - a.bf };
}, 2);
