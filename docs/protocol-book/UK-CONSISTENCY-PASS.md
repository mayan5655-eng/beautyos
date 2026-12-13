# UK edition consistency pass (protocols-en 511 + foundations-en 22)

Working directory: /home/user/beautyos/docs/protocol-book. Not committed.
Final check: `python3 -I validate_en.py protocols-en/*.json foundations-en/*.json` -> `533 files, 0 with problems`.
290 files changed (git diff: 1312 insertions, 708 deletions). Only files whose data changed were rewritten
(indent=2, ensure_ascii=False, trailing newline, "lang": "en-GB" kept). JSON shape and list lengths are unchanged.
Note: 31 files (in the 02-02 to 02-12 and 04-33 to 04-58 ranges) were in a compact layout, with table rows on one line.
6 of them were edited and are now in the standard indent=2 layout, so their diffs show more lines than the real change.
The other 25 were not touched.

## 1. Glossary labels

Before: 580 distinct labels, 12 groups that differed only in casing. After: 540 distinct labels, no casing variants.
Labels still capitalised are acronyms or proper nouns only (Fitzpatrick scale, Raynaud's phenomenon, Koebner
phenomenon, Kobido, PIH, AHA, LED, SPF and similar).

### The known cases from the brief
- "Nippers" vs "cuticle nippers", "tip" vs "nail tip", "onychomycosis" vs "nail fungus", "disposable basin liner" vs
  "single-use foot bath liner", "Patch test" vs "patch test": already consistent when the pass started. Only
  "cuticle nippers" (20), "nail tip" (4), "onychomycosis" (7), "single-use foot bath liner" (13) and "patch test" (97)
  exist as labels. No change was needed.
- "Gua sha" -> "gua sha", "Acupressure" -> "acupressure": changed.
- "Kobido": **kept capitalised**. It is the name of a specific Japanese massage tradition, so I treated it as a proper
  noun. If you want it lower case, change the label and the one link in 12-04 together. The link starts a sentence, so
  that sentence needs rewording.
- "post-acne marks" (14.17) vs "post-acne red marks" (11.12): **not merged**. They do not mean the same thing.
  14.17 means red OR brown marks, 11.12 means red marks only (PIE).

### Merges made (label -> chosen form: number of entries changed, files)
Casing (lower case, not a proper noun):
- Cleaning / Disinfection / Sterilisation -> lower case: 1 each (01-16)
- Peptides, Retinoids -> lower case (01-18); Visible light (01-19); Turgor (01-13); Pores (04-59); Dull skin (04-60);
  Perioral dermatitis (02-12); Gua sha (12-05); Acupressure (12-07); Skin type, Skin condition, Sensitive skin (01-11):
  1 each
- Informed consent -> informed consent: 2 (01-21, 25-10)

Same term, different wording:
- Dehydrated (01-11), dehydrated (04-56, 14-07), Dehydrated skin (04-61) -> dehydrated skin: 4
- Dry (01-11) -> dry skin: 1
- Isotretinoin (01-14), isotretinoin (16 files) -> isotretinoin (e.g. Roaccutane): 17
- retinoid (04-04), Retinoids (01-18) -> retinoids: 2
- antioxidant -> antioxidants: 1 (04-42)
- humectant (03-14, 06-05, 06-34), moisture binder (humectant) (06-16) -> humectants: 4
- booster -> boosters: 1 (04-43)
- expression line -> expression lines: 2 (01-05, 12-06)
- inflammatory acne -> inflamed acne: 1 (09-07)
- herpes (cold sore) -> herpes: 5 (05-06 to 05-11). Same definition (cold sore on the lip); "herpes" is the majority form (22).
- visible capillaries (couperose) -> visible capillaries: 3 (03-05, 03-06, 03-07)
- priming -> preparation (priming): 1 (02-06)
- sharps container -> sharps bin: 4 (08-29 to 08-32)
- whitening -> whitening (frost): 1 (01-02)
- LED device -> LED: 1 (04-46)
- hydrogel -> hydrogel mask: 2 (03-14, 14-03)
- occlusive cream -> occlusive: 1 (04-55)
- salicylic acid (BHA) (06-44), BHA (01-18, 08-02) -> BHA (salicylic acid): 3
- AHA -> AHA (alpha hydroxy acids): 1 (01-18)
- PHA -> PHA (polyhydroxy acids): 7
- PIH -> PIH (post-inflammatory hyperpigmentation): 188 (the guide's fixed term)
- PIE -> PIE (post-inflammatory erythema): 2 (06-14, 06-29)
- pH -> pH (acidity level): 1 (03-08)
- SPF50 -> SPF 50: 21
- chemical indicator -> sterilisation indicator: 2 (01-16, 25-03)
- medical history -> case history: 1 (01-13)
- solar lentigo -> sun spots (lentigines): 1 (04-41)

Total: 309 glossary labels changed.

### Links and text changed so the links still resolve
- Sentence-initial links reworded so the term can be lower case (one edit each): 01-11 (5: "The [[skin type]] is...",
  "The [[skin condition]] is...", "Skin that is [[dry]] lacks oil", "Skin that is [[dehydrated]] lacks water",
  "Signs of [[sensitive skin]]: it stings..."), 01-13 "To check [[turgor]], pinch gently and see how quickly",
  01-14 "For clients on [[isotretinoin]] (acne tablets), during the course...", 01-16 the three terms are now one sentence:
  "Three words come up again and again: [[cleaning]], ...; [[disinfection]], ...; and [[sterilisation]], ...",
  01-18 "The [[retinoids]] are...", "The [[peptides]] are short chains...", 01-19 "Even [[visible light]], ... makes",
  01-21 "A record of [[informed consent]] to the treatment", 02-12 "The condition called [[perioral dermatitis]] is a rash",
  04-59 "The [[pores]] are the openings", 04-60 "Skin that does not reflect light is called [[dull skin]]",
  04-61 "Dull, [[dehydrated skin]] needs", 12-05 "In Chinese tradition, [[gua sha]] means scraping the body with a tool",
  12-07 "In [[acupressure]] you make a slow, steady press...", 25-10 "Real [[informed consent]] is more than a signature".
- Link text changed to the merged term: [[sharps container]] -> [[sharps bin]] (13 links, 08-29 to 08-32);
  [[inflammatory acne]] -> [[inflamed acne]] (09-07); [[chemical indicator]] -> [[sterilisation indicator]] (01-16, 25-03);
  [[medical history]] -> [[case history]] (01-13); [[solar lentigo]] -> [[lentigines]] (04-41);
  "bind moisture ([[moisture binder (humectant)]])" -> "bind moisture (they are [[humectants]])" (06-16).
- Definitions changed to plural to match the plural label: antioxidants (04-42), humectants (03-14, 06-05, 06-16, 06-34),
  retinoids (04-04), boosters (04-43), expression lines (01-05, 12-06): 9 definitions.

### Same or nearly the same meaning, deliberately not merged (for a human)
- contraindication (01-14, 02-01) vs contraindications (01-01): the 01-01 link reads "([[contraindications]])" and would
  stop resolving with a singular label.
- couperose (4 files) vs visible capillaries: they are synonyms, but the links use the word "couperose".
- capillaries (40) vs visible capillaries (26): "capillaries" also covers thread veins on the legs.
- galvanic (08-18, defined as the device) vs galvanic current (09-xx, the current).
- ultrasonic spatula (04-10) vs ultrasonic scrubber (08-21 to 08-24): the same device, but the 04-10 body says "spatula"
  throughout. Choose one name, then reword the body.
- suction (vacuum) (08-xx, microdermabrasion) vs vacuum (02-05, 22-xx, body devices).
- maintenance vs maintenance treatment (06-39 means "between courses").
- enzyme vs enzymes (papain, bromelain) (06-28); desincrustation (the process) vs desincrustation (softening gel) (04-01, the product).
- 04-13 keeps both "BHA" and "salicylic acid" as separate entries, so "BHA" there was not expanded.
- neutraliser vs neutralising, mineral filter vs mineral sunscreen, photo consent vs consent to publish, slip vs slip
  solution, cooling vs cooling tools, occlusion vs occlusive: related, but not the same term.

## 2. Fixed phrases

- SPF: 66 body occurrences of "SPF50"/"SPF30" changed to "SPF 50"/"SPF 30", plus 21 glossary labels. None are left. Sources had none.
- "NHS 111 (NHS 24 in Scotland)": 134 strings normalised. The forms fixed were "NHS 111, NHS 24 in Scotland, if...",
  "(if it is urgent, NHS 111, NHS 24 in Scotland)", "NHS 111 (NHS 24 on 111 in Scotland)" and bare "NHS 111" (about 75,
  mainly "urgent GP appointment or to NHS 111 the same day"). Every "NHS 111" in the book is now the fixed phrase.
  9 strings name it twice, and both mentions carry the full phrase.
- "isotretinoin (e.g. Roaccutane)": 3 definitions saying "(known as Roaccutane)" changed (10-06, 10-07, 10-08). Every
  other Roaccutane mention already reads "(e.g. Roaccutane)". Where it opens a sentence it reads "Isotretinoin (e.g.
  Roaccutane)", which I left as is. Later plain mentions of "isotretinoin" in the same text were left as is.
- "UK prerequisites:": all 107 paragraphs (97 licence, 10 medical) match the verified wording in the guide. The only
  differences are the slots the guide allows: which part is named ("this peel", "the acid step of this treatment", ...)
  and the object of "before you offer ...". They also match uk_scope.json: 97 licence, 11 medical including 9.18, and no
  "ok" protocol has one. **For a human:** 11 paragraphs add one extra sentence that is not in the verified text, and I
  left them as they are:
  - "That layer/step counts as a superficial chemical peel." (4.6, 4.16, 4.61, 8.31)
  - "It counts as a superficial chemical peel." (15.36)
  - "That step is likely to count as a superficial peel." (7.6)
  - "A herbal peel with visible peeling is likely to count as a superficial peel." (7.11)
  - "Spicule treatments (bio-microneedling) are likely to be treated in the same way." (7.12) and "Spicules with a peel
    lasting several days are likely to be treated in the same way." (7.13)
  - "Ultrasonic infusion of serum may count as no-needle mesotherapy under the proposals." (8.25)
  - "Each device step follows the UK note in its own protocol, and a single hybrid device ... may fall into a
    higher-risk tier of the proposals." (8.33)
  - 09-18: an extra sentence on England's prescriber consultation (laser/IPL near the eye; RF not named), placed before
    "Check the current position...".
  The UK reviewer should confirm these or remove them.
- Chapter titles: all 533 `chapterTitle` values already match chapter-titles-en.json. 0 changes.

## 3. Level labels (glance row "Level")

| Count | English | Hebrew source(s) |
|---|---|---|
| 215 | Beginner | מתחילות |
| 105 | Advanced | מתקדמות |
| 56 | Experienced | מנוסות (37), מקצועיות (19) |
| 31 | Advanced, with training | מתקדמות, עם הכשרה (28), מתקדמות, אחרי הכשרה (3) |
| 21 | Intermediate | בינונית (13), בינוניות (8) |
| 19 | Experienced, with certification | מקצועיות, עם הסמכה |
| 7 | Advanced, with microcurrent training | |
| 7 | Intermediate, certified in LED | |
| 5 | Certified for the device | מוסמכות למכשיר |
| 5 | Business owners | בעלות עסק |
| 4 | Manufacturer-certified | מוסמכות יצרן |
| 4 | Advanced, with galvanic training | |
| 4 | Advanced, with high-frequency training | |
| 4 | Advanced, with RF training | |
| 3 | Experienced, with training | |
| 3 | Required for every therapist | חובה לכל המטפלות (1), כל המטפלות, חובה (2) |
| 3 | Very advanced | מתקדמות מאוד |
| 3 | Advanced, certified for the device | |
| 2 | Beginner, with training on the device | מתחילות, עם הדרכה על המכשיר |
| 2 | Intermediate, after threading training | |
| 1 | Experienced, with training on every device | |
| 1 | Advanced, certified in LED | |
| 1 | All therapists | כל המטפלות (11.8) |
| 1 | Every therapist who offers plasma | |
| 1 | Beginner, after training | |
| 1 | Experienced, with training in drainage | |
| 1 | Advanced training only | הכשרה מתקדמת בלבד (21.11) |
| 1 | Beginner, after training on the machine | מתחילות, אחרי הכשרה במכשיר (23.2) |

There are 28 distinct values. Hebrew near-duplicates were already merged in translation, and every value starts with
the guide's fixed list (Beginner / Intermediate / Advanced / Experienced / Manufacturer-certified, and "Advanced, with
training"). **0 changes.**
For a human:
- "All therapists" (11.8) and "Required for every therapist" (11.1, 16.17, 17.16) are close. The Hebrew of 11.8 has no
  "required", so I left them apart.
- 23.2 says "machine" where the rest says "device". In a spray tan context "machine" reads naturally.
- Some labels are not a level at all: "Business owners", "Every therapist who offers plasma", "Certified for the device".
  They follow the Hebrew faithfully.

## 4. Israel-specific leftovers in body text (sources excluded)

Searched for "101", "Ministry of Health" without "(Israel)", shekel, ₪, "Israeli law", kupat holim, health fund,
Magen David, NIS, MDA and "Israel". **0 hits** for 101, shekel, ₪, Israeli law, kupat holim, health fund, Magen David.
Left for a human. These are already flagged in UK-REVIEW-NOTES.md, and the uk_scope notes ask for UK replacement content:
- 25.8 (25-08-amar-device-registration.json): the whole protocol is the Israeli AMAR device-registration procedure. It
  says "Israeli Ministry of Health" (title of step 4, what.text, contra.adapt[2], steps[3].text, mistakes[0], glossary)
  and "Israel's State Comptroller". Every mention is explicitly marked as Israeli, so none presents an Israeli rule as a
  UK one. It still needs a UK rewrite (MHRA/UKCA, local authority) or should be left out.
- 25.13 (25-13-business-license-checklist.json): an Israeli business-licence checklist, labelled as Israeli in the text,
  the UK note and the glossary. It needs the same reviewer decision.
- 25.7 what.why: "the cosmetology curriculum this book follows (Ministry of Labour, Israel)". Marked, acceptable.
