// Kalmea's own Meta leads (2026-12-21): saved apart from every business, a WhatsApp message right away and one reminder ~24h later
// only from a SEPARATE GreenAPI instance, never the central number, at most 20 a day, never at night, and never twice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  leadsSender, leadLang, firstName, leadPhone, firstMessage, reminderMessage, inSendingHours, israelDayStartIso,
  saveLead, sendFirst, sendReminder, runDue, kalmeaLeadsPageId, KALMEA_LEADS_PAGE_ID_DEFAULT, dailyCap,
} from './lib/kalmeaLeads.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };

const CENTRAL = '1100000001';
const ON = { KALMEA_LEADS_AUTOSEND: 'true', KALMEA_LEADS_GREENAPI_ID_INSTANCE: '7700000002', KALMEA_LEADS_GREENAPI_API_TOKEN: 'tok', GREENAPI_ID_INSTANCE: CENTRAL };
// 2026-12-21 10:00 Israel (UTC+2) and 23:00 Israel
const DAY = new Date('2026-12-21T08:00:00Z');
const NIGHT = new Date('2026-12-21T21:00:00Z');

// ── a small in-memory stand-in for the Supabase query builder ───────────────────────────────────────────────
type Row = Record<string, any>;
function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  return {
    tables,
    from(t: string) {
      const rows = (tables[t] ||= []);
      const filters: ((r: Row) => boolean)[] = [];
      let op: 'select' | 'insert' | 'update' = 'select';
      let payload: Row | null = null;
      let head = false, wantCount = false, returning = false, single = false, lim = Infinity;
      const q: any = {
        select(_c?: string, o?: { count?: string; head?: boolean }) { if (op === 'select') { head = !!o?.head; wantCount = !!o?.count; } else returning = true; return q; },
        insert(r: Row) { op = 'insert'; payload = r; return q; },
        update(r: Row) { op = 'update'; payload = r; return q; },
        eq(k: string, v: any) { filters.push((r) => r[k] === v); return q; },
        in(k: string, vs: any[]) { filters.push((r) => vs.includes(r[k])); return q; },
        is(k: string, v: any) { filters.push((r) => (r[k] ?? null) === v); return q; },
        gte(k: string, v: string) { filters.push((r) => r[k] != null && r[k] >= v); return q; },
        lte(k: string, v: string) { filters.push((r) => r[k] != null && r[k] <= v); return q; },
        ilike(k: string, pat: string) { const re = new RegExp('^' + pat.split('%').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'); filters.push((r) => re.test(String(r[k] ?? ''))); return q; },
        order() { return q; },
        limit(x: number) { lim = x; return q; },
        maybeSingle() { single = true; return q; },
        then(res: any, rej: any) { return Promise.resolve(run()).then(res, rej); },
      };
      function run() {
        if (op === 'insert') {
          const r = payload!;
          if (t === 'kalmea_leads' && rows.some((x) => x.leadgen_id === r.leadgen_id)) return { data: null, error: { code: '23505', message: 'duplicate' } };
          const row = { id: `id${++seq}`, first_attempts: 0, first_sent_at: null, reminder_status: null, ...r };
          rows.push(row);
          return { data: single ? row : [row], error: null };
        }
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'update') { hit.forEach((r) => Object.assign(r, payload)); return { data: returning ? hit : null, error: null }; }
        if (head) return { count: hit.length, error: null };
        return { data: single ? hit[0] ?? null : hit.slice(0, lim), error: null, count: wantCount ? hit.length : undefined };
      }
      return q;
    },
  };
}

const sent: { url: string; body: any }[] = [];
const fakeFetch: any = async (url: string, init: any) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, text: async () => '{"idMessage":"m1"}' }; };
const lead = (over: Partial<any> = {}) => ({ leadgenId: 'L1', pageId: KALMEA_LEADS_PAGE_ID_DEFAULT, formId: '2169690213670567', adId: 'A1', createdTime: Math.floor(DAY.getTime() / 1000), fullName: 'נופר כהן קוסמטיקאית', phoneRaw: '+972504815485', source: 'leadform-he', interest: 'system', platform: 'ig', ...over });

await ok('the sender: off by default; only a separate instance; never the central one', () => {
  assert.deepEqual(leadsSender({}), { ok: false, reason: 'autosend-off' });
  assert.deepEqual(leadsSender({ KALMEA_LEADS_AUTOSEND: 'true' }), { ok: false, reason: 'no-instance' });
  assert.deepEqual(leadsSender({ ...ON, KALMEA_LEADS_GREENAPI_ID_INSTANCE: CENTRAL }), { ok: false, reason: 'same-as-central' });
  const s = leadsSender(ON);
  assert.ok(s.ok && s.idInstance === '7700000002' && s.apiUrl === 'https://api.green-api.com');
  const code = fs.readFileSync('lib/kalmeaLeads.ts', 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/sendWhatsApp|(?<![A-Z_])GREENAPI_API_TOKEN/.test(code), 'never the central send path or its token');
});

await ok('who: first name, phone to 972, language by form', () => {
  assert.equal(firstName('נופר כהן קוסמטיקאית בתחום האקנה'), 'נופר');
  assert.equal(firstName('  '), '');
  assert.equal(firstName('a@b.com'), '');
  assert.equal(leadPhone('+972504815485'), '972504815485');
  assert.equal(leadPhone('050-481-5485'), '972504815485');
  assert.equal(leadPhone('504815485'), '972504815485');
  assert.equal(leadPhone('<test lead: dummy data for phone_number>'), null);
  assert.equal(leadPhone('0500000012'), null, 'reserved test block never messaged');
  assert.equal(leadLang({ source: 'leadform-ar' }), 'ar');
  assert.equal(leadLang({ source: 'leadform-ar-wa' }), 'ar');
  assert.equal(leadLang({ source: 'leadform-he-wa' }), 'he');
  assert.equal(leadLang({ formId: '99' }, { KALMEA_LEADS_AR_FORM_IDS: '98, 99' }), 'ar');
  assert.equal(kalmeaLeadsPageId({}), '1311273198744196');
  assert.equal(dailyCap({}), 20);
});

await ok('the messages: her wording, the "already signed up" line, Arabic for Arabic forms', () => {
  assert.equal(firstMessage('נופר', 'he'), 'היי נופר, זאת מעיין מ־Kalmea. תודה שהשארת פרטים. הנה הקישור לחודש ראשון חינם, בלי כרטיס אשראי: kalmea.app. אם נתקעת במשהו או רוצה שאראה לך איך זה עובד, פשוט תעני לי כאן.');
  assert.ok(reminderMessage('נופר', 'he').startsWith('היי נופר, רק בודקת שלא נתקעת בהרשמה. רוצה שאעזור לך להתחיל?'));
  assert.ok(reminderMessage('נופר', 'he').includes('אם כבר נרשמת, אפשר להתעלם מההודעה הזו.'));
  assert.ok(firstMessage('', 'he').startsWith('היי, זאת'));
  assert.ok(firstMessage('سما', 'ar').startsWith('مرحبا سما،') && firstMessage('سما', 'ar').includes('kalmea.app/ar'));
  assert.ok(reminderMessage('', 'ar').includes('تجاهلي هالرسالة'));
});

await ok('hours: 08:00-21:00 Israel only; the Israel day starts at its midnight', () => {
  assert.equal(inSendingHours(DAY), true);
  assert.equal(inSendingHours(NIGHT), false);
  assert.equal(inSendingHours(new Date('2026-12-21T05:30:00Z')), false, '07:30 Israel');
  assert.equal(israelDayStartIso(DAY), '2026-12-20T22:00:00.000Z');
});

await ok('switch off: the lead is saved as "manual" and nothing is sent', async () => {
  const db = fakeDb({}); sent.length = 0;
  const r = await saveLead(db, lead(), { now: DAY, env: {} });
  assert.equal(r.status, 'saved');
  assert.equal((r as any).row.first_status, 'manual');
  assert.equal(await sendFirst(db, (r as any).row, { now: DAY, env: {}, fetchImpl: fakeFetch }), 'off');
  assert.equal(sent.length, 0);
});

await ok('switch on: sent once from the separate instance; a redelivery is a duplicate', async () => {
  const db = fakeDb({}); sent.length = 0;
  const r: any = await saveLead(db, lead(), { now: DAY, env: ON });
  assert.equal(r.row.first_status, 'pending');
  assert.equal(await sendFirst(db, r.row, { now: DAY, env: ON, fetchImpl: fakeFetch }), 'sent');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].url.includes('/waInstance7700000002/sendMessage/'), 'the leads instance');
  assert.equal(sent[0].body.chatId, '972504815485@c.us');
  assert.ok(sent[0].body.message.startsWith('היי נופר,'));
  assert.equal((await saveLead(db, lead(), { now: DAY, env: ON })).status, 'duplicate');
  // the same row again (e.g. an hourly run racing the webhook) is not sent twice
  assert.equal(await sendFirst(db, { ...r.row }, { now: DAY, env: ON, fetchImpl: fakeFetch }), 'skipped');
  assert.equal(sent.length, 1);
});

await ok('night: deferred, then sent by the hourly job in the morning', async () => {
  const db = fakeDb({}); sent.length = 0;
  const r: any = await saveLead(db, lead({ createdTime: Math.floor(NIGHT.getTime() / 1000) }), { now: NIGHT, env: ON });
  assert.equal(await sendFirst(db, r.row, { now: NIGHT, env: ON, fetchImpl: fakeFetch }), 'deferred');
  assert.equal(sent.length, 0);
  const morning = new Date('2026-12-22T07:00:00Z'); // 09:00 Israel
  const out = await runDue(db, { now: morning, env: ON, fetchImpl: fakeFetch });
  assert.equal(out.first.sent, 1);
  assert.equal(sent.length, 1);
});

await ok('the daily cap counts first and reminder messages together', async () => {
  const today = DAY.toISOString();
  const rows = Array.from({ length: 20 }, (_, i) => ({ leadgen_id: `x${i}`, first_sent_at: i < 15 ? today : null, reminder_sent_at: i >= 15 ? today : null, first_status: 'sent' }));
  const db = fakeDb({ kalmea_leads: rows }); sent.length = 0;
  const r: any = await saveLead(db, lead({ leadgenId: 'L9' }), { now: DAY, env: ON });
  assert.equal(await sendFirst(db, r.row, { now: DAY, env: ON, fetchImpl: fakeFetch }), 'capped');
  assert.equal(sent.length, 0);
});

await ok('reminder: after 24h, once, and not to someone who signed up with that phone', async () => {
  const db = fakeDb({ settings: [] }); sent.length = 0;
  const r: any = await saveLead(db, lead(), { now: DAY, env: ON });
  await sendFirst(db, r.row, { now: DAY, env: ON, fetchImpl: fakeFetch });
  const row = db.tables.kalmea_leads[0];
  const early = new Date(DAY.getTime() + 20 * 3600e3);
  assert.equal(await sendReminder(db, row as any, { now: early, env: ON, fetchImpl: fakeFetch }), 'skipped');
  const next = new Date(DAY.getTime() + 25 * 3600e3);
  const out = await runDue(db, { now: next, env: ON, fetchImpl: fakeFetch });
  assert.equal(out.reminder.sent, 1);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].body.message.includes('רק בודקת שלא נתקעת בהרשמה'));
  const again = await runDue(db, { now: new Date(next.getTime() + 3600e3), env: ON, fetchImpl: fakeFetch });
  assert.equal(again.reminder.sent, undefined, 'one reminder only');

  const db2 = fakeDb({ settings: [{ business_phone: '050-4815485' }] }); sent.length = 0;
  const r2: any = await saveLead(db2, lead(), { now: DAY, env: ON });
  assert.equal(await sendFirst(db2, r2.row, { now: DAY, env: ON, fetchImpl: fakeFetch }), 'skipped', 'signed up before the first message');
  assert.equal(sent.length, 0);
  assert.equal(db2.tables.kalmea_leads[0].first_status, 'skipped_signed_up');
});

await ok('a failed send is kept on the row and never breaks anything', async () => {
  const db = fakeDb({}); sent.length = 0;
  const bad: any = async () => ({ ok: false, status: 466, text: async () => 'quota' });
  const r: any = await saveLead(db, lead(), { now: DAY, env: ON });
  assert.equal(await sendFirst(db, r.row, { now: DAY, env: ON, fetchImpl: bad }), 'failed');
  assert.equal(db.tables.kalmea_leads[0].first_status, 'failed');
  assert.match(db.tables.kalmea_leads[0].first_error, /466/);
  const throwing: any = async () => { throw new Error('network'); };
  const r2: any = await saveLead(db, lead({ leadgenId: 'L2' }), { now: DAY, env: ON });
  assert.equal(await sendFirst(db, r2.row, { now: DAY, env: ON, fetchImpl: throwing }), 'failed');
});

await ok('no phone: saved, never sent', async () => {
  const db = fakeDb({}); sent.length = 0;
  const r: any = await saveLead(db, lead({ phoneRaw: 'dummy' }), { now: DAY, env: ON });
  assert.equal(r.row.first_status, 'skipped_invalid_phone');
  assert.equal(await sendFirst(db, r.row, { now: DAY, env: ON, fetchImpl: fakeFetch }), 'skipped');
  assert.equal(sent.length, 0);
});

await ok('the webhook: Kalmea\'s Page is handled before any business, so its leads never reach a clinic', () => {
  const route = fs.readFileSync('app/api/facebook/webhook/route.ts', 'utf8');
  const branch = route.indexOf('if (pageId === kalmeaLeadsPageId())');
  const lookup = route.indexOf(".from('facebook_pages')");
  assert.ok(branch > 0 && lookup > branch, 'branch before the facebook_pages lookup');
  assert.ok(/handleKalmeaLeads\(supabase, pageId, kalmeaChanges, logEvent\);[\s\S]{0,120}continue;/.test(route));
  assert.ok(route.indexOf('verifyFacebookSignature(rawBody, signature)') < branch, 'only after the signature check');
  const hook = fs.readFileSync('lib/kalmeaLeadsWebhook.ts', 'utf8');
  assert.ok(!/from\('leads'\)|scoreLead/.test(hook), 'never the business leads table or AI scoring');
});

await ok('the hourly job: cron auth, heartbeat, in vercel.json', () => {
  const r = fs.readFileSync('app/api/kalmea-leads/run/route.ts', 'utf8');
  assert.ok(/isAuthorizedCron\(request\)/.test(r) && /markCronRun\('kalmea-leads'\)/.test(r));
  const v = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert.ok(v.crons.some((c: any) => c.path === '/api/kalmea-leads/run' && c.schedule === '17 * * * *'));
  assert.ok(fs.existsSync('supabase/migrations/pending/add_kalmea_leads_2026-12-21.sql'));
});

await ok('a Meta delivery that fails the signature is recorded for the admin panel (hourly, Meta user agent only)', async () => {
  const r = fs.readFileSync('app/api/facebook/webhook/route.ts', 'utf8');
  const bad = r.slice(r.indexOf('signature valid: NO'), r.indexOf("status: 401"));
  assert.match(bad, /facebookexternalua/i);
  assert.match(bad, /fb-webhook:bad-signature/);
  assert.match(bad, /3600_000/);
  assert.doesNotMatch(bad, /rawBody|payload/, 'the rejected body is never stored');
});

console.log(`kalmea-leads: ${n} ok`);
