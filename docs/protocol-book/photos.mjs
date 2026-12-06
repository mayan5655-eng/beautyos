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
export const STEP_MATCH = (p, s) => STEP_PHOTO.find(([ch, re]) => ch.includes(p.chapter) && re.test(s.title))?.[2];
export const stepPhoto = (p, s) => STEP_MATCH(p, s) ?? photoFor(p);
