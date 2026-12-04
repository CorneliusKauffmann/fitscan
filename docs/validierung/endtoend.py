"""End to end: camera waist error (BodyM, per method) → body fat on unseen NHANES people (2017–18, DEXA).
Questions:
 1) How much does the learned waist estimator C help vs the app's method A (MAE, and the gap between two scans)?
 2) How much of a person's camera error is systematic (same person, second photo pair)? → value of a tape calibration
 3) Sensitivity: does C still follow a real waist change (all widths/depths +5 %)?
 4) Plausibility gate vs. the person's previous scan: how often does it fire on honest repeat scans?"""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'improve.py'), encoding='utf-8').read().split("print(len(rows), 'pairs with a waist')")[0]
ns = {'__file__': os.path.join(HERE, 'improve.py')}; exec(compile(src, 'improve', 'exec'), ns)
rows, ell, K, T = ns['rows'], ns['ell'], ns['K'], ns['T']
NH = json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))); C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(r, W):
    h, w = r['height'], r['weight']; x = [1, r['age'], math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]
    return float(np.clip(sum(a * b for a, b in zip(x, C3[r['sex']]['b'])), 3, 60))

# learned estimator C (no weight), fitted per fold; also returns the full fit for export
def feats(x):
    W = np.log(x['W']); D = np.log(x['D']); W = np.where(np.isnan(W), np.nanmean(W), W); D = np.where(np.isnan(D), np.nanmean(D), D)
    return np.concatenate([W[4:33], D[4:33], [math.log(x['height']), 1.0 if x['sex'] == 'm' else 0.0, math.log(x['A'])]])
LAM = 30
def fit(idx):
    X = np.array([feats(rows[i]) for i in idx]); y = np.array([math.log(rows[i]['tWaist']) for i in idx])
    mu, sd = X.mean(0), X.std(0) + 1e-9; Xt = (X - mu) / sd; ym = y.mean()
    b = np.linalg.solve(Xt.T @ Xt + LAM * np.eye(X.shape[1]), Xt.T @ (y - ym))
    return lambda x: math.exp(((feats(x) - mu) / sd) @ b + ym)
sids = sorted({x['sid'] for x in rows}); random.Random(1).shuffle(sids); fold = {s: i % 5 for i, s in enumerate(sids)}
C = [None] * len(rows); Cup = [None] * len(rows)
for k in range(5):
    f = fit([i for i, x in enumerate(rows) if fold[x['sid']] != k])
    for i, x in enumerate(rows):
        if fold[x['sid']] == k:
            C[i] = f(x); y = dict(x); y['W'] = x['W'] * 1.05; y['D'] = x['D'] * 1.05; y['A'] = x['A'] * 1.05; Cup[i] = f(y)
print(f'3) Empfindlichkeit: alle Breiten/Tiefen +5 % → Methode A +5,0 %, gelernt C {100 * (np.median(np.array(Cup) / np.array(C)) - 1):+.1f} %')

# 2) systematic share: correlation of the log error between the two photo pairs of one person
def pairs(vals):
    by = {}
    for v, x in zip(vals, rows): by.setdefault((x['set'], x['sid']), []).append(math.log(v / x['tWaist']))
    return [(a[0], a[1]) for a in by.values() if len(a) >= 2]
for name, vals in (('A', [x['A'] for x in rows]), ('C', C)):
    for s in ('testA', 'testB'):
        by = {}
        for v, x in zip(vals, rows):
            if x['set'] == s: by.setdefault(x['sid'], []).append(math.log(v / x['tWaist']))
        pr = np.array([a[:2] for a in by.values() if len(a) >= 2])
        if len(pr) < 5: continue
        r = np.corrcoef(pr[:, 0], pr[:, 1])[0, 1]; d = np.abs(pr[:, 0] - pr[:, 1])
        print(f'2) {name} {"kontrolliert" if s == "testA" else "Alltag"}: {len(pr)} Personen mit 2 Fotopaaren, Korrelation der Fehler {r:+.2f}, '
              f'Taillen-Unterschied Scan 1↔2 Median {100 * np.median(d):.1f} %, 90 % {100 * np.percentile(d, 90):.1f} %, systematischer Anteil {100 * max(r, 0):.0f} %')

# 1) end to end
pool = {}
for name, vals in (('A', [x['A'] for x in rows]), ('C', C)):
    for s, cond in (('testA', 'gut'), ('testB', 'Alltag')):
        for sex in 'mf': pool[name, cond, sex] = [math.log(v / x['tWaist']) for v, x in zip(vals, rows) if x['set'] == s and x['sex'] == sex]
te = [r for r in NH if r['cycle'] == '2017']; rng = np.random.default_rng(7)
print('\n1) Körperfett gegen DEXA (NHANES 2017–18, ungesehen), v3 unverändert:')
for sex in 'mf':
    T_ = [r for r in te if r['sex'] == sex]; y = np.array([r['bf'] for r in T_])
    ex = np.array([v3(r, r['waist']) for r in T_]); print(f'   {sex}: Maßband exakt MAE {np.mean(np.abs(ex - y)):.2f}')
    for cond in ('gut', 'Alltag'):
        out = []
        for name in ('A', 'C'):
            p = pool[name, cond, sex]; e1 = rng.choice(p, len(T_)); e2 = rng.choice(p, len(T_))
            b1 = np.array([v3(r, r['waist'] * math.exp(e)) for r, e in zip(T_, e1)]); b2 = np.array([v3(r, r['waist'] * math.exp(e)) for r, e in zip(T_, e2)])
            out.append(f'{name}: MAE {np.mean(np.abs(b1 - y)):.2f}, zwei Scans (unabh.) Abstand 90 % {np.percentile(np.abs(b1 - b2), 90):.1f} Pkt')
        print(f'      {cond:6} ' + '   |   '.join(out))
# the user: 30 y, 180 cm, 80 kg; true waist 80 → how wide is the spread of single scans?
u = {'sex': 'm', 'age': 30, 'height': 180, 'weight': 80}
for name in ('A', 'C'):
    for cond in ('gut', 'Alltag'):
        p = np.array(pool[name, cond, 'm']); bf = np.array([v3(u, 80 * math.exp(e)) for e in p])
        print(f'   Nutzer-Beispiel (Taille 80 → {v3(u, 80):.1f} %), {name} {cond}: 80 % der Scans zwischen {np.percentile(bf, 10):.1f} und {np.percentile(bf, 90):.1f} %, schlechtester von 20: {np.percentile(bf, 95):.1f} %')
json.dump({'C': C, 'A': [x['A'] for x in rows]}, open(os.path.join(HERE, 'c_vals.json'), 'w'))
