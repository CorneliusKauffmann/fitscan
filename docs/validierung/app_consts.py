"""Constants for the app (method 'ellD': ellipse of the median front width t 0.45–0.85 and median side depth t 0.45–0.95):
factor per sex, body-fat MAE end to end (NHANES 2017–18 with BodyM errors), scan-to-scan spread per scan (paired BodyM),
and the error pools for the user's case. Writes pools_v4.json."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'compact.py'), encoding='utf-8').read().split("summary('A jetzt")[0])
NH = json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))); C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(r, W):
    h, w = r['height'], r['weight']; x = [1, r['age'], math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]
    return float(np.clip(sum(a * b for a, b in zip(x, C3[r['sex']]['b'])), 3, 60))
KS = {sex: math.exp(np.median([math.log(x['tWaist'] / ell(x['F']['wMed'], x['F']['dMed'])) for x in rows if x['sex'] == sex])) for sex in 'mf'}
print('Faktoren', {k: round(v, 4) for k, v in KS.items()})
meth = {'A': lambda x: x['A'], 'v4': lambda x: ell(x['F']['wMed'], x['F']['dMed']) * KS[x['sex']]}
pools = {}
for name, fn in meth.items():
    for s, cond in (('testA', 'gut'), ('testB', 'Alltag')):
        for sex in 'mf': pools[f'{name}|{cond}|{sex}'] = [math.log(fn(x) / x['tWaist']) for x in rows if x['set'] == s and x['sex'] == sex]
json.dump(pools, open(os.path.join(HERE, 'pools_v4.json'), 'w'))
te = [r for r in NH if r['cycle'] == '2017']; rng = np.random.default_rng(3)
for sex in 'mf':
    T_ = [r for r in te if r['sex'] == sex]; y = np.array([r['bf'] for r in T_])
    for cond in ('gut', 'Alltag'):
        line = f'{sex} {cond:6}'
        for name in meth:
            e = rng.choice(pools[f'{name}|{cond}|{sex}'], len(T_)); b = np.array([v3(r, r['waist'] * math.exp(q)) for r, q in zip(T_, e)])
            line += f'  {name}: MAE {np.mean(np.abs(b - y)):.2f} bias {np.mean(b - y):+.2f}'
        print(line)
# paired repeat: per person the two photo pairs, body fat with that person's own h/w and age 35
print('\nWiederholung (gleiche Person, zweites Fotopaar), Körperfett-Punkte:')
rep = {}
for name, fn in meth.items():
    for sex in 'mf':
        for s in ('testA', 'testB'):
            by = {}
            for x in rows:
                if x['set'] == s and x['sex'] == sex:
                    r = {'sex': sex, 'age': 35, 'height': x['height'], 'weight': x['weight']}; by.setdefault(x['sid'], []).append(v3(r, fn(x)))
            d = np.array([a[0] - a[1] for a in by.values() if len(a) >= 2])
            if len(d) < 5: continue
            sd1 = 1.4826 * np.median(np.abs(d - np.median(d))) / math.sqrt(2)
            rep[name, sex, s] = sd1
            print(f'   {name} {sex} {"gut" if s == "testA" else "Alltag"}: n={len(d):3}  |Δ| Median {np.median(np.abs(d)):.1f}  90 % {np.percentile(np.abs(d), 90):.1f}  max {np.abs(d).max():.1f}  → SD je Scan (robust) {sd1:.2f}')
