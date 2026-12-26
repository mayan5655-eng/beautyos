// "לשינוי או ביטול התור": the link on the confirmation screen, followed the way the client follows it.
//   - mocked: from a (mocked) booking, tap the link -> the cancel page names the appointment -> cancel -> "התור בוטל"
//   - mocked: the same link -> "move instead" -> pick a day and a time -> "התור הוזז!"
//   - REAL server, read-only: a forged link (random id, wrong token) is refused. The page's peeks are read-only by the route's
//     code, and the one real "yes, cancel" tap is refused by the signature check, which runs before the database is touched
//     (app/api/confirm/route.ts: verifyConfirm before createClient). The id is random, so no appointment could match it anyway.
import { DEMO_TENANT, expect, expectEqual, waitText, bodyText, gotoOk } from '../harness.mjs';
import { mockManage, FAKE_APPT_ID, FAKE_TOKEN } from '../mocks.mjs';
import { bookToConfirmation } from './booking-flow.mjs';

const FORGED_ID = '0e2e0e2e-1111-4222-8333-444455556666';

export const tests = [
  {
    name: 'manage link: confirmation -> cancel page names the visit -> cancel -> cancelled (mocked)',
    async run({ open, base }) {
      const t = await open();
      await bookToConfirmation(t, base);
      const { seen, summary } = await mockManage(t.page);
      await t.page.locator('[data-testid="manage-link"] a').click();
      await t.page.waitForURL(/\/confirm\?id=.*action=cancel/, { timeout: 20000 });
      await waitText(t.page, 'לבטל את התור?');
      const which = (await t.page.locator('[data-testid="cancel-which"]').innerText()).trim();
      expect(which.includes(summary.service) && which.includes(summary.time), `the page says which visit (${which})`);
      // Nothing was cancelled by opening the link: only peeks so far.
      expect(seen.every((s) => s.body.peek === true), 'opening the link only peeks');
      await t.page.getByRole('button', { name: 'כן, בטלי את התור' }).click();
      await waitText(t.page, 'התור בוטל');
      const cancel = seen.find((s) => s.path === '/api/confirm' && !s.body.peek);
      expect(cancel, 'the cancel request was sent');
      expectEqual(cancel.body.id, FAKE_APPT_ID, 'cancel id');
      expectEqual(cancel.body.action, 'cancel', 'cancel action');
      expectEqual(cancel.body.token, FAKE_TOKEN, 'cancel token from the link');
      const next = t.page.locator('[data-testid="confirm-next"] a', { hasText: 'קביעת מועד אחר' });
      expectEqual(await next.getAttribute('href'), `/book?t=${DEMO_TENANT}`, 'book-again link');
      return t;
    },
  },
  {
    name: 'manage link: "move instead" -> day -> time -> moved (mocked)',
    async run({ open, base }) {
      const t = await open();
      const { seen, days } = await mockManage(t.page);
      await gotoOk(t.page, `${base}/confirm?id=${FAKE_APPT_ID}&action=cancel&t=${FAKE_TOKEN}`);
      await t.page.locator('[data-testid="offer-move"] button').click();
      await t.page.locator('[data-testid="reschedule-flow"]').waitFor({ timeout: 10000 });
      const day = days[1];
      await t.page.getByRole('radio', { name: day.label }).click();
      await t.page.getByRole('radio', { name: day.slots[1].label }).click();
      await t.page.getByRole('button', { name: 'להזיז לשעה הזו' }).click();
      await t.page.locator('[data-testid="reschedule-done"]').waitFor({ timeout: 10000 });
      await waitText(t.page, 'התור הוזז!');
      const move = seen.find((s) => s.path === '/api/confirm/reschedule' && !s.body.peek);
      expect(move, 'the move request was sent');
      expectEqual(move.body.date, day.date, 'move date');
      expectEqual(move.body.startMinute, day.slots[1].start, 'move time');
      expectEqual(move.body.via, 'cancel', 'move came from the cancel link');
      expect(await t.page.locator('[data-testid="reschedule-manage"] a').count(), 'a fresh manage link is shown');
      return t;
    },
  },
  {
    name: 'manage link (real server): a forged reschedule link is refused on load',
    async run({ open, base }) {
      const t = await open();
      await gotoOk(t.page, `${base}/confirm?id=${FORGED_ID}&action=reschedule&t=e2e-forged`);
      await waitText(t.page, 'הקישור אינו תקין או שפג תוקפו');
      return t;
    },
  },
  {
    name: 'manage link (real server): a forged cancel link is refused when tapped',
    async run({ open, base }) {
      // The one real non-peek POST in the suite: refused by the signature check before any database access (see header).
      const t = await open({ allowWrite: (u, body) => u.pathname === '/api/confirm' && body && body.id === FORGED_ID && body.token === 'e2e-forged' });
      await gotoOk(t.page, `${base}/confirm?id=${FORGED_ID}&action=cancel&t=e2e-forged`);
      await waitText(t.page, 'לבטל את התור?');
      await t.page.getByRole('button', { name: 'כן, בטלי את התור' }).click();
      await waitText(t.page, 'הקישור אינו תקין או שפג תוקפו');
      const text = await bodyText(t.page);
      expect(!text.includes('התור בוטל'), 'never says cancelled');
      return t;
    },
  },
];
