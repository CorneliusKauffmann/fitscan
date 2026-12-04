"""Upper-body mode: does MediaPipe put the hip joints elsewhere when the legs are cut off?
BodyM front silhouettes (grey on light grey): detect on the full picture, then on copies cut off below the hips
(cut at hip + c × torso, c = 0.25 / 0.45 / 0.7: from 'just the shorts' to 'mid-thigh'). Ratio r = (hip − top) in the
cut picture / (hip − top) in the full picture. r < 1 → hips found higher → scale too large → waist too large (1/r)."""
import functools, http.server, threading, sys, os, json, csv, collections, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = 'C:/Projekte/Projekte/fitscan'; HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'data', 'bodym', 'clean')
P = [x for x in json.load(open(os.path.join(HERE, 'profiles.json')))['items'] if not x.get('fail') and x['rep'] == 0]
random.Random(1).shuffle(P); P = P[:240]
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = r"""
async (items) => {
  await BS.load();
  const img = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  const render = (im, cutY) => { const c = document.createElement('canvas'); c.width = im.width; c.height = cutY || im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 0; i < a.length; i += 4) { const on = a[i] > 127; a[i] = a[i + 1] = a[i + 2] = on ? 128 : 240; a[i + 3] = 255; } x.putImageData(d, 0, 0); return c; };
  const out = [];
  for (const it of items) {
    const im = await img('/__m/' + it.pid + '_f.png'), c = render(im), f = BS.detect(c, true); if (!f) continue;
    const g = BS.geometry(f, true), base = g.hip.y - g.top, r = { pid: it.pid, sex: it.sex };
    for (const k of [0.25, 0.45, 0.7]) {
      const cut = Math.round(g.hip.y + k * g.torso); if (cut >= im.height - 2) continue;
      const f2 = BS.detect(render(im, cut), true); if (!f2) { r['c' + k] = null; continue; }
      const g2 = BS.geometry(f2, true); r['c' + k] = (g2.hip.y - g2.top) / base; r['s' + k] = (g2.sh.y - g2.top) / (g.sh.y - g.top);
    }
    out.push(r);
  }
  return out;
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context()
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(500)
    res = []
    for i in range(0, len(P), 60): res += p.evaluate(JS, P[i:i + 60])
    b.close()
srv.shutdown()
for k in ('0.25', '0.45', '0.7'):
    a = np.array([r['c' + k] for r in res if r.get('c' + k)]); s = np.array([r['s' + k] for r in res if r.get('s' + k)])
    print(f'cut at hip + {k} torso: n {len(a)}  hip ratio median {np.median(a):.3f}  5–95 % {np.percentile(a, 5):.3f}–{np.percentile(a, 95):.3f}  | shoulder ratio {np.median(s):.3f}')
