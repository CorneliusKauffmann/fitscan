"""1) What v3 gives a man like the user (80 kg, strength-trained) at different waists.
2) v3's systematic error by true body fat and for 'athletic' men (exact tape values, NHANES 2017–18 test).
3) Does a sport question help? NHANES PAQ: PAQ650 vigorous recreational activity (1 yes / 2 no), PAQ655 days per week,
   PAD660 minutes per day. Offset fitted on 2011–16, tested on 2017–18."""
import json, os, sys, math
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data')
src = open(os.path.join(HERE, 'prep_data.py'), encoding='utf-8').read().split('# --- Fisher/Johnson')[0]
ns = {'__file__': os.path.join(HERE, 'prep_data.py')}; exec(compile(src, 'reader', 'exec'), ns); xpt = ns['xpt']
C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(sex, age, h, w, W):
    x = [1, age, math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]; return sum(a * b for a, b in zip(x, C3[sex]['b']))

rows = []
for cyc, yr in [('G', '2011'), ('H', '2013'), ('I', '2015'), ('J', '2017')]:
    demo = {r['SEQN']: r for r in xpt(os.path.join(D, f'DEMO_{cyc}.XPT'), ['SEQN', 'RIAGENDR', 'RIDAGEYR'])}
    bmx = {r['SEQN']: r for r in xpt(os.path.join(D, f'BMX_{cyc}.XPT'), ['SEQN', 'BMXWT', 'BMXHT', 'BMXWAIST', 'BMXARMC'])}
    paq = {r['SEQN']: r for r in xpt(os.path.join(D, f'PAQ_{cyc}.XPT'), ['SEQN', 'PAQ650', 'PAQ655', 'PAD660'])}
    for r in xpt(os.path.join(D, f'DXX_{cyc}.XPT'), ['SEQN', 'DXDTOPF', 'DXAEXSTS']):
        q = r['SEQN']; d, b, pa = demo.get(q), bmx.get(q), paq.get(q, {})
        if not d or not b or r['DXDTOPF'] is None or r.get('DXAEXSTS') not in (1, 1.0): continue
        if d['RIDAGEYR'] is None or d['RIDAGEYR'] < 18 or None in (b['BMXWT'], b['BMXHT'], b['BMXWAIST']): continue
        vig = pa.get('PAQ650'); days = pa.get('PAQ655') if vig == 1 else 0
        rows.append(dict(cyc=yr, sex='m' if d['RIAGENDR'] == 1 else 'f', bf=r['DXDTOPF'], age=d['RIDAGEYR'], w=b['BMXWT'], h=b['BMXHT'], W=b['BMXWAIST'], arm=b['BMXARMC'],
                         vig=vig, days=days if days is not None and days <= 7 else None, mins=pa.get('PAD660')))
for r in rows: r['pred'] = v3(r['sex'], r['age'], r['h'], r['w'], r['W']); r['err'] = r['pred'] - r['bf']
print(len(rows), 'people with DXA and PAQ link')

print('\n1) v3 for a 30-year-old man, 80 kg (tape-exact waist):')
for h in (175, 180, 185):
    print(f'   {h} cm:', '  '.join(f'Taille {W}: {v3("m", 30, h, 80, W):4.1f} %' for W in (76, 80, 84, 88, 92, 96)))

te = [r for r in rows if r['cyc'] == '2017']
print('\n2) v3 error (estimate − DEXA) by true body fat, test 2017–18:')
for sex in 'mf':
    for lo, hi in ((0, 15), (15, 20), (20, 25), (25, 30), (30, 35), (35, 60)):
        e = [r['err'] for r in te if r['sex'] == sex and lo <= r['bf'] < hi]
        if len(e) > 15: print(f'   {sex} DEXA {lo:2}–{hi:2} %: n={len(e):4}  bias {np.mean(e):+5.1f}  MAE {np.mean(np.abs(e)):.1f}')
ath = [r for r in te if r['sex'] == 'm' and r['w'] / (r['h'] / 100) ** 2 >= 24 and r['W'] / r['h'] <= 0.5]
print(f'   men BMI ≥ 24 with waist/height ≤ 0.50 ("athletic"): n={len(ath)}  DEXA mean {np.mean([r["bf"] for r in ath]):.1f}  bias {np.mean([r["err"] for r in ath]):+.1f}  MAE {np.mean([abs(r["err"]) for r in ath]):.1f}')

print('\n3) sport question:')
for sex in 'mf':
    tr = [r for r in rows if r['cyc'] != '2017' and r['sex'] == sex and r['vig'] in (1, 2)]; ts = [r for r in te if r['sex'] == sex and r['vig'] in (1, 2)]
    grp = lambda r: 2 if r['vig'] == 1 and (r['days'] or 0) >= 3 else 1 if r['vig'] == 1 else 0
    off = {g: np.mean([r['err'] for r in tr if grp(r) == g]) for g in (0, 1, 2)}
    cnt = {g: sum(1 for r in tr if grp(r) == g) for g in (0, 1, 2)}
    print(f'   {sex}: mean error in training years – no vigorous sport {off[0]:+.2f} (n={cnt[0]}), 1–2 days {off[1]:+.2f} (n={cnt[1]}), ≥3 days {off[2]:+.2f} (n={cnt[2]})')
    base = np.mean([abs(r['err']) for r in ts]); new = np.mean([abs(r['err'] - off[grp(r)] + np.mean([off[grp(x)] for x in tr])) for r in ts])
    act = [r for r in ts if grp(r) == 2]
    print(f'      test MAE all {base:.2f} → with sport offset {new:.2f};  people ≥3 days: bias {np.mean([r["err"] for r in act]):+.2f} → {np.mean([r["err"] - off[2] + np.mean([off[grp(x)] for x in tr]) for r in act]):+.2f} (n={len(act)})')
