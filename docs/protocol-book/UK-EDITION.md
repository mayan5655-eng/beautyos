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

## Findings (research/international.md, Dec 2026)
- England's licensing scheme (Health and Care Act 2022) is not running yet. Proposed tiers: green (licensed
  practitioner): microneedling, non-injection mesotherapy, LED, superficial peels; amber (medical oversight): RF,
  plasma pen / fibroblast, medium peels, combined RF microneedling. New consultation (21 Oct 2026, closes 13 Jan 2027):
  deep peels and other high-risk procedures limited to prescribers, 18+. UNCERTAIN: final tiers and dates.
- Badges for the UK edition: green chapters as-is; chapter 11 plasma (esp. upper eyelid 11.22) and chapter 9 RF and
  body RF/cavitation (22) get a "medical oversight expected under England licensing" block; recheck after Jan 2027.
- Products: UK cosmetics rules mirror the EU annexes (verify): salicylic 2% cap for cosmetics, retinol 0.3% RE, lash
  tint PPD and peroxide 2%, professional use, not under 16. The BHA and retinol peel protocols need a UK note.
- Tax: UK VAT due from the first sale for non-resident sellers; e-books zero-rated in the UK. Merchant of record:
  Gumroad or Paddle (Lemon Squeezy closes 31 Mar 2027). Fees need the owner's approval.
- Consumer: immediate-access waiver = unticked checkbox + acknowledgement + confirmation email.
- AI images: UK still protects computer-generated works (CDPA s.9(3)); keep a provenance log.
