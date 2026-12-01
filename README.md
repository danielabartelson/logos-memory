# Logos Memory v0.1
Static web app. Host the folder on GitHub Pages. Progress lives only on each person's device.
## Setup (once)
1. Download from eBible.org: the World English Bible **Protestant edition** USFM zip (engwebp_usfm.zip) and the Berean Standard Bible USFM zip (engbsb_usfm.zip). Unzip each.
2. `python3 tools/build_data.py web <unzipped web folder>` and `python3 tools/build_data.py bsb <unzipped bsb folder>`. Check the verse totals it prints (about 31,100 for each).
3. Put the DM Mono Regular .woff2 file in `fonts/DMMono-Regular.woff2` (from Google Fonts, self-hosted so no outside requests are needed).
4. Test locally: `python3 -m http.server`, then open http://localhost:8000.
## Safety
Strict Content-Security-Policy (own files only), no innerHTML, imported files are validated, verse data is read-only static files. On GitHub: turn on 2FA and protect `main`.
## Not built yet
Library, Prayer, Quiz, Review, Favorites, My Own List, chapter synopses, reminders, installable icon.
