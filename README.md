# Logos Memory v0.3

A static web app for memorizing Scripture, hosted on GitHub Pages. Each person's progress is saved only on their own device.

## What's in this folder
| File | What it does |
|---|---|
| index.html | The page. Holds the strict security policy (own files only). |
| app.js | All app logic and screens. |
| style.css | Design (Dieter Rams style, olive / yellow / orange palette). |
| sw.js | Offline support. Network first, so updates on GitHub show up right away when online. |
| manifest.webmanifest, icon*.png, apple-touch-icon.png | Home-screen app icon and name. |
| fonts/DMMono-Regular.woff2, fonts/OFL.txt | DM Mono font and its license (SIL Open Font License). |
| data/lists.json | The 10 curated lists (references only, no verse text). |
| data/web.json | **Not included here.** Keep the one already in your GitHub repo. |
| tools/build_data.py | Turns an eBible.org USFM folder into data/web.json or data/bsb.json. |
| tools/build_quiz.py | Turns the Bible Quizzers .parquet file into data/quiz.json (human-written rows only). |
| data/quiz.json | **Not included yet.** Built once the question file arrives. Until then the quiz shows a "waiting" note. |

## Updating the GitHub site
Upload every file and folder from this zip into the repo and replace the old ones. **Do not delete `data/web.json`** in the repo.

## Building Bible text files (only if needed)
1. From eBible.org, download the USFM zip: `engwebp_usfm.zip` (WEB, Protestant edition) or `engbsb_usfm.zip` (BSB). Unzip it.
2. Run `python3 tools/build_data.py web <unzipped folder>` (or `bsb`).
3. Check the printed results: 66 books, 1,189 chapters, about 31,100 verses, and 0 verses with leftover markup.

## Safety
Strict Content-Security-Policy (the page loads only its own files). There is no innerHTML, so typed text is never treated as code. Imported backups are checked field by field. Verse data is read-only. On GitHub, turn on 2FA and protect `main`.

## Not built yet
Quiz questions file (data/quiz.json), chapter summaries (needs the Matthew Henry files), Most Common Verses list, BSB text file, book lookup and cover pictures, feedback form, reminders.
