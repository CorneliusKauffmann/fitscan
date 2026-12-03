"""The app's BS.estimate (in Edge) must give the same body fat and spread as the Python model of analysis3.py
(calib3.json), for every NHANES 2017-18 person. Widths/depths are built so that the app's ellipse gives back the waist."""
import functools, http.server, threading, sys, os, json, math
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); HERE = os.path.dirname(os.path.abspath(__file__))
C = json.load(open(os.path.join(HERE, 'calib3.json'))); NH = [r for r in json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))) if r['cycle'] == '2017']
def py(r):
    h, wt, W = r['height'], r['weight'], r['waist']; x = [1, r['age'], math.log(h), math.log(wt), math.log(W), h / W, wt / (h / 100) ** 2]
    return min(60, max(3, sum(a * b for a, b in zip(x, C[r['sex']]['b'])))), C[r['sex']]['sd']
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = r"""
(rows) => rows.map(s => { const ratio = s.sex === 'f' ? 0.804 : 0.771, w = s.waist / (BS.ellipse(1, ratio) * 1.065);
  const e = BS.estimate({ neckW: 12, neckD: 13, waistW: w, waistD: w * ratio, hipW: null, hipD: null, consistency: 0 }, { sex: s.sex, height: s.height, age: s.age }, s.weight);
  return e ? [e.bf, e.se] : null; })"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.on('pageerror', lambda e: print('pageerror', e))
    p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(600); js = p.evaluate(JS, NH); b.close()
srv.shutdown()
d = [abs(j[0] - py(r)[0]) for r, j in zip(NH, js)]; ds = [abs(j[1] - py(r)[1]) for r, j in zip(NH, js)]
print(f'{len(NH)} people: max |bf app − Python| = {max(d):.2e}, max |se diff| = {max(ds):.2e}')
assert max(d) < 1e-6 and max(ds) < 1e-9
