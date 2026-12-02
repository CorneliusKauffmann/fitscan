'use strict';
/* FitScan – MyFitnessPal weight history without Premium (shared by the app and mfp.html, the helper page in Safari). */
// A bookmarklet the user runs on www.myfitnesspal.com while logged in. It reads the weight list page by page
// (same origin, the browser's own session – no password leaves the phone), then offers the result as CSV to copy or save.
// FitScan imports that CSV like any other file. The page structure is MyFitnessPal's, so the reader looks for any
// {"date":"YYYY-MM-DD", "value": n} objects in the page data instead of relying on exact key paths.
function mfpGrab() {
  if (!/(^|\.)myfitnesspal\.com$/.test(location.hostname) && typeof window.fitscanBookmarkOk === 'function') { window.fitscanBookmarkOk(); return; }
  const D = document, old = D.getElementById('fsx'); if (old) old.remove();
  const box = D.createElement('div'); box.id = 'fsx';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;font:16px/1.45 -apple-system,system-ui,sans-serif';
  box.innerHTML = '<div style="background:#fff;color:#1d1d1f;border-radius:18px;padding:22px;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.3)"><b style="font-size:19px">FitScan · Gewicht holen</b><p id="fsxM" style="margin:10px 0 16px;color:#444">Starte …</p><div id="fsxB" style="display:grid;gap:8px"></div></div>';
  D.body.appendChild(box);
  const msg = s => { D.getElementById('fsxM').textContent = s; };
  const btn = (label, fn, main) => { const b = D.createElement('button'); b.textContent = label; b.style.cssText = 'font:600 16px -apple-system,system-ui,sans-serif;padding:13px;border-radius:12px;border:0;' + (main ? 'background:#2563eb;color:#fff' : 'background:#eef2fb;color:#2563eb'); b.onclick = fn; D.getElementById('fsxB').appendChild(b); return b; };
  const close = () => box.remove();
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
    const ta = D.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;top:0;opacity:0'; D.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length);
    let ok = false; try { ok = D.execCommand('copy'); } catch (e2) {} ta.remove(); return ok; } };
  if (!/(^|\.)myfitnesspal\.com$/.test(location.hostname)) {
    msg('Öffne zuerst www.myfitnesspal.com hier in Safari, melde dich an und tippe dann erneut auf das Lesezeichen.');
    btn('Zu MyFitnessPal', () => { location.href = 'https://www.myfitnesspal.com/'; }, true); btn('Schließen', close); return;
  }
  const objs = (html, re) => { const s = html.replace(/\\"/g, '"'), out = [], r = /\{[^{}]*\}/g; let m;
    while ((m = r.exec(s))) if (re.test(m[0])) { try { out.push(JSON.parse(m[0])); } catch (e) {} } return out; };
  const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
  const unitOf = u => /lb|pound/i.test(u || '') ? 'lbs' : /kg|kilo/i.test(u || '') ? 'kg' : /^st/i.test(u || '') ? 'st' : '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const load = async (n, type) => { const r = await fetch('/measurements/edit?page=' + n + (type ? '&type=' + encodeURIComponent(type) : ''), { credentials: 'include' });
    if (/login|signin|sign_in/i.test(r.url)) throw new Error('login'); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  const found = new Map(), info = [];
  (async () => {
    try {
      msg('Lese Messwerte …');
      const first = await load(1, '');
      info.push('p1 ' + first.length + ' next:' + first.includes('__NEXT_DATA__') + ' rsc:' + first.includes('__next_f'));
      const types = objs(first, /"description"\s*:/).filter(o => o.id != null && typeof o.description === 'string');
      const wt = types.find(o => /weight|gewicht|poids|peso/i.test(o.description)) || types.find(o => String(o.id) === '1');
      const type = wt ? wt.description : 'Weight';
      info.push('types:' + types.length + ' type:' + type);
      let unit = '';
      for (let n = 1; n <= 500; n++) {
        const html = await load(n, type);
        const items = objs(html, /"date"\s*:\s*"\d{4}-\d\d-\d\d/).filter(o => num(o.value) != null && (o.type == null || !wt || String(o.type) === String(wt.id) || o.type === type));
        let added = 0;
        for (const o of items) { const d = String(o.date).slice(0, 10); if (!found.has(d)) { found.set(d, num(o.value)); added++; } unit = unit || unitOf(o.unit); }
        if (n === 1) info.push('p1 items:' + items.length);
        if (!added) break;
        const oldest = [...found.keys()].sort()[0];
        msg('Seite ' + n + ' · ' + found.size + ' Einträge, zurück bis ' + oldest.split('-').reverse().join('.') + ' …');
        await sleep(250);
      }
      if (!found.size) {
        msg('Keine Gewichtseinträge gefunden. Bist du angemeldet? Falls ja, hat MyFitnessPal die Seite wohl geändert – kopiere die Diagnose und schick sie dem Entwickler.');
        btn('Diagnose kopieren', async () => { await copy('FitScan MFP ' + info.join(' | ')); msg('Diagnose kopiert.'); }, true); btn('Schließen', close); return;
      }
      const days = [...found.keys()].sort(), de = d => d.split('-').reverse().join('.');
      const csv = 'Date,Weight\n' + days.map(d => d + ',' + found.get(d) + (unit ? ' ' + unit : '')).join('\n') + '\n';
      msg(found.size + ' Gewichtseinträge gefunden (' + de(days[0]) + ' – ' + de(days[days.length - 1]) + '). Tippe auf „Kopieren“ und öffne dann die FitScan-App.');
      btn('Kopieren', async () => { msg((await copy(csv)) ? 'Kopiert ✓ Öffne jetzt die FitScan-App (Home-Bildschirm) und tippe dort auf „Einfügen“.' : 'Kopieren ging nicht – nimm „Als Datei sichern“.'); }, true);
      btn('Als Datei sichern', () => { const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'MyFitnessPal-Gewicht.csv'; D.body.appendChild(a); a.click(); a.remove(); });
      btn('Schließen', close);
    } catch (e) {
      msg(e.message === 'login' ? 'Du bist noch nicht angemeldet. Melde dich hier bei MyFitnessPal an und tippe danach nochmal auf das Lesezeichen „FitScan Export“.' : 'Fehler beim Lesen: ' + e.message + (found.size ? ' – ' + found.size + ' Einträge bis hierher.' : ''));
      btn('Schließen', close);
    }
  })();
}
const MFP_BOOKMARKLET = 'javascript:' + encodeURIComponent('(' + mfpGrab.toString() + ')()');
