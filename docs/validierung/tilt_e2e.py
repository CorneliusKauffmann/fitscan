"""End-to-end check of the tilt correction with the app's own code (BS.rectify + BS.measure) in Edge.
BodyM front outlines are placed as an upright body (true height) on a plane in front of a virtual pinhole camera
(portrait 720×960, focal 0.75 × 960 px). The camera is tilted down by 0–25°; MediaPipe finds the pose on the grey
outline seen by the tilted camera. Waist width from the band, upper-body mode (scale head → hip) and full-body mode.
Compared: the untilted camera, the tilted camera without correction, and with correction (sensor angle exact, or the
focal length assumed 20 % too short / too long)."""
import functools, http.server, threading, sys, os, json, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan'); HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'data', 'bodym', 'clean')
P = [x for x in json.load(open(os.path.join(HERE, 'profiles.json')))['items'] if not x.get('fail') and x['rep'] == 0 and x['set'] == 'testA']
random.Random(3).shuffle(P); P = P[:40]
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = r"""
async ({ items, setups }) => {
  await BS.load();
  const img = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  const W = 720, H = 960, F = 0.75 * H;
  const out = [];
  for (const it of items) {
    const im = await img('/__m/' + it.pid + '_f.png'), c0 = document.createElement('canvas'); c0.width = im.width; c0.height = im.height;
    const x0 = c0.getContext('2d'); x0.drawImage(im, 0, 0); const a = x0.getImageData(0, 0, im.width, im.height).data, sw = im.width, sh = im.height;
    const on = (x, y) => x >= 0 && y >= 0 && x < sw && y < sh && a[(y * sw + x) * 4] > 127;
    let ts = -1, bs = -1, xa = 1e9, xb = -1;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (on(x, y)) { if (ts < 0) ts = y; bs = y; if (x < xa) xa = x; if (x > xb) xb = x; }
    const cxs = (xa + xb) / 2, Hm = it.height / 100, k = Hm / (bs - ts);
    const r = { pid: it.pid };
    for (const st of setups) {
      // camera at height hc, body plane at distance D, pitch th (down +)
      const th = st.pitch * Math.PI / 180, Yc = [0, -Math.cos(th), -Math.sin(th)], Zc = [0, -Math.sin(th), Math.cos(th)];
      const mask = new Uint8Array(W * H), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'), d = cx.createImageData(W, H);
      for (let V = 0; V < H; V++) for (let U = 0; U < W; U++) {
        const rx = (U - W / 2) / F, ry = (V - H / 2) / F, wx = rx, wy = Yc[1] * ry + Zc[1], wz = Yc[2] * ry + Zc[2];
        let v = 0; if (wz > 0) { const t = st.D / wz, X = wx * t, Y = st.hc + wy * t; v = on(Math.round(cxs + X / k), Math.round(ts + (Hm - Y) / k)) ? 255 : 0; }
        mask[V * W + U] = v; const g = v ? 128 : 240, i = (V * W + U) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = g; d.data[i + 3] = 255;
      }
      cx.putImageData(d, 0, 0);
      const det = BS.detect(cv, false); if (!det) { r[st.key] = null; continue; }
      const up = [0, -Math.cos(th), -Math.sin(th)];
      const res = {};
      for (const [name, fr] of [['raw', {}], ['rect', { up }], ['rectShort', { up, fk: 0.6 }], ['rectLong', { up, fk: 0.9 }]]) {
        if (name !== 'raw' && !st.pitch) continue;
        const f = { lm: det.lm, mask, w: W, h: H, th: 127, mx: 255, ...fr };
        const m = BS.measure({ front: [f], side: [f] }, { sex: it.sex, height: it.height, age: 35 }, st.upper);
        res[name] = m.waistW || null;
      }
      r[st.key] = res;
    }
    out.push(r);
  }
  return out;
}"""
SET = []
for pitch in (0, 10, 15, 20, 25):
    SET.append({'key': f'mirror{pitch}', 'pitch': pitch, 'hc': 1.75 * 0 + 0, 'D': 1.8, 'upper': True})
# camera height relative to the body: at the top of the head (person's height) for the mirror, 1.0 m for the full body
for s in SET: s['hc'] = None
FULL = [{'key': f'full{p}', 'pitch': p, 'D': 2.6, 'hc': 1.0, 'upper': False} for p in (0, 10, 20)]
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context()
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.on('pageerror', lambda e: print('pageerror', e)); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(500)
    res = []
    for it in P:
        setups = [{**s, 'hc': it['height'] / 100 - 0.08} for s in SET] + FULL   # mirror: phone at eye height
        res += p.evaluate(JS, {'items': [it], 'setups': setups})
    b.close()
srv.shutdown()
def summary(prefix, pitches):
    for pt in pitches:
        rows = [(r[f'{prefix}0'], r[f'{prefix}{pt}']) for r in res if r.get(f'{prefix}0') and r.get(f'{prefix}{pt}') and r[f'{prefix}0'].get('raw')]
        line = f'   {pt:2}°: n {len(rows):2}'
        for name in ('raw', 'rect', 'rectShort', 'rectLong'):
            e = [100 * (b[name] / a['raw'] - 1) for a, b in rows if b.get(name)]
            if e: line += f' | {name:9} {np.median(e):+5.1f} % (90 % within ±{np.percentile(np.abs(e), 90):.1f})'
        print(line)
print('Spiegel, Oberkörper (Handy auf Augenhöhe, 0,9 m vor dem Spiegel) – Taillenbreite gegenüber dem ungekippten Handy:'); summary('mirror', (10, 15, 20, 25))
print('Ganzer Körper (Handy auf 1 m Höhe, 2,6 m entfernt):'); summary('full', (10, 20))
print('raw = ohne Korrektur, rect = entzerrt, rectShort/Long = angenommene Brennweite 20 % zu kurz / 20 % zu lang')
