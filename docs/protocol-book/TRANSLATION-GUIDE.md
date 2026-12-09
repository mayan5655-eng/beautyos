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
- `licence`: open the existing `tip` with one short paragraph starting "UK prerequisites:" (plain text, no <b>): England
  plans to bring this procedure into its licensing scheme for non-surgical cosmetic procedures (Health and Care Act 2022),
  practitioner licence and licensed premises; not in force, no start date; 18+ proposed; Scotland, Wales and Northern Ireland
  have separate rules; check the current position before offering it.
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
