"""The app's own code (bodyscan.js) on all BodyM pairs: old version (res_bodym.json, narrowest row) vs new (res_bodym_v4.json,
waist band + feet/scale checks). Waist error, the gap between the two photo pairs of a person (waist and body fat,
age 35), and how often the new checks wrongly reject a clean photo."""
import json, os, sys, math, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OLD = json.load(open(os.path.join(HERE, 'res_bodym.json'))); NEW = json.load(open(os.path.join(HERE, 'res_bodym_v4.json')))
key = lambda x: (x['set'], x['sid'], x['rep'])
o = {key(x): x for x in OLD}; n = {key(x): x for x in NEW}
okO = {k for k, x in o.items() if x.get('full', {}).get('waist')}; okN = {k for k, x in n.items() if x.get('full', {}).get('waist')}
print(f'gemessen: alt {len(okO)}, neu {len(okN)} von {len(NEW)};  neu abgelehnt, alt gemessen: {len(okO - okN)}  ', collections.Counter(n[k].get('fail') or n[k]['full'].get('fail') for k in okO - okN))
print('   Bilder mit verworfenen Einzelbildern (Füße/Maßstab):', sum(1 for k in okN if n[k]['full'].get('dropped')))
both = sorted(okO & okN)
for name, src in (('alt (schmalste Stelle)', o), ('neu (Taillenband)', n)):
    print(name)
    for s in ('testA', 'testB'):
        for sex in 'mf':
            e = np.array([math.log(src[k]['full']['waist'] / src[k]['tWaist']) for k in both if k[0] == s and src[k]['sex'] == sex])
            by = collections.defaultdict(dict)
            for k in both:
                if k[0] == s and src[k]['sex'] == sex: by[k[1]][k[2]] = src[k]
            pr = [(v[0], v[1]) for v in by.values() if 0 in v and 1 in v]
            dw = np.array([abs(math.log(a['full']['waist'] / b['full']['waist'])) for a, b in pr]); db = np.array([abs(a['full']['bf'] - b['full']['bf']) for a, b in pr])
            print(f'   {"gut   " if s == "testA" else "Alltag"} {sex}: n={len(e):3}  Taille mittel {100 * e.mean():+5.1f} %  Streuung {100 * e.std():4.1f} %  |'
                  f'  2. Fotopaar ({len(pr)} Pers.): Taille 90 % {100 * np.percentile(dw, 90):4.1f} %, Körperfett Median {np.median(db):.1f}  90 % {np.percentile(db, 90):.1f}  max {db.max():.1f} Pkt')
up = [k for k in okN if n[k].get('upper', {}).get('waist')]
e = np.array([math.log(n[k]['upper']['waist'] / n[k]['tWaist']) for k in up]); print(f'Oberkörper-Modus neu: n={len(e)} Taille mittel {100 * e.mean():+.1f} % Streuung {100 * e.std():.1f} %')
