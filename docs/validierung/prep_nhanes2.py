"""NHANES 2011-2018 adults 18-59 with DXA %fat and every body measurement the camera could see:
waist, upper-arm circumference (BMXARMC, all cycles), sagittal abdominal diameter (BMDAVSAD, supine, 2011-2016),
hip (BMXHIP, 2017-18 only), upper-leg and upper-arm length. Writes ref_nhanes2.json."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data')
import importlib.util
spec = importlib.util.spec_from_file_location('prep', os.path.join(HERE, 'prep_data.py'))
src = open(os.path.join(HERE, 'prep_data.py'), encoding='utf-8').read()
src = src.split('# --- Fisher/Johnson')[0]          # only the XPT reader
ns = {'__file__': os.path.join(HERE, 'prep_data.py')}; exec(compile(src, 'prep_data_reader', 'exec'), ns); xpt = ns['xpt']

out = []
for cyc, yr in [('G', '2011'), ('H', '2013'), ('I', '2015'), ('J', '2017')]:
    demo = {r['SEQN']: r for r in xpt(os.path.join(D, f'DEMO_{cyc}.XPT'), ['SEQN', 'RIAGENDR', 'RIDAGEYR', 'RIDRETH3'])}
    vs = ['SEQN', 'BMXWT', 'BMXHT', 'BMXWAIST', 'BMXARMC', 'BMXLEG', 'BMXARML'] + (['BMXHIP'] if cyc == 'J' else ['BMDAVSAD'])
    bmx = {r['SEQN']: r for r in xpt(os.path.join(D, f'BMX_{cyc}.XPT'), vs)}
    n = 0
    for r in xpt(os.path.join(D, f'DXX_{cyc}.XPT'), ['SEQN', 'DXDTOPF', 'DXAEXSTS']):
        q = r['SEQN']; d, b = demo.get(q), bmx.get(q)
        if not d or not b or r['DXDTOPF'] is None or r.get('DXAEXSTS') not in (1, 1.0): continue
        age = d['RIDAGEYR']
        if age is None or age < 18 or None in (b['BMXWT'], b['BMXHT'], b['BMXWAIST']): continue
        out.append({'cycle': yr, 'sex': 'm' if d['RIAGENDR'] == 1 else 'f', 'bf': round(r['DXDTOPF'], 1), 'age': age, 'weight': b['BMXWT'], 'height': b['BMXHT'],
                    'waist': b['BMXWAIST'], 'arm': b['BMXARMC'], 'sad': b.get('BMDAVSAD'), 'hip': b.get('BMXHIP'), 'leg': b['BMXLEG'], 'arml': b['BMXARML'], 'race': d['RIDRETH3']})
        n += 1
    print(yr, n)
json.dump(out, open(os.path.join(HERE, 'ref_nhanes2.json'), 'w'))
print('total', len(out), '| arm', sum(r['arm'] is not None for r in out), '| sad', sum(r['sad'] is not None for r in out), '| hip', sum(r['hip'] is not None for r in out))
