// e2e/mocks.mjs
//
// Answers for the three endpoints that WRITE, in the exact shapes the real routes return. Kept next to the route they copy so a
// change in a route's response is one search away:
//
//   POST /api/book-appointment       app/api/book-appointment/route.js  (final Response.json: success, appointmentId, policyStep,
//                                    manageUrl, intake, deposit; 409 { success:false, code:'slot_taken', error })
//   POST /api/confirm                app/api/confirm/route.ts  (peek: success, peek, brand, status, appointment{service,date,time};
//                                    cancel: okResponse -> success, action, alreadyDone, brand, language, bookUrl, whatsapp, message)
//   POST /api/confirm/reschedule     app/api/confirm/reschedule/route.ts  (peek: days[{date,label,slots[{start,label}]}], movesLeft;
//                                    move: success, moved, message, appointment, invite, movesLeft, manageUrl)
//
// WHY MOCKED AND NOT REAL (the safety decision, read before changing it):
//   A real POST /api/book-appointment on the demo tenant inserts an appointments row and possibly a clients row in the
//   production database, then after() runs sendBookingNotifications (lib/bookingNotify.js): notifyOwner (in-app + web push to
//   whoever subscribed on the demo tenant), sendWhatsApp, and the WhatsApp Cloud auto path (lib/waCloud/auto.ts). sendWhatsApp
//   does refuse demo tenants (lib/whatsapp.js isDemoTenantId), but the push path, the DB rows, the rate-limit budget of the
//   demo tenant (checkTenantBudget) and any future channel are not covered by that one guard, and this suite has no database
//   access to remove the rows it would create. So the submit is intercepted with page.route() and answered with the route's real
//   success shape: everything the CLIENT sees (validation, the request body, the confirmation screen, the manage link, the
//   slot-taken path) is exercised for real; nothing server-side happens. The read side (business, services, availability) is
//   the real server.

import { DEMO_TENANT } from './harness.mjs';

export const FAKE_APPT_ID = 'e2e00000-0000-4000-8000-000000000001';
export const FAKE_TOKEN = 'e2e-mock-token';

const DEMO_BRAND = { businessName: 'קליניקת דמו - קוסמטיקה', logoUrl: '', primaryColor: '#E9A9A1', language: 'he' };
const CONTACT = { bookUrl: `/book?t=${DEMO_TENANT}`, whatsapp: '972500000000' };

export const manageUrlFor = (base) => `${new URL(base).origin}/confirm?id=${FAKE_APPT_ID}&action=cancel&t=${FAKE_TOKEN}`;

export function bookingSuccess(base) {
  return {
    success: true,
    appointmentId: FAKE_APPT_ID,
    policyStep: null,
    manageUrl: manageUrlFor(base),
    intake: null,
    deposit: null,
  };
}

export const SLOT_TAKEN = { success: false, code: 'slot_taken', error: 'השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?' };

const json = (status, body) => ({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });

/**
 * Intercept POST /api/book-appointment. `answers` is a list of bodies (or functions of the request body) used in order;
 * the last one repeats. Every request body is pushed to `seen` for the test to assert on.
 */
export async function mockBooking(page, base, { answers = [() => json(200, bookingSuccess(base))], seen = [] } = {}) {
  let i = 0;
  await page.route('**/api/book-appointment', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = JSON.parse(route.request().postData() || '{}');
    seen.push(body);
    const a = answers[Math.min(i++, answers.length - 1)];
    return route.fulfill(typeof a === 'function' ? a(body) : a);
  });
  return seen;
}

export const slotTakenAnswer = () => json(409, SLOT_TAKEN);
export const bookedAnswer = (base) => () => json(200, bookingSuccess(base));

// ── the manage link (/confirm) ──────────────────────────────────────────────────────────────────────────────────

const APPT_SUMMARY = { service: 'טיפול פנים קלאסי', date: 'יום שלישי, 29 בדצמבר', time: '10:00' };

function rescheduleDays() {
  const out = [];
  const d = new Date();
  for (let k = 1; out.length < 3 && k < 10; k++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
    if (x.getDay() === 6) continue; // closed on Saturday, like the demo business
    const iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    out.push({ date: iso, label: `${x.getDate()}/${x.getMonth() + 1}`, slots: [600, 660, 720].map((m) => ({ start: m, label: `${String(m / 60).padStart(2, '0')}:00` })) });
  }
  return out;
}

/** Intercept both confirm endpoints. Every body is pushed to `seen` ({ path, body }). */
export async function mockManage(page, { seen = [] } = {}) {
  const days = rescheduleDays();
  await page.route('**/api/confirm', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    seen.push({ path: '/api/confirm', body });
    if (body.peek === true) {
      return route.fulfill(json(200, { success: true, peek: true, ...DEMO_BRAND, status: 'pending', appointment: APPT_SUMMARY }));
    }
    return route.fulfill(json(200, {
      success: true, action: body.action, alreadyDone: false, ...DEMO_BRAND, ...CONTACT,
      message: `התור ${APPT_SUMMARY.date} בשעה ${APPT_SUMMARY.time} בוטל, והשעה התפנתה.`,
    }));
  });
  await page.route('**/api/confirm/reschedule', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    seen.push({ path: '/api/confirm/reschedule', body });
    if (body.peek === true) {
      return route.fulfill(json(200, { success: true, peek: true, ...DEMO_BRAND, ...CONTACT, appointment: APPT_SUMMARY, movesLeft: 2, days }));
    }
    const label = (days.find((x) => x.date === body.date) || {}).label || body.date;
    const time = `${String(Math.floor(body.startMinute / 60)).padStart(2, '0')}:${String(body.startMinute % 60).padStart(2, '0')}`;
    return route.fulfill(json(200, {
      success: true, moved: true, ...DEMO_BRAND, ...CONTACT,
      message: `נתראה ${label} בשעה ${time}`,
      appointment: { service: APPT_SUMMARY.service, date: label, time },
      invite: { date: body.date, startMinute: body.startMinute, duration: 60, title: `${APPT_SUMMARY.service} · ${DEMO_BRAND.businessName}` },
      movesLeft: 1,
      manageUrl: `${new URL(page.url()).origin}/confirm?id=${FAKE_APPT_ID}&action=cancel&t=${FAKE_TOKEN}-2`,
    }));
  });
  return { seen, days, summary: APPT_SUMMARY };
}
