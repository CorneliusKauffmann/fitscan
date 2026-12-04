"""Would the upper-arm circumference help for muscular men? NHANES DXA, men 18-59: v3 features vs v3 + ln(arm).
Train 2011-2016, test 2017-18. Also: the user's profile (189 cm, 80 kg, 28 y, waist 89) at several arm sizes."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
R = [r for r in json.load(open(os.path.join(HERE, 'ref_nhanes2.json'))) if r['sex'] == 'm' and 18 <= r['age'] <= 59 and r['arm']]
def X(r, arm):
    h, w, W = r['height'], r['weight'], r['waist']
    x = [1, r['age'], math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]
    return x + ([math.log(r['arm'])] if arm else [])
tr = [r for r in R if r['cycle'] != '2017']; te = [r for r in R if r['cycle'] == '2017']
y = lambda S: np.array([r['bf'] for r in S])
for arm in (False, True):
    A = np.array([X(r, arm) for r in tr]); b = np.linalg.lstsq(A, y(tr), rcond=None)[0]
    p = np.array([X(r, arm) for r in te]) @ b; e = p - y(te)
    lean = y(te) < 20
    print(f"{'v3 + Arm' if arm else 'v3      '}: test n {len(te)} MAE {np.mean(np.abs(e)):.2f}  | DEXA<20 %: bias {np.mean(e[lean]):+.2f} MAE {np.mean(np.abs(e[lean])):.2f} (n {lean.sum()})")
    if arm:
        print('   coefficient ln(arm):', round(b[-1], 2))
        u = {'height': 189, 'weight': 80, 'age': 28, 'waist': 89}
        print('   user, arm 30/32/34/36/38 cm:', [round(float(np.array(X({**u, 'arm': a}, True)) @ b), 1) for a in (30, 32, 34, 36, 38)])
    else:
        print('   user (no arm):', round(float(np.array(X({'height': 189, 'weight': 80, 'age': 28, 'waist': 89}, False)) @ b), 1))
arm = np.array([r['arm'] for r in R]); print('arm circumference men: median', np.median(arm), 'p90', np.percentile(arm, 90), 'p97', np.percentile(arm, 97))
