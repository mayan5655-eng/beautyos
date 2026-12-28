// Her public page's next free slot and treatment quiz (app/PublicWow.tsx, lib/treatmentQuiz.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quizAreas, quizAvailable, recommend, areaOf, onlyArea } from './lib/treatmentQuiz.ts';

const cosmetics = [
  { name: 'טיפול פנים קלאסי', duration: 60, price: 280 },
  { name: 'טיפול פנים עמוק', duration: 90, price: 380 },
  { name: 'עיצוב גבות', duration: 30, price: 90 },
  { name: 'הרמת ריסים', duration: 60, price: 220 },
  { name: 'שעווה רגליים', duration: 45, price: 150 },
];
const nails = [
  { name: "מניקור ג'ל", duration: 60, price: 140, field: 'nails' },
  { name: 'בניית ציפורניים', duration: 120, price: 250, field: 'nails' },
  { name: 'פדיקור רפואי', duration: 60, price: 180, field: 'nails' },
];

// the answers are only kinds she really has
assert.equal(quizAvailable(cosmetics), true);
// one kind of treatment only (a nails-only menu): the quiz skips the "what" question and still chooses
assert.equal(quizAvailable(nails), true);
assert.equal(onlyArea(nails), 'nails');
assert.equal(onlyArea(cosmetics), '');
assert.equal(recommend(nails, { area: 'nails', time: 'long', first: false })?.name, 'בניית ציפורניים');
assert.equal(quizAvailable(cosmetics.slice(0, 2)), false, 'two treatments: no quiz');
assert.equal(areaOf({ name: 'משהו', field: 'nails' }), 'nails');
assert.equal(areaOf({ name: 'מניקור (שיוף, הסרת עור, לק)' }), 'nails', 'a manicure that removes cuticle skin is not a facial');
assert.deepEqual(quizAreas(cosmetics).map((a) => a.key).sort(), ['brows', 'face', 'hair']);
// her clinic's kinds: facials, laser hair removal, body treatments
const clinic = [{ name: 'טיפול פנים מעמיק' }, { name: 'לייזר בית שחי' }, { name: 'לייזר פנים' }, { name: 'טיפול צלוליט ירכיים' }, { name: 'עיסוי לימפטי' }];
assert.deepEqual(quizAreas(clinic).map((a) => a.label), ['הסרת שיער ולייזר', 'טיפולי גוף', 'טיפולי פנים']);
assert.equal(areaOf({ name: 'לייזר פנים' }), 'hair', 'laser on the face is hair removal');
// a hidden treatment is never offered
assert.equal(quizAvailable([...cosmetics.slice(0, 2), { name: 'עיצוב גבות', active: false }]), false);

// the result is always one of her services, from the kind she chose
const r1 = recommend(cosmetics, { area: 'face', time: 'short', first: true });
assert.equal(r1?.name, 'טיפול פנים קלאסי');
const r2 = recommend(cosmetics, { area: 'face', time: 'long', first: false });
assert.equal(r2?.name, 'טיפול פנים עמוק');
const r3 = recommend(cosmetics, { area: 'brows', time: 'any', first: false });
assert.ok(['עיצוב גבות', 'הרמת ריסים'].includes(String(r3?.name)));
assert.equal(recommend([], { area: 'face', time: 'any', first: true }), null);

// the page: the chip uses the public availability and the /book rules, hides on the team calendar, and the quiz shows only when it can help
const wow = readFileSync('app/PublicWow.tsx', 'utf8');
assert.match(wow, /\/api\/availability\?t=/);
assert.match(wow, /!j\.team/);
assert.match(wow, /nextFreeSlots\(/);
const page = readFileSync('app/PublicLandingPage.tsx', 'utf8');
assert.match(page, /canBook && quizAvailable\(services\)/);
assert.match(page, /<NextSlot /);
assert.match(page, /פורסם בהסכמת הלקוחה/);
// the confirmation card shows her own prep words only when she wrote some
const booking = readFileSync('app/BookingPage.jsx', 'utf8');
assert.match(booking, /String\(selectedService\?\.prep_note \|\| ""\)\.trim\(\) !== "" &&/);
assert.match(readFileSync('supabase/migrations/add_service_prep_note_2026-12-28.sql', 'utf8'), /STATUS: APPLIED/);
console.log('25 checks passed');
