"""Grid of 8 BodyM people (front + side outline), labelled only with height and weight – to judge body fat by eye before
looking at any number. Picks a spread of BMIs, men and women, fixed seed. Writes grid.png and grid_ids.json."""
import json, os, csv, random
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, 'data', 'bodym'); IMG = os.path.join(D, 'clean')
P = [x for x in json.load(open(os.path.join(HERE, 'profiles.json')))['items'] if not x.get('fail') and x['rep'] == 0]
rnd = random.Random(5); rnd.shuffle(P)
pick = []
for sex in ('m', 'm', 'm', 'm', 'm', 'f', 'f', 'f'):
    want = len([q for q in pick if q['sex'] == sex])
    cand = sorted([x for x in P if x['sex'] == sex and x not in pick], key=lambda x: x['weight'] / (x['height'] / 100) ** 2)
    if sex == 'm': pick.append(cand[[5, len(cand) // 4, len(cand) // 2, 3 * len(cand) // 4, -6][want]])
    else: pick.append(cand[[8, len(cand) // 2, -8][want]])
H = 420; tiles = []
for i, x in enumerate(pick):
    f = Image.open(os.path.join(IMG, x['pid'] + '_f.png')).convert('L'); s = Image.open(os.path.join(IMG, x['pid'] + '_s.png')).convert('L')
    def crop(im):
        bb = im.point(lambda v: 255 if v > 127 else 0).getbbox(); im = im.crop(bb); return im.resize((max(1, int(im.width * H / im.height)), H))
    f, s = crop(f), crop(s); t = Image.new('RGB', (f.width + s.width + 40, H + 40), 'white')
    t.paste(Image.merge('RGB', [f.point(lambda v: 60 if v > 127 else 255), f.point(lambda v: 110 if v > 127 else 255), f.point(lambda v: 230 if v > 127 else 255)]), (10, 30))
    t.paste(Image.merge('RGB', [s.point(lambda v: 60 if v > 127 else 255), s.point(lambda v: 110 if v > 127 else 255), s.point(lambda v: 230 if v > 127 else 255)]), (f.width + 30, 30))
    ImageDraw.Draw(t).text((10, 6), f"#{i + 1} {'Mann' if x['sex'] == 'm' else 'Frau'} {x['height']:.0f} cm {x['weight']:.0f} kg", fill='black', font=ImageFont.load_default(16))
    tiles.append(t)
W = sum(t.width for t in tiles[:4]) + 30; G = Image.new('RGB', (max(W, sum(t.width for t in tiles[4:]) + 30), 2 * (H + 50)), 'white')
x0 = 0
for t in tiles[:4]: G.paste(t, (x0, 0)); x0 += t.width + 10
x0 = 0
for t in tiles[4:]: G.paste(t, (x0, H + 50)); x0 += t.width + 10
G.save(os.path.join(HERE, 'grid.png'))
json.dump([{k: x[k] for k in ('set', 'sid', 'rep', 'pid', 'sex', 'height', 'weight', 'tWaist')} for x in pick], open(os.path.join(HERE, 'grid_ids.json'), 'w'))
print('ok')
