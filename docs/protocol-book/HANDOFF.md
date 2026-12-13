# Handoff: where the protocol book stands (13 Dec 2026, updated after the English web edition)

Read this first in a new Claude Code session (local or cloud). Branch: `feat/protocol-book`
(mirrored to `claude/protocol-book-integration-oq1wsu`, which is the only branch the book site builds).

## Done
- Hebrew book: 512 protocols, 15 forms, 25 chapters. Book-wide consistency rules and owner decisions 1-8 applied
  (log: HEBREW-FIXES.md). Web edition in sites/protocol-book-web, preview code 1020.
- UK English edition (England-first): protocols-en, foundations-en (incl. 1.23 Working in England, EN only),
  forms-en. Build: `LANG_ED=en node render.mjs` -> out/en. Validate: `python3 -I validate_en.py protocols-en/*.json foundations-en/*.json`.
  6 protocols left out of the UK edition via uk_scope.json (not-for-therapists). Plasma form hidden in EN (`hideInEn`).
- UK English web edition (13 Dec 2026), published under sites/protocol-book-web/en (book.kalmea.app/en/), same access code as
  the Hebrew preview. It is the SAME site as the Hebrew one, left to right: `LANG_ED=en node gen_web.mjs` (gen_web.mjs has
  `T(hebrew, english)` for every string; without LANG_ED the Hebrew build is byte-identical, checked on 599 files).
  It has: at-a-glance card (card_lib.mjs `en`), reading bar with step tracker, checks, stop points, common mistakes, what to
  say, favourites and recent pages, search (gen_ask.mjs, English tokenizer), find a protocol (gen_finder.py), forms,
  client sheets (gen_handouts.mjs), 18 "when it happens in the room" pages (moments-en.json), 3D cover and icons
  (build_cover.mjs, mockup.py with PB_LTR), offline download, add to home screen, manifest and service worker.
  Build order (all with LANG_ED=en): render.mjs, gen_ask.mjs, gen_finder.py, gen_handouts.mjs, build_cover.mjs, then
  `WEB_CODE=<code> node gen_web.mjs` -> out/web-en; publish = replace sites/protocol-book-web/en with it.
  Tested in a real browser at phone and desktop width (88 checks: card, route jump, tracker, favourites, recent, search,
  offline download and offline opening, remove download, no sideways scroll, no console errors).
- Hidden in the English edition on purpose (they would show Hebrew or promise something that is not live): printable
  documents centre (docs/index.html, Hebrew only), flipbook and "read in the book" links (no page pictures for EN),
  step videos (Hebrew), PDF download link, sales page.
- Local (Windows) builds: gen_*.mjs use `decodeURIComponent(new URL(import.meta.url).pathname)...` for DIR; python3 must
  be a real Python with Pillow and numpy; PYTHONUTF8=1 for gen_finder.py; build_cover.mjs needs the `playwright` package
  (set NODE_PATH, and PB_CHROME=<chrome.exe> to use the installed Chrome).
## Cost rules (Vercel)
- App project ignores docs/ and sites/ (root vercel.json ignoreCommand). Book project builds only when
  sites/protocol-book-web changes, and only on the claude/ branch. Batch site changes into one push.

## Waiting on the owner
1. Delete the Vercel token she pasted in chat earlier.
2. Grow for the book: add GROW_API_KEY, GROW_API_BASE, GROW_PAGE_CODE, GROW_USER_ID to project
   kalmea-protocol-book, Preview only (values are sensitive: never read or paste them). Then: enable payment on the
   preview only, one test purchase with her approval, refund, verify access code.
3. Ask Adir: same Grow page code for the book or a separate one; approve book.kalmea.app/api/thanks and /api/notify.
4. Decisions: 14.6 keep pregnancy form (recommended); unify level label to "בינונית" (recommended);
   UK reviewer (costs money, needs approval); Gumroad account for UK sales.

## Next improvements (recommended order)
1. DONE (13 Dec 2026): English web edition. Still open for it: UK reviewer pass over moments-en.json (translated from Hebrew,
   not reviewed by a UK professional); English printable documents centre; English step videos; flipbook once EN page pictures exist.
   Known weak search queries in EN: "roaccutane wax" ranks 15.25 around 12th, "blood thinners" is weak.
   Service workers (fixed 13 Dec 2026, owner approved): Hebrew (scope /, caches `pb-<ver>`) and English (scope /en/, caches
   `pbe-<ver>`) now only ever delete caches with their own prefix on activate, so neither edition wipes the other's offline copy.
   Before the fix a first Hebrew visit deleted the English cache. Storage keys are separate too (`pb-fav` / `pb-en-fav`, etc.).
   The only Hebrew output that changed is sw.js (that one filter); sites/protocol-book-web/sw.js was patched the same way.
   Tested on one origin (Hebrew at /, English at /en/): both downloaded, both open offline, a simulated Hebrew deploy leaves the
   English cache intact and Hebrew re-saves itself, removing one download leaves the other (30 checks; the old sw.js fails 4 of them).
2. UK sales page once Gumroad exists. Instagram story assets: re-render with a real CTA once payment is live.
3. Recheck UK licensing after 13 Jan 2027 (update 1.23 and its "Last checked" line).
