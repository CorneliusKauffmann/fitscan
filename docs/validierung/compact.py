"""Compact waist estimators (few robust features instead of 60 profile values), CV by person, plus the paired repeat gap.
Features from the front widths W(t) and side depths D(t) (cm, t = fraction shoulder→hip):
  wMin  narrowest front width t 0.5–0.8 (the app's waist height t*)    dAt  side depth at t*
  wMean mean front width t 0.5–0.8                                       dMean mean side depth t 0.5–0.8
  dMax  largest side depth t 0.5–0.9 (belly)                             dMed median side depth t 0.45–0.95"""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'improve.py'), encoding='utf-8').read().split("print(len(rows), 'pairs with a waist')")[0]
ns = {'__file__': os.path.join(HERE, 'improve.py')}; exec(compile(src, 'improve', 'exec'), ns)
rows, ell, K, T = ns['rows'], ns['ell'], ns['K'], ns['T']
def rng_(a, b): return (T >= a - 1e-9) & (T <= b + 1e-9)
def F(x):
    W, D = x['W'], x['D']; s = rng_(0.5, 0.8); i = np.nanargmin(np.where(s, W, np.nan))
    return dict(wMin=W[i], dAt=D[i], wMean=np.nanmean(W[s]), dMean=np.nanmean(D[s]), dMax=np.nanmax(D[rng_(0.5, 0.9)]), dMed=np.nanmedian(D[rng_(0.45, 0.95)]),
                wMed=np.nanmedian(W[rng_(0.45, 0.85)]))
for x in rows: x['F'] = F(x)
rows = [x for x in rows if all(np.isfinite(v) for v in x['F'].values())]
sids = sorted({x['sid'] for x in rows}); random.Random(1).shuffle(sids); fold = {s: i % 5 for i, s in enumerate(sids)}
def design(x, spec):
    f = x['F']; out = [1.0]
    for s in spec:
        if s == 'ell':  out.append(math.log(ell(f['wMin'], f['dAt'])))
        elif s == 'ellM': out.append(math.log(ell(f['wMean'], f['dMean'])))
        elif s == 'ellX': out.append(math.log(ell(f['wMin'], f['dMax'])))
        elif s == 'ellD': out.append(math.log(ell(f['wMed'], f['dMed'])))
        elif s == 'h': out.append(math.log(x['height']))
        elif s == 'sex': out.append(1.0 if x['sex'] == 'm' else 0.0)
        else: out.append(math.log(f[s]))
    return np.array(out)
def cv(spec, lam=1.0):
    out = [None] * len(rows); X = np.array([design(x, spec) for x in rows]); y = np.array([math.log(x['tWaist']) for x in rows])
    for k in range(5):
        tr = np.array([fold[x['sid']] != k for x in rows]); R = lam * np.eye(X.shape[1]); R[0, 0] = 0
        b = np.linalg.solve(X[tr].T @ X[tr] + R, X[tr].T @ y[tr])
        for i in np.where(~tr)[0]: out[i] = math.exp(X[i] @ b)
    full = np.linalg.solve(X.T @ X + lam * np.eye(X.shape[1]) * np.r_[0, np.ones(X.shape[1] - 1)], X.T @ y)
    return out, full
def summary(name, vals, full=None, spec=None):
    line = f'{name:40}'
    for s in ('testA', 'testB'):
        e = np.array([math.log(v / x['tWaist']) for v, x in zip(vals, rows) if x['set'] == s])
        line += f' | {"gut" if s == "testA" else "Alltag"}: mittel {100 * e.mean():+4.1f} Streu {100 * e.std():3.1f}'
        by = {}
        for v, x in zip(vals, rows):
            if x['set'] == s: by.setdefault(x['sid'], []).append(math.log(v / x['tWaist']))
        d = np.array([abs(a[0] - a[1]) for a in by.values() if len(a) >= 2]); line += f' Wdh90 {100 * np.percentile(d, 90):4.1f}'
    if full is not None:
        # sensitivity: all widths/depths +5 %
        sens = sum(b for b, s in zip(full[1:], spec) if s not in ('h', 'sex')); line += f' | Empf. {sens:.2f}'
    print(line)
summary('A jetzt: Ellipse schmalste Stelle ×1,065', [x['A'] for x in rows])
for spec in (['ell'], ['ellM'], ['ellX'], ['ellD'], ['ell', 'ellD'], ['wMin', 'dAt', 'dMax', 'dMed'], ['wMin', 'wMed', 'dAt', 'dMax', 'dMed', 'dMean'],
             ['ellD', 'h'], ['ellD', 'h', 'sex'], ['wMed', 'dMed'], ['wMed', 'dMed', 'sex']):
    v, b = cv(spec); summary('+'.join(spec), v, b, spec)
v, b = cv(['ellD'], 0.0); print('ellD Koeffizienten (kalibriert):', np.round(b, 4))
v, b = cv(['wMed', 'dMed', 'sex'], 0.0); print('wMed+dMed+sex Koeffizienten:', np.round(b, 4))
