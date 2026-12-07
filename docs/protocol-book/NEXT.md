# Where we stopped (protocol book), Dec 2026

Done and pushed (branches claude/protocol-book-integration-oq1wsu and feat/protocol-book):
- Bonuses: bonus-moments (18 in-the-room situations, moments.json), bonus-can-i (contraindications by condition).
- Protocol 25.18 "סוף הטיפול: קובעים את הפעם הבאה" (511 protocols).
- out/search.html opens out/book.pdf at the exact page (map out/book-pages.json written by book_pdf.py).
- Web edition for phones: gen_web.mjs -> out/web (access code from WEB_CODE; owner chose the code, build with
  WEB_CODE=<code> node gen_web.mjs). NOT published. Hosting decision waits for the owner (Vercel Pro billing check,
  LAWYER-QUESTIONS 24).

Open items, in order:
1. Search ranking for "condition + device" questions (e.g. pacemaker + microcurrent ranks 24.9 above the moment).
   Two attempts (condition boost, normalised stop words) lowered the question index from 145 to 138, so both were
   reverted. Use the question index count from build_book.mjs as the regression test (currently 143 of 149; it
   moves when protocols change during the review).
2. DONE: start page points to the bonuses and recommends Acrobat Reader.

3. DONE: make_bundle.mjs -> out/bundle (folder + zip, start page, fonts embedded).
- DONE (owner approved Dec 2026): treatment tracking forms bonus, 11 forms in tracking/*.json, `node gen_tracking.mjs` after gen_bonuses.mjs and before make_bundle.mjs -> out/bonus-tracking.pdf, out/tracking/*.pdf, out/tracking.html. Lawyer to review once, like the intake forms.
4. Layer-2 review workflow (run wf_be535d81-b4e): collect applied fixes and owner questions, rerun render/qa,
   rebuild book, bonuses, handouts, ask, web; send the owner the owner-decision list in Hebrew.
5. build_spread print CSS: the max-width:900px media rule applies in print (extra page in single-protocol PDFs).

Web edition in the repo: sites/protocol-book-web (a copy of out/web, built with the owner's code).
To refresh: WEB_CODE=<code> node docs/protocol-book/gen_web.mjs, then
find sites/protocol-book-web -mindepth 1 ! -name vercel.json -delete && cp -a docs/protocol-book/out/web/. sites/protocol-book-web/
Vercel: a separate project from this repo, Root Directory = sites/protocol-book-web, Framework = Other, no build command.

## Web edition: digital book look (owner, Dec 2026)
- Page turn, cover animation and paper sound are OFF (owner: pages should move normally). Kept behind `BOOK_FX` in web-api/fx.js.
- Opening and home page show the book itself (the printed cover as a book with spine and page edges, img/book-cover.jpg).
- Protocol and foundation pages are styled as book pages: paper page, running head with the chapter, the book's step cards,
  and a page footer with the previous and next page and the protocol number.
- Waiting on the owner: a new book name (proposed "התנ״ך של הקוסמטיקאית") and possibly her own face-anatomy picture for the cover.
- DONE: step videos live on Cloudflare R2 (bucket kalmea-book-videos, public r2.dev address in video-base.txt, folder in video-key.txt).
  1024 files uploaded (512 videos + posters). gen_web.mjs reads video-base.txt; VIDEO_BASE= (empty) builds without videos.
