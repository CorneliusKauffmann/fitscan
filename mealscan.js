'use strict';
/* FitScan – meal photo: the calories of a plate from one photo.
   Two estimates meet. An AI model, through the user's own account, names every part of the meal, marks where it
   lies on the photo and judges its weight from experience. FitScan measures the same parts bottom-up: the hand lying
   next to the plate gives the scale (MediaPipe Hand Landmarker, on the device, sized by the body height in the
   profile); the area the model marks × its height × a shape factor gives the volume, × density the grams, × energy
   per 100 g the calories. The two weights are combined; where they disagree, the range widens.
   Two providers, one at a time, each with the user's own key:
   - Google Gemini (the default): free of charge with a Google account, about 20 photos a day on Gemini Flash, then
     Flash-Lite. Gemini API terms (effective 23 March 2026): in the EEA, Switzerland and the UK the paid-tier data terms
     apply to the free quota too – no use for product improvement, logged for a limited time only to detect abuse; elsewhere
     the free tier may be used to improve Google's products. The app says so before connecting.
   - Claude: paid per photo from the user's Claude Console credit; no chat, Anthropic deletes it within 30 days.
   The photo goes from the phone straight to the provider and FitScan keeps none. The key stays on this device, apart
   from the diary (never in a backup). The same connection serves the body-fat AI view (bodyai.js) through vision(). */
const MS = (() => {
  const PROV = {
    gemini: { name: 'Gemini', key: 'fitscan-gemini-key', keysUrl: 'https://aistudio.google.com/apikey', usageUrl: 'https://aistudio.google.com/rate-limit?timeRange=last-28-days' },
    claude: { name: 'Claude', key: 'fitscan-claude-key', keysUrl: 'https://platform.claude.com/settings/keys', usageUrl: 'https://platform.claude.com/usage' },
  };
  const CREDITS_URL = 'https://claude.ai/settings/billing';
  const MODEL = 'claude-opus-5-5', PRICE = { in: 4, out: 20 };   // US$ per million tokens
  // Gemini: the best Flash first, thinking "low" (its default "medium" keeps you waiting far longer). The next model steps
  // in when one has used up its free daily quota, is overloaded (5xx – Gemini 3.8 Flash often is) or has not answered in
  // time; each runs on its own capacity. A short overload gets one more try after ~2 s; a model that stays overloaded is
  // skipped for a few minutes, so "Try again" goes straight to one that answers. All of it within GEM_BUDGET.
  const GEM = 'https://generativelanguage.googleapis.com/v1beta/';
  const GEM_MODELS = [['gemini-3.8-flash', 'Gemini 3.8 Flash', 'low', 40000], ['gemini-3.5-flash', 'Gemini 3.5 Flash', 'low', 35000],
    ['gemini-3.5-flash-lite', 'Gemini Flash-Lite', null, 30000]];
  const GEM_BUDGET = 100000, GEM_REST = 5 * 60000;
  const gemBusy = {};   // model id → until when it is skipped
  // Long edge sent: inside both models' image limits, so the photo arrives sharp and the boxes fit ours.
  const MAX_EDGE = 1568;
  // Extra photos from other angles only show heights and fill levels: smaller is enough. At most 3 photos per meal.
  const SIDE_EDGE = 1024, MAX_PHOTOS = 3;
  const COLORS = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#84cc16'];
  // volume = top area × height × k: a layer fills its outline, a heap is about half a cylinder (spherical cap),
  // a rounded piece two thirds (half ellipsoid), a loose pile has air in it, a glass is nearly a cylinder.
  const SHAPE_K = { flat: 1, piece: 0.67, mound: 0.5, bowl: 0.5, loose: 0.55, cylinder: 0.95 };
  const SHAPE_L = { flat: 'Schicht', piece: 'Stück', mound: 'Haufen', bowl: 'Schale', loose: 'locker', cylinder: 'Glas' };
  const HAND_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

  // One connection at a time: the provider whose key is stored.
  const active = () => localStorage.getItem(PROV.gemini.key) ? 'gemini' : localStorage.getItem(PROV.claude.key) ? 'claude' : null;
  const key = () => { const p = active(); return p ? localStorage.getItem(PROV[p].key) : ''; };
  const connected = () => !!active();
  const aiName = (p = active()) => PROV[p || 'gemini'].name;
  const setKey = (p, v) => { for (const q in PROV) localStorage.removeItem(PROV[q].key); localStorage.setItem(PROV[p].key, v); };
  const status = () => connected() ? t('Mit {ai} verbunden', { ai: aiName() }) : t('Nicht verbunden – kostenlos mit Google Gemini');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, +x || 0));
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.appendChild(s); });
  const abs = f => new URL(f, location.href).href;
  const fail = (kind, extra) => Object.assign(new Error(kind), { kind, ...extra });
  let sdkP = null;
  const sdk = () => window.Anthropic ? Promise.resolve(window.Anthropic) : (sdkP ||= loadScript(abs('vendor/anthropic-sdk.js')).then(() => window.Anthropic).catch(e => { sdkP = null; throw e; }));
  const client = async (apiKey = key()) => new (await sdk())({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120000 });

  // ---------- Hand as the ruler ----------
  // Distances between hand landmarks, scaled by body height: wrist → middle knuckle (0–9) and index → little-finger
  // knuckle (5–17). A hand lying flat shows both at full length; a tilted one shortens one of them.
  const handRef = () => {
    const p = S.profile || {}, f = p.sex === 'f', h = +p.height || (f ? 166 : 179);
    return { len: h * 0.052, wid: h * (f ? 0.038 : 0.040) };
  };
  let handP = null;
  function handModel() {
    return handP ||= (async () => {
      if (!window.Vision) await loadScript(abs('vendor/mediapipe/vision_bundle.js'));
      const fs = { wasmLoaderPath: abs('vendor/mediapipe/vision_wasm_internal.js'), wasmBinaryPath: abs('vendor/mediapipe/vision_wasm_internal.wasm') };
      return Vision.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: abs('vendor/mediapipe/hand_landmarker.task'), delegate: 'CPU' },
        runningMode: 'IMAGE', numHands: 2, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4 });
    })().catch(e => { handP = null; throw e; });
  }
  async function findHand(cv) {
    let r; try { r = (await handModel()).detect(cv); } catch { return null; }
    const W = cv.width, H = cv.height, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const hands = (r?.landmarks || []).map(lm => lm.map(p => ({ x: p.x * W, y: p.y * H })))
      .map(pts => ({ pts, len: d(pts[0], pts[9]), wid: d(pts[5], pts[17]) })).sort((a, b) => b.len - a.len);
    const h = hands[0]; if (!h || h.len < 25) return null;
    const ref = handRef(), sL = h.len / ref.len, sW = h.wid / ref.wid, q = sL / sW;
    // agreeing → both count; one clearly shorter → the hand is tilted, the longer one is the true scale
    const ok = q > 0.8 && q < 1.25, ppc = ok ? Math.sqrt(sL * sW) : Math.max(sL, sW);
    const xs = h.pts.map(p => p.x), ys = h.pts.map(p => p.y);
    return { ...h, ppc, ok, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round) };
  }

  // ---------- Photo ----------
  function loadPhoto(file, edge = MAX_EDGE) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  // ---------- The model's answer ----------
  const NUM = { type: 'number' }, INT = { type: 'integer' }, STR = { type: 'string' }, BOOL = { type: 'boolean' };
  const obj = props => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
  const SCHEMA = obj({
    is_food: BOOL, note: STR, dish: STR, dish_en: STR, px_per_cm: NUM,
    items: { type: 'array', items: obj({
      name: STR, name_en: STR, x0: INT, y0: INT, x1: INT, y1: INT, fill: NUM, height_cm: NUM,
      shape: { type: 'string', enum: Object.keys(SHAPE_K) }, density: NUM, visible: BOOL, grams: NUM,
      kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fiber: NUM, sugar: NUM,
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      parts: { type: 'array', items: obj({ name: STR, name_en: STR, count: NUM, unit: STR, unit_en: STR, g_each: NUM, kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fiber: NUM, sugar: NUM }) },
    }) },
  });
  // Claude reads boxes in the pixels of the image; Gemini is trained on boxes normalised to 0–1000.
  const COORDS = {
    claude: 'Coordinates: pixels of the image exactly as given (origin top left, x to the right, y down). Use absolute pixels, never normalized values.',
    gemini: 'Coordinates: x0, y0, x1, y1 are normalized to 0–1000 (0, 0 is the top left corner, x0/x1 run across the width, y0/y1 down the height), as you usually give bounding boxes. px_per_cm, however, is in pixels of the full-size image stated in the request.',
  };
  const SYSTEM = `You measure the food in a photo of a meal for a calorie tracker (sometimes with extra photos of the same meal from other angles). The app computes each item's weight bottom-up from your geometry (top area × height × shape factor × density) and combines it with your own weight estimate, so be precise about both.

{COORDS}

For every distinct component (e.g. rice, chicken breast, sauce, broccoli, a slice of bread, a drink) give one item:
- x0, y0, x1, y1: a tight box around the visible food of that item. Several separate pieces of the same food may share one box around all of them.
- fill: the fraction of that box covered by this food seen from above (0.05–1).
- height_cm: the average thickness of the food layer; for a heap its height at the top; for a drink the liquid depth.
- shape: flat (an even layer: steak, pizza, bread slice, omelette), piece (rounded solid pieces: potato, chicken breast, dumpling, fruit), mound (a heap: rice, mashed potatoes, pasta pile, stew), bowl (food filling a bowl or deep plate, top surface visible), loose (airy pile: leaf salad, fries, chips), cylinder (liquid in a glass or cup).
- density: bulk density in g/ml as it lies there (cooked rice ≈ 0.8, meat ≈ 1.05, mashed potatoes ≈ 1.0, cooked pasta ≈ 0.6 as a pile, leaf salad ≈ 0.15, fries ≈ 0.35, soup ≈ 1.0).
- grams: your own best estimate of the weight of the item, judged as a whole.
- kcal, protein, carbs, fat, fiber, sugar: per 100 g as prepared and served. carbs excludes fiber (EU convention).
- visible: false for things that are in the meal but cannot be measured (cooking oil or butter it was fried in, dressing soaked in, sugar in a drink); give them a box of zeros, fill 0, height 0, and only your gram estimate.
- name: a short generic German name as in a nutrition table (e.g. "Reis, gekocht", "Hähnchenbrust, gebraten"); name_en the same in English.
- confidence: how sure you are about what the item is and how much of it there is.
- parts: for a composite food that is eaten as one thing but built from distinct ingredients (burger, sandwich, wrap, döner, hot dog, pizza, toast, sushi, a bowl with toppings, a filled roll), work it out bottom-up: list every ingredient once with count × g_each – what you can see (two stacked patties = count 2, three cheese slices = count 3) plus what such a dish normally contains although hidden (sauce, butter, oil). unit: how it is counted in German ("Stück", "Scheibe", "Hälfte", "EL", "Blatt", "Portion"), unit_en in English. Nutrition per 100 g of that ingredient as prepared. Example cheeseburger: bun 1 Stück × 75 g, beef patty 1 Stück × 110 g, cheddar 1 Scheibe × 20 g, burger sauce 1 EL × 15 g, lettuce 2 Blatt × 5 g, tomato 2 Scheibe × 12 g. Then grams of the item is the sum of the parts and its kcal … sugar are the weighted mix per 100 g. For a simple food (rice, a steak, an apple, a glass of water) parts is an empty list. Two burgers on a plate are two items, each with its own box and parts.

Extra photos: when more than one photo is given, the first is the main photo (usually from above) and every box, fill and px_per_cm refers to it alone. The others show the same meal from the side or at a slant: use them for what a top view hides – the height of heaps and layers, how full a glass, cup or bowl is, how deep a bowl or plate is, food stacked on or hidden under other food – and base height_cm on them. Never list a food twice because it appears in several photos.

Leave out plates, cutlery, packaging and any hand. Do not list the same food twice. Merge garnish under 5 g into the item it lies on.

px_per_cm: the scale in the plane of the table. If the request gives a measured scale, return that value; otherwise estimate it from the plate, cutlery, glasses or other objects of known size (a dinner plate is usually 26–28 cm across).

dish: a short German name of the whole meal, dish_en in English. If there is no food in the photo, set is_food to false, items to an empty list and say why in note. note: otherwise one short sentence {LANG} about anything that limits the estimate (empty when nothing does).`;
  const system = p => SYSTEM.replace('{COORDS}', COORDS[p]).replace('{LANG}', LANG === 'en' ? 'in English' : 'in German');
  // the question: photo 1 with its size and scale, then each extra photo with a line saying what it is for
  function request(cvs, hand, p) {
    const cv = cvs[0], W = cv.width, H = cv.height, n = p === 'gemini', bx = b => n ? [b[0] / W, b[1] / H, b[2] / W, b[3] / H].map(v => Math.round(v * 1000)) : b;
    const scale = hand ? `A hand lies flat on the table in the box (${bx(hand.box).join(', ')}); it is a size reference, not food. Measured scale: ${hand.ppc.toFixed(1)} px per cm (±8 %) in the plane of the table, in pixels of the full-size image.`
      : 'No reference hand was found. Estimate the scale yourself from the plate, cutlery or other objects.';
    const more = cvs.slice(1).flatMap((c, i) => [{ text: `Photo ${i + 2}: the same meal from another angle (${c.width} × ${c.height} px). Use it for heights, fill levels and hidden food only; boxes and px_per_cm refer to photo 1.` },
      { img: c.toDataURL('image/jpeg', 0.82).split(',')[1] }]);
    return [{ img: cv.toDataURL('image/jpeg', 0.86).split(',')[1] }, { text: `${cvs.length > 1 ? 'Photo 1 (main photo). ' : ''}Image size: ${W} × ${H} px. ${scale}` }, ...more];
  }
  const parse = text => { try { return JSON.parse(String(text).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); } catch { throw fail('cut'); } };

  // One picture question to Claude. parts: [{ img: base64 JPEG } | { text }] in order. → { out, model, cents }
  async function visClaude(sys, parts, schema, signal) {
    const c = await client();
    let res;
    try {
      res = await c.beta.messages.create({
        model: MODEL, max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
        system: sys,
        messages: [{ role: 'user', content: parts.map(x => x.img ? { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: x.img } } : { type: 'text', text: x.text }) }],
      }, { signal });
    } catch (e) { throw claudeError(e); }
    if (res.stop_reason === 'refusal') throw fail('refusal');
    if (res.stop_reason === 'max_tokens') throw fail('cut');
    const out = parse(res.content.find(b => b.type === 'text')?.text || ''), u = res.usage || {};
    const cents = String(res.model || '').startsWith(MODEL) ? ((u.input_tokens || 0) * PRICE.in + (u.cache_read_input_tokens || 0) * PRICE.in * 0.1 + (u.output_tokens || 0) * PRICE.out) / 1e4 : null;
    return { out, model: 'Claude', cents };
  }
  async function askClaude(cvs, hand, signal) {
    const r = await visClaude(system('claude'), request(cvs, hand, 'claude'), SCHEMA, signal);
    r.out.cents = r.cents;
    return r.out;
  }
  // The Anthropic SDK's typed errors as the kinds errText() knows.
  function claudeError(e) {
    const A = window.Anthropic; if (!A || e?.kind) return e;
    if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) return fail('auth');
    if (e instanceof A.RateLimitError) return fail('rate');
    const msg = e.error?.error?.message || e.message || '';
    if (e instanceof A.BadRequestError) return fail(/credit balance/i.test(msg) ? 'credit' : 'bad', { msg });
    if (e instanceof A.APIConnectionError) return fail('net');
    if (e instanceof A.APIError) return fail('http', { status: e.status });
    return e;
  }

  // Gemini through its REST API: no SDK needed, the key travels in a header.
  async function gemFetch(path, apiKey, body, signal, ms = 60000) {
    const c = new AbortController(), stop = () => c.abort();
    let late = false; const tid = setTimeout(() => { late = true; c.abort(); }, ms);
    signal?.addEventListener('abort', stop);
    let r, j;
    try {
      r = await fetch(GEM + path, { method: body ? 'POST' : 'GET', signal: c.signal, body: body ? JSON.stringify(body) : undefined,
        headers: { 'x-goog-api-key': apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) } });
      j = await r.json().catch(() => ({}));
    } catch (e) { if (signal?.aborted) throw e; throw fail(late ? 'timeout' : 'net'); }
    finally { clearTimeout(tid); signal?.removeEventListener('abort', stop); }
    if (late) throw fail('timeout');
    if (r.ok) return j;
    const msg = j.error?.message || '', s = r.status;
    if (s === 401 || s === 403 || (s === 400 && /api.?key/i.test(msg))) throw fail('auth', { msg });
    if (s === 429) throw fail('quota', { msg });
    if (s === 404) throw fail('model', { msg });
    if (s === 400) throw fail('bad', { msg });
    throw fail('http', { status: s, msg });
  }
  const gemWait = (ms, signal) => new Promise(res => { const id = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(id); res(); }, { once: true }); });
  // One picture question to Gemini, the best model that answers (see GEM_MODELS). onModel(name) is told when another
  // model steps in. → { out, model, lite }
  async function visGemini(sys, parts, schema, signal, onModel) {
    const body = { systemInstruction: { parts: [{ text: sys }] },
      contents: [{ role: 'user', parts: parts.map(x => x.img ? { inlineData: { mimeType: 'image/jpeg', data: x.img } } : { text: x.text }) }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 16384 } };
    const t0 = Date.now(), now = Date.now(), left = () => GEM_BUDGET - (Date.now() - t0);
    const free = GEM_MODELS.filter(m => !(gemBusy[m[0]] > now)), list = free.length ? free : GEM_MODELS;
    let j = null, used, err = null;
    for (const [i, [id, label, think, ms]] of list.entries()) {
      if (i || id !== GEM_MODELS[0][0]) onModel?.(label);
      let thinking = think;
      for (let a = 0; a < 3 && !j; a++) {
        const gc = thinking ? { ...body.generationConfig, thinkingConfig: { thinkingLevel: thinking } } : body.generationConfig;
        try { j = await gemFetch(`models/${id}:generateContent`, key(), { ...body, generationConfig: gc }, signal, Math.max(8000, Math.min(ms, left()))); used = label; }
        catch (e) {
          err = e; if (signal?.aborted) throw e;
          if (e.kind === 'bad' && thinking && /thinking/i.test(e.msg || '')) { thinking = null; continue; }   // a model without thinking levels
          const over = e.kind === 'http' && e.status >= 500;
          if (over && a === 0 && left() > 20000) { await gemWait(1500 + Math.random() * 1000, signal); continue; }
          if (over || e.kind === 'timeout') gemBusy[id] = Date.now() + GEM_REST;
          if (e.kind === 'model') gemBusy[id] = Date.now() + 24 * 3600e3;
          break;
        }
      }
      if (j) { delete gemBusy[id]; break; }
      const next = ['quota', 'model', 'timeout'].includes(err.kind) || (err.kind === 'http' && err.status >= 500);
      if (!next || left() < 10000) break;
    }
    if (!j) { if (err?.kind === 'http' && err.status >= 500) err.tried = list.length; throw err; }
    const lite = /lite/i.test(used || '');
    const c = j.candidates?.[0];
    if (!c) throw fail(j.promptFeedback?.blockReason ? 'refusal' : 'cut');
    if (c.finishReason === 'MAX_TOKENS') throw fail('cut');
    const out = (c.content?.parts || []).filter(x => x.text && !x.thought).map(x => x.text).join('');
    if (!out && c.finishReason && c.finishReason !== 'STOP') throw fail('refusal');
    return { out: parse(out), model: used, lite, cents: null };
  }
  async function askGemini(cvs, hand, signal, onModel) {
    const W = cvs[0].width, H = cvs[0].height;
    const r = await visGemini(system('gemini'), request(cvs, hand, 'gemini'), SCHEMA, signal, onModel), res = r.out;
    // boxes back from 0–1000 to the pixels of our image
    for (const it of res.items || []) { it.x0 *= W / 1000; it.x1 *= W / 1000; it.y0 *= H / 1000; it.y1 *= H / 1000; }
    res.model = r.model; res.cents = null;
    return res;
  }
  const ask = (cvs, hand, signal, onModel) => active() === 'claude' ? askClaude(cvs, hand, signal) : askGemini(cvs, hand, signal, onModel);
  // Any picture question with the connected provider, n independent answers at once (fewer if some fail, e.g. the
  // quota runs out midway; the first error if none comes back). → { outs, model, lite, cents }
  async function vision({ system: sys, parts, schema, n = 1, signal }) {
    const one = () => active() === 'claude' ? visClaude(sys, parts, schema, signal) : visGemini(sys, parts, schema, signal);
    const res = await Promise.allSettled(Array.from({ length: n }, one));
    const ok = res.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (!ok.length) throw res[0].reason;
    const cents = ok.some(o => o.cents == null) ? null : ok.reduce((s, o) => s + o.cents, 0);
    return { outs: ok.map(o => o.out), model: [...new Set(ok.map(o => o.model))].join(' / '), lite: ok.some(o => o.lite), cents };
  }

  // ---------- Bottom-up ----------
  const norm = s => String(s || '').toLowerCase().replace(/[(),.;:/-]/g, ' ').replace(/\s+/g, ' ').trim();
  // A built-in food with the same name and similar energy: its values (and its entry) are used.
  function baseMatch(name, kcal) {
    const k = norm(name), f = BASE_FOODS.find(b => norm(b.name) === k);
    return f && Math.abs(f.n.kcal - kcal) <= Math.max(25, kcal * 0.25) ? f : null;
  }
  function measure(it, W, H, ppc, src) {
    const x0 = clamp(Math.min(it.x0, it.x1), 0, W), x1 = clamp(Math.max(it.x0, it.x1), 0, W), y0 = clamp(Math.min(it.y0, it.y1), 0, H), y1 = clamp(Math.max(it.y0, it.y1), 0, H);
    const box = it.visible && x1 - x0 >= 4 && y1 - y0 >= 4 ? [x0, y0, x1, y1].map(Math.round) : null;
    let geo = null;
    if (box && ppc > 0) {
      const area = (x1 - x0) * (y1 - y0) * clamp(it.fill, 0.05, 1) / ppc ** 2, h = clamp(it.height_cm, 0.1, 20), k = SHAPE_K[it.shape] ?? 0.6, rho = clamp(it.density, 0.05, 1.4);
      const ml = area * h * k; geo = { area, h, k, ml, rho, g: ml * rho };
    }
    const ai = clamp(it.grams, 0.5, 3000);
    // The geometry counts half with the hand as ruler, less with a scale only guessed from the plate, and little where
    // it is far off the model's view (a box over other food, a height misjudged).
    let w = !geo ? 0 : src === 'hand' ? 0.5 : 0.3;
    const ratio = geo ? geo.g / ai : 1; if (ratio > 3 || ratio < 1 / 3) w *= 0.4;
    const g = clamp(geo ? Math.exp(w * Math.log(Math.max(geo.g, 0.5)) + (1 - w) * Math.log(ai)) : ai, 1, 3000);
    // relative uncertainty of the grams: the method itself, the disagreement, how sure the model is
    const u = Math.sqrt(0.12 ** 2 + (geo ? Math.log(ratio) ** 2 / 4 : 0.2 ** 2) + ({ high: 0, medium: 0.1, low: 0.25 }[it.confidence] ?? 0.1) ** 2);
    const n = { kcal: clamp(it.kcal, 0, 900), p: clamp(it.protein, 0, 100), c: clamp(it.carbs, 0, 100), f: clamp(it.fat, 0, 100), fib: clamp(it.fiber, 0, 100), sug: clamp(it.sugar, 0, 100), salt: 0 };
    const name = (LANG === 'en' ? it.name_en : it.name) || it.name || it.name_en || t('Zutat');
    const base = baseMatch(it.name, n.kcal);
    const food = base || { id: 'ai:' + norm(it.name).replace(/ /g, '-').slice(0, 40), src: 'ai', name, cat: t('Foto-Schätzung'), n };
    // A composite food (burger, sandwich …) is counted bottom-up from its ingredients: count × weight each, adjustable
    // one by one. Its weight is their sum – the geometry of a burger (an airy bun, a box around the lettuce) says little.
    const parts = (Array.isArray(it.parts) ? it.parts : []).filter(q => q && +q.count > 0 && +q.g_each > 0).map(q => {
      const qn = { kcal: clamp(q.kcal, 0, 900), p: clamp(q.protein, 0, 100), c: clamp(q.carbs, 0, 100), f: clamp(q.fat, 0, 100), fib: clamp(q.fiber, 0, 100), sug: clamp(q.sugar, 0, 100), salt: 0 };
      const qname = (LANG === 'en' ? q.name_en : q.name) || q.name || q.name_en || t('Zutat');
      const qfood = baseMatch(q.name, qn.kcal) || { id: 'ai:' + norm(q.name).replace(/ /g, '-').slice(0, 40), src: 'ai', name: qname, cat: t('Foto-Schätzung'), n: qn };
      const cnt = Math.round(clamp(q.count, 0.5, 40) * 2) / 2;
      return { name: qname, unit: String((LANG === 'en' ? q.unit_en : q.unit) || q.unit || '').slice(0, 16), cnt, each: clamp(q.g_each, 0.5, 1500), food: qfood };
    });
    if (parts.length >= 2) {
      const x = { name, box, geo, ai, u: Math.sqrt(0.15 ** 2 + ({ high: 0.05, medium: 0.12, low: 0.25 }[it.confidence] ?? 0.12) ** 2), food, parts, shape: it.shape, conf: it.confidence, on: true };
      sumParts(x); return x;
    }
    return { name, box, geo, ai, g: Math.round(g), u, food, shape: it.shape, conf: it.confidence, on: true };
  }
  const partG = q => q.cnt * q.each;
  function sumParts(x) { x.g = Math.round(x.parts.reduce((s, q) => s + partG(q), 0)); }
  // nutrition of a result row: a composite adds up its ingredients
  function itemN(x, g = x.g) {
    if (!x.parts) return nutr(x.food, g);
    const k = x.g ? g / x.g : 1, out = { kcal: 0, p: 0, c: 0, f: 0 };
    for (const q of x.parts) { const n = nutr(q.food, partG(q) * k); for (const j in out) out[j] += n[j] || 0; }
    return out;
  }
  function dishFood(x) {
    const n = Object.fromEntries(NKEYS.map(k => [k, 0]));
    for (const q of x.parts) { const v = nutr(q.food, partG(q)); for (const k of NKEYS) n[k] += v[k] || 0; }
    if (x.g) for (const k of NKEYS) n[k] = Math.round(n[k] / x.g * 1000) / 10;
    return { id: 'ai:' + norm(x.name).replace(/ /g, '-').slice(0, 40), src: 'ai', name: x.name, cat: t('Foto-Schätzung'), n };
  }
  const cntTxt = q => de(q.cnt, q.cnt % 1 ? 1 : 0);
  // the AI names the unit in the singular: "2 Scheiben", "2 slices"
  const PLURAL_U = { Scheibe: 'Scheiben', 'Hälfte': 'Hälften', Portion: 'Portionen', Kugel: 'Kugeln', Dose: 'Dosen', Flasche: 'Flaschen', Tasse: 'Tassen', Prise: 'Prisen',
    Zehe: 'Zehen', Rolle: 'Rollen', Ecke: 'Ecken', Spalte: 'Spalten', Handvoll: 'Handvoll', slice: 'slices', piece: 'pieces', leaf: 'leaves', half: 'halves', portion: 'portions',
    scoop: 'scoops', cup: 'cups', clove: 'cloves', strip: 'strips', roll: 'rolls', wedge: 'wedges', bun: 'buns', patty: 'patties', serving: 'servings', handful: 'handfuls' };
  const unitN = (u, n) => n > 1 ? PLURAL_U[u] || u : u;
  const partLabel = (cnt, unit, g) => unit ? `${de(cnt, cnt % 1 ? 1 : 0)} ${unitN(unit, cnt)} (${de(g)} g)` : `${de(g)} g`;

  // ---------- Connection ----------
  // Is the key accepted and does the provider answer? A model list request: no photo, no quota used. The key works on
  // its own – no Google or Anthropic sign-in on this device is involved.
  let pinged = null;   // { at, ok, ms, kind, msg }
  async function ping(force = false) {
    if (!force && pinged && Date.now() - pinged.at < 180000) return pinged;
    const t0 = performance.now(), p = active(), k = key();
    try {
      if (p === 'claude') await Promise.race([(async () => { try { await (await client(k)).models.list({ limit: 1 }); } catch (e) { throw claudeError(e); } })(),
        new Promise((_, rej) => setTimeout(() => rej(fail('timeout')), 15000))]);
      else await gemFetch('models?pageSize=1', k, null, null, 15000);
      pinged = { at: Date.now(), ok: true, ms: performance.now() - t0 };
    } catch (e) { pinged = { at: Date.now(), ok: false, kind: e?.kind || 'net', msg: e?.msg || '' }; }
    return pinged;
  }
  const pingText = (r, ai = aiName()) => r.ok ? t('{ai} ist bereit · antwortet in {s} s', { ai, s: de(r.ms / 1000, 1) })
    : r.kind === 'auth' ? t('Der Schlüssel wird nicht mehr angenommen – bitte neu verbinden.')
    : r.kind === 'timeout' ? t('{ai} antwortet gerade nicht – die Server sind wohl ausgelastet.', { ai })
    : r.kind === 'net' ? t('Keine Verbindung zu {ai}. Bist du online?', { ai }) : errText(r, ai);
  const LAST = 'fitscan-ms-last';
  const lastRun = r => { try { localStorage.setItem(LAST, JSON.stringify({ ...r, at: Date.now() })); } catch {} };
  const lastText = () => { let r; try { r = JSON.parse(localStorage.getItem(LAST)); } catch {} if (!r?.at) return '';
    const ago = relTime(r.at);
    return r.ok ? t('Letztes Foto {ago}: fertig nach {s} s · {m}', { ago, s: r.s, m: r.model }) : t('Letztes Foto {ago}: ohne Ergebnis nach {s} s', { ago, s: r.s }); };
  // the status line on the capture screen and in the settings: checking … → ready / the problem
  function connLine(box, force = false) {
    if (!box) return;
    const show = r => { box.className = 'ms-conn ' + (r ? (r.ok ? 'ok' : 'bad') : 'wait'); $('span', box).textContent = r ? pingText(r) : t('Verbindung zu {ai} wird geprüft …', { ai: aiName() }); };
    show(!force && pinged && Date.now() - pinged.at < 180000 ? pinged : null);
    ping(force).then(r => box.isConnected && show(r));
  }

  // ---------- Flow ----------
  let ctl = null, st = null;
  // Entry: from the + menu or the food search. Connects first if needed, then the capture screen.
  function start({ date = today(), meal = null } = {}) {
    if (!connected()) return connectSheet(() => start({ date, meal }));
    const m = meal || mealDefault(), ai = aiName();
    handModel().catch(() => {}); if (active() === 'claude') sdk().catch(() => {});   // load while the user aims the camera
    openSheet(`${sheetHead(t('Mahlzeit fotografieren'), mealName(m))}
      <button class="ms-conn wait" id="msConn"><i></i><span></span></button>
      ${artHtml()}
      <h2 class="wz-title">${t('Einfach von oben fotografieren')}</h2>
      <ol class="ms-tips"><li>${t('Den ganzen Teller von oben ins Bild nehmen')}</li><li>${t('{ai} erkennt jede Zutat und schätzt die Menge', { ai })}</li><li>${t('Du prüfst kurz und trägst alles mit einem Tipp ein')}</li></ol>
      <div class="stack"><label class="btn block big">${I('camera')}${t('Foto aufnehmen')}<input type="file" accept="image/*" capture="environment" hidden class="msFile"></label>
        <label class="btn block secondary">${I('image')}${t('Aus Fotos wählen')}<input type="file" accept="image/*" multiple hidden class="msFile"></label></div>
      <div class="ms-tip">${I('zap')}<span><b>${t('Noch genauer:')}</b> ${t('Leg eine Hand flach neben den Teller. FitScan misst sie und weiß dann, wie groß alles ist. Ohne Hand schätzt {ai} das über Teller und Besteck.', { ai })}</span></div>
      <div class="ms-tip">${I('camera')}<span><b>${t('Glas, Schüssel, hohe Portion?')}</b> ${t('Ein zweites Foto schräg von der Seite zeigt Füllstand und Höhe. Du kannst es nach der Schätzung nachreichen oder gleich mehrere Fotos auswählen – das erste ist das Hauptfoto.')}</span></div>`, sh => {
      $$('.msFile', sh).forEach(i => i.onchange = e => { const fs = [...e.target.files].slice(0, MAX_PHOTOS); e.target.value = ''; if (fs.length) { closeSheet(); analyze(fs, { date, meal: m }); } });
      const box = $('#msConn', sh); connLine(box); box.onclick = () => pinged && !pinged.ok && pinged.kind === 'auth' ? settingsSheet() : connLine(box, true);
    });
  }

  // files: the main photo first, then up to two from other angles
  async function analyze(files, { date, meal }) {
    ctl?.abort(); ctl = new AbortController(); const signal = ctl.signal, ai = aiName();
    const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'mscan', className: 'bscan ms-scan' }));
    const close = () => { ctl?.abort(); el.remove(); };
    const dots = Array.from({ length: 14 }, (_, i) => `<i style="left:${8 + Math.random() * 84}%;top:${8 + Math.random() * 84}%;animation-delay:${(i * 0.37 + Math.random() * 0.3).toFixed(2)}s"></i>`).join('');
    el.innerHTML = `<div class="ms-stage"><div class="ms-fig"><img alt=""><svg class="ms-ov"></svg>
      <div class="ms-fx" aria-hidden="true"><i class="ms-sweep"><b></b></i><span class="ms-dots">${dots}</span><i class="ms-corners"></i><i class="ms-flash"></i></div><div class="ms-thumbs"></div></div></div>
      <div class="bs-top"><button class="glass-btn" id="msClose" aria-label="${t('Schließen')}">${I('x')}</button><span></span><span style="width:42px"></span></div>
      <div class="bs-card"><span class="bs-step">${t('Foto-Schätzung')}</span>
        <ul class="ms-steps"><li id="ms1">${t('Maßstab suchen')}</li><li id="ms2">${t('{ai} erkennt die Zutaten', { ai })}</li><li id="ms3">${t('Mengen hochrechnen')}</li></ul>
        <div class="ms-err hidden" id="msErr"><p id="msErrT"></p><div class="btn-row"><button class="btn secondary" id="msAgain">${t('Neues Foto')}</button><button class="btn" id="msX">${t('Schließen')}</button><button class="btn hidden" id="msRetry">${I('repeat')}${t('Nochmal versuchen')}</button></div></div></div>`;
    $('#msClose', el).onclick = close; $('#msX', el).onclick = close;
    $('#msAgain', el).onclick = () => { close(); start({ date, meal }); };
    $('#msRetry', el).onclick = () => { close(); analyze(files, { date, meal }); };
    const step = (i, cls, label) => { const li = $('#ms' + i, el); li.className = cls; if (label) li.textContent = label; };
    const failed = (msg, retry = false) => { el.classList.remove('think'); el.classList.add('done', 'fail'); $('#msErrT', el).textContent = msg; $('#msErr', el).classList.remove('hidden'); $$('.ms-steps li.run', el).forEach(li => li.className = 'bad');
      $('#msRetry', el).classList.toggle('hidden', !retry); $('#msX', el).classList.toggle('hidden', retry); };
    let cvs; try { cvs = await Promise.all(files.map((f, i) => loadPhoto(f, i ? SIDE_EDGE : MAX_EDGE))); } catch { return failed(t('Das Foto ließ sich nicht öffnen.')); }
    const cv = cvs[0], W = cv.width, H = cv.height, img = $('.ms-fig img', el), ov = $('.ms-ov', el), thumbs = cvs.slice(1).map(thumb);
    img.src = cv.toDataURL('image/jpeg', 0.8); ov.setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('.ms-thumbs', el).innerHTML = thumbs.map(s => `<img src="${s}" alt="">`).join('');
    const fit = () => { const stg = $('.ms-stage', el), k = Math.min(stg.clientWidth / W, stg.clientHeight / H); Object.assign($('.ms-fig', el).style, { width: W * k + 'px', height: H * k + 'px' }); };
    fit(); addEventListener('resize', fit, { once: true });

    step(1, 'run');
    const hand = await findHand(cv);
    if (signal.aborted) return;
    if (hand) { ov.innerHTML = handSvg(hand, W, H); step(1, 'ok', t('Hand erkannt · 1 cm ≈ {p} px', { p: de(hand.ppc, 0) })); }
    else step(1, 'warn', t('Keine Hand gefunden – {ai} schätzt den Maßstab', { ai }));

    step(2, 'run', cvs.length > 1 ? t('{ai} wertet {n} Fotos aus', { ai, n: cvs.length }) : ''); el.classList.add('think');
    const t0 = Date.now(), li2 = $('#ms2', el); let who = li2.textContent;
    const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); li2.textContent = s >= 6 ? `${who} · ${s} s` : who; }, 1000);
    const onModel = m => { who = t('{m} springt ein', { m }); li2.textContent = who; };
    let out;
    try { out = await ask(cvs, hand, signal, onModel); }
    catch (e) { if (signal.aborted) return; lastRun({ ok: false, s: Math.round((Date.now() - t0) / 1000), kind: e.kind || 'net' }); pinged = null; return failed(errText(e, ai), ['timeout', 'net', 'http', 'cut', 'rate', 'quota'].includes(e.kind)); }
    finally { clearInterval(tick); }
    if (!out.is_food || !out.items?.length) { step(2, 'bad'); return failed(out.note || t('Auf dem Foto ist kein Essen zu erkennen.')); }
    step(2, 'ok', t('{n} Zutaten erkannt', { n: out.items.length }));

    step(3, 'run');
    const ppc = hand?.ppc || clamp(out.px_per_cm, 0, 500), src = hand ? 'hand' : ppc ? 'plate' : null;
    const items = out.items.map(it => measure(it, W, H, ppc, src)).filter(x => x.g >= 1);
    st = { W, H, img: img.src, files, thumbs, hand, ppc, src, items, date, meal, ai, model: out.model || '', dish: (LANG === 'en' ? out.dish_en : out.dish) || out.dish || '', note: out.note || '', cents: out.cents, whole: localStorage.getItem('fitscan-ms-whole') === '1', open: new Set(items.map((x, i) => x.parts ? i : -1).filter(i => i >= 0)) };
    lastRun({ ok: true, s: Math.round((Date.now() - t0) / 1000), model: out.model || ai });
    ov.insertAdjacentHTML('beforeend', boxesSvg(items, W));
    step(3, 'ok'); el.classList.remove('think'); el.classList.add('done');
    setTimeout(() => { el.remove(); resultSheet(); }, 900);
  }

  function errText(e, ai = aiName()) {
    switch (e?.kind) {
      case 'refusal': return t('{ai} hat dieses Foto nicht ausgewertet. Versuch es mit einem anderen Foto.', { ai });
      case 'cut': return t('Die Antwort von {ai} war unvollständig. Bitte noch einmal versuchen.', { ai });
      case 'auth': return t('Dein {ai}-Schlüssel funktioniert nicht mehr. Verbinde FitScan unter Profil › Einstellungen › KI-Fotoanalyse neu.', { ai });
      case 'rate': return t('Zu viele Anfragen in kurzer Zeit. Warte einen Moment und versuch es noch einmal.');
      case 'quota': return t('Die kostenlosen Anfragen sind gerade aufgebraucht. Versuch es in einer Minute noch einmal – ist das Tageskontingent leer, geht es morgen früh wieder.');
      case 'credit': return t('Dein Claude-Konto hat kein Guthaben. Kostenlos geht es mit Google Gemini – unter Profil › Einstellungen › KI-Fotoanalyse.');
      case 'bad': case 'model': return t('{ai} meldet: {m}', { ai, m: e.msg || e.message });
      case 'http': return e.status >= 500 && e.status !== 501
        ? t('{ai} ist gerade überlastet ({s}) – an deinem Foto liegt es nicht. Meist klappt es nach ein, zwei Minuten wieder.', { ai, s: e.status })
        : t('{ai} ist gerade nicht erreichbar ({s}). Bitte gleich noch einmal versuchen.', { ai, s: e.status || '–' });
      case 'timeout': return t('{ai} hat nicht rechtzeitig geantwortet – die Server sind wohl gerade ausgelastet. Versuch es gleich noch einmal.', { ai });
      default: return t('Keine Verbindung zu {ai}. Bist du online?', { ai });
    }
  }

  // ---------- Result ----------
  function totals() {
    const on = st.items.filter(x => x.on), tot = { kcal: 0, p: 0, c: 0, f: 0 }; let v = 0;
    for (const x of on) { const n = itemN(x); for (const k in tot) tot[k] += n[k]; v += (n.kcal * x.u) ** 2; }
    return { ...tot, sd: Math.sqrt(v), n: on.length };
  }
  const calc = x => x.parts ? x.parts.filter(q => q.cnt > 0).map(q => `${cntTxt(q)}× ${esc(q.name)}`).join(' · ')
    : (st.ai ||= aiName(), x.geo)
    ? t('{a} cm² × {h} cm ({s}) × {r} g/ml = {g} g · {ai} {c} g', { a: de(x.geo.area, 0), h: de(x.geo.h, 1), s: t(SHAPE_L[x.shape] || x.shape), r: de(x.geo.rho, 2), g: de(x.geo.g, 0), ai: st.ai, c: de(x.ai, 0) })
    : x.box ? t('{ai} schätzt {c} g', { ai: st.ai, c: de(x.ai, 0) }) : t('Nicht sichtbar · {ai} schätzt {c} g', { ai: st.ai, c: de(x.ai, 0) });
  function resultSheet() {
    const tt = totals(), scale = st.src === 'hand' ? `${I('check')}${t('Hand als Maßstab')}` : st.src ? t('Maßstab aus Teller geschätzt') : t('Ohne Maßstab');
    const cost = st.cents != null ? t('≈ {c} Cent', { c: de(Math.max(0.1, st.cents), st.cents < 1 ? 1 : 0) }) : st.model ? t('Kostenlos · {m}', { m: st.model }) : '';
    openSheet(`${sheetHead(esc(st.dish || t('Mahlzeit')), t('Foto-Schätzung'))}
      <div class="ms-photo"><img src="${st.img}" alt=""><svg class="ms-ov" viewBox="0 0 ${st.W} ${st.H}">${boxesSvg(st.items, st.W)}</svg>${st.thumbs.length ? `<div class="ms-thumbs">${st.thumbs.map(s => `<img src="${s}" alt="">`).join('')}</div>` : ''}</div>
      <div class="ms-total"><div><b>${de(tt.kcal)}</b><span>kcal</span><span class="pm">± ${de(Math.max(10, Math.round(tt.sd / 10) * 10))}</span></div>
        <div class="ms-mac">${MACROS.map(([k, l]) => `<span><i style="background:var(--${k})"></i>${t(l)} <b>${r0(tt[k])} g</b></span>`).join('')}</div></div>
      <div class="ms-meta"><span class="pill${st.src === 'hand' ? ' good' : ''}">${scale}</span>${st.files.length > 1 ? `<span class="pill good">${I('camera')}${t('{n} Fotos', { n: st.files.length })}</span>` : ''}${cost ? `<span class="pill">${esc(cost)}</span>` : ''}</div>
      ${st.note ? `<p class="hint">${esc(st.note)}</p>` : ''}
      ${st.files.length < MAX_PHOTOS ? `<label class="ms-angle"><span class="row-ic">${I('camera')}</span><span class="grow"><span class="nm">${st.files.length > 1 ? t('Noch ein Foto aus anderem Winkel') : t('Foto aus anderem Winkel')}</span><span class="sub">${t('Zeigt Füllstand und Höhe – {ai} schätzt dann neu', { ai: st.ai || aiName() })}</span></span>${I('plus', 'ms-angle-p')}<input type="file" accept="image/*" hidden id="msAngle"></label>` : ''}
      <div class="card list">${st.items.map((x, i) => {
        const open = x.parts && st.open.has(i);
        const head = `<div class="row-item ms-it${x.on ? '' : ' off'}${x.parts ? ' ms-comp' : ''}" data-i="${i}">
        <span class="ms-num" style="background:${COLORS[i % COLORS.length]}">${i + 1}</span>
        <span class="grow"${x.parts ? ` data-x="${i}" role="button" aria-expanded="${open}"` : ''}><span class="nm">${esc(x.name)}${x.parts ? `<span class="ms-chev${open ? ' up' : ''}">${I('chevR')}</span>` : ''}</span><span class="sub">${open && x.on ? t('{n} Zutaten', { n: x.parts.length }) : calc(x)}</span></span>
        <button class="ms-g" data-g="${i}">${de(x.g)} g</button><span class="ms-kc">${de(itemN(x).kcal)}<small> kcal</small></span>
        <button class="icon-plain ms-rm" data-rm="${i}" aria-label="${x.on ? t('Entfernen') : t('Wieder aufnehmen')}">${I(x.on ? 'x' : 'undo')}</button></div>`;
        if (!open || !x.on) return head;
        // the ingredients, bottom-up: − count + · weight (tap to type it) · kcal
        return head + `<div class="ms-parts">${x.parts.map((q, j) => `<div class="ms-pt${q.cnt ? '' : ' off'}">
          <span class="grow"><span class="nm">${esc(q.name)}</span><span class="sub">${q.unit ? `${cntTxt(q)} ${esc(unitN(q.unit, q.cnt))} × ` : `${cntTxt(q)} × `}${de(q.each, q.each < 10 ? 1 : 0)} g</span></span>
          <span class="ms-step"><button data-pm="${i}:${j}:-1" aria-label="${t('Weniger')}">${I('minus')}</button><b>${cntTxt(q)}</b><button data-pm="${i}:${j}:1" aria-label="${t('Mehr')}">${I('plus')}</button></span>
          <button class="ms-g" data-pg="${i}:${j}">${de(partG(q))} g</button><span class="ms-kc">${de(nutr(q.food, partG(q)).kcal)}</span></div>`).join('')}</div>`;
      }).join('')}</div>
      ${st.items.some(x => x.parts) ? `<div class="ms-how"><span>${t('Gerichte eintragen als')}</span>${seg('msHow', [['parts', t('Einzelne Zutaten')], ['whole', t('Ganzes Gericht')]], st.whole ? 'whole' : 'parts', 'sm')}</div>
      <p class="hint">${st.whole ? t('Gerichte wie Burger landen als ein Eintrag im Tagebuch, mit den Werten der Zutaten oben. Andere Lebensmittel einzeln.')
        : t('Gerichte wie Burger sind in ihre Zutaten zerlegt: Stück mit − und + ändern, Gewicht antippen. Jede Zutat landet einzeln im Tagebuch.')}</p>`
        : `<p class="hint">${t('Tippe auf eine Menge, um sie zu ändern. Jede Zutat landet einzeln im Tagebuch.')}</p>`}
      ${seg('msMeal', MEALS.map(([k]) => [k, mealName(k)]), st.meal, 'sm ms-meals')}
      <div class="stack"><button class="btn block big" id="msAdd"${tt.n ? '' : ' disabled'}>${t('{n} kcal eintragen', { n: de(tt.kcal) })}</button></div>`, sh => {
      bindSeg(sh, 'msMeal', m => { st.meal = m; });
      if ($('#msAngle', sh)) $('#msAngle', sh).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { closeSheet(); analyze([...st.files, f], { date: st.date, meal: st.meal }); } };
      if ($('#msHow', sh)) bindSeg(sh, 'msHow', k => { st.whole = k === 'whole'; try { localStorage.setItem('fitscan-ms-whole', st.whole ? '1' : ''); } catch {} resultSheet(); });
      $$('[data-g]', sh).forEach(b => b.onclick = () => { const x = st.items[+b.dataset.g];
        numPad({ title: x.name, value: x.g, unit: 'g', step: 10, min: 1, max: 3000, digits: 4, info: v => `${de(itemN(x, v).kcal)} kcal`,
          onDone: v => { if (x.parts) { const k = x.g ? v / x.g : 1; x.parts.forEach(q => q.each *= k); sumParts(x); } else x.g = v; x.u = Math.min(x.u, 0.1); x.on = true; resultSheet(); } }); });
      $$('[data-x]', sh).forEach(b => b.onclick = () => { const i = +b.dataset.x; st.open.has(i) ? st.open.delete(i) : st.open.add(i); resultSheet(); });
      $$('[data-pm]', sh).forEach(b => b.onclick = () => { const [i, j, d] = b.dataset.pm.split(':').map(Number), x = st.items[i], q = x.parts[j];
        q.cnt = Math.max(0, q.cnt % 1 ? (d > 0 ? Math.ceil(q.cnt) : Math.floor(q.cnt)) : q.cnt + d); sumParts(x); x.u = Math.min(x.u, 0.1); resultSheet(); });
      $$('[data-pg]', sh).forEach(b => b.onclick = () => { const [i, j] = b.dataset.pg.split(':').map(Number), x = st.items[i], q = x.parts[j];
        numPad({ title: q.name, value: partG(q), unit: 'g', step: 5, min: 0, max: 2000, digits: 4, info: v => `${de(nutr(q.food, v).kcal)} kcal`,
          onDone: v => { if (!v) q.cnt = 0; else { q.cnt ||= 1; q.each = v / q.cnt; } sumParts(x); x.u = Math.min(x.u, 0.1); resultSheet(); } }); });
      $$('[data-rm]', sh).forEach(b => b.onclick = () => { const x = st.items[+b.dataset.rm]; x.on = !x.on; resultSheet(); });
      $('#msAdd', sh).onclick = add;
    }, { keepScroll: true });
  }
  function add() {
    const { date, meal } = st, rows = [];
    for (const x of st.items.filter(x => x.on && x.g > 0)) {
      if (!x.parts) { rows.push({ food: x.food, g: x.g, cnt: 0, unit: '' }); continue; }
      if (st.whole) { rows.push({ food: dishFood(x), g: x.g, cnt: 0, unit: '' }); continue; }
      for (const q of x.parts.filter(q => q.cnt > 0)) {
        const same = rows.find(r => r.food.id === q.food.id && r.unit === q.unit && r.part);
        if (same) { same.g += partG(q); same.cnt += q.cnt; } else rows.push({ food: q.food, g: partG(q), cnt: q.cnt, unit: q.unit, part: true });
      }
    }
    const added = rows.map(r => { const g = Math.round(r.g); return addEntry(r.food, g, r.part ? partLabel(r.cnt, r.unit, g) : `${de(g)} g`, meal, date, { ai: 1 }); });
    const kcal = added.reduce((s, e) => s + nutr(e.food, e.g).kcal, 0);
    closeSheet(); go('diary', { date });
    undoable(t('{n} kcal zu {m} hinzugefügt', { n: de(kcal), m: mealName(meal) }), () => { S.entries[date] = (S.entries[date] || []).filter(e => !added.includes(e)); save(); rerender(); });
  }

  // ---------- Drawing ----------
  // a small square preview of an extra photo
  function thumb(cv) {
    const s = 160, c = document.createElement('canvas'), k = s / Math.min(cv.width, cv.height); c.width = c.height = s;
    c.getContext('2d').drawImage(cv, (s - cv.width * k) / 2, (s - cv.height * k) / 2, cv.width * k, cv.height * k);
    return c.toDataURL('image/jpeg', 0.8);
  }
  function boxesSvg(items, W) {
    const sw = Math.max(2, W / 260), fs = Math.max(14, W / 34);
    return items.map((x, i) => {
      if (!x.box) return '';
      const [x0, y0, x1, y1] = x.box, c = COLORS[i % COLORS.length], r = fs * 0.75;
      return `<g class="ms-b${x.on ? '' : ' off'}" style="animation-delay:${i * 0.12}s"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${sw * 5}" fill="${c}22" stroke="${c}" stroke-width="${sw}"/>
        <circle cx="${x0 + r}" cy="${y0 + r}" r="${r}" fill="${c}"/><text x="${x0 + r}" y="${y0 + r}" fill="#fff" font-size="${fs}" font-weight="800" text-anchor="middle" dominant-baseline="central">${i + 1}</text></g>`;
    }).join('');
  }
  function handSvg(h, W, H) {
    const p = h.pts, sw = Math.max(2, W / 320), ref = handRef(), fs = Math.max(13, W / 40);
    const ln = ([a, b], cls, d) => { const l = Math.hypot(p[b].x - p[a].x, p[b].y - p[a].y).toFixed(1);
      return `<line class="${cls}" x1="${p[a].x}" y1="${p[a].y}" x2="${p[b].x}" y2="${p[b].y}" stroke-width="${sw}" style="--l:${l};animation-delay:${d}s"/>`; };
    const lab = (a, b, cm, d) => { const txt = `${de(cm, 1)} cm`, w = fs * 0.62 * txt.length + fs * 0.9, h = fs * 1.5;
      const dx = p[a].x - p[b].x, dy = p[a].y - p[b].y, n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
      const off = Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2 + fs * 0.6;
      const x = clamp(p[a].x + ux * off, w / 2 + 4, W - w / 2 - 4), y = clamp(p[a].y + uy * off, h / 2 + 4, H - h / 2 - 4);
      return `<g class="ms-hl" style="animation-delay:${d}s"><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}"/><text x="${x}" y="${y}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${txt}</text></g>`; };
    return `<g class="ms-hand">${HAND_EDGES.map((e, i) => ln(e, 'ms-hb', (i * 0.035).toFixed(3))).join('')}${ln([0, 9], 'ms-hm', 0.8)}${ln([5, 17], 'ms-hm', 1)}
      ${p.map((q, i) => `<circle cx="${q.x}" cy="${q.y}" r="${sw * 1.6}" style="animation-delay:${(i * 0.03).toFixed(2)}s"/>`).join('')}${lab(0, 9, ref.len, 1.25)}${lab(17, 5, ref.wid, 1.4)}</g>`;
  }
  // The start screen's picture, in the style of the import guide: a phone over a plate, a scan beam, then each part of the
  // meal with its amount, then the total. Plain HTML/CSS, the loop stops with reduced motion.
  const artHtml = () => `<div class="pc-art ms-art2" aria-hidden="true">
    <div class="mx-ph"><div class="mx-scr"><i class="mx-plate"><i class="mx-rice"></i><i class="mx-meat"></i><i class="mx-veg"><b></b><b></b><b></b><b></b></i></i>
      <i class="mx-corner"></i><i class="mx-beam"></i></div></div>
    <span class="mx-tag t1"><i style="background:#e8dcc0"></i>${t('Reis')}<b>180 g</b></span>
    <span class="mx-tag t2"><i style="background:#c98a4f"></i>${t('Hähnchen')}<b>150 g</b></span>
    <span class="mx-tag t3"><i style="background:#43a047"></i>${t('Brokkoli')}<b>90 g</b></span>
    <span class="mx-sum">${I('sparkle')}≈ 520 kcal</span></div>`;

  // ---------- Connecting the user's own account ----------
  const fact = (ic, nm, sub) => `<div class="row-item"><span class="row-ic">${I(ic)}</span><span class="grow"><span class="nm">${nm}</span><span class="sub">${sub}</span></span></div>`;
  const looksLike = (p, v) => p === 'claude' ? /^sk-ant-[\w-]{20,}$/.test(v) : /^[\w.-]{30,}$/.test(v) && !v.startsWith('sk-ant-');
  function connectSheet(next, step = 0, p = 'gemini', ctx = 'meal') {
    const P = PROV[p], ai = P.name, body = ctx === 'body', food = ctx === 'food';
    const title = body ? t('KI-Blick für Körperfett') : food ? t('Mit KI nachschlagen') : t('Mahlzeit per Foto');
    if (step === 0 && (body || food)) {
      const facts = (body ? fact('sparkle', t('Sieht, was die Maße nicht sehen'), t('Ob unter deiner Taille Muskeln oder Fett sind. FitScan verrechnet das mit der Kamera-Messung.'))
          : fact('sparkle', t('Auch was nicht in der Bibliothek steht'), t('{ai} kennt typische Produkte, Süßigkeiten und Gerichte und schätzt Nährwerte und eine übliche Portion.', { ai })))
        + (p === 'gemini' ? fact('user', t('Kostenlos mit deinem Google-Konto'), t('Ohne Kreditkarte. Dieselbe Verbindung nutzt auch „Mahlzeit per Foto“.'))
          : fact('user', t('Dein eigenes Claude-Konto'), body ? t('Eine Einschätzung kostet etwa 5–10 Cent. Dieselbe Verbindung nutzt auch „Mahlzeit per Foto“.') : t('Eine Suche kostet etwa 1–3 Cent. Dieselbe Verbindung nutzt auch „Mahlzeit per Foto“.')))
        + (body ? fact('check', t('Anonym und nur nach deinem Okay'), t('Vor dem Senden siehst du die Bilder: ohne Kopf, ohne Hintergrund, Intimbereich abgedeckt. FitScan speichert sie nicht.'))
          : fact('check', t('Nur dein Suchbegriff'), t('Gesendet wird nur, was du eingetippt hast – kein Foto, keine anderen Daten.')));
      openSheet(`${sheetHead(title, p === 'gemini' ? t('Kostenlos mit Google Gemini') : t('Mit deinem Claude-Konto'))}
        <div class="ms-conn" aria-hidden="true"><span class="ms-logo fs">${I(body ? 'person' : 'search')}</span><i class="ms-link"></i><span class="ms-logo ${p === 'gemini' ? 'gm' : 'cl'}">${I('sparkle')}</span></div>
        <h2 class="wz-title">${body ? t('Muskeln oder Fett?') : t('Kennt fast jedes Lebensmittel')}</h2>
        <div class="card list ms-facts">${facts}</div>
        <div class="stack"><a class="btn block big" id="msKeyNew" href="${P.keysUrl}" target="_blank" rel="noopener">${t('Verbinden')}</a>
          <button class="btn block plain" id="msHave">${t('Ich habe schon einen Schlüssel')}</button></div>
        <p class="hint ms-other"><button class="link" id="msOther">${p === 'gemini' ? t('Lieber Claude nutzen (kostet pro Anfrage)') : t('Lieber kostenlos mit Google Gemini')}</button></p>`, sh => {
        $('#msKeyNew', sh).onclick = () => setTimeout(() => connectSheet(next, 1, p, ctx), 300);
        $('#msHave', sh).onclick = () => connectSheet(next, 1, p, ctx);
        $('#msOther', sh).onclick = () => connectSheet(next, 0, p === 'gemini' ? 'claude' : 'gemini', ctx);
      });
      return;
    }
    if (step === 0) {
      const facts = p === 'gemini'
        ? fact('sparkle', t('Jede Zutat einzeln'), t('{ai} erkennt, was auf dem Teller liegt. FitScan rechnet die Menge über deine Hand als Maßstab hoch.', { ai }))
          + fact('user', t('Kostenlos mit deinem Google-Konto'), t('Jede Person nutzt ihr eigenes Konto, ohne Kreditkarte. Etwa 20 Fotos am Tag mit der besten Erkennung, danach mit einer einfacheren.'))
          + fact('check', t('Was mit dem Foto passiert'), t('Das Foto geht direkt an Google, nicht über FitScan, und erscheint nicht als Chat. In der EU nutzt Google es auch kostenlos nicht zum Trainieren und speichert es nur begrenzte Zeit, um Missbrauch zu erkennen (außerhalb der EU darf Google es im kostenlosen Tarif zum Verbessern nutzen). FitScan speichert kein Foto.'))
        : fact('sparkle', t('Jede Zutat einzeln'), t('{ai} erkennt, was auf dem Teller liegt. FitScan rechnet die Menge über deine Hand als Maßstab hoch.', { ai }))
          + fact('user', t('Dein eigenes Claude-Konto'), t('Jede Person nutzt ihr eigenes Konto. Ein Foto kostet etwa 3–6 Cent. Mit Claude Max sind jeden Monat 100 $ Guthaben dabei.'))
          + fact('check', t('Kein Chat, nichts bleibt liegen'), t('Das Foto geht direkt an Claude, erscheint nicht in deinen Chats und wird nach spätestens 30 Tagen gelöscht. FitScan speichert kein Foto.'));
      openSheet(`${sheetHead(t('Mahlzeit per Foto'), p === 'gemini' ? t('Kostenlos mit Google Gemini') : t('Mit deinem Claude-Konto'))}
        <div class="ms-conn" aria-hidden="true"><span class="ms-logo fs">${I('camera')}</span><i class="ms-link"></i><span class="ms-logo ${p === 'gemini' ? 'gm' : 'cl'}">${I('sparkle')}</span></div>
        <h2 class="wz-title">${t('Fotografieren statt suchen')}</h2>
        <div class="card list ms-facts">${facts}</div>
        <div class="stack"><a class="btn block big" id="msKeyNew" href="${P.keysUrl}" target="_blank" rel="noopener">${t('Verbinden')}</a>
          <button class="btn block plain" id="msHave">${t('Ich habe schon einen Schlüssel')}</button></div>
        <p class="hint ms-other"><button class="link" id="msOther">${p === 'gemini' ? t('Lieber Claude nutzen (kostet pro Foto)') : t('Lieber kostenlos mit Google Gemini')}</button></p>`, sh => {
        $('#msKeyNew', sh).onclick = () => setTimeout(() => connectSheet(next, 1, p, ctx), 300);
        $('#msHave', sh).onclick = () => connectSheet(next, 1, p, ctx);
        $('#msOther', sh).onclick = () => connectSheet(next, 0, p === 'gemini' ? 'claude' : 'gemini', ctx);
      });
      return;
    }
    const tips = p === 'gemini'
      ? [t('Mit deinem Google-Konto anmelden'), t('„API-Schlüssel erstellen“ tippen (englisch „Create API key“), dann kopieren'), t('Zurück in FitScan auf „Einfügen“ tippen')]
      : [t('Bei Claude anmelden – mit derselben E-Mail wie dein Abo'), t('„Create Key“ tippen, Name „FitScan“, dann kopieren'), t('Zurück in FitScan auf „Einfügen“ tippen')];
    openSheet(`${guideHead(title, t('Noch ein Schritt'))}
      <h2 class="wz-title">${t('Schlüssel einfügen')}</h2>
      <ol class="ms-tips">${tips.map(x => `<li>${x}</li>`).join('')}</ol>
      <div class="stack"><button class="btn block big" id="msPaste">${I('download')}${t('Einfügen')}</button>
        <label class="field-in ms-keyin"><input id="msKey" type="password" placeholder="${p === 'claude' ? 'sk-ant-…' : t('API-Schlüssel')}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></label>
        <p class="ms-kmsg" id="msKMsg"></p>
        <a class="btn block secondary" href="${P.keysUrl}" target="_blank" rel="noopener">${t('Schlüssel-Seite öffnen')}</a></div>
      ${p === 'claude' ? `<p class="hint">${t('Claude Max, Ultra oder Team? Einmal auf claude.ai unter Einstellungen › Abrechnung das monatliche API-Guthaben mit deinem Konto verknüpfen – dann zahlst du nichts extra.')} <a href="${CREDITS_URL}" target="_blank" rel="noopener">${t('Öffnen')}</a></p>` : ''}
      <p class="hint">${t('Der Schlüssel bleibt nur auf diesem Gerät und kommt in kein Backup.')}</p>`, sh => {
      $('#gBack', sh).onclick = () => connectSheet(next, 0, p, ctx);
      const inp = $('#msKey', sh), msg = (s, cls = '') => { const m = $('#msKMsg', sh); m.textContent = s; m.className = 'ms-kmsg ' + cls; };
      let busy = false;
      const tryKey = async v => {
        v = String(v || '').trim(); if (!v || busy) return;
        // a Claude key pasted on the Gemini page (or the other way round) connects what it is
        const q = v.startsWith('sk-ant-') ? 'claude' : p === 'claude' && looksLike('gemini', v) ? 'gemini' : p, qa = PROV[q].name;
        if (!looksLike(q, v)) return msg(q === 'claude' ? t('Das sieht nicht wie ein Claude-Schlüssel aus (er beginnt mit sk-ant-).') : t('Das sieht nicht wie ein API-Schlüssel aus. Bitte neu kopieren.'), 'bad');
        busy = true; msg(t('Wird geprüft …'));
        try { if (q === 'claude') { try { await (await client(v)).models.list({ limit: 1 }); } catch (e) { throw claudeError(e); } } else await gemFetch('models?pageSize=1', v); pinged = null; }
        catch (e) {
          busy = false;
          return msg(e?.kind === 'auth' ? t('Dieser Schlüssel wird nicht angenommen. Bitte neu kopieren.') + (e.msg ? ` (${e.msg})` : '')
            : e?.kind === 'net' || !e?.kind ? t('Keine Verbindung zu {ai}. Bist du online?', { ai: qa }) : t('{ai} meldet: {m}', { ai: qa, m: e.msg || e.status || e.message }), 'bad');
        }
        setKey(q, v); msg(t('Verbunden'), 'ok'); inp.value = '';
        setTimeout(() => { busy = false; if (next) next(); else { closeSheet(); toast(t('Mit {ai} verbunden', { ai: qa })); if (ui.tab === 'profile' || ui.tab === 'settings') rerender(); } }, 700);
      };
      $('#msPaste', sh).onclick = async () => {
        try { const v = await navigator.clipboard.readText(); inp.value = v.trim(); tryKey(v); }
        catch { inp.focus(); msg(t('Halte das Feld gedrückt und wähle „Einfügen“.')); }
      };
      inp.oninput = () => { const v = inp.value.trim(); if (looksLike('claude', v) || looksLike('gemini', v)) tryKey(v); };
      inp.onkeydown = e => { if (e.key === 'Enter') tryKey(inp.value); };
    });
  }
  // For the setup wizard: check a pasted key and keep it. null when it works, else what went wrong.
  async function useKey(v) {
    v = String(v || '').trim(); const q = v.startsWith('sk-ant-') ? 'claude' : 'gemini', qa = PROV[q].name;
    if (!looksLike(q, v)) return t('Das sieht nicht wie ein API-Schlüssel aus. Bitte neu kopieren.');
    try { if (q === 'claude') { try { await (await client(v)).models.list({ limit: 1 }); } catch (e) { throw claudeError(e); } } else await gemFetch('models?pageSize=1', v); pinged = null; }
    catch (e) { return e?.kind === 'auth' ? t('Dieser Schlüssel wird nicht angenommen. Bitte neu kopieren.') : t('Keine Verbindung zu {ai}. Bist du online?', { ai: qa }); }
    setKey(q, v); return null;
  }
  // Profile › Mahlzeit per Foto
  function settingsSheet() {
    if (!connected()) return connectSheet(null);
    const p = active(), P = PROV[p], k = key(), ai = P.name;
    const row = (href, ic, nm, sub, id = '') => `<${href ? `a href="${href}" target="_blank" rel="noopener"` : `button${id ? ` id="${id}"` : ''}`} class="row-item nav"><span class="row-ic">${I(ic)}</span><span class="grow"><span class="nm">${nm}</span><span class="sub">${sub}</span></span>${I('chevR', 'chev')}</${href ? 'a' : 'button'}>`;
    openSheet(`${sheetHead(t('KI-Fotoanalyse'), t('Mit {ai} verbunden', { ai }))}
      <button class="ms-conn wait" id="msConn"><i></i><span></span></button>
      ${lastText() ? `<p class="hint ms-last">${esc(lastText())}</p>` : ''}
      <div class="card list"><div class="row-item"><span class="row-ic">${I('check')}</span><span class="grow"><span class="nm">${t('Schlüssel')}</span><span class="sub">${esc(k.slice(0, 8))}…${esc(k.slice(-4))}</span></span></div>
        <button class="row-item nav" id="msPing"><span class="row-ic">${I('repeat')}</span><span class="grow"><span class="nm">${t('Verbindung prüfen')}</span><span class="sub">${t('Fragt kurz bei {ai} nach – kostet kein Foto aus dem Kontingent', { ai })}</span></span></button>
        ${p === 'gemini' ? row(P.usageUrl, 'chart', t('Kontingent ansehen'), t('Wie viele Fotos heute noch kostenlos gehen – in Google AI Studio'))
          : row(P.usageUrl, 'chart', t('Verbrauch ansehen'), t('Kosten in deinem Claude-Konto')) + row(CREDITS_URL, 'star', t('Guthaben aus dem Abo'), t('Max, Ultra und Team: monatliches API-Guthaben verknüpfen'))
            + row('', 'sparkle', t('Kostenlos mit Google Gemini'), t('Zu Gemini wechseln – ohne Kosten'), 'msGem')}</div>
      <p class="hint">${t('Für „Mahlzeit per Foto“ und den KI-Blick beim Körperfett.')} ${p === 'gemini' ? t('Fotos gehen direkt an Google, nicht über FitScan, und erscheinen nicht als Chat. In der EU nutzt Google sie auch kostenlos nicht zum Trainieren und speichert sie nur begrenzte Zeit, um Missbrauch zu erkennen (außerhalb der EU darf Google sie im kostenlosen Tarif zum Verbessern nutzen). FitScan speichert kein Foto.')
        : t('Fotos gehen direkt an Claude, erscheinen nicht in deinen Chats und werden nach spätestens 30 Tagen gelöscht. FitScan speichert kein Foto.')}</p>
      <div class="card list"><button class="row-item danger-row" id="msOff">${t('Verbindung trennen')}</button></div>`, sh => {
      if ($('#msGem', sh)) $('#msGem', sh).onclick = () => connectSheet(null, 0, 'gemini');
      connLine($('#msConn', sh)); $('#msConn', sh).onclick = $('#msPing', sh).onclick = () => connLine($('#msConn', sh), true);
      $('#msOff', sh).onclick = () => { for (const q in PROV) localStorage.removeItem(PROV[q].key); closeSheet(); toast(t('Verbindung getrennt')); if (ui.tab === 'profile' || ui.tab === 'settings') rerender(); };
    });
  }

  return { start, connected, status, connectSheet, settingsSheet, useKey, vision, errText, photo: loadPhoto, provider: active, name: () => aiName(), _measure: measure, _findHand: findHand, _handRef: handRef, _set: s => { st = s; resultSheet(); }, _gem: gemFetch, _ping: ping };
})();
