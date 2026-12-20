/* NoteNinja timetable import: reads a timetable PDF or photo and turns it into classes and labs.
   1. Text PDFs: pdf.js gives every word with its position on the page.
   2. Scanned PDFs and photos: Tesseract OCR reads the words and their positions.
   3. The parser finds the row of period times and the day labels, then places each word in its
      (day, period) cell, joins periods that carry the same subject (labs), and looks up subject
      codes in the legend table. Everything runs in the browser; the file is never uploaded. */
(function (root) {
  const DAY_WORDS = [
    [/^mon(day)?$/i, 1], [/^tue(s|sday)?$/i, 2], [/^wed(nesday)?$/i, 3], [/^thu(r|rs|rsday)?$/i, 4],
    [/^fri(day)?$/i, 5], [/^sat(urday)?$/i, 6], [/^sun(day)?$/i, 7],
  ];
  const DAY_ORDER = /^day\s*[-–]?\s*([1-6]|i{1,3}|iv|v|vi)$/i;
  const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
  const RANGE = /(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i;
  const SKIP = /^(break|lunch|lunch\s*break|recess|interval|tea\s*break|short\s*break|free|nil|-+|–|—|\.|x)$/i;
  const CODE = /\b(\d{2}[A-Z]{2,3}\d{3}[A-Z]?|[A-Z]{2,4}\d{3,4}[A-Z]?)\b/;
  const VENUE = /\b((?:room|rm|lh|lab|hall|block|cr|r)\s*[-:.#]?\s*[A-Z]?\d{1,4}[A-Z]?)\b/i;

  function dayOf(text) {
    const t = text.trim().replace(/[.:,]+$/, '');
    for (const [re, d] of DAY_WORDS) if (re.test(t)) return d;
    const m = t.match(DAY_ORDER);
    if (m) return Number(m[1]) || ROMAN[m[1].toLowerCase()];
    return 0;
  }

  const pad = (n) => String(n).padStart(2, '0');
  // Usual Rathinam bell timings, used only when the timetable shows period numbers without times.
  const DEFAULT_PERIODS = [[540, 590], [590, 640], [660, 710], [710, 760], [810, 860], [860, 910], [910, 960], [960, 1010]];
  function to24(h, m, ap) {
    h = Number(h); m = Number(m);
    ap = (ap || '').toLowerCase().replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12;
    else if (ap === 'am' && h === 12) h = 0;
    else if (!ap && h >= 1 && h <= 6) h += 12; // college hours: 1.30 means 13:30
    return h * 60 + m;
  }
  const hhmm = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
  function parseRange(text) {
    const m = text.match(RANGE);
    if (!m) return null;
    const s = to24(m[1], m[2], m[3] || m[6]);
    let e = to24(m[4], m[5], m[6]);
    if (e <= s && e + 720 > s) e += 720;
    if (e <= s || e - s > 300) return null;
    return { start: s, end: e, raw: m[0] };
  }

  /* --- geometry helpers --- */
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

  // Group words into lines (similar y), then join neighbouring words into chunks (small x gap).
  function toRows(items) {
    const clean = items.filter((it) => it.s && it.s.trim()).map((it) => ({ ...it, s: it.s.replace(/\s+/g, ' ').trim() }));
    const h = median(clean.map((i) => i.h)) || 10;
    clean.sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const it of clean) {
      const cy = it.y + it.h / 2;
      const row = rows.find((r) => Math.abs(r.cy - cy) <= h * 0.55);
      if (row) { row.items.push(it); row.cy = (row.cy * (row.items.length - 1) + cy) / row.items.length; } else rows.push({ cy, items: [it] });
    }
    rows.sort((a, b) => a.cy - b.cy);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      const chunks = [];
      for (const it of r.items) {
        const last = chunks[chunks.length - 1];
        if (last && it.x - (last.x + last.w) < h * 0.9) { last.s += (/[-–]$/.test(last.s) || /^[-–]/.test(it.s) ? ' ' : ' ') + it.s; last.w = it.x + it.w - last.x; }
        else chunks.push({ s: it.s, x: it.x, w: it.w, y: it.y, h: it.h });
      }
      r.chunks = chunks;
    }
    return { rows, h };
  }

  // Period columns from a header row. Every time on the row is read in order and paired
  // (start, end), so "9.00 - 9.50", "9.00-9.50" and "9.00 9.50" (dash lost by OCR) all work.
  const TIME = /(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/gi;
  function rangesInRow(row) {
    const times = [];
    for (const c of row.chunks) {
      if (/\d{4}/.test(c.s.replace(/\d{1,2}[:.]\d{2}/g, ''))) continue; // years, codes
      const all = [...c.s.matchAll(TIME)];
      all.forEach((m) => times.push({ h: m[1], m: m[2], ap: m[3], x: c.x + c.w * ((m.index + m[0].length / 2) / Math.max(1, c.s.length)) }));
    }
    if (times.length < 4 || times.length % 2) return rangesByDash(row);
    const out = [];
    for (let i = 0; i < times.length; i += 2) {
      const a = times[i], b = times[i + 1];
      const s = to24(a.h, a.m, a.ap || b.ap); let e = to24(b.h, b.m, b.ap);
      if (e <= s && e + 720 > s) e += 720;
      if (e <= s || e - s > 300) return rangesByDash(row);
      out.push({ start: s, end: e, cx: (a.x + b.x) / 2, x: a.x, w: b.x - a.x });
    }
    // periods follow each other: most ends should meet the next start
    const joined = out.slice(1).filter((p, k) => Math.abs(p.start - out[k].end) <= 15).length;
    return joined >= (out.length - 1) * 0.6 ? out : rangesByDash(row);
  }
  function rangesByDash(row) {
    const out = [];
    for (const c of row.chunks) {
      const all = [...c.s.matchAll(new RegExp(RANGE.source, 'gi'))];
      if (all.length <= 1) { const r = parseRange(c.s); if (r) out.push({ ...r, cx: c.x + c.w / 2, x: c.x, w: c.w }); continue; }
      all.forEach((m, i) => { const r = parseRange(m[0]); if (r) { const w = c.w / all.length; out.push({ ...r, cx: c.x + w * (i + 0.5), x: c.x + w * i, w }); } });
    }
    return out.sort((a, b) => a.cx - b.cx);
  }

  function buildLegend(rows) {
    const map = {};
    for (const r of rows) {
      const cs = r.chunks;
      // grid rows hold many codes side by side; a legend row holds one code and its name
      if (cs.filter((c) => CODE.test(c.s)).length >= 3 || cs.length > 5) continue;
      for (let i = 0; i < cs.length; i++) {
        const m = cs[i].s.match(/^([A-Z0-9]{2,10})(\s*[-–:=]\s*|\s+|$)(.*)$/);
        if (!m) continue;
        const isCode = CODE.test(m[1]) && /\d/.test(m[1]);
        if (!isCode && !(/^[A-Z]{2,6}$/.test(m[1]) && /[-–:=]/.test(m[2]))) continue;
        let name = m[3];
        if (!name && cs[i + 1]) name = cs[i + 1].s;
        name = (name || '').replace(/^[-–:=]\s*/, '').replace(/\s\|(?=\s|$)/g, ' I').trim();
        if (/[a-z]{3}/.test(name) && name.length >= 5 && !parseRange(name) && !dayOf(name) && !CODE.test(name.split(' ')[0])) map[m[1]] = name;
      }
    }
    return map;
  }

  function cleanTitle(text, legend) {
    let t = text.replace(/\s+/g, ' ').trim();
    let venue = '';
    const v = t.match(VENUE);
    if (v && !/lab$/i.test(v[0].trim())) { venue = v[1].toUpperCase().replace(/\s+/g, ' '); t = t.replace(v[0], '').replace(/[()[\],/]+\s*$/, '').trim(); }
    const code = t.match(CODE) || t.match(/^([A-Z]{2,6})$/);
    if (code && legend[code[1]]) {
      const rest = t.replace(code[1], '').replace(/[()[\]\-–:,]/g, ' ').trim();
      t = legend[code[1]] + (/lab/i.test(rest) && !/lab/i.test(legend[code[1]]) ? ' Lab' : '') + ` (${code[1]})`;
    }
    t = t.replace(/^[-–:,.\s]+|[-–:,.\s]+$/g, '');
    return { title: t.slice(0, 80), venue };
  }

  function finish(cells, legend, defaultVenue) {
    // cells: [{day, start, end, text}] in period order. Join neighbours with the same subject.
    const out = [];
    cells.sort((a, b) => a.day - b.day || a.start - b.start);
    for (const c of cells) {
      const text = c.text.replace(/\s+/g, ' ').trim();
      if (!text || SKIP.test(text) || /^\d+$/.test(text)) continue;
      const last = out[out.length - 1];
      if (last && last.day === c.day && last.text === text && c.start - last.end <= 10) { last.end = c.end; last.pEnd = c.p; continue; }
      out.push({ day: c.day, start: c.start, end: c.end, text, p: c.p, pEnd: c.p });
    }
    return out.map((c) => {
      const { title, venue } = cleanTitle(c.text, legend);
      return { p: c.p, pEnd: c.pEnd, day: c.day, start: hhmm(c.start), end: hhmm(c.end), title, kind: /\blab|practical|workshop/i.test(c.text) ? 'lab' : 'class', venue: venue || defaultVenue || '' };
    }).filter((s) => s.title.length >= 2);
  }

  /* Grid with periods across the top and days down the side (the usual college layout). */
  function splitDayLabels(rows, from, firstCx) {
    for (let i = from; i < rows.length; i++) {
      const c = rows[i].chunks[0]; if (!c) continue;
      const m = c.s.match(/^(\S+)\s+(.+)$/);
      if (m && dayOf(m[1]) && c.x + c.w >= firstCx) {
        const k = (m[1].length + 0.5) / c.s.length;
        rows[i].chunks.splice(0, 1, { ...c, s: m[1], w: c.w * k * 0.9 }, { ...c, s: m[2], x: c.x + c.w * k, w: c.w * (1 - k) });
      }
    }
  }
  function parseGrid(rows, h, headerIdx, cols, legend, defaultVenue) {
    splitDayLabels(rows, headerIdx + 1, cols[0].cx);
    const dayRows = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const first = rows[i].chunks[0];
      if (!first) continue;
      const d = dayOf(first.s) || dayOf(first.s.split(' ')[0]);
      if (d && first.x + first.w < cols[0].cx) dayRows.push({ i, day: d, cy: rows[i].cy, right: first.x + first.w, label: first });
    }
    if (!dayRows.length) return null;
    const gaps = dayRows.slice(1).map((r, k) => r.cy - dayRows[k].cy);
    const step = median(gaps) || h * 3;
    const bounds = cols.map((c, k) => ({
      left: k === 0 ? c.cx - (cols[1] ? (cols[1].cx - c.cx) / 2 : c.w) : (cols[k - 1].cx + c.cx) / 2,
      right: k === cols.length - 1 ? c.cx + (k ? (c.cx - cols[k - 1].cx) / 2 : c.w) : (c.cx + cols[k + 1].cx) / 2,
    }));
    const cells = [];
    dayRows.forEach((dr, k) => {
      const top = k === 0 ? dr.cy - step / 2 : (dayRows[k - 1].cy + dr.cy) / 2;
      const bottom = k === dayRows.length - 1 ? dr.cy + step / 2 : (dr.cy + dayRows[k + 1].cy) / 2;
      const byCol = cols.map(() => []);
      for (let i = headerIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (r.cy < top || r.cy >= bottom) continue;
        for (const c of r.chunks) {
          if (c === dr.label) continue;
          const x0 = c.x, x1 = c.x + c.w, cx = (x0 + x1) / 2;
          if (cx < bounds[0].left - h) continue;
          // the columns this text sits over: covered centres, or the nearest one
          let hit = cols.map((col, j) => j).filter((j) => cols[j].cx >= x0 - h * 0.3 && cols[j].cx <= x1 + h * 0.3);
          if (!hit.length) {
            let best = 0; cols.forEach((col, j) => { if (Math.abs(col.cx - cx) < Math.abs(cols[best].cx - cx)) best = j; });
            hit = [best];
            // centred exactly between two periods = a merged two-period cell
            const j = best, other = cx < cols[j].cx ? j - 1 : j + 1;
            if (cols[other] && Math.abs(cx - (cols[j].cx + cols[other].cx) / 2) < (Math.abs(cols[other].cx - cols[j].cx)) * 0.18) hit = [j, other].sort((a, b) => a - b);
          }
          hit.forEach((j) => byCol[j].push({ s: c.s, y: r.cy, x: c.x }));
        }
      }
      const texts = byCol.map((list) => list.sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.s).join(' ').trim());
      // labs written once in the middle of a merged 3-period cell: spread into empty neighbours
      texts.forEach((t, j) => {
        if (!/\blab|practical|workshop/i.test(t)) return;
        if (texts[j - 1] === '' && texts[j + 1] === '' && !SKIP.test(texts[j - 1]) && cols[j - 1] && cols[j + 1]
          && cols[j].start - cols[j - 1].end <= 10 && cols[j + 1].start - cols[j].end <= 10) { texts[j - 1] = t; texts[j + 1] = t; }
      });
      texts.forEach((t, j) => { if (t) cells.push({ day: dr.day, start: cols[j].start, end: cols[j].end, text: t, p: j }); });
    });
    return finish(cells, legend, defaultVenue);
  }

  /* Days across the top, period times down the side. */
  function parseTransposed(rows, h, headerIdx, legend, defaultVenue) {
    const head = rows[headerIdx].chunks.map((c) => ({ day: dayOf(c.s), cx: c.x + c.w / 2 })).filter((c) => c.day);
    const timeRows = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const first = rows[i].chunks[0]; const r = first && parseRange(first.s);
      if (r && first.x + first.w < head[0].cx) timeRows.push({ i, ...r, cy: rows[i].cy, label: first });
    }
    if (!timeRows.length) return null;
    const step = median(timeRows.slice(1).map((r, k) => r.cy - timeRows[k].cy)) || h * 3;
    const cells = [];
    timeRows.forEach((tr, k) => {
      const top = k === 0 ? tr.cy - step / 2 : (timeRows[k - 1].cy + tr.cy) / 2;
      const bottom = k === timeRows.length - 1 ? tr.cy + step / 2 : (tr.cy + timeRows[k + 1].cy) / 2;
      const byDay = head.map(() => []);
      for (let i = headerIdx + 1; i < rows.length; i++) {
        const r = rows[i]; if (r.cy < top || r.cy >= bottom) continue;
        for (const c of r.chunks) {
          if (c === tr.label) continue;
          const cx = c.x + c.w / 2; let best = 0;
          head.forEach((d, j) => { if (Math.abs(d.cx - cx) < Math.abs(head[best].cx - cx)) best = j; });
          byDay[best].push(c.s);
        }
      }
      byDay.forEach((list, j) => { const t = list.join(' ').trim(); if (t) cells.push({ day: head[j].day, start: tr.start, end: tr.end, text: t }); });
    });
    return finish(cells, legend, defaultVenue);
  }

  /* List style: "Monday 9:00-9:50 Data Structures Room 204", or a day heading then lines with times. */
  function parseList(rows, legend, defaultVenue) {
    let day = 0; const cells = [];
    for (const r of rows) {
      const text = r.chunks.map((c) => c.s).join(' ');
      const words = text.split(/\s+/);
      const d = dayOf(words[0] || '') || dayOf(text);
      if (d) day = d;
      const rg = parseRange(text);
      if (rg && day) {
        const rest = text.replace(rg.raw, ' ').replace(words[0] && dayOf(words[0]) ? words[0] : '', ' ').trim();
        if (rest) cells.push({ day, start: rg.start, end: rg.end, text: rest });
      }
    }
    return finish(cells, legend, defaultVenue);
  }

  function parse(items) {
    const { rows, h } = toRows(items);
    if (!rows.length) return { slots: [], mode: 'empty' };
    const legend = buildLegend(rows);
    const vm = rows.map((r) => r.chunks.map((c) => c.s).join(' ')).join(' \n ').match(/\b(?:room|venue|class\s*room|hall)\s*(?:no\.?)?\s*[:\-]\s*([A-Z]{0,4}\s*[-]?\s*\d{1,4}[A-Z]?)/i);
    const defaultVenue = vm ? vm[1].replace(/\s+/g, '').toUpperCase() : '';
    // header row: most period-time ranges (join with the next row when times are split over two lines)
    let best = { i: -1, cols: [] };
    rows.forEach((r, i) => {
      let cols = rangesInRow(r);
      if (cols.length < 2 && rows[i + 1] && rows[i + 1].cy - r.cy < h * 1.6) cols = rangesInRow({ chunks: [...r.chunks, ...rows[i + 1].chunks].sort((a, b) => a.x - b.x) });
      if (cols.length > best.cols.length) best = { i, cols };
    });
    if (best.cols.length >= 2) {
      const slots = parseGrid(rows, h, best.i, best.cols, legend, defaultVenue);
      if (slots && slots.length) return { slots, mode: 'grid', legend, defaultVenue };
    }
    // Header with period numbers only: use the usual college timings, the student can edit them.
    const PERIOD = /^(?:period\s*|p\s*|hour\s*)?(?:[1-9]|10|i|ii|iii|iv|v|vi|vii|viii|ix|x|\|{1,3})$/i;
    const pIdx = rows.findIndex((r) => r.chunks.filter((c) => PERIOD.test(c.s.replace(/[.)]$/, ''))).length >= 4);
    if (pIdx >= 0) {
      const heads = rows[pIdx].chunks.filter((c) => PERIOD.test(c.s.replace(/[.)]$/, '')));
      const cols = heads.map((c, k) => { const t = DEFAULT_PERIODS[k] || DEFAULT_PERIODS[DEFAULT_PERIODS.length - 1]; return { cx: c.x + c.w / 2, x: c.x, w: c.w, start: t[0], end: t[1] }; });
      const slots = parseGrid(rows, h, pIdx, cols, legend, defaultVenue);
      if (slots && slots.length) return { slots, mode: 'periods', needsTimes: true, periods: cols.length, legend, defaultVenue };
    }
    const dayHeader = rows.findIndex((r) => r.chunks.filter((c) => dayOf(c.s)).length >= 3);
    if (dayHeader >= 0) {
      const slots = parseTransposed(rows, h, dayHeader, legend, defaultVenue);
      if (slots && slots.length) return { slots, mode: 'transposed', legend, defaultVenue };
    }
    return { slots: parseList(rows, legend, defaultVenue), mode: 'list', legend, defaultVenue };
  }

  /* --- reading files in the browser --- */
  const base = () => (root.document ? new URL('.', root.document.baseURI).href : './');
  let pdfjsP = null;
  function pdfjs() {
    if (!pdfjsP) pdfjsP = import(base() + 'assets/vendor/pdfjs/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = base() + 'assets/vendor/pdfjs/pdf.worker.min.mjs'; return m; });
    return pdfjsP;
  }
  let tessP = null;
  function tesseract() {
    if (!tessP) tessP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = base() + 'assets/vendor/tesseract/tesseract.min.js'; s.onload = () => res(root.Tesseract); s.onerror = () => rej(new Error('Could not load the text reader')); document.head.appendChild(s); });
    return tessP;
  }
  // OCR reads small text badly: draw photos at least 2400 px wide, raise the contrast,
  // and erase the table's ruled lines (they confuse the text reader).
  let lastWidth = 0;
  async function upscale(image) {
    let c = image;
    if (image instanceof Blob) {
      const bmp = await createImageBitmap(image);
      lastWidth = bmp.width;
      const k = Math.min(4, Math.max(1, 2400 / bmp.width));
      c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    }
    cleanForOcr(c);
    return c;
  }
  function cleanForOcr(c) {
    const g = c.getContext('2d'); const W = c.width, H = c.height;
    const img = g.getImageData(0, 0, W, H); const d = img.data;
    const gray = new Uint8ClampedArray(W * H); const hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; gray[j] = v; hist[v | 0]++; }
    // stretch contrast between the 1st and 99th percentile
    let lo = 0, hi = 255, acc = 0; const n = W * H;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.01) { hi = v; break; } }
    const span = Math.max(1, hi - lo);
    for (let j = 0; j < n; j++) gray[j] = Math.max(0, Math.min(255, ((gray[j] - lo) * 255) / span));
    const dark = (j) => gray[j] < 150;
    const kill = new Uint8Array(n);
    const minH = Math.round(W * 0.04), minV = Math.round(H * 0.04);
    for (let y = 0; y < H; y++) { let s = -1; for (let x = 0; x <= W; x++) { const on = x < W && dark(y * W + x); if (on && s < 0) s = x; if (!on && s >= 0) { if (x - s >= minH) for (let k = s; k < x; k++) kill[y * W + k] = 1; s = -1; } } }
    for (let x = 0; x < W; x++) { let s = -1; for (let y = 0; y <= H; y++) { const on = y < H && dark(y * W + x); if (on && s < 0) s = y; if (!on && s >= 0) { if (y - s >= minV) for (let k = s; k < y; k++) kill[k * W + x] = 1; s = -1; } } }
    for (let j = 0, i = 0; j < n; j++, i += 4) {
      let v = gray[j];
      if (kill[j] || (j % W > 0 && kill[j - 1]) || (j % W < W - 1 && kill[j + 1]) || (j >= W && kill[j - W]) || (j < n - W && kill[j + W])) v = 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  async function ocr(image, onStep) {
    image = await upscale(image);
    const T = await tesseract();
    const worker = await T.createWorker('eng', 1, {
      workerPath: base() + 'assets/vendor/tesseract/worker.min.js',
      corePath: base() + 'assets/vendor/tesseract/core',
      langPath: base() + 'assets/vendor/tesseract/lang',
      gzip: true,
      logger: (m) => { if (m.status === 'recognizing text' && onStep) onStep(`Reading text from the image… ${Math.round(m.progress * 100)}%`, m.progress); },
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '11' }); // sparse text: table cells
      const { data } = await worker.recognize(image, {}, { blocks: true });
      const words = [];
      (data.blocks || []).forEach((b) => b.paragraphs.forEach((p) => p.lines.forEach((l) => l.words.forEach((w) => { if (w.confidence > 30) words.push(w); }))));
      return words.map((w) => ({ s: w.text, x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 }));
    } finally { await worker.terminate(); }
  }
  async function pdfItems(file, onStep) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    if (doc.numPages > 1) {
      let best = null;
      for (let n = 1; n <= Math.min(3, doc.numPages); n++) {
        const r = await pageItems(doc, n, onStep);
        const score = parse(r.items).slots.length;
        if (!best || score > best.score) best = { ...r, score };
        if (score >= 10) break;
      }
      return best;
    }
    return pageItems(doc, 1, onStep);
  }
  async function pageItems(doc, n, onStep) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter((it) => it.str && it.str.trim()).map((it) => {
      const h = Math.abs(it.transform[3]) || it.height || 8;
      return { s: it.str, x: it.transform[4], y: vp.height - it.transform[5] - h, w: it.width, h };
    });
    if (items.map((i) => i.s).join('').length >= 20) return { items, how: 'text' };
    onStep && onStep('This PDF is a scan, reading it like a photo…', 0);
    lastWidth = 0; const scale = 3; const v2 = page.getViewport({ scale });
    const canvas = document.createElement('canvas'); canvas.width = v2.width; canvas.height = v2.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: v2 }).promise;
    return { items: await ocr(canvas, onStep), how: 'ocr' };
  }
  async function readFile(file, onStep) {
    const name = (file.name || '').toLowerCase();
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) { onStep && onStep('Opening the PDF…', 0); return pdfItems(file, onStep); }
    if (/^image\//.test(file.type) || /\.(png|jpe?g|webp)$/.test(name)) { onStep && onStep('Loading the text reader…', 0); return { items: await ocr(file, onStep), how: 'ocr' }; }
    throw new Error('Choose a PDF, PNG or JPG of your timetable');
  }
  async function importFile(file, onStep) {
    if (file.size > 15 * 1024 * 1024) throw new Error('This file is larger than 15 MB. Choose a smaller file.');
    const { items, how } = await readFile(file, onStep);
    onStep && onStep('Finding days, periods and subjects…', 1);
    const res = parse(items);
    if (how === 'ocr' && lastWidth && lastWidth < 1200) res.smallImage = lastWidth;
    const lines = toRows(items).rows.slice(0, 18).map((r) => r.chunks.map((c) => c.s).join('   '));
    return { ...res, how, preview: lines, defaults: DEFAULT_PERIODS.map(([a, b]) => [hhmm(a), hhmm(b)]) };
  }

  const api = { parse, importFile, parseRange, dayOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NNImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
