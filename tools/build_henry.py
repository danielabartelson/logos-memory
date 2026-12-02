"""Build data/henry/<Book>.json from the Matthew Henry bundle.

The bundle (logos-henry-bundle.bin) is gzip-compressed JSON: {"John 15": [paragraph, ...], ...},
the chapter introductions ("p.intro") from CCEL's Commentary on the Whole Bible.

Nothing is rewritten. Each chapter is stored as:
  f = Henry's first five sentences, word for word
  r = the rest of his introduction, word for word (shown under "See more")

Usage: python3 tools/build_henry.py logos-henry-bundle.bin
"""
import gzip, json, os, re, sys

# Words that end with a period but do not end a sentence in Henry's text.
ABBR = set('''ver v vv ch chap cp comp ib ibid viz i e ie eg sc see
gen exod ex lev num deut deu josh jos judg jud sam kgs ki chron chr ch ezra ez neh esth job ps psal prov pr eccl ec
song cant isa is jer lam ezek dan hos joel amos obad jon mic nah hab zeph hag zech mal matt mat mark mk luke lk john jn
acts rom cor gal eph phil col thess th tim tit phlem phm heb jam jas pet jude rev mr dr st b c a d'''.split())
ROMAN = re.compile(r'^(?=[ivxlc])c{0,3}(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$', re.I)


def sentences(text):
    """Split into sentences without changing a single character."""
    out, start = [], 0
    for m in re.finditer(r'[.?!]["”’)]?\s+(?=["“‘(]?[A-Z0-9])', text):
        before = text[start:m.start() + 1].split()
        last = re.split(r'[—:(]', before[-1])[-1] if before else ''
        word = last.lower().rstrip('.?!').strip('"“')
        praw = before[-2].lower() if len(before) > 1 else ''
        prev = praw.rstrip('.,;')
        if text[m.start()] != '.':
            pass   # ? and ! always end a sentence
        elif re.match(r'^[\d\-]+$', word):
            # "ver. 1." or "Heb. xi. 3." ends a sentence; a bare "1." after a dash or a full stop starts a list item
            if not (prev in ABBR or ROMAN.match(prev) or praw.endswith(',')):
                continue
        elif word in ABBR or ROMAN.match(word) or len(word) <= 1:
            continue   # "ver. 3", "Ps. cxix.", "I." and the like
        out.append(text[start:m.end()].strip()); start = m.end()
    if text[start:].strip(): out.append(text[start:].strip())
    return out


def main(path):
    data = json.loads(gzip.open(path).read())
    books = {}
    for key, paras in data.items():
        book = key.rsplit(' ', 1)[0]
        first, rest, n = [], [], 0
        for p in paras:
            if n >= 5:
                if not rest: rest.append('')   # a leading blank means "See more" starts a new paragraph
                rest.append(p); continue
            s = sentences(p)
            take = s[:5 - n]; n += len(take)
            first.append(' '.join(take))
            if len(s) > len(take): rest.append(' '.join(s[len(take):]))
        books.setdefault(book, {})[key] = {'f': ' '.join(first)} | ({'r': '\n\n'.join(rest)} if rest else {})
    out = os.path.join(os.path.dirname(__file__), '..', 'data', 'henry')
    os.makedirs(out, exist_ok=True)
    for b, d in books.items():
        with open(os.path.join(out, b.replace(' ', '_') + '.json'), 'w') as f: json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    print(len(data), 'chapters,', len(books), 'books written to data/henry')


if __name__ == '__main__':
    main(sys.argv[1])
