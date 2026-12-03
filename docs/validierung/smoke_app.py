"""End-to-end smoke test of the camera body-fat path in Edge with the real app:
1. a BodyM silhouette as byte masks, several frames per view → BS.measure gives the same as one float frame
2. BS.estimate → bsResult renders, Save stores bf/bfci/bfv/bfcam
3. a history of camera scans → progress card shows the change with its range, the chart draws the trend line
Screenshots (shot_*.png) go next to this script."""
import functools, http.server, threading, sys, os, json
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'data', 'bodym', 'clean')
BM = json.load(open(os.path.join(HERE, 'res_bodym.json')))
it = next(x for x in BM if x['sex'] == 'm' and x.get('full', {}).get('waist') and x['set'] == 'testA')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = r"""
async (it) => {
  await BS.load();
  const img = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const render = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); const d = x.createImageData(c.width, c.height), a = px(im);
    for (let i = 0; i < a.length; i += 4) { const on = a[i] > 127; d.data[i] = d.data[i + 1] = d.data[i + 2] = on ? 128 : 240; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; };
  const [Fi, Si] = await Promise.all([img('/__m/' + it.pid + '_f.png'), img('/__m/' + it.pid + '_s.png')]);
  const masks = im => { const a = px(im), f = new Float32Array(im.width * im.height), u = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) { f[i] = a[i * 4] > 127 ? 1 : 0; u[i] = f[i] * 255; } return { f, u, w: im.width, h: im.height }; };
  const MF = masks(Fi), MS = masks(Si), det = BS.detect(render(Fi), false);
  const ext = M => { let t = -1, b = -1; for (let y = 0; y < M.h && t < 0; y++) for (let x = 0; x < M.w; x++) if (M.f[y * M.w + x]) { t = y; break; } for (let y = M.h - 1; y >= 0 && b < 0; y--) for (let x = 0; x < M.w; x++) if (M.f[y * M.w + x]) { b = y; break; } return [t, b]; };
  const [tf, bf] = ext(MF), [ts, bs] = ext(MS);
  const rowC = (M, y) => { y = Math.max(0, Math.min(M.h - 1, Math.round(y))); let best = null, s = -1; for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.f[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } } return best ? (best[0] + best[1]) / 2 : M.w / 2; };
  const sideLm = det.lm.map(q => { const y = (ts + (q.y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h; return { x: rowC(MS, y * MS.h) / MS.w, y, v: 1 }; });
  const flt = { front: { lm: det.lm, mask: MF.f, w: MF.w, h: MF.h }, side: { lm: sideLm, mask: MS.f, w: MS.w, h: MS.h } };
  const u8 = M => ({ mask: M.u, w: M.w, h: M.h, th: 127, mx: 255 });
  const burst = { front: [{ lm: det.lm, ...u8(MF) }, { lm: det.lm, ...u8(MF) }, { lm: det.lm, ...u8(MF) }], side: [{ lm: sideLm, ...u8(MS) }, { lm: sideLm, ...u8(MS) }] };
  const p = { sex: 'm', height: it.height, age: 35 };
  const m1 = BS.measure(flt, p), m2 = BS.measure(burst, p);
  const out = { single: [m1.waistW, m1.waistD, m1.hipW], burst: [m2.waistW, m2.waistD, m2.hipW], frames: m2.frames, issues: m2.issues };
  // the app: profile, weight, a history of camera scans of the current model over 8 weeks
  const d0 = today();
  S.profile = { ...(S.profile || {}), name: 'Test', sex: 'm', height: it.height, age: 35, born: '1990-01-01', weight: it.weight, goal: 'lose' };
  S.weights[addDays(d0, -1)] = it.weight;
  [[-56, 24.1], [-49, 23.6], [-42, 23.9], [-28, 23.0], [-21, 22.4], [-7, 22.1]].forEach(([k, v]) => S.measures[addDays(d0, k)] = { bf: v, bfm: 'cam', bfci: [v - 7.8, v + 7.8], bfv: 3 });
  S.measures[addDays(d0, -70)] = { bf: 26.0, bfm: 'cam', bfci: [20, 32] };   // an old v15 scan: must be ignored by the trend
  save();
  const e = BS.estimate(m2, S.profile, currentWeight());
  out.estimate = e && { bf: e.bf, lo: e.lo, hi: e.hi, se: e.se, waist: e.circ.waist };
  const front = m2.dims.front[0];
  bsResult(e, bsSilhouette(front.frames[0].f, front, m2), 4, false);
  await new Promise(r => setTimeout(r, 700));
  out.sheet = document.querySelector('.sheet')?.innerText.slice(0, 600);
  return out;
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context(viewport={'width': 420, 'height': 900}, device_scale_factor=2)
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(800)
    out = p.evaluate(JS, it)
    print(json.dumps({k: v for k, v in out.items() if k != 'sheet'}, indent=1)); print('--- sheet ---\n' + (out['sheet'] or ''))
    p.evaluate("document.getElementById('onb')?.remove()"); p.screenshot(path=os.path.join(HERE, 'shot_result.png'))
    p.evaluate("document.querySelector('details.explain')?.setAttribute('open', '')"); p.wait_for_timeout(200)
    p.screenshot(path=os.path.join(HERE, 'shot_result_explain.png'), full_page=True)
    p.evaluate("document.getElementById('onb')?.remove()"); p.click('#bsSave'); p.wait_for_timeout(900)
    saved = p.evaluate("S.measures[today()]"); print('saved', saved)
    print('card:', p.evaluate("document.querySelector('#bfCard')?.innerText"))
    p.screenshot(path=os.path.join(HERE, 'shot_progress.png'))
    p.evaluate("document.querySelector('[data-cm=bf]').click()"); p.wait_for_timeout(600)
    p.evaluate("document.querySelector('.chart-card').scrollIntoView()"); p.wait_for_timeout(400)
    print('chart datasets:', p.evaluate("chartObj.data.datasets.map(d => d.label)"), '| info:', p.evaluate("document.querySelector('#cInfo').textContent"))
    p.screenshot(path=os.path.join(HERE, 'shot_chart.png'))
    print('errors:', errs or 'none')
    b.close()
srv.shutdown()
