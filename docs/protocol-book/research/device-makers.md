# Device-maker research for the Protocol Book (equipment protocols)

Research date: 2026-12-05. Research only. Every protocol summary below is written in our own words from the structure of the source. No maker wording, tables or images are to be carried into the book.

**Book rule reminder.** Equipment protocols never state power, energy, frequency, current, vacuum level, temperature, needle depth or wavelength numbers. The book says "per the manufacturer's instructions and your certification" instead. Any number below sits in a box marked **[NOT FOR THE BOOK]**. It is there only so the editor understands what the maker controls.

**How to read the "opened" status.** Every URL in section (e) was fetched (WebFetch or curl, then pdftotext and grep) and read. Pages that were blocked, empty or JavaScript-only are listed separately at the end of (e). Scribd, Issuu, ManualsLib, manuals.online and ManualsHive copies were **not** used as sources. Where they exist, that is noted only.

**Network note.** WebFetch failed for most hosts in this session (DNS blocked), so everything was pulled with curl. `cryoskin.freshdesk.com` does not resolve (freshdesk "not found" page). `endermologie.com` worked through curl. `assets.contentstack.io` (old HydraFacial Elite guides) returned "organization disabled". DermapenWorld pages render client-side and gave no text.

---

## (a) Per maker / device

### A1. Hydrafacial LLC (BeautyHealth), USA: Syndeo, Allegro, Elite (hydradermabrasion). Also owns SkinStylus (microneedling) and LightStim (LED)

- **What is public:** an official electronic IFU (instructions for use) library at hydrafacial.com/pages/electronic-instructions-for-use-eifu. It holds about 230 PDFs on Shopify CDN, in many languages, **including Hebrew** (Syndeo MD, Syndeo Non-MD, Elite MD, Elite Non-MD), plus Korean, Russian, French, German, Italian and Spanish. Separate "MD" (medical) and "Non-MD" (aesthetic) versions exist for the same machine. This is the best public, maker-hosted protocol source found.
- **Opened:** Syndeo Non-MD IFU (EN, rev 10/2025), Syndeo Non-MD IFU (HE), Syndeo Non-MD Korea IFU, Allegro Spa IFU (EN, rev 10/2024), and the EIFU index page.
- **Scope:** the Non-MD IFU says the system "exfoliates the upper layers of the skin". Users are trained and licensed practitioners, including aesthetic professionals, "in accordance with their licensing scope". **Cosmetic scope.** The MD versions are the medical labeling.
- **Protocol structure (our words):**
  1. Consultation and contraindication screen, using the questionnaire in the IFU appendix. Decide whether the client is a candidate.
  2. Skin sensitivity test in an inconspicuous spot (Allegro: neck near the earlobe). Start conservatively.
  3. Eyes closed and covered (damp pads or eyewear). Sterile eye rinse within reach. Contact lenses out.
  4. Cleanse the face.
  5. Fit a new single-use tip. Turn on vacuum. Occlude the tip on the skin so the solution flows. Always run solution while abrading; never abrade dry.
  6. The guided sequence runs steps in order: cleanse/exfoliate, then a resurfacing (peel) step, then extraction, then hydration/infusion. Optional boosters, lymphatic drainage cups and LED follow. The device screen prompts the stroke pattern, formula and setting for each step.
  7. Mid-treatment: flush the system after the extraction step.
  8. Finish with sunscreen. Rinse the system again and empty the waste canister.
- **Contraindications (Syndeo Non-MD):** infants, children, pregnancy and lactation (not evaluated); active skin conditions in the area (active or inflammatory acne, eczema/dermatitis, rash, psoriasis, sunburn, injured or fragile skin, active herpes, open lesions, infection); unidentified growths or lesions suspected of malignancy; isotretinoin within the previous 6 months; allergy to solution ingredients (patch test); orbital area and any body orifice.
- **Warnings / refer to physician:** autoimmune disease, cancer, vascular disorders, communicable disease; skin-thinning drugs (immunosuppressants, chemotherapy, long-term tetracyclines, anticoagulants, long-term steroids); history of cold sores (prophylaxis); hair-replacement clients before scalp treatments.
- **Safety checks:** a sensitivity test; gentler handling and a gentler solution for thin skin or rosacea; new tip for every client; never reuse solution; contact lenses out.
- **Waiting periods after other treatments (Syndeo):** botulinum toxin and fillers, 14 days; medical peels and resurfacing, 30 days; laser or surgery, only after full healing and with physician approval. The older Allegro appendix gave shorter waits (toxin 5–7 days, fillers 7–10 days, peels 30 days). **The newer IFU is stricter. Use the stricter figure.**
- **Aftercare:** SPF 30+ after treatment and ongoing. Possible temporary irritation, tightness or redness, usually gone within about 72 hours.
- **Interval:** not stated in the IFU.
- **Allegro extras:** epilepsy listed as a contraindication for the LED add-on; anticoagulants, very thin skin, rosacea and telangiectasia call for lower settings; keloid-prone skin is to be avoided. Optional lymphatic-drainage mode uses vacuum glass or plastic cups.
- **[NOT FOR THE BOOK]** The manuals talk about vacuum levels and pressure. The book will only say "lowest effective suction, per the manufacturer's instructions".

### A2. AbbVie / Allergan (SkinMedica), USA: DiamondGlow (diamond-tip dermabrasion plus serum infusion)

- **Public:** a full user manual PDF on rxabbvie.com.
- **Scope:** "general dermabrasion of the skin" with topical-enhanced exfoliation. The serums are labeled as cosmetics. Cosmetic scope; in the US it is sold through medical practices.
- **Structure:**
  1. Assess skin type and condition.
  2. Choose solution, grit and tip size: the small tip for the nose and mouth area; only the smooth tip around the eyes and lips; never on the eyelids. Eye shields are recommended.
  3. Confirm the tip and tubing are clean and the disposable cap is new.
  4. Treat with the handpiece drawn across the skin (abrade, extract and infuse at the same time).
  5. Clean and reprocess: enzymatic soak, then disinfect or sterilize the tip, and discard the cap.
- **Contraindications:** compromised skin (sunburn, windburn, extremely dry or chapped skin, irritated or broken skin, open wounds, active weeping acne, cold sores, herpetic ulcers). Ask about pregnancy and lactation, medical conditions, allergies and topical medication on the area.
- **Aftercare:** SPF 30+. Expected effects are a scratchy or stinging feeling during treatment and temporary tightness, redness or slight swelling.
- **[NOT FOR THE BOOK]** Tip grit sizes and vacuum range on the display.

### A3. Pollogen Ltd (Israel), now part of Lumenis (Israel): geneo+U / Geneo (OxyGeneo), geneO+U microdermabrasion, Geneo Personal (home)

- **Public:** the geneo+U user manual, hosted on Lumenis's own data room (s3 appdataroom/lumenis); a geneO+U microdermabrasion manual hosted by the US distributor Universal Companies; and the Geneo Personal manual (Pollogen, Shopify-hosted). Note: "Israeli technology", Pollogen Ltd.
- **Scope:** the OxyGeneo session is an exfoliating capsule plus a gel that releases CO2 bubbles (the maker calls it "oxygenation from within"). It includes an ultrasound applicator "for localized increase in blood flow" and a massage head. The manual says "only qualified personnel". **Cosmetic scope.** The TriPollar RF chapter exists in the table of contents but was not in this public copy.
- **Structure (OxyGeneo session, our words):**
  1. Discuss the area and expectations. Take a "before" photo for the file.
  2. Remove jewelry and piercings. Cleanse fully, removing all makeup, and dry the skin.
  3. Apply the session gel over the area.
  4. Fit a new single-use capsule on the applicator.
  5. Move in circles or lines with mild pressure over the whole area. A brief pause on selected zones is allowed. Avoid the eyes and mouth.
  6. Check the client's sensation aloud at regular intervals. Adjust intensity to the area and the client's comfort.
  7. Remove the gel and clean the area. Take an "after" photo.
  8. Optional: an ultrasound pass over a thick layer of gel (keep moving, keep full contact, never fire into the air; use the gentler level over bone, around the eyes and on sensitive skin).
  9. Optional: a massage pass with the massage head, using the remaining serum, in slow circles or lines.
  10. Discard the capsule. Clean, then disinfect the applicator and massage head.
- **Session architecture:** the maker builds "protocols" as an ordered stack of sessions (exfoliation-oxygenation, then ultrasound, then massage) over face, neck, décolleté and hands. Each area gets its own time block. Good to copy as a concept: **sequence by modality, then by area.**
- **Contraindications:** under 18; current or past skin cancer or pre-malignant moles; pregnancy or nursing; active skin conditions in the area (sores, eczema, rash, fragile, swollen, burnt or injured skin, active acne, rosacea, dermatitis, psoriasis, active herpes); fresh tan; vascular disorders in the area (telangiectasia, varicose veins, thrombosis, phlebitis); severe disease (uncontrolled diabetes, epilepsy, lupus, cardiac disorder, cancer), which needs a physician; recent mesotherapy, peel or resurfacing, or isotretinoin or retinoic-acid use (physician first); known cosmetic allergies or severe allergic reactions; immunosuppression; keloids or abnormal healing; very dry, fragile skin; any surgical or ablative procedure before full healing.
- **Ultrasound add-on:** pacemaker, defibrillator or neurostimulator; metal implants in the area; bleeding disorders or anticoagulants.
- **Extra precautions:** drugs or supplements causing fragile skin (long-term steroids, isotretinoin, tetracyclines, St John's Wort); fillers, threads or fat grafts in the area; frequent resurfacing; glycerin allergy (RF gel); reduced sensation (ultrasound).
- **Do not treat:** thyroid area, breasts, groin, genitals, armpit, below the eyebrow, eyelids.
- **Side effects:** redness, swelling, sensitivity, bruising or scratching, itching, rarely blistering or crusting. Refer to a physician if the effect is marked or lasts more than 24 hours.
- **Aftercare:** sunscreen. After ultrasound, a hydrating mask or a high-SPF cream.
- **Interval:** the Geneo Personal home routine is a weekly oxygenation session, with a skin sensitivity test before first use. No pro interval is stated.
- **[NOT FOR THE BOOK]** The manual tables give default, minimum and maximum intensity on a 1–10 scale and minute times per area. We note only that the maker defines both per area.

### A4. EndyMed Medical (Israel): EndyMed PRO / 3DEEP RF; NEWA (home)

- **Public:** a PRO brochure (clinic-hosted PDF), the NEWA FAQ (UK distributor PDF), and FDA GUDID entries. No operator manual is public. EndyMed's business-support guide is on Issuu (exists, not used).
- **Scope:** the PRO is marketed for tightening, contouring, fractional resurfacing and RF microneedling. Its FDA-cleared indications sit in the medical range (wrinkles), and the fractional and microneedling handpieces are **medical scope**. NEWA is a home RF device.
- **Structure from public material (limited):** treat each area for a set time while the area warms. The handpiece keeps moving. Expect mild redness for up to about an hour afterwards. Results build over months as collagen remodels. Home device rhythm: an intensive first month, then twice-weekly maintenance.
- **Contraindications:** not published in the opened material. Use the RF master template in (b).
- **[NOT FOR THE BOOK]** The brochure states a dermal temperature target and the number of RF generators.

### A5. Venus Concept (founded in Israel, now Canada/US): Venus Legacy, Legacy Pro, Versa / Versa PRO, Glow

- **Public:** FDA 510(k) summaries (K143554 Legacy CX, K191528 Legacy Pro, K232192 Versa PRO). No IFU is public (a 2012 Freeze manual sits on manuals.online, third party, not used). An FDA Form 483 for the San Jose site was also opened; it covers quality systems and has no protocol content.
- **Indications (public):** Legacy CX: temporary reduction in the appearance of cellulite, temporary improvement of local circulation, relief of minor muscle aches. Legacy Pro with its multipolar applicators: non-invasive treatment of moderate to severe facial wrinkles in Fitzpatrick types I–IV. Versa PRO: a multi-applicator IPL, RF and ablative-resurfacing platform.
- **Scope:** Legacy body and face (multipolar RF, magnetic pulses and vacuum massage) is the closest to the "cosmetic RF" model. IPL and the resurfacing applicators are **medical scope**. In Israel, IPL is listed in the cosmetics curriculum with an energy ceiling; see A20.
- **Contraindications:** not in the summaries. Use the RF template.

### A6. Viora (Israel/US): V-Touch, V20, Reaction

- **Public:** FDA 510(k) K141904 (V-Touch).
- **Content:** an RF ("CORE") plus vacuum-massage device. "Intended for dermatological procedures." The ST applicator is cleared for minor muscle aches and pain and temporary improvement of local blood circulation.
- **Scope:** body RF with vacuum. Indications are framed as medical in the US. No protocol or contraindications are public.

### A7. Lumenis / Alma Lasers / InMode / BTL / Lutronic (cosmetic lines)

- **Lumenis:** the only public cosmetic-scope document found is the geneo+U manual (A3).
- **Alma, InMode, BTL:** their public material is medical-scope (lasers, IPL, RF microneedling, HIFEM). No cosmetic IFUs were found, and none were opened. **Treat these as outside the book**, except as a "refer to physician" line.
- **Lutronic Healite II (Korea):** FDA 510(k) K113668. LED at a near-infrared wavelength, cleared for temporary relief of minor muscle and joint pain and local blood flow (physical-medicine code). The predicate was Omnilux Plus. Medical-style indication; no aesthetic protocol is public.

### A8. Bio-Therapeutic (USA): bt-micro, bt-nano (microcurrent), bt-micro fusion (ultrasonic exfoliation), bt-accent (LED), Bio-Hydroderm Trinity (microdermabrasion); used inside Dermalogica services

- **Public:** bt-micro fusion PRO operation manual (UK distributor Ellisons); bt-analyze manual; bt-zoom manual; **Dermalogica's "bio-therapeutic and dermalogica usage guide" (UK education site)**, the richest step-by-step source for small devices.
- **Scope:** all of these are presented as **cosmetic**. The fusion manual says it does not reach the living layers of the skin and makes no medical claims.
- **Protocol structures (our words):**
  - **Before any electrical modality:** in-depth consultation, including the client's history with electrical treatments; check contraindications; skin mapping; choose modules to suit the skin goal; never leave the client alone while a device is running.
  - **Sonic brush cleanse:** cleanser on, brush dampened, gentle circles for a short time, rinse off.
  - **Ultrasonic spatula, exfoliating mode:** blade at an angle, skin held taut, start on the forehead, work in upward strokes toward the hairline, cover face and neck, wipe debris off the blade often.
  - **Ultrasonic spatula, infusion mode:** flat side at an angle, "butter" the product in. The free hand keeps contact with the client close to the blade. Not for oil-, silicone- or SPF-based products.
  - **Microdermabrasion:** choose the tip by skin texture; choose gentler suction for sensitive skin. Passes are 1 to 3. Pass speed matters: slower movement gives more exfoliation. Keep enough product on the skin for the handpiece to glide. Empty the waste containers before they can overflow. Pass 1 cleanses, pass 2 resurfaces, pass 3 delivers the serum.
  - **Microcurrent (bt-nano):** a programmed sequence. Desincrustation over congested areas, then extractions, then a calming "close" step with serum under a mask. Lifting movements are held stationary per point; skin work uses moving probes or conductive gloves. Gloves are kept close together on the same side of the face. Probes are dipped in toner to conduct. Nitrile gloves go under conductive gloves.
  - **Galvanic-style iontophoresis (bt-nano):** negative polarity for desincrustation before extractions; positive or alternating polarity to push serum in during the deep-treatment step.
  - **LED (bt-accent):** apply LED-friendly products; eye protection for client and therapist; start on constant output and adjust for comfort; red for "energy" and collagen, blue for blemish-prone skin. A retinol serum goes on **after** LED, not under it.
- **Contraindications by device:**
  - bt-micro and bt-nano (microcurrent): pacemaker or implanted electrical device; cancer; epilepsy; pregnancy; contagious disease; haemophilia or bleeding disorders; thrombosis or phlebitis (bt-nano); broken or irritated skin; under a physician's care.
  - bt-accent (LED): cancer; epilepsy; pregnancy; panic disorder or claustrophobia; broken skin; light hypersensitivity; photosensitizing medication; no heat-inducing products.
  - Bio-Hydroderm (microdermabrasion): pregnancy; contagious or blood-borne disease (HIV, hepatitis, herpes); haemophilia; broken skin; insulin-dependent diabetes; retinoic acid; isotretinoin; photosensitizing drugs; wait at least 48 hours after waxing.
  - bt-micro fusion: pacemaker; cancer; open wounds; pregnancy or nursing; contagious disease; haemophilia; blood-disorder medication; isotretinoin.
- **Hygiene:** tips are washed, soaked in sanitizer and dried; the machine is flushed after each client; tubes and cups are left to air overnight. Conductive gloves are rinsed and disinfected.
- **[NOT FOR THE BOOK]** Vacuum numbers per skin texture; Hz settings for LED pulsing; hydration-meter ranges.

### A9. Dermalogica (USA/UK): dermaplaning service manual (no device, a blade) and the device integration above

- **Public:** "Pro Dermaplaning" trade brochure (Canadian pro site) and a UK dermaplaning training manual (education site).
- **Scope:** cosmetic. The maker itself warns that local licensing may restrict who can perform advanced services.
- **Structure:**
  1. Consent and consultation forms first.
  2. Double cleanse with a skin analysis between the cleanses.
  3. Prep the skin (degrease), then a very thin layer of oil so the blade glides.
  4. Gloves on. Hold the blade at a fixed angle throughout. Stretch each section between thumb and finger. Start mid-forehead above the brows. Overlap sections slightly. Stroke toward the therapist with methodical, unhurried strokes. Use more strokes on large areas and fewer on delicate ones. Never go over moles, skin tags or terminal hair.
  5. Optional chemical resurfacing, only if the skin tolerates it.
  6. Optional serum, mask and red LED.
  7. Toner, recovery serum, moisturizer and mineral SPF.
- **Contraindications:** cancer; uncontrolled diabetes; isotretinoin within 6 months; blood thinners; inflamed or active acne; sunburn or windburn; open lesions; active cold sores.
- **Precautions:** PIH-prone skin (pre-treat with brighteners); recent toxin or fillers (wait 2 weeks); retinol (stop 5 days before and after); laser or IPL (wait 14 days or more).
- **Pre-care:** no exfoliants or acids 3–5 days before; no laser or IPL for 2 weeks; no waxing for 5 days; minimal makeup; no new products; avoid sun.
- **Aftercare:** gentle routine plus SPF 30+; no facial waxing for 7 days; no makeup right away; no heat, saunas, swimming or heavy workouts for 24–48 hours.
- **Interval:** about every 4 weeks, in a series of 3–6.
- **[NOT FOR THE BOOK]** Exact blade angle, stroke counts and blade gauge. The book will say "a shallow, constant angle, per your training".

### A10. NuFACE (Carol Cole Co., USA): Trinity/Mini (microcurrent), FIX, NuBODY

- **Public:** the 5-minute facial-lift client protocol card and the FIX user manual (both maker-hosted).
- **Scope:** home and pro microcurrent. Cosmetic.
- **Structure:**
  1. Cleanse with an oil-free cleanser.
  2. Apply a serum to clean, dry skin.
  3. Apply a thick, mask-like layer of conductive gel in sections as you go.
  4. Glide the device slowly along set paths: neck, from collarbone toward the back of the neck, avoiding the midline; lower face, from beside the mouth toward the ear; cheek, from beside the nose along the cheekbone toward the ear; forehead, from the brow up to the hairline. Each glide repeats a few times per area.
  5. Massage the leftover gel in.
  6. Moisturizer, eye cream and SPF.
- **Contraindications:** epilepsy or seizures; recent surgery; pacemaker or implanted electronic device (also defibrillator, neurostimulator, ECG monitor); body-worn devices such as insulin pumps (ask a doctor); active cancer; pregnancy; under 18; impaired cognition (FIX).
- **Avoid:** the thyroid and neck midline.

### A11. BioPhotas (USA): Celluma LED panels

- **Public:** user manual DOC-0001 (Shopify-hosted, EN and FR) and FDA 510(k) K171323 (full-face wrinkles) and K232977 (CONTOUR, body circumference).
- **Scope:** OTC and professional LED. Cleared indications cover wrinkles, mild-to-moderate acne and minor pain.
- **Structure:**
  1. Clean, dry skin with all makeup removed (mineral pigments deflect light).
  2. Panel as close to bare skin as possible.
  3. Goggles on client and operator.
  4. Choose the program; pulse mode on or off for comfort.
  5. Run the full program.
- **Interval:** 12 sessions over 4 weeks, 3 per week, for acne, periorbital wrinkles, or aches and pains.
- **Contraindications:** pregnancy or breastfeeding; infants and children; epilepsy or seizures (client **or operator**); steroid or cortisone injections; photosensitizing drugs.
- **[NOT FOR THE BOOK]** Program length in minutes and wavelengths.

### A12. LightStim (USA; now Hydrafacial): Elipsa professional LED; FDA K151336 (Professional 2-Panel)

- **Public:** Elipsa Non-MD IFU (Hydrafacial EIFU) and the 510(k) summary.
- **Scope:** the EEA/UK IFU says "no medical purpose or claims". Red light for the appearance of fine lines; blue for the appearance of blemishes.
- **Structure:** cleanse and remove makeup; goggles on; set the panel close above the skin; choose the red or blue program; run the recommended time.
- **Interval:** 3–5 times a week. For blemishes, expect change within about four weeks.
- **Safety check (very usable for the book):** a **light-sensitivity test**. Hold the light near the forearm for a few minutes. If redness lasts 2 hours or more, the client must not be treated.
- **Contraindications:** under 13; light-sensitive skin, including from drugs or cosmetics; pregnancy without a doctor's approval; not evaluated for infants, children, or pregnant or nursing clients. Redness lasting 2 hours or more needs a doctor.
- **[NOT FOR THE BOOK]** Minutes per mode, mW/cm² output, distances.

### A13. Photo Therapeutics: Omnilux Revive / Plus (UK/US)

- **Public:** FDA 510(k) K050216 (Revive plus Plus combination, cleared for periorbital wrinkles) and K043329.
- **Scope:** the 510(k) frames it as a wrinkle indication. No protocol or contraindications are public.

### A14. Dermalux (Aesthetic Technology Ltd, UK): Flex MD, Tri-Wave

- **Public status:** the user guide (PL-027) and the consultation guide with its photosensitizing-drug list (PL-011) appear only on third-party manual sites (not used). A German reseller link returned an HTML page, not the PDF.
- **Useful fact (from search snippets, unverified in a primary source):** Dermalux keeps a separate photosensitive-medication list. **The book should include its own brand-neutral photosensitizer screen** (tetracyclines, isotretinoin, St John's Wort and others), sourced from pharmacology references, not from Dermalux.

### A15. Universal Companies (USA, distributor-manufacturer): 8-in-1 DermiSystem C2000T (steamer, brush, galvanic, high frequency, vacuum/spray, Wood's lamp); high-frequency unit C9212T

- **Public:** full manuals on the maker's image server.
- **Scope:** "for professional use only". Classic cosmetic electrotherapy.
- **Steamer structure:** fill with distilled water only and preheat; cover the eyes; keep the nozzle at a safe distance; time the steam by skin type (shorter for sensitive skin and rosacea); move the nozzle away before switching off. Daily emptying and weekly descaling.
- **Rotary brush:** deep cleansing or light exfoliation with water or cleanser. Choose the brush by skin.
- **Galvanic structure (our words):**
  1. Remove all jewelry. Cleanse.
  2. Wrap the passive electrode in damp gauze. The client holds it, or it sits under the shoulder.
  3. Apply desincrustation solution as a thin film.
  4. Set **negative** polarity. Glide the active electrode (roller, ball or fork with damp cotton) over the T-zone and congested areas. The client should feel almost nothing, perhaps a slight tingle or a metallic taste.
  5. Extract.
  6. **Always** finish with a **positive**-polarity penetration step to calm the skin and restore its acid balance.
  7. Switch off before removing the electrode.
  - Pen or fork electrodes with cotton dipped in product are used for small areas around the eyes and nose.
- **Galvanic contraindications:** pregnancy; heart trouble or high blood pressure; pacemaker; herpes; oedema, infection, inflammation or telangiectasia; broken capillaries; severe dehydration (burn risk); alcohol-based products. Mineral supplements may increase sensitivity.
- **High-frequency structure:**
  1. Jewelry off for client and therapist. The client must not touch any metal, including the chair frame.
  2. Water-soluble products only, never alcohol. A thin gauze layer can replace product.
  3. Intensity to minimum before switching on or off. Hold the handle below the taper.
  4. Finger on the electrode, place it on the skin, remove the finger, then raise intensity to the client's comfort.
  5. Direct method for oily or congested skin: small circles from the neck upward to the jaw, cheeks, chin, nose and forehead.
  6. Spot "sparking" over single blemishes, keeping only a very small gap.
  7. Indirect method for relaxation: the client holds the electrode while the therapist massages.
  8. If contact breaks, repeat the placement sequence.
  - Electrode types: mushroom for large areas, spoon for curves, sparking tip for spots, indirect for the client to hold.
- **High-frequency contraindications:** pregnancy; pacemaker; heart disease; epilepsy. The C9212T manual adds a frequency limit of "not more than once every 2 months". That is unusual and probably product-specific; flag it, do not adopt it.

### A16. Spa & Equipment / SKINACT (USA distributor-brand): 2-in-1 ultrasonic + skin scrubber; galvanic unit; high-frequency table-top

- **Public:** maker-hosted PDFs.
- **Ultrasonic and scrubber contraindications:** pacemakers, metal implants, other electronic implants; pregnancy. Sessions are time-limited. Separate facial and eye modes, and continuous vs pulsed output (continuous to cleanse, pulsed for massage).
- **Galvanic unit contraindications:** pacemaker; pregnancy; thrombosis or phlebitis; skin disease; surgery in the last 6 months; silicone implants; hypersensitive or vascular skin.
- **Galvanic checks:** jewelry off, no metal implants; both handpieces in contact to close the circuit; skin well moistened with conductive product.

### A17. Equipro (Canada, Montréal; French-English): Diamonderm diamond microdermabrasion plus maker training notes

- **Public:** Diamonderm operating instructions and a "Microdermabrasion – Formation" training PDF (both maker-hosted).
- **Structure:**
  1. Unit off with suction at minimum; fit a clean tip.
  2. Raise suction gradually to the level you want.
  3. Keep the handpiece moving at all times.
  4. Bring suction back to minimum before switching off.
  5. Clean tips (mild soap or alcohol), then UV sterilization. Cotton filters are single use.
- **Concepts from the training notes (our words):** depth of abrasion depends on how long the tip stays on one spot, the tip grit and the suction. Fast sweeps give a light effect; slow or repeated sweeps give a deeper one. A stationary tip on thin skin can go too deep, so **never park the tip.**
- **Contraindications:** moderate-to-severe inflammatory acne; rosacea; active cold sores; rash, eczema, psoriasis or wounds; topical retinoids (salon setting); isotretinoin in the last 6 months. Do not treat over moles, mucous membranes or nipples. Take care with diabetics, clients on blood thinners including aspirin, and infectious lesions.
- **Pre-care:** stop exfoliants and waxing for about a week; avoid sun for 1–2 weeks; reschedule if the skin is red or burned.
- **Aftercare:** rosy for 24–48 hours; gentle products for 3–5 days; no AHAs or OTC actives for 1–2 days; pause retinoids for a few days to weeks; SPF 30+; no tanning for 2 weeks; don't pick flakes; no waxing or electrolysis for 1–2 weeks.
- **Interval:** by skin type, roughly weekly to every two weeks in a course; monthly for maintenance.
- **[NOT FOR THE BOOK]** inHg suction table and tip-to-area table.

### A18. Crown Aesthetics (USA): SkinPen Precision (microneedling)

- **Public:** the FDA De Novo decision summary DEN160029 and 510(k) K202243. The skinpen.com IFU PDF returned binary data and could not be parsed.
- **Scope:** **medical device, prescription use** in the US. Indication: appearance of facial acne scars in adults 22 and over. K202243 adds neck wrinkles (Fitzpatrick II–IV). Not for delivering cosmetics or drugs under the skin.
- **Study protocol shape:** 3 treatments about 30 days apart. Photos before each visit. Follow-up at 1 and 6 months. Safety diary for 30 days after each visit.
- **Exclusions (useful as a screening checklist):** active skin disease affecting healing; severe solar elastosis; lidocaine sensitivity; recent facial trauma; non-acne scarring in the area; significant active acne; inflammatory skin disease, infection, cancerous or pre-cancerous lesion, or unhealed wound; granulomatous or connective-tissue disease; keloid or hypertrophic scars.
- **Recent procedures that exclude:** microdermabrasion or glycolic in the last month; skin tightening in the last year; fillers (12–24 months by type; permanent ever); toxin in the last 3 months; laser or light treatment in the last 6 months; peels, dermabrasion or fractional laser in the last 4 weeks.
- **Drugs that exclude:** systemic retinoids in the last 6 months; topical retinoids in the last 2 weeks; prescription lighteners in the last 4 months; anti-ageing or lightening actives in the last 2 weeks; anticoagulants or antiplatelets.
- **Special controls and risks:** depth accuracy, cross-contamination protection, sterility of the needle cartridge, nerve and vessel damage, scarring, pigment change.
- **[NOT FOR THE BOOK]** Suggested depth ranges per facial zone and the maximum depth evaluated.

### A19. Hydrafacial / SkinStylus SteriLock (USA; EU "Non-MD" IFU)

- **Public:** EU Non-MD IFU in about 24 languages (Hydrafacial EIFU). English was opened; French, German, Italian, Spanish and Portuguese exist.
- **Scope:** in the EU this version is labeled **non-medical**: "dermal-needling to improve the appearance and quality of the skin". Used in clinics and aesthetic practices "in accordance with licensing scope".
- **Structure:**
  1. Explain and set expectations; sign consent.
  2. "Before" photo. PPE on.
  3. Cleanse off makeup, sunscreen and oil.
  4. Thin hydrogel layer to cut friction. Numbing cream may be advisable (a local-law question in Israel).
  5. Disinfect the handpiece and connector; open a new sterile cartridge.
  6. Hold the skin taut and glide in controlled lines over one quarter of the area at a time. If it snags, switch to gentle stamping.
  7. Lift the device before changing direction; never pivot on the skin. Change depth only off the skin.
  8. "After" photo. Record the cartridge lot number in the client file.
  9. Discard the cartridge in a sharps bin. Clean and disinfect the handpiece.
- **Contraindications:** bleeding disorders or anticoagulants, including aspirin; unregulated diabetes; pregnancy or nursing; active skin cancer; bacterial, fungal or viral infection in the area (herpes, warts); cardiac abnormalities; systemic infection (hepatitis, HIV) or immunocompromise; active acne or inflammatory lesions; isotretinoin now or in the last 6 months; high-dose chemotherapy, radiotherapy or steroids; stainless-steel allergy; eczema, rash or open wounds; mucous membranes; keloids or keloid tendency, solar keratosis, skin tumours; sunburn or excess sun in the last 72 hours; active HSV blisters.
- **Retinol and peels:** stop 8 days before and 8 days after.
- **Precautions:** antiviral prophylaxis for HSV history; PIH history; no products on the skin except those in the protocol.
- **Expected effects:** pinpoint bleeding that stops within minutes; redness and swelling for 1–6 days; itching or warmth; flaking for about a week; possible milia, HSV flare or PIH.
- **Aftercare:** gentle cleanser and SPF 30+; no direct sun; no heat, sauna, steam or hard exercise for 48 hours; no exfoliants for 7 days; clean anything that touches the area (pillowcase, phone). Channels may stay open for up to 24 hours.
- **Interval:** at least 2 weeks.
- **[NOT FOR THE BOOK]** Motor speeds, RPM, pin counts and depths.

### A20. Israel: regulator and curriculum (priority readers)

- **State Comptroller, Annual Report 69B (2019), "Regulation of aesthetic plastic surgery and treatments" (Hebrew, opened):**
  - Cosmetics is **not** a licensed profession in Israel. No license is required, and the scope of what a cosmetician may do versus what only a physician may do has not been set in legislation.
  - Cosmeticians sometimes drift into physician-only procedures.
  - The Ministry of Health had no tool to track radiation-emitting devices (lasers) used in salons, because no registration duty applied.
  - The report criticizes training bodies that call themselves "medical cosmetics" or "college".
  - **Book implication:** add a firm Israeli scope note to every energy-device and needling protocol. See (b) and (c).
- **Ministry of Labor, cosmetics curriculum track 601 (Jan 2020, Hebrew, opened):** a chapter "Cosmetic technologies and devices: operation and safety" covers steam and ozone, wax heater, galvanic and iontophoresis, high frequency, ultrasound, RF, light devices (LED vs IPL vs laser), low-level laser, dermabrasion, brushing machines, vacuum and lymphatic massage. Its notes, citing the Medical Equipment Law (2012), say:
  - IPL use is allowed up to a stated energy limit, with a higher limit when a cooling head is used.
  - Low-level laser is allowed up to a stated power.
  - "Destructive" high-power lasers are **forbidden** to cosmeticians.
  - **[NOT FOR THE BOOK]** The numeric ceilings are in the curriculum. Verify them against the law before any use, even internally.
- **Ministry of Labor practical-exam guidelines, cosmetics type 1 (Hebrew, opened):** the candidate must use at least one electrical device safely and answer an oral question on it. The listed devices include galvanic, high frequency, RF and vacuum. Each device must be cleaned, disinfected or sterilized between steps, and a signed consent form is part of the exam setup. This confirms that galvanic, high frequency, RF and vacuum are treated as core cosmetician devices in Israel.
- **Microneedling in Israel:** no Ministry of Health circular on cosmetician microneedling depth was found in this session (Hebrew searches returned consumer pages only). **Recommendation:** the book frames microneedling as **cosmetic-depth only, sterile single-use cartridges only, no anaesthetic injections, no transdermal delivery of drugs, refer scars and deeper work to a physician**. Ask a local regulatory adviser before publishing.

### A21. Other regulators opened (scope benchmarks)

- **California Board of Barbering and Cosmetology, skincare devices bulletin (Spanish and Korean editions opened):**
  - Esthetician scope covers galvanic, microcurrent, high frequency, low-power ultrasound for cleansing, exfoliation and product application, and LED within a stated visible-to-near-IR band.
  - **May be invasive or medical practice:** RF, EMS (faradic), IPL, ultrasonic face-lifting, phototherapy, injections, **dermaroller or microneedling**, mole or freckle removal, cryotherapy, cryolipolysis or any fat-reduction treatment, plasma or fibroblast.
  - Rule of thumb: electrical stimulation must not visibly contract the muscle. If a treatment causes bleeding, bruising, oedema or inflammation, the practitioner is outside scope.
- **California, dermaplaning bulletin (2022):** within esthetician scope. Gloves; no waxing at the same visit (do other hair removal 1–2 weeks before); no exfoliation 3–5 days before (prescription exfoliants 7–14 days); the client stays still and quiet; no treatment over open acne, abrasions or sunburn; blades go in a sharps container.
- **FDA microneedling guidance (2020):** a microneedling product is a device when it reaches the **living layers** of skin or claims structure or function effects. Aesthetic microneedling devices are class II. The stratum corneum is defined as non-living.
- **FDA dermabrasion guidance:** 510(k) expectations for dermabrasion devices.
- **NSW Health microdermabrasion fact sheet (2026):** decant products into single-use containers; single-use applicators; no treatment over broken skin, infection, or where blood was drawn; plastic heads are single use; anything exposed to blood must be sterilized to the national standard; gown or apron and gloves.
- **Toronto BodySafe microneedling guidance:** sterile single-use needles and roller heads; licensed topical anaesthetics only, never injected; strict hand hygiene.
- **Korea MFDS leaflet on medical ultrasound (Korean):** focused medical ultrasound is a medical device and must be performed in a medical institution by medical personnel. Supports keeping HIFU out of the book.

### A22. Body devices

- **LPG (France), endermologie (FAQ page on endermologie.com):**
  - **Strict contraindications:** cancer in progress; infection or rash; inflammatory flare-up; anticoagulant treatment; blood disorder; herpes; organ transplant; renal failure; cosmetic surgery (needs a medical certificate); injections (wait 2 weeks).
  - **Respond less well:** hypothyroidism, diabetes, long-term steroids.
  - **Pregnancy:** only leg drainage and face/hand anti-ageing, with physician approval.
  - **Session plan:** a "booster" phase of 2 sessions a week for about a month, then monthly maintenance. The face can be treated several times a week at first.
  - **Clothing:** a dedicated body suit, for hygiene and grip.
  - An Italian maintenance and disinfection PDF link redirected to the LPG Group shop (not opened).
- **IACER / I-Tech (Italy): I-Press pressotherapy (manual in Italian):**
  - **CE class IIa medical device, so medical scope.**
  - **Contraindications:** implanted devices; pulmonary oedema; cardiac problems; high blood pressure; fever; skin disease or damage (burns, dermatitis, sores, malignancy); recent skin surgery in the area; severe circulatory disease; suspected clots; prostheses in the area; right after varicose-vein procedures; recent surgery; pregnancy; children.
  - **Prep:** choose the leg or arm sleeve; fit the foot insert; protective non-woven layer between foot and insert; connect the chambers from the bottom up.
  - **[NOT FOR THE BOOK]** mmHg and minutes per condition.
- **Pressotherapy indications sheet (Polish government trade agency PDF, weak source):** contraindications include pain or numbness of unknown cause, severe atherosclerosis, pregnancy, hypertension, pacemaker, thrombophlebitis, lymphangitis, dermatitis or wounds, fever, large varicose veins, arrhythmia, heart or respiratory failure, kidney failure, tumours.
- **Ballancer:** no public maker IFU found. Marketing only.
- **IACER Mio-Care Pro (EMS/TENS with "BEAUTY" programs):**
  - **Contraindications:** cancerous lesions in the area; infected, swollen or inflamed areas; phlebitis; open wounds or dermatitis; pacemaker; heart disease; epilepsy; pregnancy; severe disease; acute infections; magnetizable prostheses; unknown cause of pain.
  - **Side effect:** temporary redness under the electrodes.
  - **Scope:** EMS is outside esthetician scope in California; treat it as borderline in the book.
- **Cryo:**
  - **Cryoskin:** the support site was unreachable. Search snippets indicate severe Raynaud's, severe cold allergy and cryoglobulinaemia as contraindications, and a 14-day gap between slimming sessions. **Unverified.**
  - **Zimmer Cryo 6:** a cold-air device for cooling the skin during laser procedures (catalog opened). **Medical scope.**
  - **CoolSculpting:** a medical cryolipolysis manual exists on rxabbvie.com (downloaded, not used). **Out of scope.**
  - **Book stance:** a cosmetic "cryo-facial" or cold-tool protocol is possible as a **cold-application** protocol (cold globes or cooled plates). Cryolipolysis or "fat freezing" stays out.

### A23. Lash and brow devices

- No device-maker treatment protocol for lash or brow devices was found publicly in this session (searched alongside the other families).
- **Recommendation:** treat lash lift and brow lamination as chemical services, outside this file. Any heated or LED-curing lash tool gets a generic electrical-safety block.

---

## (b) Brand-neutral MASTER TEMPLATES per device family

Every template below inherits the **Universal Device Block**.

### Universal Device Block (common to every maker)

1. **Scope gate (Israel):** this is a cosmetic, non-invasive treatment of the outer skin. If the goal is medical (scars, disease, fat reduction, deep tightening), refer to a physician. Operate only devices you are certified on, and only within the maker's cosmetic labeling.
2. **Consultation and consent:** medical history, current medications and supplements, recent aesthetic treatments with dates, expectations. Signed consent. "Before" photo with the client's consent.
3. **Universal contraindication screen:**
   - pregnancy or breastfeeding
   - under 18
   - active infection, herpes or open lesions in the area
   - suspected malignancy or active cancer
   - isotretinoin within 6 months
   - sunburn
   - implanted electronic devices (for any electrical or energy device)
   - bleeding disorders or anticoagulants (for abrasive and needling work)
   - uncontrolled diabetes
   - epilepsy (for light and electrical devices)
   - **When unsure:** physician clearance in writing.
4. **Device pre-check:** visible damage, cables, clean and disinfected parts, new single-use consumables (tip, capsule, cartridge, gauze), waste container empty, hands dry. Keep the device away from water and flammables. No alcohol on the skin under an electrical device.
5. **Client prep:** jewelry and piercings off; contact lenses out; hair protected; eyes protected (pads or goggles); full makeup removal; cleanse and dry.
6. **Patch or sensitivity test** at first visit, in an inconspicuous area.
7. **Start low and adjust:** begin at the gentlest setting. Check the client's comfort aloud throughout and adjust "per the manufacturer's instructions and your certification". Never leave the client alone while the device is running.
8. **Stop signs:** pain, burning, blanching, blistering, unusual swelling or bleeding (except pinpoint bleeding in needling), anxiety. Stop, cool, document, refer if needed.
9. **Close:** calm the skin, moisturize, SPF 30+.
10. **Documentation:** device, consumables and their lot numbers, areas, client response.
11. **Reprocessing:** single-use items into the right waste stream (sharps for blades and needles). Clean, then disinfect, then dry reusable parts. Run any device rinse or flush.
12. **Aftercare handout:** verbal and written. Include warning signs that need medical review (redness or swelling lasting more than 24–72 hours, blistering, infection signs).

### B1. Hydradermabrasion (vortex or "aqua" peel)

- **Specific screen:** active or inflammatory acne; rosacea and telangiectasia (gentler suction, gentler solutions); thin skin; recent toxin or filler (wait 14 days); medical peel or resurfacing (wait 30 days).
- **Steps:**
  1. Cleanse.
  2. Sensitivity test near the jaw or ear.
  3. New single-use tip. Solution always flowing. Never abrade dry.
  4. **Pass concept:** move in overlapping strokes, sectioned by area (forehead, cheeks, nose, chin, neck). Lift at the end of each stroke.
  5. Gentle resurfacing step with a mild acid solution, only if tolerated.
  6. Extraction pass on congested zones.
  7. Flush the system.
  8. Hydration or infusion pass.
  9. Optional add-ons: booster, lymphatic cups, LED.
  10. SPF.
- **Endpoint:** clean, even, mildly pink skin. No abrasion marks.
- **Aftercare:** gentle routine and SPF. Temporary tightness or redness can last up to about 3 days.
- **Interval:** about every 4 weeks (house standard; the makers do not publish one).

### B2. Microdermabrasion (diamond tip or crystal)

- **Specific screen:** inflammatory acne; rosacea; cold sores; eczema or psoriasis; topical retinoids (pause); isotretinoin within 6 months; blood thinners; diabetes (caution); recent waxing (48 hours to 1 week). Never over moles, mucosa, nipples, or where blood was drawn.
- **Steps:**
  1. Cleanse and degrease. Dry skin (diamond) or as the maker directs.
  2. Choose the tip or crystal flow by skin texture. Gentlest suction to start.
  3. Skin taut. Glide in straight lines with consistent speed, lifting at the end of each stroke.
  4. **Pass concept:** first pass across, second pass perpendicular if the skin tolerates it. Use fewer passes on thin or sensitive zones. **Never park the tip.** Slower movement means deeper exfoliation.
  5. Delicate zones: a smooth or fine tip only. Never the eyelids. Eye shields on.
  6. Remove debris. Calming mask. Moisturizer. SPF.
- **Endpoint:** even mild pinkness. Stop at blotchy redness or any pinpoint bleeding.
- **Aftercare:** rosy for 24–48 hours; gentle products for 3–5 days; no acids or retinoids for a few days; SPF; no tanning or waxing for 1–2 weeks; do not pick flakes.
- **Interval:** a course every 1–2 weeks by skin type, then monthly.

### B3. Capsule-and-gel exfoliation with CO2 ("oxygenation" type)

- **Steps:**
  1. Cleanse and dry.
  2. Gel on.
  3. New capsule.
  4. Circles or lines with mild pressure, area by area. Avoid the eyes and mouth.
  5. Check sensation.
  6. Remove the residue.
  7. Optional massage or ultrasound pass.
  8. SPF.
- **Screen:** as B2, plus fresh tan, vascular lesions in the area, keloids. Do not treat the thyroid area, breasts or eyelids.
- **Interval:** weekly to every two weeks in a course (house standard).

### B4. Ultrasonic skin scrubber (spatula)

- **Screen:** pacemaker or electronic implants; metal implants in the area; pregnancy; epilepsy and cancer (house caution); active acne inflammation; rosacea.
- **Steps:**
  1. Cleanse.
  2. Skin **wet**. Mist with toner or water and re-wet throughout.
  3. **Exfoliate/clean mode:** blade at a shallow angle, edge leading. Skin taut. Upward strokes from forehead to neck, toward the hairline. Wipe the blade often.
  4. Optional extraction support.
  5. **Infuse mode:** flat side, water-based serum only (no oils, silicones or SPF), "buttering" strokes.
  6. Avoid the eyelids and the eyeball area.
- **Endpoint:** clean pores, smooth surface. No redness streaks.
- **Interval:** every 2–4 weeks as part of a facial.

### B5. Galvanic: desincrustation and iontophoresis

- **Screen:** pregnancy; heart condition, hypertension, pacemaker; metal implants, braces (metallic taste); herpes; oedema, inflammation, telangiectasia or broken capillaries; severe dehydration; recent surgery (within 6 months); silicone implants; hypersensitive skin.
- **Steps:**
  1. Jewelry off. Cleanse.
  2. Passive electrode wrapped in damp gauze, held by the client or placed under the shoulder.
  3. Skin moistened with a water-based conductive product.
  4. **Phase 1, negative pole:** desincrustation over congested zones, gliding steadily.
  5. Extractions.
  6. **Phase 2, positive pole:** ionic penetration of a suitable water-soluble serum, to calm the skin and restore acid balance.
  7. Switch off before lifting the electrode.
- **Polarity rule:** always end on positive after negative.
- **Interval:** with facials, every 2–4 weeks.

### B6. High frequency (Tesla current, glass electrodes)

- **Screen:** pregnancy; pacemaker; heart disease; epilepsy; metal implants; alcohol-based products on the skin or in the hair. Client and therapist jewelry off. The client must not touch metal.
- **Steps:**
  1. Water-soluble cream or a thin gauze layer for slip.
  2. Intensity at minimum.
  3. Finger on the electrode, place it on the skin, lift the finger, then raise intensity to comfort.
  4. **Direct:** small circles, working from the neck upward.
  5. **Spot sparking:** over single blemishes only, briefly.
  6. **Indirect:** the client holds the electrode; the therapist massages.
  7. Lower the intensity before lifting off.
  8. Wipe the electrodes with alcohol and let them dry before the next use (never on the client).
- **Endpoint:** a calm, matte look on oily skin.
- **Interval:** with facials.

### B7. Microcurrent

- **Screen:** pacemaker or any implanted electronic device; epilepsy; active cancer; pregnancy; under 18; recent surgery or procedure in the area; thrombosis or phlebitis; bleeding disorders; broken skin; under a physician's care; impaired cognition. Avoid the thyroid and neck midline.
- **Steps:**
  1. Oil-free cleanse.
  2. Water-based serum.
  3. Generous conductive gel, re-applied by section.
  4. Probes or gloves in **slow glides along set lifting paths**: neck (avoid the midline), jaw to ear, nose and cheekbone to ear, brow to hairline. Use hold-points where the protocol calls for them.
  5. Massage the remaining gel in.
  6. Moisturizer and SPF.
- **Scope rule (California benchmark):** no visible muscle contraction.
- **Interval:** a course of several sessions close together, then maintenance (house standard; makers publish home rhythms only).

### B8. LED

- **Screen:**
  - photosensitizing drugs or products
  - light sensitivity (do the **forearm sensitivity test** first; redness lasting more than 2 hours means do not treat)
  - epilepsy or seizures (client or operator)
  - pregnancy (doctor's approval)
  - children
  - steroid injections
  - cancer (house caution)
  - panic or claustrophobia (for masks)
  - recent retinol application (apply after LED, not before)
- **Steps:**
  1. Remove all makeup (minerals block light).
  2. LED-friendly products only.
  3. Goggles on client and staff.
  4. Panel close to bare skin.
  5. Choose the program for the goal (calming and "energizing" vs blemish-prone).
  6. Start on constant output if adjustable.
  7. Run the full program.
- **Interval:** a course (for example several sessions a week for 4 weeks), then maintenance.

### B9. Cosmetic RF (multipolar or bipolar, non-ablative, non-needling)

- **Screen:**
  - pacemaker or electronic implants
  - metal implants or extensive dental metal in the area
  - pregnancy
  - cancer
  - active skin disease in the area
  - recent fillers or threads in the area (physician)
  - isotretinoin
  - reduced sensation
  - vascular disorders
  - uncontrolled diabetes
  - epilepsy
  - autoimmune disease
  - glycerin allergy (gel)
- **Steps:**
  1. Cleanse and dry. Jewelry off.
  2. Thin layer of the maker's coupling gel.
  3. Constant movement and full electrode contact. Never stationary, never lifted while active.
  4. Work area by area. The **endpoint is a comfortable, even warmth** as reported by the client. Stop at discomfort.
  5. Remove the gel. Calm the skin. SPF.
- **Expected effect:** mild redness for up to about an hour.
- **Israeli scope note:** non-invasive cosmetic RF only. RF microneedling and fractional RF are medical.
- **Interval:** a course, usually weekly, then maintenance.

### B10. Microneedling (cosmetic depth)

- **Screen (the strictest in the book):**
  - bleeding disorders or anticoagulants, including aspirin
  - unregulated diabetes
  - pregnancy or nursing
  - active cancer or chemotherapy, radiotherapy, or high-dose steroids
  - infection in the area (herpes, warts, fungal)
  - systemic infection or immunocompromise
  - cardiac abnormalities
  - active acne
  - isotretinoin within 6 months
  - keloid or hypertrophic scarring
  - solar keratosis
  - skin lesions
  - eczema or open wounds
  - stainless-steel allergy
  - sunburn within 72 hours
  - retinol or peels 8 days before or after
  - toxin, fillers or laser recently (use the stricter waits from SkinPen)
- **Steps:**
  1. Consent.
  2. "Before" photo.
  3. PPE on.
  4. Cleanse off makeup, sunscreen and oil.
  5. Antiseptic prep per house protocol.
  6. Thin glide gel.
  7. New sterile cartridge. Record the lot.
  8. Skin taut. Glide in controlled lines quadrant by quadrant. Stamp where it snags. Lift before changing direction. Adjust settings off the skin only.
  9. **Endpoint:** even erythema. Pinpoint bleeding only where the maker's labeling allows it for the setting.
  10. Soothing mask approved by the maker.
  11. Cartridge into sharps.
- **Never:** inject anaesthetic; deliver drugs or "cocktails" through the channels.
- **Aftercare:**
  - Gentle cleanser and SPF 30+; no sun.
  - No heat, sauna or exercise for 48 hours; no makeup for about 24 hours (house standard).
  - No exfoliants for 7 days.
  - Clean pillowcase and phone.
- **Interval:** at least 2 weeks. Most series are monthly.
- **Israeli scope:** cosmetic depth only. Scars go to a physician.

### B11. Dermaplaning (blade)

- **Screen:** cancer; uncontrolled diabetes; isotretinoin within 6 months; blood thinners; inflamed acne; sunburn or windburn; open lesions; cold sores; recent toxin or fillers (2 weeks); laser or IPL (14 days or more); retinol (5 days either side); waxing (5–7 days either side).
- **Steps:**
  1. Double cleanse.
  2. Degrease.
  3. Very thin slip oil.
  4. Gloves on.
  5. Section by section with the skin stretched. Constant shallow angle. Short strokes toward you. Slight overlap. Go around moles, tags and terminal hair.
  6. Optional mild chemical exfoliant if the skin tolerates it.
  7. Calming serum and SPF.
- **Interval:** every 4 weeks, in a series of 3–6.

### B12. Vacuum / mechanical lipomassage (endermologie type)

- **Screen:** cancer; infection or rash; inflammatory flare; anticoagulants; blood disorder; herpes; organ transplant; renal failure; recent cosmetic surgery (certificate); injections in the last 2 weeks; varicose veins or phlebitis in the area; pregnancy (legs-only drainage with physician approval).
- **Steps:**
  1. Body suit on.
  2. Assessment, including the skin-fold pinch test (fat vs laxity).
  3. Gentle settings on the first visit.
  4. Manoeuvres follow lymphatic direction, toward the nodes.
  5. Re-assess.
  6. Hydrate.
- **Interval:** intensive 2 per week for about 4 weeks, then monthly.

### B13. Pressotherapy (air compression)

- **Screen:** pacemaker; heart failure or arrhythmia; uncontrolled blood pressure; DVT or thrombophlebitis or suspected clot; severe arterial disease; fever or acute infection; lymphangitis; skin disease or wounds; cancer; kidney or respiratory failure; pregnancy; recent surgery or vein procedure.
- **Steps:**
  1. Hygiene liner on.
  2. Fit the boots or sleeves.
  3. Connect the chambers from the extremity upward.
  4. Gentle setting first. Comfort check.
  5. Remove, hydrate, water.
- **Scope:** most systems are medical devices (class IIa). Use only cosmetic-labeled systems, for "heavy legs" wellness.

### B14. Cold application (cryo-facial / cold tools)

- **Screen:** Raynaud's; cold allergy or urticaria; cryoglobulinaemia; broken skin; rosacea flares (caution).
- **Steps:**
  1. Cleanse.
  2. Glide medium.
  3. Keep the cold tool moving.
  4. Short exposure per zone.
  5. Re-warm naturally.
- **Out of scope:** fat freezing and "slimming" claims.

### B15. Facial steamer (support device)

- **Rules:** distilled water only. Eyes covered. Nozzle at a safe distance. Shorter steam for sensitive skin, rosacea and couperose. Never run the steamer dry. Move it away before switching off. Daily emptying and weekly descaling.

---

## (c) About 60 proposed device protocols (brand-neutral)

| # | Protocol name | Family | Target | What makes it distinct |
|---|---|---|---|---|
| 1 | Hydradermabrasion Essential Facial | Hydradermabrasion | Normal / dull skin | Baseline cleanse, resurface, extract, hydrate order with continuous solution |
| 2 | Hydradermabrasion for Congested Skin | Hydradermabrasion | Comedones, oily T-zone | Longer extraction pass plus a post-extraction calming step |
| 3 | Hydradermabrasion for Sensitive / Rosacea-Prone (non-flaring) | Hydradermabrasion | Reactive skin | Gentlest suction, no acid step, shorter contact time |
| 4 | Hydradermabrasion for Dehydration | Hydradermabrasion | Tight, dehydrated skin | Extra hydration pass plus occlusive finish |
| 5 | Hydradermabrasion with Lymphatic Cups | Hydradermabrasion + vacuum | Puffiness | Adds a directional drainage sequence before infusion |
| 6 | Hydradermabrasion Neck and Décolleté | Hydradermabrasion | Neck, chest texture | Separate area mapping and lighter pressure over thin skin |
| 7 | Hydradermabrasion Back Facial | Hydradermabrasion | Back congestion | Body sectioning, larger tip, extraction-led |
| 8 | Diamond Microdermabrasion Classic | Microdermabrasion | Texture, dullness | Two-direction pass concept with "never park the tip" rule |
| 9 | Microdermabrasion for Mild Pigment Unevenness | Microdermabrasion | Sun-uneven tone | Series rhythm plus strict SPF and pre-tanning ban |
| 10 | Microdermabrasion for Mature Skin | Microdermabrasion | Fine lines, thin skin | Fine tip, fewer passes, nourishing mask |
| 11 | Microdermabrasion with Serum Infusion | Microdermabrasion (infusion type) | Glow | Abrade-and-infuse in one pass, closed system |
| 12 | Body Microdermabrasion (elbows, knees, upper arms) | Microdermabrasion | Keratosis-type roughness | Body tips, keeps away from fragile and vascular zones |
| 13 | Microdermabrasion plus Galvanic Combo | Microdermabrasion + galvanic | Congestion | Abrade, then negative-pole desincrustation, then positive-pole close |
| 14 | Capsule-and-Gel Oxygenation Facial | CO2 exfoliation | Dullness | Capsule plus gel bubbles; area-by-area session stack |
| 15 | Oxygenation Facial with Ultrasound Add-On | CO2 + ultrasound | Plumpness, absorption | Second modality over a thick gel layer, constant movement |
| 16 | Oxygenation Facial for Neck and Hands | CO2 exfoliation | Neck, hands | Separate area blocks and lighter pressure |
| 17 | Ultrasonic Deep Cleanse | Ultrasonic scrubber | Congested skin | Wet-skin spatula exfoliation as the main cleanse |
| 18 | Ultrasonic Infusion Finish | Ultrasonic scrubber | Dehydration | Flat-side "buttering" infusion, water-based actives only |
| 19 | Ultrasonic Pre-Extraction Prep | Ultrasonic scrubber | Blackheads | Softening pass before manual extraction |
| 20 | Classic Galvanic Desincrustation | Galvanic | Oily, comedonal | Negative-pole softening, extraction, mandatory positive close |
| 21 | Galvanic Iontophoresis Hydration | Galvanic | Dehydrated | Positive-pole penetration of water-soluble serum only |
| 22 | Galvanic Eye-Contour Pen Treatment | Galvanic | Fine lines around the eyes | Small pen electrode, cotton tip, minimal product |
| 23 | Direct High-Frequency for Oily Skin | High frequency | Oiliness | Upward circles over gauze; anti-shine endpoint |
| 24 | High-Frequency Post-Extraction Calm | High frequency | Post-extraction | Short direct pass after extractions |
| 25 | High-Frequency Spot Treatment | High frequency | Single blemishes | Brief sparking at minimal distance only on lesions |
| 26 | Indirect High-Frequency Relaxing Massage | High frequency | Relaxation | Client holds the electrode; manual effleurage |
| 27 | Microcurrent Facial Lift Express | Microcurrent | Contour | Set glide paths per area; generous gel |
| 28 | Microcurrent Eye and Brow Lift | Microcurrent | Brow, lids (not on lids) | Small probes, hold-points, brow-to-hairline paths |
| 29 | Microcurrent Jawline and Neck (avoiding midline) | Microcurrent | Jaw definition | Thyroid and midline exclusion built in |
| 30 | Microcurrent with Conductive Gloves | Microcurrent | Whole-face "touch" lift | Glove technique: same side, close together, nitrile underneath |
| 31 | Microcurrent Course Plan (series) | Microcurrent | Maintenance planning | Intensive series, then maintenance; progress photos |
| 32 | LED Calming (red/near-IR) | LED | Redness after treatments | Post-procedure soothing; sensitivity test first |
| 33 | LED for Blemish-Prone Skin (blue) | LED | Mild blemishes | Course several times a week; photosensitizer screen |
| 34 | LED Anti-Ageing Course | LED | Fine lines | 4-week course structure; makeup fully removed |
| 35 | LED as Add-On to Any Facial | LED | Any | Placement rule: after peels and extractions, before retinol |
| 36 | LED for Body (décolleté, hands) | LED | Photo-aged body areas | Panel positioning on body; goggles still required |
| 37 | Cosmetic RF Facial Contour | RF (non-invasive) | Mild laxity | Constant motion, warmth endpoint by client report |
| 38 | Cosmetic RF Eye Area (small applicator) | RF | Crepey eye contour | Small electrode, extra caution over bone and thin skin |
| 39 | Cosmetic RF Neck | RF | Neck laxity | Thyroid-area rule; lower comfort threshold |
| 40 | Cosmetic RF Body Smoothing (thigh/abdomen) | RF + vacuum | Cellulite appearance | Grid-by-grid heating with vacuum massage |
| 41 | RF Course Plan with Photos | RF | Planning | Series plus maintenance; documents the warmth reports |
| 42 | Microneedling Cosmetic Texture Refine | Microneedling | Texture, pores | Cosmetic depth; quadrant method; sterile cartridge and lot record |
| 43 | Microneedling for Fine Lines (cosmetic depth) | Microneedling | Fine lines | Strictest screen; at least 2 weeks between sessions |
| 44 | Microneedling Neck and Décolleté (cosmetic) | Microneedling | Crepey skin | Thin-skin handling; lift before direction change |
| 45 | Microneedling Aftercare and 72-hour Plan | Microneedling | Client education | Stand-alone aftercare protocol: heat, actives, sun, hygiene |
| 46 | Classic Dermaplaning | Dermaplaning | Vellus hair, dullness | Sectioned strokes, constant shallow angle, sharps disposal |
| 47 | Dermaplaning plus Mild Exfoliant | Dermaplaning | Texture | Optional acid step only if tolerated |
| 48 | Dermaplaning for Melanin-Rich Skin | Dermaplaning | PIH-prone skin | 2-week brightening pre-treatment, gentler finish |
| 49 | Vacuum Lipomassage Face | Vacuum / endermologie | Tone, glow | Facial manoeuvres; intensive month, then monthly |
| 50 | Vacuum Lipomassage Body (cellulite appearance) | Vacuum / endermologie | Body | Body suit; pinch-test assessment; drainage direction |
| 51 | Vacuum Lymphatic Drainage Legs | Vacuum | Heavy legs | Distal-to-proximal sequence; vein contraindications |
| 52 | Pressotherapy Wellness ("heavy legs") | Pressotherapy | Fluid sensation | Cardiac and clot screen; chambers connected from the extremity up |
| 53 | Pressotherapy plus Body Wrap | Pressotherapy | Spa ritual | Combines a wrap with compression; temperature check |
| 54 | Cold Tool Facial (cryo-globes / cooled plate) | Cold application | Puffiness, redness | Cold-urticaria and Raynaud's screen; never stationary |
| 55 | Steam and Extraction Foundation | Steamer | Congested skin | Steam duration chosen by skin type; distilled water; safe distance |
| 56 | Rotary Brush Cleanse and Light Exfoliation | Brush machine | All skins | Brush choice by skin; light pressure |
| 57 | Multi-Device Signature Facial | Combination | Mixed | Fixed order: cleanse, exfoliate, extract, current, LED, protect |
| 58 | Pre-Event Glow (no-downtime) | Combination | Same-week events | Excludes needling and blades; hydradermabrasion plus LED only |
| 59 | Post-Summer Recovery Course | Combination | Dehydration, uneven tone | Microdermabrasion series, then infusion; tanning check |
| 60 | Device Patch and Sensitivity Testing Protocol | Universal | First-visit safety | Stand-alone test protocol: forearm light test, neck suction test |
| 61 | Electrical Device Safety Check (pre-shift) | Universal | Studio safety | Cable, electrode and gel checks; no metal contact; logbook |
| 62 | Device Reprocessing and Hygiene | Universal | Infection control | Single-use vs reusable; clean, disinfect, dry; sharps; flushes |

---

## (d) Terms-of-use clauses restricting reuse (found in opened sources)

- **Hydrafacial LLC (Syndeo, Allegro, SkinStylus IFUs):** "Copyright © … Hydrafacial LLC. All rights reserved." The Terms and Conditions of Use say trademarks are owned by Hydrafacial, and nothing grants a license to use any trademark without express prior written consent. → Don't reproduce their text or trademarks (Hydrafacial, Vortex-Fusion, HydroPeel, #Gunkie and others). Use generic terms such as "hydradermabrasion" and "vortex-style".
- **Pollogen Ltd (Geneo Personal manual):** all IP is owned by Pollogen. "No part of this publication may be reproduced in any form whatsoever or used to make any derivative work without prior written approval." → **The strongest clause found.** Use facts only. Trademarks OxyGeneo, Geneo, TriPollar, Capsugen and others are not to be used.
- **Dermalogica (Bio-Therapeutic usage guide):** "Text copyright © Dermalogica. No part of this text may be reproduced in any way without written permission." The pro dermaplaning brochure is under trademark notice.
- **AbbVie / Allergan (DiamondGlow manual):** "No part of this manual may be reproduced or copied in any form or by any means … without written permission from Allergan."
- **Universal Companies (C2000T, C9212T):** "No reproductions by print or photocopies are allowed without written permission."
- **Spa & Equipment / SKINACT manuals:** "No part of this document may be photocopied, reproduced, or translated into any other language without prior written consent." → Note the explicit **translation** ban. Hebrew paraphrase must be our own structure and words, not a translation.
- **New Age Italia (Cryos Card):** copying or reproduction by any means is prohibited without express written consent.
- **Israel Ministry of Labor (cosmetics curriculum and exam guidelines):** "All rights reserved to the Administration for Vocational Training and Manpower Development." → Cite it as a regulatory reference only; don't copy its tables.
- **US FDA documents (510(k), De Novo, guidances):** US government works, generally public domain. **California Board bulletins and NSW Health fact sheets:** government publications. NSW shows "© NSW Health". Cite them; don't copy.
- **General:** none of the opened sources grants a reuse license. **Policy:** facts and safety principles only, in our own words and structure, with no maker names in protocol text. Optionally keep a neutral "sources consulted" bibliography for internal QA.

---

## (e) Sources opened (URL, language, one line)

Local copies are in `/tmp/claude-0/-home-user-beautyos/d6a13183-b07a-5b3b-aa16-7d2f3dac22d2/scratchpad/research/src-devices/`.

### Maker / IFU sources

1. https://www.hydrafacial.com/pages/electronic-instructions-for-use-eifu (EN). Official Hydrafacial IFU index; about 230 PDFs across languages, including Hebrew.
2. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/PN_1900125-D_Syndeo_NonMD_IFU_English_en_4.pdf (EN). Syndeo non-medical IFU: intended use, contraindications, waits, treatment flow.
3. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/PN_1900125-D_Syndeo_NonMD_IFU_Hebrew_he_7cf9d4c4-2f4f-4c17-9f1d-2cb48177c85b.pdf (HE). Hebrew edition of the Syndeo non-medical IFU (shows how a maker words contraindications in Hebrew).
4. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/1900210-AW.00A-_IFU_Syndeo_NON-MD_KOREA_257bb18d-7efb-45c4-afad-8e1fd78da75a.pdf (KO). Korean Syndeo non-medical IFU.
5. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/ifu_pn-19710-c-allegro-spa-manual-ifu-englishen.pdf (EN). Allegro Spa IFU: operation safety rules and consultation-form contraindications.
6. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/1900304-B_SkinStylus_EU_NonMD_IFU_English_en__PREVIEW.pdf (EN). EU non-medical microneedling IFU: full contraindications, technique, aftercare, interval.
7. https://cdn.shopify.com/s/files/1/0764/1304/2923/files/LBL_1900145-A_LightstimElipsaIFU_NONMD_English.pdf (EN). LightStim Elipsa LED IFU: light-sensitivity test, contraindications, frequency.
8. https://www.rxabbvie.com/pdf/diamond_glow_manual.pdf (EN). DiamondGlow user manual: indication, contraindications, tip choice, preparation.
9. https://s3.amazonaws.com/files.appdataroom.com/lumenis/media/t0ieMAqjR3e6M4eDphkr.pdf (EN). Pollogen/Lumenis geneo+U manual: contraindications, OxyGeneo, ultrasound and massage procedures, session stacking.
10. https://images.universalcompanies.com/User_Manual/N1533-User_Manual.pdf (EN). Pollogen geneO+U microdermabrasion manual (distributor-hosted).
11. https://cdn.shopify.com/s/files/1/0266/4782/2418/files/GENEO_1a2d6593-9603-4fe5-9a9b-a5b3ae9939c4.pdf (EN). Geneo Personal home manual: weekly routine, sensitivity test, reuse clause.
12. https://juverne.squarespace.com/s/ENDYMED-PRO.pdf (EN). EndyMed PRO brochure: handpieces and 3DEEP claims (marketing).
13. https://www.dermacaredirect.co.uk/skin/frontend/default/dermacare/pdf/NEWA-FAQ.pdf (EN). EndyMed NEWA home RF FAQ: sensation, redness, home rhythm.
14. https://www.ellisons.co.uk/content/ellisons/products/datasheets/BT-MICROFUSION-MANUAL-INTL-MF69PRO-100X195-REV120920_edit.pdf (EN). Bio-Therapeutic bt-micro fusion PRO manual: intended use, contraindications.
15. https://ellisons.co.uk/content/ellisons/products/datasheets/BT-ANALYZE-MANUAL-REV061016_edit.pdf (EN). bt-analyze manual (hydration meter; little protocol content).
16. https://www.ellisons.co.uk/content/ellisons/products/datasheets/BT-ZOOM-MANUAL-REV22516_edit.pdf (EN). bt-zoom magnifier/Wood's lamp manual (minimal).
17. https://education.dermalogica.co.uk/Content/docs/uk_pBioTherapeuticUserGuidep-05-11-2019.pdf (EN). Dermalogica guide to Bio-Therapeutic devices: per-device contraindications and step-by-step.
18. https://pro.dermalogica.ca/wp-content/uploads/2023/03/Pro-Dermaplaning-Trade-Brochure.pdf (EN). Pro Dermaplaning: protocol, technique principles, pre-care, aftercare, contraindications, interval.
19. https://education.dermalogica.co.uk/Content/docs/uk_pDermaplaningTrainingManualp-06-02-2020.pdf (EN). Dermalogica dermaplaning training manual (mostly images; consultation emphasis).
20. https://cdn.shopify.com/s/files/1/0742/5785/files/NF_ClientProtocols_5-MinFacial-Lift_with_PLUS_QR.pdf (EN). NuFACE microcurrent client protocol: steps, glide paths, contraindications.
21. https://mynuface.com/cdn/shop/files/NF_FIXMicroWand_UserManual_Global_75418_082024_spreads.pdf (EN, multi). NuFACE FIX manual: implanted-device and cognition contraindications.
22. https://cdn.shopify.com/s/files/1/0576/1823/5510/files/Celluma_user_manual_pdf.pdf (EN/FR). Celluma LED manual: contraindications, prep, 12-session course.
23. https://images.universalcompanies.com/Manual/C2000T-Manual.pdf (EN). 8-in-1 DermiSystem manual: steamer, brush, galvanic (full steps and contraindications), HF, vacuum.
24. https://images.universalcompanies.com/User_Manual/C9212T-User_Manual.pdf (EN). High-frequency unit manual: direct, indirect and sparking techniques; contraindications.
25. https://skinact.com/cdn/shop/files/SKU26348_2-IN-1-ULTRASONIC_TTU_Product-Manual.pdf (EN). Ultrasonic plus skin-scrubber manual: contraindications, modes, session limit.
26. https://skinact.com/cdn/shop/files/Galvanic-Facial-Skin-Care-Unit.pdf (EN). Galvanic unit sheet: contraindications and cautions.
27. https://skinact.com/cdn/shop/files/SKU25347_HIGH_FREQUENCY_TABLE_TOP_UNIT_MANUAL.pdf (EN). HF table-top manual (gauze tip; reproduction/translation ban).
28. https://www.minervabeauty.com/content/documents/227%20High%20Frequency%20Machine%20Manual.pdf (EN). Minerva HF manual (downloaded and checked; generic).
29. https://cdn.shopify.com/s/files/1/0027/8393/6601/files/OperatingInstructions_Diamonderm_EN.pdf (EN/FR maker, Canada). Equipro Diamonderm operating instructions.
30. https://cdn.shopify.com/s/files/1/0027/8393/6601/files/Microdermabrasion-Formation.pdf (EN, Equipro, Québec). Microdermabrasion training: depth concept, contraindications, pre- and aftercare, intervals.
31. https://endermologie.com/en/faq (EN; served by the LPG Group site). LPG endermologie FAQ: strict contraindications, booster and maintenance rhythm, suit, pregnancy.
32. https://itechmedicaldivision.com/wp-content/uploads/MNPG450-02-Manuale-duso-I-PRESS-ITA-1.pdf (IT). IACER I-Press pressotherapy manual: class IIa, contraindications, prep.
33. https://itechmedicaldivision.com/wp-content/uploads/Mio-Care-Pro-users-manual.pdf (EN). IACER Mio-Care Pro EMS/TENS manual: contraindications, beauty programs.
34. https://itechmedicaldivision.com/wp-content/uploads/Mio-Care-Pro-manuale-duso.pdf (IT). Italian edition of the same.
35. https://cdn.shopify.com/s/files/1/0633/1275/6942/files/CATALOGO_Z_CRYO6_-_INGLES_2.pdf (EN, Zimmer, Germany). Cryo 6 catalog: cold-air skin cooling for laser (medical).
36. https://tienda.fisaude.com/files/Manual%20Cryos%20Card%20(Ingles).pdf (EN, New Age Italia). Cryo device manual (physio); reproduction ban.
37. https://www.rxabbvie.com/pdf/coolsculpting_manual.pdf (EN). CoolSculpting manual: medical cryolipolysis (checked for scope only).
38. https://www.ya-man.com/en/asset/docs/deep-skin-clear/MS43-EN.pdf (EN, Japan). YA-MAN home cleansing device manual (checked; home-use cautions).
39. https://cdn.shopify.com/s/files/1/0528/2185/2354/files/59DDA8A8-5179-4374-AC21-27C8D8155F62.pdf (EN). Generic "professional hydro dermabrasion machine" user guide (clone maker; low authority).
40. https://cdn.shopify.com/s/files/1/0528/2185/2354/files/82c654f2b9ade5eb07c613988c9ffe30_2.pdf (EN). Hydra-type clone guide (mostly images; low authority).
41. https://static-sl.insales.ru/files/1/7596/17661356/original/МСК-Микротоки_Содержание_NEW.pdf (RU). Russian microcurrent and plasma textbook table of contents: topic map only (galvanization, iontophoresis, desincrustation, EMS).

### Regulators / government

42. https://www.accessdata.fda.gov/cdrh_docs/reviews/DEN160029.pdf (EN). SkinPen De Novo: indication, Rx restriction, exclusion criteria, special controls.
43. https://www.accessdata.fda.gov/cdrh_docs/pdf20/K202243.pdf (EN). SkinPen 510(k): adds neck wrinkles.
44. https://www.fda.gov/media/107708/download (EN). FDA guidance: when microneedling is a device; living-layer definition.
45. https://www.fda.gov/media/71819/download (EN). FDA dermabrasion-device 510(k) guidance.
46. https://www.accessdata.fda.gov/cdrh_docs/pdf17/K171323.pdf (EN). Celluma 510(k): full-face wrinkles.
47. https://www.accessdata.fda.gov/cdrh_docs/pdf23/K232977.pdf (EN). Celluma CONTOUR 510(k): body circumference, OTC.
48. https://www.accessdata.fda.gov/cdrh_docs/pdf15/K151336.pdf (EN). LightStim Professional 2-Panel 510(k).
49. https://www.accessdata.fda.gov/cdrh_docs/pdf5/K050216.pdf (EN). Omnilux Revive/Plus 510(k): periorbital wrinkles.
50. https://www.accessdata.fda.gov/cdrh_docs/pdf4/K043329.pdf (EN). Related LED 510(k) (Photo Therapeutics family).
51. https://www.accessdata.fda.gov/cdrh_docs/pdf11/K113668.pdf (EN). Lutronic Healite II 510(k) (pain/circulation indication).
52. https://www.accessdata.fda.gov/cdrh_docs/pdf14/K143554.pdf (EN). Venus Legacy CX 510(k): cellulite appearance, circulation, aches.
53. https://www.accessdata.fda.gov/cdrh_docs/pdf19/K191528.pdf (EN). Venus Legacy Pro 510(k): facial wrinkles (multipolar applicators).
54. https://www.accessdata.fda.gov/cdrh_docs/pdf23/K232192.pdf (EN). Venus Versa PRO 510(k): IPL, RF and resurfacing applicators.
55. https://www.accessdata.fda.gov/cdrh_docs/pdf14/K141904.pdf (EN). Viora V-Touch 510(k): RF plus vacuum.
56. https://www.accessdata.fda.gov/cdrh_docs/pdf16/K161458.pdf (EN). INDIBA diathermy RF 510(k) (Spain; physio/diathermy scope).
57. https://www.fda.gov/media/150208/download (EN). FDA Form 483, Venus Concept inspection (quality systems; no protocol content).
58. https://www.barbercosmo.ca.gov/consumers/skincare_device_sp.pdf (ES). California Board bulletin (Spanish): devices within and outside esthetician scope.
59. https://www.barbercosmo.ca.gov/forms_pubs/skincare_device_kr.pdf (KO). Same bulletin, Korean edition.
60. https://www.barbercosmo.ca.gov/forms_pubs/publications/dermaplaning.pdf (EN). California dermaplaning bulletin: best practices and scope.
61. https://www.health.nsw.gov.au/environment/factsheets/Factsheets/microdermabrasion.pdf (EN). NSW Health microdermabrasion infection-control fact sheet.
62. https://www.toronto.ca/wp-content/uploads/2026/11/97b1-BodySafeMicroneedling.pdf (EN). Toronto BodySafe microneedling infection-prevention rules.
63. https://medigatenews.com/file/board/pds/2706 (KO). Korea MFDS leaflet: medical focused ultrasound only in medical settings.
64. https://library.mevaker.gov.il/sites/DigitalLibrary/Documents/69b/2019-69b-210-Tipulim.pdf (HE). Israeli State Comptroller 2019: cosmetics unlicensed, scope unregulated, device oversight gaps.
65. https://www.gov.il/BlobFolder/dynamiccollectorresultitem/601-6/he/manpower-training_adults_maagar_6_b601.pdf (HE). Israeli cosmetics curriculum (track 601, 2020): device chapter and IPL/laser limits.
66. https://www.gov.il/BlobFolder/generalpage/practical-exam/he/manpower-training_adults_cosmeticspracticalexamguidelines.pdf (HE). Israeli cosmetics practical-exam guidelines: electrical devices list, consent, hygiene.
67. https://www.trade.gov.pl/wp-content/uploads/2026/02/Indications-Benefits-Contraindications-for-lymphatic-drainage-pressotherapy.pdf (EN, Polish agency). Pressotherapy indications and contraindications sheet (low authority).
68. https://www.doccheck.com/download/document/7099 (DE). German guide on choosing a lymph-drainage device (guest physician; background only).

### Attempted but not usable

- https://assets.contentstack.io/…HydraFacial_MD_Elite_User_Guide (EN/FR): "organization disabled".
- https://cryoskin.freshdesk.com/… : host does not resolve (freshdesk "not found").
- https://core-cryo.squarespace.com/cryo-skin-faqs : blocked page.
- https://dermapenworld.com/en-nz/dermapen-professional/dermapen4-app/how-use-dermapen : client-side rendered, no text.
- https://skinpen.com/wp-content/uploads/2023/01/SkinPen_IFU_20220215.pdf : unparseable data.
- https://med-praxisbedarf.de/…Download….pdf (Dermalux): HTML, not the PDF.
- https://www.endermologie.com/it/…LPG_Protocolli…pdf : redirected to the shop.
- https://adoxy.com.br/…Manual-Asgard… (PT): HTML page.
- salonserve.com microcurrent and HF manuals: HTML block pages.
- https://cdn.shopify.com/s/files/1/0766/…/indiba AT7 brochure : 5-byte response.
- https://pollogen.com/technologies/geneo-oxypods/ : no response.
- pollogen.com/products/geneopersonal : saved, not used.

### Third-party copies that exist but were deliberately NOT used

Scribd (HydraFacial Elite guide, cryo manuals), Issuu (EndyMed business support guide; facial treatment manual), ManualsLib, ManualsHive, manuals.online and ManualMachine (Dermapen 4, Venus Freeze (MP)2 2012, Dermalux Flex MD and Tri-Wave, Zimmer Cryo 6, Hydrafacial Syndeo copies, Geneo+U and RF Pro, Ibramed devices), and slideshare (SilkPeel MD Platinum operator manual).

### Language coverage achieved

- **Opened sources:** English (many), Hebrew (4), Korean (3), Spanish (1), Italian (2), French (Celluma bilingual manual; Equipro, Québec), German (1 background), Russian (1, table of contents only).
- **Portuguese:** no maker document could be opened. The Ibramed and Adoxy links were blocked or third-party. Hydrafacial and SkinStylus publish Portuguese IFUs, listed on the EIFU index, but these were not opened.
