"""Data for the v5 validation, into data/ (or FITSCAN_DATA): BodyM test silhouettes with their tables, and NHANES 2011-2018
(demographics, body measures, whole-body DXA, physical activity).
BodyM (c) Amazon, CC BY-NC 4.0, https://registry.opendata.aws/bodym - used for non-commercial validation only. NHANES: CDC/NCHS, public domain."""
import csv, os, urllib.request, concurrent.futures as cf, collections
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FITSCAN_DATA') or os.path.join(HERE, 'data')
B = os.path.join(DATA, 'bodym'); os.makedirs(os.path.join(B, 'img'), exist_ok=True)
def fetch(urls, dst, head=None):
    if os.path.exists(dst) and os.path.getsize(dst) > 500: return 0
    for u in urls:
        for _ in range(3):
            try:
                b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 validation'}), timeout=120).read()
                if head is None or b[:len(head)] == head: open(dst, 'wb').write(b); return 1
            except Exception: pass
    print('failed', dst); return -1
U = 'https://amazon-bodym.s3.us-west-2.amazonaws.com/'
for s in ['testA', 'testB']:
    for n in ['hwg_metadata', 'measurements', 'subject_to_photo_map']: fetch([f'{U}{s}/{n}.csv'], os.path.join(B, f'{s}_{n}.csv'))
jobs = []
for s in ['testA', 'testB']:
    per = collections.defaultdict(list)
    for r in csv.DictReader(open(os.path.join(B, f'{s}_subject_to_photo_map.csv'))): per[r['subject_id']].append(r['photo_id'])
    for sid, ps in per.items():
        for pid in ps[:2]:
            for kind, sub in (('f', 'mask'), ('s', 'mask_left')): jobs.append(([f'{U}{s}/{sub}/{pid}.png'], os.path.join(B, 'img', f'{pid}_{kind}.png')))
for yr, s in ((2011, 'G'), (2013, 'H'), (2015, 'I'), (2017, 'J')):
    for n in ('DEMO', 'BMX', 'DXX', 'PAQ'):
        jobs.append(([f'https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{yr}/DataFiles/{n}_{s}.xpt', f'https://wwwn.cdc.gov/Nchs/Nhanes/{yr}-{yr + 1}/{n}_{s}.XPT'], os.path.join(DATA, f'{n}_{s}.XPT'), b'HEADER'))
with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(lambda j: fetch(*j), jobs))
print(len(jobs), 'files,', res.count(1), 'downloaded,', res.count(-1), 'failed')
