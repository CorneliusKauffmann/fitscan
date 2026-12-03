"""Does the BMI formula fail for athletic builds (heavy for their height but slim waist)?
Subgroup chosen on things the app knows (BMI >= 27 and waist/height < 0.5), not on the reference itself."""
import json, os, sys, numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'res_formulas.json'))); C = json.load(open(os.path.join(HERE, 'calib.json')))
def grp(r):
    b = r['weight'] / (r['height'] / 100) ** 2; whtr = r['waist'] / r['height']
    if b >= 27 and whtr < 0.5: return 'athletic'
    if b >= 25 and whtr < 0.53: return 'heavy-slim'
    return 'rest'
for ds in ['nhanes', 'fisher']:
    for sex in 'mf':
        rows = [r for r in R[ds] if r['sex'] == sex]
        for g in ['athletic', 'heavy-slim', 'rest']:
            rr = [r for r in rows if grp(r) == g]
            if len(rr) < 5: print(ds, sex, g, 'n', len(rr)); continue
            out = []
            for k in ['navy', 'rfm', 'bmi']:
                ok = [r for r in rr if r.get(k) is not None]
                if ok:
                    e = np.array([r[k] - C[sex]['bias'][k] - r['bf'] for r in ok]); out.append(f'{k} {e.mean():+5.1f}±{e.std():3.1f}')
            print(f'{ds:6} {sex} {g:10} n={len(rr):5} ref bf {np.mean([r["bf"] for r in rr]):4.1f} | ' + ' | '.join(out))
