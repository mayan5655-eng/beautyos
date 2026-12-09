# UK edition (owner's decision: the UK is the first foreign market)

> Market (9 Dec 2026): the English edition is sold in England only, so the text is England-first. Rules are written for
> England (planned national licensing scheme with no start date; local council special treatment licences already apply in
> many areas). Scotland and Wales get a one-line pointer ("Working in Scotland or Wales: check the local licensing rules
> there.") only where licensing matters; Northern Ireland is mentioned only for the retinol limit. Plasma is not offered in
> the English edition (protocols left out, form hidden with "hideInEn", chapter 11 retitled). Wording: TRANSLATION-GUIDE.md.

Order of work:
1. Finish and review the Hebrew book first. Translation starts per chapter once that chapter is reviewed, so nothing is
   translated twice.
2. UK scope per protocol: a `uk` tag in chapters.json (allowed / local licence required / not for beauty therapists),
   from research/international.md (England's non-surgical cosmetic procedures licensing scheme, current status).
   Protocols marked "not for beauty therapists" are left out of the UK edition; "licence required" ones open with a
   UK prerequisites block.
3. Translation: protocols-en/<id>.json, British English, UK trade terms (beauty therapist, aesthetician, patch test,
   level 2/3), same structure and the same validation rules (no device numbers, no AI writing tells, page glossary).
   Professional human review of the English before sale.
4. Book chrome (headings, glance labels, quick card) gets an en-GB label set; layout mirrors to LTR.
5. Forms: UK GDPR wording for health data (lawful basis, privacy notice, retention), consent age for minors.
6. Selling: merchant-of-record checkout (handles UK VAT), immediate-access waiver checkbox + confirmation email,
   hidden behind a flag until live. Any paid platform needs the owner's approval first.

## Findings (research/international.md, Dec 2026)
- England's licensing scheme (Health and Care Act 2022) is not running yet. Proposed tiers: green (licensed
  practitioner): microneedling, non-injection mesotherapy, LED, superficial peels; amber (medical oversight): RF,
  plasma pen / fibroblast, medium peels, combined RF microneedling. New consultation (21 Oct 2026, closes 13 Jan 2027):
  deep peels and other high-risk procedures limited to prescribers, 18+. UNCERTAIN: final tiers and dates.
- Badges for the UK edition: green chapters as-is; chapter 11 plasma (esp. upper eyelid 11.22) and chapter 9 RF and
  body RF/cavitation (22) get a "medical oversight expected under England licensing" block; recheck after Jan 2027.
- Products (verified 9 Dec 2026, research/uk-regulation-2026-12.md): GB salicylic 2% cap, lash tint PPD and peroxide 2%,
  professional use, not under 16, hydroquinone banned, kojic 1%. GB has NO retinol limit (EU 0.3% RE applies in Northern
  Ireland only). Scotland licenses superficial peels, microneedling, RF and light from 6 Sep 2027, clients 18+.
- Tax: UK VAT due from the first sale for non-resident sellers; e-books zero-rated in the UK. Merchant of record:
  Gumroad or Paddle (Lemon Squeezy closes 31 Mar 2027). Fees need the owner's approval.
- Consumer: immediate-access waiver = unticked checkbox + acknowledgement + confirmation email.
- AI images: UK still protects computer-generated works (CDPA s.9(3)); keep a provenance log.

## UK scope tags (uk_scope.json)

Step 2 is done as a separate file, `uk_scope.json` (not in chapters.json or protocols/*.json): one entry per protocol
number with `uk`, `why`, optional `note` (UK product limits, age, aftercare) and `confidence`, plus `_meta` (date
2026-12-06, gov.uk sources, caveats). Checked on gov.uk on 6 Dec 2026: tiers below come from the indicative 2023 lists
(the 7 Aug 2025 response kept the structure, no start date); the prescriber-only consultation (21 Oct 2026, updated
2 Nov 2026) closes 13 Jan 2027. Today none of these is restricted for a trained therapist in England.

Counts (512): **ok 403**, **licence 97** (green tier: superficial peels incl. body/feet acid work, LED, microneedling,
nano-needling, pen and needle-free mesotherapy, spicules, ultrasonic infusion), **medical 11**, **not-for-therapists 1**.
Confidence: high 389, medium 108, low 15.

Medical (amber: medical oversight expected):
- 9.16 RF קוסמטי לפנים; 9.17 RF לקו לסת ולצוואר; 9.18 RF לאזור העיניים; 9.19 סדרת RF עם תיעוד
- 11.18 פלזמה: אבחון אצל רופא ונקודת בדיקה; 11.19 פלזמה להסרת תגי עור; 11.20 פלזמה לסבוריאה קרטוזיס שאובחנה;
  11.21 פלזמה להסרת פיברומה רכה קטנה; 11.23 החלמה ומעקב אחרי פלזמה
- 22.1 RF לגוף; 22.4 קביטציה אולטרסונית לעיצוב (low confidence: cavitation is not named in the lists)

Not for therapists (leave out of the UK edition):
- 11.22 פלזמה להידוק עור העפעף העליון

Other UK flags in the notes: salicylic over 2% (BHA peels), retinol 0.3% RE (6.26, 6.31, 6.43, 4.50, 2.8, 24.5),
no hydroquinone, lash/brow tint PPD 2% and H2O2 2%, not under 16; proposed 18+ for licensed procedures, so 13.3
(teen peel) needs an adults-only or enzyme-only UK version; 25.8 and 25.13 are Israel-specific and need UK replacements.

Recheck after 13 Jan 2027:
- The government response and final regulations for the prescriber-only list (deep peels, dermal microcoring,
  laser/IPL on the eyelid or orbital rim): does any periorbital energy device or plasma join it (11.22, 9.18)?
- Whether the green/amber licensing scheme gets a start date and a final list: microneedling split by depth (11.x),
  RF and plasma in amber, where cavitation and EMS land (22.4, 22.5), whether ultrasonic infusion and spicules count.
- The minimum age for licensed procedures (13.3, 13.1, 13.2, 14.6, 25.11).
- GB cosmetics annex: whether GB adopted the EU retinol 0.3% RE limit (not verified), and current salicylic/PPD entries.

## Pilot (9 Dec 2026)
Owner said "start". Three protocols translated to `protocols-en/` (3.1, 6.7, 17.1): same JSON shape, `"lang": "en-GB"`,
no Hebrew left, markup and glossary links intact, UK adaptations listed in the session report (999 / A&E, petroleum jelly,
consultation form, 6.7 UK prerequisites note in `tip`, 17.1 PPD/H2O2 2% limits). Open points for a UK reviewer: current GB
annex for lash tint limits, "Level: Beginner" vs UK Level 2/3, salon vs clinic, Roaccutane brand name. The Hebrew 17.1 has an
eyewash contradiction (equipment "open" vs glossary "sealed") to fix at source.

Cost estimate for the rest (owner approval needed before any paid run):
- Measured: one protocol is about 2,300 English words. Whole book: about 1.2 million English words (512 protocols, 22 foundations,
  chapters, forms, tracking, book and web labels).
- Machine translation through the Claude API, Opus 5.5 batch (half price), translate plus a second checking pass: roughly
  100 to 150 USD. Inside Claude Code sessions instead: no API bill, but it uses her plan and takes several sessions.
- Human review is the big cost: a full professional edit of 1.2M words is in the order of thousands of pounds (rough, not quoted).
  Cheaper route: a UK Level 3 beauty therapist reviews the 108 licence/medical protocols and a sample of the rest.
