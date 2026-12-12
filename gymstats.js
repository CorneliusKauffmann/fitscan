'use strict';
/* FitScan – strength analyses on the progress page: a strength index over the weeks (with volume and sets per muscle
   group), the next milestone of each exercise and its plateaus, what makes a workout strong (time of day, rest, food
   the day before), muscles over eight weeks with push/pull balance, and how regular the training is.
   The numbers come from gymex.js; the chart is drawn by drawChart() in progress.js. */

const gsMon = d => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
const gsMedian = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const gsVar = a => { const m = avg(a); return a.length > 1 ? a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1) : 0; };
// least squares through the points [x, y]: the slope and the line's value at x
function gsFit(pts) {
  const mx = avg(pts.map(p => p[0])), my = avg(pts.map(p => p[1])); let sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
  const b = sxx ? sxy / sxx : 0; return { b, at: x => my + b * (x - mx) };
}
const gsPct = (x, d = 1) => signed(x * 100, d) + ' %';
const gsCap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const GS_GCOL = { chest: '--acc', back: '--p', sh: '--c', arms: '--flame', legs: '--f', abs: '--mut2' };

// Everything once per page: the workouts with working sets and the history of each exercise (timed ones aside –
// seconds do not mix with kilos).
let gsCache = null;
function gsData() {
  const ss = gxSessions().filter(s => s.ex.some(en => en.sets.some(isWork))), H = {};
  for (const id of new Set(ss.flatMap(s => s.ex.map(en => en.x)))) { if (gx(id).kind === 'time') continue; const h = gxHist(id, ss); if (h.length) H[id] = h; }
  return gsCache = { ss, H };
}

// Strength index, week by week: how much stronger the top sets got, as the median over all exercises done in that
// week against the last time each of them was done. Chained from week to week, so exercises that come and go do
// not tip it over. 1 = the first week.
function gsIndex(D) {
  const by = {}, out = {}, last = {}; let idx = 1;
  for (const id in D.H) for (const x of D.H[id]) { const w = gsMon(x.d); (by[w] ||= {})[id] = Math.max(by[w][id] || 0, x.e1); }
  for (const w of Object.keys(by).sort()) {
    const r = Object.keys(by[w]).filter(id => last[id]).map(id => by[w][id] / last[id]);
    if (r.length) idx *= gsMedian(r);
    Object.assign(last, by[w]); out[w] = idx;
  }
  return out;
}

// Every new best (estimated 1RM of the best set above all sets before), newest first.
function gsPRs(D) {
  const out = [];
  for (const id in D.H) { let best = 0; D.H[id].forEach((x, i) => { if (i && x.best > best + 1e-6) out.push({ id, d: x.d, v: x.best, dl: x.best - best }); best = Math.max(best, x.best); }); }
  return out.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : b.dl - a.dl);
}

// Weeks in a row with at least one workout (this week counts once it has one), and the longest run so far.
function gsStreaks(D) {
  const has = new Set(D.ss.map(s => gsMon(s.d))), now = gsMon(today());
  let cur = 0; for (let w = has.has(now) ? now : addDays(now, -7); has.has(w); w = addDays(w, -7)) cur++;
  let best = 0, run = 0; if (D.ss.length) for (let w = gsMon(D.ss[0].d); w <= now; w = addDays(w, 7)) { run = has.has(w) ? run + 1 : 0; best = Math.max(best, run); }
  return { cur, best };
}

// ---------- Overview tile ----------
function gsTile() {
  const D = gsCache || gsData(); if (!D.ss.length) return '';
  const ins = gxInsight(D.ss), n4 = D.ss.filter(s => s.d > addDays(today(), -28)).length, prs = gsPRs(D).filter(p => p.d > addDays(today(), -30)).length;
  const I_ = gsIndex(D), vals = Object.keys(I_).sort().slice(-12).map(w => I_[w]);
  const val = ins ? `${signed(ins.p * 100, 0)}<small>% ${t('Kraft')}</small>` : `${de(n4 / 4, 1)}<small>${t('pro Woche')}</small>`;
  const sub = [t('Ø {n} Trainings pro Woche', { n: de(n4 / 4, 1) }), prs ? t(prs === 1 ? '1 Rekord' : '{n} Rekorde', { n: prs }) : ''].filter(Boolean).join(' · ');
  return `<button class="card ov wide" data-go="secG"><span class="grow"><span class="ov-l" style="--ov-c:var(--f)">${I('dumbbell')}${t('Krafttraining')}${ins ? ` · ${t('{n} Wochen', { n: ins.weeks })}` : ''}</span>
    <b class="ov-v">${val}</b><span class="ov-s${ins && ins.p > 0.02 ? ' good' : ''}">${sub}</span></span>${vals.length > 1 ? sparkline(vals, { w: 120, h: 54, pad: 4, color: 'var(--f)', cls: 'ov-spark' }) : ''}</button>`;
}

// ---------- The sections ----------
function gymSecs() {
  const D = gsCache || gsData();
  if (!D.ss.length) return `<section class="card psec" id="secG">${secHead('dumbbell', t('Krafttraining'), 'var(--f)')}
    <p class="hint flush">${t('Sobald du Trainings einträgst, siehst du hier, wie deine Kraft wächst, wann du deine nächsten Ziele erreichst und was dich stark macht.')}</p>
    <button class="btn block secondary" id="gsGo">${I('dumbbell')}${t('Zum Training')}</button></section>`;
  return gsMainSec(D) + gsMilestoneSec(D) + gsRankSec(D) + gsEffortSec(D) + gsFormSec(D) + gsMuscleSec(D) + gsRegularSec(D);
}
function gymBind(v) {
  if ($('#gsGo', v)) $('#gsGo', v).onclick = () => go('gym');
  if ($('#gymSub', v)) bindSeg(v, 'gymSub', s => { cstate('gym').sub = s; drawChart('gym'); });
  $$('[data-gex]', v).forEach(b => b.onclick = () => gxDetail(b.dataset.gex));
  gsRankBind(v);
  GF.mount(v);
}
// all adults or only those who lift: the section is drawn again in place, an open explanation stays open
function gsRankBind(v) {
  if (!$('#gsRk', v)) return;
  // a muscle group opens to its exercises (and stays open while the page is drawn again)
  $$('.gs-vs-gh', v).forEach(b => b.onclick = () => { const g = b.parentNode, on = !g.classList.contains('open'); g.classList.toggle('open', on); b.setAttribute('aria-expanded', on); (ui.gsOpen ||= {})[g.dataset.g] = on; });
  bindSeg(v, 'gsRk', m => {
    S.settings.rankAll = m === 'all'; save();
    const old = $('#secGv', v), open = $('details', old)?.open, tmp = document.createElement('div');
    tmp.innerHTML = gsRankSec(gsCache || gsData()); const sec = tmp.firstElementChild; if (!sec) return;
    if (open) $('details', sec).open = true;
    old.replaceWith(sec); $$('[data-gex]', sec).forEach(b => b.onclick = () => gxDetail(b.dataset.gex)); gsRankBind(sec.parentNode); GF.mount(sec);
  });
}

// Strength over time: the key numbers and the chart (strength index, volume or sets per muscle group).
function gsMainSec(D) {
  const ins = gxInsight(D.ss), td = today(), C = cstate('gym');
  const n4 = D.ss.filter(s => s.d > addDays(td, -28)).length, prs = gsPRs(D).filter(p => p.d > addDays(td, -30)).length;
  const vol = (a, b) => D.ss.filter(s => s.d > addDays(td, -a) && s.d <= addDays(td, -b)).reduce((x, s) => x + gxSessionStats(s).vol, 0) / 4;
  const v0 = vol(28, 0), v1 = vol(56, 28), st = gsStreaks(D);
  return `<section class="card psec" id="secG" data-chart="gym">${secHead('dumbbell', t('Krafttraining'), 'var(--f)', '<span class="c-head-opt"></span>')}
    <p class="psec-meta">${t('{n} Trainings seit {d}', { n: de(D.ss.length), d: fmtShort(D.ss[0].d) })}</p>
    <div class="grid2 gap pc-stats psec-stats">
      ${stat(t('Kraft'), ins ? signed(ins.p * 100, 1) : '–', ins ? '%' : '', ins ? t('in {n} Wochen · {k} Übungen', { n: ins.weeks, k: ins.n }) : t('ab 2 Wochen Training'))}
      ${stat(t('Trainings pro Woche'), de(n4 / 4, 1), '', st.cur > 1 ? t('{n} Wochen in Folge', { n: st.cur }) : t('Ø letzte 4 Wochen'))}
      ${stat(t('Volumen pro Woche'), v0 >= 1000 ? de(v0 / 1000, 1) : de(v0), v0 >= 1000 ? 't' : 'kg', v1 > 0 && v0 > 0 ? t('{d} vs. 4 Wochen davor', { d: signed((v0 / v1 - 1) * 100, 0) + ' %' }) : t('Ø letzte 4 Wochen'))}
      ${stat(t('Neue Rekorde'), de(prs), '', t('letzte 30 Tage'))}</div>
    ${seg('gymSub', [['idx', t('Kraft')], ['vol', t('Volumen')], ['sets', t('Sätze')]], C.sub, 'sm psec-seg')}
    ${chartHtml()}</section>`;
}

// The chart data for drawChart(): one point or bar per week.
function gsChart(C, days, { col, fade }) {
  const D = gsCache || gsData(), weeks = [];
  for (let w = gsMon(days[0]); w <= days.at(-1); w = addDays(w, 7)) weeks.push(w);
  const labels = weeks.map(w => t('KW {d}', { d: fmtShort(w) })), inW = w => D.ss.filter(s => s.d >= w && s.d <= addDays(w, 6));
  if (C.sub === 'vol') {
    const v = weeks.map(w => { const a = inW(w); return a.length ? r1(a.reduce((x, s) => x + gxSessionStats(s).vol, 0) / 1000) : null; }), got = v.filter(x => x != null);
    return { labels, unit: 't', dec: 1, zero: true, info: got.length ? t('Bewegtes Gewicht (Gewicht × Wiederholungen) · Ø {a} t pro Trainingswoche', { a: de(avg(got), 1) }) : t('Keine Trainings in diesem Zeitraum.'),
      datasets: [{ type: 'bar', label: t('Volumen'), data: v, backgroundColor: col.f, borderRadius: 4, maxBarThickness: 26 }] };
  }
  if (C.sub === 'sets') {
    const per = weeks.map(w => { const o = {}; for (const s of inW(w)) for (const en of s.ex) { const g = muGroup(gx(en.x).mu); o[g] = (o[g] || 0) + en.sets.filter(isWork).length; } return o; });
    const datasets = GX_GROUPS.filter(([g]) => per.some(o => o[g])).map(([g, l]) => ({ type: 'bar', label: t(l), data: per.map(o => o[g] || null), backgroundColor: css(GS_GCOL[g]), borderColor: col.surf, borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 3, maxBarThickness: 26, stack: 's' }));
    const tot = per.map(o => Object.values(o).reduce((a, b) => a + b, 0)).filter(Boolean);
    return { labels, datasets, unit: t('Sätze'), dec: 0, zero: true, stacked: true, info: tot.length ? t('Harte Sätze pro Woche nach Muskelgruppe der Übung · Ø {a}', { a: de(avg(tot)) }) : t('Keine Trainings in diesem Zeitraum.') };
  }
  // strength index: 0 % = the first week in view
  const I_ = gsIndex(D), raw = weeks.map(w => I_[w] ?? null), base = raw.find(x => x != null);
  const data = raw.map(x => x == null || !base ? null : r1((x / base - 1) * 100)), got = data.filter(x => x != null), ex = new Set();
  for (const id in D.H) if (D.H[id].some(x => x.d >= weeks[0])) ex.add(id);
  const datasets = [{ type: 'line', label: t('Kraft'), data, borderColor: col.f, backgroundColor: fade(col.f), fill: 'origin', borderWidth: 2.75, tension: .3, spanGaps: true,
    pointRadius: data.length > 40 ? 0 : 3, pointBackgroundColor: col.f, pointBorderWidth: 0, pointHoverRadius: 5, fmt: v => signed(v, 1) + ' %' }];
  let info = got.length > 1 ? t('Kraft {p} seit {d} · Median aus {n} Übungen', { p: signed(got.at(-1), 1) + ' %', d: fmtShort(weeks[raw.findIndex(x => x != null)]), n: ex.size }) : t('Ab der zweiten Trainingswoche siehst du hier, wie deine Kraft wächst.');
  if (S.settings.chartGymBw && Object.keys(S.weights).length) {
    const ws = weightSeries(), bw = weeks.map(w => { const e = addDays(w, 6) < today() ? addDays(w, 6) : today(); const x = ws.length && e >= ws[0].d ? trendAt(ws, e) : null; return x == null ? null : r1(x); });
    if (bw.some(x => x != null)) {
      datasets.push({ type: 'line', label: t('Gewicht'), data: bw, yAxisID: 'y2', borderColor: col.mut2, backgroundColor: col.mut2, borderWidth: 2, borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 4, tension: .3, spanGaps: true, unit: 'kg', dec: 1 });
      const b = bw.filter(x => x != null); if (b.length > 1) info += ' · ' + t('Gewicht {d} kg', { d: signed(b.at(-1) - b[0], 1) });
    }
  }
  return { labels, datasets, unit: '%', dec: 1, zero: false, info, y2Col: col.mut2 };
}

// ---------- Milestones and plateaus ----------
// Per exercise (the ones done most in the last 8 weeks): the trend of the top set and when the next round number or
// the next strength level comes within reach at that pace – or since when nothing moves, with a tip that fits.
function gsExStatus(D, id) {
  const e = gx(id), h = D.H[id], td = today(); if (!h || h.length < 3 || daysBetween(h.at(-1).d, td) > 35) return null;
  const rec = h.filter(x => x.d > addDays(td, -56)); if (rec.length < 3) return null;
  const x0 = rec[0].d, fit = gsFit(rec.map(x => [daysBetween(x0, x.d), x.e1])), span = daysBetween(x0, rec.at(-1).d);
  const cur = Math.max(0, fit.at(span)), perW = fit.b * 7, rel = cur ? perW / cur : 0;
  // the last new best of the top set, and how many workouts since
  let peak = 0, prD = h[0].d; for (const x of h) if (x.e1 > peak + 1e-6) { peak = x.e1; prD = x.d; }
  const since = h.filter(x => x.d > prD).length, stallW = Math.floor(daysBetween(prD, td) / 7);
  const last = h.at(-1);
  if (since >= 3 && stallW >= 3) { const after = avg(h.filter(x => x.d > prD).map(x => x.e1)); return { id, e, h, kind: after < peak * 0.95 ? 'down' : 'flat', stallW, since, peak, cur, perW }; }
  if (span < 14) return { id, e, h, kind: 'new', cur, perW, peak };
  if (rel < 0.002) return { id, e, h, kind: 'steady', cur, perW, peak };
  if (e.kind === 'bw' || e.kind === 'assist') return { id, e, h, kind: 'up', cur, perW, peak };
  // the next target: a round number for the 1RM, or the next strength level when that comes first
  const step = cur >= 100 ? 10 : cur >= 40 ? 5 : 2.5, round = (Math.floor(cur / step + 1e-9) + 1) * step;
  let target = round, prev = round - step, lvName = '';
  const std = GX_STD[S.profile?.sex === 'f' ? 'f' : 'm'][id], bw = gxBw();
  if (std) { const k = std.findIndex(x => x * bw > cur); if (k >= 0 && std[k] * bw < round) { target = std[k] * bw; prev = k ? std[k - 1] * bw : 0; lvName = GX_LEVELS[k]; } }
  const weeks = (target - cur) / perW, r = Math.max(3, Math.min(12, +last.top.r || 8)), inc = gxInc(e);
  const work = Math.ceil(target / (1 + r / 30) / inc - 1e-9) * inc;
  return { id, e, h, kind: 'up', cur, perW, peak, target, prev, lvName, weeks, work, r };
}
function gsTip(st) {
  const ms = gxMuscleSets(addDays(today(), -27)), perW = ms[st.e.mu] / 4, rate = weeklyRate(weightSeries()), mu = muName(st.e.mu);
  const reps = st.h.slice(-4).map(x => +x.top.r), sameReps = Math.max(...reps) - Math.min(...reps) <= 3;
  if (rate != null && rate < -0.25) return t('Du nimmst gerade ab – im Kaloriendefizit ist Kraft halten schon ein Erfolg. Genug Protein (etwa 2 g pro kg) schützt deine Muskeln.');
  if (perW < 8) return t('Nur {n} harte Sätze pro Woche für {m} – 2 bis 4 Sätze mehr bringen oft wieder Fortschritt.', { n: de(perW, perW % 1 ? 1 : 0), m: mu });
  if (perW > 20) return t('{n} Sätze pro Woche für {m} sind viel. Eine leichtere Woche mit halb so vielen Sätzen (Deload) hilft oft – danach geht es weiter.', { n: de(perW, 0), m: mu });
  if (sameReps) return t('Wechsle für 3–4 Wochen den Wiederholungsbereich, z. B. 5–8 statt 8–12 Wiederholungen – ein neuer Reiz bringt neuen Fortschritt.');
  return t('Probier für ein paar Wochen eine ähnliche Übung (z. B. Kurzhantel statt Langhantel) oder eine leichtere Woche – danach geht es meist weiter.');
}
function gsMilestoneSec(D) {
  const td = today(), cnt = {};
  for (const s of D.ss) if (s.d > addDays(td, -56)) for (const en of s.ex) if (D.H[en.x] && en.sets.some(isWork)) cnt[en.x] = (cnt[en.x] || 0) + 1;
  const all = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map(id => gsExStatus(D, id)).filter(Boolean);
  const stuckIds = new Set(all.filter(x => x.kind === 'flat' || x.kind === 'down').slice(0, 3).map(x => x.id));
  const list = all.filter(x => stuckIds.has(x.id) || all.filter(y => !stuckIds.has(y.id)).indexOf(x) < 6 - stuckIds.size);
  const prs = gsPRs(D), pr30 = prs.filter(p => p.d > addDays(td, -30)).length;
  const head = secHead('target', t('Meilensteine'), 'var(--c)', pr30 ? `<span class="pill gold">${I('star')}${t(pr30 === 1 ? '1 Rekord' : '{n} Rekorde', { n: pr30 })} · 30 ${t('T')}</span>` : '');
  if (!list.length) return `<section class="card psec" id="secGm">${head}<p class="hint flush">${t('Mach jede Übung ein paar Mal (mindestens 3 Trainings in 8 Wochen) – dann rechnet FitScan aus, wann du dein nächstes Ziel erreichst.')}</p></section>`;
  const kg = x => kgs(Math.round(x * 2) / 2);
  const rows = list.map(st => {
    const { e } = st, oneRm = e.kind === 'bw' ? t('1RM mit Körper') : '1RM';
    let bar = '', sub = '', right = '', cls = st.kind;
    if (st.kind === 'up' && st.target) {
      const p = Math.max(0.04, Math.min(1, (st.cur - st.prev) / (st.target - st.prev)));
      const when = st.weeks < 1 ? t('nächste Woche') : st.weeks > 26 ? t('in über einem halben Jahr') : Math.round(st.weeks) === 1 ? t('in ca. 1 Woche') : t('in ca. {n} Wochen', { n: Math.round(st.weeks) });
      bar = `<span class="gs-ms-bar"><i style="width:${(p * 100).toFixed(1)}%"></i></span>`;
      sub = `${oneRm} ${kg(st.cur)} → <b>${kg(st.target)} kg</b>${st.lvName ? ` (${t(st.lvName)})` : ''} · ${when}`;
      right = `<span class="gs-ms-v"><b>+${kg(st.perW)}</b><em>${t('kg/Woche')}</em></span>`;
    } else if (st.kind === 'up') {
      sub = t('Steigt um {k} kg pro Woche', { k: kg(st.perW) }); right = `<span class="pill good">${I('trendUp')}${t('steigt')}</span>`;
    } else if (st.kind === 'flat') {
      sub = t('Seit {n} Wochen kein neuer Bestwert · {k} Trainings', { n: st.stallW, k: st.since }); right = `<span class="pill warn">${t('Plateau')}</span>`;
    } else if (st.kind === 'down') {
      sub = t('Seit {n} Wochen schwächer · Bestwert {k} kg', { n: st.stallW, k: kg(st.peak) }); right = `<span class="pill warn">${I('trendDown')}${t('sinkt')}</span>`;
    } else if (st.kind === 'new') {
      sub = `${oneRm} ${kg(st.cur)} kg · ${t('noch zu wenig Verlauf für eine Prognose')}`; right = `<span class="pill">${t('neu')}</span>`;
    } else {
      sub = `${oneRm} ${kg(st.cur)} kg · ${t('hält das Niveau')}`; right = `<span class="pill">${t('stabil')}</span>`;
    }
    return `<button class="row-item gs-ms ${cls}" data-gex="${st.id}">${gxMini(st.id)}<span class="grow"><span class="nm">${esc(gxName(e))}</span>${bar}<span class="sub">${sub}</span></span>${right}</button>`;
  }).join('');
  const stuck = list.find(x => x.kind === 'flat' || x.kind === 'down'), up = list.find(x => x.kind === 'up' && x.target && x.weeks <= 26);
  const tip = stuck ? `<div class="gs-tip warn">${I('sparkle')}<p><b>${esc(gxName(stuck.e))}:</b> ${gsTip(stuck)}</p></div>`
    : up && up.work ? `<div class="gs-tip">${I('sparkle')}<p>${t('{x}: Ein 1RM von {k} kg hast du erreicht, sobald du {w} kg {r}-mal sauber schaffst.', { x: `<b>${esc(gxName(up.e))}</b>`, k: kgs(Math.round(up.target * 2) / 2), w: kgs(up.work), r: up.r })}${up.e.eq === 'db' ? ' ' + t('(je Hantel)') : ''}</p></div>` : '';
  const recent = prs.slice(0, 3);
  return `<section class="card psec" id="secGm">${head}<p class="psec-meta">${t('Prognose aus deinem Tempo der letzten 8 Wochen')}</p>
    <div class="list gx-tpls gs-msl">${rows}</div>${tip}
    ${recent.length ? `<div class="gs-prs"><span>${t('Letzte Rekorde')}</span>${recent.map(p => `<button class="gs-pr" data-gex="${p.id}">${I('star')}<b>${esc(gxName(p.id))}</b><em>${kg(p.v)} kg · ${agoTxt(p.d)}</em></button>`).join('')}</div>` : ''}</section>`;
}

// ---------- Compared with others ----------
// Per exercise with a strength standard: the best estimated 1RM of the last 90 days against body weight, and where
// that stands among all adults of your sex (gxPercentileAll) or only those who lift (gxPercentile). The overall score
// and the one per muscle group: the percentiles averaged on the normal scale (z), each exercise counting by how often
// it was done (up to 4 workouts) – so one odd exercise does not decide it.
function gsRanks(D) {
  const sex = S.profile?.sex === 'f' ? 'f' : 'm', bw = gxBw(), from = addDays(today(), -90), out = [], all = S.settings.rankAll !== false;
  let none = 0;
  for (const id in D.H) {
    const h = D.H[id].filter(x => x.d > from); if (!h.length || gx(id).kind === 'time') continue;
    if (!GX_STD[sex][id]) { none++; continue; }
    const best = h.reduce((a, x) => x.best > a.best ? x : a), p = all ? gxPercentileAll(id, best.best, bw, sex) : gxPercentile(id, best.best, bw, sex); if (p == null) continue;
    out.push({ id, e1: best.best, x: best.best / bw, p, top: gxTop(p), n: h.length, g: GX_MU.find(m => m[0] === gx(id).mu)?.[2] || 'abs' });
  }
  const comb = L => { let s = 0, w = 0; for (const r of L) { const k = Math.min(4, r.n); s += k * gxNormInv(Math.min(0.995, Math.max(0.005, r.p / 100))); w += k; } return w ? gxNormCdf(s / w) * 100 : null; };
  const groups = GX_GROUPS.map(([g, l]) => { const L = out.filter(r => r.g === g).sort((a, b) => b.p - a.p); return L.length ? { g, l, p: comb(L), list: L } : null; }).filter(Boolean).sort((a, b) => b.p - a.p);
  return { sex, bw, all, list: out.sort((a, b) => b.p - a.p), groups, p: out.length ? comb(out) : null, none };
}
// where you stand as a picture: the bell curve of everyone, the part you are stronger than filled in
function gsBell(p) {
  const W = 320, H = 64, z0 = gxNormInv(Math.min(0.995, Math.max(0.005, p / 100))), X = z => (z + 3) / 6 * W, Y = z => H - 2 - Math.exp(-z * z / 2) * (H - 10);
  const pts = []; for (let z = -3; z <= 3.001; z += 0.1) pts.push([X(z), Y(z)]);
  const line = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('');
  const left = pts.filter(q => q[0] <= X(z0)).concat([[X(z0), Y(z0)]]);
  const area = left.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('') + `L${X(z0).toFixed(1)} ${H - 2}L0 ${H - 2}Z`;
  const x0 = X(z0).toFixed(1), anchor = z0 > 1.8 ? 'end' : z0 < -1.8 ? 'start' : 'middle';
  return `<svg class="gs-bell" viewBox="0 -14 ${W} ${H + 14}" role="img" aria-label="${esc(t('stärker als {p} %', { p: Math.round(p) }))}">
    <path d="${area}" class="gs-bell-a"/><path d="${line}" class="gs-bell-l"/><line x1="0" x2="${W}" y1="${H - 2}" y2="${H - 2}" class="gs-bell-x"/>
    <line x1="${x0}" x2="${x0}" y1="${(Y(z0) - 4).toFixed(1)}" y2="${H - 2}" class="gs-bell-m"/><circle cx="${x0}" cy="${Y(z0).toFixed(1)}" r="4.5" class="gs-bell-d"/>
    <text x="${x0}" y="${(Y(z0) - 9).toFixed(1)}" text-anchor="${anchor}">${t('Du')}</text></svg>`;
}
function gsRankSec(D) {
  const R = gsRanks(D); if (!R.list.length) return '';
  const { sex, bw, all, groups, p } = R, grpD = t(sex === 'f' ? 'Frauen' : 'Männern'), grpG = t(sex === 'f' ? 'Frauen' : 'Männer'), open = ui.gsOpen || {};
  // bars on the same scale as the bell curve (z from −3 to +3), so differences near the top still show
  const zw = v => Math.max(2, (gxNormInv(Math.min(0.995, Math.max(0.005, v / 100))) + 3) / 6 * 100);
  const bar = (v, mark) => `<span class="gs-vs-bar"><i style="width:${zw(v).toFixed(1)}%"></i>${mark != null ? `<em style="left:${zw(mark).toFixed(1)}%"></em>` : ''}</span>`;
  const rows = groups.map((G, i) => `<div class="gs-vs-g${open[G.g] ? ' open' : ''}" data-g="${G.g}">
      <button class="gs-vs-gh" aria-expanded="${!!open[G.g]}"><span class="gs-vs-n">${t(G.l)}${i === 0 && groups.length > 1 ? `<small>${t('am stärksten')}</small>` : ''}</span>${bar(G.p, groups.length > 1 ? p : null)}<b>${t('Top {n} %', { n: gxTop(G.p) })}</b>${I('chevR', 'chev')}</button>
      <div class="gs-vs-ex">${G.list.map(r => `<button class="gs-vs-e" data-gex="${r.id}"><span class="gs-vs-n">${esc(gxName(r.id))}<small>${t('1RM {k} kg', { k: kgs(Math.round(r.e1 * 2) / 2) })}</small></span>${bar(r.p)}<b>${t('Top {n} %', { n: r.top })}</b></button>`).join('')}</div></div>`).join('');
  return `<section class="card psec" id="secGv">${secHead('bars', t('Im Vergleich'), 'var(--p)', seg('gsRk', [['all', t('Alle')], ['lift', t('Kraftsport')]], all ? 'all' : 'lift', 'sm'))}
    <div class="gs-vs-top"><b>${t('Top {n} %', { n: gxTop(p) })}</b><span>${all ? t('stärker als {p} % aller erwachsenen {g}', { p: Math.round(p), g: grpG }) : t('stärker als {p} % der {g}, die Kraftsport machen', { p: Math.round(p), g: grpG })}<br>${R.list.length === 1 ? t('aus 1 Übung') : t('aus {n} Übungen', { n: R.list.length })}</span></div>
    ${gsBell(p)}
    <div class="gs-vs">${rows}</div>
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>
      <p>${t('Aus deinem besten Satz der letzten 90 Tage schätzt FitScan, wie viel du einmal schaffen würdest (1RM), und teilt das durch dein Körpergewicht ({w} kg). Die Kraftstandards von Strength Level teilen das für jede Übung in fünf Stufen: stärker als 5, 20, 50, 80 und 95 % der Trainierenden. Dazwischen rechnet FitScan gleichmäßig weiter.', { w: de(bw, 1) })}</p>
      <p>${all ? t('Von allen erwachsenen {g} gibt es keine Messungen, deshalb schätzt FitScan: Nur etwa 3 von 10 Erwachsenen machen regelmäßig Kraftsport (laut Robert Koch-Institut erfüllt rund ein Viertel die Empfehlung von zweimal pro Woche). Die übrigen 7 von 10 liegen untrainiert meist um die Anfänger-Stufe, mit breiter Streuung. Beides zusammen ergibt deinen Platz.', { g: grpD })
        : t('Verglichen wird mit {g}, die trainieren – die meisten Menschen machen keinen Kraftsport, unter allen liegst du deshalb weiter vorn.', { g: grpD })}</p>
      <p>${t('Gesamt und pro Muskelgruppe: der Durchschnitt deiner Übungen, oft gemachte zählen mehr. Der kleine Strich in jedem Balken ist dein Gesamtwert – liegt eine Gruppe rechts davon, bist du dort überdurchschnittlich stark.')}${R.none ? ' ' + t(R.none === 1 ? 'Für 1 Übung gibt es keine Vergleichswerte.' : 'Für {n} Übungen gibt es keine Vergleichswerte.', { n: R.none }) : ''}</p>
      <p>${t('Grob ist es ohnehin: Technik, Hebel, Alter und Maschinen spielen mit, bei Klimmzügen und Dips zählt dein Körpergewicht mit.')}</p></details></section>`;
}

// ---------- Effort: how close to the limit ----------
// Every exercise of the last 4 weeks rated (see gxEffort), the share per level as one bar; the exercises done most in
// the last 8 weeks with their last rating and the ratings before as dots; a tip when one stays far from its limit
// or nearly everything goes to the limit.
function gsEffortSec(D) {
  const td = today(), d4 = addDays(td, -28), d8 = addDays(td, -56), cnt = [0, 0, 0, 0], per = {};
  for (const [id, h] of Object.entries(D.H)) {
    const e = gx(id);
    h.forEach((x, k) => { if (x.d <= d8) return; const f = gxEffort(e, h, k); if (!f) return; (per[id] ||= []).push(f); if (x.d > d4) cnt[f.lv]++; });
  }
  const n = cnt.reduce((a, b) => a + b, 0);
  const head = secHead('flame', t('Intensität'), 'var(--flame)', n ? `<span class="psec-r">${t('{n} Übungen · 4 Wochen', { n })}</span>` : '');
  if (n < 3) return `<section class="card psec" id="secGe">${head}<p class="hint flush">${t('Hier siehst du bald, wie nah du bei jeder Übung an dein Limit gehst – sobald du Übungen ein paar Mal mit mehreren Sätzen eingetragen hast.')}</p></section>`;
  const close = (cnt[2] + cnt[3]) / n, hard = cnt[3] / n;
  const bar = `<div class="gs-eff-bar">${[3, 2, 1, 0].map(l => cnt[l] ? `<i class="l${l}" style="flex:${cnt[l]}"></i>` : '').join('')}</div>
    <div class="gs-eff-leg">${[3, 2, 1, 0].map(l => `<span class="l${l}"><i></i>${t(GX_EFF[l])} <b>${Math.round(cnt[l] / n * 100)} %</b></span>`).join('')}</div>`;
  const ids = Object.keys(per).sort((a, b) => per[b].length - per[a].length).slice(0, 6);
  const rows = ids.map(id => { const fs = per[id], f = fs.at(-1);
    return `<button class="row-item gs-eff-r" data-gex="${id}">${gxMini(id)}<span class="grow"><span class="nm">${esc(gxName(id))}</span><span class="sub">${gxEffTxt(f) || t(GX_EFF[f.lv])}</span>
      <span class="gs-eff-dots">${fs.slice(-8).map(x => `<i class="l${x.lv}"></i>`).join('')}</span></span>${gxEffPill(f)}</button>`; }).join('');
  const easy = ids.filter(id => { const l = per[id].slice(-4); return l.length >= 3 && l.at(-1).lv <= 1 && l.filter(f => f.lv <= 1).length >= l.length - 1; });
  const tip = easy.length ? `<div class="gs-tip warn">${I('flame')}<p>${t('Bei {x} bleibst du meist deutlich unter deinem Limit. Für Muskelaufbau wirken Sätze mit 0–3 Wiederholungen Reserve am besten – mach im letzten Satz so viele Wiederholungen, wie sauber gehen.', { x: easy.slice(0, 2).map(id => `<b>${esc(gxName(id))}</b>`).join(` ${t('und')} `) })}</p></div>`
    : hard >= 0.7 ? `<div class="gs-tip">${I('flame')}<p>${t('Du gehst fast immer bis ans Limit. Das kostet viel Erholung – bei schweren Grundübungen reichen meist 1–2 Wiederholungen Reserve, das Limit hebst du dir für den letzten Satz auf.')}</p></div>`
    : close >= 0.6 ? `<div class="gs-tip">${I('check')}<p>${t('Gut dosiert: Die meisten Übungen trainierst du nah am Limit – so wachsen Kraft und Muskeln am zuverlässigsten.')}</p></div>` : '';
  return `<section class="card psec" id="secGe">${head}
    <p class="gs-eff-top"><b>${Math.round(close * 100)} %</b> ${t('deiner Übungen der letzten 4 Wochen waren nah am Limit oder bis ans Limit.')}</p>${bar}
    <div class="list gx-tpls gs-msl">${rows}</div>${tip}
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary><p>${t('FitScan schaut auf zwei Dinge: Wie viele Wiederholungen wären mit dem Gewicht deines besten Satzes möglich gewesen – gerechnet aus deiner Bestleistung der 8 Wochen davor – und wie viele hast du gemacht? Und fallen die Wiederholungen von Satz zu Satz bei gleichem Gewicht ab (z. B. 13, 12, 8)? Dann warst du am Limit. Das stärkere Zeichen zählt. Eine Schätzung: Sie wird genauer, je öfter du eine Übung machst, und sie geht davon aus, dass du irgendwann schon mal ans Limit gegangen bist.')}</p><p>${t('Die Farben sind dieselben wie bei den Muskeln: Grau und Hellblau bringen wenig, Blau ist gut, Grün am besten. Nah am Limit (1–3 Wiederholungen Reserve) und bis ans Limit wirken laut Studien ähnlich gut – bis ans Limit vielleicht etwas mehr, es kostet aber auch mehr Erholung.')}</p></details></section>`;
}

// ---------- What makes a workout strong ----------
// Each workout against the person's own trend: the top set of each exercise against the times before and after
// (so progress over the weeks does not count, only the form of the day), the median over the exercises. Then the
// workouts are grouped by time of day, rest before, and protein and calories the day before.
function gsForm(D) {
  const rel = {};
  for (const id in D.H) {
    const h = D.H[id];
    h.forEach((x, i) => {
      const p = h[i - 1], n = h[i + 1]; if (!p || !n || daysBetween(p.d, x.d) > 42 || daysBetween(x.d, n.d) > 42) return;
      const nb = [h[i - 2], p, n, h[i + 2]].filter(y => y && Math.abs(daysBetween(y.d, x.d)) <= 42);
      (rel[x.sid] ||= []).push(x.e1 / avg(nb.map(y => y.e1)) - 1);
    });
  }
  return D.ss.map((s, i) => rel[s.id] ? { s, f: gsMedian(rel[s.id]), prev: D.ss[i - 1] } : null).filter(Boolean);
}
const GS_FACTORS = [
  { k: 'time', ic: 'clock', l: 'Uhrzeit', g: x => { const h = new Date(x.s.t0).getHours(); return h < 12 ? 'm' : h < 17 ? 'n' : 'e'; },
    names: { m: 'Morgens', n: 'Mittags', e: 'Abends' }, ph: { m: 'morgens', n: 'mittags', e: 'abends' } },
  { k: 'rest', ic: 'calendar', l: 'Pause davor', g: x => { if (!x.prev) return null; const g = daysBetween(x.prev.d, x.s.d); return g <= 0 ? null : g === 1 ? '0' : g === 2 ? '1' : '2'; },
    names: { 0: 'Tag nach Tag', 1: '1 Ruhetag', 2: '2+ Ruhetage' }, ph: { 0: 'an zwei Tagen hintereinander', 1: 'nach einem Ruhetag', 2: 'nach zwei oder mehr Ruhetagen' } },
  { k: 'prot', ic: 'zap', l: 'Protein am Vortag', g: x => { const d = addDays(x.s.d, -1); return isLogged(d) ? (dayTotals(d).p >= 0.9 * S.goals.p ? 'hi' : 'lo') : null; },
    names: { hi: 'Ziel erreicht', lo: 'darunter' }, ph: { hi: 'nach einem Tag mit genug Protein', lo: 'nach einem Tag mit wenig Protein' } },
  { k: 'kcal', ic: 'utensils', l: 'Kalorien am Vortag', g: x => { const d = addDays(x.s.d, -1); return isLogged(d) ? (dayTotals(d).kcal >= 0.95 * dayGoal(d) ? 'hi' : 'lo') : null; },
    names: { hi: 'Ziel erreicht', lo: 'weniger gegessen' }, ph: { hi: 'nach einem Tag mit genug Kalorien', lo: 'nach einem Tag mit weniger Kalorien' } },
];
const GS_FORM_MIN = 6;
function gsFactors(F) {
  return GS_FACTORS.map(fc => {
    const gr = {}; for (const x of F) { const g = fc.g(x); if (g != null) (gr[g] ||= []).push(x.f); }
    const gs = Object.keys(fc.names).filter(k => gr[k]?.length >= 3).map(k => ({ k, n: gr[k].length, m: avg(gr[k]), v: gsVar(gr[k]) }));
    if (gs.length < 2) return null;
    const hi = gs.reduce((a, b) => b.m > a.m ? b : a), lo = gs.reduce((a, b) => b.m < a.m ? b : a), diff = hi.m - lo.m;
    const se = Math.sqrt(hi.v / hi.n + lo.v / lo.n), sure = diff >= 0.015 && diff > 1.5 * se;
    return { fc, gs, hi, lo, diff, sure };
  }).filter(Boolean);
}
function gsFormSec(D) {
  const F = gsForm(D), head = secHead('sparkle', t('Was dich stark macht'), 'var(--p)', F.length >= GS_FORM_MIN ? `<span class="psec-r">${t('{n} Trainings', { n: F.length })}</span>` : '');
  if (F.length < GS_FORM_MIN) return `<section class="card psec" id="secGf">${head}
    <div class="mini-ring-row" style="margin-top:12px"><div class="ring">${ring(F.length, GS_FORM_MIN, 58, 6, 'var(--p)')}<div class="center"><b style="font-size:14px">${F.length}/${GS_FORM_MIN}</b></div></div>
    <p class="hint flush grow">${t('Bald erkennt FitScan, wann du am stärksten bist: morgens oder abends, nach wie vielen Ruhetagen und mit wie viel Protein und Kalorien am Vortag. Dafür braucht es ein paar Trainings mit wiederholten Übungen.')}</p></div></section>`;
  const fs = gsFactors(F), sure = fs.filter(x => x.sure).sort((a, b) => b.diff - a.diff);
  const phr = sure.map(x => t(x.fc.ph[x.hi.k])), join = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' ' + t('und') + ' ' + a.at(-1) : a[0];
  const top = sure.length ? `<div class="gs-form-top">${I('star')}<p>${t('Am stärksten bist du {x}.', { x: join(phr) })}</p></div>`
    : `<div class="gs-form-top calm">${I('check')}<p>${t('Deine Kraft ist erstaunlich gleichmäßig – Uhrzeit, Pausen und Essen machen bisher keinen klaren Unterschied.')}</p></div>`;
  const maxAbs = Math.max(0.02, ...fs.flatMap(x => x.gs.map(g => Math.abs(g.m))));
  const fac = fs.map(x => `<div class="gs-f${x.sure ? ' sure' : ''}"><div class="gs-f-h"><span class="gs-f-ic">${I(x.fc.ic)}</span><b>${t(x.fc.l)}</b><span class="grow"></span>${x.sure ? `<span class="pill good">+${de(x.diff * 100, 1)} %</span>` : `<span class="gs-f-no">${t('kein klarer Unterschied')}</span>`}</div>
    ${x.gs.map(g => { const w = Math.abs(g.m) / maxAbs * 50; return `<div class="gs-f-r${x.sure && g === x.hi ? ' best' : ''}"><span>${t(x.fc.names[g.k])} <small>${g.n}×</small></span><span class="gs-f-b"><i style="${g.m >= 0 ? 'left:50%' : `left:${(50 - w).toFixed(1)}%`};width:${w.toFixed(1)}%"></i></span><em>${gsPct(g.m)}</em></div>`; }).join('')}
    ${x.sure ? `<p>${gsCap(t('{a}: im Schnitt {x} stärker als {b}.', { a: t(x.fc.ph[x.hi.k]), x: de(x.diff * 100, 1) + ' %', b: t(x.fc.ph[x.lo.k]) }))}</p>` : ''}</div>`).join('');
  return `<section class="card psec" id="secGf">${head}${top}<div class="gs-fac">${fac}</div>
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary><p>${t('Jeder Top-Satz wird mit denselben Übungen in den Trainings davor und danach verglichen. So zählt nur deine Tagesform – nicht, dass du über die Wochen stärker wirst. Als klarer Unterschied gilt erst, was größer ist als die normale Schwankung (mindestens 1,5 % und je Gruppe 3 Trainings). Je mehr Trainings, desto sicherer.')}</p></details></section>`;
}

// ---------- Muscles over 8 weeks, and balance ----------
const GS_PUSH = ['chest', 'triceps', 'shoulders'], GS_PULL = ['back', 'biceps', 'traps'], GS_LEGS = ['quads', 'hams', 'glutes', 'calves', 'adductors', 'lowback'];
const GS_PULLX = new Set(['revfly', 'revfly_m', 'facepull']);
function gsBalance(D) {
  const from = addDays(today(), -27), o = { push: 0, pull: 0, upper: 0, legs: 0, quads: 0, post: 0 };
  for (const s of D.ss) if (s.d >= from) for (const en of s.ex) {
    const e = gx(en.x), n = en.sets.filter(isWork).length; if (!n) continue;
    const pull = GS_PULL.includes(e.mu) || GS_PULLX.has(en.x), push = !pull && GS_PUSH.includes(e.mu);
    if (push) o.push += n; if (pull) o.pull += n;
    if (GS_LEGS.includes(e.mu)) o.legs += n; else if (e.mu !== 'abs') o.upper += n;
    if (e.mu === 'quads') o.quads += n; if (['hams', 'glutes', 'lowback'].includes(e.mu)) o.post += n;
  }
  return o;
}
function gsMuscleSec(D) {
  const now = gsMon(today()), weeks = Array.from({ length: 8 }, (_, i) => addDays(now, (i - 7) * 7));
  const per = weeks.map(w => gxMuscleSets(w, addDays(w, 6))), base = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hams', 'glutes', 'calves', 'abs'];
  const keys = GX_MU.map(m => m[0]).filter(k => base.includes(k) || per.some(o => o[k] >= 4));
  const cell = (n, cur) => { const c = n >= 10 && n <= 20 ? 'ok' : n > 20 ? 'hi' : n >= 5 ? 'mid' : n > 0 ? 'lo' : ''; return `<i class="${c}${cur ? ' cur' : ''}">${n ? de(Math.round(n)) : ''}</i>`; };
  const grid = `<div class="gs-heat" style="--cols:${weeks.length}"><span></span>${weeks.map((w, i) => `<span class="gs-hw">${i === weeks.length - 1 ? t('jetzt') : i % 2 ? '' : fmtShort(w)}</span>`).join('')}
    ${keys.map(k => `<span class="gs-hm">${muName(k)}</span>${per.map((o, i) => cell(o[k], i === weeks.length - 1)).join('')}`).join('')}</div>`;
  // what is left out: little over the last 4 full weeks for a big muscle, while training regularly
  const full = per.slice(3, 7), wk = D.ss.filter(s => s.d >= weeks[3] && s.d < now).length / 4;
  const low = wk >= 1.5 ? base.filter(k => k !== 'abs' && avg(full.map(o => o[k])) < 4) : [];
  const b = gsBalance(D), tot = b.upper + b.legs, msgs = [];
  const bal = (l, a, r, bv, kind) => { const s = a + bv; if (!s) return ''; return `<div class="gs-bal ${kind}"><div class="gs-bal-h"><span>${l} <b>${de(a)}</b></span><span><b>${de(bv)}</b> ${r}</span></div><div class="gs-bal-b"><i style="width:${(a / s * 100).toFixed(1)}%"></i></div></div>`; };
  let bars = '', postLow = false;
  if (tot >= 12) {
    const pp = b.pull ? b.push / b.pull : 9, lg = b.legs / tot, qp = b.post ? b.quads / b.post : b.quads ? 9 : 1;
    const ppK = pp > 1.4 ? 'warn' : pp < 0.7 ? 'info' : 'ok', lgK = lg < 0.25 ? 'warn' : 'ok', qpK = b.quads + b.post >= 6 && qp > 2 ? 'warn' : 'ok';
    if (b.push + b.pull) bars += bal(t('Drücken'), b.push, t('Ziehen'), b.pull, ppK);
    bars += bal(t('Oberkörper'), b.upper, t('Beine'), b.legs, lgK);
    if (b.quads + b.post >= 6) bars += bal(t('Vorderseite'), b.quads, t('Rückseite'), b.post, qpK);
    if (ppK === 'warn') msgs.push(t('Du drückst deutlich mehr, als du ziehst. Mehr Rudern, Latzug oder Face Pulls gleichen das aus – gut für Haltung und Schultern.'));
    if (ppK === 'info') msgs.push(t('Du ziehst mehr, als du drückst – für die Haltung kein Problem, für eine kräftige Brust darf es etwas mehr Drücken sein.'));
    if (lgK === 'warn') msgs.push(t('Beine machen nur {p} % deiner Sätze aus – dabei sind sie die größte Muskelgruppe.', { p: de(lg * 100, 0) }));
    if (qpK === 'warn') postLow = true;
    if (qpK === 'warn') msgs.push(t('Die Oberschenkel-Vorderseite bekommt viel mehr als Beinbeuger und Po. Rumänisches Kreuzheben, Beinbeuger oder Hip Thrusts gleichen das aus.'));
    if (!msgs.length) msgs.push(t('Gut ausbalanciert – Drücken und Ziehen, Ober- und Unterkörper bekommen ähnlich viel.'));
  }
  const low2 = postLow ? low.filter(k => k !== 'hams' && k !== 'glutes') : low;
  const good = msgs.length === 1 && bars && !bars.includes(' warn') && !bars.includes(' info');
  if (low2.length) { if (good) msgs.pop(); msgs.push(t('Kaum trainiert: {m} (weniger als 4 Sätze pro Woche).', { m: low2.map(muName).join(', ') })); }
  return `<section class="card psec" id="secGb">${secHead('person', t('Muskeln & Balance'), 'var(--p)', `<span class="psec-r">${t('8 Wochen')}</span>`)}
    <p class="psec-meta">${t('Harte Sätze pro Woche · Hilfsmuskeln zählen halb')}</p>${grid}
    <div class="legend gs-heat-l"><span><i class="dot lo"></i>1–4</span><span><i class="dot mid"></i>5–9</span><span><i class="dot ok"></i>10–20</span><span><i class="dot hi"></i>${t('über 20')}</span></div>
    ${bars ? `<h4 class="gs-sub">${t('Balance')} <small>${t('letzte 4 Wochen')}</small></h4>${bars}` : ''}
    ${msgs.slice(0, 2).map(m => `<p class="hint">${m}</p>`).join('')}</section>`;
}

// ---------- Regularity: a calendar of the last 18 weeks ----------
function gsRegularSec(D) {
  const td = today(), now = gsMon(td), W = 18, start = addDays(now, -(W - 1) * 7), sets = {};
  for (const s of D.ss) if (s.d >= start) sets[s.d] = (sets[s.d] || 0) + gxSessionStats(s).sets;
  const lv = n => !n ? '' : n < 10 ? 'l1' : n < 18 ? 'l2' : n < 26 ? 'l3' : 'l4';
  let cells = ''; for (let i = 0; i < W * 7; i++) { const d = addDays(start, i); cells += `<i class="${d > td ? 'fut' : lv(sets[d])}${d === td ? ' td' : ''}" title="${fmtDate(d)}${sets[d] ? ' · ' + t('{n} Sätze', { n: sets[d] }) : ''}"></i>`; }
  const days = Array.from({ length: 7 }, (_, i) => new Date(addDays(now, i) + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'short' }).replace('.', ''));
  const st = gsStreaks(D), from12 = addDays(now, -77), n12 = D.ss.filter(s => s.d >= from12).length, w12 = Math.min(12, Math.max(1, Math.ceil((daysBetween(D.ss[0].d < from12 ? from12 : gsMon(D.ss[0].d), td) + 1) / 7)));
  const dow = [0, 0, 0, 0, 0, 0, 0]; for (const s of D.ss) dow[(new Date(s.d + 'T12:00:00').getDay() + 6) % 7]++;
  const fav = dow.indexOf(Math.max(...dow)), favName = new Date(addDays(now, fav) + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'long' });
  // the months along the top: at the first week that starts in a new month
  const months = Array.from({ length: W }, (_, i) => { const w = addDays(start, i * 7), p = addDays(w, -7); return i === 0 || w.slice(5, 7) !== p.slice(5, 7) ? new Date(w + 'T12:00:00').toLocaleDateString(LOC(), { month: 'short' }).replace('.', '') : ''; });
  return `<section class="card psec" id="secGr">${secHead('calendar', t('Regelmäßigkeit'), 'var(--acc)', st.cur > 1 ? `<span class="pill good">${I('flame')}${t('{n} Wochen in Folge', { n: st.cur })}</span>` : '')}
    <div class="gs-cal-w"><div class="gs-cal-d">${days.map((d, i) => `<span>${i % 2 ? '' : d}</span>`).join('')}</div>
      <div class="gs-cal-m"><div class="gs-cal-mo" style="--cols:${W}">${months.map(m => `<span>${m}</span>`).join('')}</div><div class="gs-cal" style="--cols:${W}">${cells}</div></div></div>
    <div class="legend gs-cal-l"><span>${t('weniger')}</span><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>${t('mehr Sätze')}</span></div>
    <div class="gx-stats">${stat(t('Ø pro Woche'), de(n12 / w12, 1), '', t('letzte {n} Wochen', { n: w12 }))}${stat(t('Längste Serie'), de(st.best), t(st.best === 1 ? 'Woche' : 'Wochen'))}${stat(t('Lieblingstag'), favName)}</div></section>`;
}
