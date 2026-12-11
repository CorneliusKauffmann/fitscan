'use strict';
/* FitScan – foods: library & search, food sheet, custom foods, recipes, multi-select, barcode scanner. */
// Built like a meal screen: the meal is the title, the day's intake on top, then three tabs. Built-in foods and restaurant
// dishes have no tab of their own – the search finds them.
const LIB_TABS = [['recent', 'Zuletzt'], ['fav', 'Favoriten'], ['mine', 'Eigene']];
let multi = false, searchCtl = null, searchTimer = null;
const picked = new Map();

// ---------- Library ----------
function renderLibrary(v) {
  if (!LIB_TABS.some(x => x[0] === ui.libTab)) ui.libTab = ['scans', 'custom', 'recipes'].includes(ui.libTab) ? 'mine' : 'recent';
  const meal = ui.targetMeal || mealDefault(), q = !!ui.query.trim();
  // The title is the meal; an invisible select over it switches the meal.
  $('#pageSub').textContent = dayLabel(ui.date);
  $('#pageTitle').innerHTML = `<span class="title-pick">${esc(mealName(meal))}${I('chevR', 'title-chev')}<select id="ctxMeal" aria-label="${t('Mahlzeit')}">${MEALS.map(([k]) => `<option value="${k}" ${k === meal ? 'selected' : ''}>${mealName(k)}</option>`).join('')}</select></span>`;
  if (multi) topAction(t('Fertig'), () => { multi = false; picked.clear(); rerender(); });
  else moreBtn();
  v.innerHTML = `<div class="searchbar"><label class="search-field">${I('search')}<input id="lq" type="search" enterkeyhint="search" placeholder="${t('Lebensmittel oder Barcode')}" value="${esc(ui.query)}" autocomplete="off"></label>
    <button class="icon-btn" id="lPhoto" aria-label="${t('Mahlzeit fotografieren')}">${I('camera')}</button><button class="icon-btn" id="lScan" aria-label="${t('Scannen')}">${I('scan')}</button></div>
    <div id="lHead"${q ? ' class="hidden"' : ''}>${intakeCard(ui.date)}${seg('lTabs', LIB_TABS.map(([k, l]) => [k, t(l)]), ui.libTab, 'lib-tabs')}</div>
    <div id="lList"></div>`;
  $('#ctxMeal').onchange = e => { ui.targetMeal = e.target.value; rerender(); };
  bindSeg(v, 'lTabs', k => { ui.libTab = k; fillLibList(); });
  $('#lScan').onclick = openScanner;
  $('#lPhoto').onclick = () => MS.start({ date: ui.date, meal: meal });
  const lq = $('#lq');
  lq.oninput = () => { ui.query = lq.value; $('#lHead').classList.toggle('hidden', !!ui.query.trim()); doSearch(); };
  lq.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(searchTimer); lq.blur(); doSearch(true); } };
  fillLibList(); multiBar(); mealBar();
}
// The day so far: calories and the three macros against their goals.
function intakeCard(d) {
  const tt = dayTotals(d), g = dayGoals(d), goal = dayGoal(d);
  const bar = (v, max, col, fix) => `<div class="bar"><i style="width:${Math.min(100, max ? v / max * 100 : 0)}%;background:${fix || (v > max * 1.02 ? 'var(--c)' : col)}"></i></div>`;
  return `<div class="card intake"><div class="in-top"><span>${t('Tägliche Zufuhr')}</span><span><b>${de(tt.kcal)}</b> / ${de(goal)} kcal</span></div>${bar(tt.kcal, goal, '', KS_COL[kcalState(tt.kcal, goal, d)])}
    <div class="in-macros">${MACROS.map(([k, l]) => `<div><span class="l">${t(l)}</span>${bar(tt[k], g[k], `var(--${k})`)}<span class="v"><b>${r0(tt[k])}</b> / ${g[k]} g</span></div>`).join('')}</div></div>`;
}
// ⋯ in the top bar: everything that is not a food to pick.
function moreBtn() {
  const b = Object.assign(document.createElement('button'), { className: 'top-btn icon', innerHTML: I('more') });
  b.setAttribute('aria-label', t('Mehr')); $('#topActions').appendChild(b);
  b.onclick = () => openSheet(`${sheetHead(t('Mehr'))}<div class="card list">
      ${navRow('mQuick', 'zap', t('Schnelleintrag'), t('Nur Kalorien oder Makros'))}${navRow('mMulti', 'checksq', t('Mehrere auswählen'), t('Mehrere auf einmal eintragen'))}
      ${navRow('mPaste', 'share', t('Geteiltes Gericht einfügen'), t('Link aus einer Nachricht übernehmen'))}</div>
    <div class="card list">${navRow('mCustom', 'pen', t('Eigenes Lebensmittel anlegen'), t('Mit Nährwerten von der Verpackung'))}${navRow('mRecipe', 'utensils', t('Neues Gericht'), t('Aus mehreren Zutaten'))}</div>`, sh => {
    $('#mQuick', sh).onclick = () => quickAddSheet(ui.targetMeal || mealDefault());
    $('#mMulti', sh).onclick = () => { closeSheet(); multi = true; picked.clear(); rerender(); };
    $('#mPaste', sh).onclick = pasteShared;
    $('#mCustom', sh).onclick = () => customFoodSheet();
    $('#mRecipe', sh).onclick = () => recipeSheet();
  });
}
const actionRow = (id, icon, title, sub) => `<button class="row-item action" id="${id}"><span class="thumb acc">${I(icon)}</span><span class="grow"><span class="nm">${title}</span><span class="sub">${sub}</span></span>${I('chevR', 'chev')}</button>`;
function foodRow(f) {
  f = withFix(f);
  // With a portion (dish, menu item, piece of fruit …) the whole portion counts – kcal first, so it never gets cut off.
  // Packaged products (Open Food Facts) stay per 100 g like on the label.
  const plabel = tFood(f.serving?.label || 'Portion'), grams = /\d\s*(g|ml)\b/i.test(plabel) ? '' : ` (${de(Math.round(f.serving?.g || 0))} g)`;
  const portion = f.serving?.g && f.src !== 'off' ? `<b class="kc">${de(Math.round(f.n.kcal * f.serving.g / 100))} kcal</b> · ${esc(plabel)}${grams}` : '';
  const sub = f.src === 'recipe' ? esc(f.brand) : portion ? [portion, esc(f.brand || tFood(f.cat))].join(' · ')
    : [esc(f.brand || tFood(f.cat)), `${de(f.n.kcal)} kcal/100 g`, f.serving?.g ? esc(tFood(f.serving.label)) : ''].filter(Boolean).join(' · ');
  const tag = f.src === 'custom' ? `<span class="tag">${t('Eigenes')}</span>` : '';
  return `<div class="row-item food" data-fid="${esc(f.id)}">${multi ? `<span class="ck${picked.has(f.id) ? ' on' : ''}">${I('check')}</span>` : ''}${foodIcon(f)}<div class="grow"><div class="nm">${esc(f.name)}${nsMini(f.ns)}${tag}</div><div class="sub">${sub}</div></div>${multi ? '' : `<button class="add-btn" data-qa="${esc(f.id)}" aria-label="${t('Schnell hinzufügen')}">${I('plus')}</button>`}</div>`;
}
function bindList(root, list) {
  const find = id => list.find(x => x.id === id);
  $$('[data-fid]', root).forEach(r => r.onclick = e => {
    const f = find(r.dataset.fid); if (!f) return;
    if (f.src === 'off' && f.code) { S.products[f.code] ||= f; save(); }
    if (e.target.closest('[data-qa]')) return quickLog(f);
    if (!multi) return foodSheet(f);
    if (picked.has(f.id)) picked.delete(f.id); else picked.set(f.id, f);
    r.querySelector('.ck').classList.toggle('on', picked.has(f.id)); multiBar();
  });
}
function quickLog(f) {
  f = withFix(f);
  const p = defaultPortion(f), meal = ui.targetMeal || mealDefault(), date = ui.date;
  const e = addEntry(f, p.g, p.label, meal, date, { unit: p.unit, qty: p.qty });
  undoable(t('{name} · {k} kcal zu {m}', { name: f.name, k: de(nutr(f, p.g).kcal), m: mealName(meal) }), () => deleteSilently(date, e));
  // the list stays as it is (search results too); only the day's intake and the meal bar change
  const ic = $('#lHead .intake'); if (ic) ic.outerHTML = intakeCard(date);
  mealBar();
}
function fillLibList() {
  const el = $('#lList'); if (!el) return;
  if (ui.query.trim()) return doSearch(true);
  const cap = s => `<div class="cap">${s}</div>`, card = list => `<div class="card list">${list.map(foodRow).join('')}</div>`;
  let html = '';
  if (ui.libTab === 'recent') {
    // Yesterday's same meal as one row – the + copies all of it to this day.
    const meal = ui.targetMeal || mealDefault(), logged = (S.entries[ui.date] || []).some(e => e.meal === meal),
      y = logged ? [] : (S.entries[addDays(ui.date, -1)] || []).filter(e => e.meal === meal);
    if (y.length) {
      const names = [...new Set(y.map(e => e.food.name))].join(', ');
      const kc = y.reduce((a, e) => a + nutr(e.food, e.g).kcal, 0);
      html += cap(t('Das Gleiche wie gestern?')) + `<div class="card list"><div class="row-item food" id="lYest">${foodIcon(y[0].food)}<div class="grow"><div class="nm">${esc(names)}</div><div class="sub"><b class="kc">${de(kc)} kcal</b> · ${t(y.length === 1 ? '1 Eintrag' : '{n} Einträge', { n: y.length })}</div></div><button class="add-btn" aria-label="${t('Wie gestern')}">${I('plus')}</button></div></div>`;
    }
    // First what was eaten at this meal, then under its own heading the recent foods of all meals (what you had for
    // lunch can be a snack too), each food once
    const mr = mealRecents(meal), ids = new Set(mr.map(f => f.id)), rest = S.recents.filter(f => !ids.has(f.id)).slice(0, 20), list = [...mr, ...rest];
    if (mr.length) html += cap(t('Zuletzt bei {m}', { m: mealName(meal) })) + card(mr);
    if (rest.length) html += cap(t('Zuletzt bei allen Mahlzeiten')) + card(rest);
    if (!list.length) html += emptyState('clock', t('Hier erscheinen zuletzt eingetragene Lebensmittel.'));
    el.innerHTML = html;
    if (y.length) $('#lYest').onclick = () => copyEntries(y, ui.date);
    return bindList(el, list);
  }
  if (ui.libTab === 'fav') {
    const list = Object.values(S.favorites);
    el.innerHTML = list.length ? card(list) : emptyState('star', t('Noch keine Favoriten. Tippe beim Lebensmittel auf den Stern.'));
    return bindList(el, list);
  }
  // Own things: dishes, own foods and scanned products, each under its own heading.
  const groups = mineGroups();
  html = `<div class="card list">${actionRow('aCustom', 'plus', t('Eigenes Lebensmittel anlegen'), t('Mit Nährwerten von der Verpackung'))}${actionRow('aRecipe', 'utensils', t('Neues Gericht'), t('Aus mehreren Zutaten'))}</div>`;
  for (const [l, list] of groups) if (list.length) html += cap(t(l)) + card(list);
  if (!groups.some(g => g[1].length)) html += `<p class="hint">${t('Hier erscheinen deine Gerichte, eigenen Lebensmittel und gescannten Produkte.')}</p>`;
  el.innerHTML = html;
  $('#aCustom').onclick = () => customFoodSheet();
  $('#aRecipe').onclick = () => recipeSheet();
  bindList(el, groups.flatMap(g => g[1]));
}
const scannedFoods = () => dedupe(S.scanHistory.map(h => Object.values(S.foods).find(f => f.code === h.code) || S.products[h.code]).filter(Boolean));
const mineGroups = () => [['Gerichte', Object.values(S.recipes).map(recipeFood)], ['Eigene Lebensmittel', Object.values(S.foods)], ['Gescannt', scannedFoods()]];
// What the open tab holds – searched first, so typing narrows your own list before the whole library.
const tabFoods = () => ui.libTab === 'fav' ? Object.values(S.favorites) : ui.libTab === 'mine' ? dedupe(mineGroups().flatMap(g => g[1])) : dedupe([...mealRecents(ui.targetMeal || mealDefault()), ...S.recents]);
// The foods last logged at one meal, newest first, from the diary (each food once, quick entries left out).
function mealRecents(meal, max = 40) {
  const out = [], seen = new Set();
  for (const d of Object.keys(S.entries).sort().reverse()) {
    for (const e of (S.entries[d] || []).slice().reverse()) {
      const f = e.food; if (e.meal !== meal || !f?.n || f.src === 'quick' || seen.has(f.id)) continue;
      seen.add(f.id); out.push(f); if (out.length >= max) return out;
    }
  }
  return out;
}
function doSearch(now) {
  const q = ui.query.trim(), el = $('#lList'); if (!el) return;
  clearTimeout(searchTimer); searchCtl?.abort();
  if (!q) return fillLibList();
  if (/^\d{8,14}$/.test(q)) {
    el.innerHTML = `<div class="card list">${actionRow('aCode', 'scan', t('Barcode {c} nachschlagen', { c: esc(q) }), 'Open Food Facts')}</div>`;
    $('#aCode').onclick = () => handleBarcode(q); if (now) handleBarcode(q); return;
  }
  // Hits in the open tab (recent, favorites or own) first, then the rest of the library.
  const mine = localSearch(q, tabFoods()).slice(0, 10), ids = new Set(mine.map(f => f.id));
  const loc = localSearch(q).filter(f => !ids.has(f.id)).slice(0, 20), found = [...mine, ...loc];
  // Few or no direct hits: show the most similar foods too (typos, other words for the same thing), never an empty list.
  const sim = found.length < 3 ? similarFoods(q, found).slice(0, found.length ? 8 : 15) : [];
  const cap = s => `<div class="cap">${s}</div>`;
  // not in the library: the AI (the same connection as meal photos) names the food and its typical values – first when
  // nothing matches every word, otherwise at the end for when the right thing is not among the hits
  const aiRow = id => `<div class="card list ai-look">${actionRow(id, 'sparkle', t('„{q}“ mit KI nachschlagen', { q: esc(q) }),
    MS.connected() ? t('{ai} kennt fast jedes Lebensmittel und schätzt die Nährwerte', { ai: MS.name() }) : t('Kostenlos mit Google Gemini, nur dein Suchbegriff wird gesendet'))}</div>`;
  const qw = queryWords(q), aiFirst = !found.some(f => wordHits(norm(f.name + ' ' + (f.brand || '') + ' ' + (f.kw || '')), qw) === qw.length);
  el.innerHTML = `${aiFirst ? aiRow('aAi') : ''}${mine.length ? cap(t(ui.libTab === 'fav' ? 'Favoriten' : ui.libTab === 'mine' ? 'Eigene' : 'Kürzlich')) + `<div class="card list" id="mineRes">${mine.map(foodRow).join('')}</div>` : ''}
    ${loc.length ? cap(t(mine.length ? 'Bibliothek' : 'Bibliothek & Eigene')) + `<div class="card list" id="locRes">${loc.map(foodRow).join('')}</div>` : ''}
    ${sim.length ? cap(t(found.length ? 'Ähnliche Einträge' : 'Kein genauer Treffer – ähnliche Einträge')) + `<div class="card list" id="simRes">${sim.map(foodRow).join('')}</div>` : ''}
    ${cap('Open Food Facts')}<div id="offRes"><div class="spinner"></div></div>
    ${aiFirst ? '' : cap(t('Nicht dabei?')) + aiRow('aAi')}`;
  $('#aAi').onclick = () => aiFoodLookup(q);
  if (mine.length) bindList($('#mineRes'), mine);
  if (loc.length) bindList($('#locRes'), loc);
  if (sim.length) bindList($('#simRes'), sim);
  searchTimer = setTimeout(async () => {
    const ctl = searchCtl = new AbortController();
    try {
      let res = await searchOFF(q, ctl.signal);
      // nothing online: try again without words like "ungekocht" that product names rarely contain
      const core = q.split(/\s+/).filter(w => !PREP.has(norm(w))).join(' ');
      if (!res.length && core && core !== q) res = await searchOFF(core, ctl.signal);
      const box = $('#offRes'); if (ui.query.trim() !== q || !box) return;
      box.innerHTML = res.length ? `<div class="card list">${res.map(foodRow).join('')}</div>` : `<p class="hint">${t('Keine Produkte gefunden.')}</p>`;
      bindList(box, res);
    } catch (e) { if (e.name !== 'AbortError' && $('#offRes')) $('#offRes').innerHTML = `<p class="hint">${t('Online-Suche gerade nicht erreichbar. Lokale Treffer funktionieren trotzdem.')}</p>`; }
  }, now ? 0 : 400);
}

// ---------- Look up with AI ----------
// For what the library and Open Food Facts don't know (a mini chocolate Santa, a regional dish): the connected AI names
// the most likely food and its typical values per 100 g as on an EU label, plus one usual portion. One request; the result
// is kept as an own food ("KI-Schätzung"), so the next search finds it without asking again and it can be corrected.
const AI_CATS = ['Süßes', 'Snacks', 'Gerichte', 'Getränke', 'Obst', 'Gemüse', 'Brot', 'Beilagen', 'Getreide', 'Milchprodukte', 'Käse', 'Fleisch', 'Wurst', 'Fisch', 'Eier', 'Nüsse', 'Hülsenfrüchte', 'Fette', 'Saucen'];
const AI_FOOD_SCHEMA = (() => {
  const S = { type: 'string' }, N = { type: 'number' };
  const props = { found: { type: 'boolean' }, name: S, name_en: S, category: { type: 'string', enum: AI_CATS }, kcal: N, protein: N, carbs: N, sugar: N, fat: N, fiber: N, salt: N,
    portion_label: S, portion_label_en: S, portion_g: N, confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, note: S };
  return { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props };
})();
const AI_FOOD_SYS = `You are the nutrition database of a German food diary app. The user typed a search term that the app's food library did not find. Work out what they most likely mean – usually a food, drink, sweet, dish or packaged product sold in Germany, Austria or Switzerland, often with typos, colloquial or regional names – and give its typical nutrition values.

Rules:
- name: a short German name as it would stand in a food list (e.g. "Mini-Schoko-Nikolaus (Vollmilch)"); name_en: the same in English. A brand only if the term names one.
- Values per 100 g (drinks: per 100 ml) as on an EU nutrition label: kcal, protein, carbs WITHOUT fibre, sugar (part of carbs), fat, fiber, salt. Use typical values of the usual product or recipe; they must be consistent (kcal ≈ 4 × protein + 4 × carbs + 9 × fat + 2 × fiber).
- portion_label / portion_label_en / portion_g: the one portion people usually eat, with its weight in grams (e.g. "1 Mini-Nikolaus", 15).
- If the term is ambiguous, take the most common meaning and name the other one in note. If it is not something one eats or drinks, set found to false.
- note: at most 20 words {LANG}, e.g. what you assumed (size, recipe, brand typical values). confidence: how sure you are about the values.`;
function aiFoodLookup(q) {
  if (!MS.connected()) return MS.connectSheet(() => aiFoodLookup(q), 0, 'gemini', 'food');
  // asked before: open that answer, no new request
  const nq = norm(q).trim(), old = Object.values(S.foods).find(f => f.ai?.q === nq);
  if (old) return foodSheet(old);
  const ai = MS.name();
  openSheet(`${sheetHead(t('Mit KI nachschlagen'), t('{ai} sucht „{q}“', { ai, q: esc(q) }))}<div class="spinner" id="aiLook"></div><p class="hint center">${t('Dauert ein paar Sekunden. Gesendet wird nur dein Suchbegriff.')}</p>`);
  MS.vision({ system: AI_FOOD_SYS.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'), parts: [{ text: `Search term: ${q}` }], schema: AI_FOOD_SCHEMA, n: 1 }).then(r => {
    const o = r.outs[0] || {}, x = k => Math.max(0, Math.min(k === 'kcal' ? 900 : 100, +o[k] || 0));
    if (!o.found || !o.name) { if ($('#aiLook')) closeSheet(); return toast(t('Dazu kennt {ai} kein Lebensmittel.', { ai }) + (o.note ? ' ' + o.note : '')); }
    const n = { kcal: x('kcal'), p: x('protein'), c: x('carbs'), f: x('fat'), fib: x('fiber'), sug: Math.min(x('sugar'), x('carbs')), salt: x('salt') };
    // energy that does not fit the macros: the macros count (they are what the model knows best)
    const calc = 4 * n.p + 4 * n.c + 9 * n.f + 2 * n.fib; if (calc > 0 && Math.abs(n.kcal - calc) > Math.max(25, 0.2 * calc)) n.kcal = Math.round(calc);
    for (const k in n) n[k] = Math.round(n[k] * 10) / 10;
    const en = LANG === 'en', pg = Math.max(0, Math.min(2000, +o.portion_g || 0)), id = 'ai' + uid();
    const food = { id, src: 'custom', name: String((en && o.name_en) || o.name).slice(0, 80), brand: t('KI-Schätzung'), cat: AI_CATS.includes(o.category) ? o.category : 'Eigene', n,
      serving: pg ? { g: pg, label: String((en && o.portion_label_en) || o.portion_label || 'Portion').slice(0, 40) } : null,
      ai: { q: nq, m: r.model, conf: o.confidence, note: String(o.note || '').slice(0, 200), t: today() } };
    S.foods[id] = food; save();   // kept even if the sheet was closed meanwhile: the request is spent, the next search finds it
    if ($('#aiLook')) foodSheet(food);
  }).catch(e => { if ($('#aiLook')) closeSheet(); toast(MS.errText(e)); });
}

// ---------- Read the package with AI ----------
// A product no database knows: photos of the package (the nutrition table, and the front for the name) are enough. The
// AI copies the values as printed – per 100 g, converted from a portion only when that is all there is – and the form
// opens filled in, with the photo next to it, to check and save. Saved with its barcode, the next scan finds it.
const LABEL_SCHEMA = (() => {
  const S = { type: 'string' }, N = { type: 'number' };
  const props = { readable: { type: 'boolean' }, name: S, name_en: S, brand: S, per: { type: 'string', enum: ['100g', '100ml'] }, kcal: N, kj: N, fat: N, sat_fat: N,
    carbs: N, sugar: N, fiber: N, protein: N, salt: N, serving_g: N, serving_label: S, package_g: N, photo_front: { type: 'integer' }, photo_nutrition: { type: 'integer' }, note: S };
  return { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props };
})();
const LABEL_SYS = `You read food packaging for a German calorie tracker. The photos show one packaged product: usually its nutrition table, often also the front, the ingredients or the net weight.

Rules:
- readable: true only if a nutrition table is legible (at least energy or the macronutrients). Never guess a number that is not printed: give -1 for every value that is not on the package (fibre, for example, is often missing).
- Copy the column per 100 g (drinks: per 100 ml; set per accordingly). Only if the table has no per-100 column, convert the per-portion values with the printed portion weight.
- kcal and kj exactly as printed. carbs as printed (EU labels: without fibre). sugar = "davon Zucker", sat_fat = "davon gesättigte Fettsäuren", protein = "Eiweiß", salt = "Salz".
- name: the short product name a shopper would use, in German, from the front or the legal name without the brand (e.g. "Pralinés-Mischung" for "Pralinés, Edelbitter-, Milch-, weiße Schokoladen mit verschiedenen Füllungen"). name_en: the same in English. brand: the brand as printed (e.g. "Lindt"), else "".
- serving_g / serving_label: a portion printed on the package (e.g. 25, "1 Riegel"), else -1 and "". package_g: the net weight (e.g. "℮ 815 g" → 815), else -1.
- photo_front / photo_nutrition: the number of the photo (1, 2 …) that shows the front of the package / the nutrition table, else -1.
- note: {LANG}, at most 15 words, only if something is uncertain (e.g. a digit hard to read); else "".`;
let labelTok = 0;
function labelScan(code = '') {
  if (!MS.connected()) return MS.connectSheet(() => labelScan(code), 0, 'gemini', 'food');
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true });
  inp.onchange = () => { const fs = [...inp.files].slice(0, 3); if (fs.length) labelRead(fs, code); };
  inp.click();
}
async function labelRead(files, code) {
  const ai = MS.name(), tok = ++labelTok;
  let cvs; try { cvs = await Promise.all(files.map(f => MS.photo(f, 1600))); } catch { return toast(t('Das Foto ließ sich nicht öffnen.')); }
  const small = cv => { const k = Math.min(1, 360 / Math.max(cv.width, cv.height)), c = document.createElement('canvas'); c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); };
  const thumbs = cvs.map(small);
  openSheet(`${sheetHead(t('Packung wird gelesen'), t('{ai} liest Name und Nährwerte ab', { ai }))}
    <div class="lb-wait" id="lbWait"><div class="lb-thumbs">${thumbs.map(s => `<img src="${s}" alt="">`).join('')}<i class="lb-scan"></i></div><div class="spinner"></div></div>
    <p class="hint center">${t('Dauert ein paar Sekunden. Gesendet werden nur die Fotos.')}</p>`);
  const parts = cvs.flatMap((c, i) => [{ img: c.toDataURL('image/jpeg', 0.86).split(',')[1] }, { text: `Photo ${i + 1} of ${cvs.length} (${c.width} × ${c.height} px).` }]);
  if (code) parts.push({ text: `Barcode on the package: ${code}.` });
  const again = (title, text) => openSheet(`${sheetHead(title)}<p class="lead">${text}</p><div class="stack"><button class="btn block" id="lbAgain">${I('camera')}${t('Nochmal fotografieren')}</button><button class="btn block secondary" id="lbSelf">${t('Selbst eintippen')}</button></div>`, sh => {
    $('#lbAgain', sh).onclick = () => labelScan(code); $('#lbSelf', sh).onclick = () => customFoodSheet(null, code);
  });
  try {
    const r = await MS.vision({ system: LABEL_SYS.replace('{LANG}', LANG === 'en' ? 'in English' : 'in German'), parts, schema: LABEL_SCHEMA, n: 1 });
    if (tok !== labelTok || !$('#lbWait')) return;   // closed or started again meanwhile
    const o = r.outs[0] || {}, x = (k, max = 100) => +o[k] >= 0 ? Math.min(max, +o[k]) : null;
    if (!o.readable) return again(t('Keine Nährwerttabelle erkannt'), t('Fotografiere die Tabelle mit den Nährwerten gerade und scharf, gern zusätzlich die Vorderseite für den Namen.') + (o.note ? ' ' + esc(o.note) : ''));
    let kcal = x('kcal', 900); if (kcal == null && +o.kj > 0) kcal = Math.round(o.kj / 4.184);
    const n = { kcal: kcal ?? 0, p: x('protein') ?? 0, c: x('carbs') ?? 0, f: x('fat') ?? 0, sug: x('sugar') ?? 0, fib: x('fiber'), salt: x('salt') ?? 0 };
    // printed values win; when energy and macros disagree a lot, the form asks to check
    const calc = 4 * n.p + 4 * n.c + 9 * n.f + 2 * n.fib, warn = calc > 0 && n.kcal > 0 && Math.abs(n.kcal - calc) > Math.max(30, 0.15 * calc);
    const en = LANG === 'en', sg = +o.serving_g > 0 ? Math.min(5000, +o.serving_g) : 0;
    customFoodSheet(null, code, { name: String((en && o.name_en) || o.name || '').slice(0, 80), brand: String(o.brand || '').slice(0, 40), n, sat: x('sat_fat'), ml: o.per === '100ml',
      serving: sg ? { g: sg, label: String(o.serving_label || 'Portion').slice(0, 40) } : null, pack: +o.package_g > 0 ? +o.package_g : 0, img: cvs[0].toDataURL('image/jpeg', 0.85), ai, warn, note: String(o.note || '').slice(0, 160),
      name_de: String(o.name || '').slice(0, 80), cvs, roles: { front: +o.photo_front - 1, nutrition: +o.photo_nutrition - 1 } });
  } catch (e) { if (tok === labelTok && $('#lbWait')) again(t('Das hat nicht geklappt'), esc(MS.errText(e))); }
}

// Products of the same maker: the first digits of a barcode belong to the company (GS1 prefix), so Open Food Facts'
// products with the same start are its products – the closer the number, the closer often the product. Only a hint for
// when the exact product is missing; nothing is taken over without a tap.
async function brandSiblings(code) {
  if (!/^\d{13}$/.test(code) || /^(2|02|04)/.test(code)) return [];   // in-store and restricted numbers say nothing about a maker
  const get = async n => { const r = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(`code:${code.slice(0, n)}*`)}&page_size=24&fields=${OFF_FIELDS}`); if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.json()).hits || []; };
  const hits = (await Promise.allSettled([10, 9, 8, 7].map(get))).flatMap(x => x.status === 'fulfilled' ? x.value : []);
  const same = c => { let i = 0; while (i < c.length && c[i] === code[i]) i++; return i; };
  return dedupe(hits.map(p => parseOFF(p)).filter(f => f && f.hasNutr && f.code !== code)).sort((a, b) => same(b.code) - same(a.code)).slice(0, 4);
}

// ---------- Sharing new products with everyone ----------
// A product saved with its barcode also goes to Open Food Facts, so every FitScan user (and every other app using it)
// finds it on the next scan. People need no account: the small worker in worker/off-proxy.js sends it with FitScan's
// one app account, whose password lives only there. Only products that are missing there are created; photos only
// when ticked (they become public). What cannot be sent now waits in S.offQueue and goes when the phone is online.
const OFF_SHARE = '';   // the worker's address, e.g. https://fitscan-off.<account>.workers.dev – empty: nothing is shared
const offShareUrl = () => localStorage.getItem('fitscan-off-proxy') || OFF_SHARE;
const offUuid = () => { let u = localStorage.getItem('fitscan-off-uuid'); if (!u) { u = crypto.randomUUID(); localStorage.setItem('fitscan-off-uuid', u); } return u; };
function offShare(food, pre, photos) {
  const n = food.n, sat = food.micro?.['saturated-fat'];
  const body = { code: food.code, name: food.name, name_de: pre?.name_de || '', brand: food.brand || '', lang: LANG, qty: pre?.pack || 0, unit: pre?.ml ? 'ml' : 'g',
    n: { kcal: n.kcal, p: n.p, c: n.c, f: n.f, sug: n.sug, salt: n.salt, fib: n.fib > 0 ? n.fib : null, sat: sat ?? null }, src: pre ? 'ai' : 'manual' };
  S.offQueue = S.offQueue.filter(x => x.body.code !== body.code);
  S.offQueue.push({ body, name: food.name, at: Date.now(), tries: 0 }); save();
  offFlush(photos);
}
let offBusy = false;
async function offFlush(photos = null) {
  const url = offShareUrl(); if (!url || offBusy || !navigator.onLine || !S.offQueue.length) return;
  offBusy = true;
  try {
    for (const it of S.offQueue.slice()) {
      if (it.next && Date.now() < it.next) continue;
      let r = null, j = {};
      try { r = await fetch(url + '/product', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...it.body, uuid: offUuid(), ver: String(APP_VERSION) }) }); j = await r.json().catch(() => ({})); } catch {}
      const done = j.ok || j.error === 'exists', retry = !r || r.status === 429 || r.status >= 500;
      if (done || !retry || it.tries >= 7) S.offQueue = S.offQueue.filter(x => x !== it);
      else { it.tries++; it.next = Date.now() + Math.min(6 * 3600e3, 60e3 * 2 ** it.tries); }
      save();
      if (j.ok) {
        toast(t('Danke! „{n}“ finden jetzt alle beim Scannen.', { n: it.name }));
        if (photos?.code === it.body.code) for (const p of photos.list) { try { await offImage(url, it.body.code, p); } catch {} }
      } else if (!done && !retry) toast(t('Open Food Facts hat „{n}“ nicht angenommen – in deiner App bleibt es gespeichert.', { n: it.name }));
    }
  } finally { offBusy = false; }
}
async function offImage(url, code, { cv, field }) {
  const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.9)); if (!blob) return false;
  const f = new FormData(); f.set('code', code); f.set('field', field); f.set('file', blob, 'photo.jpg'); f.set('uuid', offUuid()); f.set('ver', String(APP_VERSION));
  const r = await fetch(url + '/image', { method: 'POST', body: f }); return r.ok;
}
window.addEventListener('online', () => offFlush());
setTimeout(() => offFlush(), 4000);

// ---------- Meal bar ----------
// While adding to a meal: name, entries and kcal so far at the bottom – also while it is still empty, so there is always
// a way back. Tapping it opens the meal; "Fertig" goes back to where the list was opened: the meal view or the diary.
function mealBar() {
  const meal = ui.targetMeal || mealDefault(), d = ui.date, es = (S.entries[d] || []).filter(e => e.meal === meal);
  if (multi || ui.tab !== 'library') { $('#mealBar')?.remove(); return document.body.classList.toggle('has-bar', multi && ui.tab === 'library'); }
  const bar = $('#mealBar') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'mealBar', className: 'multibar meal-bar' }));
  const kc = es.reduce((a, e) => a + nutr(e.food, e.g).kcal, 0);
  bar.innerHTML = `<button class="mb-main" id="mbOpen"><b>${mealName(meal)}</b><span>${es.length ? `${de(kc)} kcal · ${t(es.length === 1 ? '1 Eintrag' : '{n} Einträge', { n: es.length })}` : t('Noch nichts eingetragen')}</span>${I('chevR', 'chev')}</button>
    <button class="btn sm" id="mbDone">${t('Fertig')}</button>`;
  document.body.classList.add('has-bar');
  $('#mbOpen').onclick = () => mealSheet(d, meal);
  // "Fertig" always ends at the diary with the day's totals – also when the search was opened from a meal's sheet
  $('#mbDone').onclick = () => { ui.targetMeal = null; ui.libFrom = null; go('diary', { date: d }); };
}

// ---------- Multi-select ----------
function endMulti() { multi = false; picked.clear(); $('#multiBar')?.remove(); }
function multiBar() {
  if (!multi || ui.tab !== 'library') return $('#multiBar')?.remove();
  const bar = $('#multiBar') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'multiBar', className: 'multibar' }));
  const meal = ui.targetMeal || mealDefault();
  bar.innerHTML = `<span class="grow">${t('{n} ausgewählt', { n: picked.size })}</span><button class="btn sm" id="mbAdd" ${picked.size ? '' : 'disabled'}>${t('Zu {m} hinzufügen', { m: mealName(meal) })}</button>`;
  $('#mbAdd').onclick = () => {
    let k = 0; const n = picked.size, date = ui.date, added = [];
    for (const f of picked.values()) { const p = defaultPortion(f); added.push(addEntry(f, p.g, p.label, meal, date, { unit: p.unit, qty: p.qty })); k += nutr(f, p.g).kcal; }
    endMulti(); go('library', { targetMeal: meal, query: '' });
    undoable(t('{n} Lebensmittel · {k} kcal hinzugefügt', { n, k: de(k) }), () => { S.entries[date] = (S.entries[date] || []).filter(x => !added.includes(x)); save(); rerender(); });
  };
}

// ---------- Typical amounts ----------
// The quick picks under the amount: household measures that fit the food – spoons for butter, oil, sugar, spreads and
// sauces, slices for cheese, a handful of nuts, a glass or bottle for drinks, small/normal/large for fruit and dishes –
// each with its weight. Typical German household values (1 TL Zucker ≈ 4 g, 1 EL Öl ≈ 10 g, 1 EL Butter ≈ 12 g,
// Glas 200 ml …); for drinks 1 ml counts as 1 g. Rules test the normalized name; the first one that fits wins.
const PORTION_RULES = [
  // spreads before butter: "Erdnussbutter" is a nut butter
  [/erdnussbutter|erdnussmus|mandelmus|cashewmus|nussmus|tahini|nuss-nougat|nougatcreme|nutella|schokoaufstrich|schokocreme/, [['1 TL', 7], ['aufs Brot', 15], ['1 EL', 16]]],
  [/\bbutter\b(?! ?(chicken|huhn|hahnchen|keks|brezel|croissant|kuchen|milch))|butterschmalz|margarine|\bghee\b|schmalz|streichfett/, [['1 TL', 5], ['aufs Brot', 7], ['1 EL', 12]]],
  [/(oliven|raps|sonnenblumen|kokos|lein|sesam|walnuss|kurbiskern|distel|erdnuss|traubenkern|avocado|brat|speise|mais|hanf|truffel)ol\b|^ol\b/, [['1 TL', 4], ['1 EL', 10], ['2 EL', 20]]],
  [/^(zucker|rohrzucker|brauner zucker|puderzucker|vollrohrzucker|kokosblutenzucker|birkenzucker|xylit|erythrit|vanillezucker|kandis)/, [['1 Würfel', 3], ['1 TL', 4], ['1 EL', 12]]],
  [/(tomaten|nudel|pasta|bolognese|arrabbiata|napoli|basilikum)(sauce|sosse)|\bsugo\b/, [['1 EL', 15], ['Portion zu Nudeln', 125]]],
  [/ketchup|\bsenf\b|mayo|remoulade|aioli|dressing|sauce|sosse|\bdip\b|pesto|essig|balsamico|sriracha|tabasco|\bbbq\b|tzatziki|guacamole|salsa/, [['1 TL', 5], ['1 EL', 15], ['Dip-Portion', 30]]],
  [/honig(?!melone)|sirup|marmelade|konfiture|gelee|fruchtaufstrich|dicksaft|apfelkraut|rubenkraut/, [['1 TL', 8], ['aufs Brot', 15], ['1 EL', 20]]],
  [/frischkase|kasecreme|philadelphia|ricotta|mascarpone|streichkase|hummus|aufstrich|schmand|creme fraiche|saure sahne|schmelzkase/, [['1 TL', 8], ['1 EL', 20], ['aufs Brot', 25]]],
  [/parmesan|grana padano|pecorino|gerieben|reibekase/, [['1 EL', 5], ['2 EL', 10], ['1 Handvoll', 20]]],
  [/mozzarella|burrata/, [['1 Scheibe', 25], ['½ Kugel', 63], ['1 Kugel', 125]]],
  [/gouda|edamer|emmentaler|butterkase|tilsiter|leerdammer|maasdamer|bergkase|cheddar|appenzeller|scheiblette|schnittkase|gruyere|jarlsberg|raclette/, [['1 Scheibe', 20], ['2 Scheiben', 40], ['3 Scheiben', 60]]],
  [/quark|skyr/, [['1 EL', 30], ['½ Becher', 125], ['1 Becher', 250]]],
  [/joghurt|jogurt|pudding/, [['1 EL', 20], ['Kleiner Becher', 150], ['1 Schale', 200]]],
  [/sahne|kaffeesahne|cremefine|kondensmilch/, [['1 EL', 15], ['1 Schuss', 30], ['½ Becher', 100]]],
  [/^(vollmilch|fettarme milch|milch|h-milch|frischmilch)\b|hafermilch|haferdrink|mandelmilch|mandeldrink|sojamilch|sojadrink|reisdrink|kokosdrink/, [['1 Schuss', 20], ['1 Glas', 200], ['1 Becher', 300]]],
  [/haferflocken|musli|granola|cornflakes|flakes|crunchy|porridge|haferkleie|cerealien/, [['1 EL', 8], ['1 Portion', 40], ['1 Schale', 60]]],
  [/mehl|griess|speisestarke|backpulver|kakaopulver|backkakao|paniermehl|semmelbrosel|kokosraspel|gemahlen/, [['1 TL', 3], ['1 EL', 10]]],
  [/chia|leinsamen|hanfsamen|sesam|kurbiskerne|sonnenblumenkerne|pinienkerne|flohsamen/, [['1 TL', 4], ['1 EL', 10], ['2 EL', 20]]],
  [/chips|flips|popcorn|salzstangen|nachos|knabber/, [['1 Handvoll', 20], ['1 Schale', 50], ['½ Tüte', 90]]],
  [/nuss|nusse|mandeln|cashew|pistazie|erdnusse|walnuss|haselnuss|macadamia|pekan|studentenfutter|nussmix/, [['½ Handvoll', 15], ['1 Handvoll', 30], ['2 Handvoll', 60]]],
  [/schokolade|schoki|zartbitter/, [['1 Stückchen', 5], ['¼ Tafel', 25], ['½ Tafel', 50], ['1 Tafel', 100]]],
  [/gummi|haribo|bonbon|lakritz|marshmallow/, [['5 Stück', 10], ['1 Handvoll', 25], ['½ Tüte', 100]]],
  [/\beis\b|eiscreme|speiseeis|gelato|sorbet/, [['1 Kugel', 50], ['2 Kugeln', 100], ['3 Kugeln', 150]]],
  [/beeren$|^kirschen|weintrauben/, [['1 Handvoll', 60], ['1 Schale', 150], ['Große Schale', 250]]],
];
const DRINK_RULES = [
  [/espresso|ristretto/, [['1 Espresso', 30], ['Doppio', 60]]],
  [/bier|pils|radler|weizen|helles|\blager\b|\bipa\b|stout|alster/, [['0,33 l', 330], ['0,5 l', 500]]],
  [/schorle|spritz|tonic|cocktail|mojito|caipirinha|longdrink|cuba libre/, [['1 Glas', 250], ['0,4 l', 400]]],
  [/sekt|prosecco|champagner|cava|cremant/, [['1 Glas (0,1 l)', 100], ['Flasche (0,75 l)', 750]]],
  [/wein(?!brand|trauben)|\brose\b|federweisser/, [['1 Glas (0,1 l)', 100], ['1 Glas (0,2 l)', 200], ['Flasche (0,75 l)', 750]]],
  [/schnaps|wodka|vodka|\bgin\b|\brum\b|whisk|likor|\bkorn\b|tequila|obstler|jagermeister|ouzo|grappa|sambuca|weinbrand|cognac|brandy/, [['1 Shot (2 cl)', 20], ['Doppelter (4 cl)', 40]]],
  [/kaffee|cappuccino|latte|flat white|\btee\b|chai|matcha|kakao|schokolade|gluhwein|punsch|bruhe/, [['1 Tasse', 200], ['1 Becher', 300]]],
  [/./, [['1 Glas', 200], ['0,33 l', 330], ['0,5 l', 500]]],
];
// "2 Scheiben", "3 Eier" …: the plural of what a serving counts; everything else becomes "2 Stück".
const PLURAL = { Scheibe: 'Scheiben', Ei: 'Eier', Keks: 'Kekse', Waffel: 'Waffeln', Kugel: 'Kugeln', Semmel: 'Semmeln', Praline: 'Pralinen', Zehe: 'Zehen', Brötchen: 'Brötchen', Riegel: 'Riegel',
  Würstchen: 'Würstchen', Knödel: 'Knödel', Messlöffel: 'Messlöffel', Stück: 'Stück', Täfelchen: 'Täfelchen' };
const SERVING_GENERIC = /^(Portion|Portion roh|EL|TL|Schale|Glas|Tasse|Handvoll|Becher|Teller|Bowl|Dose|Flasche|Packung|Shake|Shot)\b/;
const isDrinkFood = f => /Getränke/.test(f.cat || '') || (f.src === 'off' && /\d\s*(ml|cl|l)\b/i.test(f.quantity || ''));
function typicalPortions(food) {
  const s = food.serving?.g, lab = String(food.serving?.label || '').replace(/^ca\. /, ''), m = lab.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/);
  const dish = /^Gericht/.test(food.cat || '') || food.src === 'recipe', nm = norm(food.name), out = [];
  const scaled = () => [['Klein', Math.round(s * 0.7)], [lab, s], ['Groß', Math.round(s * 1.4)]];
  const rule = list => list.find(([re]) => re.test(nm))?.[1];
  if (dish) out.push(...(s ? scaled() : [['Klein', 250], ['1 Teller', 350], ['Groß', 500]]));
  else if (s && m && +m[1].replace(',', '.') === 1 && !SERVING_GENERIC.test(m[2]) && !isDrinkFood(food)) {
    // a serving that counts something (1 Apfel, 1 Scheibe, 1 Ei): small things in ones, twos and threes, big ones small/normal/large
    const noun = m[2].replace(/ \(.*\)$/, ''), pl = PLURAL[noun];
    out.push(...(s <= 60 ? [[lab, s], [`2 ${pl || 'Stück'}`, 2 * s], [`3 ${pl || 'Stück'}`, 3 * s]] : scaled()));
  } else {
    const r = (isDrinkFood(food) ? rule(DRINK_RULES) : rule(PORTION_RULES)) || (food.src === 'off' && /\d\s*(ml|cl|l)\b/i.test(food.quantity || '') ? rule(DRINK_RULES) : null);
    if (r) out.push(...r);
    else if (s && /^1 EL$/.test(lab)) out.push(['1 TL', Math.round(s / 3)], [lab, s], ['2 EL', 2 * s]);
    else if (s && /^1 TL$/.test(lab)) out.push([lab, s], ['2 TL', 2 * s], ['1 EL', 3 * s]);
    else if (s) out.push(...scaled());
    else if (/Gemüse/.test(food.cat || '')) out.push(['1 Handvoll', 50], ['Beilage', 150], ['Große Portion', 250]);
    else if (/Obst/.test(food.cat || '')) out.push(['1 Handvoll', 80], ['1 Schale', 150]);
    else if (/Fleisch|Fisch/.test(food.cat || '')) out.push(['Klein', 100], ['1 Portion', 150], ['Groß', 200]);
  }
  // the product's own serving and the whole pack, when they say something new
  const near = g => out.some(x => Math.abs(x[1] - g) <= g * 0.1);
  if (s && food.src !== 'base' && !near(s)) out.push([servName(food), s]);
  const pack = food.src === 'off' && String(food.quantity || '').match(/^(\d+(?:[.,]\d+)?)\s*(g|ml)$/i), pg = pack ? +pack[1].replace(',', '.') : 0;
  if (pg > 0 && pg <= 1000 && !near(pg)) out.push(['Ganze Packung', pg]);
  if (out.length < 3 && !isDrinkFood(food)) for (const g of [50, 100, 150, 200]) if (out.length < 4 && !near(g)) out.push([`${g} g`, g]);
  return out.filter(x => x[1] > 0).slice(0, 5);
}
// The name of a typical amount in the current language ("1 EL" → "1 tbsp", "aufs Brot" → "on bread").
const portionName = l => LANG === 'en' && EN[l] == null ? tFood(l) : t(l);
// Does the name already say how much it is ("0,5 l", "1 Glas (0,2 l)", "50 g")? Then no weight next to it.
const portionHasAmount = l => /\d\s*(g|ml|cl|l)\b|\(/.test(l);

// Things that are counted, not weighed – a wrap, a roll, an egg, a bar: their sheet starts at 1 serving instead of
// grams. By the name, and only with a serving of one piece's weight; rice, pasta, cereal and the rest stay in grams.
const COUNTED = /\b(wraps?|tortillas?|fladenbrote?|pitas?|brotchen|semmeln?|schrippen?|laugen\w*|brez(e|el|eln|n)|croissants?|bagels?|toast\w*|knackebrot\w*|zwiebacks?|ei(er)?|\w*riegel|\w*bars?|muffins?|donuts?|berliner|\w*burger|hot ?dogs?|wurstchen|wiener|frikadellen?|\w*cookies?|\w*kekse?)\b/;
const NOT_COUNTED = /chips|sauce|sosse|salat|nudel|mehl|aufstrich|likor|teig|creme|dip\b|gewurz|mix\b|pulver|brosel|\beis\b|eiscreme|joghurt|quark|cereal|flakes|crunchy|suppe|eintopf|gulasch|leber|nockerl|salzburger/;
const countedFood = f => { const g = f.piece?.g || f.serving?.g, n = norm(f.name); return g >= 5 && g <= 400 && !isDrinkFood(f) && COUNTED.test(n) && !NOT_COUNTED.test(n) && !/teller|schale|schussel/.test(norm(f.serving?.label))
  && !(f.src === 'base' && /^[\d.,]+ g$/.test(f.serving?.label || '')); };   // built-in: only a serving that names a piece
// "Portion: 62 g" (Open Food Facts) next to its weight said again: "Portion (62 g)"
const servName = f => { const l = f.serving?.label || 'Portion', m = l.match(/^Portion: ([\d.,]+)\s*g$/i);
  return m && Math.abs(parseFloat(m[1].replace(',', '.')) - f.serving.g) < 0.6 ? `Portion (${de(f.serving.g)} g)` : l; };

// ---------- Food sheet ----------
function foodSheet(food, { entry = null, date = ui.date, back = null } = {}) {
  const orig = S.fixes[food.id] && food.fixed ? null : food; food = withFix(food);
  const units = [['g', t('Gramm'), 1]];
  if (food.serving?.g) units.push(['serv', tFood(servName(food)), food.serving.g]);
  if (food.piece?.g) units.push(['pc', t('Stück'), food.piece.g]);
  if (/Getränke/.test(food.cat || '')) units.push(['ml', 'ml', 1]);
  // A new entry starts in grams (prefilled with the serving's weight) – unless it is counted (countedFood): then at
  // 1 piece or serving. The other units stay selectable.
  // an entry of a shared meal (my share) shows the whole amount in the pot; your part is the line below
  const cu = !entry && countedFood(food) && (units.find(u => u[0] === 'pc') || units.find(u => u[0] === 'serv'));
  let unit = entry ? (entry.unit || 'g') : cu ? cu[0] : 'g', qty = entry ? (entry.qty ?? entry.whole ?? entry.g) : cu ? 1 : r0(food.serving?.g || 100);
  if (!units.some(u => u[0] === unit)) { unit = 'g'; qty = entry ? entry.whole ?? entry.g : 100; }
  const part = entry && isShared(entry) ? entry.share : 0;
  let meal = entry ? entry.meal : (ui.targetMeal || mealDefault());
  // quick picks: as last time, then the typical amounts of this food (1 TL, aufs Brot, 1 EL … each with its weight)
  const presets = [], gu = isDrinkFood(food) && units.some(u => u[0] === 'ml') ? 'ml' : 'g';
  const last = !entry && Object.values(S.entries).flat().reverse().find(e => e.food.id === food.id && !e.quick);
  if (last) presets.push({ l: t('Wie zuletzt'), unit: last.unit || 'g', qty: last.qty ?? last.g });
  for (const [l, g] of typicalPortions(food)) presets.push({ l: portionName(l), unit: gu, qty: g, named: true, amt: !portionHasAmount(l) });
  let pick = null;
  const editable = S.recipes[food.id] ? 'recipe' : S.foods[food.id] ? 'custom' : null;
  const sv = food.serving?.g ? nutr(food, food.serving.g) : null, n100 = food.n || {};
  const nrow = (l, k, u, dd, cls = '') => `<div class="row-item${cls}"><span class="grow">${l}</span><span class="row-val">${de(n100[k] || 0, dd)} ${u}</span>${sv ? `<span class="row-val">${de(sv[k], dd)} ${u}</span>` : ''}</div>`;
  const micros = food.micro ? MICROS.filter(m => food.micro[m[0]]).map(([k, l, u, f]) => `<div class="row-item micro"><span class="grow">${t(l)}</span><span class="row-val">${de(food.micro[k] * f, 1)} ${u}</span>${sv ? `<span class="row-val">${de(food.micro[k] * f * food.serving.g / 100, 1)} ${u}</span>` : ''}</div>`).join('') : '';
  const badges = food.ns || food.nova ? `<div class="badges">${nutriBadge(food.ns)}${food.nova ? `<span class="tag">NOVA ${food.nova}</span>` : ''}</div>` : '';
  // packaged products and built-in foods can be corrected; own foods and dishes are edited directly
  const fixable = ['off', 'base'].includes(food.src), doubts = dataDoubts(food);
  const DOUBT = { kcal: 'Die Kalorien passen nicht zu Eiweiß, Kohlenhydraten und Fett.', impossible: 'Einige Werte sind unmöglich, z. B. mehr Zucker als Kohlenhydrate.', sloppy: 'Der Eintrag wurde offenbar nicht von der Packung abgeschrieben.' };
  openSheet(`<header class="sh-head food-head">${backBtn(back)}${foodIcon(food, true)}<div class="grow"><h2>${esc(food.name)}</h2><p class="sub">${esc(food.brand || tFood(food.cat) || '')}${food.code ? ' · ' + esc(food.code) : ''}</p>${badges}</div>
      <button class="close" id="fsFav" aria-label="${t('Favorit')}">${I('star', S.favorites[food.id] ? 'fill' : '')}</button><button class="close" data-close aria-label="${t('Schließen')}">${I('x')}</button></header>
    ${doubts.length ? `<div class="doubt"><span class="bs-emo">⚠️</span><div class="grow"><b>${t('Werte bitte mit der Packung vergleichen')}</b><span>${doubts.map(d => t(DOUBT[d])).join(' ')}</span></div><button class="btn sm" id="fsFix2">${t('Korrigieren')}</button></div>` : ''}
    <div class="live" id="fsLive"></div>
    ${part ? `<p class="hint flush fs-part" id="fsPart"></p>` : ''}
    <div class="amount"><input class="input qty" id="fsQty" type="text" inputmode="decimal" autocomplete="off" value="${inputNum(qty)}" aria-label="${t('Menge')}">
      <select class="input" id="fsUnit" aria-label="${t('Einheit')}">${units.map(u => `<option value="${u[0]}" ${u[0] === unit ? 'selected' : ''}>${esc(u[1])}${(u[0] === 'serv' || u[0] === 'pc') && !u[1].includes(`${de(u[2])} g`) ? ` (${de(u[2])} g)` : ''}</option>`).join('')}</select></div>
    <div class="chips presets">${presets.map((p, i) => `<button class="chip${p.named ? ' pchip' : ''}" data-pi="${i}">${esc(p.l)}${p.amt ? `<span>${de(p.qty)} ${p.unit}</span>` : ''}</button>`).join('')}</div>
    ${mealSeg(meal, 'fsMeal')}
    <button class="btn block" id="fsSave">${entry ? t('Speichern') : t('Zu {m} hinzufügen', { m: mealName(meal) })}</button>
    ${entry ? `<button class="btn plain danger-text block" id="fsDel">${t('Eintrag löschen')}</button>` : ''}
    ${editable ? `<button class="btn plain block" id="fsEdit">${t(editable === 'recipe' ? 'Gericht bearbeiten' : 'Lebensmittel bearbeiten')}</button>` : ''}
    ${editable === 'recipe' ? `<button class="btn plain block" id="fsShare">${I('share')}${t('Gericht teilen')}</button>` : ''}
    <div class="sec"><h4>${t('Nährwerte')}</h4><span class="cols"><span>100 g</span>${sv ? `<span>${t('Portion')}</span>` : ''}</span></div>
    <div class="card list ntable">${nrow(t('Energie'), 'kcal', 'kcal', 0)}${nrow(t('Protein'), 'p', 'g', 1)}${nrow(t('Kohlenhydrate'), 'c', 'g', 1)}${nrow(t('davon Zucker'), 'sug', 'g', 1, ' micro')}${nrow(t('Fett'), 'f', 'g', 1)}${nrow(t('Ballaststoffe'), 'fib', 'g', 1)}${nrow(t('Salz'), 'salt', 'g', 2)}${micros}</div>
    ${food.fixed ? `<p class="hint">${I('check')} ${t('Von dir korrigiert am {d}', { d: fmtShort(food.t || today()) })}</p>`
      : food.src === 'off' ? `<p class="hint">${t('Daten: Open Food Facts (ODbL) – Angaben können unvollständig sein.')}</p>` : ''}
    ${food.ai ? `<p class="hint">${I('sparkle')} ${t('Geschätzt von {m}: typische Werte, keine Packungsangaben.', { m: esc(food.ai.m || 'KI') })}${food.ai.note ? ' ' + esc(food.ai.note) : ''} ${t('Mit „Lebensmittel bearbeiten“ kannst du sie anpassen.')}</p>` : ''}
    ${!food.fixed && food.src === 'base' && food.brand ? `<p class="hint">${t('Nährwerte nach Angaben von {b} (Stand 12/2026), Portionsgewicht teils geschätzt – Rezepturen können sich ändern.', { b: esc(food.brand) })}</p>` : ''}
    ${fixable ? `<button class="btn plain block" id="fsFix">${I('pencil')}${t(food.fixed ? 'Korrektur ändern' : 'Werte stimmen nicht? Korrigieren')}</button>` : ''}`, sh => {
    const qi = $('#fsQty'), ui2 = $('#fsUnit');
    const grams = () => num(qi.value, 0, 1e4) * units.find(x => x[0] === ui2.value)[2];
    const live = () => { const n = nutr(food, grams());
      $('#fsLive').innerHTML = `<div class="live-k"><b>${de(n.kcal)}</b><span>kcal</span></div><div class="live-m">${MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${de(n[k], 1)} g</b></span>`).join('')}</div>`;
      if (part) $('#fsPart').textContent = t('Im Topf · dein Anteil {p}: {g} g, {k} kcal', { p: pctS(part), g: de(grams() * part), k: de(n.kcal * part) }); };
    qi.oninput = live;
    qi.onkeydown = e => { if (e.key === 'Enter') $('#fsSave').click(); };
    qi.onfocus = () => qi.select();   // typing replaces the prefilled amount
    // Switching the unit keeps the amount: 80 g → 2 × Portion (40 g) → 80 g.
    let prevU = ui2.value;
    ui2.onchange = () => {
      const g = num(qi.value, 0, 1e4) * units.find(x => x[0] === prevU)[2], u = units.find(x => x[0] === ui2.value); prevU = u[0];
      qi.value = inputNum(u[0] === 'g' || u[0] === 'ml' ? r0(g || 100) : Math.max(0.5, Math.round(g / u[2] * 2) / 2 || 1)); live();
    };
    live();
    $$('[data-pi]', sh).forEach(b => b.onclick = () => { const p = presets[+b.dataset.pi]; if (units.some(u => u[0] === p.unit)) ui2.value = prevU = p.unit; qi.value = inputNum(p.qty); pick = p.named ? p : null; live(); $$('[data-pi]', sh).forEach(x => x.classList.toggle('on', x === b)); });
    bindSeg(sh, 'fsMeal', m => { meal = m; if (!entry) $('#fsSave').textContent = t('Zu {m} hinzufügen', { m: mealName(m) }); });
    $('#fsFav').onclick = () => { if (S.favorites[food.id]) delete S.favorites[food.id]; else S.favorites[food.id] = { ...food }; save(); $('#fsFav').innerHTML = I('star', S.favorites[food.id] ? 'fill' : ''); toast(t(S.favorites[food.id] ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt')); };
    $('#fsSave').onclick = () => {
      const g = grams(); if (!(g > 0)) return toast(t('Bitte Menge eingeben')); if (g > 2e4) return toast(t('Menge zu groß'));
      const u = units.find(x => x[0] === ui2.value), q = num(qi.value, 0, 1e4);
      // a typical amount keeps its name in the diary: "1 EL (12 g)"
      const label = pick && pick.unit === u[0] && pick.qty === q ? (pick.amt ? `${pick.l} (${de(q)} ${u[0]})` : pick.l)
        : u[0] === 'g' ? `${de(q)} g` : u[0] === 'ml' ? `${de(q)} ml` : `${de(q, q % 1 ? 1 : 0)} × ${u[0] === 'serv' ? servName(food) : 'Stück'}`;
      if (entry) { Object.assign(entry, { g: part ? g * part : g, label, meal, unit: u[0], qty: q }); if (part) entry.whole = g; save(); rerender(); back ? back() : closeSheet(); return toast(t('Gespeichert')); }
      const e = addEntry(food, g, label, meal, date, { unit: u[0], qty: q });
      closeSheet(); go('library', { targetMeal: meal, date, query: '' });
      undoable(t('{name} hinzugefügt', { name: food.name }), () => deleteSilently(date, e));
    };
    if (entry) $('#fsDel').onclick = () => deleteEntry(date, entry, back);
    bindBack(sh, back);
    for (const id of ['#fsFix', '#fsFix2']) { const b = $(id, sh); if (b) b.onclick = () => fixSheet(food, f => foodSheet(f || orig || food, { entry, date, back })); }
    if (editable === 'recipe') $('#fsShare').onclick = () => shareRecipe(S.recipes[food.id]);
    if (editable) $('#fsEdit').onclick = () => editable === 'recipe' ? recipeSheet(S.recipes[food.id]) : customFoodSheet(S.foods[food.id]);
  });
}

// ---------- Custom foods ----------
function customFoodSheet(f = null, code = '', pre = null) {
  const src = f || pre, n = src?.n || {}, share = !!(code && !f && offShareUrl());
  const sub = pre ? t('Von {ai} abgelesen – vergleiche die Zahlen kurz mit dem Foto.', { ai: pre.ai }) : code ? t('Barcode {c} ist nicht bei Open Food Facts. Trage die Werte von der Verpackung ein – beim nächsten Scan wird das Produkt erkannt.', { c: esc(code) }) : '';
  openSheet(`${sheetHead(t(f ? 'Lebensmittel bearbeiten' : 'Eigenes Lebensmittel'), sub)}
    ${pre?.img ? `<button class="cf-photo" id="cfPhoto" aria-label="${t('Foto vergrößern')}"><img src="${pre.img}" alt=""></button>` : ''}
    ${!f && !pre ? `<button class="nf-ai sm" id="cfScan"><span class="nf-ai-ic">${I('camera')}</span><span class="grow"><b>${t('Packung fotografieren')}</b><span>${t('Die KI trägt die Werte für dich ein')}</span></span>${I('chevR', 'chev')}</button>` : ''}
    ${pre?.warn ? `<p class="hint warn">${t('Energie und Nährwerte passen nicht ganz zusammen – bitte die Zahlen prüfen.')}</p>` : ''}${pre?.note ? `<p class="hint">${esc(pre.note)}</p>` : ''}
    <div class="form">${field('cfName', t('Name'), src?.name || '', { ph: t('z. B. Omas Apfelkuchen'), mode: 'text' })}${field('cfBrand', t('Marke (optional)'), src?.brand || '', { mode: 'text' })}
    <div class="sec"><h4>${t(pre?.ml ? 'Nährwerte pro 100 ml' : 'Nährwerte pro 100 g')}</h4></div>
    <div class="grid2">${field('cfK', t('Kalorien'), inputNum(n.kcal), { unit: 'kcal' })}${field('cfP', t('Protein'), inputNum(n.p), { unit: 'g' })}${field('cfC', t('Kohlenhydrate'), inputNum(n.c), { unit: 'g' })}${field('cfF', t('Fett'), inputNum(n.f), { unit: 'g' })}
      ${field('cfS', t('Zucker'), inputNum(n.sug), { unit: 'g' })}${field('cfB', t('Ballaststoffe'), inputNum(n.fib), { unit: 'g' })}${field('cfSa', t('Salz'), inputNum(n.salt), { unit: 'g' })}${field('cfServ', t('Portion'), inputNum(src?.serving?.g), { unit: 'g' })}</div>
    ${pre?.pack ? `<p class="hint">${t('Packung: {g} g', { g: de(pre.pack) })}</p>` : ''}
    ${share ? `<div class="card list cf-share"><label class="row-item"><span class="grow"><span class="nm">${t('Für alle FitScan-Nutzer teilen')}</span><span class="sub">${t('Über Open Food Facts – dann findet jeder das Produkt beim Scannen.')}</span></span><input type="checkbox" class="switch" id="cfShare" checked></label>
      ${pre?.cvs?.length ? `<label class="row-item"><span class="grow"><span class="nm">${t('Fotos mitschicken')}</span><span class="sub">${t('Werden öffentlich – nur, wenn nichts Privates darauf zu sehen ist.')}</span></span><input type="checkbox" class="switch" id="cfShareImg"></label>` : ''}</div>` : ''}
    <button class="btn block" id="cfSave">${t('Speichern')}</button>${f ? `<button class="btn plain danger-text block" id="cfDel">${t('Löschen')}</button>` : ''}</div>`, () => {
    if (!f && !pre) setTimeout(() => $('#cfName')?.focus(), 250);
    if ($('#cfScan')) $('#cfScan').onclick = () => labelScan(code);
    if ($('#cfPhoto')) $('#cfPhoto').onclick = () => $('#cfPhoto').classList.toggle('big');
    if ($('#cfShare') && $('#cfShareImg')) $('#cfShare').onchange = () => { $('#cfShareImg').disabled = !$('#cfShare').checked; if (!$('#cfShare').checked) $('#cfShareImg').checked = false; };
    $('#cfSave').onclick = () => {
      const name = $('#cfName').value.trim(); if (!name) return toast(t('Bitte Namen eingeben'));
      const v = id => num($('#' + id).value, 0, id === 'cfK' ? 900 : id === 'cfServ' ? 5000 : 100);
      const id = f?.id || 'cust:' + (code || uid());
      const food = { id, src: 'custom', code: code || f?.code || '', name, brand: $('#cfBrand').value.trim(), cat: 'Eigene', n: { kcal: v('cfK'), p: v('cfP'), c: v('cfC'), f: v('cfF'), sug: v('cfS'), fib: v('cfB'), salt: v('cfSa') }, serving: v('cfServ') ? { g: v('cfServ'), label: (pre?.serving?.g === v('cfServ') && pre.serving.label) || f?.serving?.label || 'Portion' } : null };
      if (pre?.sat != null) food.micro = { 'saturated-fat': pre.sat };
      if (pre) food.label = { m: pre.ai, t: today() };
      else if (f?.micro) food.micro = f.micro;
      S.foods[id] = food; if (S.favorites[id]) S.favorites[id] = { ...food };
      if (share && $('#cfShare')?.checked) {
        const r = pre?.roles || {}, list = $('#cfShareImg')?.checked ? (pre.cvs || []).map((cv, i) => ({ cv, field: i === r.nutrition ? 'nutrition' : i === r.front ? 'front' : 'other' })) : [];
        offShare(food, pre, list.length ? { code: food.code, list } : null);
      }
      save(); toast(t('Gespeichert')); if (ui.tab === 'library') rerender(); foodSheet(food);
    };
    if (f) $('#cfDel').onclick = async () => {
      if (!await confirmSheet({ title: t('„{n}“ löschen?', { n: esc(f.name) }), text: t('Bereits eingetragene Mahlzeiten bleiben erhalten.'), ok: t('Löschen'), danger: true })) return;
      delete S.foods[f.id]; delete S.favorites[f.id]; save(); rerender(); toast(t('Gelöscht'));
    };
  });
}

// ---------- Correcting product data ----------
// The fields follow the EU nutrition label from top to bottom, so the numbers can be copied in the order they are printed.
function fixSheet(food, back) {
  const n = food.n || {}, sat = food.micro?.['saturated-fat'];
  const past = Object.values(S.entries).flat().filter(e => e.food?.id === food.id);
  const nums = [['fxK', 'Brennwert', n.kcal, 'kcal'], ['fxF', 'Fett', n.f, 'g'], ['fxSat', 'davon gesättigte', sat, 'g'], ['fxC', 'Kohlenhydrate', n.c, 'g'],
    ['fxS', 'davon Zucker', n.sug, 'g'], ['fxB', 'Ballaststoffe', n.fib, 'g'], ['fxP', 'Eiweiß', n.p, 'g'], ['fxSa', 'Salz', n.salt, 'g']];
  openSheet(`${sheetHead(t('Werte korrigieren'), t('Übernimm die Spalte „pro 100 g“ von der Packung – von oben nach unten.'))}
    <div class="form">${field('fxName', t('Name'), food.name, { mode: 'text' })}
    <div class="grid2">${nums.map(([id, l, v, u]) => field(id, t(l), inputNum(v), { unit: u })).join('')}${field('fxServ', t('Portion (optional)'), inputNum(food.serving?.g), { unit: 'g' })}</div>
    <p class="hint" id="fxChk"></p>
    ${past.length ? `<label class="row-item card"><span class="grow"><span class="nm">${t('Auch frühere Einträge korrigieren')}</span><span class="sub">${pl(past.length, 'Du hast das Produkt {n}-mal eingetragen', 'Du hast das Produkt {n}-mal eingetragen')}</span></span><input type="checkbox" class="switch" id="fxPast" checked></label>` : ''}
    <button class="btn block" id="fxSave">${t('Korrektur speichern')}</button>
    ${food.fixed ? `<button class="btn plain danger-text block" id="fxUndo">${t('Korrektur zurücknehmen')}</button>` : ''}
    ${food.src === 'off' && food.code ? `<p class="hint">${t('Damit die Werte für alle stimmen, kannst du sie auch bei Open Food Facts verbessern (kostenloses Konto).')} <a href="https://world.openfoodfacts.org/cgi/product.pl?type=edit&code=${encodeURIComponent(food.code)}" target="_blank" rel="noopener">${t('Bei Open Food Facts öffnen')}</a></p>` : ''}</div>`, sh => {
    const val = (id, max = id === 'fxK' ? 900 : id === 'fxServ' ? 5000 : 100) => { const s = $('#' + id, sh).value.trim(); return s === '' ? null : num(s, 0, max); };
    // live check: the energy must fit the macros – catches kJ typed as kcal and swapped columns
    const chk = () => {
      const k = val('fxK', 1e5), m = kcalFromMacros({ p: val('fxP'), c: val('fxC'), f: val('fxF'), fib: val('fxB') }), el = $('#fxChk', sh);
      let msg = '', bad = false;
      if (k && m) {
        if (Math.abs(k / 4.184 - m) < Math.max(20, m * 0.12) && k > m * 2) { msg = t('Das sieht nach kJ aus – trag die kcal-Zahl ein.'); bad = true; }
        else if (Math.abs(k - m) > Math.max(25, k * 0.15)) { msg = t('Aus Fett, Kohlenhydraten und Eiweiß ergeben sich etwa {m} kcal – bitte nochmal prüfen.', { m: de(m) }); bad = true; }
        else msg = '✓ ' + t('Kalorien und Nährwerte passen zusammen.');
      }
      el.textContent = msg; el.classList.toggle('warn', bad);
    };
    $$('input', sh).forEach(i => i.addEventListener('input', chk)); chk();
    $('#fxSave', sh).onclick = () => {
      const kcal = val('fxK'); if (!(kcal > 0)) return toast(t('Bitte Kalorien eingeben'));
      if (val('fxK', 1e5) > 900) return toast(t('Das sieht nach kJ aus – trag die kcal-Zahl ein.'));
      const nn = { kcal, p: val('fxP') ?? 0, c: val('fxC') ?? 0, f: val('fxF') ?? 0, sug: val('fxS') ?? 0, fib: val('fxB') ?? 0, salt: val('fxSa') ?? 0 };
      const micro = { ...(food.micro || {}) }, sv = val('fxSat'), sg = val('fxServ'); if (sv != null) micro['saturated-fat'] = sv; else delete micro['saturated-fat'];
      const fix = { name: $('#fxName', sh).value.trim() || food.name, n: nn, micro, serving: sg ? { g: sg, label: food.serving?.label || 'Portion' } : food.serving || null, t: today() };
      S.fixes[food.id] = fix;
      let changed = 0;
      if ($('#fxPast', sh)?.checked) for (const e of past) {
        e.food = { ...e.food, name: fix.name, n: { ...nn }, micro, serving: fix.serving };
        if (e.unit === 'serv' && fix.serving?.g && e.qty) e.g = e.qty * fix.serving.g;
        changed++;
      }
      save(); rerender();
      toast(changed ? pl(changed, 'Korrigiert · {n} Eintrag angepasst', 'Korrigiert · {n} Einträge angepasst') : t('Korrigiert'));
      back();
    };
    if (food.fixed) $('#fxUndo', sh).onclick = () => { delete S.fixes[food.id]; save(); rerender(); toast(t('Korrektur zurückgenommen')); back(); };
  });
}

// ---------- Recipes ----------
// fresh: r is only a starting point (a meal saved as a dish), not a dish being edited. back: return to the meal view.
function recipeSheet(r = null, { fresh = false, back = null } = {}) {
  const rec = r ? JSON.parse(JSON.stringify(r)) : { id: 'rec:' + uid(), name: '', portions: 2, items: [] }, editing = r && !fresh;
  const draw = (keepScroll = false) => {
    const f = recipeFood(rec), per = rec.items.length ? nutr(f, f.serving.g) : null;
    openSheet(`${sheetHead(t(editing ? 'Gericht bearbeiten' : 'Neues Gericht'), '', backBtn(back))}
      <div class="form">${field('rName', t('Name'), rec.name, { ph: t('z. B. Protein-Porridge'), mode: 'text' })}${field('rPort', t('Portionen'), rec.portions)}
      <div class="sec"><h4>${t('Zutaten')}</h4></div>
      <div class="card list">${rec.items.map((it, i) => `<div class="row-item"><div class="grow"><div class="nm">${esc(it.food.name)}</div><div class="sub">${de(nutr(it.food, it.g).kcal)} kcal</div></div>
        <span class="inline-in"><input data-ig="${i}" type="text" inputmode="decimal" autocomplete="off" value="${inputNum(it.g)}" aria-label="${t('Menge')}"><em>g</em></span><button class="icon-plain" data-ir="${i}" aria-label="${t('Entfernen')}">${I('x')}</button></div>`).join('') || `<p class="hint pad">${t('Noch keine Zutaten')}</p>`}</div>
      <label class="search-field">${I('search')}<input id="rq" type="search" placeholder="${t('Zutat suchen')}" autocomplete="off"></label><div id="rRes"></div>
      ${per ? `<div class="card"><div class="grid4">${stat(t('kcal/Portion'), de(per.kcal))}${MACROS.map(([k, l]) => stat(t(l), de(per[k]), 'g')).join('')}</div></div>` : ''}
      <button class="btn block" id="rSave">${t('Gericht speichern')}</button>${editing ? `<button class="btn plain danger-text block" id="rDel">${t('Löschen')}</button>` : ''}</div>`, sh => {
      bindBack(sh, back);
      $('#rName').oninput = e => rec.name = e.target.value;
      $('#rPort').oninput = e => rec.portions = Math.max(1, num(e.target.value, 0, 100) || 1);
      $('#rPort').onchange = () => draw(true);
      $$('[data-ig]', sh).forEach(i => i.onchange = () => { rec.items[+i.dataset.ig].g = num(i.value, 0, 1e4); draw(true); });
      $$('[data-ir]', sh).forEach(b => b.onclick = () => { rec.items.splice(+b.dataset.ir, 1); draw(true); });
      $('#rq').oninput = e => {
        const v = e.target.value.trim(), hit = v ? localSearch(v) : [], res = (hit.length ? hit : v ? similarFoods(v) : []).filter(x => x.id !== rec.id).slice(0, 8);
        $('#rRes').innerHTML = res.length ? `<div class="card list">${res.map(x => `<button class="row-item" data-add="${esc(x.id)}"><span class="grow"><span class="nm">${esc(x.name)}</span><span class="sub">${de(x.n.kcal)} kcal/100 g</span></span><span class="add-btn">${I('plus')}</span></button>`).join('')}</div>` : '';
        $$('[data-add]', $('#rRes')).forEach(el => el.onclick = () => { const x = res.find(y => y.id === el.dataset.add); rec.items.push({ g: x.serving?.g || 100, food: { id: x.id, name: x.name, n: x.n } }); draw(true); });
      };
      $('#rSave').onclick = () => {
        if (!rec.name.trim()) return toast(t('Bitte Namen eingeben')); if (!rec.items.length) return toast(t('Mindestens eine Zutat'));
        S.recipes[rec.id] = rec; save(); back ? back() : closeSheet(); ui.libTab = 'mine'; if (ui.tab === 'library') rerender(); toast(t('Gericht gespeichert'));
      };
      if (editing) $('#rDel').onclick = async () => {
        if (!await confirmSheet({ title: t('„{n}“ löschen?', { n: esc(rec.name) }), text: t('Bereits eingetragene Mahlzeiten bleiben erhalten.'), ok: t('Löschen'), danger: true })) return;
        delete S.recipes[rec.id]; delete S.favorites[rec.id]; save(); rerender(); toast(t('Gelöscht'));
      };
    }, { keepScroll });
  };
  draw();
}

// ---------- Barcode scanner ----------
// Own frame loop: every ~120 ms the area around the viewfinder is cut out of the video and decoded – with the native
// BarcodeDetector where it exists (Android Chrome), otherwise with zxing-wasm (iPhone, Firefox, desktop Safari).
// Only EAN/UPC codes with a valid check digit count, and a code must be read twice in a row before it is accepted.
// Misread guard (tested on zxing-cpp's real phone photos): conflicting readings in one image → no result, and a weak reading
// (fewer than 4 agreeing scan lines) must come out the same at another scale – this removed every wrong product number.
const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'], MIN_LINES = 4;
const ZX_OPTS = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, tryInvert: false, maxNumberOfSymbols: 4 };
const cam = { torch: false, torchCap: false, zoom: null, focus: false };
let scanStream = null, scanTimer = 0, scanSession = 0, noReadSince = 0, farHint = false, lastCode = '', lastAt = 0, cand = { code: '', n: 0, at: 0 }, darkSince = 0, isDark = false, zxPrepared = false;
const scanCanvas = document.createElement('canvas'), scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
const scanStatus = s => $('#scanStatus').textContent = s;
function scanMealUI() {
  const m = ui.targetMeal || mealDefault(), sel = $('#scanMeal');
  sel.innerHTML = MEALS.map(([k]) => `<option value="${k}" ${k === m ? 'selected' : ''}>${mealName(k)}</option>`).join('');
  $('#scanMealL').textContent = mealName(m);
}
$('#scanMeal').onchange = e => { ui.targetMeal = e.target.value; scanMealUI(); };
function scanModeUI() { const on = S.settings.continuousScan; $('#scanMode').classList.toggle('on', on); $('#scanModeL').textContent = t(on ? 'Serienscan an' : 'Serienscan aus'); }
function zxPrepare() {
  if (zxPrepared || !window.ZXingWASM) return; zxPrepared = true;
  const wasm = new URL('vendor/zxing_reader.wasm', document.baseURI).href;
  ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, prefix) => p.endsWith('.wasm') ? wasm : prefix + p }, fireImmediately: true }).catch(() => { zxPrepared = false; });
}
// Readings of one image ([{ text, format, lines, box: [x0, y0, x1, y1] }], image size w×h) → { code, lines } or null.
// Readings whose boxes touch belong to the same barcode; if they disagree without a clear winner, that barcode is unreadable.
// With several separate barcodes in view, the one nearest the centre wins.
function bestRead(rs, w, h) {
  const items = rs.map(r => ({ code: productCode(r.text, r.format), lines: r.lines ?? 99, box: r.box })).filter(r => r.code);
  const near = (a, b) => { const p = 0.25 * Math.max(a[2] - a[0], a[3] - a[1], b[2] - b[0], b[3] - b[1]); return a[0] - p <= b[2] && b[0] - p <= a[2] && a[1] - p <= b[3] && b[1] - p <= a[3]; };
  const groups = [];
  for (const it of items) { const g = groups.find(g => g.some(o => near(o.box, it.box))); g ? g.push(it) : groups.push([it]); }
  const dist = g => Math.min(...g.map(o => Math.hypot((o.box[0] + o.box[2]) / 2 - w / 2, (o.box[1] + o.box[3]) / 2 - h / 2)));
  const g = groups.sort((a, b) => dist(a) - dist(b))[0]; if (!g) return null;
  const m = new Map(); for (const o of g) m.set(o.code, Math.max(m.get(o.code) || 0, o.lines));
  const s = [...m].sort((a, b) => b[1] - a[1]);
  return s.length > 1 && s[0][1] < 2 * s[1][1] ? null : { code: s[0][0], lines: s[0][1] };
}
const zxBox = p => { const xs = [p.topLeft.x, p.topRight.x, p.bottomRight.x, p.bottomLeft.x], ys = [p.topLeft.y, p.topRight.y, p.bottomRight.y, p.bottomLeft.y]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
// zxing-wasm on a canvas (img = its ImageData if already read) → product code or ''.
async function zxRead(canvas, opts, img) {
  const read = async k => {
    let data = img;
    if (k !== 1 || !data) {
      const c = document.createElement('canvas'); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
      const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, c.width, c.height);
      data = x.getImageData(0, 0, c.width, c.height);
    }
    return bestRead((await ZXingWASM.readBarcodes(data, opts)).map(r => ({ text: r.text, format: r.format, lines: r.lineCount, box: zxBox(r.position) })), data.width, data.height);
  };
  const b = await read(1); if (!b) return '';
  if (b.lines >= MIN_LINES) return b.code;
  for (const k of [1.5, 0.75]) if ((await read(k))?.code === b.code) return b.code;
  return '';
}
// Second pass for blurry, small, dark or glare-hit codes: grey copy with contrast stretched (0.1 % tails clipped), then a fixed
// threshold. Synthetic test with real OFF codes: blurred 9 % → 91 %, dark 57 % → 100 %; real photos: no wrong numbers.
const ZX_FIXED = { ...ZX_OPTS, binarizer: 'FixedThreshold', tryDownscale: true };
function stretched(src) {
  const W = src.width, H = src.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const id = x.getImageData(0, 0, W, H), d = id.data, hist = new Uint32Array(256), cut = W * H * 0.001;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; d[i] = v; hist[v]++; }
  let lo = 0, hi = 255, acc = 0; while (lo < 255 && (acc += hist[lo]) < cut) lo++; acc = 0; while (hi > 0 && (acc += hist[hi]) < cut) hi--;
  const k = 255 / Math.max(16, hi - lo); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (d[i] - lo) * k));
  x.putImageData(id, 0, 0); return c;
}
const nativeRead = async (det, img) => bestRead((await det.detect(img)).map(r => ({ text: r.rawValue, format: r.format, box: [r.boundingBox.x, r.boundingBox.y, r.boundingBox.right, r.boundingBox.bottom] })), img.width, img.height)?.code || '';
// Decoder: (canvas, ImageData, frame number) → product code or ''. zxing alternates normal and fixed-threshold frames.
async function makeDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const sup = await BarcodeDetector.getSupportedFormats(), formats = SCAN_FORMATS.filter(f => sup.includes(f));
      if (formats.includes('ean_13')) { const d = new BarcodeDetector({ formats }); return { native: true, detect: (canvas, img) => nativeRead(d, img) }; }
    } catch {}
  }
  zxPrepare();
  return { native: false, detect: (canvas, img, n) => n % 2 ? zxRead(stretched(canvas), ZX_FIXED) : zxRead(canvas, ZX_OPTS, img) };
}
async function openScanner() {
  const session = ++scanSession;
  $('#scanner').classList.remove('hidden'); $('#scanTray').innerHTML = ''; scanModeUI(); scanMealUI();
  scanStatus(t('Kamera wird gestartet…')); $('#scanTorch').style.visibility = 'hidden'; $('#scanTorch').classList.remove('on'); $('#scanZoom').classList.add('hidden');
  Object.assign(cam, { torch: false, torchCap: false, zoom: null, focus: false }); cand = { code: '', n: 0, at: 0 }; isDark = false; darkSince = 0;
  const video = $('#scanVideo');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(t(location.protocol === 'https:' ? 'Kamera nicht verfügbar' : 'Kamera braucht HTTPS'));
    const [stream, det] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }),
      makeDetector()]);
    if (session !== scanSession) return stream.getTracks().forEach(tr => tr.stop());
    scanStream = stream; video.srcObject = stream; await video.play();
    if (session !== scanSession) return;
    setupCamera(det.native);
    scanStatus(t('Barcode in den Rahmen halten')); noReadSince = Date.now(); farHint = false;
    scanFrame(session, det.detect, 0);
  } catch (e) { if (session === scanSession) scanStatus(t('{e} – nutze „Nummer eingeben“ oder „Foto“.', { e: e.message || t('Kein Kamerazugriff') })); }
}
// Continuous autofocus, zoom slider (remembered) and torch – whatever the camera offers.
function setupCamera(native) {
  const tr = scanStream?.getVideoTracks()[0], caps = tr?.getCapabilities?.() || {};
  cam.focus = (caps.focusMode || []).includes('continuous');
  cam.torchCap = !!caps.torch; $('#scanTorch').style.visibility = cam.torchCap ? 'visible' : 'hidden';
  const z = caps.zoom;
  if (z && z.max > z.min) {
    // Zoom makes you hold the phone further away, inside the lens's close-focus range: iPhone lenses focus from about
    // 15–20 cm only, closer than that every frame is blurred (the native apps switch to the macro lens, a web page can't).
    const want = S.settings.scanZoom2 ?? (native ? z.min : 2);
    cam.zoom = Math.min(z.max, Math.max(z.min, want));
    const r = $('#scanZoom'); Object.assign(r, { min: z.min, max: Math.min(z.max, 8), step: z.step || 0.1, value: cam.zoom }); r.classList.remove('hidden');
  }
  camApply();
}
async function camApply() {
  const tr = scanStream?.getVideoTracks()[0]; if (!tr) return;
  const adv = []; if (cam.focus) adv.push({ focusMode: 'continuous' }); if (cam.zoom != null) adv.push({ zoom: cam.zoom });
  if (adv.length) await tr.applyConstraints({ advanced: adv }).catch(() => {});
  if (cam.torch) await torchApply(true);
}
const torchApply = on => scanStream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on }] }).then(() => true, () => false) ?? Promise.resolve(false);
// The viewfinder rectangle in video pixels (object-fit: cover), with some margin, downscaled for speed.
function grabFrame(v) {
  const vw = v.videoWidth, vh = v.videoHeight, box = v.getBoundingClientRect(), fr = $('.scan-frame').getBoundingClientRect();
  const s = Math.max(box.width / vw, box.height / vh), ox = (box.width - vw * s) / 2, oy = (box.height - vh * s) / 2;
  const px = fr.width * 0.12, py = fr.height * 0.2;
  let x = (fr.left - box.left - px - ox) / s, y = (fr.top - box.top - py - oy) / s, w = (fr.width + 2 * px) / s, h = (fr.height + 2 * py) / s;
  if (!(w > 0 && h > 0)) { x = 0; y = 0; w = vw; h = vh; }
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(vw - x, w); h = Math.min(vh - y, h);
  const k = Math.min(1, 1280 / w), cw = Math.round(w * k), ch = Math.round(h * k);
  if (scanCanvas.width !== cw || scanCanvas.height !== ch) { scanCanvas.width = cw; scanCanvas.height = ch; }
  scanCtx.drawImage(v, x, y, w, h, 0, 0, cw, ch);
  return scanCtx.getImageData(0, 0, cw, ch);
}
// Average brightness of the cut-out; after 1.5 s of darkness show a hint (torch if available).
function checkLight(img) {
  const d = img.data; let sum = 0, n = 0; for (let i = 0; i < d.length; i += 64) { sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; n++; }
  const dark = sum / n < 50, now = Date.now();
  if (!dark) { darkSince = 0; if (isDark) { isDark = false; scanStatus(t('Barcode in den Rahmen halten')); } return; }
  darkSince ||= now;
  if (!isDark && now - darkSince > 1500 && !cam.torch) { isDark = true; scanStatus(t(cam.torchCap ? 'Zu dunkel – Licht einschalten' : 'Zu dunkel – mehr Licht nötig')); }
}
// Two identical readings within 1.5 s → accepted.
function confirmRead(code) {
  const now = Date.now();
  cand = code === cand.code && now - cand.at < 1500 ? { code, n: cand.n + 1, at: now } : { code, n: 1, at: now };
  if (cand.n < 2) return false;
  cand = { code: '', n: 0, at: 0 }; return true;
}
function scanFrame(session, detect, n) {
  if (session !== scanSession) return;
  const v = $('#scanVideo'), next = ms => { if (session === scanSession) scanTimer = setTimeout(() => scanFrame(session, detect, n + 1), ms); };
  if (v.readyState < 2 || !v.videoWidth) return next(100);
  let img; try { img = grabFrame(v); checkLight(img); } catch { return next(250); }
  detect(scanCanvas, img, n).then(code => {
    if (session !== scanSession) return;
    if (code) { noReadSince = Date.now(); if (farHint) { farHint = false; scanStatus(t('Barcode in den Rahmen halten')); } }
    else if (!farHint && !isDark && Date.now() - noReadSince > 2500) { farHint = true; scanStatus(t('Unscharf? Handy etwas weiter weg halten – etwa 20 cm')); }
    if (code && confirmRead(code)) onScanned(code);
    next(code ? 30 : 60);
  }, () => next(250));
}
function stopStream() {
  scanSession++; clearTimeout(scanTimer);
  scanStream?.getTracks().forEach(tr => tr.stop()); scanStream = null; $('#scanVideo').srcObject = null;
}
function closeScanner() {
  const added = $('#scanTray').children.length; stopStream(); $('#scanner').classList.add('hidden');
  if (added) go('library', { targetMeal: ui.targetMeal || mealDefault(), query: '' });
}
function onScanned(code) {
  if (code === lastCode && Date.now() - lastAt < 3000) return;
  lastCode = code; lastAt = Date.now(); navigator.vibrate?.(60); beep();
  if (S.settings.continuousScan && scanStream) { pushScan(code); return serialAdd(code); }
  stopStream(); $('#scanner').classList.add('hidden');
  handleBarcode(code);
}
async function serialAdd(code) {
  scanStatus(t('Suche {c}…', { c: code }));
  try {
    const p = (await lookupBarcode(code)).product;
    if (!p) return scanStatus(t('{c}: nicht gefunden', { c: code }));
    const pt = defaultPortion(p), meal = ui.targetMeal || mealDefault();
    addEntry(p, pt.g, pt.label, meal, ui.date, { unit: pt.unit, qty: pt.qty });
    $('#scanTray').insertAdjacentHTML('afterbegin', `<div class="tray-item">${I('check')}<span class="grow">${esc(p.name)}</span><b>${de(nutr(p, pt.g).kcal)} kcal</b></div>`);
    scanStatus(t('Hinzugefügt – nächsten Barcode scannen')); noReadSince = Date.now(); farHint = false;
  } catch { scanStatus(t('Keine Verbindung')); }
}
$('#scanClose').onclick = closeScanner;
$('#scanMode').onclick = () => { S.settings.continuousScan = !S.settings.continuousScan; save(); scanModeUI(); };
$('#scanTorch').onclick = async () => {
  if (!scanStream) return; cam.torch = !cam.torch;
  if (!await torchApply(cam.torch) && cam.torch) { cam.torch = false; toast(t('Licht nicht unterstützt')); }
  $('#scanTorch').classList.toggle('on', cam.torch); if (cam.torch && isDark) { isDark = false; scanStatus(t('Barcode in den Rahmen halten')); }
};
$('#scanZoom').oninput = e => { cam.zoom = +e.target.value; S.settings.scanZoom2 = cam.zoom; camApply(); };
$('#scanZoom').onchange = () => save();
$('#scanManual').onclick = () => { closeScanner(); manualBarcode(); };
$('#scanFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return; scanStatus(t('Foto wird gelesen…'));
  let code = ''; try { code = await decodeImageFile(file); } catch {}
  if (code) onScanned(code); else scanStatus(t('Kein Barcode im Foto gefunden'));
};
// Photos go through the browser's own decoder (HEIC, EXIF rotation), then the same detectors with extra effort.
async function decodeImageFile(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  if ('BarcodeDetector' in window) { try { const code = await nativeRead(new BarcodeDetector({ formats: SCAN_FORMATS }), img); if (code) return code; } catch {} }
  zxPrepare();
  return await zxRead(c, { ...ZX_OPTS, tryInvert: true, tryDownscale: true }, img) || zxRead(stretched(c), { ...ZX_FIXED, tryDownscale: true });
}
function manualBarcode() {
  openSheet(`${sheetHead(t('Barcode eingeben'), t('Die Ziffern unter dem Strichcode (EAN/UPC, 8–13 Stellen).'))}
    <div class="form">${field('mbCode', t('Barcode'), '', { ph: '4000417025005', mode: 'numeric' })}<button class="btn block" id="mbGo">${t('Produkt suchen')}</button></div>`, () => {
    const goFn = () => {
      const c = $('#mbCode').value.replace(/\D/g, ''); if (c.length < 6) return toast(t('Ungültiger Code'));
      if ([8, 12, 13].includes(c.length) && !gtinOk(c)) return toast(t('Prüfziffer stimmt nicht – bitte Ziffern prüfen'));
      handleBarcode(c);
    };
    $('#mbGo').onclick = goFn; $('#mbCode').onkeydown = e => { if (e.key === 'Enter') goFn(); }; setTimeout(() => $('#mbCode')?.focus(), 250);
  });
}
async function handleBarcode(code) {
  code = normCode(code); pushScan(code);
  openSheet(`${sheetHead(t('Suche {c}…', { c: esc(code) }))}<div class="spinner"></div>`);
  try {
    const { product, cached } = await lookupBarcode(code);
    if (!product) return openSheet(`${sheetHead(t('Produkt nicht gefunden'))}<p class="lead">${t('Der Barcode {c} fehlt noch in Open Food Facts. Fotografiere einfach die Packung – die KI liest Name und Nährwerte ab, und beim nächsten Scan kennt FitScan das Produkt.', { c: `<b>${esc(code)}</b>` })}</p>
      <button class="nf-ai" id="nfPhoto"><span class="nf-ai-ic">${I('camera')}</span><span class="grow"><b>${t('Packung fotografieren')}</b><span>${t('Nährwerttabelle, gern auch die Vorderseite – {ai} liest alles ab', { ai: MS.name() })}</span></span>${I('chevR', 'chev')}</button>
      <div class="stack"><button class="btn block secondary" id="nfAdd">${I('pen')}${t('Selbst eintippen')}</button>
      <button class="btn block secondary" id="nfScan">${t('Weiter scannen')}</button><button class="btn block secondary" id="nfName">${t('Per Name suchen')}</button></div>
      <div id="nfSib"></div>
      <a class="btn block plain" href="https://world.openfoodfacts.org/cgi/product.pl?type=search_or_add&action=process&code=${encodeURIComponent(code)}" target="_blank" rel="noopener">${t('Bei Open Food Facts eintragen')}</a>`, sh => {
      $('#nfPhoto', sh).onclick = () => labelScan(code);
      $('#nfAdd', sh).onclick = () => customFoodSheet(null, code);
      $('#nfScan', sh).onclick = () => { closeSheet(); openScanner(); };
      $('#nfName', sh).onclick = () => { closeSheet(); go('library', { query: '' }); setTimeout(() => $('#lq')?.focus(), 250); };
      brandSiblings(code).then(list => {
        const box = $('#nfSib'); if (!box || !list.length) return;
        const brand = (list.map(f => f.brand).filter(Boolean).sort((a, b) => list.filter(f => f.brand === b).length - list.filter(f => f.brand === a).length)[0] || '').split(',')[0].trim();
        box.innerHTML = `<div class="sec"><h4>${brand ? t('Ähnliche von {b}', { b: esc(brand) }) : t('Ähnliche Produkte')}</h4></div>
          <p class="hint nf-sib-h">${t('Vom selben Hersteller – nicht genau dein Produkt. Nimm eins nur, wenn es wirklich passt.')}</p><div class="card list">${list.map(foodRow).join('')}</div>`;
        bindList(box, list);
      }).catch(() => {});
    });
    if (!product.hasNutr && product.src === 'off') toast(t('Hinweis: Für dieses Produkt fehlen Nährwerte – bitte prüfen'));
    else if (cached && product.src === 'off' && !navigator.onLine) toast(t('Aus lokalem Speicher (offline verfügbar)'));
    foodSheet(product);
  } catch (e) {
    openSheet(`${sheetHead(t('Keine Verbindung'))}<p class="lead">${t('Open Food Facts ist gerade nicht erreichbar. Versuche es gleich nochmal oder lege das Produkt selbst an.')}</p>
      <div class="stack"><button class="btn block" id="nfRetry">${t('Erneut versuchen')}</button><button class="btn block secondary" id="nfAdd">${t('Selbst anlegen')}</button></div>`, () => { $('#nfRetry').onclick = () => handleBarcode(code); $('#nfAdd').onclick = () => customFoodSheet(null, code); });
  }
}
