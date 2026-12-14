'use strict';
// Logos Memory v0.3. All progress is stored on this device only.
// Safety: no user text is ever rendered as HTML (no innerHTML anywhere); everything is built with DOM nodes.

const VERSION = '0.6.3';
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
  books: [], pray: { log: {}, req: [], ch: [] }, bk: '', bkLater: '', hab: { bible: {}, book: {} }, kids: [], serm: [], subj: [], quiz: { a: 0, r: 0, w: 0 }, qmode: 'easy', qlog: {}, pop: 0,
  ui: { v6: 1, lib: 'owned', sort: 'az', view: 'detail', f: 'reading', cov: 'dark', snd: true, pass: 75, popf: 'some', fade: true, voice: '', rate: 0.92 }
});
const ent = (x, max = 40000) => x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x).filter(([k]) => k !== '__proto__').slice(0, max) : [];
const pick = (x, opts, d) => opts.includes(x) ? x : d;

// ---------- sermon notes: choices for the dropdowns ----------
const SERVICES = ['Sunday morning', 'Sunday evening', 'Midweek', 'Revival', 'Conference', 'Other'];
const SUBJECTS = ['Salvation & the Gospel', 'Faith', 'Prayer', 'Holiness', 'Grace', 'Repentance', 'The Holy Spirit', 'Discipleship', 'Evangelism & Outreach', 'Family & Marriage',
  'Worship', 'Love', 'Hope & Encouragement', 'Spiritual Warfare', 'Healing', 'Giving & Stewardship', 'Leadership', 'Church & Fellowship', 'End Times & Prophecy', 'Character of God', 'Life of Jesus', 'Other'];
// ---------- book categories ----------
const CATS = ['Christian', 'Christian Fiction', 'Bible & Reference', 'Western Fiction', 'Fiction', 'Classic', 'Sci-Fi & Fantasy', 'History', 'Biography & Memoir',
  'Finance & Business', 'Architecture', 'Graphic & Web Design', 'Art & Photography', 'Self-Help', 'Home & Cooking', 'Sports', 'Other'];
const CHRISTIAN_CATS = new Set(['Christian', 'Christian Fiction', 'Bible & Reference']);
function guessCat(cat, subject, extra) { // best guess from the Christian/Other type, the subject, and (when looked up) Open Library's subjects
  const s = ((subject || '') + ' | ' + (extra || '')).toLowerCase(), chr = cat === 'christian';
  const has = (...w) => w.some(x => s.includes(x));
  if (has('western')) return chr ? 'Christian Fiction' : 'Western Fiction';
  if (chr) {
    if (has('fiction', 'fantasy', 'novel')) return 'Christian Fiction';
    if (has('bible reference', 'bible study', 'bible', 'reference', 'concordance', 'dictionar', 'language', 'commentar')) return 'Bible & Reference';
    if (has('biograph', 'testimony', 'memoir')) return 'Biography & Memoir';
    if (has('classic')) return 'Classic';
    return 'Christian';
  }
  if (has('christian fiction')) return 'Christian Fiction';
  if (has('science fiction', 'fantasy')) return 'Sci-Fi & Fantasy';
  if (has('classic', 'poetry', 'drama')) return 'Classic';
  if (has('architect')) return 'Architecture';
  if (has('graphic design', 'web design', 'typograph', 'design')) return 'Graphic & Web Design';
  if (has('photograph', 'art')) return 'Art & Photography';
  if (has('financ', 'business', 'invest', 'money', 'leadership', 'econom')) return 'Finance & Business';
  if (has('biograph', 'memoir', 'autobiograph')) return 'Biography & Memoir';
  if (has('histor') && !has('fiction')) return 'History';
  if (has('fiction', 'thriller', 'novel', 'humor', 'mystery')) return 'Fiction';
  if (has('cook', 'home', 'garden')) return 'Home & Cooking';
  if (has('sport', 'baseball', 'football', 'golf', 'hunting', 'fishing')) return 'Sports';
  if (has('self-help', 'communication', 'parenting', 'health', 'creativity', 'philosophy', 'psychology')) return 'Self-Help';
  if (has('christian', 'theology', 'religion', 'bible')) return 'Christian';
  return 'Other';
}
function cleanBook(b) {
  if (!b || typeof b !== 'object') return null;
  const title = str(b.title, 200).trim(); if (!title) return null;
  const o = {
    id: /^[0-9a-f]{12}$/.test(b.id) ? b.id : uid(), title, author: str(b.author, 120).trim(),
    own: pick(b.own, ['owned', 'wish'], 'owned'), st: pick(b.st, ['not', 'reading', 'read'], 'not'),
    start: isD(b.start) ? b.start : '', end: isD(b.end) ? b.end : '', rating: int(b.rating, 0, 10),
    cat: CATS.includes(b.cg) ? (CHRISTIAN_CATS.has(b.cg) ? 'christian' : 'other') : pick(b.cat, ['christian', 'other'], 'other'), pages: int(b.pages, 0, 50000), chapters: int(b.chapters, 0, 2000),
    subject: str(b.subject, 60).trim(), notes: str(b.notes, 2000), added: isD(b.added) ? b.added : today(), pg: int(b.pg, 0, 50000), cover: int(b.cover, 0, 1e11), ph: b.ph === 1 ? 1 : 0, pgL: b.pgL === 1 ? 1 : 0,
    lent: str(b.lent, 60).trim(), lentOn: isD(b.lentOn) ? b.lentOn : '', cgU: b.cgU === 1 ? 1 : 0
  };
  o.cg = CATS.includes(b.cg) ? b.cg : guessCat(o.cat, o.subject); // older backups get a category from their type and subject
  return o;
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
    if (Array.isArray(r.pray.ch)) for (const h of r.pray.ch.slice(0, 500)) { const name = h && str(h.name, 120).trim(); if (name) o.pray.ch.push({ id: /^[0-9a-f]{12}$/.test(h.id) ? h.id : uid(), name, city: str(h.city, 120).trim(), pastor: str(h.pastor, 120).trim() }); }
  }
  if (r.hab && typeof r.hab === 'object') for (const h of ['bible', 'book']) for (const [d, v] of ent(r.hab[h])) if (isD(d) && v) o.hab[h][d] = 1; // days you checked off
  // children and their weekly verses (older backups had one child under "kid")
  const kidsIn = Array.isArray(r.kids) ? r.kids : r.kid && typeof r.kid === 'object' && (r.kid.name || (r.kid.wk || []).length) ? [r.kid] : [];
  for (const k of kidsIn.slice(0, 20)) {
    if (!k || typeof k !== 'object') continue; const wk = [];
    if (Array.isArray(k.wk)) for (const w of k.wk.slice(-200)) { const p = w && parse(w.ref); if (p && isD(w.sun)) wk.push({ ref: fmt(p), sun: w.sun }); }
    o.kids.push({ id: /^[0-9a-f]{12}$/.test(k.id) ? k.id : uid(), name: str(k.name, 40).trim(), wk });
  }

  if (Array.isArray(r.subj)) for (const x of r.subj.slice(0, 100)) { const k = str(x, 40).trim(); if (k && !SUBJECTS.includes(k) && !o.subj.includes(k)) o.subj.push(k); } // subjects you added
  if (Array.isArray(r.serm)) for (const x of r.serm.slice(-2000)) { // sermon notes
    if (!x || !isD(x.date)) continue; const rf = str(x.ref, 60).trim(), m = /^(.+) (\d{1,3})(?::(\d{1,3})(?:-(\d{1,3}))?)?$/.exec(rf), okRef = m && BOOK[m[1]] && +m[2] >= 1 && +m[2] <= BOOK[m[1]].c ? rf : '';
    o.serm.push({ id: /^[0-9a-f]{12}$/.test(x.id) ? x.id : uid(), date: x.date, preacher: str(x.preacher, 80).trim(), service: SERVICES.includes(x.service) ? x.service : x.service === 'Special service' ? 'Revival' : 'Other', ref: okRef, subject: SUBJECTS.includes(x.subject) || o.subj.includes(x.subject) ? x.subject : 'Other', title: str(x.title, 120).trim(), notes: str(x.notes, 4000) });
  }
  o.bk = isD(r.bk) ? r.bk : ''; o.bkLater = isD(r.bkLater) ? r.bkLater : '';
  o.qmode = pick(r.qmode, ['easy', 'hard'], 'easy'); o.pop = int(r.pop, 0, 1e14) ?? 0;
  for (const [k, v] of ent(r.qlog, 2000)) { const m = /^(.+) (\d+)$/.exec(k); if (m && BOOK[m[1]] && v && isD(v.d)) o.qlog[k] = { d: v.d, r: int(v.r, 0, 10) ?? 0, n: int(v.n, 1, 10) ?? 10 }; }
  if (r.quiz) o.quiz = { a: int(r.quiz.a, 0, 1e7) ?? 0, r: int(r.quiz.r, 0, 1e7) ?? 0, w: int(r.quiz.w, 0, 1e7) ?? 0 };
  if (r.ui) o.ui = { voice: str(r.ui.voice, 120), rate: pick(r.ui.rate, [0.8, 0.92, 1.05], 0.92), lib: pick(r.ui.lib, ['owned', 'wish'], 'owned'), sort: pick(r.ui.sort, ['az', 'author', 'category', 'subject', 'date'], 'az'), view: pick(r.ui.view, ['covers', 'titles', 'detail'], 'detail'), f: pick(r.ui.f, ['all', 'reading', 'read', 'lent'], 'all'), cov: pick(r.ui.cov, ['light', 'dark'], 'dark'), snd: r.ui.snd !== false, pass: pick(r.ui.pass, [60, 75, 90], 75), popf: pick(r.ui.popf, ['off', 'some', 'daily'], 'some'), fade: r.ui.fade !== false, v6: 1 };
  if (r.ui && !r.ui.v6) { o.ui.f = 'reading'; o.ui.view = 'detail'; } // v0.6: library opens on what you're reading, in detail, once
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
    pray: ['M12 17a4 4 0 0 0 4-4c0-4-2-6-4-9', 'M12 17a4 4 0 0 1-4-4c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8'], // two halves drawn from the base up, like a flame catching
    cal: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
    stats: ['M6 20v-8', 'M12 20V5', 'M18 20v-5'],
    heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
    back: ['M15 5l-7 7 7 7'], spk: ['M4 9.5h3.5L12 6v12l-4.5-3.5H4z', 'M15.5 9.5a3.5 3.5 0 0 1 0 5', 'M18 7a7 7 0 0 1 0 10'], up: ['M12 19V5', 'M6 11l6-6 6 6'], plus: ['M12 5v14', 'M5 12h14']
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
// 68 places round the circle for 66 books: one empty between Malachi and Matthew (the 400 silent years),
// and one between Revelation and Genesis, the end and the beginning
const DIAL = { R1: 16, len: c => 22 + 10.3 * Math.sqrt(c), step: Math.PI * 2 / 68, at: i => (i + (i >= 39 ? 1 : 0)) * Math.PI * 2 / 68 };
const bookAtAngle = a => { // angle (0 = Genesis at 3:00, clockwise) to the nearest book, skipping both gaps
  let x = (a / DIAL.step) % 68; if (x < 0) x += 68; let s = Math.round(x) % 68;
  if (s === 39) s = x < 39 ? 38 : 40;
  if (s === 67) return x < 67 ? 65 : 0;
  return s > 39 ? s - 1 : s;
};
function armSeg(i, c, col, G = DIAL) { // one chapter of one book's arm, in a 340 x 340 box; Genesis points right (3 o'clock), books run clockwise
  const b = BOOKS[i], a = DIAL.at(i), L = G.len(b.c), seg = L / b.c, gap = seg >= 2.5 ? (G.gap || 0.7) : 0;
  const r0 = G.R1 + (c - 1) * seg, r1 = G.R1 + c * seg - gap, f = v => Math.round(v * 100) / 100;
  return sv('line', { x1: f(170 + r0 * Math.cos(a)), y1: f(170 + r0 * Math.sin(a)), x2: f(170 + r1 * Math.cos(a)), y2: f(170 + r1 * Math.sin(a)), stroke: col });
}
function dialArms(m, g, cols = [COL.pl, COL.ol, COL.or], G = DIAL) { BOOKS.forEach(b => { for (let c = 1; c <= b.c; c++) g.append(armSeg(b.i, c, cols[chState(m, b.n, c)], G)); }); return g; }
// the zoomed wheel: every chapter the same length; books of 10 chapters or fewer get double-length chapters; books over 30 are capped at 30 lengths;
const ZDIAL = { R1: 16, U: 5, gap: 1.2, len: c => (c === 1 ? 6 : c <= 10 ? 2 * c : Math.min(c, 30)) * 5 }; // a 1-chapter book is as long as 3 of Ruth's chapters
let homeRot = 0, dialGrown = 0; // the home dial's spin, kept while the app is open
function zoomTo(svg, book, a) { // the dial flies left, grows and turns the chosen book to 3 o'clock, then the big wheel takes over
  const rr = svg.getBoundingClientRect(), W = Math.min(window.innerWidth, 430);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !rr.width) return go('wheel', a);
  const fly = svg.cloneNode(true); fly.classList.add('zfly');
  Object.assign(fly.style, { left: rr.left + 'px', top: rr.top + 'px', width: rr.width + 'px', height: rr.height + 'px' });
  document.body.append(fly); document.documentElement.classList.add('zooming'); tick();
  const sc = ((W - 28) / (ZDIAL.R1 + ZDIAL.len(50))) / (rr.width / 226.6), cy = window.innerHeight * 0.45;
  let turn = -DIAL.at(book) - homeRot; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // shortest way round
  const dx = (window.innerWidth - W) / 2 - (rr.left + rr.width / 2), dy = cy - (rr.top + rr.height / 2);
  requestAnimationFrame(() => requestAnimationFrame(() => { fly.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + sc + ') rotate(' + turn + 'rad)'; fly.style.opacity = '.35'; }));
  setTimeout(() => { document.documentElement.classList.remove('zooming'); go('wheel', a); fly.style.transition = 'opacity .2s'; fly.style.opacity = '0'; setTimeout(() => fly.remove(), 220); }, 2000);
}
function bookCircle(m) {
  const s = sv('svg', { viewBox: '56.7 56.7 226.6 226.6', class: 'chart dial', 'aria-hidden': 'true' }); // cropped: the dial shows 50% larger
  const g = dialArms(m, sv('g', {}));
  const p = S.cur && parse(S.cur.ref);
  if (p) { const cs = armSeg(BOOK[p.b].i, p.c, '#DEC854'); cs.setAttribute('class', 'curch'); g.append(cs); } // the chapter being memorized now
  s.append(g);
  if (dialGrown === 0) dialGrown = performance.now(); // first time the Memorize page shows: the lines grow out from the middle, full size, over 2 seconds
  if (performance.now() - dialGrown < 2000) { // (a re-draw during those 2 seconds picks the growth up where it was)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const cp = sv('clipPath', { id: 'dialgrow' }), c = sv('circle', { cx: 170, cy: 170, r: 0 }); cp.append(c); s.prepend(cp); g.setAttribute('clip-path', 'url(#dialgrow)');
      const t0 = dialGrown, ease = t => 1 - Math.pow(1 - t, 3); // quick start, gentle finish
      const step = now => { const t = Math.min(1, Math.max(0, (now - t0) / 2000)); c.setAttribute('r', (8 + 112 * ease(t)).toFixed(2)); if (t < 1 && s.isConnected) requestAnimationFrame(step); else { g.removeAttribute('clip-path'); cp.remove(); } };
      requestAnimationFrame(step);
    }
  }
  const turn = () => g.setAttribute('transform', 'rotate(' + (homeRot * 180 / Math.PI) + ' 170 170)'); turn();
  const box = el('div', { class: 'chartbtn', role: 'button', tabindex: '0', 'aria-label': 'Book dial. Drag to spin; tap a book to open the big wheel.' }, s);
  let start = null, lastA = 0, spun = false, lastBook = null, vel = 0, lastT = 0, coast = 0;
  const stopCoast = () => { cancelAnimationFrame(coast); coast = 0; };
  const glide = () => { // after a flick the dial keeps turning, slowing down, clicking at each book
    let t0 = performance.now();
    const step = now => {
      const dt = Math.min(48, now - t0); t0 = now;
      homeRot += vel * dt; vel *= Math.pow(0.94, dt / 16); turn();
      const nb = bookAtAngle(-homeRot); if (nb !== lastBook) { lastBook = nb; tick(); }
      coast = Math.abs(vel) > 0.00015 && box.isConnected ? requestAnimationFrame(step) : 0;
    };
    coast = requestAnimationFrame(step);
  };
  const ang = e => { const r = s.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
  const bookAt = e => { let a = ang(e) - homeRot; a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); return bookAtAngle(a); };
  box.addEventListener('pointerdown', e => { const wasCoasting = !!coast; stopCoast(); vel = 0; lastT = performance.now(); start = [e.clientX, e.clientY]; lastA = ang(e); spun = wasCoasting; /* a touch that stops the spin is not a tap */ lastBook = bookAtAngle(-homeRot); try { box.setPointerCapture(e.pointerId); } catch { } });
  box.addEventListener('pointermove', e => {
    if (!start) return;
    if (!spun && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 8) return;
    spun = true; const a = ang(e); let d = a - lastA; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; lastA = a;
    const now = performance.now(), dt = Math.max(1, now - lastT); lastT = now; vel = 0.6 * vel + 0.4 * (d / dt); // radians per ms, smoothed
    homeRot += d; turn(); const nb = bookAtAngle(-homeRot); if (nb !== lastBook) { lastBook = nb; tick(); }
  });
  box.addEventListener('pointerup', e => { if (start && spun && performance.now() - lastT < 80 && Math.abs(vel) > 0.0006) glide(); if (start && !spun) zoomTo(s, bookAt(e), { book: bookAt(e), ch: 1, from: view }); start = null; });
  box.addEventListener('pointercancel', () => { start = null; });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoomTo(s, p ? BOOK[p.b].i : 0, { book: p ? BOOK[p.b].i : 0, ch: p ? p.c : 1, from: view }); } });
  return box;
}
// Haptic tick: Android vibrates; on newer iPhones toggling a hidden switch control gives a light tap (untested, may change); plus an optional soft click sound.
let hapticLabel = null, audioCtx = null, lastTick = 0;
function tick() {
  const now = Date.now(); if (now - lastTick < 22) return; lastTick = now;
  try { if (navigator.vibrate) navigator.vibrate(4); } catch { }
  try {
    if (!hapticLabel) { hapticLabel = el('label', { class: 'hapt', 'aria-hidden': 'true' }, el('input', { type: 'checkbox', switch: true, tabindex: '-1' })); document.body.append(hapticLabel); }
    hapticLabel.click();
  } catch { }
  if (!S.ui.snd) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    audioCtx = audioCtx || new AC();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime;
    o.type = 'square'; o.frequency.value = 2200;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.025);
  } catch { }
}
function wheelView() {
  const A = arg || (arg = { book: 0, ch: 1, from: 'mem' });
  return el('div', {}, hdr('The books', linkBtn('BACK', () => go(A.from || 'mem'))), wheelStage(A, ['wheel', A]));
}
let wheelGrown = 0, memWheel = null; // the Memorize page's wheel remembers where you left it
function wheelStage(A, back, embed) {
  const m = mem();
  let book = Number.isInteger(A.book) ? A.book : 0, ch = A.ch || 1, rot = -DIAL.at(book), k = 2, cy = 300, W = 390, lastA = 0, drag = false, pan = 0, frac = 0;
  const TICK = 14, GEN = ZDIAL.R1 + ZDIAL.len(50); // Genesis' outer end, in dial units
  const svg = sv('svg', { viewBox: '0 0 340 340', class: 'wsvg', 'aria-hidden': 'true' });
  const all = sv('g', {}); svg.append(all);
  all.append(dialArms(m, sv('g', { class: 'wbase' }), undefined, ZDIAL));
  const hot = sv('g', {}), pick = sv('g', {}); all.append(hot, pick);
  if (embed) { // when the app opens, the lines grow out from the middle over 3 seconds, slowing at the end
    if (wheelGrown === 0) wheelGrown = performance.now();
    if (performance.now() - wheelGrown < 3000 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const cp = sv('clipPath', { id: 'wgrow' }), c = sv('circle', { cx: 170, cy: 170, r: 0 }); cp.append(c); svg.prepend(cp); all.setAttribute('clip-path', 'url(#wgrow)');
      const ease = t => 1 - Math.pow(1 - t, 3);
      const step = now => { const t = Math.min(1, Math.max(0, (now - wheelGrown) / 3000)); c.setAttribute('r', (6 + 166 * ease(t)).toFixed(2)); if (t < 1 && svg.isConnected) requestAnimationFrame(step); else if (t >= 1) { all.removeAttribute('clip-path'); cp.remove(); } };
      requestAnimationFrame(step);
    }
  }
  const name = el('div', { class: 'wname' }), chap = el('div', { class: 'wch' }), stat = el('div', { class: 'l' });
  const readL = el('button', { class: 'link wread', onclick: () => go('chap', { b: BOOKS[book].n, c: ch, back: embed ? ['mem', null] : ['wheel', { book, ch, from: A.from }] }) }, 'READ CHAPTER →');
  const info = el('div', { class: 'winfo', 'aria-live': 'polite' }, name, chap, stat, readL);
  const mark = el('div', { class: 'wmark' });
  const stage = el('div', { class: 'wstage' + (embed ? ' wemb' : '') }, svg, mark, info, el('div', { class: 'l whint' }, 'Spin to change book · slide out along it for chapter'));
  const vis = () => W - 2 * TICK; // where Genesis ends: one tick-width short of the orange tick
  const paint = () => {
    const b = BOOKS[book]; A.book = book; A.ch = ch = Math.min(ch, b.c);
    hot.replaceChildren(); for (let c = 1; c <= b.c; c++) hot.append(armSeg(book, c, ['#6E7761', '#2F382C', COL.or][chState(m, b.n, c)], ZDIAL));
    pick.replaceChildren(armSeg(book, ch, '#DEC854', ZDIAL));
    name.textContent = b.n; chap.textContent = 'Chapter ' + ch;
    stat.textContent = ['Unread', 'Read', 'Memorized'][chState(m, b.n, ch)] + ' · ' + b.c + ' chapter' + (b.c > 1 ? 's' : '');
    pan = 0; place();
  };
  const place = () => { svg.style.transform = 'translateX(' + pan + 'px) rotate(' + rot + 'rad)'; };
  const layout = () => {
    W = stage.clientWidth; const H = stage.clientHeight; if (!W) return;
    k = vis() / GEN; cy = H / 2; const S2 = 340 * k;
    Object.assign(svg.style, { width: S2 + 'px', height: S2 + 'px', left: (-S2 / 2) + 'px', top: (cy - S2 / 2) + 'px' });
    Object.assign(mark.style, { top: (cy - 1) + 'px', width: TICK + 'px' }); info.style.bottom = (H - cy + 26) + 'px'; paint();
  };
  const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pickCh = (x, y) => { // finger distance from the centre picks the chapter under it
    const b = BOOKS[book], inner = ZDIAL.R1 * k, d = Math.hypot(x, y - cy), outer = (ZDIAL.R1 + ZDIAL.len(b.c)) * k;
    frac = Math.max(0, Math.min(1, (d - inner) / (outer - inner))); // finger sits right on the chapter it picks
    return Math.max(1, Math.min(b.c, Math.ceil(frac * b.c)));
  };
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.winfo')) return;
    drag = true; try { stage.setPointerCapture(e.pointerId); } catch { }
    svg.classList.remove('snap'); const [x, y] = at(e); lastA = Math.atan2(y - cy, x);
    const c2 = pickCh(x, y); if (c2 !== ch) { ch = c2; tick(); } paint();
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return; const [x, y] = at(e), a = Math.atan2(y - cy, x); let da = a - lastA;
    if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
    lastA = a; rot += da;
    const b2 = bookAtAngle(-rot); let changed = false;
    if (b2 !== book) { book = b2; changed = true; }
    const c2 = pickCh(x, y); if (c2 !== ch) { ch = c2; changed = true; }
    if (changed) tick(); paint();
  });
  const end = () => { if (!drag) return; drag = false; { const bb = bookAtAngle(-rot), tgt = DIAL.at(bb); rot = -(tgt + Math.round((-rot - tgt) / (Math.PI * 2)) * Math.PI * 2); } svg.classList.add('snap'); place(); };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  frac = BOOKS[book].c > 1 ? (ch - 0.5) / BOOKS[book].c : 0;
  requestAnimationFrame(layout); setTimeout(layout, 60);
  window.onresize = layout;
  return stage;
}

function chapterRing(m) {
  const s = sv('svg', { viewBox: '0 0 340 340', class: 'chart ring', role: 'img', 'aria-label': 'Chapters circle: 1,189 chapters in Bible order. Touch a book to see its chapters read.' });
  const R = 128, GAPU = 2, SILENT = 16, unit = 2 * Math.PI / (CHAPTERS + 66 * GAPU + 2 * SILENT); // and the same space again between Revelation and Genesis // SILENT: the 400 years between Malachi and Matthew
  const pt = (a, r = R) => (170 + r * Math.cos(a - Math.PI / 2)).toFixed(2) + ' ' + (170 + r * Math.sin(a - Math.PI / 2)).toFixed(2);
  const arc = (a1, a2, col, w = 22, r = R) => sv('path', { d: 'M' + pt(a1, r) + ' A' + r + ' ' + r + ' 0 ' + (a2 - a1 > Math.PI ? 1 : 0) + ' 1 ' + pt(a2, r), stroke: col, 'stroke-width': w, fill: 'none' });
  let pos = 0, read = 0, memd = 0; const span = [];
  for (const b of BOOKS) {
    let st = chState(m, b.n, 1), from = 0, br = 0;
    for (let c = 1; c <= b.c + 1; c++) {
      const k = c <= b.c ? chState(m, b.n, c) : -1;
      if (c <= b.c) { if (k >= 1) { read++; br++; } if (k === 2) memd++; }
      if (c > 1 && k !== st) { s.append(arc((pos + from) * unit, (pos + c - 1) * unit, stateCol(st))); st = k; from = c - 1; }
    }
    span.push({ b, a1: (pos - GAPU / 2) * unit, a2: (pos + b.c + GAPU / 2) * unit, s1: pos * unit, s2: (pos + b.c) * unit, r: br });
    pos += b.c + GAPU + (b.n === 'Malachi' ? SILENT : 0);
  }
  const hl = sv('g', {}); s.append(hl);
  const tx = (y, t, cls) => { const n = sv('text', { x: 170, y, 'text-anchor': 'middle', class: cls }); n.textContent = t; s.append(n); return n; };
  const t1 = tx(166, num(read), 'ringbig'), t2 = tx(190, 'chapters read', 'ringsm'), t3 = tx(208, num(memd) + ' with a memorized verse', 'ringsm');
  const showAll = () => { hl.replaceChildren(); t1.textContent = num(read); t2.textContent = 'chapters read'; t3.textContent = num(memd) + ' with a memorized verse'; };
  let cur = null;
  const at = e => { // which book is under the finger (any distance from the centre counts)
    const r = s.getBoundingClientRect(); let a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) + Math.PI / 2;
    a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return span.find(x => a >= x.a1 && a < x.a2) || null;
  };
  const show = x => {
    if (!x || x === cur) return; cur = x; tick();
    hl.replaceChildren(arc(x.s1, x.s2, '#505A4B', 4, R + 18));
    t1.textContent = x.r + ' of ' + x.b.c; t2.textContent = x.b.n; t3.textContent = x.r === x.b.c ? 'every chapter read' : 'chapters read';
  };
  const box = el('div', { class: 'chartbtn ringbox' }, s);
  box.addEventListener('pointerdown', e => { try { box.setPointerCapture(e.pointerId); } catch { } show(at(e)); });
  box.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') show(at(e)); });
  const off = () => { cur = null; setTimeout(() => { if (!cur) showAll(); }, 1800); }; // the book stays up a moment after you let go
  box.addEventListener('pointerup', off); box.addEventListener('pointercancel', off);
  return box;
}
const legend = () => el('div', { class: 'legend' }, [['or', 'Memorized'], ['ol', 'Read'], ['pl', 'Unread']].map(([c, t]) => el('span', {}, el('i', { class: 'sw-' + c }), t)));

// ---------- layout pieces ----------
let lastView = null;
const TABS = [['mem', 'Memorize'], ['lib', 'Library'], ['pray', 'Prayer'], ['cal', 'Calendar'], ['stats', 'Stats']];
const TAB_OF = { serm: 'cal', sermEdit: 'cal', kid: 'mem', memd: 'mem', test: 'mem', wheel: 'mem', quiz: 'mem', mem: 'mem', read: 'mem', review: 'mem', favs: 'mem', lists: 'mem', set: 'mem', books: 'stats', book: 'stats', chap: 'stats', lib: 'lib', libEdit: 'lib', libImport: 'lib', pray: 'pray', req: 'pray', cal: 'cal', stats: 'stats' };
function go(v, a = null) { if (['lib', 'pray', 'cal'].includes(v) && TAB_OF[view] !== TAB_OF[v]) pageAnim = v; // opening one of these tabs plays its opening
  if ((v === 'stats' || v === 'serm') && view !== v && view !== 'sermEdit') statsAnim = true; if (v === 'mem' && view !== 'mem') { wheelGrown = 0; introAt = 0; introFull = false; } /* the Memorize page plays its opening every time you come to it */ if (v !== 'test') testRes = null; view = v; arg = a; menu = false; revShown = false; addOpen = false; render(); window.scrollTo(0, 0); }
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
  imgGen++;
  await loadTx(); await loadQuiz();
  const V = { test: testView, wheel: wheelView, quiz: quizView, mem: memView, read: readView, review: reviewView, books: booksView, book: bookView, chap: chapView, lib: libView, kid: kidView, memd: memdView, serm: sermView, sermEdit: sermEditView, libEdit: libEditView, libImport: libImportView, pray: prayView, req: reqView, cal: calView, stats: statsView, set: setView, lists: listsView, favs: favView }[view] || memView;
  const a = $('#app'); window.tickRead = null; window.onresize = null; window.railSync = null; window.readScroll = null;
  const root = V(); if (view !== lastView) root.classList.add('anim'); lastView = view;
  a.replaceChildren(root);
  if (pageAnim && pageAnim === view) { pageAnim = ''; requestAnimationFrame(() => pageIntro(root)); }
  a.append(el('div', { class: 'topfade', 'aria-hidden': 'true' }));
  if (view !== 'read') a.append(el('button', { class: 'totop', 'aria-label': 'Back to top', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, icon('up', 20))); // the reading page has its own button at the bottom
  a.append(el('button', { class: 'menu' + (menu ? ' on' : ''), 'aria-label': 'Menu', 'aria-expanded': menu ? 'true' : 'false', onclick: () => { menu = !menu; render(); } }, icon('dots', 22)));
  if (menu) {
    const L = getList(S.list), due = dueReviews().length;
    a.append(el('div', { class: 'scrim', onclick: () => { menu = false; render(); } }), el('div', { class: 'sheet', role: 'menu' }, el('div', { class: 'top' }, el('span', {}, 'Menu')),
      [['set', 'Settings', 'Translation, lists, backup'], ['lists', 'Memory list', L ? L.name : 'None'], ['favs', 'Favorites', Object.keys(S.fav).length + ' saved'], ['review', 'Review', due + ' due']]
        .map(([k, n, meta]) => el('button', { role: 'menuitem', class: 'mrow', onclick: () => go(k) }, el('span', { class: 'h s22' }, n), el('span', { class: 'l' }, meta)))));
  }
  const nav = el('nav', {}, TABS.map(([k, n]) => el('button', { class: TAB_OF[view] === k ? 'on' : '', 'aria-current': TAB_OF[view] === k ? 'page' : null, onclick: () => go(k) }, icon(k), el('span', {}, n))));
  a.append(nav);
  if (lastTab && lastTab !== TAB_OF[view] && !matchMedia('(prefers-reduced-motion: reduce)').matches) // switching tabs: the chosen tab's icon draws itself
    nav.querySelectorAll('button.on svg path').forEach(p => { p.setAttribute('pathLength', '1'); p.style.strokeDasharray = '1'; p.style.animation = 'draw .9s ease-out backwards'; });
  if (lastTab && lastTab !== 'pray' && TAB_OF[view] === 'pray') { const f = nav.querySelector('button.on svg'); if (f) f.classList.add('flicker'); } // the flame flickers once it has caught
  lastTab = TAB_OF[view];
}

// ---------- listen, fading words, backup ----------
// The phone's own voices. iPhones come with plain ones; the much better "Enhanced" and "Premium"
// voices are a free download in iPhone Settings, and the app picks them up automatically.
const voiceList = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter(v => /^en(-|_|$)/i.test(v.lang));
const voiceScore = v => (/premium/i.test(v.name) ? 40 : /enhanced|neural|natural/i.test(v.name) ? 30 : 0) + (/^(ava|zoe|evan|nathan|noelle|samantha|allison|susan|tom|daniel|serena|karen|joelle|google us english)/i.test(v.name) ? 6 : 0) + (/en[-_]us/i.test(v.lang) ? 3 : 0) + (v.localService ? 1 : 0);
function bestVoice() { const L = voiceList(); return L.find(v => v.name === S.ui.voice) || L.slice().sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null; }
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { if (view === 'set') render(); }; // voice names arrive a moment after the app opens
function speak(text) {
  const ss = window.speechSynthesis; if (ss.speaking) { ss.cancel(); return; }
  const u2 = new SpeechSynthesisUtterance(text), v = bestVoice(); if (v) { u2.voice = v; u2.lang = v.lang; } else u2.lang = 'en-US';
  u2.rate = S.ui.rate || 0.92; ss.speak(u2);
}
function speakBtn(text) { // the phone reads the verse aloud
  if (!('speechSynthesis' in window) || !text) return null;
  return el('button', { class: 'iconbtn spk', 'aria-label': 'Listen to the verse', onclick: () => speak(text) }, icon('spk', 20));
}
let fadeShow = false;
function fadedVerse(ref, text, frac) { // hide a steady share of the words; tap to see them all
  const words = text.split(/(\s+)/), idx = [];
  words.forEach((w, i) => { if (w.trim()) idx.push(i); });
  const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const hide = new Set(idx.slice().sort((a, b) => hash(ref + a) - hash(ref + b)).slice(0, Math.round(idx.length * frac)));
  const box = el('div', { class: 'v fade' + (fadeShow ? ' show' : ''), role: 'button', tabindex: '0', 'aria-label': 'Verse with some words hidden. Tap to show all words.', onclick: () => { fadeShow = !fadeShow; box.classList.toggle('show', fadeShow); } },
    words.map((w, i) => hide.has(i) ? el('span', { class: 'fw' }, w) : w));
  return box;
}
function exportBackup() {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ ...S, photos: PH })], { type: 'application/json' })), download: 'logos-memory-backup-' + today() + '.json' });
  document.body.append(a); a.click(); a.remove(); S.bk = today(); save();
}
function backupNudge() { // about once a month, a reminder that everything lives only on this phone
  const t = today(), has = S.books.length || Object.keys(S.pray.log).length || Object.keys(S.done).length;
  if (!has || (S.bk && diff(t, S.bk) < 30) || (S.bkLater && S.bkLater > t)) return null;
  return el('div', { class: 'nudge' }, el('div', { class: 'l' }, 'Back up your data'),
    el('p', { class: 'sm' }, (S.bk ? 'Last backup ' + diff(t, S.bk) + ' days ago. ' : 'No backup yet. ') + 'Everything is saved only on this phone. Save a backup file to Files or iCloud.'),
    el('div', { class: 'pair' }, el('button', { class: 'btn', onclick: () => { exportBackup(); render(); } }, 'BACK UP NOW'), el('button', { class: 'ghost', onclick: () => { S.bkLater = addDays(t, 7); save(); render(); } }, 'LATER')));
}
// ---------- your children's verses of the week (a new one every Sunday), as many children as you like ----------
const sunOf = d => addDays(d, -new Date(d + 'T12:00:00').getDay());
const kidNow = kd => kd.wk.length ? kd.wk[kd.wk.length - 1] : null;
const kidHide = {};
function kidCard(kd) {
  const k = kidNow(kd), sun = sunOf(today()), who = kd.name || 'Your child', fresh = k && k.sun >= sun;
  const box = el('div', { class: 'outline kid' }, el('div', { class: 'row' }, el('span', { class: 'l' }, who + '’s verse' + (k ? ' · week of ' + nice(k.sun) : '')), linkBtn(fresh ? 'CHANGE' : 'NEW VERSE', () => go('kid', kd.id))));
  if (!k) { box.append(el('p', { class: 'sm' }, 'Add the verse ' + who + ' is learning this week.'), el('button', { class: 'ghost', onclick: () => go('kid', kd.id) }, 'ADD THIS WEEK’S VERSE')); return box; }
  const p = parse(k.ref), vt = p ? refText(p) : '', hid = !!kidHide[kd.id];
  if (!fresh) box.append(el('p', { class: 'sm' }, 'It’s a new week. Add this Sunday’s verse when you have it.'));
  box.append(el('div', { class: 'row' }, el('div', { class: 'h s22' }, k.ref), speakBtn(vt)),
    vt ? (hid ? fadedVerse(k.ref, vt, 0.6) : el('div', { class: 'v' }, vt)) : null,
    el('button', { class: 'ghost', onclick: () => { kidHide[kd.id] = !hid; fadeShow = false; render(); } }, hid ? 'SHOW ALL WORDS' : 'PRACTICE TOGETHER: HIDE SOME WORDS'));
  return box;
}
function kidsBlock() { // one card per child, and a way to add another
  if (!S.kids.length) return el('div', { class: 'outline kid' }, el('div', { class: 'l' }, 'Your children’s verses'),
    el('p', { class: 'sm' }, 'Add the verse each of your children is learning this week, and help them memorize it too.'), el('button', { class: 'ghost', onclick: () => go('kid', 'new') }, 'ADD A CHILD'));
  return el('div', {}, S.kids.map(kidCard), el('button', { class: 'link addkid', onclick: () => go('kid', 'new') }, '+ ADD ANOTHER CHILD'));
}
function kidView() {
  const t = today(), sun = sunOf(t), isNew = arg === 'new' || !S.kids.find(k => k.id === arg), kd = isNew ? { id: uid(), name: '', wk: [] } : S.kids.find(k => k.id === arg);
  const k = kidNow(kd), p0 = k && k.sun >= sun ? parse(k.ref) : null;
  const name = el('input', { class: 'in', maxlength: 40, placeholder: 'Child’s name', value: kd.name });
  const dl = el('datalist', { id: 'bookl' }, BOOKS.map(b => el('option', { value: b.n })));
  const bk = el('input', { class: 'in', list: 'bookl', placeholder: 'Type a book, e.g. Psalms', value: p0 ? p0.b : '', autocomplete: 'off' });
  const ch = el('select', { class: 'in' }), v1 = el('select', { class: 'in' }), v2 = el('select', { class: 'in' }), pv = el('div', { class: 'v kidpv' });
  const bookName = () => { const q = bk.value.trim().toLowerCase(); return q ? (BOOKS.find(b => b.n.toLowerCase() === q) || BOOKS.find(b => b.n.toLowerCase().startsWith(q)) || {}).n : undefined; };
  const nv = (b, c) => { const t2 = b && chapterText(b, c); return t2 ? Math.max(...Object.keys(t2).map(Number)) : 0; };
  const opts = (sel, from, to, keep) => { sel.replaceChildren(...Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => el('option', { value: String(from + i) }, String(from + i)))); if (keep && keep >= from && keep <= to) sel.value = String(keep); };
  const show = () => { const b = bookName(); if (!b || !v1.value) { pv.textContent = ''; return; } pv.textContent = refText({ b, c: +ch.value, v1: +v1.value, v2: Math.max(+v1.value, +v2.value) }) || ''; };
  const fillV = keep => { const b = bookName(), n = nv(b, +ch.value); opts(v1, 1, n, keep && keep[0]); opts(v2, +v1.value || 1, n, keep && keep[1]); show(); };
  const fillC = keep => { const b = bookName(); opts(ch, 1, b ? BOOK[b].c : 0, keep && keep.c); fillV(keep && [keep.v1, keep.v2]); };
  bk.oninput = () => fillC(); ch.onchange = () => fillV(); v1.onchange = () => { opts(v2, +v1.value, nv(bookName(), +ch.value)); show(); }; v2.onchange = show;
  fillC(p0);
  const saveIt = () => {
    const nm = name.value.trim().slice(0, 40), b = bookName();
    if (!nm) { alert('Add your child’s name.'); return; }
    kd.name = nm;
    if (b && v1.value) {
      const a = +v1.value, z = Math.max(a, +v2.value), ref = b + ' ' + ch.value + ':' + a + (z > a ? '-' + z : '');
      if (kd.wk.length && kd.wk[kd.wk.length - 1].sun === sun) kd.wk[kd.wk.length - 1].ref = ref; else kd.wk.push({ ref, sun });
    }
    if (isNew) S.kids.push(kd);
    save(); go('mem');
  };
  return el('div', {}, hdr('Memorize', linkBtn('BACK', () => go('mem'))), el('h1', {}, isNew ? 'Add a child' : (kd.name || 'Your child') + '’s verse'), dl,
    fld('Child', name), fld('Book', bk), el('div', { class: 'pair' }, fld('Chapter', ch), fld('Verse', v1)), fld('Through verse (optional)', v2), pv,
    el('button', { class: 'btn', onclick: saveIt }, 'SAVE FOR THE WEEK OF ' + nice(sun).toUpperCase()),
    kd.wk.length ? el('div', { class: 'l sec' }, 'Past verses') : null,
    kd.wk.slice().reverse().map(w => memRow(w.ref, 'Week of ' + nice(w.sun))),
    isNew ? null : el('button', { class: 'ghost mt', onclick: () => { if (confirm('Remove ' + (kd.name || 'this child') + ' and their verses?')) { S.kids = S.kids.filter(x => x !== kd); save(); go('mem'); } } }, 'REMOVE CHILD'));
}
// ---------- every verse you've memorized: tap one to read it again ----------
const memOpen = {};
function memRow(ref, note) {
  const p = parse(ref), key = ref + '|' + note, open = !!memOpen[key], vt = p ? refText(p) : '';
  return el('div', { class: 'mrow2' + (open ? ' open' : '') },
    el('button', { class: 'mhead', 'aria-expanded': open ? 'true' : 'false', onclick: () => { memOpen[key] = !open; render(); } }, el('span', { class: 'grow' }, el('span', { class: 'h s16 blk2' }, ref), el('span', { class: 'sm blk2' }, note)), el('span', { class: 'chev' }, open ? '−' : '+')),
    open ? el('div', { class: 'mbody' }, el('div', { class: 'v' }, vt || 'Text not loaded.'), el('div', { class: 'vact' }, speakBtn(vt))) : null);
}
let memSort = 'recent';
function memdView() {
  const all = Object.entries(S.done), order = r => { const p = parse(r); return p ? BOOK[p.b].i * 1e6 + p.c * 1e3 + p.v1 : 0; };
  all.sort(memSort === 'recent' ? (a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0) : (a, b) => order(a[0]) - order(b[0]));
  return el('div', {}, hdr('Memorize', linkBtn('BACK', () => go('mem'))), el('h1', {}, 'My verses'),
    el('div', { class: 'l' }, all.length + ' memorized · tap one to read it again'),
    seg([['recent', 'Newest first'], ['bible', 'Bible order']], memSort, k => { memSort = k; render(); }),
    all.length ? all.map(([r, d]) => memRow(r, 'Memorized ' + nice(d))) : el('p', { class: 'sm' }, 'Verses you memorize will collect here.'));
}
// ---------- Memorize ----------
let lastTab = '', introAt = 0, introFull = true; // full = first open: the tab icons and menu dots animate too
function typeIn(n, start, dur) { // one text node, letter by letter (9 ms a letter unless a duration is given)
  const full = n.nodeValue, t0 = performance.now(), per = dur ? dur / Math.max(1, full.length) : 9; n.nodeValue = '';
  const step = now => { const k = Math.max(0, Math.floor((now - t0 - start) / per)); n.nodeValue = full.slice(0, k); if (k < full.length && n.isConnected) requestAnimationFrame(step); else n.nodeValue = full; };
  requestAnimationFrame(step);
}
function typeJobs(nodes, at0) { // long passages (like the chapter summary) type about 8 lines at once
  const jobs = []; let at = at0;
  for (const n of nodes) {
    const s = n.nodeValue;
    if (s.length > 240) { // split into 8 pieces at word breaks, all typing together
      const parts = [], size = Math.ceil(s.length / 8); let i = 0;
      while (i < s.length) { let j = Math.min(s.length, i + size); while (j < s.length && s[j] !== ' ') j++; parts.push(s.slice(i, j)); i = j; }
      const spans = parts.map(p => { const t = document.createTextNode(p); return t; });
      n.replaceWith(...spans);
      const dur = Math.min(700, size * 9);
      spans.forEach(t => jobs.push({ n: t, start: at, dur }));
      at += dur;
    } else { const dur = Math.min(400, s.length * 9); jobs.push({ n, start: at, dur }); at += dur; }
  }
  return jobs;
}
function intro(w) { // first open: the boxes below the wheel rise in, and every word types itself out, quickly
  if (!w.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const allJobs = [];
  [...w.children].forEach((ch, i) => {
    if (ch.classList.contains('wstage')) return;
    const delay = 250 + i * 140; ch.style.animation = 'rise .5s ease-out ' + delay + 'ms backwards';
    const tw = document.createTreeWalker(ch, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('svg,.cnt') ? NodeFilter.FILTER_REJECT : n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    allJobs.push(...typeJobs(nodes, delay));
  });
  // everything finishes typing within 3 seconds
  const end = Math.max(1, ...allJobs.map(j => j.start + j.dur)), f = Math.min(1, 3000 / end);
  allJobs.forEach(j => typeIn(j.n, j.start * f, j.dur * f));
  // verses memorized counts up from 0
  const vc = w.querySelector('.cnt .o'), goal = mem().v;
  if (vc && goal > 0) {
    const t0 = performance.now(), f = v => { const s = String(Math.min(v, 99999)).padStart(5, '0'); return s.slice(0, 2) + ',' + s.slice(2); };
    vc.textContent = f(0);
    const step = now => { const t = Math.min(1, Math.max(0, (now - t0 - 300) / 1400)); vc.textContent = f(Math.round(goal * (1 - Math.pow(1 - t, 3)))); if (t < 1 && vc.isConnected) requestAnimationFrame(step); else vc.textContent = f(goal); };
    requestAnimationFrame(step);
  }
  if (!introFull) { w.querySelectorAll('.winfo > div').forEach((d, i) => { d.style.animation = 'fadein .6s ease-out ' + (900 + i * 120) + 'ms backwards'; }); return; }
  // the tab bar: icons draw themselves, labels type in
  const nav = document.querySelector('#app > nav');
  if (nav) [...nav.children].forEach((btn, i) => {
    const d0 = 200 + i * 120;
    btn.querySelectorAll('svg path').forEach(p => { p.setAttribute('pathLength', '1'); p.style.strokeDasharray = '1'; p.style.animation = 'draw 1.1s ease-out ' + d0 + 'ms backwards'; });
    const sp = btn.querySelector('span'); if (sp && sp.firstChild) typeIn(sp.firstChild, d0 + 300);
  });
  // the 9-dot menu: each dot grows to full size
  document.querySelectorAll('#app > .menu svg circle').forEach((c, i) => { c.style.animation = 'dotin .45s cubic-bezier(.3,1.4,.5,1) ' + (150 + i * 45) + 'ms backwards'; });
  // the wheel's own name and chapter type in too
  w.querySelectorAll('.winfo > div').forEach((d, i) => { d.style.animation = 'fadein .6s ease-out ' + (900 + i * 120) + 'ms backwards'; });
}
function counter(m) {
  const n = String(Math.min(m.v, 99999)).padStart(5, '0');
  return el('div', { class: 'cnt', 'aria-label': m.v + ' of ' + num(TOTAL) + ' verses memorized' }, el('span', { class: 'o' }, n.slice(0, 2) + ',' + n.slice(2)), el('span', { class: 'm' }, ' / ' + num(TOTAL)));
}
function memView() {
  const m = mem(), c = S.cur, t = today(), p = c && parse(c.ref), L = getList(S.list), box = el('div', { class: 'card' }), due = dueReviews();
  const w = el('div', {}, hdr('Logos Memory', S.tr.toUpperCase()), el('div', { class: 'l mt' }, 'Verses memorized'), counter(m), (() => {
    if (!memWheel) { const q = S.cur && parse(S.cur.ref); memWheel = { book: q ? BOOK[q.b].i : 0, ch: q ? q.c : 1, from: 'mem' }; }
    return wheelStage(memWheel, null, true);
  })(), legend(), box);
  if (!introAt || performance.now() - introAt < 600) { if (!introAt) introAt = performance.now(); requestAnimationFrame(() => intro(w)); }
  if (!c || !p) {
    const nx = nextFor(L, m);
    box.append(el('div', { class: 'l' }, L ? L.name : 'No list chosen'), el('div', { class: 'h' }, nx ? (L.kind ? 'Next verse: random pick' : nx) : L && L.kind && !TX[S.tr] ? 'Bible text not loaded' : L ? 'List complete' : 'Choose a list'));
    if (L && !L.kind) { const pr = progress(L, m); box.append(el('p', { class: 'sm' }, pr.d + ' of ' + pr.t + ' memorized. One new entry every 3 days.')); }
    if (nx) box.append(el('button', { class: 'btn', onclick: () => { if (L.kind) S.picks[L.id] = (S.picks[L.id] || 0) + 1; S.cur = { ref: nx, start: t, len: 3, rev: '', list: L.id }; save(); render(); } }, 'BEGIN NEXT VERSE'));
    else box.append(el('button', { class: 'btn', onclick: () => go('lists') }, 'CHOOSE A LIST'));
  } else {
    const d = diff(t, c.start) + 1, fin = d > c.len, span = p.v2 - p.v1 + 1;
    const vt = c.rev === t ? refText(p) : '';
    box.append(el('div', { class: 'row' }, el('div', { class: 'l' }, fin ? 'Cycle finished' : 'Today · Day ' + d + ' of ' + c.len), el('span', { class: 'row gap0' }, vt ? speakBtn(vt) : null, heartBtn(c.ref))), el('div', { class: 'h' }, c.ref));
    if (c.rev === t) {
      const frac = S.ui.fade ? Math.min(0.7, (d - 1) * 0.3) : 0; // day 1 all words, day 2 about a third hidden, day 3 more, then most
      box.append(vt ? (frac ? fadedVerse(c.ref, vt, frac) : el('div', { class: 'v' }, vt)) : el('div', { class: 'v' }, 'Text file missing.'));
      if (vt && frac) box.append(el('p', { class: 'sm' }, 'Some words are faded to help you recall them. Tap the verse to see every word.'));
    }
    else box.append(el('p', { class: 'sm' }, 'Read the whole chapter first. The verse unlocks after 5 minutes of reading.'), el('button', { class: 'btn', onclick: () => go('read') }, 'READ CHAPTER'));
    if (span > 1 && c.len < 9 && !fin) box.append(el('div', { class: 'div' }), el('div', { class: 'l' }, 'Multi-verse passage · ' + span + ' verses'),
      el('div', { class: 'pair' }, [1, 2].map(k => el('button', { class: 'ghost', onclick: () => { c.len = Math.min(9, c.len + k); save(); render(); } }, 'EXTEND +' + k + ' DAY' + (k > 1 ? 'S' : '')))));
    if (fin) box.append(el('div', { class: 'div' }), ...[quizLine(p)].flat(),
      el('button', { class: 'btn', onclick: () => go('test', { ref: c.ref, mode: 'memorize' }) }, 'TEST YOURSELF'),
      el('p', { class: 'sm' }, 'Say or type it from memory. ' + S.ui.pass + '% of the words right marks it memorized.'));
    w.append(el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Chapters'), el('div', { class: 'h s22' }, p.b + ' ' + p.c),
      henryBox(p.b, p.c)));
  }
  w.append(kidsBlock());
  const nb = backupNudge(); if (nb) w.append(nb);
  if (due.length) w.append(el('div', { class: 'duebar' }, el('div', {}, el('div', { class: 'l dk' }, 'Due for review'), el('div', { class: 'h s22' }, due.length + ' verse' + (due.length > 1 ? 's' : ''))), el('button', { class: 'blk', onclick: () => go('review') }, 'START')));
  w.append(el('button', { class: 'ghost mt myv', onclick: () => go('memd') }, 'MY MEMORIZED VERSES (' + Object.keys(S.done).length + ')'));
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
  const tmBar = el('i', {}), tmWrap = el('div', { class: 'timerwrap' }, tm, el('span', { class: 'tbar' }, tmBar));
  // as you scroll, the timer follows you and shrinks to half size in the top-left corner
  window.readScroll = () => { const k = Math.min(1, Math.max(0, (window.scrollY - 40) / 160)); tmWrap.style.setProperty('--k', k.toFixed(3)); tmWrap.classList.toggle('mini', k > 0.02); };
  requestAnimationFrame(window.readScroll);
  window.tickRead = () => { const s = S.rd[t] || 0; tm.textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60); tmBar.style.width = Math.min(100, s / GOAL * 100) + '%'; tmWrap.classList.toggle('done', s >= GOAL); rv.disabled = s < GOAL; rv.textContent = s < GOAL ? 'REVEAL MY VERSE (UNLOCKS AT 5:00)' : 'REVEAL MY VERSE'; };
  window.tickRead();
  return el('div', {}, hdr(d > c.len ? 'Cycle finished' : 'Day ' + d + ' of ' + c.len, p.b + ' ' + p.c + '.'), el('h1', {}, p.b + ' ' + p.c), tmWrap,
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
    revShown ? el('div', { class: 'vbox' }, refText(p) || 'Text file missing.', el('div', { class: 'vact' }, speakBtn(refText(p)))) : el('div', { class: 'hidebox' }, 'Verse hidden'),
    el('p', { class: 'l' }, (r.last ? 'Last reviewed ' + nice(r.last) + ' · ' : '') + 'Review ' + (r.st + 1) + ' of 5 (' + STEP_NAMES[r.st] + ')'));
  const grade = ok => { const st = ok ? Math.min(4, r.st + 1) : Math.max(0, r.st - 1); S.rv[ref] = { st, due: addDays(today(), STEPS[st]), last: today() }; S.rvc[ok ? 'k' : 'h']++; save(); revShown = false; render(); };
  w.append(el('div', { class: 'stick' }, revShown ? el('div', { class: 'pair' }, el('button', { class: 'btn dark', onclick: () => grade(true) }, 'I KNEW IT'), el('button', { class: 'btn or', onclick: () => grade(false) }, 'NEEDED HELP'))
    : el('div', {}, el('button', { class: 'btn', onclick: () => go('test', { ref, mode: 'review', back: 'review' }) }, 'TEST YOURSELF'), el('button', { class: 'ghost', onclick: () => { revShown = true; render(); } }, 'JUST SHOW THE VERSE'))));
  return w;
}

// ---------- Recite or type test ----------
const words = t => String(t).toLowerCase().replace(/[‘’']/g, '').replace(/[^a-z0-9\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
function scoreWords(target, said) { // longest common run of words, in order; returns per-word hits and a 0..1 score
  const T = words(target), A = words(said), n = T.length, mm = A.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(mm + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = mm - 1; j >= 0; j--) L[i][j] = T[i] === A[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hit = new Array(n).fill(false); let i = 0, j = 0;
  while (i < n && j < mm) { if (T[i] === A[j]) { hit[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return { T, hit, score: n ? L[0][0] / n : 0 };
}
let testRes = null, rec = null;
function passTest(ref, mode) {
  const t = today(), p = parse(ref);
  if (mode === 'memorize') { S.done[ref] = t; S.rv[ref] = { st: 0, due: addDays(t, STEPS[0]), last: t }; S.chRead[p.b + ' ' + p.c] = 1; if (S.cur && S.cur.ref === ref) S.cur = null; }
  else { const r = S.rv[ref] || { st: 0 }, st = Math.min(4, r.st + 1); S.rv[ref] = { st, due: addDays(t, STEPS[st]), last: t }; S.rvc.k++; }
  save();
}
function testView() {
  const { ref, mode } = arg || {}, p = ref && parse(ref); if (!p) return memView();
  const target = refText(p), backTo = arg.back || 'mem';
  const ta = el('textarea', { class: 'in', rows: 6, placeholder: 'Type the verse from memory…', 'aria-label': 'Your answer', autocapitalize: 'off', spellcheck: 'false' });
  if (testRes && testRes.said) ta.value = testRes.said;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micB = SR ? el('button', { class: 'ghost', onclick: () => {
    if (rec) { rec.stop(); return; }
    try {
      rec = new SR(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true;
      const base = ta.value ? ta.value + ' ' : '';
      rec.onresult = e => { let s = ''; for (const r of e.results) s += r[0].transcript + ' '; ta.value = base + s.trim(); };
      rec.onend = () => { rec = null; micB.textContent = 'RECITE OUT LOUD'; micB.classList.remove('live'); };
      rec.onerror = () => { rec = null; micB.textContent = 'RECITE OUT LOUD'; micB.classList.remove('live'); };
      rec.start(); micB.textContent = 'LISTENING… TAP TO STOP'; micB.classList.add('live');
    } catch { rec = null; alert('Speech input is not available here. Type the verse instead.'); }
  } }, 'RECITE OUT LOUD') : null;
  const w = el('div', {}, hdr(mode === 'pop' ? 'Pop quiz' : mode === 'review' ? 'Review test' : 'Memory test', linkBtn('BACK', () => { testRes = null; if (rec) rec.stop(); go(backTo); })),
    el('h1', { class: 'ref' }, ref), el('div', { class: 'l' }, 'From memory, ' + (SR ? 'say it or type it' : 'type it') + '. Punctuation and capitals don’t count.'));
  if (!target) { w.append(el('p', {}, 'The Bible text is not loaded, so this verse cannot be checked.')); return w; }
  if (testRes) {
    const r = testRes, pct = Math.round(r.score * 100), ok = pct >= S.ui.pass;
    w.append(el('div', { class: 'score' + (ok ? ' ok' : '') }, el('span', { class: 'big' }, pct + '%'), el('span', { class: 'l' }, ok ? 'Passed' : 'Needs ' + S.ui.pass + '%')),
      el('p', { class: 'diff' }, r.T.map((x, i) => el('span', { class: r.hit[i] ? 'hit' : 'miss' }, x + ' '))),
      el('p', { class: 'l' }, 'Underlined orange words were missed or out of order.'));
    if (ok) {
      if (!r.saved) { passTest(ref, mode); r.saved = true; }
      w.append(el('p', {}, mode === 'memorize' ? 'Marked memorized. It comes back for review in 1 week.' : 'Nice. Its next review moves further out.'),
        el('button', { class: 'btn', onclick: () => { testRes = null; go(backTo === 'review' ? 'review' : 'mem'); } }, 'DONE'));
    } else {
      w.append(el('button', { class: 'btn', onclick: () => { testRes = null; render(); } }, 'TRY AGAIN'));
      if (mode !== 'memorize') w.append(el('button', { class: 'ghost', onclick: () => { const r0 = S.rv[ref] || { st: 0 }, st = Math.max(0, r0.st - 1); S.rv[ref] = { st, due: addDays(today(), STEPS[st]), last: today() }; S.rvc.h++; save(); testRes = null; go(backTo); } }, 'I NEED MORE PRACTICE'));
    }
    return w;
  }
  w.append(ta, micB, el('button', { class: 'btn', onclick: () => { if (rec) rec.stop(); const said = ta.value.trim(); if (!said) return; testRes = Object.assign(scoreWords(target, said), { said }); render(); } }, 'CHECK'),
    SR ? el('p', { class: 'l mt' }, 'Speech is turned into text by your phone’s speech service, which may send audio to Apple or Google.') : null);
  return w;
}
function maybePopQuiz() { // now and then, on opening the app, ask for an older memorized verse
  const f = S.ui.popf, refs = Object.keys(S.done); if (f === 'off' || !refs.length || menu || view !== 'mem') return;
  const hours = (Date.now() - (S.pop || 0)) / 36e5; if (hours < 20 || (f === 'some' && Math.random() < 0.5)) return;
  S.pop = Date.now(); save();
  const ref = refs.sort((a, b) => ((S.rv[a] || {}).last || '') < ((S.rv[b] || {}).last || '') ? -1 : 1)[Math.floor(Math.random() * Math.min(3, refs.length))];
  const close = () => box.remove();
  const box = el('div', { class: 'popq', role: 'dialog', 'aria-label': 'Pop quiz' },
    el('div', { class: 'popcard' }, el('div', { class: 'l' }, 'Pop quiz'), el('div', { class: 'h s22' }, ref), el('p', { class: 'sm' }, 'Can you still say it from memory?'),
      el('button', { class: 'btn', onclick: () => { close(); go('test', { ref, mode: 'pop' }); } }, 'TEST ME'), el('button', { class: 'ghost', onclick: close }, 'LATER')));
  document.body.append(box);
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
// Matthew Henry's own opening words for each chapter (public domain, from CCEL), shown unedited:
// the first five sentences, and "See more" for the rest of his introduction.
const HB = {}, mhOpen = {}, BD = {};
// one file per book (data/books/<Book>.json) holds its quiz questions and Henry's chapter introductions
const bookData = b => BD[b] || (BD[b] = jget('data/books/' + b.replace(/ /g, '_') + '.json').catch(e => { delete BD[b]; throw e; }));
function loadHenry(b) {
  if (HB[b] !== undefined) return; HB[b] = null;
  bookData(b).then(d => { HB[b] = d && typeof d.henry === 'object' ? d.henry : false; render(); }).catch(() => { HB[b] = false; render(); });
}
function henryBox(b, c) {
  loadHenry(b); const k = b + ' ' + c, d = HB[b], e = d && d[k];
  const w = el('div', { class: 'mh' }, el('div', { class: 'l' }, 'Matthew Henry · chapter summary'));
  if (d === null) return w.append(el('p', { class: 'sm' }, 'Loading…')), w;
  if (!e) return w.append(el('p', { class: 'sm' }, 'No summary.')), w;
  const more = e.r ? e.r.split('\n\n') : [];
  w.append(el('p', { class: 'mhtxt' }, e.f + (mhOpen[k] && more[0] ? ' ' + more[0] : ''))); // the rest picks up mid-paragraph
  if (e.r) {
    if (mhOpen[k]) more.slice(1).forEach(t => w.append(el('p', { class: 'mhtxt' }, t)));
    w.append(el('button', { class: 'link', onclick: () => { mhOpen[k] = !mhOpen[k]; render(); } }, mhOpen[k] ? 'SEE LESS' : 'SEE MORE'));
  }
  w.append(el('div', { class: 'sm mhsrc' }, 'Commentary on the Whole Bible (1706), via CCEL.'));
  return w;
}
function chapView() {
  const { b, c } = arg || {}; if (!BOOK[b]) return booksView();
  const k = b + ' ' + c, rd = !!S.chRead[k];
  const bk = arg.back, back = () => bk ? go(bk[0], bk[1]) : go('book', b), nav2 = n => go('chap', { b, c: n, back: bk });
  return el('div', {}, hdr(TR[S.tr], linkBtn('BACK', back)), el('h1', {}, k), el('div', { class: 'outline mhbox' }, henryBox(b, c)), chapterBody(chapterText(b, c)),
    el('button', { class: rd ? 'ghost' : 'btn', onclick: () => { if (rd) delete S.chRead[k]; else S.chRead[k] = 1; save(); render(); } }, rd ? 'MARKED READ · UNDO' : 'MARK CHAPTER READ'),
    el('div', { class: 'outline mt' }, el('div', { class: 'l' }, 'Chapter quiz'), ...[quizLine({ b, c }, ['chap', { b, c, back: bk }])].flat()),
    el('div', { class: 'pair mt' }, el('button', { class: 'ghost', disabled: c <= 1, onclick: () => nav2(c - 1) }, '‹ CHAPTER ' + (c - 1 || '')),
      el('button', { class: 'ghost', disabled: c >= BOOK[b].c, onclick: () => nav2(c + 1) }, 'CHAPTER ' + (c < BOOK[b].c ? c + 1 : '') + ' ›')));
}

// ---------- Calendar ----------
function calView() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + calOff);
  const y = d.getFullYear(), mo = d.getMonth(), g = el('div', { class: 'cal' });
  for (const x of 'SMTWTFS') g.append(el('div', { class: 'l nb' }, x));
  for (let i = 0; i < new Date(y, mo, 1).getDay(); i++) g.append(el('div', { class: 'nb' }));
  // each day has four bars: prayer, Bible, memorizing, book. Yellow for each one done; the whole day turns orange when all four are
  const bible = habDays('bible'), t = today();
  for (let i = 1; i <= new Date(y, mo + 1, 0).getDate(); i++) {
    const k = y + '-' + pad(mo + 1) + '-' + pad(i), q = [(S.pray.log[k] || 0) > 0, bible.has(k), (S.secs[k] || 0) >= GOAL, !!S.hab.book[k]], all = q.every(Boolean);
    g.append(el('div', { class: 'day4' + (all ? ' all' : '') + (k === t ? ' td' : '') + (k > t ? ' fut' : ''), 'aria-label': nice(k) + ': ' + (all ? 'all four done' : ['prayer', 'Bible', 'memorizing', 'book'].filter((_, j) => q[j]).join(', ') || 'nothing yet') },
      q.map(x => el('i', { class: x ? 'on' : '' })), el('span', {}, String(i))));
  }
  const c = S.cur, left = c ? c.len - diff(today(), c.start) : 0;
  return el('div', {}, hdr('Calendar', 'Streak ' + streak() + ' days'),
    el('div', { class: 'row' }, el('h1', {}, d.toLocaleString('en-US', { month: 'long', year: 'numeric' })),
      el('div', { class: 'row gap' }, el('button', { class: 'sq', 'aria-label': 'Previous month', onclick: () => { calOff--; render(); } }, '‹'), el('button', { class: 'sq', 'aria-label': 'Next month', disabled: calOff >= 0, onclick: () => { calOff++; render(); } }, '›'))),
    g, el('div', { class: 'calkey' }, el('div', { class: 'kbars' }, ['Prayer', 'Bible', 'Memorize', 'Book'].map(n => el('span', {}, el('i', {}), n))),
      el('div', { class: 'kall' }, el('i', { class: 'ombre' }), 'All four done')),
    (() => { const sy = S.serm.filter(x => x.date.startsWith(today().slice(0, 4))).length; return el('button', { class: 'sermbtn', onclick: () => go('serm') }, el('span', { class: 'grow' }, el('span', { class: 'l blk2' }, 'Sermon notes'), el('span', { class: 'h s18 blk2' }, sy + ' this year \u00b7 ' + S.serm.length + ' in all')), el('span', { class: 'chev' }, '\u203a')); })(),
    el('div', { class: 'card sm' }, c ? 'Verse cycle: ' + c.ref + (left > 0 ? ' ends in ' + left + ' day' + (left > 1 ? 's' : '') + '.' : ' is ready to mark memorized.') : 'No verse in progress. Start one on Memorize.'));
}

// ---------- Stats ----------
// ---------- daily habits: Bible reading (here or anywhere) and book reading (2+ chapters) ----------
const habDays = h => new Set(Object.keys(S.hab[h])); // only the days you check off: daily Bible reading outside the app, and book reading
const memDays = () => new Set(Object.entries(S.secs).filter(([, v]) => v >= GOAL).map(([d]) => d));
function streaks(set) { // current run (today, or up to yesterday if today isn't done yet) and the longest ever
  let cur = 0, d = today(); if (!set.has(d)) d = addDays(d, -1);
  while (set.has(d)) { cur++; d = addDays(d, -1); }
  let best = 0, run = 0, prev = '';
  for (const x of [...set].sort()) { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  return { cur, best };
}
let habDate = '', habChart = 'bible';
function habitsBox() {
  const t = today(), d = isD(habDate) ? habDate : t;
  const row = (h, name, note) => {
    const on = !!S.hab[h][d], auto = false;
    return el('button', { class: 'habit' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: () => { if (auto) return; if (S.hab[h][d]) delete S.hab[h][d]; else S.hab[h][d] = 1; save(); tick(); render(); } },
      el('span', { class: 'hbox' }, on ? '\u2713' : ''), el('span', { class: 'grow' }, el('span', { class: 'h s16 blk2' }, name), el('span', { class: 'sm blk2' }, auto ? 'Counted from reading in the app' : note)));
  };
  const dIn = el('input', { class: 'in', type: 'date', value: d, max: t, onchange: () => { habDate = dIn.value; render(); } });
  return [el('div', { class: 'row mt' }, el('span', { class: 'l' }, d === t ? 'Today' : nice(d)), el('label', { class: 'daypick' }, 'Other day', dIn)),
    el('div', { class: 'habits2' }, row('bible', 'Bible', 'Daily reading'), row('book', 'Book', '2+ chapters'))];
}
function monthBars(set) { // days done in each of the last 12 months
  const out = [], now = new Date();
  for (let i = 11; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1), key = m.getFullYear() + '-' + pad(m.getMonth() + 1);
    let v = 0; for (const x of set) if (x.startsWith(key)) v++;
    out.push({ t: 'JFMAMJJASOND'[m.getMonth()], v, hi: i === 0 });
  }
  return out;
}
function streakChart() { // current streak next to the longest ever, for each habit
  const rows = [['Memorize', memDays()], ['Bible', habDays('bible')], ['Books', habDays('book')]].map(([n, s]) => [n, streaks(s)]);
  const max = Math.max(1, ...rows.map(([, s]) => s.best)), W = 340, rh = 46, s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (rows.length * rh + 4), class: 'chart', role: 'img', 'aria-label': rows.map(([n, x]) => n + ': current ' + x.cur + ' days, longest ' + x.best).join('; ') });
  const txt = (x, y, t, cls, anchor = 'start') => { const e = sv('text', { x, y, class: cls, 'text-anchor': anchor }); e.textContent = t; s.append(e); };
  rows.forEach(([n, x], i) => {
    const y = i * rh, L = 76, bw = W - L - 34;
    txt(0, y + 20, n.toUpperCase(), 'ringsm');
    s.append(sv('rect', { x: L, y: y + 8, width: Math.max(2, x.best / max * bw), height: 12, fill: COL.pl }));
    s.append(sv('rect', { x: L, y: y + 24, width: Math.max(x.cur ? 2 : 0, x.cur / max * bw), height: 12, fill: COL.or }));
    txt(W, y + 18, String(x.best), 'ringsm', 'end'); txt(W, y + 34, String(x.cur), 'ringsm', 'end');
  });
  return [s, el('div', { class: 'legend2' }, el('span', {}, el('i', { class: 'sw1' }), 'Longest ever'), el('span', {}, el('i', { class: 'sw2' }), 'Current'))];
}
let statYear = 'all', statOpen = {}; // 'all' or a year like '2026'
const inY = d => statYear === 'all' || (typeof d === 'string' && d.startsWith(statYear));
function statYears() { // every year that has something in it, newest first
  const ys = new Set([today().slice(0, 4)]), add = d => { if (isD(d)) ys.add(d.slice(0, 4)); };
  [S.hab.bible, S.hab.book, S.secs, S.rd, S.done].forEach(o => Object.keys(o).forEach(add)); Object.values(S.done).forEach(add);
  S.books.forEach(b => add(b.end)); return [...ys].sort().reverse();
}
function yearBars(set) { // days per year, oldest to newest
  const ys = statYears().slice().reverse(), cur = today().slice(0, 4);
  return ys.map(y => ({ t: "'" + y.slice(2), v: [...set].filter(d => d.startsWith(y)).length, hi: y === cur }));
}
function monthBarsY(set) { // Jan–Dec of the chosen year, or the last 12 months for all time
  if (statYear === 'all') return monthBars(set);
  const cm = today().slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => { const key = statYear + '-' + pad(i + 1); let v = 0; for (const x of set) if (x.startsWith(key)) v++; return { t: 'JFMAMJJASOND'[i], v, hi: key === cm }; });
}
function streakChartY() { // longest run inside the chosen year, and today's run
  const f = s => statYear === 'all' ? s : new Set([...s].filter(inY));
  const rows = [['Memorize', memDays()], ['Bible', habDays('bible')], ['Books', habDays('book')]].map(([n, s]) => [n, { best: streaks(f(s)).best, cur: streaks(s).cur }]);
  const max = Math.max(1, ...rows.map(([, s]) => Math.max(s.best, s.cur))), W = 340, rh = 46, s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (rows.length * rh + 4), class: 'chart', role: 'img', 'aria-label': rows.map(([n, x]) => n + ': longest ' + x.best + ', current ' + x.cur).join('; ') });
  const txt = (x, y, t, cls, anchor = 'start') => { const e = sv('text', { x, y, class: cls, 'text-anchor': anchor }); e.textContent = t; s.append(e); };
  rows.forEach(([n, x], i) => {
    const y = i * rh, L = 76, bw = W - L - 34;
    txt(0, y + 20, n.toUpperCase(), 'ringsm');
    s.append(sv('rect', { x: L, y: y + 8, width: Math.max(2, x.best / max * bw), height: 12, fill: COL.pl }));
    s.append(sv('rect', { x: L, y: y + 24, width: Math.max(x.cur ? 2 : 0, x.cur / max * bw), height: 12, fill: COL.or }));
    txt(W, y + 18, String(x.best), 'ringsm', 'end'); txt(W, y + 34, String(x.cur), 'ringsm', 'end');
  });
  return [s, el('div', { class: 'legend2' }, el('span', {}, el('i', { class: 'sw1' }), statYear === 'all' ? 'Longest ever' : 'Longest in ' + statYear), el('span', {}, el('i', { class: 'sw2' }), 'Current'))];
}
function catBars(list, onTap) {
  const cats = CATS.map(k => [k, list.filter(b => b.cg === k).length]).filter(([, n]) => n), cmax = Math.max(1, ...cats.map(([, n]) => n));
  if (!cats.length) return el('p', { class: 'l' }, 'None yet.');
  return el('div', { class: 'cats' }, cats.map(([k, n]) => el('button', { class: 'catrow', onclick: onTap }, el('span', { class: 'cn' }, k), el('span', { class: 'cbar' }, el('i', { style: 'width:' + (n / cmax * 100) + '%' })), el('span', { class: 'cc' }, String(n)))));
}
function libProgress(compact) { // how much of the books you own you've read
  const own = S.books.filter(b => b.own === 'owned'), rd = own.filter(b => b.st === 'read'), pct = own.length ? Math.round(rd.length / own.length * 100) : 0;
  const pT = own.reduce((a, b) => a + (b.pages || 0), 0), pR = rd.reduce((a, b) => a + (b.pages || 0), 0);
  return el('div', { class: 'libprog' + (compact ? ' compact' : '') }, el('div', { class: 'row' }, el('span', { class: 'l' }, 'Library read'), el('span', { class: 'h s22' }, pct + '%')),
    el('div', { class: 'ratio slim2' }, el('i', { style: 'width:' + pct + '%' })),
    el('div', { class: 'sm' }, rd.length + ' of ' + own.length + ' books' + (pT ? ' · ' + num(pR) + ' of ' + num(pT) + ' pages' : '')));
}
// ---------- sermon notes: what was preached, and the trends over a year ----------
let sermYear = today().slice(0, 4);
function barList(rows, max) { return el('div', { class: 'cats' }, rows.map(([k, n]) => el('div', { class: 'catrow' }, el('span', { class: 'cn' }, k), el('span', { class: 'cbar y' }, el('i', { style: 'width:' + (n / max * 100) + '%' })), el('span', { class: 'cc' }, String(n))))); }
function tally(list, f) { const m = {}; for (const x of list) { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); }
function sermView() {
  const all = S.serm.slice().sort((a, b) => a.date < b.date ? 1 : -1), years = [...new Set([today().slice(0, 4), ...all.map(x => x.date.slice(0, 4))])].sort().reverse();
  const L = all.filter(x => x.date.startsWith(sermYear)), subj = tally(L, x => x.subject), pre = tally(L, x => x.preacher || 'Not noted'), bks = tally(L, x => x.ref ? x.ref.replace(/ \d.*$/, '') : '');
  const months = Array.from({ length: 12 }, (_, i) => ({ t: 'JFMAMJJASOND'[i], v: L.filter(x => x.date.slice(5, 7) === pad(i + 1)).length, hi: sermYear + '-' + pad(i + 1) === today().slice(0, 7) }));
  const w = el('div', { class: 'stats2' }, hdr('Calendar', linkBtn('BACK', () => go('cal'))), el('h1', {}, 'Sermon notes'),
    el('button', { class: 'btn', onclick: () => go('sermEdit', null) }, 'ADD WHAT WAS PREACHED'),
    el('div', { class: 'yearbar' }, el('div', { class: 'chips2' }, years.map(y => el('button', { class: 'chip' + (y === sermYear ? ' on' : ''), onclick: () => { sermYear = y; statsAnim = true; render(); } }, y)))),
    el('div', { class: 'tiles t3' }, tile('Sermons', String(L.length)), tile('Preachers', String(pre.filter(([k]) => k !== 'Not noted').length)), tile('Books', String(bks.length))),
    el('div', { class: 'l sec' }, 'Sermons each month · ' + sermYear), barChart(months, 'Sermons each month', 'No sermons noted yet.'),
    subj.length ? [el('div', { class: 'l sec' }, 'Subjects'), barList(subj, subj[0][1])] : null,
    bks.length ? [el('div', { class: 'l sec' }, 'Books of the Bible preached from'), barList(bks.slice(0, 10), bks[0][1])] : null,
    pre.length ? [el('div', { class: 'l sec' }, 'Who preached'), barList(pre.slice(0, 10), pre[0][1])] : null,
    el('div', { class: 'l sec' }, L.length ? 'All notes · ' + sermYear : ''),
    L.map(x => el('button', { class: 'sermrow', onclick: () => go('sermEdit', x.id) }, el('span', { class: 'sm blk2' }, nice(x.date) + ' · ' + x.service + (x.preacher ? ' · ' + x.preacher : '')),
      el('span', { class: 'h s16 blk2' }, x.title || x.subject), el('span', { class: 'sm blk2' }, [x.ref, x.title ? x.subject : ''].filter(Boolean).join(' · ')))));
  if (statsAnim) { statsAnim = false; requestAnimationFrame(() => statsIntro(w)); }
  return w;
}
function numSlider(vals, cur, onPick, opt = {}) { // the same side-scrolling picker as prayer minutes, for any list of numbers
  const IW = opt.w || 44, lab = opt.label || (v => String(v));
  const items = vals.map((v, j) => el('button', { class: 'mitem', 'aria-label': (opt.name || '') + ' ' + lab(v), onclick: () => strip.scrollTo({ left: j * IW, behavior: 'smooth' }) }, lab(v)));
  items.forEach(b => { b.style.flexBasis = IW + 'px'; });
  const pad = () => { const p = el('span', { class: 'mpad' }); p.style.flexBasis = 'calc(50% - ' + IW / 2 + 'px)'; return p; };
  const strip = el('div', { class: 'mstrip', role: 'listbox', 'aria-label': opt.name || '' }, pad(), items, pad());
  let at = -1;
  const sync = () => {
    const i = Math.max(0, Math.min(vals.length - 1, Math.round(strip.scrollLeft / IW)));
    items.forEach((b, j) => { const d = Math.abs(j - i); b.className = 'mitem ' + (d === 0 ? 'm0' : d === 1 ? 'm1' : 'm2'); b.setAttribute('aria-selected', d === 0 ? 'true' : 'false'); });
    if (i !== at) { if (at !== -1) tick(); at = i; onPick(vals[i]); }
  };
  strip.addEventListener('scroll', sync, { passive: true });
  requestAnimationFrame(() => { strip.scrollLeft = Math.max(0, vals.indexOf(cur)) * IW; sync(); });
  return el('div', { class: 'nslide ' + (opt.cls || '') }, el('div', { class: 'mwrap' }, strip), opt.caption ? el('div', { class: 'mcap l' }, opt.caption) : null);
}
function sermEditView() {
  const o = S.serm.find(x => x.id === arg), isNew = !o, now = new Date();
  const x = o ? { ...o } : { date: today(), preacher: '', service: now.getDay() === 0 ? (now.getHours() < 15 ? 'Sunday morning' : 'Sunday evening') : 'Midweek', ref: '', subject: SUBJECTS[0], title: '', notes: '' };
  const m0 = /^(.+) (\d+)(?::(\d+)(?:-(\d+))?)?$/.exec(x.ref || '');
  const st = { b: m0 ? m0[1] : '', c: m0 ? +m0[2] : 1, v1: m0 && m0[3] ? +m0[3] : 0, v2: m0 && m0[4] ? +m0[4] : 0, service: x.service };
  // date: a small pill
  const dIn = el('input', { type: 'date', class: 'dpill-in', value: x.date, max: today(), onchange: () => { dLab.textContent = isD(dIn.value) ? new Date(dIn.value + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Pick a date'; } });
  const dLab = el('span', {}, new Date(x.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }));
  // service: one row of chips
  const svc = el('div', { class: 'svc tabs2' }, SERVICES.map(k => el('button', { class: 'tab2' + (st.service === k ? ' on' : ''), 'aria-pressed': st.service === k ? 'true' : 'false', onclick: e => { st.service = k; tick(); svc.querySelectorAll('.tab2').forEach(c => { c.classList.toggle('on', c === e.currentTarget); c.setAttribute('aria-pressed', c === e.currentTarget ? 'true' : 'false'); }); } }, k.replace('Sunday ', 'Sun. ')))); // same underlined tabs as Owned / Wish list
  // preacher: an underline, with names you've used before
  const preachers = [...new Set(S.serm.slice().reverse().map(s => s.preacher).filter(Boolean))].slice(0, 6);
  const pre = el('input', { class: 'uline', maxlength: 80, placeholder: 'Who preached?', value: x.preacher, autocomplete: 'off' });
  // scripture: pick the book from chips as you type, then tap a chapter, then tap the first and last verse
  const refOut = el('div', { class: 'refbig' }), sugg = el('div', { class: 'bsugg' }), chRow = el('div', { class: 'nrow' }), vRow = el('div', { class: 'nrow' }), vHint = el('div', { class: 'l' });
  const bk = el('input', { class: 'uline', placeholder: 'Type a book…', value: st.b, autocomplete: 'off' });
  const nv = (b, c) => { const t2 = b && chapterText(b, c); return t2 ? Math.max(...Object.keys(t2).map(Number)) : 0; };
  const showRef = () => { refOut.textContent = st.b ? st.b + ' ' + st.c + (st.v1 ? ':' + st.v1 + (st.v2 > st.v1 ? '–' + st.v2 : '') : '') : '—'; refOut.classList.toggle('empty', !st.b); };
  const tiles = (row, n, isOn, isIn, onTap) => { row.replaceChildren(...Array.from({ length: n }, (_, i) => el('button', { class: 'nt' + (isOn(i + 1) ? ' on' : isIn(i + 1) ? ' in' : ''), onclick: () => { tick(); onTap(i + 1); } }, String(i + 1)))); const on = row.querySelector('.on'); if (on) requestAnimationFrame(() => { row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + 18; }); };
  const drawV = () => {
    if (!st.b) { vRow.replaceChildren(); vHint.textContent = ''; return; }
    tiles(vRow, nv(st.b, st.c), v => v === st.v1 || v === st.v2, v => st.v1 && st.v2 > st.v1 && v > st.v1 && v < st.v2, v => {
      if (!st.v1 || st.v2 || v < st.v1) { st.v1 = v; st.v2 = 0; } else if (v === st.v1) { st.v1 = 0; } else st.v2 = v; // tap a start, then an end; tap the start again to clear
      drawV(); showRef();
    });
    vHint.textContent = !st.v1 ? 'Verses · none picked means the whole chapter' : !st.v2 ? 'Verses · tap a last verse for a passage' : 'Verses';
  };
  const drawC = () => { if (!st.b) { chRow.replaceChildren(); return; } tiles(chRow, BOOK[st.b].c, c => c === st.c, () => false, c => { st.c = c; st.v1 = 0; st.v2 = 0; drawC(); drawV(); showRef(); }); };
  const pickBook = b => { st.b = b; st.c = 1; st.v1 = 0; st.v2 = 0; bk.value = b; sugg.replaceChildren(); drawC(); drawV(); showRef(); };
  bk.oninput = () => {
    const q = bk.value.trim().toLowerCase().replace(/\s+/g, ' ');
    const hits = q ? BOOKS.filter(b => b.n.toLowerCase().startsWith(q)).concat(BOOKS.filter(b => !b.n.toLowerCase().startsWith(q) && b.n.toLowerCase().includes(q))).slice(0, 6) : [];
    sugg.replaceChildren(...hits.map(b => el('button', { class: 'chip', onclick: () => pickBook(b.n) }, b.n)));
    if (hits.length === 1 || (hits[0] && hits[0].n.toLowerCase() === q)) pickBook(hits[0].n);
  };
  const fillC = () => { drawC(); drawV(); showRef(); };
  // subject: a dropdown, with your own subjects added
  const subj = el('select', { class: 'pillsel' }, [...SUBJECTS.slice(0, -1), ...S.subj, 'Other'].map(k => el('option', { value: k }, k)), el('option', { value: '+' }, '+ Add a new subject…'));
  subj.value = x.subject; let prevSubj = subj.value;
  subj.onchange = () => {
    if (subj.value !== '+') { prevSubj = subj.value; return; }
    const k = (prompt('New subject') || '').trim().slice(0, 40);
    if (!k) { subj.value = prevSubj; return; }
    if (!SUBJECTS.includes(k) && !S.subj.includes(k)) { S.subj.push(k); save(); subj.insertBefore(el('option', { value: k }, k), subj.querySelector('option[value="Other"]')); }
    subj.value = k; prevSubj = k;
  };
  const title = el('input', { class: 'titlein', maxlength: 120, placeholder: 'Sermon title', value: x.title });
  const notes = el('textarea', { class: 'lined', maxlength: 4000, rows: 6, placeholder: 'What stood out…' }, x.notes);
  const saveIt = () => {
    if (!isD(dIn.value)) { alert('Pick the date.'); return; }
    const ref = st.b ? st.b + ' ' + st.c + (st.v1 ? ':' + st.v1 + (st.v2 > st.v1 ? '-' + st.v2 : '') : '') : '';
    const rec = { id: o ? o.id : uid(), date: dIn.value, preacher: pre.value.trim().slice(0, 80), service: st.service, ref, subject: subj.value === '+' ? 'Other' : subj.value, title: title.value.trim().slice(0, 120), notes: notes.value.slice(0, 4000) };
    if (o) Object.assign(o, rec); else S.serm.push(rec);
    sermYear = rec.date.slice(0, 4); save(); go('serm');
  };
  const w = el('div', { class: 'sermform' }, hdr('Sermon notes', linkBtn('CANCEL', () => go('serm'))),
    el('label', { class: 'dpill' }, icon('cal', 16), dLab, dIn),
    el('h1', { class: 'h1sm' }, isNew ? 'What was preached' : 'Edit notes'), svc,
    el('div', { class: 'l sec' }, 'Preacher'), pre, preachers.length ? el('div', { class: 'chips2 recent' }, preachers.map(p => el('button', { class: 'chip', onclick: () => { pre.value = p; } }, p))) : null,
    el('div', { class: 'scrip2' }, el('div', { class: 'row' }, el('span', { class: 'l' }, 'Main scripture')), refOut, bk, sugg, el('div', { class: 'l' }, 'Chapter'), chRow, vHint, vRow),
    el('div', { class: 'row sec' }, el('span', { class: 'l' }, 'Subject'), subj),
    title, notes,
    el('button', { class: 'btn', onclick: saveIt }, 'SAVE'),
    o ? el('button', { class: 'ghost', onclick: () => { if (confirm('Delete these notes?')) { S.serm = S.serm.filter(s => s !== o); save(); go('serm'); } } }, 'DELETE') : null);
  requestAnimationFrame(fillC);
  return w;
}
// ---------- Stats comes alive: about 3 seconds for what's on screen; the rest plays as you scroll to it ----------
let statsAnim = true;
function countUp(node, dur, delay) { // "1,234", "49%", "3h 17m", "9.0/10" all count up from zero
  const txt = node.textContent, hmM = /^(\d+)h (\d+)m$/.exec(txt), m = /^([\d,]+(?:\.\d+)?)(.*)$/.exec(txt);
  if (!hmM && !m) return;
  const to = hmM ? +hmM[1] * 60 + +hmM[2] : parseFloat(m[1].replace(/,/g, '')), dec = m && m[1].includes('.') ? 1 : 0, suf = m ? m[2] : '';
  const show = v => hmM ? Math.floor(v / 60) + 'h ' + pad(Math.round(v) % 60) + 'm' : (dec ? v.toFixed(1) : num(Math.round(v))) + suf;
  if (!to) return; node.textContent = show(0); const t0 = performance.now() + delay;
  const step = now => { const t = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - t, 3); node.textContent = show(to * e); if (t < 1 && node.isConnected) requestAnimationFrame(step); else node.textContent = txt; };
  requestAnimationFrame(step);
}
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function sweep(shape, dur, delay) { shape.setAttribute('pathLength', '1'); shape.style.strokeDasharray = '1'; shape.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay, easing: EASE, fill: 'backwards' }); }
const ANIMS = [ // what each kind of graph does when it comes into view
  ['.gauges', g => g.querySelectorAll('.gwrap').forEach((w, i) => { const a = w.querySelector('.garc, circle + circle'); if (a) sweep(a, 1700, 150 + i * 220); w.querySelectorAll('.gnum').forEach(n => countUp(n, 1700, 150 + i * 220)); w.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: i * 120, easing: EASE, fill: 'backwards' }); })],
  ['.heat', s => s.querySelectorAll('rect').forEach(r => { const x = +r.getAttribute('x'), y = +r.getAttribute('y'); r.style.transformBox = 'fill-box'; r.style.transformOrigin = 'center'; r.animate([{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 250 + x * 4.2 + y * 6, easing: EASE, fill: 'backwards' }); })],
  ['.pairs', s => { s.querySelectorAll('rect').forEach((r, i) => { r.style.transformBox = 'fill-box'; r.style.transformOrigin = 'bottom'; r.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 800, delay: 200 + Math.floor(i / 2) * 90 + (i % 2) * 60, easing: EASE, fill: 'backwards' }); }); s.querySelectorAll('.hv').forEach((t, i) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 900 + i * 90, fill: 'backwards' })); }],
  ['.big', n => countUp(n, 1500, 200)],
  ['.ring', s => { const ps = [...s.querySelectorAll(':scope > path')]; ps.forEach((p, i) => sweep(p, 260, 150 + i / Math.max(1, ps.length) * 1700)); s.querySelectorAll('.ringbig').forEach(n => countUp(n, 1800, 150)); }],
  ['.donut', s => { const segs = [...s.querySelectorAll('path, circle')].slice(1); let d = 200; segs.forEach(p => { const len = p.tagName === 'circle' ? 1 : Math.max(0.08, (p.getTotalLength ? p.getTotalLength() : 100) / 276); sweep(p, 1400 * len, d); d += 1400 * len; }); s.querySelectorAll('.dnum').forEach(n => countUp(n, 1600, 200)); }],
  ['.dleg', g => g.querySelectorAll('.dli').forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: 300 + i * 110, easing: EASE, fill: 'backwards' }))],
  ['.cats', g => g.querySelectorAll('.cbar i').forEach((b, i) => b.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 900, delay: 100 + i * 70, easing: EASE, fill: 'backwards' }))],
  ['.tiles', g => g.querySelectorAll('.tile').forEach((t, i) => { t.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: i * 120, easing: EASE, fill: 'backwards' }); const n = t.querySelector('.n'); if (n) countUp(n, 1200, i * 120 + 150); })],
  ['.habit', h => h.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: EASE, fill: 'backwards' })]
];
// ---------- Library, Prayer and Calendar come alive too (about 3 seconds, when you open the tab) ----------
let pageAnim = '';
const fadeUp = (n, delay, dist = 12, dur = 520) => n.animate([{ opacity: 0, transform: 'translateY(' + dist + 'px)' }, { opacity: 1, transform: 'none' }], { duration: dur, delay, easing: EASE, fill: 'backwards' });
const growX = (n, dur, delay) => { n.style.transformOrigin = 'left'; n.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: dur, delay, easing: EASE, fill: 'backwards' }); };
const PAGE_ANIMS = [
  // library
  ['.libprog', p => { p.querySelectorAll('.ratio i').forEach(i => growX(i, 1800, 250)); p.querySelectorAll('.h').forEach(n => countUp(n, 1800, 250)); fadeUp(p, 0); }],
  ['.readrow', (r, i) => { r.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 500 + i * 160, easing: EASE, fill: 'backwards' }); r.querySelectorAll('.ratio i').forEach(b => growX(b, 1300, 800 + i * 160)); }],
  ['.cv', (c, i) => { if (i < 28) c.animate([{ opacity: 0, transform: 'translateY(18px) rotate(' + (i % 2 ? 3 : -3) + 'deg) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: 700 + (i % 4) * 90 + Math.floor(i / 4) * 160, easing: EASE, fill: 'backwards' }); }],
  ['.bk, .trow', (r, i) => { if (i < 14) fadeUp(r, 700 + i * 110, 16); }],
  ['.ddrow .dd', (d, i) => fadeUp(d, 300 + i * 80, 6, 400)],
  // prayer
  ['.mrow', m => { m.animate([{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 150, easing: EASE, fill: 'backwards' }); m.querySelectorAll('.logbox').forEach(b => b.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.12)', offset: 0.7 }, { transform: 'none' }], { duration: 600, delay: 700, easing: EASE, fill: 'backwards' })); }],
  ['.today', t => { fadeUp(t, 500, 20, 700); t.querySelectorAll('.tdrow').forEach((r, i) => fadeUp(r, 900 + i * 150, 8)); }],
  ['.req', (r, i) => { if (i < 12) fadeUp(r, 900 + i * 100, 10); }],
  ['.chart', s => s.querySelectorAll('rect').forEach((r, i) => { r.style.transformBox = 'fill-box'; r.style.transformOrigin = 'bottom'; r.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 800, delay: 300 + i * 60, easing: EASE, fill: 'backwards' }); })],
  ['.tiles', g => g.querySelectorAll('.tile').forEach((t, i) => { fadeUp(t, i * 120, 10, 450); const n = t.querySelector('.n'); if (n) countUp(n, 1300, i * 120 + 150); })],
  // calendar: days pop in like a wave, then each quarter fills yellow, then full days flash orange
  ['.cal', g => { const days = [...g.querySelectorAll('.day4')];
    days.forEach((d, i) => { const row = Math.floor((i + (7 - (days.length % 7))) / 7), col = i % 7; d.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 150 + (row + col) * 70, easing: EASE, fill: 'backwards' });
      d.querySelectorAll('i.on').forEach((q, j) => q.animate([{ transform: 'scaleY(0)', transformOrigin: 'bottom' }, { transform: 'none', transformOrigin: 'bottom' }], { duration: 380, delay: 900 + i * 30 + j * 70, easing: EASE, fill: 'backwards' }));
      if (d.classList.contains('all') && !d.classList.contains('td')) d.animate([{ backgroundColor: 'rgba(223,112,78,0)', borderColor: '#A3A98F' }, { backgroundColor: '#DF704E', borderColor: '#DF704E' }], { duration: 500, delay: 1900 + i * 35, easing: 'ease-out', fill: 'backwards' }); }); }],
  ['.calkey, .card', (k, i) => fadeUp(k, 2100 + i * 150, 10)]
];
function pageIntro(w) {
  if (!w.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches || !('animate' in Element.prototype)) return;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); e.target.__run(); } }), { threshold: 0.05 }) : null;
  for (const [sel, fn] of PAGE_ANIMS) w.querySelectorAll(sel).forEach((n, i) => { n.__run = () => fn(n, i); if (io) io.observe(n); else n.__run(); });
}
function statsIntro(w) {
  if (!w.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches || !('animate' in Element.prototype)) return;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); e.target.__run(); } }), { threshold: 0.12 }) : null;
  for (const [sel, fn] of ANIMS) w.querySelectorAll(sel).forEach(n => { n.__run = () => fn(n); if (io) io.observe(n); else n.__run(); });
}
// ---------- Stats: graphs first, everything visible ----------
const svgT = (s, x, y, t, cls, anchor = 'middle') => { const e = sv('text', { x, y, class: cls, 'text-anchor': anchor }); e.textContent = t; s.append(e); return e; };
const arcPath = (cx, cy, r, a0, a1) => { const p = a => [cx + r * Math.cos(a), cy + r * Math.sin(a)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2); };
function gauge(label, cur, best, col) { // a ring that fills toward your longest streak
  const s = sv('svg', { viewBox: '0 0 100 108', class: 'gauge', role: 'img', 'aria-label': label + ': ' + cur + ' days in a row, longest ' + best });
  s.append(sv('circle', { cx: 50, cy: 46, r: 38, fill: 'none', stroke: 'rgba(80,90,75,.18)', 'stroke-width': 9 }));
  const f = best ? Math.min(1, cur / best) : 0;
  if (f > 0) s.append(f >= 1 ? sv('circle', { cx: 50, cy: 46, r: 38, fill: 'none', stroke: col, 'stroke-width': 9 }) : sv('path', { d: arcPath(50, 46, 38, -Math.PI / 2, -Math.PI / 2 + f * 2 * Math.PI * 0.9999), fill: 'none', stroke: col, 'stroke-width': 9, 'stroke-linecap': 'round', class: 'garc' }));
  svgT(s, 50, 54, String(cur), 'gnum'); svgT(s, 50, 102, label.toUpperCase(), 'ringsm');
  return el('div', { class: 'gwrap' }, s, el('div', { class: 'gbest' }, 'Best ' + best));
}
function heatmap(Y) { // one square per day: dark = Bible, light = a book, orange = both
  const bible = habDays('bible'), book = habDays('book'), t = today();
  let start, end; if (Y === 'all') { end = t; start = addDays(sunOf(t), -52 * 7); } else { start = sunOf(Y + '-01-01'); end = Y + '-12-31'; }
  const weeks = Math.ceil((diff(end, start) + 1) / 7), C = 6, W = weeks * C + 2, s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (7 * C + 12), class: 'heat', role: 'img', 'aria-label': 'Reading days' });
  let lastM = '';
  for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
    const day = addDays(start, w * 7 + d); if (day > end || day > t || (Y !== 'all' && !day.startsWith(Y))) continue;
    const b = bible.has(day), k = book.has(day);
    s.append(sv('rect', { x: w * C, y: 10 + d * C, width: C - 1, height: C - 1, rx: 1, fill: b && k ? COL.or : b ? '#505A4B' : k ? '#DEC854' : 'rgba(80,90,75,.13)' }));
    if (d === 0) { const m = day.slice(5, 7); if (m !== lastM) { if (lastM || w < weeks - 2) svgT(s, w * C, 7, 'JFMAMJJASOND'[+m - 1], 'hm', 'start'); lastM = m; } }
  }
  return [s, el('div', { class: 'legend2' }, el('span', {}, el('i', { class: 'hk1' }), 'Bible'), el('span', {}, el('i', { class: 'hk2' }), 'Book'), el('span', {}, el('i', { class: 'sw2' }), 'Both'))];
}
function pairBars(Y) { // Bible and book days for each month, side by side
  const bible = habDays('bible'), book = habDays('book'), cm = today().slice(0, 7), months = [];
  if (Y === 'all') { const n = new Date(); for (let i = 11; i >= 0; i--) { const m = new Date(n.getFullYear(), n.getMonth() - i, 1); months.push(m.getFullYear() + '-' + pad(m.getMonth() + 1)); } }
  else for (let i = 1; i <= 12; i++) months.push(Y + '-' + pad(i));
  const cnt = (set, m) => [...set].filter(d => d.startsWith(m)).length, data = months.map(m => [m, cnt(bible, m), cnt(book, m)]);
  const W = 340, H = 120, bw = W / 12, s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + 26), class: 'chart pairs', role: 'img', 'aria-label': 'Days of Bible and book reading each month' });
  [10, 20, 31].forEach(v => s.append(sv('line', { x1: 0, x2: W, y1: H - v / 31 * H, y2: H - v / 31 * H, stroke: 'rgba(80,90,75,.15)', 'stroke-width': 0.6 })));
  data.forEach(([m, b, k], i) => {
    const x = i * bw, h1 = b / 31 * H, h2 = k / 31 * H;
    s.append(sv('rect', { x: x + bw * 0.14, y: H - h1, width: bw * 0.34, height: h1, fill: m === cm ? COL.or : '#505A4B' }));
    s.append(sv('rect', { x: x + bw * 0.52, y: H - h2, width: bw * 0.34, height: h2, fill: '#DEC854' }));
    svgT(s, x + bw / 2, H + 12, 'JFMAMJJASOND'[+m.slice(5) - 1], 'hm'); if (b) svgT(s, x + bw * 0.31, H - h1 - 3, String(b), 'hv');
  });
  return [s, el('div', { class: 'legend2' }, el('span', {}, el('i', { class: 'hk1' }), 'Bible days'), el('span', {}, el('i', { class: 'hk2' }), 'Book days'))];
}
const DONUT = ['#2F382C', '#DF704E', '#7E8770', '#DEC854', '#505A4B', '#B9BEA6', '#E7E9DA'];
function donut(rows, center, sub) { // rows: [[label, n]]
  const tot = rows.reduce((a, [, n]) => a + n, 0), s = sv('svg', { viewBox: '0 0 120 120', class: 'donut', role: 'img', 'aria-label': rows.map(([k, n]) => k + ' ' + n).join(', ') });
  s.append(sv('circle', { cx: 60, cy: 60, r: 44, fill: 'none', stroke: 'rgba(80,90,75,.13)', 'stroke-width': 18 }));
  let a = -Math.PI / 2;
  if (tot) rows.forEach(([, n], i) => { const a1 = a + n / tot * 2 * Math.PI; if (n === tot) s.append(sv('circle', { cx: 60, cy: 60, r: 44, fill: 'none', stroke: DONUT[i % 7], 'stroke-width': 18 })); else s.append(sv('path', { d: arcPath(60, 60, 44, a, a1 - 0.012), fill: 'none', stroke: DONUT[i % 7], 'stroke-width': 18 })); a = a1; });
  svgT(s, 60, 64, center, 'dnum'); if (sub) svgT(s, 60, 77, sub, 'dsub');
  return s;
}
function catDonut(list) {
  const all = CATS.map(k => [k, list.filter(b => b.cg === k).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const rows = all.slice(0, 6); if (all.length > 6) rows.push(['Everything else', all.slice(6).reduce((a, [, n]) => a + n, 0)]);
  if (!rows.length) return el('p', { class: 'l' }, 'No finished books yet.');
  return el('div', { class: 'drow' }, donut(rows, String(list.length), 'books'), el('div', { class: 'dleg' }, rows.map(([k, n], i) => el('div', { class: 'dli' }, el('i', { style: 'background:' + DONUT[i % 7] }), el('span', { class: 'grow' }, k), el('b', {}, String(n))))));
}
function statsView() {
  const m = mem(), q = S.quiz, Y = statYear, cy = today().slice(0, 4), lbl = Y === 'all' ? 'all time' : Y, years = statYears();
  const tot = Object.entries(S.secs).filter(([d]) => inY(d)).reduce((a, [, v]) => a + v, 0);
  const B = S.books, readAll = B.filter(b => b.st === 'read'), readB = Y === 'all' ? readAll : readAll.filter(b => inY(b.end));
  const own = B.filter(b => b.own === 'owned'), ownRead = own.filter(b => b.st === 'read').length, pct = own.length ? Math.round(ownRead / own.length * 100) : 0;
  const bibleN = [...habDays('bible')].filter(inY).length, bookN = [...habDays('book')].filter(inY).length;
  const st = { m: streaks(memDays()), b: streaks(habDays('bible')), k: streaks(habDays('book')) };
  const yb = el('div', { class: 'yearbar' }, el('div', { class: 'chips2' }, [['all', 'All time'], ...years.map(y => [y, y])].map(([k, n]) => el('button', { class: 'chip' + (Y === k ? ' on' : ''), 'aria-pressed': Y === k ? 'true' : 'false', onclick: () => { statYear = k; statsAnim = true; render(); } }, n))));
  const wrap = el('div', { class: 'stats2' });
  if (statsAnim) { statsAnim = false; dialGrown = 0; requestAnimationFrame(() => statsIntro(wrap)); }
  wrap.append(...[hdr('Stats', null), libProgress(true), ...habitsBox(), yb,
    el('div', { class: 'l sec' }, 'Streaks · days in a row'),
    el('div', { class: 'gauges' }, gauge('Bible', st.b.cur, st.b.best, '#505A4B'), gauge('Books', st.k.cur, st.k.best, '#DEC854'), gauge('Memorize', st.m.cur, st.m.best, COL.or)),
    el('div', { class: 'row sec' }, el('span', { class: 'l' }, 'Reading days · ' + lbl), el('span', { class: 'l' }, bibleN + ' Bible · ' + bookN + ' book')), ...heatmap(Y),
    el('div', { class: 'l sec' }, 'Each month'), ...pairBars(Y),
    el('div', { class: 'l sec' }, 'Time memorizing · ' + lbl), el('div', { class: 'big' }, hm(tot)),
    el('div', { class: 'row l' }, el('span', {}, 'Streak: ' + streak() + ' days'), el('span', {}, 'Goal: 5 min / day')),
    el('div', { class: 'l sec' }, 'Verses · ' + num(m.v) + ' memorized'), bookCircle(m),
    el('div', { class: 'l sec' }, 'Chapters (1,189)'), chapterRing(m), legend(),
    el('div', { class: 'l sec' }, 'Books'),
    el('div', { class: 'duo' }, el('div', { class: 'duoc' }, donut([['Read', ownRead], ['Unread', own.length - ownRead]].map(([k, n], i) => [k, n]), pct + '%', 'of library'), el('div', { class: 'l' }, ownRead + ' of ' + own.length + ' read')),
      el('div', { class: 'duoc' }, el('div', { class: 'big' }, String(readB.length)), el('div', { class: 'l' }, 'Books read · ' + lbl), el('div', { class: 'big s2' }, num(readB.reduce((a, b) => a + (b.pages || 0), 0))), el('div', { class: 'l' }, 'Pages'))),
    el('div', { class: 'l sec' }, 'What you read · ' + lbl), catDonut(readB),
    Y !== 'all' && readAll.some(b => !b.end) ? el('p', { class: 'l' }, readAll.filter(b => !b.end).length + ' books read without a finish date count under All time.') : null,
    el('div', { class: 'l sec' }, 'Your library by category'), catBars(own, () => { S.ui.sort = 'category'; S.ui.f = 'all'; save(); go('lib'); }),
    el('div', { class: 'l sec' }, 'Quiz'), el('div', { class: 'tiles t3' }, tile('Answered', String(q.a)), tile('Right', String(q.r)), tile('Wrong', String(q.w), 'or')),
    el('div', { class: 'l sec' }, 'Review'), el('div', { class: 'tiles t3' }, tile('Entries', String(Object.keys(S.done).length)), tile('Knew it', String(S.rvc.k)), tile('Help', String(S.rvc.h)))].flat().filter(x => x != null)); // skip the parts that don't apply
  return wrap;
}

// ---------- Library ----------
const cmp = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
const tKey = t => t.replace(/^(the|a|an)\s+/i, '');
const lastName = a => (a || '').trim().split(/\s+/).pop() || '';
const days = b => b.start && b.end ? diff(b.end, b.start) + 1 : null;
// Covers: Open Library (Internet Archive) lookup by title and author, only when the user taps "Find covers".
let coverJob = null, libMenu = null;
// Your own cover photos live in this device's IndexedDB (too big for the main save), keyed by book id.
const PH = {}; let phDB = null;
const phOpen = () => phDB || (phDB = new Promise((ok, no) => { const q = indexedDB.open('logos-covers', 1); q.onupgradeneeded = () => q.result.createObjectStore('c'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
const phTx = (mode, fn) => phOpen().then(db => new Promise((ok, no) => { const t = db.transaction('c', mode), s = t.objectStore('c'), res = fn(s); t.oncomplete = () => ok(res && res.result); t.onerror = () => no(t.error); }));
const phOk = v => typeof v === 'string' && v.startsWith('data:image/jpeg;base64,') && v.length < 600000;
async function phLoad() { try { await phTx('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { const k = c.result; if (k) { if (phOk(k.value)) PH[k.key] = k.value; k.continue(); } }; return null; }); } catch { } }
const phSet = (id, v) => { if (v) PH[id] = v; else delete PH[id]; return phTx('readwrite', s => v ? s.put(v, id) : s.delete(id)).catch(() => { }); };
function photoToCover(file) { // crop the middle to a 2:3 book shape, 300 x 450, as a small JPEG
  return new Promise((ok, no) => {
    if (!file || !/^image\//.test(file.type) || file.size > 40e6) return no(0);
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const W = 300, H = 450, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const s = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
      cv.getContext('2d').drawImage(im, (W - w) / 2, (H - h) / 2, w, h); URL.revokeObjectURL(url); ok(cv.toDataURL('image/jpeg', 0.8)); };
    im.onerror = () => { URL.revokeObjectURL(url); no(0); }; im.src = url;
  });
}
const coverUrl = b => b.ph && PH[b.id] ? PH[b.id] : b.cover ? 'https://covers.openlibrary.org/b/id/' + b.cover + '-M.jpg' : '';
async function lookupCover(b) {
  const by = b.author && !/^(phaidon|tyndale|holman|thomas nelson|eerdmans|reader's digest|national geographic|brompton|alabaster|popular mechanics|publications international|amg publishers|serendipity|leisure arts|entrepreneur press|tolle lege press|encyclopaedia britannica)$/i.test(b.author) ? '&author=' + encodeURIComponent(b.author.split(/ & | and | with /)[0]) : '';
  const r = await fetch('https://openlibrary.org/search.json?limit=1&fields=cover_i,number_of_pages_median,subject&title=' + encodeURIComponent(b.title.replace(/\(.*?\)/g, '').trim()) + by, { referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('lookup');
  const d = await r.json(), doc = d && d.docs && d.docs[0], id = doc && doc.cover_i, pg = doc && doc.number_of_pages_median;
  if (b.cover == null || b.cover === 0) b.cover = Number.isInteger(id) && id > 0 ? id : 0;
  if (b.pages == null && Number.isInteger(pg) && pg > 0 && pg < 20000) b.pages = pg; // page count rides along with the cover
  if (!b.cgU && !b.subject && doc && Array.isArray(doc.subject)) { const g = guessCat(b.cat, '', doc.subject.slice(0, 25).join(' | ')); if (g !== 'Other') { b.cg = g; b.cat = CHRISTIAN_CATS.has(g) ? 'christian' : 'other'; } }
  b.pgL = 1;
}
const needsLookup = b => b.cover == null || (b.pages == null && !b.pgL);
async function findCovers() {
  if (coverJob) return;
  const todo = S.books.filter(needsLookup); coverJob = { done: 0, n: todo.length, err: 0 }; render();
  for (const b of todo) {
    try { await lookupCover(b); } catch { coverJob.err++; if (coverJob.err > 5) break; }
    coverJob.done++; if (coverJob.done % 8 === 0) { save(); if (view === 'lib') render(); }
    await new Promise(r => setTimeout(r, 250));
  }
  const failed = coverJob.err > 5; coverJob = null; save(); if (view === 'lib') render();
  if (failed) alert('Open Library could not be reached. Try again later.');
}
// Cover pictures are kept and reused between screen redraws. Before, every redraw made a fresh
// picture that had to load again, so covers blinked out and back in.
const IMGS = new Map(); let imgGen = 0;
function coverImg(url, alt) {
  let img = IMGS.get(url);
  if (img && img.dataset.gen === String(imgGen)) img = img.cloneNode(); // already on screen in this redraw: use a copy
  else if (!img) { img = el('img', { src: url, alt: '', referrerpolicy: 'no-referrer', decoding: 'async', class: 'cvimg' }); IMGS.set(url, img); if (IMGS.size > 600) IMGS.delete(IMGS.keys().next().value); }
  img.dataset.gen = String(imgGen); img.alt = alt || '';
  return img;
}
function coverEl(b, tone) {
  const box = el('span', { class: 'cvbox ' + tone }), url = coverUrl(b);
  if (url) {
    const img = coverImg(url), fail = () => { IMGS.delete(url); img.remove(); if (!box.querySelector('.glyph')) box.append(glyph()); };
    if (img.complete && img.naturalWidth === 0 && img.src) fail(); else { img.onerror = fail; box.append(img); }
  } else box.append(glyph());
  return box;
}
const chips = (label, opts, cur, fn) => el('div', { class: 'chips2' }, label ? el('span', { class: 'l' }, label) : null, opts.map(([k, n]) => el('button', { class: 'chip' + (cur === k ? ' on' : ''), 'aria-pressed': cur === k ? 'true' : 'false', onclick: () => fn(k) }, n)));
function azRail(has, listEl) { // A to Z index for the author list: tap or slide to jump
  const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), bubble = el('div', { class: 'azbub', 'aria-hidden': 'true' });
  let cur = '', on = false;
  const jump = L => { const t = document.getElementById('L-' + L); if (t) t.scrollIntoView({ block: 'start' }); };
  const at = e => {
    const r = rail.getBoundingClientRect(), i = Math.max(0, Math.min(25, Math.floor((e.clientY - r.top) / r.height * 26)));
    let L = AZ[i]; if (!has[L]) for (let d = 1; d < 26; d++) { if (has[AZ[i + d]]) { L = AZ[i + d]; break; } if (has[AZ[i - d]]) { L = AZ[i - d]; break; } }
    if (L && L !== cur) { cur = L; jump(L); tick(); bubble.textContent = L; }
    bubble.style.top = Math.max(r.top, Math.min(r.bottom - 56, e.clientY - 28)) + 'px'; bubble.classList.add('on');
  };
  const rail = el('div', { class: 'azrail', role: 'navigation', 'aria-label': 'Jump to authors by last name' },
    AZ.map(L => el('button', { class: has[L] ? 'on' : '', disabled: !has[L], 'aria-label': has[L] ? 'Authors starting with ' + L : L + ', none', onclick: e => { e.preventDefault(); if (has[L]) jump(L); } }, L)));
  rail.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; on = true; try { rail.setPointerCapture(e.pointerId); } catch { } at(e); e.preventDefault(); });
  rail.addEventListener('pointermove', e => { if (on) at(e); });
  const end = () => { on = false; cur = ''; setTimeout(() => bubble.classList.remove('on'), 300); };
  rail.addEventListener('pointerup', end); rail.addEventListener('pointercancel', end);
  // keep the rail beside the list only, never over the controls above it
  window.railSync = () => { if (!rail.isConnected) return; const t = listEl.getBoundingClientRect().top; rail.style.top = Math.max(70, t + 8) + 'px'; };
  requestAnimationFrame(window.railSync);
  return el('div', {}, rail, bubble);
}
function libView() {
  const u = S.ui, q = libQ.trim().toLowerCase(), wish = u.lib === 'wish';
  const match = b => !q || (b.title + ' ' + b.author + ' ' + b.subject).toLowerCase().includes(q);
  let items = S.books.filter(b => b.own === u.lib && match(b) && (wish || u.f === 'all' || (u.f === 'lent' ? !!b.lent : b.st === u.f)));
  const byT = (a, b) => cmp(tKey(a.title), tKey(b.title));
  const last = (x, y) => (!x) - (!y);
  items.sort(u.sort === 'author' ? (a, b) => last(a.author, b.author) || cmp(lastName(a.author), lastName(b.author)) || cmp(a.author, b.author) || byT(a, b)
    : u.sort === 'category' ? (a, b) => CATS.indexOf(a.cg) - CATS.indexOf(b.cg) || byT(a, b)
    : u.sort === 'subject' ? (a, b) => last(a.subject, b.subject) || cmp(a.subject, b.subject) || byT(a, b)
      : u.sort === 'date' ? (a, b) => ((b.end || b.start || b.added) > (a.end || a.start || a.added) ? 1 : -1) : byT);
  const groupOf = b => u.sort === 'category' ? b.cg : u.sort === 'subject' ? (b.subject || 'No subject') : u.sort === 'author' ? (b.author || 'Unknown author') : null;
  const gcount = {}; for (const b of items) { const g = groupOf(b); if (g) gcount[g] = (gcount[g] || 0) + 1; } // titles under each author or subject
  const set = (k, v) => { u[k] = v; save(); render(); };
  const search = el('input', { type: 'search', class: 'in', id: 'libq', placeholder: 'Store check: type a title', 'aria-label': 'Store check: search a title', value: libQ, oninput: e => { libQ = e.target.value; const pos = e.target.selectionStart; render().then(() => { const s = $('#libq'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }); } });
  const B = S.books, chr = B.filter(b => b.cat === 'christian').length, missing = B.filter(needsLookup).length;
  const addB = el('button', { class: 'iconbtn', 'aria-label': 'Add a book', onclick: () => go('libEdit', null) }, icon('plus', 20));
  const w = el('div', {}, hdr('Library', el('span', { class: 'row gap' }, linkBtn('IMPORT', () => go('libImport')), addB)), el('h1', { class: 'h1sm' }, 'Library'), search);
  if (q) {
    const hit = S.books.filter(b => b.own === 'owned' && match(b));
    w.append(el('div', { class: 'check' + (hit.length ? ' yes' : '') }, hit.length ? hit.slice(0, 3).map(b => 'YOU OWN THIS · ' + b.title + (b.rating != null ? ' · ' + b.rating + '/10' : '') + (b.end ? ' · Finished ' + nice(b.end) : '')).join('\n') : 'Not in your owned books.'));
  }
  // Owned / Wish list tabs, with the Christian : Other ratio tucked on the right
  w.append(el('div', { class: 'tabs2' }, [['owned', 'Owned'], ['wish', 'Wish list']].map(([k, n]) => el('button', { class: 'tab2' + (u.lib === k ? ' on' : ''), 'aria-pressed': u.lib === k ? 'true' : 'false', onclick: () => set('lib', k) }, n + ' ' + B.filter(b => b.own === k).length)),
    el('span', { class: 'ratiomini', title: 'Christian : Other' }, el('span', { class: 'ratio2' }, el('i', { style: 'width:' + (B.length ? chr / B.length * 100 : 0) + '%' })), chr + ':' + (B.length - chr))));
  // one line of dropdowns
  const names = { sort: { az: 'A–Z', author: 'Author', category: 'Category', subject: 'Subject', date: 'Date' }, view: { covers: 'Covers', titles: 'Titles', detail: 'Detail' }, f: { all: 'All', reading: 'Reading', read: 'Read', lent: 'Lent out' }, cov: { dark: 'Dark', light: 'Light' } };
  const dd = (key, label, extra) => {
    const open = libMenu === key, menu = open ? el('div', { class: 'ddmenu', role: 'menu' },
      Object.entries(names[key === 'covers' ? 'cov' : key]).map(([k, n]) => el('button', { role: 'menuitemradio', 'aria-checked': u[key === 'covers' ? 'cov' : key] === k ? 'true' : 'false', class: u[key === 'covers' ? 'cov' : key] === k ? 'on' : '', onclick: () => { libMenu = null; set(key === 'covers' ? 'cov' : key, k); } }, (key === 'covers' ? 'Tone: ' : '') + n)), extra || null) : null;
    return el('span', { class: 'ddwrap' }, el('button', { class: 'dd' + (open ? ' open' : ''), 'aria-haspopup': 'menu', 'aria-label': label + ': ' + (key === 'covers' ? names.cov[u.cov] : names[key][u[key]]), 'aria-expanded': open ? 'true' : 'false', onclick: () => { libMenu = open ? null : key; render(); } },
      label + ' ▾'), menu);
  };
  const findB = missing && !coverJob ? el('button', { class: 'ddx', onclick: () => { libMenu = null; if (confirm('Look up covers and page counts for ' + missing + ' books on Open Library? This sends each title and author to openlibrary.org.')) findCovers(); else render(); } }, 'Find covers & pages (' + missing + ')') : null;
  if (!wish && !q) w.append(libProgress(true));
  w.append(el('div', { class: 'ddrow' }, dd('sort', 'Sort'), dd('view', 'View'), wish ? null : dd('f', 'Show'), dd('covers', 'Covers', findB)));
  if (coverJob) w.append(el('div', { class: 'l mt' }, 'Finding covers & pages… ' + coverJob.done + ' of ' + coverJob.n));
  // currently reading: one compact row each
  const reading = S.books.filter(b => b.own === 'owned' && b.st === 'reading');
  if (!q && !wish) for (const b of reading) w.append(el('button', { class: 'readrow', onclick: () => go('libEdit', b.id) }, el('span', { class: 'cvthumb sm28' }, coverEl(b, 'dark')),
    el('span', { class: 'grow' }, el('span', { class: 'l blk2' }, 'Reading · day ' + (b.start ? diff(today(), b.start) + 1 : '–')), el('span', { class: 'h s16 blk2' }, b.title),
      b.pages ? el('span', { class: 'ratio slim blk2' }, el('i', { style: 'width:' + Math.min(100, (b.pg || 0) / b.pages * 100) + '%' })) : null),
    el('span', { class: 'sm' }, 'p. ' + (b.pg ?? 0) + (b.pages ? '/' + b.pages : ''))));
  const open = b => () => go('libEdit', b.id);
  const rating = b => b.rating != null ? el('span', { class: 'rate' }, el('b', {}, String(b.rating)), '/10') : null;
  const sub = u.sort === 'author';
  const body = el('div', { class: 'full mt' + (sub ? ' railpad' : '') });
  if (!items.length) body.append(el('p', { class: 'l pad' }, q ? 'No matches.' : 'No books here yet. Tap + to add one.'));
  let g = null, grid = null; const anchors = {};
  items.forEach((b, i) => {
    const gk = groupOf(b);
    if (gk !== g) {
      g = gk; grid = null;
      if (gk) { const L = sub ? ((lastName(b.author)[0] || '#').toUpperCase()) : ''; const id = sub && b.author && !anchors[L] ? 'L-' + L : null; if (id) anchors[L] = 1; body.append(el('div', { class: 'gh pad' + (sub ? ' auth' : ''), id }, gk, el('span', { class: 'ghn' }, String(gcount[gk])))); }
    }
    if (u.view === 'covers') {
      if (!grid) body.append(grid = el('div', { class: 'covers pad' }));
      grid.append(el('button', { class: 'cv', 'aria-label': b.title, onclick: open(b) }, coverEl(b, i % 2 && u.cov === 'mix' ? 'light' : u.cov), el('span', { class: 'ct' + (sub ? ' subt' : '') }, b.title), b.lent ? el('span', { class: 'lentdot', title: 'Lent to ' + b.lent }, 'LENT') : null));
    } else if (u.view === 'titles') body.append(el('button', { class: 'trow' + (sub ? ' subrow' : ''), onclick: open(b) }, el('span', { class: sub ? 'subt' : 'h s16' }, b.title), b.lent ? el('span', { class: 'lenttag' }, 'Lent') : null, rating(b)));
    else body.append(el('div', { class: 'bk' }, el('button', { class: 'bkmain', onclick: open(b) }, el('span', { class: 'cvthumb' }, coverEl(b, i % 2 ? 'light' : 'dark')),
      el('span', { class: 'grow' }, el('span', { class: 'h s18 blk2' + (sub ? ' subt' : '') }, b.title),
        el('span', { class: 'sm blk2' }, [sub ? '' : b.author, u.sort === 'category' ? '' : b.cg, b.subject !== b.cg ? b.subject : ''].filter(Boolean).join(' · ')),
        !wish && (b.start || b.end) ? el('span', { class: 'sm blk2' }, (b.start ? nice(b.start) : '…') + ' to ' + (b.end ? nice(b.end) : '…') + (days(b) ? ' · ' + days(b) + ' days' : '')) : null,
        !wish ? el('span', { class: 'sm blk2' }, { not: 'Not started', reading: 'Reading', read: 'Read' }[b.st]) : null,
        b.lent ? el('span', { class: 'lenttag blk2' }, 'Lent to ' + b.lent + (b.lentOn ? ' · ' + nice(b.lentOn) + ' (' + diff(today(), b.lentOn) + ' days)' : '')) : null)),
      wish ? el('button', { class: 'own', onclick: () => { b.own = 'owned'; save(); render(); } }, 'I OWN IT') : rating(b)));
  });
  if (u.f === 'reading' && !q && !wish) { if (!reading.length) w.append(el('p', { class: 'sm mt' }, 'Nothing marked as reading. Open a book and set its status to Reading.')); } // the rows above are the list
  else w.append(body);
  if (sub && body.isConnected !== undefined && w.contains(body) && Object.keys(anchors).length > 1) w.append(azRail(anchors, body));
  return w;
}
function libEditView() {
  const orig = S.books.find(x => x.id === arg), isNew = !orig;
  const b = { ...(orig || { title: '', author: '', own: S.ui.lib, st: 'not', start: '', end: '', rating: null, cat: 'christian', cg: 'Christian', pages: null, chapters: null, subject: '', notes: '', pg: null }) };
  const F = {
    title: el('input', { class: 'in', value: b.title, maxlength: 200, placeholder: 'Type a title' }),
    author: el('input', { class: 'in', value: b.author, maxlength: 120 }),
    start: el('input', { class: 'in', type: 'date', value: b.start }), end: el('input', { class: 'in', type: 'date', value: b.end }),
    pages: el('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, value: b.pages ?? '' }),
    pg: el('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, value: b.pg ?? '' }),
    lent: el('input', { class: 'in', maxlength: 60, placeholder: 'Name', value: b.lent || '' }),
    lentOn: el('input', { class: 'in', type: 'date', value: b.lentOn || '' }),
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
    const c = cleanBook({ ...b, cg: isNew && !b.cgU ? undefined : b.cg, title: v('title'), author: v('author'), start: v('start'), end: v('end'), pages: n('pages'), pg: n('pg'), lent: F.lent.value.trim().slice(0, 60), lentOn: F.lent.value.trim() ? (isD(F.lentOn.value) ? F.lentOn.value : today()) : '', chapters: n('chapters'), subject: v('subject'), notes: v('notes') });
    if (!c) { err.textContent = 'A title is needed.'; return; }
    if (c.end && c.start && c.end < c.start) { err.textContent = 'Finished date is before the started date.'; return; }
    if (isNew) S.books.push(c); else S.books[S.books.indexOf(orig)] = c;
    S.ui.lib = c.own; save(); go('lib');
  };
  // Take photo opens the camera; Choose image opens your photos (save a cover image from the web there first)
  const usePhoto = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const v = await photoToCover(f); await phSet(orig.id, v); orig.ph = 1; save(); render(); } catch { alert('That image could not be used.'); } };
  const camIn = el('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hide', onchange: usePhoto });
  const picIn = el('input', { type: 'file', accept: 'image/*', class: 'hide', onchange: usePhoto });
  let big = null; // the book's cover, large, only when one loads
  if (!isNew && coverUrl(orig)) { const img = coverImg(coverUrl(orig), 'Cover of ' + orig.title); big = el('div', { class: 'cvbig' }, el('span', { class: 'cvbox ' + (S.ui.cov || 'dark') }, img)); img.onerror = () => big.remove(); }
  return el('div', {}, hdr(isNew ? 'Add a book' : 'Edit book', linkBtn('CANCEL', () => go('lib'))), big,
    fld('Title', F.title), el('p', { class: 'l' }, 'Book lookup by title or ISBN: planned, not built yet.'), fld('Author', F.author),
    el('div', { class: 'pair' }, fld('Pages', F.pages), fld('Chapters', F.chapters)),
    fld('Current page', F.pg),
    el('div', { class: 'pair' }, fld('Lent to', F.lent), fld('On', F.lentOn)),
    !isNew && b.lent ? el('button', { class: 'chip mt0', onclick: () => { orig.lent = ''; orig.lentOn = ''; save(); render(); } }, 'Got it back') : null,
    el('div', { class: 'l sec' }, 'Category'), (() => { const s = el('select', { class: 'in', onchange: () => { b.cg = s.value; b.cgU = 1; b.cat = CHRISTIAN_CATS.has(s.value) ? 'christian' : 'other'; } }, CATS.map(k => el('option', { value: k }, k))); s.value = b.cg || guessCat(b.cat, b.subject); return s; })(),
    el('div', { class: 'l sec' }, 'Status'), segLocal([['reading', 'Reading'], ['read', 'Read'], ['not', 'Not started']], () => b.st, k => b.st = k),
    el('div', { class: 'l sec' }, 'Library'), segLocal([['owned', 'Owned'], ['wish', 'Wish list']], () => b.own, k => b.own = k),
    el('div', { class: 'pair mt' }, fld('Started', F.start), fld('Finished', F.end)),
    fld('Subject', F.subject), el('datalist', { id: 'subjects' }, [...new Set(S.books.map(x => x.subject).filter(Boolean))].map(s => el('option', { value: s }))),
    el('div', { class: 'l sec' }, 'My rating'), rate, fld('Notes', F.notes),
    isNew ? null : el('div', { class: 'chips2 mt' }, el('span', { class: 'l' }, 'Cover'),
      el('button', { class: 'chip', onclick: () => camIn.click() }, 'Take photo'), el('button', { class: 'chip', onclick: () => picIn.click() }, 'Choose image'), camIn, picIn,
      orig.ph ? el('button', { class: 'chip', onclick: () => { orig.ph = 0; phSet(orig.id, null); save(); render(); } }, 'Remove photo') : null,
      !orig.ph && orig.cover ? el('button', { class: 'chip', onclick: () => { orig.cover = 0; save(); render(); } }, 'Remove cover') : null,
      el('button', { class: 'chip', onclick: async () => { try { await lookupCover(orig); save(); render(); if (!orig.cover) alert('No cover found on Open Library.'); } catch { alert('Open Library could not be reached.'); } } }, orig.cover ? 'Look up again' : 'Find cover')), err,
    el('button', { class: 'btn dark', onclick: saveB }, 'SAVE BOOK'),
    isNew ? null : el('button', { class: 'ghost', onclick: () => { if (confirm('Delete "' + orig.title + '"?')) { S.books.splice(S.books.indexOf(orig), 1); phSet(orig.id, null); save(); go('lib'); } } }, 'DELETE'));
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
function barChart(bars, label, empty = 'No prayer time logged yet.') { // bars: [{t, v, hi}]
  if (!bars.some(b => b.v)) return el('p', { class: 'l' }, empty);
  const n = bars.length, max = Math.max(1, ...bars.map(b => b.v)), W = 340, H = 90, cw = W / n, bw = Math.min(22, cw - 6);
  const s = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + 30), class: 'chart', role: 'img', 'aria-label': label });
  bars.forEach((b, i) => {
    const h = b.v ? Math.max(2, b.v / max * H) : 1, x = i * cw + (cw - bw) / 2;
    s.append(sv('rect', { x, y: H - h, width: bw, height: h, fill: b.hi ? COL.or : b.v ? COL.ol : COL.pl }));
    const t = sv('text', { x: x + bw / 2, y: H + 14, 'text-anchor': 'middle', class: 'ringsm' }); t.textContent = b.t; s.append(t);
    if (b.v) { const t2 = sv('text', { x: x + bw / 2, y: H + 27, 'text-anchor': 'middle', class: 'ringsm' }); t2.textContent = String(b.v); s.append(t2); }
  });
  return s;
}
let prayChartMode = 'month';
function minutePicker(onPick, logBtn) { // side-scrolling minutes: the centred value is large and bold, neighbours fade out
  const IW = 40; if (prayPick > 60) prayPick = 60;
  const vals = []; for (let v = 5; v <= 60; v += 5) vals.push(v);
  const items = vals.map(v => el('button', { class: 'mitem', 'aria-label': v + ' minutes', onclick: () => strip.scrollTo({ left: vals.indexOf(v) * IW, behavior: 'smooth' }) }, String(v)));
  const strip = el('div', { class: 'mstrip', role: 'listbox', 'aria-label': 'Minutes to log' }, el('span', { class: 'mpad' }), items, el('span', { class: 'mpad' }));
  let cur = -1;
  const sync = () => {
    const i = Math.max(0, Math.min(vals.length - 1, Math.round(strip.scrollLeft / IW)));
    items.forEach((b, j) => { const d = Math.abs(j - i); b.className = 'mitem ' + (d === 0 ? 'm0' : d === 1 ? 'm1' : 'm2'); b.setAttribute('aria-selected', d === 0 ? 'true' : 'false'); });
    if (i !== cur) { if (cur !== -1) tick(); cur = i; prayPick = vals[i]; onPick(vals[i]); }
  };
  strip.addEventListener('scroll', sync, { passive: true });
  requestAnimationFrame(() => { strip.scrollLeft = Math.max(0, vals.indexOf(prayPick)) * IW; sync(); });
  return el('div', { class: 'mrow' }, el('div', { class: 'mwrap' }, strip, el('div', { class: 'mcap l' }, 'minutes')), logBtn);
}
// ---------- Pray today: a few open requests, rotating so each one comes up ----------
const dayNo = () => Math.floor(Date.parse(today() + 'T12:00:00Z') / 864e5);
function todayCard() {
  const n = dayNo(), rows = [];
  const open = S.pray.req.filter(r => !r.ans).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.id < b.id ? -1 : 1);
  if (open.length) { const k = Math.min(3, open.length), s = (n * k) % open.length; for (let i = 0; i < k; i++) { const r = open[(s + i) % open.length]; rows.push(el('button', { class: 'tdrow', onclick: () => go('req', r.id) }, el('span', { class: 'h s16 blk2' }, r.text), r.who ? el('span', { class: 'sm blk2' }, r.who) : null)); } }
  return el('div', { class: 'today' }, el('div', { class: 'l' }, 'Pray today'),
    rows.length ? rows : el('p', { class: 'sm' }, 'Add prayer requests and a few will show here each day.'));
}
function prayView() {
  const t = today(), y = String(new Date().getFullYear()); prayDate = prayDate || t;
  const mins = S.pray.log[prayDate] || 0;
  const setMin = v => { v = Math.max(0, Math.min(1440, v)); if (v) S.pray.log[prayDate] = v; else delete S.pray.log[prayDate]; save(); render(); };
  const years = {}; for (const [k, v] of Object.entries(S.pray.log)) { const yy = k.slice(0, 4); (years[yy] ??= { d: 0, m: 0 }); if (v > 0) years[yy].d++; years[yy].m += v; }
  const cur = years[y] || { d: 0, m: 0 }, ansY = S.pray.req.filter(r => r.ans && r.ans.startsWith(y)).length;
  const reqs = S.pray.req.filter(r => reqTab === 'all' || (reqTab === 'open' ? !r.ans : r.ans)).sort((a, b) => (b.ans || b.start) > (a.ans || a.start) ? 1 : -1);
  const dIn = el('input', { class: 'in', type: 'date', value: prayDate, max: t, 'aria-label': 'Day to log', onchange: e => { if (isD(e.target.value) && e.target.value <= t) { prayDate = e.target.value; render(); } } });
  const logB = el('button', { class: 'logbox', 'aria-label': 'Log ' + prayPick + ' minutes' }, 'LOG'); logB.onclick = () => setMin(mins + prayPick);
  // chart data
  let bars;
  if (prayChartMode === 'month') {
    bars = []; const d = new Date(); d.setDate(1);
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1), key = m.getFullYear() + '-' + pad(m.getMonth() + 1);
      bars.push({ t: 'JFMAMJJASOND'[m.getMonth()], v: Object.entries(S.pray.log).filter(([k, v]) => k.startsWith(key) && v > 0).length, hi: i === 0 });
    }
  } else {
    const ys = Object.keys(years).sort(), first = +(ys[0] || y); bars = [];
    for (let yy = Math.max(first, +y - 9); yy <= +y; yy++) bars.push({ t: "'" + String(yy).slice(2), v: (years[yy] || { d: 0 }).d, hi: String(yy) === y });
  }
  return el('div', {}, hdr('Prayer', 'Private · this device'), el('h1', {}, 'Prayer life'),
    el('div', { class: 'l' }, 'Log prayer time'),
    minutePicker(v => logB.setAttribute('aria-label', 'Log ' + v + ' minutes'), logB),
    el('div', { class: 'row l mt' }, el('span', {}, (prayDate === t ? 'Today' : nice(prayDate)) + ': ' + mins + ' min logged'), mins ? linkBtn('UNDO 5', () => setMin(mins - 5)) : null),
    fld('Log a different day', dIn),
    todayCard(),
    el('div', { class: 'row sec' }, el('span', { class: 'l' }, 'Requests'), linkBtn('+ NEW REQUEST', () => go('req', 'new'))),
    chips('Show', [['open', 'Active'], ['ans', 'Answered'], ['all', 'All']], reqTab, k => { reqTab = k; render(); }),
    el('div', { class: 'full mt' }, reqs.length ? reqs.map(r => el('button', { class: 'req' + (r.ans ? ' ans' : ''), onclick: () => go('req', r.id) }, el('span', { class: 'h s18 blk2' }, r.text),
      r.ans ? [el('span', { class: 'l blk2' }, 'Answered ' + nice(r.ans)), r.notes ? el('span', { class: 'sm blk2' }, r.notes.slice(0, 140)) : null]
        : el('span', { class: 'sm blk2' }, [r.who ? 'For ' + r.who : '', 'Started ' + nice(r.start)].filter(Boolean).join(' · '))))
      : el('p', { class: 'l pad' }, reqTab === 'ans' ? 'None marked answered yet.' : 'No requests yet. Tap + to add one.')),
    el('div', { class: 'l sec' }, 'Stats · ' + y),
    el('div', { class: 'tiles t3' }, tile('Days prayed', String(cur.d), 'dk'), tile('Minutes', num(cur.m)), tile('Answered', String(ansY))),
    el('div', { class: 'row sec' }, el('span', { class: 'l' }, prayChartMode === 'month' ? 'Days prayed, month to month' : 'Days prayed, year to year'),
      el('span', {}, chips('', [['month', 'Month'], ['year', 'Year']], prayChartMode, k => { prayChartMode = k; render(); }))),
    barChart(bars, prayChartMode === 'month' ? 'Days prayed in each of the last 12 months' : 'Days prayed each year'),
    fab(() => go('req', 'new')));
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
    el('div', { class: 'full' }, GEN.map(L => row(L, 'dk')), LISTS.filter(L => L.id === 'most-common').map(L => row(L, 'dk')), LISTS.filter(L => L.id !== 'most-common').map(L => row(L, 'md'))),
    el('p', { class: 'l' }, 'Whole-Bible lists pick verses at random (Entire Bible and Excluding Prophets use 7 New Testament : 3 Old Testament). Curated lists go in order.'),
    LISTS.filter(L => L.src).map(L => el('p', { class: 'l' }, L.name + ': ' + L.src)));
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
  const ex = el('button', { class: 'btn', onclick: () => { exportBackup(); render(); } }, 'EXPORT PROGRESS');
  const f = el('input', { type: 'file', accept: 'application/json,.json', class: 'hide' });
  f.onchange = async () => {
    try {
      const file = f.files[0]; if (!file || file.size > 80e6) throw 0;
      const r = JSON.parse(await file.text()); if (!r || typeof r !== 'object' || !('done' in r || 'books' in r || 'pray' in r)) throw 0;
      if (!confirm('Replace everything on this device with this backup?')) return;
      S = clean(r);
      if (r.photos && typeof r.photos === 'object') { const ids = new Set(S.books.map(b => b.id)); for (const [id, v] of Object.entries(r.photos)) if (ids.has(id) && phOk(v)) await phSet(id, v); }
      save(); go('mem');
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
    (() => { // the reading voice
      const L = voiceList().slice().sort((a, b) => voiceScore(b) - voiceScore(a)), cur = bestVoice();
      const sel = el('select', { class: 'in', onchange: () => { S.ui.voice = sel.value; save(); } }, L.length ? L.map(v => el('option', { value: v.name }, v.name + (/premium/i.test(v.name) ? ' \u00b7 best' : /enhanced/i.test(v.name) ? ' \u00b7 better' : ''))) : el('option', { value: '' }, 'No voices found'));
      if (cur) sel.value = cur.name;
      return el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Reading voice'), sel,
        el('div', { class: 'pair' }, seg([[0.8, 'Slower'], [0.92, 'Normal'], [1.05, 'Faster']], S.ui.rate || 0.92, k => { S.ui.rate = k; save(); render(); })),
        el('button', { class: 'ghost', onclick: () => speak(refText(parse('Psalms 23:1')) || 'This is how the reading voice sounds.') }, 'PLAY A SAMPLE'),
        el('p', { class: 'sm' }, 'For a much more natural voice on iPhone: open Settings, then Accessibility, then Spoken Content, then Voices, then English. Download a voice marked Enhanced or Premium (free). Ava, Zoe and Evan are good ones. Then pick it here.'));
    })(),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Fading words (memorize page)'), seg([[true, 'On'], [false, 'Off']], S.ui.fade, k => { S.ui.fade = k; save(); render(); }),
      el('p', { class: 'sm' }, 'Each day of a verse, more of its words fade out so you have to recall them.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Memory test: words needed to pass'), seg([[60, '60%'], [75, '75%'], [90, '90%']], S.ui.pass, k => { S.ui.pass = k; save(); render(); })),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Pop quizzes on older verses'), seg([['off', 'Off'], ['some', 'Sometimes'], ['daily', 'Daily']], S.ui.popf, k => { S.ui.popf = k; save(); render(); }),
      el('p', { class: 'sm mt' }, 'Shown when you open the app, at most once a day.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Click sound (wheel and pickers)'), seg([[true, 'On'], [false, 'Off']], S.ui.snd, k => { S.ui.snd = k; save(); render(); })),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Not built yet'), el('p', { class: 'sm' }, 'Daily reminder and the feedback form.')),
    el('div', { class: 'outline' }, el('div', { class: 'l' }, 'Credits'),
      el('p', { class: 'sm' }, 'Scripture: World English Bible and Berean Standard Bible, public domain, from eBible.org.'),
      el('p', { class: 'sm' }, 'Quiz questions: Bible Quizzers by Biblical eLearning (biblicalelearning.org), via the MushroomGecko/BIBLE dataset (CC BY 4.0). Only human-written questions are used.'),
      el('p', { class: 'sm' }, 'Font: DM Mono, SIL Open Font License.')),
    el('div', { class: 'l mt' }, 'Translation: ' + S.tr.toUpperCase() + ' · Logos Memory v' + VERSION));
}


// ---------- Chapter quiz ----------
// quiz questions are built by tools/build_quiz.py (Bible Quizzers, plus labeled AI-written ones), then merged per book by tools/build_books.py.
let QZ, qz = null; const QB = {}; // QZ: question counts per chapter; QB: each book's questions, loaded only when needed
async function loadQuiz() {
  if (QZ === undefined && (view === 'quiz' || view === 'mem' || view === 'chap')) { try { QZ = await jget('data/quiz-index.json'); if (!QZ || typeof QZ.counts !== 'object') QZ = null; } catch { QZ = null; } }
  if (view === 'quiz' && arg && BOOK[arg.b] && QB[arg.b] === undefined) { try { const d = await bookData(arg.b); QB[arg.b] = d && d.quiz && typeof d.quiz.chapters === 'object' ? d.quiz.chapters : null; } catch { QB[arg.b] = null; } }
}
const qOk = q => q && typeof q.q === 'string' && Array.isArray(q.c) && q.c.length >= 2 && q.c.length <= 6 && q.c.every(x => typeof x === 'string') && Number.isInteger(q.a) && q.a >= 0 && q.a < q.c.length;
function quizPool(b, c) { // up to 10 questions from this chapter only; fewer if the chapter has fewer
  if (!QB[b]) return [];
  const mix = x => { for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const all = (QB[b][b + ' ' + c] || []).filter(qOk).map(q => ({ ...q, ch: c }));
  return mix(mix(all.filter(q => !q.ai)).concat(mix(all.filter(q => q.ai))).slice(0, 10)); // human-written first, AI-written only to fill up
}
function quizLine(p, back) {
  const k = p.b + ' ' + p.c, last = S.qlog[k];
  if (!QZ) return el('p', { class: 'sm' }, 'Chapter quiz: the question files are not on the site yet.');
  const n = Math.min(10, QZ.counts[k] || 0), nai = (QZ.ai || {})[k] || 0;
  if (!n) return el('p', { class: 'sm' }, 'No human-written quiz questions exist for ' + k + ' yet.');
  return [el('p', { class: 'sm' }, last ? 'Last quiz: ' + last.r + ' / ' + last.n + ' on ' + nice(last.d) + '.' : n + '-question chapter quiz' + ' · ' + S.qmode.toUpperCase() + ' mode.' + (nai ? ' Includes AI-written questions.' : '')),
    el('button', { class: last ? 'ghost' : 'btn', onclick: () => { qz = null; go('quiz', { b: p.b, c: p.c, back }); } }, last ? 'RETAKE QUIZ' : 'TAKE CHAPTER QUIZ')];
}
const quizBack = () => arg && arg.back ? go(arg.back[0], arg.back[1]) : go('mem'); // back to the chapter you were reading, or Memorize
function quizView() {
  const { b, c } = arg || {}; if (!BOOK[b]) return memView();
  const key = b + ' ' + c;
  if (!qz || qz.key !== key) qz = { key, items: quizPool(b, c), i: 0, pick: -1, checked: false, shown: false, right: 0 };
  const Q = qz, n = Q.items.length;
  const head2 = hdr('Chapter quiz · ' + key, linkBtn(S.qmode.toUpperCase(), () => { S.qmode = S.qmode === 'easy' ? 'hard' : 'easy'; save(); render(); }));
  if (!n) return el('div', {}, head2, el('h1', {}, 'No questions'), el('p', {}, 'There are no quiz questions for this chapter yet.'), el('button', { class: 'btn', onclick: () => quizBack() }, 'BACK'));
  if (Q.i >= n) {
    return el('div', {}, head2, el('div', { class: 'l mt' }, 'Finished'), el('div', { class: 'big' }, Q.right + ' / ' + n),
      el('p', {}, Q.right === n ? 'Every answer right.' : 'Read the chapter again and retake the quiz any time.'),
      el('button', { class: 'btn', onclick: () => { qz = null; quizBack(); } }, 'DONE'),
      el('button', { class: 'ghost', onclick: () => { qz = null; render(); } }, 'RETAKE'));
  }
  const q = Q.items[Q.i], hide = S.qmode === 'hard' && !Q.shown;
  const w = el('div', {}, head2, el('div', { class: 'row mt' }, el('span', { class: 'l o' }, 'Question ' + (Q.i + 1) + ' of ' + n), q.ai ? el('span', { class: 'aitag', title: 'This question was written by an AI tool and not checked by a person.' }, 'AI-written') : null),
    el('div', { class: 'qbar' }, el('i', { style: 'width:' + (Q.i / n * 100) + '%' })), el('div', { class: 'h s22 qq' }, q.q));
  if (hide) {
    w.append(el('div', { class: 'hidebox' }, 'Choices hidden'), el('p', { class: 'l' }, 'Hard mode: answer in your head first, then show the choices.'),
      el('div', { class: 'stick' }, el('button', { class: 'btn', onclick: () => { Q.shown = true; render(); } }, 'SHOW CHOICES')));
    return w;
  }
  w.append(el('div', { class: 'choices' }, q.c.map((t, i) => {
    let cls = 'choice';
    if (Q.checked) { if (i === q.a) cls += ' right'; else if (i === Q.pick) cls += ' wrong'; } else if (i === Q.pick) cls += ' on';
    return el('button', { class: cls, disabled: Q.checked, 'aria-pressed': i === Q.pick ? 'true' : 'false', onclick: () => { // tapping an answer checks it right away
      if (Q.checked) return; Q.pick = i; Q.checked = true; const ok = i === q.a; if (ok) Q.right++; S.quiz.a++; S.quiz[ok ? 'r' : 'w']++; tick(); save(); render();
    } }, el('span', { class: 'lt2' }, 'ABCDEF'[i]), el('span', {}, t));
  })));
  if (Q.checked) w.append(el('p', { class: 'verdict ' + (Q.pick === q.a ? 'ok' : 'no'), role: 'status' }, el('b', {}, Q.pick === q.a ? 'Right' : 'Wrong'), Q.pick === q.a ? '' : ' \u00b7 the answer is ' + 'ABCDEF'[q.a], q.ref ? ' \u00b7 ' + q.ref : ''));
  w.append(el('div', { class: 'stick' }, Q.checked
    ? el('button', { class: 'btn', onclick: () => { Q.i++; Q.pick = -1; Q.checked = false; Q.shown = false; if (Q.i >= n) { S.qlog[key] = { d: today(), r: Q.right, n }; save(); } render(); } }, Q.i + 1 >= n ? 'SEE SCORE' : 'NEXT QUESTION')
    : el('p', { class: 'l' }, 'Tap an answer.')));
  return w;
}

// ---------- time tracking, startup ----------
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const t = today(); S.secs[t] = (S.secs[t] || 0) + 1;
  if (view === 'read') { S.rd[t] = (S.rd[t] || 0) + 1; window.tickRead && window.tickRead(); }
  if (S.secs[t] % 10 === 0) save();
}, 1000);
document.addEventListener('click', e => { if (libMenu && !e.target.closest('.ddwrap')) { libMenu = null; render(); } });
window.addEventListener('scroll', () => { document.documentElement.classList.toggle('scrolled', window.scrollY > 8); if (view === 'read' && window.readScroll) window.readScroll(); if (window.railSync) window.railSync(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
jget('data/lists.json').then(d => { LISTS = Array.isArray(d.lists) ? d.lists.filter(l => l && typeof l.id === 'string' && Array.isArray(l.items)).map(l => ({ id: l.id, name: String(l.name), src: typeof l.src === 'string' ? l.src.slice(0, 200) : '', items: l.items.map(parse).filter(Boolean).map(fmt) })) : []; }).catch(() => { }).finally(() => phLoad().then(render).then(() => setTimeout(maybePopQuiz, 3600)));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
