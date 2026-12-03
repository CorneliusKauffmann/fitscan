"""Downloads BodyM silhouettes (front + left side) for the test sets: up to 2 photos per subject.
BodyM © Amazon, CC BY-NC 4.0, https://registry.opendata.aws/bodym (used here for non-commercial validation only)."""
import csv, os, sys, urllib.request, concurrent.futures as cf, collections
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data', 'bodym'); os.makedirs(os.path.join(D, 'img'), exist_ok=True)
U = 'https://amazon-bodym.s3.us-west-2.amazonaws.com/'
jobs = []
for s in ['testA', 'testB']:
    per = collections.defaultdict(list)
    for r in csv.DictReader(open(os.path.join(D, f'{s}_subject_to_photo_map.csv'))): per[r['subject_id']].append(r['photo_id'])
    for sid, ps in per.items():
        for pid in ps[:2]:
            for kind, sub in (('f', 'mask'), ('s', 'mask_left')): jobs.append((f'{U}{s}/{sub}/{pid}.png', os.path.join(D, 'img', f'{pid}_{kind}.png')))
def get(j):
    url, dst = j
    if os.path.exists(dst) and os.path.getsize(dst) > 500: return 0
    for _ in range(3):
        try: open(dst, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'fitscan-validation/1.0'}), timeout=30).read()); return 1
        except Exception: pass
    return -1
with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(get, jobs))
print(len(jobs), 'files,', res.count(1), 'downloaded,', res.count(-1), 'failed')
