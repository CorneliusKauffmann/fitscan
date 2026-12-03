"""Calibration (v2) and evaluation. Writes calib.json (constants for the app) and results.json (numbers for the report).
Target reference: DXA – what people compare with (e.g. the scans in Jeff Nippard's video).

v1 = the app as shipped: Navy / RFM / BMI with fixed errors 3.5–3.7 / 4.0 / 5.0, no bias correction, range ±1.96·max(2.2, 1.3·se).
v2 = (1) per formula and sex a bias correction towards DXA,
     (2) non-negative weights fitted on data that carry realistic camera errors (Navy reacts most to them),
     (3) a range from the measured spread of the whole chain (formula + camera), plus the uncertainty of the Navy
         correction and – in upper-body mode – of the head-to-hip scale.
Data: Fisher/Johnson (433 adults, underwater weighing, all three formulas), NHANES 2011–2016 (DXA, training) and
NHANES 2017–2018 (DXA, test – never used for fitting). Camera errors: BodyM test sets (relative waist/hip errors).
Seeds are fixed, so every number is reproducible."""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'res_formulas.json'))); BM = json.load(open(os.path.join(HERE, 'res_bodym.json')))
clamp = lambda x: min(60.0, max(3.0, x))
def navy(sex, h, neck, waist, hip):
    if sex == 'f': return clamp(495 / (1.29579 - 0.35004 * math.log10(waist + hip - neck) + 0.221 * math.log10(h)) - 450)
    return clamp(495 / (1.0324 - 0.19077 * math.log10(waist - neck) + 0.15456 * math.log10(h)) - 450) if waist > neck else None
rfm = lambda sex, h, waist: clamp((76 if sex == 'f' else 64) - 20 * h / waist)
bmi = lambda sex, h, w, age: clamp(1.2 * w / (h / 100) ** 2 + 0.23 * age - 10.8 * (sex == 'm') - 5.4)
for r in R['fisher'][:80]:   # the replicas equal the app's functions (computed in the browser)
    assert abs(navy(r['sex'], r['height'], r['neck'], r['waist'], r['hip']) - r['navy']) < 1e-6 and abs(rfm(r['sex'], r['height'], r['waist']) - r['rfm']) < 1e-6 and abs(bmi(r['sex'], r['height'], r['weight'], r['age']) - r['bmi']) < 1e-6
fis = R['fisher']; nh = R['nhanes']; train = [r for r in nh if r['cycle'] != '2017']; test = [r for r in nh if r['cycle'] == '2017']
KEYS = ['navy', 'rfm', 'bmi']
def stats(e):
    e = np.asarray(e, float); return {'n': int(len(e)), 'bias': float(e.mean()), 'sd': float(e.std()), 'mae': float(np.abs(e).mean()), 'rmse': float(np.sqrt((e ** 2).mean())),
                                       'loa': [float(e.mean() - 1.96 * e.std()), float(e.mean() + 1.96 * e.std())], 'within5': float(np.mean(np.abs(e) <= 5) * 100)}

# ---------- camera errors (BodyM) ----------
pool = {}
for cond, sets in (('controlled', {'testA'}), ('everyday', {'testB'})):
    for sex in 'mf':
        pool[cond, sex] = [(x['fullNarrow']['waist'] / x['tWaist'] - 1, x['full']['hip'] / x['tHip'] - 1) for x in BM
                           if x['set'] in sets and x['sex'] == sex and x.get('fullNarrow', {}).get('waist') and x.get('full', {}).get('hip')]
pool['mixed', 'm'] = pool['controlled', 'm'] + pool['everyday', 'm'][:len(pool['controlled', 'm'])]
pool['mixed', 'f'] = pool['controlled', 'f'] + pool['everyday', 'f'][:len(pool['controlled', 'f'])]
def draw(rng, cond, sex):
    if cond == 'exact': return 0.0, 0.0, 0.0
    ew, eh = rng.choice(pool[cond, sex]); en = rng.choice(pool[cond, sex])[0]   # neck not in BodyM: as accurate as the waist
    return ew, eh, en
def methods(r, ew=0.0, eh=0.0, en=0.0, scale=1.0):
    s, h = r['sex'], r['height']; nk = r.get('neck'); w = r['waist'] * (1 + ew) * scale; hp = (r.get('hip') or 0) * (1 + eh) * scale
    return {'navy': navy(s, h, nk * (1 + en) * scale, w, hp) if nk and (s == 'm' or hp) else None, 'rfm': rfm(s, h, w), 'bmi': bmi(s, h, r['weight'], r['age']), '_waist': w}

# ---------- (1) bias towards DXA, under typical camera error ('mixed') ----------
LIT_NAVY = {'m': -2.55, 'f': +1.8}   # Potter et al. 2022, US Marines vs DXA: men −2.6/−2.5, women +2.3/+1.3 points
rng = random.Random(1)
def noisy(rows, cond, reps, rng):
    out = []
    for r in rows:
        for _ in range(reps): out.append((r, methods(r, *draw(rng, cond, r['sex']))))
    return out
C = {}
for sex in 'mf':
    trn = noisy([r for r in train if r['sex'] == sex], 'mixed', 2, rng); fsn = noisy([r for r in fis if r['sex'] == sex], 'mixed', 8, rng)
    b_rfm = float(np.mean([m['rfm'] - r['bf'] for r, m in trn])); b_bmi = float(np.mean([m['bmi'] - r['bf'] for r, m in trn]))
    bridge = float(np.mean([m['navy'] - m['bmi'] for r, m in fsn if m['navy'] is not None])) + b_bmi   # Navy−BMI (same people) + BMI−DXA
    C[sex] = {'bias': {'navy': round((bridge + LIT_NAVY[sex]) / 2, 2), 'rfm': round(b_rfm, 2), 'bmi': round(b_bmi, 2)},
              'navyUnc': round(abs(bridge - LIT_NAVY[sex]) / 2 + 0.5, 2), 'bridge': round(bridge, 2)}

# ---------- (2) weights under camera error, (3) spread ----------
def best_w(E):
    k = E.shape[1]; best = None
    grid = [(a / 100, b / 100, (100 - a - b) / 100) for a in range(0, 101) for b in range(0, 101 - a)] if k == 3 else [(a / 100, 1 - a / 100) for a in range(0, 101)]
    for w in grid:
        w = np.array(w); v = float(np.var(E @ w))
        if best is None or v < best[0]: best = (v, w)
    return best[1]
CV = {}
for sex in 'mf':
    c = C[sex]; bvec3 = np.array([c['bias'][k] for k in KEYS]); bvec2 = bvec3[1:]
    fs = [r for r in fis if r['sex'] == sex]; rr = random.Random(5); idx = list(range(len(fs))); rr.shuffle(idx)
    def E3(rows, rng): return np.array([[m[k] - r['bf'] for k in KEYS] for r, m in noisy(rows, 'mixed', 6, rng) if m['navy'] is not None]) - bvec3
    # 5-fold cross-validation by person: weights fitted without the fold, error measured on it
    cv_err = []; folds = []
    for k in range(5):
        te = [fs[i] for i in idx[k::5]]; tr = [fs[i] for i in idx if i not in set(idx[k::5])]
        w = best_w(E3(tr, random.Random(10 + k)) - E3(tr, random.Random(10 + k)).mean(0)); folds.append(w.round(2).tolist())
        e = E3(te, random.Random(20 + k)) @ w; cv_err += list(e - e.mean())
    w3 = best_w(E3(fs, random.Random(30)) - E3(fs, random.Random(30)).mean(0))
    trn = noisy([r for r in train if r['sex'] == sex], 'mixed', 2, random.Random(40))
    E2 = np.array([[m['rfm'] - r['bf'], m['bmi'] - r['bf']] for r, m in trn]) - bvec2; w2 = best_w(E2 - E2.mean(0))
    # extra spread of the upper-body mode: head-to-hip scale off by ±3 % (all circumferences together)
    up = []
    for r in fs:
        a = methods(r); s = 1 + random.Random(hash((r['height'], r['waist'])) & 0xffff).gauss(0, 0.03); b = methods(r, scale=s)
        up.append(sum(w3[i] * (b[k] - a[k]) for i, k in enumerate(KEYS)))
    c['w'] = {'full': dict(zip(KEYS, w3.round(2).tolist())), 'nonavy': dict(zip(['rfm', 'bmi'], w2.round(2).tolist()))}
    c['sd'] = {'full': round(math.sqrt(float(np.var(cv_err)) + (w3[0] * c['navyUnc']) ** 2), 2), 'nonavy': round(float(np.std((E2 - E2.mean(0)) @ w2)), 2), 'upper': round(float(np.std(up)), 2)}
    CV[sex] = {'folds': folds, 'cv_sd': float(np.std(cv_err))}
json.dump(C, open(os.path.join(HERE, 'calib.json'), 'w'), indent=1)

def v1(r, m):
    fem = r['sex'] == 'f'; parts = [(m[k], s) for k, s in (('navy', 3.7 if fem else 3.5), ('rfm', 4.0), ('bmi', 5.0)) if m[k] is not None]
    ws = sum(1 / s ** 2 for _, s in parts); return sum(v / s ** 2 for v, s in parts) / ws, max(2.2, math.sqrt(1 / ws) * 1.3)
def v2(r, m, upper=False):
    c = C[r['sex']]; full = m['navy'] is not None; w = dict(c['w']['full' if full else 'nonavy'])
    waist = m.get('_waist', r['waist'])
    if w['bmi'] and r['weight'] / (r['height'] / 100) ** 2 >= 27 and waist / r['height'] < 0.5: w['rfm'] += w['bmi']; w['bmi'] = 0   # athletic build (as in the app)
    est = sum(w[k] * (m[k] - c['bias'][k]) for k in w) / sum(w.values()); se = c['sd']['full' if full else 'nonavy']
    if upper: se = math.hypot(se, c['sd']['upper'])
    return clamp(est), se

def evaluate(rows, cond, ver, reps, seed, offset=0.0):
    """offset: a known difference between the reference method and DXA, added to the reference before comparing"""
    rng = random.Random(seed); E, inside, width, pts = [], [], [], []
    for r in rows:
        for _ in range(reps if cond != 'exact' else 1):
            m = methods(r, *draw(rng, cond, r['sex'])); est, se = (v1 if ver == 'v1' else v2)(r, m)
            lo, hi = clamp(est - 1.96 * se), clamp(est + 1.96 * se); ref = r['bf'] + offset
            E.append(est - ref); inside.append(lo <= ref <= hi); width.append(hi - lo); pts.append((ref, est))
    d = stats(E); d['coverage'] = float(np.mean(inside) * 100); d['width'] = float(np.mean(width)); d['pts'] = pts[::max(1, len(pts) // 600)]; return d

res = {}
for sex in 'mf':
    nt = [r for r in test if r['sex'] == sex]; fs = [r for r in fis if r['sex'] == sex]
    for k in ['rfm', 'bmi']: res[f'nh_{sex}_{k}_raw'] = stats([r[k] - r['bf'] for r in nt])
    for k in KEYS: res[f'fis_{sex}_{k}_raw'] = stats([r[k] - r['bf'] for r in fs])
    for ver in ['v1', 'v2']:
        for cond in ['exact', 'controlled', 'everyday']:
            res[f'nh_{sex}_{ver}_{cond}'] = evaluate(nt, cond, ver, 2, 100)
            res[f'fis_{sex}_{ver}_{cond}'] = evaluate(fs, cond, ver, 6, 200)
    # Fisher is underwater weighing, not DXA: with the level difference taken out, does the range have the right width?
    for ver in ['v1', 'v2']:
        off = res[f'fis_{sex}_{ver}_controlled']['bias']
        res[f'fis_{sex}_{ver}_controlled_leveled'] = evaluate(fs, 'controlled', ver, 6, 200, offset=off)
    s = [x for x in R['sim'] if x['sex'] == sex and x.get('bf') is not None]   # the shipped app in the browser (incl. its Monte Carlo)
    for cond in ['exact', 'controlled', 'everyday']:
        ss = [x for x in s if x['cond'] == cond]; d = stats([x['bf'] - fis[x['i']]['bf'] for x in ss])
        d['coverage'] = float(np.mean([x['lo'] <= fis[x['i']]['bf'] <= x['hi'] for x in ss]) * 100); d['width'] = float(np.mean([x['hi'] - x['lo'] for x in ss])); res[f'fis_{sex}_app_{cond}'] = d
ath = lambda r: r['weight'] / (r['height'] / 100) ** 2 >= 27 and r['waist'] / r['height'] < 0.5
for sex in 'mf':
    a = [r for r in nh if r['sex'] == sex and ath(r)]
    for ver in ['v1', 'v2']: res[f'nh_{sex}_{ver}_athletic'] = evaluate(a, 'exact', ver, 1, 300)
cam = {}
for cond, sets in (('controlled', {'testA'}), ('everyday', {'testB'})):
    for sex in 'mf':
        ok = [x for x in BM if x['set'] in sets and x['sex'] == sex and x.get('fullNarrow', {}).get('waist') and x.get('full', {}).get('hip')]
        up = [x for x in BM if x['set'] in sets and x['sex'] == sex and x.get('upper', {}).get('waist')]
        cam[f'{cond}_{sex}'] = {'waist': stats([x['fullNarrow']['waist'] - x['tWaist'] for x in ok]), 'hip': stats([x['full']['hip'] - x['tHip'] for x in ok]),
            'waist_rel': stats([(x['fullNarrow']['waist'] / x['tWaist'] - 1) * 100 for x in ok]), 'hip_rel': stats([(x['full']['hip'] / x['tHip'] - 1) * 100 for x in ok]),
            'upper_waist_rel': stats([(x['upper']['waist'] / x['tWaist'] - 1) * 100 for x in up]),
            'pts_waist': [(x['tWaist'], x['fullNarrow']['waist']) for x in ok], 'pts_hip': [(x['tHip'], x['full']['hip']) for x in ok]}
# repeatability: two photos of the same person
pairs = {}
for x in BM:
    if x.get('fullNarrow', {}).get('waist'): pairs.setdefault(x['sid'], []).append(x['fullNarrow']['waist'])
rep = [abs(v[0] - v[1]) / ((v[0] + v[1]) / 2) * 100 for v in pairs.values() if len(v) == 2]
cam['repeat'] = {'n': len(rep), 'median_diff_pct': float(np.median(rep)), 'p90_diff_pct': float(np.percentile(rep, 90))}
cam['accept'] = {'pairs': len(BM), 'subjects': len({x['sid'] for x in BM}), 'full': sum(1 for x in BM if x.get('full', {}).get('waist')), 'upper': sum(1 for x in BM if x.get('upper', {}).get('waist')),
                 'pose_ok': sum(1 for x in BM if x.get('chk') == 'ok'), 'pose_found': sum(1 for x in BM if x.get('chk'))}
json.dump({'calib': C, 'cv': CV, 'res': res, 'cam': cam, 'n': {'fis_m': sum(r['sex'] == 'm' for r in fis), 'fis_f': sum(r['sex'] == 'f' for r in fis),
           'nh_train': len(train), 'nh_test': len(test), 'nh_test_m': sum(r['sex'] == 'm' for r in test), 'nh_test_f': sum(r['sex'] == 'f' for r in test)}},
          open(os.path.join(HERE, 'results.json'), 'w'))
print(json.dumps(C, indent=1)); print(json.dumps(CV))
for k, v in res.items():
    if 'coverage' in v: print(f"{k:34} bias {v['bias']:+5.2f} sd {v['sd']:4.2f} MAE {v['mae']:4.2f} ±5:{v['within5']:5.1f}% cov {v['coverage']:5.1f}% width {v['width']:4.1f}")
print(json.dumps(cam['repeat']), json.dumps(cam['accept']))
