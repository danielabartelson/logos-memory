#!/usr/bin/env python3
"""Convert an unzipped eBible.org USFM folder into data/<code>.json for Logos Memory.

Usage:
    python3 tools/build_data.py web  path/to/unzipped/engwebp_usfm
    python3 tools/build_data.py bsb  path/to/unzipped/engbsb_usfm

Output shape: {"Genesis": {"1": {"1": "In the beginning...", ...}, ...}, ...}
Only the 66 Protestant books are kept. Verse text is copied from the files;
nothing is added. Footnotes, cross references, headings and Strong's numbers
are removed. The script prints checks at the end: read them.
"""
import json, os, re, sys

BOOKS = [("GEN","Genesis"),("EXO","Exodus"),("LEV","Leviticus"),("NUM","Numbers"),("DEU","Deuteronomy"),
 ("JOS","Joshua"),("JDG","Judges"),("RUT","Ruth"),("1SA","1 Samuel"),("2SA","2 Samuel"),("1KI","1 Kings"),
 ("2KI","2 Kings"),("1CH","1 Chronicles"),("2CH","2 Chronicles"),("EZR","Ezra"),("NEH","Nehemiah"),
 ("EST","Esther"),("JOB","Job"),("PSA","Psalms"),("PRO","Proverbs"),("ECC","Ecclesiastes"),
 ("SNG","Song of Solomon"),("ISA","Isaiah"),("JER","Jeremiah"),("LAM","Lamentations"),("EZK","Ezekiel"),
 ("DAN","Daniel"),("HOS","Hosea"),("JOL","Joel"),("AMO","Amos"),("OBA","Obadiah"),("JON","Jonah"),
 ("MIC","Micah"),("NAM","Nahum"),("HAB","Habakkuk"),("ZEP","Zephaniah"),("HAG","Haggai"),
 ("ZEC","Zechariah"),("MAL","Malachi"),("MAT","Matthew"),("MRK","Mark"),("LUK","Luke"),("JHN","John"),
 ("ACT","Acts"),("ROM","Romans"),("1CO","1 Corinthians"),("2CO","2 Corinthians"),("GAL","Galatians"),
 ("EPH","Ephesians"),("PHP","Philippians"),("COL","Colossians"),("1TH","1 Thessalonians"),
 ("2TH","2 Thessalonians"),("1TI","1 Timothy"),("2TI","2 Timothy"),("TIT","Titus"),("PHM","Philemon"),
 ("HEB","Hebrews"),("JAS","James"),("1PE","1 Peter"),("2PE","2 Peter"),("1JN","1 John"),("2JN","2 John"),
 ("3JN","3 John"),("JUD","Jude"),("REV","Revelation")]
CODE = dict(BOOKS)

# Paragraph-level markers whose own line content is NOT verse text (titles, headings, intro material).
SKIP = re.compile(r'^\\(id|ide|h|toc\d?|mt\d?|mte\d?|ms\d?|mr|s\d?|sr|r|d|sp|cl|cp|cd|rem|sts|usfm|qa|imt\d?|is\d?|ip|ipi|im|imi|ipq|imq|ipr|iq\d?|ib|ili\d?|iot|io\d?|ior|iex|imte|ie|restore)\b')
NOTE = re.compile(r'\\(f|fe|x|ef|ex)\s.*?\\\1\*', re.S)
WATTR = re.compile(r'\|[^\\]*?(?=\\\+?\w+\*)')  # "|strong=..." before a closing marker like \w* or \+w*
MARK = re.compile(r'\\\+?[a-z]+\d*\*?')

def clean(t):
    t = NOTE.sub('', t)
    t = WATTR.sub('', t)
    t = MARK.sub('', t)
    t = t.replace('¶', ' ')
    return re.sub(r'\s+', ' ', t).strip()

def parse(path):
    data, book, ch, v = {}, None, None, None
    text = open(path, encoding='utf-8-sig').read()
    text = NOTE.sub('', text)  # notes can span lines
    for line in text.splitlines():
        s = line.strip()
        if not s: continue
        m = re.match(r'^\\id\s+(\w{3})', s)
        if m:
            book = CODE.get(m.group(1).upper())
            continue
        if not book: return book, None
        m = re.match(r'^\\c\s+(\d+)', s)
        if m:
            ch, v = m.group(1), None
            data.setdefault(ch, {})
            continue
        if ch is None or SKIP.match(s):
            continue
        # a line may hold paragraph markers, then one or more \v markers
        parts = re.split(r'\\v\s+(\d+)(?:-\d+)?\s*', s)
        head, rest = parts[0], parts[1:]
        if v is not None:
            data[ch][v] = (data[ch][v] + ' ' + head)
        for i in range(0, len(rest), 2):
            v = rest[i]
            data[ch][v] = data[ch].get(v, '') + ' ' + rest[i+1]
    for c in data:
        for k in data[c]:
            data[c][k] = clean(data[c][k])
    return book, data

def main():
    if len(sys.argv) != 3 or not re.fullmatch(r'[a-z]{2,6}', sys.argv[1]):
        sys.exit(__doc__)
    code, folder = sys.argv[1], sys.argv[2]
    out = {}
    for name in sorted(os.listdir(folder)):
        if name.lower().endswith(('.usfm', '.sfm')):
            book, data = parse(os.path.join(folder, name))
            if book and data: out[book] = data
    ordered = {n: out[n] for _, n in BOOKS if n in out}
    missing = [n for _, n in BOOKS if n not in out]
    total = sum(len(c) for b in ordered.values() for c in b.values())
    blank = [f'{b} {c}:{v}' for b, bd in ordered.items() for c, cd in bd.items() for v, t in cd.items() if not t]
    leftovers = [f'{b} {c}:{v}' for b, bd in ordered.items() for c, cd in bd.items() for v, t in cd.items() if re.search(r'[\\|]|strong=', t)]
    chapters = sum(len(b) for b in ordered.values())
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', code + '.json')
    with open(dest, 'w', encoding='utf-8') as f:
        json.dump(ordered, f, ensure_ascii=False, separators=(',', ':'))
    print(f'Books: {len(ordered)} of 66' + (f'  MISSING: {missing}' if missing else ''))
    print(f'Chapters: {chapters} (expected 1,189)')
    print(f'Numbered verses: {total:,} (about 31,100 expected)')
    print(f'Blank verses: {len(blank)} {blank}')
    print(f'Verses with leftover markup: {len(leftovers)} {leftovers[:10]}')
    print(f'Wrote {os.path.normpath(dest)} ({os.path.getsize(dest):,} bytes)')

if __name__ == '__main__':
    main()
