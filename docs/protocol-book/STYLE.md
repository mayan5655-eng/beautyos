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
