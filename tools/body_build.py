"""Builds the body figure assets body/m.bin and body/f.bin from the MakeHuman base mesh and targets (CC0,
https://github.com/makehumancommunity/makehuman, makehuman/data). Usage: python tools/body_build.py <folder with the
MakeHuman files> – base.obj, default.mhskel, default_weights.mhw and the macro targets (see NEED below).

Per sex: a young adult with ideal proportions (the three ethnic targets averaged), stood naturally (legs a little closer,
arms nearer the body), plus five deltas – muscle average/max × weight min/average/max – that the app blends per vertex.
And a soft map of the 14 muscle groups (gymex.js GX_MU order), up to three per vertex, from the skeleton weights.

File (little endian): 'FSB2', u32 vertices, u32 triangles, u32 deltas, f32 scale, f32 marks[8] (heights: hip joint,
crotch, knee, navel, under the chest, armpit, shoulder, top of the head), i16 base[v*3], i16 delta[d][v*3],
u16 index[t*3], u8 muscle id[v*3] (255: none), u8 muscle weight[v*3], u8 part[v] (0 torso and legs, 1 eye, 2 head,
neck, arms and hands – no clothes there)."""
import json, math, os, struct, sys
import numpy as np

SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'body')
MU = ['chest', 'back', 'traps', 'lowback', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hams', 'glutes', 'calves', 'adductors', 'abs']
CORNERS = [('averagemuscle', 'minweight'), ('maxmuscle', 'minweight'), ('maxmuscle', 'averageweight'), ('averagemuscle', 'maxweight'), ('maxmuscle', 'maxweight')]
KEEP = {'body', 'helper-l-eye', 'helper-r-eye'}

def read_obj(p):
    V, F, g = [], [], None
    for l in open(p):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f ') and g in KEEP: F.append(([int(x.split('/')[0]) - 1 for x in l.split()[1:]], g))
    return np.array(V), F

def read_target(name, n):
    D = np.zeros((n, 3))
    p = os.path.join(SRC, name)
    for l in open(p):
        if l[:1].isdigit():
            a = l.split(); D[int(a[0])] = [float(a[1]), float(a[2]), float(a[3])]
    return D

V0, F = read_obj(os.path.join(SRC, 'base.obj')); N = len(V0)
skel = json.load(open(os.path.join(SRC, 'default.mhskel')))
W = json.load(open(os.path.join(SRC, 'default_weights.mhw')))['weights']
bw = {}  # bone -> dense weights
for b, lst in W.items():
    a = np.zeros(N)
    for i, w in lst: a[i] = w
    bw[b] = a
bones = skel['bones']

def joint(V, name): return V[skel['joints'][name]].mean(0)

def rot_z(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def rot_x(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])

# the stance: rotations of a few bones about their head joint (the children follow)
POSE = {'upperleg01.L': rot_z(-4.5), 'upperleg01.R': rot_z(4.5),
        'upperarm01.L': rot_z(-26.0), 'upperarm01.R': rot_z(26.0),
        'lowerarm01.L': rot_x(22.0) @ rot_z(-4.0), 'lowerarm01.R': rot_x(22.0) @ rot_z(4.0)}

def rot_axis(n, deg):
    n = n / np.linalg.norm(n); a = math.radians(deg); K = np.array([[0, -n[2], n[1]], [n[2], 0, -n[0]], [-n[1], n[0], 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
# the fingers bend a little, as in a relaxed hand (about the normal of each finger's plane)
CURL = {1: (6, 6, 4), 2: (12, 16, 10), 3: (14, 18, 12), 4: (16, 20, 14), 5: (18, 22, 16)}

def finger_rot(V, b):
    f, k = b.split('-')[0][6:], b.split('-')[1].split('.')[0]
    a, c, d = (joint(V, j) for j in skel['planes'][bones[b]['rotation_plane']])
    return rot_axis(np.cross(c - a, d - a), CURL[int(f)][int(k) - 1] * FSIGN)
FSIGN = -1

def transforms(V):
    T = {}
    def get(b):
        if b in T: return T[b]
        par = bones[b]['parent']
        R0, t0 = get(par) if par else (np.eye(3), np.zeros(3))
        Rb = POSE.get(b)
        if Rb is None and b.startswith('finger'): Rb = finger_rot(V, b)
        if Rb is not None:
            h = joint(V, bones[b]['head']); R = Rb
            # local rotation about the (rest) head joint, then the parent's transform
            Rl, tl = R, h - R @ h
            R0, t0 = R0 @ Rl, R0 @ tl + t0
        T[b] = (R0, t0); return T[b]
    for b in bones: get(b)
    return T

def pose(V, T, D=None):
    """Linear blend skinning with the rest-pose joints of V; D: also turn these deltas along."""
    P = np.zeros_like(V); Q = None if D is None else np.zeros_like(D); tot = np.zeros(N)
    for b, w in bw.items():
        if b not in T or not w.any(): continue
        R, t = T[b]; m = w > 0
        P[m] += w[m, None] * (V[m] @ R.T + t)
        if D is not None: Q[m] += w[m, None] * (D[m] @ R.T)
        tot += w
    rest = np.clip(1 - tot, 0, 1)
    P += rest[:, None] * V
    if D is not None: Q += rest[:, None] * D
    return P, Q

# ---------- the mesh we keep ----------
used = sorted({i for f, g in F for i in f}); remap = {o: n for n, o in enumerate(used)}; n = len(used)
tris, part = [], np.zeros(n, np.uint8)
for f, g in F:
    q = [remap[i] for i in f]
    tris += [[q[0], q[1], q[2]]] + ([[q[0], q[2], q[3]]] if len(q) == 4 else [])
    if g != 'body':
        for i in q: part[i] = 1
tris = np.array(tris, np.uint32)

def normals(P, I):
    a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; fn = np.cross(b - a, c - a); Nn = np.zeros_like(P)
    for k in range(3): np.add.at(Nn, I[:, k], fn)
    return Nn / (np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-12)

# neighbours, for smoothing the muscle map
nb = [set() for _ in range(n)]
for a, b, c in tris: nb[a] |= {b, c}; nb[b] |= {a, c}; nb[c] |= {a, b}
nb = [np.array(sorted(s)) for s in nb]

def smooth(A, it):
    for _ in range(it): A = 0.5 * A + 0.5 * np.array([A[s].mean(0) if len(s) else A[i] for i, s in enumerate(nb)])
    return A

# ---------- the muscle map, from the neutral mesh ----------
Vn = V0[used]; Nn = normals(Vn, tris)
B = lambda *names: sum(bw[x][used] for x in names if x in bw)
LR = lambda name: B(name + '.L', name + '.R')
ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
front = ss(-0.35, 0.35, Nn[:, 2]); back = 1 - front; up = ss(0.25, 0.7, Nn[:, 1])
side = ss(0.55, 0.85, np.abs(Nn[:, 0]))
inner = ss(0.15, 0.55, -np.sign(Vn[:, 0]) * Nn[:, 0])
arm, fore, leg, shin = LR('upperarm01') + LR('upperarm02'), LR('lowerarm01') + LR('lowerarm02') + 0.5 * LR('wrist'), LR('upperleg01') + LR('upperleg02'), LR('lowerleg01') + LR('lowerleg02')
s1, s2, s3, s4, s5 = B('spine01'), B('spine02'), B('spine03'), B('spine04'), B('spine05')
clav, neck, pelv = LR('clavicle'), B('neck01', 'neck02'), LR('pelvis')
M = np.zeros((n, 14))
M[:, 0] = front * (1 - side) * (s1 + 0.55 * s2 + LR('breast') + 0.5 * clav * (1 - up))      # chest
M[:, 1] = (back + side * front) * (0.55 * s1 + s2 + s3 + 0.3 * s4)                          # back (lats)
M[:, 2] = back * (neck + 0.45 * s1) + clav * (up + back * 0.6)                              # traps
M[:, 3] = back * (1 - side) * (0.7 * s4 + s5)                                               # lower back
M[:, 4] = LR('shoulder01')                                                                  # shoulders
M[:, 5] = arm * front; M[:, 6] = arm * back                                                 # biceps, triceps
M[:, 7] = fore                                                                              # forearms
M[:, 8] = leg * front * (1 - inner); M[:, 9] = leg * back * (1 - inner)                     # quads, hams
M[:, 10] = back * pelv + 0.35 * back * leg * ss(-1.6, -0.6, Vn[:, 1])                       # glutes
M[:, 11] = shin                                                                             # calves
M[:, 12] = leg * inner                                                                      # adductors
M[:, 13] = front * (1 - side * 0.6) * (0.45 * s2 + s3 + s4 + 0.8 * s5)                      # abs
M[part == 1] = 0
part[(part == 0) & (arm + fore + LR('wrist') + LR('shoulder01') * 0.6 + B('head', 'neck01', 'neck02', 'neck03', 'jaw') + sum(bw[b][used] for b in bw if any(x in b for x in ('finger', 'metacarpal', 'thumb'))) > 0.5)] = 2
M = smooth(M, 3)
tot = M.sum(1); M[tot > 1] /= tot[tot > 1, None]
order = np.argsort(-M, axis=1)[:, :3]; mids = np.where(np.take_along_axis(M, order, 1) > 0.02, order, 255).astype(np.uint8)
mw = np.round(np.clip(np.take_along_axis(M, order, 1), 0, 1) * 255).astype(np.uint8); mw[mids == 255] = 0

# ---------- per sex: the shapes ----------
os.makedirs(OUT, exist_ok=True)
for sex, g in (('m', 'male'), ('f', 'female')):
    Bg = V0 + sum(read_target(f'{e}-{g}-young.target', N) for e in ('african', 'asian', 'caucasian')) / 3
    corner = lambda mu, w: read_target(f'universal-{g}-young-{mu}-{w}.target', N) + read_target(f'{g}-young-{mu}-{w}-idealproportions.target', N)
    Daa = corner('averagemuscle', 'averageweight'); Bg = Bg + Daa
    T = transforms(Bg)
    P, _ = pose(Bg, T)
    Ds = [pose(Bg, T, corner(mu, w) - Daa)[1] for mu, w in CORNERS]
    Pf = P; P, Ds = P[used], [d[used] for d in Ds]
    # stand on the floor
    y0 = P[:, 1].min(); P = P - np.array([0, y0, 0])
    J = lambda nm: joint(Pf, nm)[1] - y0
    body = P[part == 0]; mid = body[np.abs(body[:, 0]) < 0.25]
    crotch = mid[mid[:, 1] < J('upperleg01.L____head') + 0.5][:, 1].min()
    navel = J('spine04____head')
    marks = [J('upperleg01.L____head'), crotch, J('lowerleg01.L____head'), navel, J('breast.L____head') - 0.9, J('upperarm01.L____head') - 0.55, J('upperarm01.L____head'), P[:, 1].max()]
    print(sex, 'marks', [round(x, 2) for x in marks])
    sc = max(np.abs(P).max(), *(np.abs(d).max() for d in Ds)) / 32000
    q = lambda a: np.round(a / sc).astype('<i2')
    with open(os.path.join(OUT, f'{sex}.bin'), 'wb') as fo:
        fo.write(b'FSB2' + struct.pack('<IIIf', n, len(tris), len(Ds), sc) + struct.pack('<8f', *marks))
        fo.write(q(P).tobytes()); [fo.write(q(d).tobytes()) for d in Ds]
        fo.write(tris.astype('<u2').tobytes()); fo.write(mids.tobytes()); fo.write(mw.tobytes()); fo.write(part.tobytes())
    print(sex, n, 'vertices', len(tris), 'triangles', os.path.getsize(os.path.join(OUT, f'{sex}.bin')), 'bytes', 'height', round(P[:, 1].max(), 2))
