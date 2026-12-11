'use strict';
/* FitScan – training: plans, the live workout (weight × reps per set; the first working set is the measure of
   strength), history, strength trends and what they say about muscle mass. Exercises and numbers: gymex.js,
   figures: gymfig.js. Data: S.gym = { sessions, plans, custom, active, rest }. */

// ---------- Formatting ----------
const kgs = x => { x = +x || 0; const c = Math.round(x * 100); return de(x, c % 10 ? 2 : c % 100 ? 1 : 0); };
const durTxt = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };
const minTxt = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`;
const tonTxt = kg => kg >= 1000 ? `${de(kg / 1000, 1)} t` : `${de(kg)} kg`;
const wTxt = (e, w) => e.kind === 'time' && !w ? '–' : w == null ? '–' : e.kind === 'bw' ? (+w ? '+' + kgs(w) : t('KG')) : e.kind === 'assist' ? '−' + kgs(w) : kgs(w);
const repTxt = (e, r) => r == null ? '–' : e.kind === 'time' ? `${de(r)} s` : de(r);
function setTxt(e, s) {
  if (!s) return '–';
  if (e.kind === 'time') return `${de(+s.r || 0)} s${+s.w ? ` · +${kgs(s.w)} kg` : ''}`;
  if (e.kind === 'bw') return +s.w ? `+${kgs(s.w)} × ${de(+s.r)}` : t('{n} Wdh.', { n: de(+s.r) });
  if (e.kind === 'assist') return `−${kgs(s.w)} × ${de(+s.r)}`;
  return `${kgs(s.w)} × ${de(+s.r)}`;
}
const scoreTxt = (e, x) => e.kind === 'time' ? `${de(x)} s` : `${kgs(Math.round(x * 2) / 2)} kg`;
const haptic = (p = 12) => { try { navigator.vibrate?.(p); } catch {} };
const gxRange = en => `${en.lo}–${en.hi}${en.lo && gx(en.x).kind === 'time' ? ' s' : ''}`;
const gxFig = (id, cls = '') => GF.svg(gx(id), cls);
// a calm list figure: no movement, the end of the motion
const gxMini = id => `<span class="gx-mini">${gxFig(id, 'still')}</span>`;
const gxLastDone = pid => S.gym.sessions.filter(s => s.plan === pid).map(s => s.d).sort().at(-1) || null;
const agoTxt = d => { const n = daysBetween(d, today()); return n <= 0 ? t('heute') : n === 1 ? t('gestern') : n < 7 ? t('vor {n} Tagen', { n }) : fmtShort(d); };

// ---------- Live workout ----------
// One entry per exercise: the plan's sets and rep range, prefilled from last time. The first working set gets the
// next step (double progression), the others repeat what was done last time.
function gxEntry(x, n, lo, hi) {
  const e = gx(x), last = gxHist(x).at(-1), def = e.kind === 'time' ? [30, 60] : [8, 12];
  lo = +lo || def[0]; hi = Math.max(lo, +hi || def[1]);
  const prev = last?.sets || [], cnt = Math.max(1, +n || prev.length || 3), next = gxNext(e, last?.top, lo, hi);
  const blank = { w: e.kind ? 0 : null, r: e.kind === 'time' ? lo : null };
  const sets = Array.from({ length: cnt }, (_, i) => { const p = prev[i] || prev.at(-1); return i === 0 && next ? { w: next.w, r: next.r } : p ? { w: +p.w || 0, r: +p.r } : { ...blank }; });
  return { x, lo, hi, sets: sets.map(s => ({ ...s, done: false, wu: false })) };
}
function gxStart({ plan = null, from = null, ids = null } = {}) {
  if (S.gym.active) return gymOpen();
  const items = plan ? plan.ex : from ? from.ex.map(en => ({ x: en.x, n: en.sets.filter(s => !s.wu).length, lo: en.lo, hi: en.hi })) : (ids || []).map(x => ({ x }));
  const a = { id: uid(), d: today(), t0: Date.now(), t1: null, plan: plan?.id || from?.plan || null, name: plan?.name || from?.name || t('Freies Training'), ex: items.map(it => gxEntry(it.x, it.n, it.lo, it.hi)) };
  S.gym.active = a; save(); closeSheet(); gymOpen();
  if (!a.ex.length) setTimeout(() => gxPicker(ids => { ids.forEach(id => a.ex.push(gxEntry(id))); save(); gxRender(); }), 250);
}
let gxTimer = null;
function gymOpen() {
  if (!S.gym.active) return;
  closeAddMenu(); $('#gxResume')?.remove();
  let el = $('#gx');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'gx', className: 'gx' }); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el); document.body.classList.add('gx-on'); el.onclick = gxClick;
  }
  gxRender();
  clearInterval(gxTimer); gxTimer = setInterval(gxTick, 1000);
}
function gymHide() {
  const el = $('#gx'); clearInterval(gxTimer); gxTimer = null;
  if (el) { el.id = ''; el.classList.add('out'); setTimeout(() => el.remove(), 260); }
  document.body.classList.remove('gx-on');
  if (ui.tab === 'gym') rerender(); else gxResumeBar();
}
function gxRender() {
  const a = S.gym.active, el = $('#gx'); if (!a || !el) return;
  el.innerHTML = `<header class="gx-top">
      <button class="close gx-min" data-a="min" aria-label="${t('Minimieren')}">${I('chevR')}</button>
      <div class="gx-ttl"><b>${esc(a.name)}</b><span id="gxTime">${durTxt(Date.now() - a.t0)}</span></div>
      <button class="btn sm" data-a="finish">${t('Fertig')}</button></header>
    <div class="gx-bar"><i id="gxProg"></i></div>
    <div class="gx-body">
      <div id="gxList">${a.ex.map(gxCard).join('')}</div>
      ${a.ex.length ? '' : `<div class="empty">${I('dumbbell')}<p>${t('Füge deine erste Übung hinzu.')}</p></div>`}
      <button class="btn block secondary" data-a="addex">${I('plus')}${t('Übung hinzufügen')}</button>
      <button class="btn block plain danger-text" data-a="discard">${t('Training verwerfen')}</button>
    </div>
    <div class="gx-rest hidden" id="gxRest"></div>`;
  GF.mount(el); gxProgress(); gxRestShow();
}
// The result of the first working set: its estimated 1RM against last time and against the best so far.
function gxTopInfo(en, e, h) {
  const top = en.sets.find(s => !s.wu); if (!top?.done || !(+top.r > 0)) return null;
  const bw = gxBw(), sc = e.kind === 'time' ? +top.r : e1rm(gxLoad(e, top.w, bw), +top.r), last = h.at(-1);
  const best = h.length ? Math.max(...h.map(x => x.best)) : 0;
  return { sc, d: last ? sc - last.e1 : null, pct: last?.e1 ? (sc / last.e1 - 1) * 100 : null, pr: h.length > 0 && sc > best + 1e-6 };
}
function gxCard(en, i) {
  const e = gx(en.x), h = gxHist(en.x), last = h.at(-1), prevW = last ? last.sets : [];
  const next = gxNext(e, last?.top, en.lo, en.hi), info = gxTopInfo(en, e, h);
  let wi = 0;
  const rows = en.sets.map((s, si) => {
    const n = s.wu ? 'W' : ++wi, p = s.wu ? null : prevW[wi - 1], top = !s.wu && wi === 1;
    return `${s.done && s.p ? gxGap(s, i, si) : ''}<div class="gx-row${s.done ? ' done' : ''}${top ? ' top' : ''}${s.wu ? ' wu' : ''}" data-row="${si}">
      <span class="gx-n">${n}</span><span class="gx-prev">${p ? setTxt(e, p) : '–'}</span>
      <button class="gx-v" data-a="val" data-i="${i}" data-s="${si}" data-f="w">${e.kind === 'time' ? (+s.w ? '+' + kgs(s.w) : '–') : wTxt(e, s.w)}</button>
      <button class="gx-v" data-a="val" data-i="${i}" data-s="${si}" data-f="r">${repTxt(e, s.r)}</button>
      <button class="gx-ck" data-a="ck" data-i="${i}" data-s="${si}" aria-label="${t('Satz abhaken')}">${I('check')}</button></div>`;
  }).join('');
  const wl = e.kind === 'bw' ? t('+kg') : e.kind === 'assist' ? t('Hilfe') : e.eq === 'db' ? `kg<small>${t('je Hantel')}</small>` : 'kg', rl = e.kind === 'time' ? t('Zeit') : t('Wdh.');
  // the volume (kg × reps of the working sets) as the table's last row: last time's under "Letztes Mal", today's
  // growing with every ticked set – green with its plus once it passes last time. A weaker first set made up by more
  // sets or reps shows here. No minus while the workout is still running.
  let vol = '';
  if (e.kind !== 'time' && last?.vol) {
    const bw = gxBw(), now = en.sets.filter(isWork).reduce((a, s) => a + gxLoad(e, s.w, bw) * +s.r, 0), beat = now >= last.vol;
    vol = `<div class="gx-row gx-vol${beat ? ' beat' : ''}"><span class="gx-n">${t('Vol.')}</span><span class="gx-prev">${de(last.vol)} kg</span>
      <span class="gx-vol-now${now ? '' : ' none'}">${now ? de(now) + ' kg' : '–'}</span><span class="gx-vol-d">${beat ? signed(Math.round((now / last.vol - 1) * 100)) + ' %' : ''}</span></div>`;
  }
  let line = '';
  if (info) {
    const up = info.d == null ? null : e.kind === 'time' ? (info.d > 0 ? 'up' : info.d < 0 ? 'down' : 'same') : info.pct > 1.5 ? 'up' : info.pct < -1.5 ? 'down' : 'same';
    line = `<div class="gx-res${info.pr ? ' pr' : ''}"><span class="gx-res-l">${t(e.kind === 'time' ? 'Top-Satz' : 'Top-Satz · 1RM ≈')}</span><b>${scoreTxt(e, info.sc)}</b>
      ${info.pr ? `<span class="pill gold">${I('star')}${t('Rekord')}</span>` : up ? `<span class="pill${up === 'up' ? ' good' : up === 'down' ? ' warn' : ''}">${up === 'same' ? '' : I(up === 'down' ? 'trendDown' : 'trendUp')}${e.kind === 'time' ? signed(info.d) + ' s' : signed(info.pct, 1) + ' %'}</span>` : ''}</div>`;
  } else if (next) {
    const why = next.why === 'up' ? t('{n} Wdh. geschafft – jetzt mehr Gewicht', { n: last.top.r }) : next.why === 'time' ? t('5 Sekunden länger als letztes Mal') : t('Eine Wiederholung mehr als letztes Mal');
    line = `<div class="gx-goal">${I('target')}<span class="grow"><b>${t('Ziel')}: ${setTxt(e, next)}</b><span>${why}</span></span></div>`;
  } else line = `<div class="gx-goal first">${I('flag')}<span class="grow"><b>${t('Zum ersten Mal')}</b><span>${t('Starte leicht – ab jetzt merkt sich FitScan jedes Gewicht.')}</span></span></div>`;
  return `<section class="card gx-ex${info?.pr ? ' is-pr' : ''}" data-i="${i}">
    <div class="gx-ex-h"><button class="gx-fig" data-a="info" data-i="${i}" aria-label="${t('Details')}">${GF.svg(e)}</button>
      <div class="grow"><h3>${esc(gxName(e))}</h3><p class="sub">${gxSub(e)} · ${gxRange(en)} ${e.kind === 'time' ? '' : t('Wdh.')}</p></div>
      <button class="icon-plain" data-a="menu" data-i="${i}" aria-label="${t('Mehr')}">${I('more')}</button></div>
    ${line}
    <div class="gx-sets"><div class="gx-row gx-hd"><span>${t('Satz')}</span><span>${t('Letztes Mal')}</span><span>${wl}</span><span>${rl}</span><span></span></div>${rows}${vol}</div>
    <button class="gx-addset" data-a="addset" data-i="${i}">${I('plus')}${t('Satz')}</button></section>`;
}
// Re-draw one card; its figure is moved over so the animation runs on without a jump.
function gxCardUpdate(i, pop = -1) {
  const old = $(`#gx .gx-ex[data-i="${i}"]`), a = S.gym.active; if (!old || !a?.ex[i]) return gxRender();
  const tmp = document.createElement('div'); tmp.innerHTML = gxCard(a.ex[i], i); const card = tmp.firstElementChild;
  const fig = $('.gx-fig svg', old); if (fig && gx(a.ex[i].x).pat === fig.dataset.pat) $('.gx-fig', card).replaceChildren(fig);
  if (pop >= 0) $(`[data-row="${pop}"]`, card)?.classList.add('pop');
  if (card.classList.contains('is-pr') && !old.classList.contains('is-pr')) card.classList.add('burst');
  old.replaceWith(card); GF.mount(card);
}
function gxProgress() {
  const a = S.gym.active, all = a.ex.flatMap(en => en.sets), done = all.filter(s => s.done).length;
  const p = $('#gxProg'); if (p) p.style.width = (all.length ? done / all.length * 100 : 0) + '%';
  // once a set is ticked the workout is kept: no more "throw away", "Beenden" saves it
  const d = $('#gx [data-a=discard]'); if (d) d.classList.toggle('hidden', done > 0);
}
const gxStarted = a => !!a?.ex.some(en => en.sets.some(x => x.done));
// Rest tracking: a set logged now gets the time since the set logged before it (any exercise) as its rest. Breaks
// over 20 minutes are not counted as rest.
// Rest between sets. Automatic (the default): the time between two ticked sets minus how long the set itself took,
// since that was work, not rest: about 3 s a rep (4 s when heavy, 5 reps or fewer) plus 8 s to get into position;
// a timed set takes its seconds. Such a rest keeps the deducted seconds (pd) and is marked "auto".
// Manual (switched off in the settings): from tapping "Pause starten" to stopping it.
const gxAutoRest = () => S.gym.autoRest !== false;
const gxSetSec = (e, s) => e.kind === 'time' ? Math.round(+s.r || 0) + 5 : +s.r > 0 ? Math.min(150, Math.round(8 + +s.r * (+s.r <= 5 ? 4 : 3))) : 0;
function gxMark(a, s, e) {
  const now = Date.now(), prev = Math.max(0, ...a.ex.flatMap(en => en.sets).filter(x => x !== s && x.done && x.at).map(x => x.at));
  s.at = now; delete s.p; delete s.pd;
  const keep = (raw, d) => { if (raw - d >= 10 && raw <= 20 * 60) { s.p = raw - d; if (d) s.pd = d; } };
  if (gxAutoRest()) { if (prev) keep(Math.round((now - prev) / 1000), gxSetSec(e, s)); return; }
  // manual: a rest still running when the next set is ticked ends there, less that set's own time
  if (a.restT0) keep(Math.round(((a.restStop || now) - a.restT0) / 1000), a.restStop ? 0 : gxSetSec(e, s));
  if (a.restT0 && !a.restStop) { a.restEnd = null; a.restOver = null; gxWakeOff(); }
  a.restT0 = a.restStop = a.restIdle = null;
}
// a ticked set edited later (other reps): its deducted time follows
function gxRemark(e, s) { if (s.pd == null || !s.p) return; const d = gxSetSec(e, s); s.p = Math.max(10, s.p + s.pd - d); s.pd = d; }
const gxUnmark = s => { delete s.at; delete s.p; delete s.pd; };
const gxGap = (s, i, si) => `<button class="gx-gap" data-a="gap" data-i="${i}" data-s="${si}">${I('timer')}<span>${t('Pause')} <b>${durTxt(s.p * 1000)}</b></span>${s.pd != null ? `<em>${t('auto')}</em>` : ''}</button>`;
// after a working set: the countdown starts by itself – in manual mode only a "Pause starten" button shows
function gxAfterSet() {
  if (gxAutoRest()) return gxRestStart();
  const a = S.gym.active; if (!a || !S.gym.rest) return;
  a.restIdle = Date.now(); save(); gxRestShow();
}
function gxClick(ev) {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const a = S.gym.active; if (!a) return gymHide();
  const i = +b.dataset.i, si = +b.dataset.s, en = a.ex[i];
  switch (b.dataset.a) {
    case 'min': return gymHide();
    case 'finish': return gxFinish();
    case 'discard': return gxDiscard();
    case 'addex': return gxPicker(ids => { ids.forEach(id => a.ex.push(gxEntry(id))); save(); gxRender(); setTimeout(() => $('#gx .gx-ex:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); });
    case 'info': return gxDetail(en.x);
    case 'menu': return gxExMenu(i);
    case 'val': return gxSetPad(i, si, b.dataset.f);
    case 'ck': return gxCheck(i, si);
    case 'addset': { const l = en.sets.at(-1); en.sets.push({ w: l?.w ?? (gx(en.x).kind ? 0 : null), r: l?.r ?? null, done: false, wu: false }); save(); gxCardUpdate(i); gxProgress(); return; }
    case 'restm': case 'restp': if (a.restEnd) { a.restEnd += (b.dataset.a === 'restp' ? 15 : -15) * 1000; a.restLen = Math.max(15, (a.restLen || 0) + (b.dataset.a === 'restp' ? 15 : -15)); save(); gxRestShow(); } return;
    case 'rests': a.restIdle = null; a.restT0 = Date.now(); a.restStop = null; return gxRestStart();
    case 'restx':
      if (a.restT0 && !a.restStop && !a.restIdle) { a.restStop = Date.now(); toast(t('Pause gestoppt · {d}', { d: durTxt(a.restStop - a.restT0) })); }
      a.restEnd = null; a.restOver = null; a.restIdle = null; save(); gxWakeOff(); return gxRestShow();
    case 'gap': { const s = en?.sets[si]; if (!s?.p) return;
      return toast(s.pd != null ? t('Automatisch: {r} zwischen den Sätzen, abzüglich ca. {d} s für den Satz', { r: durTxt((s.p + s.pd) * 1000), d: s.pd }) : t('Selbst gestartet und gestoppt')); }
  }
}
function gxCheck(i, si) {
  const a = S.gym.active, en = a.ex[i], s = en.sets[si], e = gx(en.x);
  if (s.done) { s.done = false; gxUnmark(s); save(); gxCardUpdate(i); gxProgress(); return; }
  if (!(+s.r > 0) || (s.w == null && !e.kind)) return gxSetPad(i, si, s.w == null && !e.kind ? 'w' : 'r');
  s.done = true; if (s.w == null) s.w = 0; gxMark(a, s, e); save(); haptic(); gxCardUpdate(i, si); gxProgress();
  if (!s.wu) gxAfterSet();
}
function gxSetPad(i, si, field) {
  const a = S.gym.active, en = a.ex[i], s = en.sets[si], e = gx(en.x), last = gxHist(en.x).at(-1);
  const wn = en.sets.slice(0, si + 1).filter(x => !x.wu).length;
  gxPad({ e, s, field, title: `${s.wu ? t('Aufwärmen') : t('Satz {n}', { n: wn })} · ${gxName(e)}`, prev: s.wu ? null : last?.sets[wn - 1], ok: t(s.done ? 'Speichern' : 'Satz abhaken'),
    onOk: v => { const was = s.done; Object.assign(s, v, { done: true }); was ? gxRemark(e, s) : gxMark(a, s, e); save(); haptic(); gxCardUpdate(i, si); gxProgress(); if (!was && !s.wu) gxAfterSet(); },
    onDel: () => { en.sets.splice(si, 1); if (!en.sets.length) a.ex.splice(i, 1); save(); a.ex[i] ? (gxCardUpdate(i), gxProgress()) : gxRender(); } });
}

// The set pad: weight and reps (or seconds) on one panel, typed with our own keys (decimals for 2.5 kg steps),
// −/+ move by the exercise's usual step. Fertig ticks the set off.
function gxPad({ e, s, field = 'w', title, prev, ok, onOk, onDel, noWu = false }) {
  closeNumPad(true);
  const v = { w: s.w ?? (e.kind ? 0 : null), r: s.r ?? null }; let f = field, buf = null, wu = !!s.wu;
  const bd = document.createElement('div'), pd = document.createElement('div');
  bd.className = 'backdrop pad-bd'; pd.className = 'pad gx-pad'; pd.setAttribute('role', 'dialog'); pd.setAttribute('aria-modal', 'true'); pd.setAttribute('aria-label', title);
  const unit = k => k === 'w' ? (e.kind === 'bw' ? t('kg extra') : e.kind === 'assist' ? t('kg Hilfe') : e.eq === 'db' ? t('kg je Hantel') : 'kg') : e.kind === 'time' ? t('Sek.') : t('Wdh.');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'];
  pd.innerHTML = `<div class="grab"></div><header class="pad-head"><span class="pad-t">${esc(title)}</span><button class="close" data-x aria-label="${t('Schließen')}">${I('x')}</button></header>
    <div class="sp-vals">${['w', 'r'].map(k => `<div class="sp-v" data-f="${k}"><button class="sp-st" data-st="-1" data-k="${k}" aria-label="−">${I('minus')}</button>
      <button class="sp-out" data-sel="${k}"><b></b><span>${unit(k)}</span></button><button class="sp-st" data-st="1" data-k="${k}" aria-label="+">${I('plus')}</button></div>`).join('')}</div>
    <p class="pad-info" id="spInfo"></p>
    <div class="pad-keys">${keys.map(k => k === 'del' ? `<button data-k="del" aria-label="${t('Löschen')}">${I('bksp')}</button>` : `<button data-k="${k}">${k === ',' ? (LANG === 'en' ? '.' : ',') : k}</button>`).join('')}</div>
    <div class="sp-opts">${noWu ? '<span></span>' : `<button class="chip${wu ? ' on' : ''}" id="spWu">${t('Aufwärmsatz')}</button>`}${onDel ? `<button class="link-btn quiet" id="spDel">${I('trash')}${t('Löschen')}</button>` : ''}</div>
    <button class="btn block" id="spOk">${I('check')}${ok}</button>`;
  document.body.append(bd, pd);
  const fmt = k => f === k && buf != null ? (buf || '0').replace('.', LANG === 'en' ? '.' : ',') : v[k] == null ? '–' : k === 'w' ? kgs(v[k]) : de(v[k]);
  const show = () => {
    for (const k of ['w', 'r']) { $(`[data-sel="${k}"] b`, pd).textContent = fmt(k); $(`.sp-v[data-f="${k}"]`, pd).classList.toggle('on', f === k); }
    const sc = e.kind === 'time' ? 0 : e1rm(gxLoad(e, v.w, gxBw()), +v.r);
    $('#spInfo', pd).innerHTML = [sc && !wu ? `1RM ≈ <b>${kgs(Math.round(sc * 2) / 2)} kg</b>` : '', prev ? `${t('Letztes Mal')} <b>${setTxt(e, prev)}</b>` : ''].filter(Boolean).join(' · ') || '&nbsp;';
  };
  const commit = () => { buf = null; };
  const key = k => {
    if (buf == null) buf = '';
    if (k === 'del') buf = buf.slice(0, -1);
    else if (k === ',') { if (f !== 'w' || buf.includes('.')) return; buf = (buf || '0') + '.'; }
    else { const [ip, dp] = buf.split('.'); if (dp != null ? dp.length >= 2 : ip.length >= (f === 'w' ? 4 : 3)) return; if (buf === '0') buf = ''; buf += k; }
    v[f] = buf === '' ? null : parseFloat(buf); show();
  };
  const step = (k, d) => { commit(); f = k; const st = k === 'w' ? gxInc(e) : e.kind === 'time' ? 5 : 1; v[k] = Math.max(0, Math.round(((+v[k] || 0) + d * st) * 100) / 100); show(); };
  const close = () => { window.removeEventListener('keydown', pd._key, true); pd.classList.add('closing'); bd.classList.add('closing'); setTimeout(() => { pd.remove(); bd.remove(); }, 200); };
  const done = () => {
    if (!(+v.r > 0)) { f = 'r'; commit(); show(); return toast(t(e.kind === 'time' ? 'Bitte die Sekunden eingeben' : 'Bitte die Wiederholungen eingeben')); }
    if (v.w == null && !e.kind) { f = 'w'; commit(); show(); return toast(t('Bitte das Gewicht eingeben')); }
    close(); onOk({ w: +v.w || 0, r: +v.r, wu });
  };
  $$('[data-k]', pd).forEach(b => b.onclick = () => key(b.dataset.k));
  $$('[data-st]', pd).forEach(b => b.onclick = () => step(b.dataset.k, +b.dataset.st));
  $$('[data-sel]', pd).forEach(b => b.onclick = () => { commit(); f = b.dataset.sel; show(); });
  if ($('#spWu', pd)) $('#spWu', pd).onclick = () => { wu = !wu; $('#spWu', pd).classList.toggle('on', wu); show(); };
  if ($('#spDel', pd)) $('#spDel', pd).onclick = () => { close(); onDel(); };
  $('[data-x]', pd).onclick = close; bd.onclick = close; $('#spOk', pd).onclick = done;
  pd._key = ev => {
    if (/^[0-9]$/.test(ev.key)) key(ev.key); else if (ev.key === ',' || ev.key === '.') key(','); else if (ev.key === 'Backspace') key('del');
    else if (ev.key === 'Enter') { if (f === 'w') { commit(); f = 'r'; show(); } else done(); } else if (ev.key === 'Tab') { commit(); f = f === 'w' ? 'r' : 'w'; show(); }
    else if (ev.key === 'Escape') close(); else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  window.addEventListener('keydown', pd._key, true);
  show(); $('#spOk', pd).focus({ preventScroll: true });
}

// ---------- Rest timer ----------
// The end of a rest has to be noticed. A gong: Web Audio, unlocked by the tap that starts the rest (iPhones play nothing
// from audio started later without a tap), over the music, which ducks for a moment. A vibration where the phone has one
// (not on iPhones). The screen stays on while the rest runs – a locked phone stops the page, and with it the timer.
// Afterwards the bar stays, green: "Pause vorbei +0:23", until the next set or the ×.
let gxAc = null, gxWake = null;
function gxAudio() {
  try {
    gxAc ||= new (window.AudioContext || window.webkitAudioContext)();
    if (gxAc.state !== 'running') gxAc.resume();
    const b = gxAc.createBufferSource(); b.buffer = gxAc.createBuffer(1, 1, 22050); b.connect(gxAc.destination); b.start();
  } catch {}
}
function gxGong() {
  if (S.gym.restSound === false || !gxAc) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'transient';
    gxAc.resume(); const t0 = gxAc.currentTime + 0.03;
    for (const [f, d] of [[880, 0], [1108.7, 0.17], [1318.5, 0.34]]) {
      const o = gxAc.createOscillator(), g = gxAc.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.32, t0 + d + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.9);
      o.connect(g).connect(gxAc.destination); o.start(t0 + d); o.stop(t0 + d + 1);
    }
    setTimeout(() => { try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {} }, 1800);
  } catch {}
}
async function gxWakeOn() {
  try { if (!gxWake && navigator.wakeLock && !document.hidden) { gxWake = await navigator.wakeLock.request('screen'); gxWake.addEventListener('release', () => { gxWake = null; }); } } catch {}
}
function gxWakeOff() { try { gxWake?.release(); } catch {} gxWake = null; }
// the lock goes when the app is left; back during a rest, it comes back
document.addEventListener('visibilitychange', () => { const a = S.gym?.active; if (!document.hidden && a?.restEnd && Date.now() < a.restEnd) gxWakeOn(); });
function gxRestStart(sec = S.gym.rest) {
  const a = S.gym.active; if (!a || !sec) return;
  gxAudio(); gxWakeOn();
  a.restEnd = Date.now() + sec * 1000; a.restLen = sec; a.restOver = null; save(); gxRestShow();
}
const gxOver = a => !a?.restEnd && a?.restOver && Date.now() - a.restOver < 10 * 60000;
function gxRestShow() {
  const a = S.gym.active, el = $('#gxRest'); if (!el) return;
  const over = gxOver(a), idle = !a?.restEnd && !over && !!a?.restIdle;
  if (!a?.restEnd && !over && !idle) { el.classList.add('hidden'); el.classList.remove('done', 'idle'); return; }
  if (!el.firstChild) el.innerHTML = `<button class="gx-rest-go" data-a="rests">${I('play')}${t('Pause starten')}</button><span class="gx-rest-ring"><i>${I('check')}</i></span><span class="gx-rest-t"><small></small><b></b></span>
    <button data-a="restm" aria-label="−15 s">−15</button><button data-a="restp" aria-label="+15 s">+15</button><button data-a="restx" aria-label="${t('Pause beenden')}">${I('x')}</button>`;
  el.classList.remove('hidden'); el.classList.toggle('done', !!over); el.classList.toggle('idle', idle);
  if (idle) return;
  if (over) { $('small', el).textContent = t('Pause vorbei'); $('b', el).textContent = '+' + durTxt(Date.now() - a.restOver); el.style.setProperty('--k', 1); return; }
  const left = Math.max(0, a.restEnd - Date.now()), k = a.restLen ? 1 - left / (a.restLen * 1000) : 0;
  $('small', el).textContent = t('Pause'); $('b', el).textContent = durTxt(left + 999); el.style.setProperty('--k', Math.min(1, Math.max(0, k)));
}
function gxTick() {
  const a = S.gym.active; if (!a) return;
  const tm = $('#gxTime'); if (tm) tm.textContent = durTxt(Date.now() - a.t0);
  for (const el of $$('#gxResume b, #gxHeroT')) el.textContent = durTxt(Date.now() - a.t0);
  if (a.restEnd && Date.now() >= a.restEnd) {
    // ended just now: gong; ended while the phone was locked: no late gong, the bar shows how long ago
    const fresh = Date.now() - a.restEnd < 4000;
    a.restOver = a.restEnd; a.restEnd = null; save(); gxWakeOff();
    if (fresh) { haptic([160, 80, 160]); gxGong(); }
    const el = $('#gxRest');
    if (el && $('#gx')) { gxRestShow(); if (fresh) { el.classList.add('over'); $('b', el).textContent = t('Weiter!'); setTimeout(() => { el.classList.remove('over'); gxRestShow(); }, 1600); } }
    else if (fresh) toast(t('Pause vorbei – nächster Satz'));
  } else if (!$('#gxRest.over')) gxRestShow();
}
// While a workout runs and its screen is closed: a slim bar above the tab bar brings it back.
function gxResumeBar() {
  const a = S.gym?.active; let el = $('#gxResume');
  if (!a || $('#gx')) { el?.remove(); if (!a) { clearInterval(gxTimer); gxTimer = null; } return; }
  if (!el) { el = Object.assign(document.createElement('button'), { id: 'gxResume', className: 'gx-resume' }); el.onclick = gymOpen; document.body.appendChild(el); }
  el.innerHTML = `<span class="gx-live"></span><span class="grow">${esc(a.name)}</span><b>${durTxt(Date.now() - a.t0)}</b>${I('chevR', 'chev')}`;
  if (!gxTimer) gxTimer = setInterval(gxTick, 1000);
}

// ---------- Exercise menu (in the workout) ----------
function gxExMenu(i) {
  const a = S.gym.active, en = a.ex[i], e = gx(en.x), time = e.kind === 'time';
  const ranges = time ? [[20, 40], [30, 60], [45, 90]] : [[5, 8], [6, 10], [8, 12], [10, 15], [12, 20]];
  const rests = [[60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00']];
  openSheet(`${sheetHead(esc(gxName(e)), gxSub(e))}
    <div class="card list">${navRow('gmInfo', 'chart', t('Verlauf & Rekorde'))}${navRow('gmWu', 'flame', t('Aufwärmsatz hinzufügen'))}${navRow('gmSwap', 'repeat', t('Übung ersetzen'))}
      ${i > 0 ? navRow('gmUp', 'arrowR', t('Nach oben')) : ''}${i < a.ex.length - 1 ? navRow('gmDn', 'arrowR', t('Nach unten')) : ''}</div>
    <p class="list-h">${t(time ? 'Zielzeit' : 'Wiederholungsbereich')}</p>${seg('gmRange', ranges.map(([l, h]) => [`${l}-${h}`, `${l}–${h}`]), `${en.lo}-${en.hi}`, 'sm')}
    <p class="list-h">${t('Pause nach jedem Satz')}</p>${seg('gmRest', rests.map(([s, l]) => [s, l]), S.gym.rest, 'sm')}
    <div class="card list" style="margin-top:12px">${switchRow('gmSnd', t('Gong am Ende der Pause'), S.gym.restSound !== false, t('Das Display bleibt in der Pause an, damit der Timer weiterläuft'))}
      ${switchRow('gmAuto', t('Pausen automatisch messen'), gxAutoRest(), t('Ohne die geschätzte Satzdauer. Aus: Pause selbst starten und stoppen.'))}</div>
    <button class="btn block plain danger-text" id="gmDel">${t('Übung entfernen')}</button>`, sh => {
    $('#gmInfo', sh).onclick = () => gxDetail(en.x);
    $('#gmWu', sh).onclick = () => { const f = en.sets.find(s => !s.wu); en.sets.unshift({ w: f?.w ? Math.round(f.w * 0.5 / gxInc(e)) * gxInc(e) : f?.w ?? null, r: 10, done: false, wu: true }); save(); closeSheet(); gxCardUpdate(i); gxProgress(); };
    $('#gmSwap', sh).onclick = () => gxPicker(([id]) => { a.ex[i] = gxEntry(id, en.sets.filter(s => !s.wu).length); save(); gxRender(); }, { single: true, title: t('Übung ersetzen') });
    const mv = d => { const [x] = a.ex.splice(i, 1); a.ex.splice(i + d, 0, x); save(); closeSheet(); gxRender(); };
    if ($('#gmUp', sh)) $('#gmUp', sh).onclick = () => mv(-1);
    if ($('#gmDn', sh)) $('#gmDn', sh).onclick = () => mv(1);
    bindSeg(sh, 'gmRange', v => { const [l, h] = v.split('-').map(Number); en.lo = l; en.hi = h; save(); gxCardUpdate(i); });
    bindSeg(sh, 'gmRest', v => { S.gym.rest = +v; save(); });
    $('#gmSnd', sh).onchange = e => { S.gym.restSound = e.target.checked; save(); if (e.target.checked) { gxAudio(); gxGong(); } };
    $('#gmAuto', sh).onchange = e => { S.gym.autoRest = e.target.checked; a.restT0 = a.restStop = a.restIdle = null; save(); gxRestShow(); };
    $('#gmDel', sh).onclick = async () => {
      if (en.sets.some(x => x.done) && !await confirmSheet({ title: t('Übung entfernen?'), text: t('Die abgehakten Sätze dieser Übung werden nicht gespeichert.'), ok: t('Entfernen'), danger: true })) return;
      const [x] = a.ex.splice(i, 1); save(); closeSheet(); gxRender(); gxProgress(); undoable(t('Übung entfernt'), () => { a.ex.splice(i, 0, x); save(); gxRender(); }); };
  });
}

// ---------- Finish ----------
async function gxDiscard() {
  if (gxStarted(S.gym.active)) return toast(t('Begonnene Trainings werden mit „Fertig“ gespeichert – löschen kannst du sie danach in der Liste.'));
  if (!await confirmSheet({ title: t('Training verwerfen?'), text: t('Alle Sätze dieses Trainings werden gelöscht.'), ok: t('Verwerfen'), danger: true })) return;
  S.gym.active = null; save(); gymHide();
}
async function gxFinish() {
  const a = S.gym.active, all = a.ex.flatMap(en => en.sets), done = all.filter(s => s.done && +s.r > 0).length, open = all.length - all.filter(s => s.done).length;
  // nothing is ever thrown away here: without a saveable set the workout simply stays open
  if (!done) return confirmSheet(gxStarted(a)
    ? { title: t('Keine Wiederholungen eingetragen'), text: t('Trage bei den abgehakten Sätzen die Wiederholungen ein, dann wird das Training mit „Fertig“ gespeichert.'), ok: t('OK') }
    : { title: t('Noch kein Satz abgehakt'), text: t('Hake erledigte Sätze mit ✓ ab, dann wird das Training mit „Fertig“ gespeichert.'), ok: t('OK') });
  if (open && !await confirmSheet({ title: t('Training speichern?'), text: t(open === 1 ? '1 Satz ist nicht abgehakt und wird nicht gespeichert.' : '{n} Sätze sind nicht abgehakt und werden nicht gespeichert.', { n: open }), ok: t('Speichern'), no: t('Weiter trainieren') })) return;
  const s = { id: a.id, d: a.d, t0: a.t0, t1: Date.now(), plan: a.plan, name: a.name, ex: a.ex.map(en => ({ x: en.x, lo: en.lo, hi: en.hi, sets: en.sets.filter(x => x.done && +x.r > 0).map(({ w, r, wu, p }) => ({ w: +w || 0, r: +r, done: true, ...(wu ? { wu: true } : {}), ...(p ? { p } : {}) })) })).filter(en => en.sets.length) };
  const prs = gxPRs(s);
  S.gym.sessions.push(s); S.gym.active = null;
  // the workout also counts for the day's energy, like a logged strength workout (deleting the session removes it)
  // the calories are estimated here; whether they go on top of the day's goal is asked in the summary
  const k = gxKcal(s); (S.workouts[s.d] ||= []).push({ id: uid(), type: 'strength', int: k.met >= 5.3 ? 'high' : k.met < 4.2 ? 'low' : 'mid', min: k.min || gxSessionStats(s).min, kcal: k.kcal, auto: true, gym: s.id });
  save(); gymHide(); gxSummary(s, prs);
}
// New bests in a finished session: estimated 1RM (or seconds) above everything before.
function gxPRs(s) {
  const before = gxSessions().filter(x => x.t0 < s.t0 && x.id !== s.id), out = [];
  for (const en of s.ex) {
    const e = gx(en.x), h = gxHist(en.x, before); if (!h.length) continue;
    const cur = gxHist(en.x, [s])[0]; if (!cur) continue;
    const best = Math.max(...h.map(x => x.best)); if (cur.best > best + 1e-6) out.push({ x: en.x, v: cur.best, d: cur.best - best, e });
  }
  return out;
}
function gxSummary(s, prs = gxPRs(s)) {
  const st = gxSessionStats(s), prev = gxSessions().filter(x => x.t0 < s.t0);
  const rows = s.ex.map(en => { const e = gx(en.x), top = topSet(en), h = gxHist(en.x, prev).at(-1), now = gxHist(en.x, [s])[0];
    const dl = h && now ? (e.kind === 'time' ? signed(now.e1 - h.e1) + ' s' : signed((now.e1 / h.e1 - 1) * 100, 1) + ' %') : '';
    return `<div class="row-item">${gxMini(en.x)}<span class="grow"><span class="nm">${esc(gxName(e))}</span><span class="sub">${t('Top-Satz')} ${setTxt(e, top)} · ${en.sets.filter(isWork).length} ${t('Sätze')}</span>${(f => f ? `<span class="sub gx-eff-row">${gxEffPill(f)}</span>` : '')(gxEffortOf(en.x, s.id))}</span>${dl ? `<span class="pill${dl[0] === '+' ? ' good' : ''}">${dl}</span>` : ''}</div>`; }).join('');
  const plan = s.plan && S.gym.plans.find(p => p.id === s.plan);
  openSheet(`<div class="gx-done"><div class="gx-done-ic">${I('check')}</div><h2>${t(prs.length ? 'Starkes Training – neuer Rekord!' : 'Training gespeichert')}</h2><p class="sub">${esc(s.name)} · ${fmtLong(s.d)}</p></div>
    <div class="gx-stats${st.rest ? ' four' : ''}">${stat(t('Dauer'), minTxt(st.min))}${stat(t('Sätze'), de(st.sets))}${stat(t('Volumen'), tonTxt(st.vol))}${st.rest ? stat(t('Ø Pause'), durTxt(st.rest * 1000)) : ''}</div>
    ${prs.length ? `<div class="card list gx-prs">${prs.map(p => `<div class="row-item"><span class="gx-trophy">${I('star')}</span><span class="grow"><span class="nm">${esc(gxName(p.e))}</span><span class="sub">${t(p.e.kind === 'time' ? 'Längste Zeit' : 'Neues bestes 1RM')}: ${scoreTxt(p.e, p.v)}</span></span><span class="pill gold">+${p.e.kind === 'time' ? de(p.d) + ' s' : kgs(Math.round(p.d * 2) / 2) + ' kg'}</span></div>`).join('')}</div>` : ''}
    ${gxKcalCard(s, true)}
    <div class="card list">${rows}</div>
    <div class="stack">${!plan ? `<button class="btn block secondary" id="gsPlan">${I('plus')}${t('Als Plan speichern')}</button>` : ''}<button class="btn block" data-close>${t('Fertig')}</button></div>`, sh => {
    GF.mount(sh); gxKcalBind(sh, s, true);
    if ($('#gsPlan', sh)) $('#gsPlan', sh).onclick = () => gxPlanEdit({ name: s.name === t('Freies Training') ? '' : s.name, ex: s.ex.map(en => ({ x: en.x, n: en.sets.filter(x => !x.wu).length, lo: en.lo, hi: en.hi })) }, s);
  });
}

// ---------- Calories of a workout ----------
// The estimate with how it came about, editable (number pad, with a way back to the estimate); after a workout the
// question whether it goes on top of the day's goal, later a switch.
const gxWo = s => (S.workouts[s.d] || []).find(w => w.gym === s.id);
function gxKcalCard(s, ask) {
  const w = gxWo(s); if (!w) return '';
  const k = gxKcal(s), on = woAdds(w), q = ask && w.add == null;
  const how = w.auto ? t('Geschätzt aus {m} min, {d} Sätzen pro Stunde und {kg} kg Körpergewicht.', { m: de(k.min), d: de(k.dens, 0), kg: de(k.kg, 1) }) : t('Von dir angepasst (Schätzung: {k} kcal).', { k: de(k.kcal) });
  return `<div class="card gx-kcal" id="gxKcal"><div class="gx-kcal-h"><span class="gx-kcal-ic">${I('flame')}</span><span class="grow"><span class="gx-kcal-l">${t('Verbrannt')}</span>
      <button class="gx-kcal-v" id="gkEdit" aria-label="${t('Kalorien anpassen')}"><b>${w.auto ? '≈ ' : ''}${de(w.kcal)}</b><small>kcal</small>${I('pencil')}</button></span></div>
    <p class="gx-kcal-how">${how}</p>
    ${q ? `<p class="gx-kcal-q">${t('On top zum Tagesziel addieren? Dann darfst du heute {k} kcal mehr essen.', { k: de(w.kcal) })}</p>
      <div class="gx-kcal-btns"><button class="btn secondary" id="gkNo">${t('Nein')}</button><button class="btn" id="gkYes">${I('check')}${t('Ja, addieren')}</button></div>`
    : `<div class="list">${switchRow('gkAdd', t('Zum Tagesziel addieren'), on, on ? t('Heute {k} kcal mehr zum Essen.', { k: de(w.kcal) }) : t('Zählt nicht zum Tagesziel.'))}</div>`}</div>`;
}
function gxKcalBind(sh, s, ask) {
  const w = gxWo(s); if (!w || !$('#gxKcal', sh)) return;
  const redo = () => { const old = $('#gxKcal', sh), tmp = document.createElement('div'); tmp.innerHTML = gxKcalCard(s, ask); old.replaceWith(tmp.firstElementChild); gxKcalBind(sh, s, ask); if (typeof rerender === 'function') rerender(); };
  const set = add => { w.add = add; save(); redo(); toast(add ? t('{k} kcal zum Tagesziel addiert', { k: de(w.kcal) }) : t('Kalorien nicht addiert')); };
  if ($('#gkYes', sh)) $('#gkYes', sh).onclick = () => set(true);
  if ($('#gkNo', sh)) $('#gkNo', sh).onclick = () => set(false);
  if ($('#gkAdd', sh)) $('#gkAdd', sh).onchange = e => set(e.target.checked);
  $('#gkEdit', sh).onclick = () => { const est = gxKcal(s).kcal;
    numPad({ title: t('Verbrannte Kalorien'), value: w.kcal, unit: 'kcal', step: 10, max: 5000, digits: 4, reset: { value: est, label: t('Schätzung: {k} kcal', { k: de(est) }) },
      onDone: v => { w.kcal = Math.round(v); w.auto = w.kcal === est; save(); redo(); } }); };
}

// ---------- Exercise picker ----------
const gxBoth = s => s ? `${s} ${EN[s] || ''}` : '';
const gxMuWords = k => `${k} ${gxBoth(GX_MU.find(m => m[0] === k)?.[1])}`;
const GX_EQ_ALSO = { cable: 'Seilzug Kabel', ez: 'EZ Curl bar', db: 'Hantel', bar: 'Stange', bw: 'Bodyweight', machine: 'Gerät' };
const gxEqWords = k => `${gxBoth(GX_EQ[k])} ${GX_EQ_ALSO[k] || ''}`;
const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
function gxAllIds() { return [...GX_LIST.map(x => x[0]), ...Object.keys(S.gym.custom)]; }
function gxRecent() { const seen = new Set(), out = []; for (const s of gxSessions().reverse()) for (const en of s.ex) if (!seen.has(en.x) && (GX[en.x] || S.gym.custom[en.x])) { seen.add(en.x); out.push(en.x); } return out; }
function gxPicker(onPick, { single = false, title = t('Übung hinzufügen'), browse = false } = {}) {
  let grp = '', q = '';
  const sel = [], recent = gxRecent().slice(0, 8);
  const groups = [['', 'Alle'], ...(recent.length ? [['recent', 'Zuletzt']] : []), ...GX_GROUPS, ['own', 'Eigene']];
  openSheet(`${sheetHead(title)}
    <label class="search-field gx-search">${I('search')}<input id="gpQ" type="search" placeholder="${t('Übung suchen')}" autocomplete="off"></label>
    <div class="chips gx-chips" id="gpG">${groups.map(([k, l]) => `<button class="chip${k === grp ? ' on' : ''}" data-g="${k}">${t(l)}</button>`).join('')}</div>
    <div id="gpL"></div>
    ${single || browse ? '' : `<div class="gx-pick-bar hidden" id="gpBar"><button class="btn block" id="gpGo"></button></div>`}`, sh => {
    const list = () => {
      const fq = fold(q);
      let ids = gxAllIds();
      if (grp === 'recent') ids = recent; else if (grp === 'own') ids = Object.keys(S.gym.custom); else if (grp) ids = ids.filter(id => muGroup(gx(id).mu) === grp);
      if (fq) {
        // best matches first: the name (its start before the middle), the main muscle, the equipment, a secondary muscle
        // muscles and equipment are found in German and English, whatever the app language
        const rank = id => { const e = gx(id), nm = fold(`${gxName(e)} ${e.de} ${e.en}`);
          return [e.de, e.en].some(n => fold(n || '').startsWith(fq)) ? 0 : nm.includes(fq) ? 1 : fold(gxMuWords(e.mu)).includes(fq) ? 2
            : fold(gxEqWords(e.eq)).includes(fq) ? 3 : fold(e.sec.map(gxMuWords).join(' ')).includes(fq) ? 4 : 9; };
        ids = ids.map(id => [id, rank(id)]).filter(x => x[1] < 9).sort((x, y) => x[1] - y[1]).map(x => x[0]);
      }
      const row = id => { const e = gx(id), n = gxHist(id).length; return `<button class="row-item gx-pick${sel.includes(id) ? ' on' : ''}" data-id="${id}">${gxMini(id)}<span class="grow"><span class="nm">${esc(gxName(e))}</span><span class="sub">${gxSub(e)}${n ? ' · ' + t(n === 1 ? '1× gemacht' : '{n}× gemacht', { n }) : ''}</span></span>${browse ? I('chevR', 'chev') : `<span class="gx-tick">${I(single ? 'chevR' : 'check')}</span>`}</button>`; };
      const showRecent = !fq && !grp && recent.length;
      let html = showRecent ? `<p class="list-h">${t('Zuletzt gemacht')}</p><div class="card list">${recent.slice(0, 5).map(row).join('')}</div><p class="list-h">${t('Alle Übungen')}</p>` : '';
      html += ids.length ? `<div class="card list">${ids.map(row).join('')}</div>` : `<div class="empty">${I('search')}<p>${t('Keine Übung gefunden.')}</p></div>`;
      html += `<button class="btn block plain" id="gpNew">${I('plus')}${t(fq ? '„{q}“ als eigene Übung anlegen' : 'Eigene Übung anlegen', { q: esc(q.trim()) })}</button>`;
      $('#gpL', sh).innerHTML = html; GF.mount($('#gpL', sh));
      $$('[data-id]', sh).forEach(b => b.onclick = () => {
        const id = b.dataset.id;
        if (browse) return gxDetail(id, () => gxPicker(onPick, { single, title, browse }));
        if (single) { closeSheet(); return onPick([id]); }
        const k = sel.indexOf(id); if (k >= 0) sel.splice(k, 1); else sel.push(id);
        $$(`[data-id="${id}"]`, sh).forEach(x => x.classList.toggle('on', k < 0)); haptic(8); bar();
      });
      $('#gpNew', sh).onclick = () => gxCustomSheet(null, id => { if (browse) return gxPicker(onPick, { single, title, browse }); if (single) return onPick([id]); onPick([...sel, id]); }, q.trim());
    };
    const bar = () => { const b = $('#gpBar', sh); if (!b) return; b.classList.toggle('hidden', !sel.length); $('#gpGo', sh).textContent = t(sel.length === 1 ? '1 Übung hinzufügen' : '{n} Übungen hinzufügen', { n: sel.length }); };
    $('#gpQ', sh).oninput = e => { q = e.target.value; list(); };
    $$('#gpG [data-g]', sh).forEach(b => b.onclick = () => { grp = b.dataset.g; $$('#gpG .chip', sh).forEach(x => x.classList.toggle('on', x === b)); list(); });
    if ($('#gpGo', sh)) $('#gpGo', sh).onclick = () => { closeSheet(); onPick(sel.slice()); };
    list();
  });
}
// An exercise of the user's own: name, main muscle, equipment, and which figure shows it.
function gxCustomSheet(id, onSave, name = '') {
  const c = id ? { ...S.gym.custom[id] } : { name, mu: 'chest', eq: 'machine', pat: '', kind: '' };
  const pats = mu => [...new Set([gxPat(mu, c.eq), ...GX_LIST.filter(x => x[3] === mu).map(x => x[6])])].slice(0, 8);
  openSheet(`${sheetHead(t(id ? 'Übung bearbeiten' : 'Eigene Übung'))}
    <div class="form">${field('gcName', t('Name'), c.name, { mode: 'text', ph: t('z. B. Brustpresse Gym 2') })}
    <div><p class="list-h flush">${t('Muskel')}</p><div class="gx-chipwrap" id="gcMu">${GX_MU.map(([k, l]) => `<button class="chip${k === c.mu ? ' on' : ''}" data-v="${k}">${t(l)}</button>`).join('')}</div></div>
    <div><p class="list-h flush">${t('Gerät')}</p><div class="gx-chipwrap" id="gcEq">${Object.entries(GX_EQ).map(([k, l]) => `<button class="chip${k === c.eq ? ' on' : ''}" data-v="${k}">${t(l)}</button>`).join('')}</div></div>
    <div><p class="list-h flush">${t('Animation')}</p><div class="gx-patpick" id="gcPat"></div></div>
    <div class="card list">${switchRow('gcTime', t('Zeit statt Wiederholungen'), c.kind === 'time', t('Für Halteübungen wie den Unterarmstütz.'))}</div>
    <button class="btn block" id="gcSave">${t('Speichern')}</button>${id ? `<button class="btn block plain danger-text" id="gcDel">${t('Übung löschen')}</button>` : ''}</div>`, sh => {
    const pp = () => { const ps = pats(c.mu); if (!ps.includes(c.pat)) c.pat = ps[0]; $('#gcPat', sh).innerHTML = ps.map(p => `<button class="gx-pat${p === c.pat ? ' on' : ''}" data-p="${p}">${GF.svg({ pat: p, eq: c.eq })}</button>`).join(''); GF.mount($('#gcPat', sh));
      $$('[data-p]', sh).forEach(b => b.onclick = () => { c.pat = b.dataset.p; $$('[data-p]', sh).forEach(x => x.classList.toggle('on', x === b)); }); };
    const chips = (sel, k) => $$(`${sel} .chip`, sh).forEach(b => b.onclick = () => { c[k] = b.dataset.v; $$(`${sel} .chip`, sh).forEach(x => x.classList.toggle('on', x === b)); c.pat = ''; pp(); });
    chips('#gcMu', 'mu'); chips('#gcEq', 'eq'); pp();
    $('#gcSave', sh).onclick = () => {
      const nm = $('#gcName', sh).value.trim(); if (!nm) return toast(t('Bitte einen Namen eingeben'));
      const nid = id || 'c_' + uid(), kind = $('#gcTime', sh).checked ? 'time' : c.eq === 'bw' ? 'bw' : '';
      S.gym.custom[nid] = { name: nm.slice(0, 60), mu: c.mu, eq: c.eq, pat: c.pat, kind, sec: [] }; save(); closeSheet(); onSave?.(nid);
    };
    if ($('#gcDel', sh)) $('#gcDel', sh).onclick = async () => {
      const used = S.gym.sessions.some(s => s.ex.some(en => en.x === id));
      if (!await confirmSheet({ title: t('Übung löschen?'), text: t(used ? 'Deine bisherigen Sätze bleiben im Verlauf.' : 'Sie wird auch aus deinen Plänen entfernt.'), ok: t('Löschen'), danger: true })) return;
      delete S.gym.custom[id]; for (const p of S.gym.plans) p.ex = p.ex.filter(x => x.x !== id); save(); onSave?.(null); if (ui.tab === 'gym') rerender();
    };
  });
}

// ---------- Exercise details ----------
let gxChart = null;
function gxDetail(id, back) {
  const e = gx(id), h = gxHist(id), sex = S.profile?.sex || 'm', bw = gxBw();
  const best = h.length ? h.reduce((a, x) => x.best > a.best ? x : a) : null, last = h.at(-1), maxW = h.length ? Math.max(...h.map(x => x.maxW)) : 0;
  const lv = best && gxLevel(id, best.best, bw, sex), time = e.kind === 'time';
  const lvHtml = lv != null ? `<div class="gx-level"><div class="gx-level-h"><span>${t('Kraftniveau')}</span><b>${t(GX_LEVELS[Math.min(4, Math.round(lv))])}</b></div>
    <div class="gx-lvbar">${GX_LEVELS.map((_, k) => `<i class="${lv >= k + 0.5 ? 'on' : ''}"></i>`).join('')}<em style="left:${Math.min(100, lv / 4 * 100)}%"></em></div>
    <p class="hint flush">${t('{x} × dein Körpergewicht – nach verbreiteten Kraftstandards, grob.', { x: de(best.best / bw, 2) })} ${(p => t('Damit gehörst du zu den stärksten {n} % der {g}, die Kraftsport machen.', { n: gxTop(p), g: t(sex === 'f' ? 'Frauen' : 'Männer') }))(gxPercentile(id, best.best, bw, sex))} ${t('Unter allen erwachsenen {g}: etwa Top {n} %.', { n: gxTop(gxPercentileAll(id, best.best, bw, sex)), g: t(sex === 'f' ? 'Frauen' : 'Männern') })}</p></div>` : '';
  openSheet(`${sheetHead(esc(gxName(e)), `${[e.mu, ...e.sec].map(muName).join(' · ')}`, backBtn(back))}
    <div class="gx-det-fig">${GF.svg(e)}</div>
    <div class="gx-det-tags"><span class="pill">${t(GX_EQ[e.eq] || '')}</span>${e.kind === 'bw' ? `<span class="pill">${t('Gewicht = Zusatzgewicht')}</span>` : e.kind === 'assist' ? `<span class="pill">${t('Gewicht = Unterstützung')}</span>` : ''}${e.eq === 'db' ? `<span class="pill">${t('Gewicht je Hantel')}</span>` : ''}</div>
    ${h.length ? `<div class="gx-stats">${stat(t(time ? 'Beste Zeit' : 'Bestes 1RM'), time ? de(best.best) : kgs(Math.round(best.best * 2) / 2), time ? 's' : 'kg', fmtShort(best.d))}${stat(t('Letzter Top-Satz'), setTxt(e, last.top), '', fmtShort(last.d))}${time ? stat(t('Trainings'), de(h.length)) : stat(t('Schwerstes Gewicht'), kgs(maxW), 'kg')}</div>
      ${lvHtml}
      ${h.length > 1 ? `<p class="list-h">${t(time ? 'Top-Satz in Sekunden' : 'Kraft im ersten Satz (geschätztes 1RM)')}</p><div class="card gx-chart"><canvas></canvas></div>` : ''}
      <p class="list-h">${t('Verlauf')}</p><div class="card list">${h.map((x, k) => [x, gxEffort(e, h, k)]).reverse().slice(0, 30).map(([x, f]) => `<div class="row-item gx-hrow"><span class="grow"><span class="nm">${fmtDate(x.d)}${f ? ' ' + gxEffPill(f) : ''}</span><span class="sub">${x.sets.map(s => setTxt(e, s)).join(' · ')}</span>${f && gxEffTxt(f) ? `<span class="sub gx-eff-t">${gxEffTxt(f)}</span>` : ''}</span><b class="row-val">${time ? de(x.e1) + ' s' : kgs(Math.round(x.e1 * 2) / 2)}</b></div>`).join('')}</div>`
    : `<p class="hint">${t('Noch nicht trainiert. Nach dem ersten Training siehst du hier deine Kraftkurve.')}</p>`}
    ${e.custom ? `<button class="btn block plain" id="gdEdit">${I('pencil')}${t('Übung bearbeiten')}</button>` : ''}`, sh => {
    bindBack(sh, back); GF.mount(sh);
    if ($('#gdEdit', sh)) $('#gdEdit', sh).onclick = () => gxCustomSheet(id, () => back ? back() : closeSheet());
    const cv = $('canvas', sh); gxChart?.destroy(); gxChart = null;
    if (cv && typeof Chart !== 'undefined') {
      const acc = css('--acc'), mut = css('--mut'), line = css('--line');
      gxChart = new Chart(cv, { type: 'line', data: { labels: h.map(x => fmtShort(x.d)), datasets: [{ data: h.map(x => Math.round(x.e1 * 10) / 10), borderColor: acc, backgroundColor: acc + '22', fill: true, tension: .3, borderWidth: 2.5, pointRadius: h.length > 40 ? 0 : 3, pointBackgroundColor: acc }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 600 }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => time ? `${de(c.parsed.y)} s` : `1RM ≈ ${kgs(c.parsed.y)} kg`, afterLabel: c => setTxt(e, h[c.dataIndex].top) } } },
          scales: { x: { grid: { display: false }, ticks: { color: mut, maxTicksLimit: 5, font: { size: 11 } } }, y: { grid: { color: line }, ticks: { color: mut, maxTicksLimit: 4, font: { size: 11 } } } } } });
    }
  });
}

// ---------- Plans ----------
function gxPlanEdit(plan, fromSession) {
  const p = plan?.id ? JSON.parse(JSON.stringify(S.gym.plans.find(x => x.id === plan.id) || plan)) : { id: null, name: plan?.name || '', ex: (plan?.ex || []).map(x => ({ ...x })) };
  let open = -1;
  const draw = () => openSheet(`${sheetHead(t(p.id ? 'Plan bearbeiten' : 'Neuer Plan'))}
    <div class="form">${field('gpName', t('Name'), p.name, { mode: 'text', ph: t('z. B. Push, Oberkörper A …') })}
    ${p.ex.length ? `<div class="card list gx-plist">${p.ex.map((x, i) => { const e = gx(x.x), time = e.kind === 'time'; return `<div class="gx-pi${i === open ? ' open' : ''}">
      <button class="row-item" data-o="${i}">${gxMini(x.x)}<span class="grow"><span class="nm">${esc(gxName(e))}</span><span class="sub">${x.n || 3} × ${x.lo || (time ? 30 : 8)}–${x.hi || (time ? 60 : 12)}${time ? ' s' : ' ' + t('Wdh.')}</span></span>${I('chevR', 'chev')}</button>
      ${i === open ? `<div class="gx-pi-ed"><div class="gx-pi-row"><span>${t('Sätze')}</span><span class="gx-step"><button class="round-btn" data-n="-1">${I('minus')}</button><b>${x.n || 3}</b><button class="round-btn" data-n="1">${I('plus')}</button></span></div>
        ${seg('gpR', (time ? [[20, 40], [30, 60], [45, 90]] : [[5, 8], [6, 10], [8, 12], [10, 15], [12, 20]]).map(([l, h]) => [`${l}-${h}`, `${l}–${h}`]), `${x.lo || (time ? 30 : 8)}-${x.hi || (time ? 60 : 12)}`, 'sm')}
        <div class="gx-pi-act">${i > 0 ? `<button class="link-btn" data-m="-1">${t('Nach oben')}</button>` : ''}${i < p.ex.length - 1 ? `<button class="link-btn" data-m="1">${t('Nach unten')}</button>` : ''}<span class="grow"></span><button class="link-btn danger-text" data-rm>${t('Entfernen')}</button></div></div>` : ''}</div>`; }).join('')}</div>` : `<p class="hint flush">${t('Noch keine Übungen.')}</p>`}
    <button class="btn block secondary" id="gpAdd">${I('plus')}${t('Übungen hinzufügen')}</button>
    <button class="btn block" id="gpSave">${t('Plan speichern')}</button>${p.id ? `<button class="btn block plain danger-text" id="gpDel">${t('Plan löschen')}</button>` : ''}</div>`, sh => {
    GF.mount(sh);
    const nm = $('#gpName', sh); nm.oninput = () => { p.name = nm.value; };
    $$('[data-o]', sh).forEach(b => b.onclick = () => { open = open === +b.dataset.o ? -1 : +b.dataset.o; draw(); });
    const x = p.ex[open];
    if (x) {
      $$('[data-n]', sh).forEach(b => b.onclick = () => { x.n = Math.min(10, Math.max(1, (x.n || 3) + +b.dataset.n)); draw(); });
      bindSeg(sh, 'gpR', v => { const [l, h] = v.split('-').map(Number); x.lo = l; x.hi = h; draw(); });
      $$('[data-m]', sh).forEach(b => b.onclick = () => { const d = +b.dataset.m; p.ex.splice(open, 1); p.ex.splice(open + d, 0, x); open += d; draw(); });
      if ($('[data-rm]', sh)) $('[data-rm]', sh).onclick = () => { p.ex.splice(open, 1); open = -1; draw(); };
    }
    $('#gpAdd', sh).onclick = () => gxPicker(ids => { ids.forEach(id => { const e = gx(id); p.ex.push({ x: id, n: 3, lo: e.kind === 'time' ? 30 : 8, hi: e.kind === 'time' ? 60 : 12 }); }); draw(); }, { title: t('Übungen hinzufügen') });
    $('#gpSave', sh).onclick = () => {
      p.name = nm.value.trim(); if (!p.name) { nm.focus(); return toast(t('Bitte einen Namen eingeben')); }
      if (!p.ex.length) return toast(t('Füge mindestens eine Übung hinzu'));
      const clean = { id: p.id || uid(), name: p.name.slice(0, 40), ex: p.ex.map(({ x, n, lo, hi }) => ({ x, n: n || 3, lo, hi })) };
      const k = S.gym.plans.findIndex(q => q.id === clean.id); if (k >= 0) S.gym.plans[k] = clean; else S.gym.plans.push(clean);
      if (fromSession && !fromSession.plan) fromSession.plan = clean.id;
      save(); closeSheet(); toast(t('Plan gespeichert')); if (ui.tab === 'gym') rerender();
    };
    if ($('#gpDel', sh)) $('#gpDel', sh).onclick = async () => {
      if (!await confirmSheet({ title: t('Plan löschen?'), text: t('Deine Trainings bleiben im Verlauf.'), ok: t('Löschen'), danger: true })) return;
      const k = S.gym.plans.findIndex(q => q.id === p.id), [old] = S.gym.plans.splice(k, 1), it = trashPut(t('Plan „{n}“', { n: old.name }), { plans: [old], i: k }, 'book'); save(); if (ui.tab === 'gym') rerender();
      undoable(t('Plan gelöscht'), () => { trashRestore(it); save(); if (ui.tab === 'gym') rerender(); });
    };
  }, { keepScroll: true });
  draw();
}
function gxPlanSheet(p, tpl = false) {
  const sets = p.ex.reduce((a, x) => a + (x.n || 3), 0), ld = !tpl && gxLastDone(p.id);
  openSheet(`${sheetHead(esc(tpl ? t(p.name) : p.name), [t('{n} Übungen', { n: p.ex.length }), t('ca. {m} min', { m: Math.round(sets * 2.6 / 5) * 5 }), ld ? t('zuletzt {d}', { d: agoTxt(ld) }) : ''].filter(Boolean).join(' · '))}
    <div class="card list">${p.ex.map(x => { const e = gx(x.x), l = gxHist(x.x).at(-1); return `<button class="row-item" data-x="${x.x}">${gxMini(x.x)}<span class="grow"><span class="nm">${esc(gxName(e))}</span><span class="sub">${x.n || 3} × ${x.lo}–${x.hi}${e.kind === 'time' ? ' s' : ''}${l ? ' · ' + t('zuletzt {s}', { s: setTxt(e, l.top) }) : ''}</span></span>${I('chevR', 'chev')}</button>`; }).join('')}</div>
    <div class="stack"><button class="btn block" id="gpsGo">${I('dumbbell')}${t('Training starten')}</button>
    <button class="btn block secondary" id="gpsEd">${t(tpl ? 'Als eigenen Plan übernehmen' : 'Plan bearbeiten')}</button></div>`, sh => {
    GF.mount(sh);
    $$('[data-x]', sh).forEach(b => b.onclick = () => gxDetail(b.dataset.x, () => gxPlanSheet(p, tpl)));
    $('#gpsGo', sh).onclick = () => { if (tpl) { const np = { id: uid(), name: t(p.name), ex: p.ex.map(x => ({ ...x })) }; S.gym.plans.push(np); save(); return gxStart({ plan: np }); } gxStart({ plan: p }); };
    $('#gpsEd', sh).onclick = () => gxPlanEdit(tpl ? { name: t(p.name), ex: p.ex } : p);
  });
}
const gxTplPlan = tp => ({ id: 'tpl_' + tp[0], name: tp[1], ex: tp[3].map(([x, n, lo, hi]) => ({ x, n, lo, hi })) });
// The plan that is due: the one done longest ago (never done first), in the order of the list.
function gxNextPlan() {
  const ps = S.gym.plans; if (!ps.length) return null;
  return ps.map((p, i) => ({ p, i, d: gxLastDone(p.id) || '' })).sort((a, b) => a.d.localeCompare(b.d) || a.i - b.i)[0].p;
}

// ---------- Session view ----------
function gxSessionSheet(s) {
  const st = gxSessionStats(s), prs = gxPRs(s).map(p => p.x);
  openSheet(`${sheetHead(esc(s.name), `${fmtLong(s.d)} · ${minTxt(st.min)}`)}
    <div class="gx-stats${st.rest ? ' four' : ''}">${stat(t('Sätze'), de(st.sets))}${stat(t('Volumen'), tonTxt(st.vol))}${stat(t('Rekorde'), de(prs.length))}${st.rest ? stat(t('Ø Pause'), durTxt(st.rest * 1000)) : ''}</div>
    ${s.ex.map((en, i) => { const e = gx(en.x); let wi = 0; return `<div class="card gx-sx"><div class="gx-sx-h">${gxMini(en.x)}<span class="grow"><b>${esc(gxName(e))}</b>${prs.includes(en.x) ? ` <span class="pill gold">${I('star')}${t('Rekord')}</span>` : ''}</span>${gxEffPill(gxEffortOf(en.x, s.id))}</div>
      <div class="gx-sx-sets">${en.sets.map((x, si) => `${x.p ? `<span class="gx-sx-p">${I('timer')}${durTxt(x.p * 1000)}</span>` : ''}<button class="gx-sx-s${x.wu ? ' wu' : ''}${!x.wu && !wi ? ' top' : ''}" data-i="${i}" data-s="${si}"><span>${x.wu ? 'W' : ++wi}</span>${setTxt(e, x)}</button>`).join('')}</div></div>`; }).join('')}
    ${gxKcalCard(s, false)}
    <div class="stack"><button class="btn block" id="gssAgain">${I('repeat')}${t('Nochmal trainieren')}</button>
    ${!s.plan || !S.gym.plans.some(p => p.id === s.plan) ? `<button class="btn block secondary" id="gssPlan">${t('Als Plan speichern')}</button>` : ''}
    <button class="btn block plain danger-text" id="gssDel">${t('Training löschen')}</button></div>`, sh => {
    GF.mount(sh); gxKcalBind(sh, s, false);
    $$('[data-s]', sh).forEach(b => b.onclick = () => { const en = s.ex[+b.dataset.i], x = en.sets[+b.dataset.s], e = gx(en.x);
      gxPad({ e, s: x, title: gxName(e), ok: t('Speichern'), onOk: v => { Object.assign(x, v); save(); gxSessionSheet(s); if (ui.tab === 'gym') rerender(); },
        onDel: () => { en.sets.splice(+b.dataset.s, 1); s.ex = s.ex.filter(q => q.sets.length); if (!s.ex.length) return gxDelSession(s); save(); gxSessionSheet(s); if (ui.tab === 'gym') rerender(); } }); });
    $('#gssAgain', sh).onclick = () => S.gym.active ? (toast(t('Es läuft schon ein Training')), closeSheet(), gymOpen()) : gxStart({ from: s });
    if ($('#gssPlan', sh)) $('#gssPlan', sh).onclick = () => gxPlanEdit({ name: s.name === t('Freies Training') ? '' : s.name, ex: s.ex.map(en => ({ x: en.x, n: en.sets.filter(x => !x.wu).length, lo: en.lo, hi: en.hi })) }, s);
    $('#gssDel', sh).onclick = async () => { if (await confirmSheet({ title: t('Training löschen?'), text: t('Alle Sätze dieses Trainings werden gelöscht.'), ok: t('Löschen'), danger: true })) gxDelSession(s); };
  });
}
function gxDelSession(s) {
  const k = S.gym.sessions.indexOf(s); if (k < 0) return;
  S.gym.sessions.splice(k, 1);
  const ws = S.workouts[s.d] || [], wi = ws.findIndex(w => w.gym === s.id), w = wi >= 0 ? ws.splice(wi, 1)[0] : null; if (w && !ws.length) delete S.workouts[s.d];
  const it = trashPut(t('Training „{n}“', { n: s.name || t('Freies Training') }), { gs: [s], i: k, wo: w ? { [s.d]: [w] } : {} }, 'dumbbell');
  save(); closeSheet(); rerender();
  undoable(t('Training gelöscht'), () => { trashRestore(it); save(); rerender(); });
}

// ---------- Start (from the + menu) ----------
function gxStartSheet(d = today()) {
  if (S.gym.active) return gymOpen();
  const np = gxNextPlan(), others = S.gym.plans.filter(p => p !== np);
  openSheet(`${sheetHead(t('Training'), fmtLong(d))}
    ${np ? `<button class="card gx-start" id="gsNext">${gxMini(np.ex[0]?.x)}<span class="grow"><span class="gx-start-l">${t('Als Nächstes')}</span><b>${esc(np.name)}</b><span class="sub">${t('{n} Übungen', { n: np.ex.length })}</span></span><span class="round-btn fill">${I('arrowR')}</span></button>` : ''}
    ${others.length ? `<div class="card list">${others.map(p => `<button class="row-item" data-p="${p.id}">${gxMini(p.ex[0]?.x)}<span class="grow"><span class="nm">${esc(p.name)}</span><span class="sub">${t('{n} Übungen', { n: p.ex.length })}</span></span>${I('chevR', 'chev')}</button>`).join('')}</div>` : ''}
    <div class="card list">${navRow('gsFree', 'dumbbell', t('Freies Training'), t('Übungen unterwegs auswählen'))}${navRow('gsCardio', 'flame', t('Cardio & andere Sportarten'), t('Laufen, Rad, Schwimmen … mit Dauer und kcal'))}</div>`, sh => {
    GF.mount(sh);
    if ($('#gsNext', sh)) $('#gsNext', sh).onclick = () => gxStart({ plan: np });
    $$('[data-p]', sh).forEach(b => b.onclick = () => gxStart({ plan: S.gym.plans.find(p => p.id === b.dataset.p) }));
    $('#gsFree', sh).onclick = () => gxStart();
    $('#gsCardio', sh).onclick = () => workoutSheet(d);
  });
}

// ---------- The Training page ----------
function renderGym(v) {
  const g = S.gym, a = g.active, ss = gxSessions();
  topAction(t('Übungen'), () => gxPicker(null, { browse: true, title: t('Alle Übungen') }));
  let h = a ? gxHeroActive(a) : gxHeroNext();
  h += gxPlansSec();
  if (ss.length) h += gxWeekSec(ss) + gxMuscleSec() + gxStrengthSec(ss) + gxBodySec() + gxHistorySec(ss);
  else h += `<section class="card psec gx-intro">${secHead('sparkle', t('So funktioniert’s'), 'var(--acc)')}
    <div class="gx-how"><div><b>1</b><span>${t('Plan wählen oder frei starten')}</span></div><div><b>2</b><span>${t('Gewicht und Wiederholungen antippen, Satz abhaken')}</span></div><div><b>3</b><span>${t('FitScan schlägt beim nächsten Mal mehr vor – und zeigt, wie deine Kraft wächst')}</span></div></div></section>`;
  v.innerHTML = h;
  GF.mount(v);
  if ($('#gxGo')) $('#gxGo').onclick = () => a ? gymOpen() : gxStart({ plan: gxNextPlan() });
  if ($('#gxHeroOpen')) $('#gxHeroOpen').onclick = () => gxPlanSheet(gxNextPlan());
  if ($('#gxFree')) $('#gxFree').onclick = () => gxStart();
  $$('#gxNewPlan, #gxNewPlan2', v).forEach(b => b.onclick = () => gxPlanEdit(null));
  $$('[data-plan]', v).forEach(b => b.onclick = () => gxPlanSheet(g.plans.find(p => p.id === b.dataset.plan)));
  $$('[data-tpl]', v).forEach(b => b.onclick = () => gxPlanSheet(gxTplPlan(GX_TPL.find(x => x[0] === b.dataset.tpl)), true));
  $$('[data-ex]', v).forEach(b => b.onclick = () => gxDetail(b.dataset.ex));
  $$('[data-ses]', v).forEach(b => b.onclick = () => gxSessionSheet(g.sessions.find(s => s.id === b.dataset.ses)));
  if ($('#gxAllS')) $('#gxAllS').onclick = gxAllSessions;
  if ($('#gxBf')) $('#gxBf').onclick = () => bfAi();
}
function gxHeroActive(a) {
  const all = a.ex.flatMap(en => en.sets), done = all.filter(s => s.done).length;
  return `<section class="card gx-hero live"><span class="gx-hero-l"><span class="gx-live"></span>${t('Training läuft')}</span><h2>${esc(a.name)}</h2>
    <p>${t('{d} von {n} Sätzen', { d: done, n: all.length })} · <span id="gxHeroT">${durTxt(Date.now() - a.t0)}</span></p>
    <div class="gx-hero-figs">${a.ex.slice(0, 4).map(en => `<span>${gxFig(en.x)}</span>`).join('')}</div>
    <button class="btn block gx-hero-btn" id="gxGo">${t('Weiter trainieren')}${I('arrowR')}</button></section>`;
}
function gxHeroNext() {
  const p = gxNextPlan(), todayS = S.gym.sessions.find(s => s.d === today());
  if (!p) return `<section class="card gx-hero"><span class="gx-hero-l">${t('Krafttraining')}</span><h2>${t('Dein erstes Training')}</h2>
    <p>${t('Nimm eine Vorlage oder starte frei – FitScan merkt sich jedes Gewicht und jede Wiederholung.')}</p>
    <div class="gx-hero-figs">${['bench', 'latpull', 'legpress', 'curl_db'].map(x => `<span>${gxFig(x)}</span>`).join('')}</div>
    <button class="btn block gx-hero-btn" id="gxFree">${I('dumbbell')}${t('Freies Training starten')}</button></section>`;
  const ld = gxLastDone(p.id), sets = p.ex.reduce((x, y) => x + (y.n || 3), 0);
  return `<section class="card gx-hero"><span class="gx-hero-l">${todayS ? I('check') + t('Heute schon trainiert') + ' · ' : ''}${t('Als Nächstes')}</span>
    <button class="gx-hero-name" id="gxHeroOpen"><h2>${esc(p.name)}</h2>${I('chevR')}</button>
    <p>${[t('{n} Übungen', { n: p.ex.length }), t('ca. {m} min', { m: Math.round(sets * 2.6 / 5) * 5 }), ld ? t('zuletzt {d}', { d: agoTxt(ld) }) : ''].filter(Boolean).join(' · ')}</p>
    <div class="gx-hero-figs">${p.ex.slice(0, 4).map(x => `<span>${gxFig(x.x)}</span>`).join('')}</div>
    <button class="btn block gx-hero-btn" id="gxGo">${I('dumbbell')}${t('Training starten')}</button></section>
    <div class="gx-quick"><button class="card" id="gxFree">${I('plus')}<span>${t('Freies Training')}</span></button><button class="card" id="gxNewPlan">${I('pen')}<span>${t('Neuer Plan')}</span></button></div>`;
}
function gxPlansSec() {
  const ps = S.gym.plans;
  if (!ps.length) return `<section class="card psec">${secHead('book', t('Vorlagen'), 'var(--acc)', `<button class="round-btn fill" id="gxNewPlan" aria-label="${t('Neuer Plan')}">${I('plus')}</button>`)}
    <p class="psec-meta">${t('Bewährte Pläne – übernimm einen und passe ihn an.')}</p>
    <div class="list gx-tpls">${GX_TPL.map(tp => `<button class="row-item" data-tpl="${tp[0]}">${gxMini(tp[3][0][0])}<span class="grow"><span class="nm">${t(tp[1])}</span><span class="sub">${t(tp[2])} · ${t('{n} Übungen', { n: tp[3].length })}</span></span>${I('chevR', 'chev')}</button>`).join('')}</div></section>`;
  return `<section class="card psec">${secHead('book', t('Deine Pläne'), 'var(--acc)', `<button class="round-btn fill" id="${ps.length ? 'gxNewPlan2' : 'gxNewPlan'}" aria-label="${t('Neuer Plan')}">${I('plus')}</button>`)}
    <div class="list gx-tpls">${ps.map(p => { const ld = gxLastDone(p.id); return `<button class="row-item" data-plan="${p.id}">${gxMini(p.ex[0]?.x)}<span class="grow"><span class="nm">${esc(p.name)}</span><span class="sub">${t('{n} Übungen', { n: p.ex.length })}${ld ? ' · ' + t('zuletzt {d}', { d: agoTxt(ld) }) : ''}</span></span>${I('chevR', 'chev')}</button>`; }).join('')}</div></section>`;
}
// This week: Monday to Sunday, trained days filled; workouts, sets, volume and time; weeks in a row.
function gxWeekSec(ss) {
  const td = today(), dow = (new Date(td + 'T12:00:00').getDay() + 6) % 7, mon = addDays(td, -dow);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), wk = ss.filter(s => s.d >= mon && s.d <= addDays(mon, 6));
  const st = wk.map(gxSessionStats).reduce((a, x) => ({ sets: a.sets + x.sets, vol: a.vol + x.vol, min: a.min + x.min }), { sets: 0, vol: 0, min: 0 });
  let streak = 0; for (let m = wk.length ? mon : addDays(mon, -7); ss.some(s => s.d >= m && s.d <= addDays(m, 6)); m = addDays(m, -7)) streak++;
  const letter = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'narrow' });
  return `<section class="card psec">${secHead('calendar', t('Diese Woche'), 'var(--acc)', streak > 1 ? `<span class="pill good">${I('flame')}${t('{n} Wochen in Folge', { n: streak })}</span>` : '')}
    <div class="gx-week">${days.map(d => { const n = ss.filter(s => s.d === d).length; return `<div class="gx-day${n ? ' on' : ''}${d === td ? ' today' : ''}${d > td ? ' future' : ''}"><span>${letter(d)}</span><i>${n ? I('check') : ''}</i></div>`; }).join('')}</div>
    <div class="gx-stats">${stat(t('Trainings'), de(wk.length))}${stat(t('Sätze'), de(st.sets))}${stat(t('Volumen'), tonTxt(st.vol))}</div></section>`;
}
// Hard sets per muscle over the last 7 days. Research (Pelland et al. 2026, 67 studies; Baz-Valle et al. 2022) finds
// growth rising with sets but each set adding less: training works from about 5 a week, 10–20 is the best return,
// above 20 there is little more to gain for more recovery – no harm, so no warning colour. The band shows that as a
// gradient (rising from 5, full from 10 to 20, fading out after 20); a bar is full green only inside 10–20.
function gxMuscleSec() {
  const ms = gxMuscleSets(addDays(today(), -6)), keys = GX_MU.map(m => m[0]).filter(k => ms[k] > 0 || ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hams', 'glutes', 'abs'].includes(k));
  const max = 28;
  return `<section class="card psec">${secHead('target', t('Sätze pro Muskel'), 'var(--p)', `<span class="psec-r">${t('7 Tage')}</span>`)}
    <div class="gx-mus">${keys.map(k => { const n = ms[k], c = n >= 10 && n <= 20 ? 'ok' : n > 20 ? 'hi' : n > 0 ? 'lo' : ''; return `<div class="gx-mu ${c}"><span class="gx-mu-n">${muName(k)}</span><span class="gx-mu-b"><em></em><i style="width:${Math.min(100, n / max * 100)}%"></i></span><b>${de(n, n % 1 ? 1 : 0)}</b></div>`; }).join('')}</div>
    <p class="hint">${t('Am meisten bringen 10–20 harte Sätze pro Woche. Darüber wächst der Muskel kaum noch mehr, braucht aber mehr Erholung. Hilfsmuskeln zählen halb.')}</p></section>`;
}
// Strength: the exercises done most, the estimated 1RM of the first working set over time and its change.
function gxStrengthSec(ss) {
  const cnt = {}; for (const s of ss) for (const en of s.ex) if (en.sets.some(isWork)) cnt[en.x] = (cnt[en.x] || 0) + 1;
  const ids = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 6); if (!ids.length) return '';
  const rows = ids.map(id => {
    const e = gx(id), h = gxHist(id, ss), last = h.at(-1), ref = h.find(x => x.d >= addDays(today(), -28)) || h[0];
    const pct = h.length > 1 && ref !== last && ref.e1 ? (last.e1 / ref.e1 - 1) * 100 : null, sp = h.length > 1 ? sparkline(h.slice(-12).map(x => x.e1), { w: 56, h: 28, pad: 3, fill: false, cls: 'gx-spark' }) : '';
    return `<button class="row-item" data-ex="${id}">${gxMini(id)}<span class="grow"><span class="nm">${esc(gxName(e))}</span><span class="sub">${t('Top-Satz')} ${setTxt(e, last.top)}</span></span>${sp}<span class="gx-st-v"><b>${scoreTxt(e, last.e1)}</b>${pct != null && Math.abs(pct) >= 0.5 ? `<em class="${pct > 1.5 ? 'good' : pct < -1.5 ? 'warn' : ''}">${signed(pct, 0)} %</em>` : `<em>${e.kind === 'time' ? '' : '1RM'}</em>`}</span></button>`;
  }).join('');
  return `<section class="card psec">${secHead('trendUp', t('Kraft'), 'var(--f)', `<span class="psec-r">${t('1RM aus dem ersten Satz')}</span>`)}<div class="list gx-tpls">${rows}</div></section>`;
}
// Strength and body: does the strength keep up while the weight changes? And how much muscle does that strength
// usually take – a second opinion next to the body-fat measurement, combined into one estimate of lean mass.
function gxInsight(ss = gxSessions()) {
  const start = addDays(today(), -56), ch = [];
  const ids = new Set(ss.filter(s => s.d >= start).flatMap(s => s.ex.map(en => en.x)));
  for (const id of ids) { if (gx(id).kind === 'time') continue; const h = gxHist(id, ss).filter(x => x.d >= start); if (h.length < 2 || daysBetween(h[0].d, h.at(-1).d) < 14) continue; ch.push({ id, d0: h[0].d, p: h.at(-1).e1 / h[0].e1 - 1 }); }
  if (!ch.length) return null;
  ch.sort((a, b) => a.p - b.p);
  const med = ch.length % 2 ? ch[(ch.length - 1) / 2].p : (ch[ch.length / 2 - 1].p + ch[ch.length / 2].p) / 2, from = ch.map(x => x.d0).sort()[0];
  const ws = weightSeries(), w0 = ws.length ? trendAt(ws, from < ws[0].d ? ws[0].d : from) : null, w1 = ws.at(-1)?.t, dw = w0 != null && w1 != null && ws[0].d <= addDays(from, 7) ? w1 - w0 : null;
  return { p: med, n: ch.length, from, dw, weeks: Math.max(2, Math.round(daysBetween(from, today()) / 7)) };
}
function gxMuscleEst() {
  const pr = S.profile, sl = gxStrengthLean(); if (!sl) return null;
  const w = currentWeight(), sex = pr.sex === 'f' ? 'f' : 'm', ffmiS = sl.ffmi, leanS = sl.lean;
  const bh = bfHistory().filter(x => x.d >= addDays(today(), -120)), lb = bh.at(-1);
  const leanM = lb && w ? w * (1 - lb.v / 100) : null;
  // an AI measurement since v52 already has the strength in it (incl): taken as it is. Any other measurement counts
  // twice as much as the strength estimate (strength also depends on technique and leverage).
  const incl = !!lb?.ai?.str;
  const lean = leanM == null ? leanS : incl ? leanM : (2 * leanM + leanS) / 3;
  return { lean, leanS, leanM, lb, w, incl, ffmi: ffmiOf(lean, pr.height), ffmiM: leanM != null ? ffmiOf(leanM, pr.height) : null, ffmiS, lv: sl.lv, bf: w ? (1 - lean / w) * 100 : null, sex };
}
// How the strength check works, with the person's own numbers – the same under Training and under body fat.
function gxMuscleHow(e) {
  if (!e) return '';
  const age = +S.profile?.age || 30, p = [t('Aus deinen besten Sätzen der letzten 90 Tage bei Grundübungen (Bankdrücken, Kniebeuge, Kreuzheben, Schulterdrücken, Rudern, Klimmzüge) schätzt FitScan, wie viel du einmal schaffen würdest, und setzt das ins Verhältnis zu deinem Körpergewicht. Daraus ergibt sich dein Trainingsstand: {l}.', { l: t(GX_LEVELS[Math.min(4, Math.round(e.lv))]) }),
    t('So starke Menschen haben ohne Doping typischerweise einen FFMI von etwa {f} (Magermasse geteilt durch Körpergröße², auf 1,80 m umgerechnet). Bei deiner Größe sind das rund {s} kg Magermasse.', { f: de(e.ffmiS, 1), s: de(e.leanS, 1) }) + (age > 40 ? ' ' + t('Ab 40 rechnet FitScan bei gleicher Kraft mit etwas weniger Muskeln.') : '')];
  if (e.incl) p.push(t('Deine KI-Messung vom {d} hat deine Kraft schon eingerechnet – zusammen mit Fotos, Größe, Gewicht und Alter. {w} kg bei {b} % Körperfett ergeben {a} kg Magermasse, FFMI {f}.', { d: fmtShort(e.lb.d), w: de(e.w, 1), b: de(e.lb.v, 1), a: de(e.leanM, 1), f: de(e.ffmiM, 1) }));
  else if (e.leanM != null) p.push(
    t('Deine Messung ({m} vom {d}): {w} kg bei {b} % Körperfett ergibt {a} kg Magermasse, FFMI {f}. Liegen die beiden FFMI mehr als 1,5 auseinander, ist wohl eine der Schätzungen daneben – Körperfett per Foto, Kamera oder Waage irrt oft um 3–5 Prozentpunkte.', { m: bfMethodName(e.lb), d: fmtShort(e.lb.d), w: de(e.w, 1), b: de(e.lb.v, 1), a: de(e.leanM, 1), f: de(e.ffmiM, 1) }),
    t('Verrechnet zählt die Messung doppelt und die Kraft einfach, weil Kraft auch von Technik und Hebeln abhängt: ({a} × 2 + {s}) ÷ 3 = {l} kg Magermasse, bei {w} kg also ≈ {v} % Körperfett. Eine grobe Schätzung – genauer ist eine DEXA-Messung.', { a: de(e.leanM, 1), s: de(e.leanS, 1), l: de(e.lean, 1), w: de(e.w, 1), v: de(e.bf, 0) }));
  return `<details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>${p.map(x => `<p>${x}</p>`).join('')}</details>`;
}
function gxBodySec() {
  const ins = gxInsight(), est = gxMuscleEst(); if (!ins && !est) return '';
  let msg = '';
  if (ins) {
    const s = ins.p * 100, dw = ins.dw, up = s > 2, down = s < -3, wdown = dw != null && dw < -0.5, wup = dw != null && dw > 0.5;
    const k = up && wdown ? 'Kraft steigt, Gewicht sinkt – du verlierst Fett, nicht Muskeln.' : up && wup ? 'Kraft und Gewicht steigen – ein guter Aufbau. Steigt das Gewicht schneller als 0,5 % pro Woche, kommt eher Fett dazu.'
      : up ? 'Stärker bei gleichem Gewicht – du baust Muskeln auf und Fett ab.' : down && wdown ? 'Die Kraft sinkt mit dem Gewicht – mehr Protein und ein kleineres Defizit schützen deine Muskeln.'
      : down ? 'Die Kraft sinkt – vielleicht zu wenig Erholung oder Schlaf.' : wdown ? 'Kraft hält trotz Defizit – deine Muskeln bleiben erhalten.' : 'Kraft stabil.';
    msg = `<div class="gx-ins ${up || (!down && wdown) ? 'is-good' : down ? 'is-warn' : ''}"><div class="gx-ins-n"><span><b>${signed(s, 0)} %</b>${t('Kraft')}</span>${dw != null ? `<span><b>${signed(dw, 1)} kg</b>${t('Gewicht')}</span>` : ''}<span><b>${ins.weeks}</b>${t('Wochen')}</span></div><p>${t(k)}</p></div>`;
  }
  let body = '';
  if (est) {
    const fit = est.ffmiM == null ? null : est.ffmiM - est.ffmiS, lvl = t(GX_LEVELS[Math.min(4, Math.round(est.lv))]);
    const note = est.ffmiM == null ? t('Aus deiner Kraft geschätzt – miss dein Körperfett, dann wird die Schätzung genauer.')
      : est.incl ? t('Die KI-Messung hat deine Kraft schon eingerechnet.')
      : Math.abs(fit) <= 1.5 ? t('Messung und Kraft passen gut zusammen.')
      : fit > 0 ? t('Laut Messung mehr Muskeln, als deine Kraft vermuten lässt – vielleicht wurde dein Körperfett etwas zu niedrig geschätzt.')
      : t('Laut Messung weniger Muskeln, als deine Kraft vermuten lässt – vielleicht wurde dein Körperfett etwas zu hoch geschätzt.');
    body = `<div class="gx-body-n"><div><span>${t('Magermasse')}</span><b>${de(est.lean, 1)}<small>kg</small></b></div><div><span>FFMI</span><b>${de(est.ffmi, 1)}</b></div>${est.bf != null ? `<div><span>${t('Körperfett')}</span><b>≈ ${de(est.bf, 0)}<small>%</small></b></div>` : ''}</div>
      <div class="gx-level"><div class="gx-level-h"><span>${t('Trainingsstand')}</span><b>${lvl}</b></div><div class="gx-lvbar">${GX_LEVELS.map((_, k) => `<i class="${est.lv >= k + 0.5 ? 'on' : ''}"></i>`).join('')}<em style="left:${Math.min(100, est.lv / 4 * 100)}%"></em></div></div>
      <p class="hint flush">${est.leanM != null && !est.incl ? t('{m} vom {d}: {a} kg · aus deiner Kraft: ≈ {b} kg.', { m: bfMethodName(est.lb), d: fmtShort(est.lb.d), a: de(est.leanM, 1), b: de(est.leanS, 0) }) + ' ' : ''}${note}</p>
      ${gxMuscleHow(est)}
      ${est.leanM == null ? `<button class="btn block secondary" id="gxBf">${I('camera')}${t('Körperfett per KI messen')}</button>` : ''}`;
  }
  return `<section class="card psec">${secHead('person', t('Kraft & Muskeln'), 'var(--f)')}${msg}${body}</section>`;
}
function gxHistorySec(ss) {
  const last = ss.slice().reverse().slice(0, 5);
  return `<section class="card psec">${secHead('clock', t('Letzte Trainings'), 'var(--acc)')}<div class="list gx-tpls">${last.map(gxSessRow).join('')}</div>
    ${ss.length > 5 ? `<button class="psec-more" id="gxAllS"><span class="grow">${t('Alle Trainings')}</span><span class="sub">${de(ss.length)}</span>${I('chevR', 'chev')}</button>` : ''}</section>`;
}
const gxSessRow = s => { const st = gxSessionStats(s); return `<button class="row-item" data-ses="${s.id}"><span class="gx-date"><b>${new Date(s.d + 'T12:00:00').getDate()}</b><span>${new Date(s.d + 'T12:00:00').toLocaleDateString(LOC(), { month: 'short' })}</span></span><span class="grow"><span class="nm">${esc(s.name)}</span><span class="sub">${minTxt(st.min)} · ${t('{n} Sätze', { n: st.sets })} · ${tonTxt(st.vol)}</span></span>${I('chevR', 'chev')}</button>`; };
function gxAllSessions() {
  const ss = gxSessions().reverse();
  openSheet(`${sheetHead(t('Alle Trainings'), t('{n} Trainings', { n: de(ss.length) }))}<div class="card list">${ss.map(gxSessRow).join('')}</div>`, sh => {
    $$('[data-ses]', sh).forEach(b => b.onclick = () => gxSessionSheet(S.gym.sessions.find(s => s.id === b.dataset.ses)));
  });
}

// For the AI body-fat estimate: how and how hard this person trains (in English, for the prompt) and a short line
// for the screen that shows what is sent.
// What the logged strength says about muscle: drug-free lifters at this level typically have this FFMI (from 40 on a
// little less), so this much lean mass at the person's height – and at a given weight, the body fat that goes with
// it. ± 1.5 FFMI, as leverage, technique and training history shift it.
function gxStrengthLean(d = today(), wt = currentWeight()) {
  const pr = S.profile, prof = gxProfile(d); if (!pr?.height || !prof || prof.lv == null) return null;
  const m = pr.height / 100, sex = pr.sex === 'f' ? 'f' : 'm', age = +pr.age || 30;
  const ffmi = gxFfmiFor(prof.lv, sex) - (age > 40 ? (age - 40) * 0.04 : 0), lean = (ffmi - 6.1 * (1.8 - m)) * m * m, sd = 1.5 * m * m;
  return { lv: prof.lv, ffmi, lean, sd, bf: wt > 0 ? Math.max(3, (1 - lean / wt) * 100) : null, bfSd: wt > 0 ? sd / wt * 100 : null };
}
// For the AI body-fat estimate: how often and how strong, and what that strength means for lean mass and body fat at
// the weight of the photos – one combined estimate comes back, the app does not correct it afterwards.
function gxAiInfo(d = today(), wt) {
  const pf = gxProfile(d); if (!pf) return null;
  const nm = { bench: 'bench press', squat: 'back squat', deadlift: 'deadlift', ohp: 'overhead press', row_bar: 'barbell row', pullup: 'pull-up (body + added weight)', chinup: 'chin-up (body + added weight)', bench_db: 'dumbbell bench press (per dumbbell)', smith_bench: 'Smith machine bench press' };
  const lifts = pf.lifts.sort((a, b) => b.n - a.n).slice(0, 4);
  const en = `strength training about ${Math.round(pf.perWeek * 10) / 10}× per week for ${pf.weeks} weeks` + (lifts.length ? `; estimated 1-rep max: ${lifts.map(l => `${nm[l.id] || l.id} ${Math.round(l.e1)} kg (${(l.e1 / pf.bw).toFixed(2)}× body weight)`).join(', ')}` : '')
    + (pf.lv != null ? `; overall strength level ${['beginner', 'novice', 'intermediate', 'advanced', 'elite'][Math.min(4, Math.round(pf.lv))]}` : '');
  const sl = wt > 0 ? gxStrengthLean(d, wt) : null;
  const exp = sl?.bf != null ? `. Strength-based expectation: drug-free lifters this strong typically have an FFMI near ${sl.ffmi.toFixed(1)}, about ${Math.round(sl.lean)} kg lean mass at this height – at ${Math.round(wt * 10) / 10} kg that would mean about ${Math.round(sl.bf)} % body fat (DXA), give or take ${Math.round(sl.bfSd)} points (leverage, technique and training history shift it)` : '';
  const short = t('Krafttraining {n}×/Woche', { n: de(pf.perWeek, pf.perWeek < 1.95 ? 1 : 0) }) + (lifts[0] ? ` · ${gxName(lifts[0].id)} ${de(Math.round(lifts[0].e1))} kg 1RM` : '');
  return { en: en + exp, short, sl };
}
