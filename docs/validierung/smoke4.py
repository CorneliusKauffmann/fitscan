"""Smoke test of the new camera body-fat path (model v4) in Edge with the real app:
1. BodyM silhouette → BS.measure (band) → estimate; a front mask with the feet cut off must be dropped (feetHidden)
2. result sheet with a history of v4 scans: band + waist tag, jump warning, mean of recent scans, no errors
3. tape check: calibration factor saved, earlier scans recomputed, result from tape; next estimate uses the factor
4. sport switch lowers the estimate by the offset; tape sheet shows the DEXA-model line; tilt gate logic
Screenshots go to the scratch folder."""
import functools, http.server, threading, sys, os, json
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan'); HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'data', 'bodym', 'clean')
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
  const masks = im => { const a = px(im), u = new Uint8Array(im.width * im.height); for (let i = 0; i < u.length; i++) u[i] = a[i * 4] > 127 ? 255 : 0; return { u, w: im.width, h: im.height }; };
  const MF = masks(Fi), MS = masks(Si), det = BS.detect(render(Fi), false);
  const ext = M => { let t = -1, b = -1; for (let y = 0; y < M.h && t < 0; y++) for (let x = 0; x < M.w; x++) if (M.u[y * M.w + x]) { t = y; break; } for (let y = M.h - 1; y >= 0 && b < 0; y--) for (let x = 0; x < M.w; x++) if (M.u[y * M.w + x]) { b = y; break; } return [t, b]; };
  const [tf, bf] = ext(MF), [ts, bs] = ext(MS);
  const rowC = (M, y) => { y = Math.max(0, Math.min(M.h - 1, Math.round(y))); let best = null, s = -1; for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.u[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } } return best ? (best[0] + best[1]) / 2 : M.w / 2; };
  const sideLm = det.lm.map(q => { const y = (ts + (q.y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h; return { x: rowC(MS, y * MS.h) / MS.w, y, v: 1 }; });
  const fr = (lm, M) => ({ lm, mask: M.u, w: M.w, h: M.h, th: 127, mx: 255 });
  const views = { front: [fr(det.lm, MF), fr(det.lm, MF)], side: [fr(sideLm, MS)], side2: [fr(sideLm, MS)] };
  const out = {};
  // feet cut: everything below 4 % above the lowest heel point removed in the front mask
  const heel = Math.max(det.lm[29].y, det.lm[30].y) * MF.h, cutY = Math.round(heel - 0.04 * (bf - tf)), cut = new Uint8Array(MF.u); cut.fill(0, cutY * MF.w);
  out.feetHidden = { ok: BS.feetHidden(fr(det.lm, MF)), cut: BS.feetHidden({ lm: det.lm, mask: cut, w: MF.w, h: MF.h, th: 127, mx: 255 }) };
  const mCut = BS.measure({ front: [{ lm: det.lm, mask: cut, w: MF.w, h: MF.h, th: 127, mx: 255 }], side: [fr(sideLm, MS)] }, { sex: 'm', height: it.height, age: 35 });
  out.cutMeasure = { error: mCut.error, dropped: mCut.dropped, issues: mCut.issues };
  // the app
  const d0 = today();
  S.profile = { ...(S.profile || {}), name: 'Test', sex: 'm', height: it.height, age: 35, born: '1990-01-01', weight: it.weight, goal: 'lose' };
  S.weights[addDays(d0, -1)] = it.weight; S.settings.bsSport = false; delete S.settings.bsCal;
  const m = BS.measure(views, S.profile);
  const e = BS.estimate(m, S.profile, currentWeight()), es = BS.estimate(m, S.profile, currentWeight(), { sport: true });
  out.estimate = { bf: e.bf, lo: e.lo, hi: e.hi, waist: e.circ.waist, raw: e.circ.raw, v: e.v, consistency: m.consistency, true: it.tWaist };
  out.sport = { off: +(e.bf - es.bf).toFixed(2) };
  // history: older v3 scans (ignored by the trend now) and v4 scans, the last one with a much smaller waist (jump warning)
  const w0 = e.circ.raw;
  [[-30, 22.0, 3, null], [-20, 21.0, 4, w0 * 1.0], [-10, 20.5, 4, w0 * 0.99], [-5, 16.0, 4, w0 * 0.85]].forEach(([k, v, ver, raw]) =>
    S.measures[addDays(d0, k)] = { bf: v, bfm: 'cam', bfci: [v - 7.8, v + 7.8], bfv: ver, ...(raw ? { bfcam: { waist: +raw.toFixed(1), raw: +raw.toFixed(1), wt: it.weight } } : {}) });
  save();
  const front = m.dims.front[0];
  bsResult(e, bsSilhouette(front.frames[0].f, front, m), 4, false, m.consistency);
  await new Promise(r => setTimeout(r, 700));
  out.sheet = document.querySelector('.sheet')?.innerText.slice(0, 900);
  out.band = !!document.querySelector('.bs-band'); out.tags = document.querySelectorAll('.bs-tag').length; out.warn = document.querySelectorAll('.bs-warn').length;
  return out;
}"""
TAPE = r"""
async (tape) => {
  const before = Object.fromEntries(Object.entries(S.measures).filter(([d, m]) => m.bfv === 4).map(([d, m]) => [d, m.bf]));
  document.querySelector('#bsTapeBox').open = true; document.querySelector('#bsTapeW').value = String(tape); document.querySelector('#bsTapeGo').click();
  await new Promise(r => setTimeout(r, 700));
  const after = Object.fromEntries(Object.entries(S.measures).filter(([d, m]) => m.bfv === 4).map(([d, m]) => [d, m.bf]));
  return { cal: S.settings.bsCal, before, after, sheet: document.querySelector('.sheet')?.innerText.slice(0, 500) };
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context(viewport={'width': 420, 'height': 900}, device_scale_factor=2)
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(800)
    out = p.evaluate(JS, it)
    print(json.dumps({k: v for k, v in out.items() if k != 'sheet'}, indent=1)); print('--- sheet ---\n' + (out['sheet'] or ''))
    p.evaluate("document.getElementById('onb')?.remove()"); p.screenshot(path=os.path.join(HERE, 'shot4_result.png'), full_page=True)
    tape = round(out['estimate']['raw'] * 1.05, 1)
    t = p.evaluate(TAPE, tape); print('\n--- tape', tape, '---'); print(json.dumps({k: v for k, v in t.items() if k != 'sheet'}, indent=1)); print(t['sheet'])
    p.screenshot(path=os.path.join(HERE, 'shot4_tape.png'), full_page=True)
    # the next scan uses the factor
    nxt = p.evaluate("""() => { const c = bsCal(); return c && c.f; }"""); print('bsCal().f =', nxt)
    p.click('#bsSave'); p.wait_for_timeout(800); print('saved today:', p.evaluate("S.measures[today()]"))
    print('trend:', p.evaluate("(c => c && { delta: +c.delta.toFixed(2), ci: +c.ci.toFixed(2), n: c.n })(bfCamChange())"))
    # tilt gate
    print('tilt:', p.evaluate("""() => { const n = performance.now(), f = (beta, mirror, gamma = 0) => bsTilted({ mirror, tilt: { beta, gamma, t: n } });
      return { mirror90: f(90, true), mirror84: f(84, true), mirror82: f(82, true), stand78: f(78, false), stand72: f(72, false), sideways: f(60, true, 80), none: bsTilted({ mirror: true }) }; }"""))
    # tape sheet: DEXA-model line
    p.evaluate("closeSheet && closeSheet()"); p.wait_for_timeout(300)
    p.evaluate("bodyFatSheet(today(), 'tape')"); p.wait_for_timeout(500)
    p.fill('#bfWaist', '84'); p.fill('#bfNeck', '39'); p.wait_for_timeout(300)
    print('tape sheet:', p.evaluate("document.querySelector('#bfOut').innerText"))
    print('errors:', errs or 'none')
    b.close()
srv.shutdown()
