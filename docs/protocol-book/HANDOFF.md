# Handoff: where the protocol book stands (13 Dec 2026)

Read this first in a new Claude Code session (local or cloud). Branch: `feat/protocol-book`
(mirrored to `claude/protocol-book-integration-oq1wsu`, which is the only branch the book site builds).

## Done
- Hebrew book: 512 protocols, 15 forms, 25 chapters. Book-wide consistency rules and owner decisions 1-8 applied
  (log: HEBREW-FIXES.md). Web edition in sites/protocol-book-web, preview code 1020.
- UK English edition (England-first): protocols-en, foundations-en (incl. 1.23 Working in England, EN only),
  forms-en. Build: `LANG_ED=en node render.mjs` -> out/en. Validate: `python3 -I validate_en.py protocols-en/*.json foundations-en/*.json`.
  6 protocols left out of the UK edition via uk_scope.json (not-for-therapists). Plasma form hidden in EN (`hideInEn`).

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
1. English web edition (gen_web for out/en) with its own index page linking 1.23.
2. UK sales page once Gumroad exists. Instagram story assets: re-render with a real CTA once payment is live.
3. Recheck UK licensing after 13 Jan 2027 (update 1.23 and its "Last checked" line).
