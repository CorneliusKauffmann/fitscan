'use strict';
/* FitScan – body scan: body-fat estimate from four camera photos (front, side, back, side), fully on the device.
   MediaPipe Pose (vendored, loaded only when the scan opens) finds the body and its outline. From the outline,
   scaled by the body height in the profile, come the width (front/back) and depth (sides) of the waist band and from
   them the camera's waist. That waist is combined with what weight, height and age suggest, with the other photos of
   the same scan and with a tape value of the same day (BS.track) – never with earlier scans: every scan stands on its
   own. The result, weight, height and age feed a model fitted directly to DEXA (NHANES). The range comes from the model's validated error plus how well the waist is known. No photo is stored.
   Only if the person asks for the AI view afterwards (bodyai.js) do anonymized versions of this scan's photos leave the
   phone – after they have seen them. Until the result is saved or dropped, one picture per view stays in memory. */
const BS = (() => {
  const BASE = 'vendor/mediapipe/', MODEL = 'pose_landmarker_full.task';
  let lmk = null, loading = null;
  const abs = f => new URL(BASE + f, location.href).href;
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.appendChild(s); });
  function load() {
    if (lmk) return Promise.resolve(lmk);
    return loading ||= (async () => {
      if (!window.Vision) await loadScript(abs('vision_bundle.js'));
      const fs = { wasmLoaderPath: abs('vision_wasm_internal.js'), wasmBinaryPath: abs('vision_wasm_internal.wasm') };
      const opts = delegate => ({ baseOptions: { modelAssetPath: abs(MODEL), delegate }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
      // CPU on purpose: same results on every device (the GPU path differs between WebGL drivers).
      lmk = await Vision.PoseLandmarker.createFromOptions(fs, opts('CPU'));
      return lmk;
    })().catch(e => { loading = null; throw e; });
  }
  // After a failed run MediaPipe's graph stays broken (every later frame fails too): throw the detector away and
  // build it anew. Resolves once it is ready again.
  let broken = false;
  function revive() {
    if (!broken) return load();
    broken = false; try { lmk?.close(); } catch {} lmk = null; loading = null;
    return load();
  }
  // One frame → landmarks (normalized 0…1) and the person mask (copied, the model reuses its buffers).
  function detect(src, withMask = true) {
    if (!(src.width >= 32 && src.height >= 32)) return null;   // a camera that has just started can report a picture of 2 px
    let r; try { r = lmk.detect(src); } catch (e) { broken = true; throw e; }
    const lm = r.landmarks?.[0] || null; let out = null;
    if (lm) {
      out = { lm: lm.map(p => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) };
      const m = r.segmentationMasks?.[0];
      // stored as bytes (0–255): a burst of frames per view stays small in memory
      if (withMask && m) { const a = m.getAsFloat32Array(), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a[i] * 255 + 0.5; Object.assign(out, { mask: u, w: m.width, h: m.height, th: 127, mx: 255 }); }
    }
    r.segmentationMasks?.forEach(m => m.close()); r.close?.();
    return out;
  }

  // ---------- Live checks (landmarks only) ----------
  const L = { nose: 0, earL: 7, earR: 8, mouthL: 9, mouthR: 10, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, anL: 27, anR: 28, heelL: 29, heelR: 30 };
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // view: 'front' | 'side'. opt: { upper } = head to mid-thigh is enough (no feet), { ai } = shoulders to just below the
  // hips is enough (the photos go to the AI, which never sees the head), { mirror } = one hand holds the phone in front of
  // a mirror. Returns { ok, code } – code names the first thing to fix.
  function check(f, view, aspect, opt = {}) {
    if (!f) return { ok: false, code: 'none' };
    const p = f.lm, sh = mid(p[L.shL], p[L.shR]), hip = mid(p[L.hipL], p[L.hipR]);
    const top = Math.min(p[L.nose].y, p[L.earL].y, p[L.earR].y), torso = Math.max(0.01, hip.y - sh.y);
    const seen = pairs => pairs.every(([a, b]) => Math.max(p[a].v, p[b].v) > 0.4);
    let span;
    if (opt.ai) {
      // what the AI judges lies between the shoulders and the hips: the head may be cut off (it is removed anyway), so in
      // a small room one can stand about half as far away as for head to mid-thigh – and the body fills more pixels
      if (!seen([[L.shL, L.shR], [L.hipL, L.hipR]]) || hip.y + torso * 0.15 > 0.99) return { ok: false, code: 'hips' };
      if (sh.y - torso * 0.12 < 0) return { ok: false, code: 'shoulders' };
      if (torso < 0.2) return { ok: false, code: 'tooFar' };
    } else if (opt.upper) {
      // the hips plus a bit of thigh must be in the picture (the hip is measured just below the hip joints)
      if (!seen([[L.shL, L.shR], [L.hipL, L.hipR]]) || hip.y + torso * 0.4 > 0.98) return { ok: false, code: 'hips' };
      if (top < 0.05) return { ok: false, code: 'head' };
      span = hip.y + torso * 0.4 - top;
      if (span < 0.4) return { ok: false, code: 'tooFar' };
    } else {
      const foot = Math.max(p[L.heelL].y, p[L.heelR].y, p[L.anL].y, p[L.anR].y);
      if (!seen([[L.shL, L.shR], [L.hipL, L.hipR], [L.anL, L.anR]]) || foot > 0.985) return { ok: false, code: 'feet' };
      if (top < 0.06) return { ok: false, code: 'head' };
      span = foot - top;
      if (span > 0.86) return { ok: false, code: 'tooClose' };
      if (span < 0.45) return { ok: false, code: 'tooFar' };
    }
    // legs below the picture are only guessed by the model: don't let them count when only the upper body is needed
    // (AI: hands and elbows may reach out of the picture when standing close; shoulders and hips must be in)
    const xs = (opt.ai ? [L.shL, L.shR, L.hipL, L.hipR].map(i => p[i]) : opt.upper ? p.slice(0, 25) : p).map(q => q.x);
    if (Math.min(...xs) < 0.02 || Math.max(...xs) > 0.98) return { ok: false, code: 'center' };
    const wide = Math.abs(p[L.shL].x - p[L.shR].x) * aspect / torso;
    // in front of a mirror one hand holds the phone (next to the head, or at chest height from the side): that arm is
    // fine as long as it stays above the waist
    const holds = (wr, el) => opt.mirror && p[wr].y < sh.y + torso * 0.4 && p[el].y < sh.y + torso * 0.6;
    if (view === 'front') {
      if (wide < 0.5) return { ok: false, code: 'turnFront' };
      // AI: arms simply hang down, as one stands naturally (the "A" below was for measuring the waist's width)
      if (opt.ai) { if (Math.max(p[L.wrL].y, p[L.wrR].y) < sh.y + torso * 0.5) return { ok: false, code: 'armsDown' }; return { ok: true, code: 'ok' }; }
      // arms like an "A": wrists clearly away from the hips
      const aPose = (wr, el, hp, s) => Math.abs(p[wr].x - p[hp].x) * aspect / torso >= 0.32 && Math.abs(p[el].x - p[s].x) * aspect / torso >= 0.12 && p[wr].y > sh.y;
      const armL = aPose(L.wrL, L.elL, L.hipL, L.shL) || holds(L.wrL, L.elL), armR = aPose(L.wrR, L.elR, L.hipR, L.shR) || holds(L.wrR, L.elR);
      if (!armL || !armR) return { ok: false, code: Math.max(p[L.wrL].y, p[L.wrR].y) < sh.y ? 'armsDown' : opt.mirror ? 'armsMirror' : 'armsOut' };
    } else {
      if (wide > 0.3) return { ok: false, code: 'turnSide' };
      // arms hang relaxed at the sides (raised arms would cover the neck)
      const hangs = wr => p[wr].y >= sh.y + torso * 0.6;
      if (!(hangs(L.wrL) || holds(L.wrL, L.elL)) || !(hangs(L.wrR) || holds(L.wrR, L.elR))) return { ok: false, code: 'armsDown' };
      // …and straight down along the body: an elbow pushed back or a hand in front sticks out of the waist's outline.
      // Only the arm facing the camera counts (the far one is hidden and its points are guesses).
      const near = p[L.elL].v + p[L.wrL].v >= p[L.elR].v + p[L.wrR].v ? [L.elL, L.wrL] : [L.elR, L.wrR];
      const line = y => sh.x + (hip.x - sh.x) * (y - sh.y) / torso;
      if (!holds(near[1], near[0]) && near.some(i => Math.abs(p[i].x - line(p[i].y)) * aspect / torso > 0.35)) return { ok: false, code: 'armsSide' };
    }
    return { ok: true, code: 'ok' };
  }
  // Which way a person seen from the side looks in the picture: +1 right, −1 left, 0 unclear. Two clues vote: the nose
  // is in front of the ears, the toes in front of the heels. The two side photos (one per side) must give opposite signs.
  function facing(f, aspect, upper = false) {
    if (!f) return 0;
    const p = f.lm, ear = mid(p[L.earL], p[L.earR]), torso = Math.max(0.01, mid(p[L.hipL], p[L.hipR]).y - mid(p[L.shL], p[L.shR]).y);
    const vote = d => Math.abs(d) < 0.04 ? 0 : Math.sign(d);
    const head = vote((p[L.nose].x - ear.x) * aspect / torso);
    const feet = upper ? 0 : vote(((p[31].x - p[L.heelL].x) + (p[32].x - p[L.heelR].x)) / 2 * aspect / torso);   // 31/32: toes
    return head && feet && head !== feet ? 0 : head || feet;
  }
  // Mean movement of the key points between two frames (normalized units).
  function motion(a, b, upper = false) {
    if (!a || !b) return 1;
    const ks = upper ? [L.nose, L.shL, L.shR, L.hipL, L.hipR] : [L.nose, L.shL, L.shR, L.hipL, L.hipR, L.kneeL, L.kneeR, L.anL, L.anR];
    return ks.reduce((s, i) => s + Math.hypot(a.lm[i].x - b.lm[i].x, a.lm[i].y - b.lm[i].y), 0) / ks.length;
  }

  // ---------- Measuring the outline ----------
  const TH = 0.5;
  function runs(f, y) {
    const out = [], row = Math.round(y) * f.w, th = f.th ?? TH; let s = -1;
    for (let x = 0; x < f.w; x++) { const on = f.mask[row + x] > th; if (on && s < 0) s = x; else if (!on && s >= 0) { out.push([s, x - 1]); s = -1; } }
    if (s >= 0) out.push([s, f.w - 1]);
    return out;
  }
  // Body width at a row: all mask runs touching the core interval (the torso around its centre line).
  function widthAt(f, y, c0, c1) {
    if (y < 0 || y >= f.h) return null;
    const rs = runs(f, y).filter(([l, r]) => r >= c0 && l <= c1 && r - l >= 2);
    if (!rs.length) return null;
    const l = Math.min(...rs.map(r => r[0])), r = Math.max(...rs.map(r => r[1]));
    return { l, r, w: r - l + 1, edge: l <= 0 || r >= f.w - 1 };
  }
  const median = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  // Pixel landmarks + centre line + body extent for one view.
  function geometry(f, upper = false) {
    const P = f.lm.map(q => ({ x: q.x * f.w, y: q.y * f.h }));
    const sh = mid(P[L.shL], P[L.shR]), hip = mid(P[L.hipL], P[L.hipR]), mouth = mid(P[L.mouthL], P[L.mouthR]), knee = mid(P[L.kneeL], P[L.kneeR]);
    const torso = hip.y - sh.y, hipSpan = Math.abs(P[L.hipL].x - P[L.hipR].x), shSpan = Math.abs(P[L.shL].x - P[L.shR].x);
    // centre line through shoulder and hip middle, continued to the head
    const cx = y => sh.x + (hip.x - sh.x) * (y - sh.y) / (torso || 1);
    const head = mid(mid(P[L.earL], P[L.earR]), P[L.nose]);
    const half = Math.max(4, Math.min(hipSpan, shSpan) * 0.22, f.w * 0.012);
    // top of the head and lowest foot pixel
    let top = -1, bottom = -1;
    for (let y = 0; y < f.h && top < 0; y++) if (widthAt(f, y, head.x - f.w * 0.06, head.x + f.w * 0.06)) top = y;
    if (upper) return { P, sh, hip, mouth, knee, torso, cx, half, top, bottom: f.h - 1, cut: top <= 1, headX: head.x, upper };
    const feetX = [P[L.anL].x, P[L.anR].x, P[L.heelL].x, P[L.heelR].x], fx0 = Math.min(...feetX) - f.w * 0.08, fx1 = Math.max(...feetX) + f.w * 0.08;
    for (let y = f.h - 1; y >= 0 && bottom < 0; y--) if (widthAt(f, y, fx0, fx1)) bottom = y;
    return { P, sh, hip, mouth, knee, torso, cx, half, top, bottom, cut: top <= 1 || bottom >= f.h - 2, headX: head.x };
  }
  // Width (or depth, in a side view) at fraction t of the shoulder→hip distance, median of a few rows.
  function at(f, g, t) {
    const y = g.sh.y + t * g.torso, c = g.cx(y), ws = [];
    for (let dy = -2; dy <= 2; dy++) { const r = widthAt(f, y + dy * Math.max(1, f.h / 600), c - g.half, c + g.half); ws.push(r && !r.edge ? r.w : null); }
    return median(ws);
  }
  // Neck: the narrowest point between mouth and shoulder line.
  function neckAt(f, g) {
    const y0 = g.mouth.y + 0.3 * (g.sh.y - g.mouth.y), y1 = g.sh.y - 0.06 * (g.sh.y - g.mouth.y); let best = null;
    const c = (g.headX + g.sh.x) / 2, half = Math.max(4, Math.abs(g.sh.y - g.mouth.y) * 0.25);
    for (let y = y0; y <= y1; y += Math.max(1, f.h / 500)) { const r = widthAt(f, y, c - half, c + half); if (r && !r.edge && (!best || r.w < best.w)) best = { w: r.w, y }; }
    return best;
  }
  // Front/back: is there air between the arms and the waist? An arm pressed to the side merges with the torso in the
  // outline and makes the waist look wider. Checked at three heights around the waist: where an arm (shoulder → elbow →
  // wrist) passes that height, its line must lie outside the torso's outline. Arms above that height (the hand holding
  // the phone at the head) don't matter.
  function armsFree(f, upper = false) {
    if (!f?.mask) return true;
    const g = geometry(f, upper), P = g.P;
    const armX = (s, e, w, y) => { for (const [a, b] of [[s, e], [e, w]]) if (y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)) return a.x + (b.x - a.x) * (y - a.y) / ((b.y - a.y) || 1); return null; };
    for (const t of [0.55, 0.65, 0.75]) {
      const y = g.sh.y + t * g.torso, c = g.cx(y), r = widthAt(f, y, c - g.half, c + g.half); if (!r) continue;
      for (const [s, e, w] of [[L.shL, L.elL, L.wrL], [L.shR, L.elR, L.wrR]]) {
        const x = armX(P[s], P[e], P[w], y);
        if (x != null && x >= r.l - 1 && x <= r.r + 1) return false;
      }
    }
    return true;
  }
  const scan = (f, g, t0, t1, pick) => { let best = null; for (let t = t0; t <= t1 + 1e-9; t += 0.02) { const w = at(f, g, t); if (w != null && (!best || pick(w, best.w))) best = { w, t }; } return best; };
  // Waist band: the MEDIAN width (front/back) or depth (side) over the whole stretch between ribs and pelvis, not the
  // value at one height. On 503 BodyM photo pairs (true waist from a 3D scan) the single narrowest row jumped with pose
  // and breathing: two everyday photo pairs of the same person differed by up to 17.5 % in waist (90th percentile),
  // with the band 12.9 % (good photos 4.3 → 3.5 %). A real change of the waist still shows in full (factor only).
  const BAND = { front: [0.45, 0.85], side: [0.45, 0.95] };
  const band = (f, g, kind) => { const [a, b] = BAND[kind], ws = []; for (let t = a; t <= b + 1e-9; t += 0.025) ws.push(at(f, g, t)); return ws.filter(w => w != null).length >= 8 ? median(ws) : null; };
  // Feet hidden behind a mirror frame, furniture or the picture's edge: the outline then ends at or above the heels and
  // the body looks shorter, which makes every width too large (5 % of the height missing ≈ +5 % waist). On clean BodyM
  // outlines the outline reaches 2.6 % of the body length below the heel points even in the worst 1 %.
  function feetHidden(f) {
    if (!f?.mask) return false;
    const g = geometry(f), len = g.bottom - g.top; if (g.top < 0 || len <= 0) return false;
    return (g.bottom - Math.max(g.P[L.heelL].y, g.P[L.heelR].y)) / len < 0.012;
  }
  // Second scale from the top of the head to the hip joints: if it disagrees strongly with the full-body scale, part of
  // the body is missing or something below the feet was taken for the body (BodyM: 0.91–1.13 in 98 % of photos).
  function scaleOk(f, g) { const len = g.bottom - g.top, up = g.hip.y - g.top; if (len <= 0 || up <= 0) return false; const r = up / (len * HIP_AT); return r > 0.86 && r < 1.18; }

  // ---------- Tilt compensation ----------
  // A tilted phone sees the body at a slant: what is farther from the camera looks smaller, so the scale taken from head
  // to hip (or feet) no longer fits the waist. Before measuring, every frame is turned back into the picture an upright
  // camera at the same spot would have taken (a rotation about the camera centre: exact for any tilt, the body standing
  // upright). Needs 'up' in the camera's axes (x right, y down, z forward, from the motion sensor at the moment of the
  // photo) and the focal length, which browsers don't report: 0.75 × the long side (main camera, ≈ 26 mm). Simulated for
  // an upper-body mirror scan (docs/validierung/tilt_rect_sim.py): the waist error of 15° tilt drops from −4 … −10 % to
  // 0 %; a focal length 20 % off leaves ±1.6 % at 15°, a sensor 3° off about ±1 %.
  const FOCAL = 0.75;
  function rectify(f) {
    const u = f?.up; if (!u || !f.mask) return f;
    const n = Math.hypot(u[0], u[1], u[2]); if (!(n > 0.5)) return f;
    const Y = [-u[0] / n, -u[1] / n, -u[2] / n];                       // new 'down' axis
    if (Math.hypot(Y[0], Y[2]) < 0.003) return f;                        // already upright (< 0.2°)
    const zn = Math.hypot(Y[2] * Y[0], Y[2] * Y[1], 1 - Y[2] * Y[2]), Z = [-Y[2] * Y[0] / zn, -Y[2] * Y[1] / zn, (1 - Y[2] * Y[2]) / zn];   // forward, levelled
    const X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]];
    const w = f.w, h = f.h, F = (f.fk || FOCAL) * Math.max(w, h), cx = w / 2, cy = h / 2;
    const dot = (A, r) => A[0] * r[0] + A[1] * r[1] + A[2] * r[2];
    // original pixel → levelled picture plane (units of F)
    const fwd = (px, py) => { const r = [(px - cx) / F, (py - cy) / F, 1], c = dot(Z, r); return c > 0.05 ? [dot(X, r) / c, dot(Y, r) / c] : null; };
    const cs = [[0, 0], [w, 0], [0, h], [w, h], [cx, 0], [cx, h], [0, cy], [w, cy]].map(([a, b]) => fwd(a, b));
    if (cs.some(c => !c)) return f;
    let x0 = Math.min(...cs.map(c => c[0])), x1 = Math.max(...cs.map(c => c[0])), y0 = Math.min(...cs.map(c => c[1])), y1 = Math.max(...cs.map(c => c[1]));
    // at most twice the original size (only for extreme tilts, which the live check doesn't let through anyway)
    const cap = (a, b, lim) => { const m = (a + b) / 2, r = Math.min((b - a) / 2, lim / 2); return [m - r, m + r]; };
    [x0, x1] = cap(x0, x1, 2 * w / F); [y0, y1] = cap(y0, y1, 2 * h / F);
    const W = Math.ceil((x1 - x0) * F), H = Math.ceil((y1 - y0) * F), out = new Uint8Array(W * H), src = f.mask;
    for (let V = 0; V < H; V++) {
      const b = y0 + (V + 0.5) / F;
      for (let U = 0; U < W; U++) {
        const a = x0 + (U + 0.5) / F, rx = X[0] * a + Y[0] * b + Z[0], ry = X[1] * a + Y[1] * b + Z[1], rz = X[2] * a + Y[2] * b + Z[2];
        if (rz <= 0) continue;
        const px = Math.floor(cx + F * rx / rz), py = Math.floor(cy + F * ry / rz);
        if (px >= 0 && py >= 0 && px < w && py < h) out[V * W + U] = src[py * w + px];
      }
    }
    const lm = f.lm.map(q => { const r = fwd(q.x * w, q.y * h); return r ? { x: (r[0] - x0) * F / W, y: (r[1] - y0) * F / H, v: q.v } : { ...q, v: 0 }; });
    const pitch = Math.asin(Math.max(-1, Math.min(1, u[2] / n))) * -180 / Math.PI;
    return { ...f, lm, mask: out, w: W, h: H, rect: { pitch, roll: Math.atan2(u[0], -u[1]) * 180 / Math.PI } };
  }
  // Without the feet in the picture, the scale comes from the top of the head to the hip joints: on full-body
  // photos of three different people MediaPipe put the hip joints at 50.5 % of the body height (spread ±1.5 points).
  const HIP_AT = 0.505, HIP_SD = 0.03;
  const med = a => median(a.filter(x => x != null && Number.isFinite(x)));
  // views: { front, side, back, side2 }, each one frame { lm, mask, w, h } or a short burst of frames of the same pose.
  // Every frame is measured on its own and the median taken: that evens out breathing and a ragged mask edge.
  // p: profile, upper: no feet → raw dimensions in cm
  function measure(views, p, upper = false) {
    const out = { issues: [], upper }, dims = { front: [], side: [] };
    for (const [k, v] of Object.entries(views)) {
      const kind = k.startsWith('side') ? 'side' : 'front', frames = [];
      for (const f0 of Array.isArray(v) ? v : [v]) {
        if (!f0?.mask) continue;
        const f = rectify(f0); if (f.rect) out.rectified = (out.rectified || 0) + 1;
        const g = geometry(f, upper), len = upper ? g.hip.y - g.top : g.bottom - g.top;
        if (g.cut || g.top < 0 || len < f.h * (upper ? 0.2 : 0.35)) continue;
        // full body: the feet must really be the end of the outline, and both scales must roughly agree
        if (!upper && (feetHidden(f) || !scaleOk(f, g))) { out.dropped = (out.dropped || 0) + 1; continue; }
        const cm = upper ? p.height * HIP_AT / len : p.height / len, n = neckAt(f, g);
        // band: the waist band median in px (what the model uses); hip: the widest point (only stored, not used)
        frames.push({ f, g, cm, neckPx: n?.w, neckY: n?.y, bandPx: band(f, g, kind),
          hipT: kind === 'front' ? scan(f, g, 0.92, 1.3, (a, b) => a > b)?.t ?? 1.1 : null });
      }
      if (!frames.length) { out.issues.push(k + ':cut'); continue; }
      dims[kind].push({ view: k, frames, g: frames[0].g, neckY: frames[0].neckY, scale: med(frames.map(x => x.cm)), hipT: med(frames.map(x => x.hipT)) });
    }
    const F = dims.front, Sd = dims.side;
    if (!F.length || !Sd.length) { out.error = 'views'; return out; }
    // One scale for all views: the person turns on the spot, so the body is about equally long in every photo. A view
    // whose outline is cut short (feet or legs missing in the mask) would get a scale that is far too large – on BodyM
    // that made single side depths up to 50 % too large. Such a view (more than 15 % off) takes the common scale.
    const all = [...F, ...Sd], ref = median((all.length >= 3 ? all : F).map(d => d.scale));
    out.rescaled = 0;
    for (const d of all) {
      if (Math.abs(d.scale / ref - 1) > 0.15) { d.frames.forEach(x => x.cm = ref); d.scale = ref; out.rescaled++; }
      d.neck = med(d.frames.map(x => x.neckPx ? x.neckPx * x.cm : null)); d.waist = med(d.frames.map(x => x.bandPx == null ? null : x.bandPx * x.cm));
    }
    // the side views use the hip height found in the front views
    const hipT = avg(F.map(d => d.hipT));
    // one view's width (or depth) at fraction t, in cm: median over its frames
    const val = (d, t) => med(d.frames.map(x => { const w = at(x.f, x.g, t); return w == null ? null : w * x.cm; }));
    const mean = arr => { const a = arr.filter(x => x != null && Number.isFinite(x)); return a.length ? avg(a) : null; };
    out.neckW = mean(F.map(d => d.neck)); out.neckD = mean(Sd.map(d => d.neck)) * 0.95; // the neck leans forward: the horizontal cut is a bit longer than its true depth
    out.waistW = mean(F.map(d => d.waist)); out.waistD = mean(Sd.map(d => d.waist));
    out.hipW = mean(F.map(d => val(d, hipT))); out.hipD = mean(Sd.map(d => val(d, hipT)));
    out.band = BAND.front; out.hipT = hipT; out.frames = Object.values(dims).flat().reduce((s, d) => s + d.frames.length, 0);
    // spread between the two views of each kind = how consistent the photos were
    const spread = (arr, f) => { const a = arr.map(f).filter(x => x != null && Number.isFinite(x)); return a.length > 1 ? Math.abs(a[0] - a[1]) / avg(a) : null; };
    out.consistency = Math.max(spread(F, d => d.waist) || 0, spread(Sd, d => d.waist) || 0);
    const okRange = (x, a, b) => x != null && x >= a && x <= b;
    // the neck is only shown, not used: a missing neck no longer stops the scan; without a hip the model works without it
    if (!okRange(out.neckW, 7, 22) || !okRange(out.neckD, 7, 22)) out.issues.push('neck');
    if (!okRange(out.waistW, 18, 70) || !okRange(out.waistD, 12, 60)) out.issues.push('waist');
    if (!okRange(out.hipW, 22, 75) || !okRange(out.hipD, 14, 60)) out.issues.push('hip');
    out.dims = dims;
    return out;
  }

  // Ramanujan's ellipse perimeter from full width and depth.
  const ellipse = (w, d) => { const a = w / 2, b = d / 2, h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); };
  // Tape circumference ≈ ellipse × k: torso cross-sections are boxier than an ellipse (ANSUR II breadth/depth vs. circumference).
  const K = { neck: 1.0, hip: 1.065 };

  // ---------- Model v5 (5 December 2026, docs/validierung/README.md) ----------
  // Why: several scans of the same person on one day came out points apart. On 504 BodyM photo pairs the camera waist
  // of everyday photos differed between two photo sets of one person by 4 % (median) and 13 % (every tenth pair), and for
  // men 1 % of waist is about half a point of body fat. Most of it came from the side photo: turned a little, an arm in
  // front of or behind the belly or a loose shirt make the belly look deeper, hardly ever flatter. Three changes:
  // 1. The belly depth may differ from what the width and the BMI suggest by at most 8 % (ratio fitted on BodyM's good
  //    photos). Good photos stay as they were; everyday pairs: every tenth differed by 13 % before, 10–12 % now.
  // 2. The waist the model gets is no longer one scan's camera waist. track() combines what weight, height and age
  //    suggest (NHANES: off by 4.7 % for men, 5.6 % for women – about as good as one everyday scan) with the scan's
  //    camera waist, each weighted by how reliable it is, and with a tape value of the same day if there is one.
  //    Since fitscan-v27 the app gives it one scan only (with every "scan again" of that session): earlier scans do not
  //    count, because they can be wrong themselves or long out of date (fitscan-v26 combined them all).
  // 3. The body-fat model is fitted to DXA with tape waists (NHANES 2011–16, 9,281 adults aged 18–59; on 2,426 unseen
  //    people of 2017–18 off by 2.5 points for men, 2.8 for women on average). The combined waist is already the best
  //    guess of the true one, so the model no longer needs to distrust it (v3/v4 were fitted on noisy waists instead).
  // Simulated on those 2,426 people with BodyM's camera errors (docs/validierung/v5_sim.js, numbers in the README):
  // the accuracy against DXA stays the same (waist or not, the model's own limit dominates); two separate scans of one
  // person come out much closer together than with v3/v4.
  // b: x = [1, age, ln height, ln weight, ln waist, height / waist, BMI]. sd: the model's spread with the true waist.
  // kw: tape waist ≈ ellipse of the band medians × kw (BodyM, median per sex). ratio: ln(depth / width) = a + b ln BMI.
  // prior: ln waist = a + b ln weight + c ln height + d age, psd: its spread. sport: people doing vigorous sport on 3 or
  // more days a week read this much too high with the same measurements (NHANES physical-activity questionnaire).
  const CAL = {
    m: { b: [-229.52515, -0.084367, 77.666492, -32.080235, 6.0501, -24.946591, 0.6624], sd: 3.17, kw: 1.046, ratio: [-0.853, 0.181], prior: [5.730516, 0.7036, -0.845127, 0.002222], psd: 0.0466, sport: 0.4, rep: 0.5 },
    f: { b: [137.806179, 0.022317, 14.841946, 9.986016, -37.494017, -28.751438, 0.074215], sd: 3.63, kw: 1.01, ratio: [-0.857, 0.19], prior: [5.612787, 0.655172, -0.77436, 0.001376], psd: 0.0561, sport: 0.9, rep: 0.25 } };
  const cal = p => CAL[p.sex === 'f' ? 'f' : 'm'];
  // Spreads as fractions of the waist. cap: how far the depth may leave the expected ratio. tape: a tape value (place and
  // tension). scan: what changes from one scan to the next (BodyM everyday pairs, 4–5 %). bias*: what stays the same for
  // one person and way of scanning (BodyM 3.4 %; more without the feet, where the scale hangs on the hip joints, and in
  // front of a mirror, where one real case was 20 % off). drift: how far the waist can leave what the weight suggests
  // within 30 days; wtDrift: how unsure the waist's reaction to a weight change is; biasDrift: other clothes, another room.
  const TR = { cap: 0.08, tape: 0.015, scan: 0.05, bias: 0.034, biasUpper: 0.03, biasMirror: 0.05, biasOld: 0.05, drift: 0.025, wtDrift: 0.3, biasDrift: 0.01, ref: 2 };
  const model = (c, p, weight, waist) => {
    const h = p.height, x = [1, p.age, Math.log(h), Math.log(weight), Math.log(waist), h / waist, weight / (h / 100) ** 2];
    return x.reduce((s, v, i) => s + v * c.b[i], 0);
  };
  // One scan's camera waist in cm (before anything is combined). over: measured depth / expected depth; sd: what this
  // scan is less sure about than a usual one (photos that disagree; without the feet the head-to-hip scale, ±3 %).
  function camWaist(m, p, weight) {
    const c = cal(p); if (!(m.waistW > 0) || !(m.waistD > 0) || !(weight > 0) || !p.height) return null;
    const ex = m.waistW * Math.exp(c.ratio[0] + c.ratio[1] * Math.log(weight / (p.height / 100) ** 2));
    const d = Math.min(ex * Math.exp(TR.cap), Math.max(ex * Math.exp(-TR.cap), m.waistD));
    return { raw: ellipse(m.waistW, d) * c.kw, over: m.waistD / ex, sd: Math.hypot(Math.min(0.05, (m.consistency || 0) * 0.5), m.upper ? HIP_SD : 0),
      hip: m.hipW && m.hipD ? ellipse(m.hipW, m.hipD) * K.hip : null, neck: m.neckW && m.neckD ? ellipse(m.neckW, m.neckD) * K.neck : null };
  }
  // What weight, height and age suggest for the waist (ln cm).
  const waistPrior = (p, weight) => { const c = cal(p).prior; return c[0] + c[1] * Math.log(weight) + c[2] * Math.log(p.height) + c[3] * p.age; };
  const biasVar = mode => TR.bias ** 2 + (mode === 'old' ? TR.biasOld ** 2 : (mode.endsWith('U') ? TR.biasUpper ** 2 : 0) + (mode.startsWith('mirror') ? TR.biasMirror ** 2 : 0));
  const inv = A => {   // Gauss–Jordan, small matrices
    const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
    for (let i = 0; i < n; i++) {
      let b = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[b][i])) b = r;
      [M[i], M[b]] = [M[b], M[i]]; const d = M[i][i] || 1e-12;
      for (let j = 0; j < 2 * n; j++) M[i][j] /= d;
      for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; }
    }
    return M.map(r => r.slice(n));
  };
  const dayNo = d => Date.parse(d + 'T12:00:00Z') / 864e5;
  // The person's waist over time from everything known (a Kalman filter with a backward pass).
  // obs: oldest first, each { d: 'YYYY-MM-DD', wt: weight that day, ln: ln of the measured waist in cm, mode: 'tape' or how
  // the scan was taken ('userF', 'mirrorU', … 'old'), sd: extra spread of that scan }.
  // State: how far the true waist is from what the weight suggests, plus one constant offset per way of scanning (the
  // camera sees a person about equally wrong every time). A tape value fixes the first and thereby teaches the second.
  // Returns per observation the waist (cm, as known with ALL observations) and its spread, and the last state.
  // Written for any span of days; the app hands it the observations of one scan session only (bsObs).
  function track(p, obs) {
    if (!obs?.length || !p?.height || !p.age) return null;
    const modes = [...new Set(obs.filter(o => o.mode !== 'tape').map(o => o.mode))], n = 1 + modes.length, psd = cal(p).psd;
    const run = k => {
      let x = Array(n).fill(0), P = x.map((_, i) => x.map((_, j) => i !== j ? 0 : i ? biasVar(modes[i - 1]) : psd ** 2)), prev = null; const steps = [];
      for (const o of obs) {
        if (prev) {
          const dt = Math.max(0, dayNo(o.d) - dayNo(prev.d)), dw = Math.log(o.wt / prev.wt);
          P = P.map(r => [...r]); P[0][0] += TR.drift ** 2 * dt / 30 + (TR.wtDrift * dw) ** 2;
          for (let i = 1; i < n; i++) P[i][i] += TR.biasDrift ** 2 * dt / 30;
        }
        const Pp = P, j = o.mode === 'tape' ? 0 : 1 + modes.indexOf(o.mode), mu = waistPrior(p, o.wt);
        const nu = o.ln - mu - x[0] - (j ? x[j] : 0), Ph = P.map(r => r[0] + (j ? r[j] : 0)), s0 = Ph[0] + (j ? Ph[j] : 0);
        let R = j ? (TR.scan ** 2 + (o.sd || 0) ** 2) * k : TR.tape ** 2, out = false;
        // a scan far from everything known so far counts less: its spread is raised until it lies 2 spreads away
        const z = nu / Math.sqrt(s0 + R); if (j && Math.abs(z) > 2) { R = (s0 + R) * (z / 2) ** 2 - s0; out = true; }
        const g = Ph.map(v => v / (s0 + R));
        x = x.map((v, i) => v + g[i] * nu); P = P.map((r, a) => r.map((v, b) => v - g[a] * Ph[b]));
        steps.push({ x, P, Pp, mu, z, out, nu }); prev = o;
      }
      return steps;
    };
    let steps = run(1);
    // the person's own scans scatter more than usual (from the 4th scan on): trust each of them less
    const zs = steps.filter((st, i) => obs[i].mode !== 'tape').slice(2).map(st => Math.abs(st.z)).sort((a, b) => a - b);
    if (zs.length >= 4) { const k = (zs[zs.length >> 1] / 0.6745) ** 2; if (k > 1.5) steps = run(Math.min(4, k)); }
    // backward: what later observations say about earlier days (a tape value today also corrects last week's scans)
    let xs = steps.at(-1).x; const sm = [xs];
    for (let i = steps.length - 2; i >= 0; i--) {
      const st = steps[i], C = (iP => st.P.map(r => r.map((_, b) => r.reduce((s, v, c) => s + v * iP[c][b], 0))))(inv(steps[i + 1].Pp));
      xs = st.x.map((v, a) => v + C[a].reduce((s, c, b) => s + c * (xs[b] - st.x[b]), 0)); sm.unshift(xs);
    }
    const last = steps.at(-1);
    return { steps: steps.map((st, i) => ({ waist: Math.exp(st.mu + sm[i][0]), sd: Math.sqrt(Math.max(0, st.P[0][0])), z: st.z, nu: st.nu, out: st.out })),
      waist: Math.exp(last.mu + last.x[0]), sd: Math.sqrt(Math.max(0, last.P[0][0])), prior: Math.exp(last.mu),
      bias: Object.fromEntries(modes.map((m, i) => [m, { f: Math.exp(last.x[i + 1]), sd: Math.sqrt(Math.max(0, last.P[i + 1][i + 1])) }])) };
  }
  const result = (c, p, bf, se, extra) => ({ bf: clampBf(bf), lo: clampBf(bf - 1.96 * se), hi: clampBf(bf + 1.96 * se), se, v: 5, outsideAge: p.age < 18 || p.age > 59, ...extra });
  // Body fat from a waist in cm (at the top of the hip bone, after breathing out – as in NHANES) with a 95 % range.
  // opt.sdW: how well the waist is known (fraction; default: a tape value), opt.sport: vigorous sport ≥ 3×/week,
  // opt.ref: the person's own offset from a reference measurement (DXA, calipers) in points.
  function fromWaist(p, weight, waist, opt = {}) {
    const c = cal(p);
    if (!(weight > 0) || !p.age || !p.height || !(waist >= 40 && waist <= 200)) return null;
    const bf = model(c, p, weight, waist) - (opt.sport ? c.sport : 0) + (opt.ref || 0);
    if (!Number.isFinite(bf)) return null;
    // how much the estimate moves with the waist (points per 100 % of waist)
    const slope = (model(c, p, weight, waist * 1.02) - model(c, p, weight, waist / 1.02)) / (2 * Math.log(1.02));
    // with a reference measurement the person's own constant deviation from the model is gone; what stays is the
    // reference's own error and what changed since (assumed: 2 points)
    return result(c, p, bf, Math.hypot(opt.ref != null ? TR.ref : c.sd, slope * (opt.sdW ?? TR.tape)), { circ: { waist }, weight, sport: !!opt.sport, slope });
  }
  // How far two results in a row are typically apart for the same person (body-fat points).
  const scanSd = sex => CAL[sex === 'f' ? 'f' : 'm'].rep, sportOffset = sex => CAL[sex === 'f' ? 'f' : 'm'].sport;
  return { load, revive, detect, check, facing, armsFree, feetHidden, motion, rectify, measure, camWaist, track, fromWaist, waistPrior, scanSd, sportOffset, ellipse, geometry, get ready() { return !!lmk; } };
})();

// ---------- Guided capture ----------
const BS_STEPS = [
  { k: 'front', view: 'front', title: 'Von vorne', say: 'Stell dich frontal zur Kamera, ganz ins Bild. Arme seitlich leicht abspreizen, eine Handbreit Luft zwischen Arm und Taille. Normal ausatmen, Bauch nicht einziehen.', hint: 'Frontal · eine Handbreit Luft zwischen Arm und Taille' },
  { k: 'side', view: 'side', title: 'Von der Seite', say: 'Super. Jetzt eine Vierteldrehung zur Seite. Arme gerade nach unten hängen lassen, nah am Körper.', hint: 'Seitlich · Arme gerade nach unten' },
  { k: 'back', view: 'front', title: 'Von hinten', say: 'Noch eine Vierteldrehung, Rücken zur Kamera. Arme wieder leicht abspreizen, eine Handbreit Luft zur Taille.', hint: 'Rücken zur Kamera · Handbreit Luft zur Taille' },
  { k: 'side2', view: 'side', title: 'Andere Seite', say: 'Und die letzte Vierteldrehung, jetzt zeigt die andere Seite zur Kamera. Arme gerade nach unten.', hint: 'Andere Seite zur Kamera · Arme gerade nach unten' },
];
// In front of a mirror there is no back photo (the camera would face away from the mirror): front and both sides.
const BS_STEPS_MIRROR = [
  { k: 'front', view: 'front', title: 'Von vorne', say: 'Stell dich frontal zum Spiegel und halte das Handy senkrecht neben dem Kopf. Den freien Arm leicht abspreizen, eine Handbreit Luft zur Taille. Normal ausatmen, Bauch nicht einziehen.', hint: 'Frontal · freier Arm eine Handbreit von der Taille' },
  { k: 'side', view: 'side', title: 'Von der Seite', say: 'Super. Jetzt eine Vierteldrehung, sodass deine Seite zum Spiegel zeigt. Handy auf Brusthöhe halten, den freien Arm gerade nach unten hängen lassen.', hint: 'Seite zum Spiegel · Handy auf Brusthöhe' },
  { k: 'side2', view: 'side', title: 'Andere Seite', say: 'Jetzt dreh dich einmal ganz um, bis deine andere Seite zum Spiegel zeigt. Handy wieder auf Brusthöhe.', hint: 'Ganz umdrehen · andere Seite zum Spiegel' },
];
// For the AI analysis (bodyai.js): front, side and back – what a person would look at to judge body fat.
const BS_STEPS_AI = [
  { k: 'front', view: 'front', title: 'Von vorne', say: 'Stell dich frontal zur Kamera, von den Schultern bis zur Hüfte im Bild. Arme locker hängen lassen. Ganz entspannt stehen – nicht anspannen, Bauch nicht einziehen.', hint: 'Frontal · Schultern bis Hüfte im Bild · entspannt stehen' },
  { k: 'side', view: 'side', title: 'Von der Seite', say: 'Super. Jetzt eine Vierteldrehung zur Seite. Arme locker nach unten hängen lassen.', hint: 'Seitlich · Arme locker nach unten' },
  { k: 'back', view: 'front', title: 'Von hinten', say: 'Und noch eine Vierteldrehung, Rücken zur Kamera. Arme wieder locker hängen lassen.', hint: 'Rücken zur Kamera · Arme locker' },
];
const bsSteps = s => s.ai ? BS_STEPS_AI : s.cam === 'mirror' ? BS_STEPS_MIRROR : BS_STEPS;
const BS_MSG = {
  none: 'Ich sehe dich noch nicht – stell dich ganz ins Bild.', feet: 'Deine Füße fehlen – geh einen Schritt zurück.', head: 'Dein Kopf ist angeschnitten – geh etwas zurück.',
  hips: 'Deine Hüfte fehlt – geh einen Schritt zurück.', shoulders: 'Deine Schultern sind angeschnitten – geh etwas zurück oder stell das Handy höher.', armsMirror: 'Halte das Handy neben dem Kopf und die freie Hand etwas vom Körper weg.',
  tooClose: 'Geh einen Schritt zurück.', tooFar: 'Komm einen Schritt näher.', center: 'Stell dich in die Mitte des Bildes.',
  turnFront: 'Dreh dich mit der Brust zur Kamera.', turnBack: 'Dreh dich mit dem Rücken zur Kamera.', turnSide: 'Dreh dich seitlich zur Kamera.',
  armsOut: 'Arme etwas weiter vom Körper weg – wie ein A.', armsDown: 'Lass die Arme locker hängen.',
  armsGap: 'Arme nicht an den Körper drücken – eine Handbreit Luft zwischen Arm und Taille.', armsSide: 'Arme gerade nach unten hängen lassen, nah am Körper – nicht nach vorne oder hinten.',
  turnFrontMirror: 'Dreh dich mit der Brust zum Spiegel.', turnSideMirror: 'Dreh dich mit der Seite zum Spiegel.',
  feetHidden: 'Deine Füße sind verdeckt – stell dich so, dass sie ganz zu sehen sind.', tilt: 'Halte das Handy senkrecht – nicht nach unten oder oben kippen.',
  turnOther: 'Dreh dich ganz um, bis deine andere Seite zur Kamera zeigt.', turnOtherMirror: 'Dreh dich ganz um, bis deine andere Seite zum Spiegel zeigt.', hold: 'Gut so – kurz stillhalten.', ok: 'Perfekt – stillhalten!',
};
const BS_FIG = {
  front: '<circle cx="20" cy="9" r="6"/><path d="M13 17h14c2 0 3 1 4 3l7 20-3 1-7-15-1 18-1 30h-4l-2-25-2 25h-4l-1-30-1-18-7 15-3-1 7-20c1-2 2-3 4-3z"/>',
  side: '<circle cx="21" cy="9" r="6"/><path d="M17 17h8c2 0 3 2 3 4l-1 22-2 1-1 30h-4l-1-24-1 24h-4l-1-30-1-1 1-22c0-2 2-4 4-4z"/>',
};
let bsSession = null;

// The day a scan is saved for: the day it was started from (diary or + menu), today by default.
let bsDay = null;
const bsD = () => bsDay && bsDay < today() ? bsDay : today();
// Body fat by photo: the AI analysis (bodyai.js). The camera's own measurement below (bfCameraMeasure, bsFinish,
// bsResult) is no longer offered; it stays for the values saved with it (bsRetrack).
function bfCamera(d = today()) { return bfAi(d); }
function bfCameraMeasure(d = today(), more = false) {
  bsDay = d; if (!more) bsPend = null;
  const p = S.profile;
  if (!p?.height || !p?.age) { toast(t('Bitte zuerst dein Profil mit Größe und Geburtsdatum einrichten')); return S.profile ? profileSheet() : onboarding(1); }
  if (!currentWeight()) { toast(t('Bitte zuerst dein Gewicht eintragen')); return weightSheet(); }
  const fig = (k, n, cls = '') => `<div class="bs-fig ${cls}"><svg viewBox="0 0 40 80" aria-hidden="true">${BS_FIG[k]}</svg><span>${n}</span></div>`;
  let cam = ['user', 'mirror', 'environment'].includes(S.settings.bsCam) ? S.settings.bsCam : 'user', frame = S.settings.bsFrame === 'upper' ? 'upper' : 'full';
  const figs = () => cam === 'mirror' ? fig('front', t('Vorne')) + fig('side', t('Seite')) + fig('side', t('Seite'), 'flip')
    : fig('front', t('Vorne')) + fig('side', t('Seite')) + fig('front', t('Hinten'), 'back') + fig('side', t('Seite'), 'flip');
  openSheet(`${sheetHead(t('Körperfett per Kamera'), t('Ein paar Fotos, etwa eine Minute. Die Messung läuft nur auf deinem Gerät, kein Foto wird gespeichert. Danach kannst du sie mit dem KI-Blick genauer machen – erst nach deinem Okay geht eine anonymisierte Version an die KI.'))}
    <p class="sec-l">${t('Wie nimmst du auf?')}</p>
    ${seg('bsCam', [['user', t('Hinstellen')], ['mirror', t('Spiegel')], ['environment', t('Mit Hilfe')]], cam)}
    <p class="sec-l">${t('Was ist im Bild?')}</p>
    ${seg('bsFrame', [['full', t('Ganzer Körper')], ['upper', t('Oberkörper')]], frame)}
    <p class="hint" id="bsSame"></p>
    <div class="bs-figs" id="bsFigs">${figs()}</div>
    <div class="card list bs-tips" id="bsTips">${bsTips(cam, frame === 'upper')}</div>
    <div class="card list">${switchRow('bsSport', t('Ich trainiere intensiv, 3× pro Woche oder öfter'), !!S.settings.bsSport, t('Kraft- oder Ausdauersport, bei dem du ins Schwitzen kommst. Bei gleichen Maßen haben solche Menschen im Schnitt etwas weniger Fett.'))}</div>
    <button class="btn block big" id="bsGo">${I('camera')}${t('Kamera starten')}</button>`, sh => {
    // every way of scanning sees a person a little differently: staying with one keeps results comparable
    const lastMode = Object.keys(S.measures).sort().map(k => S.measures[k].bfcam?.mode).filter(Boolean).at(-1);
    const same = () => { const el = $('#bsSame', sh), diff = lastMode && lastMode !== bsMode(cam, frame === 'upper'); el.hidden = !diff; el.textContent = diff ? t('Zuletzt hast du so aufgenommen: {m}. Bleib am besten dabei – jede Aufnahmeart sieht dich etwas anders, so bleiben deine Ergebnisse vergleichbar.', { m: bsModeName(lastMode) }) : ''; };
    const redraw = () => { $('#bsFigs', sh).innerHTML = figs(); $('#bsTips', sh).innerHTML = bsTips(cam, frame === 'upper'); same(); };
    same();
    bindSeg(sh, 'bsCam', v => { cam = v; S.settings.bsCam = v; save(); redraw(); });
    bindSeg(sh, 'bsFrame', v => { frame = v; S.settings.bsFrame = v; save(); redraw(); });
    $('#bsSport', sh).onchange = e => { S.settings.bsSport = e.target.checked; save(); };
    $('#bsGo', sh).onclick = () => { closeSheet(); bsStart(cam, frame === 'upper'); };
  });
}
// What to do before starting – depends on how the photos are taken and how much of the body is needed.
function bsTips(cam, upper) {
  const frameTip = upper ? 'Vom Kopf bis zur Mitte der Oberschenkel im Bild.' : 'Der ganze Körper muss ins Bild – vom Kopf bis zu den Füßen.';
  const rows = [['👕', 'Enge Kleidung oder Unterwäsche', 'Lockere Shirts verfälschen die Taille. Lange Haare zusammenbinden.']];
  if (cam === 'mirror') rows.push(['🪞', 'Rückkamera zum Spiegel', 'Halte das Handy neben dem Kopf, nicht vor Hals oder Bauch – die müssen frei bleiben.'],
    ['🚶', upper ? 'Etwa eine Armlänge vor den Spiegel' : 'Etwa 1,5 m vor einen großen Spiegel', frameTip],
    ['📐', 'Handy möglichst senkrecht', 'Leichtes Kippen rechnet FitScan mit dem Bewegungssensor heraus. Bei mehr als 15° sagt es dir, dass du gerader halten sollst.']);
  else if (cam === 'environment') rows.push(['🤳', 'Die andere Person hält das Handy', upper ? 'Aufrecht auf Brusthöhe, etwa 1–1,5 m entfernt.' : 'Aufrecht auf Hüfthöhe, etwa 2–3 m entfernt.']);
  else rows.push(['📱', 'Handy aufrecht hinstellen', upper ? 'Etwa auf Brusthöhe, z. B. auf ein Regal gelehnt.' : 'Etwa auf Hüfthöhe, z. B. an eine Wand oder Flasche gelehnt.'],
    ['🚶', upper ? '1–2 Schritte zurück' : '2–3 Schritte zurück', frameTip]);
  if (!upper) rows.push(['🦶', 'Füße frei', 'Nichts darf die Füße verdecken – kein Spiegelrahmen, keine Möbel. Fehlen die Füße, wirkt alles breiter.']);
  rows.push(['🙆', 'Arme richtig halten', 'Von vorne: eine Handbreit Luft zwischen Arm und Taille – angelegte Arme lassen die Taille breiter wirken. Von der Seite: Arme gerade nach unten.'],
    ['😮‍💨', 'Locker stehen, normal ausatmen', 'Bauch nicht einziehen und nicht rausdrücken. Für den Verlauf: immer zur selben Tageszeit, am besten morgens vor dem Essen.'],
    ['🔊', 'Ton an', 'FitScan sagt dir an, was zu tun ist, und löst automatisch aus.']);
  return rows.map(([e, a, b]) => `<div class="row-item"><span class="bs-emo">${e}</span><span class="grow"><span class="nm">${t(a)}</span><span class="sub">${t(b)}</span></span></div>`).join('');
}
const BS_HELLO = {
  user: 'Okay. Stell das Handy aufrecht hin und geh zwei, drei Schritte zurück.', userUpper: 'Okay. Stell das Handy aufrecht hin, etwa auf Brusthöhe, und geh ein, zwei Schritte zurück.',
  ai: 'Okay. Stell das Handy aufrecht hin, etwa auf Brusthöhe. Dein Kopf muss nicht ins Bild – Schultern bis Hüfte reichen. Steh ganz entspannt, so wie im Alltag.',
  mirror: 'Okay. Stell dich vor den Spiegel und richte die Rückkamera auf den Spiegel.', environment: 'Okay. Die andere Person hält das Handy aufrecht und geht ein paar Schritte zurück.',
};
// The camera's whole field of view, as sharp as possible. Asking for a picture shape the camera doesn't have (e.g. 9:16
// on a 4:3 camera) makes the browser cut it out of the middle – on the iPhone that looked like a strong zoom. So: no
// size up front, the widest zoom, and more pixels only in the camera's own shape (undone if the shape changes).
async function bsWiden(stream) {
  const tr = stream.getVideoTracks()[0]; if (!tr) return;
  try { const c = tr.getCapabilities?.(), st = tr.getSettings(); if (c?.zoom && st.zoom > c.zoom.min) await tr.applyConstraints({ advanced: [{ zoom: c.zoom.min }] }); } catch {}
  try {
    const st = tr.getSettings(), w = st.width, h = st.height; if (!w || !h) return;
    const k = 1280 / Math.max(w, h); if (k < 1.2) return;
    await tr.applyConstraints({ width: { ideal: Math.round(w * k) }, height: { ideal: Math.round(h * k) } });
    const n = tr.getSettings();
    if (!n.width || !n.height || Math.abs(n.width / n.height - w / h) > 0.02) await tr.applyConstraints({ width: { ideal: w }, height: { ideal: h } });
  } catch {}
}

function bsStart(cam, upper = false, ai = false) {
  // iOS only allows sound and speech that start inside a tap: both are unlocked right here
  let audio = null; try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  const facing = cam === 'user' ? 'user' : 'environment';
  const s = bsSession = { cam, facing, upper, ai, mirror: cam === 'mirror', step: 0, views: {}, stream: null, raf: 0, last: null, still: 0, countdown: null, lastCode: '', codeSince: 0, lastSpoken: 0, spoken: '',
    audio, voice: S.settings.bsVoice !== false, closed: false, t0: 0, lastRun: 0, frame: document.createElement('canvas') };
  s.steps = bsSteps(s); if (!ai) bsTiltStart(s); s.ghost = ai ? null : S.settings.bsGhost?.[bsMode(cam, upper)] || null;
  // the front camera is shown mirrored like a mirror; in front of a real mirror the picture already is one
  const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'bscan', className: 'bscan' + (facing === 'user' ? ' mirror' : '') }));
  el.innerHTML = `<video id="bsVideo" playsinline muted autoplay></video><canvas id="bsCanvas"></canvas>
    <div class="bs-top"><button class="glass-btn" id="bsClose" aria-label="${t('Schließen')}">${I('x')}</button>
      <div class="bs-dots">${s.steps.map(() => '<i></i>').join('')}</div>
      <button class="glass-btn${s.voice ? ' on' : ''}" id="bsVoice" aria-label="${t('Sprachansage')}">${I('volume')}</button></div>
    <div class="bs-count" id="bsCount"></div>
    <div class="bs-card"><span class="bs-step" id="bsStep">${t('Einen Moment')}</span><b id="bsTitle">${t('Kamera wird gestartet …')}</b><span class="bs-msg" id="bsMsg">${BS.ready ? '' : t('Beim ersten Mal lädt FitScan die Körpererkennung (einmalig etwa 25 MB).')}</span></div>`;
  $('#bsClose', el).onclick = () => bsStop();
  $('#bsVoice', el).onclick = e => { s.voice = !s.voice; S.settings.bsVoice = s.voice; save(); e.currentTarget.classList.toggle('on', s.voice); if (!s.voice) try { speechSynthesis.cancel(); } catch {} };
  bsSay(s, t(BS_HELLO[ai && cam === 'user' ? 'ai' : cam === 'user' && upper ? 'userUpper' : cam]), true);
  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NotFoundError' });
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false }).then(async st => { await bsWiden(st); return st; }),
        BS.load().catch(e => { throw Object.assign(e, { model: true }); }),
      ]);
      if (s.closed) return stream.getTracks().forEach(x => x.stop());
      s.stream = stream; const v = $('#bsVideo', el); v.srcObject = stream; await v.play().catch(() => {});
      // a zoom below 1 means a wider lens than the main camera: the focal length for the tilt correction shrinks with it
      try { const z = stream.getVideoTracks()[0]?.getSettings().zoom; if (z > 0.3 && z < 0.95) s.fk = z * 0.75; } catch {}
      try { s.wake = await navigator.wakeLock?.request('screen'); } catch {}
      bsNextStep(s, 0);
      const loop = () => { if (s.closed) return; s.raf = requestAnimationFrame(loop); bsTick(s); };
      loop();
    } catch (e) {
      if (s.closed) return;
      $('#bsStep', el).textContent = ''; $('#bsTitle', el).textContent = t('Das hat nicht geklappt');
      $('#bsMsg', el).textContent = e.model ? t('Die Körpererkennung konnte nicht geladen werden. Beim ersten Mal braucht FitScan Internet (einmalig etwa 25 MB).')
        : e.name === 'NotAllowedError' ? t('Kein Kamerazugriff. Erlaube die Kamera in den iPhone-Einstellungen für FitScan bzw. Safari und versuche es nochmal.')
        : t('Keine Kamera gefunden.');
    }
  })();
}
// Phone tilt (DeviceOrientation; iOS asks once, inside the start tap). A tilted camera sees the body at a slant: without
// correction 10° changed the waist by about 2–6 % (upper body in front of a mirror, docs/validierung/tilt_rect_sim.py).
// Every photo keeps the sensor's 'up' and BS.rectify() turns it upright before measuring, so moderate tilts are fine;
// beyond 15° (mirror) or 20° (standing phone) the live check still asks to hold it straighter, because the focal length
// is only assumed and its error grows with the tilt.
function bsTiltStart(s) {
  const on = e => { if (e.beta != null) s.tilt = { beta: e.beta, gamma: e.gamma || 0, t: performance.now() }; };
  const listen = () => { addEventListener('deviceorientation', on); s.untilt = () => removeEventListener('deviceorientation', on); };
  try {
    const ask = window.DeviceOrientationEvent?.requestPermission;
    if (ask) ask.call(DeviceOrientationEvent).then(r => { if (r === 'granted' && !s.closed) listen(); }).catch(() => {}); else listen();
  } catch {}
}
// 'Up' in the camera's axes (x right, y down, z forward in the picture) from the device orientation (W3C: up in device
// axes = (−sin γ cos β, sin β, cos γ cos β)); the back camera looks along −z of the device, the front camera along +z
// with x turned round. null without a fresh reading or with a landscape picture.
function bsUp(s, v) {
  const o = s.tilt; if (!o || performance.now() - o.t > 1500 || (v && v.videoWidth > v.videoHeight)) return null;
  const b = o.beta * Math.PI / 180, g = o.gamma * Math.PI / 180, d = [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
  return s.facing === 'user' ? [-d[0], -d[1], d[2]] : [d[0], -d[1], -d[2]];
}
// pitch: + = camera looks down; roll: + = picture turned clockwise
const bsAngles = u => u && { pitch: -Math.asin(Math.max(-1, Math.min(1, u[2] / Math.hypot(...u)))) * 180 / Math.PI, roll: Math.atan2(u[0], -u[1]) * 180 / Math.PI };
function bsTilted(s) {
  const a = bsAngles(bsUp(s)); if (!a || Math.abs(a.roll) > 45) return false;   // no sensor, or held sideways
  const lim = s.mirror ? 15 : 20;
  return Math.abs(a.pitch) > lim || Math.abs(a.roll) > lim;
}
function bsStop(keepVoice = false) {
  const s = bsSession; if (!s) return; s.closed = true; bsSession = null; s.untilt?.();
  cancelAnimationFrame(s.raf); if (s.countdown) clearInterval(s.countdown);
  s.stream?.getTracks().forEach(x => x.stop()); s.wake?.release?.().catch(() => {});
  if (!keepVoice) try { speechSynthesis.cancel(); } catch {} s.audio?.close?.().catch(() => {});
  $('#bscan')?.remove();
}
function bsSay(s, text, force = false) {
  if (!s.voice || !window.speechSynthesis) return;
  const now = performance.now();
  if (!force && (now - s.lastSpoken < 3500 || text === s.spoken && now - s.lastSpoken < 9000)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = LANG === 'en' ? 'en-US' : 'de-DE'; speechSynthesis.speak(u); s.spoken = text; s.lastSpoken = now; } catch {}
}
function bsBeep(s, f = 880, d = 0.12) {
  const a = s.audio; if (!a) return;
  try { a.resume?.(); const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.2, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + d + 0.02); } catch {}
}
function bsNextStep(s, i) {
  // the other side right after a side photo: the person must turn through front or back first (shoulders wide in the
  // picture), otherwise the same side would simply be taken again
  const prev = s.steps[i - 1], st = s.steps[i];
  Object.assign(s, { step: i, still: 0, last: null, lastCode: '', t0: performance.now(), needTurn: prev?.view === 'side' && st.view === 'side', sameSince: 0 });
  const el = $('#bscan'); if (!el) return;
  $$('.bs-dots i', el).forEach((d, j) => { d.classList.toggle('done', j < i); d.classList.toggle('on', j === i); });
  $('#bsStep', el).textContent = t('Foto {n} von {m}', { n: i + 1, m: s.steps.length }) + (s.ghost?.[st.k] ? ' · ' + t('heller Umriss = letztes Mal') : ''); $('#bsTitle', el).textContent = t(st.title); $('#bsMsg', el).textContent = t(st.hint);
  bsSay(s, t(st.say), true);
}
// The video frame, scaled to at most 960 px height: keeps detection fast and the mask small. Width and height are cut
// to multiples of 4 (at most 3 px off the edge): MediaPipe aborts on masks of odd width, e.g. 477 px.
function bsGrab(s, v) {
  const sc = Math.min(1, 960 / v.videoHeight), c = s.frame, w = Math.floor(v.videoWidth * sc / 4) * 4, h = Math.floor(v.videoHeight * sc / 4) * 4;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, w / sc, h / sc, 0, 0, w, h);
  return c;
}
// About four times a second: check the pose → wait until still → countdown → capture.
function bsTick(s) {
  const v = $('#bsVideo'), now = performance.now();
  if (!v || v.readyState < 2 || !v.videoWidth || s.captured || s.busy || s.reviving || now - s.lastRun < 220) return;
  s.lastRun = now;
  try {
    const st = s.steps[s.step], aspect = v.videoWidth / v.videoHeight, f = BS.detect(bsGrab(s, v), true);
    let chk = BS.check(f, st.view, aspect, s);
    // front/back: the outline shows whether an arm touches the waist (the landmarks alone can't tell)
    if (chk.ok && !s.ai && st.view === 'front' && !BS.armsFree(f, s.upper)) chk = { ok: false, code: 'armsGap' };
    if (chk.ok && !s.upper && BS.feetHidden(f)) chk = { ok: false, code: 'feetHidden' };
    if (chk.ok && !s.ai && bsTilted(s)) chk = { ok: false, code: 'tilt' };
    // no motion sensor (iOS: not allowed) – the tilt can then neither be checked nor corrected: say so once
    if (!s.ai && !s.tilt && !s.noSensor && s.t0 && now - s.t0 > 3000 && /iPhone|iPad|Android/i.test(navigator.userAgent)) { s.noSensor = true; toast(t('Ohne Bewegungssensor kann FitScan die Neigung nicht ausgleichen – halte das Handy möglichst senkrecht.')); }
    if (st.view === 'side' && f) {
      const p = f.lm, torso = Math.max(0.01, (p[23].y + p[24].y - p[11].y - p[12].y) / 2), wide = Math.abs(p[11].x - p[12].x) * aspect / torso;
      if (s.needTurn && wide > 0.45) s.needTurn = false;   // seen from the front or back while turning
      const dir = BS.facing(f, aspect, s.upper);
      // still looking the same way as on the first side photo: block, but not forever (the guess can be wrong)
      if (s.sideDir && dir === s.sideDir) s.sameSince ||= now; else s.sameSince = 0;
      if (chk.ok && (s.needTurn || s.sameSince && now - s.sameSince < 8000)) chk = { ok: false, code: s.mirror ? 'turnOtherMirror' : 'turnOther' };
    }
    bsDraw(f, chk.ok, s.upper);
    const mv = BS.motion(f, s.last, s.upper); s.last = f;
    // a phone held in the hand never keeps quite as still as one standing on a shelf
    s.still = chk.ok && mv < (s.facing === 'environment' ? 0.012 : 0.008) ? s.still + 1 : 0;
    if (chk.code !== s.lastCode) { s.lastCode = chk.code; s.codeSince = now; }
    const code = chk.ok ? (s.still >= 2 ? 'ok' : 'hold') : chk.code === 'turnFront' && st.k === 'back' ? 'turnBack' : s.mirror && ['turnFront', 'turnSide'].includes(chk.code) ? chk.code + 'Mirror' : chk.code, msg = t(BS_MSG[code] || '');
    if (!s.countdown) $('#bsMsg').textContent = msg;
    $('#bscan').classList.toggle('good', chk.ok);
    // speak a correction only once it has been the problem for a moment (not while the person is still turning)
    if (!chk.ok && now - s.codeSince > 1500 && now - s.t0 > 4000) bsSay(s, msg);
    if (!chk.ok && s.countdown) bsAbort(s);
    if (chk.ok && s.still >= 3 && !s.countdown) bsCountdown(s);
  } catch (e) { console.warn(e); s.reviving = true; BS.revive().catch(() => {}).finally(() => { s.reviving = false; }); }
}
function bsAbort(s) { clearInterval(s.countdown); s.countdown = null; const c = $('#bsCount'); c.textContent = ''; c.classList.remove('show'); }
function bsCountdown(s) {
  let n = 3; const c = $('#bsCount');
  const show = () => { c.textContent = n; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); bsBeep(s, 660); };
  bsSay(s, t('Stillhalten'), true); show();
  s.countdown = setInterval(() => {
    if (--n > 0) return show();
    bsAbort(s); bsCapture(s);
  }, 800);
}
// After the countdown: a short burst of frames of the same pose (about a second). Each frame is measured on its own and
// the median taken, which evens out breathing and a ragged outline. Frames where the pose slipped are dropped.
const BS_BURST = 4;
async function bsCapture(s) {
  const v = $('#bsVideo'), st = s.steps[s.step]; if (!v || s.closed) return;
  s.busy = true; const frames = [];
  for (let i = 0; i < (s.ai ? 2 : BS_BURST) && !s.closed; i++) {
    if (i) await new Promise(r => setTimeout(r, 150));
    let f; try { f = BS.detect(bsGrab(s, v), true); } catch (e) { console.warn(e); s.busy = false; s.still = 0; s.reviving = true; BS.revive().catch(() => {}).finally(() => { s.reviving = false; }); return; }
    const chk = BS.check(f, st.view, v.videoWidth / v.videoHeight, s), g = f?.mask ? BS.geometry(f, s.upper) : null;
    if (f) { f.up = bsUp(s, v); if (s.fk) f.fk = s.fk; }
    // the first good frame of each view keeps its picture (in memory only) for the optional AI view
    if (chk.ok && g && (s.ai || !g.cut && g.top >= 0) && (s.ai || st.view !== 'front' || BS.armsFree(f, s.upper)) && (s.upper || !BS.feetHidden(f)) && (s.ai || !bsTilted(s))) { if (!frames.length) f.img = bsCopy(s.frame); frames.push(f); }
  }
  s.busy = false;
  if (s.closed) return;
  if (!frames.length) { s.still = 0; return; }
  s.views[st.k] = frames;
  if (st.view === 'side' && !s.sideDir) { const d = frames.reduce((a, f) => a + BS.facing(f, v.videoWidth / v.videoHeight, s.upper), 0); s.sideDir = Math.sign(d); }
  bsBeep(s, 1320, 0.18); const el = $('#bscan'); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 300);
  if (s.step < s.steps.length - 1) return bsNextStep(s, s.step + 1);
  s.captured = true; $('#bsTitle').textContent = t('Wird ausgewertet …'); $('#bsMsg').textContent = ''; $('#bsStep').textContent = '';
  setTimeout(() => s.ai ? baDone(s) : bsFinish(s), 60);
}
const bsCopy = src => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); return c; };
// Skeleton overlay: white while searching, green when the pose fits.
function bsDraw(f, ok, upper = false) {
  const c = $('#bsCanvas'), v = $('#bsVideo'); if (!c || !v) return;
  const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); if (!v.videoWidth) return;
  // the video is shown whole (object-fit: contain) – map the points the same way
  const sc = Math.min(c.width / v.videoWidth, c.height / v.videoHeight), ox = (c.width - v.videoWidth * sc) / 2, oy = (c.height - v.videoHeight * sc) / 2;
  // where and how the person stood at the last scan of this kind: standing the same way again keeps scans comparable
  const s = bsSession, gh = s && !s.captured ? s.ghost?.[s.steps[s.step]?.k] : null;
  if (gh?.rows?.length) {
    gh.cv ||= bsGhostCanvas(gh);
    x.save(); x.globalAlpha = 0.24; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(gh.cv, ox, oy + gh.y0 * v.videoHeight * sc, v.videoWidth * sc, (gh.y1 - gh.y0) * v.videoHeight * sc); x.restore();
  }
  if (!f) return;
  const P = i => [ox + f.lm[i].x * v.videoWidth * sc, oy + f.lm[i].y * v.videoHeight * sc];
  x.lineWidth = 4 * dpr; x.lineCap = 'round'; x.strokeStyle = x.fillStyle = ok ? 'rgba(52,211,153,.95)' : 'rgba(255,255,255,.75)';
  // without the legs in the picture the model only guesses them: don't draw them
  const bones = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], ...(upper ? [] : [[23, 25], [25, 27], [24, 26], [26, 28]])];
  for (const [a, b] of bones) { x.beginPath(); x.moveTo(...P(a)); x.lineTo(...P(b)); x.stroke(); }
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, ...(upper ? [] : [25, 26, 27, 28])]) { x.beginPath(); x.arc(...P(i), 5 * dpr, 0, 7); x.fill(); }
}

// ---------- From a scan to a result ----------
// How a scan was taken: who holds the camera and whether the feet are in the picture. Each way sees a person a little
// differently (BS.track keeps one offset per way; how unsure it is differs).
const bsMode = (cam, upper) => (cam === 'mirror' || cam === 'environment' ? cam : 'user') + (upper ? 'U' : 'F');
const BS_MODE_NAME = { user: 'Hinstellen', mirror: 'Spiegel', environment: 'Mit Hilfe' };
const bsModeName = m => t(BS_MODE_NAME[m.slice(0, -1)] || 'Kamera') + ' · ' + t(m.endsWith('U') ? 'Oberkörper' : 'Ganzer Körper');
// The person's own offset from a reference measurement (DXA, calipers), in points, or null.
const bsRefOff = () => { const r = S.settings.bsRef; return Number.isFinite(r?.off) ? r.off : null; };
const bsWeightAt = d => trendAt(weightSeries(), d) || currentWeight();
// Scans taken but not saved yet: "Nochmal aufnehmen" adds to them, so the result uses all of them.
let bsPend = null;
// What one scan is computed from, for BS.track: its photos' camera waists (pend: the scans not saved yet; otherwise
// what was saved for the day – bfcam.obs: [camera waist, way of scanning, extra spread], or model v4's one camera
// waist bfcam.raw) and a tape value typed in for the same day. Nothing from other days: every scan stands on its own,
// so an old or wrong scan never pulls a new one, and a new one never changes an old one.
function bsObs(d, pend = null) {
  const m = S.measures[d] || {}, c = m.bfm === 'cam' ? m.bfcam : null, wt = (!pend && c?.wt) || bsWeightAt(d); if (!wt) return [];
  const scans = pend ? pend.map(x => [x.raw, x.mode, x.sd]) : c ? c.obs || (c.raw ? [[c.raw, 'old', 0]] : []) : [];
  const tape = m.waist >= 40 && m.waist <= 200 ? [{ d, wt, ln: Math.log(m.waist), mode: 'tape' }] : [];
  return [...tape, ...scans.map(o => ({ d, wt, ln: Math.log(o[0]), mode: o[1], sd: o[2] || 0, cam: true }))];
}
// The result of one day's scan from its own observations. e: the camera model alone; f: what counts – combined with
// the AI view of the same scan if there is one (pending: ai given; saved: the day's bfai), see BA.combine. Not after a
// reference measurement: then the camera alone is closer (bodyai.js, point 4).
function bsDayEval(d, pend = null, ai) {
  const p = S.profile, obs = bsObs(d, pend); if (!obs.some(o => o.cam)) return null;
  const tr = BS.track(p, obs); if (!tr) return null;
  const st = tr.steps[obs.findLastIndex(o => o.cam)], wt = obs[0].wt, sport = pend ? !!S.settings.bsSport : !!S.measures[d]?.bfcam?.sport;
  const e = BS.fromWaist(p, wt, st.waist, { sport, sdW: st.sd, ref: bsRefOff() });
  const B = ai === undefined ? (S.measures[d]?.bfm === 'cam' ? S.measures[d].bfai : null) : ai;
  return { e, f: e && B && bsRefOff() == null ? BA.combine(e, B) : e, st, tr, obs, wt };
}
// Recomputes saved camera days, each from its own scans: one day (a tape value typed in for it) or all of them (the
// reference match changed, or once after the update to fitscan-v27).
function bsRetrack(only = null) {
  const p = S.profile; if (!p?.height || !p.age) return;
  for (const d of only ? [only] : Object.keys(S.measures)) {
    const m = S.measures[d]; if (m?.bfm !== 'cam' || !m.bfcam) continue;
    const r = bsDayEval(d); if (!r?.f) continue;
    Object.assign(m, { bf: r1(r.f.bf), bfci: [r1(r.f.lo), r1(r.f.hi)], bfv: r.e.v, bfcam: { ...m.bfcam, waist: r1(r.st.waist), wt: m.bfcam.wt || r1(r.wt) } });
    if (m.bfai) m.bfai.w = r.f.ai ? Math.round(r.f.ai.w * 100) / 100 : 0;   // 0: kept, but not counted (reference)
  }
}
// The result as it would be with the scans not saved yet.
const bsEval = () => bsDayEval(bsPend.d, bsPend.scans, bsPend.ai || null);
function bsFinish(s) {
  const p = S.profile, d = bsD(), m = BS.measure(s.views, p, s.upper), cw = m.error || m.issues.includes('waist') ? null : BS.camWaist(m, p, bsWeightAt(d));
  const front = m.dims?.front?.[0], sil = cw && front ? bsSilhouette(front.frames[0].f, front, m) : null;
  bsSay(s, cw ? t('Fertig! Hier ist dein Ergebnis.') : t('Das hat leider nicht geklappt.'), true);
  if (cw) bsGhostSave(s);
  bsStop();
  if (!cw) return bsFailed(s.upper);
  if (bsPend?.d !== d) bsPend = { d, scans: [] };
  // for the optional AI view: one picture per view with its landmarks and person mask – only of the latest scan
  const views = {};
  for (const [k, fr] of Object.entries(s.views)) { const f = fr.find(x => x.img); if (f) views[k] = { img: f.img, lm: f.lm, mask: f.mask, w: f.w, h: f.h }; }
  bsPend.scans.forEach(x => { x.views = null; x.pics = null; });
  bsPend.scans.push({ raw: cw.raw, mode: bsMode(s.cam, s.upper), sd: cw.sd, over: cw.over, hip: cw.hip, consistency: m.consistency || 0, n: Object.keys(s.views).length, upper: s.upper, sil, views: Object.keys(views).length ? views : null });
  bsResult();
}
function bsFailed(upper = false) {
  openSheet(`${sheetHead(t('Das hat nicht geklappt'), t('FitScan konnte deinen Umriss nicht sicher genug vermessen.'))}
    <div class="card list bs-tips">${[['👕', 'Enge Kleidung tragen'], ['💡', 'Hellen, ruhigen Hintergrund wählen'], ['🚶', upper ? 'Kopf bis Oberschenkel im Bild' : 'Ganzer Körper im Bild, Füße sichtbar'], ['🙆', 'Vorne und hinten: eine Handbreit Luft zwischen Arm und Taille'], ['🔄', 'Für die zweite Seite ganz umdrehen']]
      .map(([e, a]) => `<div class="row-item"><span class="bs-emo">${e}</span><span class="grow nm">${t(a)}</span></div>`).join('')}</div>
    <div class="stack"><button class="btn block" id="bsAgain">${t('Nochmal versuchen')}</button><button class="btn block secondary" id="bsTape">${I('ruler')}${t('Lieber mit Maßband messen')}</button></div>`, sh => {
    $('#bsAgain', sh).onclick = () => { closeSheet(); setTimeout(() => bfCameraMeasure(bsD(), true), 250); };
    $('#bsTape', sh).onclick = () => bodyFatSheet(bsD(), 'tape');
  });
}
// The front outline as a blue silhouette (no photo pixels) plus the band in which the waist was measured.
function bsSilhouette(f, d, m) {
  const g = d.g, top = Math.max(0, g.top - 8), bottom = Math.min(f.h - 1, g.bottom + 8);
  let x0 = f.w, x1 = 0;
  const mk = f.mx || 1;
  for (let y = top; y <= bottom; y += 2) for (let x = 0; x < f.w; x += 2) if (f.mask[y * f.w + x] / mk > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  if (x1 <= x0) return null;
  x0 = Math.max(0, x0 - 12); x1 = Math.min(f.w - 1, x1 + 12);
  const W = x1 - x0 + 1, H = bottom - top + 1, c = document.createElement('canvas'); c.width = W; c.height = H;
  const cx = c.getContext('2d'), id = cx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = f.mask[(y + top) * f.w + x + x0] / mk; if (a <= 0.3) continue;
    const i = (y * W + x) * 4, k = y / H; id.data[i] = 59 + 40 * k; id.data[i + 1] = 110 + 70 * k; id.data[i + 2] = 246; id.data[i + 3] = Math.min(255, (a - 0.3) / 0.4 * 255);
  }
  cx.putImageData(id, 0, 0);
  const row = y => (y - top) / H;
  return { url: c.toDataURL('image/png'), ratio: W / H, band: m.band.map(t => row(g.sh.y + t * g.torso)) };
}
// ---------- Outline of the last scan ----------
// Per photo of a scan: where the person stood in the picture and their outline, small (96 rows, per row the stretches
// covered by the body, as 0–255 across the picture's width). No photo pixels. Shown faintly at the next scan of the
// same kind, so the person can stand the same way again: same distance, same place, same arms.
const BS_GHOST_ROWS = 96;
function bsOutline(f) {
  if (!f?.mask) return null;
  const th = f.th ?? 0.5, on = (x, y) => f.mask[y * f.w + x] > th, any = y => { let n = 0; for (let x = 0; x < f.w; x += 2) if (on(x, y) && ++n > f.w * 0.01) return true; return false; };
  let top = 0, bottom = f.h - 1; while (top < f.h && !any(top)) top++; while (bottom > top && !any(bottom)) bottom--;
  if (bottom - top < f.h * 0.2) return null;
  const rows = [], min = f.w * 0.012, q = x => Math.round(x / f.w * 255);
  for (let k = 0; k < BS_GHOST_ROWS; k++) {
    const y = Math.round(top + (k + 0.5) / BS_GHOST_ROWS * (bottom - top)), runs = []; let s = -1;
    for (let x = 0; x <= f.w; x++) { const o = x < f.w && on(x, y); if (o && s < 0) s = x; else if (!o && s >= 0) { if (x - s >= min) runs.push([s, x]); s = -1; } }
    rows.push(runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 4).flatMap(([l, r]) => [q(l), q(r)]));
  }
  return { y0: Math.round(top / f.h * 1000) / 1000, y1: Math.round(bottom / f.h * 1000) / 1000, rows };
}
function bsGhostSave(s) {
  const g = {}; for (const [k, v] of Object.entries(s.views)) { const o = bsOutline(v[0]); if (o) g[k] = o; }
  if (Object.keys(g).length) { S.settings.bsGhost = { ...(S.settings.bsGhost || {}), [bsMode(s.cam, s.upper)]: g }; save(); }
}
function bsGhostCanvas(gh) {
  const W = 256, H = gh.rows.length, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff';
  gh.rows.forEach((r, k) => { for (let i = 0; i + 1 < r.length; i += 2) x.fillRect(r[i] / 255 * W, k, Math.max(1, (r[i + 1] - r[i]) / 255 * W), 1); });
  return c;
}
// ---------- Result ----------
function bsResult() {
  const P = bsPend; if (!P?.scans.length) return;
  const p = S.profile, d = P.d, cur = P.scans.at(-1), ev = bsEval(), e = ev?.f, eA = ev?.e;
  if (!e) return bsFailed(cur.upper);
  const { st, tr, obs, wt } = ev;
  const sil = cur.sil, bnd = sil?.band, okBand = bnd && bnd[0] > 0 && bnd[1] < 1, waist = st.waist;
  const pos = x => Math.max(0, Math.min(100, (x - 3) / (45 - 3) * 100));
  const tags = okBand ? `<span class="bs-band" style="top:${(bnd[0] * 100).toFixed(1)}%;height:${((bnd[1] - bnd[0]) * 100).toFixed(1)}%"></span>
    <span class="bs-tag" style="top:${((bnd[0] + bnd[1]) * 50).toFixed(1)}%"><b>${t('Taille')} ${de(waist)} cm</b></span>` : '';
  // what went in: the photos of this session and a tape value of the same day. Earlier results are only shown.
  const tape = obs.find(o => o.mode === 'tape'), camDays = Object.keys(S.measures).filter(k => S.measures[k].bfm === 'cam' && S.measures[k].bfv >= 5).sort();
  const bd = camDays.filter(k => k < d).at(-1), here = camDays.includes(d) ? S.measures[d] : null;
  const bias = tr.bias[cur.mode], ref = S.settings.bsRef, off = bsRefOff();
  // What looks wrong with this scan
  const warn = [];
  if (st.out) warn.push(t('Diese Aufnahme weicht stark von dem ab, was Gewicht, Größe und Alter (und deine anderen Aufnahmen dieses Scans) erwarten lassen: Die Kamera sah {a} cm Taille, zu erwarten waren etwa {b} cm. Sie zählt deshalb weniger. Prüfe Kleidung, Haltung und Arme und nimm nochmal auf – oder miss einmal mit dem Maßband, falls deine Taille wirklich so ist.', { a: de(cur.raw), b: de(cur.raw / Math.exp(st.nu)) }));
  if (cur.over > 1.15) warn.push(t('Von der Seite wirkte dein Bauch {x} % tiefer, als zu deiner Breite passt. Meist liegt das an einem Arm vor oder hinter dem Bauch, einer nicht ganz seitlichen Drehung oder lockerer Kleidung. FitScan hat das begrenzt.', { x: de((cur.over - 1) * 100, 0) }));
  if (cur.consistency > 0.08) warn.push(t('Deine Fotos passen nicht gut zusammen (die Taille unterscheidet sich zwischen zwei Ansichten um {x} %). Prüfe Kleidung, Haltung und Arme und nimm nochmal auf.', { x: de(cur.consistency * 100, 0) }));
  const sub = (P.scans.length > 1 ? t('Aus {n} Aufnahmen', { n: P.scans.length }) : t('Geschätzt aus {n} Fotos', { n: cur.n })) + (tape ? ' + ' + t('Maßband') : '') + (e.ai ? ' + ' + t('KI-Blick') : '') + ' · ' + fmtDate(d);
  openSheet(`${sheetHead(t('Dein Ergebnis'), sub)}
    <div class="bs-res">
      ${sil ? `<div class="bs-sil" style="aspect-ratio:${sil.ratio.toFixed(3)}"><img src="${sil.url}" alt="">${tags}</div>` : ''}
      <div class="bs-num"><span class="metric-l">${t('Körperfett')}</span>
        <div class="metric-v"><span data-count="${r1(e.bf)}" data-dec="1">${de(e.bf, 1)}</span><small>%</small></div>
        <span class="pill acc">${bfClass(e.bf, p.sex)}</span>
        <p class="hint flush">${t('Mit 95 % Sicherheit zwischen')}<br><b>${de(e.lo, 1)} ${t('und')} ${de(e.hi, 1)} %</b></p>
        ${here ? `<p class="hint flush">${t('Ersetzt beim Speichern: {v} %', { v: de(here.bf, 1) })}</p>` : bd ? `<p class="hint flush">${t('Davor: {v} % ({d})', { v: de(S.measures[bd].bf, 1), d: fmtShort(bd) })}</p>` : ''}</div>
    </div>
    ${warn.map(w => `<div class="bs-warn">${I('zap')}<span>${w}</span></div>`).join('')}
    ${baCard(P, e)}
    <div class="ci big"><div class="ci-track"></div><div class="ci-band" style="left:${pos(e.lo).toFixed(1)}%;width:${(pos(e.hi) - pos(e.lo)).toFixed(1)}%"></div><div class="ci-dot" style="left:${pos(e.bf).toFixed(1)}%"></div></div>
    <div class="ci-l"><span>3 %</span><span>${t('Spanne der Schätzung')}</span><span>45 %</span></div>
    <div class="stack"><button class="btn block" id="bsSave">${t('Ergebnis speichern')}</button><button class="btn block secondary" id="bsAgain">${t('Nochmal aufnehmen')}</button></div>
    <p class="hint center">${t('Ein weiterer Scan wird mit diesem verrechnet und macht das Ergebnis ruhiger.')}</p>
    <details class="explain" id="bsTapeBox"${tape ? '' : ' open'}><summary>${t('Mit Maßband genauer machen')}</summary>
      ${tape ? `<p>${t('Maßband-Wert von diesem Tag: {w} cm. Er legt deine Taille fest, die Kamera ergänzt ihn nur.', { w: de(Math.exp(tape.ln), 1) })}</p>
        ${bias && Math.abs(bias.f - 1) >= 0.02 ? `<p>${t(bias.f > 1 ? 'Bei dieser Aufnahmeart sieht die Kamera deine Taille etwa {x} % größer als das Maßband. Das ist herausgerechnet.' : 'Bei dieser Aufnahmeart sieht die Kamera deine Taille etwa {x} % kleiner als das Maßband. Das ist herausgerechnet.', { x: de(Math.abs(bias.f - 1) * 100, 0) })}</p>` : ''}`
        : `<p><b>${t('Für diesen Tag gibt es keinen Maßband-Wert.')}</b> ${t('Die Kamera kann deine Taille um 10–20 % zu groß oder zu klein sehen, vor allem bei Spiegel-Selfies vom Oberkörper. Ein Maßband-Wert vom selben Tag verankert das Ergebnis dieses Scans. Er gilt nur für diesen Tag.')}</p>`}
      <p>${t('Miss deine Taille mit einem Maßband: waagerecht direkt über dem oberen Rand des Hüftknochens, nach normalem Ausatmen, Bauch locker. So wurde sie auch in der Studie gemessen, an der das Modell geeicht ist.')}</p>
      ${field('bsTapeW', t('Taille mit Maßband'), '', { unit: 'cm' })}
      <button class="btn block secondary" id="bsTapeGo">${t('Übernehmen')}</button></details>
    <details class="explain"><summary>${t('Mit einer DEXA-Messung abgleichen')}</summary>
      ${off != null ? `<p>${t('Abgeglichen am {d}: Deine Ergebnisse werden um {x} Punkte verschoben.', { d: fmtShort(ref.d), x: signed(off, 1) })}</p><button class="btn block plain" id="bsRefDel">${t('Abgleich entfernen')}</button>` : ''}
      <p>${t('Hast du einen Wert aus einer DEXA-Messung oder von einer geübten Caliper-Messung aus den letzten Tagen? Dann rechnet FitScan aus, wie weit das Modell bei dir danebenliegt, und verschiebt alle Ergebnisse um diesen Betrag. Werte von Körperfettwaagen eignen sich dafür nicht.')}${P.ai ? ' ' + t('Danach zählt die Kamera allein: Abgeglichen misst sie genauer als der KI-Blick.') : ''}</p>
      ${field('bsRefV', t('Körperfett laut Messung'), '', { unit: '%' })}
      <button class="btn block secondary" id="bsRefGo">${t('Abgleichen')}</button></details>
    <details class="explain"><summary>${t('Wie genau ist das?')}</summary>
      <p>${t('Aus deinem Umriss misst FitScan Breite und Tiefe deines Bauchs über den ganzen Bereich zwischen Rippen und Becken (der helle Streifen) und nimmt jeweils den mittleren Wert, aus mehreren Bildern pro Ansicht. Mit deiner Körpergröße ({h} cm) wird das in Zentimeter umgerechnet.', { h: de(p.height, p.height % 1 ? 1 : 0) })}</p>
      ${cur.upper ? `<p>${t('Ohne Füße im Bild leitet FitScan den Maßstab aus dem Abstand vom Scheitel bis zur Hüfte ab. Das ist etwas ungenauer, deshalb ist die Spanne breiter.')}</p>` : ''}
      <p>${t('Eine einzelne Aufnahme kann die Taille um mehrere Zentimeter verfehlen. Deshalb verrechnet FitScan sie mit dem, was dein heutiges Gewicht, Größe und Alter erwarten lassen, mit den weiteren Aufnahmen dieses Scans („Nochmal aufnehmen“) und mit einem Maßband-Wert vom selben Tag – jeweils danach gewichtet, wie verlässlich die Quelle ist. Frühere Scans fließen nicht ein: Jeder Scan steht für sich.')}</p>
      <p>${t('Dieser Scan: Kamera-Taille {a} cm. Aus Gewicht, Größe und Alter zu erwarten: {b} cm. Verrechnet: {c} cm.', { a: de(cur.raw, 1), b: de(Math.exp(BS.waistPrior(p, wt)), 1), c: de(waist, 1) })}</p>
      <p>${t('Daraus schätzt ein Modell deinen Körperfettanteil, zusammen mit Gewicht, Größe und Alter: Taille {w} cm · Gewicht {kg} kg · Alter {a}.', { w: de(waist), kg: de(e.weight, 1), a: p.age })}</p>
      ${e.ai ? `<p>${t('Mit KI-Blick: Die KI schätzt aus den anonymisierten Fotos, ob unter deinen Maßen eher Muskeln oder Fett sind – das sieht die Taille allein nicht. Wie gut eine allgemeine KI das kann, hat noch keine Studie mit DEXA geprüft; spezialisierte Foto-Apps liegen im Schnitt 1,5–3 Punkte daneben. FitScan rechnet vorsichtig mit ±{s} Punkten und verrechnet beides nach Verlässlichkeit. In einer Simulation mit 2.400 DEXA-Messungen wird das Ergebnis so im Schnitt etwa 9 % genauer, bei einer so guten KI wie den spezialisierten Apps etwa 17 %; ist die KI schlechter als angenommen, bleibt es etwa gleich. Liegen beide weit auseinander, wird die Spanne breiter.', { s: de(BA.ERR.sys, 0) })}</p>` : ''}
      ${e.sport ? `<p>${t('Weil du intensiv trainierst, ist das Ergebnis um {x} Punkte niedriger: Bei gleichen Maßen hatten solche Menschen in der Studie im Schnitt so viel weniger Fett.', { x: de(BS.sportOffset(p.sex), 1) })}</p>` : ''}
      <p>${t('Das Modell ist direkt an DEXA-Messungen von rund 9.300 Erwachsenen geeicht (US-Gesundheitsstudie NHANES) und wurde an 2.426 weiteren Personen geprüft: Mit der wahren Taille liegt es im Mittel 2,5 Prozentpunkte (Männer) bzw. 2,8 (Frauen) neben DEXA. Die Spanne enthält in rund 95 von 100 Fällen den DEXA-Wert.')}</p>
      ${e.outsideAge ? `<p>${t('Geeicht ist das Modell an Erwachsenen von 18 bis 59 Jahren. Für dein Alter ist es weniger geprüft.')}</p>` : ''}
      <p>${t('Zwei, drei Aufnahmen direkt hintereinander machen das Ergebnis ruhiger. Echte Veränderungen siehst du am sichersten mit einem Maßband-Wert am Tag des Scans.')}</p>
      <p>${t('Kleidung, Haltung, Licht und Haare verändern das Ergebnis. Am aussagekräftigsten ist der Verlauf: gleiche Tageszeit, gleiche Kleidung, gleicher Ort. Eine DEXA-Messung ist genauer.')}</p></details>
    <button class="btn block plain" id="bsDrop">${t('Diesen Scan verwerfen')}</button>`, sh => {
    countUp(sh); baBind(sh);
    $('#bsAgain', sh).onclick = () => { closeSheet(); setTimeout(() => bfCameraMeasure(d, true), 250); };
    $('#bsDrop', sh).onclick = () => { P.scans.pop(); if (P.ai && P.ai.scan >= P.scans.length) P.ai = null; if (P.scans.length) return bsResult(); bsPend = null; closeSheet(); toast(t('Scan verworfen')); };
    $('#bsTapeGo', sh).onclick = () => {
      const w = num($('#bsTapeW', sh).value, 0, 300);
      if (!(w >= 40 && w <= 200)) return toast(t('Bitte Taille in cm eingeben'));
      // far from everything else known: more likely a typo or a different spot than the truth
      if (Math.abs(w / waist - 1) > 0.3) return toast(t('Das weicht über 30 % von der Schätzung ab – bitte Messstelle und Wert prüfen'));
      S.measures[d] = { ...(S.measures[d] || {}), waist: r1(w) }; bsRetrack(d); save();
      bsResult(); toast(t('Maßband-Wert gespeichert – dieser Scan ist damit abgeglichen'));
    };
    $('#bsRefGo', sh).onclick = () => {
      // the offset from the camera model's raw estimate
      const v = num($('#bsRefV', sh).value, 0, 70), o = v - (eA.bf - (off || 0));
      if (!(v >= 3 && v <= 60)) return toast(t('Bitte Körperfett in % eingeben'));
      if (Math.abs(o) > 12) return toast(t('Das weicht über 12 Punkte von der Schätzung ab – bitte den Wert prüfen'));
      S.settings.bsRef = { off: r1(o), v: r1(v), d }; bsRetrack(); save();
      bsResult(); toast(t('An deine Messung angeglichen'));
    };
    if ($('#bsRefDel', sh)) $('#bsRefDel', sh).onclick = () => { delete S.settings.bsRef; bsRetrack(); save(); bsResult(); };
    $('#bsSave', sh).onclick = () => {
      // bfv: model version (only scans of the same version are compared); bfcam: what went in. obs: the photos of this
      // scan as [camera waist, way of scanning, extra spread] – BS.track works from these; waist: the combined waist.
      // A scan saved earlier for the same day is replaced, not combined.
      const prev = S.measures[d] || {}, all = P.scans.map(x => [r1(x.raw), x.mode, Math.round(x.sd * 1000) / 1000]).slice(-12);
      // bfai: the AI view's numbers only (no picture, no text): its estimate, spreads, answers, model, muscularity, weight
      S.measures[d] = { ...prev, bf: r1(e.bf), bfm: 'cam', bfci: [r1(e.lo), r1(e.hi)], bfv: e.v,
        bfcam: { waist: r1(waist), raw: r1(cur.raw), wt: r1(wt), obs: all, mode: cur.mode, ...(cur.hip ? { hip: r1(cur.hip) } : {}), ...(e.sport ? { sport: 1 } : {}) },
        ...(P.ai && e.ai ? { bfai: { bf: P.ai.bf, sd: P.ai.sd, rep: P.ai.rep, n: P.ai.n, m: P.ai.model, mu: P.ai.musc, w: Math.round(e.ai.w * 100) / 100 } } : {}) };
      if (!(P.ai && e.ai)) delete S.measures[d].bfai;
      save(); bsPend = null; closeSheet();
      if (ui.tab === 'progress' || ui.tab === 'diary') rerender(); else go('progress');
      toast(t('Körperfett {v} % gespeichert', { v: de(S.measures[d].bf, 1) }));
    };
  });
}

// fitscan-v27: every scan stands on its own. Days saved by v26 were computed together with all other days and tape
// values; compute each once more from its own scans.
if (S.settings.bsSolo !== 1) { try { bsRetrack(); } catch (e) { console.warn(e); } S.settings.bsSolo = 1; save(); }
