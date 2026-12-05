# UK edition (owner's decision: the UK is the first foreign market)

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
