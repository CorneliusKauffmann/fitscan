'use strict';
/* FitScan – progress: an overview, then weight, body fat, body measurements, nutrition, expenditure and water, each with its chart. */
// the tape measures: waist and hips for fat, the rest grows with muscle. The neck (third field 1) only serves the
// U.S. Navy body-fat formula: it is asked there and kept, but not shown among the measures.
const MEAS = [['waist', 'Taille'], ['hip', 'Hüfte'], ['chest', 'Brust'], ['shoulder', 'Schultern'], ['arm', 'Bizeps'], ['forearm', 'Unterarm'], ['thigh', 'Oberschenkel'], ['calf', 'Wade'], ['neck', 'Hals', 1], ['bf', 'Körperfett']];
const MEAS_TAPE = MEAS.filter(m => m[0] !== 'bf' && !m[2]);
const measUnit = k => k === 'bf' ? '%' : 'cm';
const METRICS = [['weight', 'Gewicht'], ['bf', 'Körperfett'], ['muscle', 'Muskelaufbau'], ['kcal', 'Kalorien'], ['tdee', 'Verbrauch'], ['macros', 'Makros'], ['protein', 'Protein'], ['weekly', 'Wochenschnitt'], ['meas', 'Körpermaße'], ['water', 'Wasser'], ['gym', 'Krafttraining']];
const RANGES = [[7, 'Letzte 7 Tage'], [30, 'Letzte 30 Tage'], [90, 'Letzte 90 Tage'], [365, 'Letztes Jahr']];
const RANGE_SHORT = { 7: '7 T', 30: '30 T', 90: '3 M', 365: '1 J' };
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// Body-fat history: every day with a value, oldest first.
const bfHistory = () => Object.keys(S.measures).filter(d => S.measures[d].bf != null).sort().map(d => ({ d, v: S.measures[d].bf, m: S.measures[d].bfm || '', ci: S.measures[d].bfci || null, ver: S.measures[d].bfv || 0, ai: S.measures[d].bfai || null }));
// Camera scans of the current model only (v5: each scan on its own, see bsObs; scans of model v4 were recomputed with
// it once, older ones used other formulas).
const bfCamScans = (hist = bfHistory()) => hist.filter(x => x.m === 'cam' && x.ver >= 5);
// How much the camera estimate changed, with a 95 % range for that change. A result can be several points off, but for
// one person it is off in about the same way every time; what varies from one result to the next is much smaller
// (simulated with BodyM's camera errors: about 0.5 points for men, 0.25 for women). If the person's own results
// scatter more, that is used.
// Compares the first scan with the latest one – each on its own, nothing averaged. With the AI view only scans of the
// same kind are compared (with or without it): the two see a person differently, and the AI's answers vary more.
function bfCamChange(hist = bfHistory()) {
  const g2 = bfCamScans(hist).at(-1), cam = bfCamScans(hist).filter(x => !!(x.ai?.w > 0) === !!(g2?.ai?.w > 0)); if (cam.length < 2) return null;
  const g1 = cam[0], rep = x => BA.repeat(BS.scanSd(S.profile?.sex), x.ai?.w > 0 ? x.ai : null);
  // own scatter from successive scans (a real change in between only makes this larger, never smaller)
  const diffs = cam.slice(1).map((x, i) => x.v - cam[i].v), own = cam.length >= 4 ? Math.sqrt(avg(diffs.map(x => x * x)) / 2) : 0;
  const sd = Math.max(rep(g1), rep(g2), own), delta = g2.v - g1.v, ci = 1.96 * sd * Math.SQRT2;
  return { delta, ci, from: g1.d, to: g2.d, n: cam.length, sure: Math.abs(delta) > ci };
}
const bfChangeText = ch => t('Kamera-Verlauf seit {d}: {x} % (± {ci})', { d: fmtShort(ch.from), x: signed(ch.delta, 1), ci: de(ch.ci, 1) }) + ' · '
  + t(ch.sure ? (ch.delta < 0 ? 'sicher gesunken' : 'sicher gestiegen') : 'noch innerhalb der Messschwankung');

// The page has four sub-tabs: an overview (where you stand now, one tile per topic), body (weight, body fat, the figure,
// measurements), nutrition (food, expenditure, water) and training. A tile opens its sub-tab at its section.
const PTABS = [['ov', 'Übersicht'], ['body', 'Körper'], ['food', 'Ernährung'], ['gym', 'Training']];
const PTAB_OF = { secW: 'body', secB: 'body', secBd: 'body', secM: 'body', secN: 'food', secE: 'food', secWa: 'food', secG: 'gym' };
const ptab = () => PTABS.some(([k]) => k === ui.ptab) ? ui.ptab : 'ov';
// Opens the progress page at a sub-tab (and scrolls to a section there).
function goProgress(tab, sec = null) {
  ui.ptab = tab; go('progress');
  if (sec) requestAnimationFrame(() => {
    const el = $('#' + sec); if (!el) return;
    // charts above it (and its own) are drawn first: drawing adds their controls, which would push the section down
    $$('#view [data-chart]').filter(s => s === el || el.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_PRECEDING).forEach(s => { chartIO?.unobserve(s); drawChart(s.dataset.chart); });
    const y = el.getBoundingClientRect().top + scrollY - ptabsBottom() - 8; window.scrollTo(0, Math.max(0, y)); });
}
// The bottom edge of the top bar plus the sticky sub-tabs: a section scrolled to starts below them.
const ptabsBottom = () => $('.ptabs')?.getBoundingClientRect().bottom ?? $('.topbar').getBoundingClientRect().bottom;
const charts = {};
let chartIO = null;
const CHART_DEF = { weight: { range: 90 }, bf: { range: 0, bfm: 'pct' }, meas: { range: 0, meas: 'waist' }, food: { range: 30, sub: 'kcal', type: 'line' }, tdee: { range: 90 }, water: { range: 30 }, gym: { range: 0, sub: 'idx' }, muscle: { range: 0 } };
const cstate = k => ui.charts[k] ||= { ...CHART_DEF[k] };
const secHead = (icon, title, color, right = '') => `<div class="psec-head"><h3 style="--sec-c:${color}">${I(icon)}<span>${title}</span></h3>${right}</div>`;
const chartHtml = () => `<div class="chartbox"><canvas role="img"></canvas></div>
  <div class="chart-foot"><p class="hint c-info"></p><div class="c-range"></div><div class="chart-opts c-opts"></div></div>`;
const addBtn = (id, label) => `<button class="round-btn fill" id="${id}" aria-label="${label}">${I('plus')}</button>`;
const countNum = (x, d = 0) => `<span data-count="${d ? r1(x) : Math.round(x)}"${d ? ` data-dec="${d}"` : ''}>${de(x, d)}</span>`;

function renderProgress(v) {
  for (const k in charts) { charts[k].destroy(); delete charts[k]; }
  chartIO?.disconnect();
  const ws = weightSeries(), last = ws.at(-1), rate = weeklyRate(ws), p = S.profile, wd = Object.keys(S.weights).sort();
  const { cur, prev } = insights(), bh = bfHistory(), lb = bh.at(-1), w = currentWeight(), est = estimateTDEE();
  gsData();   // the training numbers, once for the tile, the sections and the chart
  const tab = ptab();
  if (tab === 'ov' || tab === 'body') topAction(t('Wiegen'), () => weightSheet());
  if (!('ResizeObserver' in window)) requestAnimationFrame(() => document.documentElement.style.setProperty('--tbh', $('.topbar').getBoundingClientRect().height + 'px'));
  let html = `<div class="ptabs">${seg('pTabs', PTABS.map(([k, l]) => [k, t(l)]), tab, 'ptabs-seg')}</div>`;
  if (tab === 'ov') html += checkinDue() ? `<button class="card banner" id="ciOpen"><span class="banner-ic">${I('calendar')}</span><span class="grow"><b>${t('Kalorienziel prüfen')}</b><span class="sub">${t(S.goals.manual ? 'Was bewirkt dein Kalorienziel?' : 'Passt dein Ziel noch zu deinem Verbrauch?')}</span></span><span class="badge">${t('Fällig')}</span>${I('chevR', 'chev')}</button>` : '';
  if (tab === 'ov') html += overviewHtml({ ws, wd, last, rate, p, bh, lb, w, est, cur });
  if (tab === 'body') html += weightSec(ws, last, p, wd) + bfSec(bh, lb, w, p) + muSec() + BD.sec() + measSec();
  if (tab === 'food') {
    html += foodSec(cur, prev) + energySec(est);
    if (Object.values(S.water).some(x => x > 0)) html += `<section class="card psec" id="secWa" data-chart="water">${secHead('drop', t('Wasser'), 'var(--acc)')}${chartHtml()}</section>`;
  }
  if (tab === 'gym') html += gymSecs();
  v.innerHTML = html;
  gymBind(v); BD.bindSec(v);

  bindSeg(v, 'pTabs', k => { ui.ptab = k; window.scrollTo(0, 0); render(true); });
  const on = (id, fn) => { const b = $('#' + id, v); if (b) b.onclick = fn; };
  on('ciOpen', checkinSheet); on('wAdd', () => weightSheet()); on('bfAdd', () => bfAddSheet()); on('mAdd', () => measureSheet()); on('wAll', weighInsSheet); on('ovWeigh', () => weightSheet());
  $$('[data-go]', v).forEach(b => { b.onclick = () => goProgress(PTAB_OF[b.dataset.go] || 'ov', b.dataset.go); if (b.tagName !== 'BUTTON') b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.onclick(); } }; });
  $$('[data-meas]', v).forEach(b => b.onclick = () => { cstate('meas').meas = b.dataset.meas; $$('[data-meas]', v).forEach(x => x.classList.toggle('on', x === b)); drawChart('meas'); });
  if ($('#foodSub')) bindSeg(v, 'foodSub', s => { cstate('food').sub = s; drawChart('food'); });
  // A chart is drawn when its section comes near the screen: several at once would hold up the page.
  const secs = $$('[data-chart]', v);
  if ('IntersectionObserver' in window) {
    chartIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { chartIO.unobserve(e.target); drawChart(e.target.dataset.chart); } }), { rootMargin: '300px 0px' });
    secs.forEach(s => chartIO.observe(s));
  } else secs.forEach(s => drawChart(s.dataset.chart));
}

// Where you stand: the way to the goal weight on top, tiles with a small chart each, the last 7 days at a glance and
// what is going well. Every part opens its sub-tab at its section.
function overviewHtml({ ws, wd, last, rate, p, bh, lb, w, est, cur }) {
  const tile = (go, icon, color, label, val, unit, sub, cls = '', vis = '') => `<button class="card ov" data-go="${go}"><span class="ov-l" style="--ov-c:${color}">${I(icon)}${label}</span>
    <b class="ov-v">${val}${unit ? `<small>${unit}</small>` : ''}</b><span class="ov-s ${cls}">${sub}</span>${vis ? `<span class="ov-vis">${vis}</span>` : ''}</button>`;
  // body fat: the last measurements as a line
  const comp = lb && p && w ? bodyComp(lb.v, w, p.height) : null, bmiEst = !lb && p && w ? bfBMI(p, w) : null;
  const bfV = bh.slice(-12).map(x => x.v), bfDown = bfV.length > 1 && bfV.at(-1) < bfV[0];
  const bT = lb ? tile('secB', 'target', 'var(--p)', t('Körperfett'), countNum(lb.v, 1), '%', comp ? t('Fett {k} kg', { k: de(comp.fat, 1) }) : bfMethodName(lb), '', sparkline(bfV, { w: 140, h: 34, pad: 3, color: 'var(--p)', cls: 'ov-mini', dots: bfV.length < 6 }))
    : tile('secB', 'target', 'var(--p)', t('Körperfett'), bmiEst != null ? '≈ ' + de(bmiEst, 0) : '–', bmiEst != null ? '%' : '', t(bmiEst != null ? 'Nur aus BMI geschätzt' : 'Noch nicht gemessen'));
  // expenditure: intake against expenditure, or how far the measurement has come
  const f = !est && p ? computeGoals({ ...p, weight: w || p.weight }) : null, bal = est ? est.avgIn - est.tdee : 0, tp = est ? null : tdeeProgress();
  const meter = (k, c) => `<span class="ov-meter"><i style="width:${Math.round(Math.max(0, Math.min(1, k)) * 100)}%;background:${c}"></i></span>`;
  const eT = est ? tile('secE', 'flame', 'var(--flame)', t('Verbrauch'), countNum(est.tdee), 'kcal', Math.abs(bal) <= 50 ? t('Ausgeglichen') : t(bal < 0 ? 'Defizit {k} kcal/Tag' : 'Überschuss {k} kcal/Tag', { k: de(Math.abs(bal)) }), 'good', meter(est.avgIn / est.tdee, 'var(--flame)'))
    : tile('secE', 'flame', 'var(--flame)', t('Verbrauch'), f ? '≈ ' + de(f.tdee) : '–', f ? 'kcal' : '', t('Formel · {k}/14 Tage', { k: Math.min(14, tp.logged) }), '', meter(Math.min(14, tp.logged) / 14, 'var(--flame)'));
  // calories and protein: the last 7 days as bars, the days on target stand out
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
  const bars = (val, hit, goal, color) => { const v = days.map(val), mx = Math.max(goal, ...v.map(x => x || 0)) * 1.08 || 1;
    return `<span class="ov-bars" style="--bc:${color}">${v.map((x, i) => `<i class="${x == null ? 'none' : hit(days[i], x) ? 'hit' : ''}" style="height:${x == null ? 6 : Math.max(8, Math.round(x / mx * 100))}%"></i>`).join('')}<b style="bottom:${Math.round(goal / mx * 100)}%"></b></span>`; };
  const kc = d => isLogged(d) ? dayTotals(d).kcal : null, pr = d => isLogged(d) ? dayTotals(d).p : null, g = S.goals;
  const nT = tile('secN', 'utensils', 'var(--c)', t('Ernährung'), cur.n ? countNum(cur.kcal) : '–', cur.n ? 'kcal' : '', cur.n ? t('Ø letzte 7 Tage') : t('Noch nichts geloggt'), '',
    cur.n ? bars(kc, (d, x) => Math.abs(x - dayGoal(d)) <= dayGoal(d) * 0.1, g.kcal, 'var(--c)') : '');
  const pT = tile('secN', 'zap', 'var(--p)', t('Protein'), cur.n ? countNum(cur.p) : '–', cur.n ? 'g' : '', cur.n ? t('Ziel an {n} von {m} Tagen', { n: cur.ph, m: cur.n }) : t('Ziel {g} g', { g: de(g.p) }), cur.n && cur.ph >= cur.n * 0.7 ? 'good' : '',
    cur.n ? bars(pr, (d, x) => x >= g.p * 0.9, g.p, 'var(--p)') : '');
  return ovHero({ ws, wd, last, rate, p }) + `<div class="ov-grid">${bT}${eT}${nT}${pT}${gsTile()}</div>` + ovWeek(days) + ovHighlights({ ws, last, rate, p, cur, bh });
}

// The way to the goal weight: a ring for how much of it is done, where you are, the pace and when you get there at
// that pace, and the trend weight of the last 3 months.
function ovHero({ ws, wd, last, rate, p }) {
  if (!last) return `<div class="hero ovh empty"><div class="ovh-k">${t('Dein Weg')}</div><b class="ovh-t">${t('Wiege dich, um deinen Weg zu sehen')}</b>
    <p class="ovh-p">${t('Wiege dich morgens nach dem Aufstehen – FitScan glättet die Schwankungen zu einem Trend.')}</p><button class="ovh-btn" id="ovWeigh">${I('scale')}${t('Wiegen')}</button></div>`;
  const startW = S.weights[wd[0]], gw = +p?.goalWeight || null, left = gw ? gw - last.t : null, reached = gw && Math.abs(left) < 0.1;
  const prog = gw && Math.abs(startW - gw) >= 0.1 ? Math.max(0, Math.min(1, (startW - last.t) / (startW - gw))) : null, delta = last.t - startW;
  let eta = null;
  if (gw && !reached && rate != null && Math.abs(rate) >= 0.05 && Math.sign(rate) === Math.sign(left)) {
    const wk = Math.abs(left / rate); if (wk <= 104) eta = new Date(addDays(today(), Math.round(wk * 7)) + 'T12:00:00').toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
  }
  const center = prog != null ? `<span class="big" data-count="${Math.round(prog * 100)}">${Math.round(prog * 100)}</span><span class="sub">% ${t('geschafft')}</span>`
    : `<span class="big">${signed(delta, 1)}</span><span class="sub">${t('kg seit Start')}</span>`;
  const row = (k, v) => `<div class="hs"><span>${k}</span><b>${v}</b></div>`;
  const side = row(t('Jetzt'), `${de(last.t, 1)}<small>kg</small>`)
    + (gw ? row(t('Ziel'), `${de(gw, 1)}<small>kg</small>`) : row(t('Start'), `${de(startW, 1)}<small>kg</small>`))
    + (reached ? row(t('Status'), t('Ziel erreicht!')) : eta ? row(t('Ankunft'), `≈ ${eta}`) : rate != null ? row(t('Tempo'), `${signed(rate, 2)}<small>kg/${t('Woche')}</small>`) : '');
  const tr = ws.filter(x => x.d > addDays(today(), -90) && x.t != null), sp = tr.length > 1 ? sparkline(tr.map(x => x.t), { w: 320, h: 56, pad: 4, color: '#fff', cls: 'ovh-spark' }) : '';
  const pill = rate != null ? `<span class="ovh-pill">${I(rate < 0 ? 'trendDown' : 'trendUp')}${signed(rate, 2)} kg/${t('Woche')}</span>` : '';
  return `<div class="hero ovh" data-go="secW" role="button" tabindex="0"><div class="ovh-head"><span class="ovh-k">${t('Dein Weg')}</span>${pill}</div>
    <div class="hero-top"><div class="ring">${ring(prog ?? 1, 1, 112, 11, '#fff', { track: 'rgba(255,255,255,.22)', over: '#fff' })}<div class="center">${center}</div></div><div class="hero-side">${side}</div></div>
    ${sp ? `<div class="ovh-trend">${sp}<div class="ovh-ax"><span>${fmtShort(tr[0].d)}</span><span>${t('Trendgewicht')}</span><span>${t('Heute')}</span></div></div>` : ''}</div>`;
}

// The last 7 days: one small ring per day (calories against that day's goal), training and weigh-ins below it.
function ovWeek(days) {
  const ss = S.gym?.sessions || [], trained = d => ss.some(s => s.d === d) || (S.workouts[d] || []).length > 0;
  let logged = 0, hit = 0, tr = 0, pSum = 0;
  const cols = days.map(d => {
    const on = isLogged(d), tt = on ? dayTotals(d) : null, g = dayGoal(d), ok = on && Math.abs(tt.kcal - g) <= g * 0.1, wo = trained(d);
    if (on) { logged++; pSum += tt.p; } if (ok) hit++; if (wo) tr++;
    const wl = new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'short' }).replace('.', '').slice(0, 2);
    return `<div class="ow-d${d === today() ? ' now' : ''}"><span class="ow-l">${wl}</span><div class="ow-ring${ok ? ' ok' : ''}">${ring(on ? tt.kcal : 0, g, 38, 4.5, ok ? 'var(--good)' : 'var(--acc)', { over: ok ? 'var(--good)' : 'var(--flame)' })}${ok ? I('check') : ''}</div>
      <span class="ow-ic">${wo ? `<i class="ow-wo">${I('dumbbell')}</i>` : ''}${S.weights[d] != null ? '<i class="ow-w"></i>' : ''}</span></div>`;
  }).join('');
  const st = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  return `<section class="card ow" data-go="secN" role="button" tabindex="0"><div class="ow-head"><h3>${t('Letzte 7 Tage')}</h3><span class="ow-leg"><i class="ow-wo">${I('dumbbell')}</i>${t('Training')}<i class="ow-w"></i>${t('Gewogen')}</span></div>
    <div class="ow-days">${cols}</div>
    <div class="ow-stats">${st(`${logged}<small>/7</small>`, t('geloggt'))}${st(hit, t('im Ziel'))}${st(tr, t('Trainings'))}${st(logged ? de(pSum / logged) + '<small>g</small>' : '–', t('Ø Protein'))}</div></section>`;
}

// What is going well: up to three things from the data – a new record, weight moving towards the goal, protein,
// a streak.
function ovHighlights({ ws, last, rate, p, cur, bh }) {
  const out = [], add = (icon, color, title, sub, go) => out.push(`<button class="ovx-row" data-go="${go}"><span class="ovx-ic" style="--xc:${color}">${I(icon)}</span><span class="grow"><b>${title}</b><span>${sub}</span></span>${I('chevR', 'chev')}</button>`);
  const D = gsCache || gsData(), prs = D.ss.length ? gsPRs(D).filter(x => x.d > addDays(today(), -14)) : [];
  if (prs.length) add('star', 'var(--flame)', t('Neuer Rekord: {x}', { x: gxName(prs[0].id) }), prs.length > 1 ? t('{n} Rekorde in 2 Wochen', { n: prs.length }) : t('{v} kg geschätztes 1RM · {d}', { v: de(prs[0].v, 1), d: fmtShort(prs[0].d) }), 'secG');
  const goalDir = p?.goal === 'gain' ? 1 : p?.goal === 'maintain' ? 0 : -1, w28 = last ? trendAt(ws, addDays(today(), -28)) : null;
  if (last && w28 != null && goalDir && Math.sign(last.t - w28) === goalDir && Math.abs(last.t - w28) >= 0.3)
    add(goalDir < 0 ? 'trendDown' : 'trendUp', 'var(--acc)', t('{k} kg in 4 Wochen', { k: signed(last.t - w28, 1) }), t('Trendgewicht ohne Tagesschwankungen'), 'secW');
  const ch = bh.length > 1 ? bfCamChange(bh) : null;
  if (ch?.sure && ch.delta < 0) add('target', 'var(--p)', t('Körperfett {x} %', { x: signed(ch.delta, 1) }), t('sicher gesunken seit {d}', { d: fmtShort(ch.from) }), 'secB');
  if (cur.n >= 3 && cur.ph >= Math.max(3, cur.n - 1)) add('zap', 'var(--p)', t('Proteinziel an {n} von {m} Tagen', { n: cur.ph, m: cur.n }), t('Ø {g} g pro Tag', { g: de(cur.p) }), 'secN');
  const sk = D.ss.length ? gsStreaks(D) : null;
  if (sk?.cur >= 2) add('flame', 'var(--f)', t('{n} Wochen in Folge trainiert', { n: sk.cur }), sk.best > sk.cur ? t('Rekord: {n} Wochen', { n: sk.best }) : t('Deine längste Serie bisher'), 'secG');
  let run = 0; for (let d = isLogged(today()) ? today() : addDays(today(), -1); isLogged(d); d = addDays(d, -1)) run++;
  if (run >= 5) add('calendar', 'var(--c)', t('{n} Tage in Folge geloggt', { n: run }), t('Je lückenloser, desto genauer dein Verbrauch'), 'secN');
  return out.length ? `<section class="card ovx"><h3>${t('Highlights')}</h3>${out.slice(0, 3).join('')}</section>` : '';
}

function weightSec(ws, last, p, wd) {
  if (!last) return `<section class="card psec" id="secW">${secHead('scale', t('Gewicht'), 'var(--acc)', addBtn('wAdd', t('Wiegen')))}
    <p class="hint flush">${t('Wiege dich morgens nach dem Aufstehen – FitScan glättet die Schwankungen zu einem Trend.')}</p></section>`;
  const startW = S.weights[wd[0]], delta = last.t - startW, goalDir = p?.goal === 'gain' ? 1 : p?.goal === 'maintain' ? 0 : -1;
  const good = goalDir ? Math.sign(delta) === goalDir : Math.abs(delta) < 1;
  const gw = p?.goalWeight, prog = gw && startW !== gw ? Math.max(0, Math.min(1, (startW - last.t) / (startW - gw))) : null;
  return `<section class="card psec" id="secW" data-chart="weight">${secHead('scale', t('Gewicht'), 'var(--acc)', `<span class="c-head-opt"></span>${addBtn('wAdd', t('Wiegen'))}`)}
    <div class="metric-d">${Math.abs(delta) >= 0.05 ? `<span class="pill${good ? ' good' : ''}">${I(delta < 0 ? 'trendDown' : 'trendUp')}${signed(delta, 1)} kg ${t('seit {d}', { d: wd[0].slice(0, 4) === today().slice(0, 4) ? fmtShort(wd[0]) : fmtYearShort(wd[0]) })}</span>` : ''}</div>
    ${prog != null ? `<div class="goalbar"><div class="bar"><i style="width:${prog * 100}%"></i></div><div class="goalbar-l"><span>${t('Start')} <b>${de(startW, 1)}</b></span><span>${Math.abs(last.t - gw) < 0.1 ? t('Ziel erreicht!') : t('noch {k} kg', { k: de(Math.abs(last.t - gw), 1) })}</span><span>${t('Ziel')} <b>${de(gw, 1)}</b></span></div></div>` : ''}
    ${chartHtml()}
    <button class="psec-more" id="wAll"><span class="grow">${t('Alle Wiegungen')}</span><span class="sub">${de(wd.length)}</span>${I('chevR', 'chev')}</button></section>`;
}
function weighInsSheet() {
  const ws = weightSeries(), wd = Object.keys(S.weights).sort().reverse();
  openSheet(`${sheetHead(t('Alle Wiegungen'), t(wd.length === 1 ? '{n} Eintrag' : '{n} Einträge', { n: de(wd.length) }))}
    <div class="card list">${wd.map(d => `<button class="row-item" data-wd="${d}"><span class="grow">${fmtDate(d)}${d.slice(0, 4) !== today().slice(0, 4) ? ' ' + d.slice(0, 4) : ''}</span><span class="sub">${t('Trend')} ${de(trendAt(ws, d), 1)}</span><b class="row-val">${de(S.weights[d], 1)} kg</b></button>`).join('')}</div>`, sh => {
    $$('[data-wd]', sh).forEach(el => el.onclick = () => weightSheet(el.dataset.wd));
  });
}

function bfSec(bh, lb, w, p) {
  const add = addBtn('bfAdd', t('Körperfett messen'));
  if (!lb) return `<section class="card psec" id="secB">${secHead('target', t('Körperfett'), 'var(--p)', add)}
    <p class="hint flush">${t('Lass die KI schätzen oder miss mit dem Maßband – dann siehst du hier, wie dein Körperfett sinkt.')}</p></section>`;
  const fb = bh[0], comp = p && w ? bodyComp(lb.v, w, p.height) : null, ci = lb.ci, cam = bfCamChange(bh);
  const ch = cam || (bh.length > 1 ? { delta: lb.v - fb.v, from: fb.d, sure: true } : null);
  const chPill = ch && Math.abs(ch.delta) >= 0.1 ? `<span class="pill${!ch.sure ? '' : ch.delta < 0 ? ' good' : ' warn'}" title="${cam ? esc(bfChangeText(cam)) : ''}">${I(ch.delta < 0 ? 'trendDown' : 'trendUp')}${signed(ch.delta, 1)} % ${t('seit {d}', { d: fmtShort(ch.from) })}${ch.sure ? '' : ' · ' + t('Messschwankung')}</span>` : '';
  return `<section class="card psec" id="secB" data-chart="bf">${secHead('target', t('Körperfett'), 'var(--p)', add)}
    <p class="psec-meta">${bfMethodName(lb)}, ${fmtShort(lb.d)}${ci ? ` · ± ${de((ci[1] - ci[0]) / 2, 1)} %` : ''}${lb.ai?.str ? ` · ${t('Kraft eingerechnet')}` : ''}</p>
    <div class="metric-d">${chPill}${p ? `<span class="pill acc">${bfClass(lb.v, p.sex)}</span>` : ''}</div>
    ${comp ? `<div class="bf-split"><div class="bf-bar"><i style="width:${Math.min(100, Math.max(0, lb.v))}%"></i></div>
      <div class="bf-split-l"><span><i class="fat"></i>${t('Fett')} <b>${de(comp.fat, 1)} kg</b></span><span>${t('Mager')} <b>${de(comp.lean, 1)} kg</b><i class="lean"></i></span></div></div>` : ''}
    ${chartHtml()}</section>`;
}

// ---------- Muscle built: lean mass day by day ----------
// A Kalman smoother over the days with two states: lean mass L and the offset b of the strength estimate (technique
// and leverage make it run high or low for one person, about the same way all the time). Each day L may drift a
// little (sd 0.1 kg). A body-fat measurement gives L directly – trend weight × (1 − body fat), as exact as the
// measurement (its range; ±3 points are about ±2.5 kg). The logged strength gives L + b once a week (gxStrengthLean:
// the lean mass drug-free lifters that strong typically carry). So the measurements set the level and strength the
// shape between them; with strength only, the change still shows. A tape waist gives L + c
// through the DEXA-fitted waist model, c being the person's own offset from that model (learned from the body-fat
// measurements): so the waist tells between measurements whether the fat moved. Lean mass counts as muscle here – mostly it is,
// plus some water and glycogen that come with it. Smoothed back and forth (RTS), so a day also learns from later data.
let leanCache = null;
function leanModel() {
  const ws = weightSeries(); if (!ws.length || !S.profile?.height) return null;
  const bfd = Object.keys(S.measures).filter(d => S.measures[d].bf != null).sort(), ss = S.gym?.sessions || [];
  // the tape waist of every day it was measured (on body-fat days it teaches the person's own offset c)
  const wsd = typeof BS === 'object' && S.profile.age ? Object.keys(S.measures).filter(d => S.measures[d].waist >= 40 && S.measures[d].waist <= 200).sort() : [];
  const key = [ws.length, ws.at(-1).t, bfd.map(d => d + S.measures[d].bf).join(), wsd.map(d => d + S.measures[d].waist).join(), ss.length, ss.at(-1)?.d, !!S.settings.bsSport, today()].join('|');
  if (leanCache?.key === key) return leanCache.m;
  const end = today(), wAt = d => trendAt(ws, d) ?? currentWeight(), sport = !!S.settings.bsSport, wset = new Set(wsd);
  const gd = ss.map(s => s.d).sort(), start = [bfd[0], gd[0], wsd[0]].filter(Boolean).map(d => d < ws[0].d ? ws[0].d : d).sort()[0];
  if (!start || start > end) return (leanCache = { key, m: null }).m;
  const days = []; for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  const obs = days.map((d, i) => {
    const o = [], m = S.measures[d], w = wAt(d);
    if (m?.bf != null && w) { const ci = m.bfci, sbf = ci ? Math.max(1.5, (ci[1] - ci[0]) / 3) : 3; o.push({ h: [1, 0, 0], y: w * (1 - m.bf / 100), r: (w * sbf / 100) ** 2 }); }
    if (wset.has(d) && w) {
      // the DEXA-fitted waist model (bodyscan.js) at this weight; the tape is good to about 1.5 % of the waist. A body fat
      // from the same tape (U.S. Navy) already carries part of it: that waist counts half as much.
      const e = BS.fromWaist(S.profile, w, m.waist, { sport }), k = m.bf != null && m.bfm === 'tape' ? 2 : 1;
      if (e) o.push({ h: [1, 0, 1], y: w * (1 - e.bf / 100), r: k * Math.max(0.5, w * Math.abs(e.slope) * 0.015 / 100) ** 2, t: 1 });
    }
    if ((days.length - 1 - i) % 7 === 0) { const sl = typeof gxStrengthLean === 'function' ? gxStrengthLean(d, w) : null; if (sl) o.push({ h: [1, 1, 0], y: sl.lean, r: 1.5 ** 2, s: 1 }); }
    return o;
  });
  if (!obs.some(o => o.length)) return (leanCache = { key, m: null }).m;
  // start: the first body fat if there is one, else the strength estimate, else the waist, else 20 % body fat – all very unsure
  const f0 = bfd.find(d => d >= start), w0 = wAt(start);
  let x = [f0 ? wAt(f0) * (1 - S.measures[f0].bf / 100) : (obs.flat().find(o => o.s)?.y ?? obs.flat().find(o => o.t)?.y ?? w0 * 0.8), 0, 0];
  let P = [[25, 0, 0], [0, 16, 0], [0, 0, (w0 * 0.05) ** 2]];
  const q = [0.01, 0, 0.002], xf = [], Pf = [], xp = [], Pp = [];
  days.forEach((d, i) => {
    if (i) P = P.map((r, a) => r.map((v, c) => a === c ? v + q[a] : v));
    xp.push([...x]); Pp.push(P.map(r => [...r]));
    for (const o of obs[i]) {
      const Ph = P.map(r => r.reduce((s, v, c) => s + v * o.h[c], 0)), s0 = o.h.reduce((s, h, a) => s + h * Ph[a], 0), e = o.y - o.h.reduce((s, h, a) => s + h * x[a], 0);
      // a waist far off what everything else says (measured at another spot, a bloated day) counts less
      let r = o.r; const z = e / Math.sqrt(s0 + r); if (o.t && Math.abs(z) > 3) r = (s0 + r) * (z / 3) ** 2 - s0;
      const s = s0 + r;
      x = x.map((v, a) => v + Ph[a] / s * e);
      P = P.map((row, a) => row.map((v, c) => v - Ph[a] * Ph[c] / s));
    }
    xf.push([...x]); Pf.push(P.map(r => [...r]));
  });
  // RTS smoother (the state does not move on its own: F = identity)
  const xs = xf.map(v => [...v]);
  for (let i = days.length - 2; i >= 0; i--) {
    const Bi = minv(Pp[i + 1]); if (!Bi) continue;
    const C = Pf[i].map(r => Bi[0].map((_, c) => r.reduce((s, v, k) => s + v * Bi[k][c], 0)));
    const dx = xs[i + 1].map((v, a) => v - xp[i + 1][a]);
    xs[i] = xf[i].map((v, a) => v + C[a].reduce((s, c, k) => s + c * dx[k], 0));
  }
  const lean = {}, fat = {}; days.forEach((d, i) => { const w = wAt(d); lean[d] = Math.min(xs[i][0], w); fat[d] = w - lean[d]; });
  return (leanCache = { key, m: { start, days, lean, fat, bf: bfd.filter(d => d >= start), strength: obs.some(o => o.some(x => x.s)), waist: obs.filter(o => o.some(x => x.t)).length } }).m;
}
// inverse of a small matrix (Gauss-Jordan); null if it has none
function minv(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const v = M[c][c]; if (!v) return null; M[c] = M[c].map(x => x / v);
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; M[r] = M[r].map((x, j) => x - f * M[c][j]); }
  }
  return M.map(r => r.slice(n));
}
// The section: how much muscle since a day, the line below shows it day by day (drawChart 'muscle')
function muSec() {
  const M = leanModel(), head = secHead('dumbbell', t('Muskelaufbau'), 'var(--f)');
  if (!M || M.days.length < 14) return `<section class="card psec" id="secMu">${head}<p class="hint flush">${t('Sobald du ein paar Wochen trainierst oder dein Körperfett misst, schätzt FitScan hier, wie viele Kilo Muskeln du aufbaust – Tag für Tag.')}</p></section>`;
  const w = currentWeight() || 80;
  return `<section class="card psec" id="secMu" data-chart="muscle">${head}
    <p class="mu-top"></p>${chartHtml()}
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>
      <p>${t('FitScan verbindet Tag für Tag drei Dinge: dein Trendgewicht, deine Körperfett-Messungen und deine Kraft. Aus Gewicht und Körperfett ergibt sich die Magermasse – so genau wie die Messung: ±3 Prozentpunkte sind bei dir etwa ±{k} kg. Wer stärker wird, baut in aller Regel Muskeln auf; die Kraft bestimmt deshalb den Verlauf zwischen den Messungen, die Messungen die Höhe.', { k: de(w * 0.03, 1) })}</p>
      ${M.waist ? `<p>${t('Misst du zwischendurch deine Taille, fließt sie mit ein: Steigt dein Gewicht, während die Taille gleich bleibt, ist es eher Muskel – wächst sie mit, eher Fett.')}</p>` : ''}
      <p>${t('Gezählt wird die Magermasse: vor allem Muskeln, dazu etwas Wasser und Glykogen, die mitwachsen. In den ersten Monaten wächst die Kraft schneller als die Muskeln – dann schätzt FitScan eher etwas zu viel. Die Punkte im Diagramm sind deine Körperfett-Messungen.')}</p></details></section>`;
}

// Body measurements: the latest value of each, tapping one shows it in the chart. Body fat has its own section.
function measSec() {
  const md = Object.keys(S.measures).filter(d => MEAS_TAPE.some(([k]) => S.measures[d][k] != null)).sort(), add = addBtn('mAdd', t('Messen'));
  if (!md.length) return `<section class="card psec" id="secM">${secHead('ruler', t('Körpermaße'), 'var(--f)', add)}
    <p class="hint flush">${t('Taille, Hüfte, Brust & Co. zeigen Fortschritt, den die Waage nicht sieht.')}</p></section>`;
  const vals = MEAS_TAPE.map(([k, l]) => { const ds = md.filter(d => S.measures[d][k] != null); return ds.length ? { k, l, v: S.measures[ds.at(-1)][k], dl: ds.length > 1 ? S.measures[ds.at(-1)][k] - S.measures[ds[0]][k] : null } : null; }).filter(Boolean);
  const C = cstate('meas'); if (!vals.some(x => x.k === C.meas)) C.meas = vals[0].k;
  return `<section class="card psec" id="secM" data-chart="meas">${secHead('ruler', t('Körpermaße'), 'var(--f)', add)}
    <p class="psec-meta">${t('Zuletzt {a}', { a: fmtDate(md.at(-1)) })}</p>
    <div class="meas-tiles">${vals.map(x => `<button class="meas-t${x.k === C.meas ? ' on' : ''}" data-meas="${x.k}"><span>${t(x.l)}</span><b>${de(x.v, 1)}<small>cm</small></b><em>${x.dl != null ? signed(x.dl, 1) + ' cm' : '&nbsp;'}</em></button>`).join('')}</div>
    ${chartHtml()}
    <details class="explain"><summary>${t('Wofür nutzt FitScan die Maße?')}</summary>
      <p>${t('Die Taille zeigt am besten, ob Fett weggeht oder dazukommt. Zwischen zwei Körperfett-Messungen rechnet FitScan sie in deinen Muskelaufbau ein: Steigt dein Gewicht, während die Taille gleich bleibt, ist es eher Muskel – wächst sie mit, eher Fett.')}</p>
      <p>${t('Brust, Schultern, Arme und Beine wachsen mit den Muskeln, aber auch mit Fett. Bleibt die Taille dabei gleich, ist mehr Umfang dort ein gutes Zeichen. Alle Maße bekommt außerdem die KI-Körperfettschätzung.')}</p>
      <p>${t('Den Hals braucht nur die Körperfett-Formel der US-Marine – du gibst ihn dort ein.')}</p></details></section>`;
}

function foodSec(cur, prev) {
  const dk = cur.kcal - prev.kcal, C = cstate('food');
  if (!Object.keys(S.entries).some(isLogged)) return `<section class="card psec" id="secN">${secHead('utensils', t('Ernährung'), 'var(--c)')}
    <p class="hint flush">${t('Sobald du Mahlzeiten einträgst, siehst du hier Kalorien, Protein und Makros im Verlauf.')}</p></section>`;
  return `<section class="card psec" id="secN" data-chart="food">${secHead('utensils', t('Ernährung'), 'var(--c)', '<span class="c-head-opt"></span>')}
    <p class="psec-meta">${t('Letzte 7 Tage')} · ${t('{n} von 7 Tagen geloggt', { n: cur.n })}</p>
    <div class="grid2 gap pc-stats psec-stats">
      ${stat(t('Ø Kalorien'), cur.n ? de(cur.kcal) : '–', cur.n ? 'kcal' : '', prev.n && cur.n ? t('{d} vs. Vorwoche', { d: signed(dk) }) : t('Ziel {g}', { g: de(S.goals.kcal) }))}
      ${stat(t('Ø Protein'), cur.n ? r0(cur.p) : '–', cur.n ? 'g' : '', t('Ziel {g} g', { g: S.goals.p }))}
      ${stat(t('Im Zielbereich'), `${cur.adh}/${cur.n}`, '', t('Tage ±10 % vom Kalorienziel'))}
      ${stat(t('Proteinziel erreicht'), `${cur.ph}/${cur.n}`, '', t('Tage · Serie {s}', { s: streak() }))}</div>
    ${seg('foodSub', [['kcal', t('Kalorien')], ['protein', t('Protein')], ['macros', t('Makros')]], C.sub, 'sm psec-seg')}
    ${chartHtml()}</section>`;
}

// The + on the body-fat card: estimate with the camera or measure (tape, caliper, scale …).
function bfAddSheet() {
  openSheet(`${sheetHead(t('Körperfett messen'), t('Wie möchtest du messen?'))}
    <div class="card list wrap">${navRow('bfaCam', 'sparkle', t('KI-Analyse'), t('Drei Fotos – etwa 1 Minute'))}
      ${navRow('bfaTape', 'ruler', t('Messen'), t('Maßband, Hautfaltenzange, Waage oder Wert eintragen'))}</div>`, sh => {
    $('#bfaCam', sh).onclick = () => { closeSheet(); setTimeout(() => bfCamera(), 220); };
    $('#bfaTape', sh).onclick = () => bodyFatSheet();
  });
}

// Expenditure: measured (with its uncertainty), split into resting rate and activity, against what was eaten, and how
// it developed. Until there is enough data: how far along it is, and the formula.
function energySec(est) {
  const rr = restingRate(), p = S.profile, head = secHead('flame', t('Verbrauch'), 'var(--flame)');
  if (!est) {
    const pr = tdeeProgress(), f = p ? computeGoals({ ...p, weight: currentWeight() || p.weight }) : null, k = Math.min(pr.logged, pr.need);
    return `<section class="card psec" id="secE">${head}
      <div class="mini-ring-row" style="margin-top:12px"><div class="ring">${ring(k, pr.need, 64, 7, 'var(--flame)')}<div class="center"><b style="font-size:15px">${k}/${pr.need}</b></div></div>
      <p class="hint flush grow">${t('Logge etwa zwei Wochen lang dein Essen und wiege dich regelmäßig. Dann berechnet FitScan aus deinen echten Daten, wie viel du wirklich verbrauchst – genauer als jede Formel.')}</p></div>
      ${f ? `<div class="grid2" style="margin-top:16px">${stat(t('Grundumsatz (Formel)'), de(f.bmr), 'kcal')}${stat(t('Gesamt (Formel)'), '≈ ' + de(f.tdee), 'kcal')}</div>` : ''}</section>`;
  }
  const bmr = rr ? Math.min(rr.kcal, est.tdee) : null, act = bmr != null ? est.tdee - bmr : null, max = Math.max(est.tdee, est.avgIn) || 1, bal = est.avgIn - est.tdee;
  const pct = x => (Math.max(0, x) / max * 100).toFixed(1) + '%';
  return `<section class="card psec metric" id="secE" data-chart="tdee">${head}
    <div class="metric-v"><span data-count="${est.tdee}">${de(est.tdee)}</span><small>kcal</small><span class="pm">± ${de(Math.round(1.645 * est.se / 10) * 10)}</span></div>
    <div class="metric-d"><span class="pill acc">${t('gemessen aus {n} Tagen', { n: est.N })}</span><span class="pill">${t('90 %-Bereich {a}–{b}', { a: de(est.lo), b: de(est.hi) })}</span></div>
    <div class="energy">
      ${bmr != null ? `<div class="en-row"><span>${t('Verbrauch')}</span><div class="en-bar"><i style="width:${pct(bmr)};background:var(--acc)"></i><i style="width:${pct(act)};background:var(--acc2);opacity:.55"></i></div><b>${de(est.tdee)}</b></div>` : ''}
      <div class="en-row"><span>${t('Gegessen (Ø)')}</span><div class="en-bar"><i style="width:${pct(est.avgIn)};background:var(--c)"></i></div><b>${de(est.avgIn)}</b></div>
      ${bmr != null ? `<div class="legend" style="margin-top:2px"><span><i class="dot" style="background:var(--acc)"></i>${t('Grundumsatz')} <b>${de(bmr)}</b></span><span><i class="dot" style="background:var(--acc2);opacity:.55"></i>${t('Alltag & Sport')} <b>${de(act)}</b></span></div>` : ''}
    </div>
    <div class="metric-d" style="margin-top:12px"><span class="pill ${bal < -50 ? 'good' : bal > 50 ? 'warn' : ''}">${Math.abs(bal) <= 50 ? t('Ausgeglichen – Gewicht stabil') : t(bal < 0 ? 'Defizit {k} kcal/Tag ≈ {r} kg/Woche' : 'Überschuss {k} kcal/Tag ≈ {r} kg/Woche', { k: de(Math.abs(bal)), r: signed(bal * 7 / 7700, 2) })}</span></div>
    ${chartHtml()}
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>
      <p>${t('In den letzten {n} Tagen hast du im Schnitt {i} kcal gegessen ({l} Tage geloggt) und dein Gewicht hat sich um {c} kg verändert ({w} Wiegungen, Ausgleichsgerade durch alle Werte). 1 kg Körpermasse entspricht etwa 7.700 kcal. Verbrauch = Aufnahme − gespeicherte Energie.', { n: est.N, i: de(est.avgIn), l: est.logged, c: signed(est.change, 2), w: est.weighed })}</p>
      <p>${rr?.how === 'lean' ? t('Der Grundumsatz (Ruhe, Katch-McArdle) stammt aus deiner Magermasse – dafür nutzt FitScan deinen Körperfettwert.') : t('Der Grundumsatz (Ruhe) ist mit der Mifflin-St-Jeor-Formel geschätzt. Mit einem Körperfettwert wird er genauer.')} ${t('Der Bereich wird enger, je länger und regelmäßiger du loggst und dich wiegst.')}</p></details>
  </section>`;
}

// The options of one chart: the average at the top right (a view setting), the rest below the chart.
function chartOptions(key, root) {
  const C = cstate(key), el = $('.c-opts', root), head = $('.c-head-opt', root);
  const sel = (id, opts, val, label = '') => `<select class="mini-select" id="${key}-${id}"${label ? ` aria-label="${label}"` : ''}>${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const avgPick = s => sel('avg', AVGS.map(([k]) => [k, k ? t('Ø {n} Tage', { n: k }) : t('Ø aus')]), chartAvg(s), t('Durchschnitt'));
  let top = '', bottom = '';
  if (key === 'weight') { top = avgPick('chartAvg'); if (hasBf()) bottom = `<button class="opt-chip${S.settings.chartLean ? ' on' : ''}" id="weight-lean" aria-pressed="${!!S.settings.chartLean}"><i></i>${t('Magermasse')}</button>`; }
  if (key === 'food' && C.sub !== 'macros') {
    if (!(C.sub === 'kcal' && C.type === 'week')) top = avgPick('chartAvgFood');
    bottom = sel('type', [['line', t('Linie')], ['bar', t('Balken')], ...(C.sub === 'kcal' ? [['week', t('Pro Woche')]] : [])], C.sub !== 'kcal' && C.type === 'week' ? 'line' : C.type);
  }
  if (key === 'gym' && (C.sub || 'idx') === 'idx' && Object.keys(S.weights).length) bottom = `<button class="opt-chip${S.settings.chartGymBw ? ' on' : ''}" id="gym-bw" aria-pressed="${!!S.settings.chartGymBw}"><i></i>${t('Körpergewicht')}</button>`;
  if (key === 'muscle') { const f = muFrom(chartFirstDay('muscle')); bottom = `<label class="opt-chip mu-from${f ? ' on' : ''}">${I('calendar')}${f ? t('Ab {d}', { d: fmtShort(f) }) : t('Ab Datum')}<input type="date" id="muscle-from" value="${f || ''}" min="${chartFirstDay('muscle') || ''}" max="${today()}" aria-label="${t('Ab Datum')}"></label>`; }
  if (key === 'bf') bottom = sel('bfm', [['pct', t('Körperfett in %')], ['mass', t('Fett- & Magermasse')]], C.bfm || 'pct');
  if (head) head.innerHTML = top; if (el) el.innerHTML = bottom;
  const on = (id, ev, fn) => { const x = $(`#${key}-${id}`, root); if (x) x[ev] = fn; };
  on('type', 'onchange', e => { C.type = e.target.value; drawChart(key); });
  on('avg', 'onchange', e => { S.settings[key === 'food' ? 'chartAvgFood' : 'chartAvg'] = +e.target.value; save(); drawChart(key); });
  on('bfm', 'onchange', e => { C.bfm = e.target.value; drawChart(key); });
  on('lean', 'onclick', () => { S.settings.chartLean = !S.settings.chartLean; save(); drawChart(key); });
  on('from', 'onchange', e => { if (e.target.value) S.settings.muFrom = e.target.value; else delete S.settings.muFrom; save(); drawChart(key); });
  on('bw', 'onclick', () => { S.settings.chartGymBw = !S.settings.chartGymBw; save(); drawChart(key); });
}
const hasBf = () => Object.values(S.measures).some(m => m.bf != null);
// the own start day of the muscle chart (kept), if it lies within the data
const muFrom = first => { const f = S.settings.muFrom; return f && first && f >= first && f < today() ? f : null; };
const AVGS = [[0, 'Aus'], [7, '7 T'], [14, '14 T'], [30, '30 T']];
const chartAvg = (s = 'chartAvg') => AVGS.some(([k]) => k === S.settings[s]) ? S.settings[s] : 0;
// The average over n days, centred on each day (the window shrinks at the edges), so the line runs through the middle
// of the points instead of trailing behind them. Days between two values (up to 3 weeks apart) count with the straight
// line between them: weighed once a week, "7 days" still means 7 days and not just one weigh-in. get(d) gives the value or null.
function movingAvg(days, n, get) {
  if (!days.length) return [];
  const h = Math.floor(n / 2), from = addDays(days[0], -h - 21), to = days.at(-1), ds = [], v = {};
  for (let d = from; d <= to; d = addDays(d, 1)) ds.push(d);
  // daily values: the measured ones, straight lines in between
  let last = null;
  ds.forEach((d, i) => { const y = get(d); if (y == null) return; v[d] = y;
    if (last != null && i - last > 1 && i - last <= 21) for (let k = last + 1; k < i; k++) v[ds[k]] = v[ds[last]] + (y - v[ds[last]]) * (k - last) / (i - last);
    last = i; });
  return days.map(d => { if (v[d] == null) return null; let s = 0, c = 0; for (let i = -h; i <= n - 1 - h; i++) { const y = v[addDays(d, i)]; if (y != null) { s += y; c++; } } return s / c; });
}
// The first day with data for a chart: it starts there, never with empty weeks before.
function chartFirstDay(metric) {
  const first = a => a.filter(Boolean).sort()[0] || null, logged = () => first(Object.keys(S.entries).filter(isLogged));
  if (metric === 'weight') return first(Object.keys(S.weights));
  if (metric === 'bf') return first(Object.keys(S.measures).filter(d => S.measures[d].bf != null));
  if (metric === 'meas') return first(Object.keys(S.measures).filter(d => S.measures[d][cstate('meas').meas] != null));
  if (metric === 'water') return first(Object.keys(S.water).filter(d => S.water[d] > 0));
  if (metric === 'gym') return first((S.gym?.sessions || []).map(s => s.d));
  if (metric === 'muscle') return leanModel()?.start || null;
  if (metric === 'tdee') { const a = logged(), b = first(Object.keys(S.weights)); return a && b ? (a > b ? a : b) : null; }   // needs both
  return logged();
}
// The period pick below the chart: only periods shorter than the data there is, plus "since the start". With data of a
// few days only, there is nothing to pick.
const fmtYearShort = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { day: 'numeric', month: 'numeric', year: '2-digit' });
function chartRange(key, root, first, end) {
  const C = cstate(key), span = first ? daysBetween(first, end) + 1 : 0, avail = RANGES.filter(([k]) => k < span && !((key === 'gym' || key === 'muscle') && k < 30));
  const range = avail.some(([k]) => k === C.range) ? C.range : 0, el = $('.c-range', root);
  if (el) {
    const own = key === 'muscle' && muFrom(first);
    el.innerHTML = first && avail.length ? seg(key + '-range', [...avail.map(([k]) => [k, t(RANGE_SHORT[k])]), [0, t('Seit Anfang')]], own ? -1 : range, 'sm range-seg') : '';
    const s = $(`#${key}-range`, el); if (s) { s.setAttribute('aria-label', t('Zeitraum')); bindSeg(el, key + '-range', x => { C.range = +x; if (key === 'muscle') { delete S.settings.muFrom; save(); } drawChart(key); }); }
  }
  return range;
}
function drawChart(key) {
  const root = $(`[data-chart="${key}"]`), cv = root && $('canvas', root); if (!cv) return;
  charts[key]?.destroy(); delete charts[key]; chartOptions(key, root);
  const C = cstate(key), metric = key === 'food' ? (C.sub === 'kcal' && C.type === 'week' ? 'weekly' : C.sub) : key;
  // from the first day with data (no data yet: the last 7 days, empty)
  const end = today(), fd = chartFirstDay(metric), has = fd && fd <= end, first = has ? fd : addDays(end, -6), range = chartRange(key, root, has ? fd : null, end);
  let start = range ? addDays(end, -range + 1) : first; if (start < first) start = first;
  if (key === 'muscle' && muFrom(first)) start = muFrom(first);
  const days = []; for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  const col = { mut: css('--mut'), mut2: css('--mut2'), line: css('--line'), ink: css('--txt'), acc: css('--acc'), p: css('--p'), c: css('--c'), f: css('--f'), surf: css('--fill'), bg: css('--bg') };
  const fade = c => { const g = cv.getContext('2d').createLinearGradient(0, 0, 0, 240); g.addColorStop(0, c + '30'); g.addColorStop(1, c + '00'); return g; };
  const goalLine = (val, label = 'Ziel') => ({ type: 'line', label: t(label), data: days.map(() => val), borderColor: col.mut2, borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0 });
  const tot = {}; const totals = d => tot[d] ||= dayTotals(d);
  const long = days.length > 270, monthYear = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { month: 'short', year: '2-digit' });
  let datasets = [], labels = days.map(long ? monthYear : fmtShort), info = '', stacked = false, unit = '', dec = 0, byDay = true, yLim = null, y2Lim = null, zero = null, y2Col = col.f;
  if (metric === 'weight') {
    // every weigh-in, joined by a line; the average on top when picked (then the weigh-ins step back)
    const raw = days.map(d => S.weights[d] ?? null), n = raw.filter(x => x != null).length, a = chartAvg(), dot = n > 150 ? 0 : n > 60 ? 2 : 3;
    datasets = [{ type: 'line', label: t('Gewicht'), data: raw, order: 2, borderColor: a ? col.mut2 : col.acc, backgroundColor: a ? col.mut2 : fade(col.acc), fill: !a, borderWidth: a ? 1.25 : 2.25,
      pointRadius: a ? Math.min(dot, 2) : dot, pointBackgroundColor: a ? col.mut2 : col.acc, pointBorderWidth: 0, pointHoverRadius: 5, tension: 0, spanGaps: true }];
    if (a) datasets.push({ type: 'line', label: t('Ø {n} Tage', { n: a }), data: movingAvg(days, a, d => S.weights[d] ?? null).map(x => x == null ? null : r1(x)), order: 1, borderColor: col.acc, backgroundColor: fade(col.acc), fill: true, borderWidth: 3, pointRadius: 0, pointHoverRadius: 4, tension: .3, spanGaps: true });
    const vals = raw.filter(x => x != null); unit = 'kg'; dec = 1;
    info = vals.length ? t('Min {a} · Max {b} kg · {n} Wiegungen', { a: de(Math.min(...vals), 1), b: de(Math.max(...vals), 1), n: vals.length }) + (range ? '' : ' · ' + t('seit {d}', { d: fmtYearShort(days[0]) })) : t('Noch keine Gewichtsdaten in diesem Zeitraum.');
    // Lean mass on each body-fat day: trend weight × (1 − body fat). Its own axis on the right, but with the same kg per
    // step as the weight on the left, so one kilo of muscle looks as big as one kilo on the scale.
    if (S.settings.chartLean && hasBf()) {
      const ws = weightSeries(), wAt = d => trendAt(ws, d) ?? S.weights[d] ?? currentWeight();
      const lean = days.map(d => { const b = S.measures[d]?.bf, w = b != null ? wAt(d) : null; return w ? r1(w * (1 - b / 100)) : null; }), lv = lean.filter(x => x != null);
      if (lv.length) {
        datasets.push({ type: 'line', label: t('Magermasse'), data: lean, order: 0, yAxisID: 'y2', borderColor: col.f, backgroundColor: col.f, borderWidth: 2.5, tension: 0,
          pointRadius: long ? 3 : 4, pointHoverRadius: 6, pointBorderColor: css('--card'), pointBorderWidth: long ? 1 : 1.5, spanGaps: true });
        const wv = datasets.flatMap(x => x.yAxisID ? [] : x.data).filter(x => x != null);
        const span = (a) => Math.max(...a) - Math.min(...a), mid = a => (Math.max(...a) + Math.min(...a)) / 2;
        const half = (Math.max(span(wv.length ? wv : lv), span(lv)) * 1.15 + 1.5) / 2, wm = wv.length ? mid(wv) : mid(lv);
        yLim = { min: Math.floor(wm - half), max: Math.ceil(wm + half) };
        const R = yLim.max - yLim.min, l0 = Math.round(mid(lv) - R / 2); y2Lim = { min: l0, max: l0 + R };
        const lb = lean.findIndex(x => x != null), dl = lv.at(-1) - lv[0];
        info += ' · ' + (lv.length > 1 ? t('Magermasse {v} kg ({d} kg seit {date})', { v: de(lv.at(-1), 1), d: signed(dl, 1), date: fmtShort(days[lb]) }) : t('Magermasse {v} kg', { v: de(lv[0], 1) }));
      } else info += ' · ' + t('Keine Körperfettmessung in diesem Zeitraum.');
    }
  } else if (metric === 'bf') {
    // Body fat: % with the camera's confidence band, or fat vs. lean mass in kg (is the loss fat or muscle?)
    const ws = weightSeries(), bf = days.map(d => S.measures[d]?.bf ?? null), n = bf.filter(x => x != null).length; dec = 1;
    if (C.bfm === 'mass') {
      unit = 'kg';
      const wAt = d => trendAt(ws, d) ?? S.weights[d] ?? currentWeight();
      datasets = [{ type: 'line', label: t('Fettmasse'), data: days.map((d, i) => bf[i] == null || !wAt(d) ? null : r1(wAt(d) * bf[i] / 100)), borderColor: col.c, backgroundColor: col.c, borderWidth: 2.5, tension: .3, pointRadius: 3.5, spanGaps: true, yAxisID: 'y' },
        { type: 'line', label: t('Magermasse'), data: days.map((d, i) => bf[i] == null || !wAt(d) ? null : r1(wAt(d) * (1 - bf[i] / 100))), borderColor: col.f, backgroundColor: col.f, borderWidth: 2.5, tension: .3, pointRadius: 3.5, spanGaps: true, yAxisID: 'y2' }];
      info = n ? t('Fettmasse (links) und Magermasse (rechts) aus Körperfett × Trendgewicht. Sinkt nur die Fettmasse, verlierst du Fett und keine Muskeln.') : t('Noch keine Körperfettwerte in diesem Zeitraum.');
    } else {
      unit = '%';
      const lo = days.map(d => S.measures[d]?.bfci?.[0] ?? (S.measures[d]?.bf != null ? S.measures[d].bf : null)), hi = days.map(d => S.measures[d]?.bfci?.[1] ?? (S.measures[d]?.bf != null ? S.measures[d].bf : null));
      datasets = [{ type: 'line', label: t('Körperfett'), data: bf, borderColor: col.p, backgroundColor: col.p, borderWidth: 2.5, tension: .3, pointRadius: 4, pointHoverRadius: 6, spanGaps: true }];
      if (days.some(d => S.measures[d]?.bfci)) datasets.push({ type: 'line', label: '_hi', data: hi, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, fill: '+1', backgroundColor: col.p + '22', spanGaps: true, tension: .3 },
        { type: 'line', label: '_lo', data: lo, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, fill: false, spanGaps: true, tension: .3 });
      const vals = bf.filter(x => x != null);
      info = vals.length > 1 ? t('{n} Messungen · {d} % im Zeitraum', { n: vals.length, d: signed(vals.at(-1) - vals[0], 1) }) + (days.some(d => S.measures[d]?.bfci) ? ' · ' + t('Fläche = Spanne der Schätzung') : '') : vals.length ? t('Eine Messung im Zeitraum – miss regelmäßig, z. B. jede Woche.') : t('Noch keine Körperfettwerte in diesem Zeitraum.');
    }
  } else if (metric === 'kcal' || metric === 'protein') {
    const k = metric === 'kcal' ? 'kcal' : 'p', c = k === 'kcal' ? col.acc : col.p, typ = C.type === 'bar' ? 'bar' : 'line', raw = days.map(d => isLogged(d) ? r0(totals(d)[k]) : null);
    datasets = [{ type: typ, label: t(k === 'kcal' ? 'Kalorien' : 'Protein'), data: raw, borderColor: c, backgroundColor: typ === 'bar' ? c : fade(c), fill: typ === 'line', borderWidth: 2, borderRadius: 4, maxBarThickness: 18, tension: .3, pointRadius: 0, pointHoverRadius: 4, spanGaps: true }, k === 'kcal' ? { ...goalLine(S.goals.kcal), data: days.map(d => dayGoal(d)) } : goalLine(S.goals[k])];   // training days have a higher goal
    const a = chartAvg('chartAvgFood'); if (a) datasets.push({ type: 'line', label: t('Ø {n} Tage', { n: a }), data: movingAvg(days, a, d => isLogged(d) ? totals(d)[k] : null).map(x => x == null ? null : r0(x)), borderColor: col.ink, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .4, spanGaps: true });
    const vals = raw.filter(x => x != null); unit = k === 'kcal' ? 'kcal' : 'g';
    info = vals.length ? t('Ø {a} {u} an {n} geloggten Tagen', { a: de(avg(vals)), u: unit, n: vals.length }) : t('Keine Einträge in diesem Zeitraum.');
  } else if (metric === 'macros') {
    stacked = true; unit = 'kcal';
    const mk = (key, lbl, c, m) => ({ type: 'bar', label: t(lbl), data: days.map(d => isLogged(d) ? r0(totals(d)[key] * m) : null), backgroundColor: c, borderColor: col.surf, borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 3, maxBarThickness: 18, stack: 's' });
    datasets = [mk('p', 'Protein', col.p, 4), mk('c', 'Kohlenhydrate', col.c, 4), mk('f', 'Fett', col.f, 9)];
    info = t('Kalorien aus Makros pro Tag (Protein und Kohlenhydrate × 4, Fett × 9).');
  } else if (metric === 'weekly') {
    const weeks = {};
    for (const d of days) { const mon = addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7)); (weeks[mon] ||= []); if (isLogged(d)) weeks[mon].push(totals(d).kcal); }
    const keys = Object.keys(weeks).sort(); labels = keys.map(k => t('KW {d}', { d: fmtShort(k) })); unit = 'kcal'; byDay = false;
    datasets = [{ type: 'bar', label: t('Ø kcal pro Tag'), data: keys.map(k => weeks[k].length ? r0(avg(weeks[k])) : null), backgroundColor: col.acc, borderRadius: 4, maxBarThickness: 32 },
      { ...goalLine(S.goals.kcal), data: keys.map(k => r0(avg(Array.from({ length: 7 }, (_, i) => dayGoal(addDays(k, i)))))) }];
    info = t('Durchschnittliche Kalorien pro Woche im Vergleich zum Ziel.');
  } else if (metric === 'tdee') {
    const ws = weightSeries(), step = days.length > 120 ? 7 : 3;
    datasets = [{ type: 'line', label: t('Verbrauch'), data: days.map(d => daysBetween(d, end) % step ? null : estimateTDEE(d, [28, 21])?.tdee ?? null), borderColor: col.acc, backgroundColor: col.acc, borderWidth: 2, spanGaps: true, tension: .35, pointRadius: 0, pointHoverRadius: 4 },
      { type: 'line', label: t('Ø Aufnahme 7 Tage'), data: days.map(d => { const l = Array.from({ length: 7 }, (_, i) => addDays(d, -i)).filter(isLogged); return l.length ? r0(avg(l.map(x => totals(x).kcal))) : null; }), borderColor: col.c, backgroundColor: col.c, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .35, spanGaps: true }];
    unit = 'kcal'; info = t('Geschätzter Verbrauch aus Aufnahme und Trendgewicht (rollierend, 21–28 Tage).');
  } else if (metric === 'meas') {
    const k = C.meas, l = MEAS.find(m => m[0] === k)?.[1] || ''; unit = measUnit(k); dec = 1;
    datasets = [{ type: 'line', label: t(l), data: days.map(d => S.measures[d]?.[k] ?? null), borderColor: col.f, backgroundColor: col.f, borderWidth: 2, spanGaps: true, tension: .3, pointRadius: 3.5, pointHoverRadius: 5 }];
    const mv = datasets[0].data.filter(x => x != null);
    info = mv.length > 1 ? t('{n} Messungen · {d} cm im Zeitraum', { n: mv.length, d: signed(mv.at(-1) - mv[0], 1) }) : '';
  } else if (metric === 'water') {
    unit = 'L'; dec = 2;
    datasets = [{ type: 'bar', label: t('Wasser'), data: days.map(d => S.water[d] ? S.water[d] / 1000 : null), backgroundColor: col.acc, borderRadius: 4, maxBarThickness: 18 }, goalLine(S.settings.waterGoal / 1000)];
    const wv = days.filter(d => S.water[d] > 0).map(d => S.water[d]);
    info = wv.length ? t('Ø {a} l an {n} Tagen', { a: de(avg(wv) / 1000, 1), n: wv.length }) : t('Keine Einträge in diesem Zeitraum.');
  } else if (metric === 'muscle') {
    // muscle built since the first day shown, day by day; dots on the days body fat was measured
    const M = leanModel(), d0 = days.find(d => M.lean[d] != null), l0 = M.lean[d0], f0 = M.fat[d0];
    const v = days.map(d => M.lean[d] == null ? null : Math.round((M.lean[d] - l0) * 1000) / 1000), last = v.at(-1) ?? 0, df = M.fat[end] - f0;
    datasets = [{ type: 'line', label: t('Muskeln'), data: v, borderColor: col.f, backgroundColor: fade(col.f), fill: 'origin', borderWidth: 2.5, tension: .25,
      pointRadius: days.map(d => M.bf.includes(d) ? 3.5 : 0), pointBackgroundColor: col.f, pointBorderColor: css('--card'), pointBorderWidth: 1.5, pointHoverRadius: 5, spanGaps: true, fmt: y => signed(y, 1) + ' kg' }];
    // at least ±0.5 kg on the axis: a few hundred grams should look small
    unit = 'kg'; dec = 1; zero = true; yLim = { suggestedMin: -0.5, suggestedMax: 0.5 };
    const top = $('.mu-top', root);
    if (top) top.innerHTML = `<b class="${last >= 0.05 ? 'good' : ''}">${signed(last, 1)}<small> kg</small></b><span>${t('Muskeln seit {d}', { d: fmtDate(d0) })}<br>${t('Fett {f} kg · geschätzt', { f: signed(df, 1) })}</span>`;
    const wl = M.waist ? pl(M.waist, '{n} Taillenmessung', '{n} Taillenmessungen') : '';
    info = M.bf.length ? t('{n} Körperfett-Messungen{s}', { n: M.bf.length, s: (wl ? ' · ' + wl : '') + (M.strength ? ' · ' + t('dazwischen aus deiner Kraft') : '') })
      : wl ? wl + ' · ' + t('miss dein Körperfett, dann wird es genauer.') : t('Nur aus deiner Kraft – miss dein Körperfett, dann wird es genauer.');
  } else if (metric === 'gym') {
    const g = gsChart(C, days, { col, fade }); byDay = false;
    ({ labels, datasets, info, unit, dec, zero } = g); stacked = !!g.stacked; if (g.y2Col) y2Col = g.y2Col;
  }
  $('.c-info', root).textContent = info;
  cv.setAttribute('aria-label', t(METRICS.find(m => m[0] === metric)[1]) + ' – ' + info);
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily; Chart.defaults.font.size = 11;
  charts[key] = new Chart(cv, { data: { labels, datasets }, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: datasets.filter(x => !x.label.startsWith('_')).length > 1, position: 'bottom', align: 'start', labels: { color: col.mut, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', padding: 14, filter: it => !it.text.startsWith('_'), sort: (a, b) => a.datasetIndex - b.datasetIndex } },
      tooltip: { backgroundColor: col.bg, titleColor: col.ink, bodyColor: col.ink, borderColor: col.line, borderWidth: 1, padding: 10, cornerRadius: 10, usePointStyle: true, boxPadding: 4,
        filter: it => it.parsed.y != null && !it.dataset.label.startsWith('_'), callbacks: { title: it => it.length ? (byDay ? fmtDate(days[it[0].dataIndex]) + (long ? ' ' + days[it[0].dataIndex].slice(0, 4) : '') : it[0].label) : '', label: c => ` ${c.dataset.label}: ${c.dataset.fmt ? c.dataset.fmt(c.parsed.y) : `${de(c.parsed.y, c.dataset.dec ?? dec)} ${c.dataset.unit ?? unit}`}` } } },
    scales: { x: { stacked, ticks: { color: col.mut, maxTicksLimit: long ? 5 : 6, maxRotation: 0, autoSkipPadding: 14 }, grid: { display: false }, border: { display: false } },
      y: { stacked, ticks: { color: col.mut, maxTicksLimit: 5 }, grid: { color: col.line }, border: { display: false }, beginAtZero: zero ?? !['weight', 'meas', 'tdee', 'bf'].includes(metric), ...yLim },
      ...(datasets.some(x => x.yAxisID === 'y2') ? { y2: { position: 'right', ticks: { color: y2Col, maxTicksLimit: 5 }, grid: { display: false }, border: { display: false }, ...y2Lim } } : {}) } } });
}

function measureSheet(d = today()) {
  const cur = S.measures[d] || {}, F = MEAS.filter(m => !m[2]), lastOf = k => { const x = Object.keys(S.measures).filter(x => S.measures[x][k] != null).sort().at(-1); return x ? S.measures[x][k] : null; };
  openSheet(`${sheetHead(t('Körpermaße'), t('Leere Felder werden ignoriert.'))}
    <div class="form"><label class="field"><span>${t('Datum')}</span><span class="field-in"><input id="msD" type="date" value="${d}" max="${today()}"></span></label>
    <div class="grid2">${F.map(([k, l]) => field('ms_' + k, t(l), inputNum(cur[k]), { unit: measUnit(k), ph: inputNum(lastOf(k)) })).join('')}</div>
    <p class="hint">${t(S.profile?.sex === 'f' ? 'Morgens vor dem Essen, entspannt, das Maßband waagerecht und anliegend. Taille an der schmalsten Stelle, Hüfte an der breitesten Stelle des Pos, Bizeps angespannt – Arme und Beine immer auf derselben Seite.' : 'Morgens vor dem Essen, entspannt, das Maßband waagerecht und anliegend. Taille auf Höhe des Bauchnabels, Bizeps angespannt an der dicksten Stelle – Arme und Beine immer auf derselben Seite.')}</p>
    <button class="btn block" id="msSave">${t('Speichern')}</button></div>`, sh => {
    $('#msD').onchange = e => { const c = S.measures[e.target.value] || {}; F.forEach(([k]) => $('#ms_' + k).value = inputNum(c[k])); };
    $('#msSave').onclick = () => {
      const o = {}; F.forEach(([k]) => { const x = num($('#ms_' + k).value, 0, 500); if (x > 0) o[k] = x; });
      if (!Object.keys(o).length) return toast(t('Bitte mindestens einen Wert eingeben'));
      const day = $('#msD').value || d, prev = S.measures[day] || {};
      for (const [k] of MEAS.filter(m => m[2])) if (prev[k] != null) o[k] = prev[k];   // the neck stays (asked by the body-fat formula)
      if (prev.bfm && o.bf === prev.bf) { o.bfm = prev.bfm; for (const k of ['bfci', 'bfv', 'bfcam', 'bfai']) if (prev[k]) o[k] = prev[k]; }
      S.measures[day] = o; if (o.waist !== prev.waist) bsRetrack(day);   // a tape waist anchors that day's camera scan
      save(); closeSheet(); rerender(); toast(t('Gespeichert'));
    };
  });
}
