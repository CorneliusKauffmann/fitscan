"""My visual estimate vs the app (old / new) vs the DEXA model with the true (3D-scan) waist – age 35 for all (BodyM has no age)."""
import json, os, sys, math
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
ids = json.load(open(os.path.join(HERE, 'grid_ids.json'))); guess = json.load(open(os.path.join(HERE, 'my_guess.json')))['guess']
C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(sex, h, w, W, age=35):
    x = [1, age, math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]; return sum(a * b for a, b in zip(x, C3[sex]['b']))
k = lambda x: (x['set'], x['sid'], x['rep'])
OLD = {k(x): x for x in json.load(open(os.path.join(HERE, 'res_bodym.json')))}; NEW = {k(x): x for x in json.load(open(os.path.join(HERE, 'res_bodym_v4.json')))}
print(' #  Person                 | ich (Auge) | Modell mit wahrer Taille | App alt (Taille) | App neu (Taille)')
for i, (x, g) in enumerate(zip(ids, guess)):
    o, n = OLD.get(k(x), {}).get('full', {}), NEW.get(k(x), {}).get('full', {})
    ref = v3(x['sex'], x['height'], x['weight'], x['tWaist'])
    f = lambda r: f"{r['bf']:5.1f} ({r['waist']:5.1f} cm)" if r.get('bf') else '   –            '
    print(f"{i + 1:2}  {'Mann' if x['sex'] == 'm' else 'Frau'} {x['height']:.0f} cm {x['weight']:4.0f} kg     |   {g:4.0f}     |   {ref:5.1f} ({x['tWaist']:5.1f} cm)      | {f(o)} | {f(n)}")
