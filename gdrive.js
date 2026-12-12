'use strict';
/* FitScan – automatic backup to the user's own Google Drive.
   Connect once with the Google account; after that every change is saved by itself as FitScan/FitScan-Backup.json.
   Scope drive.file: FitScan can only see and change files it created itself – nothing else in the Drive.
   There is no server, so Google gives FitScan an access token for about an hour at a time (OAuth implicit grant, by
   redirect – popups are unreliable in a home-screen app). While it is valid, changes are uploaded a few seconds after
   they happen. When FitScan is opened later and there is something new, it fetches a fresh token silently
   (prompt=none: Google sends it straight back while the user is still signed in there) and uploads it. If Google
   wants the user to sign in again, the diary shows a short note; one tap reconnects.
   A backup that is already in the Drive (another phone, or this one before it was disconnected) is never overwritten
   unasked: until this device has restored it or the user chose to replace it, FitScan asks first (or carries on by
   itself when the content is the same).
   Token, e-mail and file id stay on this device (localStorage), never in the backup itself. */
const GD = (() => {
  // FitScan's OAuth client (a public value, not a secret): Google Cloud › APIs & Services › Credentials › OAuth client
  // ID, type "Web application", authorised JavaScript origin and redirect URI = the app's address.
  let CLIENT_ID = '';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', API = 'https://www.googleapis.com/drive/v3/', UP = 'https://www.googleapis.com/upload/drive/v3/';
  const K = 'fitscan-gdrive', KA = 'fitscan-gdrive-auth', FILE = 'FitScan-Backup.json', FOLDER = 'FitScan';
  const st = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } };
  const put = o => localStorage.setItem(K, JSON.stringify({ ...st(), ...o }));
  const available = () => !!CLIENT_ID && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  const connected = () => !!st().email;
  const on = () => connected() && !st().off;
  const needsLogin = () => on() && !!st().broken;
  const clash = () => on() && !!st().clash;
  const tokenOk = () => { const s = st(); return !!s.token && s.exp > Date.now() + 60000; };
  const redirectUri = () => location.origin + location.pathname;
  const fail = (kind, extra) => Object.assign(new Error(kind), { kind, ...extra });
  let busy = false, lastErr = null, timer = null, came = null;

  // ---------- Sign-in by redirect ----------
  function authorize(silent = false, next = '') {
    const s = st(), state = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(KA, JSON.stringify({ state, silent, next, at: Date.now() }));
    if (silent) put({ triedAt: Date.now() });
    const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, include_granted_scopes: 'true', state });
    if (silent) q.set('prompt', 'none');
    if (s.email) q.set('login_hint', s.email);
    location.assign(AUTH + '?' + q);
  }
  // Coming back from Google: the token (or the error) is in the address after #. Read once, then removed.
  let ret = null;
  (() => {
    const h = new URLSearchParams(location.hash.slice(1)), state = h.get('state'); if (!state) return;
    let pend = null; try { pend = JSON.parse(localStorage.getItem(KA)); } catch {}
    if (!pend || pend.state !== state) return;
    localStorage.removeItem(KA); history.replaceState(null, '', location.pathname + location.search);
    const tok = h.get('access_token'), sc = h.get('scope');
    if (tok && (sc == null || sc.split(' ').includes(SCOPE))) { put({ token: tok, exp: Date.now() + (+h.get('expires_in') || 3600) * 1000, broken: false }); ret = { ...pend, ok: true }; }
    else { ret = { ...pend, error: tok ? 'scope' : h.get('error') || 'error' }; if (pend.silent) put({ broken: Date.now() }); }
  })();

  // ---------- Drive ----------
  async function api(url, opt = {}) {
    let r;
    try { r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + st().token, ...(opt.headers || {}) } }); }
    catch { throw fail('net'); }
    if (r.status === 401) { put({ token: null, exp: 0 }); throw fail('auth'); }
    if (!r.ok) throw fail('http', { status: r.status });
    return r.status === 204 ? null : r.json();
  }
  const q = s => encodeURIComponent(s);
  async function findFile() {
    const s = st(); if (s.fileId) return s.fileId;
    const l = await api(`${API}files?q=${q(`name='${FILE}' and trashed=false`)}&orderBy=${q('modifiedTime desc')}&pageSize=5&fields=${q('files(id,modifiedTime)')}`);
    const id = l.files?.[0]?.id || null; if (id) put({ fileId: id });
    return id;
  }
  async function folderId() {
    const s = st(); if (s.folderId) return s.folderId;
    const l = await api(`${API}files?q=${q(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&pageSize=1&fields=${q('files(id)')}`);
    const id = l.files?.[0]?.id || (await api(`${API}files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).id;
    put({ folderId: id }); return id;
  }
  async function download(id) {
    let r;
    try { r = await fetch(`${API}files/${id}?alt=media`, { headers: { Authorization: 'Bearer ' + st().token } }); }
    catch { throw fail('net'); }
    if (r.status === 401) { put({ token: null, exp: 0 }); throw fail('auth'); }
    if (r.status === 404) { put({ fileId: null }); return null; }
    if (!r.ok) throw fail('http', { status: r.status });
    return r.text();
  }
  const hashOf = text => { try { const j = JSON.parse(text); return dataHash(j.data || j); } catch { return null; } };
  async function upload() {
    const body = backupText(), hash = dataHash();
    let id = await findFile();
    if (id && !st().mine) {
      const remote = await download(id);
      if (remote == null) id = null;
      else if (hashOf(remote) !== hash) { put({ clash: true }); throw fail('clash'); }
      else put({ mine: true });
    }
    if (id) {
      try { await api(`${UP}files/${id}?uploadType=media&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body }); }
      catch (e) { if (e.status !== 404) throw e; put({ fileId: null }); id = null; }   // deleted in Drive: make a new one
    }
    if (!id) {
      const b = 'fitscan' + Date.now().toString(36), meta = { name: FILE, mimeType: 'application/json', parents: [await folderId()] };
      const r = await api(`${UP}files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` },
        body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` });
      put({ fileId: r.id, mine: true });
    }
    Object.assign(S.settings, { lastBackup: today(), backupHash: hash, backupAt: Date.now() }); save();
  }

  // ---------- Automatic ----------
  // Called by save(): a few seconds after the last change, if there is something new.
  function changed() { if (!on()) return; clearTimeout(timer); timer = setTimeout(() => sync(), 6000); }
  async function sync({ force = false, quiet = true } = {}) {
    clearTimeout(timer);
    if (!on() || busy || !navigator.onLine) return false;
    if (st().clash) { if (!quiet) clashSheet(); return false; }
    if (!force && S.settings.backupHash === dataHash()) return false;
    if (!tokenOk()) return false;                   // with the next start
    busy = true; refresh();
    try { await upload(); lastErr = null; if (!quiet) toast(t('In Google Drive gesichert')); return true; }
    catch (e) { lastErr = e.kind || 'error'; if (e.kind === 'clash') { if (!quiet) clashSheet(); return false; } if (!quiet) toast(t('Backup gerade nicht möglich – FitScan versucht es später wieder.')); return false; }
    finally { busy = false; refresh(); }
  }
  const refresh = () => { if (typeof ui !== 'undefined' && (ui.tab === 'profile' || ui.tab === 'settings') && !sheetOpen()) rerender(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) sync(); });

  // At start: finish what the redirect was for; otherwise fetch a fresh token silently when there is something new.
  async function boot() {
    if (!available()) return;
    if (ret) {
      const r = ret; ret = null; came = r;
      if (!r.ok) { if (!r.silent) toast(r.error === 'scope' ? t('Ohne die Erlaubnis für Google Drive kann FitScan nicht sichern.') : t('Google-Verbindung abgebrochen')); rerender(); return; }
      if (!connected()) {
        try { const a = await api(`${API}about?fields=${q('user(emailAddress)')}`); put({ email: a.user?.emailAddress || '?', off: false }); }
        catch { toast(t('Google-Verbindung abgebrochen')); return; }
      }
      if (r.next === 'restore') return restore();
      const first = r.next === 'connect';
      await sync({ force: true, quiet: !first });
      if (first && !st().clash) toast(t('Automatisches Backup ist an'));
      rerender(); return;
    }
    const s = st();
    if (on() && !s.broken && !tokenOk() && navigator.onLine && S.profile && S.settings.backupHash !== dataHash()
      && !(s.triedAt > Date.now() - 10 * 60000)) authorize(true);
  }

  // ---------- Restore ----------
  async function restore(confirmed = false) {
    if (!tokenOk()) return authorize(false, 'restore');
    let text;
    try { const id = await findFile(); text = id && await download(id); }
    catch { return toast(t('Das Backup ließ sich nicht laden. Bist du online?')); }
    if (!text) return toast(t('In deinem Google Drive ist noch kein FitScan-Backup.'));
    return restoreBackupText(text, confirmed);
  }
  // The backup in the Drive, for the question above (null without a valid token).
  async function remote() { if (!tokenOk()) return null; const id = await findFile(); return id ? download(id) : null; }
  // This device's data is now what the Drive should hold (restored here, or the user chose to replace it).
  const adopt = () => put({ mine: true, clash: false });

  function setOn(v) { put({ off: !v }); if (v) sync({ force: true }); rerender(); }
  function disconnect() {
    const tok = st().token;
    if (tok) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(tok), { method: 'POST', mode: 'no-cors' }).catch(() => {});
    localStorage.removeItem(K); rerender();
  }
  // For the profile: what to show.
  function info() {
    const s = st(), at = S.settings.backupAt, pending = S.settings.backupHash !== dataHash();
    return { email: s.email || '', on: on(), connected: connected(), needsLogin: needsLogin(), clash: clash(), busy, err: lastErr, pending, at };
  }

  return { available, connected, on, needsLogin, clash, tokenOk, returning: () => !!ret, back: () => came, authorize, changed, sync, boot, restore, remote, adopt, setOn, disconnect, info,
    _setClient: id => { CLIENT_ID = id; }, _st: st, _put: put };
})();
