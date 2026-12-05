"""Cleans the BodyM silhouettes (largest region only) and extracts, with the app's own geometry (bodyscan.js in Edge),
row profiles by body-length fraction: front width and side depth every 0.5 % of the body length, plus where the
landmarks sit. Writes data/v5_prof.json for v5_depth.py and v5_consts.py. Needs v5_data.py first."""
import functools, http.server, threading, sys, os, json, csv, collections, glob
import numpy as np
from PIL import Image
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('FITSCAN_ROOT', 'C:/Projekte/Projekte/fitscan')
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FITSCAN_DATA') or os.path.join(HERE, 'data'); D = os.path.join(DATA, 'bodym'); SRC = os.path.join(D, 'img'); IMG = os.path.join(D, 'clean'); os.makedirs(IMG, exist_ok=True)

for f in sorted(glob.glob(os.path.join(SRC, '*.png'))):
    dst = os.path.join(IMG, os.path.basename(f))
    if os.path.exists(dst): continue
    a = np.asarray(Image.open(f).convert('L')) > 127
    small = a[::2, ::2]; H, W = small.shape; lab = np.zeros(small.shape, np.int32); n = 0; sizes = {}
    for y0, x0 in zip(*np.nonzero(small)):
        if lab[y0, x0]: continue
        n += 1; q = collections.deque([(y0, x0)]); lab[y0, x0] = n; c = 0
        while q:
            y, x = q.popleft(); c += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and small[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; q.append((yy, xx))
        sizes[n] = c
    if not sizes: continue
    big = max(sizes, key=sizes.get); keep = np.repeat(np.repeat(lab == big, 2, 0), 2, 1)[:a.shape[0], :a.shape[1]] & a
    Image.fromarray((keep * 255).astype(np.uint8)).save(dst)
print('clean', len(glob.glob(os.path.join(IMG, '*.png'))), flush=True)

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
                          'tWaist': float(m['waist']), 'tHip': float(m['hip'])})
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
  const runs = (f, y) => { const out = [], row = Math.round(y) * f.w; let s = -1; for (let x = 0; x < f.w; x++) { const on = f.mask[row + x] > 0.5; if (on && s < 0) s = x; else if (!on && s >= 0) { out.push([s, x - 1]); s = -1; } } if (s >= 0) out.push([s, f.w - 1]); return out; };
  const widthAt = (f, y, c0, c1) => { if (y < 0 || y >= f.h) return null; const rs = runs(f, y).filter(([l, r]) => r >= c0 && l <= c1 && r - l >= 2); if (!rs.length) return null;
    const l = Math.min(...rs.map(r => r[0])), r = Math.max(...rs.map(r => r[1])); return (l <= 0 || r >= f.w - 1) ? null : r - l + 1; };
  const FR = Array.from({ length: 91 }, (_, i) => 0.2 + i * 0.005);
  const out = [];
  for (const it of items) {
    try {
      const [Fi, Si] = await Promise.all([img('/__m/' + it.pid + '_f.png'), img('/__m/' + it.pid + '_s.png')]);
      const det = BS.detect(render(Fi), false); if (!det) { out.push({ ...it, fail: 'pose' }); continue; }
      const MF = maskOf(Fi), MS = maskOf(Si), [tf, bf] = extent(MF), [ts, bs] = extent(MS);
      const front = { lm: det.lm, mask: MF.m, w: MF.w, h: MF.h };
      const mapY = y => (ts + (y * MF.h - tf) / (bf - tf) * (bs - ts)) / MS.h;
      const side = { lm: det.lm.map(q => { const y = mapY(q.y); return { x: rowCentre(MS, y * MS.h) / MS.w, y, v: 1 }; }), mask: MS.m, w: MS.w, h: MS.h };
      const gf = BS.geometry(front), gs = BS.geometry(side);
      if (gf.cut || gs.cut || gf.top < 0 || gs.top < 0) { out.push({ ...it, fail: 'cut' }); continue; }
      const fLen = gf.bottom - gf.top, sLen = gs.bottom - gs.top, fr = y => (y - gf.top) / fLen;
      const prof = (f, g, len) => FR.map(q => { const y = g.top + q * len; return widthAt(f, y, g.cx(y) - g.half, g.cx(y) + g.half); });
      // side: also the plain longest run in the row (no landmarks at all)
      const longest = (M, top, len) => FR.map(q => { const y = Math.round(top + q * len); let best = 0, s = -1; for (let x = 0; x <= M.w; x++) { const on = x < M.w && M.m[y * M.w + x]; if (on && s < 0) s = x; else if (!on && s >= 0) { best = Math.max(best, x - s); s = -1; } } return best; });
      const P = det.lm, yy = i => fr(P[i].y * MF.h), xx = i => P[i].x * MF.w / fLen;
      out.push({ ...it, chk: BS.check(det, 'front', MF.w / MF.h).code, free: BS.armsFree(front), fLen, sLen, imgH: MF.h, imgW: MF.w,
        sh: (yy(11) + yy(12)) / 2, hip: (yy(23) + yy(24)) / 2, knee: (yy(25) + yy(26)) / 2, heel: Math.max(yy(29), yy(30)), nose: yy(0), elbow: (yy(13) + yy(14)) / 2,
        shW: Math.abs(xx(11) - xx(12)), hipW: Math.abs(xx(23) - xx(24)), shTilt: yy(11) - yy(12), hipTilt: yy(23) - yy(24),
        W: prof(front, gf, fLen).map(w => w == null ? null : w / fLen), Dp: prof(side, gs, sLen).map(w => w == null ? null : w / sLen), DpL: longest(MS, gs.top, sLen).map(w => w / sLen), WL: longest(MF, gf.top, fLen).map(w => w / fLen) });
    } catch (e) { out.push({ ...it, fail: String(e).slice(0, 80) }); }
  }
  return out;
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); ctx = b.new_context(service_workers='block')
    ctx.route('**/__m/*', lambda r: r.fulfill(path=os.path.join(IMG, r.request.url.rsplit('/', 1)[1])))
    p = ctx.new_page(); p.on('pageerror', lambda e: print('pageerror', e)); p.goto(f'http://127.0.0.1:{srv.server_port}/'); p.wait_for_function('window.BS || typeof BS !== "undefined"', timeout=20000)
    res = []
    for i in range(0, len(items), 50):
        res += p.evaluate(JS, items[i:i + 50]); print('done', len(res), flush=True)
    b.close()
json.dump({'FR': [0.2 + i * 0.005 for i in range(91)], 'items': res}, open(os.path.join(DATA, 'v5_prof.json'), 'w'))
print('ok', sum(1 for r in res if not r.get('fail')), 'of', len(res), collections.Counter(r.get('fail') for r in res if r.get('fail')))
srv.shutdown()
