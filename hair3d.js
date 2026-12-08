'use strict';
/* FitScan – hair for the 3D figure (body3d.js), so it looks a bit like you. Not photo-real: sculpted hair in the style of
   the figure – one smooth surface with soft strands and a sheen drawn by the shader.
   Built on the phone from the figure's own head, no files: the scalp is found by looking from the middle of the head in
   every direction (the outermost point of the mesh there, ears left out); a style is a thickness over the scalp up to
   a hairline, for longer styles a part that falls down from the sides and the back, a tube for the ponytail and a ball
   for the bun. Every hair point is tied to the nearest point of the body and moves with it, so the hair stays on the
   head and lies on the shoulders and the back however the body changes. Where it would go into the body, it is pushed
   out along the body's surface. */
const HAIR = (() => {
  const STYLES = [['none', 'Glatze'], ['buzz', 'Kurz rasiert'], ['short', 'Kurz'], ['quiff', 'Tolle'], ['curly', 'Locken'], ['afro', 'Afro'],
    ['pixie', 'Pixie'], ['bob', 'Bob'], ['long', 'Lang'], ['pony', 'Zopf'], ['bun', 'Dutt']];
  const COLORS = [['black', 'Schwarz', '#26211e'], ['dark', 'Dunkelbraun', '#3f2c22'], ['brown', 'Braun', '#62402b'], ['light', 'Hellbraun', '#8f6646'],
    ['dblond', 'Dunkelblond', '#a98a62'], ['blond', 'Blond', '#d8bb83'], ['platin', 'Platin', '#ece3cc'], ['red', 'Rot', '#a24a28'],
    ['grey', 'Grau', '#9c9a96'], ['pink', 'Rosa', '#e68fb4'], ['blue', 'Blau', '#5585e6']];
  const SKINS = [['porcelain', 'Porzellan', '#f3d8c6'], ['light', 'Hell', '#ebc0a1'], ['beige', 'Beige', '#dcaa86'], ['medium', 'Honig', '#c48f69'],
    ['olive', 'Oliv', '#a97a55'], ['brown', 'Braun', '#8a5b3d'], ['dark', 'Dunkel', '#64402b'], ['deep', 'Sehr dunkel', '#472d20']];
  const DEF = { m: { s: 'short', c: 'dark', k: 'light' }, f: { s: 'long', c: 'brown', k: 'light' } };
  const of = (h, sex) => {
    const d = DEF[sex === 'f' ? 'f' : 'm'];
    return { s: STYLES.some(x => x[0] === h?.s) ? h.s : d.s, c: COLORS.some(x => x[0] === h?.c) ? h.c : d.c, k: SKINS.some(x => x[0] === h?.k) ? h.k : d.k };
  };
  const rgb = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255);
  const hex = c => rgb((COLORS.find(x => x[0] === c) || COLORS[1])[2]), skin = k => rgb((SKINS.find(x => x[0] === k) || SKINS[1])[2]);

  const R2D = 180 / Math.PI, TAU = 2 * Math.PI;
  const c01 = x => Math.min(1, Math.max(0, x));
  const ss = (a, b, x) => { const k = c01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  // a value given at angles 0…180° (front to back, the same on both sides), smoothly in between
  const prof = (pts, ph) => {
    const a = Math.abs(ph) * R2D;
    for (let i = 1; i < pts.length; i++) if (a <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return lerp(y0, y1, ss(0, 1, (a - x0) / (x1 - x0))); }
    return pts.at(-1)[1];
  };
  // the hairline, as the angle down from the top of the head: forehead, temples, in front of the ear, over it, behind
  // it, the nape
  const LINE = [[0, 57], [28, 62], [58, 78], [78, 94], [96, 90], [125, 112], [152, 126], [180, 129]];
  // round bumps for curls, a few centimetres apart: an egg-crate of sines, turned a little so it does not line up
  const blob = (x, y, z, k) => { const a = x * 0.8 + z * 0.6, b = z * 0.8 - x * 0.6, f = Math.sin(k * a + 0.3) * Math.sin(k * y * 1.07 + 1.2) * Math.sin(k * b * 0.93 + 2.0); return Math.pow(f * f, 0.35) - 0.45; };

  // ---------- The head ----------
  const NP = 72, NT = 54;
  function head(M) {
    const { n, pos, part, marks } = M, top = marks[7];
    let z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const y = pos[3 * i + 1]; if (part[i] !== 1 && y > top - 1.0 && y < top - 0.55 && Math.abs(pos[3 * i]) < 1) { z0 = Math.min(z0, pos[3 * i + 2]); z1 = Math.max(z1, pos[3 * i + 2]); } }
    const C = [0, top - 1.0, (z0 + z1) / 2];
    // the outermost point in each direction, and which vertex it is
    const R = new Float32Array(NP * NT), V = new Int32Array(NP * NT).fill(-1);
    for (let i = 0; i < n; i++) {
      if (part[i] === 1) continue;
      const dx = pos[3 * i] - C[0], dy = pos[3 * i + 1] - C[1], dz = pos[3 * i + 2] - C[2];
      if (dy < -2.0 || Math.abs(dx) > 1.6) continue;
      const r = Math.hypot(dx, dy, dz), th = Math.acos(dy / r), ph = Math.atan2(dx, dz);
      const b = Math.min(NT - 1, Math.floor(th / Math.PI * NT)) * NP + Math.floor((ph + Math.PI) / TAU * NP) % NP;
      if (r > R[b]) { R[b] = r; V[b] = i; }
    }
    // ears: below the top of the ear the skull gets no wider – the hair lies on the skull, the ears come through
    const jT = Math.round(72 / 180 * NT);
    for (let j = jT + 1; j < Math.round(124 / 180 * NT); j++) for (let i = 0; i < NP; i++) {
      const ph = (i + 0.5) / NP * TAU - Math.PI;
      if (Math.abs(Math.sin(ph)) > 0.62 && R[jT * NP + i] > 0) { const b = j * NP + i; if (R[b] > R[jT * NP + i]) { R[b] = R[jT * NP + i]; } }
    }
    // gaps filled from the neighbours, then smoothed
    for (let it = 0; it < 40; it++) {
      let empty = 0; const R2 = R.slice();
      for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) {
        const b = j * NP + i; if (R[b] > 0) continue; empty++;
        let s = 0, c = 0;
        for (const [dj, di] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const jj = j + dj; if (jj < 0 || jj >= NT) continue; const v = R[jj * NP + (i + di + NP) % NP]; if (v > 0) { s += v; c++; } }
        if (c) R2[b] = s / c;
      }
      R.set(R2); if (!empty) break;
    }
    for (let it = 0; it < 2; it++) {
      const R2 = R.slice();
      for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const jj = j + dj; if (jj < 0 || jj >= NT) continue; s += R2[jj * NP + (i + di + NP) % NP]; c++; }
        R[j * NP + i] = s / c;
      }
    }
    // the scalp distance in a direction (bilinear between the bins), and the vertex nearest to that direction
    const rs = (th, ph) => {
      const fj = Math.min(NT - 1.001, Math.max(0, th / Math.PI * NT - 0.5)), fi = ((ph + Math.PI) / TAU * NP - 0.5 + NP) % NP;
      const j0 = Math.floor(fj), i0 = Math.floor(fi), tj = fj - j0, ti = fi - i0, i1 = (i0 + 1) % NP, j1 = Math.min(NT - 1, j0 + 1);
      return lerp(lerp(R[j0 * NP + i0], R[j0 * NP + i1], ti), lerp(R[j1 * NP + i0], R[j1 * NP + i1], ti), tj);
    };
    const dir = (th, ph) => [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
    const at = (th, ph, t) => { const d = dir(th, ph), r = rs(th, ph) + t; return [C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r]; };
    return { C, rs, dir, at, top };
  }

  // ---------- The styles ----------
  // t(v, ph): thickness over the scalp (dm) at v (0 crown … 1 hairline) and angle ph (0 front, ±π back);
  // line(ph): hairline in degrees; drop: hair falling below the head (y: where it ends, from: from which angle on the
  // sides, back: swept behind the shoulders); lift(v, ph): extra lift (quiff); bump: curls.
  function spec(s, Hd, K) {
    const top = Hd.top, front = ph => ss(1.2, 0, Math.abs(ph));
    switch (s) {
      case 'buzz': return { t: () => 0.03, edge: 0.06 };
      case 'short': return { t: (v, ph) => 0.05 + 0.15 * ss(0.85, 0.15, v) * (0.75 + 0.25 * front(ph)), edge: 0.12 };
      case 'quiff': { const q = (v, ph) => ss(0.95, 0.55, v) * ss(0.12, 0.5, v) * front(ph) * ss(1.2, 0.45, Math.abs(ph));
        return { t: (v, ph) => 0.035 + 0.07 * ss(0.8, 0.3, v) + 0.24 * q(v, ph), edge: 0.1, lift: (v, ph) => { const k = q(v, ph); return [0, 0.06 * k, 0.1 * k]; } }; }
      case 'curly': return { t: v => 0.16 + 0.08 * ss(0.75, 0.1, v), edge: 0.3, bump: 0.07, line: [[0, 60], [28, 64], [58, 78], [78, 93], [96, 90], [125, 110], [155, 126], [180, 131]] };
      case 'afro': return { t: v => 0.4 + 0.1 * ss(0.8, 0.2, v), edge: 0.3, bump: 0.07, line: [[0, 62], [28, 66], [58, 80], [78, 93], [96, 91], [125, 110], [155, 126], [180, 130]] };
      case 'pixie': return { t: (v, ph) => 0.04 + 0.15 * ss(0.75, 0.1, v) + 0.07 * front(ph) * ss(1, 0.5, v), edge: 0.14,
        // a fringe swept to one side
        line: null, lineFn: ph => prof(LINE, ph) + 15 * ss(-1.15, -0.15, ph) * ss(0.45, -0.05, ph) + 6 * ss(-0.4, 0.2, ph) * ss(0.6, 0.15, ph) };
      case 'bob': return { t: (v, ph) => 0.13 + 0.05 * ss(0.7, 0.1, v), edge: 0.14, lineFn: ph => prof(LINE, ph) + 14 * front(ph * 1.3),
        drop: { y: top - 2.05, from: 1.25, flare: 0.08, curl: 0.12 } };
      case 'long': return { t: (v, ph) => 0.1 + 0.05 * ss(0.7, 0.1, v), edge: 0.14,
        drop: { y: K[5] - 0.2, ySide: K[6] + 0.5, from: 1.15, flare: 0.05, curl: 0.05, back: true } };
      case 'pony': return { t: () => 0.045, edge: 0.08, pony: true };
      case 'bun': return { t: () => 0.045, edge: 0.08, bun: true };
    }
    return null;
  }

  // The points of a list in cells of 0.3 dm: the nearest one to any place, looking at the cells around it ring by ring
  // until no farther ring can hold anything nearer.
  function cells(pos, list, cs = 0.3) {
    const m = new Map(), key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
    for (const v of list) { const kk = key(Math.floor(pos[3 * v] / cs), Math.floor(pos[3 * v + 1] / cs), Math.floor(pos[3 * v + 2] / cs)); let a = m.get(kk); if (!a) m.set(kk, a = []); a.push(v); }
    return { near(x, y, z) {
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs), ck = Math.floor(z / cs);
      let bi = -1, bd = Infinity;
      for (let r = 0; r < 40; r++) {
        for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
          if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
          const a = m.get(key(ci + i, cj + j, ck + k)); if (!a) continue;
          for (const v of a) { const dx = pos[3 * v] - x, dy = pos[3 * v + 1] - y, dz = pos[3 * v + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bi = v; } }
        }
        if (bi >= 0 && bd <= (r * cs) ** 2) break;
      }
      return bi;
    } };
  }

  // ---------- Building the mesh ----------
  function build(M, style) {
    if (!M || style === 'none') return null;
    const Hd = head(M), K = M.marks, sp = spec(style, Hd, K); if (!sp) return null;
    const P = [], UV = [], NX = [], T = [];
    const add = (p, u, v, k) => { P.push(p[0], p[1], p[2]); UV.push(u, v, k); return P.length / 3 - 1; };
    const line = sp.lineFn || (ph => prof(sp.line || LINE, ph));
    const D2R = Math.PI / 180, NU = 96, NV = 30, ND = sp.drop ? 22 : 0;
    // the cap, and for long styles the part that falls down: one grid, NU columns around, rows down
    const cols = [];
    for (let i = 0; i < NU; i++) {
      const ph = (i / NU) * TAU - Math.PI, col = [];
      const w = sp.drop ? ss(sp.drop.from - 0.35, sp.drop.from + 0.1, Math.abs(ph)) : 0;
      const thEnd = lerp(line(ph), 100, w) * D2R;
      for (let j = 0; j <= NV; j++) {
        const v = j / NV, th = Math.max(0.03, v * thEnd);
        // the edge curls in to the scalp, except where the hair goes on down
        const tuck = lerp(ss(1, 1 - sp.edge, v) * 0.85 + 0.15 * (v < 1 ? 1 : 0), 1, w);
        let t = sp.t(v, ph) * tuck + (sp.drop ? 0.2 * Math.sin(ph) ** 2 * ss(0.6, 1, v) * w : 0);
        let p = Hd.at(th, ph, t);
        if (sp.bump) { const b = blob(p[0], p[1], p[2], 9) * sp.bump * ss(1, 0.7, v) * (1 - w); const d = Hd.dir(th, ph); p = [p[0] + d[0] * b, p[1] + d[1] * b, p[2] + d[2] * b]; }
        if (sp.lift) { const l = sp.lift(v, ph); p = [p[0] + l[0], p[1] + l[1], p[2] + l[2]]; }
        col.push(add(p, (ph + Math.PI) / TAU, v * (sp.drop ? 0.45 : 1), 0));
      }
      if (sp.drop) {
        const d = sp.drop, A = P.slice(3 * col.at(-1), 3 * col.at(-1) + 3), yEnd = lerp(A[1], d.ySide == null ? d.y : lerp(d.ySide, d.y, ss(1.5, 2.8, Math.abs(ph))), w);
        const hx = A[0] - Hd.C[0], hz = A[2] - Hd.C[2];
        for (let k = 1; k <= ND; k++) {
          const q = k / ND, y = lerp(A[1], yEnd, q);
          // a little flare, the tips turned in
          let f = 1 + d.flare * ss(0, 0.6, q) - d.curl * ss(0.8, 1, q) * w;
          let x = Hd.C[0] + hx * f, z = Hd.C[2] + hz * f;
          // long: below the neck the sides go behind the shoulders
          if (d.back) { const sw = ss(K[6] + 0.7, K[6] - 0.5, y); x = lerp(x, x * 0.72, sw); z = lerp(z, Math.min(z, Hd.C[2] - 0.5), sw); }
          col.push(add([x, y, z], (ph + Math.PI) / TAU, 0.45 + 0.55 * q, 0));
        }
      }
      cols.push(col);
    }
    const rows = cols[0].length, pole = add(Hd.at(0, 0, sp.t(0, 0)), 0.5, 0, 0);
    for (let i = 0; i < NU; i++) T.push(pole, cols[(i + 1) % NU][0], cols[i][0]);
    NX[pole] = cols[0][1];
    for (let i = 0; i < NU; i++) {
      const a = cols[i], b = cols[(i + 1) % NU];
      for (let j = 0; j < rows - 1; j++) { T.push(a[j], b[j], a[j + 1], b[j], b[j + 1], a[j + 1]); }
      for (let j = 0; j < rows; j++) NX[a[j]] = a[Math.min(rows - 1, j + 1)] === a[j] ? a[j - 1] : a[j + 1];
    }
    const loose = new Set();   // points that may touch the body (pushed out of it)
    if (sp.drop) cols.forEach(c => c.slice(NV - 4).forEach(i => loose.add(i)));
    // the ponytail: a tube from the back of the head down the back, tied at the top
    if (sp.pony) {
      const P0 = Hd.at(98 * D2R, Math.PI, 0.02), NR = 30, NS = 14;
      const B = [P0, [P0[0], P0[1] + 0.12, P0[2] - 0.5], [P0[0], P0[1] - 0.85, P0[2] - 0.8], [P0[0], P0[1] - 2.3, P0[2] - 0.55]];
      const bez = q => [0, 1, 2].map(c => (1 - q) ** 3 * B[0][c] + 3 * (1 - q) ** 2 * q * B[1][c] + 3 * (1 - q) * q * q * B[2][c] + q ** 3 * B[3][c]);
      const ring = [];
      for (let k = 0; k <= NR; k++) {
        const q = k / NR, c = bez(q), c2 = bez(Math.min(1, q + 0.01)), c1 = bez(Math.max(0, q - 0.01));
        const tg = [c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]], tl = Math.hypot(...tg); tg.forEach((x, i) => tg[i] = x / tl);
        // a frame around the curve: x across, the other one in the plane of the curve
        const ax = [1, 0, 0], bx = [tg[1] * ax[2] - tg[2] * ax[1], tg[2] * ax[0] - tg[0] * ax[2], tg[0] * ax[1] - tg[1] * ax[0]];
        const r = (0.12 + 0.17 * ss(0, 0.22, q)) * (1 - 0.88 * ss(0.5, 1, q)) * (1 - 0.35 * ss(0.12, 0.02, q) * ss(0, 0.06, q));
        const rr = [];
        for (let s = 0; s < NS; s++) {
          const a = s / NS * TAU, cx = Math.cos(a), sx = Math.sin(a), wv = 1 + 0.07 * Math.sin(a * 5 + q * 9);
          rr.push(add([c[0] + (ax[0] * cx + bx[0] * sx) * r * wv, c[1] + (ax[1] * cx + bx[1] * sx) * r * wv, c[2] + (ax[2] * cx + bx[2] * sx) * r * wv], s / NS, q, 1));
        }
        ring.push(rr);
      }
      const tip = add(bez(1), 0, 1, 1);
      for (let k = 0; k < NR; k++) for (let s = 0; s < NS; s++) { const a = ring[k][s], b = ring[k][(s + 1) % NS], c = ring[k + 1][s], d = ring[k + 1][(s + 1) % NS]; T.push(a, c, b, b, c, d); }
      for (let s = 0; s < NS; s++) T.push(ring[NR][s], tip, ring[NR][(s + 1) % NS]);
      ring.forEach((rr, k) => rr.forEach(i => { NX[i] = k < NR ? ring[k + 1][rr.indexOf(i)] : tip; if (k > 4) loose.add(i); }));
      NX[tip] = ring[NR][0]; loose.add(tip);
    }
    // the bun: a slightly flat ball high at the back, wound
    if (sp.bun) {
      const c = Hd.at(52 * D2R, Math.PI, 0.3), NA = 22, NB = 14, rx = 0.4, ry = 0.33, rz = 0.38, grid = [];
      for (let b = 0; b <= NB; b++) {
        const be = b / NB * Math.PI, row = [];
        for (let a = 0; a < NA; a++) {
          const al = a / NA * TAU, sw = 1 + 0.06 * Math.sin(al * 3 + be * 6);
          row.push(add([c[0] + Math.sin(be) * Math.sin(al) * rx * sw, c[1] + Math.cos(be) * ry * sw, c[2] + Math.sin(be) * Math.cos(al) * rz * sw], (al / TAU + be / Math.PI * 0.5) % 1, be / Math.PI, 2));
        }
        grid.push(row);
      }
      for (let b = 0; b < NB; b++) for (let a = 0; a < NA; a++) { const p = grid[b][a], q = grid[b][(a + 1) % NA], r = grid[b + 1][a], s = grid[b + 1][(a + 1) % NA]; T.push(p, r, q, q, r, s); }
      grid.forEach((row, b) => row.forEach((i, a) => NX[i] = grid[Math.min(NB, b + 1)][(a + 1) % NA] ?? i));
    }
    const n = P.length / 3, pos = new Float32Array(P);
    if (sp.drop) for (let it = 0; it < 4; it++) for (const col of cols) {
      const cp = col.map(i => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]);
      for (let j = Math.floor(NV / 3); j < col.length - 1; j++) for (let c = 0; c < 3; c++) pos[3 * col[j] + c] = 0.5 * cp[j][c] + 0.25 * (cp[j - 1][c] + cp[j + 1][c]);
    }
    // pushed out of the body where it would go in (the lower part of long hair, the ponytail), a few rounds
    const cand = [];
    for (let i = 0; i < M.n; i++) if (M.part[i] !== 1 && M.pos[3 * i + 1] > K[5] - 2.5 && Math.abs(M.pos[3 * i]) < 2.2) cand.push(i);
    const gAll = cells(M.pos, cand), gHead = cells(M.pos, cand.filter(k => M.pos[3 * k + 1] > K[7] - 2.6));
    const near = (x, y, z, g = gAll) => g.near(x, y, z);
    if (loose.size) {
      const gap = 0.06, L = [...loose];
      for (let it = 0; it < 3; it++) {
        for (const i of L) {
          const k = near(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]), nx = M.nor[3 * k], ny = M.nor[3 * k + 1], nz = M.nor[3 * k + 2];
          const d = (pos[3 * i] - M.pos[3 * k]) * nx + (pos[3 * i + 1] - M.pos[3 * k + 1]) * ny + (pos[3 * i + 2] - M.pos[3 * k + 2]) * nz;
          if (d < gap) { pos[3 * i] += (gap - d) * nx; pos[3 * i + 1] += (gap - d) * ny; pos[3 * i + 2] += (gap - d) * nz; }
        }
        // even out along the strands, so a push does not leave a kink
        const cp = pos.slice();
        for (const i of L) { const a = NX[i]; if (a == null || a === i) continue; for (let c = 0; c < 3; c++) pos[3 * i + c] = 0.6 * cp[3 * i + c] + 0.4 * cp[3 * a + c]; }
      }
    }
    // tie every point to the nearest body point (the scalp for the cap)
    const ref = new Uint16Array(n), off = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = near(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2], loose.has(i) ? gAll : gHead);
      ref[i] = k; for (let c = 0; c < 3; c++) off[3 * i + c] = pos[3 * i + c] - M.pos[3 * k + c];
    }
    const nx = new Uint32Array(n); for (let i = 0; i < n; i++) nx[i] = NX[i] ?? i;
    return { style, n, nt: T.length / 3, idx: new Uint16Array(T), ref, off, next: nx, uv: new Float32Array(UV), pos, nor: new Float32Array(n * 3), ao: new Float32Array(n),
      tan: new Float32Array(n * 4), id: new Float32Array(n).fill(254), part: new Float32Array(n).fill(2) };
  }
  // follow the body: every point where its body point is now, then the strand direction for the sheen
  function place(Hm, M) {
    const { n, ref, off, pos, tan, next } = Hm;
    for (let i = 0; i < n; i++) { const k = 3 * ref[i]; pos[3 * i] = M.pos[k] + off[3 * i]; pos[3 * i + 1] = M.pos[k + 1] + off[3 * i + 1]; pos[3 * i + 2] = M.pos[k + 2] + off[3 * i + 2]; }
    for (let i = 0; i < n; i++) {
      const j = next[i]; let x = pos[3 * j] - pos[3 * i], y = pos[3 * j + 1] - pos[3 * i + 1], z = pos[3 * j + 2] - pos[3 * i + 2];
      const l = Math.hypot(x, y, z) || 1; tan[4 * i] = x / l; tan[4 * i + 1] = y / l; tan[4 * i + 2] = z / l; tan[4 * i + 3] = 0;
    }
  }
  return { STYLES, COLORS, SKINS, of, hex, skin, build, place };
})();
