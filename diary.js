'use strict';
/* FitScan – diary: day summary, meals, water, weight, fasting, quick add, weekly check-in. */
const dayLabel = d => d === today() ? t('Heute') : d === addDays(today(), -1) ? t('Gestern') : d === addDays(today(), 1) ? t('Morgen') : fmtDate(d);
const MACROS = [['p', 'Protein'], ['c', 'Kohlenhydrate'], ['f', 'Fett']];
// My share of a meal: cooked for several, the whole pot is logged and you eat a part. On each entry share (0–1) and
// whole (grams of the whole amount); g stays what you ate, so every total, goal and chart simply counts your part.
const isShared = e => e.share > 0 && e.share < 1;
// the meal's share: 1 when nothing is shared, null when its entries differ (a food added later counts in full)
const mealShare = es => { const s = es.map(e => isShared(e) ? e.share : 1); return s.every(x => Math.abs(x - s[0]) < 1e-6) ? s[0] ?? 1 : null; };
function setShare(es, p) {
  for (const e of es) { const w = e.whole ?? e.g; if (p >= 0.995) { e.g = w; delete e.share; delete e.whole; } else Object.assign(e, { whole: w, share: p, g: w * p }); }
}
const pctS = p => `${Math.round(p * 100)} %`;
const entryLabel = e => {
  const l = e.quick ? t('Schnelleintrag') : tFood(e.label || r0(e.whole ?? e.g) + ' g');
  return isShared(e) ? (e.quick ? `${l} · ${pctS(e.share)}` : t('{p} von {x}', { p: pctS(e.share), x: l })) : l;
};

const MEAL_IC = { breakfast: 'sunrise', lunch: 'sun', dinner: 'moon', snacks: 'apple' };
function renderDiary(v) {
  const d = ui.date, tt = dayTotals(d), g = dayGoals(d), goal = dayGoal(d), burned = burnedOn(d), added = addedOn(d), rest = goal - tt.kcal, es = S.entries[d] || [], st = streak(), ks = kcalState(tt.kcal, goal, d);
  $('#pageTitle').textContent = [today(), addDays(today(), -1), addDays(today(), 1)].includes(d) ? dayLabel(d) : t('Tagebuch');
  $('#pageSub').textContent = fmtLong(d);
  if (d !== today()) topAction(t('Heute'), () => { ui.date = today(); render(true); });

  // Week strip: every day carries a small ring – how full that day was.
  const mon = addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  let bk = null;
  let html = `<nav class="week"><button class="wk-nav" id="wkPrev" aria-label="${t('Vorherige Woche')}">${I('chevL')}</button>
    ${week.map(x => { const k = isLogged(x) ? dayTotals(x).kcal : 0;
      return `<button class="wd${x === d ? ' on' : ''}${x === today() ? ' today' : ''}${x > today() ? ' future' : ''}" data-day="${x}"><span class="wd-l">${new Date(x + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'short' }).replace('.', '').slice(0, 2)}</span><span class="wd-n">${ksRing(k, dayGoal(x), 36, 3, x)}${+x.slice(8)}</span></button>`; }).join('')}
    <button class="wk-nav" id="wkNext" aria-label="${t('Nächste Woche')}">${I('chevR')}</button></nav>`;

  // Hero: kcal left on the blue gradient, green once the goal is reached, warm only when clearly off it (kcalState)
  html += `<section class="hero${ks === 'left' ? '' : ks === 'ok' ? ' ok' : ' over'}" id="sum" role="button" tabindex="0" aria-label="${t('Tagesdetails')}">
    <div class="hero-top"><div class="ring">${ring(tt.kcal, goal, 148, 13, '#fff', { track: 'rgba(255,255,255,.22)', over: '#fff' })}<div class="center"><span class="big" data-count="${Math.round(Math.abs(rest))}">${de(Math.abs(rest))}</span><span class="sub">${ks === 'low' ? t('kcal zu wenig') : rest < 0 ? t('kcal drüber') : t('kcal übrig')}</span>${ks === 'ok' ? `<span class="hero-ok">${I('check')}${t('Ziel erreicht')}</span>` : ''}</div></div>
    <div class="hero-side"><div class="hs"><span>${t('Gegessen')}</span><b><span data-count="${Math.round(tt.kcal)}">${de(tt.kcal)}</span><small>kcal</small></b></div>
      <div class="hs"><span>${t('Ziel')}</span><b>${de(goal)}<small>kcal</small></b></div>
      ${burned ? `<div class="hs"><span>${t('Training')}</span><b>${added ? '+' + de(added) : de(burned)}<small>kcal</small></b></div>` : ''}
      ${st ? `<div class="hs"><span>${t('Serie')}</span><b>${t(st === 1 ? '{n} Tag' : '{n} Tage', { n: st })}</b></div>` : ''}</div></div>
    <div class="hero-mac">${MACROS.map(([k, l]) => `<div${tt[k] > g[k] * 1.05 ? ' class="over"' : ''}><span class="l">${t(l)}</span><div class="bar"><i style="width:${Math.min(100, g[k] ? tt[k] / g[k] * 100 : 0)}%"></i></div><span class="v"><b>${r0(tt[k])}</b> / ${g[k]} g</span></div>`).join('')}</div></section>`;

  // One nudge at a time, most important first
  const bkHtml = b => `<div class="card banner"><button class="banner-main" id="bkBanner"><span class="banner-ic">${I('cloud')}</span><span class="grow"><b>${b.title}</b><span class="sub">${b.sub}</span></span></button><button class="icon-plain" id="bkBannerX" aria-label="${t('Später')}">${I('x')}</button></div>`;
  if (d === today() && (bk = backupBanner())?.urgent) html += bkHtml(bk);
  else if (!S.profile) html += `<button class="card banner" id="setupBanner"><span class="grow"><b>${t('Ziele festlegen')}</b><span class="sub">${t('Persönliche Kalorien- und Makroziele in einer Minute')}</span></span>${I('chevR', 'chev')}</button>`;
  else if (d === today() && importPending()) html += `<div class="card banner"><button class="banner-main" id="imBanner"><span class="grow"><b>${t('MyFitnessPal-Import fortsetzen')}</b><span class="sub">${importResumeText(importPending())}</span></span></button><button class="icon-plain" id="imBannerX" aria-label="${t('Schließen')}">${I('x')}</button></div>`;
  else if (d === today() && checkinDue()) html += `<button class="card banner" id="ciBanner"><span class="grow"><b>${t('Kalorienziel prüfen')}</b><span class="sub">${t(S.goals.manual ? 'Was bewirkt dein Kalorienziel?' : 'Passt dein Ziel noch zu deinem Verbrauch?')}</span></span>${I('chevR', 'chev')}</button>`;
  else if (d === today() && (bk = backupBanner())) html += bkHtml(bk);

  if (!es.length && isLogged(addDays(d, -1))) html += `<button class="btn secondary block" id="copyDay">${I('undo')}${t('Ganzen Tag von gestern kopieren')}</button>`;

  // A meal is one row: what was eaten as a short line and the total. Tapping it opens the meal with every food.
  html += mealsHtml(d, es, goal);

  // Training and weight in the same plain rows
  const showWo = S.workouts[d] || Object.keys(S.workouts).length, wos = S.workouts[d] || [];
  const w = S.weights[d], lastW = Object.keys(S.weights).filter(x => x < d).sort().pop();
  const ws = weightSeries(), spark = sparkline(ws.filter(x => x.d <= d).slice(-21).map(x => x.t), { w: 72, h: 28, pad: 3, fill: false });
  html += `<section class="card list days">${showWo ? dayRow('id="woRow"', t('Training'), wos.length ? wos.map(x => `${t(woType(x.type)[1])} ${de(x.min)} min`).join(', ') : t('Noch leer'), wos.length ? burnedOn(d) : null, `id="woAdd" aria-label="${t('Training hinzufügen')}"`) : ''}
    <div class="day-row" id="dWeight" role="button" tabindex="0"><div class="grow"><h3>${t('Gewicht')}</h3><span class="sub">${w ? t('Trend {t} kg', { t: de(trendAt(ws, d), 1) }) : lastW ? t('Zuletzt {w} kg', { w: de(S.weights[lastW], 1) }) : t('Morgens nüchtern wiegen')}</span></div>
      ${spark ? spark.replace('class="spark"', 'class="spark" style="width:72px;height:28px"') : ''}<span class="day-k">${w ? `<b>${de(w, 1)}</b> kg` : ''}</span><span class="add-btn" aria-hidden="true">${I('plus')}</span></div>
    ${S.profile ? bfRow(d) : ''}</section>`;
  if (S.settings.showWater) html += waterCard(d);
  if (S.settings.showFasting || S.fast) html += `<section class="card" id="fastCard">${fastHtml()}</section>`;
  v.innerHTML = html;

  $('#wkPrev').onclick = () => { ui.date = addDays(d, -7); render(); };
  $('#wkNext').onclick = () => { ui.date = addDays(d, 7); render(); };
  $$('[data-day]', v).forEach(b => b.onclick = () => { ui.date = b.dataset.day; render(true); });
  if ($('#setupBanner')) $('#setupBanner').onclick = () => onboarding(1);
  if ($('#ciBanner')) $('#ciBanner').onclick = checkinSheet;
  if ($('#imBanner')) { $('#imBanner').onclick = resumeImport; $('#imBannerX').onclick = () => { setPending(null); rerender(); }; }
  if ($('#bkBanner')) { $('#bkBanner').onclick = bk.act; $('#bkBannerX').onclick = () => { S.settings.backupNag = today(); save(); rerender(); }; }
  $('#sum').onclick = () => dayDetailSheet(d);
  $('#sum').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dayDetailSheet(d); } };
  if ($('#copyDay')) $('#copyDay').onclick = () => copyEntries(S.entries[addDays(d, -1)], d);
  $$('[data-add]', v).forEach(b => b.onclick = () => go('library', { targetMeal: b.dataset.add, query: '', libFrom: null }));
  // Tapping a meal row (not its +) opens the meal on its own: every food, dish ingredients and all nutrients.
  const tap = (el, fn) => { el.onclick = e => { if (!e.target.closest('button')) fn(); }; el.onkeydown = e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } }; };
  $$('[data-meal]', v).forEach(r => tap(r, () => mealSheet(d, r.dataset.meal)));
  tap($('#dWeight'), () => weightSheet(d));
  if ($('#dBf')) { tap($('#dBf'), () => bodyFatSheet(d > today() ? today() : d)); $('#bfScan').onclick = () => bfCamera(d); }
  if ($('#woRow')) { tap($('#woRow'), () => wos.length ? workoutsSheet(d) : workoutSheet(d)); $('#woAdd').onclick = () => workoutSheet(d); }
  if (S.settings.showWater) bindWater(d);
  if ($('#fastCard')) bindFast();
}
// One line of the day: title, a short line below, the total on the right and a small +.
const dayRow = (attrs, title, sub, kcal, addAttrs, lead = '', right = null) => `<div class="day-row" ${attrs} role="button" tabindex="0">${lead}<div class="grow"><h3>${title}</h3><span class="sub">${esc(sub)}</span></div>
  ${right ?? (kcal != null ? `<span class="day-k"><b>${de(kcal)}</b> kcal</span>` : '')}<button class="add-btn" ${addAttrs}>${I('plus')}</button></div>`;
// Share of the day's calories a meal usually takes (for the ring around its icon).
const MEAL_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snacks: 0.1 };
// Each meal: its icon inside a ring that fills towards the meal's share of the day, eaten / target on the right.
function mealsHtml(d, es, goal) {
  return `<section class="card list days meals">${MEALS.map(([id, name]) => {
    const me = es.filter(e => e.meal === id), kc = me.reduce((a, e) => a + nutr(e.food, e.g).kcal, 0);
    const sh = me.length ? mealShare(me) : 1;
    const sub = me.length ? (sh !== 1 ? `${sh == null ? t('Anteile') : pctS(sh)} · ` : '') + [...new Set(me.map(e => e.food.name))].join(', ') : t('Noch leer'), target = Math.round(goal * MEAL_SHARE[id] / 10) * 10;
    return dayRow(`data-meal="${id}"`, t(name), sub, null, `data-add="${id}" aria-label="${t('{m} hinzufügen', { m: t(name) })}"`,
      `<span class="m-ring">${ksRing(kc, target, 44, 3)}<i>${I(MEAL_IC[id])}</i></span>`,
      `<span class="day-k"><b>${de(kc)}</b> / ${de(target)}</span>`);
  }).join('')}</section>`;
}
// Body fat of the day (camera scan or any other method), the last value before it otherwise. + starts the camera scan.
function bfRow(d) {
  const m = S.measures[d], hist = bfHistory().filter(x => x.d <= d), prev = hist.filter(x => x.d < d).at(-1);
  const spark = sparkline(hist.slice(-12).map(x => x.v), { w: 72, h: 28, pad: 3, fill: false, color: '#7c3aed' });
  const sub = m?.bf != null ? (m.bfci ? t('Bereich {a}–{b} %', { a: de(m.bfci[0]), b: de(m.bfci[1]) }) : t('Gemessen'))
    : prev ? t('Zuletzt {v} % ({d})', { v: de(prev.v, 1), d: fmtShort(prev.d) }) : t('Per KI schätzen');
  return `<div class="day-row" id="dBf" role="button" tabindex="0"><div class="grow"><h3>${t('Körperfett')}</h3><span class="sub">${sub}</span></div>
    ${spark ? spark.replace('class="spark"', 'class="spark" style="width:72px;height:28px"') : ''}<span class="day-k">${m?.bf != null ? `<b>${de(m.bf, 1)}</b> %` : ''}</span>
    <button class="add-btn" id="bfScan" aria-label="${t('Körperfett scannen')}">${I('camera')}</button></div>`;
}
function entryRow(e) {
  const n = nutr(e.food, e.g);
  return `<div class="row-item entry" data-eid="${e.id}">${foodIcon(e.food)}<div class="grow"><div class="nm">${esc(e.food.name)}</div><div class="sub">${esc(entryLabel(e))} · P ${r0(n.p)} · ${t('K')} ${r0(n.c)} · F ${r0(n.f)}</div></div><div class="kcal">${de(n.kcal)}</div></div>`;
}
function copyEntries(src, to) {
  if (!src?.length) return;
  const copies = src.map(e => ({ ...e, id: uid() })); (S.entries[to] ||= []).push(...copies); save(); rerender();
  undoable(t('{n} Einträge kopiert', { n: copies.length }), () => { const ids = new Set(copies.map(c => c.id)); S.entries[to] = S.entries[to].filter(x => !ids.has(x.id)); save(); rerender(); });
}
// back: reopen the view the entry was opened from (the meal view) instead of closing the sheet.
function deleteEntry(date, e, back = null) {
  const arr = S.entries[date] || [], i = arr.indexOf(e); if (i < 0) return;
  arr.splice(i, 1); const it = trashPut(`${e.food?.name || t('Eintrag')} · ${e.label || de(e.g) + ' g'}`, { e: { [date]: [e] }, i }, 'utensils');
  save(); rerender(); back ? back() : closeSheet();
  undoable(t('Eintrag gelöscht'), () => { trashRestore(it); save(); rerender(); if (back && $('#mealView')) back(); });
}

// ---------- Water ----------
function waterCard(d) {
  const ml = S.water[d] || 0, goal = S.settings.waterGoal, gl = S.settings.glass, n = Math.min(30, Math.max(1, Math.ceil(goal / gl))), filled = Math.round(ml / gl);
  return `<section class="card water"><header class="card-h"><h3>${t('Wasser')}</h3><span class="card-v"><b>${de(ml / 1000, 2)}</b> / ${de(goal / 1000, 1)} L</span></header>
    <div class="water-row"><button class="round-btn" id="wMinus" aria-label="− ${gl} ml">${I('minus')}</button>
    <div class="segs">${Array.from({ length: n }, (_, i) => `<button class="${i < filled ? 'on' : ''}" data-gi="${i}" aria-label="${t('Glas')} ${i + 1}"></button>`).join('')}</div>
    <button class="round-btn fill" id="wPlus" aria-label="+ ${gl} ml">${I('plus')}</button></div></section>`;
}
function bindWater(d) {
  const ml = S.water[d] || 0, goal = S.settings.waterGoal, gl = S.settings.glass, filled = Math.round(ml / gl);
  const set = x => { S.water[d] = Math.max(0, x); save(); rerender(); if (S.water[d] >= goal && ml < goal) toast(t('Wasserziel erreicht!')); };
  $('#wPlus').onclick = () => set(ml + gl); $('#wMinus').onclick = () => set(ml - gl);
  $$('[data-gi]').forEach(b => b.onclick = () => { const i = +b.dataset.gi; set(i === filled - 1 ? i * gl : (i + 1) * gl); });
}

// ---------- Fasting ----------
function fastHtml() {
  const f = S.fast, tgt = S.settings.fastTarget, el = f ? (Date.now() - f.start) / 36e5 : 0, left = Math.max(0, Math.ceil((tgt - el) * 60));
  const head = `<header class="card-h"><h3>${t('Intervallfasten')}</h3><select class="mini-select" id="fTgt" aria-label="${t('Fastenziel')}">${[12, 14, 16, 18, 20, 24].map(h => `<option value="${h}" ${h === tgt ? 'selected' : ''}>${h}:${24 - h}</option>`).join('')}</select></header>`;
  if (!f) return `${head}<div class="fast-row"><span class="grow sub">${S.fastLog.length ? t('Letztes Fasten: {h} h', { h: de(S.fastLog.at(-1).h, 1) }) : t('Starte nach deiner letzten Mahlzeit.')}</span><button class="btn sm" id="fStart">${t('Starten')}</button></div>`;
  return `${head}<div class="fast-row"><div class="ring">${ring(el, tgt, 52, 6)}</div><div class="grow"><div class="fast-time">${Math.floor(el)}:${String(Math.floor(el % 1 * 60)).padStart(2, '0')} h</div>
    <div class="sub">${el >= tgt ? t('Ziel erreicht') : t('Noch {h} h {m} min', { h: Math.floor(left / 60), m: left % 60 })} · ${t('seit {t}', { t: new Date(f.start).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }) })}</div></div>
    <button class="btn sm secondary" id="fStop">${t('Beenden')}</button></div>`;
}
function bindFast() {
  $('#fTgt').onchange = e => { S.settings.fastTarget = +e.target.value; save(); refreshFast(); };
  if ($('#fStart')) $('#fStart').onclick = () => { S.fast = { start: Date.now() }; save(); refreshFast(); toast(t('Fasten gestartet')); };
  if ($('#fStop')) $('#fStop').onclick = () => { const f = S.fast; S.fastLog.push({ start: f.start, end: Date.now(), h: (Date.now() - f.start) / 36e5 }); S.fast = null; save(); refreshFast(); toast(t('Fasten beendet · {h} h', { h: de(S.fastLog.at(-1).h, 1) })); };
}
function refreshFast() { const c = $('#fastCard'); if (!c) return; c.innerHTML = fastHtml(); bindFast(); }
setInterval(() => { if (ui.tab === 'diary' && S.fast) refreshFast(); }, 30000);

// ---------- Quick add ----------
function quickAddSheet(meal, entry = null, back = null) {
  meal = entry?.meal || meal || ui.targetMeal || mealDefault();
  const n = entry?.food.n || {}, date = ui.date;
  openSheet(`${sheetHead(t(entry ? 'Schnelleintrag bearbeiten' : 'Schnelleintrag'), t('Nur Kalorien oder Makros – z. B. im Restaurant.'), backBtn(back))}
    <div class="form">${field('qaN', t('Bezeichnung'), entry?.food.name || '', { ph: t('Schnelleintrag'), mode: 'text' })}
    <div class="grid2">${field('qaK', t('Kalorien'), inputNum(n.kcal), { unit: 'kcal' })}${field('qaP', t('Protein'), inputNum(n.p), { unit: 'g' })}${field('qaC', t('Kohlenhydrate'), inputNum(n.c), { unit: 'g' })}${field('qaF', t('Fett'), inputNum(n.f), { unit: 'g' })}</div>
    <p class="hint" id="qaHint"></p>${mealSeg(meal, 'qaM')}
    <button class="btn block" id="qaSave">${t(entry ? 'Speichern' : 'Hinzufügen')}</button>${entry ? `<button class="btn plain danger-text block" id="qaDel">${t('Eintrag löschen')}</button>` : ''}</div>`, sh => {
    const v = id => num($('#' + id).value, 0, id === 'qaK' ? 20000 : 2000);
    const hint = () => { const k = v('qaP') * 4 + v('qaC') * 4 + v('qaF') * 9; $('#qaHint').textContent = k && !v('qaK') ? t('≈ {k} kcal aus Makros', { k: de(k) }) : ''; };
    $$('#qaK,#qaP,#qaC,#qaF', sh).forEach(i => i.oninput = hint);
    bindSeg(sh, 'qaM', m => meal = m);
    bindBack(sh, back);
    if (!entry) setTimeout(() => $('#qaK')?.focus(), 250);
    $('#qaSave').onclick = () => {
      const p = v('qaP'), c = v('qaC'), f = v('qaF'), kcal = v('qaK') || Math.round(p * 4 + c * 4 + f * 9);
      if (!kcal) return toast(t('Bitte Kalorien oder Makros eingeben'));
      const food = { id: entry?.food.id || 'quick:' + uid(), name: $('#qaN').value.trim() || t('Schnelleintrag'), cat: '', src: 'quick', n: { kcal, p, c, f, fib: 0, sug: 0, salt: 0 } };
      if (entry) { Object.assign(entry, { food, meal }); save(); rerender(); back ? back() : closeSheet(); return toast(t('Gespeichert')); }
      const e = addEntry(food, 100, 'Schnelleintrag', meal, date, { quick: true });
      ui.targetMeal = null;
      if (back) { save(); rerender(); back(); } else { closeSheet(); go('diary'); }
      undoable(t('{k} kcal hinzugefügt', { k: de(kcal) }), () => { deleteSilently(date, e); if (back && $('#mealView')) back(); });
    };
    if (entry) $('#qaDel').onclick = () => deleteEntry(date, entry, back);
  });
}
function deleteSilently(date, e) { S.entries[date] = (S.entries[date] || []).filter(x => x !== e); save(); rerender(); }

// ---------- Workouts ----------
// Burned kcal are estimated from MET values (Compendium of Physical Activities), minus the resting 1 MET that the daily
// expenditure already contains: (MET × intensity − 1) × kg × hours. They only raise the day's goal when the user turns
// that on – by default the goal already holds sport through the activity level and the measured expenditure.
const WORKOUTS = [['strength', 'Krafttraining', '🏋️', 5], ['run', 'Laufen', '🏃', 9], ['bike', 'Radfahren', '🚴', 7], ['walk', 'Gehen', '🚶', 3.5],
  ['swim', 'Schwimmen', '🏊', 7], ['hiit', 'HIIT', '🔥', 8], ['yoga', 'Yoga', '🧘', 2.8], ['other', 'Sonstiges', '⚡', 5]];
const WO_INT = [['low', 'Leicht', 0.75], ['mid', 'Mittel', 1], ['high', 'Intensiv', 1.3]];
const woType = k => WORKOUTS.find(x => x[0] === k) || WORKOUTS.at(-1);
const woTrashLabel = w => `${t(woType(w.type)[1])} · ${de(w.min)} min`;
const burnedOn = d => (S.workouts[d] || []).reduce((a, w) => a + (+w.kcal || 0), 0);
// whether a workout's calories go on top of the day's goal: its own choice (asked after a gym workout), else the setting
const woAdds = w => w.add ?? S.settings.addExercise !== false;
const addedOn = d => (S.workouts[d] || []).reduce((a, w) => a + (woAdds(w) ? +w.kcal || 0 : 0), 0);
const dayGoal = d => S.goals.kcal + addedOn(d);
// The day's goals with the training on top: the extra calories go 70 % to carbs (fuel) and 30 % to fat, protein stays.
const dayGoals = d => { const g = S.goals, x = addedOn(d); return x ? { ...g, kcal: g.kcal + x, c: Math.round((+g.c || 0) + x * 0.7 / 4), f: Math.round((+g.f || 0) + x * 0.3 / 9) } : g; };
// Where calories stand against a goal, by what the person wants. Building up: the goal and a bit beyond is right,
// only clearly beyond turns warm. Losing: the goal is a ceiling, a little over is still fine, a past day well under
// it is a good deficit, and only one far under it warns (too little to keep the muscles). Without d (a meal) no
// past-day rule. left: still to eat · ok: reached · high: clearly over · low: clearly too little.
const KS_BAND = { gain: [0.97, 1.12], maintain: [0.95, 1.07], lose: [0.9, 1.05] };
const KS_COL = { left: 'var(--acc)', ok: 'var(--good)', high: 'var(--c)', low: 'var(--c)' };
function kcalState(kcal, goal, d) {
  if (!goal || !kcal) return 'left';
  const aim = KS_BAND[S.profile?.goal] ? S.profile.goal : 'maintain', [lo, hi] = KS_BAND[aim], r = kcal / goal, past = d && d < today();
  if (r > hi) return 'high';
  if (r >= lo) return 'ok';
  if (aim === 'lose' && past) return r < 0.75 ? 'low' : 'ok';
  return 'left';
}
const ksRing = (kcal, goal, size, stroke, d) => { const c = KS_COL[kcalState(kcal, goal, d)]; return ring(kcal, goal, size, stroke, c, { over: c }); };
const woKcal = (type, int, min) => Math.max(0, Math.round((woType(type)[3] * (WO_INT.find(x => x[0] === int)?.[2] || 1) - 1) * (currentWeight() || 75) * min / 60));
function workoutsSheet(d) {
  const ws = S.workouts[d] || [];
  openSheet(`${sheetHead(t('Training'), fmtLong(d))}${workoutCard(d)}<button class="btn block" id="woNew">${I('plus')}${t('Training hinzufügen')}</button>`, sh => {
    $$('[data-wid]', sh).forEach(el => el.onclick = () => { const w = ws.find(x => x.id === el.dataset.wid), gs = w?.gym && S.gym.sessions.find(s => s.id === w.gym); if (gs) gxSessionSheet(gs); else if (w) workoutSheet(d, w); });
    $$('[data-wid]', sh).forEach(el => { const w = ws.find(x => x.id === el.dataset.wid); if (w) swipeRow(el, () => {
      const arr = S.workouts[d] || [], i = arr.indexOf(w); if (i < 0) return;
      arr.splice(i, 1); if (!arr.length) delete S.workouts[d]; const it = trashPut(woTrashLabel(w), { wo: { [d]: [w] }, i }, 'dumbbell'); save(); rerender(); workoutsSheet(d);
      undoable(t('Eintrag gelöscht'), () => { trashRestore(it); save(); rerender(); if (sheetOpen()) workoutsSheet(d); });
    }); });
    $('#woNew', sh).onclick = () => workoutSheet(d);
  });
}
function workoutCard(d) {
  const ws = S.workouts[d] || [], burned = burnedOn(d), added = addedOn(d);
  return `<p class="hint flush wo-note">${de(burned)} kcal · ${added >= burned ? t('zum Tagesziel addiert') : !added ? t('nicht zum Tagesziel addiert') : t('davon {k} kcal zum Tagesziel addiert', { k: de(added) })}</p>
    <div class="card list">${ws.map(w => { const ty = woType(w.type); return `<div class="row-item entry" data-wid="${w.id}"><span class="thumb emo">${ty[2]}</span><div class="grow"><div class="nm">${t(ty[1])}</div><div class="sub">${de(w.min)} min · ${t(WO_INT.find(x => x[0] === w.int)?.[1] || 'Mittel')}</div></div><div class="kcal">${de(w.kcal)}</div></div>`; }).join('')}</div>`;
}
function workoutSheet(d = today(), w = null) {
  if (d > today()) d = today();
  const last = Object.keys(S.workouts).sort().map(k => S.workouts[k]).flat().at(-1);
  let type = w?.type || last?.type || 'strength', int = w?.int || last?.int || 'mid', edited = !!w && !w.auto;
  openSheet(`${sheetHead(t(w ? 'Training bearbeiten' : 'Training'), fmtLong(d))}
    <div class="form"><div class="wo-types" id="woType">${WORKOUTS.map(([k, l, e]) => `<button type="button" data-v="${k}" class="${k === type ? 'on' : ''}"><span class="wo-e">${e}</span>${t(l)}</button>`).join('')}</div>
    ${seg('woInt', WO_INT.map(([k, l]) => [k, t(l)]), int)}
    <div class="grid2">${field('woMin', t('Dauer'), w?.min ?? last?.min ?? 45, { unit: 'min' })}${field('woKcal', t('Verbrannt'), w ? w.kcal : '', { unit: 'kcal' })}</div>
    <p class="hint" id="woHint"></p>
    <div class="card list">${switchRow('woAdd', t('Zum Tagesziel addieren'), S.settings.addExercise, t('Aus: Sport steckt schon in deinem Aktivitätslevel und im gemessenen Verbrauch.'))}</div>
    <button class="btn block" id="woSave">${t('Speichern')}</button>${w ? `<button class="btn plain danger-text block" id="woDel">${t('Eintrag löschen')}</button>` : ''}</div>`, sh => {
    const mi = $('#woMin'), ki = $('#woKcal');
    const upd = () => { if (!edited) ki.value = inputNum(woKcal(type, int, num(mi.value, 0, 1440)));
      $('#woHint').textContent = edited ? t('Von dir eingetragen.') : t('Geschätzt aus Art, Intensität, Dauer und deinem Gewicht ({kg} kg). Ein Wert von Uhr oder Tracker ist genauer – einfach überschreiben.', { kg: de(currentWeight() || 75, 1) }); };
    $$('#woType button', sh).forEach(b => b.onclick = () => { type = b.dataset.v; $$('#woType button', sh).forEach(x => x.classList.toggle('on', x === b)); upd(); });
    bindSeg(sh, 'woInt', v => { int = v; upd(); });
    mi.oninput = upd; mi.onfocus = () => mi.select();
    ki.oninput = () => { edited = ki.value.trim() !== ''; upd(); }; ki.onfocus = () => ki.select();
    upd();
    $('#woSave').onclick = () => {
      const min = num(mi.value, 0, 1440); if (!(min > 0)) return toast(t('Bitte Dauer eingeben'));
      const kcal = edited ? Math.round(num(ki.value, 0, 1e4)) : woKcal(type, int, min);
      S.settings.addExercise = $('#woAdd').checked;
      const o = { id: w?.id || uid(), type, int, min, kcal, auto: !edited };
      if (w) Object.assign(w, o); else (S.workouts[d] ||= []).push(o);
      save(); closeSheet(); rerender(); toast(t('Training gespeichert · {k} kcal', { k: de(kcal) }));
    };
    if (w) $('#woDel').onclick = () => {
      const arr = S.workouts[d] || [], i = arr.indexOf(w); if (i < 0) return;
      arr.splice(i, 1); if (!arr.length) delete S.workouts[d]; const it = trashPut(woTrashLabel(w), { wo: { [d]: [w] }, i }, 'dumbbell'); save(); closeSheet(); rerender();
      undoable(t('Eintrag gelöscht'), () => { trashRestore(it); save(); rerender(); });
    };
  });
}

// ---------- Weight ----------
function weightSheet(d = today()) {
  if (d > today()) d = today();
  const cur = S.weights[d], prev = Object.keys(S.weights).filter(x => x <= d).sort().pop(), start = cur ?? S.weights[prev] ?? S.profile?.weight ?? 75;
  openSheet(`${sheetHead(t('Gewicht'), fmtLong(d))}
    <div class="stepper"><button class="round-btn" id="wM" aria-label="−0,1">${I('minus')}</button><label class="stepper-val"><input id="wVal" type="text" inputmode="decimal" autocomplete="off" value="${inputNum(start)}"><span>kg</span></label><button class="round-btn" id="wP" aria-label="+0,1">${I('plus')}</button></div>
    <label class="field"><span>${t('Datum')}</span><span class="field-in"><input id="wDate" type="date" value="${d}" max="${today()}"></span></label>
    <button class="btn block" id="wSave">${t('Speichern')}</button>${cur ? `<button class="btn plain danger-text block" id="wDel">${t('Eintrag löschen')}</button>` : ''}`, () => {
    const vi = $('#wVal'), step = x => vi.value = inputNum(Math.max(20, num(vi.value, 0, 400) + x));
    $('#wM').onclick = () => step(-0.1); $('#wP').onclick = () => step(0.1);
    vi.onkeydown = e => { if (e.key === 'Enter') $('#wSave').click(); };
    $('#wSave').onclick = () => {
      const w = num(vi.value, 0, 1e4), date = $('#wDate').value || d; if (!(w > 20 && w < 400)) return toast(t('Bitte gültiges Gewicht'));
      S.weights[date] = r1(w);
      if (S.profile && date >= Object.keys(S.weights).sort().at(-1)) S.profile.weight = r1(w);
      save(); closeSheet(); rerender(); toast(t('Gewicht gespeichert'));
    };
    if (cur) $('#wDel').onclick = () => { delete S.weights[d]; const it = trashPut(t('Gewicht · {v} kg', { v: de(cur, 1) }), { w: { [d]: cur } }, 'scale'); save(); closeSheet(); rerender(); undoable(t('Eintrag gelöscht'), () => { trashRestore(it); save(); rerender(); }); };
  });
}

// ---------- Weekly check: does the calorie target still fit? ----------
// Calculated targets: expenditure (from own data, else the formula) plus the surplus or deficit for the chosen tempo;
// a change under 50 kcal is not worth one, then it only says the target fits. Targets set by hand are never
// replaced: the check shows what they do – the weight change they mean against the real trend – with a way back to
// the tempo.
function checkinSheet() {
  const c = checkinData(); if (!c) return onboarding(1);
  const p = S.profile, man = !!c.old.manual, diff = c.kcal - c.old.kcal, small = Math.abs(diff) < 50;
  const tp = c.source === 'data' ? null : tdeeProgress(), nd = tp ? Math.max(0, 10 - tp.logged) : 0, nw = tp ? Math.max(0, 6 - tp.weighed) : 0;
  const miss = [nd ? t(nd === 1 ? '{n} Tag Essen' : '{n} Tage Essen', { n: nd }) : '', nw ? t(nw === 1 ? '{n} Wiegung' : '{n} Wiegungen', { n: nw }) : ''].filter(Boolean).join(` ${t('und')} `);
  const src = c.source === 'data' ? t('Verbrauch aus {n} geloggten Tagen und deinem Gewichtsverlauf.', { n: c.est.logged })
    : miss ? t('Verbrauch per Formel geschätzt – noch {m} in den letzten 2 Wochen, dann rechnet FitScan mit deinem echten Verbrauch.', { m: miss })
    : t('Verbrauch per Formel geschätzt – logge weiter Essen und Gewicht, dann wird es genauer.');
  const kgw = v => v == null ? '–' : signed(v, 2);
  const tempo = p.goal === 'maintain' ? t('Gewicht halten') : t('{r} kg pro Woche', { r: signed((p.goal === 'lose' ? -1 : 1) * p.rate, 2) });
  const stats = `<div class="card"><div class="grid2">${stat(t('Verbrauch'), de(c.tdee), 'kcal')}${stat(t('Trend pro Woche'), kgw(c.rate), c.rate == null ? '' : 'kg')}</div></div>`;
  let body, btns;
  if (man) {
    const bal = c.old.kcal - c.tdee, exp = bal * 7 / 7700;
    body = `<div class="card compare"><div><span class="sub">${t('Erwartet')}</span><b>${kgw(exp)}<small> kg</small></b></div><span class="mut">${t('pro Woche')}</span><div><span class="sub">${t('Tatsächlich')}</span><b class="acc">${kgw(c.rate)}${c.rate == null ? '' : '<small> kg</small>'}</b></div></div>
      <p class="hint center">${t('Dein Ziel {k} kcal (selbst festgelegt) · Verbrauch ≈ {v} kcal · {b} kcal pro Tag', { k: de(c.old.kcal), v: de(c.tdee), b: signed(Math.round(bal / 10) * 10) })}</p>`;
    btns = `<button class="btn block" id="ciKeep">${t('Ziel beibehalten')}</button><button class="btn block plain" id="ciOk">${t('An mein Tempo anpassen ({k} kcal)', { k: de(c.kcal) })}</button>`;
  } else if (small) {
    body = `<div class="card ci-fit">${I('check')}<div><b>${t('Dein Ziel passt')}</b><span class="sub">${t('{k} kcal – keine Änderung nötig', { k: de(c.old.kcal) })}</span></div></div>
      <p class="hint center">${t('Ziel = Verbrauch {d} kcal für dein Tempo ({r})', { d: signed(c.kcal - c.tdee), r: tempo })}</p>${stats}`;
    btns = `<button class="btn block" id="ciKeep">${t('OK')}</button>`;
  } else {
    body = `<div class="card compare"><div><span class="sub">${t('Bisher')}</span><b>${de(c.old.kcal)}</b></div><span class="mut">${I('arrowR')}</span><div><span class="sub">${t('Neu')}</span><b class="acc">${de(c.kcal)}</b></div></div>
      <p class="hint center">${t('Ziel = Verbrauch {d} kcal für dein Tempo ({r})', { d: signed(c.kcal - c.tdee), r: tempo })} · P ${c.macros.p} g · ${t('K')} ${c.macros.c} g · F ${c.macros.f} g</p>${stats}`;
    btns = `<button class="btn block" id="ciOk">${t('Neues Ziel übernehmen')}</button><button class="btn block secondary" id="ciKeep">${t('Ziel beibehalten')}</button>`;
  }
  openSheet(`${sheetHead(t('Kalorienziel prüfen'), man ? t('Einmal pro Woche: Was bewirkt dein selbst festgelegtes Ziel?') : t('Einmal pro Woche: Passt dein Ziel noch zu deinem Verbrauch und deinem Tempo?'))}
    ${body}<p class="hint center ci-src">${src}</p>
    <div class="stack">${btns}</div>
    ${S.checkins.length ? `<div class="sec"><h4>${t('Letzte Prüfungen')}</h4></div><div class="card list">${S.checkins.slice(-5).reverse().map(x => `<div class="row-item"><span class="grow">${fmtDate(x.date)}</span><span class="sub">${t('Verbrauch')} ${de(x.tdee)}</span><b class="row-val">${de(x.kcal)} kcal</b></div>`).join('')}</div>` : ''}`, () => {
    const rec = accepted => { S.checkins.push({ date: today(), tdee: c.tdee, kcal: accepted ? c.kcal : c.old.kcal, src: c.source }); save(); };
    if ($('#ciOk')) $('#ciOk').onclick = () => { S.goals = { ...c.macros, manual: false }; rec(true); closeSheet(); rerender(); toast(t('Ziel aktualisiert')); };
    $('#ciKeep').onclick = () => { rec(false); closeSheet(); rerender(); };
  });
}

// ---------- Meal view ----------
// One meal on its own, like a page: what it adds up to, every food in it (dishes with their ingredients) and all nutrients.
function mealSheet(d, id) {
  const es = (S.entries[d] || []).filter(e => e.meal === id), g = dayGoals(d), back = () => mealSheet(d, id);
  const tt = Object.fromEntries(NKEYS.map(k => [k, 0]));
  for (const e of es) { const n = nutr(e.food, e.g); for (const k in tt) tt[k] += n[k]; }
  const kc = { p: tt.p * 4, c: tt.c * 4, f: tt.f * 9 }, tot = kc.p + kc.c + kc.f || 1, { mic, cover } = microTotals(es);
  const share = mealShare(es), wholeK = es.reduce((a, e) => a + nutr(e.food, e.whole ?? e.g).kcal, 0);
  const pct = (v, goal) => goal ? `${r0(v / goal * 100)} %` : '–';
  const row = (l, v, ref, cls = '') => `<div class="row-item${cls}"><span class="grow">${l}</span><span class="row-val">${v}</span><span class="row-val">${ref}</span></div>`;
  const parts = e => { const ps = dishParts(e); return ps ? `<div class="parts">${ps.map(p => `<div class="part"><span class="grow">${esc(p.food.name)}</span><span class="sub">${de(p.g)} g</span><span class="part-k">${de(nutr(p.food, p.g).kcal)}</span></div>`).join('')}</div>` : ''; };
  openSheet(`<div id="mealView"><header class="sh-head meal-head"><span class="meal-ic big ${id}">${I(MEAL_IC[id])}</span><div class="grow"><h2>${mealName(id)}</h2><p class="sub">${fmtLong(d)}</p></div>
      <button class="close" data-close aria-label="${t('Schließen')}">${I('x')}</button></header>
    <div class="card meal-sum"><div class="ms-top"><div class="live-k"><b>${de(tt.kcal)}</b><span>kcal</span></div>
      <span class="sub">${t('{p} % deines Tagesziels', { p: g.kcal ? r0(tt.kcal / g.kcal * 100) : 0 })}</span></div>
      ${es.length ? `<div class="macrobar">${MACROS.map(([k]) => `<i style="width:${kc[k] / tot * 100}%;background:var(--${k})"></i>`).join('')}</div>` : ''}
      <div class="ms-macros">${MACROS.map(([k, l]) => `<div><span class="ms-l"><i class="dot" style="background:var(--${k})"></i>${t(l)}</span><b>${de(tt[k], 1)} g</b><span class="sub">${es.length ? t('{p} % der kcal', { p: r0(kc[k] / tot * 100) }) : '–'}</span></div>`).join('')}</div>
      ${es.length ? `<button class="ms-part" id="mvPart"><span class="grow">${t('Mein Anteil')}</span><span class="sub">${share === 1 ? t('Für mehrere gekocht?') : t('von {k} kcal', { k: de(wholeK) })}</span><b>${share == null ? t('gemischt') : pctS(share)}</b>${I('chevR', 'chev')}</button>` : ''}</div>
    <div class="sec"><h4>${t('Lebensmittel')}</h4>${es.length ? `<span>${t(es.length === 1 ? '1 Eintrag' : '{n} Einträge', { n: es.length })}</span>` : ''}</div>
    ${es.length ? `<div class="card list meal-list">${es.map(e => `<div class="m-entry">${entryRow(e)}${parts(e)}</div>`).join('')}</div>` : `<div class="card">${emptyState('utensils', t('Noch nichts eingetragen'))}</div>`}
    <div class="grid2 meal-acts"><button class="btn" id="mvAdd">${I('plus')}${t('Hinzufügen')}</button><button class="btn secondary" id="mvQuick">${I('zap')}${t('Schnelleintrag')}</button></div>
    ${es.length ? `<div class="sec"><h4>${t('Nährwerte')}</h4><span class="cols"><span>${t('Menge')}</span><span>${t('Tagesziel')}</span></span></div>
    <div class="card list ntable">${row(t('Energie'), de(tt.kcal) + ' kcal', pct(tt.kcal, g.kcal))}${row(t('Protein'), de(tt.p, 1) + ' g', pct(tt.p, g.p))}${row(t('Kohlenhydrate'), de(tt.c, 1) + ' g', pct(tt.c, g.c))}${row(t('davon Zucker'), de(tt.sug, 1) + ' g', pct(tt.sug, 50), ' micro')}${row(t('Fett'), de(tt.f, 1) + ' g', pct(tt.f, g.f))}${row(t('Ballaststoffe'), de(tt.fib, 1) + ' g', pct(tt.fib, 30))}${row(t('Salz'), de(tt.salt, 2) + ' g', pct(tt.salt, 6))}</div>
    ${Object.keys(mic).length ? `<div class="sec"><h4>${t('Mikronährstoffe')}</h4></div><div class="card list">${MICROS.filter(m => mic[m[0]]).map(([k, l, u, f]) => `<div class="row-item"><span class="grow">${t(l)}</span><span class="sub">${t('{a} von {b} Einträgen', { a: cover[k], b: es.length })}</span><b class="row-val">${de(mic[k] * f, u === 'g' ? 1 : 0)} ${u}</b></div>`).join('')}</div>` : ''}
    <div class="stack"><button class="btn plain block" id="mvDish">${I('utensils')}${t('Als Gericht speichern')}</button><button class="btn plain block" id="mvShare">${I('share')}${t('Mahlzeit teilen')}</button></div>` : ''}</div>`, sh => {
    $$('[data-eid]', sh).forEach(el => el.onclick = () => { const e = es.find(x => x.id === el.dataset.eid); if (!e) return; e.quick ? quickAddSheet(e.meal, e, back) : foodSheet(e.food, { entry: e, date: d, back }); });
    $$('.m-entry', sh).forEach(el => { const e = es.find(x => x.id === $('[data-eid]', el)?.dataset.eid); if (e) swipeRow(el, () => deleteEntry(d, e, back)); });
    $('#mvAdd').onclick = () => { closeSheet(); go('library', { targetMeal: id, query: '', libFrom: 'meal' }); };
    $('#mvQuick').onclick = () => quickAddSheet(id, null, back);
    if (!es.length) return;
    $('#mvPart').onclick = () => partSheet(d, id, back);
    $('#mvShare').onclick = () => shareMeal(d, id);
    // a pot shared in equal parts (½, ⅓, ¼) becomes a dish of the whole pot with that many portions, else what you ate
    const k = share && share < 1 ? Math.round(1 / share) : 1, pot = k > 1 && Math.abs(1 / share - k) < 0.05;
    $('#mvDish').onclick = () => recipeSheet({ id: 'rec:' + uid(), name: mealName(id), portions: pot ? k : 1, items: es.map(e => ({ g: r1(pot ? e.whole ?? e.g : e.g), food: { id: e.food.id, name: e.food.name, n: e.food.n } })) }, { fresh: true, back });
  });
}
// How much of the meal you ate: a slider with the usual parts, the calories of your part live. Applies to every entry
// of the meal (also one added later), the whole amounts stay, so it can be changed any time.
function partSheet(d, id, back) {
  const es = (S.entries[d] || []).filter(e => e.meal === id), cur = mealShare(es);
  const whole = es.reduce((a, e) => a + nutr(e.food, e.whole ?? e.g).kcal, 0);
  let p = cur ?? es.find(isShared).share;
  const PRE = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [0.6, '60 %'], [3 / 4, '¾'], [1, '100 %']];
  openSheet(`${sheetHead(t('Mein Anteil'), t('Für mehrere gekocht? Trag alles ein, was im Topf ist – hier sagst du, wie viel davon du gegessen hast.'), backBtn(back))}
    <div class="live part-live"><div class="live-k"><b id="ptK"></b><span>kcal</span></div><span class="sub">${t('von {k} kcal', { k: de(whole) })}</span></div>
    <div class="range-l"><span>${t('Dein Anteil')}</span><b id="ptL"></b></div>
    <input type="range" id="ptR" min="5" max="100" step="1" aria-label="${t('Dein Anteil')}">
    <div class="chips presets part-chips">${PRE.map(([x, l], i) => `<button class="chip" data-pi="${i}">${l}</button>`).join('')}</div>
    ${cur == null ? `<p class="hint flush part-mixed">${t('Später hinzugefügte Einträge zählen noch voll – das hier gilt für alle.')}</p>` : ''}
    <button class="btn block" id="ptOk">${t('Speichern')}</button>`, sh => {
    const draw = () => {
      $('#ptK').textContent = de(whole * p); $('#ptL').textContent = pctS(p); $('#ptR').value = Math.round(p * 100);
      $$('[data-pi]', sh).forEach(b => b.classList.toggle('on', Math.abs(PRE[+b.dataset.pi][0] - p) < 0.004));
    };
    draw();
    $('#ptR').oninput = e => { p = +e.target.value / 100; draw(); };
    $$('[data-pi]', sh).forEach(b => b.onclick = () => { p = PRE[+b.dataset.pi][0]; draw(); });
    bindBack(sh, back);
    $('#ptOk').onclick = () => {
      const was = es.map(e => [e, e.g, e.share, e.whole]);
      setShare(es, p); save(); rerender(); back();
      const undo = () => { for (const [e, g, s, w] of was) { e.g = g; if (s == null) { delete e.share; delete e.whole; } else Object.assign(e, { share: s, whole: w }); } save(); rerender(); if ($('#mealView')) back(); };
      undoable(p >= 0.995 ? t('Ganze Mahlzeit gezählt') : t('Dein Anteil {p} · {k} kcal', { p: pctS(p), k: de(whole * p) }), undo);
    };
  });
}
// Micronutrients of some entries, summed – only products that carry them count.
function microTotals(es) {
  const mic = {}, cover = {};
  for (const e of es) { const m = e.food.micro; if (!m) continue; for (const k in m) { mic[k] = (mic[k] || 0) + m[k] * e.g / 100; cover[k] = (cover[k] || 0) + 1; } }
  return { mic, cover };
}
// A logged dish still points to its recipe: what went into this entry, scaled to the amount eaten.
// Only while the recipe is unchanged since logging – otherwise the ingredients would not add up to the entry.
function dishParts(e) {
  const r = e.food.src === 'recipe' && S.recipes[e.food.id]; if (!r?.items?.length) return null;
  const sum = r.items.reduce((a, it) => a + (+it.g || 0), 0);
  if (!sum || Math.abs((recipeFood(r).n.kcal || 0) - (e.food.n?.kcal || 0)) > 1) return null;
  return r.items.map(it => ({ food: it.food, g: it.g * e.g / sum }));
}

// ---------- Day details ----------
function dayDetailSheet(d) {
  const tt = dayTotals(d), es = S.entries[d] || [], g = dayGoals(d), { mic, cover } = microTotals(es);
  const kc = { p: tt.p * 4, c: tt.c * 4, f: tt.f * 9 }, tot = kc.p + kc.c + kc.f || 1;
  const row = (l, v, goal) => `<div class="row-item"><span class="grow">${l}</span><span class="row-val"><b>${v}</b>${goal ? `<span class="sub"> / ${goal}</span>` : ''}</span></div>`;
  openSheet(`${sheetHead(t('Tagesdetails'), fmtLong(d))}
    <div class="sec"><h4>${t('Makroverteilung')}</h4><span>${t('Anteil an Kalorien')}</span></div>
    <div class="card"><div class="macrobar">${MACROS.map(([k]) => `<i style="width:${kc[k] / tot * 100}%;background:var(--${k})"></i>`).join('')}</div>
    <div class="legend">${MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${r0(kc[k] / tot * 100)} %</b></span>`).join('')}</div></div>
    <div class="sec"><h4>${t('Nährwerte')}</h4></div>
    <div class="card list">${row(t('Energie'), de(tt.kcal) + ' kcal', de(g.kcal) + ' kcal')}${row(t('Protein'), r0(tt.p) + ' g', g.p + ' g')}${row(t('Kohlenhydrate'), r0(tt.c) + ' g', g.c + ' g')}${row(t('davon Zucker'), r0(tt.sug) + ' g', '< 50 g')}${row(t('Fett'), r0(tt.f) + ' g', g.f + ' g')}${row(t('Ballaststoffe'), r0(tt.fib) + ' g', '≥ 30 g')}${row(t('Salz'), de(tt.salt, 1) + ' g', '< 6 g')}</div>
    <div class="sec"><h4>${t('Mikronährstoffe')}</h4></div>
    ${Object.keys(mic).length ? `<div class="card list">${MICROS.filter(m => mic[m[0]]).map(([k, l, u, f]) => `<div class="row-item"><span class="grow">${t(l)}</span><span class="sub">${t('{a} von {b} Einträgen', { a: cover[k], b: es.length })}</span><b class="row-val">${de(mic[k] * f, u === 'g' ? 1 : 0)} ${u}</b></div>`).join('')}</div>
      <p class="hint">${t('Nur aus Produkten mit Angaben von Open Food Facts.')}</p>` : `<p class="hint">${t('Keine Mikronährstoff-Daten für diesen Tag. Gescannte Produkte liefern oft Werte wie Natrium, Calcium oder Vitamine.')}</p>`}
    ${es.length ? `<button class="btn plain danger-text block" id="ddClear">${I('trash')}${t('Alle Mahlzeiten dieses Tages löschen')}</button>` : ''}`, sh => {
    // A day that was only half logged (a single scan) would pull down the averages and the expenditure estimate.
    if ($('#ddClear', sh)) $('#ddClear', sh).onclick = () => {
      const old = S.entries[d]; delete S.entries[d]; const it = trashPut(t('Alle Mahlzeiten · {n} Einträge', { n: old.length }), { e: { [d]: old } }, 'utensils'); save(); closeSheet(); rerender();
      undoable(t(old.length === 1 ? '{n} Eintrag gelöscht' : '{n} Einträge gelöscht', { n: old.length }), () => { trashRestore(it); save(); rerender(); });
    };
  });
}
