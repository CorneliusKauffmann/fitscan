"""Constants of model v5 and the input of the simulation (v5_sim.js). Log of the run: v5_consts.log.
NHANES 2011-2018 adults with DXA: the waist from weight, height and age (prior), the body-fat model fitted on tape waists
(training 2011-16, test 2017-18), the sport offset. BodyM: the camera factor with the depth limited to the expected ratio
(+-8 %), and the camera error split into what stays for a person and what changes from scan to scan.
Writes data/v5_sim_in.json. Needs v5_data.py and v5_profiles.py first."""
import json, os, sys, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FITSCAN_DATA') or os.path.join(HERE, 'data'); sys.path.insert(0, HERE)
src = open(os.path.join(HERE, 'prep_data.py'), encoding='utf-8').read().split('# --- Fisher/Johnson')[0]          # only the XPT reader
ns = {'__file__': os.path.join(HERE, 'prep_data.py')}; exec(compile(src, 'reader', 'exec'), ns); xpt = ns['xpt']
out = []
for cyc, yr in [('G', '2011'), ('H', '2013'), ('I', '2015'), ('J', '2017')]:
    demo = {r['SEQN']: r for r in xpt(os.path.join(DATA, f'DEMO_{cyc}.XPT'), ['SEQN', 'RIAGENDR', 'RIDAGEYR'])}
    bmx = {r['SEQN']: r for r in xpt(os.path.join(DATA, f'BMX_{cyc}.XPT'), ['SEQN', 'BMXWT', 'BMXHT', 'BMXWAIST'])}
    paq = {r['SEQN']: r for r in xpt(os.path.join(DATA, f'PAQ_{cyc}.XPT'), ['SEQN', 'PAQ650', 'PAQ655'])}
    n = 0
    for r in xpt(os.path.join(DATA, f'DXX_{cyc}.XPT'), ['SEQN', 'DXDTOPF', 'DXAEXSTS']):
        q = r['SEQN']; d, b = demo.get(q), bmx.get(q)
        if not d or not b or r['DXDTOPF'] is None or r.get('DXAEXSTS') not in (1, 1.0): continue
        age = d['RIDAGEYR']
        if age is None or age < 18 or None in (b['BMXWT'], b['BMXHT'], b['BMXWAIST']): continue
        p = paq.get(q) or {}; vig = 1 if p.get('PAQ650') == 1 and (p.get('PAQ655') or 0) >= 3 and (p.get('PAQ655') or 0) <= 7 else 0
        out.append({'cycle': yr, 'sex': 'm' if d['RIAGENDR'] == 1 else 'f', 'bf': round(r['DXDTOPF'], 1), 'age': age, 'weight': b['BMXWT'], 'height': b['BMXHT'], 'waist': b['BMXWAIST'], 'vig': vig})
        n += 1
    print(yr, n)
NH = out; print('total', len(NH))
from v5_lib import items, cur, ell
A = lambda rs: np.array(rs, float)
def Xp(rs): return np.c_[np.ones(len(rs)), np.log(A([r['weight'] for r in rs])), np.log(A([r['height'] for r in rs])), A([r['age'] for r in rs])]
def Xb(rs, waist): h = A([r['height'] for r in rs]); wt = A([r['weight'] for r in rs]); return np.c_[np.ones(len(rs)), A([r['age'] for r in rs]), np.log(h), np.log(wt), np.log(waist), h / waist, wt / (h / 100) ** 2]
tr = {s: [r for r in NH if r['sex'] == s and r['cycle'] != '2017' and r['age'] <= 59] for s in 'mf'}
te = {s: [r for r in NH if r['sex'] == s and r['cycle'] == '2017' and r['age'] <= 59] for s in 'mf'}
out = {'prior': {}, 'model': {}, 'cam': {}}
for s in 'mf':
    y = np.log(A([r['waist'] for r in tr[s]])); co = np.linalg.lstsq(Xp(tr[s]), y, rcond=None)[0]; rt = np.log(A([r['waist'] for r in te[s]])) - Xp(te[s]) @ co
    out['prior'][s] = {'b': [round(float(v), 6) for v in co], 'sd': round(float(rt.std()), 4)}
    bf = A([r['bf'] for r in tr[s]]); cb = np.linalg.lstsq(Xb(tr[s], A([r['waist'] for r in tr[s]])), bf, rcond=None)[0]
    etr = np.clip(Xb(tr[s], A([r['waist'] for r in tr[s]])) @ cb, 3, 60) - bf; ete = np.clip(Xb(te[s], A([r['waist'] for r in te[s]])) @ cb, 3, 60) - A([r['bf'] for r in te[s]])
    vig = A([r['vig'] for r in tr[s]]) > 0; vte = A([r['vig'] for r in te[s]]) > 0; off = float(etr[vig].mean() - etr.mean())
    out['model'][s] = {'b': [round(float(v), 6) for v in cb], 'sd': round(float(ete.std()), 2), 'mae': round(float(np.mean(abs(ete))), 2), 'sport': round(off, 2)}
    print(s, 'Modell mit Maßband-Taille: Test SD %.2f |Fehler| %.2f Mittel %+.2f | Sport (%d von %d im Training): Fehler %+.2f über dem Mittel; Test: Sportler %+.2f -> mit Ausgleich %+.2f' % (
        ete.std(), np.mean(abs(ete)), ete.mean(), vig.sum(), len(vig), off, ete[vte].mean(), ete[vte].mean() - off))
# camera: depth limited to the expected ratio +-8 %; one factor per sex over all photos (median)
REF = {'m': (-0.853, 0.181), 'f': (-0.857, 0.190)}; CAP = 0.08
rows = []
for r in items:
    w, d = cur(r)
    if np.isnan(w) or np.isnan(d): continue
    sc = r['sLen'] / r['fLen']; d = d * sc if abs(sc - 1) > 0.15 else d
    W, D = w * r['height'], d * r['height']; bmi = r['weight'] / (r['height'] / 100) ** 2; ex = W * np.exp(REF[r['sex']][0] + REF[r['sex']][1] * np.log(bmi))
    r['c'] = ell(W, float(np.clip(D, ex * np.exp(-CAP), ex * np.exp(CAP)))); r['c0'] = ell(W, D); rows.append(r)
pools = {}
for s in 'mf':
    sel = [r for r in rows if r['sex'] == s]; k = float(np.median([r['tWaist'] / r['c'] for r in sel])); k0 = float(np.median([r['tWaist'] / r['c0'] for r in sel]))
    out['cam'][s] = {'kw': round(k, 3), 'ratio': list(REF[s])}
    for st, lab in (('testA', 'good'), ('testB', 'everyday')):
        by = collections.defaultdict(list); by0 = collections.defaultdict(list)
        for r in sel:
            if r['set'] == st: by[r['sid']].append(float(np.log(r['c'] * k / r['tWaist']))); by0[r['sid']].append(float(np.log(r['c0'] * k0 / r['tWaist'])))
        for name, b in (('new', by), ('old', by0)):
            al = A([x for v in b.values() for x in v]); pr = A([v for v in b.values() if len(v) == 2]); cov = float(np.mean((pr[:, 0] - al.mean()) * (pr[:, 1] - al.mean()))); dif = pr[:, 0] - pr[:, 1]
            pools[f'{name}|{s}|{lab}'] = {'mean': float(al.mean()), 'sdb': float(np.sqrt(max(cov, 0))), 'dif': [float(x) for x in dif], 'all': [float(x) for x in al]}
            print('  %s %s %-8s k=%.3f Fehler Mittel %+.1f %% SD %.1f %% | Person %.1f %% | Scan %.1f %% (robust %.1f %%) | Paare: med %.1f 90%% %.1f' % (name, s, lab, k if name == 'new' else k0, al.mean() * 100, al.std() * 100, np.sqrt(max(cov, 0)) * 100, dif.std() / np.sqrt(2) * 100, np.median(abs(dif)) / 0.6745 / np.sqrt(2) * 100, np.median(abs(dif)) * 100, np.percentile(abs(dif), 90) * 100))
print(json.dumps(out, indent=1))
json.dump({'consts': out, 'pools': pools, 'test': {s: te[s] for s in 'mf'}}, open(os.path.join(DATA, 'v5_sim_in.json'), 'w'))
