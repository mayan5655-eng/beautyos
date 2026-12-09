# Protocol Book: writing rules (approved by the owner)

These rules apply to every protocol in the book (target: 500). Sample: `protocols/11-04-mandelic.json`.

## Language: plain first, the term after
- Write the plain explanation first, then the professional term in parentheses, or "(in the profession this is called X)".
  Example: "a dark mark left after irritation of the skin (in the profession this is called PIH)".
- Every professional term gets a plain explanation the first time it appears on the page. A beginner cosmetician has to
  understand the page in a single reading.
- Explained terms are marked `[[term]]` in the JSON and render with a dotted underline. In the digital book, tapping one
  opens the explanation.
- Every protocol ends with a "page glossary" (`glossary`) covering every professional term that appears on it. The full
  glossary of about 150 terms sits at the end of the book.
- Product copy is in Hebrew. Short sentences. Feminine address to the cosmetician, matching the prototype.

## A "why" next to every rule
- Every rule or instruction that is not self-evident gets a `why` box: why it is done, or what happens if it isn't.

## Fixed structure for every protocol
1. Title, subtitle in plain words, tags (depth, time, suitable skin types, series)
2. What it is and why it works
3. Who it suits
4. When not to treat (contraindications), with a "why"
5. **Adjusting for skin type: stricter vs less strict.** Fitzpatrick scale + who belongs to each group (stricter / normal / less strict), then a table by parameter: how long the preparation lasts, patch test, stopping retinol, first treatment, when to step up, layers/passes, endpoint, interval between treatments, season, and restrictions after. In case of doubt, use the strictest column. The first treatment always starts low in every column. (Owner's example: preparation one week or two weeks depending on Fitzpatrick.)
6. Preparation before the treatment
7. Equipment
8. Treatment steps (numbered), with illustrations inside the relevant steps
9. Instructions for the client afterwards + what to expect
10. When to refer to a doctor
11. Series and progression + mandatory documentation
12. Professional tip
13. Page glossary

## Illustrations
- One unified style: brand colors (green #1F3A30, pink #E9A9A1, sage #DCE4D5, cream #FBF8F1). Clean line-art face with
  closed eyes and a headband. Files in `illustrations/`.
- An illustration sits inside the step it explains, not in a separate appendix.
- No photos of real people unless she photographed them herself with consent. No AI-made before/after photos.

## Professional safety
- Equipment: never state a power, energy, frequency or depth number. Always write "according to the manufacturer's
  instructions and your certification".
- Concentrations and times are a range plus "according to the manufacturer". The first treatment always starts at the
  low end.
- Treatments that are common in cosmetic practice in Israel and fall in a "grey area" (microneedling = controlled
  micro-injury of the skin, mesotherapy without injection via a pen/nano/electroporation, plasma lesion removal with a
  doctor's approval). Also plasma for tightening the upper eyelid skin (training and a certificate), salicylic and retinol peels within the cosmetic limits, and microneedling for acne scars (owner's decision). **Cosmeticians do not inject**: no needle injection of any kind (owner's clarification) get a full protocol, opening with a mandatory **preconditions**
  block: certification and training, a doctor's diagnosis only for lesions (plasma: only on a lesion a doctor has diagnosed
  as benign), sterile single-use needles/cartridges, professional insurance, consent and documentation. (Owner's
  decision, from field practice.)
- Genuinely medical treatments do not get a protocol: injecting prescription drugs, fillers, botulinum, medium/deep
  peels, TCA at any strength, classic Jessner, glycolic above the cosmetic cap, retinoic acid, destructive lasers.
  They do not appear in the book at all, not even as an explanation card (the owner's decision). Only a general line in the
  contraindications/referral to a doctor, where relevant.
- **No 'doctor's approval' (owner's decision):** apart from lesions in plasma treatment (a doctor's diagnosis that the lesion is benign), a cosmetician does not need a doctor's approval. She has to assess well and decide whether she can treat or not. The protocol gives her the criteria: what to treat, what to adjust (stricter column), what not to treat, and when to **refer** to a doctor (suspected lesion, infection, severe acne, a reaction that does not pass). Pregnancy and breastfeeding (stricter, owner's decision): a classic facial (cleansing, gentle extractions, mask, massage, moisture and soothing) is permitted. Everything else is stricter: no acid peels at all, no devices (current, RF, LED, ultrasound, microdermabrasion, hydro), no needles, plasma, body devices, spray tanning, lash lift, lamination or tint. Only with caution and after a conversation: an enzymatic peel, waxing, gel with good ventilation, lash extensions.
- **Upper eyelid plasma (11.22) stays in the book (owner's decision, Dec 2026):** only for a cosmetician with dedicated practical eyelid-plasma training; reading the protocol is not enough, and the protocol says so in its prerequisites.
- **Owner decisions (Dec 2026):** no sulfur in pregnancy or breastfeeding (4.16 and 4.17); in pregnancy stay conservative, so gommage is not loosened (7.8 unchanged); 4.44 two-phase mask stays; PHA maintenance once every two to three months (6.18, matching 1.20).

## Copyright
- Brand protocols and articles are research only. We take facts (ranges, order, contraindications), never wording,
  tables, images or layout.
- Brand-neutral: ingredient names, not product names.
- Every fact rests on a source that was actually opened. The source list sits at the end of the chapter.

## Forms
- All forms (`forms/*.json`) sit on one main page, `out/forms.html`. The cosmetician enters her logo, business name and
  phone once, and they appear on every form. Every form can be printed or saved as a PDF.
- Every protocol has a `forms` field (which forms it uses), plus a "Forms for this treatment" box.
- In the steps text, `{{form:id}}` becomes a clickable link to the form.
- The cosmetician's guidance ("what to do if the answer is yes") is shown only with the toggle, and never printed on
  the client's form.

## Book layout (owner's visual brief, Kalmea_Visual_Reference.pdf)
- Build: `node docs/protocol-book/build_spread.mjs <protocol-id>` makes `out/book-<id>.html` (digital, RTL, text-size
  buttons), `out/book-<id>.pdf` (A4 pages) and spread previews. Sample: `03-01-classic-deep-cleansing`.
- Pages: opener (title, at-a-glance strip, purpose, suits, do-not-treat / treat-with-adjustment) → anatomy plate (face
  muscles + skin cross-section, Hebrew labels as a separate vector layer with leader lines) → flowing pages (before you
  start, steps with photo + "what to check" + "stop if", common mistakes, what to say to the client, adjust table,
  aftercare, referral, tip, page glossary, sources + professional-review date) → one-page quick card for the treatment
  room. The paginator fills pages automatically, so every protocol lays out the same way.
- Template fields added: `glance`, `purpose`, `contra.adapt`, step `check` / `stop` / `photo`, `mistakes`, `say`,
  `sources`, `reviewed` (null = shown in red as "awaiting professional review").
- The original logo only (`images/logo-kalmea.png`, from `public/kalmea-wordmark.png`). Text is always live Hebrew,
  never inside an AI image. Same model, angle and light across a protocol's step photos.
- Accessibility: body text ≥10pt, small text ≥8.3pt, dark text on cream (contrast ≥4.5:1). Status is shape + word,
  never colour alone (✓ / ✕ / !).
- Do not guess clinical numbers (doses, exposure times, concentrations, device settings, pressures, drainage paths).
  Anything not verified stays "per manufacturer and your training" and the protocol stays `reviewed: null`.
- Anatomy plates are artistic AI illustrations: label positions follow OpenStax Anatomy & Physiology 2e (ch. 5.1–5.2,
  11.3) and need a professional check before print.

## No AI writing tells (owner's rule, enforced by render.mjs)
- No em dash and no spaced dash (number and Roman-numeral ranges like 1–2, IV–VI are fine), no emoji, no "..." or
  "…", no exclamation marks, no curly English quotes.
- No stock filler: בהחלט, חשוב לציין, חשוב לזכור, לסיכום, ללא ספק, עולם של, מסע, קסם, יתרה מזאת, זאת ועוד,
  ראוי לציין, "לא רק ... אלא גם".
- Write like an experienced cosmetician explaining to a colleague: plain, direct, varied sentence shapes, no slogans,
  no promises of results. Text never sits inside an AI image.
