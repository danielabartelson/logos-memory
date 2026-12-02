#!/usr/bin/env python3
"""Build data/quiz.json from the MushroomGecko/BIBLE dataset (.parquet, CC BY 4.0).

Usage:
    pip install pyarrow pandas
    python3 tools/build_quiz.py path/to/file.parquet [more.parquet ...]

Rules:
  * Rows whose qa_extraction says "Obtained directly from the source." are the human-written
    Bible Quizzers questions from Biblical eLearning, and are always used.
  * Machine-written rows (NotebookLM) are added ONLY to chapters with fewer than 10 human
    questions, and each is marked "ai": 1 so the app can label it. (User's choice, Dec 2026.)
  * Question text is copied unchanged. Nothing is written or reworded.
  * Each question is filed under the chapter named in its "(Book c:v)" reference.

The script prints a report. Read it before using the output: if it cannot find the
question, choice or answer columns, it stops and lists the columns it saw.
"""
import json, os, re, sys
import pandas as pd

KEEP = 'obtained directly from the source.'
BOOKS = ['Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel','1 Kings','2 Kings',
 '1 Chronicles','2 Chronicles','Ezra','Nehemiah','Esther','Job','Psalms','Proverbs','Ecclesiastes','Song of Solomon','Isaiah','Jeremiah',
 'Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos','Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah',
 'Malachi','Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians','Philippians',
 'Colossians','1 Thessalonians','2 Thessalonians','1 Timothy','2 Timothy','Titus','Philemon','Hebrews','James','1 Peter','2 Peter',
 '1 John','2 John','3 John','Jude','Revelation']
CHAPTERS = dict(zip(BOOKS, [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,
 28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22]))
ALIAS = {'gen':'Genesis','exod':'Exodus','ex':'Exodus','lev':'Leviticus','num':'Numbers','deut':'Deuteronomy','josh':'Joshua',
 'judg':'Judges','psalm':'Psalms','ps':'Psalms','psa':'Psalms','prov':'Proverbs','eccl':'Ecclesiastes','eccles':'Ecclesiastes',
 'song of songs':'Song of Solomon','song':'Song of Solomon','isa':'Isaiah','jer':'Jeremiah','lam':'Lamentations','ezek':'Ezekiel',
 'dan':'Daniel','hos':'Hosea','obad':'Obadiah','mic':'Micah','nah':'Nahum','hab':'Habakkuk','zeph':'Zephaniah','hag':'Haggai',
 'zech':'Zechariah','mal':'Malachi','matt':'Matthew','mt':'Matthew','mk':'Mark','lk':'Luke','jn':'John','rom':'Romans',
 'gal':'Galatians','eph':'Ephesians','phil':'Philippians','col':'Colossians','heb':'Hebrews','jas':'James','rev':'Revelation',
 'philem':'Philemon','tit':'Titus','neh':'Nehemiah','esth':'Esther','chron':'Chronicles',
 'kgs':'Kings','kg':'Kings','am':'Amos','php':'Philippians','pr':'Proverbs','obad':'Obadiah'}

def book(name):
    s = re.sub(r'\s+', ' ', name.strip().rstrip('.')).lower()
    s = re.sub(r'^(i{1,3})\s', lambda m: str(len(m.group(1))) + ' ', s)  # "I John" -> "1 John"
    for b in BOOKS:
        if b.lower() == s: return b
    m = re.match(r'^([123]) ?(.+)$', s)
    num, rest = (m.group(1) + ' ', m.group(2)) if m else ('', s)
    full = ALIAS.get(rest.rstrip('.'))
    if full:
        cand = (num + full) if num else full
        if cand in BOOKS: return cand
    for b in BOOKS:  # unique prefix, e.g. "Deut", "1 Cor", "2 Thess"
        bl = b.lower()
        if num and not bl.startswith(num): continue
        if bl[len(num):].startswith(rest) and len(rest) >= 3: return b
    return None

REF = re.compile(r'\(([1-3I]{0,3}\s?[A-Za-z][A-Za-z .]+?)\s+(\d{1,3})(?::(\d{1,3}))?(?:\s*[-–]\s*(\d{1,3}))?f{0,2}[a-z]?(?:\s*[,;][^()]*)?\)')

def pick(cols, *names):
    low = {c.lower(): c for c in cols}
    for n in names:
        if n in low: return low[n]
    return None

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    df = pd.concat([pd.read_parquet(p) for p in sys.argv[1:]], ignore_index=True)
    cols = list(df.columns)
    print(f'Rows read: {len(df):,}\nColumns: {cols}')
    ext = pick(cols, 'qa_extraction')
    qcol = pick(cols, 'question', 'prompt', 'query')
    lcol = pick(cols, 'choices', 'options', 'answers')
    letter_cols = [pick(cols, x) for x in ('a', 'b', 'c', 'd')] if all(pick(cols, x) for x in ('a', 'b', 'c', 'd')) else \
                  [pick(cols, 'option_' + x) for x in 'abcd'] if all(pick(cols, 'option_' + x) for x in 'abcd') else None
    acol = pick(cols, 'answer', 'correct_answer', 'correct', 'label', 'answer_key')
    catcol = pick(cols, 'category', 'book')
    if not (ext and qcol and acol and (lcol or letter_cols)):
        sys.exit(f'\nSTOP: could not find the needed columns (qa_extraction={ext}, question={qcol}, choices={lcol or letter_cols}, answer={acol}).\n'
                 'Send this report to Claude so the script can be adjusted.')
    print('\nFirst row, as stored:'); print(df.iloc[0].to_dict())
    human = df[ext].astype(str).str.strip().str.lower() == KEEP
    kept = pd.concat([df[human], df[~human]])  # human rows first
    is_ai = {i: not h for i, h in zip(df.index, human)}
    print(f'\nRows marked "Obtained directly from the source.": {len(kept):,} of {len(df):,}')
    out, skipped = {}, {'no reference': 0, 'unknown book': 0, 'bad chapter': 0, 'bad choices': 0, 'bad answer': 0}
    examples = {k: None for k in skipped}
    for idx, r in kept.iterrows():
        q = str(r[qcol]).strip()
        ch = list(r[lcol]) if lcol is not None else [r[c] for c in letter_cols]
        ch = [str(x).strip() for x in ch if x is not None and str(x).strip()]
        if not 2 <= len(ch) <= 6: skipped['bad choices'] += 1; examples['bad choices'] = examples['bad choices'] or q; continue
        a = r[acol]; ai = None
        if isinstance(a, (int, float)) and not pd.isna(a) and 0 <= int(a) < len(ch): ai = int(a)
        else:
            s = str(a).strip()
            if re.fullmatch(r'[A-Fa-f]', s) and ord(s.upper()) - 65 < len(ch): ai = ord(s.upper()) - 65
            elif re.fullmatch(r'\d', s) and int(s) < len(ch): ai = int(s)
            elif s in ch: ai = ch.index(s)
        if ai is None: skipped['bad answer'] += 1; examples['bad answer'] = examples['bad answer'] or f'{q} | answer={a!r}'; continue
        m = REF.search(q)
        cat = book(str(r[catcol])) if catcol else None
        if not m and cat:   # e.g. "...described in Isaiah 1:5-6?" with no brackets: the file's book plus the first c:v
            m2 = re.search(r'(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?', q)
            if m2: m = type('M', (), {'group': staticmethod(lambda n, g=(None, cat, m2.group(1), m2.group(2), m2.group(3)): g[n])})()
        if not m: skipped['no reference'] += 1; examples['no reference'] = examples['no reference'] or q; continue
        b = book(m.group(1))
        if cat and cat != b: b = cat   # the file's own book wins (e.g. "Jon 2:1" in the Jonah file)
        if not b: skipped['unknown book'] += 1; examples['unknown book'] = examples['unknown book'] or m.group(0); continue
        c, v1, v2 = int(m.group(2)), m.group(3), m.group(4)
        if v1 is None and CHAPTERS[b] == 1: v1, c = str(c), 1   # "(Obad 3)" means verse 3 of the only chapter
        if not 1 <= c <= CHAPTERS[b]: skipped['bad chapter'] += 1; examples['bad chapter'] = examples['bad chapter'] or m.group(0); continue
        ref = f'{b} {c}' + (f':{v1}' if v1 else '') + (f'-{v2}' if v1 and v2 else '')
        item = {'q': q, 'c': ch, 'a': ai, 'ref': ref}
        lst = out.setdefault(f'{b} {c}', [])
        if is_ai[idx]:
            if sum(1 for x in lst if not x.get('ai')) >= 10: continue   # enough human questions already
            item['ai'] = 1
        lst.append(item)
    total = sum(len(v) for v in out.values())
    covered = len(out); full = sum(1 for v in out.values() if len(v) >= 10)
    nai = sum(1 for v in out.values() for x in v if x.get('ai'))
    print(f'\nAI-written questions added (labeled): {nai:,}')
    print(f'Questions kept: {total:,}\nChapters with questions: {covered:,} of 1,189  ({full:,} have 10 or more)')
    print('Skipped:', skipped)
    for k, e in examples.items():
        if e: print(f'  example of "{k}": {e[:160]}')
    # One small file per book (loaded only when needed) plus an index of how many questions each chapter has.
    qdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'quiz')
    os.makedirs(qdir, exist_ok=True)
    for f in os.listdir(qdir):
        if f.endswith('.json'): os.remove(os.path.join(qdir, f))
    books = {}
    for key, qs in out.items(): books.setdefault(key.rsplit(' ', 1)[0], {})[key] = qs
    for b, chs in books.items():
        with open(os.path.join(qdir, b.replace(' ', '_') + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'chapters': chs}, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(qdir, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump({'source': 'Bible Quizzers, Biblical eLearning (biblicalelearning.org), via Hugging Face MushroomGecko/BIBLE (CC BY 4.0). '
                             'Only rows marked "Obtained directly from the source."', 'counts': {k: len(v) for k, v in out.items()}, 'ai': {k: sum(1 for x in v if x.get('ai')) for k, v in out.items() if any(x.get('ai') for x in v)}}, f, separators=(',', ':'))
    size = sum(os.path.getsize(os.path.join(qdir, f)) for f in os.listdir(qdir))
    print(f'\nWrote {len(books)} book files + index.json to {os.path.normpath(qdir)} ({size:,} bytes in all)')

if __name__ == '__main__':
    main()
