"""Why does the app's band differ from the Python band? Per item: Python (profiles.json) vs app (res_bodym_v4.json).
And the men's everyday pairs with the largest body-fat gap: old vs new waists."""
import json, os, sys, math, collections
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'compact.py'), encoding='utf-8').read().split("summary('A jetzt")[0])
KS = {'m': 1.0197, 'f': 0.9909}
py = {(x['set'], x['sid'], x['tWaist'], round(x['height'], 1)): x for x in rows}
NEW = json.load(open(os.path.join(HERE, 'res_bodym_v4.json'))); OLD = {(x['set'], x['sid'], x['rep']): x for x in json.load(open(os.path.join(HERE, 'res_bodym.json')))}
P = json.load(open(os.path.join(HERE, 'profiles.json')))['items']; pk = {(x['set'], x['sid'], x['rep']): x for x in P}
d = []
for x in NEW:
    k = (x['set'], x['sid'], x['rep']); f = x.get('full', {})
    if not f.get('waist') or k not in pk or pk[k].get('fail'): continue
    q = pk[k]; cm = q['height'] / q['fLen']
    W = np.array([np.nan if v is None else v * cm for v in q['W']]); D = np.array([np.nan if v is None else v * cm for v in q['Dp']])
    s1 = (T >= 0.45 - 1e-9) & (T <= 0.85 + 1e-9); s2 = (T >= 0.45 - 1e-9) & (T <= 0.95 + 1e-9)
    pyw = ell(np.nanmedian(W[s1]), np.nanmedian(D[s2])) * KS[x['sex']]
    d.append((math.log(f['waist'] / pyw), k, f['waistW'], np.nanmedian(W[s1]), f['waistD'], np.nanmedian(D[s2])))
r = np.array([a[0] for a in d]); print(f'app / Python: n={len(r)} Median {100 * np.median(r):+.2f} %, |Abw.| 90 % {100 * np.percentile(np.abs(r), 90):.2f} %, max {100 * np.abs(r).max():.1f} %')
for a in sorted(d, key=lambda a: -abs(a[0]))[:5]: print('   ', a[1], f'app W {a[2]:.1f} D {a[4]:.1f} | py W {a[3]:.1f} D {a[5]:.1f}')
by = collections.defaultdict(dict)
for x in NEW:
    if x['set'] == 'testB' and x['sex'] == 'm' and x.get('full', {}).get('waist'): by[x['sid']][x['rep']] = x
pr = sorted([(abs(v[0]['full']['bf'] - v[1]['full']['bf']), s, v) for s, v in by.items() if 0 in v and 1 in v], key=lambda a: -a[0])[:6]
print('größte Körperfett-Abstände, Männer Alltag (neu):')
for g, s, v in pr:
    o0, o1 = OLD.get(('testB', s, 0), {}).get('full', {}), OLD.get(('testB', s, 1), {}).get('full', {})
    print(f'   {s[:8]} Δ {g:.1f} Pkt | neu Taille {v[0]["full"]["waist"]:.1f} / {v[1]["full"]["waist"]:.1f} (W {v[0]["full"]["waistW"]:.1f}/{v[1]["full"]["waistW"]:.1f}, D {v[0]["full"]["waistD"]:.1f}/{v[1]["full"]["waistD"]:.1f})'
          f' | alt {o0.get("waist", 0):.1f} / {o1.get("waist", 0):.1f} bf {o0.get("bf", 0):.1f}/{o1.get("bf", 0):.1f} | wahr {v[0]["tWaist"]:.1f}, {v[0]["height"]:.0f} cm {v[0]["weight"]:.0f} kg')
