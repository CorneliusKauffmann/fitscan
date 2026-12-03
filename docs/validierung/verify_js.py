"""The app's new BS.estimate (in Edge) must give the same numbers as the Python v2 used in the evaluation.
Also: how much wider is the range in upper-body mode (Monte Carlo of the ±3 % scale)?"""
import functools, http.server, threading, sys, os, json, math, importlib.util
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'res_formulas.json'))); C = json.load(open(os.path.join(HERE, 'calib.json')))
clamp = lambda x: min(60.0, max(3.0, x))
def navy(sex, h, neck, waist, hip):
    if sex == 'f': return clamp(495 / (1.29579 - 0.35004 * math.log10(waist + hip - neck) + 0.221 * math.log10(h)) - 450)
    return clamp(495 / (1.0324 - 0.19077 * math.log10(waist - neck) + 0.15456 * math.log10(h)) - 450) if waist > neck else None
def v2(r):
    c = C[r['sex']]; s, h = r['sex'], r['height']
    m = {'navy': navy(s, h, r['neck'], r['waist'], r['hip']) if r.get('neck') else None, 'rfm': clamp((76 if s == 'f' else 64) - 20 * h / r['waist']),
         'bmi': clamp(1.2 * r['weight'] / (h / 100) ** 2 + 0.23 * r['age'] - 10.8 * (s == 'm') - 5.4)}
    w = dict(c['w']['full' if m['navy'] is not None else 'nonavy'])
    if w['bmi'] and r['weight'] / (h / 100) ** 2 >= 27 and r['waist'] / h < 0.5: w['rfm'] += w['bmi']; w['bmi'] = 0
    return clamp(sum(w[k] * (m[k] - c['bias'][k]) for k in w) / sum(w.values())), c['sd']['full' if m['navy'] is not None else 'nonavy']
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
rows = R['fisher'] + [r for r in R['nhanes'] if r['cycle'] == '2017']
JS = r"""
(args) => { const [rows, upper] = args;
  const Rr = { m: { waist: 0.771, hip: 0.611, neck: 1.164 }, f: { waist: 0.804, hip: 0.61, neck: 1.129 } }, K = { waist: 1.065, hip: 1.065, neck: 1 };
  const dims = (C, r, k) => { if (!C) return [null, null]; const w = C / (BS.ellipse(1, r) * k); return [w, w * r]; };
  return rows.map(s => { const R0 = Rr[s.sex], p = { sex: s.sex, height: s.height, age: s.age };
    const [nW, nD] = dims(s.neck, R0.neck, K.neck), [wW, wD] = dims(s.waist, R0.waist, K.waist), [hW, hD] = dims(s.hip, R0.hip, K.hip);
    const e = BS.estimate({ neckW: nW, neckD: nD, waistW: wW, waistD: wD, hipW: hW, hipD: hD, consistency: 0, upper }, p, s.weight);
    return e ? [e.bf, e.se] : null; }); }"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.on('pageerror', lambda e: print('pageerror', e))
    p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(600)
    js = p.evaluate(JS, [rows, False]); up = p.evaluate(JS, [rows, True]); b.close()
srv.shutdown()
d = [abs(j[0] - v2(r)[0]) for r, j in zip(rows, js)]; ds = [abs(j[1] - v2(r)[1]) for r, j in zip(rows, js)]
print(f'{len(rows)} people: max |bf JS − Python| = {max(d):.2e}, max |se diff| = {max(ds):.2e}')
assert max(d) < 1e-6 and max(ds) < 1e-6
out = {}
for sex in 'mf':
    for path in ['full', 'nonavy']:
        sel = [(j, u) for r, j, u in zip(rows, js, up) if r['sex'] == sex and (r.get('neck') is not None) == (path == 'full')]
        out[f'{sex}_{path}'] = {'se': sum(j[1] for j, _ in sel) / len(sel), 'se_upper': sum(u[1] for _, u in sel) / len(sel)}
        print(sex, path, f"95 % range ±{1.96 * out[f'{sex}_{path}']['se']:.1f} → upper-body mode ±{1.96 * out[f'{sex}_{path}']['se_upper']:.1f}")
json.dump(out, open(os.path.join(HERE, 'upper_se.json'), 'w'))
