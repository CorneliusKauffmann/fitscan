"""How much does each extra body measurement add against DXA, with exact (tape) values?
Train 2011-2016, test 2017-18. SAD (2011-16 only) and hip (2017-18 only) by 5-fold CV inside their cycles."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
R = [r for r in json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))) if r['arm']]
C = json.load(open(os.path.join(HERE, 'calib.json')))
clamp = lambda x: np.clip(x, 3, 60)

def v2(r):   # the shipped app without neck (RFM + BMI formula, DXA-calibrated)
    c = C[r['sex']]; h, W = r['height'], r['waist']
    rfm = clamp((76 if r['sex'] == 'f' else 64) - 20 * h / W); bmi = clamp(1.2 * r['weight'] / (h / 100) ** 2 + 0.23 * r['age'] - 10.8 * (r['sex'] == 'm') - 5.4)
    w = dict(c['w']['nonavy'])
    if w['bmi'] and r['weight'] / (h / 100) ** 2 >= 27 and W / h < 0.5: w['rfm'] += w['bmi']; w['bmi'] = 0
    return float(clamp((w['rfm'] * (rfm - c['bias']['rfm']) + w['bmi'] * (bmi - c['bias']['bmi'])) / (w['rfm'] + w['bmi'])))

FEATS = {
    'base (h,wt,age,W)':       lambda r: [r['age'], math.log(r['height']), math.log(r['weight']), math.log(r['waist'])],
    'base + h/W, BMI':         lambda r: [r['age'], math.log(r['height']), math.log(r['weight']), math.log(r['waist']), r['height'] / r['waist'], r['weight'] / (r['height'] / 100) ** 2],
    '+ arm':                   lambda r: [r['age'], math.log(r['height']), math.log(r['weight']), math.log(r['waist']), r['height'] / r['waist'], r['weight'] / (r['height'] / 100) ** 2, math.log(r['arm'])],
    '+ arm (log only)':        lambda r: [r['age'], math.log(r['height']), math.log(r['weight']), math.log(r['waist']), math.log(r['arm'])],
}
def X(rows, f): return np.array([[1.0] + f(r) for r in rows])
def fit(rows, f): return np.linalg.lstsq(X(rows, f), np.array([r['bf'] for r in rows]), rcond=None)[0]
def pred(rows, f, b): return clamp(X(rows, f) @ b)
def st(e): e = np.asarray(e); return f"bias {e.mean():+5.2f}  sd {e.std():4.2f}  MAE {np.abs(e).mean():4.2f}  ±5: {np.mean(np.abs(e) <= 5) * 100:4.1f}%"

for sex in 'mf':
    tr = [r for r in R if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in R if r['sex'] == sex and r['cycle'] == '2017']
    print(f'\n=== {sex}  train {len(tr)}  test {len(te)}')
    print(f"{'app v2 (RFM+BMI)':28}", st([v2(r) - r['bf'] for r in te]))
    for k, f in FEATS.items():
        b = fit(tr, f); print(f'{k:28}', st(pred(te, f, b) - np.array([r['bf'] for r in te])))
    # SAD: CV in 2011-16
    rows = [r for r in tr if r['sad']]; rng = np.random.default_rng(1); idx = rng.permutation(len(rows))
    for name, f in [('CV11-16 +arm', FEATS['+ arm']), ('CV11-16 +arm +SAD', lambda r: FEATS['+ arm'](r) + [math.log(r['sad'])]),
                    ('CV11-16 +arm +SAD/W', lambda r: FEATS['+ arm'](r) + [math.log(r['sad']), r['sad'] / r['waist']])]:
        e = []
        for k in range(5):
            ti = set(idx[k::5]); a = [rows[i] for i in range(len(rows)) if i not in ti]; t = [rows[i] for i in ti]
            e += list(pred(t, f, fit(a, f)) - np.array([r['bf'] for r in t]))
        print(f'{name:28}', st(e))
    rows = [r for r in te if r['hip']]; idx = rng.permutation(len(rows))
    for name, f in [('CV17 +arm', FEATS['+ arm']), ('CV17 +arm +hip', lambda r: FEATS['+ arm'](r) + [math.log(r['hip'])]), ('CV17 base+h/W,BMI', FEATS['base + h/W, BMI']), ('CV17 base +hip', lambda r: FEATS['base + h/W, BMI'](r) + [math.log(r['hip'])])]:
        e = []
        for k in range(5):
            ti = set(idx[k::5]); a = [rows[i] for i in range(len(rows)) if i not in ti]; t = [rows[i] for i in ti]
            e += list(pred(t, f, fit(a, f)) - np.array([r['bf'] for r in t]))
        print(f'{name:28}', st(e))
