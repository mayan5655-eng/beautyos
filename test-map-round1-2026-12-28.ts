// "מפת המערכת של קלמיה" (2026-12-28), round 1: the four contradictions the map found, each pinned so it cannot come back.
//   1. תובנות and the home screen count today's / this week's appointments by one rule: a cancelled booking is not counted.
//   2. The "שדרוגים" row names only what the store really offers (no "תשלום שנתי" unless the yearly card is there).
//   3. WhatsApp reminders: auto from the central number when it is on, a manual queue for what did not go out, and the payment
//      confirmation is described as its own setting.
//   4. The protocol book's trial countdown no longer says the book "opens" by itself: 5 samples in the trial, all 512 with a plan.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, f: () => void | Promise<void>) => Promise.resolve(f()).then(() => { n++; }, (e) => { console.error(`FAIL ${name}`); throw e; });

const { isActiveAppt } = await import('./lib/apptStatus.js');
const { buildTimeline } = await import('./lib/myDay.js');
const { entrySubtitleKinds } = await import('./lib/upgradesStore.ts');
const { helpSectionsFor } = await import('./lib/helpSections.ts');
const { SAMPLE_IDS, BOOK_COUNT } = await import('./lib/protocolBook.ts');

await ok('1. one rule: cancelled is not counted, no-show is', () => {
  assert.equal(isActiveAppt({ confirmation_status: 'cancelled' }), false);
  assert.equal(isActiveAppt({ confirmation_status: 'no_show' }), true);
  assert.equal(isActiveAppt({ confirmation_status: 'confirmed' }), true);
  assert.equal(isActiveAppt({ confirmation_status: null }), true);
  assert.equal(isActiveAppt(null), false);
});

await ok('1. "היום שלי" and isActiveAppt agree on the same day', () => {
  const day = [
    { id: 1, confirmation_status: 'confirmed', time: '09:00' },
    { id: 2, confirmation_status: 'cancelled', time: '10:00' },
    { id: 3, confirmation_status: 'no_show', time: '11:00' },
    { id: 4, confirmation_status: null, time: '12:00' },
  ];
  const startMinute = (a: { time: string }) => { const [h, m] = a.time.split(':').map(Number); return h * 60 + m; };
  const tl = buildTimeline({ entries: day, now: new Date('2026-12-28T08:00:00'), startMinute, endMinute: (a: { time: string }) => startMinute(a) + 60, isPersonal: () => false });
  assert.equal(tl.count, day.filter(isActiveAppt).length);
  assert.match(rd('lib/myDay.js'), /\.filter\(\(a\) => isActiveAppt\(a\) && startMinute\(a\) !== null\)/);
});

await ok('1. home header, greeting and תובנות count through isActiveAppt, and the week is THIS week', () => {
  const app = readFileSync('app/beautyos.jsx', { encoding: 'utf8', raw: true } as never) as unknown as string;
  assert.match(app, /const todayActive\s+= useMemo\(\(\) => todayAppts\.filter\(isActiveAppt\)/);
  assert.match(app, /\{tr\("היום \("\)\}\{todayActive\.length\}\)/);
  assert.match(app, /value:weekActive\.length,icon:"◴"[^\n]*\[todayActive\.length\]/);
  assert.match(app, /const weekActive\s+= useMemo\(\(\) => \{ const sun=weekSundayOf\(new Date\(`\$\{today\}T12:00:00`\)\)/);
  assert.doesNotMatch(app, /value:weekAppts\.length/);
  assert.doesNotMatch(app, /const warmMsg = todayAppts\.length/);
  // "פניות חדשות" is the header badge's word (status new); the monthly line counts every lead that arrived.
  assert.doesNotMatch(app, /tr\("\{0\} פניות חדשות החודש"/);
});

await ok('2. the "שדרוגים" row names only the kinds on the store', () => {
  assert.deepEqual(entrySubtitleKinds([]), []);
  assert.deepEqual(entrySubtitleKinds([{ kind: 'pack', key: 'posts', usage: {} } as never]), ['pack']);
  assert.deepEqual(entrySubtitleKinds([{ kind: 'referral' } as never, { kind: 'annual', monthly: 1, yearly: 10, pending: false } as never]), ['annual', 'referral']);
  const store = rd('app/UpgradesStore.jsx');
  assert.doesNotMatch(store, /עוד יצירות AI, תשלום שנתי ועוד/);
  assert.match(store, /entrySubtitleKinds\(cards\)\.map\(\(k\) => ENTRY_PART\[k\]\(\)\)/);
});

await ok('3. reminders help: automatic with the central number on, manual when off, payment confirmation separate', () => {
  const text = (on: Record<string, boolean>) => helpSectionsFor(['cosmetics'], on as never).find((s) => s.key === 'reminders')!.body.join('\n');
  const auto = text({ autoSend: true });
  assert.match(auto, /יוצאות אוטומטית מהמספר המרכזי של קלמיה/);
  assert.match(auto, /אישור תשלום ללקוחה הוא הגדרה נפרדת/);
  const manual = text({ autoSend: false });
  assert.doesNotMatch(manual, /אוטומטית/);
  assert.doesNotMatch(manual, /אישור תשלום ללקוחה הוא הגדרה נפרדת/);
  assert.match(manual, /את שולחת כל אחת בלחיצה, מהוואטסאפ שלך/);
  const app = readFileSync('app/beautyos.jsx', { encoding: 'utf8', raw: true } as never) as unknown as string;
  assert.doesNotMatch(app, /תזכורות, אישורי תורים ואישורי תשלום יוצאים אוטומטית/);
  assert.match(app, /אישור תשלום ללקוחה יוצא לבד רק אם הפעלת למטה/);
  const tut = rd('app/tutorials/page.tsx');
  assert.doesNotMatch(tut, /sub: "את שולחת כל תזכורת בלחיצה מהוואטסאפ שלך/);
  assert.match(tut, /אישור תשלום מיידי ללקוחה הוא הגדרה נפרדת, בהגדרות ← הודעות והתראות", steps:/);
});

await ok('4. the book countdown matches the real access: samples in the trial, all of it with a plan', () => {
  assert.equal(SAMPLE_IDS.length, 5);
  assert.equal(BOOK_COUNT, 512);
  const card = rd('app/BookCountdownCard.jsx');
  assert.doesNotMatch(card, /tr\("עוד 3 ימים נפתחים לך 512 פרוטוקולים"\)/);
  assert.match(card, /\[SAMPLE_IDS\.length, BOOK_COUNT\]/);
});

console.log(`${n} checks passed`);
