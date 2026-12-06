# Review engine for the protocol book (owner asked for a full check: content, design, professionalism, accessibility, marketing)

## Layer 1: automatic checks (built: `node qa.mjs`, add `--layout` for page layout) → out/qa-report.html
Runs on every protocol in seconds, after every change:
- Structure: every required field, the strict / normal / less-strict table, page glossary, "check" on every step.
- House rules (render.mjs): no device numbers, no AI writing tells, every marked term explained.
- Safety: pregnancy tag vs the contraindication text, no doctor's-approval wording, no TCA / injection / retinoic acid
  inside the steps, no concentration above 30%.
- Consistency: forms match the chapter plan, every cross-reference ("ראי 3.1") points to a real protocol.
- Accessibility: sentences over 30 words, average sentence length over 18, English words without a Hebrew explanation.
- Marketing and advertising law: promises of results, "100%", "לצמיתות", medical claims, brand names.
- Copy-paste: the same sentence in 3+ protocols where the text should be written for the treatment.
- Layout (--layout): every protocol built as book pages, nothing clipped.

## Layer 2: expert review panel (AI, one protocol at a time; the owner approved running it once the whole book is written)
Seven reviewers read each protocol with a fixed checklist, then a separate verifier confirms each finding before it is
fixed: senior cosmetician and trainer, safety reviewer (contraindications, adjust table, referral), Hebrew editor,
beginner reader (can a first-year cosmetician follow it alone), accessibility reviewer, designer (page photos of the
spreads), marketing and consumer-law reviewer (claims, wording that could be read as a promise).

## Layer 3: people (cannot be replaced)
- A senior licensed cosmetician / trainer reads every chapter and signs it off (fills `reviewed` with name and date).
- A dermatologist reads the safety chapters (peels, needling, plasma, devices, special populations).
- The lawyer questions in LAWYER-QUESTIONS.md.
- Five working cosmeticians use a chapter in the clinic for two weeks and report what was unclear (beta readers).
