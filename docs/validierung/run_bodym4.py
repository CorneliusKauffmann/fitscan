"""Stage 2 – camera geometry on BodyM silhouettes, with the app's own code (bodyscan.js) in Edge.
Front: MediaPipe finds the pose on the silhouette (drawn grey on light grey). Side silhouettes are not recognised by
MediaPipe (no face/limb texture), so their landmark heights are mapped from the front view (same body proportions)
and centred on the silhouette row. The masks themselves replace MediaPipe's segmentation (isolates the geometry).
Output: res_bodym.json – per photo pair: true waist/hip (3D scan), measured circumferences (full / upper-body mode,
waist at navel height = app's men's rule, and narrowest = women's rule), widths, depths."""
import functools, http.server, threading, sys, os, json, csv, collections
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan')   # the app's folder
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data', 'bodym'); IMG = os.path.join(D, 'clean')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

items = []
for s in ['testA', 'testB']:
    hwg = {r['subject_id']: r for r in csv.DictReader(open(os.path.join(D, f'{s}_hwg_metadata.csv')))}
    mes = {r['subject_id']: r for r in csv.DictReader(open(os.path.join(D, f'{s}_measurements.csv')))}
    per = collections.defaultdict(list)
    for r in csv.DictReader(open(os.path.join(D, f'{s}_subject_to_photo_map.csv'))): per[r['subject_id']].append(r['photo_id'])
    for sid, ps in per.items():
        if sid not in hwg or sid not in mes: continue
        h, m = hwg[sid], mes[sid]
        for k, pid in enumerate(ps[:2]):
            items.append({'set': s, 'sid': sid, 'rep': k, 'pid': pid, 'sex': 'f' if h['gender'] == 'female' else 'm', 'height': float(h['height_cm']), 'weight': float(h['weight_kg']),
                          'tWaist': float(m['waist']), 'tHip': float(m['hip']), 'tHeight': float(m['height'])})
print(len(items), 'photo pairs,', len({i['sid'] for i in items}), 'subjects')

JS = r"""
async (items) => {
  await BS.load();
  const img = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  const maskOf = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const a = x.getImageData(0, 0, c.width, c.height).data, m = new Float32Array(c.width * c.height); for (let i = 0; i < m.length; i++) m[i] = a[i * 4] > 127 ? 1 : 0; return { m, w: c.width, h: c.height }; };
  const render = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 0; i < a.length; i += 4) { const on = a[i] > 127; a[i] = a[i + 1] = a[i + 2] = on ? 128 : 240; a[i + 3] = 255; } x.putImageData(d, 0, 0); return c; };
  const extent = M => { let t = -1, b = -1; for (let y = 0; y < M.h && t < 0; y++) for (let x = 0; x < M.w; x++) if (M.m[y * M.w + x]) { t = y; break; }
    for (let y = M.h - 1; y >= 0 && b < 0; y--) for (let x = 0; x < M.w; x++) if (M.m[y * M.w + x]) { b = y; break; } return [t, b]; };
  // centre of the longest run in a row (the torso in a side view)
  const rowCentre = (M, y) => { y = Math.max(0, Math.min(M.h - 1, Math.round(y))); let best = null, s = -1;
    for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.m[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } }
    return best ? (best[0] + best[1]) / 2 : M.w / 2; };
  const out = [];
  for (const it of items) {
    try {
      const [Fi, Si] = await Promise.all([img('/__m/' + it.pid + '_f.png'), img('/__m/' + it.pid + '_s.png')]);
      const det = BS.detect(render(Fi), false); if (!det) { out.push({ ...it, fail: 'pose' }); continue; }
      const MF = maskOf(Fi), MS = maskOf(Si), [tf, bf] = extent(MF), [ts, bs] = extent(MS);
      const front = { lm: det.lm, mask: MF.m, w: MF.w, h: MF.h };
      const mapY = y => (ts + (y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h;
      const side = { lm: det.lm.map(q => { const y = mapY(q.y); return { x: rowCentre(MS, y * MS.h) / MS.w, y, v: 1 }; }), mask: MS.m, w: MS.w, h: MS.h };
      const r = { ...it, chk: BS.check(det, 'front', MF.w / MF.h).code, chkUp: BS.check(det, 'front', MF.w / MF.h, { upper: true }).code };
      for (const [key, sex, upper] of [['full', it.sex, false], ['upper', it.sex, true]]) {
        const p = { sex, height: it.height, age: 35 }, m = BS.measure({ front, side }, p, upper);
        if (m.error || !m.waistW || !m.waistD) { r[key] = { fail: m.error || m.issues.join(',') }; continue; }
        const e = BS.estimate(m, { ...p, sex: it.sex }, it.weight);
        r[key] = { waist: e?.circ.waist, hip: e?.circ.hip, neck: e?.circ.neck, waistW: m.waistW, waistD: m.waistD, hipW: m.hipW, hipD: m.hipD, neckW: m.neckW, neckD: m.neckD, issues: m.issues,
          raw: e?.circ.raw, consistency: m.consistency, dropped: m.dropped || 0, rescaled: m.rescaled || 0, bf: e?.bf, lo: e?.lo, hi: e?.hi };
      }
      // height check: silhouette height in px × scale from the head-to-hip rule vs. the profile height
      out.push(r);
    } catch (e) { out.push({ ...it, fail: String(e).slice(0, 80) }); }
  }
  return out;
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context()
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.on('pageerror', lambda e: print('pageerror', e)); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(500)
    res = []
    for i in range(0, len(items), 100):
        res += p.evaluate(JS, items[i:i + 100]); print('done', len(res), flush=True)
    b.close()
json.dump(res, open(os.path.join(HERE, 'res_bodym_v4.json'), 'w'))
ok = [r for r in res if not r.get('fail') and r.get('full', {}).get('waist')]
print('measured', len(ok), 'of', len(res), '| failures:', collections.Counter(r.get('fail') or r.get('full', {}).get('fail') for r in res if r not in ok))
srv.shutdown()
