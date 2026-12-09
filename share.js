'use strict';
/* FitScan – share a meal or a recipe as a link. The dish travels inside the link itself (#share=…, compressed JSON),
   so nothing is uploaded and no server is needed. The receiver opens the link (or pastes it in the app) and adds it. */
const SHARE_NV = ['kcal', 'p', 'c', 'f', 'fib', 'sug', 'salt'];
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const OFF_IMG = /^https:\/\/images\.openfoodfacts\.org\/[\w./-]+$/;

// ---------- Encoding ----------
const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pipeBytes = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// 'z' + deflate-raw + base64url; 'j' + plain base64url where the browser cannot compress.
async function encodeShare(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (window.CompressionStream) try { return 'z' + b64u(await pipeBytes(raw, new CompressionStream('deflate-raw'))); } catch {}
  return 'j' + b64u(raw);
}
async function decodeShare(code) {
  if (code.length > 30000) throw new Error('size');
  const bytes = unb64u(code.slice(1));
  const raw = code[0] === 'z' ? await pipeBytes(bytes, new DecompressionStream('deflate-raw')) : code[0] === 'j' ? bytes : null;
  if (!raw || raw.length > 500000) throw new Error('format');
  return cleanShare(JSON.parse(new TextDecoder().decode(raw)));
}
// The code from a link, a message containing the link, or the bare code.
function shareCodeFrom(text) {
  const s = String(text || ''), m = s.match(/#share=([zj][A-Za-z0-9_-]+)/) || s.trim().match(/^([zj][A-Za-z0-9_-]{16,})$/);
  return m ? m[1] : '';
}

// ---------- Payload ----------
// Compact form: { v: 1, t: 'meal'|'recipe', n: name, m: meal, p: portions, e: [{ g, l: label, u: unit, q: qty, k: quick, f: food }] }
function packFood(food) {
  const src = food.src || String(food.id || '').split(':')[0];
  const o = { n: food.name, v: SHARE_NV.map(k => r1(+food.n?.[k] || 0)) };
  if (food.brand) o.b = food.brand;
  if (food.code) o.c = food.code;
  if (food.serving?.g) o.s = [r1(food.serving.g), food.serving.label || 'Portion'];
  if (OFF_IMG.test(food.img || '')) o.i = food.img;
  if (food.ns) o.ns = food.ns;
  if (food.nova) o.no = food.nova;
  if (food.micro) o.m = food.micro;
  if (src === 'off' || src === 'base') { o.src = src; o.id = food.id; }
  return o;
}
function mealPayload(date, meal) {
  return { v: 1, t: 'meal', m: meal, e: (S.entries[date] || []).filter(e => e.meal === meal)
    .map(e => ({ g: r1(e.whole ?? e.g), l: e.label, u: e.unit, q: e.qty, k: e.quick ? 1 : undefined, f: packFood(e.food) })) };
}
const recipePayload = r => ({ v: 1, t: 'recipe', n: r.name, p: r.portions || 1, e: r.items.map(it => ({ g: r1(it.g), f: packFood(it.food) })) });

// Everything in a link comes from someone else: check types, clamp numbers, cut strings.
const sStr = (x, max = 120) => typeof x === 'string' ? x.slice(0, max).trim() : '';
const sNum = (x, max) => { const v = +x; return Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0; };
function unpackFood(o) {
  if (!isObj(o) || !sStr(o.n) || !Array.isArray(o.v)) return null;
  const n = {}; SHARE_NV.forEach((k, i) => n[k] = sNum(o.v[i], 20000));
  const known = (o.src === 'off' || o.src === 'base') && /^(off|base):[\w-]{1,40}$/.test(o.id || '');
  const f = { id: known ? o.id : 'shared:' + uid(), src: known ? o.src : 'shared', name: sStr(o.n), brand: sStr(o.b), cat: '', n,
    code: /^\d{8,14}$/.test(o.c || '') ? o.c : '', serving: Array.isArray(o.s) && sNum(o.s[0], 5000) > 0 ? { g: sNum(o.s[0], 5000), label: sStr(o.s[1], 60) || 'Portion' } : null };
  if (OFF_IMG.test(o.i || '')) f.img = o.i;
  if (/^[a-e]$/.test(o.ns || '')) f.ns = o.ns;
  if ([1, 2, 3, 4].includes(+o.no)) f.nova = +o.no;
  if (isObj(o.m)) { const m = {}; for (const [k] of MICROS) if (+o.m[k] > 0) m[k] = sNum(o.m[k], 1e4); if (Object.keys(m).length) f.micro = m; }
  return f;
}
function cleanShare(o) {
  if (!isObj(o) || o.v !== 1 || !Array.isArray(o.e)) throw new Error('format');
  const items = o.e.slice(0, 80).map(x => {
    if (!isObj(x)) return null;
    const food = unpackFood(x.f), g = sNum(x.g, 2e4); if (!food || !(g > 0)) return null;
    const quick = !!x.k; if (quick) Object.assign(food, { id: 'quick:' + uid(), src: 'quick' });
    const unit = ['g', 'ml', 'serv', 'pc'].includes(x.u) ? x.u : 'g';
    return { food, g, quick, unit, qty: sNum(x.q, 1e4) || g, label: sStr(x.l, 60) || `${de(g)} g` };
  }).filter(Boolean);
  if (!items.length) throw new Error('empty');
  const type = o.t === 'recipe' ? 'recipe' : 'meal';
  return { type, name: sStr(o.n, 80), meal: MEALS.some(m => m[0] === o.m) ? o.m : null, portions: type === 'recipe' ? Math.max(1, sNum(o.p, 100) || 1) : 1, items };
}
const shareTitle = p => p.name || (p.meal ? mealName(p.meal) : t('Geteiltes Gericht'));
function shareTotals(items, f = 1) {
  const tot = Object.fromEntries(NKEYS.map(k => [k, 0]));
  for (const it of items) { const n = nutr(it.food, it.g); for (const k in tot) tot[k] += n[k] * f; }
  return tot;
}
const fmtQty = q => de(q, Number.isInteger(q) ? 0 : Number.isInteger(Math.round(q * 1000) / 100) ? 1 : 2);
// An entry's amount scaled by f → { g, label, unit, qty }.
function scaleItem(it, f) {
  if (f === 1) return { g: it.g, label: it.label, unit: it.unit, qty: it.qty };
  const g = r1(it.g * f), qty = it.qty * f;
  if (it.unit === 'g' || it.unit === 'ml') return { g, unit: it.unit, qty: r1(qty), label: `${de(qty)} ${it.unit}` };
  const m = it.label.match(/^[\d.,\s]+×\s*(.+)$/);
  return m ? { g, unit: it.unit, qty, label: `${fmtQty(qty)} × ${m[1]}` } : { g, unit: 'g', qty: g, label: `${de(g)} g` };
}
const itemRow = (it, f = 1) => {
  const s = it.quick ? { label: t('Schnelleintrag') } : scaleItem(it, f), k = nutr(it.food, it.g).kcal * f;
  return `<div class="row-item shared-item">${foodIcon(it.food)}<div class="grow"><div class="nm">${esc(it.food.name)}</div><div class="sub">${esc(tFood(s.label))}</div></div><div class="kcal">${de(k)}</div></div>`;
};
const macroLine = n => `<div class="live-k"><b>${de(n.kcal)}</b><span>kcal</span></div><div class="live-m">${MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${de(n[k], 1)} g</b></span>`).join('')}</div>`;

// ---------- Sending ----------
function shareMeal(date, meal) { shareSheet(mealPayload(date, meal)); }
function shareRecipe(r) { shareSheet(recipePayload(r)); }
// The link is built first, then sent from a button tap – iOS only opens the share menu directly from a tap.
function shareSheet(payload) {
  let view; try { view = cleanShare(JSON.parse(JSON.stringify(payload))); } catch { return toast(t('Nichts zum Teilen')); }
  const title = shareTitle(view), per = view.type === 'recipe' ? 1 / view.portions : 1, tot = shareTotals(view.items, per);
  let url = '', text = '';
  openSheet(`${sheetHead(t('„{n}“ teilen', { n: esc(title) }), t('Wer FitScan hat, übernimmt es mit einem Tipp – praktisch, wenn ihr das Gleiche esst.'))}
    <div class="live">${macroLine(tot)}</div>${view.type === 'recipe' ? `<p class="hint flush share-per">${t('Pro Portion · {n} Portionen', { n: de(view.portions, 1) })}</p>` : ''}
    <div class="card list">${view.items.map(it => itemRow(it)).join('')}</div>
    <div class="stack">${navigator.share ? `<button class="btn block" id="shSend" disabled>${I('share')}${t('Link senden')}</button>` : ''}<button class="btn block ${navigator.share ? 'secondary' : ''}" id="shCopy" disabled>${t('Link kopieren')}</button></div>
    <p class="hint">${t('Das Gericht steckt im Link selbst – es wird nichts hochgeladen.')}</p>`, async sh => {
    try { url = location.href.split('#')[0].split('?')[0] + '#share=' + await encodeShare(payload); }
    catch { return toast(t('Teilen fehlgeschlagen')); }
    text = t('{n} · {k} kcal – in FitScan übernehmen:', { n: title, k: de(tot.kcal) });
    $$('#shSend,#shCopy', sh).forEach(b => b.disabled = false);
    if ($('#shSend')) $('#shSend').onclick = async () => {
      try { await navigator.share({ title: 'FitScan', text, url }); closeSheet(); }
      catch (e) { if (e?.name !== 'AbortError') copyLink(); }
    };
    $('#shCopy').onclick = copyLink;
  });
  async function copyLink() {
    try { await navigator.clipboard.writeText(text + '\n' + url); toast(t('Link kopiert – jetzt in eine Nachricht einfügen')); }
    catch { toast(t('Kopieren nicht möglich')); }
  }
}

// ---------- Receiving ----------
// A link opened in the browser: #share=… is read once and removed from the address.
function checkShareLink() {
  const code = shareCodeFrom(location.hash); if (!code) return false;
  const link = location.href; history.replaceState(null, '', location.pathname + location.search);
  openShared(code, link); return true;
}
addEventListener('hashchange', checkShareLink);
async function openShared(code, link = '') {
  let p; try { p = await decodeShare(code); } catch { return toast(t('Dieser Link ist unvollständig oder beschädigt.')); }
  importSheet(p, link);
}
// In the app: take the link from the clipboard (iOS asks once with "Paste"), otherwise let the user paste it.
async function pasteShared() {
  let text = ''; try { text = await navigator.clipboard.readText(); } catch {}
  const code = shareCodeFrom(text); if (code) return openShared(code);
  openSheet(`${sheetHead(t('Geteiltes Gericht einfügen'), t('Den Link aus der Nachricht kopieren und hier einfügen.'))}
    <div class="form">${field('shIn', t('Link'), '', { ph: 'https://…#share=…', mode: 'url' })}<button class="btn block" id="shGo">${t('Übernehmen')}</button></div>`, () => {
    setTimeout(() => $('#shIn')?.focus(), 250);
    $('#shIn').onkeydown = e => { if (e.key === 'Enter') $('#shGo').click(); };
    $('#shGo').onclick = () => { const c = shareCodeFrom($('#shIn').value); c ? openShared(c) : toast(t('Kein FitScan-Link gefunden')); };
  });
}
function importSheet(p, link = '') {
  const FACTORS = [0.5, 0.75, 1, 1.25, 1.5, 2], frac = { 0.5: '½', 0.75: '¾', 1.25: '1¼', 1.5: '1½' };
  const isRecipe = p.type === 'recipe', title = shareTitle(p), date = ui.date;
  // Opened in Safari on an iPhone: the home-screen app keeps its own data, so offer to carry the link over.
  const inBrowser = isIOS && !isStandalone() && !!link;
  const rec = { id: 'rec:' + uid(), name: title, portions: p.portions, items: p.items.map(it => ({ g: it.g, food: it.food })) };
  let f = 1, meal = p.meal || ui.targetMeal || mealDefault();
  const per = () => isRecipe ? 1 / p.portions : 1;
  const addLabel = () => t('Zu {m} hinzufügen', { m: mealName(meal) });
  openSheet(`${sheetHead(esc(title), isRecipe ? t('Geteiltes Gericht · {n} Portionen', { n: de(p.portions, 1) }) : t('Geteilte Mahlzeit · {n} Lebensmittel', { n: p.items.length }))}
    ${inBrowser ? `<div class="card share-hint"><b>${t('FitScan auf dem Home-Bildschirm?')}</b><p>${t('Das hier ist Safari – deine Einträge liegen in der App. Link kopieren, FitScan öffnen und unter Lebensmittel auf „Geteiltes Gericht einfügen“ tippen.')}</p><button class="btn sm" id="shLink">${t('Link kopieren')}</button></div>` : ''}
    <div class="live" id="shLive"></div>${isRecipe ? `<p class="hint flush share-per">${t('1× = eine Portion')}</p>` : ''}
    <div class="chips presets">${FACTORS.map(x => `<button class="chip${x === 1 ? ' on' : ''}" data-f="${x}">${(frac[x] || x) + '×'}</button>`).join('')}</div>
    <div class="card list" id="shItems"></div>
    ${mealSeg(meal, 'shMeal')}
    <div class="stack"><button class="btn block" id="shAdd">${addLabel()}</button><button class="btn block secondary" id="shSave">${t('Als Gericht speichern')}</button></div>
    <p class="hint">${t('Wird für {d} eingetragen. Mengen kannst du danach im Tagebuch anpassen.', { d: dayLabel(date) })}</p>`, sh => {
    const draw = () => {
      $('#shLive').innerHTML = macroLine(shareTotals(p.items, f * per()));
      $('#shItems').innerHTML = p.items.map(it => itemRow(it, isRecipe ? 1 : f)).join('');
    };
    draw();
    $$('[data-f]', sh).forEach(b => b.onclick = () => { f = +b.dataset.f; $$('[data-f]', sh).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    bindSeg(sh, 'shMeal', m => { meal = m; $('#shAdd').textContent = addLabel(); });
    if ($('#shLink')) $('#shLink').onclick = async () => {
      try { await navigator.clipboard.writeText(link); toast(t('Link kopiert – jetzt FitScan öffnen')); } catch { toast(t('Kopieren nicht möglich')); }
    };
    $('#shAdd').onclick = () => {
      let added;
      if (isRecipe) {
        const food = recipeFood(rec);
        added = [addEntry(food, r1(food.serving.g * f), `${fmtQty(f)} × Portion`, meal, date, { unit: 'serv', qty: f })];
      } else added = p.items.map(it => {
        if (it.quick) return addEntry({ ...it.food, id: 'quick:' + uid(), n: Object.fromEntries(NKEYS.map(k => [k, r1((+it.food.n[k] || 0) * f)])) }, 100, 'Schnelleintrag', meal, date, { quick: true });
        const s = scaleItem(it, f); return addEntry(it.food, s.g, s.label, meal, date, { unit: s.unit, qty: s.qty });
      });
      const k = added.reduce((a, e) => a + nutr(e.food, e.g).kcal, 0);
      closeSheet(); ui.targetMeal = null; go('diary', { date });
      undoable(isRecipe ? t('„{n}“ · {k} kcal zu {m}', { n: title, k: de(k), m: mealName(meal) }) : t('{n} Lebensmittel · {k} kcal hinzugefügt', { n: added.length, k: de(k) }), () => { const ids = new Set(added.map(e => e.id)); S.entries[date] = (S.entries[date] || []).filter(x => !ids.has(x.id)); save(); rerender(); });
    };
    $('#shSave').onclick = () => {
      if (!isRecipe) rec.name = p.items.slice(0, 3).map(it => it.food.name).join(', ').slice(0, 80) + (p.items.length > 3 ? ' …' : '');
      const same = Object.values(S.recipes).find(r => r.name === rec.name && r.items.length === rec.items.length && r.items.every((it, i) => it.food.name === rec.items[i].food.name && r1(it.g) === r1(rec.items[i].g)));
      if (same) return toast(t('Dieses Gericht ist schon gespeichert'));
      S.recipes[rec.id] = JSON.parse(JSON.stringify(rec)); save(); if (ui.tab === 'library') rerender();
      toast(t('Gericht gespeichert'), { label: t('Bearbeiten'), fn: () => recipeSheet(S.recipes[rec.id]) });
    };
  });
}
