"""Side-view scale: own length (app) vs front length vs a guarded common scale.
All views are taken from the same spot with the person turning in place, so the body length in pixels should agree.
ratio = side length / front length (px). Waist band ellipse (factor per sex fitted per variant), error and paired gap."""
import json, os, sys, math, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(HERE, 'profiles.json'))); T = np.array(P['T']); it = [x for x in P['items'] if not x.get('fail')]
def ell(a, b): a, b = a / 2, b / 2; h = ((a - b) / (a + b)) ** 2; return math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
s1 = (T >= 0.45 - 1e-9) & (T <= 0.85 + 1e-9); s2 = (T >= 0.45 - 1e-9) & (T <= 0.95 + 1e-9)
med = lambda a: np.nanmedian(np.array([np.nan if v is None else v for v in a], float))
rat = np.array([x['sLen'] / x['fLen'] for x in it])
print(f'Seitenlänge / Frontlänge: Median {np.median(rat):.3f}, 5–95 % {np.percentile(rat, 5):.3f}–{np.percentile(rat, 95):.3f}, 1–99 % {np.percentile(rat, 1):.3f}–{np.percentile(rat, 99):.3f}')
for s in ('testA', 'testB'): r = np.array([x['sLen'] / x['fLen'] for x in it if x['set'] == s]); print(f'   {s}: Anteil |ratio−1| > 5 %: {100 * np.mean(np.abs(r / np.median(rat) - 1) > 0.05):.0f} %, > 10 %: {100 * np.mean(np.abs(r / np.median(rat) - 1) > 0.10):.0f} %')
def variant(x, how):
    cmF = x['height'] / x['fLen']; cmS = x['height'] / x['sLen']
    if how == 'own': cs = cmS
    elif how == 'front': cs = cmF
    else:   # guarded: own scale unless it differs from the front by more than tol, then the front's
        tol = float(how); cs = cmS if abs(cmS / cmF - 1) <= tol else cmF
    w, d = med(x['W']), med(np.array(x['Dp'], dtype=object)[s2])
    w = np.nanmedian(np.array([np.nan if v is None else v for v in np.array(x['W'], dtype=object)[s1]], float))
    return ell(w * cmF, d * cs) if np.isfinite(w) and np.isfinite(d) else None
for how in ('own', 'front', '0.15', '0.10', '0.06'):
    vals = [(variant(x, how), x) for x in it]; vals = [(v, x) for v, x in vals if v]
    k = {sex: math.exp(np.median([math.log(x['tWaist'] / v) for v, x in vals if x['sex'] == sex])) for sex in 'mf'}
    line = f'{how:6} k m {k["m"]:.3f} f {k["f"]:.3f}'
    for s in ('testA', 'testB'):
        e = np.array([math.log(v * k[x['sex']] / x['tWaist']) for v, x in vals if x['set'] == s])
        by = collections.defaultdict(dict)
        for v, x in vals:
            if x['set'] == s: by[x['sid']][x['rep']] = math.log(v * k[x['sex']] / x['tWaist'])
        dd = np.array([abs(a[0] - a[1]) for a in by.values() if 0 in a and 1 in a])
        line += f' | {"gut" if s == "testA" else "Alltag"}: Streu {100 * e.std():.1f} % |Fehler|>15 %: {100 * np.mean(np.abs(e) > 0.15):.1f} %  Wdh90 {100 * np.percentile(dd, 90):.1f} %'
    print(line)
