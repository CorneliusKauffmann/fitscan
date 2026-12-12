'use strict';
/* FitScan – KI-Blick: the camera scan's body-fat estimate made more accurate by a look at the photos.
   Why: the camera model (bodyscan.js) knows weight, height, age and the waist, but not what is under the waist – muscle
   or fat. That is most of what it still gets wrong (NHANES: ±3.2 points for men, ±3.6 for women even with the true
   waist; muscular people read too high, soft ones too low). A vision model sees exactly that part: how defined belly,
   flanks, back and arms are.
   How:
   1. Privacy first, on the phone. Each photo of the scan becomes an anonymous picture before anything leaves:
      everything above the neck removed, the background replaced by flat grey right up to the body (a small matting
      network, MODNet, draws the outline; MediaPipe's person mask, its joints and the body's own colours check it and
      take off what is not body, the outline is rounded off where something was cut away: cutout; without the network
      the colours next to each edge pixel decide alone), an opaque bar
      over groin and buttocks (on request also the chest), cut to the body, at most 1024 px, re-encoded as JPEG (no
      location, no device data). The person sees exactly these pictures and sends them with one tap; FitScan keeps none.
   2. The model gets the pictures plus sex, age, height and weight – not the camera's result, so its view stays its own
      (shown our number, it would mostly repeat it). It describes what it sees region by region, rates the muscularity
      and gives a DXA-scale estimate. One request per scan (more answers barely help and would use up the free quota).
   3. Both estimates are combined by how reliable each is, allowing for errors that go together (both know weight and
      height): BA.combine. When they disagree more than their errors explain, the range widens instead of pretending.
   4. After a DXA reference the camera model counts alone: its person-level error is then gone, what is left is a few
      tenths of scan noise – less than one AI answer scatters (v6_sim.js, part 5). The AI view is not offered then.
   The error assumptions and the simulation behind them: docs/validierung/README.md (KI-Blick, v6_*). */
const BA = (() => {
  // sys: error of one visual estimate against DXA that stays the same for a person; run: how much two answers to the
  // same photos differ; photo: what other photos of the same day change; rho: how much the AI's error goes together
  // with the camera model's; k*: how much less sure poor photos make the AI.
  // sys 5: no study has measured a general vision model against DXA; dedicated photo apps reach 1.5–2.8 (mean absolute
  // error), estimates without a photo 3.4. 5 is the value that costs least if the truth is anywhere between 3 and 8
  // (v6_sim.js, part 3): it still gains when the AI is good and loses at most 0.3 points when it is poor.
  const ERR = { sys: 5, run: 1.5, photo: 0.8, rho: 0.3, kLite: 1.15, kConf: 1.2, kLoose: 1.3, kLight: 1.1 };
  // One answer per scan: more answers (median) barely help – the AI's error is mostly the same for a person on every
  // try (v6_sim.js, part 4: 3 answers 3.31 instead of 3.34 points) – and would use up the free quota three times as fast.
  const N = 1;
  const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const clampBf = x => Math.min(60, Math.max(3, x));
  const r1 = x => Math.round(x * 10) / 10;

  // The model's answers → one estimate with its uncertainty. outs: parsed answers; lite: the smaller model answered.
  function pool(outs, { lite = false } = {}) {
    const ok = (outs || []).filter(o => o && o.usable !== false && Number.isFinite(+o.bf) && +o.bf >= 3 && +o.bf <= 60);
    if (!ok.length) return null;
    const bfs = ok.map(o => +o.bf), n = ok.length, bf = med(bfs), mean = bfs.reduce((s, x) => s + x, 0) / n;
    const spread = n > 1 ? Math.sqrt(bfs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
    // answers that scatter more than usual: trust each of them less
    const run = Math.max(ERR.run, spread);
    const most = (f, v) => ok.filter(o => f(o) === v).length * 2 > n;
    let k = lite ? ERR.kLite : 1;
    if (most(o => o.confidence, 'low')) k *= ERR.kConf;
    if (ok.some(o => o.clothing === 'loose')) k *= ERR.kLoose;
    if (most(o => o.lighting === 'harsh_top' || o.lighting === 'dim', true)) k *= ERR.kLight;
    // the median of n answers: its run-to-run part shrinks with n (×1.2 for the median instead of the mean)
    const runN = (n > 1 ? 1.2 : 1) * run / Math.sqrt(n);
    const sd = Math.sqrt((ERR.sys * k) ** 2 + runN ** 2 + ERR.photo ** 2), rep = Math.hypot(runN, ERR.photo);
    // the answer closest to the median speaks for all (its cues and summary)
    const rep0 = ok.reduce((a, o) => Math.abs(+o.bf - bf) < Math.abs(+a.bf - bf) ? o : a, ok[0]);
    const problems = [...new Set(ok.flatMap(o => o.problems || []).map(s => String(s).trim()).filter(Boolean))].slice(0, 3);
    return { bf: r1(bf), sd: Math.round(sd * 100) / 100, rep: Math.round(rep * 100) / 100, n, spread: r1(spread), k: Math.round(k * 100) / 100,
      lo: r1(med(ok.map(o => +o.bf_low).filter(Number.isFinite)) ?? bf), hi: r1(med(ok.map(o => +o.bf_high).filter(Number.isFinite)) ?? bf),
      musc: Math.round(med(ok.map(o => +o.muscularity).filter(Number.isFinite)) || 3), cues: (rep0.cues || []).slice(0, 8), summary: String(rep0.summary || ''),
      problems, quality: { lighting: rep0.lighting, clothing: rep0.clothing, pose: rep0.pose } };
  }

  // Camera model A ({ bf, se, lo, hi, … } from BS.fromWaist) and AI estimate B (pool) → one estimate.
  // Weights from the two spreads and their correlation (best linear unbiased combination of two estimates). If they
  // differ by more than their errors explain, at least one of them is off by an amount nobody knows: the variance grows
  // by the unexplained part (as a random-effects meta-analysis does) and the result says so.
  function combine(A, B) {
    if (!A) return null;
    if (!B) return A;
    const sa = A.se, sb = B.sd, r = ERR.rho, b = B.bf, den = sa * sa + sb * sb - 2 * r * sa * sb;
    const w = Math.min(1, Math.max(0, (sa * sa - r * sa * sb) / den));
    const d = b - A.bf, z = d / Math.sqrt(den), extra = Math.max(0, d * d - den);
    const v = sa * sa * sb * sb * (1 - r * r) / den + (w * w + (1 - w) * (1 - w)) / 2 * extra, se = Math.sqrt(v);
    const bf = (1 - w) * A.bf + w * b;
    return { ...A, bf: clampBf(bf), lo: clampBf(bf - 1.96 * se), hi: clampBf(bf + 1.96 * se), se, ai: { bf: b, sd: sb, w, d, z, disagree: Math.abs(z) > 2 }, camBf: A.bf, camSe: A.se };
  }
  // How far two results in a row typically are apart (body-fat points): the camera's and the AI's repeat spread, weighted.
  const repeat = (repA, ai) => ai ? Math.hypot((1 - ai.w) * repA, ai.w * (ai.rep ?? Math.hypot(ERR.run, ERR.photo))) : repA;

  // ---------- Privacy: the picture that may leave the phone ----------
  const BG = [217, 221, 227], BAR = '#3f4650', EDGE = 1024;
  // Mean over a (2r+1)² box, edges repeated: two passes of running sums, so the cost does not grow with r. out may be src.
  function boxMean(src, W, H, r, out, tmp) {
    for (let y = 0; y < H; y++) {
      const o = y * W; let s = 0;
      for (let x = -r; x <= r; x++) s += src[o + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) { tmp[o + x] = s; s += src[o + Math.min(W - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
    }
    const k = 1 / (2 * r + 1) ** 2;
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) { out[y * W + x] = s * k; s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; }
    }
    return out;
  }
  // Squared distance of every pixel to the nearest pixel with on[i] = 1 (Felzenszwalb & Huttenlocher 2012: the exact
  // Euclidean distance transform, one pass over the columns and one over the rows, each a lower envelope of parabolas).
  function edt(on, W, H) {
    const INF = 1e20, N = W * H, D = new Float64Array(N), L = Math.max(W, H);
    const f = new Float64Array(L), d = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
    const line = n => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
    };
    for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = on[y * W + x] ? 0 : INF; line(H); for (let y = 0; y < H; y++) D[y * W + x] = d[y]; }
    for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) f[x] = D[o + x]; line(W); for (let x = 0; x < W; x++) D[o + x] = d[x]; }
    return D;
  }
  // What of the photo stays. Cutting the body out along MediaPipe's person mask cut into it: the mask is coarse and often
  // misses the outer part of the arms, the flanks or the back – the arms looked thin, the body was not the body any more,
  // and the AI judged a wrong outline. So the cut no longer follows the body: it keeps the body plus a margin, and only
  // beyond the margin does the picture fade to grey. Kept are (1) the mask, at a low threshold, grown by about 1 cm and
  // fading out by 2.5 cm, and (2) capsules along the joints the pose found (upper arms, forearms, torso, thighs), as wide
  // as a muscular limb, so a limb the mask missed is still whole; they fade out right at their edge. The real outline
  // therefore stands against a narrow strip of the real wall, whatever the mask got wrong – a few centimetres of wall,
  // not the room. Returns { a: what stays, 0…1 with a soft edge, body: the mask itself, 0…1 }, both at picture size.
  function region(P, mask, mw, mh, W, H, torso, src, matte) {
    const N = W * H, body = new Float32Array(N), keep = new Float32Array(N), caps = new Uint8Array(N), cores = new Uint8Array(N);
    if (mw === W && mh === H) for (let i = 0; i < N; i++) body[i] = mask[i] / 255;
    else {
      const sx = (mw - 1) / Math.max(1, W - 1), sy = (mh - 1) / Math.max(1, H - 1);
      for (let y = 0; y < H; y++) {
        const fy = y * sy, y0 = fy | 0, y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
        for (let x = 0; x < W; x++) {
          const fx = x * sx, x0 = fx | 0, x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
          body[y * W + x] = ((mask[y0 * mw + x0] * (1 - tx) + mask[y0 * mw + x1] * tx) * (1 - ty) + (mask[y1 * mw + x0] * (1 - tx) + mask[y1 * mw + x1] * tx) * ty) / 255;
        }
      }
    }
    // a low threshold: what the mask is unsure about counts as body
    for (let i = 0; i < N; i++) keep[i] = body[i] > 0.25 ? 1 : 0;
    // capsule from a to b with radius r (only joints the pose is fairly sure of)
    const cap = (a, b, r) => {
      if (!a || !b || Math.min(a.v, b.v) < 0.5) return;
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)), x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x) + r));
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)), y1 = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y) + r));
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1, r2 = r * r;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / L2)), ex = a.x + t * dx - x, ey = a.y + t * dy - y;
        const e2 = ex * ex + ey * ey; if (e2 <= r2) { caps[y * W + x] = 1; if (e2 <= 0.36 * r2) cores[y * W + x] = 1; }
      }
    };
    // torso length ~ 50 cm: upper arm 0.12 (6 cm: a strong arm with its deltoid), forearm 0.09, thigh 0.17
    for (const [i, j, r] of [[11, 13, 0.12], [12, 14, 0.12], [13, 15, 0.09], [14, 16, 0.09], [11, 23, 0.14], [12, 24, 0.14], [11, 12, 0.1], [23, 24, 0.15], [23, 25, 0.17], [24, 26, 0.17]]) cap(P[i], P[j], r * torso);
    // the true distance to each (the same margin in every direction): full picture up to the margin, then a soft fade
    const dm = Math.max(3, 0.022 * torso), fade = Math.max(4, 0.03 * torso), dB = edt(keep, W, H), dC = edt(caps, W, H);
    const ramp = d => { const q = Math.min(1, Math.max(0, 1 - d / fade)); return q * q * (3 - 2 * q); };
    for (let i = 0; i < N; i++) keep[i] = Math.max(ramp(Math.sqrt(dB[i]) - dm), ramp(Math.sqrt(dC[i])));
    if (!src) return { a: keep, body };
    const c = cutout(src, W, H, keep, body, caps, torso, matte, cores);
    return c.a ? { a: c.a, fgc: c.fgc, body, nn: true } : { a: c, body };
  }
  // fitscan-v50: the margin above (body, a few cm of wall, then grey) is only where the body can be. Inside it every
  // pixel is decided on its own: does its colour look like the skin or clothes right next to it, or like the wall right
  // next to it? The local colour models come from what is certain – deep inside the mask is body, beyond the margin is
  // room – gathered in windows around each pixel (box filters, so the cost does not grow with the window), at two
  // sizes so a pixel far from either still finds both. The mask's own value counts as a prior: where the colours are
  // alike (beige tiles, tanned skin) the mask decides, where they differ the colour does, so an arm the mask missed is
  // still kept and the wall between arm and torso goes; inside the joints' capsules unclear colour stays body. Then: drop wall islands that look like skin (only what hangs on
  // the certain body stays), fill small holes in the body (navel, shadows), never cut into the certain body, and a
  // one-pixel soft edge. The wall that stays is a hairline, not a strip.
  function cutout(src, W, H, reach, body, caps, torso, matte, cores) {
    const N = W * H, tmp = new Float32Array(N), C = [new Float32Array(N), new Float32Array(N), new Float32Array(N)], sq = new Float32Array(N);
    // colour features: brightness at half weight (shadows on skin change it), and the two hue axes red−green, green−blue
    // (they tell tanned skin from beige tiles); 0…1 scale
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const r = src[j] / 255, g = src[j + 1] / 255, b = src[j + 2] / 255, f0 = (r + g + b) / 6, f1 = r - g, f2 = g - b;
      C[0][i] = f0; C[1][i] = f1; C[2][i] = f2; sq[i] = f0 * f0 + f1 * f1 + f2 * f2;
    }
    // certain body: the mask sure and at least ~1 cm inside its edge; certain room: beyond the margin
    const outM = new Uint8Array(N); for (let i = 0; i < N; i++) outM[i] = body[i] < 0.5 ? 1 : 0;
    const dIn = edt(outM, W, H), e2 = Math.max(2, 0.02 * torso) ** 2;
    const fg = new Float32Array(N), bg = new Float32Array(N);
    let nF = 0, nM = 0;
    for (let i = 0; i < N; i++) { fg[i] = body[i] > 0.85 && dIn[i] > e2 ? 1 : 0; bg[i] = reach[i] <= 0.001 ? 1 : 0; nF += fg[i]; nM += body[i] > 0.5; }
    // too little certain body to learn from: the margin as before
    if (nF < 0.2 * nM || nF < 500) return reach;
    // weighted colour moments of each class in a window: count, mean colour, mean squared length
    const moments = (w, r) => {
      const n = boxMean(w, W, H, r, new Float32Array(N), tmp), m = [0, 1, 2].map(c => { const x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = w[i] * C[c][i]; return boxMean(x, W, H, r, x, tmp); });
      const s = new Float32Array(N); for (let i = 0; i < N; i++) s[i] = w[i] * sq[i]; boxMean(s, W, H, r, s, tmp);
      return { n, m, s };
    };
    const r1 = Math.max(4, Math.round(0.1 * torso)), r2 = Math.max(8, Math.round(0.3 * torso));
    const F1 = moments(fg, r1), F2 = moments(fg, r2), B1 = moments(bg, r1), B2 = moments(bg, r2);
    const p = new Float32Array(N), v0 = 0.015 ** 2, lg = x => Math.log(x / (1 - x));
    // a colour's distance to a class: Gaussian with the window's mean and spread (the near window weighs 4× the far one)
    const dist = (A1, A2, i) => {
      const n = 4 * A1.n[i] + A2.n[i]; if (n < 1e-4) return null;
      let d = 0, mm = 0;
      for (let c = 0; c < 3; c++) { const mu = (4 * A1.m[c][i] + A2.m[c][i]) / n; d += (C[c][i] - mu) ** 2; mm += mu * mu; }
      const v = Math.max(0, ((4 * A1.s[i] + A2.s[i]) / n - mm) / 3) + v0;
      return d / v / 2 + 1.5 * Math.log(v);
    };
    if (matte) { const r = fromMatte(); if (r) return r; }
    for (let i = 0; i < N; i++) {
      if (reach[i] <= 0.001) { p[i] = 0; continue; }
      if (fg[i]) { p[i] = 1; continue; }
      const dF = dist(F1, F2, i), dB = dist(B1, B2, i);
      const col = dF == null || dB == null ? 0 : Math.max(-6, Math.min(6, 0.5 * (dB - dF)));
      // inside a limb's capsule the mask may not speak against the body (it often misses the outer arm): unclear colour keeps
      const ml = 0.8 * lg(Math.min(0.98, Math.max(0.02, body[i]))), z = col + (caps[i] ? Math.max(0, ml) : ml);
      p[i] = 1 / (1 + Math.exp(-z));
    }
    // The neural matte (MODNet, see matte below): its soft edge is the body's edge. Two checks on it: only where the body
    // can be at all (the margin above), and where it keeps clearly more than MediaPipe's mask (more than ~6 mm beyond),
    // only what looks like the body next to it – a bag or a towel hanging at the shoulder is not skin. Then the edge
    // pixels, part body and part wall, get the wall's share taken out of their colour, so no light seam stays around
    // the body. Returns null if the matte and the mask disagree too much (then the colour cut-out decides).
    function fromMatte() {
      const onM = new Uint8Array(N); for (let i = 0; i < N; i++) onM[i] = body[i] > 0.5 ? 1 : 0;
      const dOut = edt(onM, W, H), far2 = Math.max(2, 0.012 * torso) ** 2, like = new Float32Array(N).fill(1);
      // the colours this body has: a histogram (brightness × two hue axes) of the deep inside, ≥ ~1.5 cm from the mask's
      // edge, so a thing at the edge barely counts. Near the edge (not deep, not in a limb's core) a colour that hardly
      // occurs inside is not body: the bag at the shoulder both MediaPipe and MODNet took for the person.
      const deep2 = Math.max(4, 0.03 * torso) ** 2, NB = [12, 16, 16], hist = new Float32Array(NB[0] * NB[1] * NB[2]);
      const q = (v, lo, hi, n) => Math.min(n - 1, Math.max(0, Math.floor((v - lo) / (hi - lo) * n)));
      const bin = i => (q(C[0][i], 0, 0.5, NB[0]) * NB[1] + q(C[1][i], -0.3, 0.5, NB[1])) * NB[2] + q(C[2][i], -0.3, 0.5, NB[2]);
      let nDeep = 0; for (let i = 0; i < N; i++) if (body[i] > 0.85 && dIn[i] > deep2) { hist[bin(i)]++; nDeep++; }
      const near = new Float32Array(hist.length);   // share of the inside within one bin in every direction
      for (let a0 = 0; a0 < NB[0]; a0++) for (let b0 = 0; b0 < NB[1]; b0++) for (let c0 = 0; c0 < NB[2]; c0++) {
        let t = 0;
        for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) {
          const a1 = a0 + da, b1 = b0 + db, c1 = c0 + dc;
          if (a1 >= 0 && a1 < NB[0] && b1 >= 0 && b1 < NB[1] && c1 >= 0 && c1 < NB[2]) t += hist[(a1 * NB[1] + b1) * NB[2] + c1];
        }
        near[(a0 * NB[1] + b0) * NB[2] + c0] = t / Math.max(1, nDeep);
      }
      // solid: the matte sure (≥ 0.9) and at least 3 px inside its edge
      const solid = new Float32Array(N); for (let i = 0; i < N; i++) solid[i] = matte[i] >= 0.5 ? 1 : 0;
      boxMean(solid, W, H, 3, solid, tmp); for (let i = 0; i < N; i++) solid[i] = solid[i] > 0.999 && matte[i] >= 0.9 ? 1 : 0;
      for (let i = 0; i < N; i++) {
        // only the matte's solid pixels are judged: its soft edge mixes skin and wall colours and would always look
        // foreign; it goes with what it hangs on (the growing below)
        if (!solid[i] || cores[i] || (body[i] > 0.85 && dIn[i] > deep2)) continue;
        // 0 below 0.05 % of the inside, full above 0.3 %
        like[i] = Math.min(1, Math.max(0, (near[bin(i)] - 0.0005) / 0.0025));
        // beyond MediaPipe's mask (more than ~6 mm): also like the body right here (the near window) and not more like
        // the room. Inside the mask this stricter test would eat shaded skin at a narrow arm, so it stays out there.
        if (dOut[i] <= far2) continue;
        const n = 4 * F1.n[i] + F2.n[i]; if (n < 1e-4) { like[i] = 0; continue; }
        let d = 0, mm = 0;
        for (let c = 0; c < 3; c++) { const mu = (4 * F1.m[c][i] + F2.m[c][i]) / n; d += (C[c][i] - mu) ** 2; mm += mu * mu; }
        const v = Math.max(0, ((4 * F1.s[i] + F2.s[i]) / n - mm) / 3) + v0, m2 = d / v;
        like[i] = Math.min(like[i], Math.max(0, (20 - m2) / 8));
        const dF = dist(F1, F2, i), dB = dist(B1, B2, i);
        if (dF != null && dB != null && dB < dF - 2) like[i] = 0;
      }
      // out is out: a clear decision; a few stray pixels (fewer than 20 together) are not a thing
      const rem = new Uint8Array(N); for (let i = 0; i < N; i++) rem[i] = like[i] < 0.5 ? 1 : 0;
      const out = new Uint8Array(N), list = new Int32Array(N), nb = (i, x) => [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1];
      let n = 0;
      for (let i0 = 0; i0 < N; i0++) {
        if (rem[i0] !== 1) continue;
        const s0 = n; rem[i0] = 2; list[n++] = i0;
        for (let k = s0; k < n; k++) { const i = list[k]; for (const j of nb(i, i % W)) if (j >= 0 && rem[j] === 1) { rem[j] = 2; list[n++] = j; } }
        if (n - s0 < 20) n = s0; else for (let k = s0; k < n; k++) out[list[k]] = 1;
      }
      // what is a thing grows into every touching pixel of a colour the body does not have (its soft rim, the part of
      // it that overlaps the edge), then by 2.5 px all round for the mixed seam; a one-pixel soft edge at the end
      const foreign = i => matte[i] >= 0.05 && !cores[i] && !(body[i] > 0.85 && dIn[i] > deep2) && near[bin(i)] < 0.0015;
      for (let k = 0; k < n; k++) { const i = list[k]; for (const j of nb(i, i % W)) if (j >= 0 && !out[j] && foreign(j)) { out[j] = 1; list[n++] = j; } }
      const dR = edt(out, W, H);
      for (let i = 0; i < N; i++) like[i] = dR[i] <= 6.25 ? 0 : 1;
      boxMean(like, W, H, 1, like, tmp);
      const a = new Float32Array(N); let nA = 0, both = 0;
      // a faint haze of the matte over the wall (below ~8 %) goes, the soft edge stays soft
      const firm = x => { const t = Math.min(1, Math.max(0, (x - 0.08) / 0.84)); return t * t * (3 - 2 * t); };
      for (let i = 0; i < N; i++) a[i] = firm(matte[i]) * (reach[i] > 0.001 ? 1 : 0) * like[i];
      // nothing on a body's outline is thinner than a few millimetres (a finger is ~1.5 cm): thin threads that stick out
      // – a strap, a cable, a towel's edge – go (an opening: shrink by ro, grow back by ro, then keep the soft edge
      // within ro of what is left)
      const ro = Math.max(2, Math.round(0.008 * torso)), inA = new Uint8Array(N); for (let i = 0; i < N; i++) inA[i] = a[i] > 0.5 ? 0 : 1;
      const dI = edt(inA, W, H), core = new Uint8Array(N); for (let i = 0; i < N; i++) core[i] = dI[i] > ro * ro ? 1 : 0;
      const dO = edt(core, W, H), opened = new Float32Array(N); for (let i = 0; i < N; i++) opened[i] = dO[i] <= (2 * ro) ** 2 ? 1 : 0;
      boxMean(opened, W, H, 1, opened, tmp);
      for (let i = 0; i < N; i++) { a[i] *= opened[i]; if (a[i] > 0.5) { nA++; if (body[i] > 0.5) both++; } }
      // the matte must cover most of the mask and not much else
      if (nA < 0.8 * nM || both < 0.85 * nM || nA > 1.35 * nM) return null;
      // where a thing was taken off, the outline is what the cut left: a notch where it met the body, a lump of the
      // thing in the body's colour (the bag's pale lining behind the shoulder). A body is round there: right at the
      // cut, open with a disc of R (~1.5 cm) – off goes every lump the disc does not fit in, a round shoulder stays –
      // only taking away (the matte's own soft edge stays where nothing changes). Full within ~1.5 cm of the cut,
      // gone by ~2.5 cm: a finger further off is safe.
      if (n) {
        const R = Math.max(3, Math.round(0.03 * torso)), R2 = (R + 0.5) ** 2, Z0 = 0.03 * torso, Z1 = 0.05 * torso, s = new Uint8Array(N);
        for (let i = 0; i < N; i++) s[i] = a[i] > 0.5 ? 0 : 1;                                   // the room
        const dRoom = edt(s, W, H); for (let i = 0; i < N; i++) s[i] = dRoom[i] > R2 ? 1 : 0;    // the body shrunk by R
        const dCore = edt(s, W, H), sm = new Float32Array(N);
        for (let i = 0; i < N; i++) sm[i] = dCore[i] <= (R + 1.5) ** 2 ? 1 : 0;                  // grown back, 1 px more
        boxMean(sm, W, H, 1, sm, tmp);
        const wz = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const w = wz[i] = Math.min(1, Math.max(0, (Z1 - Math.sqrt(dR[i])) / (Z1 - Z0)));
          if (w) a[i] = Math.min(a[i], 1 - w * (1 - sm[i]));
        }
        // then the outline smoothed there (blurred twice, cut again at half with a soft edge): the notch the cut left
        // fills, a pixel step rounds off; never onto the thing itself
        const rb = Math.max(2, Math.round(0.01 * torso)), b = new Float32Array(N); b.set(a);
        boxMean(b, W, H, rb, b, tmp); boxMean(b, W, H, rb, b, tmp);
        for (let i = 0; i < N; i++) {
          if (!wz[i] || out[i]) continue;
          const v = Math.min(1, Math.max(0, (b[i] - 0.5) * 2.5 + 0.5));
          a[i] = wz[i] * v + (1 - wz[i]) * a[i];
        }
      }
      // the edge's colour is the body's own, carried out from a little inside (a normalised average of the sure body
      // ≥ 2 px in from its edge): the soft edge then fades skin into the grey – never into the room's colour, so no
      // dark seam where a black strap ran behind the shoulder, no tile tint; and what the smoothing filled gets it too.
      const kw = new Float32Array(N); { const s = new Uint8Array(N); for (let i = 0; i < N; i++) s[i] = a[i] >= 0.98 ? 0 : 1;
        const d = edt(s, W, H); for (let i = 0; i < N; i++) kw[i] = d[i] > 4 ? 1 : 0; }
      const carry = r => { const w = boxMean(kw, W, H, r, new Float32Array(N), tmp);
        return { w, ch: [0, 1, 2].map(c => { const x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = kw[i] * src[i * 4 + c]; return boxMean(x, W, H, r, x, tmp); }) }; };
      const e1 = carry(3), e2 = carry(8), fgc = new Uint8ClampedArray(src.length);
      fgc.set(src);
      for (let i = 0; i < N; i++) {
        if (a[i] <= 0.004 || a[i] >= 0.98) continue;
        const e = e1.w[i] > 0.02 ? e1 : e2;
        if (e.w[i] < 1e-3) continue;
        for (let c = 0; c < 3; c++) fgc[i * 4 + c] = e.ch[c][i] / e.w[i];
      }
      return { a, fgc };
    }
    // a little smoothing against single noisy pixels, then the decision
    boxMean(p, W, H, 1, p, tmp);
    const on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = fg[i] || p[i] > 0.45 ? 1 : 0;
    // keep only what is connected to the certain body; fill holes smaller than a few cm across
    // flood fill of one region of equal `on`; the pixels it reached are seen[0…count), open: it touches the room or the
    // picture's edge
    const seen = new Uint8Array(N), list = new Int32Array(N);
    const flood = seed => {
      const want = on[seed]; let n = 0, k = 0, open = false; list[n++] = seed; seen[seed] = 1;
      while (k < n) {
        const i = list[k++], x = i % W;
        if (bg[i] || x === 0 || x === W - 1 || i < W || i >= N - W) open = true;
        if (x > 0 && !seen[i - 1] && on[i - 1] === want) { seen[i - 1] = 1; list[n++] = i - 1; }
        if (x < W - 1 && !seen[i + 1] && on[i + 1] === want) { seen[i + 1] = 1; list[n++] = i + 1; }
        if (i >= W && !seen[i - W] && on[i - W] === want) { seen[i - W] = 1; list[n++] = i - W; }
        if (i < N - W && !seen[i + W] && on[i + W] === want) { seen[i + W] = 1; list[n++] = i + W; }
      }
      return { n, open };
    };
    // the body: every part that touches the certain body
    const keepB = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (fg[i] && on[i] && !seen[i]) { const { n } = flood(i); for (let k = 0; k < n; k++) keepB[list[k]] = 1; }
    for (let i = 0; i < N; i++) on[i] = keepB[i];
    // holes: closed regions of "not body" smaller than a circle of ~3 cm radius become body
    seen.fill(0); const hole = Math.PI * (0.06 * torso) ** 2;
    for (let i = 0; i < N; i++) if (!on[i] && !seen[i]) { const { n, open } = flood(i); if (!open && n < hole) for (let k = 0; k < n; k++) on[list[k]] = 1; }
    // a smooth outline: average over a small box and cut at half (rounds off pixel steps and slivers of a few pixels),
    // the certain body always stays; then a one-pixel soft edge
    const a = new Float32Array(N), rs = Math.max(2, Math.round(0.006 * torso)); for (let i = 0; i < N; i++) a[i] = on[i];
    boxMean(a, W, H, rs, a, tmp);
    let nA = 0; for (let i = 0; i < N; i++) { a[i] = fg[i] || a[i] > 0.5 ? 1 : 0; nA += a[i]; }
    // far less than the mask says is body: something went wrong (light, colours), rather the margin than a cut body
    if (nA < 0.85 * nM) return reach;
    return boxMean(a, W, H, 1, a, tmp);
  }

  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // v: { img: canvas, lm: landmarks 0–1, mask: bytes 0–255 (any size), w, h }. kind: 'front' | 'side' | 'back'.
  // opt.chest: cover the chest too. Returns { canvas, data (base64 JPEG), url, cut, bars, box } or null.
  function anonymize(v, kind, opt = {}) {
    if (!v?.img || !v.lm || !v.mask) return null;
    const W = v.img.width, H = v.img.height, mw = v.w, mh = v.h;
    const P = v.lm.map(q => ({ x: q.x * W, y: q.y * H, v: q.v ?? 1 }));
    const sh = mid(P[11], P[12]), hip = mid(P[23], P[24]), torso = Math.max(H * 0.05, hip.y - sh.y);
    // Neck: halfway between the lowest point of the face (mouth, nose, ears) and the shoulder line. The chin lies about a
    // third of the way down. Everything above is removed – face, hair, a phone held at the head.
    const face = Math.max(P[0].y, (P[9].y + P[10].y) / 2, P[7].y, P[8].y);
    let cut = sh.y - face > torso * 0.1 ? face + 0.55 * (sh.y - face) : sh.y - 0.2 * torso;
    cut = Math.min(cut, sh.y - 0.04 * torso);
    // what stays (the body with a margin, region), nothing above the neck line (a short ramp, no hard edge)
    // the body's scale for the margin, in torso lengths (~50 cm): the torso itself only when the hips are in the picture
    // (cut off, MediaPipe guesses them far away), else from the upper arms (~0.6) and the shoulders (~0.75, not from the
    // side); the median of what is there
    const dist = (i, j) => Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y), seen = (...i) => i.every(k => P[k].v > 0.5 && P[k].y < H && P[k].y > 0);
    const est = [];
    if (seen(23, 24)) est.push(torso);
    if (seen(11, 13)) est.push(dist(11, 13) / 0.6);
    if (seen(12, 14)) est.push(dist(12, 14) / 0.6);
    if (kind !== 'side' && seen(11, 12)) est.push(dist(11, 12) / 0.75);
    est.sort((x, y) => x - y);
    const unit = est.length ? (est.length % 2 ? est[est.length >> 1] : (est[est.length / 2 - 1] + est[est.length / 2]) / 2) : torso;
    const src = v.img.getContext('2d').getImageData(0, 0, W, H).data;
    const { a, body, fgc } = region(P, v.mask, mw, mh, W, H, Math.min(unit, H), opt.margin ? null : src, opt.matte);
    for (let y = 0; y < H; y++) { const fy = Math.min(1, Math.max(0, (y - cut) / 6)); if (fy < 1) for (let x = 0; x < W; x++) { a[y * W + x] *= fy; body[y * W + x] *= fy; } }
    // Where the body is between two heights, near a centre: the union of the mask's runs that come within R of cx.
    const span = (y0, y1, cx, R) => {
      let l = Infinity, r = -Infinity;
      for (let y = Math.max(0, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y += 2) {
        let s = -1;
        for (let x = 0; x <= W; x++) {
          const on = x < W && body[y * W + x] > 0.5;
          if (on && s < 0) s = x; else if (!on && s >= 0) { if (x - 1 >= cx - R && s <= cx + R) { l = Math.min(l, s); r = Math.max(r, x - 1); } s = -1; }
        }
      }
      return r > l ? [l, r] : null;
    };
    const bars = [];
    // Groin and buttocks: from above the hip joints to about half the way to the knees (from behind and the side further:
    // the buttocks reach lower than the groin).
    const knee = mid(P[25], P[26]), kneeOk = Math.max(P[25].v, P[26].v) > 0.3 && knee.y > hip.y + 0.3 * torso;
    const L = kneeOk ? knee.y - hip.y : 0.9 * torso, hipSpan = Math.abs(P[23].x - P[24].x);
    { const y0 = hip.y - 0.2 * L, y1 = hip.y + (kind === 'front' ? 0.45 : kind === 'side' ? 0.6 : 0.75) * L, R = Math.max(0.95 * hipSpan, 0.22 * torso), s = span(y0, y1, hip.x, R) || [hip.x - R, hip.x + R], pad = 0.06 * (s[1] - s[0]) + 0.01 * W;
      bars.push([s[0] - pad, y0, s[1] + pad, y1]); }
    if (opt.chest && kind !== 'back') {
      const shSpan = Math.abs(P[11].x - P[12].x), y0 = sh.y + 0.05 * torso, y1 = sh.y + 0.55 * torso, R = kind === 'side' ? 0.25 * torso : 0.55 * shSpan;
      const s = span(y0, y1, sh.x, R) || [sh.x - R, sh.x + R], pad = 0.04 * (s[1] - s[0]) + 0.01 * W;
      bars.push([s[0] - pad, y0, s[1] + pad, y1]);
    }
    // the box of what stays (below the neck line): the rest of the picture is not sent at all
    let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (a[y * W + x] > 0.5) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (bx1 <= bx0 || by1 <= by0) return null;
    for (const b of bars) { bx0 = Math.min(bx0, b[0]); bx1 = Math.max(bx1, b[2]); by1 = Math.max(by1, Math.min(H - 1, b[3])); }
    const m = 0.01 * Math.max(bx1 - bx0, by1 - by0);
    const cx0 = Math.max(0, Math.floor(bx0 - m)), cx1 = Math.min(W, Math.ceil(bx1 + m)), cy0 = Math.max(0, Math.floor(Math.min(by0, cut) - m * 0.5)), cy1 = Math.min(H, Math.ceil(by1 + m));
    // compose: what stays over flat grey, then the bars
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const fx = full.getContext('2d'), out = fx.createImageData(W, H), o = out.data;
    const fc = fgc || src;
    for (let i = 0, j = 0; i < a.length; i++, j += 4) { const k = a[i]; o[j] = fc[j] * k + BG[0] * (1 - k); o[j + 1] = fc[j + 1] * k + BG[1] * (1 - k); o[j + 2] = fc[j + 2] * k + BG[2] * (1 - k); o[j + 3] = 255; }
    fx.putImageData(out, 0, 0);
    fx.fillStyle = BAR;
    for (const [x0, y0, x1, y1] of bars) { const r = Math.min(18, (x1 - x0) / 6, (y1 - y0) / 6); fx.beginPath(); fx.roundRect ? fx.roundRect(x0, y0, x1 - x0, y1 - y0, r) : fx.rect(x0, y0, x1 - x0, y1 - y0); fx.fill(); }
    // cut and scale: at most EDGE px on the long side
    const cw = cx1 - cx0, ch = cy1 - cy0, k = Math.min(1, EDGE / Math.max(cw, ch)), c = document.createElement('canvas');
    c.width = Math.round(cw * k); c.height = Math.round(ch * k);
    const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(full, cx0, cy0, cw, ch, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.88);
    return { canvas: c, url, data: url.split(',')[1], cut: Math.round(cut), bars: bars.map(b => b.map(Math.round)), box: [cx0, cy0, cx1, cy1] };
  }

  // ---------- Neural cut-out: MODNet (fitscan-v50) ----------
  // MODNet (Ke et al., AAAI 2022; Apache 2.0) is a network made for cutting people out of photos: it gives a soft matte,
  // 0…1 per pixel, that follows the real edge of skin and clothes instead of the coarse steps of MediaPipe's mask.
  // fp16 weights (13 MB; the 8-bit version tears holes into the body), run by onnxruntime-web on the CPU (WebAssembly,
  // one thread: GitHub Pages cannot enable more), at 384 px on the short side (as sharp as 512 here, twice as fast).
  // Loaded only for the AI view, kept in the service worker's model cache like MediaPipe. vendor/onnx/README.md.
  const NN = 'vendor/onnx/', NN_MODEL = 'modnet_fp16.onnx', NN_SIDE = 384;
  let nnSess = null, nnLoading = null;
  function nnLoad() {
    if (nnSess) return Promise.resolve(nnSess);
    return nnLoading ||= (async () => {
      const abs = f => new URL(NN + f, location.href).href;
      if (!window.ort) await new Promise((res, rej) => { const el = document.createElement('script'); el.src = abs('ort.wasm.min.js'); el.onload = res; el.onerror = () => rej(new Error('ort')); document.head.appendChild(el); });
      ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = abs('');
      nnSess = await ort.InferenceSession.create(abs(NN_MODEL), { executionProviders: ['wasm'] });
      return nnSess;
    })().catch(e => { nnLoading = null; throw e; });
  }
  // img: canvas → the matte at the canvas's size (Float32Array, 0…1)
  async function matte(img) {
    const sess = await nnLoad(), W = img.width, H = img.height, k = NN_SIDE / Math.min(W, H);
    const w = Math.max(32, Math.round(W * k / 32) * 32), h = Math.max(32, Math.round(H * k / 32) * 32);
    const r = document.createElement('canvas'); r.width = w; r.height = h;
    const rx = r.getContext('2d'); rx.imageSmoothingQuality = 'high'; rx.drawImage(img, 0, 0, w, h);
    const px = rx.getImageData(0, 0, w, h).data, n = w * h, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { x[i] = px[i * 4] / 127.5 - 1; x[n + i] = px[i * 4 + 1] / 127.5 - 1; x[2 * n + i] = px[i * 4 + 2] / 127.5 - 1; }
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }), m = out[sess.outputNames[0]].data;
    // bilinear back to the picture's size (pixel centres)
    const a = new Float32Array(W * H), sx = w / W, sy = h / H;
    for (let y = 0; y < H; y++) {
      const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
      for (let xx = 0; xx < W; xx++) {
        const fx = Math.min(w - 1, Math.max(0, (xx + 0.5) * sx - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
        a[y * W + xx] = (m[y0 * w + x0] * (1 - tx) + m[y0 * w + x1] * tx) * (1 - ty) + (m[y1 * w + x0] * (1 - tx) + m[y1 * w + x1] * tx) * ty;
      }
    }
    return a;
  }
  const preload = () => nnLoad().catch(() => {});

  // ---------- Asking the model ----------
  const STR = { type: 'string' }, NUM = { type: 'number' }, INT = { type: 'integer' }, BOOL = { type: 'boolean' };
  const obj = props => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
  const REGIONS = ['abdomen', 'flanks', 'lower_back', 'chest', 'shoulders_back', 'arms', 'legs', 'overall'];
  // the order of the fields is the order of the answer: what it sees first, the number last
  const SCHEMA = obj({
    usable: BOOL, problems: { type: 'array', items: STR },
    lighting: { type: 'string', enum: ['even', 'harsh_top', 'dim', 'mixed'] }, clothing: { type: 'string', enum: ['minimal', 'tight', 'loose'] },
    pose: { type: 'string', enum: ['relaxed', 'tensed_or_sucked_in', 'unclear'] },
    cues: { type: 'array', items: obj({ region: { type: 'string', enum: REGIONS }, seen: STR }) },
    muscularity: INT, bf: NUM, bf_low: NUM, bf_high: NUM, confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, summary: STR,
  });
  const SYSTEM = `You estimate a person's whole-body fat percentage as a DXA scan would measure it, from privacy-processed photos and the person's data, for a fitness app. Your estimate is the app's result. Judge from what is visible how lean and how muscular this body is, and check it against what sex, age, height, weight, activity and logged strength make likely.

The pictures show the same person from the front, the side and the back (some may be missing), taken seconds apart, showing the torso – from the neck down to the hips or thighs (the head is never shown). They were processed on the phone before sending: everything above the neck is removed, the background is replaced by flat light grey, and dark grey bars cover the groin and buttocks (sometimes also the chest). The bars are not clothing or body parts: ignore them and do not guess what is under them.

The person was asked to stand relaxed on purpose – not tensing, not sucking in, arms hanging loosely – because that can be repeated the same way every time. Relaxed muscles look softer and less defined than in the flexed poses of typical fitness photos: do not read missing tension as fat. Judge the fat from what tension cannot hide: the outline of waist and flanks, especially from the side and the back, the lower belly, folds, fat over the lower back.

How to judge:
1. Check the photos: lighting (harsh light from above exaggerates definition; dim or flat light hides it), clothing (loose clothes hide the shape), pose (tensing, sucking in), sharpness.
2. Look region by region and note only what you actually see: abdomen (no outline / faint upper outline / upper abs visible / full six-pack; lower belly), flanks and waist (love handles, oblique lines), lower back, chest, shoulders and upper back (separation, V-taper), arms (separation of deltoid, biceps and triceps; veins), legs (quad separation, inner thighs), and where the fat sits.
3. Rate muscularity against an average untrained person of the same sex, age and height: 1 = clearly less muscle, 2 = somewhat less, 3 = average, 4 = somewhat more, 5 = clearly more (years of strength training).
4. Combine everything into one estimate – the app shows only your number and does not correct it afterwards. Use weight and height: at the same BMI, more muscle means less fat; little muscle at a normal BMI can still mean a high body-fat percentage. Tape measures, if given, are exact – use them: the waist for the fat around the middle; chest, shoulders, arms and legs against the waist for how much of the size is muscle. Logged training, if given, tells how much muscle is there, which relaxed photos cannot show well: relaxed muscle under a thin layer of fat easily looks like fat. Treat its strength-based expectation as a second measurement: where the photos show clear signs (visible ab outline and separation, or clear folds and a rounded belly), the photos count more; where they are ambiguous – a smooth, soft look – move your estimate clearly towards the strength-based expectation. Rate muscularity (step 3) with the strength in mind as well. bf_low and bf_high cover what remains uncertain after combining.
5. Give the body-fat percentage on the DXA scale. DXA reads higher than the caliper-based numbers of most fitness charts, in lean people typically by 2–4 points. Rough DXA anchors for adults of average age (older people carry more fat at the same look):
   Men: about 10 % – abs and serratus sharp, veins on arms and lower belly; 13–15 % – abs clearly visible, flanks flat; 17–19 % – at most a faint upper-ab outline, smooth flanks, a little lower-belly fat; 21–24 % – no ab outline, soft waist, small love handles; 25–29 % – rounded belly, love handles, soft chest; 30–35 % – protruding belly, folds at the flanks; over 35 % – large belly, fat everywhere.
   Women: about 18 % – abs visible, very lean arms and legs; 21–24 % – athletic, ab outline, defined shoulders and legs; 25–29 % – fit, flat but soft belly, some fat on hips and thighs; 30–34 % – soft, no definition, fat on hips, thighs and belly; 35–40 % – rounder belly, clear fat on hips, thighs and upper arms; over 40 % – substantial fat everywhere.
6. bf_low and bf_high: the range you are about 80 % sure contains the DXA value. confidence: how well the photos let you judge.
If the pictures do not show the body well enough to judge (cut off, dark, blurred, heavily clothed), set usable to false and say why in problems.

Write problems, each cue's "seen" and the summary {LANG}, short and plain (a cue at most 12 words), addressing the person directly. Never mention the grey background, the removed head or the bars.`;
  const LABEL = { front: 'front', side: 'side', back: 'back', side2: 'other side' };
  // views: { front, side, back, side2 } anonymized pictures. p: profile, wt: weight that day, how: { upper, mirror }.
  async function ask(pics, p, wt, how = {}, signal) {
    const parts = [], bmi = wt / (p.height / 100) ** 2;
    let i = 0;
    for (const k of ['front', 'side', 'back', 'side2']) if (pics[k]) { parts.push({ text: `Picture ${++i}: ${LABEL[k]}` }, { img: pics[k].data }); }
    parts.push({ text: `Person: ${p.sex === 'f' ? 'female' : 'male'}, ${p.age} years, ${Math.round(p.height)} cm, ${Math.round(wt * 10) / 10} kg (BMI ${bmi.toFixed(1)}).${how.activity ? ` Activity: ${how.activity}.` : ''}${how.training ? ` Logged training: ${how.training}.` : ''}${how.tape ? ` Tape measures in cm (the latest of the last 3 weeks): ${how.tape}.` : how.waist ? ` Waist measured with a tape today: ${how.waist} cm.` : ''}${how.upper ? ' Only the upper body down to mid-thigh is in the pictures.' : ''}${how.mirror ? ' Taken in front of a mirror; one hand holds the phone.' : ''}` });
    const res = await MS.vision({ system: SYSTEM.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'), parts, schema: SCHEMA, n: N, signal });
    const B = pool(res.outs, { lite: res.lite });
    // nothing usable: the model's reasons, so the person knows what to change
    if (!B) return { bf: NaN, problems: [...new Set(res.outs.flatMap(o => o?.problems || []))].slice(0, 2), model: res.model };
    return { ...B, model: res.model, cents: res.cents, answers: res.outs.length };
  }
  return { ERR, pool, combine, repeat, anonymize, matte, preload, ask, SCHEMA, _system: () => SYSTEM, _region: region };
})();

// ---------- UI (in the scan's result sheet) ----------
const BA_REGION = { abdomen: 'Bauch', flanks: 'Flanken', lower_back: 'Unterer Rücken', chest: 'Brust', shoulders_back: 'Schultern & Rücken', arms: 'Arme', legs: 'Beine', overall: 'Insgesamt' };
const BA_MUSC = ['', 'deutlich weniger Muskeln als üblich', 'etwas weniger Muskeln als üblich', 'durchschnittlich muskulös', 'etwas muskulöser als üblich', 'deutlich muskulöser als üblich'];
// The pictures of the latest scan of the pending session, anonymized (cached per chest setting).
function baPics() {
  const P = bsPend, sc = P?.scans.at(-1); if (!sc?.views) return null;
  const chest = !!S.settings.bsAiChest;
  if (sc.pics?.chest === chest) return sc.pics.v;
  const v = {};
  for (const [k, x] of Object.entries(sc.views)) { const a = BA.anonymize(x, k.startsWith('side') ? 'side' : k === 'back' ? 'back' : 'front', { chest }); if (a) v[k] = a; }
  sc.pics = { chest, v };
  return Object.keys(v).length ? v : null;
}
// The card in the result sheet: an offer before, the breakdown after.
function baCard(P, f) {
  const sc = P.scans.at(-1), ai = P.ai, ok = !!sc?.views;
  if (bsRefOff() != null) return ok || ai ? `<p class="hint">${I('sparkle')} ${t('Kein KI-Blick nötig: Seit deinem Abgleich mit einer Messung misst die Kamera genauer als die KI.')}</p>` : '';
  if (!ai) return ok ? `<button class="card bs-ai-cta" id="baGo"><span class="bs-ai-ic">${I('sparkle')}</span><span class="grow"><b>${t('KI-Blick: Muskeln oder Fett?')}</b>
      <span class="sub">${t('Die Kamera misst deine Taille, sieht aber nicht, ob darunter Muskeln oder Fett sind. {ai} schaut sich anonymisierte Fotos an – du siehst vorher genau, was gesendet wird.', { ai: MS.connected() ? MS.name() : 'Gemini' })}</span></span>${I('chevR', 'chev')}</button>` : '';
  const x = f.ai, pos = v => Math.max(0, Math.min(100, (v - 3) / (45 - 3) * 100));
  const rows = [[t('Kamera-Maße'), f.camBf, f.camSe, 'cam'], [t('KI-Blick'), x.bf, x.sd, 'ai'], [t('Zusammen'), f.bf, f.se, 'all']];
  return `<section class="card bs-ai">
    <div class="bs-ai-h"><span class="bs-ai-ic sm">${I('sparkle')}</span><b>${t('KI-Blick')}</b><span class="sub">${esc(ai.model || '')}${ai.n > 1 ? ' · ' + t('{n} Durchgänge', { n: ai.n }) : ''}</span></div>
    <div class="bs-ai-rows">${rows.map(([l, v, s, c]) => `<div class="bs-ai-row ${c}"><span class="l">${l}</span><span class="bar"><i style="left:${pos(v - 1.96 * s).toFixed(1)}%;width:${(pos(v + 1.96 * s) - pos(v - 1.96 * s)).toFixed(1)}%"></i><b style="left:${pos(v).toFixed(1)}%"></b></span><span class="v">${de(v, 1)} %</span></div>`).join('')}</div>
    <p class="hint flush">${t('Gewichtet nach Verlässlichkeit: KI-Blick {a} %, Kamera-Maße {b} %.', { a: de(x.w * 100, 0), b: de((1 - x.w) * 100, 0) })}</p>
    ${x.disagree ? `<div class="bs-warn">${I('zap')}<span>${t('Kamera und KI-Blick liegen {d} Punkte auseinander – mehr, als ihre Messfehler erklären. Die Spanne ist deshalb breiter. Oft liegt es an Licht, Kleidung oder Haltung; eine DEXA- oder Maßband-Messung klärt es.', { d: de(Math.abs(x.d), 1) })}</span></div>` : ''}
    ${ai.problems?.length ? `<div class="bs-warn">${I('zap')}<span>${ai.problems.map(esc).join(' · ')}</span></div>` : ''}
    <details class="explain"><summary>${t('Was die KI sieht')}</summary>
      ${ai.summary ? `<p>${esc(ai.summary)}</p>` : ''}
      <ul class="bs-ai-cues">${(ai.cues || []).map(c => `<li><b>${t(BA_REGION[c.region] || 'Insgesamt')}</b> ${esc(c.seen || '')}</li>`).join('')}</ul>
      <p>${t('Muskeln: {m}.', { m: t(BA_MUSC[ai.musc] || BA_MUSC[3]) })} ${t('Eigene Schätzung der KI: {v} % (zwischen {lo} und {hi} %).', { v: de(ai.bf, 1), lo: de(ai.lo, 0), hi: de(ai.hi, 0) })}</p>
      <p>${t('Die KI bekommt nur die anonymisierten Bilder sowie Geschlecht, Alter, Größe und Gewicht – nicht das Ergebnis der Kamera, damit ihr Blick unabhängig bleibt. FitScan verrechnet beides danach, wie verlässlich es ist. Wie genau das ist, steht unter „Wie genau ist das?“.')}</p></details>
    ${P.ai.scan !== P.scans.length - 1 && ok ? `<button class="btn block secondary sm-top" id="baAgain">${I('sparkle')}${t('Mit den neuen Fotos wiederholen')}</button>` : ''}
  </section>`;
}
function baBind(sh) {
  const go = () => MS.connected() ? baPreview() : MS.connectSheet(() => baPreview(), 0, 'gemini', 'body');
  if ($('#baGo', sh)) $('#baGo', sh).onclick = go;
  if ($('#baAgain', sh)) $('#baAgain', sh).onclick = go;
}
// Before anything leaves: exactly the pictures that would be sent, what was removed, one tap to send.
function baPreview() {
  const pics = baPics(); if (!pics) { toast(t('Die Fotos dieses Scans sind nicht mehr da – nimm einmal neu auf.')); return bsResult(); }
  const ai = MS.name(), gem = MS.provider() === 'gemini';
  const ok = (ic, a, b) => `<div class="row-item"><span class="row-ic">${I(ic)}</span><span class="grow"><span class="nm">${a}</span>${b ? `<span class="sub">${b}</span>` : ''}</span></div>`;
  openSheet(`${guideHead(t('Das geht an {ai}', { ai }), t('Nur diese Bilder – sonst nichts'))}
    <div class="ba-pics">${Object.values(pics).map(x => `<img src="${x.url}" alt="">`).join('')}</div>
    <div class="card list ms-facts">
      ${ok('check', t('Kein Kopf, kein Gesicht'), t('Alles oberhalb des Halses ist abgeschnitten.'))}
      ${ok('check', t('Der Ort ist nicht zu erkennen'), t('Der Hintergrund ist bis an deinen Körper heran grau ersetzt, das Bild auf dich zugeschnitten. Ohne Ortsangabe und Gerätedaten.'))}
      ${ok('check', t('Intimbereich abgedeckt'), S.settings.bsAiChest ? t('Dazu die Brust.') : '')}
      ${ok('user', t('Dazu nur vier Angaben'), t('Geschlecht, Alter, Größe, Gewicht. Kein Name, keine E-Mail, nicht dein Kamera-Ergebnis.'))}
    </div>
    <div class="card list">${switchRow('baChest', t('Brust zusätzlich abdecken'), !!S.settings.bsAiChest, t('Etwas weniger genau'))}</div>
    <p class="hint">${gem ? t('Google nutzt die Bilder in der EU nicht zum Trainieren und speichert sie nur begrenzte Zeit, um Missbrauch zu erkennen. In deinem Google-Konto tauchen sie nicht auf. FitScan speichert sie nicht.')
      : t('Anthropic nutzt die Bilder nicht zum Trainieren, sie erscheinen nicht in deinen Chats und werden nach spätestens 30 Tagen gelöscht. FitScan speichert sie nicht.')}${gem ? ' ' + t('Nutzt eine deiner kostenlosen Anfragen.') : ' ' + t('Kostet etwa {c} Cent.', { c: '5–10' })}</p>
    <div class="stack"><button class="btn block big" id="baSend">${I('sparkle')}${t('An {ai} senden', { ai })}</button></div>`, sh => {
    $('#gBack', sh).onclick = () => bsResult();
    $('#baChest', sh).onchange = e => { S.settings.bsAiChest = e.target.checked; save(); baPreview(); };
    $('#baSend', sh).onclick = e => { e.currentTarget.disabled = true; baRun(pics); };   // one tap, one request
  });
}
let baAiCtl = null;
async function baRun(pics) {
  const P = bsPend, sc = P?.scans.at(-1); if (!sc) return;
  const ai = MS.name();
  openSheet(`${guideHead(t('KI-Blick'), t('{ai} schaut sich deine Fotos an', { ai }))}
    <div class="ba-pics run">${Object.values(pics).map(x => `<img src="${x.url}" alt="">`).join('')}<i class="ms-beam"></i></div>
    <div class="spinner"></div><p class="hint center">${t('Dauert etwa 10 bis 20 Sekunden.')}</p>`, sh => {
    $('#gBack', sh).onclick = () => { baAiCtl?.abort(); bsResult(); };
  });
  baAiCtl?.abort(); baAiCtl = new AbortController(); const signal = baAiCtl.signal;
  try {
    const r = await BA.ask(pics, S.profile, bsWeightAt(P.d), { upper: sc.upper, mirror: sc.mode?.startsWith('mirror') }, signal);
    if (signal.aborted || bsPend !== P) return;
    if (!Number.isFinite(r.bf)) { toast(t('Die KI konnte deinen Körper auf diesen Fotos nicht gut genug sehen.') + (r.problems?.length ? ' ' + r.problems[0] : '')); return bsResult(); }
    P.ai = { ...r, scan: P.scans.length - 1 };
    bsResult();
  } catch (e) {
    if (signal.aborted) return;
    toast(MS.errText(e)); bsResult();
  }
}

// ---------- Body fat by AI (fitscan-v37): start → camera guide → anonymized → AI → result ----------
// One way, guided from start to end: three photos taken by themselves (bodyscan.js in AI mode), made anonymous on the
// phone (BA.anonymize), sent with sex, age, height, weight and activity, and the AI's estimate is the result. Nothing to
// confirm in between: what leaves the phone is said on the start screen and shown afterwards under "Was wurde gesendet?".
const BA_ACT_EN = { 1.2: 'mostly sitting, little exercise', 1.375: 'light exercise 1–3 times a week', 1.55: 'moderate exercise 3–5 times a week', 1.725: 'hard exercise 6–7 times a week', 1.9: 'very hard exercise or a physical job' };
const baActLabel = p => (ACT.find(a => a[0] === +p.activity) || [])[1];
// the tape measures in the AI's words
const BA_TAPE = { waist: 'waist', hip: 'hips', chest: 'chest', shoulder: 'shoulders', arm: 'flexed biceps', forearm: 'forearm', thigh: 'thigh', calf: 'calf', neck: 'neck' };
function baData(d) {
  // the scale's own reading of that day (else the last one before): the photos show today's body, and a smoothed trend
  // lags a few hundred grams behind a fresh weigh-in
  const wd = Object.keys(S.weights).filter(k => k <= d && S.weights[k] != null).sort().at(-1);
  const p = S.profile, wt = wd ? S.weights[wd] : bsWeightAt(d), act = baActLabel(p);
  // the tape measures of the last 3 weeks, the latest of each: chest, arms and legs against the waist show how much is muscle
  const g = {}; for (const k of Object.keys(S.measures).filter(k => k <= d && k >= addDays(d, -21)).sort()) for (const m in BA_TAPE) { const v = S.measures[k][m]; if (v >= 10 && v <= 250) g[m] = v; }
  const tape = Object.keys(BA_TAPE).filter(m => g[m]).map(m => `${BA_TAPE[m]} ${g[m]}`).join(', ');
  // logged strength training (how often, how strong): more muscle at the same weight means less fat
  const train = typeof gxAiInfo === 'function' ? gxAiInfo(d, wt) : null;
  return { p, wt, act, train, tape, girth: Object.keys(g).some(m => m !== 'waist' && m !== 'neck'),
    line: [t(p.sex === 'f' ? 'Frau' : 'Mann'), t('{n} Jahre', { n: p.age }), `${de(p.height, p.height % 1 ? 1 : 0)} cm`, `${de(wt, 1)} kg${wd && wd !== d ? ` (${fmtShort(wd)})` : ''}`, act ? t(act) : '', train?.short || ''].filter(Boolean).join(' · ') };
}
function bfAi(d = today()) {
  bsDay = d;
  const p = S.profile;
  if (!p?.height || !p?.age) { toast(t('Bitte zuerst dein Profil mit Größe und Geburtsdatum einrichten')); return S.profile ? profileSheet() : onboarding(1); }
  if (!currentWeight()) { toast(t('Bitte zuerst dein Gewicht eintragen')); return weightSheet(); }
  const conn = MS.connected(), D = baData(d);
  const fig = (k, n, cls = '') => `<div class="bs-fig ${cls}"><svg viewBox="0 0 40 80" aria-hidden="true">${BS_FIG[k]}</svg><span>${n}</span></div>`;
  const row = (ic, a, b) => `<div class="ba-tip"><span class="row-ic">${I(ic)}</span><span class="grow"><b>${a}</b><span>${b}</span></span></div>`;
  openSheet(`${sheetHead(t('Körperfett per KI'), t('Drei Fotos, etwa eine Minute'))}
    <div class="ba-hero" aria-hidden="true"><div class="ba-hero-figs">${fig('front', t('Vorne'))}${fig('side', t('Seite'))}${fig('front', t('Hinten'), 'back')}</div><i class="ba-hero-scan"></i></div>
    <div class="ba-tips">
      ${row('camera', t('Handy auf Brusthöhe hinstellen'), t('Schultern bis Hüfte müssen ins Bild, der Kopf nicht – das klappt auch im kleinen Bad.'))}
      ${row('person', t('Enge Kleidung oder Unterwäsche'), t('So sieht die KI deine Form.'))}
      ${row('volume', t('Ton an'), t('FitScan sagt dir, wann du dich drehst, und löst selbst aus.'))}
    </div>
    <button class="ba-data" id="baData"><span class="grow"><span class="ba-data-l">${t('Das bekommt die KI dazu')}</span><b>${esc(D.line)}</b></span>${I('chevR', 'chev')}</button>
    <button class="btn block big" id="baGo">${I(conn ? 'camera' : 'sparkle')}${conn ? t('Los geht’s') : t('Mit Gemini verbinden – kostenlos')}</button>
    ${conn ? `<button class="btn block plain" id="baHelp">${t('Jemand fotografiert mich')}</button>` : ''}
    <p class="ba-priv">${I('check')}<span>${t('Vor dem Senden entfernt FitScan Kopf und Hintergrund und deckt den Intimbereich ab. Kein Foto wird gespeichert.')}</span></p>`, sh => {
    // the cut-out network loads while the photos are taken (once, then from the model cache)
    const go = cam => { if (!MS.connected()) return MS.connectSheet(() => bfAi(d), 0, 'gemini', 'body'); closeSheet(); BA.preload(); bsStart(cam, true, true); };
    $('#baGo', sh).onclick = () => go('user');
    if ($('#baHelp', sh)) $('#baHelp', sh).onclick = () => go('environment');
    $('#baData', sh).onclick = () => profileSheet();
  });
}
// The camera guide is done: one picture per view; they are made anonymous on the analysis screen, then the AI.
function baDone(s) {
  const d = bsD(), views = {};
  for (const [k, fr] of Object.entries(s.views)) { const f = fr.find(x => x.img); if (f) views[k] = { img: f.img, lm: f.lm, mask: f.mask, w: f.w, h: f.h }; }
  bsSay(s, t('Fertig! Die KI schaut sich jetzt deine Fotos an.'), true); bsStop(true);
  if (!Object.keys(views).length) { toast(t('Auf den Fotos war dein Körper nicht gut genug zu erkennen. Bitte nochmal.')); return bfAi(d); }
  baAnalyze({ d, views, upper: s.upper, cam: s.cam });
}
// Each view cut out by the network (BA.matte; if it cannot load or run, the colour cut-out of BA.anonymize), anonymized.
async function baAnon(views, signal) {
  const chest = !!S.settings.bsAiChest, pics = {};
  for (const [k, v] of Object.entries(views)) {
    let m = null;
    try { m = await BA.matte(v.img); } catch (e) { console.warn('matte', e); }
    if (signal.aborted) return null;
    const a = BA.anonymize(v, k.startsWith('side') ? 'side' : k === 'back' ? 'back' : 'front', { chest, matte: m });
    if (a) pics[k] = a;
    await new Promise(r => setTimeout(r, 0));   // let the screen move between the pictures
  }
  return pics;
}
// Full screen, like the meal photo: the anonymous pictures under a sweeping light, the steps below.
function baAnalyze(job) {
  baAiCtl?.abort(); baAiCtl = new AbortController(); const signal = baAiCtl.signal, ai = MS.name(), D = baData(job.d);
  $('#bascan')?.remove();
  const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'bascan', className: 'bscan ms-scan think' }));
  const dots = Array.from({ length: 12 }, (_, i) => `<i style="left:${8 + Math.random() * 84}%;top:${10 + Math.random() * 80}%;animation-delay:${(i * 0.4 + Math.random() * 0.3).toFixed(2)}s"></i>`).join('');
  const n = Object.keys(job.pics || job.views).length, imgs = () => Object.values(job.pics).map(x => `<img src="${x.url}" alt="">`).join('');
  el.innerHTML = `<div class="ms-stage"><div class="ba-fig" style="--n:${n}">${job.pics ? imgs() : ''}
      <div class="ms-fx" aria-hidden="true"><i class="ms-sweep"><b></b></i><span class="ms-dots">${dots}</span><i class="ms-corners"></i><i class="ms-flash"></i></div></div></div>
    <div class="bs-top"><button class="glass-btn" id="baClose" aria-label="${t('Schließen')}">${I('x')}</button><span></span><span style="width:42px"></span></div>
    <div class="bs-card"><span class="bs-step">${t('KI-Analyse')}</span>
      <ul class="ms-steps"><li class="${job.pics ? 'ok' : 'run'}" id="ba1">${t(job.pics ? 'Fotos anonymisiert' : 'Fotos werden anonymisiert')}</li><li class="${job.pics ? 'run' : ''}" id="ba2">${t('{ai} schätzt dein Körperfett', { ai })}</li><li id="ba3">${t('Ergebnis')}</li></ul>
      <div class="ms-err hidden" id="baErr"><p id="baErrT"></p><div class="btn-row"><button class="btn secondary" id="baNew">${t('Neu aufnehmen')}</button><button class="btn" id="baRetry">${I('repeat')}${t('Nochmal versuchen')}</button></div></div></div>`;
  const close = () => { baAiCtl?.abort(); el.remove(); };
  $('#baClose', el).onclick = close;
  $('#baNew', el).onclick = () => { close(); bfAi(job.d); };
  $('#baRetry', el).onclick = () => baAnalyze(job);
  const li2 = $('#ba2', el), who = li2.textContent;
  let t0 = Date.now(), tick = 0;
  const failed = (msg, retry) => { clearInterval(tick); el.classList.remove('think'); el.classList.add('done', 'fail'); li2.className = 'bad'; $('#baErrT', el).textContent = msg; $('#baErr', el).classList.remove('hidden'); $('#baRetry', el).classList.toggle('hidden', !retry); };
  (async () => {
    // first the pictures: cut out and anonymized on the phone (the network takes a few seconds)
    if (!job.pics) {
      await new Promise(r => setTimeout(r, 50));   // the screen first
      const pics = await baAnon(job.views, signal);
      if (!pics) return;
      if (!Object.keys(pics).length) { close(); toast(t('Auf den Fotos war dein Körper nicht gut genug zu erkennen. Bitte nochmal.')); return bfAi(job.d); }
      job.pics = pics; job.views = null;
      $('.ba-fig', el).style.setProperty('--n', Object.keys(pics).length); $('.ba-fig', el).insertAdjacentHTML('afterbegin', imgs());
      const li1 = $('#ba1', el); li1.className = 'ok'; li1.textContent = t('Fotos anonymisiert'); li2.className = 'run';
    }
    t0 = Date.now();
    tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); li2.textContent = s >= 6 ? `${who} · ${s} s` : who; }, 1000);
    let r;
    try { r = await BA.ask(job.pics, D.p, D.wt, { activity: BA_ACT_EN[+D.p.activity] || '', tape: D.tape, training: D.train?.en || '' }, signal); }
    catch (e) { if (signal.aborted) return; return failed(MS.errText(e), ['timeout', 'net', 'http', 'cut', 'rate', 'quota'].includes(e.kind)); }
    if (signal.aborted) return;
    if (!Number.isFinite(r.bf)) return failed(t('Die KI konnte deinen Körper auf diesen Fotos nicht gut genug sehen.') + (r.problems?.length ? ' ' + r.problems[0] : ''), false);
    clearInterval(tick); li2.className = 'ok'; li2.textContent = t('{ai} hat geschätzt · {s} s', { ai, s: Math.round((Date.now() - t0) / 1000) }); $('#ba3', el).className = 'ok';
    el.classList.remove('think'); el.classList.add('done');
    setTimeout(() => { el.remove(); baResult({ ...job, r, wt: D.wt, str: !!D.train?.sl, tp: !!D.girth }); }, 800);
  })();
}
function baResult(job) {
  const { d, r, pics, wt, str, tp } = job, p = S.profile, r1 = x => Math.round(x * 10) / 10;
  let lo = r.lo > 0 && r.lo < r.bf + 0.01 ? r.lo : r.bf - 3, hi = r.hi > r.bf - 0.01 ? r.hi : r.bf + 3;
  lo = Math.min(lo, r.bf); hi = Math.max(hi, r.bf);
  const comp = bodyComp(r.bf, wt, p.height), pos = x => Math.max(0, Math.min(100, (x - 3) / (45 - 3) * 100));
  const prevD = Object.keys(S.measures).filter(k => k < d && S.measures[k].bf != null).sort().at(-1), here = S.measures[d]?.bf != null ? S.measures[d] : null;
  const ai = MS.name(), stat = (l, v, u) => `<div class="ba-st"><span>${l}</span><b>${v}${u ? `<small> ${u}</small>` : ''}</b></div>`;
  openSheet(`${sheetHead(t('Dein Ergebnis'), [fmtDate(d), r.model].filter(Boolean).map(esc).join(' · '))}
    <div class="ba-res">
      <div class="ba-num"><span class="metric-l">${t('Körperfett')}</span>
        <div class="metric-v"><span data-count="${r.bf}" data-dec="1">${de(r.bf, 1)}</span><small>%</small></div>
        <span class="ba-scale">${t('wie eine DEXA-Messung (Röntgen)')}<br>${t('≈ {r} mit dem Caliper (Hautfalten)', { r: `<b>${de(baChart(r.bf, p.sex)[0], 0)}–${de(baChart(r.bf, p.sex)[1], 0)} %</b>` })}</span>
        <span class="pill acc">${bfClass(r.bf, p.sex)}</span></div>
      <div class="ba-thumbs">${Object.values(pics).map(x => `<img src="${x.url}" alt="">`).join('')}</div>
    </div>
    <div class="ci big"><div class="ci-track"></div><div class="ci-band" style="left:${pos(lo).toFixed(1)}%;width:${(pos(hi) - pos(lo)).toFixed(1)}%"></div><div class="ci-dot" style="left:${pos(r.bf).toFixed(1)}%"></div></div>
    <div class="ci-l"><span>3 %</span><span>${t('Spanne laut KI: {a}–{b} %', { a: de(lo, 0), b: de(hi, 0) })}</span><span>45 %</span></div>
    <p class="ba-incl">${I('check')}${t(str && tp ? 'Eingerechnet: Fotos, Größe, Gewicht, Alter, deine Kraft und deine Maße' : str ? 'Eingerechnet: Fotos, Größe, Gewicht, Alter und deine Kraft' : tp ? 'Eingerechnet: Fotos, Größe, Gewicht, Alter und deine Maße' : 'Eingerechnet: Fotos, Größe, Gewicht und Alter')}</p>
    <div class="ba-stats">${comp ? stat(t('Fettmasse'), de(comp.fat, 1), 'kg') + stat(t('Magermasse'), de(comp.lean, 1), 'kg') : ''}${stat(t('Muskeln'), t(BA_MUSC_SHORT[r.musc] || BA_MUSC_SHORT[3]))}</div>
    ${here ? `<p class="hint center">${t('Ersetzt beim Speichern: {v} %', { v: de(here.bf, 1) })}</p>` : prevD ? `<p class="hint center">${t('Davor: {v} % ({d})', { v: de(S.measures[prevD].bf, 1), d: fmtShort(prevD) })}</p>` : ''}
    ${r.problems?.length ? `<div class="bs-warn">${I('zap')}<span>${r.problems.map(esc).join(' · ')}</span></div>` : ''}
    ${r.summary || r.cues?.length ? `<section class="card ba-seen"><div class="ba-seen-h"><span class="bs-ai-ic sm">${I('sparkle')}</span><b>${t('Was die KI sieht')}</b></div>
      ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
      <ul class="bs-ai-cues">${(r.cues || []).map(c => `<li><b>${t(BA_REGION[c.region] || 'Insgesamt')}</b> ${esc(c.seen || '')}</li>`).join('')}</ul></section>` : ''}
    <div class="stack"><button class="btn block big" id="baSave">${t('Ergebnis speichern')}</button><button class="btn block secondary" id="baAgain">${t('Neu aufnehmen')}</button></div>
    <details class="explain"><summary>${t('Was wurde gesendet?')}</summary>
      <p>${t('Nur die drei Bilder oben – ohne Kopf, Hintergrund grau, Intimbereich abgedeckt, ohne Ort und Gerätedaten – und: {d}. Kein Name, keine E-Mail. FitScan speichert keine Fotos.', { d: esc(baData(d).line) })}</p>
      <p>${MS.provider() === 'gemini' ? t('Google nutzt die Bilder in der EU nicht zum Trainieren und speichert sie nur begrenzte Zeit, um Missbrauch zu erkennen.') : t('Anthropic nutzt die Bilder nicht zum Trainieren und löscht sie nach spätestens 30 Tagen.')}</p>
      <div class="card list">${switchRow('baChest', t('Brust zusätzlich abdecken'), !!S.settings.bsAiChest, t('Gilt ab der nächsten Aufnahme · etwas weniger genau'))}</div></details>
    <details class="explain"><summary>${t('DEXA und Caliper – warum zwei Werte?')}</summary>
      <p>${t('DEXA ist ein Röntgenscan mit zwei Energien: Er erfasst alles Fett im Körper, auch im Bauchraum und in den Muskeln. Der Caliper misst dagegen nur die Dicke von Hautfalten an 3–7 Stellen, und eine Formel (meist Jackson-Pollock) rechnet daraus den Körperfettanteil hoch – Fett um die Organe sieht er nicht. Auf dieser Messung beruhen die meisten Fitness-Tabellen und Bildtafeln („so sehen 15 % aus“). Bei schlanken Menschen liegt der Caliper meist 2–4 Prozentpunkte unter DEXA. Beides beschreibt denselben Körper – für deinen Verlauf zählt, immer dieselbe Methode zu vergleichen.')}</p></details>
    <details class="explain"><summary>${t('Wie genau ist das?')}</summary>
      <p>${t('{ai} schätzt aus deinen Fotos und Daten, wie viel Fett und wie viele Muskeln dein Körper hat – auf der Skala einer DEXA-Messung. Wie genau eine allgemeine KI das kann, hat noch keine Studie mit DEXA geprüft; spezialisierte Foto-Apps liegen im Schnitt 1,5–3 Prozentpunkte daneben.', { ai })}</p>
      <p>${t('Am aussagekräftigsten ist der Verlauf: gleiche Tageszeit (am besten morgens), gleiche Kleidung, gleiches Licht. Ein Maßband-Wert der Taille vom selben Tag geht automatisch mit an die KI.')}</p></details>`, sh => {
    countUp(sh);
    $('#baChest', sh).onchange = e => { S.settings.bsAiChest = e.target.checked; save(); };
    $('#baAgain', sh).onclick = () => { closeSheet(); setTimeout(() => bfAi(d), 250); };
    $('#baSave', sh).onclick = () => {
      // bfai: the AI's numbers only (no picture, no text)
      const prev = { ...(S.measures[d] || {}) }; delete prev.bfcam; delete prev.bfv; delete prev.bfai;
      S.measures[d] = { ...prev, bf: r1(r.bf), bfm: 'ai', bfci: [r1(lo), r1(hi)], bfai: { bf: r.bf, lo: r1(lo), hi: r1(hi), m: r.model || ai, mu: r.musc, ...(str ? { str: 1 } : {}) } };
      save(); closeSheet();
      if (ui.tab === 'diary') rerender(); else goProgress('body', 'secB');
      toast(t('Körperfett {v} % gespeichert', { v: de(S.measures[d].bf, 1) }));
    };
  });
}
// DEXA → a skinfold caliper (Jackson-Pollock; the scale of most fitness charts): DEXA reads higher, in lean people typically by 2–4 points,
// less at higher body fat. Shown as a range, because the gap differs from person to person.
const baChart = (bf, sex) => { const lean = bf < (sex === 'f' ? 30 : 22), lo = lean ? 4 : 3, hi = lean ? 2 : 1; return [Math.max(3, bf - lo), Math.max(3, bf - hi)]; };
const BA_MUSC_SHORT = ['', 'deutlich weniger', 'etwas weniger', 'durchschnittlich', 'etwas mehr', 'deutlich mehr'];
