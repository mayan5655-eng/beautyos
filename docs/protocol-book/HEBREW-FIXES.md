# Hebrew book: contradictions found while translating (fix in the Hebrew source, then re-translate that protocol)

- 17.1 צביעת ריסים: equipment says the eyewash bottle is "open, ready for immediate use", the glossary says "sealed, in date".
- 4.12: in pregnancy only niacinamide is allowed as a spot product, but the stricter column (which pregnancy follows) lists azelaic acid.
- 4.14: the glance says pregnancy is allowed, but the text forbids azelaic acid in pregnancy, which is the core of the treatment.
- 4.21: optional red LED step; tagged ok in uk_scope.json, while LED is in the proposed licence tier (UK edition decision).
- 4.38, 4.41: adaptations say no brighteners (4.38: no cold tools) in pregnancy and breastfeeding, but the table puts pregnancy in the stricter column, which uses one layer of brightening serum (and cold tools in 4.38).
- 4.40: the reason given for no tranexamic serum in pregnancy is "it is an acid": weak reasoning, worth rewording.
- 4.40, 4.41, 4.43, 4.46: text requires written photo consent, but the forms list has no photo-consent form.
- Pregnancy rule for layered hydration differs between protocols: 4.47 and 4.55 allow it in the stricter column, 4.51, 4.52, 4.54 and 4.56 forbid it ("not enough information"); 4.54 even warns against the reasoning 4.47 uses. Needs one book-wide rule.
- 5.5: the "say" line uses a 1-10 sensation scale; the book scale (1.2) is 0-10.
- 5.7: stricter column says "no exfoliation, patch test not relevant", but the pregnancy note allows a gentle enzyme as the only exception there, so the patch-test row would skip a pregnant client who gets the enzyme.
- 6.29: series card says autumn and winter, but the less strict column allows all year.
- 6.33: total of 6 treatments does not match the column counts (5 to 7).
- 6.41: a follow-up visit with no acid still lists "pregnancy and breastfeeding: no peel" in contraindications and the glance box.
- Chapter 7 pregnancy rules are uneven: enzymes (7.1-7.5, 7.7) allowed after a conversation, standalone roll-off gommage (7.8) not (although gommage inside 3.1 is), brush, herbal and spicules (7.9-7.12) postponed.
- 8.10: table intervals by column are 3-4, 2-3 and 2 weeks, but the series card and glance say every 2-3 weeks.
- 8.19-8.23: acids after treatment disagree: table "After" row says 24 h (48 h stricter), aftercare says 3-5 days, "say" lines say tomorrow (8.19) vs three to five days (8.21, 8.22).
- 8.23: subtitle and script say twenty minutes, tags and glance say 20-30 minutes.
- 8.33: "one exfoliating device only" counts the ultrasonic scrubber as exfoliating, but the optional extractions step softens with the scrubber after exfoliation.
- 8.32: a changed mole or spot is listed twice in contraindications.
- 9.10: table says no brow hold point in the stricter column, but the brow step holds at the manufacturer point with no exception.
- 9.12: massage stop line says lower intensity and add gel; the tip says move hands closer and add gel before lowering intensity.

- 10.2, 10.4: the table says retinol "only after the light" (standard and less strict columns), but the finishing step says retinol "only at home in the evening". Pick one.
- HEBREW: 13.18 is Level "מתחילות" (Beginner), but its less strict column includes a gentle acid peel and devices, while 13.17 (the acid return) is Level "מנוסות" (Experienced). Translated as written.
- HEBREW: 13.18 table, the stricter column says "an enzyme only after a conversation", while the standard column (not breastfeeding) allows "a gommage or an enzyme" with no conversation; consistent with the rule only if the standard column never includes breastfeeding clients, which the "who" row implies. Translated as written.
- HEBREW: 13.20 glance "Pregnancy and breastfeeding" reads literally "as in pregnancy, only after a conversation". Rendered "As in pregnancy, enzyme only after a conversation" to make the sense clear.
- HEBREW: 13.21 lists the {{form:pregnancy}} form in "forms" but no step uses it. Left as is (forms list must not change).
- HEBREW: 13.19 contra.adapt sends exfoliation to 13.17, while other files send the enzyme conversation to 13.14. Both are valid cross-references; kept.
- HEBREW: 13.11 step "If a flush starts" says a racing pulse, chest pressure, dizziness or shortness of breath means stop and call an ambulance at once, but `doctor` lists "flushing with a racing pulse, dizziness or shortness of breath" as a routine referral. Translated both as written (999 in the step); the Hebrew should align `doctor` with the emergency rule.
- HEBREW: 13.4, 13.6, 13.7, 13.8 list the "pregnancy" form while their glance says pregnancy is "not relevant (a treatment for men)". Kept as in source (forms are never changed).
- HEBREW: 13.3 contra rules out any peel in pregnancy and breastfeeding, including the enzyme option, while 13.5, 13.9, 13.10 and 13.11 allow an enzyme in pregnancy "with care and after a talk". Possibly intended (13.3 is a peel series), but worth a line in the Hebrew.
- HEBREW: 13.9, 13.10 and 13.11 (mature skin, menopause, hot flushes) carry a pregnancy glance row "allowed in the stricter column, enzyme only with care". Harmless, but the row reads oddly for menopause protocols.
- HEBREW: chapterTitle differs within chapter 14. 14.1 to 14.9 say "אירועים, עונות ואחרי פרוצדורה", but 14.10 to 14.12 say "לפני אירוע, עונות השנה ואחרי פרוצדורה". All 12 use the chapter-titles-en.json value.
- HEBREW: in 14.3 the enzyme patch test is "behind the ear (see 2.4)", the prep card's sensitivity test is "(2.5)" "behind the ear or along the jawline", and the sources say the LED test is "on the arm" (the existing "light patch test" glossary says forearm). Translated as written. Please check the 2.4 and 2.5 cross-references and the test site.
- HEBREW: 14.6 is for minors but its glance says "Pregnancy and breastfeeding: allowed, in the stricter column", and it lists the {{form:pregnancy}} form. Translated as written. The forms list must not change.
- HEBREW: 14.11 (after laser) allows pregnancy and breastfeeding in the stricter column. 14.12 (after a medical peel) excludes them from what is a similar comfort treatment. Translated as written.
- HEBREW: 14.3 is Level Beginner but includes an LED step that needs training (and a licence under the proposed schemes). Translated as written.
- HEBREW: the subtitle and the after list say "clinic or A&E" with no order. The UK edition puts the injector first, then A&E or 999, as the brief asks.
- HEBREW: this is a consultation-only protocol (no treatment), but the table and the "who" groups are the waxing template (a test spot, a first treatment, home care). The text is translated as written.
- HEBREW: 15.5 table row "Going over the same spot again" allows "once at most" in the standard and less strict columns. Step 3 "why" ("a second pass on facial skin means skin lifting") and mistake 4 ("each area once") forbid it. 15.7 has the same conflict (table vs step 6 check "every area has been done once"). The same row appears in 15.4 and 15.6. 15.3 says "No" in all columns.
- HEBREW: 15.17, 15.18 and 15.19 (men only) list the `pregnancy` form in `forms`, while the glance row says pregnancy is "not relevant (a treatment for men)". The form list was kept unchanged because forms must not change.
- HEBREW: 15.17 glossary "shaving bumps" defines them as bumps "on the beard and neck", although the protocol is about the pubic area. Translated as written.
- HEBREW: 15.17 glossary "mucous membrane" gives "the opening of the vagina" as an example in a men's protocol (it is the same entry as in 15.12). Translated as written.
- HEBREW: 15.8 and 15.9 adjust row "Going over the same spot again" says "once at most, with hard wax and oil" for the standard and less strict columns of a soft-wax strip protocol, while the type-of-wax row for 15.8 says soft only. Kept as written. It probably means that you finish with hard wax.
- HEBREW: 15.8 contraindications cover varicose veins and "an inflamed vein in the leg", but the doctor line only gives the one-sided swollen calf as urgent. Kept the same structure.
- HEBREW: 15.22 contra.adapt has two pregnancy lines: [0] the generic "pregnancy, the pill or hormone treatment" and [2] a pregnancy-specific line. They overlap. Suggest dropping the pregnancy part of [0].
- HEBREW: 15.23 adjust.intro says a teenager's first wax is always in the stricter column, and the other columns apply only from the second appointment. But adjust.rows[5] is "Extent of the first treatment" and fills in the standard and less strict columns, which by that rule never apply to a first treatment.
- HEBREW: 15.26 adjust.intro says pregnancy and breastfeeding are always in the stricter column. Some standard/less strict cells say "Not in pregnancy", while others (rows 0, 1, 4, 6) still give normal values. Also, "Not in pregnancy" does not cover breastfeeding, although suits[2] applies the same adjustments to breastfeeding. contra.adapt[1] (the generic pregnancy/pill line) repeats inside a pregnancy protocol.
- HEBREW: 15.27 contra.items[5] says legs are "only trimming". adjust.rows[5] and what.why also allow gentle shaving.
- HEBREW: 15.31 adjust.rows[3] says "as few applications as possible on the same strip". steps[4] tells you to spread the paste several times over the same strip. Clarify that one is about spreading and the other is about removal passes.
- HEBREW: 15.38 and 15.39 table row "Shaving between appointments" says "Better not" in the less strict column, but both files' aftercare and home-care steps say flatly "No shaving between appointments", and 15.38 lists "Agreeing to shaving between appointments" as a mistake.
- HEBREW: 15.32 antisepsis "why" (copied from the wax protocols) says the wax slides on damp skin; this protocol uses sugar gel. Translated as "gel"; same in 15.33/15.34 ("paste").
- HEBREW: 15.32, 15.34 and 15.37/15.38 contra "why" and several glossary entries (skin lifting, skin support) talk about wax although the protocol is sugaring; left as the shared wording because the point applies to both.
- HEBREW: 15.36 contra says postpone after shaving/waxing "in the last few days", while the stricter column says "not in the week before". Not strictly a contradiction (column-dependent), but the reviewer may want one rule.
- HEBREW: 16.5 source line 4 has two parenthetical tails "(background research, no wording copied) (the lip in sections)"; merged into one parenthesis.
- HEBREW: 16.12 men's brows lists the "pregnancy" form while glance says pregnancy "Not applicable"; form list kept unchanged.
- HEBREW: 16.10 stricter column says lamination patch test "usually 48 to 72 hours", while the patch test glossary (shared with 16.9 and 17.1) says "usually 48 hours"; kept as written.
- HEBREW: 16.5 tip says to ask the doctor about cold sores, the mistakes row says "doctor or pharmacist"; kept as written.
- HEBREW: 16.15 table, "Checking" row: the standard column says "you look at it yourself" and the less strict column says "ask and look". Step 5 and the mistakes table say always look AND feel it yourself and never rely on "I didn't feel anything". The table is weaker than the steps.
- HEBREW: 16.15 stricter column says to repeat the test "before every tint", but adjust.why says very frequent repeat tests can themselves sensitise, so do not repeat without a reason.
- HEBREW: 17.3 table, stricter column: "Patch test: always, 48 hours before". But 16.16 (the lift/lamination test that 17.3 points to) says 48 to 72 hours, with "the long end of the manufacturer's window" for the stricter column.
- HEBREW: 17.7 "say / During" offers a break: "I'll ventilate for a moment, and then you can open your eyes". Every step says she opens her eyes only at the very end, after the pads are removed. Opening the eyes mid-set near fresh adhesive contradicts this.
- HEBREW: 17.3 and 17.5 glossaries contain "lash cycle" (מחזור הריס), which is not linked anywhere in their text, and its definition is about extensions. It is harmless, but it is a leftover.
- HEBREW: 16.17 doctor field sends a chemical in the eye to "an eye doctor or the emergency room". Following the brief, the English says rinse at once and go to A&E. The adapt line now says "rinse at once ... 17.16; she then goes to A&E".
- HEBREW: 17.15 adapt says very weakened lashes may have "only a tint, after a patch test, or mascara", but the stricter column of the table allows "gentle mascara only". The English keeps both as written.
- HEBREW: 17.15 glance level is "מתחילות" (Beginner), but step 2 is full removal following 17.10, which is rated Advanced.
- HEBREW: 17.14 who.s lists pregnancy and breastfeeding, and the stricter column says "no new set today", so a pregnant client with healthy lashes gets no rebuild. That clashes with the adapt line, which allows extensions in pregnancy after a conversation.
- HEBREW: 17.11 forms include "pregnancy", but step 1 asks for only the general, brows-lashes and consent forms (the same is true of 17.13 and 17.14). Forms list left unchanged.
- HEBREW: 17.13 contra and doctor send a red, itchy eyelid to "an eye doctor". In the UK a pharmacist or optometrist is usually the first stop for blepharitis. Kept as "eye doctor" for consistency with 17.1 to 17.8; the reviewer may want "optician (optometrist) or GP".
- HEBREW: 18.1, 18.2 and 18.9: the adjust table's "less strict" column gives a 1–2 week gap between treatments, but the series card says every 2–3 weeks (18.2: every 2–4 weeks). I translated both as written.
- HEBREW: 18.12 lists "pregnancy and breastfeeding" in the stricter group without saying why (no products in this protocol depend on pregnancy). I translated it as written.
- HEBREW: 18.7 limits gel/acrylic to 16+ as "book policy", but its contra list says written consent is legally required under 18. In the UK edition the legal part is gone (see above), so the two ages now both read as policy.
- HEBREW: 18.24 step 9 title and text ("כלים אחרי ציפורן חשודה", "tools after a suspect nail") are copied from 18.19 and describe a suspect nail in the warts protocol. Translated as written ("Tools after a suspect nail"). The Hebrew should say "the wart area".
- HEBREW: 18.24 step 5 ("ערכה נפרדת") is also copied from 18.19 and talks about "the suspect area" while the rest of the protocol says "the wart". Translated as written.
- HEBREW: 18.24 what/text sends the wart "to a doctor or pharmacist", but glossary/0/1 and steps/7/why say that removing a wart is a medical treatment. This is a minor tension; translated as written.
- HEBREW: 18.21 contra/adapt/0 and steps/0/stop say "refer immediately" for red streaks and a fever, but steps/4 sends her first to the family doctor and then to urgent care. The UK text uses the brief's routing (same day through GP/NHS 111, A&E/999 if very unwell) in all of these places.
- HEBREW: 19.11 (polygel) step 6 why says "a thick building gel gives off heat as it hardens" in a polygel protocol (copied from the builder gel wording). Translated as written; the point applies to polygel too.
- HEBREW: 19.2 contra says acetone allergy means "remove by gentle hand filing only", while 19.3 and 19.10 say filing near the plate is the most damaging removal. Not strictly a contradiction (19.10 says the same: file the bulk and postpone the soak), but the reviewer may want one rule.
- HEBREW: 19.8 suits a "professional technician with acrylic training" while the guide's fixed term is beauty therapist; translated as "A beauty therapist trained in acrylic".
- HEBREW: 18.25 adjust table says regular polish is allowed in the standard and less strict columns, while the stricter column and mistakes say "only if the medical team has not said otherwise". Consistent in spirit; the condition is stated only in the stricter column and the mistakes.
- HEBREW: the 18.25 glance gives pregnancy "Fine, fragrance-free products", but the stricter group includes pregnancy and breastfeeding. Kept as written.
- HEBREW: 19.17 tip says "most clients do not leave gel because of the nail, but because their hands feel uncared for", which
- HEBREW: 19.22 the stricter column says "removal: soaking only", but step 3 removes builder gel with an e-file down to the
- HEBREW: 20.3 forbids the e-file only for "diabetes with neuropathy" or poor circulation, which implies it is fine for diabetes without neuropathy. But 20.8, the protocol for every client with diabetes, rules out the e-file in all columns ("E-file, acid, callus softener ... No"). 20.3 should say diabetes of any kind, following 20.8.
- HEBREW: 20.11 is the men's pedicure, but step 3 and step 9 of the Hebrew refer to the client in the feminine ("לקוחה"), including "ready for the next client (f)". I wrote "he/him" for this client throughout. This is a gender slip in the Hebrew, not a content contradiction.
- HEBREW: 21.4 and 21.5, contra.why explain the heart, blood pressure, varicose veins and claustrophobia risks, but those conditions are only in "adapt" (do the stricter column), not in "items". This is consistent with the stricter column being heat-free, but the "why" reads as if they were contraindications.
- HEBREW: 21.7 suits says pregnancy is "after the first trimester", but adapt and the glance do not mention the trimester. 21.8 and 21.9 do not mention it either.
- HEBREW: 21.11, the Hebrew contra item lumps "a swollen, hot, painful calf, or shortness of breath" together as "medical help at once". I split them into the UK routes (same-day GP or NHS 111, or 999).
- HEBREW: 21.12 contra sends suspected Malassezia to "a doctor", while the doctor field sends the same signs to "a dermatologist". I used "her GP" in contra and "her GP or a dermatologist" in doctor.
- HEBREW: 21.3 contra lists "pregnancy and breastfeeding: no acid" as a contraindication item, and also lists it in adapt. This is consistent, just duplicated.
- HEBREW: 21.14 step "Watching" rates tingling from 0 to 10 (scale 1.2), but the "say" line during the treatment says "from one to ten". I translated both as written.
- HEBREW: 21.15 puts pregnancy in the stricter column, where mechanical exfoliation is "None", but the adapt list offers pregnant and breastfeeding clients a gentle sugar scrub (21.2).
- HEBREW: 21.18 standard and less strict columns put BHA on the whole scalp. 21.14 (and the salicylic source 21.18 itself cites) limit body BHA to one area per treatment because of salicylism. Should the scalp also be limited by area?
- HEBREW: 21.16 is "Beginner" (מתחילות), but the sister acid treatments 21.15 and 21.17 are "Experienced". In the UK it is tagged licence like the others.
- HEBREW: 21.13 standard and less strict columns use an AHA or the 21.14 peel in the salon, but the protocol is tagged ok. I handled it with a step-specific UK note, not a licence paragraph.
- HEBREW: 22.4 after.why says no special diet is needed ("water, movement and normal food"), but the "after" say line tells the client "no heavy meal today". Both are translated as written.
- HEBREW: 22.4 "No metal" step (copied from 22.1) says metal concentrates "the current or the heat". Cavitation passes no current, and its contra item says "the metal heats up". The reason may not fit an ultrasound device.
- HEBREW: 22.6 and 22.7 give the pacemaker contraindication reason as "the boot can press on it". Leg boots do not reach a pacemaker in the chest; the reason only fits a worn device such as an insulin pump. The contraindication is kept.
- HEBREW: 22.3 is the only protocol in the chapter with no "Under 18" contraindication (22.1, 22.2, 22.4 to 22.8 all have it).
- HEBREW: 22.2 adapt says an underactive thyroid or controlled diabetes gives "a weaker response". There is no source for this.
- HEBREW: 23.4 says the patch test is "the day before" (table row and the "When booking" card, which cites 23.1), but 23.1 and 23.2 say two days before, because a contact allergy can take a day or two to show. Translated as written; the Hebrew 23.4 should probably say two days.
- HEBREW: 24.6 puts pregnancy and breastfeeding in the stricter column, where home exfoliation is "none", but the adapt line and the glance say a home enzyme exfoliant is allowed after a conversation. Translated as written.
- HEBREW: 24.4 gives level "Advanced" for a home care plan visit, while the other plans in chapter 24 except 24.5 are "Beginner". Possibly intended (pigment and melasma), but worth a check.
- HEBREW: 25.14 contra says waxing and filing away hard skin are never done in the client's home, but the adapt line and the
- HEBREW: 25.6 tells the therapist not to squeeze ("lo sochtim") a needlestick wound, while NHS first aid says to encourage it to bleed. Replaced with the NHS-style wording in the brief. The Hebrew should be checked.
- HEBREW: 25.6 says to see a doctor "within hours, not at the end of the day", 25.1 to 25.5 say "immediately", and the 25.6 glossary and mistakes say "the same day". The English unifies all of these as "urgently, the same day, ideally within an hour".
- HEBREW: 24.10 calls the live skin at the nail base "or ha-tsiporen" and says not to cut it. Chapter 18 uses "kefel ha-tsiporen" (nail fold) for this and "cuticle" for dead skin that is removed. The terms are inconsistent across chapters.
- HEBREW: 25.2 and 25.5 define "clinical waste" as sharp items only. But 25.2's stricter column also sends blood-contaminated tools to "clinical waste", and 25.5 puts blood-stained gauze in an ordinary sealed bag. Translated as written. A UK reviewer should check how non-sharp blood-stained waste is classed.

## Book-wide consistency pass (owner-approved rules 1 to 5), Dec 2026

Applied to the Hebrew source and the English twin in protocols-en/ (same change, British English). Format: number (id) field: before → after.


### Rule 1. One pregnancy and breastfeeding rule per active ingredient

Book rule used (1.14, 1.18): in pregnancy and breastfeeding no retinoids or retinol (also when planning a pregnancy), no salicylic acid at any strength or area (spot and toner included), no azelaic, kojic, tranexamic or any other acid, no arbutin, never hydroquinone (medical only). Niacinamide is allowed; vitamin C only as a gentle derivative after a conversation (4.42). Where a stricter-column cell named a banned ingredient, a pregnancy clause was added to the cell instead of removing the option for other clients in that column.

- 4.12 (04-12-flare-day-express) adjust/rows/1/1: "אזלאית או ניאצינמיד" → "אזלאית או ניאצינמיד. בהריון ובהנקה: ניאצינמיד בלבד"
- 4.14 (04-14-azelaic-acne-redness) adjust/rows/4/1: "סרום, שכבה דקה" → "סרום, שכבה דקה. בהריון ובהנקה: בלי אזלאית, ניאצינמיד במקומה"
- 4.14 (04-14-azelaic-acne-redness) glance/3/1: "מותר, בעמודה המחמירה" → "מותר, בעמודה המחמירה, עם ניאצינמיד במקום אזלאית"
- 4.17 (04-17-deep-acne-spot-care) adjust/rows/2/1: "אזלאית" → "אזלאית. בהריון ובהנקה: בלי חומר נקודתי"
- 4.18 (04-18-extended-oil-balance) adjust/rows/4/1: "ניאצינמיד או אזלאית" → "ניאצינמיד או אזלאית. בהריון ובהנקה: ניאצינמיד בלבד"
- 4.18 (04-18-extended-oil-balance) contra/adapt/0: "בלי חומצה סליצילית, בלי מכשירים ובלי כיסוי" → "בלי חומצה סליצילית, בלי אזלאית, בלי מכשירים ובלי כיסוי"
- 4.22 (04-22-brown-marks-pih) adjust/rows/1/1: "4 שבועות של קרם הגנה ומבהיר עדין" → "4 שבועות של קרם הגנה ומבהיר עדין. בהריון ובהנקה: ניאצינמיד בלבד"
- 4.22 (04-22-brown-marks-pih) adjust/rows/4/1: "אחד, אזלאית או ניאצינמיד" → "אחד, אזלאית או ניאצינמיד. בהריון ובהנקה: ניאצינמיד בלבד"
- 4.38 (04-38-melasma-cool-brightening) adjust/rows/1/1: "כלים קרים וקומפרסים" → "כלים קרים וקומפרסים. בהריון ובהנקה: קומפרסים קרירים בלבד"
- 4.38 (04-38-melasma-cool-brightening) adjust/rows/3/1: "שכבה אחת, מבהיר אחד" → "שכבה אחת, מבהיר אחד. בהריון ובהנקה: בלי סרום מבהיר"
- 4.39 (04-39-melasma-monthly-maintenance) adjust/rows/2/1: "שכבה אחת" → "שכבה אחת. בהריון ובהנקה: בלי סרום מבהיר"
- 4.41 (04-41-sun-spots-brightening) adjust/rows/2/1: "שכבה אחת" → "שכבה אחת. בהריון ובהנקה: בלי סרום מבהיר"
- 4.41 (04-41-sun-spots-brightening) adjust/rows/3/1: "מבהירה עדינה או אלגינט" → "מבהירה עדינה או אלגינט. בהריון ובהנקה: אלגינט בלבד"
- 4.13 (04-13-salicylic-gel-oily) contra/why: "<b>למה הריון:</b> חומצה סליצילית נספגת דרך העור, ובהריון נמנעים ממנה על שטח גדול. אלרגיה לאספירין יכולה להופיע גם בעור." → "<b>למה הריון:</b> חומצה סליצילית נספגת דרך העור. בהריון ובהנקה הספר לא משתמש בה בשום ריכוז ובשום שטח, גם לא נקודתית. אלרגיה לאספירין יכולה להופיע גם בעור."
- 13.15 (13-15-pregnancy-acne) what/why: "חומצה סליצילית על שטח גדול נספגת בגוף, ולכן לא עושים פילינג סליצילי בהריון." → "חומצה סליצילית נספגת דרך העור, ולכן בהריון ובהנקה לא משתמשים בה בשום ריכוז, גם לא בטונר ולא נקודתית."
- 13.15 (13-15-pregnancy-acne) prep/cards/1/1: "עוברים על המוצרים ומחפשים רטינול, רטינואידים וחומצה סליצילית. מה שמופיע שם, היא בודקת עם הרופא שמלווה את ההריון." → "עוברים על המוצרים ומחפשים רטינול, רטינואידים וחומצה סליצילית. רטינול או חומצה סליצילית במוצר קוסמטי: היא מפסיקה עד אחרי ההנקה. רטינואיד במרשם: היא בודקת עם הרופא שמלווה את ההריון."
- 13.15 (13-15-pregnancy-acne) glossary/2/1: "אסורים בהריון." → "אסורים בהריון ובהנקה."
- 13.16 (13-16-pregnancy-melasma-prevention) steps/4/text: "מסבירים שבהריון ובהנקה לא משתמשים במבהירים ולא עושים קילוף לכתמים. אחרי ההנקה אפשר לתכנן טיפול, ואם הכתמים לא עוברים, לפנות לרופא." → "מסבירים שבהריון ובהנקה לא משתמשים במבהירים פעילים ולא עושים קילוף לכתמים. ניאצינמיד בריכוז קוסמטי מותר, כמו בשאר הספר. אחרי ההנקה אפשר לתכנן טיפול, ואם הכתמים לא עוברים, לפנות לרופא."
- 13.16 (13-16-pregnancy-melasma-prevention) after/items/4: "בלי מבהירים וקילוף עד אחרי ההנקה" → "בלי מבהירים פעילים וקילוף עד אחרי ההנקה. ניאצינמיד מותר"
- 4.50 (04-50-cosmetic-retinoid-renewal) contra/adapt/1: "לקוחה שמתכננת הריון: מסבירים שמפסיקים רטינואידים כשמתחילים לנסות" → "לקוחה שמתכננת הריון: לא מתחילים ולא ממשיכים רטינואיד, כמו בהריון. מציעים טיפול פנים קלאסי עדין (3.1)"
- 6.9 (06-09-bha-congestion) glossary/0/1: "אסורה בהריון ובאלרגיה לאספירין." → "אסורה בהריון, בהנקה ובאלרגיה לאספירין."
- 6.9 (06-09-bha-congestion) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.10 (06-10-bha-mandelic-acne) glossary/0/1: "אסורה בהריון ובאלרגיה לאספירין." → "אסורה בהריון, בהנקה ובאלרגיה לאספירין."
- 6.10 (06-10-bha-mandelic-acne) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.11 (06-11-bha-t-zone) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.12 (06-12-beard-area) glossary/2/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.22 (06-22-aha-bha-combination-skin) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.23 (06-23-triple-layered) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.28 (06-28-pumpkin-enzyme-acids) glossary/1/1: "אסורה בהריון." → "אסורה בהריון ובהנקה."
- 6.42 (06-42-salicylic-bha-professional) glossary/0/1: "אסורה בהריון ובאלרגיה לאספירין." → "אסורה בהריון, בהנקה ובאלרגיה לאספירין."
- 15.36 (15-36-bikini-ingrown-peel) glossary/1/1: "אבל לא בהריון ולא על שטחים גדולים." → "אבל לא בהריון ובהנקה, ולא על שטחים גדולים."

### Rule 2. Text wins over the adjustment table

Where the protocol text and its own table disagreed, the table cell was changed to match the text.

- 5.7 (05-07-cracked-lips-repair) adjust/rows/1/1: "לא רלוונטי" → "לא רלוונטי. אנזים בהריון ובהנקה: מאחורי האוזן, 24–48 שעות"
- 6.29 (06-29-post-acne-brown-marks) adjust/rows/7/2: "עדיף סתיו וחורף" → "סתיו וחורף"
- 6.29 (06-29-post-acne-brown-marks) adjust/rows/7/3: "כל השנה, עם הגנה קפדנית" → "סתיו וחורף, עם הגנה קפדנית"
- 8.10 (08-10-microderm-diamond) adjust/rows/5/1: "3–4 שבועות" → "3 שבועות"
- 8.19 (08-19-capsule-co2-gel) adjust/rows/6/1: "בלי חום וחומצות 48 שעות" → "בלי חום 48 שעות. בלי רטינול, חומצות ופילינג ביתי 5 ימים"
- 8.19 (08-19-capsule-co2-gel) adjust/rows/6/2: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3–5 ימים"
- 8.19 (08-19-capsule-co2-gel) adjust/rows/6/3: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3 ימים"
- 8.19 (08-19-capsule-co2-gel) say/2/1: ""העור ורוד וזוהר. קרם הגנה ובלי חומצות מחר."" → ""העור ורוד וזוהר. קרם הגנה, ושלושה עד חמישה ימים בלי רטינול וחומצות.""
- 8.20 (08-20-capsule-plus-ultrasound) adjust/rows/7/1: "בלי חום וחומצות 48 שעות" → "בלי חום 48 שעות. בלי רטינול, חומצות ופילינג ביתי 5 ימים"
- 8.20 (08-20-capsule-plus-ultrasound) adjust/rows/7/2: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3–5 ימים"
- 8.20 (08-20-capsule-plus-ultrasound) adjust/rows/7/3: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3 ימים"
- 8.21 (08-21-ultrasonic-scrubber-deep) adjust/rows/6/1: "בלי חומצות 48 שעות" → "בלי רטינול, חומצות ופילינג ביתי 5 ימים"
- 8.21 (08-21-ultrasonic-scrubber-deep) adjust/rows/6/2: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3–5 ימים"
- 8.21 (08-21-ultrasonic-scrubber-deep) adjust/rows/6/3: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3 ימים"
- 8.22 (08-22-ultrasonic-plus-enzyme) adjust/rows/7/1: "בלי חומצות 48 שעות" → "בלי רטינול, חומצות ופילינג ביתי 5 ימים"
- 8.22 (08-22-ultrasonic-plus-enzyme) adjust/rows/7/2: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3–5 ימים"
- 8.22 (08-22-ultrasonic-plus-enzyme) adjust/rows/7/3: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3 ימים"
- 8.23 (08-23-ultrasonic-express-clay) adjust/rows/7/1: "בלי חומצות 48 שעות" → "בלי רטינול, חומצות ופילינג ביתי 5 ימים"
- 8.23 (08-23-ultrasonic-express-clay) adjust/rows/7/2: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3–5 ימים"
- 8.23 (08-23-ultrasonic-express-clay) adjust/rows/7/3: "בלי חומצות 24 שעות" → "בלי רטינול, חומצות ופילינג ביתי 3 ימים"
- 9.10 (09-10-microcurrent-eyes-brows) adjust/rows/3/1: "בלי, רק החלקה" → "לפי היצרן, לרגע קצר ובעדינות"
- 10.2 (10-02-red-nir-led-renewal) adjust/rows/3/2: "אחרי האור בלבד" → "רק בבית בערב"
- 10.2 (10-02-red-nir-led-renewal) adjust/rows/3/3: "אחרי האור בלבד" → "רק בבית בערב"
- 10.2 (10-02-red-nir-led-renewal) mistakes/2/1: "רטינול רק אחרי האור." → "רטינול רק אחרי האור, בבית בערב."
- 10.4 (10-04-led-add-on) adjust/rows/4/2: "אחרי האור" → "בבית בערב"
- 10.4 (10-04-led-add-on) adjust/rows/4/3: "אחרי האור" → "בבית בערב"
- 10.4 (10-04-led-add-on) mistakes/2/1: "רטינול רק אחרי האור." → "רטינול רק אחרי האור, בבית בערב."
- 15.5 (15-05-full-face) adjust/rows/4/2: "פעם אחת לכל היותר, בשעווה קשה ועם שמן" → "אין. מה שנשאר מוציאים בפינצטה"
- 15.5 (15-05-full-face) adjust/rows/4/3: "פעם אחת לכל היותר" → "אין. מה שנשאר מוציאים בפינצטה"
- 15.7 (15-07-underarm) adjust/rows/4/2: "פעם אחת לכל היותר, בשעווה קשה ועם שמן" → "אין. מה שנשאר מוציאים בפינצטה"
- 15.7 (15-07-underarm) adjust/rows/4/3: "פעם אחת לכל היותר" → "אין. מה שנשאר מוציאים בפינצטה"
- 15.38 (15-38-pigmentation-prevention) adjust/rows/2/2: "אין, אם אפשר" → "אין. שאריות בפינצטה"
- 15.38 (15-38-pigmentation-prevention) adjust/rows/2/3: "פעם אחת לכל היותר" → "אין. שאריות בפינצטה"
- 15.38 (15-38-pigmentation-prevention) adjust/rows/3/3: "עדיף לא" → "לא"
- 15.39 (15-39-brazilian-home-care) adjust/rows/4/3: "עדיף לא" → "לא"
- 16.15 (16-15-tint-patch-test-ppd) adjust/rows/3/2: "את מסתכלת בעצמך" → "את מסתכלת וממששת בעצמך"
- 16.15 (16-15-tint-patch-test-ppd) adjust/rows/3/3: "שואלות ומסתכלות" → "שואלות, ואת מסתכלת וממששת בעצמך"
- 17.14 (17-14-damaged-lash-set-correction) adjust/rows/1/1: "לא. הפסקה (17.15)" → "לא. הפסקה (17.15). בהריון ובהנקה עם ריסים בריאים: סט קלאסי קל, אחרי שיחה"
- 18.1 (18-01-classic-wet-manicure) adjust/rows/6/1: "3–4 שבועות" → "3 שבועות"
- 18.1 (18-01-classic-wet-manicure) adjust/rows/6/3: "1–2 שבועות" → "2 שבועות"
- 18.2 (18-02-dry-manicure) adjust/rows/6/3: "1–2 שבועות" → "2 שבועות"
- 18.9 (18-09-spa-manicure-massage) adjust/rows/6/2: "2–3 שבועות" → "3–4 שבועות"
- 18.9 (18-09-spa-manicure-massage) adjust/rows/6/3: "1–2 שבועות" → "3 שבועות"
- 19.22 (19-22-lifting-troubleshooting) adjust/rows/0/1: "השריה בלבד" → "השריה, ובילדר במכשיר עד הבסיס (19.3) בעדינות רבה"
- 21.15 (21-15-keratosis-pilaris-smoothing) adjust/rows/2/1: "בלי" → "בלי. בהריון ובהנקה: פילינג סוכר עדין (21.2), אחרי שיחה"
- 24.6 (24-06-homecare-dry-dehydrated) adjust/rows/4/1: "בלי" → "בלי. בהריון ובהנקה, על עור שלם: אנזים עדין לעיתים רחוקות, אחרי שיחה"

### Rule 3. No pregnancy form in men's protocols

'pregnancy' removed from `forms` in men-only protocols whose glance says pregnancy is not relevant. None of them had a {{form:pregnancy}} token in the text. 13.5 (shaving irritation) keeps the form because it also covers women.

- 13.4 (13-04-men-deep-cleansing) forms: removed "pregnancy"
- 13.6 (13-06-men-express) forms: removed "pregnancy"
- 13.7 (13-07-men-anti-fatigue) forms: removed "pregnancy"
- 13.8 (13-08-beard-skin-care) forms: removed "pregnancy"
- 15.17 (15-17-men-bikini-brazilian) forms: removed "pregnancy"
- 15.18 (15-18-men-back) forms: removed "pregnancy"
- 15.19 (15-19-men-chest-abdomen) forms: removed "pregnancy"
- 15.20 (15-20-men-nape-shoulders) forms: removed "pregnancy"
- 16.12 (16-12-mens-brows) forms: removed "pregnancy"
- 18.6 (18-06-mens-manicure) forms: removed "pregnancy"
- 20.11 (20-11-mens-pedicure) forms: removed "pregnancy"

### Rule 4. Level set by the hardest step

Level raised to match the hardest step (glance row 'רמה'). Same change in the English twin.

- 17.15 (17-15-lash-break-plan) glance/L: "מתחילות" → "מתקדמות"
- 14.3 (14-03-pre-event-express) glance/L: "מתחילות" → "בינוניות, מוסמכות ל-LED"
- 4.21 (04-21-red-marks-pie) glance/L: "מתחילות" → "בינוניות, מוסמכות ל-LED"
- 13.18 (13-18-postpartum-care) glance/L: "מתחילות" → "מנוסות"
- 21.16 (21-16-knees-elbows-smoothing) glance/L: "מתחילות" → "מנוסות"

### Rule 5. One patch-test rule for 2.4 and 2.5

Shared rule, aligned with 1.17: a product patch test sits behind the ear or in the inner elbow crease and is read after 48 hours (or the manufacturer's time if longer) in every column. A device check is a test spot (1.17) on the jawline, read straight away and again after 48 hours. Products used with a device are patch tested per 2.4. Pregnancy: patch test only for products allowed in pregnancy (2.4); no device test (2.5).

- 2.4 (02-04-patch-test-new-series) what/text: "מאחורי האוזן או בצד הפנימי של הזרוע. מחכים את הזמן שהיצרן כותב, ובודקים אם יש תגובה." → "מאחורי האוזן או בקפל הפנימי של המרפק (1.17). קוראים אחרי 48 שעות, או אחרי הזמן שהיצרן כותב אם הוא ארוך יותר. מכשיר נבדק בבדיקת נקודה לפי 2.5, עם אותה קריאה אחרי 48 שעות."
- 2.4 (02-04-patch-test-new-series) glance/0/1: "15 דקות, קריאה אחרי 24–48 שעות" → "15 דקות, קריאה אחרי 48 שעות"
- 2.4 (02-04-patch-test-new-series) adjust/intro: "הבדיקה זהה, אבל העמודה קובעת כמה זמן מחכים," → "הבדיקה זהה והקריאה תמיד אחרי 48 שעות לפחות, אבל העמודה קובעת כמה זמן מראש בודקים,"
- 2.4 (02-04-patch-test-new-series) adjust/rows/0/2: "24–48 שעות לפני לפחות" → "48 שעות לפני לפחות"
- 2.4 (02-04-patch-test-new-series) adjust/rows/0/3: "24 שעות לפני לפחות" → "48 שעות לפני לפחות"
- 2.4 (02-04-patch-test-new-series) adjust/rows/1/2: "24–48 שעות" → "48 שעות, או לפי היצרן אם ארוך יותר"
- 2.4 (02-04-patch-test-new-series) adjust/rows/1/3: "24 שעות לפחות" → "48 שעות, או לפי היצרן אם ארוך יותר"
- 2.4 (02-04-patch-test-new-series) adjust/rows/2/2: "מאחורי האוזן או בצד הפנימי של הזרוע" → "מאחורי האוזן או בקפל הפנימי של המרפק"
- 2.4 (02-04-patch-test-new-series) steps/1/text: "מנקים את האזור מאחורי האוזן או בצד הפנימי של הזרוע במנקה עדין ומייבשים." → "מנקים את האזור מאחורי האוזן או בקפל הפנימי של המרפק במנקה עדין ומייבשים."
- 2.5 (02-05-device-test-visit) what/text: "בודקים אם נשארים סימנים אדומים או נימים." → "בודקים אם נשארים סימנים אדומים או נימים. זו בדיקת נקודה (1.17): היא בודקת איך העור מגיב למכשיר, לא אלרגיה. תכשיר שמורחים בטיפול, כמו ג'ל או מוליך, נבדק במבחן רגישות לפי 2.4. בשתי הבדיקות הקריאה האחרונה היא אחרי 48 שעות."
- 2.5 (02-05-device-test-visit) adjust/rows/1/1: "מאחורי האוזן או מתחת לקו הלסת" → "מתחת לקו הלסת"
- 2.5 (02-05-device-test-visit) adjust/rows/2/1: "מיד, ושוב אחרי 24–72 שעות" → "מיד, ושוב אחרי 48–72 שעות"
- 2.5 (02-05-device-test-visit) adjust/rows/2/2: "מיד, ושוב למחרת" → "מיד, ושוב אחרי 48 שעות"
- 2.5 (02-05-device-test-visit) adjust/rows/2/3: "מיד, ושואלים למחרת" → "מיד, ושוב אחרי 48 שעות"
- 2.5 (02-05-device-test-visit) adjust/why: "לכן קוראים גם אחרי יום או יומיים, ולא רק מיד." → "לכן קוראים שוב אחרי 48 שעות, ולא רק מיד."
- 2.5 (02-05-device-test-visit) steps/6/text: "והתגובה מיד ולמחרת." → "והתגובה מיד ואחרי 48 שעות."
- 2.5 (02-05-device-test-visit) series/cards/1/1: "התגובה מיד ולמחרת," → "התגובה מיד ואחרי 48 שעות,"
- 14.3 (14-03-pre-event-express) prep/why: "מאחורי האוזן או בקו הלסת (2.5)" → "בקו הלסת (2.5)"

### Left for the owner (not changed)

- Layered hydration in pregnancy: 4.47 and 4.55 allow it in the stricter column, 4.51, 4.52, 4.54 and 4.56 exclude it ("not enough information on the combination"). Hyaluronic acid itself is allowed everywhere (1.14 "moisture", 3.19, 13.14), so the ingredient rule is consistent; the difference is a protocol-level choice. 4.54's mistake row ("treating in pregnancy because it is only moisture") still contradicts 13.14. Suggest: allow all six in the stricter column, as 1.14 does.
- Niacinamide and vitamin C: the pass treats niacinamide as allowed in pregnancy and breastfeeding (it is the book's alternative in 4.3, 4.7, 4.12, 4.14, 14.9, 24.2, 24.4) and vitamin C as a gentle derivative after a conversation (4.42, 24.4). 13.16 now says "no active brighteners, niacinamide allowed". Please confirm; 1.18 could state it once.
- 17.15: contra.adapt[0] allows a tint after a patch test for very weakened lashes, while the stricter column and mistakes[1] say mascara only. Text disagrees with text, so not changed.
- 15.4 and 15.6 keep "once at most" for a second pass in the standard and less strict columns (no text in those two protocols contradicts it). 15.3, 15.5 and 15.7 now say "No". Owner may want one rule for all facial waxing.
- 15.8, 15.9 (hard wax for residue vs soft-wax-only row), 15.23 and 15.26 (table intro vs rows), 15.27 (contra "only trimming" vs what.why allowing gentle shaving), 16.15 (repeat test before every tint vs adjust.why), 25.2 and 25.14: table vs table or text vs text, so outside rule 2. Not changed.
- Patch-test timing outside 2.4 and 2.5: many tables still say 24 or 24–48 hours (for example 5.7, 4.22, 21.15). 2.4 now says 48 hours in every column, as 1.17 does. A follow-up pass could align them.
- 14.6 (minors, not men) still lists the pregnancy form. 24.4 stays "Advanced" (home pigment plan, same as 24.5); looks intended.
- Level check (rule 4) was a scan of Beginner protocols whose steps point to a harder protocol or use LED, devices or acids; the five changes above are the clear cases. 20.11 and 24.11 only refer onward to 20.4 and 20.8 and were left.
