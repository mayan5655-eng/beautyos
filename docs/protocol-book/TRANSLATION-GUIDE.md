# UK edition translation guide (en-GB)

English title (owner delegated the choice, 9 Dec 2026): **The Beauty Therapist's Bible**.
Read UK-EDITION.md and STYLE.md first. The pilot files in `protocols-en/` (03-01, 06-07, 17-01) are the reference for tone.

## Output
- `protocols/<file>.json` -> `protocols-en/<same file>.json`; `foundations/<file>.json` -> `foundations-en/<same file>.json`.
- Same JSON: keys, key order, nesting, list lengths. Translate human-readable strings only. Add top-level `"lang": "en-GB"`.
- Never change: id, number, chapter, status, forms, reviewed, file names of photos and illustrations, `{{form:id}}` tokens,
  cross-references like 1.5 or 16.15, English source titles and URLs.
- Keep `<b>..</b>` exactly as in the source string. `[[term]]` links: translate the term, and the page glossary must have an
  entry whose label is that same English term (the render.mjs glossary check).
- No Hebrew characters may remain.

## Language
- British English spelling (colour, centre, oxidise, licence as noun, practise as verb), metric units, 24-hour-free plain times.
- Plain, calm, practical, second person to the therapist. "the client"; "she" only where natural.
- No exclamation marks, no ellipses, no emoji, no curly quotes, no em or en dashes as punctuation (number ranges like 4–6 are fine).
- No device model numbers (same rule as the Hebrew).

## Fixed terms (use exactly these)
| Hebrew idea | English |
|---|---|
| קוסמטיקאית | beauty therapist |
| לקוחה | client |
| קליניקה | salon |
| הצהרת בריאות | consultation form (form title: keep the {{form:}} token) |
| טבלת קפדני / רגיל / פחות קפדני | the stricter / standard / less strict column |
| מבחן רגישות | patch test |
| הוראות אחרי טיפול | aftercare |
| פיצפטריק | Fitzpatrick scale (label in glossary: "Fitzpatrick scale") |
| קומדונים | comedones |
| מיליה | milia |
| ניקוי כפול | double cleanse |
| פיגמנטציה אחרי דלקת | PIH (post-inflammatory hyperpigmentation) |
| ואזלין | petroleum jelly |
| צמר גפן | cotton wool |
| איפור | make-up |
| גלאנס: זמן / עומק / סוגי עור / הריון והנקה / תדירות / רמה | Time / Depth / Skin types / Pregnancy and breastfeeding / Frequency / Level |
| רמה: מתחילה / בינונית / מתקדמת / מנוסות / מוסמכות יצרן | Beginner / Intermediate / Advanced / Experienced / Manufacturer-certified |
| מד"א | call 999 |
| חדר מיון | A&E |
| רופא עור | dermatologist; רופא משפחה: GP |
| משרד הבריאות (Israel) | generic "health authorities" or the UK body only if certain; flag it |

## UK adaptation (uk_scope.json, by protocol number)
- `ok`: translate only.
- `licence`: open the existing `tip` with one short paragraph starting "UK prerequisites:" (plain text, no <b>), in the
  England-first wording under "UK regulation wording" below.
- `medical`: same place, "UK prerequisites:" saying medical oversight by a named regulated prescriber is expected under the
  proposed scheme, not in force yet, check before offering.
- `not-for-therapists`: do NOT translate; list it in the report (left out of the UK edition).
- Any `note` in uk_scope.json (product limits, ages): reflect it where the products or age are discussed. Do not invent
  regulations, numbers or brands. Israeli brands, bodies, prices or laws: replace with generic UK-neutral wording and report it.

## Validation (run before reporting)
python3 -I: each output parses; shape equals source (ignoring the added "lang"); no U+0590-U+05FF; same count of `<b>`,
`{{form:` and `[[` per string as the source; every `[[term]]` has a glossary label equal to it; no "!" or "...".

## Sources (decided 9 Dec 2026, after the first batches)
Israeli sources in `sources` lists stay, translated literally and marked "(Israel)", e.g. "Ministry of Health uniform
specification for beauty businesses (Israel, 2021)". Do not genericise them: that hides where a fact came from. In body
text, never present an Israeli rule as a UK requirement; say "the hygiene specification this book follows (1.16)" or
neutral professional wording. The UK reviewer decides later whether to add UK sources.

## More fixed choices (added during translation)
- Level "מנוסות" and "מקצועיות": Experienced.
- Sun protection: "SPF 50" with a space in body text (a final pass normalises older files).
- UK salicylic 2% note: put it at the start of `tip` as "UK note:", after any "UK prerequisites:" paragraph.
- Season rows (months for peels): keep as written; the UK reviewer checks them.
- Chapter titles: use exactly the value for the chapter in chapter-titles-en.json.
- Level "מתקדמות, עם הכשרה": Advanced, with training.
- Reusing an English string from another file: only when the Hebrew is identical AND the context is the same device or step (e.g. do not reuse "Preparing the steamer" for another device).

## UK regulation wording, verified 9 Dec 2026 (research/uk-regulation-2026-12.md). These replace the earlier wording.
Market: the owner sells the English edition in England only. Write every rule for England. Scotland and Wales get at most one
short pointer, only where licensing matters, always in these exact words: "Working in Scotland or Wales: check the local
licensing rules there." No Northern Ireland detail, except where a product limit differs (retinol, below). No Scotland-only
helplines: NHS 111, 999 and A&E only. Background, not for the text: Scotland licenses superficial peels, microneedling,
RF and light from 6 September 2027 (clients 18+); Wales has a special procedure licence.
England today: the national licensing scheme for non-surgical cosmetic procedures is planned but has no start date; the
prescriber-only consultation closes 13 January 2027; many local councils (London and elsewhere) already require a special
treatment licence.
Licence tag, start of `tip`:
"UK prerequisites: England plans to bring this procedure into a licensing scheme for non-surgical cosmetic procedures
(Health and Care Act 2022), with a practitioner licence and licensed premises; the scheme has no start date yet. Many local
councils, in London and elsewhere, already require a special treatment licence, so check with your local council before you
offer it. Working in Scotland or Wales: check the local licensing rules there."  (Name the relevant part when only one step
is affected, e.g. "the acid step". render.mjs ends the paragraph after the Scotland/Wales line.)
Medical tag, start of `tip`:
"UK prerequisites: under England's proposed licensing scheme this procedure is expected to need oversight by a named
regulated prescriber, as well as a practitioner licence and licensed premises; the scheme has no start date yet. Many local
councils, in London and elsewhere, already require a special treatment licence, so check with your local council before you
offer it. Working in Scotland or Wales: check the local licensing rules there."
Product notes ("UK note:"):
- Retinol: "Great Britain sets no limit on retinol in cosmetics; the EU and Northern Ireland limit face products to 0.3%
  retinol equivalent, and many UK products follow it. Tretinoin is prescription-only." Never write "GB adoption not verified".
- Salicylic acid: "UK cosmetics may contain no more than 2% salicylic acid (most products)." A strong BHA peel (e.g. 14-30%)
  is not a compliant cosmetic in the UK.
- Hydroquinone: "Hydroquinone is banned in UK cosmetics." Do not claim prescription skincare is "amber tier".
- Kojic acid: max 1%, face and hand products only.
- Lash tint: "PPD no more than 2% after mixing (toluene-2,5-diamine 2%, or 3.6% as sulfate), hydrogen peroxide no more than
  2%, professional use only, not under 16, with a 48-hour allergy alert test." Brows: "use only a product labelled for brows"
  (the GB limits are written for eyelash products).
- Medium/deep peels: a peel reaching the dermis is on England's proposed prescriber-only list (consultation closes 13 Jan 2027).
- Microneedling: "keep needle depth under 1.5 mm; needling combined with RF is expected to need medical oversight under
  England's proposals."
Under-18s: "In England, 18 or over is proposed under the planned licensing scheme, so check the current position." Under 16:
written parental consent and a parent present; do not rely on Gillick competence.
Isotretinoin: "isotretinoin (e.g. Roaccutane)". Urgent but not life-threatening: "call NHS 111"; life-threatening: 999.
Plasma: every plasma protocol is left out of the English edition (uk_scope.json). The plasma form carries "hideInEn": true
(kept on disk, not built), chapter 11's English title does not mention plasma, and other English pages mention plasma only
as something the reader does not offer (a referral topic).
