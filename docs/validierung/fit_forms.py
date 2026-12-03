"""Model forms with exact values. No-hip models: train 2011-16, test 2017. Hip models: 5-fold CV in 2017-18."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
R = [r for r in json.load(open(os.path.join(HERE, 'ref_nhanes2.json')))]
clamp = lambda x: np.clip(x, 3, 60)
def base(r):
    h, wt, W, a = r['height'], r['weight'], r['waist'], r['age']; bmi = wt / (h / 100) ** 2
    return [a, math.log(h), math.log(wt), math.log(W), h / W, bmi]
FORMS = {
    'B  base':            base,
    'B2 +age², bmi²':     lambda r: base(r) + [r['age'] ** 2 / 100, (r['weight'] / (r['height'] / 100) ** 2) ** 2 / 100],
    'B3 +(h/W)², age·W/h': lambda r: base(r) + [r['age'] ** 2 / 100, (r['weight'] / (r['height'] / 100) ** 2) ** 2 / 100, (r['height'] / r['waist']) ** 2, r['age'] * r['waist'] / r['height']],
    'B4 1/bmi, W/h':      lambda r: base(r) + [r['age'] ** 2 / 100, 100 / (r['weight'] / (r['height'] / 100) ** 2), r['waist'] / r['height']],
}
HIPF = {k + ' +hip': (lambda f: lambda r: f(r) + [math.log(r['hip']), r['hip'] / r['height']])(f) for k, f in FORMS.items()}
def X(rows, f): return np.array([[1.0] + f(r) for r in rows])
def fit(rows, f, lam=0.0):
    A = X(rows, f); y = np.array([r['bf'] for r in rows]); mu = A[:, 1:].mean(0); sd = A[:, 1:].std(0) + 1e-12
    Z = np.hstack([np.ones((len(A), 1)), (A[:, 1:] - mu) / sd]); I = np.eye(Z.shape[1]); I[0, 0] = 0
    b = np.linalg.solve(Z.T @ Z + lam * I, Z.T @ y); return (b, mu, sd)
def pred(rows, f, m):
    b, mu, sd = m; A = X(rows, f); Z = np.hstack([np.ones((len(A), 1)), (A[:, 1:] - mu) / sd]); return clamp(Z @ b)
def st(e): e = np.asarray(e); return f"sd {e.std():4.2f}  MAE {np.abs(e).mean():4.2f}  ±5: {np.mean(np.abs(e) <= 5) * 100:4.1f}%"
def cv(rows, f, seed=1):
    idx = np.random.default_rng(seed).permutation(len(rows)); e = []
    for k in range(5):
        ti = set(idx[k::5]); a = [rows[i] for i in range(len(rows)) if i not in ti]; t = [rows[i] for i in ti]
        e += list(pred(t, f, fit(a, f)) - np.array([r['bf'] for r in t]))
    return e
for sex in 'mf':
    tr = [r for r in R if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in R if r['sex'] == sex and r['cycle'] == '2017']; hp = [r for r in te if r['hip']]
    print(f'\n=== {sex}')
    for k, f in FORMS.items(): print(f'{k:24} test17 {st(pred(te, f, fit(tr, f)) - np.array([r["bf"] for r in te]))}   | CV17 {st(cv(hp, f))}')
    for k, f in HIPF.items(): print(f'{k:24} CV17   {st(cv(hp, f))}')
