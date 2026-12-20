/* Ask Ninja: NoteNinja's assistant (first built by our teammate Keshav, rebuilt for v2).
   Answers come from three places, in this order:
   1. the student's own data: next class, today's or tomorrow's timetable, deadlines, matching notes, a study plan;
   2. live AI (Gemini through our Supabase Edge Function "nn-ask"; the key never reaches the browser);
   3. the FAQ, when live AI is not available. */
(function () {
  if (document.getElementById('nj-root')) return;
  const NN = () => window.NN;
  const FN_URL = 'https://rnsokogscsyjyoupajgg.supabase.co/functions/v1/nn-ask';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((#\/[\w/-]*)\)/g, '<a href="$2">$1</a>')
    .replace(/^(?:[-*•]\s+)(.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>)(\n(?=<li>))?/gs, '$1')
    .replace(/((?:<li>.*?<\/li>\s*)+)/gs, '<ul>$1</ul>')
    .replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');

  const root = document.createElement('div');
  root.id = 'nj-root';
  root.innerHTML = `
    <button class="nj-launch" id="njLaunch" aria-label="Open Ask Ninja" aria-expanded="false">
      <span class="nj-orb"><img src="assets/icon-192.png" alt=""></span><span class="nj-launch-text">Ask Ninja</span>
    </button>
    <section class="nj-panel" id="njPanel" role="dialog" aria-label="Ask Ninja assistant" hidden>
      <header class="nj-head">
        <span class="nj-avatar"><img src="assets/icon-192.png" alt=""></span>
        <div class="nj-title"><b>Ask Ninja</b><small id="njMode"><i class="nj-dot"></i>Ready to help</small></div>
        <button class="nj-icon" id="njClear" title="New chat" aria-label="Start a new chat">↺</button>
        <button class="nj-icon" id="njClose" title="Close" aria-label="Close Ask Ninja">✕</button>
      </header>
      <div class="nj-log" id="njLog" aria-live="polite"></div>
      <div class="nj-suggest" id="njSuggest" hidden></div>
      <form class="nj-form" id="njForm">
        <textarea id="njInput" rows="1" maxlength="800" placeholder="Ask a doubt, your next class…" aria-label="Message Ask Ninja"></textarea>
        <button type="button" class="nj-icon nj-mic" id="njMic" title="Speak" aria-label="Speak your question">🎙️</button>
        <button class="nj-send" id="njSend" aria-label="Send">➤</button>
      </form>
    </section>`;
  document.body.appendChild(root);
  const $ = (id) => document.getElementById(id);
  const log = $('njLog'), input = $('njInput'), panel = $('njPanel'), sug = $('njSuggest');
  let history = [];
  let liveAI = null; // null = not tried yet

  // Hidden on the landing and sign-in pages.
  const syncVisibility = () => {
    const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
    const hide = path === '/' || path === '/signin' || !NN() || !NN().me();
    root.hidden = hide; if (hide) close();
  };
  window.addEventListener('hashchange', syncVisibility);
  setTimeout(syncVisibility, 0);

  function open() { panel.hidden = false; root.classList.add('open'); $('njLaunch').setAttribute('aria-expanded', 'true'); if (!log.children.length) welcome(); setTimeout(() => input.focus(), 60); }
  function close() { panel.hidden = true; root.classList.remove('open'); $('njLaunch').setAttribute('aria-expanded', 'false'); }
  $('njLaunch').onclick = () => (panel.hidden ? open() : close());
  $('njClose').onclick = close;
  $('njClear').onclick = () => { history = []; log.innerHTML = ''; welcome(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });

  function bubble(html, who = 'bot', extra = '') {
    const row = document.createElement('div');
    row.className = `nj-row ${who}`;
    row.innerHTML = who === 'bot' ? `<span class="nj-mini"><img src="assets/icon-192.png" alt=""></span><div class="nj-msg">${html}${extra}</div>` : `<div class="nj-msg">${html}</div>`;
    log.appendChild(row); log.scrollTop = log.scrollHeight;
    return row;
  }
  function typing() { return bubble('<span class="nj-typing"><i></i><i></i><i></i></span>'); }
  function chips(list) { return `<div class="nj-chips">${list.map((c) => `<button type="button" class="nj-chip" data-ask="${esc(c)}">${esc(c)}</button>`).join('')}</div>`; }
  log.addEventListener('click', (e) => { const c = e.target.closest('[data-ask]'); if (c) ask(c.dataset.ask); });

  function welcome() {
    const me = NN() && NN().me();
    bubble(`Hi ${esc(me ? me.name.split(' ')[0] : 'there')} 👋 I'm <b>Ask Ninja</b>. Ask me a study doubt, or about your classes, deadlines and notes.`, 'bot',
      chips(["What's my next class?", "What's due this week?", 'Find notes for Python', 'Make a study plan for me', 'How do I import my timetable?', 'Explain recursion simply']));
  }

  /* --- Google-style suggestions while typing --- */
  let sel = -1;
  input.addEventListener('input', () => {
    input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px';
    const q = input.value.trim();
    const hits = q.length >= 2 && window.NNFAQ ? window.NNFAQ.search(q, 4) : [];
    sel = -1;
    if (!hits.length) { sug.hidden = true; return; }
    sug.innerHTML = hits.map((h, i) => `<button type="button" class="nj-sug" data-i="${i}" data-ask="${esc(h.q)}"><span>🔍</span>${esc(h.q)}</button>`).join('');
    sug.hidden = false;
  });
  sug.addEventListener('click', (e) => { const b = e.target.closest('[data-ask]'); if (b) { sug.hidden = true; ask(b.dataset.ask); } });
  input.addEventListener('keydown', (e) => {
    const items = [...sug.querySelectorAll('.nj-sug')];
    if (!sug.hidden && items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((b, i) => b.classList.toggle('on', i === sel)); return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sug.hidden && sel >= 0 && items[sel]) { sug.hidden = true; ask(items[sel].dataset.ask); } else $('njForm').requestSubmit();
    }
  });
  $('njForm').onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (q) ask(q); };

  /* --- voice input --- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) $('njMic').hidden = true;
  else $('njMic').onclick = () => {
    const r = new SR(); r.lang = 'en-IN'; r.interimResults = false;
    $('njMic').classList.add('rec'); r.start();
    r.onresult = (ev) => { input.value = ev.results[0][0].transcript; input.dispatchEvent(new Event('input')); };
    r.onend = () => $('njMic').classList.remove('rec');
  };

  /* --- the student's own data --- */
  const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const nice = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  async function myData() {
    const me = NN().me(); if (!me) return { slots: [], tasks: [] };
    const [slots, tasks] = await Promise.all([NN().rpc('nn_list_slots', { p_user: me.id }), NN().rpc('nn_list_assignments', { p_user: me.id })]);
    return { slots, tasks };
  }
  const slotCard = (s) => `<div class="nj-card"><span class="nj-card-ico">${s.kind === 'lab' ? '🧪' : '📘'}</span><div><b>${esc(s.title)}</b><small>${DAYS[s.day]} · ${nice(s.start_time)}–${nice(s.end_time)}${s.venue ? ' · ' + esc(s.venue) : ''}</small></div></div>`;
  const taskCard = (t) => { const h = Math.round((new Date(t.due_at) - Date.now()) / 3600e3); return `<div class="nj-card"><span class="nj-card-ico">${h < 0 ? '⚠️' : h < 24 ? '⏰' : '📝'}</span><div><b>${esc(t.title)}</b><small>${esc(t.subject || '')} · ${h < 0 ? 'overdue' : h < 24 ? `due in ${Math.max(1, h)} h` : 'due ' + new Date(t.due_at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></div></div>`; };
  const resCard = (r) => `<a class="nj-card nj-res" href="#/resource/${r.id}"><span class="nj-card-ico">${r.type === 'previous_paper' ? '📝' : r.type === 'tips' ? '💡' : '📘'}</span><div><b>${esc(r.title)}</b><small>${esc(r.subject_code)} · Sem ${r.semester} · ${r.avg_stars ? '★ ' + r.avg_stars : 'new'}</small></div></a>`;

  async function localAnswer(q) {
    const t = q.toLowerCase();
    const now = new Date(); const today = now.getDay() === 0 ? 7 : now.getDay(); const mins = now.getHours() * 60 + now.getMinutes();
    if (/\b(next|upcoming)\b.*\b(class|lab|period|lecture)\b|\bwhat.*(class|lab).*(now|next)\b/.test(t)) {
      const { slots } = await myData();
      if (!slots.length) return { html: 'Your timetable is empty. Import it from a PDF or photo on the <a href="#/timetable">Timetable</a> page and I can tell you your next class.' };
      const order = [];
      for (let k = 0; k < 7; k++) { const d = ((today - 1 + k) % 7) + 1; slots.filter((s) => s.day === d && (k > 0 || toMin(s.end_time) > mins)).sort((a, b) => toMin(a.start_time) - toMin(b.start_time)).forEach((s) => order.push({ s, k })); }
      const n = order[0]; if (!n) return { html: 'No more classes this week. 🎉' };
      const live = n.k === 0 && toMin(n.s.start_time) <= mins;
      const inMin = n.k === 0 ? toMin(n.s.start_time) - mins : null;
      return { html: `${live ? 'You are in this class right now:' : n.k === 0 ? `Your next class starts in <b>${inMin >= 60 ? Math.floor(inMin / 60) + ' h ' + (inMin % 60) + ' min' : inMin + ' min'}</b>:` : `Your next class is on <b>${DAYS[n.s.day]}</b>:`}${slotCard(n.s)}` };
    }
    const dayAsk = /\btomorrow\b/.test(t) ? (today % 7) + 1 : /\btoday\b/.test(t) ? today : DAYS.findIndex((d, i) => i && t.includes(d.toLowerCase()));
    if (dayAsk > 0 && /(class|lab|timetable|schedule|period)/.test(t)) {
      const { slots } = await myData();
      const list = slots.filter((s) => s.day === dayAsk).sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
      return { html: list.length ? `<b>${DAYS[dayAsk]}</b> · ${list.length} class${list.length > 1 ? 'es' : ''}${list.map(slotCard).join('')}` : `No classes or labs on ${DAYS[dayAsk]}. 🎉` };
    }
    if (/(due|deadline|assignment|homework|pending work|submit)/.test(t)) {
      const { tasks } = await myData();
      const open = tasks.filter((x) => !x.done).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
      return { html: open.length ? `You have <b>${open.length}</b> pending assignment${open.length > 1 ? 's' : ''}:${open.slice(0, 6).map(taskCard).join('')}` : 'Nothing pending. Add assignments on the <a href="#/timetable">Timetable</a> page and I will remind you 24 h and 1 h before.' };
    }
    if (/(study plan|plan for me|revision plan|schedule my study|how should i study)/.test(t)) {
      const { slots, tasks } = await myData();
      const subj = [...new Set(slots.map((s) => s.title.replace(/\s*\([A-Z0-9]+\)$/, '').replace(/\s*lab$/i, '')))].slice(0, 6);
      const open = tasks.filter((x) => !x.done).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
      if (!subj.length && !open.length) return { html: 'Add your timetable or assignments first, then I can plan around them. Meanwhile: revise one unit a day, 45 minutes focus + 10 minutes break, and solve one previous paper each weekend.' };
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return { html: `Here is a plan built from <b>your</b> week:<ul>${open.slice(0, 2).map((x) => `<li>First, finish <b>${esc(x.title)}</b> (${esc(x.subject || 'assignment')}).</li>`).join('')}${subj.map((s, i) => `<li><b>${days[i % 6]}</b> evening · 45 min on <b>${esc(s)}</b>, then 15 min of flash recall.</li>`).join('')}<li><b>Sunday</b> · one previous paper with a timer.</li></ul>`, extra: chips(['Find notes for ' + (subj[0] || 'my subject')]) };
    }
    const find = t.match(/(?:find|get|show|need|want|search|any)\b.*?\b(?:notes?|papers?|question papers?|pyq|tips|resources?|material)\b(?:\s+(?:for|on|of|about))?\s*(.*)$/) || t.match(/^(?:notes?|papers?)\s+(?:for|on|of)\s+(.+)$/);
    if (find) {
      const topic = (find[1] || '').replace(/[?.!]/g, '').trim();
      const rows = await NN().rpc('nn_search_resources', { p_q: topic || null, p_sort: 'top' });
      return { html: rows.length ? `Top verified resources${topic ? ` for <b>${esc(topic)}</b>` : ''}:${rows.slice(0, 5).map(resCard).join('')}` : `No verified resources for <b>${esc(topic)}</b> yet. Ask a senior in <a href="#/community">Community</a>, or <a href="#/upload">upload</a> yours.` };
    }
    if (/^(hi|hello|hey|hai|good (morning|evening|afternoon))\b/.test(t)) return { html: 'Hey! 👋 What are we studying today?', extra: chips(["What's my next class?", 'Find notes for DBMS', 'Explain Big-O notation']) };
    if (/^(thanks|thank you|thx|ok|okay|cool)\b/.test(t)) return { html: 'Anytime! All the best. 🥷' };
    return null;
  }

  async function contextFor(q) {
    const lines = [];
    try {
      const me = NN().me();
      if (me) lines.push(`Student: ${me.name}, ${me.department || ''}, year ${me.year || ''}, role ${me.role || ''}.`);
      const { slots, tasks } = await myData();
      const d = new Date(); const today = d.getDay() === 0 ? 7 : d.getDay();
      const todays = slots.filter((s) => s.day === today).map((s) => `${s.start_time}-${s.end_time} ${s.title}${s.venue ? ' @' + s.venue : ''}`);
      lines.push(`Today is ${DAYS[today]} ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}. Today's classes: ${todays.join('; ') || 'none'}.`);
      const open = tasks.filter((x) => !x.done).slice(0, 5).map((x) => `${x.title} (${x.subject || ''}) due ${new Date(x.due_at).toLocaleString('en-IN')}`);
      if (open.length) lines.push(`Pending assignments: ${open.join('; ')}.`);
      const kw = window.NNFAQ ? window.NNFAQ.words(q).slice(0, 4).join(' ') : '';
      if (kw) {
        const rows = await NN().rpc('nn_search_resources', { p_q: kw, p_sort: 'top' });
        if (rows.length) lines.push(`Matching verified resources in NoteNinja: ${rows.slice(0, 4).map((r) => `"${r.title}" (${r.subject_code}, sem ${r.semester}, link #/resource/${r.id})`).join('; ')}.`);
      }
    } catch { /* context is optional */ }
    const faq = window.NNFAQ ? window.NNFAQ.search(q, 3) : [];
    if (faq.length) lines.push('Relevant NoteNinja FAQ: ' + faq.map((f) => `Q: ${f.q} A: ${f.a.replace(/\*\*/g, '')}`).join(' | '));
    return { text: lines.join('\n'), faq };
  }

  function setMode(ok) {
    liveAI = ok;
    $('njMode').innerHTML = ok ? '<i class="nj-dot"></i>Live AI · knows your timetable' : '<i class="nj-dot off"></i>Smart mode · your data + FAQ';
  }

  async function ask(q) {
    input.value = ''; input.style.height = 'auto'; sug.hidden = true;
    bubble(esc(q), 'user');
    history.push({ role: 'user', text: q });
    const wait = typing();
    let html = '', extra = '';
    try {
      const local = await localAnswer(q);
      if (local) { html = local.html; extra = local.extra || ''; }
      else {
        const ctx = await contextFor(q);
        let answer = null;
        if (liveAI !== false) {
          try {
            const r = await fetch(FN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: window.NN_KEY || '', Authorization: `Bearer ${window.NN_KEY || ''}` }, body: JSON.stringify({ question: q, history: history.slice(-7, -1), context: ctx.text }) });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.answer) { answer = j.answer; setMode(true); }
            else if (r.status === 429) answer = j.error;
            else setMode(false);
          } catch { setMode(false); }
        }
        if (answer) {
          html = md(answer);
          if (ctx.faq[0]) extra = `<div class="nj-src">Related: ${ctx.faq.slice(0, 2).map((f) => `<button type="button" class="nj-chip sm" data-ask="${esc(f.q)}">${esc(f.q)}</button>`).join('')}</div>`;
        } else if (ctx.faq.length) {
          const f = ctx.faq[0];
          html = `${md(f.a)}${f.link ? `<a class="nj-go" href="${f.link}">Open ${esc(f.cat)} →</a>` : ''}`;
          if (ctx.faq.length > 1) extra = `<div class="nj-src">People also ask${chips(ctx.faq.slice(1).map((x) => x.q))}</div>`;
        } else {
          const rows = window.NNFAQ ? await NN().rpc('nn_search_resources', { p_q: window.NNFAQ.words(q).slice(0, 3).join(' ') || null, p_sort: 'top' }).catch(() => []) : [];
          html = rows.length ? `I found these verified resources that may help:${rows.slice(0, 4).map(resCard).join('')}`
            : "I can't answer that one in smart mode yet. Try asking about your classes, deadlines or notes, or post the doubt in your subject's <a href=\"#/community\">community</a>.";
        }
      }
    } catch (e) { html = `Something went wrong: ${esc(e.message || e)}. Please try again.`; }
    wait.remove();
    const row = bubble(html, 'bot', extra);
    row.querySelector('.nj-msg').classList.add('nj-in');
    history.push({ role: 'bot', text: row.querySelector('.nj-msg').innerText.slice(0, 1200) });
  }

  window.NNAsk = { open, ask };
})();
