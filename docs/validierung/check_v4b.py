"""Like check_v4.py, but body fat for old AND new waist with the same model (v3, age 35, no sport)."""
import json, os, sys, math, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(x, W):
    h, w = x['height'], x['weight']; f = [1, 35, math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]; return sum(a * b for a, b in zip(f, C3[x['sex']]['b']))
k = lambda x: (x['set'], x['sid'], x['rep'])
o = {k(x): x for x in json.load(open(os.path.join(HERE, 'res_bodym.json')))}; n = {k(x): x for x in json.load(open(os.path.join(HERE, 'res_bodym_v4.json')))}
both = sorted({q for q, x in o.items() if x.get('full', {}).get('waist')} & {q for q, x in n.items() if x.get('full', {}).get('waist')})
for name, src in (('alt', o), ('neu', n)):
    for s in ('testA', 'testB'):
        for sex in 'mf':
            by = collections.defaultdict(dict)
            for q in both:
                if q[0] == s and src[q]['sex'] == sex: by[q[1]][q[2]] = src[q]
            pr = [(v[0], v[1]) for v in by.values() if 0 in v and 1 in v]
            db = np.array([abs(v3(a, a['full']['waist']) - v3(b, b['full']['waist'])) for a, b in pr])
            err = np.array([v3(src[q], src[q]['full']['waist']) - v3(src[q], src[q]['tWaist']) for q in both if q[0] == s and src[q]['sex'] == sex])
            print(f'{name} {"gut   " if s == "testA" else "Alltag"} {sex}: Körperfett-Fehler durch die Kamera |Mittel| {np.mean(np.abs(err)):.2f}  90 % {np.percentile(np.abs(err), 90):.1f} | 2. Fotopaar: Median {np.median(db):.1f}  90 % {np.percentile(db, 90):.1f}  max {db.max():.1f} Pkt')
