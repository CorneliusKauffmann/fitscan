"""Builds the reference tables as JSON.
 ref_fisher.json – 252 men (Johnson/Fisher, StatLib) + 184 women (JSDSE 2021): underwater weighing (Siri), neck/abdomen/hip.
 ref_nhanes.json – NHANES 2011–2018, adults 18–59: DXA total % fat, waist, hip (2017–18 only), height, weight, age, sex.
SAS XPORT v5 is read by a small reader below (no pandas on this machine)."""
import csv, json, os, struct, sys, math
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data')

def ibm(b):
    if b[0] in (0x2E, 0x5F) or 0x41 <= b[0] <= 0x5A and not any(b[1:]): return None   # SAS missing values
    if not any(b): return 0.0
    b = b + bytes(8 - len(b)); sign = -1 if b[0] & 0x80 else 1; exp = (b[0] & 0x7F) - 64
    return sign * int.from_bytes(b[1:], 'big') / 2 ** 56 * 16 ** exp

def xpt(path, want):
    s = open(path, 'rb').read(); i = s.index(b'HEADER RECORD*******NAMESTR HEADER RECORD!!!!!!!')
    nvar = int(s[i + 54:i + 58]); p = i + 80; vars_ = []
    for k in range(nvar):
        r = s[p + 140 * k:p + 140 * (k + 1)]
        ntype, _, nlng, _ = struct.unpack('>hhhh', r[:8]); name = r[8:16].decode().strip(); npos = struct.unpack('>i', r[84:88])[0]
        vars_.append((name, ntype, nlng, npos))
    p += 140 * nvar; p += (80 - p % 80) % 80
    j = s.index(b'HEADER RECORD*******OBS     HEADER RECORD!!!!!!!', p) + 80
    L = sum(v[2] for v in vars_); idx = {v[0]: v for v in vars_}; rows = []
    n = (len(s) - j) // L
    for k in range(n):
        rec = s[j + k * L:j + (k + 1) * L]
        if not rec.strip(b' '): continue
        row = {}
        for w in want:
            name, t, ln, pos = idx[w]; raw = rec[pos:pos + ln]
            row[w] = ibm(raw) if t == 1 else raw.decode('latin1').strip()
        rows.append(row)
    return rows

# --- Fisher/Johnson + women (underwater weighing)
fis = []
for r in csv.DictReader(open(os.path.join(D, 'kext', 'BodyFat - Extended.csv'), encoding='utf-8')):
    x = {k: float(r[k]) for k in ['BodyFat', 'Age', 'Weight', 'Height', 'Neck', 'Abdomen', 'Hip']}
    h = x['Height'] * 100
    if not (2 <= x['BodyFat'] <= 55 and 140 <= h <= 210): continue          # known bad rows (height 74 cm, 0 % fat)
    fis.append({'sex': 'f' if r['Sex'] == 'F' else 'm', 'bf': x['BodyFat'], 'age': x['Age'], 'weight': x['Weight'], 'height': round(h, 1), 'neck': x['Neck'], 'waist': x['Abdomen'], 'hip': x['Hip']})
json.dump(fis, open(os.path.join(HERE, 'ref_fisher.json'), 'w'))
print('fisher:', len(fis), 'm', sum(r['sex'] == 'm' for r in fis), 'f', sum(r['sex'] == 'f' for r in fis))

# --- NHANES
nh = []
for cyc, yr in [('G', '2011'), ('H', '2013'), ('I', '2015'), ('J', '2017')]:
    demo = {r['SEQN']: r for r in xpt(os.path.join(D, f'DEMO_{cyc}.XPT'), ['SEQN', 'RIAGENDR', 'RIDAGEYR'])}
    bmx_vars = ['SEQN', 'BMXWT', 'BMXHT', 'BMXWAIST'] + (['BMXHIP'] if cyc == 'J' else [])
    bmx = {r['SEQN']: r for r in xpt(os.path.join(D, f'BMX_{cyc}.XPT'), bmx_vars)}
    dxx = xpt(os.path.join(D, f'DXX_{cyc}.XPT'), ['SEQN', 'DXDTOPF', 'DXAEXSTS'] if cyc != 'G' or True else [])
    n0 = 0
    for r in dxx:
        q = r['SEQN']; d, b = demo.get(q), bmx.get(q)
        if not d or not b: continue
        bf = r['DXDTOPF']; age = d['RIDAGEYR']
        if bf is None or age is None or age < 18 or r.get('DXAEXSTS') not in (1, 1.0): continue
        if None in (b['BMXWT'], b['BMXHT'], b['BMXWAIST']): continue
        nh.append({'cycle': yr, 'sex': 'm' if d['RIAGENDR'] == 1 else 'f', 'bf': round(bf, 1), 'age': age, 'weight': b['BMXWT'], 'height': b['BMXHT'], 'waist': b['BMXWAIST'], 'hip': b.get('BMXHIP')})
        n0 += 1
    print('nhanes', yr, n0)
json.dump(nh, open(os.path.join(HERE, 'ref_nhanes.json'), 'w'))
print('nhanes total', len(nh), 'with hip', sum(1 for r in nh if r['hip']))
