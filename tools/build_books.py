"""Merge the per-book quiz and Matthew Henry files into one file per book.

Run after build_quiz.py and build_henry.py:
  python3 tools/build_books.py

Reads  data/quiz/<Book>.json, data/quiz/index.json, data/henry/<Book>.json
Writes data/books/<Book>.json  = {"quiz": {...}, "henry": {...}}
       data/quiz-index.json
One file per book keeps the whole app under GitHub's 100-files-per-upload limit.
"""
import glob, json, os, shutil

here = os.path.join(os.path.dirname(__file__), '..', 'data')
out = os.path.join(here, 'books')
os.makedirs(out, exist_ok=True)
names = {os.path.basename(p) for p in glob.glob(os.path.join(here, 'quiz', '*.json')) + glob.glob(os.path.join(here, 'henry', '*.json'))}
names.discard('index.json')
for n in sorted(names):
    d = {}
    for key, sub in (('quiz', 'quiz'), ('henry', 'henry')):
        p = os.path.join(here, sub, n)
        if os.path.exists(p): d[key] = json.load(open(p))
    with open(os.path.join(out, n), 'w') as f: json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
shutil.copy(os.path.join(here, 'quiz', 'index.json'), os.path.join(here, 'quiz-index.json'))
print(len(names), 'book files written to data/books')
