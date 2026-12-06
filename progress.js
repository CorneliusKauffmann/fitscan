'use strict';
/* FitScan – progress: weight trend, charts, weekly insights, expenditure, body measurements. */
const MEAS = [['waist', 'Taille'], ['hip', 'Hüfte'], ['chest', 'Brust'], ['arm', 'Oberarm'], ['thigh', 'Oberschenkel'], ['neck', 'Hals'], ['bf', 'Körperfett']];
const measUnit = k => k === 'bf' ? '%' : 'cm';
const METRICS = [['weight', 'Gewicht'], ['bf', 'Körperfett'], ['kcal', 'Kalorien'], ['tdee', 'Verbrauch'], ['macros', 'Makros'], ['protein', 'Protein'], ['weekly', 'Wochenschnitt'], ['meas', 'Körpermaße'], ['water', 'Wasser']];
const RANGES = [[7, 'Letzte 7 Tage'], [30, 'Letzte 30 Tage'], [90, 'Letzte 90 Tage'], [365, 'Letztes Jahr']];
const RANGE_SHORT = { 7: '7 T', 30: '30 T', 90: '3 M', 365: '1 J' };
let chartObj = null;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// Body-fat history: every day with a value, oldest first.
const bfHistory = () => Object.keys(S.measures).filter(d => S.measures[d].bf != null).sort().map(d => ({ d, v: S.measures[d].bf, m: S.measures[d].bfm || '', ci: S.measures[d].bfci || null, ver: S.measures[d].bfv || 0 }));
// Camera scans of the current model only (v5: each scan on its own, see bsObs; scans of model v4 were recomputed with
// it once, older ones used other formulas).
const bfCamScans = (hist = bfHistory()) => hist.filter(x => x.m === 'cam' && x.ver >= 5);
// How much the camera estimate changed, with a 95 % range for that change. A result can be several points off, but for
// one person it is off in about the same way every time; what varies from one result to the next is much smaller
// (simulated with BodyM's camera errors: about 0.5 points for men, 0.25 for women). If the person's own results
// scatter more, that is used.
// Compares the first scan with the latest one – each on its own, nothing averaged.
function bfCamChange(hist = bfHistory()) {
  const cam = bfCamScans(hist); if (cam.length < 2) return null;
  const g1 = cam[0], g2 = cam.at(-1);
  // own scatter from successive scans (a real change in between only makes this larger, never smaller)
  const diffs = cam.slice(1).map((x, i) => x.v - cam[i].v), own = cam.length >= 4 ? Math.sqrt(avg(diffs.map(x => x * x)) / 2) : 0;
  const sd = Math.max(BS.scanSd(S.profile?.sex), own), delta = g2.v - g1.v, ci = 1.96 * sd * Math.SQRT2;
  return { delta, ci, from: g1.d, to: g2.d, n: cam.length, sure: Math.abs(delta) > ci };
}
const bfChangeText = ch => t('Kamera-Verlauf seit {d}: {x} % (± {ci})', { d: fmtShort(ch.from), x: signed(ch.delta, 1), ci: de(ch.ci, 1) }) + ' · '
  + t(ch.sure ? (ch.delta < 0 ? 'sicher gesunken' : 'sicher gestiegen') : 'noch innerhalb der Messschwankung');

function renderProgress(v) {
  const ws = weightSeries(), last = ws.at(-1), rate = weeklyRate(ws), p = S.profile, wd = Object.keys(S.weights).sort();
  const { cur, prev } = insights(), due = checkinDue(), dk = cur.kcal - prev.kcal;
  const md = Object.keys(S.measures).sort(), lastM = md.length ? S.measures[md.at(-1)] : {}, firstM = md.length ? S.measures[md[0]] : {};
  topAction(t('Wiegen'), () => weightSheet());
  let html = due ? `<button class="card banner" id="ciOpen"><span class="banner-ic">${I('calendar')}</span><span class="grow"><b>${t('Wöchentlicher Check-in')}</b><span class="sub">${t('Ziele an deinen echten Verbrauch anpassen')}</span></span><span class="badge">${t('Fällig')}</span>${I('chevR', 'chev')}</button>` : '';

  // ---- Weight
  if (last) {
    const startW = S.weights[wd[0]], delta = last.t - startW, goalDir = p?.goal === 'gain' ? 1 : p?.goal === 'maintain' ? 0 : -1;
    const good = goalDir ? Math.sign(delta) === goalDir : Math.abs(delta) < 1;
    const gw = p?.goalWeight, prog = gw && startW !== gw ? Math.max(0, Math.min(1, (startW - last.t) / (startW - gw))) : null;
    html += `<section class="card metric" id="wCard"><div class="metric-top"><div class="grow"><span class="metric-l">${I('scale')} ${t('Trendgewicht')}</span>
      <div class="metric-v"><span data-count="${r1(last.t)}" data-dec="1">${de(last.t, 1)}</span><small>kg</small></div>
      <div class="metric-d">${Math.abs(delta) >= 0.05 ? `<span class="pill${good ? ' good' : ''}">${I(delta < 0 ? 'trendDown' : 'trendUp')}${signed(delta, 1)} kg ${t('seit {d}', { d: wd[0].slice(0, 4) === today().slice(0, 4) ? fmtShort(wd[0]) : fmtYearShort(wd[0]) })}</span>` : ''}
        ${rate != null ? `<span class="pill acc">${signed(rate, 2)} kg/${t('Woche')}</span>` : ''}</div></div>
      <button class="round-btn fill" id="wAdd" aria-label="${t('Wiegen')}">${I('plus')}</button></div>
      ${prog != null ? `<div class="goalbar"><div class="bar"><i style="width:${prog * 100}%"></i></div><div class="goalbar-l"><span>${t('Start')} <b>${de(startW, 1)}</b></span><span>${Math.abs(last.t - gw) < 0.1 ? t('Ziel erreicht!') : t('noch {k} kg', { k: de(Math.abs(last.t - gw), 1) })}</span><span>${t('Ziel')} <b>${de(gw, 1)}</b></span></div></div>` : ''}
      ${sparkline(ws.slice(-120).map((x, i, a) => x.w != null || i === a.length - 1 ? x.t : null), { w: 360, h: 74 })}</section>`;
  } else html += `<section class="card metric"><span class="metric-l">${I('scale')} ${t('Gewicht')}</span><p class="hint flush" style="margin-top:8px">${t('Wiege dich morgens nach dem Aufstehen – FitScan glättet die Schwankungen zu einem Trend.')}</p><button class="btn block" id="wAdd" style="margin-top:14px">${I('plus')}${t('Gewicht eintragen')}</button></section>`;

  // ---- Body fat
  const bh = bfHistory(), lb = bh.at(-1), w = currentWeight();
  if (lb) {
    const fb = bh[0], comp = p ? bodyComp(lb.v, w, p.height) : null, ci = lb.ci, cam = bfCamChange(bh);
    const ch = cam || (bh.length > 1 ? { delta: lb.v - fb.v, from: fb.d, sure: true } : null);
    const chPill = ch && Math.abs(ch.delta) >= 0.1 ? `<span class="pill${!ch.sure ? '' : ch.delta < 0 ? ' good' : ' warn'}" title="${cam ? esc(bfChangeText(cam)) : ''}">${I(ch.delta < 0 ? 'trendDown' : 'trendUp')}${signed(ch.delta, 1)} % ${t('seit {d}', { d: fmtShort(ch.from) })}${ch.sure ? '' : ' · ' + t('Messschwankung')}</span>` : '';
    html += `<section class="card metric" id="bfCard"><div class="metric-top"><div class="grow"><span class="metric-l">${I('target')} ${t('Körperfett')}<span class="metric-meta">· ${t(BF_METHOD_NAME[lb.m] || 'Messung')}, ${fmtShort(lb.d)}</span></span>
      <div class="metric-v"><span data-count="${lb.v}" data-dec="1">${de(lb.v, 1)}</span><small>%</small>${ci ? `<span class="pm">± ${de((ci[1] - ci[0]) / 2, 1)}</span>` : ''}</div>
      <div class="metric-d">${chPill}${p ? `<span class="pill acc">${bfClass(lb.v, p.sex)}</span>` : ''}</div></div>
      <button class="round-btn fill" id="bfAdd" aria-label="${t('Körperfett messen')}">${I('plus')}</button></div>
      ${comp ? `<div class="bf-split"><div class="bf-bar"><i style="width:${Math.min(100, Math.max(0, lb.v))}%"></i></div>
        <div class="bf-split-l"><span><i class="fat"></i>${t('Fett')} <b>${de(comp.fat, 1)} kg</b></span><span>${t('Mager')} <b>${de(comp.lean, 1)} kg</b><i class="lean"></i></span></div></div>` : ''}
      ${bh.length > 1 ? sparkline(bh.map(x => x.v), { w: 360, h: 64, color: 'var(--p)', dots: bh.length <= 6 }) : ''}</section>`;
  } else {
    const est = p ? bfBMI(p, w) : null;
    html += `<section class="card metric" id="bfCard"><div class="metric-top"><div class="grow"><span class="metric-l">${I('target')} ${t('Körperfett')}</span>
      <div class="metric-v">${est != null ? `≈ ${de(est, 0)}<small>%</small>` : '–'}</div></div>
      <button class="round-btn fill" id="bfAdd" aria-label="${t('Körperfett messen')}">${I('plus')}</button></div>
      <p class="hint flush" style="margin-top:6px">${est != null ? t('Nur grob aus BMI geschätzt. Lass die Kamera schätzen oder miss mit dem Maßband – dann siehst du hier, wie dein Körperfett sinkt.') : t('Lass die Kamera schätzen oder miss mit dem Maßband – dann siehst du hier, wie dein Körperfett sinkt.')}</p>
      </section>`;
  }

  // ---- Energy expenditure
  html += energyCard();

  // ---- Charts
  html += `<section class="card chart-card">
    <div class="chart-head"><span class="title-pick chart-pick"><span id="cMetricName">${t(METRICS.find(m => m[0] === ui.chart.metric)[1])}</span>${I('chevR', 'title-chev')}<select id="cMetric" aria-label="${t('Diagramm')}">${METRICS.map(([k, l]) => `<option value="${k}" ${ui.chart.metric === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></span>
      <span id="cHeadOpt"></span></div>
    <div class="chartbox"><canvas id="chart" role="img"></canvas></div>
    <div class="chart-foot"><p class="hint" id="cInfo"></p><div id="cRangeBox"></div><div class="chart-opts" id="cOpts"></div></div></section>`;

  html += `<div class="sec"><h4>${t('Diese Woche')}</h4><span>${t('{n} von 7 Tagen geloggt', { n: cur.n })}</span></div>
  <section class="card"><div class="grid2 gap">
    ${stat(t('Ø Kalorien'), cur.n ? de(cur.kcal) : '–', cur.n ? 'kcal' : '', prev.n && cur.n ? t('{d} vs. Vorwoche', { d: signed(dk) }) : '')}
    ${stat(t('Ø Protein'), cur.n ? r0(cur.p) : '–', cur.n ? 'g' : '', t('Ziel {g} g', { g: S.goals.p }))}
    ${stat(t('Im Zielbereich'), `${cur.adh}/${cur.n}`, '', t('Tage ±10 % vom Kalorienziel'))}
    ${stat(t('Proteinziel erreicht'), `${cur.ph}/${cur.n}`, '', t('Tage · Serie {s}', { s: streak() }))}</div></section>

  <div class="sec"><h4>${t('Körpermaße')}</h4><span><button class="link-btn" id="mAdd">${I('plus')}${t('Messen')}</button></span></div>
  <section class="card">${md.some(d => MEAS.some(([k]) => k !== 'bf' && S.measures[d][k] != null)) ? `<div class="grid3 gap">${MEAS.filter(([k]) => k !== 'bf' && lastM[k] != null).map(([k, l]) => { const dlt = firstM[k] != null && md.length > 1 ? lastM[k] - firstM[k] : null;
      return stat(t(l), de(lastM[k], 1), measUnit(k), dlt == null ? '' : signed(dlt, 1)); }).join('')}</div><p class="hint">${t('Zuletzt {a} · Veränderung seit {b}', { a: fmtDate(md.at(-1)), b: fmtDate(md[0]) })}</p>`
    : `<p class="hint flush">${t('Taille, Hüfte, Brust & Co. zeigen Fortschritt, den die Waage nicht sieht.')}</p>`}</section>

  <div class="sec"><h4>${t('Wiegungen')}</h4>${wd.length > 6 ? `<span><button class="link-btn" id="wAll">${ui.allW ? t('Weniger') : t('Alle {n}', { n: wd.length })}</button></span>` : ''}</div>
  <section class="card list">${wd.slice().reverse().slice(0, ui.allW ? 400 : 6).map(d => `<button class="row-item" data-wd="${d}"><span class="grow">${fmtDate(d)}</span><span class="sub">${t('Trend')} ${de(trendAt(ws, d), 1)}</span><b class="row-val">${de(S.weights[d], 1)} kg</b></button>`).join('') || `<p class="hint pad">${t('Noch keine Einträge')}</p>`}</section>`;
  v.innerHTML = html;

  if ($('#ciOpen')) $('#ciOpen').onclick = checkinSheet;
  $('#wAdd').onclick = () => weightSheet();
  $('#bfAdd').onclick = () => bfAddSheet();
  $('#mAdd').onclick = () => measureSheet();
  if ($('#wAll')) $('#wAll').onclick = () => { ui.allW = !ui.allW; rerender(); };
  if ($('#enInfo')) $('#enInfo').onclick = checkinSheet;
  $('#cMetric', v).onchange = e => { ui.chart.metric = e.target.value; $('#cMetricName', v).textContent = t(METRICS.find(m => m[0] === e.target.value)[1]); drawChart(); };
  $$('[data-wd]', v).forEach(el => el.onclick = () => weightSheet(el.dataset.wd));
  drawChart();
}

// The + on the body-fat card: estimate with the camera or measure (tape, caliper, scale …).
function bfAddSheet() {
  openSheet(`${sheetHead(t('Körperfett messen'), t('Wie möchtest du messen?'))}
    <div class="card list wrap">${navRow('bfaCam', 'camera', t('Kamera'), t('Schätzung aus Fotos – etwa 1 Minute'))}
      ${navRow('bfaTape', 'ruler', t('Messen'), t('Maßband, Hautfaltenzange, Waage oder Wert eintragen'))}</div>`, sh => {
    $('#bfaCam', sh).onclick = () => { closeSheet(); setTimeout(() => bfCamera(), 220); };
    $('#bfaTape', sh).onclick = () => bodyFatSheet();
  });
}

// Energy card: measured expenditure (with its uncertainty), split into resting rate and activity, against what was eaten.
function energyCard() {
  const est = estimateTDEE(), rr = restingRate(), p = S.profile;
  const head = `<span class="metric-l">${I('flame')} ${t('Dein Verbrauch pro Tag')}</span>`;
  if (!est) {
    const pr = tdeeProgress(), f = p ? computeGoals({ ...p, weight: currentWeight() || p.weight }) : null, k = Math.min(pr.logged, pr.need);
    return `<section class="card metric" id="enCard">${head}
      <div class="mini-ring-row" style="margin-top:12px"><div class="ring">${ring(k, pr.need, 64, 7, 'var(--flame)')}<div class="center"><b style="font-size:15px">${k}/${pr.need}</b></div></div>
      <p class="hint flush grow">${t('Logge etwa zwei Wochen lang dein Essen und wiege dich regelmäßig. Dann berechnet FitScan aus deinen echten Daten, wie viel du wirklich verbrauchst – genauer als jede Formel.')}</p></div>
      ${f ? `<div class="grid2" style="margin-top:16px">${stat(t('Grundumsatz (Formel)'), de(f.bmr), 'kcal')}${stat(t('Gesamt (Formel)'), '≈ ' + de(f.tdee), 'kcal')}</div>` : ''}</section>`;
  }
  const bmr = rr ? Math.min(rr.kcal, est.tdee) : null, act = bmr != null ? est.tdee - bmr : null, max = Math.max(est.tdee, est.avgIn) || 1, bal = est.avgIn - est.tdee;
  const pct = x => (Math.max(0, x) / max * 100).toFixed(1) + '%';
  return `<section class="card metric" id="enCard">${head}
    <div class="metric-v"><span data-count="${est.tdee}">${de(est.tdee)}</span><small>kcal</small><span class="pm">± ${de(Math.round(1.645 * est.se / 10) * 10)}</span></div>
    <div class="metric-d"><span class="pill acc">${t('gemessen aus {n} Tagen', { n: est.N })}</span><span class="pill">${t('90 %-Bereich {a}–{b}', { a: de(est.lo), b: de(est.hi) })}</span></div>
    <div class="energy">
      ${bmr != null ? `<div class="en-row"><span>${t('Verbrauch')}</span><div class="en-bar"><i style="width:${pct(bmr)};background:var(--acc)"></i><i style="width:${pct(act)};background:var(--acc2);opacity:.55"></i></div><b>${de(est.tdee)}</b></div>` : ''}
      <div class="en-row"><span>${t('Gegessen (Ø)')}</span><div class="en-bar"><i style="width:${pct(est.avgIn)};background:var(--c)"></i></div><b>${de(est.avgIn)}</b></div>
      ${bmr != null ? `<div class="legend" style="margin-top:2px"><span><i class="dot" style="background:var(--acc)"></i>${t('Grundumsatz')} <b>${de(bmr)}</b></span><span><i class="dot" style="background:var(--acc2);opacity:.55"></i>${t('Alltag & Sport')} <b>${de(act)}</b></span></div>` : ''}
    </div>
    <div class="metric-d" style="margin-top:12px"><span class="pill ${bal < -50 ? 'good' : bal > 50 ? 'warn' : ''}">${Math.abs(bal) <= 50 ? t('Ausgeglichen – Gewicht stabil') : t(bal < 0 ? 'Defizit {k} kcal/Tag ≈ {r} kg/Woche' : 'Überschuss {k} kcal/Tag ≈ {r} kg/Woche', { k: de(Math.abs(bal)), r: signed(bal * 7 / 7700, 2) })}</span></div>
    <details class="explain"><summary>${t('Wie wird das berechnet?')}</summary>
      <p>${t('In den letzten {n} Tagen hast du im Schnitt {i} kcal gegessen ({l} Tage geloggt) und dein Gewicht hat sich um {c} kg verändert ({w} Wiegungen, Ausgleichsgerade durch alle Werte). 1 kg Körpermasse entspricht etwa 7.700 kcal. Verbrauch = Aufnahme − gespeicherte Energie.', { n: est.N, i: de(est.avgIn), l: est.logged, c: signed(est.change, 2), w: est.weighed })}</p>
      <p>${rr?.how === 'lean' ? t('Der Grundumsatz (Ruhe, Katch-McArdle) stammt aus deiner Magermasse – dafür nutzt FitScan deinen Körperfettwert.') : t('Der Grundumsatz (Ruhe) ist mit der Mifflin-St-Jeor-Formel geschätzt. Mit einem Körperfettwert wird er genauer.')} ${t('Der Bereich wird enger, je länger und regelmäßiger du loggst und dich wiegst.')}</p></details>
  </section>`;
}

function chartOptions() {
  const C = ui.chart, el = $('#cOpts'), head = $('#cHeadOpt'); if (!el || !head) return;
  const sel = (id, opts, val, label = '') => `<select class="mini-select" id="${id}"${label ? ` aria-label="${label}"` : ''}>${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  let top = '', bottom = '';
  // the average: off by default, over 7, 14 or 30 days – picked at the top right like a view setting
  const avgPick = () => sel('cAvg', AVGS.map(([k]) => [k, k ? t('Ø {n} Tage', { n: k }) : t('Ø aus')]), chartAvg(), t('Durchschnitt'));
  if (C.metric === 'weight') { top = avgPick(); if (hasBf()) bottom = `<button class="opt-chip${S.settings.chartLean ? ' on' : ''}" id="cLean" aria-pressed="${!!S.settings.chartLean}"><i></i>${t('Magermasse')}</button>`; }
  if (['kcal', 'protein'].includes(C.metric)) { top = avgPick(); bottom = sel('cType', [['line', t('Linie')], ['bar', t('Balken')]], C.type); }
  if (C.metric === 'bf') top = sel('cBfm', [['pct', t('Körperfett in %')], ['mass', t('Fett- & Magermasse')]], C.bfm || 'pct');
  if (C.metric === 'meas') { const avail = MEAS.filter(([k]) => Object.values(S.measures).some(m => m[k] != null)); if (avail.length && !avail.some(m => m[0] === C.meas)) C.meas = avail[0][0]; top = avail.length ? sel('cMeas', avail.map(([k, l]) => [k, t(l)]), C.meas) : ''; }
  head.innerHTML = top; el.innerHTML = bottom;
  if ($('#cType')) $('#cType').onchange = e => { C.type = e.target.value; drawChart(); };
  if ($('#cAvg')) $('#cAvg').onchange = e => { S.settings.chartAvg = +e.target.value; save(); drawChart(); };
  if ($('#cMeas')) $('#cMeas').onchange = e => { C.meas = e.target.value; drawChart(); };
  if ($('#cBfm')) $('#cBfm').onchange = e => { C.bfm = e.target.value; drawChart(); };
  if ($('#cLean')) $('#cLean').onclick = () => { S.settings.chartLean = !S.settings.chartLean; save(); drawChart(); };
}
const hasBf = () => Object.values(S.measures).some(m => m.bf != null);
const AVGS = [[0, 'Aus'], [7, '7 T'], [14, '14 T'], [30, '30 T']];
const chartAvg = () => AVGS.some(([k]) => k === S.settings.chartAvg) ? S.settings.chartAvg : 0;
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
  if (metric === 'meas') return first(Object.keys(S.measures).filter(d => S.measures[d][ui.chart.meas] != null));
  if (metric === 'water') return first(Object.keys(S.water).filter(d => S.water[d] > 0));
  if (metric === 'tdee') { const a = logged(), b = first(Object.keys(S.weights)); return a && b ? (a > b ? a : b) : null; }   // needs both
  return logged();
}
// The period pick below the chart: only periods shorter than the data there is, plus "since the start". With data of a
// few days only, there is nothing to pick.
const fmtYearShort = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { day: 'numeric', month: 'numeric', year: '2-digit' });
function chartRange(first, end) {
  const C = ui.chart, span = first ? daysBetween(first, end) + 1 : 0, avail = RANGES.filter(([k]) => k < span);
  const range = avail.some(([k]) => k === C.range) ? C.range : 0, el = $('#cRangeBox');
  if (el) {
    el.innerHTML = first && avail.length ? seg('cRange', [...avail.map(([k]) => [k, t(RANGE_SHORT[k])]), [0, t('Seit Anfang')]], range, 'sm range-seg') : '';
    if ($('#cRange')) { $('#cRange').setAttribute('aria-label', t('Zeitraum')); bindSeg(el, 'cRange', x => { C.range = +x; drawChart(); }); }
  }
  return range;
}
function drawChart() {
  const C = ui.chart, cv = $('#chart'); if (!cv) return; chartObj?.destroy(); chartOptions();
  // from the first day with data (no data yet: the last 7 days, empty)
  const end = today(), fd = chartFirstDay(C.metric), has = fd && fd <= end, first = has ? fd : addDays(end, -6), range = chartRange(has ? fd : null, end);
  let start = range ? addDays(end, -range + 1) : first; if (start < first) start = first;
  const days = []; for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  const col = { mut: css('--mut'), mut2: css('--mut2'), line: css('--line'), ink: css('--txt'), acc: css('--acc'), p: css('--p'), c: css('--c'), f: css('--f'), surf: css('--fill'), bg: css('--bg') };
  const fade = c => { const g = cv.getContext('2d').createLinearGradient(0, 0, 0, 240); g.addColorStop(0, c + '30'); g.addColorStop(1, c + '00'); return g; };
  const goalLine = (val, label = 'Ziel') => ({ type: 'line', label: t(label), data: days.map(() => val), borderColor: col.mut2, borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0 });
  const tot = {}; const totals = d => tot[d] ||= dayTotals(d);
  const long = days.length > 270, monthYear = d => new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { month: 'short', year: '2-digit' });
  let datasets = [], labels = days.map(long ? monthYear : fmtShort), info = '', stacked = false, unit = '', dec = 0, byDay = true, yLim = null, y2Lim = null;
  if (C.metric === 'weight') {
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
  } else if (C.metric === 'bf') {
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
      info = vals.length > 1 ? t('{n} Messungen · {d} % im Zeitraum', { n: vals.length, d: signed(vals.at(-1) - vals[0], 1) }) + (days.some(d => S.measures[d]?.bfci) ? ' · ' + t('Fläche = Unsicherheit der Kamera-Schätzung') : '') : vals.length ? t('Eine Messung im Zeitraum – miss regelmäßig, z. B. jede Woche.') : t('Noch keine Körperfettwerte in diesem Zeitraum.');
    }
  } else if (C.metric === 'kcal' || C.metric === 'protein') {
    const k = C.metric === 'kcal' ? 'kcal' : 'p', c = k === 'kcal' ? col.acc : col.p, raw = days.map(d => isLogged(d) ? r0(totals(d)[k]) : null);
    datasets = [{ type: C.type, label: t(k === 'kcal' ? 'Kalorien' : 'Protein'), data: raw, borderColor: c, backgroundColor: C.type === 'bar' ? c : fade(c), fill: C.type === 'line', borderWidth: 2, borderRadius: 4, maxBarThickness: 18, tension: .3, pointRadius: 0, pointHoverRadius: 4, spanGaps: true }, goalLine(S.goals[k])];
    const a = chartAvg(); if (a) datasets.push({ type: 'line', label: t('Ø {n} Tage', { n: a }), data: movingAvg(days, a, d => isLogged(d) ? totals(d)[k] : null).map(x => x == null ? null : r0(x)), borderColor: col.ink, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .4, spanGaps: true });
    const vals = raw.filter(x => x != null); unit = k === 'kcal' ? 'kcal' : 'g';
    info = vals.length ? t('Ø {a} {u} an {n} geloggten Tagen', { a: de(avg(vals)), u: unit, n: vals.length }) : t('Keine Einträge in diesem Zeitraum.');
  } else if (C.metric === 'macros') {
    stacked = true; unit = 'kcal';
    const mk = (key, lbl, c, m) => ({ type: 'bar', label: t(lbl), data: days.map(d => isLogged(d) ? r0(totals(d)[key] * m) : null), backgroundColor: c, borderColor: col.surf, borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 3, maxBarThickness: 18, stack: 's' });
    datasets = [mk('p', 'Protein', col.p, 4), mk('c', 'Kohlenhydrate', col.c, 4), mk('f', 'Fett', col.f, 9)];
    info = t('Kalorien aus Makros pro Tag (Protein und Kohlenhydrate × 4, Fett × 9).');
  } else if (C.metric === 'weekly') {
    const weeks = {};
    for (const d of days) { const mon = addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7)); (weeks[mon] ||= []); if (isLogged(d)) weeks[mon].push(totals(d).kcal); }
    const keys = Object.keys(weeks).sort(); labels = keys.map(k => t('KW {d}', { d: fmtShort(k) })); unit = 'kcal'; byDay = false;
    datasets = [{ type: 'bar', label: t('Ø kcal pro Tag'), data: keys.map(k => weeks[k].length ? r0(avg(weeks[k])) : null), backgroundColor: col.acc, borderRadius: 4, maxBarThickness: 32 },
      { ...goalLine(S.goals.kcal), data: keys.map(() => S.goals.kcal) }];
    info = t('Durchschnittliche Kalorien pro Woche im Vergleich zum Ziel.');
  } else if (C.metric === 'tdee') {
    const ws = weightSeries(), step = days.length > 120 ? 7 : 3;
    datasets = [{ type: 'line', label: t('Verbrauch'), data: days.map(d => daysBetween(d, end) % step ? null : estimateTDEE(d, [28, 21])?.tdee ?? null), borderColor: col.acc, backgroundColor: col.acc, borderWidth: 2, spanGaps: true, tension: .35, pointRadius: 0, pointHoverRadius: 4 },
      { type: 'line', label: t('Ø Aufnahme 7 Tage'), data: days.map(d => { const l = Array.from({ length: 7 }, (_, i) => addDays(d, -i)).filter(isLogged); return l.length ? r0(avg(l.map(x => totals(x).kcal))) : null; }), borderColor: col.c, backgroundColor: col.c, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .35, spanGaps: true }];
    unit = 'kcal'; info = t('Geschätzter Verbrauch aus Aufnahme und Trendgewicht (rollierend, 21–28 Tage).');
  } else if (C.metric === 'meas') {
    const k = C.meas, l = MEAS.find(m => m[0] === k)?.[1] || ''; unit = measUnit(k); dec = 1;
    datasets = [{ type: 'line', label: t(l), data: days.map(d => S.measures[d]?.[k] ?? null), borderColor: col.acc, backgroundColor: col.acc, borderWidth: 2, spanGaps: true, tension: .3, pointRadius: 3.5, pointHoverRadius: 5 }];
    info = Object.keys(S.measures).length ? t('Wähle das Maß unten aus.') : t('Noch keine Körpermaße erfasst.');
  } else if (C.metric === 'water') {
    unit = 'L'; dec = 2;
    datasets = [{ type: 'bar', label: t('Wasser'), data: days.map(d => S.water[d] ? S.water[d] / 1000 : null), backgroundColor: col.acc, borderRadius: 4, maxBarThickness: 18 }, goalLine(S.settings.waterGoal / 1000)];
  }
  $('#cInfo').textContent = info;
  cv.setAttribute('aria-label', t(METRICS.find(m => m[0] === C.metric)[1]) + ' – ' + info);
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily; Chart.defaults.font.size = 11;
  chartObj = new Chart(cv, { data: { labels, datasets }, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: datasets.filter(x => !x.label.startsWith('_')).length > 1, position: 'bottom', align: 'start', labels: { color: col.mut, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', padding: 14, filter: it => !it.text.startsWith('_'), sort: (a, b) => a.datasetIndex - b.datasetIndex } },
      tooltip: { backgroundColor: col.bg, titleColor: col.ink, bodyColor: col.ink, borderColor: col.line, borderWidth: 1, padding: 10, cornerRadius: 10, usePointStyle: true, boxPadding: 4,
        filter: it => it.parsed.y != null && !it.dataset.label.startsWith('_'), callbacks: { title: it => it.length ? (byDay ? fmtDate(days[it[0].dataIndex]) + (long ? ' ' + days[it[0].dataIndex].slice(0, 4) : '') : it[0].label) : '', label: c => ` ${c.dataset.label}: ${de(c.parsed.y, dec)} ${unit}` } } },
    scales: { x: { stacked, ticks: { color: col.mut, maxTicksLimit: long ? 5 : 6, maxRotation: 0, autoSkipPadding: 14 }, grid: { display: false }, border: { display: false } },
      y: { stacked, ticks: { color: col.mut, maxTicksLimit: 5 }, grid: { color: col.line }, border: { display: false }, beginAtZero: !['weight', 'meas', 'tdee', 'bf'].includes(C.metric), ...yLim },
      ...(datasets.some(x => x.yAxisID === 'y2') ? { y2: { position: 'right', ticks: { color: col.f, maxTicksLimit: 5 }, grid: { display: false }, border: { display: false }, ...y2Lim } } : {}) } } });
}

function measureSheet(d = today()) {
  const cur = S.measures[d] || {}, last = S.measures[Object.keys(S.measures).sort().pop()] || {};
  openSheet(`${sheetHead(t('Körpermaße'), t('Leere Felder werden ignoriert.'))}
    <div class="form"><label class="field"><span>${t('Datum')}</span><span class="field-in"><input id="msD" type="date" value="${d}" max="${today()}"></span></label>
    <div class="grid2">${MEAS.map(([k, l]) => field('ms_' + k, t(l), inputNum(cur[k]), { unit: measUnit(k), ph: inputNum(last[k]) })).join('')}</div>
    <button class="btn block" id="msSave">${t('Speichern')}</button></div>`, sh => {
    $('#msD').onchange = e => { const c = S.measures[e.target.value] || {}; MEAS.forEach(([k]) => $('#ms_' + k).value = inputNum(c[k])); };
    $('#msSave').onclick = () => {
      const o = {}; MEAS.forEach(([k]) => { const x = num($('#ms_' + k).value, 0, 500); if (x > 0) o[k] = x; });
      if (!Object.keys(o).length) return toast(t('Bitte mindestens einen Wert eingeben'));
      const day = $('#msD').value || d, prev = S.measures[day] || {};
      if (prev.bfm && o.bf === prev.bf) { o.bfm = prev.bfm; for (const k of ['bfci', 'bfv', 'bfcam']) if (prev[k]) o[k] = prev[k]; }
      S.measures[day] = o; if (o.waist !== prev.waist) bsRetrack(day);   // a tape waist anchors that day's camera scan
      save(); closeSheet(); rerender(); toast(t('Gespeichert'));
    };
  });
}
