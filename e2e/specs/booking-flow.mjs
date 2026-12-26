// The public booking flow the way a client walks it, on a 430px phone, on the demo cosmetics business:
// treatment -> day -> a free time -> name and phone -> submit -> the confirmation screen.
//
// Reads are the real server (business, treatments, real availability). The submit is intercepted (e2e/mocks.mjs explains why):
// the test asserts the exact body the page sends and then drives the confirmation screen from the route's real response shape.
import { DEMO_TENANT, expect, expectEqual, waitText, minutesOf, bodyText, gotoOk } from '../harness.mjs';
import { mockBooking, bookedAnswer, slotTakenAnswer, manageUrlFor } from '../mocks.mjs';

export const CLIENT = { name: 'בדיקת מערכת', phone: '0521234567' };

/** Step 1 -> 2: the n-th treatment's "קביעת תור" button. Returns the treatment name. */
export async function pickTreatment(page, n = 1) {
  const btn = page.locator('#bk-services button', { hasText: 'קביעת תור' }).nth(n);
  await btn.waitFor({ timeout: 20000 });
  await btn.click();
  await waitText(page, 'בחרי יום');
  // The treatment's name is the first bold line of the step-2 card.
  const name = (await page.locator('.bk-card p').nth(0).innerText()).trim();
  return name;
}

/** Step 2: the first day that has a free time, and that time. Returns { dayLabel, time, dateChipIndex }. */
export async function pickFreeSlot(page, { skip = [] } = {}) {
  await page.getByText('בודקת אילו ימים ושעות פנויים', { exact: false }).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {});
  const days = page.locator('.bk-chip[role="button"]');
  const n = await days.count();
  expect(n > 0, 'the demo business offers at least one bookable day');
  for (let i = 0; i < n; i++) {
    await days.nth(i).click();
    await waitText(page, 'בחרי שעה');
    const free = page.locator('.bk-card button.bk-btn:not([disabled])').filter({ hasText: /^\s*\d{2}:\d{2}\s*$/ });
    const c = await free.count();
    for (let j = 0; j < c; j++) {
      const time = (await free.nth(j).innerText()).trim();
      const dayLabel = await days.nth(i).getAttribute('aria-label');
      if (skip.includes(`${dayLabel} ${time}`)) continue;
      await free.nth(j).click();
      expectEqual(await free.nth(j).getAttribute('aria-pressed'), 'true', `time ${time} is selected`);
      return { dayLabel, time, key: `${dayLabel} ${time}` };
    }
  }
  throw new Error('no free time in any offered day');
}

/** Step 3: name, phone, the required tick(s). */
export async function fillDetails(page, { name = CLIENT.name, phone = CLIENT.phone } = {}) {
  await page.getByRole('textbox', { name: 'שם מלא' }).fill(name);
  await page.getByRole('textbox', { name: 'טלפון נייד' }).fill(phone);
  await page.getByRole('checkbox', { name: 'אישור שמירת הפרטים' }).check();
  // Her own terms / cancellation policy, only when she set them (they are required then).
  for (const label of ['אישור תנאי ההזמנה', 'אישור מדיניות הביטולים', 'אישור שמירת פרטי כרטיס האשראי']) {
    const box = page.getByRole('checkbox', { name: label });
    if (await box.count()) await box.check();
  }
}

const submitButton = (page) => page.locator('.bk-card button.bk-btn').last();

/** The whole walk up to a mocked confirmation. Returns what was chosen and the request bodies seen. */
export async function bookToConfirmation(t, base) {
  const seen = await mockBooking(t.page, base, { answers: [bookedAnswer(base)] });
  await gotoOk(t.page, `${base}/book?t=${DEMO_TENANT}`);
  const service = await pickTreatment(t.page, 1);
  const slot = await pickFreeSlot(t.page);
  await t.page.getByRole('button', { name: /המשיכי/ }).click();
  await waitText(t.page, 'הפרטים שלך');
  await fillDetails(t.page);
  await submitButton(t.page).click();
  await waitText(t.page, 'התור נקבע!');
  return { service, slot, seen };
}

export const tests = [
  {
    name: 'book: treatment -> day -> free time -> details -> confirmation (submit mocked, body asserted)',
    async run({ open, base }) {
      const t = await open();
      const { service, slot, seen } = await bookToConfirmation(t, base);
      expectEqual(seen.length, 1, 'one booking request');
      const b = seen[0];
      expectEqual(b.tenantId, DEMO_TENANT, 'tenantId');
      expectEqual(b.service, service, 'service');
      expectEqual(b.name, CLIENT.name, 'name');
      expectEqual(b.phone, CLIENT.phone, 'phone');
      expectEqual(b.startMinute, minutesOf(slot.time), 'startMinute');
      expect(/^\d{4}-\d{2}-\d{2}$/.test(b.date), `date format ${b.date}`);
      const dayNum = Number(b.date.slice(8, 10));
      expect(String(slot.dayLabel).includes(String(dayNum)), `date ${b.date} matches the chosen day "${slot.dayLabel}"`);
      expectEqual(b.marketingConsent, false, 'marketing consent left unticked');
      expect(Number(b.duration) > 0 && Number(b.price) >= 0, 'duration and price sent');
      // The confirmation screen.
      const text = await bodyText(t.page);
      expect(text.includes(`בשעה ${slot.time}`), `confirmation names the time ${slot.time}`);
      expect(text.includes(service), 'confirmation names the treatment');
      expect(text.includes(CLIENT.name) && text.includes(CLIENT.phone), 'confirmation repeats name and phone');
      const manage = t.page.locator('[data-testid="manage-link"] a');
      expectEqual(await manage.getAttribute('href'), manageUrlFor(base), 'manage link from the response');
      expect(await t.page.locator('[data-testid="add-to-calendar"]').isVisible(), 'add-to-calendar offered');
      return t;
    },
  },
  {
    name: 'book: missing name and a bad phone are stopped in the page, nothing is sent',
    async run({ open, base }) {
      const t = await open();
      const seen = await mockBooking(t.page, base);
      await gotoOk(t.page, `${base}/book?t=${DEMO_TENANT}`);
      await pickTreatment(t.page, 0);
      await pickFreeSlot(t.page);
      await t.page.getByRole('button', { name: /המשיכי/ }).click();
      await waitText(t.page, 'הפרטים שלך');
      await submitButton(t.page).click();
      await waitText(t.page, 'חסר שם');
      await t.page.getByRole('textbox', { name: 'שם מלא' }).fill(CLIENT.name);
      await t.page.getByRole('textbox', { name: 'טלפון נייד' }).fill('12345');
      await submitButton(t.page).click();
      const alert = (await t.page.getByRole('alert').first().innerText()).trim();
      expect(alert.length > 0 && !alert.includes('חסר שם'), `a phone error is shown (got "${alert}")`);
      await t.page.getByRole('textbox', { name: 'טלפון נייד' }).fill(CLIENT.phone);
      await submitButton(t.page).click();
      await waitText(t.page, 'לאשר את שמירת הפרטים');
      expectEqual(seen.length, 0, 'no request left the page');
      return t;
    },
  },
  {
    name: 'book: "slot taken" answer returns to the times with the message, a second time books',
    async run({ open, base }) {
      const t = await open();
      const seen = await mockBooking(t.page, base, { answers: [slotTakenAnswer, bookedAnswer(base)] });
      await gotoOk(t.page, `${base}/book?t=${DEMO_TENANT}`);
      await pickTreatment(t.page, 0);
      const first = await pickFreeSlot(t.page);
      await t.page.getByRole('button', { name: /המשיכי/ }).click();
      await fillDetails(t.page);
      await submitButton(t.page).click();
      await t.page.locator('[data-testid="slot-taken"]').waitFor({ timeout: 15000 });
      expect((await t.page.locator('[data-testid="slot-taken"]').innerText()).includes('כבר נתפסה'), 'slot-taken message');
      await waitText(t.page, 'בחרי שעה');
      const second = await pickFreeSlot(t.page, { skip: [first.key] });
      await t.page.getByRole('button', { name: /המשיכי/ }).click();
      // The details she typed are kept.
      expectEqual(await t.page.getByRole('textbox', { name: 'שם מלא' }).inputValue(), CLIENT.name, 'name kept after slot-taken');
      const consent = t.page.getByRole('checkbox', { name: 'אישור שמירת הפרטים' });
      if (!(await consent.isChecked())) await consent.check();
      await submitButton(t.page).click();
      await waitText(t.page, 'התור נקבע!');
      expectEqual(seen.length, 2, 'two booking requests');
      expectEqual(seen[1].startMinute, minutesOf(second.time), 'second request is for the new time');
      return t;
    },
  },
];
