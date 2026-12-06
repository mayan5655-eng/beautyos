# Selling the protocol book: what to learn from the ingredient-atlas page

Reference: a competitor sales page (Hebrew ingredient atlas for cosmeticians, sold from an Argentine store,
Facebook paid traffic, Dec 2026). Owner said this product is where the book idea came from. We learn from the
structure, never copy its text, images or layout.

## Their offer
- Main: ingredient atlas, ~260 pages, 120 ingredients in 9 chapters by skin goal (149 ILS "value").
- Included: skin atlas, 60 cases, 36 pages (79); combination table + AM/PM order, printable (34).
- Bonuses: 50 answers to client questions (49); "when something goes wrong", 30 cases (59);
  12-month clinic calendar (39).
- Stack "worth 409", today 89 ILS, countdown timer at the top.

## Their page, in order
1. Pain: "the course taught you to do a treatment, not what each ingredient does" + 3 pain cards
   (client asks "can I combine?", choosing by supplier claims, client turns red / spots darken).
2. "Not your fault" line.
3. Annotated spread of one entry with numbered callouts (1 skin cross-section, 2 who it suits,
   3 do-not-combine, 4 full text, 5 three-column table) + a short sample "tip box" (retinol).
4. Three steps: look at skin, pick ingredient, check combinations.
5. Chapter list with counts.
6. Who it is for / not for (refers severe acne, rosacea, melasma to a dermatologist).
7. Chat-style example conversations labelled as examples.
8. Bonuses with cover mockups, value stack, CTA.

## Our edge (say it plainly on our page)
- Full protocols step by step, with check / stop at every step, not only ingredient facts.
- Adjust table by Fitzpatrick and skin type on every protocol.
- Strict pregnancy rule and contraindication boxes.
- Linked forms carrying the cosmetician's own logo.
- 510 protocols across face, devices, waxing, brows, lashes, nails, body, business.

## Plan for our offer (to build after all chapters are written)
Bonuses generated from book data (no new clinical claims, all already reviewed with the book):
1. "מה עונים ללקוחה": compiled from every protocol's `say` lines, grouped by topic.
2. "כשמשהו משתבש": compiled from step `stop` lines + chapter 25 first-aid protocols.
3. "לוח השנה של הקליניקה": built from chapter 14 seasonal protocols.
4. Printable quick cards: already exist per protocol (one page each).
Possible second product: our own ingredient atlas in the book's spread style, from the page glossaries.

## Do not copy their pressure tactics
- A countdown that restarts on every visit and a "value" of items never sold at that price can breach the
  Israeli Consumer Protection Law (misleading price / discount claims). Use a real launch price with a real
  end date, and list only prices actually charged. Add to LAWYER-QUESTIONS.md.
- Chat examples must be labelled as illustrations, never presented as real testimonials.

## Their closing block (screenshot 2)
- Hero line built on the client's question ("can I combine this with what I use at home?") + one-line contents.
- 7-day money-back guarantee (we chose no cancellation with the s.14C(d) exemption; owner decision Dec 2026: no
  guarantee of any kind, see "Sales page and terms" below).
- "Secure payment, download link right after payment".
- Footer: study material, not a substitute for diagnosis or medical treatment; work within the scope of the
  profession; refer to a dermatologist; independent product not tied to any brand; not exam prep; personal
  licence only, no sharing or resale, including at the workplace.
Our version: same categories of protection, our own wording, plus a studio licence tier (one clinic, its staff),
since forms with the cosmetician's logo are used by a whole clinic.

## How ours is unique (owner: "take inspiration, make it ours")
1. Everything links to a protocol: every ingredient, answer and stop sign points to the exact protocol page.
2. Fitzpatrick adjust table and pregnancy rule on every page; they have a 3-column combine table only.
3. Forms with the cosmetician's own logo, ready to use with clients.
4. Finder: "what I see on the skin" to protocol.
5. Later, inside the Kalmea app (flag off until live): the protocol opens from the client's appointment.
Bonuses we generate from our own data: client answers by moment (before / during / after), stop signs by
treatment, book dictionary with protocol references, clinic year from chapter 14.

## Owner decision: buy once, zero handling (Dec 2026)
"Someone buys it once and I don't need to deal with it."
- Deliverable = files only: the book PDF (TOC, bookmarks, internal links, A-Z index, edition date), the bonus PDFs,
  the forms. Works offline forever, no accounts, no logins, no server.
- Delivery, receipt/invoice and VAT handled automatically by the sales platform (download link by email right after
  payment). Platform fees need her approval before signing up.
- "Ask the book" ships inside the PDF as a printed question index (client questions -> protocol numbers) plus the
  PDF reader's own search. The web page out/ask.html stays an internal tool; nothing to host or maintain.
- No AI assistant (running cost + upkeep). Dropped.
- No update promise: the edition date is printed; terms say the buyer gets the edition current at purchase.
- FAQ and terms on the sales page answer the usual questions (download, devices, licence, no cancellation) so
  there are no support emails.

## Second competitor: Golari Studio "The Facial Ladder" (English, Facebook ad, Dec 2026)
What they sell: 48 manual facial protocols in "parts" (by skin concern, by client group), 16 "in-the-room moments",
a "Refer Line" part (treatment room vs dermatologist), printables, 3 bonuses (contraindication and scope cards,
a 30-day client plan, and more), $37.97 against a stated "total value $238", 30-day "try it on your next new client" guarantee,
"How it works: choose, download the PDF, print and use it with your next client".

What we took, in our own words and from our own content (built):
- In-the-room moments -> bonus "מה עושים כשזה קורה" (moments.json, 18 situations, one page each: ask, decision,
  today, not today, what to say, when she comes back, book references). Also searchable in "שאלי את הספר".
- Contraindication cards -> bonus "אפשר לטפל בה היום?": every contraindication line in the book grouped by
  condition (16 conditions), identical lines merged, protocol numbers next to each line. Generated, no new rules.
- Rebook -> protocol 25.18 "סוף הטיפול: קובעים את הפעם הבאה": what you saw, next step, interval from the
  protocol's frequency card, home sheet, two real slots, then silence; "I'll check my calendar"; no discount to close;
  messages only with consent.
- The Refer Line already exists as 1.15 (ABCDE, what to say, referral letter). Say it on the sales page.

For the sales page (later):
- Part cards with page counts and a "see all" list; a fan of 3 real sample pages per section.
- "Works with the products you already have": we name product categories, never brands. True for us too.
- Their use-framed guarantee ("try it with your next client"): not for us. Owner decision Dec 2026: no guarantee
  (see "Sales page and terms" below and LAWYER-QUESTIONS 22).
- Do NOT copy "total value $238" unless each bonus is really sold separately at that price (see 17).

## Web edition for phones (built, not published, Dec 2026)
gen_web.mjs -> out/web: search home page with one access code per edition (WEB_CODE), every protocol and foundation
as a phone page, finder, forms, client sheets, the 18 moments, add-to-home-screen icon, works offline for pages
already opened, noindex. Static files only: no server, no accounts. Hosting: inside the existing Vercel Pro team
should add no cost (owner to confirm under Settings > Billing). Do not use a free Hobby account (non-commercial only).
Sell it as a bonus to the PDF, without "lifetime access" (LAWYER-QUESTIONS 24).

## Third competitor: "GLASS SKIN Korean peeling" course (Hebrew, Facebook ad, Dec 2026)
What they sell: an online course on one peel (LHA, "glass skin"): theory, indications and contraindications, filmed
step lessons, LED combinations, a PDF, a supplier list, an "international certificate". ₪399 crossed out, ₪129
"today only, 68% off". Three bonuses (skin-type guide, Korean cosmetics guide, selling and loyalty). Read through a
fetch of the page; the last third was not read, so a guarantee or FAQ may exist there (unverified).

Their page order: promise headline, celebrity and trend line, the reader's doubts in quotes ("can I really learn
this alone?"), the rival across the street, four numbered reasons she does not stand out, product as the answer,
result photo grid, face-zone map, 4-step outline, what you get, bonuses, price, three-step "how it works", one CTA
repeated, a "this is for you if" checklist ("two of five and it's for you"), student count, testimonials.

What we take, in our own words:
- The reader's own doubts in quotes, each answered by a real page of the book ("what if a client is pregnant?" -> the
  pregnancy rule box; "what if something goes wrong?" -> the stop signs and chapter 25).
- A "this book is for you if" checklist for the sales page (new cosmetician who wants a written method, adding a
  treatment, training staff, wants forms with her logo, works with several skin types).
- Show the method, not results: the step videos and a few real spreads instead of before/after photos.
- Three-step "how it works" (pay, download link by email, open on phone or print). Already our model.

What we do NOT copy:
- "Without a cosmetician certificate" and "results from the first treatment": scope and result promises, both against
  our content rules.
- "Today only" with a crossed-out price never charged: Consumer Protection Law risk (see the first competitor notes).
- "International certificate" and unverified student counts: we state only facts we can prove.
- A single-treatment course is their whole product; ours covers 511 protocols. Say the breadth with page samples.

## Price proposal (Dec 2026, waiting for owner sign-off)
Market seen: ingredient atlas 89 ILS (stack "worth 409"), GLASS SKIN single-peel course 129 ILS (from "399"),
Facial Ladder 48 protocols $37.97. Ours: 512 protocols, ~3,500 pages, forms with her logo, 5 bonus booklets,
printable cards, phone edition, step videos.
- Regular price 249 ILS. Launch price 179 ILS for two weeks with a real end date, then really 249 (so the "regular"
  price is one we actually charge; lawyer question 17).
- Studio licence (one clinic, its staff) 449 ILS.
- Optional: 3 payments without interest if the payment provider supports it at no extra cost (check fees first).
- Launch date: after the lawyer's answers, video hosting and the sales page. Suggested: launch Sunday 3.1.2027,
  launch price ends Sunday 17.1.2027 at 23:59.

## Sales page and terms: legal working answers (Dec 2026)
From the owner's pasted answers (AI-assisted research, not a signed legal opinion; see LAWYER-QUESTIONS.md,
"Answers received"). What the sales page and terms must say:
- No cancellation, no guarantee (owner decision Dec 2026: no satisfaction or refund guarantee of any kind). Before
  payment, clearly and next to the pay button, say that this is a digital file delivered immediately, and that once
  downloaded it cannot be cancelled or refunded under the Consumer Protection Law s.14C(d) (the "information"
  exception), except a technical fault we cannot fix. Suggested Hebrew: "מוצר דיגיטלי שנשלח מיד לאחר התשלום.
  לפי סעיף 14ג(ד) לחוק הגנת הצרכן, לאחר הורדת הקובץ אין ביטול עסקה והחזר כספי, למעט תקלה טכנית שלא נצליח לתקן."
  The exemption only holds with this disclosure before payment. Do not write a guarantee anywhere on the page.
- Written deal document (s.14C(b)): after payment the buyer gets, by email, a document with the deal details and
  terms: seller details, what was bought, price paid, the no-cancellation term above, the licence terms below.
- If a cancellation right ever applies (for example a future course sold as a service), the cancellation fee cap is
  5% of the price or 100 ILS, whichever is lower.
- Prices: the "regular price" must be a price we really charge. Launch price with an exact end date and time
  (for example "מחיר השקה עד יום ראשון 17.1.2027 בשעה 23:59"), and after that the regular price is really charged.
  No countdown that restarts, no crossed-out price never charged.
- Bonuses created only for the book: write "בונוס בלעדי לרוכשות הספר", with no money value and no "total value" stack.
- Web edition: "גישה לגרסת הטלפון ל-12 חודשים לפחות מיום הרכישה, לשימוש אישי בלבד". The terms forbid passing on
  or publishing the access code, screen recording, copying and distribution. One shared code for all buyers is a
  practical and legal weakness (a leak cannot be revoked for one buyer); personal codes or email-linked login are
  better before launch.
- Product guide (if published): name products factually by the maker's published data; never "approved by" or
  "officially recommended by" a maker; no logos. Disclaimer: the choices rest on makers' published data and the
  author's judgement, are not a medical recommendation or a maker's approval, and the cosmetician checks suitability
  and the current instructions. Any commission, discount or free product is disclosed clearly next to the item it
  relates to.
- Book disclaimer on the page footer: theoretical information only, not a substitute for accredited practical
  training, medical guidance or legal advice; the practising cosmetician is responsible for treatment choice,
  suitability, approved equipment and safe performance; results vary, no promised result (full text: DISCLAIMER-HE.md).
- AI images: check the image tool's commercial-use terms; no imitation of identifiable people or brands.

## Owner decisions (Dec 2026)
- No refund or satisfaction guarantee.
- Personal access codes for the web edition (one per purchase), built behind a flag (docs/protocol-book/web-api).
- Sales abroad through Gumroad as merchant of record (about 10% plus USD 0.50 per sale, approved). Its license keys
  double as the personal web code. UK edition first; Israel stays on Grow.
