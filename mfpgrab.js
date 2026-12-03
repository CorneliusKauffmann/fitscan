'use strict';
/* FitScan – MyFitnessPal weight history without Premium (shared by the app, mfp.html and pc.html). */
// A bookmarklet the user runs on www.myfitnesspal.com while logged in. It reads the weight history with the same
// JSON API the MyFitnessPal website uses for its own measurement list (/api/user-measurements/measurements, paged),
// and falls back to reading the measurement pages if that API ever changes. Same origin, the browser's own session:
// no password leaves the device. On a phone the result is copied and pasted into FitScan; on a computer it is shown
// as animated QR codes (pc.html) that FitScan's scanner reads.
function mfpGrab(app) {
  app = app || 'https://corneliuskauffmann.github.io/fitscan/';
  if (!/(^|\.)myfitnesspal\.com$/.test(location.hostname) && typeof window.fitscanBookmarkOk === 'function') { window.fitscanBookmarkOk(); return; }
  const D = document, old = D.getElementById('fsx'); if (old) old.remove();
  const box = D.createElement('div'); box.id = 'fsx';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;font:16px/1.45 -apple-system,system-ui,sans-serif';
  box.innerHTML = '<div style="background:#fff;color:#1d1d1f;border-radius:18px;padding:22px;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.3)"><b style="font-size:19px">FitScan · Gewicht holen</b><p id="fsxM" style="margin:10px 0 16px;color:#444">Starte …</p><div id="fsxB" style="display:grid;gap:8px"></div></div>';
  D.body.appendChild(box);
  const msg = s => { D.getElementById('fsxM').textContent = s; };
  const btn = (label, fn, main) => { const b = D.createElement('button'); b.textContent = label; b.style.cssText = 'font:600 16px -apple-system,system-ui,sans-serif;padding:13px;border-radius:12px;border:0;cursor:pointer;' + (main ? 'background:#2563eb;color:#fff' : 'background:#eef2fb;color:#2563eb'); b.onclick = fn; D.getElementById('fsxB').appendChild(b); return b; };
  const close = () => box.remove();
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
    const ta = D.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;top:0;opacity:0'; D.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length);
    let ok = false; try { ok = D.execCommand('copy'); } catch (e2) {} ta.remove(); return ok; } };
  if (!/(^|\.)myfitnesspal\.com$/.test(location.hostname)) {
    msg('Öffne zuerst www.myfitnesspal.com, melde dich an und tippe dann erneut auf das Lesezeichen.');
    btn('Zu MyFitnessPal', () => { location.href = 'https://www.myfitnesspal.com/'; }, true); btn('Schließen', close); return;
  }
  const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
  const unitOf = u => /lb|pound/i.test(u || '') ? 'lbs' : /kg|kilo/i.test(u || '') ? 'kg' : /^st/i.test(u || '') ? 'st' : '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const found = new Map(), info = []; let unit = '';
  const add = (d, v, u) => { d = String(d || '').slice(0, 10); v = num(v); if (!/^\d{4}-\d\d-\d\d$/.test(d) || v == null || found.has(d)) return 0; found.set(d, v); unit = unit || unitOf(u); return 1; };
  const progress = () => { const o = [...found.keys()].sort()[0]; msg(found.size + ' Einträge, zurück bis ' + o.split('-').reverse().join('.') + ' …'); };
  // 1) The JSON API behind MyFitnessPal's own measurement list
  const api = async path => {
    const r = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (r.status === 401 || r.status === 403 || /login|signin/i.test(r.url)) throw new Error('login');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!/json/i.test(r.headers.get('content-type') || '')) throw new Error('kein JSON');
    return r.json();
  };
  const viaApi = async () => {
    let type = 'Weight';
    try {
      const ts = await api('/api/user-measurements/measurements/types'), arr = Array.isArray(ts) ? ts : ts.items || [];
      const w = arr.find(o => /weight|gewicht|poids|peso/i.test(o.description || o.name || '')); if (w) type = w.description || w.name;
    } catch (e) { if (e.message === 'login') throw e; }
    let off = 0, total = null;
    for (let n = 0; n < 500; n++) {
      const j = await api('/api/user-measurements/measurements?types=' + encodeURIComponent(type) + '&limit=100&offset=' + off);
      const items = Array.isArray(j) ? j : j.items || [];
      if (total == null && j.total_entries != null) total = +j.total_entries;
      let added = 0; for (const o of items) added += add(o.date || o.entry_date, o.value, o.unit);
      if (n === 0) info.push('api type:' + type + ' items:' + items.length + ' total:' + total);
      off += items.length;
      if (found.size) progress();
      if (!items.length || !added || (total != null && off >= total) || j.has_more === false) break;
      await sleep(120);
    }
  };
  // 2) Fallback: the data embedded in the measurement pages
  const objs = (html, re) => { const s = html.replace(/\\"/g, '"'), out = [], r = /\{[^{}]*\}/g; let m;
    while ((m = r.exec(s))) if (re.test(m[0])) { try { out.push(JSON.parse(m[0])); } catch (e) {} } return out; };
  const load = async (n, type) => { const r = await fetch('/measurements/edit?page=' + n + (type ? '&type=' + encodeURIComponent(type) : ''), { credentials: 'include' });
    if (/login|signin|sign_in/i.test(r.url)) throw new Error('login'); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  const viaPages = async () => {
    const first = await load(1, '');
    const types = objs(first, /"description"\s*:/).filter(o => o.id != null && typeof o.description === 'string');
    const wt = types.find(o => /weight|gewicht|poids|peso/i.test(o.description)) || types.find(o => String(o.id) === '1');
    const type = wt ? wt.description : 'Weight';
    info.push('pages types:' + types.length);
    for (let n = 1; n <= 500; n++) {
      const html = await load(n, type);
      const items = objs(html, /"date"\s*:\s*"\d{4}-\d\d-\d\d/).filter(o => num(o.value) != null && (o.type == null || !wt || String(o.type) === String(wt.id) || o.type === type));
      let added = 0; for (const o of items) added += add(o.date, o.value, o.unit);
      if (!added) break;
      progress(); await sleep(250);
    }
  };
  const phone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  (async () => {
    try {
      msg('Lese deinen Gewichtsverlauf …');
      try { await viaApi(); } catch (e) { if (e.message === 'login') throw e; info.push('api: ' + e.message); }
      if (!found.size) await viaPages();
      if (!found.size) {
        msg('Keine Gewichtseinträge gefunden. Bist du angemeldet? Falls ja, hat MyFitnessPal die Seite wohl geändert – kopiere die Diagnose und schick sie dem Entwickler.');
        btn('Diagnose kopieren', async () => { await copy('FitScan MFP ' + info.join(' | ')); msg('Diagnose kopiert.'); }, true); btn('Schließen', close); return;
      }
      const days = [...found.keys()].sort(), de = d => d.split('-').reverse().join('.');
      const csv = 'Date,Weight\n' + days.map(d => d + ',' + found.get(d) + (unit ? ' ' + unit : '')).join('\n') + '\n';
      const head = found.size + ' Gewichtseinträge gefunden (' + de(days[0]) + ' – ' + de(days[days.length - 1]) + '). ';
      const file = () => { const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'MyFitnessPal-Gewicht.csv'; D.body.appendChild(a); a.click(); a.remove(); };
      if (phone) {
        msg(head + 'Tippe auf „Kopieren“ und öffne dann die FitScan-App.');
        btn('Kopieren', async () => { msg((await copy(csv)) ? 'Kopiert ✓ Öffne jetzt die FitScan-App (Home-Bildschirm) und tippe dort auf „Einfügen“.' : 'Kopieren ging nicht – nimm „Als Datei sichern“.'); }, true);
        btn('Als Datei sichern', file);
      } else {
        msg(head + 'Klicke auf „Aufs Handy übertragen“ – dann zeigt FitScan einen Code, den du mit dem Handy scannst.');
        btn('Aufs Handy übertragen', () => { location.href = app + 'pc.html#w=' + encodeURIComponent(csv); }, true);
        btn('Als Datei sichern', file);
      }
      btn('Schließen', close);
    } catch (e) {
      msg(e.message === 'login' ? 'Du bist noch nicht angemeldet. Melde dich hier bei MyFitnessPal an und tippe danach nochmal auf das Lesezeichen „FitScan Export“.' : 'Fehler beim Lesen: ' + e.message + (found.size ? ' – ' + found.size + ' Einträge bis hierher.' : ''));
      btn('Schließen', close);
    }
  })();
}
const MFP_APP = new URL('./', location.href).href;
const MFP_BOOKMARKLET = 'javascript:' + encodeURIComponent('(' + mfpGrab.toString() + ')(' + JSON.stringify(MFP_APP) + ')');

// ---------- Weight history in QR codes ----------
// Compact text that fits QR "alphanumeric" mode (0-9 A-Z and " $%*+-./:"), so each code holds ~2× more than bytes:
// "20240105.2CL.1-3.2+A…" = first date, first weight (0.1 kg, base 36), then per entry: day gap and weight change.
// Each code: "FSW1 <id> <i>/<n> <chunk>" – the id keeps parts of different transfers apart.
const FSW = {
  encode(list) { // [{ d: 'YYYY-MM-DD', kg }] → string
    const L = [...list].filter(x => x.kg > 0).sort((a, b) => a.d < b.d ? -1 : 1), b36 = n => n.toString(36).toUpperCase();
    if (!L.length) return '';
    const day = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
    let pd = day(L[0].d), pw = Math.round(L[0].kg * 10), out = L[0].d.replace(/-/g, '') + '.' + b36(pw);
    for (const x of L.slice(1)) { const g = day(x.d) - pd, w = Math.round(x.kg * 10), dw = w - pw; if (g <= 0) continue; out += '.' + b36(g) + (dw < 0 ? '-' : '+') + b36(Math.abs(dw)); pd += g; pw = w; }
    return out;
  },
  decode(s) {
    const tk = s.split('.'), out = []; if (tk.length < 2 || !/^\d{8}$/.test(tk[0])) return null;
    let d = Date.UTC(+tk[0].slice(0, 4), +tk[0].slice(4, 6) - 1, +tk[0].slice(6, 8)), w = parseInt(tk[1], 36);
    const iso = t => new Date(t).toISOString().slice(0, 10);
    out.push({ d: iso(d), kg: w / 10 });
    for (const x of tk.slice(2)) { const m = /^([0-9A-Z]+)([+-])([0-9A-Z]+)$/.exec(x); if (!m) return null; d += parseInt(m[1], 36) * 864e5; w += (m[2] === '-' ? -1 : 1) * parseInt(m[3], 36); out.push({ d: iso(d), kg: w / 10 }); }
    return out;
  },
  parts(s, size = 560) {
    let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const id = (h % 1679616).toString(36).toUpperCase().padStart(4, '0'), n = Math.max(1, Math.ceil(s.length / size));
    return Array.from({ length: n }, (_, i) => `FSW1 ${id} ${i + 1}/${n} ${s.slice(i * size, (i + 1) * size)}`);
  },
  // Collects scanned parts; done when one transfer is complete.
  collector() {
    const sets = new Map();
    return {
      add(text) {
        const m = /^FSW1 ([0-9A-Z]{4}) (\d+)\/(\d+) (.*)$/s.exec(String(text || '').trim()); if (!m) return null;
        const [, id, i, n, data] = m; let s = sets.get(id); if (!s) sets.set(id, s = { n: +n, got: new Map() });
        s.got.set(+i, data);
        const r = { id, got: s.got.size, total: s.n, have: [...s.got.keys()], done: s.got.size === s.n };
        if (r.done) r.list = FSW.decode(Array.from({ length: s.n }, (_, k) => s.got.get(k + 1)).join(''));
        return r;
      },
    };
  },
  // Bookmarklet CSV ("Date,Weight" / "2024-01-05,84.5 kg") → [{ d, kg }]
  fromCsv(csv) {
    return csv.split(/\r?\n/).slice(1).map(l => { const [d, v] = l.split(','); const x = parseFloat(v); if (!/^\d{4}-\d\d-\d\d$/.test(d || '') || !(x > 0)) return null;
      const kg = /lb/i.test(v) ? x * 0.45359237 : /st/i.test(v) ? x * 6.35029318 : x; return { d, kg }; }).filter(Boolean);
  },
};
