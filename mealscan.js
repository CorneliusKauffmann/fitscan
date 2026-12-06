'use strict';
/* FitScan – meal photo: the calories of a plate from one photo.
   Two estimates meet. Claude (through the user's own Claude account) names every part of the meal, marks where it
   lies on the photo and judges its weight from experience. FitScan measures the same parts bottom-up: the hand lying
   next to the plate gives the scale (MediaPipe Hand Landmarker, on the device, sized by the body height in the
   profile); the area Claude marks × its height × a shape factor gives the volume, × density the grams, × energy per
   100 g the calories. The two weights are combined; where they disagree, the range widens.
   The photo goes from the phone straight to Anthropic's API – it is no chat, Anthropic deletes it within 30 days –
   and FitScan keeps none. The key stays on this device, apart from the diary (never in a backup). */
const MS = (() => {
  const KEY = 'fitscan-claude-key';
  const MODEL = 'claude-opus-5-5', PRICE = { in: 4, out: 20 };   // US$ per million tokens
  const KEYS_URL = 'https://platform.claude.com/settings/keys', USAGE_URL = 'https://platform.claude.com/usage', CREDITS_URL = 'https://claude.ai/settings/billing';
  // Long edge sent: inside the model's image limits, so Claude sees the photo pixel for pixel and its boxes fit ours.
  const MAX_EDGE = 1568;
  const COLORS = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#84cc16'];
  // volume = top area × height × k: a layer fills its outline, a heap is about half a cylinder (spherical cap),
  // a rounded piece two thirds (half ellipsoid), a loose pile has air in it, a glass is nearly a cylinder.
  const SHAPE_K = { flat: 1, piece: 0.67, mound: 0.5, bowl: 0.5, loose: 0.55, cylinder: 0.95 };
  const SHAPE_L = { flat: 'Schicht', piece: 'Stück', mound: 'Haufen', bowl: 'Schale', loose: 'locker', cylinder: 'Glas' };
  const HAND_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

  const key = () => localStorage.getItem(KEY) || '';
  const connected = () => !!key();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, +x || 0));
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.appendChild(s); });
  const abs = f => new URL(f, location.href).href;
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
  function loadPhoto(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  // ---------- Claude ----------
  const NUM = { type: 'number' }, INT = { type: 'integer' }, STR = { type: 'string' }, BOOL = { type: 'boolean' };
  const obj = props => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
  const SCHEMA = obj({
    is_food: BOOL, note: STR, dish: STR, dish_en: STR, px_per_cm: NUM,
    items: { type: 'array', items: obj({
      name: STR, name_en: STR, x0: INT, y0: INT, x1: INT, y1: INT, fill: NUM, height_cm: NUM,
      shape: { type: 'string', enum: Object.keys(SHAPE_K) }, density: NUM, visible: BOOL, grams: NUM,
      kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fiber: NUM, sugar: NUM,
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    }) },
  });
  const SYSTEM = `You measure the food in a single photo for a calorie tracker. The app computes each item's weight bottom-up from your geometry (top area × height × shape factor × density) and combines it with your own weight estimate, so be precise about both.

Coordinates: pixels of the image exactly as given (origin top left, x to the right, y down). Use absolute pixels, never normalized values.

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

Leave out plates, cutlery, packaging and any hand. Do not list the same food twice. Merge garnish under 5 g into the item it lies on.

px_per_cm: the scale in the plane of the table. If the request gives a measured scale, return that value; otherwise estimate it from the plate, cutlery, glasses or other objects of known size (a dinner plate is usually 26–28 cm across).

dish: a short German name of the whole meal, dish_en in English. If there is no food in the photo, set is_food to false, items to an empty list and say why in note. note: otherwise one short sentence ${'{LANG}'} about anything that limits the estimate (empty when nothing does).`;

  async function ask(cv, hand, signal) {
    const data = cv.toDataURL('image/jpeg', 0.86).split(',')[1];
    const scale = hand ? `A hand lies flat on the table in the box (${hand.box.join(', ')}); it is a size reference, not food. Measured scale: ${hand.ppc.toFixed(1)} px per cm (±8 %) in the plane of the table.`
      : 'No reference hand was found. Estimate the scale yourself from the plate, cutlery or other objects.';
    const c = await client();
    const res = await c.beta.messages.create({
      model: MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'),
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
        { type: 'text', text: `Image size: ${cv.width} × ${cv.height} px. ${scale}` },
      ] }],
    }, { signal });
    if (res.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { kind: 'refusal' });
    if (res.stop_reason === 'max_tokens') throw Object.assign(new Error('max_tokens'), { kind: 'cut' });
    const text = res.content.find(b => b.type === 'text')?.text || '';
    let out; try { out = JSON.parse(text); } catch { throw Object.assign(new Error('json'), { kind: 'cut' }); }
    const u = res.usage || {};
    out.cents = String(res.model || '').startsWith(MODEL) ? ((u.input_tokens || 0) * PRICE.in + (u.cache_read_input_tokens || 0) * PRICE.in * 0.1 + (u.output_tokens || 0) * PRICE.out) / 1e4 : null;
    return out;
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
    const box = it.visible && x1 - x0 >= 4 && y1 - y0 >= 4 ? [x0, y0, x1, y1] : null;
    let geo = null;
    if (box && ppc > 0) {
      const area = (x1 - x0) * (y1 - y0) * clamp(it.fill, 0.05, 1) / ppc ** 2, h = clamp(it.height_cm, 0.1, 20), k = SHAPE_K[it.shape] ?? 0.6, rho = clamp(it.density, 0.05, 1.4);
      const ml = area * h * k; geo = { area, h, k, ml, rho, g: ml * rho };
    }
    const ai = clamp(it.grams, 0.5, 3000);
    // The geometry counts half with the hand as ruler, less with a scale only guessed from the plate, and little where
    // it is far off Claude's view (a box over other food, a height misjudged).
    let w = !geo ? 0 : src === 'hand' ? 0.5 : 0.3;
    const ratio = geo ? geo.g / ai : 1; if (ratio > 3 || ratio < 1 / 3) w *= 0.4;
    const g = clamp(geo ? Math.exp(w * Math.log(Math.max(geo.g, 0.5)) + (1 - w) * Math.log(ai)) : ai, 1, 3000);
    // relative uncertainty of the grams: the method itself, the disagreement, how sure Claude is
    const u = Math.sqrt(0.12 ** 2 + (geo ? Math.log(ratio) ** 2 / 4 : 0.2 ** 2) + ({ high: 0, medium: 0.1, low: 0.25 }[it.confidence] ?? 0.1) ** 2);
    const n = { kcal: clamp(it.kcal, 0, 900), p: clamp(it.protein, 0, 100), c: clamp(it.carbs, 0, 100), f: clamp(it.fat, 0, 100), fib: clamp(it.fiber, 0, 100), sug: clamp(it.sugar, 0, 100), salt: 0 };
    const name = (LANG === 'en' ? it.name_en : it.name) || it.name || it.name_en || t('Zutat');
    const base = baseMatch(it.name, n.kcal);
    const food = base || { id: 'ai:' + norm(it.name).replace(/ /g, '-').slice(0, 40), src: 'ai', name, cat: t('Foto-Schätzung'), n };
    return { name, box, geo, ai, g: Math.round(g), u, food, shape: it.shape, conf: it.confidence, on: true };
  }

  // ---------- Flow ----------
  let ctl = null, st = null;
  // Entry: from the + menu or the food search. Connects first if needed, then the capture screen.
  function start({ date = today(), meal = null } = {}) {
    if (!connected()) return connectSheet(() => start({ date, meal }));
    const m = meal || mealDefault();
    handModel().catch(() => {}); sdk().catch(() => {});   // load while the user aims the camera
    openSheet(`${sheetHead(t('Mahlzeit fotografieren'), mealName(m))}
      <div class="ms-art" aria-hidden="true">${artSvg()}</div>
      <h2 class="wz-title">${t('Hand neben den Teller')}</h2>
      <ol class="ms-tips"><li>${t('Hand flach neben den Teller legen')}</li><li>${t('Von oben fotografieren – Teller und Hand ganz im Bild')}</li><li>${t('Claude erkennt die Zutaten, FitScan rechnet die Mengen')}</li></ol>
      <div class="stack"><label class="btn block big">${I('camera')}${t('Foto aufnehmen')}<input type="file" accept="image/*" capture="environment" hidden class="msFile"></label>
        <label class="btn block secondary">${I('image')}${t('Aus Fotos wählen')}<input type="file" accept="image/*" hidden class="msFile"></label></div>
      <p class="hint">${t('Ohne Hand geht es auch – dann schätzt Claude den Maßstab über Teller und Besteck, etwas ungenauer.')}</p>`, sh => {
      $$('.msFile', sh).forEach(i => i.onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { closeSheet(); analyze(f, { date, meal: m }); } });
    });
  }

  async function analyze(file, { date, meal }) {
    ctl?.abort(); ctl = new AbortController(); const signal = ctl.signal;
    const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'mscan', className: 'bscan ms-scan' }));
    const close = () => { ctl?.abort(); el.remove(); };
    el.innerHTML = `<div class="ms-stage"><div class="ms-fig"><img alt=""><svg class="ms-ov"></svg><i class="ms-beam"></i></div></div>
      <div class="bs-top"><button class="glass-btn" id="msClose" aria-label="${t('Schließen')}">${I('x')}</button><span></span><span style="width:42px"></span></div>
      <div class="bs-card"><span class="bs-step">${t('Foto-Schätzung')}</span>
        <ul class="ms-steps"><li id="ms1">${t('Maßstab suchen')}</li><li id="ms2">${t('Claude erkennt die Zutaten')}</li><li id="ms3">${t('Mengen hochrechnen')}</li></ul>
        <div class="ms-err hidden" id="msErr"><p id="msErrT"></p><div class="btn-row"><button class="btn secondary" id="msAgain">${t('Neues Foto')}</button><button class="btn" id="msX">${t('Schließen')}</button></div></div></div>`;
    $('#msClose', el).onclick = close; $('#msX', el).onclick = close;
    $('#msAgain', el).onclick = () => { close(); start({ date, meal }); };
    const step = (i, cls, label) => { const li = $('#ms' + i, el); li.className = cls; if (label) li.textContent = label; };
    const fail = msg => { el.classList.add('done'); $('#msErrT', el).textContent = msg; $('#msErr', el).classList.remove('hidden'); $$('.ms-steps li.run', el).forEach(li => li.className = 'bad'); };
    let cv; try { cv = await loadPhoto(file); } catch { return fail(t('Das Foto ließ sich nicht öffnen.')); }
    const W = cv.width, H = cv.height, img = $('.ms-fig img', el), ov = $('.ms-ov', el);
    img.src = cv.toDataURL('image/jpeg', 0.8); ov.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const fit = () => { const stg = $('.ms-stage', el), k = Math.min(stg.clientWidth / W, stg.clientHeight / H); Object.assign($('.ms-fig', el).style, { width: W * k + 'px', height: H * k + 'px' }); };
    fit(); addEventListener('resize', fit, { once: true });

    step(1, 'run');
    const hand = await findHand(cv);
    if (signal.aborted) return;
    if (hand) { ov.innerHTML = handSvg(hand, W); step(1, 'ok', t('Hand erkannt · 1 cm ≈ {p} px', { p: de(hand.ppc, 0) })); }
    else step(1, 'warn', t('Keine Hand gefunden – Claude schätzt den Maßstab'));

    step(2, 'run');
    let out;
    try { out = await ask(cv, hand, signal); }
    catch (e) { if (signal.aborted) return; return fail(errText(e)); }
    if (!out.is_food || !out.items?.length) { step(2, 'bad'); return fail(out.note || t('Auf dem Foto ist kein Essen zu erkennen.')); }
    step(2, 'ok', t('{n} Zutaten erkannt', { n: out.items.length }));

    step(3, 'run');
    const ppc = hand?.ppc || clamp(out.px_per_cm, 0, 500), src = hand ? 'hand' : ppc ? 'plate' : null;
    const items = out.items.map(it => measure(it, W, H, ppc, src)).filter(x => x.g >= 1);
    st = { W, H, img: img.src, hand, ppc, src, items, date, meal, dish: (LANG === 'en' ? out.dish_en : out.dish) || out.dish || '', note: out.note || '', cents: out.cents };
    ov.insertAdjacentHTML('beforeend', boxesSvg(items, W));
    step(3, 'ok'); el.classList.add('done');
    setTimeout(() => { el.remove(); resultSheet(); }, 900);
  }

  function errText(e) {
    const A = window.Anthropic;
    if (e?.kind === 'refusal') return t('Claude hat dieses Foto nicht ausgewertet. Versuch es mit einem anderen Foto.');
    if (e?.kind === 'cut') return t('Die Antwort von Claude war unvollständig. Bitte noch einmal versuchen.');
    if (A && (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError)) return t('Dein Claude-Schlüssel funktioniert nicht mehr. Verbinde FitScan unter Profil › Mahlzeit per Foto neu.');
    if (A && e instanceof A.RateLimitError) return t('Zu viele Anfragen in kurzer Zeit. Warte einen Moment und versuch es noch einmal.');
    if (A && e instanceof A.BadRequestError) return t('Claude meldet: {m}', { m: e.error?.error?.message || e.message });
    if (A && e instanceof A.APIConnectionError) return t('Keine Verbindung zu Claude. Bist du online?');
    if (A && e instanceof A.APIError) return t('Claude ist gerade nicht erreichbar ({s}). Bitte gleich noch einmal versuchen.', { s: e.status || '–' });
    return t('Keine Verbindung zu Claude. Bist du online?');
  }

  // ---------- Result ----------
  function totals() {
    const on = st.items.filter(x => x.on), tot = { kcal: 0, p: 0, c: 0, f: 0 }; let v = 0;
    for (const x of on) { const n = nutr(x.food, x.g); for (const k in tot) tot[k] += n[k]; v += (n.kcal * x.u) ** 2; }
    return { ...tot, sd: Math.sqrt(v), n: on.length };
  }
  const calc = x => x.geo
    ? t('{a} cm² × {h} cm ({s}) × {r} g/ml = {g} g · Claude {c} g', { a: de(x.geo.area, 0), h: de(x.geo.h, 1), s: t(SHAPE_L[x.shape] || x.shape), r: de(x.geo.rho, 2), g: de(x.geo.g, 0), c: de(x.ai, 0) })
    : x.box ? t('Claude schätzt {c} g', { c: de(x.ai, 0) }) : t('Nicht sichtbar · Claude schätzt {c} g', { c: de(x.ai, 0) });
  function resultSheet() {
    const tt = totals(), scale = st.src === 'hand' ? `${I('check')}${t('Hand als Maßstab')}` : st.src ? t('Maßstab aus Teller geschätzt') : t('Ohne Maßstab');
    openSheet(`${sheetHead(esc(st.dish || t('Mahlzeit')), t('Foto-Schätzung'))}
      <div class="ms-photo"><img src="${st.img}" alt=""><svg class="ms-ov" viewBox="0 0 ${st.W} ${st.H}">${boxesSvg(st.items, st.W)}</svg></div>
      <div class="ms-total"><div><b>${de(tt.kcal)}</b><span>kcal</span><span class="pm">± ${de(Math.max(10, Math.round(tt.sd / 10) * 10))}</span></div>
        <div class="ms-mac">${MACROS.map(([k, l]) => `<span><i style="background:var(--${k})"></i>${t(l)} <b>${r0(tt[k])} g</b></span>`).join('')}</div></div>
      <div class="ms-meta"><span class="pill${st.src === 'hand' ? ' good' : ''}">${scale}</span>${st.cents != null ? `<span class="pill">${t('≈ {c} Cent', { c: de(Math.max(0.1, st.cents), st.cents < 1 ? 1 : 0) })}</span>` : ''}</div>
      ${st.note ? `<p class="hint">${esc(st.note)}</p>` : ''}
      <div class="card list">${st.items.map((x, i) => `<div class="row-item ms-it${x.on ? '' : ' off'}" data-i="${i}">
        <span class="ms-num" style="background:${COLORS[i % COLORS.length]}">${i + 1}</span>
        <span class="grow"><span class="nm">${esc(x.name)}</span><span class="sub">${calc(x)}</span></span>
        <button class="ms-g" data-g="${i}">${de(x.g)} g</button><span class="ms-kc">${de(nutr(x.food, x.g).kcal)}<small> kcal</small></span>
        <button class="icon-plain ms-rm" data-rm="${i}" aria-label="${x.on ? t('Entfernen') : t('Wieder aufnehmen')}">${I(x.on ? 'x' : 'undo')}</button></div>`).join('')}</div>
      <p class="hint">${t('Tippe auf eine Menge, um sie zu ändern. Jede Zutat landet einzeln im Tagebuch.')}</p>
      ${seg('msMeal', MEALS.map(([k]) => [k, mealName(k)]), st.meal, 'sm ms-meals')}
      <div class="stack"><button class="btn block big" id="msAdd"${tt.n ? '' : ' disabled'}>${t('{n} kcal eintragen', { n: de(tt.kcal) })}</button></div>`, sh => {
      bindSeg(sh, 'msMeal', m => { st.meal = m; });
      $$('[data-g]', sh).forEach(b => b.onclick = () => { const x = st.items[+b.dataset.g];
        numPad({ title: x.name, value: x.g, unit: 'g', step: 10, min: 1, max: 3000, digits: 4, info: v => `${de(nutr(x.food, v).kcal)} kcal`,
          onDone: v => { x.g = v; x.u = Math.min(x.u, 0.1); x.on = true; resultSheet(); } }); });
      $$('[data-rm]', sh).forEach(b => b.onclick = () => { const x = st.items[+b.dataset.rm]; x.on = !x.on; resultSheet(); });
      $('#msAdd', sh).onclick = add;
    }, { keepScroll: true });
  }
  function add() {
    const { date, meal } = st, added = st.items.filter(x => x.on).map(x => addEntry(x.food, x.g, `${de(x.g)} g`, meal, date, { ai: 1 }));
    const kcal = added.reduce((s, e) => s + nutr(e.food, e.g).kcal, 0);
    closeSheet(); go('diary', { date });
    undoable(t('{n} kcal zu {m} hinzugefügt', { n: de(kcal), m: mealName(meal) }), () => { S.entries[date] = (S.entries[date] || []).filter(e => !added.includes(e)); save(); rerender(); });
  }

  // ---------- Drawing ----------
  function boxesSvg(items, W) {
    const sw = Math.max(2, W / 260), fs = Math.max(14, W / 34);
    return items.map((x, i) => {
      if (!x.box) return '';
      const [x0, y0, x1, y1] = x.box, c = COLORS[i % COLORS.length], r = fs * 0.75;
      return `<g class="ms-b${x.on ? '' : ' off'}" style="animation-delay:${i * 0.12}s"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${sw * 5}" fill="${c}22" stroke="${c}" stroke-width="${sw}"/>
        <circle cx="${x0 + r}" cy="${y0 + r}" r="${r}" fill="${c}"/><text x="${x0 + r}" y="${y0 + r}" fill="#fff" font-size="${fs}" font-weight="800" text-anchor="middle" dominant-baseline="central">${i + 1}</text></g>`;
    }).join('');
  }
  function handSvg(h, W) {
    const p = h.pts, sw = Math.max(2, W / 320), ref = handRef(), fs = Math.max(13, W / 40);
    const ln = ([a, b], cls) => `<line class="${cls}" x1="${p[a].x}" y1="${p[a].y}" x2="${p[b].x}" y2="${p[b].y}" stroke-width="${sw}"/>`;
    const lab = (a, b, cm) => `<text class="ms-hl" x="${(p[a].x + p[b].x) / 2}" y="${(p[a].y + p[b].y) / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${de(cm, 1)} cm</text>`;
    return `<g class="ms-hand">${HAND_EDGES.map(e => ln(e, 'ms-hb')).join('')}${ln([0, 9], 'ms-hm')}${ln([5, 17], 'ms-hm')}
      ${p.map(q => `<circle cx="${q.x}" cy="${q.y}" r="${sw * 1.6}"/>`).join('')}${lab(0, 9, ref.len)}${lab(5, 17, ref.wid)}</g>`;
  }
  // The capture hint: a plate seen from above, a hand flat beside it, the camera frame around both.
  const artSvg = () => `<svg viewBox="0 0 320 170"><g class="ms-a-frame"><path d="M22 34V18h16M282 18h16v16M298 136v16h-16M38 152H22v-16"/></g>
    <circle cx="128" cy="85" r="62" class="ms-a-plate"/><circle cx="128" cy="85" r="48" class="ms-a-rim"/>
    <ellipse cx="108" cy="72" rx="24" ry="17" class="ms-a-rice"/><path d="M128 96c10-12 34-12 40 2 3 9-8 18-22 18s-24-8-18-20z" class="ms-a-meat"/>
    <g class="ms-a-veg"><circle cx="104" cy="104" r="8"/><circle cx="115" cy="111" r="7"/><circle cx="95" cy="112" r="6"/></g>
    <g class="ms-a-hand"><rect x="214" y="78" width="46" height="54" rx="16"/><rect x="214" y="38" width="10" height="44" rx="5"/><rect x="226" y="32" width="10" height="50" rx="5"/>
      <rect x="238" y="34" width="10" height="48" rx="5"/><rect x="250" y="42" width="9" height="40" rx="4.5"/><rect x="194" y="92" width="10" height="34" rx="5" transform="rotate(-38 199 109)"/></g>
    <g class="ms-a-ruler"><path d="M214 146h46"/><path d="M214 142v8M260 142v8"/></g></svg>`;

  // ---------- Connecting the user's own Claude account ----------
  function connectSheet(next, step = 0) {
    if (step === 0) {
      openSheet(`${sheetHead(t('Mahlzeit per Foto'), t('Mit deinem Claude-Konto'))}
        <div class="ms-conn" aria-hidden="true"><span class="ms-logo fs">${I('camera')}</span><i class="ms-link"></i><span class="ms-logo cl">${I('sparkle')}</span></div>
        <h2 class="wz-title">${t('Fotografieren statt suchen')}</h2>
        <div class="card list ms-facts">
          <div class="row-item"><span class="row-ic">${I('sparkle')}</span><span class="grow"><span class="nm">${t('Jede Zutat einzeln')}</span><span class="sub">${t('Claude erkennt, was auf dem Teller liegt. FitScan rechnet die Menge über deine Hand als Maßstab hoch.')}</span></span></div>
          <div class="row-item"><span class="row-ic">${I('user')}</span><span class="grow"><span class="nm">${t('Dein eigenes Claude-Konto')}</span><span class="sub">${t('Jede Person nutzt ihr eigenes Konto. Ein Foto kostet etwa 3–6 Cent. Mit Claude Max sind jeden Monat 100 $ Guthaben dabei.')}</span></span></div>
          <div class="row-item"><span class="row-ic">${I('check')}</span><span class="grow"><span class="nm">${t('Kein Chat, nichts bleibt liegen')}</span><span class="sub">${t('Das Foto geht direkt an Claude, erscheint nicht in deinen Chats und wird nach spätestens 30 Tagen gelöscht. FitScan speichert kein Foto.')}</span></span></div></div>
        <div class="stack"><a class="btn block big" id="msKeyNew" href="${KEYS_URL}" target="_blank" rel="noopener">${t('Verbinden')}</a>
          <button class="btn block plain" id="msHave">${t('Ich habe schon einen Schlüssel')}</button></div>`, sh => {
        $('#msKeyNew', sh).onclick = () => setTimeout(() => connectSheet(next, 1), 300);
        $('#msHave', sh).onclick = () => connectSheet(next, 1);
      });
      return;
    }
    openSheet(`${guideHead(t('Mahlzeit per Foto'), t('Noch ein Schritt'))}
      <h2 class="wz-title">${t('Schlüssel einfügen')}</h2>
      <ol class="ms-tips"><li>${t('Bei Claude anmelden – mit derselben E-Mail wie dein Abo')}</li><li>${t('„Create Key“ tippen, Name „FitScan“, dann kopieren')}</li><li>${t('Zurück in FitScan auf „Einfügen“ tippen')}</li></ol>
      <div class="stack"><button class="btn block big" id="msPaste">${I('download')}${t('Einfügen')}</button>
        <label class="field-in ms-keyin"><input id="msKey" type="password" placeholder="sk-ant-…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></label>
        <p class="ms-kmsg" id="msKMsg"></p>
        <a class="btn block secondary" href="${KEYS_URL}" target="_blank" rel="noopener">${t('Schlüssel-Seite öffnen')}</a></div>
      <p class="hint">${t('Claude Max, Ultra oder Team? Einmal auf claude.ai unter Einstellungen › Abrechnung das monatliche API-Guthaben mit deinem Konto verknüpfen – dann zahlst du nichts extra.')} <a href="${CREDITS_URL}" target="_blank" rel="noopener">${t('Öffnen')}</a></p>
      <p class="hint">${t('Der Schlüssel bleibt nur auf diesem Gerät und kommt in kein Backup.')}</p>`, sh => {
      $('#gBack', sh).onclick = () => connectSheet(next, 0);
      const inp = $('#msKey', sh), msg = (s, cls = '') => { const m = $('#msKMsg', sh); m.textContent = s; m.className = 'ms-kmsg ' + cls; };
      let busy = false;
      const tryKey = async v => {
        v = String(v || '').trim(); if (!v || busy) return;
        if (!/^sk-ant-[\w-]{20,}$/.test(v)) return msg(t('Das sieht nicht wie ein Claude-Schlüssel aus (er beginnt mit sk-ant-).'), 'bad');
        busy = true; msg(t('Wird geprüft …'));
        try { const c = await client(v); await c.models.list({ limit: 1 }); }
        catch (e) {
          busy = false; const A = window.Anthropic;
          return msg(A && (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) ? t('Dieser Schlüssel wird nicht angenommen. Bitte neu kopieren.') : t('Keine Verbindung zu Claude. Bist du online?'), 'bad');
        }
        localStorage.setItem(KEY, v); msg(t('Verbunden'), 'ok'); inp.value = '';
        setTimeout(() => { busy = false; if (next) next(); else { closeSheet(); toast(t('Mit Claude verbunden')); if (ui.tab === 'profile') rerender(); } }, 700);
      };
      $('#msPaste', sh).onclick = async () => {
        try { const v = await navigator.clipboard.readText(); inp.value = v.trim(); tryKey(v); }
        catch { inp.focus(); msg(t('Halte das Feld gedrückt und wähle „Einfügen“.')); }
      };
      inp.oninput = () => { if (/^sk-ant-[\w-]{20,}$/.test(inp.value.trim())) tryKey(inp.value); };
      inp.onkeydown = e => { if (e.key === 'Enter') tryKey(inp.value); };
    });
  }
  // Profile › Mahlzeit per Foto
  function settingsSheet() {
    if (!connected()) return connectSheet(null);
    const k = key();
    openSheet(`${sheetHead(t('Mahlzeit per Foto'), t('Mit Claude verbunden'))}
      <div class="card list"><div class="row-item"><span class="row-ic">${I('check')}</span><span class="grow"><span class="nm">${t('Schlüssel')}</span><span class="sub">${esc(k.slice(0, 10))}…${esc(k.slice(-4))}</span></span></div>
        <a class="row-item nav" href="${USAGE_URL}" target="_blank" rel="noopener"><span class="row-ic">${I('chart')}</span><span class="grow"><span class="nm">${t('Verbrauch ansehen')}</span><span class="sub">${t('Kosten in deinem Claude-Konto')}</span></span>${I('chevR', 'chev')}</a>
        <a class="row-item nav" href="${CREDITS_URL}" target="_blank" rel="noopener"><span class="row-ic">${I('star')}</span><span class="grow"><span class="nm">${t('Guthaben aus dem Abo')}</span><span class="sub">${t('Max, Ultra und Team: monatliches API-Guthaben verknüpfen')}</span></span>${I('chevR', 'chev')}</a></div>
      <p class="hint">${t('Das Foto geht direkt an Claude, erscheint nicht in deinen Chats und wird nach spätestens 30 Tagen gelöscht. FitScan speichert kein Foto.')}</p>
      <div class="card list"><button class="row-item danger-row" id="msOff">${t('Verbindung trennen')}</button></div>`, sh => {
      $('#msOff', sh).onclick = () => { localStorage.removeItem(KEY); closeSheet(); toast(t('Verbindung getrennt')); if (ui.tab === 'profile') rerender(); };
    });
  }

  return { start, connected, connectSheet, settingsSheet, _measure: measure, _findHand: findHand, _handRef: handRef, _set: s => { st = s; resultSheet(); } };
})();
