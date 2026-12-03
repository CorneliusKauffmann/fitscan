"""Which amount of camera noise should the model be trained with? Trade-off: accuracy under each photo condition
vs. waist sensitivity (how many points body fat changes per 5 % waist: too little = the trend is damped).
Also: lean subgroup bias. Train 2011-16 (NW model), test 2017."""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'analysis3.py'), encoding='utf-8').read().split('# ---------- v2, the shipped')[0].split('# ---------- camera errors')[0])
NH = json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))); BM = json.load(open(os.path.join(HERE, 'res_bodym.json')))
src = open(os.path.join(HERE, 'analysis3.py'), encoding='utf-8').read()
exec(src[src.index('# ---------- camera errors'):src.index('# ---------- v2, the shipped')].replace("BM15 = ", "_x = ").replace("P15 = pools(BM15, 'full')", ""))
def train_s(rows, rng, scale, reps=4, hip=False):
    X, y = [], []
    for r in rows:
        for _ in range(reps if scale else 1):
            ew, eh = rng.choice(P3['mixed', r['sex']]) if scale else (0, 0)
            W = r['waist'] * (1 + ew * scale); H = r['hip'] * (1 + eh * scale) if hip else None
            X.append(feats(r, W, H)); y.append(r['bf'])
    return np.linalg.lstsq(np.array(X), np.array(y), rcond=None)[0]
for sex in 'mf':
    tr = [r for r in NH if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in NH if r['sex'] == sex and r['cycle'] == '2017']
    print(f'\n=== {sex}')
    for scale in [0, 0.35, 0.5, 0.7, 1.0]:
        b = train_s(tr, random.Random(1), scale); out = []
        for cond in ['exact', 'controlled', 'everyday']:
            rng = random.Random(2); e = []
            for r in te:
                for _ in range(1 if cond == 'exact' else 3):
                    W = r['waist'] * (1 + (rng.choice(P3[cond, sex])[0] if cond != 'exact' else 0)); e.append(v3(r, b, W) - r['bf'])
            e = np.array(e); out.append(f'{cond[:4]} sd {e.std():.2f} mae {np.abs(e).mean():.2f}')
        sens = np.mean([v3(r, b, r['waist'] * 1.05) - v3(r, b, r['waist']) for r in te])
        slim = [v3(r, b, r['waist']) - r['bf'] for r in te if r['waist'] / r['height'] < 0.47]
        print(f'noise×{scale:4}', ' | '.join(out), f'| +5% waist → {sens:+.2f} pts | slim bias {np.mean(slim):+.2f}')
    # reference: cross-sectional sensitivity of RFM (v2 men nonavy uses 84 %)
    print('RFM +5% waist →', np.mean([20 * r['height'] / r['waist'] * (1 - 1 / 1.05) for r in te]))
