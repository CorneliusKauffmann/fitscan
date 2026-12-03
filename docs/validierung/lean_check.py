"""Can a nonlinear term remove the lean-person bias of the NW model (trained with half camera noise)?"""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'analysis3.py'), encoding='utf-8').read()
exec(src[:src.index('# ---------- model ----------')].replace("BM15 = json.load(open(os.path.join(HERE, 'res_bodym_v15.json')))", "BM15 = []").replace("P15 = pools(BM15, 'full')", ""))
bmi = lambda r: r['weight'] / (r['height'] / 100) ** 2
FORMS = {
    'NW':            lambda r, W: [1.0, r['age'], math.log(r['height']), math.log(r['weight']), math.log(W), r['height'] / W, bmi(r)],
    'NW + 100/BMI':  lambda r, W: [1.0, r['age'], math.log(r['height']), math.log(r['weight']), math.log(W), r['height'] / W, bmi(r), 100 / bmi(r)],
    'NW + BMI²':     lambda r, W: [1.0, r['age'], math.log(r['height']), math.log(r['weight']), math.log(W), r['height'] / W, bmi(r), bmi(r) ** 2 / 100],
    'NW + 1/BMI + (h/W)²': lambda r, W: [1.0, r['age'], math.log(r['height']), math.log(r['weight']), math.log(W), r['height'] / W, bmi(r), 100 / bmi(r), (r['height'] / W) ** 2],
}
for sex in 'mf':
    tr = [r for r in NH if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in NH if r['sex'] == sex and r['cycle'] == '2017']
    print(f'\n=== {sex}')
    for name, f in FORMS.items():
        rng = random.Random(11); X, y = [], []
        for r in tr:
            for _ in range(4):
                W, _, _ = noisy(r, rng, P3, 'mixed', 0.5); X.append(f(r, W)); y.append(r['bf'])
        b = np.linalg.lstsq(np.array(X), np.array(y), rcond=None)[0]
        p = lambda r, W: float(np.clip(np.dot(b, f(r, W)), 3, 60))
        out = []
        for cond in ['exact', 'controlled', 'everyday']:
            rng = random.Random(2); e = []
            for r in te:
                for _ in range(1 if cond == 'exact' else 3):
                    W, _, _ = noisy(r, rng, P3, cond); e.append(p(r, W) - r['bf'])
            out.append(f'{cond[:4]} mae {np.mean(np.abs(e)):.2f}')
        g = lambda f2: np.mean([p(r, r['waist']) - r['bf'] for r in te if f2(r)])
        print(f'{name:22}', ' | '.join(out), f"| BMI<22 {g(lambda r: bmi(r) < 22):+.2f} slim {g(lambda r: r['waist'] / r['height'] < 0.47):+.2f} BMI≥30 {g(lambda r: bmi(r) >= 30):+.2f} 18–25 {g(lambda r: r['age'] <= 25):+.2f}",
              f"| +5% W {np.mean([p(r, r['waist'] * 1.05) - p(r, r['waist']) for r in te]):+.2f}")
