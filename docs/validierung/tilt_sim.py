"""Perspective: a phone tilted down (pitch) shrinks what is far below it more than what is near its height. The scale
comes from head-to-sole pixels, so a tilt changes the measured waist. Pinhole camera, body = vertical plane at distance
D (in a mirror: twice the distance to the mirror). Prints the waist error and what it does to a man's body fat (v3)."""
import math, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); C3 = json.load(open(os.path.join(HERE, 'calib3.json')))
def v3(h, w, W, age=30):
    x = [1, age, math.log(h), math.log(w), math.log(W), h / W, w / (h / 100) ** 2]; return sum(a * b for a, b in zip(x, C3['m']['b']))
def proj(hc, D, pitch, h):
    dy = h - hc; th = math.radians(pitch); z = D * math.cos(th) - dy * math.sin(th); y = dy * math.cos(th) + D * math.sin(th); return y / z, 1 / z
def waist_ratio(hc, D, pitch, H=1.80, hw=1.08):
    top, _ = proj(hc, D, pitch, H); bot, _ = proj(hc, D, pitch, 0.0); _, sw = proj(hc, D, pitch, hw)
    return (sw * 1.0) * H / (top - bot)        # measured / true (same unit width 1.0)
for name, hc, D in [('Spiegel, Handy auf Kopfhöhe, 1,2 m vor dem Spiegel', 1.65, 2.4), ('Spiegel, Handy auf Brusthöhe, 1,0 m vor dem Spiegel', 1.35, 2.0), ('Handy hingestellt auf Hüfthöhe, 2,5 m entfernt', 1.0, 2.5)]:
    print(name)
    for pitch in (0, 5, 10, 15, 20, 25):
        r = waist_ratio(hc, D, pitch); W = 82 * r
        print(f'   {pitch:2}° geneigt: Taille {100 * (r - 1):+5.1f} %  →  82 cm werden {W:5.1f} cm  →  Körperfett {v3(180, 80, W):4.1f} % statt {v3(180, 80, 82):4.1f} %')
