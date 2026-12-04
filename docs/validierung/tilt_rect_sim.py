"""Tilt compensation for the upper-body mirror scan: pinhole camera, body = vertical plane at distance D (mirror:
camera-to-mirror + mirror-to-body). Scale from the top of the head to the hip joints (upper-body mode). The phone is
tilted down by `pitch`; the app then rotates the picture back to an upright camera with the sensor's angle (`rect`,
may be off by a few degrees) and an assumed focal length (`f_assumed / f_true`, the true one is unknown in a browser).
Prints the waist error in % without and with compensation."""
import math, sys
sys.stdout.reconfigure(encoding="utf-8")
H, HIP, WAIST, W = 1.89, 1.89 * (1 - 0.505), 1.08, 0.30          # body: height, hip joints, waist height, waist width (m)
def cam(hc, D, pitch, f=1.0):
    th = math.radians(pitch)
    def p(x, h):   # world point (x right, height h) on the body plane → image (u, v), v downwards
        dy = h - hc; z = D * math.cos(th) - dy * math.sin(th); y = dy * math.cos(th) + D * math.sin(th)
        return f * x / z, -f * y / z
    return p
def rectify(u, v, pitch, f):
    # rotate the ray back by pitch (about the camera's x axis), project again
    th = math.radians(pitch); x, y, z = u / f, v / f, 1.0
    y2 = y * math.cos(th) + z * math.sin(th); z2 = -y * math.sin(th) + z * math.cos(th)
    return f * x / z2, f * y2 / z2
def waist_err(hc, D, pitch, rect=None, fk=1.0):
    p = cam(hc, D, pitch); pts = {'top': p(0, H), 'hip': p(0, HIP), 'l': p(-W / 2, WAIST), 'r': p(W / 2, WAIST)}
    if rect is not None: pts = {k: rectify(u, v, rect, fk) for k, (u, v) in pts.items()}
    scale = (H - HIP) / math.hypot(pts['hip'][0] - pts['top'][0], pts['hip'][1] - pts['top'][1])
    w = math.hypot(pts['r'][0] - pts['l'][0], pts['r'][1] - pts['l'][1]) * scale
    return 100 * (w / W - 1)
for name, hc, D in [('Spiegel, Handy auf Kopfhöhe (1,75 m), 0,5 m vor dem Spiegel', 1.75, 1.2), ('Spiegel, Handy über dem Kopf (1,95 m), 0,5 m vor dem Spiegel', 1.95, 1.2),
                    ('Spiegel, Handy auf Brusthöhe (1,45 m), 0,6 m vor dem Spiegel', 1.45, 1.3)]:
    print(name)
    for pitch in (0, 5, 10, 15, 20, 25, 30):
        raw = waist_err(hc, D, pitch)
        ok = waist_err(hc, D, pitch, pitch, 1.0)
        fk = ' '.join(f'{waist_err(hc, D, pitch, pitch, k):+5.1f}' for k in (0.6, 0.8, 1.25, 1.6))
        da = ' '.join(f'{waist_err(hc, D, pitch, pitch + d, 1.0):+5.1f}' for d in (-3, 3))
        print(f'   {pitch:2}°: ohne {raw:+5.1f} %  | entzerrt {ok:+5.1f} %  | Brennweite ×0,6/0,8/1,25/1,6: {fk}  | Winkel −3°/+3°: {da}')
