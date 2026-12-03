"""Does the neck add to v3? Only the underwater data (Johnson/Fisher, 433 people) have a neck. Test: residual of v3
(DXA model) against underwater weighing, regressed on the part of the neck not explained by height/weight
(ln neck − its prediction from ln height, ln weight). 5-fold CV by person, with camera errors on waist and neck
(neck error drawn like the waist, BodyM has no neck). The level stays DXA's: only a centred neck term is added."""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'analysis3.py'), encoding='utf-8').read()
exec(src[:src.index('# ---------- v2, the shipped')].replace("BM15 = json.load(open(os.path.join(HERE, 'res_bodym_v15.json')))", "BM15 = []").replace("P15 = pools(BM15, 'full')", ""))
C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
for sex in 'mf':
    fs = [r for r in FIS if r['sex'] == sex]; b = np.array(C3[sex]['b'])
    # neck expected from height and weight (fitted on the underwater set itself – only used to centre the neck)
    A = np.array([[1, math.log(r['height']), math.log(r['weight'])] for r in fs]); g = np.linalg.lstsq(A, np.array([math.log(r['neck']) for r in fs]), rcond=None)[0]
    nres = lambda r, N: math.log(N) - g @ [1, math.log(r['height']), math.log(r['weight'])]
    idx = list(range(len(fs))); random.Random(3).shuffle(idx); folds = [set(idx[k::5]) for k in range(5)]
    for cond in ['exact', 'controlled', 'everyday']:
        e0, e1, ks = [], [], []
        for k, fo in enumerate(folds):
            rng = random.Random(10 + k)
            def rows(sel, c):
                out = []
                for i in sel:
                    r = fs[i]
                    for _ in range(1 if c == 'exact' else 6):
                        W, H, N = noisy(r, rng, P3, c, 0.5 if c == 'train' else 1.0) if c != 'exact' else (r['waist'], r['hip'], r['neck'])
                        out.append((v3(r, b, W) - r['bf'], nres(r, N)))
                return out
            tr = rows([i for i in idx if i not in fo], 'mixed' if cond != 'exact' else 'exact'); te = rows(sorted(fo), cond)
            X = np.array([[1, n] for _, n in tr]); y = np.array([e for e, _ in tr]); c = np.linalg.lstsq(X, y, rcond=None)[0]; ks.append(c[1])
            for e, n in te: e0.append(e); e1.append(e - c[0] - c[1] * n)   # e1: after removing level and neck slope
        e0 = np.array(e0); e0 = e0 - e0.mean(); e1 = np.array(e1)
        print(f'{sex} {cond:10} v3 sd {e0.std():.2f} → with neck {e1.std():.2f}   neck slope {np.mean(ks):+.1f} pts per unit ln(neck) (folds {min(ks):+.1f}…{max(ks):+.1f})')
