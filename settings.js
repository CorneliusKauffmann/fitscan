'use strict';
/* FitScan – profile & settings, onboarding, data import/export, startup. */
const goalName = g => t(GOALS.find(x => x[0] === g)?.[1] || '');
const actName = a => t(ACT.find(x => x[0] === +a)?.[1] || '');
const profileSummary = p => [p.name, t(p.sex === 'm' ? 'Männlich' : 'Weiblich'), t('{n} Jahre', { n: p.age }), `${p.height} cm`, goalName(p.goal)].filter(Boolean).join(' · ');
const switchRow = (id, title, on, sub = '') => `<label class="row-item"><span class="grow"><span class="nm">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span><input type="checkbox" class="switch" id="${id}" ${on ? 'checked' : ''}></label>`;
const inputRow = (id, title, val, unit) => `<label class="row-item"><span class="grow nm">${title}</span><span class="inline-in"><input id="${id}" type="text" inputmode="numeric" autocomplete="off" value="${val}"><em>${unit}</em></span></label>`;

function renderProfile(v) {
  const p = S.profile, g = S.goals, st = S.settings, lc = S.checkins.at(-1);
  if (p?.name) $('#pageTitle').textContent = p.name;
  v.innerHTML = `${profileCard()}
  <section class="card plan-card"><span class="sub">${t('Dein Tagesziel')}</span><div class="plan-k"><b>${de(g.kcal)}</b> kcal</div>
    <div class="legend">${MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${g[k]} g</b></span>`).join('')}</div>
    ${p ? `<span class="sub">${goalName(p.goal)}${p.goal !== 'maintain' ? ' · ' + t('{r} kg pro Woche', { r: de(p.rate, 2) }) : ''}${g.manual ? ' · ' + t('manuell angepasst') : ''}</span>` : ''}</section>

  <div class="sec"><h4>${t('Ziele')}</h4></div>
  <div class="card list">${navRow('pProfile', 'user', t('Profil & Ziel'), p ? profileSummary(p) : t('Noch nicht eingerichtet'))}
    ${navRow('pGoals', 'target', t('Tagesziele anpassen'), t('Kalorien und Makros manuell festlegen'))}
    ${navRow('pCheckin', 'calendar', t('Wöchentlicher Check-in'), checkinDue() ? t('Fällig') : lc ? t('Zuletzt {d}', { d: fmtDate(lc.date) }) : t('Ziel an echten Verbrauch anpassen'))}</div>

  <div class="sec"><h4>${t('Tagebuch')}</h4></div>
  <div class="card list">${switchRow('sWater', t('Wasser-Tracker'), st.showWater)}${inputRow('sWG', t('Wasserziel'), st.waterGoal, 'ml')}${inputRow('sGl', t('Glasgröße'), st.glass, 'ml')}
    ${switchRow('sFast', t('Intervallfasten'), st.showFasting, t('Fasten-Timer im Tagebuch anzeigen'))}</div>

  <div class="sec"><h4>${t('Scanner')}</h4></div>
  <div class="card list">${switchRow('sBeep', t('Ton beim Scannen'), st.beep)}${switchRow('sCont', t('Serienscan'), st.continuousScan, t('Produkte direkt hinzufügen, Kamera bleibt offen'))}</div>

  <div class="sec"><h4>${t('Darstellung')}</h4></div>
  <div class="card list"><div class="row-item"><span class="grow nm">${t('Design')}</span>${seg('sTheme', [['light', t('Hell')], ['dark', t('Dunkel')], ['system', t('Auto')]], st.theme, 'sm')}</div>
    <div class="row-item"><span class="grow nm">${t('Sprache')}</span>${seg('sLang', [['de', 'Deutsch'], ['en', 'English']], LANG, 'sm')}</div></div>

  <div class="sec"><h4>${t('Daten')}</h4></div>
  <div class="card list">${navRow('exJson', 'download', t('Backup exportieren'), st.lastBackup ? t('Zuletzt gesichert: {d}', { d: fmtDate(st.lastBackup) }) : t('Noch nie gesichert – empfohlen'))}
    <label class="row-item nav"><span class="row-ic">${I('upload')}</span><span class="grow"><span class="nm">${t('Backup importieren')}</span><span class="sub">${t('Ersetzt die aktuellen Daten')}</span></span>${I('chevR', 'chev')}<input type="file" id="imJson" accept=".json,application/json" hidden></label>
    ${navRow('imOtherBtn', 'upload', t('Aus anderer App importieren'), t('MyFitnessPal, Apple Health, Withings, Fitbit, CSV – ergänzt deine Daten'))}
    ${navRow('exCsv', 'file', t('Tagebuch als CSV'))}${navRow('exCsvW', 'file', t('Körperdaten als CSV'), t('Gewicht, Wasser und Maße'))}
    ${navRow('demo', 'flask', t('Demo-Daten laden'), t('Sechs Wochen Beispieldaten'))}${navRow('sOnb', 'compass', t('Einrichtung erneut starten'))}</div>
  <p class="hint">${t('Updates behalten deine Daten. Verloren gehen sie nur, wenn du FitScan vom Home-Bildschirm löschst oder das Gerät wechselst – sichere deshalb ab und zu ein Backup in iCloud Drive.')}</p>
  <div class="card list"><button class="row-item danger-row" id="wipe">${t('Alle Daten löschen')}</button></div>
  <p class="foot">${t('Alles bleibt auf diesem Gerät – kein Konto, keine Cloud, keine Paywall.')}<br>${t('{p} Produkte offline · {b} Lebensmittel & Gerichte eingebaut', { p: Object.keys(S.products).length, b: BASE_FOODS.length + CHAIN_FOODS.length })} · <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a><br>${t('Version {v}', { v: APP_VERSION })}</p>`;

  bindProfileCard(v);
  $('#pProfile').onclick = () => S.profile ? profileSheet() : onboarding(1);
  $('#pGoals').onclick = goalsSheet;
  $('#pCheckin').onclick = checkinSheet;
  const sv = () => {
    st.showWater = $('#sWater').checked; st.showFasting = $('#sFast').checked; st.beep = $('#sBeep').checked; st.continuousScan = $('#sCont').checked;
    st.waterGoal = Math.min(10000, Math.max(500, num($('#sWG').value, 0, 1e4) || 2500)); st.glass = Math.min(2000, Math.max(50, num($('#sGl').value, 0, 1e4) || 250));
    $('#sWG').value = st.waterGoal; $('#sGl').value = st.glass; save();
  };
  $$('#sWater,#sFast,#sBeep,#sCont,#sWG,#sGl', v).forEach(i => i.onchange = sv);
  bindSeg(v, 'sTheme', th => { st.theme = th; save(); applyTheme(); });
  bindSeg(v, 'sLang', l => { setLang(l); save(); rerender(); });
  $('#exJson').onclick = exportBackup;
  $('#exCsv').onclick = () => {
    const rows = [['Datum', 'Mahlzeit', 'Lebensmittel', 'Marke', 'Menge (g)', 'kcal', 'Protein (g)', 'Kohlenhydrate (g)', 'Fett (g)', 'Zucker (g)', 'Ballaststoffe (g)', 'Salz (g)'].map(x => t(x))];
    for (const d of Object.keys(S.entries).sort()) for (const e of S.entries[d]) { const n = nutr(e.food, e.g); rows.push([d, mealName(e.meal), e.food.name, e.food.brand, r1(e.g), r0(n.kcal), r1(n.p), r1(n.c), r1(n.f), r1(n.sug), r1(n.fib), r1(n.salt)]); }
    download(`fitscan-diary-${today()}.csv`, csv(rows), 'text/csv');
  };
  $('#exCsvW').onclick = () => {
    const ws = weightSeries(), ds = [...new Set([...Object.keys(S.weights), ...Object.keys(S.measures), ...Object.keys(S.water)])].sort();
    download(`fitscan-body-${today()}.csv`, csv([[t('Datum'), t('Gewicht (kg)'), t('Trend (kg)'), t('Wasser (ml)'), ...MEAS.map(m => `${t(m[1])} (${measUnit(m[0])})`)],
      ...ds.map(d => [d, S.weights[d] ?? '', S.weights[d] != null ? r1(trendAt(ws, d)) : '', S.water[d] ?? '', ...MEAS.map(m => S.measures[d]?.[m[0]] ?? '')])]), 'text/csv');
  };
  $('#imJson').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let data; try { const j = JSON.parse(await f.text()); data = j.data || j; if (!data.entries || !data.goals) throw 0; } catch { return toast(t('Ungültige Backup-Datei')); }
    if (!await confirmSheet({ title: t('Backup importieren?'), text: t('Deine aktuellen Daten werden durch das Backup ersetzt.'), ok: t('Importieren') })) return;
    const keepLang = S.settings.lang; S = sanitize(data); S.settings.lang ||= keepLang; save(); setLang(S.settings.lang || LANG); applyTheme(); rerender(); toast(t('Backup importiert'));
  };
  $('#imOtherBtn').onclick = importHelpSheet;
  $('#demo').onclick = async () => {
    if (Object.keys(S.entries).length && !await confirmSheet({ title: t('Demo-Daten laden?'), text: t('Die letzten sechs Wochen im Tagebuch werden mit Beispieldaten überschrieben.'), ok: t('Laden') })) return;
    seedDemo(); toast(t('Demo-Daten geladen')); go('progress');
  };
  $('#sOnb').onclick = () => onboarding(0, S.profile ? { ...S.profile } : null);
  $('#wipe').onclick = async () => {
    if (!await confirmSheet({ title: t('Alle Daten löschen?'), text: t('Tagebuch, Gewicht, eigene Lebensmittel und Einstellungen werden von diesem Gerät entfernt. Das kann nicht rückgängig gemacht werden.'), ok: t('Alle Daten löschen'), danger: true })) return;
    const { theme, lang } = S.settings; S = sanitize({}); Object.assign(S.settings, { theme, lang }); save(); ui.date = today(); render(); toast(t('Alle Daten gelöscht'));
  };
}

// ---------- Backup ----------
// On phones the share sheet offers „Save to Files“ (iCloud Drive), which survives deleting the app; elsewhere it downloads.
async function exportBackup() {
  const name = `fitscan-backup-${today()}.json`, text = JSON.stringify({ app: 'fitscan', version: 3, exported: new Date().toISOString(), data: S }, null, 1);
  const file = new File([text], name, { type: 'application/json' });
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!shared) download(name, text, 'application/json');
  S.settings.lastBackup = today(); save(); rerender();
  toast(t(shared ? 'Backup gesichert' : 'Backup heruntergeladen'));
}
// Remind after 30 days without a backup (and at most every 14 days), once there is something worth keeping.
function backupDue() {
  const st = S.settings, enough = Object.keys(S.entries).length + Object.keys(S.weights).length >= 14;
  const old = d => !d || daysBetween(d, today()) >= 30;
  return enough && old(st.lastBackup) && (!st.backupNag || daysBetween(st.backupNag, today()) >= 14);
}

// ---------- Profile & goals sheets ----------
function profileForm(p) {
  const y = new Date().getFullYear();
  return `${field('pName', t('Name'), p.name || '', { ph: t('Wie sollen wir dich nennen?'), mode: 'text' })}
    ${seg('pSex', [['m', t('Männlich')], ['f', t('Weiblich')]], p.sex)}
    <div class="grid2"><label class="field"><span>${t('Geburtsdatum')}</span><span class="field-in"><input id="pBorn" type="date" value="${esc(p.born || '')}" min="${y - 110}-01-01" max="${y - 12}-12-31"></span></label>${field('pH', t('Größe'), p.height || '', { unit: 'cm' })}</div>
    <div class="grid2">${field('pWt', t('Gewicht'), inputNum(p.weight || ''), { unit: 'kg' })}${field('pGW', t('Zielgewicht'), inputNum(p.goalWeight), { unit: 'kg', ph: t('optional') })}</div>`;
}
const readProfileForm = (root, p) => {
  const born = $('#pBorn', root).value, gw = num($('#pGW', root).value, 30, 300), ok = validBorn(born);
  return Object.assign(p, { name: $('#pName', root).value.trim().slice(0, 40), sex: segVal(root, 'pSex') || p.sex, born: ok ? born : '', age: ok ? ageFrom(born) : p.age,
    height: num($('#pH', root).value, 120, 230) || 0, weight: num($('#pWt', root).value, 30, 300) || 0, goalWeight: gw >= 30 ? r1(gw) : null });
};
const validProfile = p => validBorn(p.born) && p.height > 100 && p.weight > 30;
// The daily calories come from profile, activity and tempo – or are typed in directly. A typed value stays until the
// tempo or goal is changed again; it is saved as a manual goal.
function profileSheet() {
  const p = { ...S.profile };
  let custom = S.goals.manual && S.goals.kcal ? S.goals.kcal : null;
  openSheet(`${sheetHead(t('Profil & Ziel'))}<div class="form">${profileForm(p)}
    <label class="field"><span>${t('Aktivität')}</span><span class="field-in"><select id="pAct">${ACT.map(a => `<option value="${a[0]}" ${+p.activity === a[0] ? 'selected' : ''}>${t(a[1])} – ${t(a[2])}</option>`).join('')}</select></span></label>
    ${seg('pGoal', GOALS.map(([k, l]) => [k, t(l)]), p.goal)}
    <div id="pRateBox"><div class="range-l"><span>${t('Tempo')}</span><b id="pRateL"></b></div><input id="pRate" type="range" min="0.1" max="1" step="0.05" value="${p.rate}"></div>
    <div class="card goal-card"><div class="gc-top"><span class="gc-l">${t('Tagesziel')}</span><span class="gc-state" id="pState"></span></div>
      <label class="gc-k"><input id="pK" type="text" inputmode="numeric" autocomplete="off" aria-label="${t('Kalorienziel')}"><i class="gc-measure" aria-hidden="true"></i><span>kcal</span>${I('pencil')}</label>
      <div class="gc-mac" id="pMac"></div><p class="gc-sub" id="pSub"></p></div>
    <button class="btn block" id="pSave">${t('Ziele übernehmen')}</button></div>`, sh => {
    const ki = $('#pK', sh), mz = $('.gc-measure', sh), fit = () => { mz.textContent = ki.value || '000'; ki.style.width = mz.offsetWidth + 4 + 'px'; };
    const kcalNow = c => custom ?? c.kcal;
    const upd = () => {
      readProfileForm(sh, p); p.activity = +$('#pAct').value; p.goal = segVal(sh, 'pGoal'); p.rate = +$('#pRate').value;
      const c = computeGoals(p), kcal = kcalNow(c), m = macrosFor(kcal, p.weight, p.goal);
      $('#pRateBox').classList.toggle('hidden', p.goal === 'maintain'); $('#pRateL').textContent = t('{r} kg pro Woche', { r: de(p.rate, 2) });
      if (document.activeElement !== ki) { ki.value = de(kcal); fit(); }
      $('#pState').innerHTML = custom != null ? `<button class="link-btn inline" id="pReset">${t('Berechnet: {k} kcal', { k: de(c.kcal) })}</button>` : t('Berechnet');
      if ($('#pReset')) $('#pReset').onclick = () => { custom = null; upd(); };
      $('#pMac').innerHTML = MACROS.map(([k, l]) => `<div><span><i class="dot" style="background:var(--${k})"></i>${t(l)}</span><b>${m[k]} g</b></div>`).join('');
      const diff = kcal - c.tdee, wk = Math.abs(diff) * 7 / 7700;
      $('#pSub').innerHTML = t('Grundumsatz {b} kcal · Gesamtumsatz ≈ {t} kcal', { b: de(c.bmr), t: de(c.tdee) })
        + (custom != null ? '<br>' + (wk < 0.05 ? t('Damit hältst du etwa dein Gewicht.') : t(diff < 0 ? 'Damit ≈ {r} kg weniger pro Woche' : 'Damit ≈ {r} kg mehr pro Woche', { r: de(wk, 2) })) : '');
    };
    $$('input,select', sh).forEach(i => { if (i !== ki) i.oninput = upd; });
    bindSeg(sh, 'pSex', upd);
    // moving the tempo or picking another goal means: calculate again
    bindSeg(sh, 'pGoal', () => { custom = null; upd(); });
    $('#pRate').oninput = () => { custom = null; upd(); };
    ki.onfocus = () => { ki.value = ki.value.replace(/\D/g, ''); fit(); ki.select(); };
    ki.oninput = () => { ki.value = ki.value.replace(/\D/g, '').slice(0, 5); fit(); const v = +ki.value; custom = v || null; upd(); };
    ki.onblur = () => { if (custom === computeGoals(p).kcal) custom = null; upd(); };
    ki.onkeydown = e => { if (e.key === 'Enter') ki.blur(); };
    upd();
    $('#pSave').onclick = () => { upd(); if (!validProfile(p)) return toast(t(validBorn(p.born) ? 'Bitte Größe und Gewicht prüfen' : 'Bitte Geburtsdatum eingeben'));
      const c = computeGoals(p), kcal = kcalNow(c);
      if (kcal < 800 || kcal > 8000) return toast(t('Bitte einen Wert zwischen 800 und 8000 kcal'));
      const m = macrosFor(kcal, p.weight, p.goal);
      S.profile = { ...p }; S.goals = { kcal, p: m.p, c: m.c, f: m.f, manual: custom != null };
      if (!S.weights[today()]) S.weights[today()] = r1(p.weight); save(); closeSheet(); rerender(); toast(t('Ziele übernommen')); };
  });
}
function goalsSheet() {
  const g = S.goals;
  openSheet(`${sheetHead(t('Tagesziele'), t('Überschreibt die berechneten Ziele bis zum nächsten Check-in.'))}<div class="form">
    <div class="grid2">${field('gK', t('Kalorien'), g.kcal, { unit: 'kcal' })}${field('gP', t('Protein'), g.p, { unit: 'g' })}${field('gC', t('Kohlenhydrate'), g.c, { unit: 'g' })}${field('gF', t('Fett'), g.f, { unit: 'g' })}</div>
    <p class="hint" id="gSum"></p><button class="btn block" id="gSave">${t('Speichern')}</button></div>`, sh => {
    const gs = () => { const k = num($('#gP').value) * 4 + num($('#gC').value) * 4 + num($('#gF').value) * 9, goal = num($('#gK').value);
      $('#gSum').textContent = t('Makros ergeben {a} kcal (Ziel {b} kcal)', { a: de(k), b: de(goal) }); $('#gSum').classList.toggle('warn', Math.abs(k - goal) > goal * 0.05); };
    $$('input', sh).forEach(i => i.oninput = gs); gs();
    $('#gSave').onclick = () => { const k = num($('#gK').value, 0, 10000); if (k < 800) return toast(t('Bitte mindestens 800 kcal'));
      S.goals = { kcal: Math.round(k), p: Math.round(num($('#gP').value, 0, 1000)), c: Math.round(num($('#gC').value, 0, 1500)), f: Math.round(num($('#gF').value, 0, 1000)), manual: true };
      save(); closeSheet(); rerender(); toast(t('Gespeichert')); };
  });
}

// ---------- Onboarding ----------
function onboarding(step = 0, d = null) {
  d ||= { name: '', sex: 'm', born: '', age: 30, height: '', weight: '', goalWeight: null, activity: 1.375, goal: 'lose', rate: 0.5 };
  const el = $('#onb') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'onb', className: 'onb' }));
  const steps = 4, opt = (v, title, sub, on) => `<button class="row-item opt${on ? ' on' : ''}" data-v="${v}"><span class="grow"><span class="nm">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span><span class="ck${on ? ' on' : ''}">${I('check')}</span></button>`;
  let body = '', next = t('Weiter');
  if (step === 0) { body = `<div class="onb-hero"><img src="icons/icon-192.png" alt=""><h1>FitScan</h1><p class="lead">${t('Kalorien und Makros tracken. Unbegrenzt scannen, ohne Konto – deine Daten bleiben auf deinem Gerät.')}</p>${seg('oLang', [['de', 'Deutsch'], ['en', 'English']], LANG, 'sm')}</div>`; next = t("Los geht's"); }
  if (step === 1) body = `<h1>${t('Was ist dein Ziel?')}</h1><div class="card list">${GOALS.map(([k, l, s]) => opt(k, t(l), t(s), d.goal === k)).join('')}</div>`;
  if (step === 2) body = `<h1>${t('Über dich')}</h1><p class="lead">${t('Für die erste Schätzung deines Verbrauchs. Danach lernt FitScan aus deinen echten Daten.')}</p><div class="form">${profileForm(d)}</div>`;
  if (step === 3) body = `<h1>${t('Wie aktiv bist du?')}</h1><div class="card list">${ACT.map(([k, l, s]) => opt(k, t(l), t(s), +d.activity === k)).join('')}</div>`;
  if (step === 4) { const c = computeGoals(d); next = t('Plan übernehmen');
    body = `<h1>${t('Dein Plan')}</h1><div class="card plan-mini center"><div class="plan-k big"><b id="oK">${de(c.kcal)}</b> kcal</div><span class="sub">${t('pro Tag')}</span><div class="legend center" id="oM"></div></div>
      ${d.goal !== 'maintain' ? `<div class="range-l"><span>${t('Tempo')}</span><b id="oRL"></b></div><input id="oRate" type="range" min="0.1" max="1" step="0.05" value="${d.rate}">` : ''}
      <p class="hint" id="oInfo"></p>`; }
  el.innerHTML = `<div class="onb-top">${step > 0 ? `<button class="icon-plain" id="oB" aria-label="${t('Zurück')}">${I('chevL')}</button>` : '<span></span>'}${step > 0 ? `<div class="progress"><i style="width:${step / steps * 100}%"></i></div>` : '<span class="grow"></span>'}<button class="top-btn" id="oSkip">${t('Überspringen')}</button></div>
    <div class="onb-body">${body}</div><div class="onb-foot"><button class="btn block" id="oN">${next}</button></div>`;
  const q = s => $(s, el);
  const read = () => { if (q('#pBorn')) readProfileForm(el, d); };
  const plan = () => { const c = computeGoals(d); q('#oK').textContent = de(c.kcal);
    q('#oM').innerHTML = MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${c[k]} g</b></span>`).join('');
    if (q('#oRL')) q('#oRL').textContent = t('{r} kg pro Woche', { r: de(d.rate, 2) });
    q('#oInfo').textContent = t('Geschätzter Verbrauch ≈ {t} kcal. Der wöchentliche Check-in passt dein Ziel an deinen gemessenen Verbrauch an.', { t: de(c.tdee) }); };
  $$('.opt', el).forEach(b => b.onclick = () => { $$('.opt', el).forEach(x => { x.classList.toggle('on', x === b); x.querySelector('.ck').classList.toggle('on', x === b); }); if (step === 1) d.goal = b.dataset.v; else d.activity = +b.dataset.v; });
  bindSeg(el, 'oLang', l => { setLang(l); save(); render(); onboarding(0, d); });
  bindSeg(el, 'pSex', () => {});
  if (step === 4) { plan(); if (q('#oRate')) q('#oRate').oninput = e => { d.rate = +e.target.value; plan(); }; }
  if (q('#oB')) q('#oB').onclick = () => { read(); onboarding(step - 1, d); };
  q('#oSkip').onclick = () => { S.settings.onboarded = true; save(); el.remove(); render(); };
  q('#oN').onclick = () => {
    read();
    if (step === 2 && !validProfile(d)) return toast(t(validBorn(d.born) ? 'Bitte Größe und Gewicht prüfen' : 'Bitte Geburtsdatum eingeben'));
    if (step < steps) return onboarding(step + 1, d);
    S.profile = { name: d.name, sex: d.sex, born: d.born, age: d.age, height: d.height, weight: d.weight, goalWeight: d.goalWeight, activity: d.activity, goal: d.goal, rate: d.rate };
    const c = computeGoals(S.profile); S.goals = { kcal: c.kcal, p: c.p, c: c.c, f: c.f, manual: false };
    S.weights[today()] ??= r1(d.weight); S.settings.onboarded = true; S.settings.planStart ||= today(); save();
    el.classList.add('out'); setTimeout(() => el.remove(), 250); go('diary'); toast(d.name ? t('Plan übernommen – viel Erfolg, {n}!', { n: d.name }) : t('Plan übernommen – viel Erfolg!'));
  };
}

// ---------- Startup ----------
function setLang(l) { S.settings.lang = l; applyLang(l); }
setLang(S.settings.lang || (/^de\b/i.test(navigator.language || '') ? 'de' : 'en'));
applyTheme();
if (S.profile && validBorn(S.profile.born)) S.profile.age = ageFrom(S.profile.born);
render();
// Launch screen: show the logo briefly (at least ~0.8 s after start), then fade into the app.
(() => { const sp = $('#splash'); if (!sp) return;
  const wait = Math.max(0, 800 - performance.now());
  setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 400); }, wait); })();
// A shared dish opened via link goes first; onboarding can wait (the goals banner stays in the diary).
if (!checkShareLink() && !resumeMfpWizard()) {
  if (!S.settings.onboarded && !S.profile) onboarding(0);
  // Profiles from before name and birth date existed: ask once.
  else if (S.profile && (!S.profile.name || !S.profile.born) && !S.settings.profileAsked) setTimeout(() => completeProfileSheet(true), 400);
}
// Ask the browser to keep FitScan's storage even when the device runs low on space.
navigator.storage?.persisted?.().then(p => p || navigator.storage.persist()).catch(() => {});
// Updates: sw.js is checked without the browser cache, again whenever the app comes back to the front. When a new version
// takes over, the page reloads at once (launch screen shows the new number) – unless a sheet or the scanner is open.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloading) return;
    if (sheetOpen() || !$('#scanner').classList.contains('hidden') || $('#onb')) return toast(t('Neue Version geladen'), { label: t('Neu laden'), fn: () => location.reload() });
    reloading = true; location.reload();
  });
}
window.FitScan = { lookupBarcode, searchOFF, dayTotals, estimateTDEE, weightSeries, decodeImageFile, seedDemo, checkinData, scoreFood, streak, get state() { return S; } };
