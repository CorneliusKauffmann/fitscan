'use strict';
/* FitScan – gym figures: one small animated figure per exercise.
   A stick figure with real joints (torso, upper/lower arm, thigh, shin, foot) seen from the side or the front. Each
   movement is described once (a pattern: start pose A, end pose B, the gym equipment around it); hands and feet can be
   given as points, and two-bone inverse kinematics finds elbows and knees – so a bar stays on its path and feet stay
   on the floor while the body moves. Every exercise names its pattern; the equipment it uses (barbell, dumbbells,
   cable, machine) is drawn at the hands. Only figures on screen move (IntersectionObserver), and with reduced motion
   they stand still in the end pose. */
const GF = (() => {
  const T = 30, UA = 16, FA = 15, TH = 21, SH = 20, FT = 6, HD = 10, HR = 6.2;
  const rad = a => a * Math.PI / 180, deg = a => a * 180 / Math.PI;
  const at = (p, a, l) => [p[0] + l * Math.cos(rad(a)), p[1] + l * Math.sin(rad(a))];
  const ang = (p, q) => deg(Math.atan2(q[1] - p[1], q[0] - p[0]));
  // two bones from p to target q (lengths a, b), the joint bent to side s (+1 / −1): [angle 1, angle 2]
  function ik(p, q, a, b, s = 1) {
    const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, Math.hypot(q[0] - p[0], q[1] - p[1])));
    const base = ang(p, q), off = deg(Math.acos((a * a + d * d - b * b) / (2 * a * d)));
    const a1 = base + s * off, j = at(p, a1, a); return [a1, ang(j, q)];
  }
  const lerp = (a, b, k) => a + (b - a) * k;
  const lerpA = (a, b, k) => a + (((b - a + 540) % 360) - 180) * k;
  const DEF = { ka: 1, kl: 1, kt: 1, sy: 0 };   // scales missing in one pose are 1 there, not the other pose's value
  function mix(A, B, k) {
    const o = {};
    for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const a = A[key] ?? DEF[key] ?? B[key], b = B[key] ?? DEF[key] ?? A[key];
      if (key === 'eb' || key === 'kb') { o[key] = a; continue; }
      o[key] = Array.isArray(a) ? a.map((x, i) => lerp(x, b[i], k)) : typeof a === 'number' ? (/^(to|hd|ua|fa|th|sh|ft|ua2|fa2|th2|sh2|ft2)$/.test(key) ? lerpA(a, b, k) : lerp(a, b, k)) : a;
    }
    return o;
  }
  // joints of a pose. side: facing right; front: facing the viewer, the left half mirrored around the hip's x.
  function joints(q, view) {
    const hip = q.hip, to = q.to ?? -90, S = at(hip, to, T), head = at(S, q.hd ?? to, HD), ka = q.ka ?? 1, kl = q.kl ?? 1, kt = q.kt ?? 1;
    const arm = (sh, hand, ua, fa, eb) => { let a1 = ua, a2 = fa; if (hand) [a1, a2] = ik(sh, hand, UA * ka, FA * ka, eb ?? 1); const e = at(sh, a1, UA * ka); return [e, at(e, a2, FA * ka)]; };
    const leg = (hp, ank, th, sh, kb, ft) => { let a1 = th ?? 90, a2 = sh ?? 90; if (ank) [a1, a2] = ik(hp, ank, TH * kl * kt, SH * kl, kb ?? -1); const k = at(hp, a1, TH * kl * kt), an = at(k, a2, SH * kl); return [k, an, at(an, ft ?? a2 - 90, FT)]; };
    if (view === 'front') {
      const cx = hip[0], sy = q.sy || 0, Sr = [S[0] + 9, S[1] - sy], Sl = [S[0] - 9, S[1] - sy], Hr = [hip[0] + 5, hip[1]], Hl = [hip[0] - 5, hip[1]];
      const mx = p => p && [2 * cx - p[0], p[1]], mA = a => a == null ? a : 180 - a;
      const [Er, Wr] = arm(Sr, q.hand, q.ua, q.fa, q.eb), [El, Wl] = arm(Sl, mx(q.hand), mA(q.ua), mA(q.fa), -(q.eb ?? 1));
      const [Kr, Ar] = leg(Hr, q.ankle, q.th, q.sh, q.kb, 0), [Kl, Al] = leg(Hl, mx(q.ankle), mA(q.th), mA(q.sh), -(q.kb ?? -1), 180);
      return { view, S, head, Sr, Sl, Hr, Hl, Er, Wr, El, Wl, Kr, Ar, Kl, Al, Fr: [Ar[0] + 4, Ar[1]], Fl: [Al[0] - 4, Al[1]], hip };
    }
    // seen from the side (facing right) an elbow bends forward and a knee backward; eb: −1 only where an arm held out
    // to the side (back squat) shows its elbow the other way
    const [E, W] = arm(S, q.hand, q.ua, q.fa, q.eb ?? 1), [E2, W2] = arm(S, q.hand2 || (q.ua2 == null && q.hand), q.ua2 ?? q.ua, q.fa2 ?? q.fa, q.eb ?? 1);
    const [K, A, F] = leg(hip, q.ankle, q.th, q.sh, -1, q.ft), [K2, A2, F2] = leg(hip, q.ankle2 || (q.th2 == null && q.ankle), q.th2 ?? q.th, q.sh2 ?? q.sh, -1, q.ft2 ?? q.ft);
    return { view, S, head, E, W, E2, W2, K, A, F, K2, A2, F2, hip };
  }
  const f1 = x => Math.round(x * 10) / 10;
  const M = p => `M${f1(p[0])} ${f1(p[1])}`, Lp = p => `L${f1(p[0])} ${f1(p[1])}`;
  const circ = (p, r) => `M${f1(p[0] - r)} ${f1(p[1])}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const line = (a, b) => M(a) + Lp(b);
  // what is held: drawn at the hands (bar end-on from the side, the whole bar from the front), cables to the pulley
  function gear(j, P, eq) {
    let d = '', w = '';   // d: thin lines (cables, handles), w: heavy parts (plates, dumbbells)
    const hands = j.view === 'front' ? [j.Wr, j.Wl] : [j.W];
    const at2 = P.gearAt === 'S' ? (j.view === 'front' ? [[j.S[0] + 14, j.S[1] + 2], [j.S[0] - 14, j.S[1] + 2]] : [[j.S[0] - 3, j.S[1] + 1]])
      : P.gearAt === 'hip' ? [[j.hip[0] + 4, j.hip[1] - 6]] : hands;
    const pulley = (i) => { const p = P.pulley; return j.view === 'front' && i ? [2 * j.hip[0] - p[0], p[1]] : p; };
    if (eq === 'cable') {
      if (P.bar && j.view === 'front') { const c = [(j.Wr[0] + j.Wl[0]) / 2, (j.Wr[1] + j.Wl[1]) / 2]; d += line(P.pulley, c) + line([j.Wl[0] - 5, j.Wl[1]], [j.Wr[0] + 5, j.Wr[1]]); }
      else at2.forEach((h, i) => { if (P.pulley) d += line(pulley(i), h); w += circ(h, 2.2); });
      if (P.pulley) d += circ(P.pulley, 2.6) + (j.view === 'front' && !P.bar ? circ(pulley(1), 2.6) : '');
    } else if (eq === 'bar' || eq === 'ez' || eq === 'smith') {
      if (j.view === 'front') { const [a, b] = [j.Wl, j.Wr]; d += line([a[0] - 14, a[1]], [b[0] + 14, b[1]]); w += line([a[0] - 12, a[1] - 7], [a[0] - 12, a[1] + 7]) + line([b[0] + 12, b[1] - 7], [b[0] + 12, b[1] + 7]); }
      else at2.forEach(h => { w += circ(h, P.plate || 8.5); d += circ(h, 1.6); });
      if (eq === 'smith') d += `M${f1(at2[0][0])} 6V94`;
    } else if (eq === 'db' || eq === 'kb') {
      if (j.view === 'front') hands.forEach(h => { w += line([h[0] - 4.5, h[1]], [h[0] + 4.5, h[1]]); });
      else at2.forEach(h => { w += circ(h, eq === 'kb' ? 4.8 : 4.2); });
    } else if (eq === 'sling' || eq === 'rope') {   // straps up to the anchor / a rope along the floor
      at2.forEach((h, i) => { if (P.pulley) d += line(pulley(i), h); w += circ(h, 1.9); });
      if (P.pulley && eq === 'sling') d += circ(P.pulley, 1.8);
    } else if (eq === 'machine' || eq === 'plate') {
      if (!P.noHandle) at2.forEach(h => { d += circ(h, 2.4); });
      if (P.armArc && j.view === 'side') d += line(P.armArc, at2[0]);
    }
    if (P.pad) { const p = P.pad === 'ankle' ? (j.view === 'front' ? null : j.A) : P.pad === 'knee' ? j.K : null; if (p) w += circ([p[0] + (P.padOff?.[0] || 0), p[1] + (P.padOff?.[1] || 0)], 3.4); }
    if (P.sled && j.view === 'side') { const a = rad(P.sled), u = [Math.cos(a), Math.sin(a)], c = [j.F[0] - 1, j.F[1]]; w += line([c[0] - u[0] * 9, c[1] - u[1] * 9], [c[0] + u[0] * 9, c[1] + u[1] * 9]); }
    return [d, w];
  }
  function paths(P, q, eq) {
    const j = joints(q, P.v || 'side');
    let near = '', far = '';
    if (j.view === 'front') {
      near = line(j.Sl, j.Sr) + line(j.S, j.hip) + line(j.Hl, j.Hr) + M(j.Sr) + Lp(j.Er) + Lp(j.Wr) + M(j.Sl) + Lp(j.El) + Lp(j.Wl)
        + M(j.Hr) + Lp(j.Kr) + Lp(j.Ar) + Lp(j.Fr) + M(j.Hl) + Lp(j.Kl) + Lp(j.Al) + Lp(j.Fl);
    } else {
      far = M(j.S) + Lp(j.E2) + Lp(j.W2) + M(j.hip) + Lp(j.K2) + Lp(j.A2) + Lp(j.F2);
      near = M(j.hip) + Lp(j.S) + M(j.hip) + Lp(j.K) + Lp(j.A) + Lp(j.F) + M(j.S) + Lp(j.E) + Lp(j.W);
    }
    const [gd, gw] = gear(j, P, eq);
    return { near, far, head: j.head, gd, gw };
  }
  const ease = x => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  // one rep: up (concentric) 0.9 s, hold 0.25 s, down 1.3 s, rest 0.35 s
  const CYCLE = [0.9, 0.25, 1.3, 0.35], TOT = CYCLE.reduce((a, b) => a + b);
  function phase(tsec) { let x = tsec % TOT; if (x < CYCLE[0]) return ease(x / CYCLE[0]); x -= CYCLE[0]; if (x < CYCLE[1]) return 1; x -= CYCLE[1]; if (x < CYCLE[2]) return 1 - ease(x / CYCLE[2]); return 0; }

  // ---------- Patterns ----------
  // Poses: hip [x,y], to = torso angle (0 = right, 90 = down, −90 = up), hand/ankle = target points (IK) or
  // ua/fa/th/sh = segment angles; eb/kb: which way elbow/knee bend (side view: anatomical unless eb is given). View box 120 × 100, floor at y 94.
  const FLOOR = 'M6 94.5H114';
  const BENCH = FLOOR + 'M24 65H74M30 65V94M68 65V94';
  const SEAT = FLOOR + 'M40 79H66M53 79V94';
  const SEATB = SEAT + 'M46 80V36';
  const stand = { hip: [60, 53], to: -90, ankle: [60, 94] }, seat = { hip: [56, 74], to: -90, ankle: [78, 94], kb: -1 };
  const lie = { hip: [70, 60], to: 180, ankle: [88, 92], kb: -1 }, fseat = { hip: [60, 67], to: -90, th: 90, sh: 90, kt: 0.35 };
  const P = {
    press: { frame: BENCH, A: { ...lie, hand: [49, 56] }, B: { ...lie, hand: [46, 28] }, plate: 8.5 },
    press_in: { frame: FLOOR + 'M34 51L70 71H86M62 71V94M42 57L38 94', A: { hip: [74, 66], to: -150, ankle: [94, 94], hand: [57, 47] }, B: { hip: [74, 66], to: -150, ankle: [94, 94], hand: [49, 20] }, plate: 8 },
    press_de: { frame: FLOOR + 'M26 67L74 61M62 62V94M34 66V94M92 72.5v0', A: { hip: [68, 58], to: 172, ankle: [92, 72], hand: [46, 56] }, B: { hip: [68, 58], to: 172, ankle: [92, 72], hand: [44, 30] }, pad: 'ankle', plate: 8 },
    seatpress: { frame: SEATB, A: { ...seat, hand: [62, 50] }, B: { ...seat, hand: [86, 46] } },
    seatpress_in: { frame: SEATB, A: { ...seat, hand: [62, 47] }, B: { ...seat, hand: [80, 26] } },
    fly: { v: 'front', frame: FLOOR, pulley: [112, 8], A: { ...stand, ua: 8, fa: 4 }, B: { ...stand, ua: 150, fa: 172, ka: 0.42 } },
    fly_seat: { v: 'front', frame: FLOOR + 'M44 71H76', A: { ...fseat, ua: 8, fa: 4 }, B: { ...fseat, ua: 150, fa: 172, ka: 0.42 } },
    revfly: { v: 'front', frame: FLOOR + 'M44 71H76', A: { ...fseat, ua: 150, fa: 172, ka: 0.42 }, B: { ...fseat, ua: 2, fa: -2 } },
    lateral: { v: 'front', frame: FLOOR, A: { ...stand, ua: 80, fa: 86 }, B: { ...stand, ua: 4, fa: 0 } },
    frontraise: { frame: FLOOR, A: { ...stand, ua: 88, fa: 88 }, B: { ...stand, ua: -4, fa: -6 } },
    upright: { v: 'front', frame: FLOOR, A: { ...stand, hand: [64, 54], eb: -1 }, B: { ...stand, hand: [66, 26], eb: -1 } },
    ohp: { frame: SEATB, A: { ...seat, hand: [64, 43] }, B: { ...seat, hand: [59, 14] } },
    ohp_st: { frame: FLOOR, sc: 0.86, A: { ...stand, hand: [70, 24] }, B: { ...stand, hand: [63, -7] }, plate: 8 },
    shrug: { v: 'front', frame: FLOOR, A: { ...stand, ua: 88, fa: 90 }, B: { ...stand, ua: 88, fa: 90, sy: 4.5 } },
    pulldown: { v: 'front', frame: 'M6 94.5H114M42 72H78', pulley: [60, 2], bar: true, A: { ...fseat, hand: [84, 8] }, B: { ...fseat, hand: [82, 36] } },
    pullup: { v: 'front', frame: 'M14 9H106', A: { hip: [60, 70], to: -90, hand: [78, 10], th: 98, sh: 112 }, B: { hip: [60, 56], to: -90, hand: [80, 10], th: 98, sh: 112 }, sc: 0.86 },
    row: { frame: FLOOR + 'M26 81H56M86 70V88', pulley: [108, 60], A: { hip: [40, 76], to: -68, ankle: [84, 80], hand: [84, 58] }, B: { hip: [40, 76], to: -96, ankle: [84, 80], hand: [44, 56] } },
    row_mach: { frame: SEAT + 'M64 30V62', A: { ...seat, hand: [90, 50] }, B: { ...seat, hand: [64, 55] } },
    row_bent: { frame: FLOOR, A: { hip: [54, 53], to: -32, ankle: [58, 94], ua: 90, fa: 90 }, B: { hip: [54, 53], to: -32, ankle: [58, 94], hand: [66, 56] } },
    straight: { frame: FLOOR, pulley: [100, 4], A: { ...stand, to: -84, ua: -38, fa: -38 }, B: { ...stand, to: -84, ua: 92, fa: 92 } },
    facepull: { frame: FLOOR, pulley: [108, 16], A: { ...stand, hand: [92, 18] }, B: { ...stand, hand: [68, 13] } },
    dead: { frame: FLOOR, plate: 10, A: { hip: [46, 64], to: -34, ankle: [62, 94], hand: [70, 83] }, B: { hip: [61, 53], to: -90, ankle: [62, 94], hand: [62, 54] } },
    rdl: { frame: FLOOR, plate: 9, A: { hip: [44, 54], to: -36, ankle: [52, 94], hand: [68, 74] }, B: { hip: [51, 53], to: -90, ankle: [52, 94], hand: [52, 54] } },
    hyper: { frame: 'M22 85H42M30 85L26 94M60 61a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0M64 66L58 94', A: { hip: [62, 52], to: 62, ankle: [33, 81], ua: -133, fa: 77 }, B: { hip: [62, 52], to: -40, ankle: [33, 81], ua: 125, fa: -25 } },
    curl: { frame: FLOOR, A: { ...stand, ua: 94, fa: 94 }, B: { ...stand, ua: 98, fa: -62 } },
    curl_in: { frame: FLOOR + 'M36 82L62 76M40 82L28 40', A: { hip: [52, 74], to: -118, ankle: [78, 94], ua: 92, fa: 92 }, B: { hip: [52, 74], to: -118, ankle: [78, 94], ua: 92, fa: -40 } },
    preacher: { frame: SEAT + 'M60 49L74 64', A: { ...seat, ua: 48, fa: 40 }, B: { ...seat, ua: 48, fa: -96 } },
    pushdown: { frame: FLOOR, pulley: [72, 2], A: { ...stand, ua: 96, fa: -12 }, B: { ...stand, ua: 96, fa: 86 } },
    ohext: { frame: FLOOR, pulley: [12, 52], A: { ...stand, ua: -96, fa: 104 }, B: { ...stand, ua: -96, fa: -98 } },
    skull: { frame: BENCH, A: { ...lie, ua: -112, fa: 122 }, B: { ...lie, ua: -98, fa: -98 } },
    kick: { frame: FLOOR + 'M78 66H104M100 66V94', A: { hip: [48, 53], to: -14, ankle: [52, 94], ua: 170, fa: 88, hand2: [92, 64] }, B: { hip: [48, 53], to: -14, ankle: [52, 94], ua: 170, fa: 172, hand2: [92, 64] } },
    dip: { frame: 'M44 51H80', A: { hip: [58, 58], to: -80, hand: [62, 50], th: 100, sh: 150 }, B: { hip: [61, 48], to: -88, hand: [62, 50], th: 100, sh: 150 } },
    pushup: { frame: FLOOR, A: { hip: [60, 86], to: -8, ankle: [20, 92], hand: [84, 93] }, B: { hip: [57, 74.6], to: -25, ankle: [20, 92], hand: [84, 93] } },
    pullover: { frame: BENCH, A: { ...lie, ua: -168, fa: -170 }, B: { ...lie, ua: -96, fa: -96 } },
    squat: { frame: FLOOR, gearAt: 'S', plate: 9.5, A: { hip: [44, 70], to: -58, ankle: [60, 94], hand: [55, 41], eb: -1 }, B: { hip: [58, 53], to: -88, ankle: [60, 94], hand: [54, 20], eb: -1 } },
    fsquat: { frame: FLOOR, plate: 9, A: { hip: [46, 71], to: -66, ankle: [60, 94], hand: [60, 38.5] }, B: { hip: [58, 53], to: -88, ankle: [60, 94], hand: [61, 18] } },
    goblet: { frame: FLOOR, A: { hip: [46, 71], to: -68, ankle: [60, 94], hand: [64, 47] }, B: { hip: [58, 53], to: -88, ankle: [60, 94], hand: [66, 27] } },
    hack: { frame: FLOOR + 'M28 86L56 16M66 92H92', gearAt: 'S', noHandle: true, A: { hip: [44, 70], to: -66, ankle: [74, 90], ua: 70, fa: -30 }, B: { hip: [54, 50], to: -68, ankle: [74, 90], ua: 70, fa: -30 } },
    legpress: { frame: FLOOR + 'M22 88L56 72M30 84L20 50M60 70L104 32', sled: 132, A: { hip: [40, 76], to: -116, ankle: [64, 62], ua: 70, fa: 20 }, B: { hip: [40, 76], to: -116, ankle: [80, 49], ua: 70, fa: 20 } },
    legpress_s: { frame: FLOOR + 'M24 80H54M30 80L26 40', sled: 90, A: { hip: [42, 76], to: -104, ankle: [70, 70], ua: 80, fa: 20 }, B: { hip: [42, 76], to: -104, ankle: [84, 72], ua: 80, fa: 20 } },
    lunge: { frame: FLOOR, A: { hip: [56, 70], to: -90, ankle: [72, 94], ankle2: [34, 94], ua: 92, fa: 92 }, B: { hip: [56, 56], to: -90, ankle: [72, 94], ankle2: [40, 94], ua: 92, fa: 92 } },
    legext: { frame: SEATB, pad: 'ankle', padOff: [2, -2], A: { ...seat, ankle: null, th: 0, sh: 100, ua: 100, fa: 70 }, B: { ...seat, ankle: null, th: 0, sh: 4, ua: 100, fa: 70 } },
    legcurl: { frame: FLOOR + 'M22 63H88M30 63V94M80 63V94', pad: 'ankle', padOff: [1, -3], A: { hip: [56, 58], to: 180, hd: 190, th: 0, sh: 2, ua: 150, fa: 40 }, B: { hip: [56, 58], to: 180, hd: 190, th: 0, sh: -110, ua: 150, fa: 40 } },
    legcurl_s: { frame: SEATB, pad: 'ankle', padOff: [2, -1], A: { ...seat, ankle: null, th: 0, sh: 4, ua: 100, fa: 70 }, B: { ...seat, ankle: null, th: 0, sh: 112, ua: 100, fa: 70 } },
    thrust: { frame: FLOOR + 'M14 66H34M24 66V94', gearAt: 'hip', plate: 9, A: { hip: [52, 80], to: -170, hd: -150, ankle: [74, 94], ua: 60, fa: 20 }, B: { hip: [54, 62], to: -178, hd: -150, ankle: [74, 94], ua: 60, fa: 20 } },
    gkick: { frame: FLOOR + 'M84 50V94', pulley: [20, 90], A: { hip: [60, 53], to: -70, ankle: [60, 94], ankle2: [58, 92], hand: [84, 52] }, B: { hip: [60, 53], to: -70, ankle: [60, 94], ankle2: [24, 80], hand: [84, 52] } },
    abduct: { v: 'front', frame: FLOOR + 'M44 71H76', A: { ...fseat, th: 84, kt: 0.7, sh: 92, ua: 96, fa: 80 }, B: { ...fseat, th: 30, kt: 0.7, sh: 84, ua: 96, fa: 80 } },
    adduct: { v: 'front', frame: FLOOR + 'M44 71H76', A: { ...fseat, th: 30, kt: 0.7, sh: 84, ua: 96, fa: 80 }, B: { ...fseat, th: 84, kt: 0.7, sh: 92, ua: 96, fa: 80 } },
    calf: { frame: FLOOR + 'M50 92H76', gearAt: 'S', noHandle: true, A: { ...stand, hip: [60, 51], ankle: [60, 92], ft: 2, ua: 70, fa: -30 }, B: { ...stand, hip: [60, 45], ankle: [60, 86], ft: 30, ua: 70, fa: -30 } },
    calf_s: { frame: SEAT + 'M70 66H90', noHandle: true, A: { ...seat, ankle: [78, 93], ft: 2, ua: 60, fa: 10 }, B: { ...seat, hip: [56, 74], ankle: [78, 88], ft: 34, ua: 60, fa: 10 } },
    crunch: { frame: FLOOR, A: { hip: [56, 90], to: 180, hd: 186, ankle: [86, 92], ua: -120, fa: -150 }, B: { hip: [56, 90], to: -150, hd: -130, ankle: [86, 92], ua: -100, fa: -150 } },
    crunch_m: { frame: SEAT + 'M42 80L40 30', A: { ...seat, to: -94, ua: 62, fa: -100 }, B: { ...seat, to: -42, hd: -30, ua: 114, fa: -48 } },
    ccrunch: { frame: FLOOR, pulley: [70, 4], A: { hip: [50, 66], to: -70, ankle: [26, 94], th: 90, sh: 180, hand: [66, 28] }, B: { hip: [50, 66], to: -6, ankle: [26, 94], th: 90, sh: 180, hand: [87, 55] } },
    legraise: { frame: 'M14 9H106', sc: 0.86, A: { hip: [60, 70], to: -90, ua: -88, fa: -88, th: 92, sh: 92 }, B: { hip: [60, 70], to: -90, ua: -88, fa: -88, th: 4, sh: 4 } },
    kneeraise: { frame: 'M44 54H82M50 22V94', A: { hip: [60, 66], to: -90, ua: 90, fa: 0, th: 92, sh: 92 }, B: { hip: [60, 66], to: -90, ua: 90, fa: 0, th: -10, sh: 88 } },
    plank: { frame: FLOOR, A: { hip: [56, 80], to: -14, ankle: [22, 92], ua: 90, fa: 0 }, B: { hip: [56, 78], to: -16, ankle: [22, 92], ua: 90, fa: 0 } },
    rollout: { frame: FLOOR, A: { hip: [50, 72], to: -40, ankle: [34, 92], th: 90, sh: 180, hand: [70, 90] }, B: { hip: [54, 80], to: -8, ankle: [34, 92], th: 90, sh: 180, hand: [96, 90] } },
    wrist: { frame: SEAT + 'M66 66H86', A: { ...seat, ua: 54, fa: 4 }, B: { ...seat, ua: 54, fa: -40 } },
    dbfly: { frame: BENCH, A: { ...lie, ua: -40, fa: -150, ka: 0.42 }, B: { ...lie, ua: -88, fa: -92 } },
    fly_low: { v: 'front', frame: FLOOR, pulley: [112, 90], A: { ...stand, ua: 52, fa: 46 }, B: { ...stand, ua: -122, fa: -138, ka: 0.5 } },
    row_db: { frame: FLOOR + 'M78 66H104M100 66V94', A: { hip: [48, 53], to: -14, ankle: [52, 94], ua: 90, fa: 90, hand2: [92, 64] }, B: { hip: [48, 53], to: -14, ankle: [52, 94], hand: [66, 52], hand2: [92, 64] } },
    curl_c: { frame: FLOOR, pulley: [76, 92], A: { ...stand, ua: 94, fa: 94 }, B: { ...stand, ua: 98, fa: -62 } },
    ohext_db: { frame: SEATB, A: { ...seat, ua: -96, fa: 104 }, B: { ...seat, ua: -96, fa: -98 } },
    dip_m: { frame: SEATB, A: { ...seat, hand: [68, 54] }, B: { ...seat, hand: [66, 72] } },
    tri_m: { frame: SEAT + 'M60 49L74 64', A: { ...seat, ua: 48, fa: -76 }, B: { ...seat, ua: 48, fa: 42 } },
    bulgarian: { frame: FLOOR + 'M12 70H38M18 70V94', A: { hip: [56, 70], to: -90, ankle: [72, 94], ankle2: [30, 69], ua: 92, fa: 92 }, B: { hip: [58, 56], to: -90, ankle: [72, 94], ankle2: [30, 69], ua: 92, fa: 92 } },
    invrow: { frame: FLOOR + 'M67.4 44a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0M72.6 44H98M98 40V94', A: { hip: [48.7, 80.2], to: -17, th: 163, sh: 163, ft: 80, hand: [70, 44] }, B: { hip: [45.1, 71.8], to: -30, th: 150, sh: 150, ft: 80, hand: [70, 44] } },
    invrow_s: { frame: FLOOR, pulley: [104, 4], A: { hip: [48.7, 80.2], to: -17, th: 163, sh: 163, ft: 80, hand: [88.4, 43.5] }, B: { hip: [45.1, 71.8], to: -30, th: 150, sh: 150, ft: 80, hand: [76, 46] } },
    pushup_k: { frame: FLOOR, A: { hip: [56, 82], to: -12, ankle: [20, 92], th: 170, sh: 176, hand: [84, 93] }, B: { hip: [55, 73], to: -28, ankle: [20, 92], th: 165, sh: 176, hand: [84, 93] } },
    pike: { frame: FLOOR, A: { hip: [52, 50], to: 58, hd: 70, ankle: [22, 92], hand: [80, 93] }, B: { hip: [54, 60], to: 66, hd: 80, ankle: [22, 92], hand: [80, 93] } },
    benchdip: { frame: FLOOR + 'M18 62H46M24 62V94M40 62V94', A: { hip: [50, 78], to: -84, ankle: [92, 92], hand: [42, 61], eb: 1 }, B: { hip: [49, 63], to: -88, ankle: [92, 92], hand: [42, 61], eb: 1 } },
    swing: { frame: FLOOR, A: { hip: [46, 58], to: -38, ankle: [56, 94], hand: [56, 84] }, B: { hip: [56, 53], to: -88, ankle: [56, 94], hand: [86, 26] } },
    farmer: { frame: FLOOR, A: { hip: [60, 53], to: -90, ankle: [70, 94], ankle2: [48, 94], ua: 90, fa: 90 }, B: { hip: [60, 53], to: -90, ankle: [52, 94], ankle2: [70, 94], ua: 90, fa: 90 } },
    stepup: { frame: FLOOR + 'M62 74H96M66 74V94M92 74V94', A: { hip: [54, 60], to: -88, ankle: [72, 74], ankle2: [44, 94], ua: 92, fa: 92 }, B: { hip: [66, 40], to: -90, ankle: [72, 74], ankle2: [62, 70], ua: 92, fa: 92 } },
    boxjump: { frame: FLOOR + 'M74 64H104M78 64V94M100 64V94', A: { hip: [44, 70], to: -62, ankle: [52, 94], ua: 150, fa: 150 }, B: { hip: [76, 32], to: -84, ankle: [86, 64], ua: -60, fa: -60 } },
    wallsit: { frame: FLOOR + 'M36 6V94', A: { hip: [42, 70], to: -90, ankle: [64, 94], ua: 92, fa: 92 }, B: { hip: [42, 71], to: -90, ankle: [64, 94], ua: 92, fa: 92 } },
    bridge: { frame: FLOOR, A: { hip: [58, 88], to: 178, hd: 180, ankle: [78, 94], ua: 6, fa: 2 }, B: { hip: [58, 74], to: 152, hd: 172, ankle: [78, 94], ua: 14, fa: 8 } },
    lyleg: { frame: FLOOR, A: { hip: [60, 90], to: 180, hd: 186, th: 2, sh: 2, ua: 2, fa: 2 }, B: { hip: [60, 90], to: 180, hd: 186, th: -86, sh: -86, ua: 2, fa: 2 } },
    kneehang: { frame: 'M14 9H106', sc: 0.86, A: { hip: [60, 70], to: -90, ua: -88, fa: -88, th: 92, sh: 92 }, B: { hip: [60, 70], to: -90, ua: -88, fa: -88, th: -4, sh: 86 } },
    climber: { frame: FLOOR, A: { hip: [58, 76], to: -22, ankle: [22, 92], ankle2: [56, 88], hand: [84, 93] }, B: { hip: [58, 76], to: -22, ankle: [56, 88], ankle2: [22, 92], hand: [84, 93] } },
    burpee: { frame: FLOOR, sc: 0.9, A: { hip: [60, 86], to: -8, ankle: [22, 92], hand: [84, 93] }, B: { hip: [60, 50], to: -90, ankle: [60, 94], hand: [64, -8] } },
    ropes: { frame: FLOOR, pulley: [116, 92], A: { hip: [50, 60], to: -78, ankle: [58, 94], hand: [80, 50] }, B: { hip: [50, 60], to: -78, ankle: [58, 94], hand: [80, 68] } },
    calf_lp: { frame: FLOOR + 'M24 80H54M30 80L26 40', sled: 90, noHandle: true, A: { hip: [42, 76], to: -104, ankle: [82, 71], ua: 80, fa: 20, ft: -100 }, B: { hip: [42, 76], to: -104, ankle: [82, 71], ua: 80, fa: 20, ft: -62 } },
  };
  // cable versions of free-weight movements: the same pose, a pulley added
  Object.assign(P, { frontraise_c: { ...P.frontraise, pulley: [44, 93] }, upright_c: { ...P.upright, pulley: [60, 93], bar: true }, kick_c: { ...P.kick, pulley: [112, 70] } });

  // ---------- Elements ----------
  const live = new Set(); let raf = 0, io = null, t0 = performance.now();
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(el, k) {
    const P0 = P[el.dataset.pat] || P.curl, q = mix(P0.A, P0.B, k), r = paths(P0, q, el.dataset.eq);
    el._far.setAttribute('d', r.far); el._near.setAttribute('d', r.near); el._gd.setAttribute('d', r.gd); el._gw.setAttribute('d', r.gw);
    el._head.setAttribute('cx', f1(r.head[0])); el._head.setAttribute('cy', f1(r.head[1]));
  }
  function loop(now) {
    raf = 0; if (!live.size) return;
    const k = phase((now - t0) / 1000);
    for (const el of live) { if (!el.isConnected) { live.delete(el); continue; } draw(el, phase((now - t0) / 1000 + (+el.dataset.off || 0))); }
    raf = requestAnimationFrame(loop);
  }
  const start = () => { if (!raf && live.size) raf = requestAnimationFrame(loop); };
  // <svg> markup; GF.mount(root) brings every figure in root to life
  function svg(ex, cls = '') {
    const pat = ex?.pat || 'curl', P0 = P[pat] || P.curl, sc = P0.sc || 1;
    const tr = sc !== 1 ? ` transform="translate(60 50) scale(${sc}) translate(-60 -50)"` : '';
    return `<svg class="gfig ${cls}" viewBox="0 0 120 100" data-pat="${pat}" data-eq="${ex?.eq || 'bw'}" aria-hidden="true"><g${tr}><path class="gf-frame" d="${P0.frame || FLOOR}"/>
      <path class="gf-far"/><path class="gf-gd"/><path class="gf-near"/><path class="gf-gw"/><circle class="gf-head" r="${HR}"/></g></svg>`;
  }
  function mount(root, { still = false } = {}) {
    for (const el of root.querySelectorAll('svg.gfig:not([data-on])')) {
      el.dataset.on = 1; el._far = el.querySelector('.gf-far'); el._near = el.querySelector('.gf-near'); el._gd = el.querySelector('.gf-gd'); el._gw = el.querySelector('.gf-gw'); el._head = el.querySelector('.gf-head');
      el.dataset.off = (Math.random() * 0.6).toFixed(2);
      draw(el, still || el.classList.contains('still') || reduce() ? 1 : 0.35);
      if (still || el.classList.contains('still') || reduce()) continue;
      if (!io && 'IntersectionObserver' in window) io = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); } start(); });
      if (io) io.observe(el); else { live.add(el); start(); }
    }
  }
  return { svg, mount, P, _paths: paths, _mix: mix, _draw: draw, _joints: joints };
})();
