"""Which waist estimate from the outline is best? All on BodyM (true waist from the 3D scan), error = measured/true − 1.
 A  the app now: narrowest front width in t 0.50–0.80, side depth at the same height, ellipse × 1.065
 B  like A, widths/depths averaged over ±0.05 around that height (less noise from one ragged row)
 C  learned: ridge regression of ln(true waist) on ln(width) and ln(depth) profiles (41 heights) + ln(height),
    5-fold cross-validation by person – no weight (weight already enters the body-fat model)
 D  like C, with weight (for comparison only)
 E  no camera: waist from height and weight alone (what the camera has to beat)
Also: the full-body vs head-to-hip scale (cut-off feet) and what cut-off feet do to the waist."""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(HERE, 'profiles.json'))); T = np.array(P['T']); it = [x for x in P['items'] if not x.get('fail')]
K = 1.065
def ell(a, b): a, b = a / 2, b / 2; h = ((a - b) / (a + b)) ** 2; return math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
def method_A(x, win=0):
    cm = x['height'] / x['fLen']; W = np.array([np.nan if v is None else v for v in x['W']], float); D = np.array([np.nan if v is None else v for v in x['Dp']], float)
    sel = (T >= 0.5 - 1e-9) & (T <= 0.8 + 1e-9)
    if np.all(np.isnan(W[sel])): return None
    i = np.nanargmin(np.where(sel, W, np.nan))
    if win: idx = np.abs(T - T[i]) <= win + 1e-9; w, d = np.nanmedian(W[idx]), np.nanmedian(D[idx])
    else: w, d = W[i], D[i]
    if np.isnan(w) or np.isnan(d): return None
    return ell(w * cm, d * cm) * K
rows = []
for x in it:
    a = method_A(x); b = method_A(x, 0.05)
    if a is None or b is None: continue
    cm = x['height'] / x['fLen']
    W = np.array([np.nan if v is None else v * cm for v in x['W']]); D = np.array([np.nan if v is None else v * cm for v in x['Dp']])
    rows.append({**{k: x[k] for k in ('set', 'sid', 'sex', 'height', 'weight', 'tWaist', 'free')}, 'A': a, 'B': b, 'W': W, 'D': D,
                 'scale': (x['height'] / x['fLen']) / (x['height'] * 0.505 / x['fHipLen']), 'feetGap': (x['bottom'] - x['heel']) / x['fLen']})
print(len(rows), 'pairs with a waist')
def err(v, x): return v / x['tWaist'] - 1
def report(name, vals):
    for s in ('testA', 'testB'):
        for sex in 'mf':
            e = np.array([err(v, x) for v, x in zip(vals, rows) if x['set'] == s and x['sex'] == sex and v is not None])
            print(f'   {name:34} {"kontrolliert" if s == "testA" else "Alltag     "} {sex}: n={len(e):3}  mittel {100 * e.mean():+5.1f} %  Streuung {100 * e.std():4.1f} %  |Fehler| {100 * np.abs(e).mean():4.1f} %')
report('A jetzt (schmalste Stelle)', [x['A'] for x in rows])
report('B gemittelt ±0,05', [x['B'] for x in rows])

# learned models, CV by person (both photo pairs of a person in the same fold)
def feats(x, weight):
    W = np.nan_to_num(np.log(x['W']), nan=np.nanmean(np.log(x['W']))); D = np.nan_to_num(np.log(x['D']), nan=np.nanmean(np.log(x['D'])))
    f = list(W[4:33]) + list(D[4:33]) + [math.log(x['height']), 1.0 if x['sex'] == 'm' else 0.0, math.log(x['A'])]
    if weight: f += [math.log(x['weight'])]
    return f
def cv(weight, lam):
    sids = sorted({x['sid'] for x in rows}); random.Random(1).shuffle(sids); fold = {s: i % 5 for i, s in enumerate(sids)}; out = [None] * len(rows)
    X = np.array([feats(x, weight) for x in rows]); y = np.array([math.log(x['tWaist']) for x in rows])
    for k in range(5):
        tr = np.array([fold[x['sid']] != k for x in rows]); te = ~tr
        mu, sd = X[tr].mean(0), X[tr].std(0) + 1e-9; Xt = (X[tr] - mu) / sd; ym = y[tr].mean()
        b = np.linalg.solve(Xt.T @ Xt + lam * np.eye(X.shape[1]), Xt.T @ (y[tr] - ym))
        for i in np.where(te)[0]: out[i] = math.exp(((X[i] - mu) / sd) @ b + ym)
    return out
for lam in (3, 30, 300):
    report(f'C gelernt, ohne Gewicht (λ={lam})', cv(False, lam))
report('D gelernt, mit Gewicht (λ=30)', cv(True, 30))
# E: no camera
def cv_e():
    sids = sorted({x['sid'] for x in rows}); random.Random(1).shuffle(sids); fold = {s: i % 5 for i, s in enumerate(sids)}; out = [None] * len(rows)
    X = np.array([[1, math.log(x['height']), math.log(x['weight']), 1.0 if x['sex'] == 'm' else 0.0] for x in rows]); y = np.array([math.log(x['tWaist']) for x in rows])
    for k in range(5):
        tr = np.array([fold[x['sid']] != k for x in rows]); b = np.linalg.lstsq(X[tr], y[tr], rcond=None)[0]
        for i in np.where(~tr)[0]: out[i] = math.exp(X[i] @ b)
    return out
report('E ohne Kamera (Größe+Gewicht)', cv_e())

print('\nMaßstab Ganzkörper / Kopf-bis-Hüfte (1 = passt):')
sc = np.array([x['scale'] for x in rows]); print(f'   Median {np.median(sc):.3f}  1.–99. Perzentil {np.percentile(sc, 1):.3f}–{np.percentile(sc, 99):.3f}  Streuung {sc.std():.3f}')
fg = np.array([x['feetGap'] for x in rows]); print(f'   Maskenende unter der Ferse (Anteil Körperlänge): Median {np.median(fg):.3f}, 1.–99. Perzentil {np.percentile(fg, 1):.3f}–{np.percentile(fg, 99):.3f}')
for cut in (0.03, 0.06, 0.10, 0.15):
    print(f'   Füße {100 * cut:.0f} % abgeschnitten → Taille +{100 * (1 / (1 - cut) - 1):.1f} %, Maßstab-Verhältnis {np.median(sc) / (1 - cut):.3f} (Prüfung schlägt an ab {np.percentile(sc, 99):.3f})')
print('\narmsFree auf den BodyM-Frontbildern:', sum(1 for x in rows if x['free']), 'von', len(rows))
