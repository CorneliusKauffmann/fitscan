'use strict';
/* FitScan – your body as a picture, at the top of the profile page: a figure from the front and from the back. Its
   shape follows your body – shoulders, arms and legs grow with muscle, waist and hips with body fat, and the lines
   between the muscles fade as the fat covers them. Every muscle lights up by how developed it is: the training of
   the last months (hard sets, slowly fading – half-life 12 weeks), the strength of the key lifts against common
   standards, and the measured lean mass (FFMI) as a base for all of them. Tap a muscle for its numbers. */
const BD = (() => {
  const CX = 100, W2 = 210;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const r1 = x => Math.round(x * 10) / 10;
  // which muscles a key lift shows (its weight in the strength part of the score)
  const LIFT_MU = {
    bench: { chest: 1, triceps: 0.6, shoulders: 0.5 }, bench_db: { chest: 1, triceps: 0.5, shoulders: 0.5 }, smith_bench: { chest: 1, triceps: 0.6, shoulders: 0.4 },
    squat: { quads: 1, glutes: 0.8, adductors: 0.5, lowback: 0.3 }, deadlift: { hams: 0.8, glutes: 0.8, lowback: 1, back: 0.4, traps: 0.6, forearms: 0.5 },
    ohp: { shoulders: 1, triceps: 0.6, traps: 0.3 }, row_bar: { back: 1, biceps: 0.6, traps: 0.5, lowback: 0.3 },
    pullup: { back: 1, biceps: 0.8, forearms: 0.4 }, chinup: { back: 0.9, biceps: 1, forearms: 0.4 },
  };
  const LEVELS = ['Kaum trainiert', 'Im Aufbau', 'Solide', 'Stark', 'Top'];
  const lvOf = s => Math.min(4, Math.floor(s * 5));
  const MAIN = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hams', 'glutes', 'calves', 'abs'];

  // ---------- The numbers: body and a score 0–1 per muscle ----------
  // body fat on a day: the last measurement up to it (before the first one: the first one)
  function bfAt(d) {
    const ks = Object.keys(S.measures).filter(k => S.measures[k].bf != null).sort(); if (!ks.length) return null;
    const k = ks.filter(x => x <= d).pop() || ks[0]; return { d: k, v: S.measures[k].bf, m: S.measures[k].bfm || '', ai: S.measures[k].bfai || null };
  }
  function data(td = today()) {
    const now = td === today(), p = S.profile, sex = p?.sex === 'f' ? 'f' : 'm', w = now ? currentWeight() : gxBw(td), lb = now ? lastBf() : bfAt(td);
    const bf = lb ? lb.v : p && w ? bfBMI(p, w) : null, c = p?.height ? bodyComp(bf, w, p.height) : null;
    const base = c?.ffmi ? clamp((c.ffmi - (sex === 'f' ? 14 : 17)) / (sex === 'f' ? 5 : 6)) : 0.3;
    const from8 = addDays(td, -55), A = {}, wk = {}; let n = 0;
    for (const [k] of GX_MU) { A[k] = 0; wk[k] = 0; }
    for (const s of S.gym?.sessions || []) {
      const age = daysBetween(s.d, td); if (age < 0) continue;
      const f = 0.5 ** (age / 84);
      for (const en of s.ex) {
        const e = gx(en.x), k = en.sets.filter(isWork).length; if (!k || !e) continue; n++;
        const add = (m, x) => { if (m in A) { A[m] += x * f; if (s.d >= from8 && s.d <= td) wk[m] += x / 8; } };
        add(e.mu, k); for (const m of e.sec || []) add(m, k / 2);
      }
    }
    const prof = n ? gxProfile(td) : null, st = {};
    for (const l of prof?.lifts || []) if (l.lv != null) for (const [m, wt] of Object.entries(LIFT_MU[l.id] || {})) { st[m] ||= [0, 0]; st[m][0] += l.lv * wt; st[m][1] += wt; }
    const steady = 12 / 7 * 84 / Math.LN2;   // the load of 12 sets a week, kept up for good
    const mu = {}, tr = {};
    for (const [k] of GX_MU) {
      tr[k] = 1 - Math.exp(-1.3 * A[k] / steady);
      const sl = st[k] ? st[k][0] / st[k][1] / 4 : null, t2 = sl == null ? tr[k] : 0.6 * tr[k] + 0.4 * sl;
      mu[k] = n ? clamp(0.25 * base + 0.75 * t2) : clamp(0.12 + 0.3 * base);
    }
    return { sex, bf, c, base, mu, wk, st, has: n > 0, lv: prof?.lv ?? null, lifts: prof?.lifts || [], lb };
  }

  // ---------- Shapes ----------
  // a smooth closed curve through the points (Catmull-Rom as cubic Béziers)
  function curve(P, closed = true) {
    const n = P.length, g = i => P[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))], f = x => x.toFixed(1);
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
      d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
    }
    return d + (closed ? 'Z' : '');
  }
  // piecewise linear through knots [[x, y], …] (x ascending)
  const pw = (K, x) => { if (x <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (x <= K[i][0]) return lerp(K[i - 1][1], K[i][1], (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); return K.at(-1)[1]; };

  // The body's measures from fat, muscle and sex. Offsets are from the middle line; y runs from the head down.
  function geo(D) {
    const f = D.sex === 'f', bf = D.bf ?? (f ? 27 : 19), fat = clamp((bf - (f ? 14 : 6)) / 30), s = k => D.mu[k], b = D.base;
    const g = { f, fat, def: clamp(1 - (bf - (f ? 15 : 8)) / 15) };
    g.nw = 8.6 + 1.8 * s('traps') - (f ? 1.6 : 0) + fat * 1.6;
    g.sw = (f ? 35 : 41) + 6 * (0.6 * s('shoulders') + 0.4 * b) + fat * 2.5;
    g.cw = (f ? 28.5 : 31.5) + 3 * b + fat * 4;
    g.lat = (f ? 2 : 4) * s('back');
    g.ww = (f ? 20.5 : 24.5) + fat * 16;
    g.hw = (f ? 36 : 29) + fat * 10;
    g.lx = 15.5 + fat * 3.2 + (f ? 1.6 : 0);
    g.tw = (f ? 15 : 14) + 4.5 * s('quads') + fat * 5.5;
    g.kx = 13.8 + fat * 1.8; g.kw = 8.8 + fat * 1.6;
    g.cfw = 8.8 + 3.2 * s('calves') + fat * 2.2;
    g.ua = (f ? 7 : 8) + 3.4 * (s('biceps') + s('triceps')) / 2 + fat * 3.6;
    g.fa = (f ? 6 : 6.8) + 2.2 * s('forearms') + fat * 1.6;
    g.J = [g.sw - 9.5, 88]; g.E = [g.J[0] + 14 + fat * 4, 160]; g.W = [g.E[0] + 12 + fat * 3, 226];
    // torso outline (right side, top down)
    g.torso = [[0, 61], [g.nw + 1, 64], [g.nw + 11, 70.5], [g.sw - 9, 77], [g.sw - 3.5, 87], [g.sw - 6, 100], [g.cw + 1, 109], [g.cw - 1 + g.lat, 126],
      [g.ww + 2 + g.lat * 0.45, 146], [g.ww, 161], [g.ww + 1.5 + fat * 6, 180], [g.hw, 198], [g.hw - 1.5, 213], [g.lx + 6, 224], [0, 223]];
    g.TW = y => pw(g.torso.slice(1, -2).map(([x, yy]) => [yy, x]), y);
    // legs: middle line, outer and inner half width over y
    g.lc = y => pw([[200, g.lx + 2], [250, g.lx], [300, g.kx], [332, g.kx + 0.6], [388, 13.6], [404, 14.2]], y);
    g.lo = y => pw([[200, g.hw - g.lx - 2], [236, g.tw], [266, g.tw - 1.8], [296, g.kw], [312, g.kw + 0.4], [333, g.cfw + 1], [360, 7.2 + fat], [388, 4.6]], y);
    g.li = y => pw([[222, g.lx - 2.2], [246, Math.min(g.tw * 0.86, g.lx - 1.6)], [272, Math.min(g.tw * 0.74, g.kx + 2)], [296, g.kw - 0.6], [312, g.kw - 0.2], [333, g.cfw - 1.2], [360, 5.8 + fat * 0.6], [388, 4.3]], y);
    return g;
  }
  // points around a rounded box (superellipse: centre, radii, tilt in radians, roundness), flatter at the top
  const ell = (cx, cy, rx, ry, rot = 0, p = 2.6, n = 16) => Array.from({ length: n }, (_, i) => {
    const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), x = rx * Math.sign(c) * Math.abs(c) ** (2 / p), y = ry * Math.sign(s) * Math.abs(s) ** (2 / p) * (s < 0 ? 0.8 : 1);
    return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
  });
  // a point on the leg: y down the leg, k across (−1 inner edge … +1 outer edge)
  const L = (g, y, k) => [g.lc(y) + (k >= 0 ? k * g.lo(y) : k * g.li(y)), y];
  // a point on the arm: upper arm (seg 0, shoulder → elbow) or forearm (seg 1, elbow → wrist), t along it, k across
  function A(g, seg, t, k) {
    const p = seg ? g.E : g.J, q = seg ? g.W : g.E, len = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len], n = [d[1], -d[0]];
    const w = seg ? pw([[0, 6.4 + g.fat * 1.4], [0.24, g.fa], [1, 4.3]], t) : pw([[0, g.ua + 3], [0.32, g.ua], [0.75, g.ua * 0.86], [1, 6.4 + g.fat * 1.4]], t);
    return [p[0] + d[0] * len * t + n[0] * k * w, p[1] + d[1] * len * t + n[1] * k * w];
  }
  function armPts(g) {
    const up = [-0.06, 0.12, 0.35, 0.65, 1], lo = [0.24, 0.6, 1];
    const E = g.W, d0 = [g.W[0] - g.E[0], g.W[1] - g.E[1]], l = Math.hypot(...d0), d = [d0[0] / l, d0[1] / l], n = [d[1], -d[0]];
    const H = (a, b) => [E[0] + d[0] * a + n[0] * b, E[1] + d[1] * a + n[1] * b];
    return [...up.map(t => A(g, 0, t, 1)), ...lo.map(t => A(g, 1, t, 1)), H(7, 5.4), H(17, 4.6), H(24, 0.4), H(17, -4.6), H(7, -5.2),
      ...lo.slice().reverse().map(t => A(g, 1, t, -1)), ...up.slice().reverse().map(t => A(g, 0, t, -1)), [g.J[0] - 2, g.J[1] - 10]];
  }
  function legPts(g, back) {
    const ys = [204, 224, 246, 270, 292, 305, 318, 334, 352, 372, 388], c = g.lc(388);
    const foot = back ? [[c + 5.2, 396], [c + 3.6, 403], [c - 3.2, 403], [c - 4.8, 396]] : [[c + 6.6, 398], [c + 5, 406.5], [c - 3.4, 407], [c - 5.8, 400]];
    return [[g.hw - 3, 196], ...ys.map(y => L(g, y, 1)), ...foot, ...ys.slice(1).reverse().filter(y => y >= 228).map(y => L(g, y, -1)), [2.4, 224], [g.lx - 6, 206]];
  }

  // Muscles: key and outline (right side; mirrored for the left). Front and back.
  const FRONT = [
    ['traps', g => [[g.nw - 0.6, 61], [g.nw + 10, 68.5], [g.sw - 12, 75.5], [g.nw + 3.5, 73.5]]],
    ['chest', g => g.f ? [[2.2, 81], [11, 79.5], [g.sw - 17, 80], [g.sw - 12.5, 86], [g.cw - 3, 98], [g.cw - 8, 104], [g.cw - 15, 107], [10, 106.5], [3, 103], [2.2, 95]]
      : [[2.2, 81], [12, 79], [g.sw - 17, 79.5], [g.sw - 12, 86], [g.cw - 2, 100], [g.cw - 5.5, 108.5], [g.cw - 13, 114.5], [14, 116.5], [4.5, 113.5], [2.2, 104]]],
    ['shoulders', g => [[g.sw - 15, 78.5], [g.sw - 6, 79], A(g, 0, 0.02, 1.05), A(g, 0, 0.2, 1), A(g, 0, 0.36, 0.4), A(g, 0, 0.24, -0.5), [g.sw - 13.5, 90]]],
    ['biceps', g => [A(g, 0, 0.34, -0.55), A(g, 0, 0.4, 0.55), A(g, 0, 0.62, 0.78), A(g, 0, 0.86, 0.45), A(g, 0, 0.95, 0), A(g, 0, 0.84, -0.6), A(g, 0, 0.58, -0.8)]],
    ['forearms', g => [A(g, 1, 0.03, -0.6), A(g, 1, 0.04, 0.75), A(g, 1, 0.3, 0.92), A(g, 1, 0.68, 0.55), A(g, 1, 0.84, 0), A(g, 1, 0.62, -0.62), A(g, 1, 0.24, -0.88)]],
    ['abs', g => [[2, 120], [11.5, 119.5], [12.5, 134], [2, 135]]],
    ['abs', g => [[2, 138], [12.5, 137.5], [12.8, 152], [2, 153]]],
    ['abs', g => [[2, 156], [12.8, 155.5], [12.4, 170], [2, 171]]],
    ['abs', g => [[2, 174], [12, 173.5], [9, 192], [2, 198]]],
    ['abs', g => [[15.5, 124], [g.TW(128) - 3.5, 124], [g.TW(150) - 2, 150], [g.TW(176) - 3, 178], [17, 182], [15.8, 152]]],
    ['quads', g => [L(g, 214, 0.86), L(g, 238, 0.98), L(g, 266, 0.92), L(g, 288, 0.56), L(g, 297, 0.1), L(g, 290, -0.28), L(g, 262, -0.16), L(g, 236, 0.08), L(g, 222, 0.38)]],
    ['quads', g => [L(g, 266, -0.72), L(g, 279, -0.18), L(g, 296, -0.12), L(g, 298, -0.62), L(g, 288, -0.9)]],
    ['adductors', g => [L(g, 226, -0.22), L(g, 240, -0.1), L(g, 262, -0.6), L(g, 252, -0.92), L(g, 232, -0.96)]],
    ['calves', g => [L(g, 310, 0.5), L(g, 318, 0.95), L(g, 334, 1), L(g, 352, 0.82), L(g, 344, 0.5), L(g, 326, 0.42)]],
    ['calves', g => [L(g, 312, -0.6), L(g, 324, -0.98), L(g, 340, -1), L(g, 354, -0.8), L(g, 340, -0.55)]],
  ];
  const BACK = [
    ['traps', g => [[1.6, 58], [g.nw + 0.6, 63], [g.nw + 10.5, 69.5], [g.sw - 11, 76.5], [g.sw - 17, 82], [16, 96], [1.6, 126]]],
    ['shoulders', g => [[g.sw - 14, 79.5], [g.sw - 6, 79], A(g, 0, 0.02, 1.05), A(g, 0, 0.2, 1), A(g, 0, 0.36, 0.4), A(g, 0, 0.24, -0.5), [g.sw - 13.5, 91]]],
    ['back', g => [[17, 99], [g.sw - 17, 85], [g.sw - 13, 93], [g.cw - 3, 104], [g.cw - 9, 112], [17, 110]]],
    ['back', g => [[g.cw - 1, 108], [g.TW(126) - 1.2, 125], [g.TW(144) - 1.5, 145], [g.ww - 1, 160], [13, 166], [8, 146], [12, 124], [18, 114], [g.cw - 9, 115]]],
    ['lowback', g => [[2, 134], [8.5, 130], [10.5, 150], [12, 176], [6, 184], [2, 186]]],
    ['triceps', g => [A(g, 0, 0.28, -0.45), A(g, 0, 0.34, 0.7), A(g, 0, 0.58, 0.88), A(g, 0, 0.84, 0.5), A(g, 0, 0.94, 0), A(g, 0, 0.82, -0.62), A(g, 0, 0.52, -0.75)]],
    ['forearms', g => [A(g, 1, 0.03, -0.6), A(g, 1, 0.04, 0.75), A(g, 1, 0.3, 0.92), A(g, 1, 0.68, 0.55), A(g, 1, 0.84, 0), A(g, 1, 0.62, -0.62), A(g, 1, 0.24, -0.88)]],
    ['glutes', g => ell(2.2 + (g.hw - 4) / 2, 207 + g.fat * 1.5, (g.hw - 4) / 2, 21 + g.fat * 3, -0.06)],
    ['hams', g => [L(g, 238, 0.86), L(g, 262, 0.96), L(g, 286, 0.62), L(g, 298, 0.2), L(g, 288, 0.04), L(g, 258, 0.06), L(g, 240, 0.2)]],
    ['hams', g => [L(g, 238, -0.1), L(g, 260, -0.04), L(g, 288, -0.08), L(g, 298, -0.5), L(g, 282, -0.86), L(g, 252, -0.88), L(g, 236, -0.72)]],
    ['calves', g => [L(g, 304, 0.06), L(g, 312, 0.86), L(g, 332, 1), L(g, 350, 0.6), L(g, 356, 0.08)]],
    ['calves', g => [L(g, 304, -0.04), L(g, 314, -0.9), L(g, 338, -1), L(g, 358, -0.5), L(g, 358, -0.06)]],
  ];

  // colour by score: dim slate → deep blue → bright sky
  const STOPS = [[0, [36, 46, 70]], [0.3, [30, 56, 140]], [0.5, [37, 99, 235]], [0.68, [59, 130, 246]], [0.84, [96, 165, 250]], [1, [186, 230, 253]]];
  function col(s) {
    for (let i = 1; i < STOPS.length; i++) if (s <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], k = (s - a) / (b - a); return `rgb(${ca.map((x, j) => Math.round(lerp(x, cb[j], k))).join(',')})`; }
    return 'rgb(186,230,253)';
  }

  function figure(D, g, back, ox) {
    const mir = P => P.map(([x, y]) => [ox + CX - x, y]), rt = P => P.map(([x, y]) => [ox + CX + x, y]);
    const both = P => [rt(P), mir(P)];
    const torso = rt(g.torso).concat(mir(g.torso.slice(1, -1)).reverse());
    const head = `<ellipse cx="${ox + CX}" cy="33" rx="${g.f ? 14 : 15.6}" ry="20"/>`;
    const neck = curve([[g.nw - 1.6, 44], [g.nw, 56], [g.nw + 3, 68], [-(g.nw + 3), 68], [-g.nw, 56], [-(g.nw - 1.6), 44]].map(([x, y]) => [ox + CX + x, y]));
    const shapes = [curve(torso), neck, ...both(armPts(g)).map(p => curve(p)), ...both(legPts(g, back)).map(p => curve(p))].map(d => `<path d="${d}"/>`).join('') + head;
    const gap = (0.5 + 1.5 * g.def).toFixed(2);
    const mus = (back ? BACK : FRONT).flatMap(([k, fn]) => both(fn(g)).map(P => ({ k, d: curve(P) })));
    const plates = mus.map(m => `<path class="bd-m" data-mu="${m.k}" d="${m.d}" fill="${col(D.mu[m.k])}" stroke-width="${gap}"/>`).join('');
    const shade = mus.map(m => `<path d="${m.d}"/>`).join('');
    const glow = mus.filter(m => D.mu[m.k] > 0.45).map(m => `<path data-mu="${m.k}" d="${m.d}" fill="${col(D.mu[m.k])}" opacity="${Math.min(1, (D.mu[m.k] - 0.45) * 1.9).toFixed(2)}"/>`).join('');
    // lines that show where the body is defined: the middle line of the belly and the knees (fade with fat)
    const lines = !back ? `<path class="bd-ln" d="M${ox + CX} 118V196" opacity="${(0.15 + 0.5 * g.def).toFixed(2)}"/>` : `<path class="bd-ln" d="M${ox + CX} 64V188" opacity="${(0.2 + 0.4 * g.def).toFixed(2)}"/>`;
    return `<g class="bd-fig${back ? ' bk' : ''}"><g class="bd-rim">${shapes}</g><g class="bd-body">${shapes}</g>
      <g class="bd-glow" filter="url(#bdBlur)">${glow}</g><g class="bd-ms">${plates}</g><g class="bd-shade" fill="url(#bdSh)">${shade}</g>${lines}</g>`;
  }

  function svg(D) {
    const g = geo(D);
    return `<svg class="bd-svg" viewBox="0 0 ${W2 * 2} 420" role="img" aria-label="${esc(t('Deine Muskeln von vorne und hinten'))}">
      <defs><filter id="bdBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
        <linearGradient id="bdSh" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
        <linearGradient id="bdSk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#202b42"/><stop offset="1" stop-color="#141c2e"/></linearGradient>
        <radialGradient id="bdFl"><stop offset="0" stop-color="#3b82f6" stop-opacity=".45"/><stop offset="1" stop-color="#3b82f6" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="${CX}" cy="408" rx="58" ry="7" fill="url(#bdFl)"/><ellipse cx="${W2 + CX}" cy="408" rx="58" ry="7" fill="url(#bdFl)"/>
      ${figure(D, g, false, 0)}${figure(D, g, true, W2)}</svg>`;
  }

  // ---------- History: the scores week by week ----------
  // one point per week (its last day), from the first training (at most a year back) to today
  let hCache = null;
  function hist() {
    const ss = S.gym?.sessions || [], key = [today(), ss.length, ss.at(-1)?.id, Object.keys(S.measures).length, Object.keys(S.weights).length, S.profile?.sex].join('|');
    if (hCache?.key === key) return hCache.H;
    const first = ss.map(s => s.d).sort()[0], td = today(), H = [];
    if (first) {
      const from = Math.max(daysBetween(first, td), 0), n = Math.min(52, Math.floor(from / 7));
      for (let i = n; i >= 0; i--) { const d = addDays(td, -7 * i), D = data(d); H.push({ d, mu: D.mu, bf: D.bf, base: D.base, ffmi: D.c?.ffmi ?? null, sets: gxMuscleSets(addDays(d, -6), d) }); }
    }
    hCache = { key, H }; return H;
  }
  // the point a span of days ago (or the first there is)
  const ago = (H, days) => { const d = addDays(today(), -days); return H.find(h => h.d >= d) || H[0]; };
  const RANGES = [[28, '4 W'], [91, '3 M'], [182, '6 M'], [364, '1 J']], ALL = 9999;
  // the spans the history covers, and "all of it" when that is longer than the longest of them
  function rangesFor(H) {
    const days = (H.length - 1) * 7, r = RANGES.filter(([d], i) => i === 0 || d <= days + 3);
    if (days > 35 && days < 361 && r.at(-1)[0] < days - 10) r.push([ALL, 'Alles']);
    return r;
  }
  const growTitle = (H, range) => range === ALL ? t('Wachstum seit {d}', { d: fmtShort(H[0].d) }) : t('Wachstum in {r}', { r: t({ 28: '4 Wochen', 91: '3 Monaten', 182: '6 Monaten', 364: '12 Monaten' }[range]) });
  // strength of the exercises that mainly train a muscle: median change of the estimated 1RM over the span
  function muStrength(k, days) {
    const from = addDays(today(), -days), ids = new Set();
    for (const s of S.gym?.sessions || []) if (s.d >= from) for (const en of s.ex) if (gx(en.x)?.mu === k && gx(en.x).kind !== 'time') ids.add(en.x);
    const ch = [];
    for (const id of ids) { const h = gxHist(id).filter(x => x.d >= from); if (h.length < 2 || daysBetween(h[0].d, h.at(-1).d) < 10) continue; ch.push({ id, p: h.at(-1).e1 / h[0].e1 - 1, a: h[0].e1, b: h.at(-1).e1, n: h.length }); }
    if (!ch.length) return null;
    ch.sort((a, b) => a.p - b.p); const med = ch[ch.length >> 1].p, top = ch.slice().sort((a, b) => b.n - a.n)[0];
    return { p: med, top, n: ch.length };
  }

  // growth colour: orange when it went down, dim when it stayed, green the more it grew
  const GROW = [[-1, [240, 115, 50]], [-0.15, [120, 70, 50]], [0, [36, 46, 70]], [0.2, [14, 116, 92]], [0.6, [18, 176, 122]], [1, [134, 239, 172]]];
  function gcol(dl) {
    const x = clamp(dl / 0.15, -1, 1);
    for (let i = 1; i < GROW.length; i++) if (x <= GROW[i][0]) { const [a, ca] = GROW[i - 1], [b, cb] = GROW[i], k = (x - a) / (b - a); return `rgb(${ca.map((v, j) => Math.round(lerp(v, cb[j], k))).join(',')})`; }
    return 'rgb(134,239,172)';
  }
  const BACK_MU = new Set(['back', 'traps', 'lowback', 'triceps', 'glutes', 'hams', 'calves']);
  const ptsTxt = x => signed(Math.round(x * 100), 0);
  const lvTxt = s => t(LEVELS[lvOf(s)]);
  const dots = s => `<span class="bd-dots">${[0, 1, 2, 3, 4].map(i => `<i class="${i <= lvOf(s) ? 'on' : ''}"></i>`).join('')}</span>`;
  const subLine = D => [D.bf != null ? `${bfClass(D.bf, D.sex)} · ${(D.lb ? '' : '≈ ') + de(D.bf, D.lb ? 1 : 0)} % ${t('Körperfett')}` : '', D.lv != null ? t(GX_LEVELS[Math.min(4, Math.round(D.lv))]) : ''].filter(Boolean).join(' · ');
  const stageHtml = (D, extra = '') => `<div class="bd-stage${D.has ? '' : ' none'}">${svg(D)}
    <span class="bd-lab l">${t('Vorne')}</span><span class="bd-lab r">${t('Hinten')}</span>${extra}</div>`;
  const legend = mode => mode === 'gr' || mode === 'ft' ? `<span class="bd-leg ${mode}"><small>${t('weniger')}</small><i></i><small>${t('mehr')}</small></span>` : `<span class="bd-leg"><small>${t('schwach')}</small><i></i><small>${t('stark')}</small></span>`;
  // the 3D figure in a stage, with the hair the person picked; false: the flat one stays
  const hairOf = sex => typeof HAIR === 'undefined' ? null : HAIR.of(S.profile?.hair, sex);
  function mount3d(stage, D, look, onPick) {
    if (typeof B3 === 'undefined' || S.settings.flatBody) return false;
    return B3.mount(stage, { ...D, ...(look.body || {}) }, { ...look, hair: hairOf(D.sex) }, onPick);
  }
  // the look: hair style and colour, skin tone, picked in the profile card while the figure shows head and shoulders
  function lookHtml(sex) {
    const h = hairOf(sex);
    return `<div class="bd-look" id="bdLook" hidden>
      <div class="bd-look-h"><b>${t('Frisur')}</b><button class="link-btn" id="bdLookDone">${t('Fertig')}</button></div>
      <div class="bd-styles">${HAIR.STYLES.map(([k, l]) => `<button class="chip${h.s === k ? ' on' : ''}" data-hs="${k}">${t(l)}</button>`).join('')}</div>
      <div class="bd-look-h"><b>${t('Haarfarbe')}</b><span class="sub" id="bdHcName">${t(HAIR.COLORS.find(c => c[0] === h.c)[1])}</span></div>
      <div class="bd-colors">${HAIR.COLORS.map(([k, l, c]) => `<button class="bd-sw${h.c === k ? ' on' : ''}" data-hc="${k}" style="--c:${c}" aria-label="${esc(t(l))}"></button>`).join('')}</div>
      <div class="bd-look-h"><b>${t('Hautton')}</b><span class="sub" id="bdHkName">${t(HAIR.SKINS.find(c => c[0] === h.k)[1])}</span></div>
      <div class="bd-colors">${HAIR.SKINS.map(([k, l, c]) => `<button class="bd-sw${h.k === k ? ' on' : ''}" data-hk="${k}" style="--c:${c}" aria-label="${esc(t(l))}"></button>`).join('')}</div></div>`;
  }

  // ---------- Profile: the figure as a preview ----------
  function card() {
    const p = S.profile; if (!p) return '';
    const D = data(), sub = subLine(D), H = D.has ? hist() : [], h0 = H.length > 1 ? ago(H, 28) : null;
    let line = t('Trag deine Trainings unter Training ein – dann zeigt die Figur, welche Muskeln du wie stark entwickelt hast.');
    if (D.has) {
      const best = MAIN.map(k => [k, h0 ? D.mu[k] - h0.mu[k] : D.mu[k]]).sort((a, b) => b[1] - a[1])[0];
      line = h0 && best[1] > 0.005 ? t('{m} ist am stärksten gewachsen: {p} Punkte in 4 Wochen.', { m: muName(best[0]), p: ptsTxt(best[1]) })
        : t('Am stärksten: {m}.', { m: MAIN.slice().sort((a, b) => D.mu[b] - D.mu[a]).slice(0, 2).map(muName).join(', ') });
    }
    return `<section class="card bd-card bd-mini" id="bdCard">
      <div class="bd-head"><div><h3>${t('Dein Körper')}</h3>${sub ? `<span class="sub">${sub}</span>` : ''}</div>${D.c?.ffmi ? `<span class="bd-ffmi"><small>FFMI</small>${de(D.c.ffmi, 1)}</span>` : ''}</div>
      ${stageHtml(D, legend('lv') + (typeof HAIR === 'undefined' ? '' : `<button class="bd-look-btn" id="bdLookBtn">${I('scissors')}<span>${t('Look')}</span></button>`))}
      ${typeof HAIR === 'undefined' ? '' : lookHtml(D.sex)}
      <button class="bd-more" id="bdMore"><span class="grow"><b>${t('Verlauf & Wachstum')}</b><span class="sub">${line}</span></span>${I('chevR', 'chev')}</button></section>`;
  }
  // to the body on the progress page, with a muscle picked
  function openProgress(k = null) { ui.bdSel = k; goProgress('body', 'secBd'); }
  function bind(v) {
    const c = $('#bdCard', v); if (!c) return;
    const D = data(), stage = $('.bd-stage', c);
    $('#bdMore', c).onclick = () => D.has ? openProgress() : go('gym');
    $('.bd-svg', c).addEventListener('click', e => openProgress(e.target.closest('.bd-m')?.dataset.mu || null));
    const look = () => !$('#bdLook', c)?.hidden;
    mount3d(stage, D, { vals: GX_MU.map(([k]) => D.mu[k]), mode: 'lv' }, i => { if (!look()) openProgress(i >= 0 ? GX_MU[i][0] : null); });
    const L = $('#bdLook', c); if (!L) return;
    const open = on => { L.hidden = !on; c.classList.toggle('looking', on); B3.zoomTo(on ? 1 : 0); if (on) L.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    $('#bdLookBtn', c).onclick = e => { e.stopPropagation(); open(L.hidden); };
    $('#bdLookDone', c).onclick = () => open(false);
    const pick = (k, v) => {
      const h = { ...hairOf(D.sex), [k]: v }; S.profile.hair = h; save();
      $$('[data-hs]', L).forEach(b => b.classList.toggle('on', b.dataset.hs === h.s)); $$('[data-hc]', L).forEach(b => b.classList.toggle('on', b.dataset.hc === h.c));
      $$('[data-hk]', L).forEach(b => b.classList.toggle('on', b.dataset.hk === h.k));
      $('#bdHcName', L).textContent = t(HAIR.COLORS.find(x => x[0] === h.c)[1]); $('#bdHkName', L).textContent = t(HAIR.SKINS.find(x => x[0] === h.k)[1]);
      B3.set({ hair: h });
    };
    $$('[data-hs]', L).forEach(b => b.onclick = () => pick('s', b.dataset.hs));
    $$('[data-hc]', L).forEach(b => b.onclick = () => pick('c', b.dataset.hc));
    $$('[data-hk]', L).forEach(b => b.onclick = () => pick('k', b.dataset.hk));
  }

  // ---------- Progress: where the muscle was built, in grams ----------
  // The lean mass the muscle model finds (progress.js leanModel: weight, body fat, waist, strength), week by week,
  // shared out over the muscles: by the hard sets of that week and the week before (growth lags a little, and more
  // sets bring less and less: 1 − e^(−sets/10)) and by the muscle's size – a set for the thighs builds more grams than
  // one for the biceps. Sizes: typical muscle volumes of one side in cm³ (MRI studies of adults). A week with less lean
  // mass takes it mostly from the muscles that were not trained. An estimate of where, not a measurement.
  const SIZE = { quads: 1700, glutes: 1200, adductors: 950, hams: 800, calves: 800, back: 700, abs: 550, chest: 450, triceps: 420, shoulders: 400, traps: 400, lowback: 400, biceps: 330, forearms: 300 };
  let gCache = null;
  function grams() {
    const M = typeof leanModel === 'function' ? leanModel() : null; if (!M) return null;
    const ss = S.gym?.sessions || [], td = today(), key = [M.start, M.days.length, M.lean[td], ss.length, ss.at(-1)?.id, ss.at(-1)?.ex?.length].join('|');
    if (gCache?.key === key) return gCache.W;
    // weeks back from today; the first one may be shorter (from the model's first day), so it shows from the start on
    const W = [], f = x => 1 - Math.exp(-x / 10);
    for (let e = td, k = 0; e > M.start && k < 104; e = addDays(e, -7), k++) {
      const s = addDays(e, -7) < M.start ? M.start : addDays(e, -7), l1 = M.lean[e], l0 = M.lean[s]; if (l1 == null || l0 == null) continue;
      const dl = (l1 - l0) * 1000, a = gxMuscleSets(addDays(e, -6), e), b = gxMuscleSets(addDays(e, -13), addDays(e, -7)), wt = {};
      let sum = 0;
      for (const [k] of GX_MU) { const x = f(0.6 * a[k] + 0.4 * b[k]); wt[k] = (SIZE[k] || 400) * (dl >= 0 ? 0.03 + x : 1.03 - x); sum += wt[k]; }
      W.unshift({ d: e, s, sets: a, g: Object.fromEntries(GX_MU.map(([k]) => [k, dl * wt[k] / sum])) });
    }
    gCache = { key, W }; return W;
  }
  const G_RANGES = [[28, '4 W'], [91, '3 M'], [182, '6 M'], [364, '1 J']];
  function gRanges(W) {
    const days = daysBetween(W[0].s, today()), r = G_RANGES.filter(([d], i) => i === 0 || d <= days + 3);
    if (days > r.at(-1)[0] + 10) r.push([ALL, 'Alles']);
    return r;
  }
  const gTxt = g => Math.abs(g) >= 995 ? signed(g / 1000, 1) + ' kg' : (Math.abs(g) < 5 ? '±0' : signed(Math.round(g / 10) * 10, 0)) + ' g';
  const turnHtml = `<span class="bd-turn"><button data-view="0" class="on">${t('Vorne')}</button><button data-view="1">${t('Hinten')}</button></span>`;
  function sec() {
    if (!S.profile) return '';
    const D = data(); if (!D.has) return '';
    const W = grams(), head = r => secHead('person', t('Dein Körper'), 'var(--acc)', r);
    // nothing to share out yet: no week, or the first weeks while the change is still far below what scale and body-fat
    // readings vary (under 50 g in all) – rows of ±0 g would say nothing
    const none = W?.length && daysBetween(W[0].s, today()) < 42 && Math.abs(W.reduce((a, w) => a + Object.values(w.g).reduce((x, y) => x + y, 0), 0)) < 50;
    if (!W || !W.length || none) return `<section class="card psec bd-sec" id="secBd">${head('')}
      <p class="psec-meta">${none ? t('Noch ist keine Veränderung messbar: In den ersten Wochen kommen nur wenige hundert Gramm Muskeln dazu – weniger, als Waage und Körperfett-Messung von Tag zu Tag schwanken. Mit jeder Woche Training und Messung wird es sichtbar.') : t('Sobald du trainiert und dich gewogen hast, siehst du hier, an welchem Muskel du wie viel aufgebaut hast.')}</p>
      ${stageHtml(D, turnHtml)}</section>`;
    const rs = gRanges(W), age = daysBetween(W[0].s, today());
    if (!rs.some(r => r[0] === ui.bdRange)) ui.bdRange = (rs.find(r => r[0] === 91) || rs.at(-1))[0];
    return `<section class="card psec bd-sec" id="secBd">${head(seg('bdRange', rs.map(([d, l]) => [d, t(l)]), ui.bdRange, 'sm'))}
      <p class="mu-top bd-top" id="bdTop"></p>${age < 21 ? `<p class="psec-meta">${t('Erste Schätzung nach {n} Tagen – noch grob, mit jeder Woche wird sie genauer.', { n: age })}</p>` : ''}
      ${stageHtml(D, turnHtml + `<span class="bd-leg gm"><small>${t('wenig')}</small><i></i><small>${t('viel')}</small></span>`)}
      <div class="bd-wk" id="bdWk"></div>
      <div class="bd-rank" id="bdRank"></div>
      <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>
        <p>${t('Wie viel Muskeln du insgesamt aufgebaut hast, kommt aus dem Muskelaufbau oben (Gewicht, Körperfett, Taille und Kraft). FitScan verteilt jede Woche auf die Muskeln: nach deinen harten Sätzen dieser und der Woche davor und nach der Größe des Muskels – ein Satz für die Oberschenkel baut mehr Gramm auf als einer für den Bizeps. Mehr Sätze bringen immer weniger dazu.')}</p>
        <p>${t('Eine Schätzung, keine Messung – wie viel ein einzelner Muskel wirklich wächst, zeigt nur ein MRT. Je grüner ein Muskel, desto mehr hast du dort aufgebaut. Zieh über die Balken, dann siehst du, wann es dazukam.')}</p></details></section>`;
  }
  function bindSec(v) {
    const c = $('#secBd', v); if (!c) return;
    const D = data(), stage = $('.bd-stage', c), W = grams();
    let gl = false, sel = ui.bdSel || null, range = ui.bdRange, P = [], frame = 0, gmax = 1, drag = false;
    ui.bdSel = null;
    $$('.bd-turn button', c).forEach(b => b.onclick = () => { $$('.bd-turn button', c).forEach(x => x.classList.toggle('on', x === b)); if (gl) B3.turnTo(+b.dataset.view ? Math.PI : 0); });
    $$('.bd-glow', c).forEach(el => el.style.display = 'none');
    if (!$('#bdTop', c)) { mount3d(stage, D, { vals: GX_MU.map(([k]) => D.mu[k]), mode: 'lv' }, () => {}); return; }
    const H = hist(), hAt = d => H.find(h => h.d === d);
    const weekSum = w => Object.values(w.g).reduce((a, b) => a + b, 0);
    const tot = i => { const T = Object.fromEntries(GX_MU.map(([k]) => [k, 0])); for (let j = 0; j <= i; j++) for (const k in T) T[k] += P[j].g[k]; return T; };
    // the square root, so smaller gains still show next to the biggest
    const shade = g => Math.sign(g) * Math.sqrt(Math.min(1, Math.abs(g) / gmax)) * 0.15;
    const vals = T => GX_MU.map(([k]) => shade(T[k]));
    const setRange = () => {
      P = range === ALL ? W.slice() : W.filter(w => w.d > addDays(today(), -range)); frame = P.length - 1;
      const T = tot(frame); gmax = Math.max(30, ...Object.values(T).map(Math.abs));
    };
    const from = () => fmtShort(P[0].s);
    const top = T => {
      const end = frame === P.length - 1, when = end ? t('seit {d}', { d: from() }) : `${from()} – ${fmtShort(P[frame].d)}`;
      let g, l1, l2;
      if (sel) {
        g = T[sel]; const n = frame + 1, sets = P.slice(0, n).reduce((a, w) => a + (w.sets[sel] || 0), 0) / n, str = end ? muStrength(sel, Math.max(28, daysBetween(P[0].s, today()))) : null;
        l1 = `${muName(sel)} · ${when}`;
        l2 = [t('Ø {n} Sätze pro Woche', { n: de(sets, sets < 3 ? 1 : 0) }), str ? `${esc(gxName(str.top.id))} ${signed(str.p * 100, 0)} %` : ''].filter(Boolean).join(' · ');
      } else {
        g = Object.values(T).reduce((a, b) => a + b, 0);
        const best = GX_MU.map(([k]) => k).filter(k => T[k] >= 20).sort((a, b) => T[b] - T[a]).slice(0, 2);
        l1 = `${t('Muskeln')} · ${when}`;
        l2 = (best.length ? t('am meisten: {m}', { m: best.map(muName).join(', ') }) + ' · ' : '') + t('geschätzt');
      }
      $('#bdTop', c).innerHTML = `<b class="${g >= 20 ? 'good' : ''}">${gTxt(g)}</b><span>${l1}<br>${l2}</span>`;
    };
    // the weeks as bars: what came on in each week (all muscles, or the picked one); drag over them to go back in time
    const bars = () => {
      const vs = P.map(w => sel ? w.g[sel] : weekSum(w)), n = vs.length, Wd = 320, Hd = 76, pad = 4;
      const hi = Math.max(0, ...vs), lo = Math.min(0, ...vs), y = x => 6 + (hi - x) / ((hi - lo) || 1) * (Hd - 12), bw = Math.min(16, Math.max(2, (Wd - 2 * pad) / n * 0.62));
      const x = i => pad + bw / 2 + (n > 1 ? i * (Wd - 2 * pad - bw) / (n - 1) : 0);
      const rect = (v, i) => { const a = y(Math.max(0, v)), b = y(Math.min(0, v)), h = Math.max(1.5, b - a); return `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(v >= 0 ? b - h : a).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, bw / 2).toFixed(1)}" class="${v < -2 ? 'neg' : 'pos'}${i > frame ? ' off' : ''}${i === frame && frame < n - 1 ? ' cur' : ''}"/>`; };
      $('#bdWk', c).innerHTML = `<div class="bd-wk-h"><span>${t('Pro Woche')}${sel ? ' · ' + muName(sel) : ''}</span><small>${frame < n - 1 ? `<button class="link-btn" id="bdNow">${t('Bis heute')}</button>` : t('Zum Zurückspulen ziehen')}</small></div>
        <svg class="bd-bars" viewBox="0 0 ${Wd} ${Hd + 14}" role="img" aria-label="${esc(t('Muskelaufbau pro Woche'))}">
          <line x1="0" x2="${Wd}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="bd-ax"/>${vs.map(rect).join('')}
          <text x="${pad}" y="${Hd + 12}">${fmtShort(P[0].s)}</text><text x="${Wd - pad}" y="${Hd + 12}" text-anchor="end">${t('Heute')}</text></svg>`;
      const svg = $('.bd-bars', c), at = e => { const r = svg.getBoundingClientRect(), k = (e.clientX - r.left) / r.width * Wd; return Math.max(0, Math.min(n - 1, Math.round(n > 1 ? (k - pad - bw / 2) / ((Wd - 2 * pad - bw) / (n - 1)) : 0))); };
      svg.onpointerdown = e => { drag = true; svg.setPointerCapture(e.pointerId); scrub(at(e)); };
      svg.onpointermove = e => { if (drag) scrub(at(e)); };
      svg.onpointerup = svg.onpointercancel = () => { if (!drag) return; drag = false; paint(false); };
      if ($('#bdNow', c)) $('#bdNow', c).onclick = () => { frame = P.length - 1; paint(); };
    };
    // while dragging only the marks change (the bars stay, so the drag is not lost)
    const scrub = i => { if (i === frame) return; frame = i; paint(true); };
    // every muscle with what it gained, the most first
    const rank = T => {
      const ks = GX_MU.map(([k]) => k).filter(k => MAIN.includes(k) || Math.abs(T[k]) >= 10).sort((a, b) => T[b] - T[a]), mx = Math.max(1, ...ks.map(k => Math.abs(T[k])));
      // the six with the most first, the rest on request (a picked one always shows)
      const show = ui.bdAll ? ks : ks.filter((k, i) => i < 6 || k === sel);
      $('#bdRank', c).innerHTML = show.map(k => `<button class="bd-rr${k === sel ? ' on' : ''}" data-mu="${k}"><span class="bd-rn">${muName(k)}</span>
        <span class="bd-rb"><i class="${T[k] < -5 ? 'down' : 'up'}" style="width:${(Math.min(1, Math.abs(T[k]) / mx) * 100).toFixed(1)}%"></i></span><b class="${T[k] >= 20 ? 'good' : T[k] <= -20 ? 'warn' : ''}">${gTxt(T[k])}</b></button>`).join('')
        + (show.length < ks.length ? `<button class="link-btn bd-all" id="bdAll">${t('Alle {n} Muskeln', { n: ks.length })}</button>` : '');
      $$('[data-mu]', $('#bdRank', c)).forEach(b => b.onclick = () => pick(b.dataset.mu));
      if ($('#bdAll', c)) $('#bdAll', c).onclick = () => { ui.bdAll = true; rank(T); };
    };
    const paint = (fast = false) => {
      const T = tot(frame), hb = hAt(P[frame].d);
      if (gl) B3.set({ vals: vals(T), mode: 'gr', ...(hb ? { body: { mu: hb.mu, bf: hb.bf, base: hb.base } } : {}), fast });
      else $$('.bd-m', c).forEach(el => el.setAttribute('fill', gcol(shade(T[el.dataset.mu]))));
      top(T); rank(T);
      if (drag && $('.bd-bars', c)) $$('.bd-bars rect', c).forEach((r, i) => { r.classList.toggle('off', i > frame); r.classList.toggle('cur', i === frame && frame < P.length - 1); });
      else bars();
    };
    const pick = k => {
      sel = sel === k ? null : k;
      c.classList.toggle('picked', !!sel);
      if (gl) B3.select(sel ? GX_MU.findIndex(m => m[0] === sel) : -1, sel ? (BACK_MU.has(sel) ? Math.PI : 0) : null);
      $$('.bd-m', c).forEach(el => el.classList.toggle('on', el.dataset.mu === sel));
      paint();
    };
    bindSeg(c, 'bdRange', d => { range = ui.bdRange = +d; setRange(); paint(); });
    $('.bd-svg', c).addEventListener('click', e => { const m = e.target.closest('.bd-m'); if (m) pick(m.dataset.mu); else if (sel) pick(sel); });
    setRange();
    gl = mount3d(stage, D, { vals: vals(tot(frame)), mode: 'gr' }, i => { if (i >= 0) pick(GX_MU[i][0]); else if (sel) pick(sel); });
    paint();
    if (sel) { const k = sel; sel = null; pick(k); }
  }
  return { card, bind, sec, bindSec, data, col, geo, hist, grams };
})();
