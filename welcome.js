'use strict';
/* FitScan – getting started, for a friend who got the invite link:
   1. Install guide (in the browser): full screen, an animated iPhone shows where to tap to put FitScan on the home
      screen, the matching step list runs along, an arrow points at the real button. On an iPhone this matters: Safari
      and the home-screen app keep separate data, so the setup should happen in the app.
   2. Setup wizard (in the app, the first time): full screen, one question per screen – Google account (automatic
      backup), Gemini key (AI features), goal, about you, height and weight on a ruler, activity, plan.
   3. The invite itself (Profile › Freunde einladen): a WhatsApp message with the link and a preview of what friends see. */

// ---------- Where are we? ----------
const isAndroid = /Android/i.test(navigator.userAgent);
const safariMajor = () => +(navigator.userAgent.match(/Version\/(\d+)/)?.[1] || 0);
// Safari itself – not Chrome, Firefox, Edge or an app's built-in browser on the iPhone
const isIOSSafari = () => isIOS && /Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent);
const APP_URL = location.origin + location.pathname.replace(/index\.html$/, '');
const HOST = location.hostname || 'fitscan';
// Invites always lead to the real FitScan – also when sent from the development version (dev.… on Cloudflare Pages).
const INVITE_URL = /\.fitscan-3f3\.pages\.dev$/.test(location.hostname) ? 'https://fitscan-3f3.pages.dev/' : APP_URL;
// The invite code this browser was let in with (set by the access page, functions/_middleware.js). Only there on the
// locked site – so it also tells whether FitScan runs behind the invite code at all.
const gateCode = () => { try { return localStorage.getItem('fitscan-code') || ''; } catch { return ''; } };
// This address with the code in it (Safari keeps its own cookies apart from Chrome: the code field comes filled in)
const hereWithCode = () => { const c = gateCode(); if (!c) return location.href; const u = new URL(location.href); u.searchParams.set('code', c); return u.href; };
const inviter = () => { try { return (new URLSearchParams(location.search).get('von') || '').trim().slice(0, 30); } catch { return ''; } };
const WEB_KEY = 'fitscan-web';          // the user chose to use FitScan in the browser
let installEvt = null;                  // Android/Chrome: the browser's own install prompt
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#igInstall')?.classList.remove('hidden'); });

// ---------- 1. Install guide ----------
// The scenes of the animation, per phone: what the phone shows (data-s) and where the finger taps (tgt).
function igScenes() {
  if (isAndroid) return [
    { s: 'menu', tgt: '.ig-dots', l: t('Oben rechts auf ⋮ tippen') },
    { s: 'install', tgt: '.ig-menu .hl', l: t('„App installieren“ wählen'), sub: t('Manchmal heißt es „Zum Startbildschirm hinzufügen“.') },
    { s: 'add', tgt: '.ig-dlg .hl', l: t('„Installieren“ bestätigen') },
    { s: 'open', tgt: '.ig-home .me', l: t('FitScan auf dem Startbildschirm öffnen') }];
  const neu = !isIOS || safariMajor() >= 26 || !safariMajor();
  return [
    ...(neu ? [{ s: 'more', tgt: '.ig-pm', l: t('Links in der Adressleiste auf ☰ tippen'), sub: t('Bei manchen iPhones ist es ⋯ unten rechts.') }, { s: 'share', tgt: '.ig-menu .hl', l: t('„Teilen“ wählen') }]
      : [{ s: 'share0', tgt: '.ig-shr', l: t('Unten auf das Teilen-Symbol tippen') }]),
    { s: 'home', tgt: '.ig-sheet .hl', l: t('„Zum Home-Bildschirm“ wählen'), sub: t('Nicht zu sehen? Im Menü nach oben wischen oder auf „Mehr“ tippen.') },
    { s: 'add', tgt: '.ig-dlg .hl', l: t('Oben rechts „Hinzufügen“ tippen') },
    { s: 'open', tgt: '.ig-home .me', l: t('FitScan auf dem Home-Bildschirm öffnen'),
      sub: gateCode() ? t('Die App fragt dort einmal nach deinem Zugangscode: {c}', { c: esc(gateCode()) }) : '' }];
}
// The phone: a page in the browser with its bar, and every overlay the scenes need.
function igPhone() {
  const ico = '<img src="icons/icon-192.png" alt="">', apps = n => Array.from({ length: n }, (_, i) => `<i style="--h:${(i * 47) % 360}"></i>`).join('');
  const page = `<div class="ig-pg"><div class="ig-pg-h">${ico}<b>FitScan</b></div><i class="ig-ln" style="width:70%"></i><i class="ig-ln" style="width:52%"></i><div class="ig-card"></div><div class="ig-card s"></div></div>`;
  const bar = isAndroid ? `<div class="ig-abar"><span class="ig-url">fitscan</span><span class="ig-dots">${I('more')}</span></div>`
    : `<div class="ig-bar"><span class="ig-bk">${I('chevL')}</span><span class="ig-url"><i class="ig-pm">${I('pmenu')}</i><em>${esc(HOST)}</em>${I('reload')}</span><span class="ig-tabs">${I('tabs')}</span><span class="ig-shr">${I('share')}</span></div>`;
  const menu = isAndroid ? `<div class="ig-menu and"><span>${t('Neuer Tab')}</span><span>${t('Lesezeichen')}</span><span>${t('Verlauf')}</span><span class="hl">${t('App installieren')}</span></div>`
    : `<div class="ig-menu"><span>${I('translate')}${t('Übersetzen')}</span><span class="hl">${I('share')}${t('Teilen')}</span><span>${I('book')}${t('Lesezeichen')}</span></div>`;
  const sheet = `<div class="ig-sheet"><div class="ig-sh-h">${ico}<span><b>FitScan</b><small>${esc(HOST)}</small></span></div><div class="ig-sh-apps">${apps(4)}</div>
    <span>${t('Kopieren')}</span><span>${t('Zur Leseliste')}</span><span class="hl">${t('Zum Home-Bildschirm')}<em>${I('plus')}</em></span><span>${t('Lesezeichen hinzufügen')}</span></div>`;
  const dlg = isAndroid ? `<div class="ig-dlg and"><b>${t('App installieren?')}</b><div class="ig-dlg-a">${ico}<span>FitScan</span></div><div class="ig-dlg-f"><span>${t('Abbrechen')}</span><span class="hl">${t('Installieren')}</span></div></div>`
    : `<div class="ig-dlg"><div class="ig-dlg-t"><span>${t('Abbrechen')}</span><b>${t('Zum Home-Bildschirm')}</b><span class="hl">${t('Hinzufügen')}</span></div><div class="ig-dlg-a">${ico}<span>FitScan</span></div><div class="ig-dlg-w">${t('Als Web-App öffnen')}<i></i></div></div>`;
  const home = `<div class="ig-home"><div class="ig-grid">${apps(10)}<span class="me">${ico}<small>FitScan</small></span></div></div>`;
  const old = isIOS && safariMajor() > 0 && safariMajor() < 26;
  return `<div class="ig-ph${isAndroid ? ' and' : old ? ' old' : ''}" data-s=""><div class="ig-scr">${page}${bar}${menu}${sheet}${dlg}${home}<div class="ig-launch">${ico}</div><i class="ig-tap"></i></div></div>`;
}
// Should the guide show? In a browser on a phone, before anything was entered, unless the user chose the browser.
function wantInstallGuide() {
  if (isStandalone() || S.profile || hasOwnData()) return false;
  try { if (localStorage.getItem(WEB_KEY)) return false; } catch {}
  return isIOS || isAndroid || !!inviter();
}
function installGuide({ preview = false } = {}) {
  if (!preview && !wantInstallGuide()) return false;
  const who = inviter() || (preview ? S.profile?.name || '' : ''), phone = isIOS || isAndroid || preview, scenes = igScenes();
  const otherBrowser = isIOS && !isIOSSafari() && !preview;
  const el = $('#inst') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'inst', className: 'inst' }));
  el.innerHTML = `<div class="inst-in">
    ${preview ? `<button class="icon-plain inst-x" id="igClose" aria-label="${t('Schließen')}">${I('x')}</button>` : ''}
    <div class="inst-hi"><img src="icons/icon-192.png" alt=""><span>${who ? t('{n} hat dich zu FitScan eingeladen', { n: esc(who) }) : t('Kalorien, Training und Körper in einer App')}</span></div>
    <h1>${phone ? t('Hol dir FitScan auf deinen Home-Bildschirm') : t('FitScan ist für dein Handy gemacht')}</h1>
    <p class="lead">${phone ? t('Dann startet es wie eine echte App – im Vollbild, ohne Adressleiste. Dauert 20 Sekunden, ohne App Store und ohne Konto.')
      : t('Öffne diesen Link auf deinem iPhone oder Android-Handy – dort zeigt FitScan dir, wie du es auf den Home-Bildschirm holst.')}</p>
    ${otherBrowser ? `<div class="ig-safari">${I('compass')}<p>${t('Das geht nur in Safari. Öffne den Link zuerst dort:')}</p><a class="btn block" href="x-safari-${esc(hereWithCode())}">${t('In Safari öffnen')}</a><button class="btn block plain" id="igCopy">${t('Link kopieren')}</button></div>` : ''}
    ${phone ? `<div class="ig-stage">${igPhone()}</div>
      <ol class="ig-steps">${scenes.map((x, i) => `<li data-i="${i}"><span class="ig-n">${i + 1}</span><span><b>${x.l}</b>${x.sub ? `<small>${x.sub}</small>` : ''}</span></li>`).join('')}</ol>
      ${isAndroid ? `<button class="btn block big${installEvt ? '' : ' hidden'}" id="igInstall">${I('download')}${t('Jetzt installieren')}</button>` : ''}
      ${isIOS && !otherBrowser ? `<p class="hint ig-why">${t('Kein „Zum Home-Bildschirm“ zu finden? Dann ist das hier nicht Safari – öffne den Link dort:')} <a href="x-safari-${esc(hereWithCode())}">${t('In Safari öffnen')}</a></p>` : ''}`
    : `<div class="ig-url-box"><span>${esc(APP_URL.replace(/^https?:\/\//, ''))}</span><button class="btn sm" id="igCopy">${t('Link kopieren')}</button></div>`}
    ${preview ? `<button class="btn block" id="igDone">${t('Fertig')}</button>`
      : `<button class="link ig-web" id="igWeb">${t('Erst mal im Browser ausprobieren')}</button><p class="hint ig-web-h">${phone && isIOS ? t('Was du im Browser einträgst, sieht die App auf dem Home-Bildschirm später nicht – auf dem iPhone haben beide getrennte Speicher.') : ''}</p>`}
  </div>${phone && !preview && !isAndroid && !otherBrowser ? `<div class="ig-point ${scenes[0].s === 'share0' ? 'mid' : 'lft'}"><span>${scenes[0].l}</span>${I('arrowR')}</div>` : ''}`;
  el.classList.toggle('pv', preview);
  const close = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  if ($('#igCopy', el)) $('#igCopy', el).onclick = async () => { try { await navigator.clipboard.writeText(hereWithCode()); toast(t('Link kopiert')); } catch { toast(hereWithCode()); } };
  if ($('#igInstall', el)) $('#igInstall', el).onclick = async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; };
  if ($('#igWeb', el)) $('#igWeb', el).onclick = () => { try { localStorage.setItem(WEB_KEY, '1'); } catch {} close(); if (!S.settings.onboarded && !S.profile) onboarding(0); };
  if ($('#igClose', el)) $('#igClose', el).onclick = close;
  if ($('#igDone', el)) $('#igDone', el).onclick = close;
  // the animation: one scene after the other; the finger taps, then the next one comes; tapping a step jumps there
  const ph = $('.ig-ph', el), tap = $('.ig-tap', el); let i = -1, timer = null, aim = null, hold = 0;
  const show = k => {
    if (!ph || !el.isConnected) return;
    i = k % scenes.length; const sc = scenes[i];
    ph.dataset.s = sc.s; ph.classList.remove('launch', 'tapped');
    $$('.ig-steps li', el).forEach(li => { li.classList.toggle('on', +li.dataset.i === i); li.classList.toggle('done', +li.dataset.i < i); });
    // the finger goes to its target once the menu or sheet of this scene has slid in
    clearTimeout(timer); clearTimeout(aim);
    aim = setTimeout(() => {
      const tg = $(sc.tgt, ph); if (!tg) return;
      const a = ph.querySelector('.ig-scr').getBoundingClientRect(), r = tg.getBoundingClientRect();
      tap.style.left = (r.left - a.left + r.width / 2) + 'px'; tap.style.top = (r.top - a.top + r.height / 2) + 'px';
      tap.classList.remove('go'); void tap.offsetWidth; tap.classList.add('go');
    }, 420);
    timer = setTimeout(() => { ph.classList.add('tapped'); if (sc.s === 'open') ph.classList.add('launch');
      timer = setTimeout(() => show(i + 1), sc.s === 'open' ? 2200 : 900); }, 1950 + hold);
    hold = 0;
  };
  $$('.ig-steps li', el).forEach(li => li.onclick = () => { hold = 1500; show(+li.dataset.i); });
  if (ph) setTimeout(() => show(0), 350);
  return true;
}

// ---------- 2. Setup wizard ----------
const ONB_KEY = 'fitscan-onb';
const onbSave = (step, d) => { try { localStorage.setItem(ONB_KEY, JSON.stringify({ step, d, at: Date.now() })); } catch {} };
const onbClear = () => { try { localStorage.removeItem(ONB_KEY); } catch {} };
// Back from Google: continue where the wizard was, within an hour. FitScan closed half-way through the first setup:
// continue too – but not once there is a profile (the setup was finished or skipped another way).
function onbResume(fromGoogle = false) {
  let o = null; try { o = JSON.parse(localStorage.getItem(ONB_KEY)); } catch {}
  if (!o?.d || Date.now() - o.at > 3600e3 || (!fromGoogle && (S.profile || S.settings.onboarded))) { onbClear(); return false; }
  onboarding(o.step, o.d); return true;
}
const facts = rows => `<div class="card list ob-facts">${rows.map(([ic, a, b]) => `<div class="row-item iconed"><span class="row-ic">${I(ic)}</span><span class="grow"><span class="nm">${a}</span><span class="sub">${b}</span></span></div>`).join('')}</div>`;
const conn = (a, b, cls = '') => `<div class="ob-conn ${cls}" aria-hidden="true"><span class="ob-logo">${a}</span><i class="ob-wire"><b></b><b></b><b></b></i><span class="ob-logo">${b}</span></div>`;
// A ruler to pick a number by swiping (10 px per unit); the number above can also be typed in.
function ruler(id, { min, max, val, unit, dec = 0, label }) {
  const marks = []; for (let v = Math.ceil(min / 10) * 10; v <= max; v += 10) marks.push(`<span style="left:${(v - min) * 10}px">${v}</span>`);
  return `<div class="rl" id="${id}" data-min="${min}" data-max="${max}" data-dec="${dec}"><div class="rl-h"><span>${label}</span><label class="rl-v"><input inputmode="decimal" value="${de(val, dec)}" aria-label="${label}"><em>${unit}</em></label></div>
    <div class="rl-s"><div class="rl-t" style="width:${(max - min) * 10}px">${marks.join('')}</div></div><i class="rl-c"></i></div>`;
}
function bindRuler(root, id, val, on) {
  const r = $('#' + id, root), sc = $('.rl-s', r), inp = $('input', r), min = +r.dataset.min, max = +r.dataset.max, dec = +r.dataset.dec;
  let v = val, typing = false;
  const set = x => { v = Math.min(max, Math.max(min, Math.round(x * 10 ** dec) / 10 ** dec)); if (!typing) inp.value = de(v, dec); on(v); };
  sc.scrollLeft = (val - min) * 10;
  sc.onscroll = () => set(min + sc.scrollLeft / 10);
  inp.onfocus = () => { typing = true; inp.select(); };
  inp.oninput = () => { const x = parseFloat(inp.value.replace(',', '.')); if (x >= min && x <= max) { v = x; on(x); sc.scrollLeft = (x - min) * 10; } };
  inp.onblur = () => { typing = false; inp.value = de(v, dec); };
}
function onboarding(step = 0, d = null) {
  d ||= { name: '', sex: 'm', born: '', age: 30, height: '', weight: '', goalWeight: null, activity: 1.375, goal: 'lose', rate: 0.5 };
  // the screens, fixed when the wizard starts (connecting Google must not shift them)
  d._steps ||= ['hi', GD.available() && !GD.connected() ? 'google' : null, !MS.connected() ? 'ai' : null, 'goal', 'you', 'body', 'act', 'plan', 'done'].filter(Boolean);
  if (typeof step === 'number') step = step === 1 ? 'goal' : d._steps[step] || 'hi';
  if (step !== 'found' && !d._steps.includes(step)) step = 'goal';
  const S_ = d._steps, k = S_.indexOf(step), real = S_.filter(x => x !== 'hi' && x !== 'done'), pi = real.indexOf(step);
  onbSave(step, d);
  const el = $('#onb') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'onb', className: 'onb ob' }));
  el.className = 'onb ob ob-' + step;
  const next = () => onboarding(S_[k + 1] || 'done', d), back = () => onboarding(S_[k - 1] || 'hi', d);
  const tile = (v, ic, title, sub, on, extra = '') => `<button class="ob-tile${on ? ' on' : ''}" data-v="${v}"><span class="ob-ti">${ic}</span><span class="grow"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${extra}<span class="ck">${I('check')}</span></button>`;
  let body = '', foot = `<button class="btn block big" id="oN">${t('Weiter')}</button>`;
  const name = d.name ? esc(d.name) : '';
  if (step === 'hi') {
    body = `<div class="ob-hero"><div class="ob-icon"><img src="icons/icon-192.png" alt=""></div><h1>${t('Willkommen bei FitScan')}</h1>
      <p class="lead">${t('Essen, Training und Körper – alles an einem Ort. Kostenlos, ohne Abo, deine Daten bleiben bei dir.')}</p>
      <div class="ob-feat">${[['scan', t('Scannen')], ['camera', t('Foto')], ['dumbbell', t('Training')], ['person', t('Körper')]].map(([ic, l], i) => `<span style="--d:${i * 90}ms">${I(ic)}<small>${l}</small></span>`).join('')}</div>
      ${seg('oLang', [['de', 'Deutsch'], ['en', 'English']], LANG, 'sm')}
      ${S.trash.some(x => x.data?.all) ? `<button class="btn block secondary onb-unwipe" id="oUnwipe">${I('undo')}${t('Gelöschte Daten wiederherstellen')}</button>` : ''}</div>`;
    foot = `<button class="btn block big" id="oN">${t('Einrichten – 1 Minute')}</button><button class="link onb-restore" id="oRestore">${t('Schon FitScan benutzt? Backup wiederherstellen')}</button>`;
  }
  if (step === 'google') {
    const wait = d._gwait && Date.now() - d._gwait < 20000;
    body = `${conn('<img src="icons/icon-192.png" alt="">', I('cloud'), wait ? 'busy' : GD.connected() ? 'ok' : '')}
      <h1>${t('Mit deinem Google-Konto verbinden')}</h1>
      ${GD.connected() ? `<div class="ob-okline">${I('check')}<span>${t('Verbunden als {e}', { e: esc(GD.info().email) })}</span></div>`
        : wait ? `<p class="lead">${t('Einen Moment – FitScan verbindet sich mit Google …')}</p>`
        : `<p class="lead">${t('Damit deine Daten sicher sind – auch wenn du die App löschst oder ein neues Handy hast.')}</p>
      ${facts([['cloud', t('Sichert automatisch'), t('Jede Änderung landet ein paar Sekunden später in deinem Google Drive – ohne dass du etwas tun musst.')],
        ['check', t('Sieht nur seine eigene Datei'), t('FitScan kann in deinem Drive nur die eigene Backup-Datei lesen – keine Fotos, Dokumente oder E-Mails.')],
        ['user', t('Du entscheidest'), t('Google fragt dich gleich, ob du das erlaubst. Trennen kannst du jederzeit unter Einstellungen.')]])}`}`;
    foot = GD.connected() ? `<button class="btn block big" id="oN">${t('Weiter')}</button>`
      : wait ? '' : `<button class="btn block big" id="oG">${t('Mit Google verbinden')}</button><button class="btn block plain" id="oLater">${t('Später')}</button>`;
  }
  if (step === 'found') {
    body = `${conn('<img src="icons/icon-192.png" alt="">', I('cloud'), 'ok')}<h1>${t('Du hast schon ein Backup')}</h1>
      <p class="lead">${t('In deinem Google Drive liegt ein FitScan-Backup – zum Beispiel von deinem alten Handy. Hol dir deine Daten zurück oder fang neu an.')}</p>`;
    foot = `<button class="btn block big" id="oFRest">${I('download')}${t('Daten wiederherstellen')}</button><button class="btn block plain" id="oFNew">${t('Neu anfangen')}</button>`;
  }
  if (step === 'ai') {
    const ok = MS.connected();
    body = `${conn(I('camera'), I('sparkle'), ok ? 'ok ai' : 'ai')}<h1>${t('KI-Funktionen freischalten')}</h1>
      ${ok ? `<div class="ob-okline">${I('check')}<span>${t('Mit {ai} verbunden', { ai: MS.name() })}</span></div>`
      : `<p class="lead">${t('Mahlzeit per Foto, die KI-Schätzung deines Körperfetts und die KI-Suche laufen über Google Gemini – kostenlos, mit demselben Google-Konto.')}</p>
      <ol class="ob-num"><li><b>${t('„Schlüssel holen“ tippen')}</b><small>${t('Google öffnet sich – melde dich an, falls gefragt.')}</small></li>
        <li><b>${t('„Create API key“ tippen, dann „Copy“')}</b><small>${t('Ein Schlüssel ist eine lange Buchstabenfolge, er ist kostenlos.')}</small></li>
        <li><b>${t('Zurückkommen und „Einfügen“ tippen')}</b><small>${t('FitScan prüft den Schlüssel und ist dann verbunden.')}</small></li></ol>
      ${d._aiAway ? `<div class="ob-key back"><b>${t('Schlüssel kopiert?')}</b><button class="btn block big" id="oPaste">${I('download')}${t('Einfügen')}</button>
        <label class="field-in"><input id="oKey" type="password" placeholder="${t('oder hier einfügen')}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><p class="ms-kmsg" id="oKMsg"></p></div>` : ''}
      <p class="hint">${t('Ohne Kreditkarte. Fotos gehen direkt an Google, nicht über FitScan. Der Schlüssel bleibt nur auf diesem Gerät.')}</p>`}`;
    foot = ok ? `<button class="btn block big" id="oN">${t('Weiter')}</button>`
      : `<a class="btn block big${d._aiAway ? ' secondary' : ''}" id="oKeyGet" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">${I('sparkle')}${d._aiAway ? t('Nochmal zu Google') : t('Schlüssel holen')}</a>
        <div class="ob-row2">${d._aiAway ? '' : `<button class="btn plain" id="oHave">${t('Ich habe schon einen')}</button>`}<button class="btn plain" id="oLater">${t('Später')}</button></div>`;
  }
  if (step === 'goal') {
    body = `<h1>${t('Was ist dein Ziel?')}</h1><div class="ob-tiles">${GOALS.map(([v, l, s]) => tile(v, I(v === 'lose' ? 'trendDown' : v === 'gain' ? 'dumbbell' : 'scale'), t(l), t(s), d.goal === v)).join('')}</div>`;
    foot = '';
  }
  if (step === 'you') {
    const y = new Date().getFullYear();
    body = `<h1>${t('Erzähl kurz von dir')}</h1>
      <label class="ob-name"><input id="oName" value="${esc(d.name || '')}" placeholder="${t('Dein Vorname')}" autocomplete="given-name" enterkeyhint="next"></label>
      <div class="ob-sex">${[['m', t('Männlich')], ['f', t('Weiblich')]].map(([v, l]) => `<button class="ob-tile sm${d.sex === v ? ' on' : ''}" data-sex="${v}"><span class="ob-ti">${I('person')}</span><b>${l}</b></button>`).join('')}</div>
      <label class="field ob-born"><span>${t('Geburtsdatum')}</span><span class="field-in"><input id="oBorn" type="date" value="${esc(d.born || '')}" min="${y - 110}-01-01" max="${y - 12}-12-31"></span></label>
      <p class="hint">${t('Für die erste Schätzung deines Verbrauchs. Danach lernt FitScan aus deinen echten Daten.')}</p>`;
  }
  if (step === 'body') {
    d.height ||= d.sex === 'f' ? 166 : 180; d.weight ||= d.sex === 'f' ? 65 : 80;
    if (d.goal !== 'maintain' && d.goalWeight == null) d.goalWeight = r1(d.weight + (d.goal === 'lose' ? -5 : 4));
    body = `<h1>${t('Größe und Gewicht')}</h1><p class="lead">${t('Wischen oder auf die Zahl tippen.')}</p>
      ${ruler('rH', { min: 120, max: 220, val: +d.height, unit: 'cm', label: t('Größe') })}
      ${ruler('rW', { min: 35, max: 200, val: +d.weight, unit: 'kg', dec: 1, label: t('Gewicht') })}
      ${d.goal !== 'maintain' ? ruler('rG', { min: 35, max: 200, val: +d.goalWeight, unit: 'kg', dec: 1, label: t('Zielgewicht') }) : ''}`;
  }
  if (step === 'act') {
    body = `<h1>${t('Wie aktiv bist du?')}</h1><p class="lead">${t('Im Alltag und mit Sport zusammen.')}</p>
      <div class="ob-tiles">${ACT.map(([v, l, s], i) => tile(v, `<span class="ob-lv">${[0, 1, 2, 3, 4].map(j => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</span>`, t(l), t(s), +d.activity === v)).join('')}</div>`;
    foot = '';
  }
  if (step === 'plan') {
    const c = computeGoals(d);
    body = `<h1>${t('Dein Plan')}</h1><div class="card plan-mini center"><div class="plan-k big"><b id="oK">${de(c.kcal)}</b> kcal</div><span class="sub">${t('pro Tag')}</span><div class="legend center" id="oM"></div></div>
      ${d.goal !== 'maintain' ? `<div class="range-l"><span>${t('Tempo')}</span><b id="oRL"></b></div><input id="oRate" type="range" min="0.1" max="1" step="0.05" value="${d.rate}">` : ''}
      <p class="hint" id="oInfo"></p>`;
    foot = `<button class="btn block big" id="oN">${t('Plan übernehmen')}</button>`;
  }
  if (step === 'done') {
    body = `<div class="ob-hero ob-fin"><div class="ob-big-ok">${I('check')}</div><h1>${name ? t('Alles bereit, {n}!', { n: name }) : t('Alles bereit!')}</h1>
      <p class="lead">${t('Dein Tagesziel: {k} kcal. Trag jetzt deine erste Mahlzeit ein – scannen, suchen oder fotografieren.', { k: de(S.goals.kcal) })}</p>
      <div class="card list">${navRow('oImp', 'download', t('Verlauf aus einer anderen App holen'), t('MyFitnessPal, Apple Health, Withings …'))}${navRow('oInv', 'share', t('Freunde einladen'), t('Per WhatsApp – FitScan zeigt ihnen, wie es geht'))}</div></div>`;
    foot = `<button class="btn block big" id="oN">${t("Los geht's")}</button>`;
  }
  const bar = pi >= 0 ? `<div class="progress"><i style="width:${(pi + 1) / real.length * 100}%"></i></div>` : '<span class="grow"></span>';
  el.innerHTML = `<div class="onb-top">${k > 0 && step !== 'done' ? `<button class="icon-plain" id="oB" aria-label="${t('Zurück')}">${I('chevL')}</button>` : '<span></span>'}${bar}${step === 'done' ? '<span></span>' : `<button class="top-btn" id="oSkip">${t('Überspringen')}</button>`}</div>
    <div class="onb-body">${body}</div><div class="onb-foot">${foot}</div>`;
  const q = s => $(s, el);
  const finish = () => { onbClear(); S.settings.onboarded = true; save(); el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  if (q('#oB')) q('#oB').onclick = () => { readYou(); back(); };
  if (q('#oSkip')) q('#oSkip').onclick = () => { finish(); render(); };
  if (q('#oLater')) q('#oLater').onclick = next;
  const readYou = () => { if (!q('#oName')) return; d.name = q('#oName').value.trim().slice(0, 40); const b = q('#oBorn').value; d.born = validBorn(b) ? b : ''; if (d.born) d.age = ageFrom(d.born); };
  // choices: tap = pick and go on
  $$('.ob-tiles .ob-tile', el).forEach(b => b.onclick = () => {
    $$('.ob-tile', el).forEach(x => x.classList.toggle('on', x === b));
    if (step === 'goal') { d.goal = b.dataset.v; if (d.goal === 'maintain') d.goalWeight = null; } else d.activity = +b.dataset.v;
    setTimeout(next, 260);
  });
  $$('[data-sex]', el).forEach(b => b.onclick = () => { d.sex = b.dataset.sex; $$('[data-sex]', el).forEach(x => x.classList.toggle('on', x === b)); });
  if (step === 'hi') {
    bindSeg(el, 'oLang', l => { setLang(l); save(); render(); onboarding('hi', d); });
    if (q('#oUnwipe')) q('#oUnwipe').onclick = () => { const it = S.trash.find(x => x.data?.all); if (!it) return; trashRestore(it); finish(); go('diary'); toast(t('Alle Daten wiederhergestellt')); };
    q('#oRestore').onclick = () => { finish(); render(); restoreSheet(); };
  }
  if (step === 'google') {
    if (q('#oG')) q('#oG').onclick = () => { d._gwait = Date.now(); onbSave('google', d); GD.authorize(false, 'onb'); };
    // back from Google: wait until the account is known, then go on (or to the backup that is already there)
    if (d._gwait && !GD.connected()) {
      const t0 = Date.now(), poll = setInterval(() => {
        if (!el.isConnected || $('.ob-google', document) !== el) return clearInterval(poll);
        if (GD.clash()) { clearInterval(poll); d._gwait = 0; return onboarding('found', d); }
        if (GD.back() && !GD.back().ok) { clearInterval(poll); d._gwait = 0; return onboarding('google', d); }
        if (GD.connected() && !GD.info().busy) { clearInterval(poll); d._gwait = 0; onboarding('google', d); setTimeout(() => $('.ob-google') && next(), 1100); }
        else if (Date.now() - t0 > 20000) { clearInterval(poll); d._gwait = 0; onboarding('google', d); toast(t('Das hat nicht geklappt – versuch es nochmal.')); }
      }, 400);
    }
  }
  if (step === 'found') {
    q('#oFRest').onclick = () => { finish(); render(); GD.restore(true); };
    q('#oFNew').onclick = () => onboarding(S_.includes('ai') ? 'ai' : 'goal', d);
  }
  if (step === 'ai' && !MS.connected()) {
    if (q('#oHave')) q('#oHave').onclick = () => { d._aiAway = Date.now(); onboarding('ai', d); setTimeout(() => $('#oKey')?.focus(), 100); };
    q('#oKeyGet').onclick = () => { d._aiAway = Date.now(); onbSave('ai', d);
      const back = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', back); if ($('.ob-ai')) onboarding('ai', d); };
      setTimeout(() => document.addEventListener('visibilitychange', back), 300); };
    if (!d._aiAway) return void bindNext();
    const inp = q('#oKey'), msg = (s, c = '') => { const m = q('#oKMsg'); m.textContent = s; m.className = 'ms-kmsg ' + c; };
    let busy = false;
    const tryKey = async v => {
      v = String(v || '').trim(); if (!v || busy) return; busy = true; msg(t('Wird geprüft …'));
      const err = await MS.useKey(v); busy = false;
      if (err) return msg(err, 'bad');
      d._aiAway = 0; onboarding('ai', d); setTimeout(() => $('.ob-ai') && next(), 1000);
    };
    q('#oPaste').onclick = async () => { try { const v = await navigator.clipboard.readText(); inp.value = v.trim(); tryKey(v); } catch { inp.focus(); msg(t('Halte das Feld gedrückt und wähle „Einfügen“.')); } };
    inp.oninput = () => { const v = inp.value.trim(); if (v.length >= 30) tryKey(v); };
  }
  if (step === 'body') {
    bindRuler(el, 'rH', +d.height, v => d.height = Math.round(v));
    bindRuler(el, 'rW', +d.weight, v => d.weight = v);
    if (q('#rG')) bindRuler(el, 'rG', +d.goalWeight, v => d.goalWeight = v);
  }
  if (step === 'plan') {
    const plan = () => { const c = computeGoals(d); q('#oK').textContent = de(c.kcal);
      q('#oM').innerHTML = MACROS.map(([m, l]) => `<span><i class="dot" style="background:var(--${m})"></i>${t(l)} <b>${c[m]} g</b></span>`).join('');
      if (q('#oRL')) q('#oRL').textContent = t('{r} kg pro Woche', { r: de(d.rate, 2) });
      q('#oInfo').textContent = t('Geschätzter Verbrauch ≈ {t} kcal. Einmal pro Woche prüft FitScan, ob dein Ziel noch zu deinem gemessenen Verbrauch passt.', { t: de(c.tdee) }); };
    plan(); if (q('#oRate')) q('#oRate').oninput = e => { d.rate = +e.target.value; plan(); };
  }
  if (step === 'done') {
    q('#oImp').onclick = () => { finish(); go('diary'); setTimeout(importHelpSheet, 300); };
    q('#oInv').onclick = () => inviteSheet();
  }
  bindNext();
  function bindNext() { if (q('#oN')) q('#oN').onclick = () => {
    readYou();
    if (step === 'you' && !validBorn(d.born)) return toast(t('Bitte Geburtsdatum eingeben'));
    if (step === 'plan') {
      S.profile = { name: d.name, sex: d.sex, born: d.born, age: d.age, height: +d.height, weight: r1(+d.weight), goalWeight: d.goal === 'maintain' || !d.goalWeight ? null : r1(+d.goalWeight), activity: d.activity, goal: d.goal, rate: d.rate };
      const c = computeGoals(S.profile); S.goals = { kcal: c.kcal, p: c.p, c: c.c, f: c.f, manual: false };
      S.weights[today()] ??= r1(+d.weight); S.settings.planStart ||= today(); save(); render();
    }
    if (step === 'done') { finish(); go('diary'); return toast(d.name ? t('Plan übernommen – viel Erfolg, {n}!', { n: d.name }) : t('Plan übernommen – viel Erfolg!')); }
    next();
  }; }
}

// ---------- 3. Invite friends ----------
let invCode = '';
const inviteLink = () => { const q = new URLSearchParams(); if (S.profile?.name) q.set('von', S.profile.name); if (invCode) q.set('code', invCode);
  return INVITE_URL + (q.toString() ? '?' + q : ''); };
const inviteText = () => t('Ich tracke Essen, Training und Körper mit FitScan – kostenlos, ohne Abo. Hier holst du es dir aufs Handy:') + ' ' + inviteLink()
  + (invCode ? '\n' + t('Dein Zugangscode: {c}', { c: invCode }) : '');
function inviteSheet() {
  invCode = '';
  openSheet(`${sheetHead(t('Freunde einladen'), t('Per Link – FitScan zeigt ihnen den Rest'))}
    <div class="inv-art" aria-hidden="true"><div class="inv-msg"><b>${esc(S.profile?.name || 'FitScan')}</b><span>${esc(t('Ich tracke Essen, Training und Körper mit FitScan …'))}</span><span class="inv-link"><img src="icons/icon-192.png" alt=""><span><b>FitScan</b><small>${esc(INVITE_URL.replace(/^https?:\/\//, ''))}</small></span></span></div></div>
    <ol class="ob-num inv-num"><li><b>${t('Link schicken')}</b><small>${t('Zum Beispiel per WhatsApp.')}</small></li>
      <li><b>${t('FitScan auf den Home-Bildschirm holen')}</b><small>${t('Beim Öffnen zeigt eine Animation, wo man tippen muss – ohne App Store.')}</small></li>
      <li><b>${t('In einer Minute eingerichtet')}</b><small>${t('Mit eigenem Google-Konto. Jeder hat seine eigenen Daten, niemand sieht die der anderen.')}</small></li></ol>
    ${gateCode() ? `<label class="inv-code"><span>${I('lock')}${t('Zugangscode für deinen Freund')}</span><input id="invCode" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="${t('z. B. ab12cd34')}"></label>
      <p class="hint inv-code-h">${t('FitScan ist nur mit Einladung offen. Jeder bekommt seinen eigenen Code – er kommt mit in die Nachricht.')}</p>` : ''}
    <div class="stack"><a class="btn block big" id="invWa" href="https://wa.me/?text=${encodeURIComponent(inviteText())}" target="_blank" rel="noopener">${I('share')}${t('Per WhatsApp senden')}</a>
      <button class="btn block secondary" id="invShare">${t('Anders teilen oder kopieren')}</button>
      <button class="btn block plain" id="invPrev">${t('Vorschau: Was deine Freunde sehen')}</button></div>`, sh => {
    $('#invShare', sh).onclick = async () => {
      if (navigator.share) { try { await navigator.share({ text: inviteText() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(inviteText()); toast(t('Einladung kopiert')); } catch { toast(inviteLink()); }
    };
    $('#invPrev', sh).onclick = () => { closeSheet(); setTimeout(() => installGuide({ preview: true }), 200); };
    if ($('#invCode', sh)) $('#invCode', sh).oninput = e => { invCode = e.target.value.trim(); $('#invWa', sh).href = 'https://wa.me/?text=' + encodeURIComponent(inviteText()); };
  });
}

// ---------- 4. FitScan has moved (the old address on GitHub Pages) ----------
// The app's data lives in the browser, per address: the new site starts empty. Someone new is sent straight there;
// someone with data saves a backup here and restores it there (first page of the setup: "Backup wiederherstellen").
const NEW_HOME = 'https://fitscan-3f3.pages.dev/';
function movedAway() {
  if (!/\.github\.io$/.test(location.hostname)) return false;
  if (!S.profile && !hasOwnData()) { location.replace(NEW_HOME + location.search + location.hash); return true; }
  let seen = ''; try { seen = localStorage.getItem('fitscan-moved') || ''; } catch {}
  if (seen === today()) return false;
  try { localStorage.setItem('fitscan-moved', today()); } catch {}
  setTimeout(movedSheet, 700);
  return false;
}
function movedSheet() {
  openSheet(`${sheetHead(t('FitScan ist umgezogen'), NEW_HOME.replace(/^https:\/\/|\/$/g, ''))}
    <p class="lead">${t('Diese Adresse wird bald abgeschaltet. Deine Daten nimmst du in drei Schritten mit – sie liegen nur auf diesem Gerät.')}</p>
    <ol class="ob-num"><li><b>${t('Backup sichern')}</b><small>${t('Als Datei in iCloud Drive oder Dateien.')}</small></li>
      <li><b>${t('Neue Adresse in Safari öffnen')}</b><small>${t('Mit deinem Zugangscode – und dort wieder auf den Home-Bildschirm holen.')}</small></li>
      <li><b>${t('Backup wiederherstellen')}</b><small>${t('Gleich auf der ersten Seite der Einrichtung.')}</small></li></ol>
    <div class="stack"><button class="btn block big" id="mvBk">${I('download')}${t('Backup sichern')}</button>
      <a class="btn block secondary" href="${NEW_HOME}" target="_blank" rel="noopener">${t('Neue Adresse öffnen')}</a></div>`, sh => {
    $('#mvBk', sh).onclick = () => { closeSheet(); setTimeout(backupNow, 220); };
  });
}
