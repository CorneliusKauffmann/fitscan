"""Full outline profiles of every BodyM photo pair, with the app's own geometry (bodyscan.js in Edge), for the
experiments in improve.py: front widths and side depths (px) at fractions t = 0.30 … 1.30 of the shoulder→hip
distance, the full-body scale (profile height / head-to-sole pixels), the head-to-hip scale (upper-body rule) and
where the feet are. Side landmarks are mapped from the front view as in run_bodym.py. Writes profiles.json."""
import functools, http.server, threading, sys, os, json, csv, collections
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan')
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
                          'tWaist': float(m['waist']), 'tHip': float(m['hip']), 'tChest': float(m.get('chest') or 0) or None})
print(len(items), 'photo pairs', flush=True)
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
  const rowCentre = (M, y) => { y = Math.max(0, Math.min(M.h - 1, Math.round(y))); let best = null, s = -1;
    for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.m[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } }
    return best ? (best[0] + best[1]) / 2 : M.w / 2; };
  // same as the app: runs touching the core interval, union; median of 5 rows
  const runs = (f, y) => { const out = [], row = Math.round(y) * f.w; let s = -1; for (let x = 0; x < f.w; x++) { const on = f.mask[row + x] > 0.5; if (on && s < 0) s = x; else if (!on && s >= 0) { out.push([s, x - 1]); s = -1; } } if (s >= 0) out.push([s, f.w - 1]); return out; };
  const widthAt = (f, y, c0, c1) => { if (y < 0 || y >= f.h) return null; const rs = runs(f, y).filter(([l, r]) => r >= c0 && l <= c1 && r - l >= 2); if (!rs.length) return null;
    const l = Math.min(...rs.map(r => r[0])), r = Math.max(...rs.map(r => r[1])); return (l <= 0 || r >= f.w - 1) ? null : r - l + 1; };
  const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const at = (f, g, t) => { const y = g.sh.y + t * g.torso, c = g.cx(y), ws = []; for (let dy = -2; dy <= 2; dy++) ws.push(widthAt(f, y + dy * Math.max(1, f.h / 600), c - g.half, c + g.half)); return med(ws); };
  const T = Array.from({ length: 41 }, (_, i) => 0.3 + i * 0.025);
  const out = [];
  for (const it of items) {
    try {
      const [Fi, Si] = await Promise.all([img('/__m/' + it.pid + '_f.png'), img('/__m/' + it.pid + '_s.png')]);
      const det = BS.detect(render(Fi), false); if (!det) { out.push({ ...it, fail: 'pose' }); continue; }
      const MF = maskOf(Fi), MS = maskOf(Si), [tf, bf] = extent(MF), [ts, bs] = extent(MS);
      const front = { lm: det.lm, mask: MF.m, w: MF.w, h: MF.h };
      const mapY = y => (ts + (y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h;
      const side = { lm: det.lm.map(q => { const y = mapY(q.y); return { x: rowCentre(MS, y * MS.h) / MS.w, y, v: 1 }; }), mask: MS.m, w: MS.w, h: MS.h };
      const gf = BS.geometry(front), gs = BS.geometry(side), gfu = BS.geometry(front, true);
      if (gf.cut || gs.cut || gf.top < 0 || gs.top < 0) { out.push({ ...it, fail: 'cut' }); continue; }
      const heel = Math.max(det.lm[29].y, det.lm[30].y) * MF.h, ankle = Math.max(det.lm[27].y, det.lm[28].y) * MF.h;
      out.push({ ...it, chk: BS.check(det, 'front', MF.w / MF.h).code, free: BS.armsFree(front),
        fLen: gf.bottom - gf.top, sLen: gs.bottom - gs.top, fHipLen: gfu.hip.y - gfu.top, torsoF: gf.torso, torsoS: gs.torso, heel, ankle, bottom: gf.bottom,
        W: T.map(t => at(front, gf, t)), Dp: T.map(t => at(side, gs, t)) });
    } catch (e) { out.push({ ...it, fail: String(e).slice(0, 80) }); }
  }
  return out;
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context()
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.on('pageerror', lambda e: print('pageerror', e)); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_timeout(500)
    res = []
    for i in range(0, len(items), 50):
        res += p.evaluate(JS, items[i:i + 50]); print('done', len(res), flush=True)
    b.close()
json.dump({'T': [0.3 + i * 0.025 for i in range(41)], 'items': res}, open(os.path.join(HERE, 'profiles.json'), 'w'))
print('ok', sum(1 for r in res if not r.get('fail')), 'of', len(res), collections.Counter(r.get('fail') for r in res if r.get('fail')))
srv.shutdown()
