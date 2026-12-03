"""Stage 1 + 3 with the app's own functions (body.js / bodyscan.js) in Edge.
Stage 1: Navy, RFM and BMI formula on exact tape measurements → res_formulas.json
Stage 3: the whole app estimate (BS.estimate incl. its Monte-Carlo 95 % range) when the circumferences carry camera
errors drawn from the BodyM results (residual bootstrap: controlled = test set A, everyday = test set B), plus 'exact'.
Synthetic widths/depths are built so that the app's ellipse model gives back exactly the simulated circumference."""
import functools, http.server, threading, sys, os, json, random
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); HERE = os.path.dirname(os.path.abspath(__file__))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fis = json.load(open(os.path.join(HERE, 'ref_fisher.json'))); nh = json.load(open(os.path.join(HERE, 'ref_nhanes.json')))
bm = json.load(open(os.path.join(HERE, 'res_bodym.json')))

# relative camera errors per sex and condition: (waist, hip) pairs from the same photo keep their correlation
pool = {}
for cond, sets in (('controlled', {'testA'}), ('everyday', {'testB'})):
    for sex in 'mf':
        pool[cond, sex] = [(x['fullNarrow']['waist'] / x['tWaist'] - 1, x['full']['hip'] / x['tHip'] - 1) for x in bm
                           if x['set'] in sets and x['sex'] == sex and x.get('fullNarrow', {}).get('waist') and x.get('full', {}).get('hip')]
        print(cond, sex, len(pool[cond, sex]))
random.seed(7); REPS = 6
sim = []
for i, r in enumerate(fis):
    for cond in ('exact', 'controlled', 'everyday'):
        for k in range(1 if cond == 'exact' else REPS):
            if cond == 'exact': ew = eh = en = 0.0
            else:
                ew, eh = random.choice(pool[cond, r['sex']])
                en = random.choice(pool[cond, r['sex']])[0]   # neck: not in BodyM – assumed to be as accurate as the waist (independent draw)
            sim.append({'i': i, 'cond': cond, 'sex': r['sex'], 'age': r['age'], 'height': r['height'], 'weight': r['weight'],
                        'neck': r['neck'] * (1 + en), 'waist': r['waist'] * (1 + ew), 'hip': r['hip'] * (1 + eh)})
print(len(sim), 'simulated scans')

JS_F = r"""
(rows) => rows.map(r => { const p = { sex: r.sex, height: r.height, age: r.age };
  return { navy: r.neck ? bfNavy(p, { neck: r.neck, waist: r.waist, hip: r.hip }) : null, rfm: bfRFM(p, r.waist), bmi: bfBMI(p, r.weight) }; })"""
JS_S = r"""
(rows) => {
  // depth/width ratios as measured on BodyM (median), K as in the app → widths that reproduce the circumference
  const R = { m: { waist: 0.771, hip: 0.611, neck: 1.164 }, f: { waist: 0.804, hip: 0.61, neck: 1.129 } }, K = { waist: 1.065, hip: 1.065, neck: 1 };
  const dims = (C, r, k) => { const w = C / (BS.ellipse(1, r) * k); return [w, w * r]; };
  return rows.map(s => { const R0 = R[s.sex], p = { sex: s.sex, height: s.height, age: s.age };
    const [nW, nD] = dims(s.neck, R0.neck, K.neck), [wW, wD] = dims(s.waist, R0.waist, K.waist), [hW, hD] = dims(s.hip, R0.hip, K.hip);
    const m = { neckW: nW, neckD: nD, waistW: wW, waistD: wD, hipW: hW, hipD: hD, consistency: 0 };
    const e = BS.estimate(m, p, s.weight);
    return e ? { bf: e.bf, lo: e.lo, hi: e.hi, se: e.se, parts: Object.fromEntries(e.parts.map(x => [x.k, x.v])) } : null; });
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(600)
    p.evaluate('BS.load()')
    f_fis = p.evaluate(JS_F, fis); f_nh = p.evaluate(JS_F, nh)
    out_sim = []
    for i in range(0, len(sim), 1000): out_sim += p.evaluate(JS_S, sim[i:i + 1000])
    b.close()
json.dump({'fisher': [{**r, **f} for r, f in zip(fis, f_fis)], 'nhanes': [{**r, **f} for r, f in zip(nh, f_nh)],
           'sim': [{**s, **(o or {})} for s, o in zip(sim, out_sim)]}, open(os.path.join(HERE, 'res_formulas.json'), 'w'))
print('saved')
srv.shutdown()
