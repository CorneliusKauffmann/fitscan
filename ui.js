'use strict';
/* FitScan – UI shell: navigation, sheets, toasts and shared components. */
let ui = { tab: 'diary', date: today(), targetMeal: null, libTab: 'recent', query: '', charts: {} };

// ---------- Toast ----------
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); action.fn(); };
  el.classList.toggle('actionable', !!action); el.classList.add('show');
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2200);
}
const undoable = (msg, fn) => toast(msg, { label: t('Rückgängig'), fn });

// ---------- Sheets ----------
let sheetTimer = null;
const sheetHead = (title, sub = '', extra = '') => `<header class="sh-head"><div class="grow"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${extra}<button class="close" data-close aria-label="${t('Schließen')}">${I('x')}</button></header>`;
// A sheet opened from another one (an entry from the meal view) gets a back arrow on the left of its header.
const backBtn = back => back ? `<button class="close back" data-back aria-label="${t('Zurück')}">${I('chevL')}</button>` : '';
const bindBack = (sh, back) => { const b = back && $('[data-back]', sh); if (b) b.onclick = back; };
function openSheet(html, onMount, { keepScroll = false } = {}) {
  clearTimeout(sheetTimer);
  const sh = $('#sheet'), bd = $('#sheetBackdrop'), top = sh.scrollTop, wasOpen = !sh.classList.contains('hidden');
  sh.innerHTML = '<div class="grab"></div>' + html;
  sh.classList.remove('hidden', 'closing'); bd.classList.remove('hidden', 'closing');
  sh.classList.toggle('instant', wasOpen); sh.style.transform = '';
  sh.scrollTop = keepScroll ? top : 0;
  $$('[data-close]', sh).forEach(b => b.onclick = closeSheet);
  onMount && onMount(sh);
}
function closeSheet() {
  const sh = $('#sheet'), bd = $('#sheetBackdrop'); if (sh.classList.contains('hidden')) return;
  sh.classList.add('closing'); bd.classList.add('closing');
  sheetTimer = setTimeout(() => { sh.classList.add('hidden'); bd.classList.add('hidden'); sh.classList.remove('closing'); bd.classList.remove('closing'); sh.innerHTML = ''; }, 200);
}
const sheetOpen = () => !$('#sheet').classList.contains('hidden');
$('#sheetBackdrop').onclick = closeSheet;
// The phone keyboard lies over fixed sheets (iOS does not shrink the layout): while a text field has the focus, the
// visual viewport says how much is covered; the sheet then stands on the keyboard and fills the visible area.
(() => {
  const vv = window.visualViewport; if (!vv) return;
  const typing = () => { const f = document.activeElement; return !!f && (f.tagName === 'TEXTAREA' || f.isContentEditable || (f.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/.test(f.type))); };
  let raf = 0;
  const fit = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
    const kb = Math.round(window.innerHeight - vv.height - vv.offsetTop), on = typing() && kb > 80, r = document.documentElement.style;
    document.body.classList.toggle('kb-open', on);
    if (on) { r.setProperty('--kb', kb + 'px'); r.setProperty('--vvh', Math.round(vv.height) + 'px'); }
  }); };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
  document.addEventListener('focusin', fit); document.addEventListener('focusout', () => setTimeout(fit, 60));
})();
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#scanner').classList.contains('hidden')) closeScanner(); else closeSheet(); } });
(() => { // drag the grabber / header down to dismiss
  const sh = $('#sheet'); let y0 = null, dy = 0;
  sh.addEventListener('touchstart', e => { if (sh.scrollTop > 0 || !e.target.closest('.grab, .sh-head') || e.target.closest('button, input, select')) return; y0 = e.touches[0].clientY; dy = 0; sh.style.transition = 'none'; }, { passive: true });
  sh.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sh.addEventListener('touchend', () => { if (y0 == null) return; y0 = null; sh.style.transition = ''; if (dy > 90) closeSheet(); else sh.style.transform = ''; });
})();
function confirmSheet({ title, text = '', ok, no = t('Abbrechen'), danger = false }) {
  return new Promise(res => {
    openSheet(`${sheetHead(title)}${text ? `<p class="lead">${text}</p>` : ''}<div class="stack"><button class="btn block ${danger ? 'danger' : ''}" id="cfOk">${ok}</button><button class="btn block secondary" id="cfNo">${no}</button></div>`, () => {
      $('#cfOk').onclick = () => { closeSheet(); res(true); };
      $('#cfNo').onclick = () => { closeSheet(); res(false); };
    });
  });
}

// A number typed on our own pad, in a panel over the sheet: the phone keyboard never opens, so nothing covers the
// number, and "Fertig" always takes it. Typing starts a new number; −/+ move in steps. Close, backdrop or Esc: nothing changes.
function numPad({ title, value, unit = '', step = 1, min = 0, max = 1e5, digits = 5, info, reset, onDone }) {
  closeNumPad(true);
  let v = Math.round(value) || 0, fresh = true;
  const bd = document.createElement('div'), pd = document.createElement('div');
  bd.className = 'backdrop pad-bd'; pd.className = 'pad'; pd.setAttribute('role', 'dialog'); pd.setAttribute('aria-modal', 'true'); pd.setAttribute('aria-label', title);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  pd.innerHTML = `<div class="grab"></div><header class="pad-head"><span class="pad-t">${title}</span><button class="close" data-pad-x aria-label="${t('Schließen')}">${I('x')}</button></header>
    <div class="pad-val"><button class="round-btn" data-pad-s="-1" aria-label="−${step}">${I('minus')}</button><output aria-live="polite"><b id="padV"></b>${unit ? `<span>${unit}</span>` : ''}</output><button class="round-btn" data-pad-s="1" aria-label="+${step}">${I('plus')}</button></div>
    <p class="pad-info" id="padInfo"></p>
    <div class="pad-keys">${keys.map(k => k === '' ? '<span></span>' : k === 'del' ? `<button data-pad-k="del" aria-label="${t('Löschen')}">${I('bksp')}</button>` : `<button data-pad-k="${k}">${k}</button>`).join('')}</div>
    <button class="btn block" id="padOk">${t('Fertig')}</button>`;
  document.body.append(bd, pd);
  const show = () => {
    $('#padV', pd).textContent = v ? de(v) : '0'; $('#padV', pd).classList.toggle('zero', !v);
    const r = reset && v !== reset.value ? `<button class="link-btn inline" id="padReset">${reset.label}</button>` : '';
    $('#padInfo', pd).innerHTML = [v && info ? info(v) : '', r].filter(Boolean).join(' · ');
    if ($('#padReset', pd)) $('#padReset', pd).onclick = () => { v = reset.value; fresh = true; show(); };
  };
  const key = k => {
    if (k === 'del') v = Math.floor(v / 10);
    else { const s = (fresh ? '' : String(v)) + k; if (s.replace(/^0+/, '').length <= digits) v = +s; }
    fresh = false; show();
  };
  const ok = () => {
    if (v < min || v > max) return toast(t('Bitte einen Wert zwischen {a} und {b}', { a: de(min), b: de(max) }) + (unit ? ' ' + unit : ''));
    closeNumPad(); onDone(v);
  };
  $$('[data-pad-k]', pd).forEach(b => b.onclick = () => key(b.dataset.padK));
  $$('[data-pad-s]', pd).forEach(b => b.onclick = () => { const d = +b.dataset.padS; v = Math.max(0, d > 0 ? Math.floor(v / step) * step + step : Math.ceil(v / step) * step - step); fresh = true; show(); });
  $('[data-pad-x]', pd).onclick = () => closeNumPad(); bd.onclick = () => closeNumPad();
  $('#padOk', pd).onclick = ok;
  // a real keyboard (desktop) works too
  pd._key = e => {
    if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); else if (e.key === 'Enter') ok(); else if (e.key === 'Escape') closeNumPad(); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', pd._key, true);
  show(); $('#padOk', pd).focus({ preventScroll: true });
}
function closeNumPad(now = false) {
  const pd = $('.pad:not(.closing)'), bd = $('.pad-bd:not(.closing)'); if (!pd) return;
  window.removeEventListener('keydown', pd._key, true);
  if (now) { pd.remove(); bd?.remove(); return; }
  pd.classList.add('closing'); bd?.classList.add('closing'); setTimeout(() => { pd.remove(); bd?.remove(); }, 200);
}

// ---------- Theme ----------
const mqDark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const th = S.settings.theme, dark = th === 'dark' || (th === 'system' && mqDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#000000' : '#ffffff';
}
mqDark.addEventListener?.('change', () => { if (S.settings.theme === 'system') { applyTheme(); render(); } });

// ---------- Navigation ----------
const TITLES = { diary: 'Tagebuch', library: 'Lebensmittel', gym: 'Training', progress: 'Fortschritt', profile: 'Profil', settings: 'Einstellungen' };
// pages under a tab: the tab stays marked
const TAB_OF = { library: 'diary', settings: 'profile' };
function go(tab, opts = {}) { closeAddMenu(); if (tab !== 'library') { endMulti(); $('#mealBar')?.remove(); document.body.classList.remove('has-bar'); } const changed = tab !== ui.tab; ui.tab = tab; Object.assign(ui, opts); window.scrollTo(0, 0); render(changed); }
// enter = the tab was just opened: cards rise in, numbers count up and rings fill. Plain re-renders (a glass of water, an edit) stay still.
let firstRender = true;
function render(enter = false) {
  $$('.tabbar [data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === (TAB_OF[ui.tab] || ui.tab)));
  $('#pageTitle').textContent = t(TITLES[ui.tab]); $('#pageSub').textContent = ''; $('#topActions').innerHTML = '';
  const v = $('#view'); enter ||= firstRender; firstRender = false;
  ({ diary: renderDiary, library: renderLibrary, gym: renderGym, progress: renderProgress, profile: renderProfile, settings: renderSettings })[ui.tab](v);
  gxResumeBar();
  $('#pageSub').classList.toggle('hidden', !$('#pageSub').textContent);
  v.classList.remove('enter');
  if (enter && !matchMedia('(prefers-reduced-motion: reduce)').matches) { void v.offsetWidth; v.classList.add('enter'); countUp(v); clearTimeout(v._enter); v._enter = setTimeout(() => v.classList.remove('enter'), 1300); }
}
// Numbers marked data-count="1234" (data-dec for decimals) run up from zero.
function countUp(root) {
  const els = $$('[data-count]', root); if (!els.length) return;
  const t0 = performance.now(), D = 900, ease = x => 1 - (1 - x) ** 3;
  const step = now => { const k = Math.min(1, (now - t0) / D);
    for (const el of els) if (el.isConnected) el.textContent = de(+el.dataset.count * ease(k), +(el.dataset.dec || 0));
    if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
function topAction(label, fn) { const b = Object.assign(document.createElement('button'), { className: 'top-btn', textContent: label }); b.onclick = fn; $('#topActions').appendChild(b); }
$$('.tabbar [data-tab]').forEach(b => b.onclick = () => b.dataset.tab === 'add' ? addMenu() : go(b.dataset.tab));

// ---------- Add menu (the + in the tab bar) ----------
// Everything that can be logged for a day, one tap away: weight, a glass of water, a workout, or a meal (which opens the
// food search with the barcode scanner next to it), a barcode or a photo of the plate. Logs to the day shown in the diary, otherwise today.
function addMenu() {
  if ($('#addMenu')) return closeAddMenu();
  const d = ui.tab === 'diary' ? ui.date : today();
  const waterLabel = () => { const ml = S.water[d] || 0; return ml ? `${de(ml / 1000, ml % 100 ? 2 : 1)} l` : t('Wasser'); };
  const bf = S.measures[d]?.bf;
  const small = [['weight', 'scale', S.weights[d] ? `${de(S.weights[d], 1)} kg` : t('Gewicht')], ['bodyfat', 'camera', bf != null ? `${de(bf, 1)} %` : t('Körperfett')], ['water', 'drop', waterLabel()], ['workout', 'dumbbell', t('Training')]];
  const el = Object.assign(document.createElement('div'), { id: 'addMenu', className: 'add-menu' });
  el.innerHTML = `<div class="am-grid">
    <div class="am-row">${small.map(([k, ic, l]) => `<button class="am-item sm" data-am="${k}"><span class="am-c ${k}">${I(ic)}</span><span class="am-l">${l}</span></button>`).join('')}</div>
    ${[MEALS.slice(0, 2), MEALS.slice(2)].map(r => `<div class="am-row">${r.map(([k]) => `<button class="am-item" data-am="${k}"><span class="am-c meal-ic ${k}">${I(MEAL_IC[k])}</span><span class="am-l">${mealName(k)}</span></button>`).join('')}</div>`).join('')}
    <div class="am-pills"><button class="am-scan" data-am="scan">${I('scan')}<span>${t('Barcode')}</span></button><button class="am-scan" data-am="photo">${I('camera')}<span>${t('Foto')}</span></button></div></div>`;
  document.body.appendChild(el); $('#addTab').classList.add('open'); $('#addTab').setAttribute('aria-expanded', 'true');
  el.onclick = e => {
    const b = e.target.closest('[data-am]'); if (!b) return closeAddMenu();
    const k = b.dataset.am;
    if (k === 'water') {   // a glass per tap; the menu stays open so several glasses are quick
      const before = S.water[d] || 0; S.water[d] = before + S.settings.glass; save(); if (ui.tab === 'diary') rerender();
      $('.am-l', b).textContent = waterLabel(); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
      return undoable(t('+{ml} ml Wasser', { ml: S.settings.glass }), () => { S.water[d] = before; save(); if (ui.tab === 'diary') rerender(); if ($('#addMenu')) $('.am-l', b).textContent = waterLabel(); });
    }
    closeAddMenu();
    if (k === 'weight') return weightSheet(d);
    if (k === 'workout') return gxStartSheet(d);
    if (k === 'bodyfat') return bfCamera(d);
    // the meal follows the time of day; it can be changed in the scanner and in the product sheet
    if (k === 'scan') { ui.targetMeal = null; ui.date = d; return openScanner(); }
    if (k === 'photo') return MS.start({ date: d });
    go('library', { targetMeal: k, query: '', libFrom: null }); $('#lq')?.focus();   // inside the tap, so iOS opens the keyboard
  };
  addEventListener('keydown', amKey);
}
const amKey = e => { if (e.key === 'Escape') closeAddMenu(); };
function closeAddMenu() {
  const el = $('#addMenu'); if (!el) return;
  $('#addTab').classList.remove('open'); $('#addTab').setAttribute('aria-expanded', 'false'); removeEventListener('keydown', amKey);
  el.id = ''; el.classList.add('out'); setTimeout(() => el.remove(), 180);
}
addEventListener('scroll', () => $('.topbar').classList.toggle('scrolled', scrollY > 4), { passive: true });
// the top bar's height, for bars that stick right below it (the progress sub-tabs)
if ('ResizeObserver' in window) new ResizeObserver(([e]) => document.documentElement.style.setProperty('--tbh', e.target.getBoundingClientRect().height + 'px')).observe($('.topbar'));

// Advance the date after midnight if the app stays open
let lastToday = today();
const dayTick = () => { const d = today(); if (d !== lastToday) { if (ui.date === lastToday) ui.date = d; lastToday = d; if (!$('#onb')) rerender(); } };
// iOS ignores user-scalable=no; block the pinch gesture itself so the app never zooms.
['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
setInterval(dayTick, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) dayTick(); });

// ---------- Swipe to delete ----------
// As on the iPhone: drag a row to the left and a red Delete button appears behind it; drag all the way (or tap the
// button) and the row slides out, folds away and is deleted. A tap on an open row, or anywhere else, closes it.
// Vertical drags scroll as usual (touch-action: pan-y), so only sideways moves are taken.
let swOpen = null;
const swClose = () => { if (swOpen) { swOpen._set(0, true); swOpen = null; } };
document.addEventListener('pointerdown', e => { if (swOpen && !swOpen.contains(e.target)) swClose(); }, true);
function swipeRow(row, onDelete) {
  if (!row || row._sw) return; row._sw = true;
  // a plain list row keeps its padding: it moves as a whole inside a new wrapper
  if (row.classList.contains('row-item')) { const w = document.createElement('div'); w.className = 'sw-row'; row.before(w); w.appendChild(row); row = w; }
  const c = document.createElement('div'), btn = document.createElement('button');
  c.className = 'sw-c'; while (row.firstChild) c.appendChild(row.firstChild);
  btn.className = 'sw-del'; btn.type = 'button'; btn.innerHTML = `${I('trash')}<span>${t('Löschen')}</span>`; btn.setAttribute('aria-label', t('Löschen'));
  row.classList.add('sw'); row.append(btn, c);
  const OPEN = 92, W = () => row.offsetWidth;
  let x0 = null, y0 = 0, base = 0, x = 0, mode = null, pid = null, full = false, moved = false;
  row._x = 0;
  const set = row._set = (v, anim = false) => {
    const tr = anim ? 'transform .32s cubic-bezier(.2, .8, .2, 1)' : 'none';
    c.style.transition = tr; btn.style.transition = anim ? 'width .32s cubic-bezier(.2, .8, .2, 1)' : 'none';
    c.style.transform = v ? `translate3d(${v}px, 0, 0)` : ''; btn.style.width = Math.max(0, -v) + 'px';
    row._x = v; row.classList.toggle('sw-open', v < 0);
  };
  const del = () => {
    swOpen = null; try { navigator.vibrate?.(12); } catch {}
    row.classList.add('sw-full'); set(-W(), true); btn.style.width = W() + 'px';
    setTimeout(() => { row.style.height = row.offsetHeight + 'px'; void row.offsetHeight; row.classList.add('sw-gone'); row.style.height = '0px'; }, 230);
    setTimeout(onDelete, 480);
  };
  c.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; if (swOpen && swOpen !== row) swClose(); x0 = e.clientX; y0 = e.clientY; mode = null; base = row._x; pid = e.pointerId; moved = false; });
  c.addEventListener('pointermove', e => {
    if (x0 == null || e.pointerId !== pid) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!mode) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; moved = true; mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v'; if (mode === 'h') { try { c.setPointerCapture(pid); } catch {} } }
    if (mode !== 'h') return;
    e.preventDefault();
    x = base + dx; if (x > 0) x = Math.min(24, x / 4);
    set(x);
    const f = -x > W() * 0.55; if (f !== full) { full = f; row.classList.toggle('sw-full', f); if (f) try { navigator.vibrate?.(8); } catch {} }
  });
  const end = () => {
    if (x0 == null) return; x0 = null;
    if (mode !== 'h') return;
    if (full) { full = false; return del(); }
    if (-x > (base ? OPEN * 0.75 : OPEN * 0.45)) { set(-OPEN, true); swOpen = row; } else { set(0, true); if (swOpen === row) swOpen = null; }
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  // a swipe is not a tap; a tap on an open row only closes it
  row.addEventListener('click', e => {
    if (e.target.closest('.sw-del')) return;
    if (moved || row._x) { e.stopPropagation(); e.preventDefault(); if (!moved && row._x) { set(0, true); swOpen = null; } moved = false; }
  }, true);
  btn.onclick = e => { e.stopPropagation(); del(); };
}

// ---------- Components ----------
function ring(val, goal, size, stroke, color = 'var(--acc)', { track = 'var(--track)', over = 'var(--danger)' } = {}) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, pct = Math.min(1, goal ? val / goal : 0), c = size / 2;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${c}" cy="${c}" r="${r}" stroke="${track}" stroke-width="${stroke}" fill="none"/>
  ${pct > 0 ? `<circle cx="${c}" cy="${c}" r="${r}" stroke="${val > goal * 1.02 ? over : color}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" style="--c0:${C}"/>` : ''}</svg>`;
}
// Smooth sparkline with a soft gradient fill. vals may contain nulls (gaps are bridged).
let sparkN = 0;
function sparkline(vals, { w = 300, h = 70, color = 'var(--acc)', pad = 6, fill = true, dots = false, cls = 'spark' } = {}) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '';
  const ys = pts.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1, n = vals.length - 1 || 1;
  const X = i => pad + i / n * (w - 2 * pad), Y = v => pad + (1 - (v - lo) / span) * (h - 2 * pad);
  const P = pts.map(([i, v]) => [X(i), Y(v)]);
  let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
  for (let i = 1; i < P.length; i++) { const [x0, y0] = P[i - 1], [x1, y1] = P[i], mx = (x0 + x1) / 2; d += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`; }
  const id = 'sg' + (++sparkN), last = P.at(-1);
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${fill ? `<path d="${d} L${last[0].toFixed(1)},${h} L${P[0][0].toFixed(1)},${h} Z" fill="url(#${id})"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${dots ? P.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="${color}"/>`).join('') : ''}</svg>`;
}
function foodIcon(f, big = false) {
  const cls = `thumb${big ? ' big' : ''}`, initial = esc(String(f.name || '?').trim().charAt(0).toUpperCase());
  if (f.img) return `<img class="${cls} img" src="${esc(f.img)}" loading="lazy" alt="${initial}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'${cls}',textContent:this.alt}))">`;
  if (f.src === 'quick') return `<div class="${cls} acc">${I('zap')}</div>`;
  const emo = foodEmoji(f); if (emo) return `<div class="${cls} emo" aria-hidden="true">${emo}</div>`;
  const ic = f.src === 'recipe' ? 'utensils' : f.src === 'custom' ? 'pen' : null;
  return `<div class="${cls}">${ic ? I(ic) : initial}</div>`;
}
const nsMini = g => g && NS_COL[g] ? `<span class="nsm" style="background:${NS_COL[g]}">${g.toUpperCase()}</span>` : '';
const nutriBadge = g => g && NS_COL[g] ? `<span class="ns" style="background:${NS_COL[g]}">Nutri-Score ${g.toUpperCase()}</span>` : '';
const seg = (id, opts, val, cls = '') => `<div class="seg ${cls}" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function bindSeg(root, id, fn) { $$(`#${id} button`, root).forEach(b => b.onclick = () => { $$(`#${id} button`, root).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }); }
const segVal = (root, id) => $(`#${id} .on`, root)?.dataset.v;
const MEAL_SHORT = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend', snacks: 'Snacks' };
const mealSeg = (meal, id = 'mealSeg') => seg(id, MEALS.map(([k]) => [k, t(MEAL_SHORT[k])]), meal);
const field = (id, label, val = '', { unit = '', ph = '', mode = 'decimal' } = {}) => `<label class="field"><span>${label}</span><span class="field-in"><input id="${id}" type="text" inputmode="${mode}" autocomplete="off" value="${esc(val ?? '')}" placeholder="${esc(ph)}">${unit ? `<em>${unit}</em>` : ''}</span></label>`;
const inputNum = x => x == null || x === '' ? '' : String(r1(x)).replace('.', LANG === 'de' ? ',' : '.');
const emptyState = (icon, text) => `<div class="empty">${I(icon)}<p>${text}</p></div>`;
const navRow = (id, icon, title, sub = '', val = '') => `<button class="row-item nav" id="${id}">${icon ? `<span class="row-ic">${I(icon)}</span>` : ''}<span class="grow"><span class="nm">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span>${val ? `<span class="row-val">${val}</span>` : ''}${I('chevR', 'chev')}</button>`;
const stat = (label, value, unit = '', note = '') => `<div class="stat"><span class="stat-l">${label}</span><span class="stat-v">${value}${unit ? `<small>${unit}</small>` : ''}</span>${note ? `<span class="stat-n">${note}</span>` : ''}</div>`;
const beep = () => { if (!S.settings.beep) return; try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = 1320; g.gain.setValueAtTime(.18, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .14); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .15); setTimeout(() => a.close(), 300); } catch {} };
