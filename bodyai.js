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
    // soft person mask (0…1), nothing above the neck line (a short ramp, no hard edge)
    const a = new Float32Array(W * H), mx = mw / W, my = mh / H;
    for (let y = 0; y < H; y++) {
      const fy = Math.min(1, Math.max(0, (y - cut) / 6)); if (!fy) continue;
      const row = Math.min(mh - 1, Math.floor(y * my)) * mw;
      for (let x = 0; x < W; x++) { const m = v.mask[row + Math.min(mw - 1, Math.floor(x * mx))]; if (m > 60) a[y * W + x] = Math.min(1, (m - 60) / 120) * fy; }
    }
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
  const SYSTEM = `You estimate a person's whole-body fat percentage as a DXA scan would measure it, from privacy-processed photos, for a fitness app. Your estimate is combined with a separate model that knows weight, height, age and waist size but cannot see whether the body under the waist is muscle or fat. Your job is exactly that part: judge from what is visible how lean and how muscular this body is.

The pictures show the same person from the front, the side, the back and the other side (some may be missing), taken seconds apart. They were processed on the phone before sending: everything above the neck is removed, the background is replaced by flat light grey, and dark grey bars cover the groin and buttocks (sometimes also the chest). The bars are not clothing or body parts: ignore them and do not guess what is under them.

How to judge:
1. Check the photos: lighting (harsh light from above exaggerates definition; dim or flat light hides it), clothing (loose clothes hide the shape), pose (tensing, sucking in), sharpness.
2. Look region by region and note only what you actually see: abdomen (no outline / faint upper outline / upper abs visible / full six-pack; lower belly), flanks and waist (love handles, oblique lines), lower back, chest, shoulders and upper back (separation, V-taper), arms (separation of deltoid, biceps and triceps; veins), legs (quad separation, inner thighs), and where the fat sits.
3. Rate muscularity against an average untrained person of the same sex, age and height: 1 = clearly less muscle, 2 = somewhat less, 3 = average, 4 = somewhat more, 5 = clearly more (years of strength training).
4. Use weight and height: at the same BMI, more visible muscle means less fat; little muscle at a normal BMI can still mean a high body-fat percentage.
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
    parts.push({ text: `Person: ${p.sex === 'f' ? 'female' : 'male'}, ${p.age} years, ${Math.round(p.height)} cm, ${Math.round(wt * 10) / 10} kg (BMI ${bmi.toFixed(1)}).${how.upper ? ' Only the upper body down to mid-thigh is in the pictures.' : ''}${how.mirror ? ' Taken in front of a mirror; one hand holds the phone.' : ''}` });
    const res = await MS.vision({ system: SYSTEM.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'), parts, schema: SCHEMA, n: N, signal });
    const B = pool(res.outs, { lite: res.lite });
    // nothing usable: the model's reasons, so the person knows what to change
    if (!B) return { bf: NaN, problems: [...new Set(res.outs.flatMap(o => o?.problems || []))].slice(0, 2), model: res.model };
    return { ...B, model: res.model, cents: res.cents, answers: res.outs.length };
  }
  return { ERR, pool, combine, repeat, anonymize, ask, SCHEMA, _system: () => SYSTEM };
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
let baCtl = null;
async function baRun(pics) {
  const P = bsPend, sc = P?.scans.at(-1); if (!sc) return;
  const ai = MS.name();
  openSheet(`${guideHead(t('KI-Blick'), t('{ai} schaut sich deine Fotos an', { ai }))}
    <div class="ba-pics run">${Object.values(pics).map(x => `<img src="${x.url}" alt="">`).join('')}<i class="ms-beam"></i></div>
    <div class="spinner"></div><p class="hint center">${t('Dauert etwa 10 bis 20 Sekunden.')}</p>`, sh => {
    $('#gBack', sh).onclick = () => { baCtl?.abort(); bsResult(); };
  });
  baCtl?.abort(); baCtl = new AbortController(); const signal = baCtl.signal;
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
