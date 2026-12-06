import { existsSync } from 'node:fs';
// Chapter pictures (owner-approved images in images/) shared by the cards and the step videos.
export const PHOTO = {
  1: 'ch-foundations.jpg', 2: 'ch-consult.jpg', 3: 'ch-classic.jpg', 4: 'ch-condition-mask.jpg', 5: 'ch-eyes.jpg', 6: 'ch-peel.jpg',
  7: 'ch-enzyme.jpg', 8: 'ch-hydro.jpg', 9: 'ch-microcurrent.jpg', 10: 'ch-led.jpg', 11: 'ch-microneedling.jpg', 12: 'ch-massage.jpg',
  13: 'ch-classic.jpg', 14: 'ch-compress.jpg',
  15: 'ch-waxing.jpg', 16: 'ch-brows.jpg', 17: 'ch-lashes.jpg', 18: 'hands-cuticle.jpg', 19: 'hands-gel.jpg', 20: 'feet-basin.jpg',
  21: 'ch-body-scrub.jpg', 22: 'ch-body-device.jpg', 23: 'spray-tan.jpg', 24: 'ch-homecare.jpg', 25: 'ch-hygiene.jpg',
};
// a closer match inside a chapter, by protocol title
export const PHOTO_BY_TITLE = [[[13, 14], /הריון|היריון|הנקה|מניקה/, 'ch-pregnancy.jpg'], [[18, 19], /שיוף|פצירה|צורת/, 'hands-file.jpg'], [[20], /גזיר/, 'feet-clip.jpg']];
export const photoFor = (p) => PHOTO_BY_TITLE.find(([ch, re]) => ch.includes(p.chapter) && re.test(p.title))?.[2] ?? PHOTO[p.chapter];
// per step, by step title (videos): a closer picture than the chapter one
const STEP_PHOTO = [
  [[18, 19], /קוטיקול/, 'hands-cuticle.jpg'], [[18, 19], /שיוף|קיצור|צורה|פצירה/, 'hands-file.jpg'],
  [[19], /ג'ל|לק|שכב/, 'hands-gel.jpg'], [[20], /השרי|אמבט|רחצ/, 'feet-basin.jpg'], [[20], /גזיר|קיצור/, 'feet-clip.jpg'],
];
// part D (IMAGE-PROMPTS.md 45-54): waxing, nails, devices, body. Put first so they win over the broader nail rules.
STEP_PHOTO.unshift(
  [[15], /בדיקת חום/, 'wax-heat-test.jpg'], [[15], /^ניקוי/, 'wax-cleanse.jpg'], [[15], /^הרגעה/, 'wax-soothe.jpg'],
  [[15], /^שאריות/, 'wax-residue.jpg'], [[18, 19], /^הסרת לק/, 'nails-remove-polish.jpg'],
  [[18, 19, 20], /^אחרי הלקוחה/, 'nails-clean-station.jpg'], [[18], /^לק/, 'nails-polish.jpg'],
  [[8, 9, 22], /^ג.ל מוליך/, 'step-gel.jpg'], [[8, 9, 10, 11, 22], /^בלי מתכת/, 'step-no-metal.jpg'],
  [[21], /^מבט על העור/, 'body-skin-look.jpg'],
);
// face chapters (2-14): close-ups of common steps, IMAGE-PROMPTS.md part C (29-44). Order matters: first match wins.
const FACE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
STEP_PHOTO.push(...[
  [/ניקוי המכשיר/, 'step-device-clean.jpg'], [/הגנה על העיניים|משקפי מגן/, 'step-goggles.jpg'], [/שטח עבודה סטרילי/, 'step-sterile.jpg'],
  [/^שיחה|^שאלות/, 'step-consult.jpg'], [/בדיקה על אזור קטן|^מבחן רגישות$/, 'step-patch.jpg'], [/^הוצאות/, 'step-extract.jpg'],
  [/^הסרה/, 'step-remove.jpg'], [/^ניקוי/, 'step-cleanse.jpg'], [/^מריחה|שלב חומצה/, 'step-apply.jpg'], [/מסכה/, 'step-mask.jpg'],
  [/^עיסוי/, 'step-massage.jpg'], [/קירור|^הרגעה/, 'step-cool.jpg'], [/^לחות/, 'step-moisture.jpg'], [/הגנה/, 'step-spf.jpg'],
  [/מבט על העור|^אבחון|^מיפוי/, 'step-skin-look.jpg'], [/^ריכוך/, 'step-warm-towel.jpg'],
  [/^סיום$/, 'step-moisture.jpg'], [/^בדיקת המכשיר|^הכנת המכשיר/, 'step-device-clean.jpg'],
].map(([re, f]) => [FACE, re, f]));
// the same pictures where they fit outside the face chapters (no nail chapters for the consultation: it shows a facial bed)
STEP_PHOTO.push(
  [[15, 16, 17, 21, 22, 24], /^שיחה/, 'step-consult.jpg'],
  [[22], /^ניקוי המכשיר|^בדיקת המכשיר/, 'step-device-clean.jpg'],
  [[18, 19], /^הכנת העמדה/, 'step-sterile.jpg'],
);
const has = (f) => existsSync(new URL(`./images/${f}`, import.meta.url));
// only pictures that exist: a missing one never shows (falls back to a drawing or the step number)
export const STEP_MATCH = (p, s) => STEP_PHOTO.find(([ch, re, f]) => ch.includes(p.chapter) && re.test(s.title.split(/[:(,]/)[0].trim()) && has(f))?.[2];
export const stepPhoto = (p, s) => STEP_MATCH(p, s) ?? photoFor(p);
