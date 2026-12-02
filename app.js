'use strict';
// Logos Memory v0.3. All progress is stored on this device only.
// Safety: no user text is ever rendered as HTML (no innerHTML anywhere); everything is built with DOM nodes.

const VERSION = '0.3.1';
const KEY = 'logos-memory-v1';          // same storage key as v0.1, so existing progress carries over
const GOAL = 300;                        // 5 minutes, in seconds
const TOTAL = 31102;                     // verse counter total (open decision: fixed vs. computed from the text)
const STEPS = [7, 14, 30, 90, 180];      // review intervals in days: 1 week, 2 weeks, 1 month, 3 months, 6 months
const STEP_NAMES = ['1 week', '2 weeks', '1 month', '3 months', '6 months'];
const TR = { web: 'World English Bible', bsb: 'Berean Standard Bible' };
const COL = { or: '#DF704E', ol: '#667360', pl: '#A3A98F', ink: '#1F2A1F' };

const BOOKS = 'Genesis:50,Exodus:40,Leviticus:27,Numbers:36,Deuteronomy:34,Joshua:24,Judges:21,Ruth:4,1 Samuel:31,2 Samuel:24,1 Kings:22,2 Kings:25,1 Chronicles:29,2 Chronicles:36,Ezra:10,Nehemiah:13,Esther:10,Job:42,Psalms:150,Proverbs:31,Ecclesiastes:12,Song of Solomon:8,Isaiah:66,Jeremiah:52,Lamentations:5,Ezekiel:48,Daniel:12,Hosea:14,Joel:3,Amos:9,Obadiah:1,Jonah:4,Micah:7,Nahum:3,Habakkuk:3,Zephaniah:3,Haggai:2,Zechariah:14,Malachi:4,Matthew:28,Mark:16,Luke:24,John:21,Acts:28,Romans:16,1 Corinthians:16,2 Corinthians:13,Galatians:6,Ephesians:6,Philippians:4,Colossians:4,1 Thessalonians:5,2 Thessalonians:3,1 Timothy:6,2 Timothy:4,Titus:3,Philemon:1,Hebrews:13,James:5,1 Peter:5,2 Peter:3,1 John:5,2 John:1,3 John:1,Jude:1,Revelation:22'
  .split(',').map((s, i) => { const [n, c] = s.split(':'); return { n, c: +c, i, nt: i >= 39, pr: i >= 22 && i <= 38 }; });
const BOOK = Object.fromEntries(BOOKS.map(b => [b.n, b]));
const CHAPTERS = BOOKS.reduce((a, b) => a + b.c, 0); // 1,189
const ALIAS = { psalm: 'Psalms', 'song of songs': 'Song of Solomon', canticles: 'Song of Solomon' };

// ---------- small helpers ----------
const $ = s => document.querySelector(s);
function el(t, a, ...kids) {
  const n = document.createElement(t); let val;
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (typeof v === 'function') n.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v; // CSSOM, allowed by the strict CSP
    else if (k === 'value') val = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') n[k] = true;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) n.append(c);
  if (val !== undefined) n.value = val;
  return n;
}
const sv = (t, a = {}) => { const n = document.createElementNS('http://www.w3.org/2000/svg', t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); return n; };
const pad = n => String(n).padStart(2, '0');
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dkey(new Date());
const addDays = (k, n) => { const d = new Date(k + 'T00:00'); d.setDate(d.getDate() + n); return dkey(d); };
const diff = (a, b) => Math.round((new Date(a + 'T00:00') - new Date(b + 'T00:00')) / 864e5);
const isD = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const nice = k => isD(k) ? new Date(k + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const num = n => n.toLocaleString('en-US');
const hm = s => Math.floor(s / 3600) + 'h ' + pad(Math.floor(s % 3600 / 60)) + 'm';
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
const str = (x, m) => typeof x === 'string' ? x.slice(0, m) : '';
const int = (x, lo, hi) => { const v = Number(x); return x !== '' && x !== null && Number.isInteger(v) && v >= lo && v <= hi ? v : null; };

function bookName(s) {
  s = String(s).trim().replace(/\s+/g, ' ').toLowerCase();
  if (ALIAS[s]) return ALIAS[s];
  const b = BOOKS.find(b => b.n.toLowerCase() === s);
  return b ? b.n : null;
}
function parse(r) {
  const m = /^\s*(.+?)\s+(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*$/.exec(String(r));
  if (!m) return null;
  const b = bookName(m[1]), c = +m[2], v1 = +m[3], v2 = +(m[4] || m[3]);
  if (!b || c < 1 || c > BOOK[b].c || v1 < 1 || v2 < v1) return null;
  return { b, c, v1, v2 };
}
const fmt = p => p.b + ' ' + p.c + ':' + p.v1 + (p.v2 > p.v1 ? '-' + p.v2 : '');

// ---------- state ----------
const def = () => ({
  v: 3, tr: 'web', list: 'christian-identity', cur: null,
  done: {}, rv: {}, rvc: { k: 0, h: 0 }, secs: {}, rd: {}, chRead: {}, fav: {}, mine: [], picks: {},
  books: [], pray: { log: {}, req: [] }, quiz: { a: 0, r: 0, w: 0 }, qmode: 'easy', qlog: {},
  ui: { lib: 'owned', sort: 'az', view: 'detail', f: 'all', cov: 'dark' }
});
const ent = (x, max = 40000) => x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x).filter(([k]) => k !== '__proto__').slice(0, max) : [];
const pick = (x, opts, d) => opts.includes(x) ? x : d;

function cleanBook(b) {
  if (!b || typeof b !== 'object') return null;
  const title = str(b.title, 200).trim(); if (!title) return null;
  return {
    id: /^[0-9a-f]{12}$/.test(b.id) ? b.id : uid(), title, author: str(b.author, 120).trim(),
    own: pick(b.own, ['owned', 'wish'], 'owned'), st: pick(b.st, ['not', 'reading', 'read'], 'not'),
    start: isD(b.start) ? b.start : '', end: isD(b.end) ? b.end : '', rating: int(b.rating, 0, 10),
    cat: pick(b.cat, ['christian', 'other'], 'other'), pages: int(b.pages, 0, 50000), chapters: int(b.chapters, 0, 2000),
    subject: str(b.subject, 60).trim(), notes: str(b.notes, 2000), added: isD(b.added) ? b.added : today(), pg: int(b.pg, 0, 50000)
  };
}
function clean(r) {
  const o = def(); if (!r || typeof r !== 'object' || Array.isArray(r)) return o;
  if (Object.hasOwn(TR, r.tr)) o.tr = r.tr;
  if (typeof r.list === 'string') o.list = r.list.slice(0, 60);
  for (const [k, v] of ent(r.done)) { const p = parse(k); if (p) o.done[fmt(p)] = isD(v) ? v : today(); } // v0.1 stored 1
  for (const [k, v] of ent(r.rv)) { const p = parse(k); if (p && o.done[fmt(p)] && v && isD(v.due)) o.rv[fmt(p)] = { st: int(v.st, 0, 4) ?? 0, due: v.due, last: isD(v.last) ? v.last : '' }; }
  for (const k in o.done) if (!o.rv[k]) o.rv[k] = { st: 0, due: addDays(o.done[k], STEPS[0]), last: '' };
  if (r.rvc) o.rvc = { k: int(r.rvc.k, 0, 1e7) ?? 0, h: int(r.rvc.h, 0, 1e7) ?? 0 };
  for (const f of ['secs', 'rd']) for (const [k, v] of ent(r[f])) if (isD(k) && Number.isFinite(v) && v >= 0) o[f][k] = Math.min(Math.floor(v), 86400);
  for (const [k] of ent(r.chRead)) { const m = /^(.+) (\d+)$/.exec(k); if (m && BOOK[m[1]] && +m[2] >= 1 && +m[2] <= BOOK[m[1]].c) o.chRead[k] = 1; }
  for (const [k, v] of ent(r.fav)) { const p = parse(k); if (p) o.fav[fmt(p)] = isD(v) ? v : today(); }
  if (Array.isArray(r.mine)) for (const x of r.mine.slice(0, 2000)) { const p = parse(x); if (p && !o.mine.includes(fmt(p))) o.mine.push(fmt(p)); }
  for (const [k, v] of ent(r.picks, 50)) if (int(v, 0, 1e7) !== null) o.picks[k.slice(0, 60)] = v;
  if (Array.isArray(r.books)) for (const b of r.books.slice(0, 5000)) { const c = cleanBook(b); if (c) o.books.push(c); }
  if (r.pray && typeof r.pray === 'object') {
    for (const [k, v] of ent(r.pray.log)) if (isD(k) && int(v, 0, 1440) !== null) o.pray.log[k] = v;
    if (Array.isArray(r.pray.req)) for (const q of r.pray.req.slice(0, 3000)) {
      const text = q && str(q.text, 300).trim(); if (!text) continue;
      o.pray.req.push({ id: /^[0-9a-f]{12}$/.test(q.id) ? q.id : uid(), text, who: str(q.who, 120), start: isD(q.start) ? q.start : today(), ans: isD(q.ans) ? q.ans : '', notes: str(q.notes, 3000) });
    }
  }
  o.qmode = pick(r.qmode, ['easy', 'hard'], 'easy');
  for (const [k, v] of ent(r.qlog, 2000)) { const m = /^(.+) (\d+)$/.exec(k); if (m && BOOK[m[1]] && v && isD(v.d)) o.qlog[k] = { d: v.d, r: int(v.r, 0, 10) ?? 0, n: int(v.n, 1, 10) ?? 10 }; }
  if (r.quiz) o.quiz = { a: int(r.quiz.a, 0, 1e7) ?? 0, r: int(r.quiz.r, 0, 1e7) ?? 0, w: int(r.quiz.w, 0, 1e7) ?? 0 };
  if (r.ui) o.ui = { lib: pick(r.ui.lib, ['owned', 'wish'], 'owned'), sort: pick(r.ui.sort, ['az', 'author', 'subject', 'date'], 'az'), view: pick(r.ui.view, ['covers', 'titles', 'detail'], 'detail'), f: pick(r.ui.f, ['all', 'reading', 'read'], 'all'), cov: pick(r.ui.cov, ['light', 'dark'], 'dark') };
  const c = r.cur, p = c && parse(c.ref);
  if (p && isD(c.start)) o.cur = { ref: fmt(p), start: c.start, len: Math.min(9, Math.max(3, +c.len || 3)), rev: isD(c.rev) ? c.rev : '', list: str(c.list, 60) };
  return o;
}

let S = def(), LISTS = [], TX = {}, view = 'mem', arg = null, menu = false;
let revShown = false, calOff = 0, libQ = '', reqTab = 'open', importText = '', prayDate = null, prayPick = 15, addOpen = false;
try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } };
const jget = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
async function loadTx() { if (TX[S.tr] === undefined) { try { TX[S.tr] = await jget('data/' + S.tr + '.json'); } catch { TX[S.tr] = null; } } }
const verse = (b, c, v) => TX[S.tr]?.[b]?.[c]?.[v];
const chapterText = (b, c) => TX[S.tr]?.[b]?.[c];
const refText = p => { const t = []; for (let i = p.v1; i <= p.v2; i++) t.push(verse(p.b, p.c, i) || ''); return t.join(' ').trim(); };
const refValid = p => { if (!TX[S.tr]) return null; for (let i = p.v1; i <= p.v2; i++) if (!verse(p.b, p.c, i)) return false; return true; };

// ---------- progress ----------
function mem() {
  const set = new Set(), ch = {};
  for (const r in S.done) { const p = parse(r); if (!p) continue; for (let i = p.v1; i <= p.v2; i++) set.add(p.b + ' ' + p.c + ':' + i); (ch[p.b] ??= new Set()).add(p.c); }
  return { set, v: set.size, ch };
}
const chState = (m, b, c) => m.ch[b]?.has(c) ? 2 : S.chRead[b + ' ' + c] ? 1 : 0; // 2 memorized, 1 read, 0 unread
const stateCol = s => [COL.pl, COL.ol, COL.or][s];
function streak() {
  let n = 0; const d = new Date();
  if ((S.secs[today()] || 0) < GOAL) d.setDate(d.getDate() - 1);
  while ((S.secs[dkey(d)] || 0) >= GOAL) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const dueReviews = () => Object.entries(S.rv).filter(([, v]) => v.due <= today()).sort((a, b) => a[1].due < b[1].due ? -1 : 1);

// ---------- lists ----------
const GEN = [
  { id: 'entire-bible', name: 'Entire Bible', kind: 'all', mix: true },
  { id: 'old-testament', name: 'Old Testament', kind: 'ot' },
  { id: 'new-testament', name: 'New Testament', kind: 'nt' },
  { id: 'no-prophets', name: 'Entire Bible excluding Prophets', kind: 'np', mix: true }
];
const POOLS = {};
function pool(kind) {
  const key = S.tr + ':' + kind, t = TX[S.tr]; if (POOLS[key]) return POOLS[key]; if (!t) return null;
  const out = { ot: [], nt: [] };
  for (const b of BOOKS) {
    if ((kind === 'ot' && b.nt) || (kind === 'nt' && !b.nt) || (kind === 'np' && b.pr)) continue;
    const bd = t[b.n]; if (!bd) continue;
    for (const c of Object.keys(bd).sort((x, y) => x - y)) for (const v of Object.keys(bd[c]).sort((x, y) => x - y))
      if (bd[c][v]) (b.nt ? out.nt : out.ot).push(b.n + ' ' + c + ':' + v);
  }
  return (POOLS[key] = out);
}
const allLists = () => [...LISTS, ...GEN, { id: 'mine', name: 'My Own List', items: S.mine }];
const getList = id => allLists().find(l => l.id === id);
function progress(L, m) {
  if (!L.kind) return { d: L.items.filter(r => S.done[r]).length, t: L.items.length };
  const P = pool(L.kind); if (!P) return { d: 0, t: 0 };
  let d = 0; for (const r of m.set) { const b = BOOK[r.replace(/ \d+:\d+$/, '')]; if (b && !((L.kind === 'ot' && b.nt) || (L.kind === 'nt' && !b.nt) || (L.kind === 'np' && b.pr))) d++; }
  return { d, t: P.ot.length + P.nt.length };
}
function nextFor(L, m) {
  if (!L) return null;
  if (!L.kind) return L.items.find(r => !S.done[r]) || null;
  const P = pool(L.kind); if (!P) return null;
  const want = L.mix ? ([2, 5, 8].includes((S.picks[L.id] || 0) % 10) ? 'ot' : 'nt') : (P.ot.length ? 'ot' : 'nt'); // 7 NT : 3 OT per 10
  for (const side of [want, want === 'ot' ? 'nt' : 'ot']) {
    const arr = P[side]; if (!arr.length) continue;
    for (let i = 0; i < 300; i++) { const r = arr[Math.floor(Math.random() * arr.length)]; if (!m.set.has(r)) return r; }
    const left = arr.filter(r => !m.set.has(r)); if (left.length) return left[Math.floor(Math.random() * left.length)];
  }
  return null;
}

// ---------- icons (minimal line icons) ----------
function icon(name, size = 22) {
  const s = sv('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'aria-hidden': 'true' });
  const P = {
    mem: ['M6 3h9l3 3v15H6z', 'M9 10h6', 'M9 13h6', 'M9 16h4'],
    lib: ['M6 4h12v16H6z', 'M6 16h12'],
    pray: ['M12 4c2 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z'],
    cal: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
    stats: ['M6 20v-8', 'M12 20V5', 'M18 20v-5'],
    heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
    back: ['M15 5l-7 7 7 7'], plus: ['M12 5v14', 'M5 12h14']
  }[name] || [];
  for (const d of P) s.append(sv('path', { d, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  if (name === 'dots') for (const x of [6, 12, 18]) for (const y of [6, 12, 18]) s.append(sv('circle', { cx: x, cy: y, r: 1.4, fill: 'currentColor', stroke: 'none' }));
  return s;
}
function glyph(cls = '') { // book cover placeholder: two lines at top, four vertical lines
  const s = sv('svg', { viewBox: '0 0 40 56', class: 'glyph ' + cls, 'aria-hidden': 'true' });
  for (const [x1, y1, x2, y2] of [[6, 8, 30, 8], [6, 13, 20, 13], [12, 30, 12, 48], [18, 30, 18, 48], [24, 30, 24, 48], [30, 30, 30, 48]]) s.append(sv('line', { x1, y1, x2, y2 }));
  return s;
}
function heartBtn(ref) {
  const on = !!S.fav[ref], h = icon('heart', 20);
  if (on) h.setAttribute('fill', 'currentColor');
  return el('button', { class: 'heart' + (on ? ' on' : ''), 'aria-label': on ? 'Remove from favorites' : 'Add to favorites', 'aria-pressed': on ? 'true' : 'false', onclick: () => { if (S.fav[ref]) delete S.fav[ref]; else S.fav[ref] = today(); save(); render(); } }, h);
}

// ---------- charts ----------
function bookCircle(m) {
  // 66 equal wedges in Bible order, clockwise from the top. Each wedge is split outward into its chapters.
  const s = sv('svg', { viewBox: '0 0 340 340', class: 'chart', role: 'img', 'aria-label': 'Progress circle: 66 books clockwise from Genesis. Tap to open books.' });
  const R1 = 50, R2 = 166, span = 2 * Math.PI / 66, gapA = span * 0.14;
  const pt = (a, r) => (170 + r * Math.cos(a - Math.PI / 2)).toFixed(2) + ' ' + (170 + r * Math.sin(a - Math.PI / 2)).toFixed(2);
  const wedge = (a0, a1, r1, r2, col) => s.append(sv('path', { d: 'M' + pt(a0, r1) + 'L' + pt(a0, r2) + 'A' + r2 + ' ' + r2 + ' 0 0 1 ' + pt(a1, r2) + 'L' + pt(a1, r1) + 'A' + r1 + ' ' + r1 + ' 0 0 0 ' + pt(a0, r1) + 'Z', fill: col }));
  BOOKS.forEach(b => {
    const a0 = b.i * span + gapA / 2, a1 = (b.i + 1) * span - gapA / 2, seg = (R2 - R1) / b.c, gap = seg >= 3 ? 1 : 0;
    if (gap) for (let c = 1; c <= b.c; c++) wedge(a0, a1, R1 + (c - 1) * seg, R1 + c * seg - gap, stateCol(chState(m, b.n, c)));
    else { let st = chState(m, b.n, 1), from = 1; for (let c = 2; c <= b.c + 1; c++) { const k = c <= b.c ? chState(m, b.n, c) : -1; if (k !== st) { wedge(a0, a1, R1 + (from - 1) * seg, R1 + (c - 1) * seg, stateCol(st)); st = k; from = c; } } }
  });
  s.append(sv('circle', { cx: 170, cy: 170, r: R2 + 3, fill: 'none', stroke: COL.pl, 'stroke-dasharray': '1 3' }));
  return el('button', { class: 'chartbtn', 'aria-label': 'Open the 66 books', onclick: () => go('books') }, s);
}
function chapterRing(m) {
  const s = sv('svg', { viewBox: '0 0 340 340', class: 'chart ring', role: 'img', 'aria-label': 'Chapters circle: 1,189 chapters in Bible order' });
  const R = 128, GAPU = 2, unit = 2 * Math.PI / (CHAPTERS + 66 * GAPU);
  const pt = a => (170 + R * Math.cos(a - Math.PI / 2)).toFixed(2) + ' ' + (170 + R * Math.sin(a - Math.PI / 2)).toFixed(2);
  const arc = (a1, a2, col) => s.append(sv('path', { d: 'M' + pt(a1) + ' A' + R + ' ' + R + ' 0 ' + (a2 - a1 > Math.PI ? 1 : 0) + ' 1 ' + pt(a2), stroke: col, 'stroke-width': 22, fill: 'none' }));
  let pos = 0, read = 0, memd = 0;
  for (const b of BOOKS) {
    let st = chState(m, b.n, 1), from = 0;
    for (let c = 1; c <= b.c + 1; c++) {
      const k = c <= b.c ? chState(m, b.n, c) : -1;
      if (c <= b.c) { if (k >= 1) read++; if (k === 2) memd++; }
      if (c > 1 && k !== st) { arc((pos + from) * unit, (pos + c - 1) * unit, stateCol(st)); st = k; from = c - 1; }
    }
    pos += b.c + GAPU;
  }
  const tx = (y, t, cls) => { const n = sv('text', { x: 170, y, 'text-anchor': 'middle', class: cls }); n.textContent = t; s.append(n); };
  tx(166, num(read), 'ringbig'); tx(190, 'chapters read', 'ringsm'); tx(208, num(memd) + ' with a memorized verse', 'ringsm');
  return s;
}
const legend = () => el('div', { class: 'legend' }, [['or', 'Memorized'], ['ol', 'Read'], ['pl', 'Unread']].map(([c, t]) => el('span', {}, el('i', { class: 'sw-' + c }), t)));

// ---------- layout pieces ----------
const TABS = [['mem', 'Memorize'], ['lib', 'Library'], ['pray', 'Prayer'], ['cal', 'Calendar'], ['stats', 'Stats']];
const TAB_OF = { quiz: 'mem', mem: 'mem', read: 'mem', review: 'mem', favs: 'mem', lists: 'mem', set: 'mem', books: 'stats', book: 'stats', chap: 'stats', lib: 'lib', libEdit: 'lib', libImport: 'lib', pray: 'pray', req: 'pray', cal: 'cal', stats: 'stats' };
function go(v, a = null) { view = v; arg = a; menu = false; revShown = false; addOpen = false; render(); window.scrollTo(0, 0); }
const hdr = (left, right) => el('div', { class: 'top' }, el('span', {}, left), right == null ? null : typeof right === 'string' ? el('span', {}, right) : right);
const linkBtn = (t, fn) => el('button', { class: 'link', onclick: fn }, t);
const seg = (opts, cur, fn, cls = '') => el('div', { class: 'sw ' + cls }, opts.map(([k, n]) => el('button', { class: cur === k ? 'on' : '', 'aria-pressed': cur === k ? 'true' : 'false', onclick: () => fn(k) }, n)));
function segLocal(opts, get, set) { // a segmented control that updates itself without redrawing the page (keeps typed form values)
  const box = el('div', { class: 'sw' });
  const draw = () => box.replaceChildren(...opts.map(([k, n]) => el('button', { type: 'button', class: get() === k ? 'on' : '', 'aria-pressed': get() === k ? 'true' : 'false', onclick: () => { set(k); draw(); } }, n)));
  draw(); return box;
}
const tile = (label, value, cls = '') => el('div', { class: 'tile ' + cls }, el('div', { class: 'l' }, label), el('div', { class: 'n' }, value));
const fab = fn => el('button', { class: 'fab', 'aria-label': 'Add', onclick: fn }, icon('plus', 26));
const fld = (label, input) => el('label', { class: 'fld' }, el('span', { class: 'l' }, label), input);

async function render() {
  await loadTx(); await loadQuiz();
  const V = { quiz: quizView, mem: memView, read: readView, review: reviewView, books: booksView, book: bookView, chap: chapView, lib: libView, libEdit: libEditView, libImport: libImportView, pray: prayView, req: reqView, cal: calView, stats: statsView, set: setView, lists: listsView, favs: favView }[view] || memView;
  const a = $('#app'); window.tickRead = null;
  a.replaceChildren(V());
  a.append(el('button', { class: 'menu' + (menu ? ' on' : ''), 'aria-label': 'Menu', 'aria-expanded': menu ? 'true' : 'false', onclick: () => { menu = !menu; render(); } }, icon('dots', 22)));
  if (menu) {
    const L = getList(S.list), due = dueReviews().length;
    a.append(el('div', { class: 'scrim', onclick: () => { menu = false; render(); } }), el('div', { class: 'sheet', role: 'menu' }, el('div', { class: 'top' }, el('span', {}, 'Menu')),
      [['set', 'Settings', 'Translation, lists, backup'], ['lists', 'Memory list', L ? L.name : 'None'], ['favs', 'Favorites', Object.keys(S.fav).length + ' saved'], ['review', 'Review', due + ' due']]
        .map(([k, n, meta]) => el('button', { role: 'menuitem', class: 'mrow', onclick: () => go(k) }, el('span', { class: 'h s22' }, n), el('span', { class: 'l' }, meta)))));
  }
  a.append(el('nav', {}, TABS.map(([k, n]) => el('button', { class: TAB_OF[view] === k ? 'on' : '', 'aria-current': TAB_OF[view] === k ? 'page' : null, onclick: () => go(k) }, icon(k), el('span', {}, n)))));
}

// ---------- Memorize ----------
function counter(m) {
  const n = String(Math.min(m.v, 99999)).padStart(5, '0');
  return el('div', { class: 'cnt', 'aria-label': m.v + ' of ' + num(TOTAL) + ' verses memorized' }, el('span', { class: 'o' }, n.slice(0, 2) + ',' + n.slice(2)), el('span', { class: 'm' }, ' // ' + num(TOTAL)));
}
function memView() {
  const m = mem(), c = S.cur, t = today(), p = c && parse(c.ref), L = getList(S.list), box = el('div', { class: 'card' }), due = dueReviews();
  const w = el('div', {}, hdr('Logos Memory', S.tr.toUpperCase()), el('div', { class: 'l mt' }, 'Verses memorized'), counter(m), bookCircle(m), legend(), box);
  if (!c || !p) {
    const nx = nextFor(L, m);
    box.append(el('div', { class: 'l' }, L ? L.name : 'No list chosen'), el('div', { class: 'h' }, nx ? (L.kind ? 'Next verse: random pick' : nx) : L && L.kind && !TX[S.tr] ? 'Bible text not loaded' : L ? 'List complete' : 'Choose a list'));
    if (L && !L.kind) { const pr = progress(L, m); box.append(el('p', { class: 'sm' }, pr.d + ' of ' + pr.t + ' memorized. One new entry every 3 days.')); }
    if (nx) box.append(el('button', { class: 'btn', onclick: () => { if (L.kind) S.picks[L.id] = (S.picks[L.id] || 0) + 1; S.cur = { ref: nx, start: t, len: 3, rev: '', list: L.id }; save(); render(); } }, 'BEGIN NEXT VERSE'));
    else box.append(el('button', { class: 'btn', onclick: () => go('lists') }, 'CHOOSE A LIST'));
  } else {
    const d = diff(t, c.start) + 1, fin = d > c.len, span = p.v2 - p.v1 + 1;
    box.append(el('div', { class: 'row' }, el('div', { class: 'l' }, fin ? 'Cycle finished' : 'Today · Day ' + d + ' of ' + c.len), heartBtn(c.ref)), el('div', { class: 'h' }, c.ref));
    if (c.rev === t) box.append(el('div', { class: 'v' }, refText(p) || 'Text file missing. See README.'));
    else box.append(el('p', { class: 'sm' }, 'Read the whole chapter first. The verse unlocks after 5 minutes of reading.'), el('button', { class: 'btn', onclick: () => go('read') }, 'READ CHAPTER'));
    if (span > 1 && c.len < 9 && !fin) box.append(el('div', { class: 'div' }), el('div', { class: 'l' }, 'Multi-verse passage · ' + span + ' verses'),
      el('div', { class: 'pair' }, [1, 2].map(k => el('button', { class: 'ghost', onclick: () => { c.len = Math.min(9, c.len + k); save(); render(); } }, 'EXTEND +' + k + ' DAY' + (k > 1 ? 'S' : '')))));
    if (fin) box.append(el('div', { class: 'div' }), ...[quizLine(p)].flat(),
      el('button', { class: 'btn', onclick: () => { S.done[c.ref] = t; S.rv[c.ref] = { st: 0, due: addDays(t, STEPS[0]), last: '' }; S.chRead[p.b + ' ' + p.c] = 1; S.cur = null; save(); render(); } }, 'I HAVE MEMORIZED IT'));
    w.append(el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Chapters'), el('div', { class: 'h s22' }, p.b + ' ' + p.c),
      el('p', { class: 'sm' }, 'Chapter summary not added yet. It will come from Matthew Henry’s Commentary (public domain), shown unedited.')));
  }
  if (due.length) w.append(el('div', { class: 'duebar' }, el('div', {}, el('div', { class: 'l dk' }, 'Due for review'), el('div', { class: 'h s22' }, due.length + ' verse' + (due.length > 1 ? 's' : ''))), el('button', { class: 'blk', onclick: () => go('review') }, 'START')));
  return w;
}
function chapterBody(ch) {
  const txt = el('div', { class: 'txt' });
  if (ch) Object.keys(ch).sort((a, b) => a - b).forEach(k => { if (ch[k]) txt.append(el('sup', {}, k), ch[k] + ' '); });
  else txt.append('Text file missing. See README.');
  return txt;
}
function readView() {
  if (!S.cur) return memView();
  const c = S.cur, p = parse(c.ref), t = today(), d = diff(t, c.start) + 1, tm = el('div', { class: 'timer' });
  const rv = el('button', { class: 'btn', onclick: () => { c.rev = t; S.chRead[p.b + ' ' + p.c] = 1; save(); go('mem'); } });
  window.tickRead = () => { const s = S.rd[t] || 0; tm.textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60); rv.disabled = s < GOAL; rv.textContent = s < GOAL ? 'REVEAL MY VERSE (UNLOCKS AT 5:00)' : 'REVEAL MY VERSE'; };
  window.tickRead();
  return el('div', {}, hdr(d > c.len ? 'Cycle finished' : 'Day ' + d + ' of ' + c.len, p.b + ' ' + p.c + '.'), el('h1', {}, p.b + ' ' + p.c), tm,
    el('div', { class: 'l' }, 'Reading time today · counts at 5:00'), chapterBody(chapterText(p.b, p.c)), el('div', { class: 'stick' }, rv));
}
function reviewView() {
  const due = dueReviews(), w = el('div', {});
  if (!due.length) {
    const nx = Object.entries(S.rv).sort((a, b) => a[1].due < b[1].due ? -1 : 1)[0];
    w.append(hdr('Review', linkBtn('DONE', () => go('mem'))), el('h1', {}, 'All caught up'), el('p', {}, 'Nothing is due today.'),
      el('p', { class: 'l' }, nx ? 'Next review: ' + nx[0] + ' on ' + nice(nx[1].due) : 'Memorized verses come back after 1 week, 2 weeks, 1 month, 3 months and 6 months.'));
    return w;
  }
  const [ref, r] = due[0], p = parse(ref);
  w.append(hdr('Review · ' + due.length + ' due', linkBtn('DONE', () => go('mem'))), el('div', { class: 'l mt' }, 'Say it from memory'),
    el('div', { class: 'row' }, el('h1', { class: 'ref' }, ref), heartBtn(ref)),
    revShown ? el('div', { class: 'vbox' }, refText(p) || 'Text file missing.') : el('div', { class: 'hidebox' }, 'Verse hidden'),
    el('p', { class: 'l' }, (r.last ? 'Last reviewed ' + nice(r.last) + ' · ' : '') + 'Review ' + (r.st + 1) + ' of 5 (' + STEP_NAMES[r.st] + ')'));
  const grade = ok => { const st = ok ? Math.min(4, r.st + 1) : Math.max(0, r.st - 1); S.rv[ref] = { st, due: addDays(today(), STEPS[st]), last: today() }; S.rvc[ok ? 'k' : 'h']++; save(); revShown = false; render(); };
  w.append(el('div', { class: 'stick' }, revShown ? el('div', { class: 'pair' }, el('button', { class: 'btn dark', onclick: () => grade(true) }, 'I KNEW IT'), el('button', { class: 'btn or', onclick: () => grade(false) }, 'NEEDED HELP'))
    : el('button', { class: 'btn', onclick: () => { revShown = true; render(); } }, 'SHOW VERSE')));
  return w;
}

// ---------- Books / chapters zoom ----------
function booksView() {
  const m = mem(), g = el('div', { class: 'bgrid' });
  for (const b of BOOKS) {
    let rd = 0, md = 0; for (let c = 1; c <= b.c; c++) { const s = chState(m, b.n, c); if (s) rd++; if (s === 2) md++; }
    g.append(el('button', { class: 'bcell', onclick: () => go('book', b.n) }, el('span', {}, b.n), el('span', { class: 'bar' }, el('i', { class: 'r', style: 'width:' + (rd / b.c * 100) + '%' }), el('i', { class: 'mm', style: 'width:' + (md / b.c * 100) + '%' }))));
  }
  return el('div', {}, hdr('66 books', linkBtn('BACK', () => go('mem'))), el('h1', {}, 'Books'), legend(), el('p', { class: 'l' }, 'Bars show chapters read (olive) and chapters with a memorized verse (orange). Tap a book to zoom in.'), g);
}
function bookView() {
  const b = BOOK[arg]; if (!b) return booksView();
  const m = mem(), list = el('div', { class: 'chlist' });
  for (let c = 1; c <= b.c; c++) {
    const ch = chapterText(b.n, c), st = chState(m, b.n, c), dots = el('div', { class: 'dots' });
    const vs = ch ? Object.keys(ch).sort((x, y) => x - y) : [];
    for (const v of vs) dots.append(el('i', { class: m.set.has(b.n + ' ' + c + ':' + v) ? 'd2' : st ? 'd1' : 'd0' }));
    list.append(el('button', { class: 'chrow', 'aria-label': b.n + ' chapter ' + c, onclick: () => go('chap', { b: b.n, c }) }, el('span', { class: 'chn' }, String(c)), vs.length ? dots : el('span', { class: 'l' }, 'text not loaded')));
  }
  return el('div', {}, hdr(b.nt ? 'New Testament' : 'Old Testament', linkBtn('BACK', () => go('books'))), el('h1', {}, b.n), legend(), el('p', { class: 'l' }, 'Each square is one verse. Tap a chapter to read it.'), list);
}
function chapView() {
  const { b, c } = arg || {}; if (!BOOK[b]) return booksView();
  const k = b + ' ' + c, rd = !!S.chRead[k];
  return el('div', {}, hdr(TR[S.tr], linkBtn('BACK', () => go('book', b))), el('h1', {}, k), chapterBody(chapterText(b, c)),
    el('button', { class: rd ? 'ghost' : 'btn', onclick: () => { if (rd) delete S.chRead[k]; else S.chRead[k] = 1; save(); render(); } }, rd ? 'MARKED READ · UNDO' : 'MARK CHAPTER READ'),
    el('div', { class: 'pair mt' }, el('button', { class: 'ghost', disabled: c <= 1, onclick: () => go('chap', { b, c: c - 1 }) }, '‹ CHAPTER ' + (c - 1 || '')),
      el('button', { class: 'ghost', disabled: c >= BOOK[b].c, onclick: () => go('chap', { b, c: c + 1 }) }, 'CHAPTER ' + (c < BOOK[b].c ? c + 1 : '') + ' ›')));
}

// ---------- Calendar ----------
function calView() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + calOff);
  const y = d.getFullYear(), mo = d.getMonth(), g = el('div', { class: 'cal' });
  for (const x of 'SMTWTFS') g.append(el('div', { class: 'l nb' }, x));
  for (let i = 0; i < new Date(y, mo, 1).getDay(); i++) g.append(el('div', { class: 'nb' }));
  for (let i = 1; i <= new Date(y, mo + 1, 0).getDate(); i++) { const k = y + '-' + pad(mo + 1) + '-' + pad(i); g.append(el('div', { class: (S.secs[k] || 0) >= GOAL ? 'hit' : k === today() ? 'td' : '' }, String(i))); }
  const c = S.cur, left = c ? c.len - diff(today(), c.start) : 0;
  return el('div', {}, hdr('Calendar', 'Streak ' + streak() + ' days'),
    el('div', { class: 'row' }, el('h1', {}, d.toLocaleString('en-US', { month: 'long', year: 'numeric' })),
      el('div', { class: 'row gap' }, el('button', { class: 'sq', 'aria-label': 'Previous month', onclick: () => { calOff--; render(); } }, '‹'), el('button', { class: 'sq', 'aria-label': 'Next month', disabled: calOff >= 0, onclick: () => { calOff++; render(); } }, '›'))),
    g, el('div', { class: 'legend left' }, el('span', {}, el('i', { class: 'sw-or' }), '5+ minutes done'), el('span', {}, el('i', { class: 'sw-ye' }), 'Today'), el('span', {}, 'Outline = missed or upcoming')),
    el('div', { class: 'card sm' }, c ? 'Verse cycle: ' + c.ref + (left > 0 ? ' ends in ' + left + ' day' + (left > 1 ? 's' : '') + '.' : ' is ready to mark memorized.') : 'No verse in progress. Start one on Memorize.'));
}

// ---------- Stats ----------
function statsView() {
  const m = mem(), tot = Object.values(S.secs).reduce((a, b) => a + b, 0), q = S.quiz;
  const B = S.books, readB = B.filter(b => b.st === 'read'), chr = B.filter(b => b.cat === 'christian').length, oth = B.length - chr;
  const rated = B.filter(b => b.rating != null), avg = rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1) : '0.0';
  return el('div', {}, hdr('Stats', null), el('div', { class: 'l mt' }, 'Time memorizing'), el('div', { class: 'big' }, hm(tot)),
    el('div', { class: 'row l' }, el('span', {}, 'Streak: ' + streak() + ' days'), el('span', {}, 'Goal: 5 min / day')),
    el('div', { class: 'l sec' }, 'Verses · ' + num(m.v) + ' memorized'), bookCircle(m),
    el('div', { class: 'l sec' }, 'Chapters (1,189)'), chapterRing(m), legend(),
    el('div', { class: 'l sec' }, 'Quiz'), el('div', { class: 'tiles t3' }, tile('Answered', String(q.a)), tile('Right', String(q.r)), tile('Wrong', String(q.w), 'or')),
    el('div', { class: 'l sec' }, 'Review'), el('div', { class: 'tiles t3' }, tile('Entries', String(Object.keys(S.done).length)), tile('Knew it', String(S.rvc.k)), tile('Help', String(S.rvc.h))),
    el('div', { class: 'l sec' }, 'Reading'), el('div', { class: 'ratio' }, el('i', { style: 'width:' + (B.length ? chr / B.length * 100 : 0) + '%' })),
    el('div', { class: 'l' }, 'Christian : Other · ' + chr + ' / ' + oth),
    el('div', { class: 'tiles t2' }, tile('Books read', String(readB.length)), tile('Pages', num(readB.reduce((a, b) => a + (b.pages || 0), 0))),
      tile('Chapters', num(readB.reduce((a, b) => a + (b.chapters || 0), 0))), tile('Avg rating', avg + '/10')));
}

// ---------- Library ----------
const cmp = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
const tKey = t => t.replace(/^(the|a|an)\s+/i, '');
const lastName = a => (a || '').trim().split(/\s+/).pop() || '';
const days = b => b.start && b.end ? diff(b.end, b.start) + 1 : null;
function libView() {
  const u = S.ui, q = libQ.trim().toLowerCase(), wish = u.lib === 'wish';
  const match = b => !q || (b.title + ' ' + b.author + ' ' + b.subject).toLowerCase().includes(q);
  let items = S.books.filter(b => b.own === u.lib && match(b) && (wish || u.f === 'all' || b.st === u.f));
  const byT = (a, b) => cmp(tKey(a.title), tKey(b.title));
  items.sort(u.sort === 'author' ? (a, b) => cmp(lastName(a.author) || '~', lastName(b.author) || '~') || byT(a, b)
    : u.sort === 'subject' ? (a, b) => cmp(a.subject || '~', b.subject || '~') || byT(a, b)
      : u.sort === 'date' ? (a, b) => ((b.end || b.start || b.added) > (a.end || a.start || a.added) ? 1 : -1) : byT);
  const groupOf = b => u.sort === 'subject' ? (b.subject || 'No subject') : u.sort === 'author' ? 'Author last name ' + ((lastName(b.author)[0] || '?').toUpperCase()) : null;
  const set = (k, v) => { u[k] = v; save(); render(); };
  const search = el('input', { type: 'search', class: 'in', id: 'libq', placeholder: 'Type a title', 'aria-label': 'Store check: search a title', value: libQ, oninput: e => { libQ = e.target.value; const pos = e.target.selectionStart; render().then(() => { const s = $('#libq'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }); } });
  const w = el('div', {}, hdr('Library', el('span', { class: 'row gap' }, 'Cover:', linkBtn(u.cov === 'light' ? '[LIGHT]' : 'LIGHT', () => set('cov', 'light')), '|', linkBtn(u.cov === 'dark' ? '[DARK]' : 'DARK', () => set('cov', 'dark')))),
    el('h1', {}, 'Library'), el('div', { class: 'l' }, 'Store check: search a title'), search);
  if (q) {
    const hit = S.books.filter(b => b.own === 'owned' && match(b));
    w.append(el('div', { class: 'check' + (hit.length ? ' yes' : '') }, hit.length ? hit.slice(0, 3).map(b => 'YOU OWN THIS · ' + b.title + (b.rating != null ? ' · ' + b.rating + '/10' : '') + (b.end ? ' · Finished ' + nice(b.end) : '')).join('\n') : 'Not in your owned books.'));
  }
  const reading = S.books.filter(b => b.own === 'owned' && b.st === 'reading');
  if (!q && !wish) for (const b of reading.slice(0, 3)) {
    const pgIn = el('input', { class: 'in pgin', type: 'number', inputmode: 'numeric', min: 0, value: b.pg ?? '', 'aria-label': 'Current page' });
    w.append(el('div', { class: 'card' }, el('div', { class: 'l' }, 'Currently reading'),
      el('div', { class: 'row top-al gap' }, glyph('lite'), el('div', { class: 'grow' }, el('div', { class: 'h s20' }, b.title),
        el('div', { class: 'sm' }, [b.author, b.start ? 'Started ' + nice(b.start) : '', b.start ? 'Day ' + (diff(today(), b.start) + 1) : ''].filter(Boolean).join(' · ')),
        b.pages ? el('div', { class: 'ratio slim' }, el('i', { style: 'width:' + Math.min(100, (b.pg || 0) / b.pages * 100) + '%' })) : null,
        el('div', { class: 'sm' }, 'Page ' + (b.pg ?? 0) + (b.pages ? ' of ' + b.pages : '')))),
      el('div', { class: 'row gap mt' }, pgIn, el('button', { class: 'btn nm', onclick: () => { const v = int(pgIn.value, 0, 50000); if (v === null) return; b.pg = b.pages ? Math.min(v, b.pages) : v; save(); render(); } }, 'UPDATE PAGE'))));
  }
  const B = S.books, chr = B.filter(b => b.cat === 'christian').length;
  w.append(el('div', { class: 'l sec' }, 'Christian : Other'), el('div', { class: 'ratio' }, el('i', { style: 'width:' + (B.length ? chr / B.length * 100 : 0) + '%' })),
    el('div', { class: 'l' }, chr + ' Christian · ' + (B.length - chr) + ' other · ' + B.length + ' total'),
    seg([['owned', 'Owned'], ['wish', 'Wish list']], u.lib, v => set('lib', v), 'mt'),
    el('div', { class: 'l sec' }, 'View'), seg([['covers', 'Covers'], ['titles', 'Titles'], ['detail', 'Detail']], u.view, v => set('view', v)),
    el('div', { class: 'l sec' }, 'Sort by'), seg([['az', 'A-Z'], ['author', 'Author'], ['subject', 'Subject'], ['date', 'Date']], u.sort, v => set('sort', v)));
  if (!wish) w.append(seg([['all', 'All'], ['reading', 'Reading'], ['read', 'Read']], u.f, v => set('f', v), 'small'));
  w.append(el('button', { class: 'dashed', onclick: () => go('libImport') }, 'Import: paste a list, upload a CSV, or add one by one'));
  const open = b => () => go('libEdit', b.id);
  const rating = b => b.rating != null ? el('span', { class: 'rate' }, el('b', {}, String(b.rating)), '/10') : null;
  const body = el('div', { class: 'full' });
  if (!items.length) body.append(el('p', { class: 'l pad' }, q ? 'No matches.' : 'No books here yet. Tap + to add one.'));
  let g = null, grid = null;
  items.forEach((b, i) => {
    const gk = groupOf(b);
    if (gk !== g) { g = gk; if (gk) body.append(el('div', { class: u.view === 'covers' ? 'h s20 pad gh' : 'l pad gh' }, gk)); grid = null; }
    if (u.view === 'covers') {
      if (!grid) body.append(grid = el('div', { class: 'covers pad' }));
      grid.append(el('button', { class: 'cv ' + u.cov, 'aria-label': b.title, onclick: open(b) }, glyph(), el('span', { class: 'ct' }, b.title)));
    } else if (u.view === 'titles') body.append(el('button', { class: 'trow', onclick: open(b) }, el('span', { class: 'h s16' }, b.title), rating(b)));
    else body.append(el('div', { class: 'bk' }, el('button', { class: 'bkmain', onclick: open(b) }, glyph(i % 2 ? 'lite' : 'dk'),
      el('span', { class: 'grow' }, el('span', { class: 'h s18 blk2' }, b.title),
        el('span', { class: 'sm blk2' }, [b.author, b.cat === 'christian' ? 'Christian' : 'Other', wish ? b.subject : ''].filter(Boolean).join(' · ')),
        !wish && (b.start || b.end) ? el('span', { class: 'sm blk2' }, (b.start ? nice(b.start) : '…') + ' to ' + (b.end ? nice(b.end) : '…') + (days(b) ? ' · ' + days(b) + ' days' : '')) : null,
        !wish ? el('span', { class: 'sm blk2' }, { not: 'Not started', reading: 'Reading', read: 'Read' }[b.st]) : null)),
      wish ? el('button', { class: 'own', onclick: () => { b.own = 'owned'; save(); render(); } }, 'I OWN IT') : rating(b)));
  });
  w.append(body, el('p', { class: 'l mt' }, 'Cover pictures need a book lookup service (planned). These are placeholders.'), fab(() => go('libEdit', null)));
  return w;
}
function libEditView() {
  const orig = S.books.find(x => x.id === arg), isNew = !orig;
  const b = { ...(orig || { title: '', author: '', own: S.ui.lib, st: 'not', start: '', end: '', rating: null, cat: 'christian', pages: null, chapters: null, subject: '', notes: '', pg: null }) };
  const F = {
    title: el('input', { class: 'in', value: b.title, maxlength: 200, placeholder: 'Type a title' }),
    author: el('input', { class: 'in', value: b.author, maxlength: 120 }),
    start: el('input', { class: 'in', type: 'date', value: b.start }), end: el('input', { class: 'in', type: 'date', value: b.end }),
    pages: el('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, value: b.pages ?? '' }),
    chapters: el('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, value: b.chapters ?? '' }),
    subject: el('input', { class: 'in', value: b.subject, maxlength: 60, list: 'subjects' }),
    notes: el('textarea', { class: 'in', rows: 3, maxlength: 2000, value: b.notes })
  };
  const rate = el('div', { class: 'rates' });
  const drawRate = () => rate.replaceChildren(...Array.from({ length: 10 }, (_, i) => el('button', { type: 'button', class: b.rating === i + 1 ? 'on' : '', 'aria-label': 'Rating ' + (i + 1), onclick: () => { b.rating = b.rating === i + 1 ? null : i + 1; drawRate(); } }, String(i + 1))));
  drawRate();
  const err = el('p', { class: 'err', role: 'alert' });
  const saveB = () => {
    const v = k => F[k].value, n = k => v(k) === '' ? null : +v(k);
    const c = cleanBook({ ...b, title: v('title'), author: v('author'), start: v('start'), end: v('end'), pages: n('pages'), chapters: n('chapters'), subject: v('subject'), notes: v('notes') });
    if (!c) { err.textContent = 'A title is needed.'; return; }
    if (c.end && c.start && c.end < c.start) { err.textContent = 'Finished date is before the started date.'; return; }
    if (isNew) S.books.push(c); else S.books[S.books.indexOf(orig)] = c;
    S.ui.lib = c.own; save(); go('lib');
  };
  return el('div', {}, hdr(isNew ? 'Add a book' : 'Edit book', linkBtn('CANCEL', () => go('lib'))),
    fld('Title', F.title), el('p', { class: 'l' }, 'Book lookup by title or ISBN: planned, not built yet.'), fld('Author', F.author),
    el('div', { class: 'pair' }, fld('Pages', F.pages), fld('Chapters', F.chapters)),
    el('div', { class: 'l sec' }, 'Type'), segLocal([['christian', 'Christian'], ['other', 'Other']], () => b.cat, k => b.cat = k),
    el('div', { class: 'l sec' }, 'Status'), segLocal([['reading', 'Reading'], ['read', 'Read'], ['not', 'Not started']], () => b.st, k => b.st = k),
    el('div', { class: 'l sec' }, 'Library'), segLocal([['owned', 'Owned'], ['wish', 'Wish list']], () => b.own, k => b.own = k),
    el('div', { class: 'pair mt' }, fld('Started', F.start), fld('Finished', F.end)),
    fld('Subject', F.subject), el('datalist', { id: 'subjects' }, [...new Set(S.books.map(x => x.subject).filter(Boolean))].map(s => el('option', { value: s }))),
    el('div', { class: 'l sec' }, 'My rating'), rate, fld('Notes', F.notes), err,
    el('button', { class: 'btn dark', onclick: saveB }, 'SAVE BOOK'),
    isNew ? null : el('button', { class: 'ghost', onclick: () => { if (confirm('Delete "' + orig.title + '"?')) { S.books.splice(S.books.indexOf(orig), 1); save(); go('lib'); } } }, 'DELETE'));
}
function csvRows(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += ch;
  }
  row.push(f); rows.push(row); return rows.filter(r => r.some(x => x.trim()));
}
function parseImport(t) {
  const lines = t.split(/\r?\n/).filter(l => l.trim()); if (!lines.length) return [];
  if (/(^|,)\s*"?title"?\s*(,|$)/i.test(lines[0])) {
    const rows = csvRows(t), hd = rows.shift().map(x => x.trim().toLowerCase()), ix = k => hd.indexOf(k), get = (r, k) => ix(k) >= 0 ? (r[ix(k)] || '').trim() : '';
    const typ = r => { const v = (get(r, 'type') || get(r, 'category')).toLowerCase(); return v.startsWith('christ') ? 'christian' : v.startsWith('other') ? 'other' : undefined; };
    const st = r => { const v = get(r, 'status').toLowerCase(); return v === 'read' ? 'read' : v === 'reading' ? 'reading' : v ? 'not' : undefined; };
    return rows.map(r => ({ title: get(r, 'title'), author: get(r, 'author'), pages: int(get(r, 'pages'), 0, 50000), chapters: int(get(r, 'chapters'), 0, 2000), subject: get(r, 'subject'), notes: get(r, 'notes'), cat: typ(r), st: st(r) }));
  }
  return lines.map(l => {
    l = l.trim(); let m;
    if (l.includes('\t')) { const [a, b] = l.split('\t'); return { title: a, author: b || '' }; }
    for (const sep of [' — ', ' – ', ' - ']) if (l.includes(sep)) { const i = l.lastIndexOf(sep); return { title: l.slice(0, i), author: l.slice(i + sep.length) }; }
    if ((m = /^(.*)\s+by\s+(.+)$/i.exec(l))) return { title: m[1], author: m[2] };
    return { title: l, author: '' };
  });
}
function libImportView() {
  let shelf = S.ui.lib, cat = 'other';
  const ta = el('textarea', { class: 'in', rows: 8, value: importText, placeholder: 'One book per line:\nTitle — Author\nTitle by Author\n\nOr a CSV with a header row:\ntitle,author,type,subject,notes', oninput: e => { importText = e.target.value; upd(); } });
  const file = el('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', class: 'hide', onchange: async () => { const f = file.files[0]; if (!f) return; if (f.size > 2e6) return alert('That file is too large.'); importText = await f.text(); ta.value = importText; upd(); } });
  const info = el('p', { class: 'l' }), addBtn = el('button', { class: 'btn dark' }, 'ADD BOOKS');
  const found = () => parseImport(ta.value).map(x => cleanBook({ ...x, own: shelf, cat: x.cat || cat, st: x.st || 'not' })).filter(Boolean);
  const upd = () => { const n = found().length; info.textContent = n + ' book' + (n === 1 ? '' : 's') + ' found. Books already on that shelf are skipped.'; addBtn.disabled = !n; };
  addBtn.onclick = () => {
    const have = new Set(S.books.filter(b => b.own === shelf).map(b => (b.title + '|' + b.author).toLowerCase())); let n = 0;
    for (const b of found()) { const k = (b.title + '|' + b.author).toLowerCase(); if (!have.has(k) && S.books.length < 5000) { S.books.push(b); have.add(k); n++; } }
    save(); importText = ''; S.ui.lib = shelf; alert(n + ' books added.'); go('lib');
  };
  upd();
  return el('div', {}, hdr('Import books', linkBtn('CANCEL', () => go('lib'))), el('h1', {}, 'Import'),
    el('p', { class: 'sm' }, 'Amazon wish lists cannot be exported. Copy the titles from the page and paste them here, or load a CSV file.'),
    el('div', { class: 'l sec' }, 'Add to'), segLocal([['owned', 'Owned'], ['wish', 'Wish list']], () => shelf, k => { shelf = k; upd(); }),
    el('div', { class: 'l sec' }, 'Type (used when the file has no type column)'), segLocal([['christian', 'Christian'], ['other', 'Other']], () => cat, k => { cat = k; }),
    el('div', { class: 'mt' }, ta), el('button', { class: 'ghost', onclick: () => file.click() }, 'LOAD CSV OR TEXT FILE'), file, info, addBtn);
}

// ---------- Prayer ----------
function yearChart(years, cur) {
  const ys = Object.keys(years).sort(); if (!ys.length) return el('p', { class: 'l' }, 'No prayer time logged yet.');
  const first = +ys[0], n = +cur - first + 1, max = Math.max(1, ...Object.values(years).map(v => v.d)), W = 340, H = 90, bw = Math.min(24, W / n - 4);
  const s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + 18), class: 'chart', role: 'img', 'aria-label': 'Days prayed per year' });
  for (let i = 0; i < n; i++) {
    const yy = String(first + i), d = years[yy]?.d || 0, h = Math.max(1, d / max * H), x = i * (W / n) + 2;
    s.append(sv('rect', { x, y: H - h, width: bw, height: h, fill: yy === cur ? COL.or : COL.ol }));
    const t = sv('text', { x: x + bw / 2, y: H + 14, 'text-anchor': 'middle', class: 'ringsm' }); t.textContent = "'" + yy.slice(2); s.append(t);
  }
  return s;
}
function prayView() {
  const t = today(), y = String(new Date().getFullYear()); prayDate = prayDate || t;
  const mins = S.pray.log[prayDate] || 0;
  const setMin = v => { v = Math.max(0, Math.min(1440, v)); if (v) S.pray.log[prayDate] = v; else delete S.pray.log[prayDate]; save(); render(); };
  const years = {}; for (const [k, v] of Object.entries(S.pray.log)) { const yy = k.slice(0, 4); (years[yy] ??= { d: 0, m: 0 }); years[yy].d++; years[yy].m += v; }
  const cur = years[y] || { d: 0, m: 0 }, ansY = S.pray.req.filter(r => r.ans && r.ans.startsWith(y)).length;
  const reqs = S.pray.req.filter(r => reqTab === 'all' || (reqTab === 'open' ? !r.ans : r.ans)).sort((a, b) => (b.ans || b.start) > (a.ans || a.start) ? 1 : -1);
  const dIn = el('input', { class: 'in', type: 'date', value: prayDate, max: t, 'aria-label': 'Day to log', onchange: e => { if (isD(e.target.value) && e.target.value <= t) { prayDate = e.target.value; render(); } } });
  return el('div', {}, hdr('Prayer', 'Private · this device'), el('h1', {}, 'Prayer life'),
    el('div', { class: 'l' }, 'Log prayer time'),
    el('div', { class: 'chips' }, [5, 10, 15, 20, 25, 30].map(v => el('button', { class: prayPick === v ? 'on' : '', 'aria-pressed': prayPick === v ? 'true' : 'false', onclick: () => { prayPick = v; render(); } }, v === 30 ? '30+' : String(v)))),
    el('button', { class: 'btn', onclick: () => setMin(mins + prayPick) }, 'LOG ' + prayPick + ' MINUTES'),
    el('div', { class: 'row l mt' }, el('span', {}, (prayDate === t ? 'Today' : nice(prayDate)) + ': ' + mins + ' min logged'), mins ? linkBtn('UNDO 5', () => setMin(mins - 5)) : null),
    fld('Log a different day', dIn),
    el('div', { class: 'tiles t3' }, tile('Days prayed', String(cur.d), 'dk'), tile('Minutes', num(cur.m)), tile('Answered', String(ansY))),
    el('div', { class: 'l sec' }, 'Days prayed, year to year'), yearChart(years, y), el('div', { class: 'l' }, 'Orange = this year'),
    el('div', { class: 'mt' }, seg([['open', 'Active'], ['ans', 'Answered'], ['all', 'All']], reqTab, k => { reqTab = k; render(); }, 'small')),
    el('div', { class: 'full mt' }, reqs.length ? reqs.map(r => el('button', { class: 'req' + (r.ans ? ' ans' : ''), onclick: () => go('req', r.id) }, el('span', { class: 'h s18 blk2' }, r.text),
      r.ans ? [el('span', { class: 'l blk2' }, 'Answered ' + nice(r.ans)), r.notes ? el('span', { class: 'sm blk2' }, r.notes.slice(0, 140)) : null]
        : el('span', { class: 'sm blk2' }, [r.who ? 'For ' + r.who : '', 'Started ' + nice(r.start)].filter(Boolean).join(' · '))))
      : el('p', { class: 'l pad' }, reqTab === 'ans' ? 'None marked answered yet.' : 'No requests yet. Tap + to add one.')),
    el('p', { class: 'l mt' }, 'Prayer entries stay on this device. Exported backup files are not encrypted. Keep them private.'), fab(() => go('req', 'new')));
}
function reqView() {
  const isNew = arg === 'new', r = isNew ? { text: '', who: '', start: today(), ans: '', notes: '' } : S.pray.req.find(x => x.id === arg);
  if (!r) return prayView();
  const text = el('textarea', { class: 'in', rows: 2, maxlength: 300, value: r.text, placeholder: 'Prayer request' });
  const who = el('input', { class: 'in', maxlength: 120, value: r.who, placeholder: 'Person or topic' });
  const start = el('input', { class: 'in', type: 'date', value: r.start, max: today() });
  const ans = el('input', { class: 'in', type: 'date', value: r.ans, max: today() });
  const notes = el('textarea', { class: 'in', rows: 5, maxlength: 3000, value: r.notes, placeholder: 'Notes, such as how it was answered' });
  const err = el('p', { class: 'err', role: 'alert' });
  const store = () => {
    if (!text.value.trim()) { err.textContent = 'The request needs some text.'; return false; }
    if (ans.value && ans.value < start.value) { err.textContent = 'Answered date is before the started date.'; return false; }
    Object.assign(r, { text: text.value.trim().slice(0, 300), who: who.value.trim().slice(0, 120), start: isD(start.value) ? start.value : r.start, ans: isD(ans.value) ? ans.value : '', notes: notes.value.slice(0, 3000) });
    if (isNew) { r.id = uid(); S.pray.req.push(r); }
    save(); return true;
  };
  return el('div', {}, hdr(isNew ? 'New request' : 'Prayer request', linkBtn('CANCEL', () => go('pray'))), el('h1', {}, isNew ? 'New request' : r.ans ? 'Answered' : 'Active'),
    fld('Request', text), fld('For', who), el('div', { class: 'pair' }, fld('Started', start), fld('Answered', ans)), fld('Notes', notes), err,
    el('button', { class: 'btn dark', onclick: () => { if (store()) go('pray'); } }, 'SAVE'),
    r.ans ? null : el('button', { class: 'ghost', onclick: () => { ans.value = today(); if (store()) go('pray'); } }, 'MARK ANSWERED TODAY'),
    isNew ? null : el('button', { class: 'ghost', onclick: () => { if (confirm('Delete this request?')) { S.pray.req.splice(S.pray.req.indexOf(r), 1); save(); go('pray'); } } }, 'DELETE'));
}

// ---------- Menu screens ----------
function listsView() {
  const m = mem();
  const choose = L => { if (L.id === S.list) return go('mem'); if (S.cur && !confirm('Switch list? Your current verse will be set aside.')) return; S.list = L.id; S.cur = null; save(); go('mem'); };
  const row = (L, tone) => {
    const pr = progress(L, m), complete = pr.t > 0 && pr.d >= pr.t, on = L.id === S.list;
    const meta = L.kind && !TX[S.tr] ? 'NEEDS TEXT' : (complete ? 'COMPLETE ' : on ? 'ACTIVE ' : '') + num(pr.d) + ' / ' + num(pr.t);
    return el('button', { class: 'lrow ' + (complete ? 'comp' : on ? 'act' : tone), 'aria-pressed': on ? 'true' : 'false', onclick: () => choose(L) }, el('span', { class: 'h s18' }, L.name), el('span', { class: 'meta' }, meta));
  };
  const w = el('div', {}, hdr('Settings', linkBtn('BACK', () => go('set'))), el('h1', { class: 'two-tone' }, el('span', { class: 'm' }, 'Choose your'), el('br'), 'Memory List'),
    el('div', { class: 'legend left' }, el('span', {}, el('i', { class: 'sw-ye' }), 'Active'), el('span', {}, el('i', { class: 'sw-or' }), 'Complete')),
    el('div', { class: 'full' }, GEN.map(L => row(L, 'dk')), el('div', { class: 'lrow dk off' }, el('span', { class: 'h s18' }, 'Most Common Verses'), el('span', { class: 'meta' }, 'COMING')), LISTS.map(L => row(L, 'md'))),
    el('p', { class: 'l' }, 'Whole-Bible lists pick verses at random (Entire Bible and Excluding Prophets use 7 New Testament : 3 Old Testament). Curated lists go in order.'));
  const mine = getList('mine'), pr = progress(mine, m);
  const inp = el('input', { class: 'in', placeholder: 'e.g. Romans 8:38-39', maxlength: 40, 'aria-label': 'Add a reference' }), msg = el('p', { class: 'err', role: 'alert' });
  const addRef = () => {
    const p = parse(inp.value); msg.textContent = '';
    if (!p) {
      const mm = /^\s*(.+?)\s+(\d+):/.exec(inp.value), bk = mm && bookName(mm[1]);
      msg.textContent = mm && !bk ? 'Book name not recognized. Use full names, like 1 Corinthians.' : bk ? bk + ' has ' + BOOK[bk].c + ' chapter' + (BOOK[bk].c > 1 ? 's' : '') + '.' : 'Use the form Book chapter:verse, like John 3:16 or Psalms 23:1-4.'; return;
    }
    if (p.v2 - p.v1 > 30) { msg.textContent = 'Keep passages to 31 verses or fewer.'; return; }
    const ok = refValid(p); if (ok === null) { msg.textContent = 'The Bible text is not loaded, so this cannot be checked yet.'; return; }
    if (!ok) { msg.textContent = fmt(p) + ' is not in the ' + TR[S.tr] + ' text.'; return; }
    if (S.mine.includes(fmt(p))) { msg.textContent = 'Already in your list.'; return; }
    S.mine.push(fmt(p)); save(); addOpen = true; render();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') addRef(); });
  const box = el('div', { class: 'dashed mine' + (S.list === 'mine' ? ' act' : '') },
    el('div', { class: 'row' }, el('button', { class: 'link h s18', onclick: () => S.mine.length ? choose(mine) : (addOpen = true, render()) }, 'My Own List'),
      el('span', { class: 'l' }, S.mine.length ? (S.list === 'mine' ? 'ACTIVE ' : '') + pr.d + ' / ' + pr.t : ''), linkBtn('+ Add', () => { addOpen = !addOpen; render(); })));
  if (addOpen || S.mine.length) {
    if (addOpen) box.append(el('div', { class: 'row gap mt' }, inp, el('button', { class: 'btn nm sm', onclick: addRef }, 'ADD')), msg);
    box.append(...S.mine.map((r, i) => el('div', { class: 'row mrow2' }, el('span', { class: S.done[r] ? 'o' : '' }, (S.done[r] ? '✓ ' : '') + r),
      el('span', { class: 'row gap' }, el('button', { class: 'sq', 'aria-label': 'Move ' + r + ' up', disabled: !i, onclick: () => { [S.mine[i - 1], S.mine[i]] = [S.mine[i], S.mine[i - 1]]; save(); render(); } }, '↑'),
        el('button', { class: 'sq', 'aria-label': 'Remove ' + r, onclick: () => { S.mine.splice(i, 1); save(); render(); } }, '×')))));
  }
  w.append(box);
  if (addOpen) setTimeout(() => inp.focus(), 0);
  return w;
}
function favView() {
  const f = Object.entries(S.fav).sort((a, b) => a[1] < b[1] ? 1 : -1);
  const listOf = r => (allLists().find(L => !L.kind && L.items.includes(r)) || {}).name || 'Saved ' + nice(S.fav[r]);
  return el('div', {}, hdr('Saved', null), el('h1', {}, 'Favorites'),
    el('div', { class: 'full' }, f.map(([r], i) => { const p = parse(r); return el('div', { class: 'fav ' + (i % 2 ? 'md' : 'dk') }, el('div', { class: 'grow' }, el('div', { class: 'h s20' }, r), el('div', { class: 'sm' }, listOf(r)), p && refText(p) ? el('div', { class: 'fv' }, refText(p)) : null), heartBtn(r)); })),
    el('p', { class: 'l mt' }, 'Tap the heart on any daily verse to save it here.'));
}
function setView() {
  const L = getList(S.list), m = mem(), pr = L ? progress(L, m) : null;
  const ex = el('button', { class: 'btn', onclick: () => {
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), download: 'logos-memory-backup-' + today() + '.json' });
    document.body.append(a); a.click(); a.remove();
  } }, 'EXPORT PROGRESS');
  const f = el('input', { type: 'file', accept: 'application/json,.json', class: 'hide' });
  f.onchange = async () => {
    try {
      const file = f.files[0]; if (!file || file.size > 5e6) throw 0;
      const r = JSON.parse(await file.text()); if (!r || typeof r !== 'object' || !('done' in r || 'books' in r || 'pray' in r)) throw 0;
      if (!confirm('Replace everything on this device with this backup?')) return;
      S = clean(r); save(); go('mem');
    } catch { alert('That file is not a Logos Memory backup.'); }
  };
  return el('div', {}, hdr('Settings', null), el('h1', {}, 'Preferences'),
    el('div', { class: 'card' }, el('div', { class: 'l' }, 'Memory list'), el('div', { class: 'h s22' }, L ? L.name : 'None'), pr ? el('div', { class: 'sm' }, num(pr.d) + ' of ' + num(pr.t) + ' memorized') : null, el('button', { class: 'btn', onclick: () => go('lists') }, 'CHANGE LIST')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Translation'), seg(Object.keys(TR).map(k => [k, k.toUpperCase()]), S.tr, k => { S.tr = k; save(); render(); }),
      el('div', { class: 'sm mt' }, TR[S.tr] + (TX[S.tr] ? '' : ' · text file not loaded yet'))),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Your progress (this device only)'), ex, el('button', { class: 'ghost', onclick: () => f.click() }, 'IMPORT PROGRESS'), f,
      el('p', { class: 'sm' }, 'Backups include your library and prayer list and are not encrypted.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Quiz difficulty'), seg([['easy', 'Easy'], ['hard', 'Hard']], S.qmode, k => { S.qmode = k; save(); render(); }),
      el('p', { class: 'sm mt' }, S.qmode === 'hard' ? 'Hard: answer in your head first, then reveal the choices.' : 'Easy: the four choices are shown with the question.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Not built yet'), el('p', { class: 'sm' }, 'Daily reminder and the feedback form.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Credits'),
      el('p', { class: 'sm' }, 'Scripture: World English Bible and Berean Standard Bible, public domain, from eBible.org.'),
      el('p', { class: 'sm' }, 'Quiz questions: Bible Quizzers by Biblical eLearning (biblicalelearning.org), via the MushroomGecko/BIBLE dataset (CC BY 4.0). Only human-written questions are used.'),
      el('p', { class: 'sm' }, 'Font: DM Mono, SIL Open Font License.')),
    el('div', { class: 'l mt' }, 'Translation: ' + S.tr.toUpperCase() + ' · Logos Memory v' + VERSION));
}


// ---------- Chapter quiz ----------
// data/quiz.json is built by tools/build_quiz.py from human-written Bible Quizzers questions (WEB wording).
let QZ, qz = null;
async function loadQuiz() { if (QZ === undefined && (view === 'quiz' || view === 'mem')) { try { QZ = await jget('data/quiz.json'); if (!QZ || typeof QZ.chapters !== 'object') QZ = null; } catch { QZ = null; } } }
const qOk = q => q && typeof q.q === 'string' && Array.isArray(q.c) && q.c.length >= 2 && q.c.length <= 6 && q.c.every(x => typeof x === 'string') && Number.isInteger(q.a) && q.a >= 0 && q.a < q.c.length;
function quizPool(b, c) { // up to 10 questions from this chapter only; fewer if the chapter has fewer
  if (!QZ) return [];
  const a = (QZ.chapters[b + ' ' + c] || []).filter(qOk).map(q => ({ ...q, ch: c }));
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, 10);
}
function quizLine(p) {
  const k = p.b + ' ' + p.c, last = S.qlog[k];
  if (!QZ) return el('p', { class: 'sm' }, 'Chapter quiz: waiting for the question file (data/quiz.json).');
  const n = quizPool(p.b, p.c).length;
  if (!n) return el('p', { class: 'sm' }, 'No quiz questions for ' + k + ' yet.');
  return [el('p', { class: 'sm' }, last ? 'Last quiz: ' + last.r + ' / ' + last.n + ' on ' + nice(last.d) + '.' : n + '-question chapter quiz' + ' · ' + S.qmode.toUpperCase() + ' mode.'),
    el('button', { class: last ? 'ghost' : 'btn', onclick: () => { qz = null; go('quiz', { b: p.b, c: p.c }); } }, last ? 'RETAKE QUIZ' : 'TAKE CHAPTER QUIZ')];
}
function quizView() {
  const { b, c } = arg || {}; if (!BOOK[b]) return memView();
  const key = b + ' ' + c;
  if (!qz || qz.key !== key) qz = { key, items: quizPool(b, c), i: 0, pick: -1, checked: false, shown: false, right: 0 };
  const Q = qz, n = Q.items.length;
  const head2 = hdr('Chapter quiz · ' + key, linkBtn(S.qmode.toUpperCase(), () => { S.qmode = S.qmode === 'easy' ? 'hard' : 'easy'; save(); render(); }));
  if (!n) return el('div', {}, head2, el('h1', {}, 'No questions'), el('p', {}, 'There are no quiz questions for this chapter yet.'), el('button', { class: 'btn', onclick: () => go('mem') }, 'BACK'));
  if (Q.i >= n) {
    return el('div', {}, head2, el('div', { class: 'l mt' }, 'Finished'), el('div', { class: 'big' }, Q.right + ' / ' + n),
      el('p', {}, Q.right === n ? 'Every answer right.' : 'Read the chapter again and retake the quiz any time.'),
      el('button', { class: 'btn', onclick: () => { qz = null; go('mem'); } }, 'DONE'),
      el('button', { class: 'ghost', onclick: () => { qz = null; render(); } }, 'RETAKE'));
  }
  const q = Q.items[Q.i], hide = S.qmode === 'hard' && !Q.shown;
  const w = el('div', {}, head2, el('div', { class: 'l o mt' }, 'Question ' + (Q.i + 1) + ' of ' + n),
    el('div', { class: 'qbar' }, el('i', { style: 'width:' + (Q.i / n * 100) + '%' })), el('div', { class: 'h s22 qq' }, q.q));
  if (hide) {
    w.append(el('div', { class: 'hidebox' }, 'Choices hidden'), el('p', { class: 'l' }, 'Hard mode: answer in your head first, then show the choices.'),
      el('div', { class: 'stick' }, el('button', { class: 'btn', onclick: () => { Q.shown = true; render(); } }, 'SHOW CHOICES')));
    return w;
  }
  w.append(el('div', { class: 'choices' }, q.c.map((t, i) => {
    let cls = 'choice';
    if (Q.checked) { if (i === q.a) cls += ' right'; else if (i === Q.pick) cls += ' wrong'; } else if (i === Q.pick) cls += ' on';
    return el('button', { class: cls, disabled: Q.checked, 'aria-pressed': i === Q.pick ? 'true' : 'false', onclick: () => { Q.pick = i; render(); } }, el('span', { class: 'lt2' }, 'ABCDEF'[i]), el('span', {}, t));
  })));
  if (Q.checked) w.append(el('p', { class: 'sm' }, Q.pick === q.a ? 'Right.' : 'The answer is ' + 'ABCDEF'[q.a] + '.', q.ref ? ' (' + q.ref + ')' : ''));
  w.append(el('div', { class: 'stick' }, Q.checked
    ? el('button', { class: 'btn', onclick: () => { Q.i++; Q.pick = -1; Q.checked = false; Q.shown = false; if (Q.i >= n) { S.qlog[key] = { d: today(), r: Q.right, n }; save(); } render(); } }, Q.i + 1 >= n ? 'SEE SCORE' : 'NEXT QUESTION')
    : el('button', { class: 'btn', disabled: Q.pick < 0, onclick: () => { Q.checked = true; const ok = Q.pick === q.a; if (ok) Q.right++; S.quiz.a++; S.quiz[ok ? 'r' : 'w']++; save(); render(); } }, 'CHECK ANSWER')));
  return w;
}

// ---------- time tracking, startup ----------
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const t = today(); S.secs[t] = (S.secs[t] || 0) + 1;
  if (view === 'read') { S.rd[t] = (S.rd[t] || 0) + 1; window.tickRead && window.tickRead(); }
  if (S.secs[t] % 10 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
jget('data/lists.json').then(d => { LISTS = Array.isArray(d.lists) ? d.lists.filter(l => l && typeof l.id === 'string' && Array.isArray(l.items)).map(l => ({ id: l.id, name: String(l.name), items: l.items.map(parse).filter(Boolean).map(fmt) })) : []; }).catch(() => { }).finally(render);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
