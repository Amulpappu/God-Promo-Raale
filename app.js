/* NoteNinja — Senior-to-Junior Knowledge Sharing + Smart Timetable & Reminders
   Plain JavaScript. All writes go through validated Postgres functions (Supabase RPC). */
const SB_URL = 'https://rnsokogscsyjyoupajgg.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJuc29rb2dzY3N5anlvdXBhamdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NDQ3ODMsImV4cCI6MjExMDMyMDc4M30.x8c7HqBjh6fv6MUk-4S_y6O-o_YMq-_4jnLE_w3XLlg';
const BUCKET = 'nn-resources';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['pdf', 'docx', 'pptx', 'png', 'jpg', 'jpeg'];
const TYPES = { notes: 'Notes', previous_paper: 'Previous paper', tips: 'Tips' };
const DEPARTMENTS = ['CSE', 'CSE (Cyber Security)', 'CSE (AI & ML)', 'AI&DS', 'IT', 'CSBS', 'ECE', 'EEE', 'MECH', 'CIVIL', 'BME', 'Agriculture', 'MBA', 'MCA'];
const EMOJIS = ['😀', '😂', '😍', '👍', '🙏', '🔥', '🎉', '📚', '✅', '❤️', '🤔', '😅'];
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
let me = store.get('nn_user');
// The sign-in token carries the Google/GitHub profile photo and provider; read them in the browser.
function tokenInfo(token) {
  try { const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); const m = p.user_metadata || {}; return { avatar: m.avatar_url || m.picture || null, email: p.email || m.email || null, provider: (p.app_metadata && p.app_metadata.provider) || null }; } catch { return {}; }
}
if (me && !me.avatar && store.get('nn_token')) { const t = tokenInfo(store.get('nn_token')); if (t.avatar) { me = { ...me, avatar: t.avatar, email: me.email || t.email, provider: t.provider }; store.set('nn_user', me); } }
const photo = (u, size = 40, cls = '') => (u && u.avatar ? `<img class="ava-img ${cls}" src="${esc(u.avatar)}" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ava',textContent:'${esc((u.name || '?')[0]).toUpperCase()}'}))">` : avatar(u ? u.name : '?', size));
let pollTimer = null;

/* ---------- API ---------- */
async function rpc(fn, args = {}, token = null) {
  let res;
  try {
    res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: `Bearer ${token || SB_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch { throw new Error('No internet connection. Check your Wi-Fi and try again.'); }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((data && (data.message || data.error)) || `Request failed (${res.status})`);
  return data;
}
async function uploadFile(path, file) {
  const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' },
    body: file,
  });
  if (!res.ok) {
    let msg = 'File upload failed';
    try { const j = await res.json(); msg = j.message || j.error || msg; } catch { /* ignore */ }
    if (/size/i.test(msg)) msg = 'File is too large. Maximum size is 10 MB';
    if (/mime|type/i.test(msg)) msg = 'This file type is not allowed. Use PDF, DOCX, PPTX, PNG or JPG';
    throw new Error(msg);
  }
}
async function signedUrl(path) {
  const res = await fetch(`${SB_URL}/storage/v1/object/sign/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 600 }),
  });
  if (!res.ok) throw new Error('This file is not available for download');
  const j = await res.json();
  return `${SB_URL}/storage/v1${j.signedURL}`;
}
async function sha256(file) {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- UI helpers ---------- */
function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 4200);
}
const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const starText = (n) => (n ? '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n)) : '☆☆☆☆☆');
const statusBadge = (s) => (s === 'approved' ? '<span class="badge b-verified">✓ Verified</span>'
  : s === 'pending' ? '<span class="badge b-pending">⏳ Pending review</span>' : '<span class="badge b-rejected">✕ Rejected</span>');
const roleBadge = (r) => (r === 'teacher' ? '<span class="badge b-teacher">Teacher</span>' : r === 'moderator' ? '<span class="badge b-mod">Moderator</span>'
  : r === 'senior' ? '<span class="badge b-type">Senior</span>' : '');
function empty(title, text, action = '') { return `<div class="empty"><b>${esc(title)}</b>${esc(text)}${action ? `<div style="margin-top:14px">${action}</div>` : ''}</div>`; }
function errorBox(e) { return `<div class="alert alert-err">${esc(e.message || e)}</div>`; }
function needSignIn(what) {
  app.innerHTML = `<div class="head"><h1>${esc(what)}</h1></div>${empty('Please sign in first', 'Pick a demo account or create your own in seconds.', '<a class="btn" href="#/signin">Sign in</a>')}`;
}
function setNav(route) {
  document.querySelectorAll('.nav a[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === route));
  $('#navModerate').hidden = !(me && me.role === 'moderator');
  $('#navUser').innerHTML = me ? `${photo(me, 24, 'nav-ava')}<span>${esc(me.name.split(' (')[0].split(' ')[0])}</span>` : 'Sign in';
  $('#navUser').classList.toggle('has-user', !!me);
  $('#navUser').href = me ? '#/profile' : '#/signin';
  $('#bellBtn').hidden = !me;
  if (me) refreshBell();
}
const applyTheme = (t) => { document.documentElement.dataset.theme = t; $('#themeBtn').textContent = t === 'light' ? '🌙' : '☀️'; $('#themeBtn').setAttribute('aria-label', t === 'light' ? 'Switch to dark mode' : 'Switch to light mode'); };
applyTheme(store.get('nn_theme') || 'dark');
$('#themeBtn').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; store.set('nn_theme', t); applyTheme(t); };
$('#bellBtn').onclick = () => toggleDrawer();
$('#menuBtn').onclick = () => { const n = $('#nav'); const open = n.classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', open); };

/* ---------- Router ---------- */
const routes = [
  [/^\/$/, '', renderLanding],
  [/^\/dashboard$/, 'home', renderDashboard],
  [/^\/help$/, 'help', renderHelp],
  [/^\/about$/, 'about', renderAbout],
  [/^\/notes$/, 'notes', renderCatalogue],
  [/^\/upload$/, 'upload', renderUpload],
  [/^\/resource\/([\w-]+)$/, 'notes', renderResource],
  [/^\/timetable$/, 'timetable', renderTimetable],
  [/^\/my$/, 'my', renderMy],
  [/^\/moderate$/, 'moderate', renderModerate],
  [/^\/community$/, 'community', renderCommunities],
  [/^\/community\/(\d+)$/, 'community', renderCommunityRoom],
  [/^\/people$/, 'people', renderPeople],
  [/^\/messages$/, 'messages', renderMessages],
  [/^\/messages\/([\w-]+)$/, 'messages', renderChat],
  [/^\/signin$/, '', renderSignIn],
  [/^\/profile$/, 'profile', renderProfile],
  [/^\/signout$/, '', () => { me = null; store.del('nn_user'); store.del('nn_token'); toast('Signed out'); location.hash = '#/'; }],
];
async function router() {
  clearInterval(pollTimer);
  if (/access_token=/.test(location.hash)) return finishOAuth();
  if (/error_description=/.test(location.hash)) { const q = new URLSearchParams(location.hash.slice(1)); toast(q.get('error_description') || 'Sign-in failed', true); location.hash = '#/signin'; return; }
  $('#nav').classList.remove('open');
  const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
  document.body.classList.toggle('guest', !me);
  document.body.classList.toggle('on-landing', path === '/');
  if (!me && !['/', '/signin', '/about'].includes(path) && !/^\/signout/.test(path)) { location.replace('#/signin'); return; }
  for (const [re, nav, fn] of routes) {
    const m = path.match(re);
    if (m) {
      setNav(nav);
      app.innerHTML = '<div class="skel"><i></i><i></i><div class="skel-grid"><i></i><i></i><i></i></div></div>';
      app.classList.remove('page-in');
      try { await fn(...m.slice(1)); } catch (e) { app.innerHTML = errorBox(e); }
      void app.offsetWidth; app.classList.add('page-in');
      window.scrollTo(0, 0);
      return;
    }
  }
  app.innerHTML = empty('Page not found', 'This link does not exist.', '<a class="btn" href="#/">Go home</a>');
}
window.addEventListener('hashchange', router);

/* ---------- Sign in (demo environment) ---------- */
async function renderSignIn() {
  if (me) { location.replace('#/dashboard'); return; }
  app.innerHTML = `
    <section class="auth">
      <div class="auth-card card">
        <div class="auth-logo"><span class="auth-ring"></span><img src="assets/icon-192.png" alt="" width="76" height="76"></div>
        <h1>Welcome to NoteNinja</h1>
        <p class="muted">Sign in with your Google or GitHub account. New here? You'll set up your profile (department, year, senior or junior) right after.</p>
        <div class="auth-btns"><button class="btn btn-oauth" data-oauth="google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Continue with Google</button><button class="btn btn-oauth" data-oauth="github"><svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg> Continue with GitHub</button></div>
        <p class="small muted auth-note">🔒 We only read your name and email. Uploads are checked by moderators before anyone sees them.</p>
      </div>
      <div class="auth-card card judge-card">
        <div class="judge-head"><span>⚖️</span><div><b>Judge access</b><small class="muted">Enter the 4-digit PIN given by the team to try each role.</small></div></div>
        <form class="pin" id="pinF" autocomplete="off">
          ${[0, 1, 2, 3].map((i) => `<input class="pin-box" inputmode="numeric" maxlength="1" pattern="[0-9]" aria-label="PIN digit ${i + 1}" data-i="${i}">`).join('')}
          <button class="btn" id="pinBtn">Unlock</button>
        </form>
        <p class="err" id="pinErr"></p>
        <div class="judge-list" id="judgeList"></div>
      </div>
    </section>`;
  const boxes = [...app.querySelectorAll('.pin-box')];
  boxes.forEach((b, i) => {
    b.oninput = () => { b.value = b.value.replace(/\D/g, '').slice(-1); if (b.value && boxes[i + 1]) boxes[i + 1].focus(); if (boxes.every((x) => x.value)) $('#pinF').requestSubmit(); };
    b.onkeydown = (e) => { if (e.key === 'Backspace' && !b.value && boxes[i - 1]) boxes[i - 1].focus(); };
    b.onpaste = (e) => { const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 4); if (d.length) { e.preventDefault(); d.split('').forEach((c, k) => { boxes[k].value = c; }); boxes[Math.min(3, d.length - 1)].focus(); if (d.length === 4) $('#pinF').requestSubmit(); } };
  });
  $('#pinF').onsubmit = async (e) => {
    e.preventDefault(); const pin = boxes.map((b) => b.value).join(''); const err = $('#pinErr'); err.textContent = '';
    if (pin.length !== 4) { err.textContent = 'Enter all 4 digits'; return; }
    const btn = $('#pinBtn'); btn.classList.add('loading');
    try {
      const judges = await rpc('nn_judge_login', { p_pin: pin });
      $('#pinF').classList.add('ok');
      const ico = { moderator: '🛡️', senior: '🎓', junior: '📚' }; const what = { moderator: 'Approve uploads, handle reports', senior: 'Upload notes and papers', junior: 'Find, preview, rate and download' };
      $('#judgeList').innerHTML = judges.map((u) => `<button class="judge-pick" data-id="${u.id}"><span class="jp-ico">${ico[u.role] || '👤'}</span><span><b>${esc(u.name)}</b><small>${what[u.role] || esc(u.role)}</small></span><span class="jp-go">→</span></button>`).join('');
      app.querySelectorAll('.judge-pick').forEach((b) => (b.onclick = () => {
        me = judges.find((u) => u.id === b.dataset.id); store.set('nn_user', me);
        toast(`Signed in as ${me.name}`); location.hash = me.role === 'moderator' ? '#/moderate' : me.role === 'senior' ? '#/upload' : '#/notes';
      }));
    } catch (ex) {
      err.textContent = ex.message; $('#pinF').classList.remove('ok'); $('#pinF').classList.add('shake');
      setTimeout(() => $('#pinF') && $('#pinF').classList.remove('shake'), 500); boxes.forEach((b) => (b.value = '')); boxes[0].focus();
    } finally { btn.classList.remove('loading'); }
  };
  app.querySelectorAll('[data-oauth]').forEach((b) => (b.onclick = () => {
    b.classList.add('loading');
    const back = location.origin + location.pathname;
    location.href = `${SB_URL}/auth/v1/authorize?provider=${b.dataset.oauth}&redirect_to=${encodeURIComponent(back)}`;
  }));
}

async function finishOAuth() {
  const q = new URLSearchParams(location.hash.slice(1));
  const token = q.get('access_token');
  history.replaceState(null, '', location.pathname + '#/');
  store.set('nn_token', token);
  try {
    const p = await rpc('nn_auth_profile', {}, token);
    if (p.needs_profile) return renderProfileSetup(p, token);
    me = { id: p.id, name: p.name, department: p.department, year: p.year, role: p.role, ...tokenInfo(token) };
    store.set('nn_user', me); toast(`Welcome, ${me.name}`); location.hash = '#/dashboard';
  } catch (e) { app.innerHTML = errorBox(e); }
}
function profileFields(p = {}) {
  return `<div class="form-row">
      <label class="field">Full name<input name="name" maxlength="60" value="${esc(p.name || '')}" required></label>
      <label class="field">I am a${p.role === 'moderator' ? '<select name="role" disabled><option value="moderator" selected>Moderator</option></select>' : `<select name="role"><option value="junior" ${p.role === 'junior' ? 'selected' : ''}>Junior (I want resources)</option><option value="senior" ${p.role === 'senior' ? 'selected' : ''}>Senior (I want to share)</option></select>`}</label>
    </div>
    <div class="form-row">
      <label class="field">Department<select name="department">${DEPARTMENTS.map((d) => `<option ${p.department === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
      <label class="field">Year<select name="year">${[1, 2, 3, 4, 5].map((y) => `<option ${Number(p.year) === y ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    </div>
    <div class="form-row">
      <label class="field">GitHub profile <small>(optional)</small><input name="github" placeholder="https://github.com/username" value="${esc(p.github_url || p.github || '')}"></label>
      <label class="field">LinkedIn profile <small>(optional)</small><input name="linkedin" placeholder="https://linkedin.com/in/your-name" value="${esc(p.linkedin_url || '')}"></label>
    </div>`;
}
function renderProfileSetup(p, token) {
  app.innerHTML = `<div class="head"><div><h1>Create your profile</h1><p class="muted">Signed in as ${esc(p.email || '')}. Choose your department and year so we can show the right subjects.</p></div></div>
    <form class="form card" id="ps" novalidate>${profileFields(p)}<p class="err" id="psErr"></p><div><button class="btn">Create profile</button></div></form>`;
  $('#ps').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try {
      const r = await rpc('nn_auth_create_profile', { p_name: f.get('name'), p_department: f.get('department'), p_year: Number(f.get('year')), p_role: f.get('role'), p_github: f.get('github'), p_linkedin: f.get('linkedin') }, token);
      me = { id: r.id, name: r.name, department: r.department, year: r.year, role: r.role, ...tokenInfo(token) };
      store.set('nn_user', me); toast('Profile created'); location.hash = '#/dashboard';
    } catch (err) { $('#psErr').textContent = err.message; }
  };
}
async function renderProfile() {
  if (!me) return needSignIn('My profile');
  const [[p], ups, bms, slots, rooms] = await Promise.all([
    rpc('nn_get_profile', { p_id: me.id }), rpc('nn_my_uploads', { p_user: me.id }).catch(() => []), rpc('nn_my_bookmarks', { p_user: me.id }).catch(() => []),
    rpc('nn_list_slots', { p_user: me.id }).catch(() => []), getRooms().catch(() => []),
  ]);
  const verified = ups.filter((u) => u.status === 'approved').length;
  const joined = rooms.filter((r) => r.joined);
  const prov = me.provider === 'github' ? 'GitHub' : me.provider === 'google' ? 'Google' : 'Google or GitHub';
  const since = p.created_at ? new Date(p.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '';
  app.innerHTML = `
    <section class="prof card">
      <div class="prof-cover"><span class="prof-cover-grid"></span></div>
      <div class="prof-top">
        <div class="prof-photo">${photo({ ...me, name: p.name }, 112, 'big')}</div>
        <div class="prof-id">
          <h1>${esc(p.name)}</h1>
          <p class="prof-sub">${roleBadge(p.role)}<span>${esc(p.department)}</span><span>Year ${p.year}</span><span>Rathinam Technical Campus</span></p>
          <p class="prof-meta muted small">${me.email ? `✉ ${esc(me.email)}` : ''}${since ? ` · Member since ${since}` : ''}</p>
        </div>
        <div class="prof-links">${p.github_url ? `<a class="btn btn-quiet btn-sm" href="${esc(p.github_url)}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}${p.linkedin_url ? `<a class="btn btn-quiet btn-sm" href="${esc(p.linkedin_url)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}</div>
      </div>
      <div class="prof-stats">
        <a href="#/my"><b data-count="${ups.length}">0</b><span>Uploads</span></a>
        <a href="#/my"><b data-count="${verified}">0</b><span>Verified</span></a>
        <a href="#/my"><b data-count="${bms.length}">0</b><span>Bookmarks</span></a>
        <a href="#/community"><b data-count="${joined.length}">0</b><span>Communities</span></a>
        <a href="#/timetable"><b data-count="${slots.length}">0</b><span>Classes</span></a>
      </div>
    </section>
    <div class="prof-grid">
      <form class="card prof-form" id="pf" novalidate>
        <div class="list-row"><h2>Edit profile</h2><span class="muted small">Shown to other students</span></div>
        ${profileFields(p)}
        <p class="err" id="pfErr"></p>
        <div class="actions"><button class="btn" id="pfBtn">Save changes</button></div>
      </form>
      <aside class="prof-side">
        <section class="card"><h3>Account</h3>
          <div class="acct-row"><span class="acct-ico">${me.provider === 'github' ? '🐙' : '🔐'}</span><div><b>Signed in with ${prov}</b><small class="muted">Your photo and email come from this account.</small></div></div>
          <a class="btn btn-quiet btn-block" href="#/signout" style="margin-top:12px">Sign out</a></section>
        ${joined.length ? `<section class="card"><h3>Your communities</h3><div class="prof-rooms">${joined.slice(0, 6).map((r) => `<a href="#/community/${r.id}" class="pill">${roomEmoji(r.name)} ${esc(r.code)}</a>`).join('')}</div></section>` : ''}
      </aside>
    </div>`;
  countUp(app);
  $('#pf').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const btn = $('#pfBtn');
    btn.classList.add('loading');
    try {
      await rpc('nn_update_profile', { p_user: me.id, p_name: f.get('name'), p_department: f.get('department'), p_year: Number(f.get('year')), p_role: f.get('role') || 'junior', p_github: f.get('github'), p_linkedin: f.get('linkedin') });
      me = { ...me, name: f.get('name').trim(), department: f.get('department'), year: Number(f.get('year')), role: me.role === 'moderator' ? 'moderator' : f.get('role') };
      store.set('nn_user', me); setNav('profile'); toast('✓ Profile saved'); renderProfile();
    } catch (err) { $('#pfErr').textContent = err.message; }
    finally { btn.classList.remove('loading'); }
  };
}

/* ---------- About us (public) ---------- */
function renderAbout() {
  const team = [
    { name: 'Lohith K', role: 'Team Lead', what: 'Came up with NoteNinja and built the front end and the back end: the database rules, sign-in, uploads and the timetable engine.', tags: ['Idea', 'Front end', 'Back end'], avatar: 'https://github.com/Amulpappu.png?size=200', links: [['GitHub', 'https://github.com/Amulpappu'], ['LinkedIn', 'https://www.linkedin.com/in/lohith-k-b1331a3a8'], ['Portfolio', 'https://lohith-portfolio-ten.vercel.app']] },
    { name: 'Keshav Pranav M R', role: 'Features & AI', what: 'Built the features and AI tools, including Ask Ninja, the assistant that answers doubts and knows your timetable.', tags: ['Features', 'AI tools', 'Ask Ninja'], links: [] },
    { name: 'Harini C N', role: 'Design & Testing', what: 'Designed the screens and tested every flow: uploads, invalid files, filters, clashes and reminders.', tags: ['Design', 'Testing', 'Quality'], links: [] },
  ];
  app.innerHTML = `
    <section class="about-hero">
      <span class="land-kicker"><img src="assets/icon-192.png" alt="" width="22" height="22"> Team GOD PROMO</span>
      <h1>Built by students,<br><span class="lt-grad">for students.</span></h1>
      <p class="land-lead">We are first-year B.E. CSE students at Rathinam Technical Campus, Coimbatore. In our first semester we kept asking seniors for notes on WhatsApp and missing class changes. NoteNinja is the app we wished we had.</p>
    </section>
    <section class="about-stats">
      <div class="card"><b>Top 5</b><span>IT HAPPENS @ RAALE #14 finalist</span></div>
      <div class="card"><b>3 hours</b><span>to build the first version</span></div>
      <div class="card"><b>2 in 1</b><span>challenges in one dashboard</span></div>
      <div class="card"><b data-count="27">0</b><span>database tests passing</span></div>
    </section>
    <h2 class="sec-title">The team</h2>
    <section class="team">${team.map((m, i) => `
      <article class="card member reveal">
        <div class="member-photo">${m.avatar ? `<img src="${m.avatar}" alt="${esc(m.name)}" width="96" height="96" referrerpolicy="no-referrer" onerror="this.outerHTML='${avatar(m.name, 96).replace(/'/g, '&#39;').replace(/"/g, '&quot;')}'">` : avatar(m.name, 96)}${i === 0 ? '<span class="lead-badge">★ Lead</span>' : ''}</div>
        <h3>${esc(m.name)}</h3><p class="member-role">${esc(m.role)}</p>
        <p class="muted small">${esc(m.what)}</p>
        <div class="member-tags">${m.tags.map((t) => `<span class="pill">${t}</span>`).join('')}</div>
        ${m.links.length ? `<div class="member-links">${m.links.map(([l, u]) => `<a href="${u}" target="_blank" rel="noopener">${l} ↗</a>`).join('')}</div>` : ''}
      </article>`).join('')}</section>
    <h2 class="sec-title">Our story</h2>
    <ol class="story-line">
      <li class="reveal"><b>19 Nov 2026 · Build day</b><p>At IT HAPPENS @ RAALE #14 we chose both challenges, senior-to-junior knowledge sharing and a smart timetable, and built one dashboard for them in 3 hours.</p></li>
      <li class="reveal"><b>Nov – Dec · Real users</b><p>Google and GitHub sign-in, a moderator panel, communities, chat and Ask Ninja turned the prototype into a real campus app.</p></li>
      <li class="reveal"><b>20 Dec · Selected for the top 5</b><p>We added timetable import from PDFs and photos, a new design and Discord-style communities for 13 departments.</p></li>
      <li class="reveal"><b>Next</b><p>Open NoteNinja to every department at Rathinam, with teachers verifying notes and the college timetable loaded for each class.</p></li>
    </ol>
    <h2 class="sec-title">What we believe</h2>
    <div class="grid">
      <div class="card feat reveal"><span class="feat-ico">✅</span><h3>Checked, not just shared</h3><p class="muted">Every upload is approved by a moderator before juniors see it.</p></div>
      <div class="card feat reveal"><span class="feat-ico">🔒</span><h3>Private by default</h3><p class="muted">Files sit in private storage. Your timetable PDF never leaves your device.</p></div>
      <div class="card feat reveal"><span class="feat-ico">⚡</span><h3>Fast for real students</h3><p class="muted">Works on any phone browser, no app to install, no build step to run.</p></div>
    </div>
    <section class="cta-band card reveal"><div><h2>Built with</h2><p class="muted">HTML · CSS · JavaScript · Supabase (PostgreSQL, Auth, Storage, Edge Functions) · Gemini · pdf.js · Tesseract.js · Vercel</p></div>
      <a class="btn btn-quiet btn-lg" href="https://github.com/Amulpappu/God-Promo-Raale" target="_blank" rel="noopener">View the code ↗</a></section>`;
  countUp(app); reveal(app);
}

function links(p) {
  return `${p.github_url ? `<a class="icon-link" href="${esc(p.github_url)}" target="_blank" rel="noopener" aria-label="GitHub">GitHub</a>` : ''}${p.linkedin_url ? `<a class="icon-link" href="${esc(p.linkedin_url)}" target="_blank" rel="noopener" aria-label="LinkedIn">LinkedIn</a>` : ''}`;
}

/* ---------- Notifications drawer ---------- */
async function refreshBell() {
  try {
    const n = await rpc('nn_notifications', { p_user: me.id });
    const tasks = await rpc('nn_list_assignments', { p_user: me.id });
    const due = tasks.filter((t) => !t.done && new Date(t.due_at) - Date.now() < 24 * 3600e3);
    const items = [...due.map((t) => ({ kind: t.overdue ? 'overdue' : 'deadline', text: t.overdue ? `Overdue: ${t.title}` : `Due soon: ${t.title}`, link: '#/timetable', at: t.due_at })), ...n];
    refreshBell.items = items;
    const c = $('#bellCount'); c.textContent = items.length; c.hidden = items.length === 0;
    if (!$('#drawer').hidden) drawDrawer();
  } catch { /* offline */ }
}
function drawDrawer() {
  const items = refreshBell.items || [];
  const icon = { connection: '🤝', message: '💬', upload: '📄', deadline: '⏰', overdue: '⚠️' };
  $('#drawerList').innerHTML = items.length ? items.map((i) => `<a class="note-item" href="${i.link}"><span>${icon[i.kind] || '🔔'}</span><span><b>${esc(i.text)}</b><br><span class="muted small">${i.at ? fmtDateTime(i.at) : ''}</span></span></a>`).join('')
    : '<p class="muted">You are all caught up 🎉</p>';
}
function toggleDrawer(force) {
  const d = $('#drawer'); const open = force ?? d.hidden; d.hidden = !open;
  if (open) drawDrawer();
}
$('#drawerClose').onclick = () => toggleDrawer(false);
$('#drawerList').onclick = (e) => { if (e.target.closest('a')) toggleDrawer(false); };
setInterval(() => me && refreshBell(), 20000);

function renderLanding() {
  const inner = [['📘', 'Notes', 'Unit 3 · Algorithms'], ['📝', 'Previous paper', 'Apr/May 2025'], ['💡', 'Exam tips', 'Cryptography']];
  const outer = [['⏰', '9:00 Class', 'Room 204'], ['🔔', 'Reminder', 'Due in 1 h'], ['🧪', 'Python Lab', '1:30 – 4:00'], ['🥷', 'Ask Ninja', 'Study plan ready']];
  const chip = ([i, t, s], ring, k) => `<div class="orb-item" data-ring="${ring}" data-k="${k}"><span class="orb-ico">${i}</span><span><b>${t}</b><small>${s}</small></span></div>`;
  app.innerHTML = `
    <section class="land2">
      <div class="land-copy">
        <span class="land-kicker"><img src="assets/icon-192.png" alt="" width="22" height="22"> Built for Rathinam Technical Campus</span>
        <h1 class="land-title"><span class="lt-line">Notes from seniors.</span><span class="lt-line lt-grad">Reminders that keep you on time.</span></h1>
        <p class="land-lead">One campus dashboard for Rathinam students. Find verified notes, previous papers and tips from seniors, and let your timetable remind you before every class, lab and deadline.</p>
        <div class="actions">${me ? `<a class="btn btn-glow btn-lg" href="#/dashboard">Go to your dashboard</a><span class="land-hi">Signed in as <b>${esc(me.name)}</b></span>` : '<a class="btn btn-glow btn-lg" href="#/signin">Sign in to get started</a><span class="land-hi">Free for every Rathinam student</span>'}</div>
        <dl class="land-proof"><div><dt data-count="10">0</dt><dd>verified resources</dd></div><div><dt>2 in 1</dt><dd>challenges solved</dd></div><div><dt data-count="27">0</dt><dd>/27 tests passed</dd></div></dl>
      </div>
      <div class="orbit" id="orbit" aria-hidden="true">
        <div class="orb-stars"></div>
        <svg class="orb-rings" viewBox="-300 -300 600 600"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#60a5fa" stop-opacity=".05"/><stop offset=".5" stop-color="#93c5fd" stop-opacity=".7"/><stop offset="1" stop-color="#60a5fa" stop-opacity=".05"/></linearGradient></defs>
          <ellipse id="ring0" rx="175" ry="78" fill="none" stroke="url(#rg)" stroke-width="1.4"/>
          <ellipse id="ring1" rx="268" ry="122" fill="none" stroke="url(#rg)" stroke-width="1.2" stroke-dasharray="3 7"/>
          <ellipse id="ring2" rx="128" ry="128" fill="none" stroke="rgba(147,197,253,.16)" stroke-width="1" stroke-dasharray="1 9"/></svg>
        <div class="planet"><div class="planet-glow"></div><div class="planet-body"><div class="planet-surface"></div><img src="assets/icon-192.png" alt=""></div></div>
        <div class="orb-moon" data-ring="2" data-k="0"><span class="moon-body"></span><span class="moon-sat"></span></div>
        ${inner.map((c, k) => chip(c, 0, k)).join('')}${outer.map((c, k) => chip(c, 1, k)).join('')}
      </div>
    </section>
    <section class="how">
      <h2 class="sec-title">From a senior's notebook to your exam desk</h2>
      <ol class="steps">
        <li class="step reveal"><span class="step-n">1</span><b>A senior uploads</b><p>Notes, a previous paper or tips, with subject, semester and type. Wrong files are blocked.</p></li>
        <li class="step reveal"><span class="step-n">2</span><b>A moderator verifies</b><p>Every upload stays pending until a moderator approves it. Juniors only see checked material.</p></li>
        <li class="step reveal"><span class="step-n">3</span><b>You find it in seconds</b><p>Filter by department, semester, subject and type, sort by rating, then preview or download.</p></li>
      </ol>
    </section>
    <section>
      <h2 class="sec-title">Everything a student needs, in one place</h2>
      <div class="grid land-feats">
        <div class="card feat reveal"><span class="feat-ico">📚</span><h3>Verified resources</h3><p class="muted">Seniors share, moderators check, juniors trust what they download.</p></div>
        <div class="card feat reveal"><span class="feat-ico">📄</span><h3>Timetable from a PDF</h3><p class="muted">Upload your class timetable PDF or a photo of it. NoteNinja reads it and builds your week.</p></div>
        <div class="card feat reveal"><span class="feat-ico">⏰</span><h3>Reminders sent once</h3><p class="muted">15 minutes before class, 24 h and 1 h before deadlines. No duplicates, clash checks built in.</p></div>
        <div class="card feat reveal"><span class="feat-ico">💬</span><h3>Subject communities</h3><p class="muted">Threads for every subject in 13 departments: doubts, tips, images, replies and likes.</p></div>
        <div class="card feat reveal"><span class="feat-ico">⭐</span><h3>Ratings that mean something</h3><p class="muted">Stars, likes and reviews push the most helpful notes to the top.</p></div>
        <div class="card feat reveal"><span class="feat-ico">🥷</span><h3>Ask Ninja</h3><p class="muted">Ask any study doubt. It also knows your timetable, your deadlines and the verified notes.</p></div>
      </div>
    </section>`;
  app.insertAdjacentHTML('beforeend', `<section class="cta-band card reveal"><div><h2>Ready for your next exam?</h2><p class="muted">Your seniors' notes and your whole week, in one place.</p></div>${me ? '<a class="btn btn-glow btn-lg" href="#/dashboard">Open dashboard</a>' : '<a class="btn btn-glow btn-lg" href="#/signin">Sign in with Google</a>'}</section>`);
  startOrbit($('#orbit'));
  countUp(app);
  reveal(app);
}

/* Orbit scene: cards circle the NoteNinja planet like moons, passing in front of and behind it. */
let orbitRAF = 0;
function startOrbit(el) {
  cancelAnimationFrame(orbitRAF);
  if (!el) return;
  const stars = el.querySelector('.orb-stars');
  for (let i = 0; i < 46; i++) { const d = document.createElement('i'); d.style.left = `${Math.random() * 100}%`; d.style.top = `${Math.random() * 100}%`; d.style.animationDelay = `${Math.random() * 4}s`; d.style.opacity = (0.3 + Math.random() * 0.7).toFixed(2); stars.appendChild(d); }
  const rings = [{ rx: 175, ry: 78, speed: 0.2, tilt: -10 }, { rx: 268, ry: 122, speed: -0.12, tilt: 8 }, { rx: 128, ry: 128, speed: 0.1, tilt: 0 }];
  const svg = el.querySelector('.orb-rings');
  rings.forEach((r, i) => svg.querySelector(`#ring${i}`).setAttribute('transform', `rotate(${r.tilt})`));
  const items = [...el.querySelectorAll('[data-ring]')].map((n) => {
    const ring = Number(n.dataset.ring), k = Number(n.dataset.k);
    const count = el.querySelectorAll(`[data-ring="${ring}"]`).length;
    return { n, ring, phase: (k / count) * Math.PI * 2 + ring * 0.7 };
  });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tx = 0, ty = 0, cx = 0, cy = 0, last = performance.now(), t = 0, hover = false;
  el.onpointermove = (e) => { const b = el.getBoundingClientRect(); tx = ((e.clientX - b.left) / b.width - 0.5) * 2; ty = ((e.clientY - b.top) / b.height - 0.5) * 2; };
  el.onpointerleave = () => { tx = 0; ty = 0; hover = false; };
  el.onpointerenter = () => { hover = true; };
  const frame = (now) => {
    if (!document.body.contains(el)) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!reduce) t += dt * (hover ? 0.35 : 1);
    cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
    const scale = Math.min(1, el.clientWidth / 600);
    el.style.setProperty('--px', cx.toFixed(3)); el.style.setProperty('--py', cy.toFixed(3));
    for (const it of items) {
      const r = rings[it.ring];
      const a = it.phase + t * r.speed * Math.PI * 2 / 6;
      let x = Math.cos(a) * r.rx, y = Math.sin(a) * r.ry;
      const rad = r.tilt * Math.PI / 180;
      const rx = x * Math.cos(rad) - y * Math.sin(rad), ry = x * Math.sin(rad) + y * Math.cos(rad);
      const depth = Math.sin(a); // -1 far side, +1 near side
      const s = 0.72 + (depth + 1) * 0.17;
      it.n.style.transform = `translate(-50%,-50%) translate(${(rx + cx * 14 * depth) * scale}px,${(ry + cy * 10 * depth) * scale}px) scale(${(s * Math.max(0.78, scale)).toFixed(3)})`;
      it.n.style.zIndex = depth > 0 ? 30 + Math.round(depth * 10) : 5 + Math.round((depth + 1) * 4);
      it.n.style.opacity = (0.45 + (depth + 1) * 0.275).toFixed(2);
      it.n.style.filter = depth < -0.2 ? `blur(${((-depth - 0.2) * 1.6).toFixed(2)}px)` : 'none';
    }
    orbitRAF = requestAnimationFrame(frame);
  };
  orbitRAF = requestAnimationFrame(frame);
}

/* Cards light up where the pointer is (one listener for every card on every page). */
app.addEventListener('pointermove', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  const b = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - b.left}px`); c.style.setProperty('--my', `${e.clientY - b.top}px`);
});

/* Click ripple on buttons and chips. */
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .btn-quiet, .chip, .act, .pill, .nj-chip, .nj-send, .feed-tabs button');
  if (!b || b.disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = b.getBoundingClientRect(); const d = Math.max(r.width, r.height);
  const s = document.createElement('span'); s.className = 'ripple';
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
  b.style.overflow = 'hidden'; b.appendChild(s); setTimeout(() => s.remove(), 650);
});

/* Small helpers for motion: numbers count up, sections rise in once. */
function countUp(scope) {
  scope.querySelectorAll('[data-count]').forEach((n) => {
    const to = Number(n.dataset.count); const t0 = performance.now(); const dur = 1100;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { n.textContent = to; return; }
    const step = (now) => { const p = Math.min(1, (now - t0) / dur); n.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function reveal(scope) {
  const els = scope.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.15 });
  els.forEach((e, i) => { e.style.transitionDelay = `${(i % 3) * 90}ms`; io.observe(e); });
}

/* ---------- Dashboard: both challenges in one place ---------- */
async function renderDashboard() {
  const greeting = me ? `${photo(me, 52, 'hero-ava')}<span>Hi ${esc(me.name.split(' (')[0].split(' ')[0])} 👋</span>` : 'Welcome to NoteNinja';
  const [latest, slots, tasks] = await Promise.all([
    rpc('nn_search_resources', { p_sort: 'newest' }),
    me ? rpc('nn_list_slots', { p_user: me.id }) : [],
    me ? rpc('nn_list_assignments', { p_user: me.id }) : [],
  ]);
  const today = isoDay(new Date());
  const todays = slots.filter((s) => s.day === today);
  const nowMin = minutesNow();
  const pending = tasks.filter((t) => !t.done);
  app.innerHTML = `
    <section class="hero">
      <div><h1>${greeting}</h1><p>Notes, previous papers and tips from your seniors, plus your timetable and deadline reminders, in one dashboard.</p></div>
      <div class="actions"><a class="btn" href="#/notes">Find resources</a><a class="btn btn-quiet" href="#/upload">Share notes</a><a class="btn btn-quiet" href="#/timetable">My timetable</a></div>
    </section>
    ${me ? '' : '<div class="alert alert-info" style="margin-bottom:18px">Sign in to see your timetable and reminders. <a href="#/signin">Sign in</a></div>'}
    <div class="detail">
      <section class="card">
        <div class="list-row"><h2>Today · ${DAYS[today]}</h2><a href="#/timetable" class="small">Full timetable</a></div>
        ${!me ? '<p class="muted">Sign in to see your classes.</p>' : todays.length === 0 ? '<p class="muted">No classes or labs today. 🎉</p>'
          : `<div class="list">${todays.map((s) => {
            const st = toMin(s.start_time), en = toMin(s.end_time);
            const state = nowMin >= en ? '<span class="badge b-type" style="opacity:.6">Done</span>' : nowMin >= st ? '<span class="badge b-verified">● Now</span>'
              : st - nowMin <= 15 ? `<span class="badge b-pending">In ${st - nowMin} min</span>` : '';
            return `<div class="list-row"><div><b>${esc(s.title)}</b> <span class="muted small">${s.kind === 'lab' ? '🧪 Lab' : '📘 Class'} · ${esc(s.venue || '')}</span></div><div class="row-badges"><span class="muted small">${s.start_time}–${s.end_time}</span>${state}</div></div>`;
          }).join('')}</div>`}
      </section>
      <section class="card">
        <div class="list-row"><h2>Deadlines</h2><a href="#/timetable" class="small">Manage</a></div>
        ${!me ? '<p class="muted">Sign in to track assignments.</p>' : pending.length === 0 ? '<p class="muted">No pending assignments.</p>'
          : `<div class="list">${pending.slice(0, 5).map((t) => `<div class="list-row"><div><b>${esc(t.title)}</b><br><span class="muted small">${esc(t.subject || '')}</span></div>${dueBadge(t)}</div>`).join('')}</div>`}
        ${me ? notifyButton() : ''}
      </section>
    </div>
    <section style="margin-top:22px">
      <div class="list-row" style="margin-bottom:12px"><h2>Latest from seniors</h2><a href="#/notes" class="small">Browse all</a></div>
      ${latest.length ? `<div class="grid">${latest.slice(0, 6).map(resCard).join('')}</div>` : empty('No resources yet', 'Be the first senior to share notes.', '<a class="btn" href="#/upload">Upload</a>')}
    </section>`;
  bindNotify();
}

function burst(el, emoji) {
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('span'); s.className = 'burst'; s.textContent = emoji;
    s.style.left = `${r.left + r.width / 2 + (Math.random() * 60 - 30)}px`; s.style.top = `${r.top + window.scrollY}px`;
    s.style.animationDelay = `${i * 60}ms`; document.body.appendChild(s); setTimeout(() => s.remove(), 1400);
  }
}

/* ---------- Challenge 1: catalogue ---------- */
function resCard(r) {
  return `<a class="card res-card" href="#/resource/${r.id}">
    <div class="row-badges"><span class="badge b-type">${TYPES[r.type]}</span>${statusBadge(r.status)}</div>
    <h3>${esc(r.title)}</h3>
    <p>${esc(r.description || '')}</p>
    <div class="meta"><span>${esc(r.subject_code)} · ${esc(r.subject_name)}</span><span>Sem ${r.semester}</span><span>${esc(r.department)}</span></div>
    <div class="meta"><span>By ${esc(r.uploader_name)}</span><span>${fmtDate(r.created_at)}</span></div>
    <div class="stats"><span class="stars" aria-label="${r.avg_stars || 0} out of 5">${starText(r.avg_stars)}</span><span>${r.avg_stars ?? '–'} (${r.review_count})</span><span>👍 ${r.likes}</span><span>👎 ${r.dislikes}</span></div>
  </a>`;
}
let subjectsCache = null;
async function subjects() { if (!subjectsCache) subjectsCache = await rpc('nn_list_subjects'); return subjectsCache; }

async function renderCatalogue() {
  const subs = await subjects();
  const depts = [...new Set(subs.map((s) => s.department))];
  app.innerHTML = `
    <div class="head"><div><h1>Resources</h1><p class="muted">Only moderator-approved resources appear here.</p></div><a class="btn" href="#/upload">+ Share a resource</a></div>
    <form class="filters" id="filters" role="search">
      <input class="search" name="q" placeholder="Search title, subject or code…" aria-label="Search">
      <select name="department" aria-label="Department"><option value="">All departments</option>${depts.map((d) => `<option>${esc(d)}</option>`).join('')}</select>
      <select name="semester" aria-label="Semester"><option value="">All semesters</option>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}">Semester ${n}</option>`).join('')}</select>
      <select name="subject" aria-label="Subject"><option value="">All subjects</option>${subs.map((s) => `<option value="${s.id}">${esc(s.code)} · ${esc(s.name)}</option>`).join('')}</select>
      <select name="type" aria-label="Type"><option value="">All types</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select name="sort" aria-label="Sort"><option value="newest">Newest</option><option value="top">Top rated</option></select>
    </form>
    <div id="results"><p class="muted">Loading…</p></div>`;
  const form = $('#filters');
  const run = async () => {
    const f = new FormData(form);
    try {
      const rows = await rpc('nn_search_resources', {
        p_q: f.get('q') || null, p_department: f.get('department') || null,
        p_semester: f.get('semester') ? Number(f.get('semester')) : null,
        p_subject: f.get('subject') ? Number(f.get('subject')) : null, p_type: f.get('type') || null, p_sort: f.get('sort'),
      });
      $('#results').innerHTML = rows.length
        ? `<p class="muted small">${rows.length} resource${rows.length > 1 ? 's' : ''} found</p><div class="grid">${rows.map(resCard).join('')}</div>`
        : empty('No resources found', 'Try another subject, semester or search word.', '<a class="btn btn-quiet" href="#/upload">Share one yourself</a>');
    } catch (e) { $('#results').innerHTML = errorBox(e); }
  };
  let t; form.oninput = () => { clearTimeout(t); t = setTimeout(run, 250); };
  form.onsubmit = (e) => { e.preventDefault(); run(); };
  run();
}

/* ---------- Challenge 1: upload ---------- */
async function renderUpload() {
  if (!me) return needSignIn('Share a resource');
  const subs = await subjects();
  app.innerHTML = `
    <div class="head"><div><h1>Share a resource</h1><p class="muted">New uploads stay "Pending" until a moderator verifies them.</p></div></div>
    <form class="form card" id="up" novalidate>
      <label class="field">Title<input name="title" maxlength="120" placeholder="e.g. Data Structures Unit 2 notes"></label>
      <label class="field">Description <small>(optional)</small><textarea name="description" maxlength="1000" placeholder="What does it cover? Any exam tips?"></textarea></label>
      <div class="form-row">
        <label class="field">Type<select name="type"><option value="">Choose type</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field">Subject<select name="subject"><option value="">Choose subject</option>${subs.map((s) => `<option value="${s.id}">Sem ${s.semester} · ${esc(s.code)} · ${esc(s.name)}</option>`).join('')}</select></label>
      </div>
      <div class="field"><span>File <small>PDF, DOCX, PPTX, PNG or JPG · max 10 MB</small></span>
        <label class="drop drop-up" id="upDrop"><input name="file" type="file" accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg" id="upFile"><span class="drop-ico">⬆️</span><span><b id="upName">Drop your file here or click to choose</b><small>Wrong types and files over 10 MB are blocked before upload</small></span></label></div>
      <div id="upMsg"></div>
      <div><button class="btn" id="upBtn">Upload</button></div>
    </form>`;
  const upFile = $('#upFile'); const upDrop = $('#upDrop');
  const showName = () => { const fl = upFile.files[0]; $('#upName').textContent = fl ? `${fl.name} · ${(fl.size / 1048576).toFixed(2)} MB` : 'Drop your file here or click to choose'; upDrop.classList.toggle('has', !!fl); };
  upFile.onchange = showName;
  ['dragenter', 'dragover'].forEach((ev) => upDrop.addEventListener(ev, (e) => { e.preventDefault(); upDrop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => upDrop.addEventListener(ev, (e) => { e.preventDefault(); upDrop.classList.remove('over'); }));
  upDrop.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) { upFile.files = e.dataTransfer.files; showName(); } });
  $('#up').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target); const file = f.get('file'); const msg = $('#upMsg'); const btn = $('#upBtn');
    const fail = (m) => { msg.innerHTML = `<div class="alert alert-err">${esc(m)}</div>`; };
    // quick checks in the browser; the database checks everything again
    if (!f.get('title').trim()) return fail('Title is required (at least 3 characters)');
    if (!f.get('type')) return fail('Choose a resource type: notes, previous paper or tips');
    if (!f.get('subject')) return fail('Choose a subject');
    if (!file || !file.name) return fail('Choose a file to upload');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED.includes(ext)) return fail(`File type .${ext} is not allowed. Use PDF, DOCX, PPTX, PNG or JPG`);
    if (file.size === 0) return fail('This file is empty');
    if (file.size > MAX_BYTES) return fail(`File is too large (${(file.size / 1048576).toFixed(1)} MB). Maximum size is 10 MB`);
    btn.disabled = true; btn.textContent = 'Uploading…'; msg.innerHTML = '';
    let created;
    try {
      created = await rpc('nn_create_resource', {
        p_uploader: me.id, p_title: f.get('title'), p_description: f.get('description'), p_type: f.get('type'),
        p_subject: Number(f.get('subject')), p_file_name: file.name, p_file_size: file.size, p_file_mime: file.type, p_file_hash: await sha256(file),
      });
      await uploadFile(created.file_path, file);
      msg.innerHTML = `<div class="alert alert-ok">✓ Uploaded. Status: <b>Pending review</b>. A moderator will verify it before juniors can see it. <a href="#/resource/${created.id}">View it</a></div>`;
      e.target.reset(); showName(); toast('Upload received, pending review');
    } catch (err) {
      if (created) { try { await rpc('nn_cancel_upload', { p_uploader: me.id, p_id: created.id }); } catch { /* ignore */ } }
      fail(err.message);
    } finally { btn.disabled = false; btn.textContent = 'Upload'; }
  };
}

/* ---------- Challenge 1: details, reviews, bookmark, report ---------- */
async function renderResource(id) {
  let r;
  try { r = await rpc('nn_get_resource', { p_viewer: me ? me.id : null, p_id: id }); }
  catch (e) { app.innerHTML = empty('Resource not found', 'It may have been removed, or it is still waiting for review.', '<a class="btn" href="#/notes">Back to resources</a>'); return; }
  const mine = me && me.id === r.uploader_id;
  const my = r.my_review || {};
  app.innerHTML = `
    <p class="small"><a href="#/notes">← All resources</a></p>
    <div class="detail">
      <section class="card">
        <div class="row-badges"><span class="badge b-type">${TYPES[r.type]}</span>${statusBadge(r.status)}</div>
        <h1 style="margin-top:10px">${esc(r.title)}</h1>
        <p class="muted">${esc(r.description || 'No description.')}</p>
        <dl class="kv">
          <dt>Subject</dt><dd>${esc(r.subject.code)} · ${esc(r.subject.name)}</dd>
          <dt>Semester</dt><dd>${r.subject.semester} · ${esc(r.subject.department)}</dd>
          <dt>Uploaded by</dt><dd>${esc(r.uploader_name)} ${roleBadge(r.uploader_role)}</dd>
          <dt>Uploaded on</dt><dd>${fmtDate(r.created_at)}</dd>
          <dt>File</dt><dd>${esc(r.file_name || '')}${r.file_size ? ` · ${(r.file_size / 1024).toFixed(0)} KB` : ''}</dd>
          <dt>Rating</dt><dd><span class="stars">${starText(r.avg_stars)}</span> ${r.avg_stars ?? '–'} (${r.review_count} reviews) · 👍 ${r.likes} · 👎 ${r.dislikes}</dd>
        </dl>
        <div class="actions">
          <button class="btn" id="dl">⬇ Download / preview</button>
          ${me ? `<button class="btn btn-quiet" id="bm">${r.bookmarked ? '★ Bookmarked' : '☆ Bookmark'}</button>` : ''}
          ${me ? '<button class="btn btn-quiet" id="rp">⚑ Report</button>' : ''}
          ${mine ? '<button class="btn btn-danger" id="del">Delete</button>' : ''}
        </div>
        <div id="rpBox"></div>
        <div id="preview"></div>
        <h2 style="margin-top:22px">History</h2>
        <ul class="timeline" id="hist"><li class="muted">Loading…</li></ul>
      </section>
      <section class="card">
        <h2>Rate this resource</h2>
        ${r.status !== 'approved' ? '<p class="muted">Reviews open after a moderator approves it.</p>'
          : !me ? '<p class="muted"><a href="#/signin">Sign in</a> to rate and review.</p>'
          : mine ? '<p class="muted">You cannot review your own upload.</p>'
          : `<form id="fb" class="form" novalidate>
              <div class="star-pick" role="radiogroup" aria-label="Stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-s="${n}" class="${n <= (my.stars || 0) ? 'on' : ''}" aria-label="${n} stars">★</button>`).join('')}</div>
              <div class="actions"><button type="button" class="btn btn-quiet btn-sm ${my.vote === 'like' ? 'on' : ''}" data-v="like">👍 Like</button><button type="button" class="btn btn-quiet btn-sm ${my.vote === 'dislike' ? 'on' : ''}" data-v="dislike">👎 Dislike</button></div>
              <textarea name="comment" maxlength="300" placeholder="Was it useful? (optional)">${esc(my.comment || '')}</textarea>
              <p class="err" id="fbErr"></p>
              <div><button class="btn">${my.stars ? 'Update review' : 'Submit review'}</button></div>
            </form>`}
        <h2 style="margin-top:20px">Reviews</h2>
        ${r.reviews.length ? r.reviews.map((v) => `<div class="review"><div class="list-row"><b>${esc(v.user_name)}</b><span class="stars">${starText(v.stars)}</span></div>
          ${v.vote ? `<span class="small muted">${v.vote === 'like' ? '👍 Liked' : '👎 Disliked'}</span>` : ''}${v.comment ? `<p style="margin:4px 0 0">${esc(v.comment)}</p>` : ''}</div>`).join('')
          : '<p class="muted">No reviews yet.</p>'}
      </section>
    </div>`;
  rpc('nn_resource_history', { p_id: r.id }).then((h) => {
    const box = $('#hist'); if (box) box.innerHTML = h.map((x) => `<li><b>${esc(x.event)}</b> · ${esc(x.by_name)} <span class="muted small">${fmtDateTime(x.at)}</span></li>`).join('');
  }).catch(() => {});
  const hist = (store.get('nn_history') || []).filter((x) => x.id !== r.id);
  hist.unshift({ id: r.id, title: r.title, type: r.type, at: new Date().toISOString() }); store.set('nn_history', hist.slice(0, 20));
  const fileUrl = async () => (r.file_url ? r.file_url : await signedUrl(r.file_path));
  $('#dl').onclick = async () => { try { window.open(await fileUrl(), '_blank', 'noopener'); } catch (e) { toast(e.message, true); } };
  (async () => {
    try {
      const u = await fileUrl(); const n = (r.file_name || '').toLowerCase();
      if (n.endsWith('.pdf')) $('#preview').innerHTML = `<h2 style="margin-top:22px">Preview</h2><iframe class="pdf-view" src="${esc(u)}" title="Preview of ${esc(r.title)}"></iframe>`;
      else if (/\.(png|jpe?g)$/.test(n)) $('#preview').innerHTML = `<h2 style="margin-top:22px">Preview</h2><img class="img-view" src="${esc(u)}" alt="${esc(r.title)}">`;
    } catch { /* no preview */ }
  })();
  if ($('#bm')) $('#bm').onclick = async () => {
    try { const on = await rpc('nn_bookmark', { p_user: me.id, p_resource: r.id }); $('#bm').textContent = on ? '★ Bookmarked' : '☆ Bookmark'; toast(on ? 'Saved to bookmarks' : 'Removed from bookmarks'); }
    catch (e) { toast(e.message, true); }
  };
  if ($('#rp')) $('#rp').onclick = () => {
    $('#rpBox').innerHTML = `<form id="rpf" class="form" style="margin-top:14px" novalidate><label class="field">What is wrong?<textarea name="reason" maxlength="300" placeholder="e.g. wrong subject, unreadable, copied material"></textarea></label><p class="err" id="rpErr"></p><div><button class="btn btn-danger">Send report</button></div></form>`;
    $('#rpf').onsubmit = async (e) => {
      e.preventDefault();
      try { await rpc('nn_report', { p_user: me.id, p_resource: r.id, p_reason: new FormData(e.target).get('reason') }); $('#rpBox').innerHTML = '<div class="alert alert-ok" style="margin-top:14px">Report sent to the moderators. Thank you.</div>'; }
      catch (err) { $('#rpErr').textContent = err.message; }
    };
  };
  if ($('#del')) $('#del').onclick = async () => {
    try { await rpc('nn_delete_resource', { p_user: me.id, p_id: r.id }); toast('Deleted'); location.hash = '#/my'; } catch (e) { toast(e.message, true); }
  };
  const fb = $('#fb');
  if (fb) {
    let stars = my.stars || 0; let vote = my.vote || null;
    fb.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { stars = Number(b.dataset.s); fb.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', Number(x.dataset.s) <= stars)); }));
    fb.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => {
      vote = vote === b.dataset.v ? null : b.dataset.v;
      fb.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x.dataset.v === vote));
      if (vote) burst(b, b.dataset.v === 'like' ? '👍' : '👎');
    }));
    fb.onsubmit = async (e) => {
      e.preventDefault();
      if (!stars) { $('#fbErr').textContent = 'Choose a rating from 1 to 5 stars'; return; }
      try { await rpc('nn_submit_feedback', { p_user: me.id, p_resource: r.id, p_stars: stars, p_vote: vote, p_comment: new FormData(fb).get('comment') }); toast('Thanks for your review'); renderResource(id); }
      catch (err) { $('#fbErr').textContent = err.message; }
    };
  }
}

async function renderMy() {
  if (!me) return needSignIn('My uploads');
  const [ups, bms] = await Promise.all([rpc('nn_my_uploads', { p_user: me.id }), rpc('nn_my_bookmarks', { p_user: me.id })]);
  app.innerHTML = `
    <div class="head"><h1>My uploads</h1><a class="btn" href="#/upload">+ Upload</a></div>
    ${ups.length ? `<div class="list">${ups.map((u) => `<a class="card list-row" href="#/resource/${u.id}" style="color:var(--text)"><div><b>${esc(u.title)}</b><br><span class="muted small">${TYPES[u.type]} · ${esc(u.subject_name)} · ${fmtDate(u.created_at)}</span></div>${statusBadge(u.status)}</a>`).join('')}</div>`
      : empty('No uploads yet', 'Share your notes or previous papers to help juniors.')}
    <h2 style="margin-top:28px">Recently viewed</h2>
    ${(store.get('nn_history') || []).length ? `<div class="list">${store.get('nn_history').map((h) => `<a class="card list-row" href="#/resource/${h.id}" style="color:var(--text)"><b>${esc(h.title)}</b><span class="muted small">${TYPES[h.type]} · viewed ${fmtDateTime(h.at)}</span></a>`).join('')}</div>` : '<p class="muted">Resources you open will appear here.</p>'}
    <h2 style="margin-top:28px">Bookmarks</h2>
    ${bms.length ? `<div class="list">${bms.map((b) => `<a class="card list-row" href="#/resource/${b.id}" style="color:var(--text)"><b>${esc(b.title)}</b><span class="muted small">${TYPES[b.type]} · ${esc(b.subject_name)}</span></a>`).join('')}</div>`
      : '<p class="muted">Nothing bookmarked yet.</p>'}`;
}

async function renderModerate() {
  if (!me || me.role !== 'moderator') { app.innerHTML = empty('Moderators only', 'Sign in with the moderator demo account to review uploads.', '<a class="btn" href="#/signin">Sign in</a>'); return; }
  const [pend, reps, st] = await Promise.all([rpc('nn_pending', { p_moderator: me.id }), rpc('nn_list_reports', { p_moderator: me.id }), rpc('nn_mod_stats', { p_user: me.id })]);
  app.innerHTML = `
    <div class="head"><div><h1>Moderator panel</h1><p class="muted">Approve uploads, handle every report, and talk with the other moderators.</p></div></div>
    <div class="stat-row">
      <div class="card stat"><span class="stat-ico">⏳</span><b data-count="${st.pending}">0</b><span>Pending uploads</span></div>
      <div class="card stat"><span class="stat-ico">🚩</span><b data-count="${st.open_reports}">0</b><span>Open reports</span></div>
      <div class="card stat"><span class="stat-ico">✅</span><b data-count="${st.approved}">0</b><span>Verified resources</span></div>
      <div class="card stat"><span class="stat-ico">🎓</span><b data-count="${st.users}">0</b><span>Students</span></div>
      <div class="card stat"><span class="stat-ico">⭐</span><b data-count="${st.reviews}">0</b><span>Reviews</span></div>
    </div>
    <section class="card chat" style="margin-bottom:22px;height:min(48vh,420px)"><div class="list-row"><h2>🛡️ Moderator chat</h2><span class="muted small">Only moderators can see this</span></div>
      <div class="chat-log" id="modLog"><p class="muted">Loading…</p></div>
      <form class="chat-form" id="modForm"><input name="body" maxlength="1000" placeholder="Message the moderator team…" aria-label="Moderator message"><button class="btn">Send</button></form><p class="err" id="modErr"></p></section>
    <h2>Pending uploads (${pend.length})</h2>
    ${pend.length ? `<div class="list">${pend.map((p) => `<div class="card list-row"><div><a href="#/resource/${p.id}"><b>${esc(p.title)}</b></a><br><span class="muted small">${TYPES[p.type]} · ${esc(p.subject_name)} · by ${esc(p.uploader_name)} · ${esc(p.file_name || '')}</span></div>
      <div class="actions"><button class="btn btn-sm" data-ok="${p.id}">Approve</button><button class="btn btn-danger btn-sm" data-no="${p.id}">Reject</button></div></div>`).join('')}</div>`
      : '<p class="muted">Nothing waiting for review.</p>'}
    <h2 style="margin-top:28px">Reports</h2>
    ${reps.length ? `<div class="list">${reps.map((p) => `<div class="card list-row"><div><a href="#/resource/${p.resource_id}"><b>${esc(p.title)}</b></a><br><span class="small">${esc(p.reason)}</span><br><span class="muted small">by ${esc(p.reporter)} · ${fmtDate(p.created_at)}</span></div>
      ${p.status === 'open' ? `<button class="btn btn-quiet btn-sm" data-res="${p.id}">Mark resolved</button>` : '<span class="badge b-verified">Resolved</span>'}</div>`).join('')}</div>` : '<p class="muted">No reports.</p>'}`;
  countUp(app);
  const loadMod = async () => {
    try {
      const msgs = await rpc('nn_mod_feed', { p_user: me.id }); const log = $('#modLog'); if (!log) return;
      log.innerHTML = msgs.length ? msgs.map((m) => `<div class="msg ${m.mine ? 'mine' : ''}"><div class="who"><b>${esc(m.user_name)}</b><span>${fmtDateTime(m.created_at)}</span></div><div class="body">${esc(m.body)}</div></div>`).join('') : '<p class="muted">No messages yet.</p>';
      log.scrollTop = log.scrollHeight;
    } catch (e) { $('#modLog').innerHTML = errorBox(e); }
  };
  loadMod(); pollTimer = setInterval(loadMod, 5000);
  $('#modForm').onsubmit = async (e) => {
    e.preventDefault(); const inp = e.target.body;
    try { await rpc('nn_mod_post', { p_user: me.id, p_body: inp.value }); inp.value = ''; $('#modErr').textContent = ''; loadMod(); } catch (err) { $('#modErr').textContent = err.message; }
  };
  const act = async (fn, args, msg) => { try { await rpc(fn, args); toast(msg); renderModerate(); } catch (e) { toast(e.message, true); } };
  app.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = () => act('nn_review_resource', { p_moderator: me.id, p_id: b.dataset.ok, p_decision: 'approved' }, 'Approved — now visible to juniors')));
  app.querySelectorAll('[data-no]').forEach((b) => (b.onclick = () => act('nn_review_resource', { p_moderator: me.id, p_id: b.dataset.no, p_decision: 'rejected' }, 'Rejected')));
  app.querySelectorAll('[data-res]').forEach((b) => (b.onclick = () => act('nn_resolve_report', { p_moderator: me.id, p_report: b.dataset.res }, 'Report resolved')));
}

/* ---------- Challenge 2: timetable, assignments, reminders ---------- */
const isoDay = (d) => (d.getDay() === 0 ? 7 : d.getDay());
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const minutesNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function dueBadge(t) {
  if (t.done) return '<span class="badge b-verified">✓ Done</span>';
  const ms = new Date(t.due_at) - Date.now();
  if (ms < 0) return `<span class="badge b-rejected">Overdue · ${fmtDateTime(t.due_at)}</span>`;
  if (ms < 24 * 3600e3) return `<span class="badge b-pending">Due in ${Math.max(1, Math.round(ms / 3600e3))} h</span>`;
  return `<span class="badge b-type">Due ${fmtDateTime(t.due_at)}</span>`;
}
function notifyButton() {
  if (!('Notification' in window)) return '<p class="muted small" style="margin-top:12px">Reminders show inside the app.</p>';
  return Notification.permission === 'granted' ? '<p class="small" style="margin-top:12px;color:var(--green-ink)">🔔 Browser reminders are on.</p>'
    : '<button class="btn btn-quiet btn-sm" id="notifyBtn" style="margin-top:12px">🔔 Turn on browser reminders</button>';
}
function bindNotify() {
  const b = $('#notifyBtn');
  if (b) b.onclick = async () => { await Notification.requestPermission(); router(); };
}

function weekGrid(slots, today) {
  const days = [1, 2, 3, 4, 5, 6].concat(slots.some((s) => s.day === 7) ? [7] : []);
  const mins = slots.flatMap((s) => [toMin(s.start_time), toMin(s.end_time)]);
  const lo = Math.min(8 * 60, ...mins.map((m) => Math.floor(m / 60) * 60)), hi = Math.max(17 * 60, ...mins.map((m) => Math.ceil(m / 60) * 60));
  const span = hi - lo; const now = minutesNow();
  const hours = []; for (let m = lo; m <= hi; m += 60) hours.push(m);
  const pct = (m) => ((m - lo) / span) * 100;
  return `<div class="wk" style="--cols:${days.length}">
    <div class="wk-axis">${hours.map((m) => `<span style="top:${pct(m)}%">${m / 60 > 12 ? m / 60 - 12 : m / 60}${m / 60 >= 12 ? 'pm' : 'am'}</span>`).join('')}</div>
    ${days.map((d) => `<div class="wk-col ${d === today ? 'is-today' : ''}"><div class="wk-day">${DAYS[d].slice(0, 3)}${d === today ? '<i>Today</i>' : ''}</div>
      <div class="wk-body">${hours.map((m) => `<span class="wk-line" style="top:${pct(m)}%"></span>`).join('')}
      ${d === today && now > lo && now < hi ? `<span class="wk-now" style="top:${pct(now)}%"></span>` : ''}
      ${slots.filter((s) => s.day === d).map((s, i) => {
        const a = toMin(s.start_time), b = toMin(s.end_time); const live = d === today && now >= a && now < b;
        return `<div class="wk-slot ${s.kind === 'lab' ? 'lab' : ''} ${live ? 'live' : ''} ${b - a >= 90 ? 'tall' : ''}" style="top:${pct(a)}%;height:${pct(b) - pct(a)}%;animation-delay:${i * 40}ms" tabindex="0" title="${esc(s.title)} · ${s.start_time}–${s.end_time}${s.venue ? ' · ' + esc(s.venue) : ''}">
          <b>${esc(s.title.replace(/\s*\([A-Z0-9]+\)$/, ''))}</b><small>${s.start_time}–${s.end_time}${s.venue ? ' · ' + esc(s.venue) : ''}</small>
          <button class="wk-del" data-ds="${s.id}" aria-label="Remove ${esc(s.title)}">✕</button></div>`;
      }).join('')}</div></div>`).join('')}
  </div>`;
}

async function renderTimetable() {
  if (!me) return needSignIn('My timetable');
  const [slots, tasks] = await Promise.all([rpc('nn_list_slots', { p_user: me.id }), rpc('nn_list_assignments', { p_user: me.id })]);
  const today = isoDay(new Date());
  const overdue = tasks.filter((t) => t.overdue).length;
  app.innerHTML = `
    <div class="head"><div><h1>Timetable &amp; reminders</h1><p class="muted">You get a reminder 15 minutes before each class or lab, and 24 hours and 1 hour before each deadline. Each reminder is sent only once.</p></div>${notifyButton()}</div>
    ${overdue ? `<div class="alert alert-err" style="margin-bottom:16px">⚠ You have ${overdue} overdue assignment${overdue > 1 ? 's' : ''}.</div>` : ''}
    <section class="card import" id="imp">
      <label class="drop" id="drop">
        <input type="file" id="ttFile" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden>
        <span class="drop-ico">📄</span>
        <span><b>Import your timetable</b><small>Drop your class timetable PDF or a photo of it here, or click to choose. NoteNinja reads the days, periods and subjects and builds your week. The file stays on your device.</small></span>
        <span class="btn btn-quiet btn-sm">Choose file</span>
      </label>
      <p class="small muted" style="margin:10px 0 0">No timetable handy? <a href="#" id="ttSample">Try our sample timetable</a></p>
      <div id="impOut"></div>
    </section>
    <section class="card" style="margin:18px 0">
      <div class="list-row"><h2>This week</h2><span class="muted small">${slots.length} class${slots.length === 1 ? '' : 'es'} and labs · <span class="lg lg-class"></span>Class <span class="lg lg-lab"></span>Lab</span></div>
      ${slots.length ? weekGrid(slots, today) : '<div class="empty"><b>Your week is empty</b>Import your timetable above, or add classes one by one below.</div>'}
    </section>
    <div class="detail">
      <section class="card">
        <h2>Add class or lab</h2>
        <form id="slotF" class="form" novalidate>
          <div class="form-row"><label class="field">Subject<input name="title" maxlength="80" placeholder="e.g. Data Structures"></label>
          <label class="field">Type<select name="kind"><option value="class">Class</option><option value="lab">Lab</option></select></label></div>
          <div class="form-row"><label class="field">Day<select name="day">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}" ${d === today ? 'selected' : ''}>${DAYS[d]}</option>`).join('')}</select></label>
          <label class="field">Venue<input name="venue" maxlength="60" placeholder="e.g. Room 204"></label></div>
          <div class="form-row"><label class="field">Start<input name="start" type="time" required></label><label class="field">End<input name="end" type="time" required></label></div>
          <p class="err" id="slotErr"></p>
          <div><button class="btn">Add to timetable</button></div>
        </form>
      </section>
      <section class="card">
        <h2>Assignments</h2>
        ${tasks.length ? `<div class="list">${tasks.map((t) => `<div class="list-row task-row">
          <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" data-done="${t.id}" ${t.done ? 'checked' : ''} style="width:auto;margin-top:5px"><span><b style="${t.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(t.title)}</b><br><span class="muted small">${esc(t.subject || '')}</span></span></label>
          <span class="row-badges">${dueBadge(t)}<button class="btn btn-quiet btn-sm" data-da="${t.id}" aria-label="Remove">✕</button></span></div>`).join('')}</div>` : '<p class="muted">No assignments yet.</p>'}
        <h3 style="margin-top:14px">Add assignment</h3>
        <form id="asF" class="form" novalidate>
          <label class="field">Title<input name="title" maxlength="120" placeholder="e.g. DS Assignment 3"></label>
          <label class="field">Subject<input name="subject" maxlength="80"></label>
          <div class="form-row"><label class="field">Due date<input name="date" type="date"></label><label class="field">Due time<input name="time" type="time" value="23:59"></label></div>
          <p class="err" id="asErr"></p>
          <div><button class="btn">Add assignment</button></div>
        </form>
      </section>
    </div>`;
  bindNotify();
  bindImport(slots);
  $('#slotF').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    if (!f.get('start') || !f.get('end')) { $('#slotErr').textContent = 'Enter a valid start and end time'; return; }
    try { await rpc('nn_add_slot', { p_user: me.id, p_kind: f.get('kind'), p_title: f.get('title'), p_venue: f.get('venue'), p_day: Number(f.get('day')), p_start: f.get('start'), p_end: f.get('end') }); toast('Added to timetable'); renderTimetable(); }
    catch (err) { $('#slotErr').textContent = err.message; }
  };
  $('#asF').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    if (!f.get('date') || !f.get('time')) { $('#asErr').textContent = 'Enter a valid due date and time'; return; }
    const due = new Date(`${f.get('date')}T${f.get('time')}`);
    if (isNaN(due)) { $('#asErr').textContent = 'Enter a valid due date and time'; return; }
    try { await rpc('nn_add_assignment', { p_user: me.id, p_title: f.get('title'), p_subject: f.get('subject'), p_due: due.toISOString() }); toast('Assignment added'); renderTimetable(); }
    catch (err) { $('#asErr').textContent = err.message; }
  };
  app.querySelectorAll('[data-ds]').forEach((b) => (b.onclick = async (ev) => { ev.stopPropagation(); try { await rpc('nn_delete_slot', { p_user: me.id, p_id: b.dataset.ds }); toast('Removed from timetable'); renderTimetable(); } catch (e) { toast(e.message, true); } }));
  app.querySelectorAll('[data-da]').forEach((b) => (b.onclick = async () => { try { await rpc('nn_delete_assignment', { p_user: me.id, p_id: b.dataset.da }); renderTimetable(); } catch (e) { toast(e.message, true); } }));
  app.querySelectorAll('[data-done]').forEach((c) => (c.onchange = async () => { try { await rpc('nn_set_assignment_done', { p_user: me.id, p_id: c.dataset.done, p_done: c.checked }); renderTimetable(); } catch (e) { toast(e.message, true); } }));
}

/* ---------- Timetable import from a PDF or photo (reads it in the browser, see ttimport.js) ---------- */
function bindImport(existing) {
  const out = $('#impOut'); const drop = $('#drop'); const input = $('#ttFile');
  let rows = []; let ptimes = [];
  const step = (text, p = 0) => { out.innerHTML = `<div class="imp-progress"><div class="spinner"></div><div><b>${esc(text)}</b><div class="bar"><i style="width:${Math.round(p * 100)}%"></i></div></div></div>`; };
  const overlaps = (a, b) => a.day === b.day && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
  const clashes = (r, i, replace) => {
    const msgs = [];
    if (toMin(r.end) <= toMin(r.start)) msgs.push('End is before start');
    rows.forEach((o, j) => { if (j !== i && o.on && r.on && overlaps(r, o)) msgs.push(`Clashes with ${o.title}`); });
    if (!replace) existing.forEach((o) => { if (r.on && overlaps(r, { day: o.day, start: o.start_time, end: o.end_time })) msgs.push(`Clashes with ${o.title} already in your week`); });
    return msgs;
  };
  const draw = (info) => {
    const replace = $('#impReplace') ? $('#impReplace').checked : existing.length > 0;
    const daysFound = new Set(rows.map((r) => r.day)).size;
    const times = info.needsTimes ? `<div class="alert alert-info imp-times"><b>⏱ Your timetable shows period numbers, not times.</b> We used the usual timings. Change them here and every row updates.
      <div class="ptimes">${Array.from({ length: info.periods }, (_, k) => `<label><span>P${k + 1}</span><input type="time" data-pt="${k}" data-e="0" value="${ptimes[k][0]}"><input type="time" data-pt="${k}" data-e="1" value="${ptimes[k][1]}"></label>`).join('')}</div></div>` : '';
    out.innerHTML = `${times}
      <div class="imp-head">
        <div><h3>✨ Found ${rows.length} classes and labs across ${daysFound} day${daysFound === 1 ? '' : 's'}</h3><p class="muted small">${info.how === 'ocr' ? 'Read from the image with text recognition. ' : ''}Check each row, fix anything that looks wrong, untick what you don't need, then add them.</p></div>
        <div class="actions">${existing.length ? `<label class="chk"><input type="checkbox" id="impReplace" ${replace ? 'checked' : ''}> Replace my current ${existing.length} entries</label>` : ''}<button class="btn btn-glow" id="impSave">Add ${rows.filter((r) => r.on).length} to my timetable</button></div>
      </div>
      <div class="imp-table-wrap"><table class="imp-table"><thead><tr><th></th><th>Day</th><th>Start</th><th>End</th><th>Subject</th><th>Type</th><th>Venue</th></tr></thead><tbody>
      ${rows.map((r, i) => { const c = clashes(r, i, replace); return `<tr class="${r.on ? '' : 'off'} ${c.length ? 'bad' : ''}" style="animation-delay:${Math.min(i, 30) * 18}ms">
        <td><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''} aria-label="Include"></td>
        <td><select data-i="${i}" data-f="day">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}" ${d === r.day ? 'selected' : ''}>${DAYS[d].slice(0, 3)}</option>`).join('')}</select></td>
        <td><input type="time" data-i="${i}" data-f="start" value="${r.start}"></td><td><input type="time" data-i="${i}" data-f="end" value="${r.end}"></td>
        <td><input data-i="${i}" data-f="title" value="${esc(r.title)}" maxlength="80">${c.length ? `<span class="imp-warn">⚠ ${esc(c[0])}</span>` : ''}</td>
        <td><select data-i="${i}" data-f="kind"><option value="class" ${r.kind === 'class' ? 'selected' : ''}>Class</option><option value="lab" ${r.kind === 'lab' ? 'selected' : ''}>Lab</option></select></td>
        <td><input data-i="${i}" data-f="venue" value="${esc(r.venue)}" maxlength="60"></td></tr>`; }).join('')}
      </tbody></table></div>`;
    out.querySelectorAll('[data-i]').forEach((el) => (el.onchange = () => { const r = rows[el.dataset.i]; const f = el.dataset.f; r[f] = f === 'on' ? el.checked : f === 'day' ? Number(el.value) : el.value; draw(info); }));
    if ($('#impReplace')) $('#impReplace').onchange = () => draw(info);
    out.querySelectorAll('[data-pt]').forEach((el) => (el.onchange = () => {
      ptimes[el.dataset.pt][Number(el.dataset.e)] = el.value;
      rows.forEach((r) => { if (r.p != null) { r.start = ptimes[r.p][0]; r.end = ptimes[r.pEnd][1]; } });
      draw(info);
    }));
    $('#impSave').onclick = async () => {
      const pick = rows.filter((r) => r.on);
      const rep = $('#impReplace') ? $('#impReplace').checked : false;
      if (!pick.length) { toast('Tick at least one row to add', true); return; }
      if (pick.some((r, i) => clashes(r, rows.indexOf(r), rep).length)) { toast('Fix or untick the rows marked ⚠ first', true); return; }
      const btn = $('#impSave'); btn.disabled = true;
      try {
        if (rep) { for (const o of existing) await rpc('nn_delete_slot', { p_user: me.id, p_id: o.id }); }
        let ok = 0; const bad = [];
        for (const r of pick) {
          btn.textContent = `Adding ${ok + bad.length + 1} of ${pick.length}…`;
          try { await rpc('nn_add_slot', { p_user: me.id, p_kind: r.kind, p_title: r.title, p_venue: r.venue, p_day: r.day, p_start: r.start, p_end: r.end }); ok++; }
          catch (e) { bad.push(`${DAYS[r.day]} ${r.start} ${r.title}: ${e.message}`); }
        }
        toast(`🎉 Added ${ok} class${ok === 1 ? '' : 'es'} to your timetable`);
        await renderTimetable();
        if (bad.length) $('#impOut').innerHTML = `<div class="alert alert-err" style="margin-top:12px">${bad.length} could not be added:<br>${bad.map(esc).join('<br>')}</div>`;
        $('.wk') && $('.wk').scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e) { toast(e.message, true); btn.disabled = false; }
    };
  };
  const run = async (file) => {
    if (!file) return;
    drop.classList.add('busy');
    try {
      const res = await NNImport.importFile(file, step);
      rows = res.slots.map((s) => ({ ...s, on: true }));
      ptimes = Array.from({ length: res.periods || 0 }, (_, k) => [...(res.defaults[k] || res.defaults[res.defaults.length - 1])]);
      if (!rows.length) {
        out.innerHTML = `${res.smallImage ? `<div class="alert alert-info" style="margin-top:12px">📷 This image is only <b>${res.smallImage} px</b> wide, so the letters are too small to read. Use the original PDF, or a phone photo of the printed timetable (phone photos are 3000+ px).</div>` : ''}<div class="alert alert-err" style="margin-top:12px"><b>We couldn't find the timetable grid in this file.</b> NoteNinja needs to see the <b>day names</b> (Mon, Tuesday…) and the <b>period times</b> (9.00 – 9.50) or period numbers (I, II, III). Try the college PDF, or a straight, bright photo of only the table. You can still add classes by hand below.</div>
          ${res.preview && res.preview.length ? `<details class="imp-read"><summary>See what NoteNinja could read (${res.how === 'ocr' ? 'text recognition' : 'PDF text'})</summary><pre>${esc(res.preview.join('\n'))}</pre></details>` : '<p class="small muted" style="margin-top:8px">No text could be read at all. The file may be blank or very blurry.</p>'}`;
        return;
      }
      draw(res);
      if (res.smallImage) out.insertAdjacentHTML('afterbegin', `<div class="alert alert-info" style="margin-top:12px">📷 This image is small (${res.smallImage} px wide), so some cells may be misread. Check the rows below, or use the PDF for a perfect import.</div>`);
    } catch (e) { out.innerHTML = `<div class="alert alert-err" style="margin-top:12px">${esc(e.message || 'Could not read this file')}</div>`; }
    finally { drop.classList.remove('busy'); }
  };
  input.onchange = () => run(input.files[0]);
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => run(e.dataTransfer.files[0]));
  $('#ttSample').onclick = async (e) => {
    e.preventDefault(); step('Opening the sample timetable…');
    try { const b = await (await fetch('samples/sample-timetable.pdf')).blob(); run(new File([b], 'sample-timetable.pdf', { type: 'application/pdf' })); } catch { out.innerHTML = '<div class="alert alert-err">Could not open the sample.</div>'; }
  };
}

/* Reminder engine: checks every 30 s, fires each reminder once (no duplicates). */
const fired = new Set(store.get('nn_fired') || []);
function remind(key, text) {
  if (fired.has(key)) return;
  fired.add(key); store.set('nn_fired', [...fired].slice(-300));
  toast('🔔 ' + text);
  if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('NoteNinja reminder', { body: text, icon: 'assets/icon-192.png' }); } catch { /* ignore */ } }
}
async function checkReminders() {
  if (!me) return;
  try {
    const [slots, tasks] = await Promise.all([rpc('nn_list_slots', { p_user: me.id }), rpc('nn_list_assignments', { p_user: me.id })]);
    const d = new Date(); const day = isoDay(d); const now = minutesNow(); const dateKey = d.toISOString().slice(0, 10);
    slots.filter((s) => s.day === day).forEach((s) => {
      const diff = toMin(s.start_time) - now;
      if (diff >= 0 && diff <= 15) remind(`slot:${s.id}:${dateKey}`, `${s.kind === 'lab' ? 'Lab' : 'Class'} "${s.title}" starts at ${s.start_time}${s.venue ? ' in ' + s.venue : ''}`);
    });
    tasks.filter((t) => !t.done).forEach((t) => {
      const ms = new Date(t.due_at) - Date.now();
      if (ms > 0 && ms <= 3600e3) remind(`task1h:${t.id}`, `"${t.title}" is due within 1 hour`);
      else if (ms > 0 && ms <= 24 * 3600e3) remind(`task24h:${t.id}`, `"${t.title}" is due within 24 hours`);
    });
  } catch { /* offline: try again next time */ }
}
setInterval(checkReminders, 30000);

/* ---------- Help: search NoteNinja like a search engine ---------- */
async function renderHelp() {
  const q0 = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  app.innerHTML = `
    <section class="srch ${q0 ? 'has-q' : ''}" id="srch">
      <div class="srch-brand"><img src="assets/icon-192.png" alt="" width="44" height="44"><span>NoteNinja <b>Help</b></span></div>
      <form class="srch-box" id="srchF" role="search" autocomplete="off">
        <span class="srch-ico">🔍</span>
        <input id="srchQ" value="${esc(q0)}" placeholder="Search help, notes and papers…" aria-label="Search NoteNinja" maxlength="120">
        <button type="button" class="srch-x" id="srchX" aria-label="Clear" ${q0 ? '' : 'hidden'}>✕</button>
        <div class="srch-ac" id="srchAc" hidden></div>
      </form>
      <div class="srch-quick" id="srchQuick">${['upload notes', 'import timetable', 'reminders', 'previous papers', 'file size limit', 'chat with a senior'].map((t) => `<button class="pill" data-q="${t}">${t}</button>`).join('')}</div>
      <div id="srchOut"></div>
    </section>`;
  const input = $('#srchQ'), ac = $('#srchAc'), out = $('#srchOut');
  const hl = (text, q) => { let h = esc(text); NNFAQ.words(q).filter((w) => w.length > 2).forEach((w) => { h = h.replace(new RegExp(`(${w.replace(/[^a-z0-9]/g, '')}[a-z]*)`, 'gi'), '<b>$1</b>'); }); return h; };
  const plain = (t) => t.replace(/\*\*/g, '');
  let acSel = -1;
  input.oninput = () => {
    const v = input.value.trim(); $('#srchX').hidden = !v; acSel = -1;
    const hits = v.length >= 2 ? NNFAQ.search(v, 6) : [];
    ac.innerHTML = hits.map((h) => `<button type="button" data-q="${esc(h.q)}"><span>🔍</span>${hl(h.q, v)}</button>`).join('');
    ac.hidden = !hits.length;
  };
  input.onkeydown = (e) => {
    const items = [...ac.querySelectorAll('button')];
    if (!ac.hidden && items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); acSel = (acSel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((b, i) => b.classList.toggle('on', i === acSel)); input.value = items[acSel].dataset.q; }
    if (e.key === 'Escape') ac.hidden = true;
  };
  input.onblur = () => setTimeout(() => (ac.hidden = true), 150);
  $('#srchX').onclick = () => { input.value = ''; input.oninput(); input.focus(); };
  const go = (q) => { input.value = q; ac.hidden = true; history.replaceState(null, '', `#/help?q=${encodeURIComponent(q)}`); run(q); };
  ac.onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) go(b.dataset.q); };
  $('#srchQuick').onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) go(b.dataset.q); };
  $('#srchF').onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) go(input.value.trim()); };
  async function run(q) {
    $('#srch').classList.add('has-q');
    const t0 = performance.now();
    const faq = NNFAQ.search(q, 8);
    let res = [];
    try { res = await rpc('nn_search_resources', { p_q: NNFAQ.words(q).join(' ') || q, p_sort: 'top' }); } catch { /* ignore */ }
    const top = faq[0];
    const secs = ((performance.now() - t0) / 1000).toFixed(2);
    out.innerHTML = `
      <p class="srch-stats">About ${faq.length + res.length} results (${secs} seconds)</p>
      ${top ? `<div class="srch-answer card"><div class="srch-answer-h"><span>🥷</span> Quick answer</div><h3>${esc(top.q)}</h3><p>${plain(top.a)}</p>${top.link ? `<a href="${top.link}" class="small">Open ${esc(top.cat)} →</a>` : ''}
        <button class="btn btn-quiet btn-sm srch-ai" data-ask="${esc(q)}">Ask Ninja for more</button></div>` : ''}
      ${faq.length > 1 ? `<div class="srch-paa"><h3>People also ask</h3>${faq.slice(1, 5).map((f) => `<details><summary>${esc(f.q)}</summary><p>${plain(f.a)}</p>${f.link ? `<a href="${f.link}" class="small">Go to ${esc(f.cat)} →</a>` : ''}</details>`).join('')}</div>` : ''}
      <div class="srch-results">
        ${res.slice(0, 6).map((r) => `<article class="srch-r"><div class="srch-crumb"><span class="srch-fav">${r.type === 'previous_paper' ? '📝' : r.type === 'tips' ? '💡' : '📘'}</span><span>NoteNinja<br><small>resources › ${esc(r.subject_code)} › sem ${r.semester}</small></span></div>
          <a class="srch-title" href="#/resource/${r.id}">${hl(r.title, q)}</a><p>${hl(r.description || `${TYPES[r.type]} for ${r.subject_name}`, q)} <span class="muted">· ${r.avg_stars ? '★ ' + r.avg_stars : 'Verified'} · by ${esc(r.uploader_name)}</span></p></article>`).join('')}
        ${faq.slice(5).map((f) => `<article class="srch-r"><div class="srch-crumb"><span class="srch-fav">❓</span><span>NoteNinja Help<br><small>help › ${esc(f.cat.toLowerCase())}</small></span></div><a class="srch-title" href="${f.link || '#/help'}">${hl(f.q, q)}</a><p>${hl(plain(f.a), q)}</p></article>`).join('')}
      </div>
      ${!faq.length && !res.length ? `<div class="empty"><b>No results for “${esc(q)}”</b>Try other words, or ask Ninja directly.<div style="margin-top:12px"><button class="btn btn-sm" data-ask="${esc(q)}">Ask Ninja</button></div></div>` : ''}`;
    out.querySelectorAll('[data-ask]').forEach((b) => (b.onclick = () => { if (window.NNAsk) { NNAsk.open(); NNAsk.ask(b.dataset.ask); } }));
  }
  if (q0) run(q0); else input.focus();
}

/* ---------- Community: subject rooms with threads, likes and images ---------- */
const DEPT_HUE = { Common: 210, CSE: 222, 'CSE (Cyber Security)': 160, 'CSE (AI & ML)': 275, 'AI&DS': 290, IT: 195, ECE: 30, EEE: 48, MECH: 0, CIVIL: 135, BME: 330, Agriculture: 95, CSBS: 250, MBA: 15, MCA: 240 };
const roomEmoji = (n) => (/english|communication/i.test(n) ? '🗣️' : /math|calculus|statistic|discrete|probab|numerical/i.test(n) ? '➗' : /physics|chem|bio|anatomy/i.test(n) ? '🔬' : /electric|circuit|machine|signal|electro|digital/i.test(n) ? '⚡' : /security|crypt|hack/i.test(n) ? '🛡️' : /mechanic|thermo|manufactur|fluid|hydraul|material|survey|construction|water|strength/i.test(n) ? '⚙️' : /agron|soil/i.test(n) ? '🌱' : /intelligence|learning|data/i.test(n) ? '🧠' : '💻');
const ago = (d) => { const s = (Date.now() - new Date(d)) / 1000; return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : s < 604800 ? `${Math.floor(s / 86400)}d` : fmtDate(d); };
const avatar = (name, size = 40) => { const n = String(name || '?'); let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `<span class="ava" style="--h:${h};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px">${esc(n.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>`; };
const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/(^|\s)#(\w+)/g, '$1<span class="hash">#$2</span>');
const TAGS = { discussion: ['💬', 'Discussion'], doubt: ['❓', 'Doubt'], tip: ['💡', 'Tip'], resource: ['📎', 'Resource'] };
let roomsCache = null;
// Works before and after the community v2 database update (falls back to the older functions).
async function getRooms() {
  try { return await rpc('nn_rooms', { p_user: me.id }); }
  catch { return (await rpc('nn_communities', { p_user: me.id })).map((c) => ({ ...c, posts: 0, last_at: null })); }
}
async function getFeed(sid) {
  try { return await rpc('nn_room_feed', { p_user: me.id, p_subject: sid }); }
  catch (e) {
    if (!/function|schema cache|not find/i.test(e.message)) throw e;
    return (await rpc('nn_community_feed', { p_user: me.id, p_subject: sid })).map((m) => ({ ...m, parent_id: null, tag: 'discussion', image_url: null, user_id: null, user_dept: '', user_year: null, likes: 0, liked: false, replies: 0, legacy: true }));
  }
}
async function roomPost(args) {
  try { return await rpc('nn_room_post', args); }
  catch (e) {
    if (!/function|schema cache|not find/i.test(e.message)) throw e;
    if (args.p_parent || args.p_image) throw new Error('Replies and images will work after the database update');
    return rpc('nn_post_community', { p_user: args.p_user, p_subject: args.p_subject, p_body: args.p_body });
  }
}

async function renderCommunities() {
  const rooms = await getRooms(); roomsCache = rooms;
  const depts = ['For you', 'All', ...Object.keys(DEPT_HUE).filter((d) => rooms.some((r) => r.department === d))];
  const state = { dept: store.get('nn_comm_dept') || 'For you', q: '' };
  const joined = rooms.filter((r) => r.joined);
  app.innerHTML = `
    <div class="head"><div><h1>Communities</h1><p class="muted">A room for every subject, in ${depts.length - 2} departments. Ask doubts, share tips and images, reply in threads.</p></div>
      <input class="comm-search" id="cq" placeholder="Search subjects or codes…" aria-label="Search communities"></div>
    ${joined.length ? `<div class="stories" aria-label="Your rooms">${joined.map((r) => `<a class="story" href="#/community/${r.id}" style="--h:${DEPT_HUE[r.department] ?? 220}"><span class="story-ring"><span class="story-in">${roomEmoji(r.name)}</span></span><small>${esc(r.code)}</small></a>`).join('')}</div>` : ''}
    <div class="chips" id="dchips">${depts.map((d) => `<button class="chip ${d === state.dept ? 'on' : ''}" data-d="${esc(d)}">${esc(d)}</button>`).join('')}</div>
    <div id="roomGrid"></div>`;
  const draw = () => {
    const mine = me.department;
    let list = rooms.filter((r) => state.dept === 'All' || (state.dept === 'For you' ? r.joined || r.department === mine || r.department === 'Common' || (mine || '').startsWith(r.department) : r.department === state.dept));
    if (state.q) list = rooms.filter((r) => `${r.name} ${r.code} ${r.department}`.toLowerCase().includes(state.q));
    const sems = [...new Set(list.map((r) => r.semester))].sort((a, b) => a - b);
    $('#roomGrid').innerHTML = list.length ? sems.map((sem) => `<section class="sem"><h2>Semester ${sem}</h2><div class="room-grid">${list.filter((r) => r.semester === sem).map((r) => `
      <article class="room-card card" style="--h:${DEPT_HUE[r.department] ?? 220}">
        <div class="room-banner"><span class="room-emoji">${roomEmoji(r.name)}</span><span class="room-code">${esc(r.code)}</span></div>
        <div class="room-body"><h3>${esc(r.name)}</h3><p class="muted small">${esc(r.department)} · Semester ${r.semester}</p>
          <div class="room-stats"><span>👥 ${r.members}</span><span>🧵 ${r.posts}</span>${r.last_at ? `<span>● active ${ago(r.last_at)}</span>` : '<span class="muted">quiet</span>'}</div>
          ${r.joined || me.role === 'moderator' ? `<a class="btn btn-sm btn-block" href="#/community/${r.id}">Open room</a>` : `<button class="btn btn-sm btn-quiet btn-block" data-join="${r.id}">＋ Join</button>`}</div>
      </article>`).join('')}</div></section>`).join('') : empty('No rooms found', 'Try another department or search word.');
    $('#roomGrid').querySelectorAll('[data-join]').forEach((b) => (b.onclick = async () => {
      b.disabled = true; b.textContent = 'Joining…';
      try { await rpc('nn_join_community', { p_user: me.id, p_subject: Number(b.dataset.join) }); location.hash = `#/community/${b.dataset.join}`; } catch (e) { toast(e.message, true); b.disabled = false; }
    }));
  };
  $('#dchips').onclick = (e) => { const c = e.target.closest('[data-d]'); if (!c) return; state.dept = c.dataset.d; store.set('nn_comm_dept', state.dept); $('#dchips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); draw(); };
  $('#cq').oninput = (e) => { state.q = e.target.value.trim().toLowerCase(); draw(); };
  draw();
}

async function renderCommunityRoom(sid) {
  const rooms = roomsCache || await getRooms(); roomsCache = rooms;
  const room = rooms.find((r) => String(r.id) === sid);
  if (!room) { app.innerHTML = empty('Room not found', 'This community does not exist.', '<a class="btn" href="#/community">All communities</a>'); return; }
  const mod = me.role === 'moderator';
  const canRead = room.joined || mod;
  const hue = DEPT_HUE[room.department] ?? 220;
  const side = rooms.filter((r) => r.joined || r.id === room.id);
  app.innerHTML = `
    <div class="discord" style="--h:${hue}">
      <aside class="dc-side card">
        <a class="dc-back" href="#/community">← All communities</a>
        <h4>Your rooms</h4>
        <nav class="dc-chan">${side.map((r) => `<a href="#/community/${r.id}" class="${r.id === room.id ? 'on' : ''}"><span>#</span>${esc(r.code.toLowerCase())}<small>${esc(r.name)}</small></a>`).join('') || '<p class="muted small">Join rooms to see them here.</p>'}</nav>
      </aside>
      <main class="dc-main">
        <header class="dc-head card"><div class="dc-banner"><span>${roomEmoji(room.name)}</span></div>
          <div class="dc-title"><h1># ${esc(room.name)}</h1><p class="muted small">${esc(room.code)} · ${esc(room.department)} · Semester ${room.semester} · 👥 ${room.members} member${room.members === 1 ? '' : 's'}</p></div>
          ${room.joined ? '<button class="btn btn-quiet btn-sm" id="leave">Leave</button>' : `<button class="btn btn-sm" id="join">＋ Join room</button>`}</header>
        ${canRead ? `
        <form class="composer card" id="comp">
          ${photo(me, 42)}
          <div class="comp-body">
            <b class="small">${esc(me.name)}</b>
            <textarea name="body" rows="2" maxlength="1000" placeholder="Start a thread: ask a doubt, share a tip…" aria-label="Write a post"></textarea>
            <div id="compImg"></div>
            <div class="comp-bar">
              <div class="tag-pick" role="radiogroup" aria-label="Post type">${Object.entries(TAGS).map(([k, [i, l]], n) => `<label><input type="radio" name="tag" value="${k}" ${n === 0 ? 'checked' : ''}><span>${i} ${l}</span></label>`).join('')}</div>
              <label class="comp-icon" title="Add image">📷<input type="file" id="compFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
              <span class="comp-count" id="compCount">0/1000</span>
              <button class="btn btn-sm" id="compBtn">Post</button>
            </div>
            <p class="err" id="compErr"></p>
          </div>
        </form>
        <div class="feed-tabs" id="ftabs">${[['latest', 'Latest'], ['top', 'Top'], ['doubt', '❓ Doubts'], ['tip', '💡 Tips']].map(([k, l], i) => `<button class="${i === 0 ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
        <div id="feed" class="feed"><div class="skel"><i></i><i></i></div></div>`
        : `<div class="locked card"><div class="locked-blur">${[1, 2, 3].map(() => '<div class="post card"><div class="lk-line"></div><div class="lk-line s"></div></div>').join('')}</div>
            <div class="locked-cta"><span>🔒</span><h3>Join to see the threads</h3><p class="muted">Members can read, post, reply and like in this room.</p><button class="btn" id="join2">＋ Join ${esc(room.code)}</button></div></div>`}
      </main>
      <aside class="dc-info">
        <section class="card"><h4>About</h4><p class="small">The place for <b>${esc(room.name)}</b> doubts, tips and exam talk. Be kind, stay on topic, no copied answers.</p>
          <div class="kv small"><dt>Code</dt><dd>${esc(room.code)}</dd><dt>Department</dt><dd>${esc(room.department)}</dd><dt>Threads</dt><dd>${room.posts}</dd></div></section>
        <section class="card"><h4>Top notes for this subject</h4><div id="roomRes" class="small muted">Loading…</div></section>
      </aside>
    </div>`;
  const joinFn = async () => { try { await rpc('nn_join_community', { p_user: me.id, p_subject: room.id }); roomsCache = null; toast(`Joined ${room.code} 🎉`); renderCommunityRoom(sid); } catch (e) { toast(e.message, true); } };
  if ($('#join')) $('#join').onclick = joinFn;
  if ($('#join2')) $('#join2').onclick = joinFn;
  if ($('#leave')) $('#leave').onclick = async () => { try { await rpc('nn_leave_community', { p_user: me.id, p_subject: room.id }); roomsCache = null; toast(`Left ${room.code}`); location.hash = '#/community'; } catch (e) { toast(e.message, true); } };
  rpc('nn_search_resources', { p_subject: room.id, p_sort: 'top' }).then((rs) => {
    const el = $('#roomRes'); if (!el) return;
    el.innerHTML = rs.length ? rs.slice(0, 4).map((r) => `<a class="mini-res" href="#/resource/${r.id}"><span>${r.type === 'previous_paper' ? '📝' : r.type === 'tips' ? '💡' : '📘'}</span><span><b>${esc(r.title)}</b><small>${r.avg_stars ? '★ ' + r.avg_stars : 'Verified'}</small></span></a>`).join('') : 'No verified notes yet. <a href="#/upload">Upload the first one</a>.';
  }).catch(() => { const el = $('#roomRes'); if (el) el.textContent = ''; });
  if (!canRead) return;

  let filter = 'latest'; let posts = []; const openThreads = new Set(); let img = null;
  const postHTML = (p, replies) => `
    <article class="post card ${p.pinned ? 'pinned' : ''}" data-id="${p.id}">
      ${p.pinned ? '<div class="pin-tag">📌 Pinned by a moderator</div>' : ''}
      <div class="post-row">${p.user_id === me.id || p.user_name === me.name ? photo(me) : avatar(p.user_name)}
        <div class="post-main">
          <div class="post-who"><b>${esc(p.user_name)}</b>${roleBadge(p.user_role)}<span class="muted small">${esc(p.user_dept || '')}${p.user_year ? ' · Y' + p.user_year : ''} · ${ago(p.created_at)}</span><span class="tag tag-${p.tag}">${TAGS[p.tag][0]} ${TAGS[p.tag][1]}</span></div>
          ${p.body ? `<div class="post-body">${linkify(p.body)}</div>` : ''}
          ${p.image_url ? `<a href="${esc(p.image_url)}" target="_blank" rel="noopener"><img class="post-img" src="${esc(p.image_url)}" alt="Image shared by ${esc(p.user_name)}" loading="lazy"></a>` : ''}
          <div class="post-acts">
            <button class="act like ${p.liked ? 'on' : ''}" data-like="${p.id}" aria-pressed="${p.liked}"><span class="heart">${p.liked ? '❤️' : '🤍'}</span><span>${p.likes}</span></button>
            <button class="act" data-thread="${p.id}">💬 <span>${p.replies}</span></button>
            <button class="act" data-copy="${p.id}" title="Copy link">🔗</button>
            ${mod ? `<button class="act" data-pin="${p.id}" data-p="${!p.pinned}">📌 ${p.pinned ? 'Unpin' : 'Pin'}</button><button class="act danger" data-del="${p.id}">🗑</button>` : ''}
          </div>
          ${openThreads.has(p.id) ? `<div class="thread">${replies.map((r) => `<div class="reply">${avatar(r.user_name, 30)}<div><div class="post-who"><b>${esc(r.user_name)}</b>${roleBadge(r.user_role)}<span class="muted small">${ago(r.created_at)}</span></div><div class="post-body">${linkify(r.body)}</div>
              <div class="post-acts sm"><button class="act like ${r.liked ? 'on' : ''}" data-like="${r.id}"><span class="heart">${r.liked ? '❤️' : '🤍'}</span><span>${r.likes}</span></button>${mod ? `<button class="act danger" data-del="${r.id}">🗑</button>` : ''}</div></div></div>`).join('')}
            <form class="reply-form" data-reply="${p.id}">${photo(me, 30)}<input name="body" maxlength="1000" placeholder="Reply to ${esc(p.user_name.split(' ')[0])}…" aria-label="Reply"><button class="btn btn-sm">Reply</button></form></div>` : ''}
        </div></div>
    </article>`;
  const drawFeed = () => {
    const feed = $('#feed'); if (!feed) return;
    let tops = posts.filter((p) => !p.parent_id);
    if (filter === 'doubt' || filter === 'tip') tops = tops.filter((p) => p.tag === filter);
    tops.sort((a, b) => (b.pinned - a.pinned) || (filter === 'top' ? (b.likes + b.replies * 2) - (a.likes + a.replies * 2) : 0) || new Date(b.created_at) - new Date(a.created_at));
    const replies = (id) => posts.filter((r) => r.parent_id === id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.reply-form');
    const keep = focus ? { id: focus.dataset.reply, v: focus.body.value } : null;
    feed.innerHTML = tops.length ? tops.map((p) => postHTML(p, replies(p.id))).join('') : `<div class="empty"><b>${filter === 'latest' || filter === 'top' ? 'No threads yet' : 'Nothing here yet'}</b>Be the first to start a thread in ${esc(room.code)}.</div>`;
    if (keep) { const f = feed.querySelector(`[data-reply="${keep.id}"]`); if (f) { f.body.value = keep.v; f.body.focus(); } }
  };
  const load = async () => { try { posts = await getFeed(room.id); drawFeed(); } catch (e) { const f = $('#feed'); if (f) f.innerHTML = errorBox(e); } };
  await load();
  pollTimer = setInterval(() => { if (!document.hidden) load(); }, 7000);
  $('#ftabs').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; $('#ftabs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); drawFeed(); };
  $('#feed').onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.like) {
      const p = posts.find((x) => x.id === t.dataset.like); if (!p) return;
      p.liked = !p.liked; p.likes += p.liked ? 1 : -1; drawFeed();
      if (p.liked) { const b = $(`[data-like="${p.id}"]`); if (b) burst(b, '❤️'); }
      try { await rpc('nn_toggle_like', { p_user: me.id, p_message: p.id }); } catch (err) { toast(err.message, true); load(); }
    } else if (t.dataset.thread) { const id = t.dataset.thread; openThreads.has(id) ? openThreads.delete(id) : openThreads.add(id); drawFeed(); const f = $(`[data-reply="${id}"] input`); if (f) f.focus(); }
    else if (t.dataset.copy) { try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/community/${sid}`); toast('Room link copied'); } catch { toast('Could not copy', true); } }
    else if (t.dataset.pin) { await rpc('nn_pin_message', { p_user: me.id, p_message: t.dataset.pin, p_pinned: t.dataset.p === 'true' }); load(); }
    else if (t.dataset.del) { if (!confirm('Delete this post for everyone?')) return; await rpc('nn_delete_message', { p_user: me.id, p_message: t.dataset.del }); toast('Post deleted'); load(); }
  };
  $('#feed').onsubmit = async (e) => {
    const f = e.target.closest('[data-reply]'); if (!f) return; e.preventDefault();
    const v = f.body.value.trim(); if (!v) return;
    f.querySelector('button').disabled = true;
    try { await roomPost({ p_user: me.id, p_subject: room.id, p_body: v, p_tag: 'discussion', p_image: null, p_parent: f.dataset.reply }); f.body.value = ''; await load(); }
    catch (err) { toast(err.message, true); f.querySelector('button').disabled = false; }
  };
  const comp = $('#comp'); const ta = comp.body;
  ta.oninput = () => { $('#compCount').textContent = `${ta.value.length}/1000`; ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; };
  $('#compFile').onchange = (e) => {
    img = e.target.files[0] || null; $('#compErr').textContent = '';
    if (img && img.size > 5 * 1024 * 1024) { $('#compErr').textContent = 'Image is larger than 5 MB'; img = null; }
    $('#compImg').innerHTML = img ? `<div class="comp-prev"><img src="${URL.createObjectURL(img)}" alt="Selected image"><button type="button" id="compRm" aria-label="Remove image">✕</button></div>` : '';
    if ($('#compRm')) $('#compRm').onclick = () => { img = null; $('#compFile').value = ''; $('#compImg').innerHTML = ''; };
  };
  comp.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('#compBtn'); $('#compErr').textContent = '';
    if (!ta.value.trim() && !img) { $('#compErr').textContent = 'Write something or add an image'; return; }
    btn.disabled = true; btn.textContent = 'Posting…';
    try {
      let url = null;
      if (img) {
        const path = `${me.id}/${Date.now()}-${img.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
        const r = await fetch(`${SB_URL}/storage/v1/object/nn-chat/${path}`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': img.type }, body: img });
        if (!r.ok) throw new Error('Image upload failed. Use PNG, JPG or WebP under 5 MB');
        url = `${SB_URL}/storage/v1/object/public/nn-chat/${path}`;
      }
      await roomPost({ p_user: me.id, p_subject: room.id, p_body: ta.value, p_tag: comp.tag.value, p_image: url, p_parent: null });
      ta.value = ''; ta.oninput(); img = null; $('#compFile').value = ''; $('#compImg').innerHTML = '';
      filter = 'latest'; $('#ftabs').querySelectorAll('button').forEach((x, i) => x.classList.toggle('on', i === 0));
      await load(); toast('Posted 🎉');
    } catch (err) { $('#compErr').textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = 'Post'; }
  };
}

/* ---------- People, connections and personal chats ---------- */
async function renderPeople() {
  if (!me) return needSignIn('People');
  app.innerHTML = `<div class="head"><div><h1>People</h1><p class="muted">Connect with seniors and classmates. You can chat only after they accept.</p></div></div>
    <input id="pq" placeholder="Search by name or department…" aria-label="Search people" style="margin-bottom:16px"><div id="plist"><p class="muted">Loading…</p></div>`;
  const load = async () => {
    const rows = await rpc('nn_people', { p_user: me.id, p_q: $('#pq').value || null });
    $('#plist').innerHTML = rows.length ? `<div class="list">${rows.map((p) => {
      let action;
      if (p.connection_status === 'accepted') action = `<a class="btn btn-sm" href="#/messages/${p.id}">Message</a>`;
      else if (p.connection_status === 'pending' && p.i_requested) action = '<span class="badge b-pending">Request sent</span>';
      else if (p.connection_status === 'pending') action = `<button class="btn btn-sm" data-acc="${p.connection_id}">Accept</button><button class="btn btn-quiet btn-sm" data-rej="${p.connection_id}">Reject</button>`;
      else if (p.connection_status === 'rejected') action = '<span class="muted small">Not connected</span>';
      else action = `<button class="btn btn-sm" data-con="${p.id}">Connect</button>`;
      return `<div class="card list-row"><div><b>${esc(p.name)}</b> ${roleBadge(p.role)}<br><span class="muted small">${esc(p.department)} · Year ${p.year}</span> ${links(p)}</div><div class="actions">${action}</div></div>`;
    }).join('')}</div>` : empty('No people found', 'Try another name.');
    const act = async (fn, args, msg) => { try { await rpc(fn, args); toast(msg); load(); } catch (e) { toast(e.message, true); } };
    $('#plist').querySelectorAll('[data-con]').forEach((b) => (b.onclick = () => act('nn_request_connection', { p_user: me.id, p_to: b.dataset.con }, 'Connection request sent')));
    $('#plist').querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => act('nn_respond_connection', { p_user: me.id, p_connection: b.dataset.acc, p_accept: true }, 'Connected! You can now chat')));
    $('#plist').querySelectorAll('[data-rej]').forEach((b) => (b.onclick = () => act('nn_respond_connection', { p_user: me.id, p_connection: b.dataset.rej, p_accept: false }, 'Request rejected')));
  };
  let t; $('#pq').oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  load();
}
async function renderMessages() {
  if (!me) return needSignIn('Messages');
  const rows = (await rpc('nn_people', { p_user: me.id, p_q: null }));
  const conn = rows.filter((p) => p.connection_status === 'accepted');
  const incoming = rows.filter((p) => p.connection_status === 'pending' && !p.i_requested);
  app.innerHTML = `<div class="head"><div><h1>Messages</h1><p class="muted">Personal chats with your accepted connections.</p></div><a class="btn btn-quiet" href="#/people">Find people</a></div>
    ${incoming.length ? `<div class="alert alert-info" style="margin-bottom:14px">You have ${incoming.length} connection request${incoming.length > 1 ? 's' : ''}. <a href="#/people">Review</a></div>` : ''}
    ${conn.length ? `<div class="list">${conn.map((p) => `<a class="card list-row" href="#/messages/${p.id}" style="color:var(--text)"><div><b>${esc(p.name)}</b> ${roleBadge(p.role)}<br><span class="muted small">${esc(p.department)}</span></div><span class="btn btn-sm">Open chat</span></a>`).join('')}</div>`
      : empty('No connections yet', 'Connect with someone first, then chat here.', '<a class="btn" href="#/people">Find people</a>')}`;
}
async function renderChat(uid) {
  if (!me) return needSignIn('Messages');
  const people = await rpc('nn_people', { p_user: me.id, p_q: null });
  const other = people.find((p) => p.id === uid);
  const ok = other && other.connection_status === 'accepted';
  app.innerHTML = `<p class="small"><a href="#/messages">← Messages</a></p>
    <div class="card chat"><div class="list-row"><h2>${esc(other ? other.name : 'Chat')}</h2>${other ? roleBadge(other.role) : ''}</div>
    <div class="chat-log" id="log">${ok ? '<p class="muted">Loading…</p>' : ''}</div>
    ${ok ? '' : '<div class="alert alert-info">Connect first to send messages. <a href="#/people">Go to People</a></div>'}
    ${ok ? `<div class="emoji-bar" id="emo">${EMOJIS.map((e) => `<button type="button" aria-label="Add ${e}">${e}</button>`).join('')}</div>` : ''}
    <form class="chat-form" id="dm"><label class="btn btn-quiet attach" title="Attach image or PDF (max 5 MB)" aria-label="Attach file">📎<input type="file" id="dmFile" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp" hidden ${ok ? '' : 'disabled'}></label><input name="body" maxlength="1000" placeholder="${ok ? 'Type a message…' : 'Connect first to send messages'}" ${ok ? '' : 'disabled'} aria-label="Message"><button class="btn" ${ok ? '' : 'disabled'}>Send</button></form><p class="small muted" id="dmFileName"></p><p class="err" id="dErr"></p></div>`;
  if (!ok) return;
  const load = async () => {
    try {
      const msgs = await rpc('nn_get_dms', { p_user: me.id, p_with: uid });
      const log = $('#log'); if (!log) return;
      log.innerHTML = msgs.length ? msgs.map((m) => `<div class="msg ${m.mine ? 'mine' : ''}"><div class="who">${fmtDateTime(m.created_at)}</div>${m.body ? `<div class="body">${esc(m.body)}</div>` : ''}
        ${m.file_url ? (/\.(png|jpe?g|gif|webp)$/i.test(m.file_name || '') ? `<a href="${esc(m.file_url)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(m.file_url)}" alt="${esc(m.file_name)}"></a>` : `<a class="file-chip" href="${esc(m.file_url)}" target="_blank" rel="noopener">📄 ${esc(m.file_name)}</a>`) : ''}</div>`).join('') : '<p class="muted">Say hi 👋</p>';
      log.scrollTop = log.scrollHeight;
    } catch (e) { $('#log').innerHTML = errorBox(e); }
  };
  await load(); pollTimer = setInterval(load, 4000);
  let file = null;
  $('#emo').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const inp = $('#dm').body; inp.value += b.textContent; inp.focus(); };
  $('#dmFile').onchange = (e) => {
    file = e.target.files[0] || null; $('#dErr').textContent = '';
    if (file && file.size > 5 * 1024 * 1024) { $('#dErr').textContent = 'File is too large. Maximum 5 MB in chat'; file = null; }
    $('#dmFileName').textContent = file ? `📎 ${file.name}` : '';
  };
  $('#dm').onsubmit = async (e) => {
    e.preventDefault(); const inp = e.target.body;
    try {
      let url = null, name = null;
      if (file) {
        const path = `${me.id}/${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
        const res = await fetch(`${SB_URL}/storage/v1/object/nn-chat/${path}`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': file.type }, body: file });
        if (!res.ok) throw new Error('File upload failed. Use an image or PDF under 5 MB');
        url = `${SB_URL}/storage/v1/object/public/nn-chat/${path}`; name = file.name;
      }
      await rpc('nn_send_dm2', { p_user: me.id, p_to: uid, p_body: inp.value, p_file_url: url, p_file_name: name });
      inp.value = ''; file = null; $('#dmFile').value = ''; $('#dmFileName').textContent = ''; $('#dErr').textContent = ''; load();
    } catch (err) { $('#dErr').textContent = err.message; }
  };
}

window.NN = { me: () => me, rpc, TYPES, DAYS, isoDay };
window.NN_KEY = SB_KEY; // public anon key, used by Ask Ninja to call its edge function
(async () => {
  if (!me) return;
  try { const [p] = await rpc('nn_get_profile', { p_id: me.id }); if (p && (p.role !== me.role || p.name !== me.name)) { me = { ...me, role: p.role, name: p.name }; store.set('nn_user', me); setNav(''); } } catch { /* offline */ }
})();
router();
checkReminders();
