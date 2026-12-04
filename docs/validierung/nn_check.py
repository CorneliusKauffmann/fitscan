"""Would a neural network on the NHANES DEXA data beat the app's linear model (v3)? Same split (train 2011–16, test
2017–18), exact tape values (the best case, no camera error). Small numpy MLP (2×64, tanh, Adam, weight decay,
early stop on a validation part of the training years), 5 seeds averaged. Inputs: (a) what the camera can give –
age, height, weight, waist; (b) every NHANES body measurement (arm circumference, abdominal depth, upper-leg and arm
length) as an upper bound. Hip is missing in 2011–16 and left out."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
NH = json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))); C3 = json.load(open(os.path.join(HERE, 'calib3.json')))

def feats(r, full):
    h, w, W = r['height'], r['weight'], r['waist']
    x = [r['age'], math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]
    if full: x += [r['arm'], r['leg'], r['arml']]
    return x
def v3(r):
    h, w, W = r['height'], r['weight'], r['waist']; x = [1, r['age'], math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]
    return sum(a * b for a, b in zip(x, C3[r['sex']]['b']))

def mlp(Xtr, ytr, Xva, yva, seed, H=64, lr=3e-3, wd=1e-4, epochs=3000):
    rng = np.random.default_rng(seed); d = Xtr.shape[1]
    P = [rng.normal(0, 1 / math.sqrt(d), (d, H)), np.zeros(H), rng.normal(0, 1 / math.sqrt(H), (H, H)), np.zeros(H), rng.normal(0, 1 / math.sqrt(H), (H, 1)), np.zeros(1)]
    m = [np.zeros_like(p) for p in P]; v = [np.zeros_like(p) for p in P]; best, bestP, bad = 1e9, None, 0
    def fwd(X, P):
        a1 = np.tanh(X @ P[0] + P[1]); a2 = np.tanh(a1 @ P[2] + P[3]); return a1, a2, (a2 @ P[4] + P[5])[:, 0]
    for ep in range(1, epochs + 1):
        a1, a2, out = fwd(Xtr, P); g = 2 * (out - ytr)[:, None] / len(ytr)
        gW3 = a2.T @ g; gb3 = g.sum(0); d2 = (g @ P[4].T) * (1 - a2 ** 2); gW2 = a1.T @ d2; gb2 = d2.sum(0)
        d1 = (d2 @ P[2].T) * (1 - a1 ** 2); gW1 = Xtr.T @ d1; gb1 = d1.sum(0)
        G = [gW1 + wd * P[0], gb1, gW2 + wd * P[2], gb2, gW3 + wd * P[4], gb3]
        for i in range(6):
            m[i] = 0.9 * m[i] + 0.1 * G[i]; v[i] = 0.999 * v[i] + 0.001 * G[i] ** 2
            P[i] = P[i] - lr * (m[i] / (1 - 0.9 ** ep)) / (np.sqrt(v[i] / (1 - 0.999 ** ep)) + 1e-8)
        if ep % 25 == 0:
            e = np.mean((fwd(Xva, P)[2] - yva) ** 2)
            if e < best - 1e-4: best, bestP, bad = e, [p.copy() for p in P], 0
            else:
                bad += 1
                if bad > 12: break
    return lambda X: fwd(X, bestP)[2]

for sex in 'mf':
    tr = [r for r in NH if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in NH if r['sex'] == sex and r['cycle'] == '2017']
    yte = np.array([r['bf'] for r in te]); lin = np.array([v3(r) for r in te])
    print(f"{'Männer' if sex == 'm' else 'Frauen'}: {len(tr)} train, {len(te)} test – linear v3 (App): MAE {np.mean(np.abs(lin - yte)):.2f}")
    for full in (False, True):
        ok = lambda r: all(r.get(k) is not None for k in (['arm', 'leg', 'arml'] if full else []))
        trf, tef = [r for r in tr if ok(r)], [r for r in te if ok(r)]
        X = np.array([feats(r, full) for r in trf]); y = np.array([r['bf'] for r in trf]); Xt = np.array([feats(r, full) for r in tef]); yt = np.array([r['bf'] for r in tef])
        mu, sd = X.mean(0), X.std(0); X, Xt = (X - mu) / sd, (Xt - mu) / sd; ym, ys = y.mean(), y.std()
        idx = np.random.default_rng(0).permutation(len(X)); va, fit = idx[:len(X) // 6], idx[len(X) // 6:]
        preds = [mlp(X[fit], (y[fit] - ym) / ys, X[va], (y[va] - ym) / ys, s)(Xt) * ys + ym for s in range(5)]
        nn = np.mean(preds, 0); linsub = np.array([v3(r) for r in tef])
        print(f"   {'(b) alle NHANES-Maße' if full else '(a) Alter, Größe, Gewicht, Taille'}: n={len(tef)}  linear {np.mean(np.abs(linsub - yt)):.2f}  →  neuronales Netz {np.mean(np.abs(nn - yt)):.2f}")
