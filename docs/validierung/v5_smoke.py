"""End-to-end check of model v5 (fitscan-v27: every scan on its own) in Edge with the real app and BodyM silhouettes:
1. history of v4 scans and of a v26 day -> after loading, every day recomputed from its own scans only
2. first scan: result does not depend on any other day; "scan again" with the other photo set combines within the scan;
   saving changes no other day
3. a new scan the same day replaces the saved one; tape value of the day anchors it, other days unchanged; reference
   match; discard
4. outline of the last scan saved and drawn over a (fake) camera picture
5. upper body in front of a mirror, a scan far off (three warnings), English texts complete
Screenshots go to data/ (or FITSCAN_SHOTS). Needs v5_data.py and v5_profiles.py first."""
import functools, http.server, threading, sys, os, json, collections
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan'); HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FITSCAN_DATA') or os.path.join(HERE, 'data'); IMG = os.path.join(DATA, 'bodym', 'clean'); SHOTS = os.environ.get('FITSCAN_SHOTS') or DATA
J = json.load(open(os.path.join(DATA, 'v5_prof.json')))['items']
by = collections.defaultdict(list)
for r in J:
    if not r.get('fail') and r['set'] == 'testB' and r['sex'] == 'm': by[r['sid']].append(r)
pair = next(v for v in by.values() if len(v) == 2 and 70 < v[0]['weight'] < 95)
its = [{k: r[k] for k in ('pid', 'height', 'weight', 'tWaist')} for r in pair]
print('person', its)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
PREP = r"""
async (its) => {
  await BS.load();
  const img = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const render = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); const d = x.createImageData(c.width, c.height), a = px(im);
    for (let i = 0; i < a.length; i += 4) { const on = a[i] > 127; d.data[i] = d.data[i + 1] = d.data[i + 2] = on ? 128 : 240; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; };
  const masks = im => { const a = px(im), u = new Uint8Array(im.width * im.height); for (let i = 0; i < u.length; i++) u[i] = a[i * 4] > 127 ? 255 : 0; return { u, w: im.width, h: im.height }; };
  const ext = M => { let t = -1, b = -1; for (let y = 0; y < M.h && t < 0; y++) for (let x = 0; x < M.w; x++) if (M.u[y * M.w + x]) { t = y; break; } for (let y = M.h - 1; y >= 0 && b < 0; y--) for (let x = 0; x < M.w; x++) if (M.u[y * M.w + x]) { b = y; break; } return [t, b]; };
  const rowC = (M, y) => { y = Math.max(0, Math.min(M.h - 1, Math.round(y))); let best = null, s = -1; for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.u[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } } return best ? (best[0] + best[1]) / 2 : M.w / 2; };
  window.VIEWS = [];
  for (const it of its) {
    const [Fi, Si] = await Promise.all([img('/__m/' + it.pid + '_f.png'), img('/__m/' + it.pid + '_s.png')]);
    const MF = masks(Fi), MS = masks(Si), det = BS.detect(render(Fi), false), [tf, bf] = ext(MF), [ts, bs] = ext(MS);
    const sideLm = det.lm.map(q => { const y = (ts + (q.y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h; return { x: rowC(MS, y * MS.h) / MS.w, y, v: 1 }; });
    const fr = (lm, M) => ({ lm, mask: M.u, w: M.w, h: M.h, th: 127, mx: 255 });
    VIEWS.push({ front: [fr(det.lm, MF), fr(det.lm, MF)], side: [fr(sideLm, MS)], back: [fr(det.lm, MF)], side2: [fr(sideLm, MS)] });
  }
  const m = BS.measure(VIEWS[0], S.profile), m2 = BS.measure(VIEWS[1], S.profile), it = its[0];
  window.SCAN = i => bsFinish({ views: VIEWS[i], upper: false, cam: 'user', voice: false });
  window.SHEET = () => ({ bf: document.querySelector('.sheet .metric-v span')?.dataset.count, sub: document.querySelector('.sheet .sub, .sheet-head .sub')?.textContent, text: document.querySelector('#sheet').innerText, warn: [...document.querySelectorAll('.bs-warn')].map(x => x.innerText) });
  window.DAYS = () => Object.fromEntries(Object.keys(S.measures).sort().map(d => [d, S.measures[d].bf]));
  return { cw1: BS.camWaist(m, S.profile, it.weight), cw2: BS.camWaist(m2, S.profile, it.weight), W: [m.waistW, m.waistD, m2.waistW, m2.waistD], prior: Math.exp(BS.waistPrior(S.profile, it.weight)) };
}"""
SETUP = r"""
(its) => {
  const it = its[0], d0 = today();
  S.profile = { ...(S.profile || {}), name: 'Test', sex: 'm', height: it.height, age: 35, born: '1990-01-01', weight: it.weight, goal: 'lose' };
  for (const k of Object.keys(S.measures)) delete S.measures[k];
  for (const k of Object.keys(S.weights)) delete S.weights[k];
  S.weights[addDays(d0, -40)] = it.weight; S.weights[addDays(d0, -1)] = it.weight; S.settings.bsSport = false; delete S.settings.bsRef; delete S.settings.bsGhost;
  // history as model v4 left it (one camera waist per day) and a day of fitscan-v26 (computed with all other days),
  // plus a tape value on another day: none of it may reach another day's result any more
  const w = it.tWaist;
  [[-20, 24.0, w * 1.10], [-10, 21.5, w * 1.02], [-5, 26.0, w * 1.16]].forEach(([k, v, raw]) => S.measures[addDays(d0, k)] = { bf: v, bfm: 'cam', bfci: [v - 7.8, v + 7.8], bfv: 4, bfcam: { waist: r1(raw), raw: r1(raw), wt: it.weight } });
  S.measures[addDays(d0, -3)] = { bf: 30.0, bfm: 'cam', bfci: [26, 34], bfv: 5, bfcam: { waist: r1(w), raw: r1(w * 1.05), wt: it.weight, obs: [[r1(w * 1.05), 'userF', 0], [r1(w * 0.97), 'userF', 0]], mode: 'userF' } };
  S.measures[addDays(d0, -15)] = { waist: r1(w * 0.85) };
  delete S.settings.bsSolo; save();
}"""
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, service_workers='block', permissions=['camera'])
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_function('window.FitScan'); p.evaluate("document.querySelector('#onb')?.remove()")
    p.evaluate(SETUP, its); p.reload(); p.wait_for_function('window.FitScan'); p.evaluate("document.querySelector('#onb')?.remove()")
    # the update step: every camera day recomputed once from its own scans
    mig = p.evaluate("({ solo: S.settings.bsSolo, days: Object.keys(S.measures).sort().filter(d => S.measures[d].bfm === 'cam').map(d => [d, S.measures[d].bf, S.measures[d].bfv, r1(bsDayEval(d).e.bf)]) })")
    print('--- nach dem Update:', json.dumps(mig))
    assert mig['solo'] == 1 and all(d[2] == 5 and d[1] == d[3] for d in mig['days']), mig
    assert next(d for d in mig['days'] if d[1] != 30.0), 'v26 day not recomputed'
    print('prep', json.dumps(p.evaluate(PREP, its), ensure_ascii=False)[:600])
    INDEP = """(() => { const keep = { ...S.measures }, a = bsEval().e.bf; for (const k of Object.keys(S.measures)) if (k !== bsPend.d) delete S.measures[k];
      const b = bsEval().e.bf; Object.assign(S.measures, keep); return [a, b]; })()"""
    def sheet(label, shot=None):
        p.wait_for_timeout(900); s = p.evaluate('SHEET()')
        print(f'--- {label}: bf {s["bf"]} | warn {len(s["warn"])}'); print('   ', s['text'][:260].replace('\n', ' | '))
        for w in s['warn']: print('    WARN', w[:160])
        if shot: p.screenshot(path=os.path.join(SHOTS, shot))
        return s
    p.evaluate('SCAN(0)'); s1 = sheet('Scan 1 (mit v4-Verlauf)', 'v5-result1.png')
    p.evaluate("document.querySelectorAll('#sheet details').forEach(d => d.open = true)"); p.wait_for_timeout(200)
    p.evaluate("document.querySelector('#sheet .sheet, #sheet').scrollTo?.(0, 99999)"); p.screenshot(path=os.path.join(SHOTS, 'v5-result1-details.png'), full_page=False)
    print('    pend', p.evaluate('bsPend.scans.length'), 'obs', p.evaluate('bsObs(bsPend.d, bsPend.scans).map(o => o.mode + ":" + Math.exp(o.ln).toFixed(1))'))
    ind = p.evaluate(INDEP); print('    mit / ohne andere Tage:', ind); assert ind[0] == ind[1], ind
    before = p.evaluate('DAYS()')
    # "Nochmal aufnehmen" opens the start sheet and keeps the scan; the camera itself is replaced by the second photo set
    p.evaluate("document.querySelector('#bsAgain').click()"); p.wait_for_timeout(700)
    print('    after again: pend', p.evaluate('bsPend && bsPend.scans.length'), '| start sheet:', p.evaluate("document.querySelector('#sheet').innerText.slice(0, 60)").replace('\n', ' | '))
    p.screenshot(path=os.path.join(SHOTS, 'v5-start.png'))
    p.evaluate('closeSheet()'); p.wait_for_timeout(300); p.evaluate('SCAN(1)'); s2 = sheet('Scan 2 (anderes Fotopaar)', 'v5-result2.png'); assert 'Aus 2 Aufnahmen' in s2['text']
    ind = p.evaluate(INDEP); print('    mit / ohne andere Tage:', ind); assert ind[0] == ind[1], ind
    # discard the second, take it again
    p.evaluate("document.querySelector('#bsDrop').click()"); s2b = sheet('nach Verwerfen von Scan 2'); assert s2b['bf'] == s1['bf'], (s2b['bf'], s1['bf'])
    p.evaluate('SCAN(1)'); sheet('Scan 2 erneut')
    # save: both takes stored, no other day touched
    p.evaluate("document.querySelector('#bsSave').click()"); p.wait_for_timeout(900)
    st = p.evaluate("({ days: Object.keys(S.measures).sort().map(d => [d, S.measures[d].bf, S.measures[d].bfv, S.measures[d].bfcam && S.measures[d].bfcam.waist, S.measures[d].bfcam && JSON.stringify(S.measures[d].bfcam.obs)]), ghost: Object.keys(S.settings.bsGhost || {}), ghostViews: Object.keys((S.settings.bsGhost || {}).userF || {}), tab: ui.tab, toast: document.querySelector('.toast')?.innerText })")
    print('--- gespeichert:', json.dumps(st, ensure_ascii=False)); p.screenshot(path=os.path.join(SHOTS, 'v5-progress.png'))
    assert all(d[2] == 5 for d in st['days'] if d[2]), 'not all days v5'
    after = p.evaluate('DAYS()'); assert all(after[k] == v for k, v in before.items() if k != p.evaluate('today()')), (before, after)
    assert len(json.loads(st['days'][-1][4])) == 2, st['days'][-1]
    # a new scan today replaces the saved one; then a tape value for today
    p.evaluate('SCAN(0)'); s3 = sheet('neuer Scan am selben Tag'); assert 'Ersetzt beim Speichern' in s3['text'] and abs(float(s3['bf']) - float(s1['bf'])) < 0.05, (s3['bf'], s1['bf'])
    before = p.evaluate('DAYS()')
    tape = round(its[0]['tWaist'], 1)
    p.evaluate("(w) => { document.querySelector('#bsTapeW').value = String(w).replace('.', ','); document.querySelector('#bsTapeGo').click(); }", tape); s4 = sheet(f'nach Maßband {tape} cm', 'v5-tape.png')
    print('    waist saved', p.evaluate('S.measures[today()].waist'), '| days', p.evaluate("Object.keys(S.measures).sort().map(d => S.measures[d].bf)"))
    after = p.evaluate('DAYS()'); assert all(after[k] == v for k, v in before.items() if k != p.evaluate('today()')), (before, after)
    p.evaluate("document.querySelectorAll('#sheet details').forEach(d => d.open = true)"); p.wait_for_timeout(200); p.screenshot(path=os.path.join(SHOTS, 'v5-tape-details.png'))
    # reference match
    p.evaluate("() => { document.querySelector('#bsRefV').value = '20'; document.querySelector('#bsRefGo').click(); }"); s5 = sheet('nach Abgleich mit 20 %'); print('    ref', p.evaluate('JSON.stringify(S.settings.bsRef)'))
    assert abs(float(s5['bf']) - 20) < 0.15, s5['bf']
    p.evaluate("document.querySelector('#bsRefDel').click()"); s6 = sheet('Abgleich entfernt'); assert s6['bf'] == s4['bf'], (s6['bf'], s4['bf'])
    p.evaluate("document.querySelector('#bsSave').click()"); p.wait_for_timeout(700)
    end = p.evaluate("Object.keys(S.measures).sort().map(d => [d.slice(5), S.measures[d].bf, S.measures[d].bfci, ((S.measures[d].bfcam || {}).obs || []).length])")
    print('--- Ende:', json.dumps(end)); assert end[-1][3] == 1, end[-1]
    p.evaluate("go('diary')"); p.wait_for_timeout(500); print('    diary row:', p.evaluate("document.querySelector('#dBf').innerText").replace('\n', ' | '))
    # tape sheet and measures sheet still work
    p.evaluate("bodyFatSheet(today(), 'tape')"); p.wait_for_timeout(500); print('    tape sheet:', p.evaluate("document.querySelector('#bfOut').innerText").replace('\n', ' | ')[:200]); p.evaluate('closeSheet()'); p.wait_for_timeout(300)
    # camera with the outline of the last scan (fake camera picture)
    p.evaluate("bsStart('user', false)"); p.wait_for_timeout(5000)
    print('--- Kamera:', p.evaluate("({ step: document.querySelector('#bsStep')?.textContent, title: document.querySelector('#bsTitle')?.textContent, ghost: !!bsSession?.ghost?.front, cv: !!bsSession?.ghost?.front?.cv })")); p.screenshot(path=os.path.join(SHOTS, 'v5-camera.png'))
    p.evaluate('bsStop()')
    # mirror + upper body: other way of scanning, wider spread; then a scan far off and a side photo much too deep
    p.evaluate("window.SCANM = i => bsFinish({ views: { front: VIEWS[i].front, side: VIEWS[i].side, side2: VIEWS[i].side2 }, upper: true, cam: 'mirror', voice: false }); bsPend = null; SCANM(0)")
    sm = sheet('Spiegel + Oberkörper', 'v5-mirror.png'); print('    mode', p.evaluate('bsPend.scans[0].mode'), 'sd', p.evaluate('bsPend.scans[0].sd'), 'bias', p.evaluate('JSON.stringify(bsEval().tr.bias)'))
    p.evaluate("bsPend.scans.push({ ...bsPend.scans[0], raw: 118, over: 1.31, consistency: 0.11 }); bsResult()"); so = sheet('Ausreißer 118 cm', 'v5-outlier.png'); assert len(so['warn']) == 3, so['warn']
    p.evaluate("closeSheet(); bsPend = null"); p.wait_for_timeout(300)
    p.evaluate("bfCamera()"); p.wait_for_timeout(600); print('    start hint:', p.evaluate("document.querySelector('#bsSame').textContent")[:120]); p.evaluate("closeSheet()"); p.wait_for_timeout(300)
    # English
    p.evaluate("S.settings.lang = 'en'; applyLang('en'); I18N_MISSING.clear(); SCAN(1)"); p.wait_for_timeout(900)
    p.evaluate("document.querySelectorAll('#sheet details').forEach(d => d.open = true)"); print('--- EN missing:', p.evaluate('[...I18N_MISSING]'))
    b.close()
print('errors:', errs)
srv.shutdown()
