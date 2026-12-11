'use strict';
/* FitScan – profile & settings, onboarding, data import/export, startup. */
const goalName = g => t(GOALS.find(x => x[0] === g)?.[1] || '');
const actName = a => t(ACT.find(x => x[0] === +a)?.[1] || '');
const profileSummary = p => [p.name, t(p.sex === 'm' ? 'Männlich' : 'Weiblich'), t('{n} Jahre', { n: p.age }), `${p.height} cm`, goalName(p.goal)].filter(Boolean).join(' · ');
const switchRow = (id, title, on, sub = '') => `<label class="row-item"><span class="grow"><span class="nm">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span><input type="checkbox" class="switch" id="${id}" ${on ? 'checked' : ''}></label>`;
const inputRow = (id, title, val, unit) => `<label class="row-item"><span class="grow nm">${title}</span><span class="inline-in"><input id="${id}" type="text" inputmode="numeric" autocomplete="off" value="${val}"><em>${unit}</em></span></label>`;

// Profile: you and your goals. Everything about the app itself – data, backup, AI, scanner, diary options, look – is on
// its own page, Settings, reached from the gear at the top or the row at the bottom.
function renderProfile(v) {
  const p = S.profile, g = S.goals, lc = S.checkins.at(-1), bk = !backupOk();
  if (p?.name) $('#pageTitle').textContent = p.name;
  gearBtn(bk);
  v.innerHTML = `${profileCard()}${BD.card()}
  <section class="card plan-card"><span class="sub">${t('Dein Tagesziel')}</span><div class="plan-k"><b>${de(g.kcal)}</b> kcal</div>
    <div class="legend">${MACROS.map(([k, l]) => `<span><i class="dot" style="background:var(--${k})"></i>${t(l)} <b>${g[k]} g</b></span>`).join('')}</div>
    ${p ? `<span class="sub">${goalName(p.goal)}${p.goal !== 'maintain' ? ' · ' + t('{r} kg pro Woche', { r: de(p.rate, 2) }) : ''}${g.manual ? ' · ' + t('manuell angepasst') : ''}</span>` : ''}</section>

  <div class="sec"><h4>${t('Ziele')}</h4></div>
  <div class="card list">${navRow('pProfile', 'user', t('Profil & Ziel'), p ? profileSummary(p) : t('Noch nicht eingerichtet'))}
    ${navRow('pGoals', 'target', t('Tagesziele anpassen'), t('Kalorien und Makros manuell festlegen'))}
    ${navRow('pCheckin', 'calendar', t('Kalorienziel prüfen'), checkinDue() ? t('Fällig') : lc ? t('Zuletzt {d}', { d: fmtDate(lc.date) }) : t('Ziel an echten Verbrauch anpassen'))}</div>

  <div class="card list set-entry">${navRow('pSettings', 'settings', t('Einstellungen'), bk ? `<span class="warn-t">${t('Backup braucht dich')}</span>` : t('Daten & Backup · KI-Fotoanalyse · Tagebuch · Darstellung'))}</div>`;

  bindProfileCard(v); BD.bind(v);
  $('#pProfile').onclick = () => S.profile ? profileSheet() : onboarding(1);
  $('#pGoals').onclick = goalsSheet;
  $('#pCheckin').onclick = checkinSheet;
  $('#pSettings').onclick = () => go('settings');
}
// is the backup fine – on in Google Drive, or the last file recent enough?
const backupOk = () => { if (GD.available() && GD.connected()) { const g = GD.info(); return g.on && !g.needsLogin && !g.clash; } return !!backupState().ok; };
function gearBtn(dot) {
  const b = Object.assign(document.createElement('button'), { className: 'top-btn icon gear', innerHTML: I('settings') + (dot ? '<i class="dot-warn"></i>' : '') });
  b.setAttribute('aria-label', t('Einstellungen')); b.onclick = () => go('settings'); $('#topActions').appendChild(b);
}

// Settings: a page under Profile ("‹ Profil" above the title, the Profile tab stays marked).
function renderSettings(v) {
  const st = S.settings;
  $('#pageSub').innerHTML = `<button class="back-link" id="setBack">${I('chevL')}${t('Profil')}</button>`;
  v.innerHTML = `<div class="sec"><h4>${t('Daten & Backup')}</h4></div>
  ${dataCards(st)}

  <div class="sec"><h4>${t('KI & Scanner')}</h4></div>
  <div class="card list">${navRow('sPhoto', 'camera', t('KI-Fotoanalyse'), MS.status())}
    ${switchRow('sBeep', t('Ton beim Scannen'), st.beep)}${switchRow('sCont', t('Serienscan'), st.continuousScan, t('Produkte direkt hinzufügen, Kamera bleibt offen'))}</div>

  <div class="sec"><h4>${t('Tagebuch')}</h4></div>
  <div class="card list">${switchRow('sWater', t('Wasser-Tracker'), st.showWater)}${inputRow('sWG', t('Wasserziel'), st.waterGoal, 'ml')}${inputRow('sGl', t('Glasgröße'), st.glass, 'ml')}
    ${switchRow('sFast', t('Intervallfasten'), st.showFasting, t('Fasten-Timer im Tagebuch anzeigen'))}</div>

  <div class="sec"><h4>${t('Training')}</h4></div>
  <div class="card list">${switchRow('sAutoRest', t('Pausen automatisch messen'), S.gym.autoRest !== false, t('Zeit zwischen zwei Sätzen, abzüglich der geschätzten Satzdauer. Aus: Pause selbst starten und stoppen.'))}</div>

  <div class="sec"><h4>${t('Darstellung')}</h4></div>
  <div class="card list"><div class="row-item"><span class="grow nm">${t('Design')}</span>${seg('sTheme', [['light', t('Hell')], ['dark', t('Dunkel')], ['system', t('Auto')]], st.theme, 'sm')}</div>
    <div class="row-item"><span class="grow nm">${t('Sprache')}</span>${seg('sLang', [['de', 'Deutsch'], ['en', 'English']], LANG, 'sm')}</div></div>

  <div class="sec"><h4>${t('Hilfe & Extras')}</h4></div>
  <div class="card list">${navRow('sOnb', 'compass', t('Einrichtung erneut starten'))}${hasOwnData() ? '' : navRow('demo', 'flask', t('Demo-Daten laden'), t('Sechs Wochen Beispieldaten'))}</div>
  <div class="card list"><button class="row-item danger-row" id="wipe">${t('Alle Daten löschen')}</button></div>
  <p class="foot">${t('Alles bleibt auf diesem Gerät – kein Konto, keine Cloud, keine Paywall.')}<br>${t('{p} Produkte offline · {b} Lebensmittel & Gerichte eingebaut', { p: Object.keys(S.products).length, b: BASE_FOODS.length + CHAIN_FOODS.length })} · <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a><br>${t('Version {v}', { v: APP_VERSION })}</p>`;

  $('#setBack').onclick = () => go('profile');
  $('#sPhoto').onclick = () => MS.settingsSheet();
  const sv = () => {
    st.showWater = $('#sWater').checked; st.showFasting = $('#sFast').checked; st.beep = $('#sBeep').checked; st.continuousScan = $('#sCont').checked;
    st.waterGoal = Math.min(10000, Math.max(500, num($('#sWG').value, 0, 1e4) || 2500)); st.glass = Math.min(2000, Math.max(50, num($('#sGl').value, 0, 1e4) || 250));
    $('#sWG').value = st.waterGoal; $('#sGl').value = st.glass; save();
  };
  $$('#sWater,#sFast,#sBeep,#sCont,#sWG,#sGl', v).forEach(i => i.onchange = sv);
  $('#sAutoRest').onchange = e => { S.gym.autoRest = e.target.checked; const a = S.gym.active; if (a) a.restT0 = a.restStop = a.restIdle = null; save(); };
  bindSeg(v, 'sTheme', th => { st.theme = th; save(); applyTheme(); });
  bindSeg(v, 'sLang', l => { setLang(l); save(); rerender(); });
  if (GD.available()) {
    $('#bkOpen').onclick = () => GD.connected() ? driveSheet() : driveConnectSheet();
    if ($('#gdGo')) $('#gdGo').onclick = () => !GD.connected() ? driveConnectSheet() : GD.needsLogin() ? GD.authorize(false) : GD.clash() ? clashSheet() : GD.setOn(true);
  } else { $('#exJson').onclick = backupNow; $('#bkOpen').onclick = backupSheet; }
  if ($('#imJson')) $('#imJson').onclick = restoreSheet;
  $('#exCsvBtn').onclick = csvSheet;
  $('#imOtherBtn').onclick = importHelpSheet;
  $('#dClean').onclick = cleanSheet;
  $('#dTrash').onclick = () => trashSheet();
  if ($('#demo')) $('#demo').onclick = () => {
    if (hasOwnData()) { toast(t('Demo-Daten gibt es nur in einer leeren App – deine Daten bleiben, wie sie sind.')); return; }
    seedDemo(); toast(t('Demo-Daten geladen')); goProgress('ov');
  };
  $('#sOnb').onclick = () => onboarding(0, S.profile ? { ...S.profile } : null);
  $('#wipe').onclick = wipeSheet;
}
const hasOwnData = () => Object.values(S.entries).some(a => a?.length) || Object.keys(S.weights).length > 0 || S.gym.sessions.length > 0 || Object.keys(S.measures).length > 0;

// Delete all data: what is on the device, then the word typed in by hand – a slip of the finger is not enough. Nothing
// is gone right away: the whole state goes to the trash for TRASH_DAYS days (the trash itself is kept), the toast can
// undo it, and the trash or the welcome screen bring it back.
function wipeSheet() {
  const days = Object.values(S.entries).filter(a => a?.length).length, n = (x, one, many) => x ? t(x === 1 ? one : many, { n: de(x) }) : '';
  const what = [n(days, '{n} Tag im Tagebuch', '{n} Tage im Tagebuch'), n(Object.keys(S.weights).length, '{n} Wiegung', '{n} Wiegungen'), n(S.gym.sessions.length, '{n} Training', '{n} Trainings'),
    n(Object.keys(S.measures).length, '{n} Tag mit Körpermaßen', '{n} Tage mit Körpermaßen'), n(Object.keys(S.foods).length + Object.keys(S.recipes).length, '{n} eigenes Lebensmittel oder Rezept', '{n} eigene Lebensmittel und Rezepte')].filter(Boolean);
  const word = t('LÖSCHEN');
  openSheet(`${sheetHead(t('Alle Daten löschen?'))}
    <p class="lead">${t('Damit wird alles auf diesem Gerät zurückgesetzt:')}</p>
    ${what.length ? `<ul class="wp-list">${what.map(x => `<li>${x}</li>`).join('')}<li>${t('Profil, Ziele und Einstellungen')}</li></ul>` : ''}
    <div class="wp-safe">${I('undo')}<p>${t('Alles kommt zuerst in den Papierkorb und lässt sich dort {d} Tage lang mit einem Tipp wiederherstellen.', { d: TRASH_DAYS })}</p></div>
    <label class="field wp-field"><span>${t('Zum Bestätigen {w} eintippen', { w: `<b>${word}</b>` })}</span><span class="field-in"><input id="wpIn" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done"></span></label>
    <div class="stack"><button class="btn block secondary" id="wpNo">${t('Abbrechen – Daten behalten')}</button>
      <button class="btn block danger" id="wpOk" disabled>${I('trash')}${t('Alle Daten löschen')}</button>
      <button class="btn plain block" id="wpBk">${I('download')}${t('Vorher ein Backup sichern')}</button></div>`, sh => {
    const inp = $('#wpIn', sh), okB = $('#wpOk', sh), match = () => inp.value.trim().toLocaleUpperCase(LOC()) === word.toLocaleUpperCase(LOC());
    inp.oninput = () => { okB.disabled = !match(); };
    $('#wpNo', sh).onclick = () => closeSheet();
    $('#wpBk', sh).onclick = () => { closeSheet(); setTimeout(backupNow, 220); };
    okB.onclick = () => { if (!match()) return; closeSheet(); wipeAll(); };
  });
}
function wipeAll() {
  const snap = JSON.parse(JSON.stringify({ ...S, trash: [] })), keep = S.trash, { theme, lang } = S.settings;
  S = sanitize({}); Object.assign(S.settings, { theme, lang }); S.trash = keep;
  const it = trashPut(t('Alle Daten · Stand {d}', { d: fmtShort(today()) }), { all: snap }, 'database');
  save(); ui.date = today(); go('profile');
  undoable(t('Alle Daten im Papierkorb'), () => { trashRestore(it); save(); go('profile'); toast(t('Alle Daten wiederhergestellt')); });
}

// The backup with its state: green when everything is saved (or the next reminder is not due yet), orange otherwise.
// Tapping the title opens the guide and the reminder setting. Below it, moving over from another app – shown as what
// it is, the history going from one app into FitScan.
function dataCards(st) {
  const p = importPending();
  return `${GD.available() ? driveCard() : fileCard()}
  <button class="card imp-card" id="imOtherBtn"><span class="imp-art" aria-hidden="true"><span class="imp-app">${I('utensils')}</span>${I('chevR', 'imp-arr')}<img src="icons/icon-192.png" alt=""></span>
    <span class="grow"><b>${t('Von einer anderen App umziehen')}</b><span class="sub">${p ? importResumeText(p) : t('MyFitnessPal, Apple Health, Withings, Fitbit oder CSV – dein Verlauf kommt mit')}</span></span>${I('chevR', 'chev')}</button>
  <div class="card list">${navRow('exCsvBtn', 'file', t('Als Tabelle exportieren'), t('Tagebuch oder Körperdaten als CSV'))}${navRow('dClean', 'trash', t('Einträge löschen'), t('Alte oder falsche Tage entfernen'))}${navRow('dTrash', 'undo', t('Papierkorb'), S.trash.length ? t(S.trash.length === 1 ? '1 Mal gelöscht · {d} Tage wiederherstellbar' : '{n} Mal gelöscht · {d} Tage wiederherstellbar', { n: S.trash.length, d: TRASH_DAYS }) : t('Leer'))}</div>`;
}

// Deleting old days: a period and what goes. Meals logged here are on, weight and body fat are off – a weight history
// imported from another app is usually the part worth keeping. Body fat lives in S.measures next to the tape measures
// (waist, hip …): only its own fields (bf, bfm, bfai …) go, the tape measures of that day stay. Meals imported from another app are their own choice.
// Everything comes back with the undo in the toast.
// The trash: newest first, each with what it held, the days it touches and how long it stays. Restore puts it back
// (what has been entered again since then is kept); swiping left or "Empty trash" deletes for good.
function trashSheet() {
  const left = it => Math.max(1, Math.ceil(TRASH_DAYS - (Date.now() - it.at) / DAY_MS));
  const span = it => { const ds = trashDays(it); return !ds.length ? '' : ds.length === 1 ? fmtShort(ds[0]) : `${fmtShort(ds[0])} – ${fmtShort(ds.at(-1))}`; };
  openSheet(`${sheetHead(t('Papierkorb'), t('Gelöschtes bleibt {d} Tage', { d: TRASH_DAYS }))}
    ${S.trash.length ? `<div class="card list tr-list">${S.trash.map(it => `<div class="row-item tr-it" data-tid="${it.id}"><span class="row-ic">${I(it.ic || 'trash')}</span>
      <span class="grow"><span class="nm">${esc(it.label)}</span><span class="sub">${[span(it), t('gelöscht {ago}', { ago: relTime(it.at) }), t(left(it) === 1 ? 'noch 1 Tag' : 'noch {n} Tage', { n: left(it) })].filter(Boolean).join(' · ')}</span></span>
      <button class="round-btn tr-rs" data-rs="${it.id}" aria-label="${t('Wiederherstellen')}">${I('undo')}</button></div>`).join('')}</div>
      <p class="hint">${t('Mit ↶ kommt es zurück, nach links wischen löscht es endgültig.')}</p>
      <button class="btn plain danger-text block" id="trEmpty">${I('trash')}${t('Papierkorb leeren')}</button>`
    : `<div class="tr-empty">${I('undo')}<b>${t('Der Papierkorb ist leer')}</b><span>${t('Was du löschst, bleibt hier {d} Tage und lässt sich wiederherstellen.', { d: TRASH_DAYS })}</span></div>`}`, sh => {
    $$('[data-rs]', sh).forEach(b => b.onclick = () => { const it = S.trash.find(x => x.id === b.dataset.rs); if (!it) return;
      trashRestore(it); save(); rerender(); trashSheet(); toast(t('Wiederhergestellt: {x}', { x: it.label })); });
    $$('.tr-it', sh).forEach(el => swipeRow(el, async () => {
      const it = S.trash.find(x => x.id === el.dataset.tid);
      if (it?.data?.all && !await confirmSheet({ title: t('Sicherung aller Daten endgültig löschen?'), text: t('Danach lassen sich die Daten nicht mehr wiederherstellen.'), ok: t('Endgültig löschen'), danger: true })) { trashSheet(); return; }
      S.trash = S.trash.filter(x => x.id !== el.dataset.tid); save(); rerender(); trashSheet(); }));
    if ($('#trEmpty', sh)) $('#trEmpty', sh).onclick = async () => {
      if (!await confirmSheet({ title: t('Papierkorb leeren?'), text: t('Alles darin ist danach endgültig gelöscht.') + (S.trash.some(x => x.data?.all) ? ' ' + t('Auch die Sicherung aller Daten – sie lässt sich danach nicht mehr wiederherstellen.') : ''), ok: t('Endgültig löschen'), danger: true })) return;
      S.trash = []; save(); rerender(); trashSheet();
    };
  }, { keepScroll: true });
}
function cleanSheet() {
  const bfDays = () => Object.keys(S.measures).filter(d => S.measures[d]?.bf != null);
  const has = [...Object.keys(S.entries).filter(isLogged), ...Object.keys(S.water).filter(d => S.water[d] > 0), ...Object.keys(S.workouts), ...Object.keys(S.weights), ...bfDays()].sort();
  if (!has.length) return toast(t('Noch keine Einträge'));
  const first = has[0], yest = addDays(today(), -1), last = has.at(-1) > today() ? has.at(-1) : today();
  const on = { food: true, imp: false, water: true, wo: true, w: false, bf: false };
  let mode = first <= yest ? 'past' : 'all', from = first, to = first <= yest ? yest : today();
  const impName = Object.values(S.entries).flat().find(e => e.imported)?.imported || t('anderer App');
  const KINDS = [['food', t('Mahlzeiten'), c => t(c[0] === 1 ? '{d} Tag · {n} Einträge' : '{d} Tage · {n} Einträge', { d: c[0], n: c[1] })],
    ['imp', t('Mahlzeiten aus {x}', { x: esc(impName) }), c => t(c[0] === 1 ? '{d} Tag, importiert' : '{d} Tage, importiert', { d: c[0] })],
    ['water', t('Wasser'), c => t(c[0] === 1 ? '{n} Tag' : '{n} Tage', { n: c[0] })],
    ['wo', t('Training'), c => t(c[1] === 1 ? '{n} Eintrag' : '{n} Einträge', { n: c[1] })],
    ['w', t('Gewicht'), c => t(c[1] === 1 ? '{n} Wert' : '{n} Werte', { n: c[1] })],
    ['bf', t('Körperfett'), c => t(c[1] === 1 ? '{n} Messung' : '{n} Messungen', { n: c[1] })]];
  const range = () => mode === 'past' ? [first, yest] : mode === 'all' ? [first, last] : from <= to ? [from, to] : [to, from];
  const count = () => {
    const [a, b] = range(), inR = d => d >= a && d <= b, c = Object.fromEntries(KINDS.map(([k]) => [k, [0, 0]]));
    const add = (k, n) => { if (n) { c[k][0]++; c[k][1] += n; } };
    for (const [d, es] of Object.entries(S.entries)) if (inR(d)) { const imp = es.filter(e => e.imported).length; add('food', es.length - imp); add('imp', imp); }
    for (const [d, ml] of Object.entries(S.water)) if (inR(d)) add('water', ml > 0 ? 1 : 0);
    for (const [d, ws] of Object.entries(S.workouts)) if (inR(d)) add('wo', ws.length);
    for (const d of Object.keys(S.weights)) if (inR(d)) add('w', 1);
    for (const d of bfDays()) if (inR(d)) add('bf', 1);
    return c;
  };
  openSheet(`${sheetHead(t('Einträge löschen'))}
    <div class="sec"><h4>${t('Zeitraum')}</h4></div>
    ${seg('clMode', [...(first <= yest ? [['past', t('Bis gestern')]] : []), ['all', t('Alles')], ['own', t('Von – bis')]], mode)}
    <div class="grid2 cl-dates hidden" id="clDates"><label class="field"><span>${t('Von')}</span><span class="field-in"><input id="clFrom" type="date" value="${from}" max="${last}"></span></label>
      <label class="field"><span>${t('Bis')}</span><span class="field-in"><input id="clTo" type="date" value="${to}" max="${last}"></span></label></div>
    <p class="hint" id="clSpan"></p>
    <div class="sec"><h4>${t('Was soll weg?')}</h4></div>
    <div class="card list">${KINDS.map(([k, l]) => `<label class="row-item" data-k="${k}"><span class="grow"><span class="nm">${l}</span><span class="sub"></span></span><input type="checkbox" class="switch" ${on[k] ? 'checked' : ''}></label>`).join('')}</div>
    <p class="hint hidden" id="clNone">${t('In diesem Zeitraum gibt es keine Einträge.')}</p>
    <div class="ms-tip">${I('undo')}<span>${t('Gelöschtes liegt {d} Tage im Papierkorb unter Einstellungen › Daten & Backup und lässt sich von dort wiederherstellen.', { d: TRASH_DAYS })}</span></div>
    <div class="ms-tip">${I('chart')}<span>${t('Durchschnitte und dein Verbrauch rechnen danach nur mit den Tagen, die übrig bleiben. Bis wieder etwa zwei Wochen eingetragen sind, schätzt FitScan den Verbrauch über die Formel.')}</span></div>
    <p class="hint" id="clImp">${t('Hast du diese Tage in einer anderen App eingetragen? Nach dem Löschen kannst du sie über „Von einer anderen App umziehen“ übernehmen – Tage mit Einträgen hier überspringt der Import.')}</p>
    <div class="stack" style="margin-top:14px"><button class="btn block danger" id="clGo"></button></div>`, sh => {
    const upd = () => {
      const c = count(), [a, b] = range(); let n = 0, any = false;
      $('#clDates', sh).classList.toggle('hidden', mode !== 'own');
      $('#clSpan', sh).textContent = a === b ? fmtYear(a) : `${fmtYear(a)} – ${fmtYear(b)}`;
      for (const [k, , sub] of KINDS) { const row = $(`[data-k="${k}"]`, sh); row.classList.toggle('hidden', !c[k][1]); $('.sub', row).textContent = sub(c[k]); any ||= !!c[k][1]; if (on[k]) n += c[k][1]; }
      $('#clNone', sh).classList.toggle('hidden', any); $('#clImp', sh).classList.toggle('hidden', !(on.food && c.food[1]));
      const go = $('#clGo', sh); go.disabled = !n; go.textContent = n ? t(n === 1 ? '{n} Eintrag löschen' : '{n} Einträge löschen', { n: de(n) }) : t('Nichts ausgewählt');
    };
    bindSeg(sh, 'clMode', m => { mode = m; upd(); });
    $('#clFrom', sh).onchange = e => { from = e.target.value || first; upd(); };
    $('#clTo', sh).onchange = e => { to = e.target.value || last; upd(); };
    $$('[data-k] input', sh).forEach(i => i.onchange = () => { on[i.closest('[data-k]').dataset.k] = i.checked; upd(); });
    $('#clGo', sh).onclick = () => {
      const [a, b] = range(), inR = d => d >= a && d <= b, u = { e: {}, water: {}, wo: {}, w: {}, bf: {} }; let n = 0;
      for (const [d, es] of Object.entries(S.entries)) if (inR(d)) {
        const keep = es.filter(e => e.imported ? !on.imp : !on.food); if (keep.length === es.length) continue;
        u.e[d] = es.filter(e => !keep.includes(e)); n += es.length - keep.length; if (keep.length) S.entries[d] = keep; else delete S.entries[d];
      }
      const drop = (on, src, k, size) => { if (on) for (const d of Object.keys(src)) if (inR(d)) { u[k][d] = src[d]; n += size(src[d]); delete src[d]; } };
      drop(on.water, S.water, 'water', ml => ml > 0 ? 1 : 0); drop(on.wo, S.workouts, 'wo', ws => ws.length); drop(on.w, S.weights, 'w', () => 1);
      if (on.bf) for (const d of bfDays()) if (inR(d)) {
        const m = S.measures[d], rest = Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('bf')));
        u.bf[d] = m; n++; if (Object.keys(rest).length) S.measures[d] = rest; else delete S.measures[d];
      }
      const what = KINDS.filter(([k]) => on[k] && (k === 'imp' || k === 'food' ? Object.values(u.e).some(es => es.some(e => !!e.imported === (k === 'imp'))) : Object.keys(u[k] || {}).length)).map(([, l]) => l);
      const it = trashPut(`${t(n === 1 ? '{n} Eintrag' : '{n} Einträge', { n: de(n) })} · ${what.join(', ')}`, u);
      save(); closeSheet(); rerender();
      undoable(t(n === 1 ? '{n} Eintrag gelöscht' : '{n} Einträge gelöscht', { n: de(n) }), () => { trashRestore(it); save(); rerender(); });
    };
    upd();
  });
}
// Automatic backup in Google Drive: off (with what it would do), on (green, when it last saved), or waiting for sign-in.
function driveCard() {
  const g = GD.info(), ok = g.on && !g.needsLogin && !g.clash;
  const when = g.busy ? t('Wird gesichert …') : !g.pending && g.at ? t('Gesichert {t}', { t: relTime(g.at) }) : g.pending ? t('Neues wird gleich gesichert') : t('An');
  const state = !g.connected ? t('Aus – deine Daten liegen nur auf diesem Gerät') : !g.on ? t('Ausgeschaltet') : g.needsLogin ? t('Pausiert – Google-Anmeldung nötig') : g.clash ? t('Wartet – Backup in Google Drive gefunden') : when;
  return `<section class="card bk-card${ok ? ' ok' : ''}">
    <button class="bk-top" id="bkOpen"><span class="bk-ic">${I(ok ? 'check' : 'cloud')}</span><span class="grow"><b>${t('Automatisches Backup')}</b>
      <span class="bk-st">${state}</span></span>${I('chevR', 'chev')}</button>
    ${!g.connected ? `<p class="bk-txt">${t('Einmal mit deinem Google-Konto verbinden – danach sichert FitScan jede Änderung von selbst in dein Google Drive.')}</p>
      <div class="bk-btns"><button class="btn sm" id="gdGo">${I('cloud')}${t('Mit Google verbinden')}</button><button class="btn sm secondary" id="imJson">${I('upload')}${t('Wiederherstellen')}</button></div>`
      : g.needsLogin ? `<div class="bk-btns"><button class="btn sm" id="gdGo">${t('Neu anmelden')}</button></div>`
      : g.clash ? `<div class="bk-btns"><button class="btn sm" id="gdGo">${t('Entscheiden')}</button></div>`
      : !g.on ? `<div class="bk-btns"><button class="btn sm" id="gdGo">${t('Einschalten')}</button></div>`
      : `<p class="bk-rem left">${t('Google Drive · {e}', { e: esc(g.email) })}</p>`}</section>`;
}
// Without Google: the backup file in iCloud Drive through the share sheet.
function fileCard() {
  const b = backupState(), every = backupEvery();
  return `<section class="card bk-card${b.ok ? ' ok' : ''}">
    <button class="bk-top" id="bkOpen"><span class="bk-ic">${I(b.ok ? 'check' : 'cloud')}</span><span class="grow"><b>${t('Backup in iCloud Drive')}</b>
      <span class="bk-st">${backupAgeText(b)}</span></span>${I('chevR', 'chev')}</button>
    ${b.ok ? '' : `<p class="bk-txt">${b.never ? t('Deine Daten liegen nur auf diesem Gerät. Ein Backup in iCloud Drive übersteht auch das Löschen der App oder einen Handywechsel.') : t('Seitdem ist Neues dazugekommen – drei Tipps, dann ist alles wieder in iCloud.')}</p>`}
    <div class="bk-btns"><button class="btn sm" id="exJson">${I('cloud')}${b.never ? t('Einrichten') : t('Jetzt sichern')}</button>
      <button class="btn sm secondary" id="imJson">${I('upload')}${t('Wiederherstellen')}</button></div>
    <p class="bk-rem">${every ? t('Erinnerung: {x}, nur bei neuen Daten', { x: every === 7 ? t('wöchentlich') : t('monatlich') }) : t('Erinnerung aus')}</p></section>`;
}
const relTime = ms => { const m = Math.round((Date.now() - ms) / 60000), d = new Date(ms);
  return m < 1 ? t('gerade eben') : m < 60 ? t('vor {n} Min.', { n: m }) : d.toDateString() === new Date().toDateString() ? t('heute, {h} Uhr', { h: d.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }) }) : fmtShort(d.toISOString().slice(0, 10)); };
function csvSheet() {
  openSheet(`${sheetHead(t('Als Tabelle exportieren'), t('CSV – öffnet in Excel, Numbers und Google Sheets'))}
    <div class="card list">${navRow('exCsv', 'book', t('Tagebuch'), t('Jede Mahlzeit mit Nährwerten'))}${navRow('exCsvW', 'scale', t('Körperdaten'), t('Gewicht, Wasser und Maße'))}</div>`, sh => {
    $('#exCsv', sh).onclick = () => { closeSheet(); exportDiaryCsv(); };
    $('#exCsvW', sh).onclick = () => { closeSheet(); exportBodyCsv(); };
  });
}
function exportDiaryCsv() {
  const rows = [['Datum', 'Mahlzeit', 'Lebensmittel', 'Marke', 'Menge (g)', 'kcal', 'Protein (g)', 'Kohlenhydrate (g)', 'Fett (g)', 'Zucker (g)', 'Ballaststoffe (g)', 'Salz (g)'].map(x => t(x))];
  for (const d of Object.keys(S.entries).sort()) for (const e of S.entries[d]) { const n = nutr(e.food, e.g); rows.push([d, mealName(e.meal), e.food.name, e.food.brand, r1(e.g), r0(n.kcal), r1(n.p), r1(n.c), r1(n.f), r1(n.sug), r1(n.fib), r1(n.salt)]); }
  download(`fitscan-diary-${today()}.csv`, csv(rows), 'text/csv');
}
function exportBodyCsv() {
  const ws = weightSeries(), ds = [...new Set([...Object.keys(S.weights), ...Object.keys(S.measures), ...Object.keys(S.water)])].sort();
  download(`fitscan-body-${today()}.csv`, csv([[t('Datum'), t('Gewicht (kg)'), t('Trend (kg)'), t('Wasser (ml)'), ...MEAS.map(m => `${t(m[1])} (${measUnit(m[0])})`)],
    ...ds.map(d => [d, S.weights[d] ?? '', S.weights[d] != null ? r1(trendAt(ws, d)) : '', S.water[d] ?? '', ...MEAS.map(m => S.measures[d]?.[m[0]] ?? '')])]), 'text/csv');
}

// ---------- Backup ----------
// A web app on the iPhone cannot write to iCloud Drive by itself – only through the share sheet, with the user's tap.
// So the backup is made as easy as that allows:
// - always the same file name: iOS replaces the old file, there is one current backup in iCloud Drive;
// - a guide the first time; after that, iOS remembers the folder, and a hint at the top of the screen shows where to
//   tap while the share sheet is open;
// - a reminder in the diary only when something changed since the last backup (weekly by default, or monthly, or never).
// Elsewhere (a computer) the file is downloaded.
const BACKUP_NAME = 'FitScan-Backup.json';
const iosSave = () => LANG === 'en' ? 'Save' : 'Sichern';   // the button in iOS's save dialog
const canShareFiles = () => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [new File(['{}'], BACKUP_NAME, { type: 'application/json' })] });
// A fingerprint of everything worth keeping (not the settings), to know whether there is something new to back up.
function dataHash(d = S) {
  const parts = [d.entries, d.weights, d.measures, d.foods, d.recipes, d.water, d.goals, d.profile, d.checkins, d.workouts];
  if (d.gym && (d.gym.sessions?.length || d.gym.plans?.length || Object.keys(d.gym.custom || {}).length)) parts.push(d.gym.sessions, d.gym.plans, d.gym.custom);
  const s = JSON.stringify(parts);
  let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) | 0;
  return h;
}
const backupEvery = () => S.settings.backupEvery ?? 7;
function backupState() {
  const st = S.settings; if (!st.lastBackup) return { never: true };
  const age = daysBetween(st.lastBackup, today()), fresh = st.backupHash === dataHash();
  return { age, fresh, ok: fresh || !backupEvery() || age < backupEvery() };
}
const backupAgeText = b => b.never ? t('Noch nie gesichert') : b.fresh ? t('Alles gesichert') + ' · ' + (b.age ? fmtShort(S.settings.lastBackup) : t('heute'))
  : b.age === 0 ? t('Heute gesichert') : t('Zuletzt gesichert: {d}', { d: fmtShort(S.settings.lastBackup) });

// The share sheet covers the lower half of the screen; above it, FitScan shows where to tap.
function backupCoach() {
  const el = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'bk-coach', role: 'status' }));
  el.innerHTML = `<span class="bk-coach-ic">${I('cloud')}</span><span>${tapPath(t('In Dateien sichern'), 'iCloud Drive', iosSave())}<small>${t('Fragt iOS nach: „Ersetzen“')}</small></span>`;
  requestAnimationFrame(() => el.classList.add('in'));
  return () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
}
// The backup holds the data, not the outline of the last body scan (bsGhost: only a positioning aid on this device).
const backupText = () => JSON.stringify({ app: 'fitscan', version: 3, exported: new Date().toISOString(), data: { ...S, settings: { ...S.settings, bsGhost: undefined } } }, null, 1);
async function exportBackup() {
  const text = backupText();
  const file = new File([text], BACKUP_NAME, { type: 'application/json' });
  let shared = false;
  if (canShareFiles()) {
    const done = backupCoach();
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') { done(); return; } }
    done();
  }
  if (!shared) download(BACKUP_NAME, text, 'application/json');
  Object.assign(S.settings, { lastBackup: today(), backupHash: dataHash() }); delete S.settings.backupNag; save(); rerender();
  toast(t(shared ? 'Backup gesichert' : 'Backup heruntergeladen'));
}
// The first time: the guide. After that one tap (the coach shows the rest).
const backupNow = () => S.settings.lastBackup ? exportBackup() : backupSheet();

function backupSheet() {
  const ios = canShareFiles(), b = backupState();
  openSheet(`${sheetHead(t('Backup in iCloud Drive'), b.never ? t('Einmal einrichten – danach reichen drei Tipps') : backupAgeText(b))}
    <div class="ms-conn" aria-hidden="true"><span class="ms-logo fs">${I('database')}</span><i class="ms-link"></i><span class="ms-logo bk-cl">${I('cloud')}</span></div>
    ${ios ? guideList([
      [t('„Jetzt sichern“ tippen'), t('Das Teilen-Menü von iOS geht auf.')],
      [t('„In Dateien sichern“ wählen'), `${tapPath(t('In Dateien sichern'))}<br>${t('Steht in der unteren Reihe – falls nicht zu sehen, nach links wischen.')}`],
      [t('iCloud Drive wählen und sichern'), `${tapPath('iCloud Drive', iosSave())}<br>${t('iOS merkt sich den Ort – beim nächsten Mal ist iCloud Drive schon ausgewählt.')}`],
      [t('Fragt iOS nach: „Ersetzen“ tippen'), t('So liegt dort immer genau ein aktuelles Backup: {n}', { n: `<b>${BACKUP_NAME}</b>` })]])
    : guideList([[t('„Jetzt sichern“ tippen'), t('Die Datei {n} wird heruntergeladen.', { n: `<b>${BACKUP_NAME}</b>` })], [t('In einen Cloud-Ordner legen'), t('Zum Beispiel iCloud Drive, OneDrive oder Google Drive – dann übersteht sie auch einen Gerätewechsel.')]])}
    <div class="card list"><div class="row-item"><span class="grow"><span class="nm">${t('Erinnern')}</span><span class="sub">${t('Nur wenn es Neues gibt – als kleiner Hinweis im Tagebuch')}</span></span></div>
      <div class="row-item">${seg('bkEvery', [[7, t('Wöchentlich')], [30, t('Monatlich')], [0, t('Nie')]], backupEvery(), 'sm grow-seg')}</div></div>
    <div class="stack"><button class="btn block big" id="bkGo">${I('cloud')}${t('Jetzt sichern')}</button>
      <button class="btn plain block" id="bkRestore">${t('Backup wiederherstellen')}</button></div>`, sh => {
    bindSeg(sh, 'bkEvery', v => { S.settings.backupEvery = +v; save(); rerender(); });
    $('#bkGo', sh).onclick = () => { closeSheet(); exportBackup(); };
    $('#bkRestore', sh).onclick = restoreSheet;
  });
}
// Google Drive: connecting, explained in three steps like the imports.
function driveConnectSheet() {
  openSheet(`${sheetHead(t('Automatisches Backup'), t('Mit deinem Google-Konto'))}
    <div class="ms-conn" aria-hidden="true"><span class="ms-logo fs">${I('database')}</span><i class="ms-link"></i><span class="ms-logo bk-cl">${I('cloud')}</span></div>
    ${guideList([
      [t('„Mit Google verbinden“ tippen'), t('Google fragt nach deinem Konto – zum Beispiel dasselbe wie für Gemini.')],
      [t('Zugriff erlauben'), t('FitScan darf nur seine eigene Backup-Datei anlegen und lesen – nichts anderes in deinem Drive.')],
      [t('Fertig'), t('Ab jetzt sichert FitScan jede Änderung von selbst. Ausschalten kannst du es jederzeit unter Profil › Einstellungen.')]])}
    <div class="stack"><button class="btn block big" id="gdConnect">${I('cloud')}${t('Mit Google verbinden')}</button>
      <button class="btn plain block" id="gdFile">${t('Lieber als Datei in iCloud Drive sichern')}</button></div>
    <p class="hint">${t('Die Datei {n} liegt in deinem Google Drive im Ordner „FitScan“. Auch auf einem neuen Handy holst du dort alles zurück.', { n: BACKUP_NAME })}</p>`, sh => {
    $('#gdConnect', sh).onclick = () => GD.authorize(false, 'connect');
    $('#gdFile', sh).onclick = backupSheet;
  });
}
function driveSheet() {
  const g = GD.info();
  openSheet(`${sheetHead(t('Automatisches Backup'), t('Google Drive · {e}', { e: esc(g.email) }))}
    <div class="card list">${switchRow('gdOn', t('Automatisch sichern'), g.on, t('Jede Änderung, ohne Tippen'))}</div>
    ${g.needsLogin ? `<button class="card banner" id="gdLogin"><span class="banner-ic">${I('cloud')}</span><span class="grow"><b>${t('Google-Anmeldung nötig')}</b><span class="sub">${t('Google möchte, dass du dich kurz neu anmeldest. Danach geht es wieder von selbst.')}</span></span>${I('chevR', 'chev')}</button>` : ''}
    <div class="card list">${navRow('gdNow', 'cloud', t('Jetzt sichern'), g.at ? t('Zuletzt: {t}', { t: relTime(g.at) }) : '')}
      ${navRow('gdRestore', 'download', t('Aus Google Drive wiederherstellen'), t('Ersetzt die Daten auf diesem Gerät'))}
      ${navRow('gdFile', 'share', t('Zusätzlich als Datei sichern'), t('Zum Beispiel in iCloud Drive'))}</div>
    <p class="hint">${t('Die Datei {n} liegt in deinem Google Drive im Ordner „FitScan“. FitScan sieht nur Dateien, die es selbst angelegt hat.', { n: BACKUP_NAME })}</p>
    <div class="card list"><button class="row-item danger-row" id="gdOff">${t('Google-Konto trennen')}</button></div>`, sh => {
    $('#gdOn', sh).onchange = e => GD.setOn(e.target.checked);
    if ($('#gdLogin', sh)) $('#gdLogin', sh).onclick = () => GD.authorize(false);
    $('#gdNow', sh).onclick = async () => { if (!GD.on()) return toast(t('Automatisches Backup ist aus')); closeSheet(); if (!await GD.sync({ force: true, quiet: false }) && !GD.info().busy) GD.authorize(false); };
    $('#gdRestore', sh).onclick = () => GD.restore();
    $('#gdFile', sh).onclick = backupSheet;
    $('#gdOff', sh).onclick = async () => { if (await confirmSheet({ title: t('Google-Konto trennen?'), text: t('FitScan sichert dann nicht mehr automatisch. Das Backup in deinem Google Drive bleibt erhalten.'), ok: t('Trennen'), danger: true })) { GD.disconnect(); closeSheet(); toast(t('Getrennt')); } };
  });
}
function restoreSheet() {
  if (GD.available()) return openSheet(`${sheetHead(t('Backup wiederherstellen'), t('Zum Beispiel auf einem neuen iPhone'))}
    <div class="card list">${navRow('rsDrive', 'cloud', t('Aus Google Drive'), t('Das automatische Backup – mit deinem Google-Konto anmelden'))}${navRow('rsFile', 'file', t('Aus einer Datei'), t('Zum Beispiel aus iCloud Drive'))}</div>
    <p class="hint">${t('Die Daten auf diesem Gerät werden durch das Backup ersetzt – Tagebuch, Gewicht, Ziele und eigene Lebensmittel.')}</p>`, sh => {
    $('#rsDrive', sh).onclick = () => GD.restore();
    $('#rsFile', sh).onclick = restoreFileSheet;
  });
  restoreFileSheet();
}
function restoreFileSheet() {
  openSheet(`${sheetHead(t('Backup wiederherstellen'), t('Zum Beispiel auf einem neuen iPhone'))}
    ${guideList([
      [t('„Backup auswählen“ tippen'), canShareFiles() ? tapPath(t('Durchsuchen'), 'iCloud Drive', BACKUP_NAME) : t('Die Datei {n} auswählen.', { n: `<b>${BACKUP_NAME}</b>` })],
      [t('Bestätigen'), t('Die Daten auf diesem Gerät werden durch das Backup ersetzt – Tagebuch, Gewicht, Ziele und eigene Lebensmittel.')]])}
    <div class="stack"><label class="btn block big">${I('upload')}${t('Backup auswählen')}<input type="file" class="bkFile" accept=".json,application/json" hidden></label></div>`, sh => {
    $('.bkFile', sh).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreBackup(f); };
  });
}
const restoreBackup = async f => restoreBackupText(await f.text());
async function restoreBackupText(text, confirmed = false) {
  let data; try { const j = JSON.parse(text); data = j.data || j; if (!data.entries || !data.goals) throw 0; } catch { return toast(t('Ungültige Backup-Datei')); }
  if (!confirmed && !await confirmSheet({ title: t('Backup importieren?'), text: t('Deine aktuellen Daten werden durch das Backup ersetzt.'), ok: t('Importieren') })) return;
  const keepLang = S.settings.lang, ghost = S.settings.bsGhost; S = sanitize(data); S.settings.lang ||= keepLang;
  if (ghost && !S.settings.bsGhost) S.settings.bsGhost = ghost;   // this device's outline stays
  if (GD.connected()) GD.adopt();   // from now on this device keeps the Drive backup up to date
  save(); setLang(S.settings.lang || LANG); applyTheme(); rerender(); toast(t('Backup importiert')); return true;
}
// A backup is already in Google Drive (another phone, or this one before): FitScan never overwrites it unasked.
async function clashSheet() {
  let info = '';
  try { const j = JSON.parse(await GD.remote()), d = j.data || j;
    const e = Object.keys(d.entries || {}).length, w = Object.keys(d.weights || {}).length;
    info = [t('Gesichert {t}', { t: relTime(Date.parse(j.exported)) }), e ? t('{n} Tage Tagebuch', { n: e }) : '', w ? t('{n} Gewichtswerte', { n: w }) : ''].filter(Boolean).join(' · '); } catch {}
  openSheet(`${sheetHead(t('Backup in Google Drive gefunden'), info)}
    <p class="lead">${t('Hast du FitScan schon auf einem anderen Handy benutzt? Dann hol dir hier deine Daten zurück. Ungefragt überschreibt FitScan das Backup nicht.')}</p>
    <div class="stack"><button class="btn block" id="clRestore">${I('download')}${t('Backup wiederherstellen')}</button>
      <button class="btn block secondary" id="clMine">${t('Durch dieses Gerät ersetzen')}</button></div>
    <p class="hint">${t('Wiederherstellen ersetzt die Daten auf diesem Gerät, „Ersetzen“ das Backup in Google Drive. Bis du entscheidest, sichert FitScan nicht.')}</p>`, sh => {
    $('#clRestore', sh).onclick = () => { closeSheet(); GD.restore(true); };
    $('#clMine', sh).onclick = async () => {
      if (!await confirmSheet({ title: t('Backup in Google Drive ersetzen?'), text: t('Das Backup dort wird durch die Daten auf diesem Gerät ersetzt.'), ok: t('Ersetzen'), danger: true })) return;
      GD.adopt(); rerender();
      if (!GD.tokenOk()) return GD.authorize(false);
      await GD.sync({ force: true, quiet: false }); rerender();
    };
  });
}
// The diary's note. With Google: set up the automatic backup (not again for two weeks after "later", never once it was
// switched off on purpose); urgent – shown first, "later" only for today – when Google wants a new sign-in or a backup
// found in the Drive waits for a decision. Without Google: the file reminder below.
function backupBanner() {
  if (GD.available()) {
    const later = S.settings.backupNag === today();
    if (GD.needsLogin()) return later ? null : { urgent: true, title: t('Backup pausiert'), sub: t('Google möchte, dass du dich kurz neu anmeldest – ein Tipp, dann geht es wieder von selbst.'), act: () => GD.authorize(false) };
    if (GD.clash()) return later ? null : { urgent: true, title: t('Backup in Google Drive gefunden'), sub: t('Wiederherstellen oder durch dieses Gerät ersetzen? Bis dahin sichert FitScan nicht.'), act: clashSheet };
    const st = S.settings, enough = Object.keys(S.entries).length + Object.keys(S.weights).length >= 7;
    if (GD.connected() || !enough || backupState().ok || (st.backupNag && daysBetween(st.backupNag, today()) < 14)) return null;
    return { title: t('Automatisches Backup einrichten'), sub: t('Deine Daten liegen nur auf diesem Gerät. Einmal mit Google verbinden – danach sichert FitScan von selbst.'), act: driveConnectSheet };
  }
  if (!backupDue()) return null;
  const nb = !S.settings.lastBackup;
  return { title: t(nb ? 'Backup in iCloud einrichten' : 'Backup aktualisieren'), sub: nb ? t('Deine Daten liegen nur auf diesem Gerät. Einmal einrichten, dauert eine Minute.') : t('Neues seit {d} – drei Tipps, dann ist alles in iCloud.', { d: fmtShort(S.settings.lastBackup) }), act: backupNow };
}
// The file reminder: once there is something worth keeping, then only when something changed since the last
// backup and the chosen interval has passed. "Later" hides it for a few days.
function backupDue() {
  const st = S.settings, every = backupEvery(); if (!every) return false;
  if (st.backupNag && daysBetween(st.backupNag, today()) < Math.min(every, 7)) return false;
  if (!st.lastBackup) return Object.keys(S.entries).length + Object.keys(S.weights).length >= 7;
  return daysBetween(st.lastBackup, today()) >= every && st.backupHash !== dataHash();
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
      <button class="gc-k" id="pK" aria-label="${t('Kalorienziel ändern')}"><b id="pKv"></b><span>kcal</span>${I('pencil')}</button>
      <div class="gc-mac" id="pMac"></div><p class="gc-sub" id="pSub"></p></div>
    <button class="btn block" id="pSave">${t('Ziele übernehmen')}</button></div>`, sh => {
    const kcalNow = c => custom ?? c.kcal;
    const effect = (kcal, c) => { const diff = kcal - c.tdee, wk = Math.abs(diff) * 7 / 7700;
      return wk < 0.05 ? t('Damit hältst du etwa dein Gewicht.') : t(diff < 0 ? 'Damit ≈ {r} kg weniger pro Woche' : 'Damit ≈ {r} kg mehr pro Woche', { r: de(wk, 2) }); };
    const upd = () => {
      readProfileForm(sh, p); p.activity = +$('#pAct').value; p.goal = segVal(sh, 'pGoal'); p.rate = +$('#pRate').value;
      const c = computeGoals(p), kcal = kcalNow(c), m = macrosFor(kcal, p.weight, p.goal);
      $('#pRateBox').classList.toggle('hidden', p.goal === 'maintain'); $('#pRateL').textContent = t('{r} kg pro Woche', { r: de(p.rate, 2) });
      $('#pKv').textContent = de(kcal);
      $('#pState').innerHTML = custom != null ? `<button class="link-btn inline" id="pReset">${t('Berechnet: {k} kcal', { k: de(c.kcal) })}</button>` : t('Berechnet');
      if ($('#pReset')) $('#pReset').onclick = () => { custom = null; upd(); };
      $('#pMac').innerHTML = MACROS.map(([k, l]) => `<div><span><i class="dot" style="background:var(--${k})"></i>${t(l)}</span><b>${m[k]} g</b></div>`).join('');
      $('#pSub').innerHTML = t('Grundumsatz {b} kcal · Gesamtumsatz ≈ {t} kcal', { b: de(c.bmr), t: de(c.tdee) }) + (custom != null ? '<br>' + effect(kcal, c) : '');
    };
    $$('input,select', sh).forEach(i => i.oninput = upd);
    bindSeg(sh, 'pSex', upd);
    // moving the tempo or picking another goal means: calculate again
    bindSeg(sh, 'pGoal', () => { custom = null; upd(); });
    $('#pRate').oninput = () => { custom = null; upd(); };
    $('#pK').onclick = () => { upd(); const c = computeGoals(p);
      numPad({ title: t('Kalorienziel'), value: kcalNow(c), unit: 'kcal', step: 50, min: 800, max: 8000, info: v => effect(v, c),
        reset: { value: c.kcal, label: t('Berechnet: {k} kcal', { k: de(c.kcal) }) }, onDone: v => { custom = v === computeGoals(p).kcal ? null : v; upd(); } }); };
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
  openSheet(`${sheetHead(t('Tagesziele'), t('Selbst festgelegt – die wöchentliche Prüfung ändert sie nicht, sie zeigt nur, was sie bewirken.'))}<div class="form">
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
  if (step === 0) { body = `<div class="onb-hero"><img src="icons/icon-192.png" alt=""><h1>FitScan</h1><p class="lead">${t('Kalorien und Makros tracken. Unbegrenzt scannen, ohne Konto – deine Daten bleiben auf deinem Gerät.')}</p>${seg('oLang', [['de', 'Deutsch'], ['en', 'English']], LANG, 'sm')}${S.trash.some(x => x.data?.all) ? `<button class="btn block secondary onb-unwipe" id="oUnwipe">${I('undo')}${t('Gelöschte Daten wiederherstellen')}</button>` : ''}<button class="link onb-restore" id="oRestore">${t('Schon FitScan benutzt? Backup wiederherstellen')}</button></div>`; next = t("Los geht's"); }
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
    q('#oInfo').textContent = t('Geschätzter Verbrauch ≈ {t} kcal. Einmal pro Woche prüft FitScan, ob dein Ziel noch zu deinem gemessenen Verbrauch passt.', { t: de(c.tdee) }); };
  $$('.opt', el).forEach(b => b.onclick = () => { $$('.opt', el).forEach(x => { x.classList.toggle('on', x === b); x.querySelector('.ck').classList.toggle('on', x === b); }); if (step === 1) d.goal = b.dataset.v; else d.activity = +b.dataset.v; });
  bindSeg(el, 'oLang', l => { setLang(l); save(); render(); onboarding(0, d); });
  bindSeg(el, 'pSex', () => {});
  if (step === 4) { plan(); if (q('#oRate')) q('#oRate').oninput = e => { d.rate = +e.target.value; plan(); }; }
  if (q('#oB')) q('#oB').onclick = () => { read(); onboarding(step - 1, d); };
  q('#oSkip').onclick = () => { S.settings.onboarded = true; save(); el.remove(); render(); };
  if (q('#oUnwipe')) q('#oUnwipe').onclick = () => { const it = S.trash.find(x => x.data?.all); if (!it) return; trashRestore(it); S.settings.onboarded = true; save(); el.remove(); go('diary'); toast(t('Alle Daten wiederhergestellt')); };
  if (q('#oRestore')) q('#oRestore').onclick = () => { S.settings.onboarded = true; save(); el.remove(); render(); restoreSheet(); };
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
if (!GD.returning() && !checkShareLink() && !resumeMfpWizard()) {
  if (!S.settings.onboarded && !S.profile) onboarding(0);
  // Profiles from before name and birth date existed: ask once.
  else if (S.profile && (!S.profile.name || !S.profile.born) && !S.settings.profileAsked) setTimeout(() => completeProfileSheet(true), 400);
}
// Back from Google (connecting, restoring), or a quiet new sign-in when there is something new to back up.
GD.boot();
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
