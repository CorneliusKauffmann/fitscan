'use strict';
/* FitScan – body: age from birth date, BMI, body-fat estimates (tape, calipers, visual, scale), profile card. */
const ageFrom = born => { const b = new Date(born + 'T12:00:00'), n = new Date(); return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0); };
const validBorn = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && ageFrom(s) >= 12 && ageFrom(s) <= 110;
const currentWeight = () => weightSeries().at(-1)?.t || S.profile?.weight || null;
const bmiOf = (w, h) => w && h ? w / (h / 100) ** 2 : null;
const clampBf = x => Number.isFinite(x) ? Math.min(60, Math.max(3, x)) : null;
const log10 = Math.log10;

// U.S. Navy circumference method (Hodgdon & Beckett), metric form. Typical error ±3–4 %.
const bfNavy = (p, { neck, waist, hip }) => {
  if (!neck || !waist || !p.height || (p.sex === 'f' && !hip)) return null;
  const x = p.sex === 'f' ? 495 / (1.29579 - 0.35004 * log10(waist + hip - neck) + 0.221 * log10(p.height)) - 450
    : waist > neck ? 495 / (1.0324 - 0.19077 * log10(waist - neck) + 0.15456 * log10(p.height)) - 450 : NaN;
  return clampBf(x);
};
// Relative Fat Mass (Woolcott & Bergman 2018): height and waist only.
const bfRFM = (p, waist) => waist && p.height ? clampBf((p.sex === 'f' ? 76 : 64) - 20 * p.height / waist) : null;
// Jackson-Pollock 3-site skinfolds + Siri. Men: chest, abdomen, thigh; women: triceps, suprailiac, thigh (mm).
const bfSkin = (p, sum) => {
  if (!(sum > 0) || !p.age) return null;
  const D = p.sex === 'f' ? 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * p.age
    : 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * p.age;
  return clampBf(495 / D - 450);
};
// Deurenberg 1991 – from BMI, age and sex. Rough (±5 % and worse for very muscular people), only a fallback.
const bfBMI = (p, w) => { const b = bmiOf(w, p.height); return b && p.age ? clampBf(1.2 * b + 0.23 * p.age - 10.8 * (p.sex === 'f' ? 0 : 1) - 5.4) : null; };

const BF_CLASSES = { m: [[6, 'Essentielles Fett'], [14, 'Athletisch'], [18, 'Fit'], [25, 'Durchschnitt'], [99, 'Erhöht']], f: [[14, 'Essentielles Fett'], [21, 'Athletisch'], [25, 'Fit'], [32, 'Durchschnitt'], [99, 'Erhöht']] };
const bfClass = (bf, sex) => t(BF_CLASSES[sex === 'f' ? 'f' : 'm'].find(([max]) => bf < max)[1]);
const BF_LOOK = {
  m: [[8, '6–9 %', 'Sehr definiert, Adern am Bauch, Sixpack klar sichtbar'], [12, '10–13 %', 'Sixpack sichtbar, klare Muskelkonturen'], [16, '14–17 %', 'Bauchmuskeln angedeutet, Konturen leicht weich'],
    [20, '18–22 %', 'Kein Sixpack, flacher bis leicht runder Bauch'], [25, '23–27 %', 'Deutlicher Bauch, weiche Konturen, Hüftpolster'], [30, '28–32 %', 'Runder Bauch, wenig Muskelkonturen sichtbar'], [36, 'über 33 %', 'Bauch steht deutlich vor, Fett an Brust und Rücken']],
  f: [[16, '14–17 %', 'Athletisch, Bauchmuskeln und Schultern definiert'], [20, '18–22 %', 'Fit, schlanke Taille, leichte Definition an Armen und Beinen'], [25, '23–27 %', 'Durchschnittlich, weiche Konturen, kaum Definition'],
    [30, '28–32 %', 'Runder an Hüfte, Po und Oberschenkeln, leichter Bauch'], [35, '33–37 %', 'Deutliche Rundungen, Bauch und Oberarme weicher'], [41, 'über 38 %', 'Fett an Bauch, Hüfte und Oberschenkeln deutlich']],
};
const BF_METHODS = [['tape', 'Maßband'], ['skin', 'Zange'], ['look', 'Optik'], ['scale', 'Waage']];
const BF_METHOD_NAME = { tape: 'Maßband', skin: 'Hautfaltenzange', look: 'Optische Schätzung', scale: 'Waage / Messung', bmi: 'Schätzung aus BMI', cam: 'Kamera-Schätzung', ai: 'KI-Analyse' };
const bfMethodName = x => t(x.m === 'cam' && x.ai?.w > 0 ? 'Kamera + KI-Blick' : BF_METHOD_NAME[x.m] || 'Messung');

// Latest measured value (any method) or null.
function lastBf() {
  const d = Object.keys(S.measures).filter(k => S.measures[k].bf != null).sort().pop();
  return d ? { d, v: S.measures[d].bf, m: S.measures[d].bfm || '', ai: S.measures[d].bfai || null } : null;
}
function bodyComp(bf, w, h) {
  if (bf == null || !w) return null;
  const fat = w * bf / 100, lean = w - fat, hm = h / 100;
  return { fat, lean, ffmi: hm ? lean / hm / hm + 6.1 * (1.8 - hm) : null };
}

function bodyFatSheet(d = today(), method = null) {
  const p = S.profile;
  if (!p) return toast(t('Bitte zuerst dein Profil einrichten'));
  const last = Object.keys(S.measures).sort().map(k => S.measures[k]).reduce((a, m) => ({ ...a, ...m }), {}), w = currentWeight();
  const f = p.sex === 'f', skins = f ? [['triceps', 'Trizeps'], ['suprailiac', 'Hüfte (über dem Beckenkamm)'], ['thighS', 'Oberschenkel']] : [['chestS', 'Brust'], ['abdomen', 'Bauch (neben dem Nabel)'], ['thighS', 'Oberschenkel']];
  let m = method || (S.settings.bfMethod && BF_METHODS.some(x => x[0] === S.settings.bfMethod) ? S.settings.bfMethod : 'tape'), look = null, res = null;
  const body = () => {
    if (m === 'tape') return `<div class="grid${f ? 3 : 2}">${field('bfNeck', t('Hals'), inputNum(last.neck), { unit: 'cm' })}${field('bfWaist', t('Taille'), inputNum(last.waist), { unit: 'cm' })}${f ? field('bfHip', t('Hüfte'), inputNum(last.hip), { unit: 'cm' }) : ''}</div>
      <p class="hint">${t(f ? 'Hals unterhalb des Kehlkopfs, Taille an der schmalsten Stelle, Hüfte an der breitesten Stelle des Pos.' : 'Hals unterhalb des Kehlkopfs, Taille auf Höhe des Bauchnabels.')} ${t('Morgens, entspannt ausatmen, Bauch nicht einziehen. Genauigkeit etwa ±3–4 %.')} ${t('Der Hals hat kaum Fett – die Formel nutzt ihn als Maß für deinen Körperbau.')}</p>`;
    if (m === 'skin') return `<div class="grid3">${skins.map(([k, l]) => field('bfS_' + k, t(l), '', { unit: 'mm' })).join('')}</div>
      <p class="hint">${t('Mit einer Hautfaltenzange (Caliper) auf der rechten Körperseite messen, jede Stelle zweimal, Mittelwert eintragen. Formel nach Jackson & Pollock, Genauigkeit etwa ±3–5 %.')}</p>`;
    if (m === 'look') return `<div class="card list">${BF_LOOK[f ? 'f' : 'm'].map(([v, r, s]) => `<button class="row-item opt${look === v ? ' on' : ''}" data-look="${v}"><span class="grow"><span class="nm">${r}</span><span class="sub">${t(s)}</span></span><span class="ck${look === v ? ' on' : ''}">${I('check')}</span></button>`).join('')}</div>
      <p class="hint">${t('Vergleiche dich morgens im Spiegel bei gutem Licht. Grobe Einordnung, etwa ±5 % – gut als Startwert, für den Verlauf besser Maßband oder Zange.')}</p>`;
    return `${field('bfScale', t('Körperfett'), inputNum(last.bf), { unit: '%' })}<p class="hint">${t('Von einer Körperfettwaage, einer BIA-Messung im Studio oder einem DEXA-Scan. Waagen schwanken mit dem Wasserhaushalt – immer zur gleichen Tageszeit messen.')}</p>`;
  };
  const calc = sh => {
    const v = id => num($('#' + id, sh)?.value || '', 0, 500) || null;
    let extra = '';
    if (m === 'tape') {
      const x = { neck: v('bfNeck'), waist: v('bfWaist'), hip: v('bfHip') }; res = bfNavy(p, x); const r = bfRFM(p, x.waist);
      // the DEXA-fitted model of the camera scan, from the tape waist (needs weight and age)
      const dx = x.waist && w ? BS.fromWaist(p, w, x.waist, { sport: !!S.settings.bsSport, ref: bsRefOff() }) : null;
      extra = [res != null && r != null ? t('Zweite Formel (RFM, nur Taille): {v} %', { v: de(r, 1) }) : '', dx ? t('DEXA-Modell (Taille, Gewicht, Größe, Alter): {v} %', { v: de(dx.bf, 1) }) : ''].filter(Boolean).join('<br>');
    }
    else if (m === 'skin') { const vals = skins.map(([k]) => v('bfS_' + k)); res = vals.every(x => x > 0) ? bfSkin(p, vals.reduce((a, b) => a + b, 0)) : null; }
    else if (m === 'look') res = look;
    else { const x = v('bfScale'); res = x >= 3 && x <= 70 ? x : null; }
    const est = bfBMI(p, w), c = res != null ? bodyComp(res, w, p.height) : null;
    $('#bfOut', sh).innerHTML = res != null ? `<div class="plan-k"><b>${de(res, 1)}</b> %</div><span class="sub">${bfClass(res, p.sex)}${c ? ' · ' + t('Fettmasse {a} kg · Magermasse {b} kg', { a: de(c.fat, 1), b: de(c.lean, 1) }) : ''}</span>${extra ? `<span class="sub">${extra}</span>` : ''}`
      : `<span class="sub">${est != null ? t('Ohne Messung grob geschätzt aus BMI und Alter: ≈ {v} %', { v: de(est, 0) }) : t('Werte eingeben, um dein Körperfett zu berechnen.')}</span>`;
    $('#bfSave', sh).disabled = res == null;
  };
  openSheet(`${sheetHead(t('Körperfett bestimmen'), t('Wähle eine Methode. Am aussagekräftigsten ist der Verlauf – miss immer gleich.'))}<div class="form">
    <button class="cam-cta" id="bfCamGo"><span class="cam-ic">${I('camera')}</span><span class="grow"><b>${t('Mit KI schätzen')}</b><span class="sub">${t('Drei Fotos, etwa eine Minute – die KI schätzt dein Körperfett')}</span></span>${I('chevR')}</button>
    ${seg('bfM', BF_METHODS.map(([k, l]) => [k, t(l)]), m)}
    <div id="bfBody"></div>
    <div class="card plan-mini" id="bfOut"></div>
    <label class="field"><span>${t('Datum')}</span><span class="field-in"><input id="bfD" type="date" value="${d}" max="${today()}"></span></label>
    <button class="btn block" id="bfSave">${t('Speichern')}</button></div>`, sh => {
    const draw = () => {
      $('#bfBody', sh).innerHTML = body();
      $$('input', $('#bfBody', sh)).forEach(i => i.oninput = () => calc(sh));
      $$('[data-look]', sh).forEach(b => b.onclick = () => { look = +b.dataset.look; $$('[data-look]', sh).forEach(x => { x.classList.toggle('on', x === b); x.querySelector('.ck').classList.toggle('on', x === b); }); calc(sh); });
      calc(sh);
    };
    bindSeg(sh, 'bfM', k => { m = k; draw(); });
    $('#bfCamGo', sh).onclick = () => { closeSheet(); setTimeout(() => bfCamera(d), 250); };
    draw();
    $('#bfSave', sh).onclick = () => {
      if (res == null) return;
      const day = $('#bfD', sh).value || d, o = { ...(S.measures[day] || {}), bf: Math.round(res * 10) / 10, bfm: m }; delete o.bfci; delete o.bfv; delete o.bfcam; delete o.bfai;
      if (m === 'tape') for (const [k, id] of [['neck', 'bfNeck'], ['waist', 'bfWaist'], ['hip', 'bfHip']]) { const x = num($('#' + id, sh)?.value || '', 0, 500); if (x > 0) o[k] = x; }
      S.measures[day] = o; S.settings.bfMethod = m;
      save(); closeSheet(); rerender();
      toast(t('Körperfett {v} % gespeichert', { v: de(o.bf, 1) }));
    };
  });
}

// ---------- Profile card (top of the profile tab) ----------
function profileCard() {
  const p = S.profile;
  if (!p) return `<button class="card profile-card" id="pcOpen"><span class="avatar">${I('user')}</span><span class="grow"><b>${t('Profil einrichten')}</b><span class="sub">${t('Name, Größe, Gewicht und Ziel – in einer Minute')}</span></span>${I('chevR', 'chev')}</button>`;
  const w = currentWeight(), bmi = bmiOf(w, p.height), lb = lastBf(), est = lb ? null : bfBMI(p, w), bf = lb ? lb.v : est, c = bodyComp(bf, w, p.height);
  const initials = (p.name || '').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const toGo = p.goalWeight && w ? p.goalWeight - w : null;
  const meta = [p.age ? t('{n} Jahre', { n: p.age }) : '', p.height ? `${p.height} cm` : '', t(p.sex === 'f' ? 'Weiblich' : 'Männlich')].filter(Boolean).join(' · ');
  return `<section class="card profile-card-wrap">
    <button class="profile-card" id="pcOpen"><span class="avatar">${initials ? esc(initials) : I('user')}</span><span class="grow"><b>${p.name ? esc(p.name) : t('Dein Profil')}</b><span class="sub">${meta}</span></span>${I('chevR', 'chev')}</button>
    ${!p.name || !p.born ? `<button class="link-btn" id="pcComplete">${I('plus')}${t('Profil vervollständigen')}</button>` : ''}
    <div class="grid4 pc-stats">${stat(t('Gewicht'), w ? de(w, 1) : '–', 'kg')}${stat('BMI', bmi ? de(bmi, 1) : '–')}
      ${stat(t('Körperfett'), bf != null ? (lb ? '' : '≈') + de(bf, lb ? 1 : 0) : '–', '%')}
      ${toGo != null && Math.abs(toGo) >= 0.1 ? stat(t('Bis zum Ziel'), signed(toGo, 1), 'kg') : stat(t('Magermasse'), c ? de(c.lean, 1) : '–', 'kg')}</div>
    <p class="hint flush">${lb ? t('Körperfett zuletzt {d} · {m}', { d: fmtDate(lb.d), m: bfMethodName(lb) }) + (c?.ffmi ? ' · FFMI ' + de(c.ffmi, 1) : '') : t('Körperfett nur grob aus BMI geschätzt – miss es für einen echten Wert.')}</p>
    <button class="btn secondary block" id="pcBf">${I('ruler')}${t('Körperfett bestimmen')}</button></section>`;
}
function bindProfileCard(v) {
  $('#pcOpen', v).onclick = () => S.profile ? profileSheet() : onboarding(1);
  if ($('#pcComplete', v)) $('#pcComplete', v).onclick = () => completeProfileSheet();
  if ($('#pcBf', v)) $('#pcBf', v).onclick = () => bodyFatSheet();
}

// Asked once for people who set up FitScan before name and birth date existed.
function completeProfileSheet(auto = false) {
  const p = { ...S.profile };
  if (auto) { S.settings.profileAsked = today(); save(); }
  openSheet(`${sheetHead(t('Profil vervollständigen'), t('Mit Geburtsdatum stimmt dein Alter – und damit dein Verbrauch – automatisch jedes Jahr.'))}<div class="form">${profileForm(p)}
    <button class="btn block" id="cpSave">${t('Speichern')}</button>${auto ? `<button class="btn plain block" data-close>${t('Später')}</button>` : ''}</div>`, sh => {
    $('#cpSave', sh).onclick = () => {
      readProfileForm(sh, p); if (!validProfile(p)) return toast(t('Bitte Werte prüfen'));
      S.profile = p;
      if (!S.goals.manual) { const c = computeGoals(p); S.goals = { kcal: c.kcal, p: c.p, c: c.c, f: c.f, manual: false }; }
      if (!S.weights[today()] && p.weight) S.weights[today()] = r1(p.weight);
      save(); closeSheet(); rerender(); toast(t(p.name ? 'Danke, {n}!' : 'Gespeichert', { n: p.name }));
    };
  });
}
