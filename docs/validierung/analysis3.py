"""Calibration v3: a body-fat model fitted directly to DXA (NHANES), from what the camera sees.
NW = height, weight, age, waist. WH = NW + hip.  Both are trained on values that carry real camera errors
(BodyM, half good / half everyday photos), so the fit already knows how noisy each measurement is.
NW: trained on NHANES 2011-2016, tested on 2017-18 (never used for fitting).
WH: hip exists only in 2017-18 → 5-fold cross-validation by person there; the shipped WH is fitted on all of 2017-18.
Compared on the same people with v2 (the shipped app) and checked against underwater weighing (with neck).
Writes calib3.json (constants for the app) and results3.json (numbers for the report). Seeds are fixed."""
import json, os, sys, math, random
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
NH = json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))); FIS = json.load(open(os.path.join(HERE, 'ref_fisher.json')))
BM = json.load(open(os.path.join(HERE, 'res_bodym.json'))); BM15 = json.load(open(os.path.join(HERE, 'res_bodym_v15.json')))
C2 = json.load(open(os.path.join(HERE, 'calib.json')))
clamp = lambda x: np.clip(x, 3.0, 60.0)

# ---------- camera errors (relative), waist and hip from the same photo pair ----------
def pools(bm, key):
    P = {}
    for cond, s in (('controlled', 'testA'), ('everyday', 'testB')):
        for sex in 'mf':
            P[cond, sex] = [(x[key]['waist'] / x['tWaist'] - 1, x[key]['hip'] / x['tHip'] - 1) for x in bm
                            if x['set'] == s and x['sex'] == sex and x.get(key, {}).get('waist') and x.get(key, {}).get('hip')]
    for sex in 'mf': P['mixed', sex] = P['controlled', sex] + P['everyday', sex][:len(P['controlled', sex])]
    return P
P3 = pools(BM, 'full')            # the new app: narrowest waist for both sexes
P15 = pools(BM15, 'full')         # the shipped app: men at navel height
PUP = pools(BM, 'upper')          # new app, upper-body mode
for k, v in P3.items(): print('pool', k, len(v), 'waist bias %+.1f%% sd %.1f%%' % (np.mean([a for a, _ in v]) * 100, np.std([a for a, _ in v]) * 100))

def noisy(r, rng, pool, cond, scale=1.0):
    if cond == 'exact': return r['waist'], r.get('hip'), r.get('neck')
    ew, eh = rng.choice(pool[cond, r['sex']]); en = rng.choice(pool[cond, r['sex']])[0]; ew, eh, en = ew * scale, eh * scale, en * scale
    return r['waist'] * (1 + ew), (r['hip'] * (1 + eh) if r.get('hip') else None), (r['neck'] * (1 + en) if r.get('neck') else None)
# Training noise: half the BodyM single-photo error. Full noise damps the waist so much that a real change in waist would
# hardly show in the trend (+5 % waist → +0.8 instead of +1.6 points for men) and slim people read too high; half the
# noise was best for good photos and still better than v2 on everyday photos (noise_level.py). The app also measures a
# burst of frames per view, which makes its error smaller than BodyM's single photos. The range is always computed with
# the FULL noise, so it stays honest.
NOISE = 0.5

# ---------- model ----------
def feats(r, W, H=None):
    h, wt = r['height'], r['weight']; f = [1.0, r['age'], math.log(h), math.log(wt), math.log(W), h / W, wt / (h / 100) ** 2]
    if H is not None: f += [math.log(H), H / h]
    return f
def train(rows, hip, rng, reps=4, pool=P3):
    X, y = [], []
    for r in rows:
        for _ in range(reps):
            W, H, _n = noisy(r, rng, pool, 'mixed', NOISE); X.append(feats(r, W, H if hip else None)); y.append(r['bf'])
    return np.linalg.lstsq(np.array(X), np.array(y), rcond=None)[0]
def v3(r, b, W, H=None): return float(clamp(np.dot(b, feats(r, W, H))))

# ---------- v2, the shipped app (DXA-calibrated Navy / RFM / BMI mix) ----------
def navy(sex, h, neck, waist, hip):
    if sex == 'f': return float(clamp(495 / (1.29579 - 0.35004 * math.log10(waist + hip - neck) + 0.221 * math.log10(h)) - 450))
    return float(clamp(495 / (1.0324 - 0.19077 * math.log10(waist - neck) + 0.15456 * math.log10(h)) - 450)) if waist > neck else None
def v2(r, W, H, N):
    c = C2[r['sex']]; s, h = r['sex'], r['height']
    m = {'navy': navy(s, h, N, W, H) if N and (s == 'm' or H) else None, 'rfm': float(clamp((76 if s == 'f' else 64) - 20 * h / W)),
         'bmi': float(clamp(1.2 * r['weight'] / (h / 100) ** 2 + 0.23 * r['age'] - 10.8 * (s == 'm') - 5.4))}
    full = m['navy'] is not None; w = dict(c['w']['full' if full else 'nonavy'])
    if w['bmi'] and r['weight'] / (h / 100) ** 2 >= 27 and W / h < 0.5: w['rfm'] = w.get('rfm', 0) + w['bmi']; w['bmi'] = 0
    return float(clamp(sum(w[k] * (m[k] - c['bias'][k]) for k in w) / sum(w.values()))), c['sd']['full' if full else 'nonavy']

def stats(e, inside=None, width=None):
    e = np.asarray(e, float); d = {'n': int(len(e)), 'bias': float(e.mean()), 'sd': float(e.std()), 'mae': float(np.abs(e).mean()), 'within5': float(np.mean(np.abs(e) <= 5) * 100),
                                   'median_abs': float(np.median(np.abs(e)))}
    if inside is not None: d['coverage'] = float(np.mean(inside) * 100); d['width'] = float(np.mean(width))
    return d
def fmt(d): return f"bias {d['bias']:+5.2f} sd {d['sd']:4.2f} MAE {d['mae']:4.2f} ±5 {d['within5']:5.1f}%" + (f" cov {d['coverage']:5.1f}% ±{d['width'] / 2:4.1f}" if 'coverage' in d else '')

CAL, RES = {}, {}
CONDS = ['exact', 'controlled', 'everyday', 'mixed']
for sex in 'mf':
    tr = [r for r in NH if r['sex'] == sex and r['cycle'] != '2017']; te = [r for r in NH if r['sex'] == sex and r['cycle'] == '2017']
    hp = [r for r in te if r['hip']]
    # NW: train 2011-16, test 2017
    b_nw = train(tr, False, random.Random(11))
    # WH: 5-fold CV in 2017 (by person), and the final fit on all of 2017
    idx = list(range(len(hp))); random.Random(12).shuffle(idx); folds = [set(idx[k::5]) for k in range(5)]
    b_cv = [train([hp[i] for i in range(len(hp)) if i not in fo], True, random.Random(20 + k)) for k, fo in enumerate(folds)]
    fold_of = {i: k for k, fo in enumerate(folds) for i in fo}
    b_wh = train(hp, True, random.Random(13))
    # spread for the app's range: errors under mixed camera conditions on unseen people
    def errs(cond, kind, rows, seed, pool=P3, reps=3):
        rng = random.Random(seed); out = []
        for i, r in enumerate(rows):
            for _ in range(1 if cond == 'exact' else reps):
                W, H, N = noisy(r, rng, pool, cond)
                if kind == 'nw': out.append(v3(r, b_nw, W) - r['bf'])
                elif kind == 'wh': out.append(v3(r, b_cv[fold_of[i]], W, H) - r['bf'])
                elif kind == 'v2': out.append(v2(r, W, H, None)[0] - r['bf'])
        return out
    sd_nw = float(np.std(errs('mixed', 'nw', te, 31))); sd_wh = float(np.std(errs('mixed', 'wh', hp, 32)))
    # shipped: NW for both sexes. With camera errors the hip did not help (men equal, women worse: the camera's hip error
    # outweighs what the hip adds with tape values), and NW is fitted on four times as many people.
    CAL[sex] = {'b': [round(float(x), 6) for x in b_nw], 'sd': round(sd_nw, 2)}
    print(f'\n=== {sex}: train {len(tr)}, test {len(te)}, hip set {len(hp)} | sd nw {sd_nw:.2f} wh {sd_wh:.2f}')
    # evaluation with the range (coverage) on the same people (2017 with hip)
    for cond in CONDS:
        for kind in ['v2_shipped', 'v2_assumed', 'nw', 'wh']:
            rng = random.Random(100 + CONDS.index(cond)); E, ins, wid = [], [], []
            for i, r in enumerate(hp):
                for _ in range(1 if cond == 'exact' else 3):
                    if kind == 'v2_shipped': W, H, N = noisy(r, rng, P15, cond); est, sd = v2(r, W, H, None)
                    elif kind == 'v2_assumed': W, H, N = noisy(r, rng, pools(BM15, 'fullNarrow'), cond); est, sd = v2(r, W, H, None)
                    elif kind == 'nw': W, H, N = noisy(r, rng, P3, cond); est, sd = v3(r, b_nw, W), sd_nw
                    else: W, H, N = noisy(r, rng, P3, cond); est, sd = v3(r, b_cv[fold_of[i]], W, H), sd_wh
                    lo, hi = clamp(est - 1.96 * sd), clamp(est + 1.96 * sd)
                    E.append(est - r['bf']); ins.append(lo <= r['bf'] <= hi); wid.append(hi - lo)
            RES[f'{sex}_{kind}_{cond}'] = stats(E, ins, wid); print(f'{kind:11} {cond:10}', fmt(RES[f"{sex}_{kind}_{cond}"]))
    # waist sensitivity (+5 % waist, same person) and subgroups chosen on what the app knows (exact values)
    RES[f'{sex}_sens'] = {'nw': float(np.mean([v3(r, b_nw, r['waist'] * 1.05) - v3(r, b_nw, r['waist']) for r in te])),
                          'wh': float(np.mean([v3(r, b_wh, r['waist'] * 1.05, r['hip']) - v3(r, b_wh, r['waist'], r['hip']) for r in hp])),
                          'v2': float(np.mean([v2(r, r['waist'] * 1.05, None, None)[0] - v2(r, r['waist'], None, None)[0] for r in te]))}
    print('sensitivity +5% waist', RES[f'{sex}_sens'])
    bmi = lambda r: r['weight'] / (r['height'] / 100) ** 2
    GROUPS = {'18–25 J.': lambda r: r['age'] <= 25, '26–40 J.': lambda r: 26 <= r['age'] <= 40, '41–59 J.': lambda r: r['age'] >= 41,
              'BMI < 22': lambda r: bmi(r) < 22, 'BMI 22–25': lambda r: 22 <= bmi(r) < 25, 'BMI 25–30': lambda r: 25 <= bmi(r) < 30, 'BMI ≥ 30': lambda r: bmi(r) >= 30,
              'schlanke Taille': lambda r: r['waist'] / r['height'] < 0.47}
    for g, f in GROUPS.items():
        ii = [i for i, r in enumerate(hp) if f(r)]
        RES[f'{sex}_grp_{g}'] = {'n': len(ii), 'v3': stats([v3(hp[i], b_cv[fold_of[i]], hp[i]['waist'], hp[i]['hip']) - hp[i]['bf'] for i in ii]),
                                 'nw': stats([v3(hp[i], b_nw, hp[i]['waist']) - hp[i]['bf'] for i in ii]), 'v2': stats([v2(hp[i], hp[i]['waist'], None, None)[0] - hp[i]['bf'] for i in ii])}
        print(f"  {g:16} n {len(ii):4} v3wh {RES[f'{sex}_grp_{g}']['v3']['bias']:+5.2f} nw {RES[f'{sex}_grp_{g}']['nw']['bias']:+5.2f} v2 {RES[f'{sex}_grp_{g}']['v2']['bias']:+5.2f}")
    # NW on all of 2017 (also people without hip)
    for cond in ['exact', 'controlled', 'everyday']:
        RES[f'{sex}_nwall_{cond}'] = stats(errs(cond, 'nw', te, 40)); RES[f'{sex}_v2all_{cond}'] = stats(errs(cond, 'v2', te, 40, pool=P15))
        print(f'all-2017 {cond:10} v3-NW', fmt(RES[f'{sex}_nwall_{cond}']), '| v2 shipped', fmt(RES[f'{sex}_v2all_{cond}']))
    # points for the figure: v3 against DXA with everyday camera errors (every 2nd person)
    rng = random.Random(41); RES[f'{sex}_pts_everyday'] = [(r['bf'], v3(r, b_nw, noisy(r, rng, P3, 'everyday')[0])) for r in te[::2]]
    # athletic subgroup (BMI >= 27, slim waist), exact values
    ath = [r for r in hp if r['weight'] / (r['height'] / 100) ** 2 >= 27 and r['waist'] / r['height'] < 0.5]
    if ath:
        RES[f'{sex}_athletic'] = {'n': len(ath), 'v3': stats([v3(r, b_cv[fold_of[hp.index(r)]], r['waist'], r['hip']) - r['bf'] for r in ath]),
                                  'v2': stats([v2(r, r['waist'], r['hip'], None)[0] - r['bf'] for r in ath])}
        print('athletic n', len(ath), 'v3', fmt(RES[f'{sex}_athletic']['v3']), '| v2', fmt(RES[f'{sex}_athletic']['v2']))
    # upper-body mode: camera errors of upper-body measurements (+ the app adds ±3 % scale in its Monte Carlo)
    rng = random.Random(50); E, ins = [], []
    for i, r in enumerate(hp):
        for _ in range(3):
            W, H, N = noisy(r, rng, PUP, 'mixed'); est = v3(r, b_cv[fold_of[i]], W, H); sd = math.hypot(sd_wh, 0.0)
            E.append(est - r['bf']); ins.append(clamp(est - 1.96 * sd) <= r['bf'] <= clamp(est + 1.96 * sd))
    RES[f'{sex}_upper_mixed'] = stats(E, ins, [0] * len(E)); print('upper mixed (no extra spread)', fmt(RES[f'{sex}_upper_mixed']))
    # against underwater weighing (with neck): v2 full (Navy) as shipped vs v3 WH; method level removed (leveled)
    fs = [r for r in FIS if r['sex'] == sex]
    for cond in ['exact', 'controlled', 'everyday']:
        rng = random.Random(60); e2, e3 = [], []
        for r in fs:
            for _ in range(1 if cond == 'exact' else 6):
                W, H, N = noisy(r, rng, P15, cond); e2.append(v2(r, W, H, N)[0] - r['bf'])
                W, H, N = noisy(r, rng, P3, cond); e3.append(v3(r, b_nw, W) - r['bf'])
        RES[f'{sex}_fis_v2_{cond}'] = stats(e2); RES[f'{sex}_fis_v3_{cond}'] = stats(e3)
        print(f'underwater {cond:10} v2 full', fmt(RES[f'{sex}_fis_v2_{cond}']), '| v3 NW', fmt(RES[f'{sex}_fis_v3_{cond}']))

# ---------- repeatability: two photo pairs of the same person, the whole v3 chain ----------
rep = {}
for sex in 'mf':
    by = {}
    for x in BM:
        if x['sex'] == sex and x.get('full', {}).get('waist') and x['full'].get('hip'): by.setdefault(x['sid'], []).append(x)
    d = []
    for v in by.values():
        if len(v) < 2: continue
        r = {'sex': sex, 'height': v[0]['height'], 'weight': v[0]['weight'], 'age': 35}
        a, b = (v3(r, np.array(CAL[sex]['b']), x['full']['waist']) for x in v[:2]); d.append(a - b)
    d = np.array(d)
    # robust spread of one scan (MAD): a few pairs in BodyM were taken in different clothes and poses; the app asks for the
    # same conditions every time and widens the range by the user's own scan-to-scan scatter once there are enough scans
    rep[sex] = {'n': len(d), 'sd_single': float(np.std(d) / math.sqrt(2)), 'robust_single': float(1.4826 * np.median(np.abs(d - np.median(d))) / math.sqrt(2)),
                'median_abs_diff': float(np.median(np.abs(d)))}
    print('repeat', sex, rep[sex])
RES['repeat'] = rep
for sex in 'mf': CAL[sex]['rep'] = round(rep[sex]['robust_single'], 2)
json.dump(CAL, open(os.path.join(HERE, 'calib3.json'), 'w'), indent=1)
json.dump({'res': RES, 'cal': CAL, 'n': {'train': sum(1 for r in NH if r['cycle'] != '2017'), 'test': sum(1 for r in NH if r['cycle'] == '2017'), 'test_m': sum(1 for r in NH if r['cycle'] == '2017' and r['sex'] == 'm'), 'test_f': sum(1 for r in NH if r['cycle'] == '2017' and r['sex'] == 'f'), 'fis': len(FIS), 'bodym_pairs': len(BM), 'bodym_ok': sum(1 for x in BM if x.get('full', {}).get('waist'))}}, open(os.path.join(HERE, 'results3.json'), 'w'))
print(json.dumps(CAL, indent=1))
