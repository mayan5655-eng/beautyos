// Chapter pictures (owner-approved images in images/) shared by the cards and the step videos.
export const PHOTO = {
  3: 'facial-cleanse.jpg', 4: 'facial-mask.jpg', 5: 'facial-moisturize.jpg', 13: 'facial-moisturize.jpg', 14: 'facial-remove.jpg',
  15: 'ch-waxing.jpg', 16: 'ch-brows.jpg', 17: 'ch-lashes.jpg', 18: 'hands-cuticle.jpg', 19: 'hands-gel.jpg', 20: 'feet-basin.jpg',
  21: 'ch-body-scrub.jpg', 22: 'ch-body-device.jpg', 23: 'spray-tan.jpg', 24: 'ch-homecare.jpg', 25: 'ch-hygiene.jpg',
};
// a closer match inside a chapter, by protocol title
export const PHOTO_BY_TITLE = [[[18, 19], /שיוף|פצירה|צורת/, 'hands-file.jpg'], [[20], /גזיר/, 'feet-clip.jpg']];
export const photoFor = (p) => PHOTO_BY_TITLE.find(([ch, re]) => ch.includes(p.chapter) && re.test(p.title))?.[2] ?? PHOTO[p.chapter];
// per step, by step title (videos): a closer picture than the chapter one
const STEP_PHOTO = [
  [[18, 19], /קוטיקול/, 'hands-cuticle.jpg'], [[18, 19], /שיוף|קיצור|צורה|פצירה/, 'hands-file.jpg'],
  [[19], /ג'ל|לק|שכב/, 'hands-gel.jpg'], [[20], /השרי|אמבט|רחצ/, 'feet-basin.jpg'], [[20], /גזיר|קיצור/, 'feet-clip.jpg'],
];
export const stepPhoto = (p, s) => STEP_PHOTO.find(([ch, re]) => ch.includes(p.chapter) && re.test(s.title))?.[2] ?? photoFor(p);
