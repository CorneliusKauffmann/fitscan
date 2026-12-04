"""Ellipse from MEDIAN widths/depths over a broad band, with only a constant factor (sensitivity stays 1 – a real
waist change shows in full, nobody is pulled toward the average)."""
import math, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'compact.py'), encoding='utf-8').read().split("summary('A jetzt")[0])
for name, fn in (('A', lambda x: ell(x['F']['wMin'], x['F']['dAt'])), ('ellD', lambda x: ell(x['F']['wMed'], x['F']['dMed'])),
                 ('ellM', lambda x: ell(x['F']['wMean'], x['F']['dMean']))):
    k = math.exp(np.median([math.log(x['tWaist'] / fn(x)) for x in rows]))
    fs = {sex: round(math.exp(np.median([math.log(x['tWaist'] / fn(x)) for x in rows if x['sex'] == sex])), 4) for sex in 'mf'}
    summary(f'{name} fix ×{k:.3f} (m {fs["m"]}, f {fs["f"]})', [fn(x) * k for x in rows])
