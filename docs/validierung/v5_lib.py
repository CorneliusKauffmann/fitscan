"""Shared by v5_depth.py and v5_consts.py: the BodyM row profiles (v5_profiles.py), the waist band as the app measures it
(median width / depth over the band between ribs and pelvis) and a comparison of waist estimators against the 3D-scan waist."""
import json, os, sys, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FITSCAN_DATA') or os.path.join(HERE, 'data')
J = json.load(open(os.path.join(DATA, 'v5_prof.json'))); FR = np.array(J['FR']); items = [r for r in J['items'] if not r.get('fail')]
for r in items:
    for k in ('W', 'Dp', 'DpL', 'WL'): r[k] = np.array([np.nan if v is None else v for v in r[k]], float)
def ell(w, d):
    a, b = w / 2, d / 2; h = ((a - b) / (a + b)) ** 2
    return np.pi * (a + b) * (1 + 3 * h / (10 + np.sqrt(4 - 3 * h)))
def band(prof, f0, f1):
    m = (FR >= f0 - 1e-9) & (FR <= f1 + 1e-9); v = prof[m]; v = v[~np.isnan(v)]
    return np.median(v) if len(v) >= max(3, m.sum() // 2) else np.nan
def cur(r):   # the app today: bands by shoulder->hip fraction
    t = r['hip'] - r['sh']
    w = band(r['W'], r['sh'] + 0.45 * t, r['sh'] + 0.85 * t); d = band(r['Dp'], r['sh'] + 0.45 * t, r['sh'] + 0.95 * t)
    return w, d
def fixed(f0, f1, g0=None, g1=None, side='Dp'):
    def f(r): return band(r['W'], f0, f1), band(r[side], g0 if g0 is not None else f0, g1 if g1 is not None else f1)
    return f
def evaluate(name, fn, verbose=True):
    rows = []
    for r in items:
        w, d = fn(r)
        if np.isnan(w) or np.isnan(d): continue
        rows.append((r, w * r['height'], d * r['height']))
    out = {}
    for st, lab in (('testA', 'gut'), ('testB', 'Alltag')):
        for sex in 'mf':
            sel = [(r, w, d) for r, w, d in rows if r['set'] == st and r['sex'] == sex]
            if not sel: continue
            c = np.array([ell(w, d) for r, w, d in sel]); tw = np.array([r['tWaist'] for r, w, d in sel])
            k = np.median(tw / c); err = np.log(c * k / tw)
            by = collections.defaultdict(list)
            for (r, w, d), cc in zip(sel, c): by[r['sid']].append((cc, w, d))
            dif = np.array([abs(np.log(v[0][0] / v[1][0])) for v in by.values() if len(v) == 2])
            dw = np.array([abs(np.log(v[0][1] / v[1][1])) for v in by.values() if len(v) == 2]); dd = np.array([abs(np.log(v[0][2] / v[1][2])) for v in by.values() if len(v) == 2])
            out[(lab, sex)] = (len(sel), k, np.std(err) * 100, np.median(np.abs(err)) * 100, len(dif), np.median(dif) * 100, np.percentile(dif, 90) * 100, np.median(dw) * 100, np.percentile(dw, 90) * 100, np.median(dd) * 100, np.percentile(dd, 90) * 100)
            if verbose: print('  %-26s %-6s %s n=%3d k=%.3f  Fehler SD %4.1f %%  |med| %4.1f %%  | Paare %2d: Umfang med %4.1f  90%% %4.1f | Breite med %4.1f 90%% %4.1f | Tiefe med %4.1f 90%% %4.1f' % ((name, lab, sex) + out[(lab, sex)]))
    return out
