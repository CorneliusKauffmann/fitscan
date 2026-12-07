'use strict';
/* FitScan – KI-Blick: the camera scan's body-fat estimate made more accurate by a look at the photos.
   Why: the camera model (bodyscan.js) knows weight, height, age and the waist, but not what is under the waist – muscle
   or fat. That is most of what it still gets wrong (NHANES: ±3.2 points for men, ±3.6 for women even with the true
   waist; muscular people read too high, soft ones too low). A vision model sees exactly that part: how defined belly,
   flanks, back and arms are.
   How:
   1. Privacy first, on the phone. Each photo of the scan becomes an anonymous picture before anything leaves:
      everything above the neck removed, the background replaced by flat grey (MediaPipe's person mask), an opaque bar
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
  // Background the mask took for body – typically wall between arm and torso just below the armpit, a gap too narrow for
  // MediaPipe's coarse mask, which then often counts it as body with full confidence. Brightness alone can't tell beige
  // tiles from skin, colour can: each pixel near the background is compared with the colour of the sure body nearby
  // (deep inside the mask) and of the sure background nearby. Mostly by hue (R−G, G−B), less by brightness, because
  // shadows on the skin change the brightness, hardly the hue. Pixels clearly closer to the background lose their
  // weight, but only where the two colours really differ – the mask is only ever reduced, never extended. The colour
  // statistics run at half size (local means are smooth anyway). p: mask 0…1 at picture size, changed in place.
  function colorCut(px, p, W, H) {
    const w2 = W >> 1, h2 = H >> 1, n2 = w2 * h2, F = [new Float32Array(n2), new Float32Array(n2), new Float32Array(n2)], q = new Float32Array(n2);
    const feat = (j, out, o) => { const r = px[j] / 255, g = px[j + 1] / 255, b = px[j + 2] / 255; out[0][o] = 0.5 * (r + g + b) / 3; out[1][o] = r - g; out[2][o] = g - b; };
    const one = [[0], [0], [0]];
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const o = y * w2 + x; let a = 0, f0 = 0, f1 = 0, f2 = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (2 * y + dy) * W + 2 * x + dx; feat(i * 4, one, 0); f0 += one[0][0]; f1 += one[1][0]; f2 += one[2][0]; a += p[i]; }
      F[0][o] = f0 / 4; F[1][o] = f1 / 4; F[2][o] = f2 / 4; q[o] = a / 4;
    }
    const m = Math.min(w2, h2), tmp = new Float32Array(n2);
    // sure body (for its colour): more than e px inside the mask; sure background: mask below 0.15; checked: every mask
    // pixel within D of the background (a filled gap can reach well inside the mask)
    const core = new Float32Array(n2), bg = new Float32Array(n2);
    for (let i = 0; i < n2; i++) { core[i] = q[i] > 0.5 ? 1 : 0; bg[i] = q[i] < 0.15 ? 1 : 0; }
    boxMean(core, w2, h2, Math.max(4, Math.round(m * 0.035)), core, tmp);
    for (let i = 0; i < n2; i++) core[i] = core[i] > 0.995 ? 1 : 0;
    const near = boxMean(bg, w2, h2, Math.max(6, Math.round(m * 0.1)), new Float32Array(n2), tmp);
    // local mean colours of both (window Rw), as sums: count and three feature sums each
    const Rw = Math.max(8, Math.round(m * 0.08)), cF = boxMean(core, w2, h2, Rw, new Float32Array(n2), tmp), cB = boxMean(bg, w2, h2, Rw, new Float32Array(n2), tmp);
    const sF = F.map(f => { const a = new Float32Array(n2); for (let i = 0; i < n2; i++) a[i] = f[i] * core[i]; return boxMean(a, w2, h2, Rw, a, tmp); });
    const sB = F.map(f => { const a = new Float32Array(n2); for (let i = 0; i < n2; i++) a[i] = f[i] * bg[i]; return boxMean(a, w2, h2, Rw, a, tmp); });
    const keep = new Float32Array(W * H).fill(1), me = [[0], [0], [0]];
    let changed = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (p[i] < 0.05) continue;
      const o = Math.min(h2 - 1, y >> 1) * w2 + Math.min(w2 - 1, x >> 1);
      if (near[o] < 0.001 || cF[o] < 0.03 || cB[o] < 0.03) continue;
      feat(i * 4, me, 0);
      let dF = 0, dB = 0, sep = 0;
      for (let k = 0; k < 3; k++) { const f = sF[k][o] / cF[o], b = sB[k][o] / cB[o], v = me[k][0]; dF += (v - f) ** 2; dB += (v - b) ** 2; sep += (f - b) ** 2; }
      const w = Math.min(1, Math.max(0, (Math.sqrt(sep) - 0.04) / 0.06)); if (!w) continue;
      const t = Math.min(1, Math.max(0, (dB / (dB + dF + 1e-6) - 0.25) / 0.35)), sm = t * t * (3 - 2 * t);
      keep[i] = 1 - w * (1 - sm); if (keep[i] < 0.99) changed++;
    }
    // no single specks: the decision is evened out over a few pixels
    boxMean(keep, W, H, 2, keep, new Float32Array(W * H));
    for (let i = 0; i < W * H; i++) p[i] *= keep[i];
    return changed;
  }
  // MediaPipe computes the person mask coarsely and scales it up: its edge runs in steps and sits a few pixels off the
  // real outline – in the sent picture that looked like a jagged cut-out. A guided filter (He, Sun & Tang 2013) with
  // the photo's brightness as guide moves the edge onto the outline the photo shows and smooths the steps away; inside
  // the body and in the background (mask flat) it changes nothing. A narrow smoothstep then gives a clean edge of a
  // few pixels. Returns the mask at picture size, 0…1.
  function refine(img, mask, mw, mh, W, H) {
    const N = W * H, I = new Float32Array(N), p = new Float32Array(N), px = img.getContext('2d').getImageData(0, 0, W, H).data;
    for (let i = 0, j = 0; i < N; i++, j += 4) I[i] = (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    if (mw === W && mh === H) for (let i = 0; i < N; i++) p[i] = mask[i] / 255;
    else {
      const sx = (mw - 1) / Math.max(1, W - 1), sy = (mh - 1) / Math.max(1, H - 1);
      for (let y = 0; y < H; y++) {
        const fy = y * sy, y0 = fy | 0, y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
        for (let x = 0; x < W; x++) {
          const fx = x * sx, x0 = fx | 0, x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
          p[y * W + x] = ((mask[y0 * mw + x0] * (1 - tx) + mask[y0 * mw + x1] * tx) * (1 - ty) + (mask[y1 * mw + x0] * (1 - tx) + mask[y1 * mw + x1] * tx) * ty) / 255;
        }
      }
    }
    colorCut(px, p, W, H);
    const r = Math.max(3, Math.round(Math.min(W, H) / 70)), eps = 0.004, tmp = new Float32Array(N);
    const mI = boxMean(I, W, H, r, new Float32Array(N), tmp), mP = boxMean(p, W, H, r, new Float32Array(N), tmp);
    const A = new Float32Array(N), B = new Float32Array(N);
    for (let i = 0; i < N; i++) { A[i] = I[i] * I[i]; B[i] = I[i] * p[i]; }
    boxMean(A, W, H, r, A, tmp); boxMean(B, W, H, r, B, tmp);
    for (let i = 0; i < N; i++) { const a = (B[i] - mI[i] * mP[i]) / (A[i] - mI[i] * mI[i] + eps); A[i] = a; B[i] = mP[i] - a * mI[i]; }
    boxMean(A, W, H, r, A, tmp); boxMean(B, W, H, r, B, tmp);
    for (let i = 0; i < N; i++) { const q = Math.min(1, Math.max(0, (A[i] * I[i] + B[i] - 0.35) / 0.3)); p[i] = q * q * (3 - 2 * q); }
    return p;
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
    // soft person mask (0…1) with a clean edge (refine), nothing above the neck line (a short ramp, no hard edge)
    const a = refine(v.img, v.mask, mw, mh, W, H);
    for (let y = 0; y < H; y++) { const fy = Math.min(1, Math.max(0, (y - cut) / 6)); if (fy < 1) for (let x = 0; x < W; x++) a[y * W + x] *= fy; }
    // Where the body is between two heights, near a centre: the union of the mask's runs that come within R of cx.
    const span = (y0, y1, cx, R) => {
      let l = Infinity, r = -Infinity;
      for (let y = Math.max(0, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y += 2) {
        let s = -1;
        for (let x = 0; x <= W; x++) {
          const on = x < W && a[y * W + x] > 0.5;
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
    // the body's box (below the neck line) with a margin: the rest of the picture is not sent at all
    let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (a[y * W + x] > 0.5) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (bx1 <= bx0 || by1 <= by0) return null;
    for (const b of bars) { bx0 = Math.min(bx0, b[0]); bx1 = Math.max(bx1, b[2]); by1 = Math.max(by1, Math.min(H - 1, b[3])); }
    const m = 0.05 * Math.max(bx1 - bx0, by1 - by0);
    const cx0 = Math.max(0, Math.floor(bx0 - m)), cx1 = Math.min(W, Math.ceil(bx1 + m)), cy0 = Math.max(0, Math.floor(Math.min(by0, cut) - m * 0.5)), cy1 = Math.min(H, Math.ceil(by1 + m));
    // compose: person over flat grey, then the bars
    const src = v.img.getContext('2d').getImageData(0, 0, W, H).data, full = document.createElement('canvas'); full.width = W; full.height = H;
    const fx = full.getContext('2d'), out = fx.createImageData(W, H), o = out.data;
    for (let i = 0, j = 0; i < a.length; i++, j += 4) { const k = a[i]; o[j] = src[j] * k + BG[0] * (1 - k); o[j + 1] = src[j + 1] * k + BG[1] * (1 - k); o[j + 2] = src[j + 2] * k + BG[2] * (1 - k); o[j + 3] = 255; }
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
  const SYSTEM = `You estimate a person's whole-body fat percentage as a DXA scan would measure it, from privacy-processed photos and the person's data, for a fitness app. Your estimate is the app's result. Judge from what is visible how lean and how muscular this body is, and check it against what sex, age, height, weight and activity make likely.

The pictures show the same person from the front, the side and the back (some may be missing), taken seconds apart, showing the torso – from the neck down to the hips or thighs (the head is never shown). They were processed on the phone before sending: everything above the neck is removed, the background is replaced by flat light grey, and dark grey bars cover the groin and buttocks (sometimes also the chest). The bars are not clothing or body parts: ignore them and do not guess what is under them.

The person was asked to stand relaxed on purpose – not tensing, not sucking in, arms hanging loosely – because that can be repeated the same way every time. Relaxed muscles look softer and less defined than in the flexed poses of typical fitness photos: do not read missing tension as fat. Judge the fat from what tension cannot hide: the outline of waist and flanks, especially from the side and the back, the lower belly, folds, fat over the lower back.

How to judge:
1. Check the photos: lighting (harsh light from above exaggerates definition; dim or flat light hides it), clothing (loose clothes hide the shape), pose (tensing, sucking in), sharpness.
2. Look region by region and note only what you actually see: abdomen (no outline / faint upper outline / upper abs visible / full six-pack; lower belly), flanks and waist (love handles, oblique lines), lower back, chest, shoulders and upper back (separation, V-taper), arms (separation of deltoid, biceps and triceps; veins), legs (quad separation, inner thighs), and where the fat sits.
3. Rate muscularity against an average untrained person of the same sex, age and height: 1 = clearly less muscle, 2 = somewhat less, 3 = average, 4 = somewhat more, 5 = clearly more (years of strength training).
4. Use weight and height: at the same BMI, more visible muscle means less fat; little muscle at a normal BMI can still mean a high body-fat percentage. Regular hard training makes more muscle likely, but trust what you see. A tape-measured waist, if given, is exact – use it.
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
    parts.push({ text: `Person: ${p.sex === 'f' ? 'female' : 'male'}, ${p.age} years, ${Math.round(p.height)} cm, ${Math.round(wt * 10) / 10} kg (BMI ${bmi.toFixed(1)}).${how.activity ? ` Activity: ${how.activity}.` : ''}${how.training ? ` Logged training: ${how.training}.` : ''}${how.waist ? ` Waist measured with a tape today: ${how.waist} cm.` : ''}${how.upper ? ' Only the upper body down to mid-thigh is in the pictures.' : ''}${how.mirror ? ' Taken in front of a mirror; one hand holds the phone.' : ''}` });
    const res = await MS.vision({ system: SYSTEM.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'), parts, schema: SCHEMA, n: N, signal });
    const B = pool(res.outs, { lite: res.lite });
    // nothing usable: the model's reasons, so the person knows what to change
    if (!B) return { bf: NaN, problems: [...new Set(res.outs.flatMap(o => o?.problems || []))].slice(0, 2), model: res.model };
    return { ...B, model: res.model, cents: res.cents, answers: res.outs.length };
  }
  return { ERR, pool, combine, repeat, anonymize, ask, SCHEMA, _system: () => SYSTEM, _refine: refine, _colorCut: colorCut };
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
      ${ok('check', t('Der Ort ist nicht zu erkennen'), t('Der Hintergrund ist grau ersetzt, das Bild auf deinen Körper zugeschnitten. Ohne Ortsangabe und Gerätedaten.'))}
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
function baData(d) {
  // the scale's own reading of that day (else the last one before): the photos show today's body, and a smoothed trend
  // lags a few hundred grams behind a fresh weigh-in
  const wd = Object.keys(S.weights).filter(k => k <= d && S.weights[k] != null).sort().at(-1);
  const p = S.profile, wt = wd ? S.weights[wd] : bsWeightAt(d), act = baActLabel(p), tape = S.measures[d]?.waist;
  // logged strength training (how often, how strong): more muscle at the same weight means less fat
  const train = typeof gxAiInfo === 'function' ? gxAiInfo(d) : null;
  return { p, wt, act, train, tape: tape >= 40 && tape <= 200 ? tape : null,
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
    const go = cam => { if (!MS.connected()) return MS.connectSheet(() => bfAi(d), 0, 'gemini', 'body'); closeSheet(); bsStart(cam, true, true); };
    $('#baGo', sh).onclick = () => go('user');
    if ($('#baHelp', sh)) $('#baHelp', sh).onclick = () => go('environment');
    $('#baData', sh).onclick = () => profileSheet();
  });
}
// The camera guide is done: one picture per view, made anonymous, then straight to the AI.
function baDone(s) {
  const d = bsD(), pics = {}, chest = !!S.settings.bsAiChest;
  for (const [k, fr] of Object.entries(s.views)) {
    const f = fr.find(x => x.img); if (!f) continue;
    const a = BA.anonymize({ img: f.img, lm: f.lm, mask: f.mask, w: f.w, h: f.h }, k.startsWith('side') ? 'side' : k === 'back' ? 'back' : 'front', { chest });
    if (a) pics[k] = a;
  }
  bsSay(s, t('Fertig! Die KI schaut sich jetzt deine Fotos an.'), true); bsStop(true);
  if (!Object.keys(pics).length) { toast(t('Auf den Fotos war dein Körper nicht gut genug zu erkennen. Bitte nochmal.')); return bfAi(d); }
  baAnalyze({ d, pics, upper: s.upper, cam: s.cam });
}
// Full screen, like the meal photo: the anonymous pictures under a sweeping light, the steps below.
function baAnalyze(job) {
  baAiCtl?.abort(); baAiCtl = new AbortController(); const signal = baAiCtl.signal, ai = MS.name(), D = baData(job.d);
  $('#bascan')?.remove();
  const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'bascan', className: 'bscan ms-scan think' }));
  const dots = Array.from({ length: 12 }, (_, i) => `<i style="left:${8 + Math.random() * 84}%;top:${10 + Math.random() * 80}%;animation-delay:${(i * 0.4 + Math.random() * 0.3).toFixed(2)}s"></i>`).join('');
  const n = Object.keys(job.pics).length;
  el.innerHTML = `<div class="ms-stage"><div class="ba-fig" style="--n:${n}">${Object.values(job.pics).map(x => `<img src="${x.url}" alt="">`).join('')}
      <div class="ms-fx" aria-hidden="true"><i class="ms-sweep"><b></b></i><span class="ms-dots">${dots}</span><i class="ms-corners"></i><i class="ms-flash"></i></div></div></div>
    <div class="bs-top"><button class="glass-btn" id="baClose" aria-label="${t('Schließen')}">${I('x')}</button><span></span><span style="width:42px"></span></div>
    <div class="bs-card"><span class="bs-step">${t('KI-Analyse')}</span>
      <ul class="ms-steps"><li class="ok">${t('Fotos anonymisiert')}</li><li class="run" id="ba2">${t('{ai} schätzt dein Körperfett', { ai })}</li><li id="ba3">${t('Ergebnis')}</li></ul>
      <div class="ms-err hidden" id="baErr"><p id="baErrT"></p><div class="btn-row"><button class="btn secondary" id="baNew">${t('Neu aufnehmen')}</button><button class="btn" id="baRetry">${I('repeat')}${t('Nochmal versuchen')}</button></div></div></div>`;
  const close = () => { baAiCtl?.abort(); el.remove(); };
  $('#baClose', el).onclick = close;
  $('#baNew', el).onclick = () => { close(); bfAi(job.d); };
  $('#baRetry', el).onclick = () => baAnalyze(job);
  const li2 = $('#ba2', el), who = li2.textContent, t0 = Date.now();
  const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); li2.textContent = s >= 6 ? `${who} · ${s} s` : who; }, 1000);
  const failed = (msg, retry) => { clearInterval(tick); el.classList.remove('think'); el.classList.add('done', 'fail'); li2.className = 'bad'; $('#baErrT', el).textContent = msg; $('#baErr', el).classList.remove('hidden'); $('#baRetry', el).classList.toggle('hidden', !retry); };
  (async () => {
    let r;
    try { r = await BA.ask(job.pics, D.p, D.wt, { activity: BA_ACT_EN[+D.p.activity] || '', waist: D.tape, training: D.train?.en || '' }, signal); }
    catch (e) { if (signal.aborted) return; return failed(MS.errText(e), ['timeout', 'net', 'http', 'cut', 'rate', 'quota'].includes(e.kind)); }
    if (signal.aborted) return;
    if (!Number.isFinite(r.bf)) return failed(t('Die KI konnte deinen Körper auf diesen Fotos nicht gut genug sehen.') + (r.problems?.length ? ' ' + r.problems[0] : ''), false);
    clearInterval(tick); li2.className = 'ok'; li2.textContent = t('{ai} hat geschätzt · {s} s', { ai, s: Math.round((Date.now() - t0) / 1000) }); $('#ba3', el).className = 'ok';
    el.classList.remove('think'); el.classList.add('done');
    setTimeout(() => { el.remove(); baResult({ ...job, r, wt: D.wt }); }, 800);
  })();
}
function baResult(job) {
  const { d, r, pics, wt } = job, p = S.profile, r1 = x => Math.round(x * 10) / 10;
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
    <div class="ba-stats">${comp ? stat(t('Fettmasse'), de(comp.fat, 1), 'kg') + stat(t('Magermasse'), de(comp.lean, 1), 'kg') : ''}${stat(t('Muskeln'), t(BA_MUSC_SHORT[r.musc] || BA_MUSC_SHORT[3]))}</div>
    ${here ? `<p class="hint center">${t('Ersetzt beim Speichern: {v} %', { v: de(here.bf, 1) })}</p>` : prevD ? `<p class="hint center">${t('Davor: {v} % ({d})', { v: de(S.measures[prevD].bf, 1), d: fmtShort(prevD) })}</p>` : ''}
    ${r.problems?.length ? `<div class="bs-warn">${I('zap')}<span>${r.problems.map(esc).join(' · ')}</span></div>` : ''}
    ${r.summary || r.cues?.length ? `<section class="card ba-seen"><div class="ba-seen-h"><span class="bs-ai-ic sm">${I('sparkle')}</span><b>${t('Was die KI sieht')}</b></div>
      ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
      <ul class="bs-ai-cues">${(r.cues || []).map(c => `<li><b>${t(BA_REGION[c.region] || 'Insgesamt')}</b> ${esc(c.seen || '')}</li>`).join('')}</ul></section>` : ''}
    <div class="stack"><button class="btn block big" id="baSave">${t('Ergebnis speichern')}</button><button class="btn block secondary" id="baAgain">${t('Neu aufnehmen')}</button></div>
    <details class="explain"><summary>${t('Was wurde gesendet?')}</summary>
      <p>${t('Nur die drei Bilder oben – ohne Kopf, mit grauem Hintergrund, Intimbereich abgedeckt, ohne Ort und Gerätedaten – und: {d}. Kein Name, keine E-Mail. FitScan speichert keine Fotos.', { d: esc(baData(d).line) })}</p>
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
      S.measures[d] = { ...prev, bf: r1(r.bf), bfm: 'ai', bfci: [r1(lo), r1(hi)], bfai: { bf: r.bf, lo: r1(lo), hi: r1(hi), m: r.model || ai, mu: r.musc } };
      save(); closeSheet();
      if (ui.tab === 'progress' || ui.tab === 'diary') rerender(); else go('progress');
      toast(t('Körperfett {v} % gespeichert', { v: de(S.measures[d].bf, 1) }));
    };
  });
}
// DEXA → a skinfold caliper (Jackson-Pollock; the scale of most fitness charts): DEXA reads higher, in lean people typically by 2–4 points,
// less at higher body fat. Shown as a range, because the gap differs from person to person.
const baChart = (bf, sex) => { const lean = bf < (sex === 'f' ? 30 : 22), lo = lean ? 4 : 3, hi = lean ? 2 : 1; return [Math.max(3, bf - lo), Math.max(3, bf - hi)]; };
const BA_MUSC_SHORT = ['', 'deutlich weniger', 'etwas weniger', 'durchschnittlich', 'etwas mehr', 'deutlich mehr'];
