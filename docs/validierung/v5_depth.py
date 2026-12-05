"""Where does the difference between two scans of one person come from? BodyM, 504 photo sets, 151 people with two sets.
1. the app's waist (v4): error against the 3D-scan waist, and how far two photo sets of one person are apart - for the
   circumference, the front width and the side depth; how much the landmarks move between the two sets
2. the side depth against the width: its ratio on good photos, which of two disagreeing photo sets is the wrong one,
   the error by how far the ratio is from the expected one, and what limiting the depth to the expected ratio does
Log of the run: v5_depth.log."""
import collections, numpy as np, sys
from v5_lib import items, cur, ell, band, FR, evaluate
sys.stdout.reconfigure(encoding='utf-8')
print(len(items), 'photo sets')
evaluate('App v4', cur)
# landmark jitter between the two photo pairs of a person
by = collections.defaultdict(list)
for r in items: by[(r['set'], r['sid'])].append(r)
for st in ('testA', 'testB'):
    pr = [v for (s, _), v in by.items() if s == st and len(v) == 2]
    for key in ('sh', 'hip', 'knee', 'heel', 'nose'):
        d = np.array([a[key] - b[key] for a, b in pr]); print('  %s %-5s Abstand zwischen 2 Aufnahmen: med |d| %.4f  90%% %.4f  (Anteil Körperlänge)   Mittel %.3f SD über Personen %.3f' % (st, key, np.median(np.abs(d)), np.percentile(np.abs(d), 90), np.mean([a[key] for a, b in pr]), np.std([a[key] for a, b in pr])))
    d = np.array([np.log(a['fLen'] / a['sLen']) - np.log(b['fLen'] / b['sLen']) for a, b in pr]); print('  %s fLen/sLen diff med %.3f 90%% %.3f' % (st, np.median(np.abs(d)), np.percentile(np.abs(d), 90)))

rows = []
for r in items:
    w, d = cur(r)
    if np.isnan(w) or np.isnan(d): continue
    r['Wc'], r['Dc'] = w * r['height'], d * r['height']; r['bmi'] = r['weight'] / (r['height'] / 100) ** 2; rows.append(r)
K = {'m': 1.038, 'f': 1.009}
for r in rows: r['C'] = ell(r['Wc'], r['Dc']) * K[r['sex']]; r['e'] = np.log(r['C'] / r['tWaist']); r['rt'] = r['Dc'] / r['Wc']
print('D/W ratio:')
for st in ('testA', 'testB'):
    for sex in 'mf':
        s = [r for r in rows if r['set'] == st and r['sex'] == sex]; rt = np.array([r['rt'] for r in s]); b = np.array([r['bmi'] for r in s])
        A = np.c_[np.ones(len(s)), np.log(b)]; co = np.linalg.lstsq(A, np.log(rt), rcond=None)[0]; res = np.log(rt) - A @ co
        print('  %s %s n=%d  D/W median %.3f  5-95%% %.3f-%.3f | ln(D/W) = %.3f + %.3f ln BMI, Rest-SD %.3f' % (st, sex, len(s), np.median(rt), *np.percentile(rt, [5, 95]), co[0], co[1], res.std()))
# in pairs that disagree in depth: which one is nearer the truth?
by = collections.defaultdict(list)
for r in rows: by[(r['set'], r['sid'])].append(r)
for st in ('testA', 'testB'):
    pr = [v for (s, _), v in by.items() if s == st and len(v) == 2]
    big = [(a, b) if a['Dc'] > b['Dc'] else (b, a) for a, b in pr if abs(np.log(a['Dc'] / b['Dc'])) > 0.08]
    print('  %s Paare %d, davon Tiefe > 8 %% verschieden: %d | Fehler der Aufnahme mit GRÖSSERER Tiefe: Mittel %+.1f %%, mit kleinerer: %+.1f %% | |Fehler| größer %.1f kleiner %.1f' % (
        st, len(pr), len(big), np.mean([a['e'] for a, b in big]) * 100, np.mean([b['e'] for a, b in big]) * 100, np.mean([abs(a['e']) for a, b in big]) * 100, np.mean([abs(b['e']) for a, b in big]) * 100))
    bigw = [(a, b) if a['Wc'] > b['Wc'] else (b, a) for a, b in pr if abs(np.log(a['Wc'] / b['Wc'])) > 0.06]
    print('  %s          davon Breite > 6 %% verschieden: %d | Fehler größere Breite: %+.1f %%, kleinere: %+.1f %%' % (st, len(bigw), np.mean([a['e'] for a, b in bigw]) * 100, np.mean([b['e'] for a, b in bigw]) * 100))
# error vs truth as a function of the measured ratio's excess over the expected
ref = {}
for sex in 'mf':
    s = [r for r in rows if r['set'] == 'testA' and r['sex'] == sex]
    A = np.c_[np.ones(len(s)), np.log([r['bmi'] for r in s])]; ref[sex] = np.linalg.lstsq(A, np.log([r['rt'] for r in s]), rcond=None)[0]
for r in rows: r['ex'] = np.log(r['rt']) - (ref[r['sex']][0] + ref[r['sex']][1] * np.log(r['bmi']))
print('Fehler nach Überschuss des Verhältnisses D/W gegenüber dem erwarteten (aus gut-Fotos, BMI):')
for lo, hi in ((-1, -0.15), (-0.15, -0.07), (-0.07, 0), (0, 0.07), (0.07, 0.15), (0.15, 0.3), (0.3, 2)):
    s = [r for r in rows if r['set'] == 'testB' and lo <= r['ex'] < hi]
    if s: print('  Alltag ex %+.2f..%+.2f n=%3d  mittlerer Fehler Umfang %+5.1f %%  SD %.1f' % (lo, hi, len(s), np.mean([r['e'] for r in s]) * 100, np.std([r['e'] for r in s]) * 100))
def stats(name, fn):
    for st, lab in (('testA', 'gut'), ('testB', 'Alltag')):
        for sex in 'mf':
            s = [r for r in rows if r['set'] == st and r['sex'] == sex]; c = np.array([fn(r) for r in s]); tw = np.array([r['tWaist'] for r in s]); k = np.median(tw / c); e = np.log(c * k / tw)
            d = collections.defaultdict(list)
            for r, cc in zip(s, c): d[r['sid']].append(cc)
            dif = np.array([abs(np.log(v[0] / v[1])) for v in d.values() if len(v) == 2])
            print('  %-34s %-6s %s k=%.3f Fehler SD %4.1f |med| %4.1f | Paare med %4.1f 90%% %4.1f max %4.1f' % (name, lab, sex, k, e.std() * 100, np.median(abs(e)) * 100, np.median(dif) * 100, np.percentile(dif, 90) * 100, dif.max() * 100))
stats('heute', lambda r: ell(r['Wc'], r['Dc']))
for cap in (0.0, 0.05, 0.10):
    stats('Tiefe gedeckelt bei erwartet+%d%%' % (cap * 100), lambda r: ell(r['Wc'], min(r['Dc'], r['Wc'] * np.exp(ref[r['sex']][0] + ref[r['sex']][1] * np.log(r['bmi']) + cap))))
for lo, cap in ((0.10, 0.10), (0.07, 0.07), (0.05, 0.05)):
    stats('Tiefe in erwartet -%d/+%d%%' % (lo * 100, cap * 100), lambda r: ell(r['Wc'], np.clip(r['Dc'], r['Wc'] * np.exp(ref[r['sex']][0] + ref[r['sex']][1] * np.log(r['bmi']) - lo), r['Wc'] * np.exp(ref[r['sex']][0] + ref[r['sex']][1] * np.log(r['bmi']) + cap))))
stats('nur Breite (Tiefe = erwartet)', lambda r: ell(r['Wc'], r['Wc'] * np.exp(ref[r['sex']][0] + ref[r['sex']][1] * np.log(r['bmi']))))
