// Audit 2026-12-15 (queue-bot): the one-tap queue never offers a message about a visit that no longer stands, the bot never
// answers groups, each WhatsApp instance has its own webhook token, smart reminders claim before they send, and the waiting-list
// "is it free" check counts buffers and the practitioner's own calendar.
// Plain node, in-memory database, nothing reaches anyone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  appointmentIdOf, offerTokenOf, slotTexts, bodyMatchesSlot, staleReason, supersedeQueuedForAppointment, pruneStaleQueue, _resetColumnProbe,
} from './lib/queueSupersede.js';
import { chatKind } from './lib/greenApi/chatKind.js';
import { dayIsFree, afterWaitlistWin } from './lib/waitlistOffers.js';
import { _claimSmartLog } from './lib/reminders/smartReminders.js';
import { confirmLinks } from './lib/confirmToken.ts';
import { hebrewDate, timeRange } from './lib/messages.js';
import { dateFor } from './lib/clientMessages.ts';

const raw = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };

// ── a tiny database: filters, update ... select, insert, delete, optional failure on one column ──
function makeDb(tables: Record<string, any[]>, opts: { missingColumn?: string } = {}) {
  let seq = 1000;
  return {
    tables,
    from(name: string) {
      const all = tables[name] || (tables[name] = []);
      let rows = [...all];
      let mode = 'select', patch: any = null, colErr = false;
      const f: any = {
        select() { return f; },
        eq(c: string, v: any) { if (c === opts.missingColumn) colErr = true; rows = rows.filter((r) => r[c] === v); return f; },
        neq(c: string, v: any) { rows = rows.filter((r) => r[c] !== v); return f; },
        in(c: string, vs: any[]) { rows = rows.filter((r) => vs.includes(r[c])); return f; },
        gte(c: string, v: any) { rows = rows.filter((r) => r[c] >= v); return f; },
        like(c: string, p: string) { const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*'); const re = new RegExp('^' + esc + '$', 's'); rows = rows.filter((r) => re.test(String(r[c] ?? ''))); return f; },
        order() { return f; },
        limit(k: number) { rows = rows.slice(0, k); return f; },
        update(p: any) { mode = 'update'; patch = p; return f; },
        delete() { mode = 'delete'; return f; },
        insert(r: any) { mode = 'insert'; patch = r; return f; },
        maybeSingle() {
          if (mode === 'insert') { const row = { id: `r${++seq}`, ...patch }; all.push(row); return Promise.resolve({ data: { id: row.id }, error: null }); }
          return Promise.resolve({ data: rows[0] || null, error: null });
        },
        then(res: any, rej: any) {
          if (colErr) return Promise.resolve({ data: null, error: { code: '42703', message: `column whatsapp_messages.${opts.missingColumn} does not exist` } }).then(res, rej);
          if (mode === 'update') { for (const r of rows) Object.assign(r, patch); return Promise.resolve({ data: rows.map((r) => ({ id: r.id })), error: null }).then(res, rej); }
          if (mode === 'delete') { for (const r of rows) all.splice(all.indexOf(r), 1); return Promise.resolve({ error: null }).then(res, rej); }
          if (mode === 'insert') { all.push({ id: `r${++seq}`, ...patch }); return Promise.resolve({ error: null }).then(res, rej); }
          return Promise.resolve({ data: rows, error: null }).then(res, rej);
        },
      };
      return f;
    },
  };
}

const T = 'tenant-1';
const A = '11111111-2222-4333-8444-555555555555';
const B = '99999999-2222-4333-8444-555555555555';
const appt = { id: A, tenant_id: T, date: '2026-12-22', start_minute: 600, duration: 60, client_phone: '0521234567', confirmation_status: 'confirmed' };
const links = confirmLinks('https://kalmea.app', A, { date: appt.date });
// The texts the product really queues: the reminder line and the booking confirmation's line (lib/reminders/dailyReminders.js,
// lib/bookingNotify.js), in Hebrew and English.
const reminderHe = `תזכורת\n${hebrewDate(appt.date)}, ${timeRange(600, 60)}\nלאישור: ${links.confirmUrl}\nלביטול: ${links.cancelUrl}`;
const confirmNoLinkHe = `התור נקבע\n${hebrewDate(appt.date)}, ${timeRange(600, 60)}\nביטול רק ישירות מול העסק`;
const reminderEn = `Reminder\n${dateFor(appt.date, 'en')}, ${timeRange(600, 60)}\nConfirm: ${links.confirmUrl}`;

await ok('a queued row is tied to its appointment by its column or its link', () => {
  assert.equal(appointmentIdOf({ message_body: reminderHe }), A);
  assert.equal(appointmentIdOf({ appointment_id: B, message_body: reminderHe }), B, 'the column wins');
  assert.equal(appointmentIdOf({ message_body: confirmNoLinkHe }), null);
  assert.equal(offerTokenOf({ message_body: 'רוצה? https://kalmea.app/claim/wlabcdef0123456789' }), 'wlabcdef0123456789');
  assert.equal(offerTokenOf({ message_body: 'https://kalmea.app/claim/abcdef0123' }), null, 'only waiting-list offers');
});

await ok('the slot text matches the messages exactly, in every language', () => {
  assert.ok(slotTexts(appt).includes(`${hebrewDate(appt.date)}, 10:00`));
  assert.ok(bodyMatchesSlot(reminderHe, { ...appt, duration: 90 }), 'a longer treatment is not a move: the reminder stays');
  assert.ok(bodyMatchesSlot(reminderHe, appt) && bodyMatchesSlot(reminderEn, appt));
  assert.equal(bodyMatchesSlot(reminderHe, { ...appt, start_minute: 840 }), false, 'moved to 14:00');
  assert.equal(bodyMatchesSlot(reminderHe, { ...appt, date: '2026-12-24' }), false, 'moved to Thursday');
  assert.equal(staleReason({ message_body: reminderHe }, appt), null);
  assert.equal(staleReason({ message_body: reminderHe }, { ...appt, confirmation_status: 'cancelled' }), 'appointment cancelled');
  assert.equal(staleReason({ message_body: reminderHe }, undefined), 'appointment removed');
  assert.equal(staleReason({ message_body: reminderHe }, { ...appt, start_minute: 840 }), 'appointment moved');
});

const queue = () => [
  { id: 'm1', tenant_id: T, status: 'pending_manual', message_type: 'reminder', recipient_phone: '0521234567', message_body: reminderHe },
  { id: 'm2', tenant_id: T, status: 'pending_manual', message_type: 'booking_confirm', recipient_phone: '0521234567', message_body: confirmNoLinkHe },
  { id: 'm3', tenant_id: T, status: 'pending_manual', message_type: 'booking_confirm', recipient_phone: '0521234567', appointment_id: A, message_body: 'אין קישור, יש עמודה' },
  { id: 'm4', tenant_id: T, status: 'pending_manual', message_type: 'cancel_notice', recipient_phone: '0521234567', message_body: reminderHe }, // not a reminder
  { id: 'm5', tenant_id: 'other', status: 'pending_manual', message_type: 'reminder', recipient_phone: '0521234567', message_body: reminderHe }, // another business
  { id: 'm6', tenant_id: T, status: 'sent', message_type: 'reminder', recipient_phone: '0521234567', message_body: reminderHe }, // already went
  { id: 'm7', tenant_id: T, status: 'pending_manual', message_type: 'reminder', recipient_phone: '0521234567', message_body: reminderHe.replaceAll(A, B) }, // another visit
];

await ok('a cancel or a move takes that visit\'s reminder and confirmation off her queue, nothing else', async () => {
  _resetColumnProbe();
  const db = makeDb({ whatsapp_messages: queue() });
  const r = await supersedeQueuedForAppointment(db, { tenantId: T, appointmentId: A, reason: 'client cancelled', before: appt });
  const st = Object.fromEntries(db.tables.whatsapp_messages.map((m: any) => [m.id, m.status]));
  assert.deepEqual(st, { m1: 'dismissed', m2: 'dismissed', m3: 'dismissed', m4: 'pending_manual', m5: 'pending_manual', m6: 'sent', m7: 'pending_manual' });
  assert.equal(r.dismissed, 3);
  assert.equal(db.tables.whatsapp_messages[0].error_detail, 'superseded: client cancelled', 'kept in the log, with the reason');
  assert.equal((await supersedeQueuedForAppointment(db, { tenantId: T, appointmentId: 'not-a-uuid' })).dismissed, 0);
});

await ok('before the appointment_id column exists: the link and the slot text still find them', async () => {
  _resetColumnProbe();
  const db = makeDb({ whatsapp_messages: queue().filter((m) => m.id !== 'm3') }, { missingColumn: 'appointment_id' });
  const r = await supersedeQueuedForAppointment(db, { tenantId: T, appointmentId: A, reason: 'client moved', before: appt });
  assert.equal(r.dismissed, 2);
  // Without `before` only the linked one: no guessing.
  _resetColumnProbe();
  const db2 = makeDb({ whatsapp_messages: queue().filter((m) => m.id !== 'm3') }, { missingColumn: 'appointment_id' });
  assert.equal((await supersedeQueuedForAppointment(db2, { tenantId: T, appointmentId: A })).dismissed, 1);
});

await ok('the queue read hides and dismisses what no longer stands, keeps what it cannot check', async () => {
  const rows = [
    { id: 'q1', tenant_id: T, status: 'pending_manual', message_type: 'reminder', message_body: reminderHe },
    { id: 'q2', tenant_id: T, status: 'pending_manual', message_type: 'reminder', message_body: reminderHe.replaceAll(A, B) },
    { id: 'q3', tenant_id: T, status: 'pending_manual', message_type: 'booking_confirm', message_body: confirmNoLinkHe },
    { id: 'q4', tenant_id: T, status: 'pending_manual', message_type: 'waitlist_offer', message_body: 'https://kalmea.app/claim/wl0123456789abcdef' },
    { id: 'q5', tenant_id: T, status: 'pending_manual', message_type: 'waitlist_offer', message_body: 'https://kalmea.app/claim/wlfedcba9876543210' },
    { id: 'q6', tenant_id: T, status: 'pending_manual', message_type: 'auto_birthday', message_body: 'מזל טוב' },
  ];
  const db = makeDb({
    whatsapp_messages: rows.map((r) => ({ ...r })),
    appointments: [{ ...appt, start_minute: 840 }, { ...appt, id: B, confirmation_status: 'confirmed' }],
    slot_offers: [
      { tenant_id: T, token: 'wl0123456789abcdef', status: 'claimed', expires_at: '2099-01-01T00:00:00Z' },
      { tenant_id: T, token: 'wlfedcba9876543210', status: 'sent', expires_at: '2099-01-01T00:00:00Z' },
    ],
  });
  const out = await pruneStaleQueue(db, T, rows);
  assert.deepEqual(out.rows.map((r: any) => r.id), ['q2', 'q3', 'q5', 'q6'], 'moved visit and taken slot are gone');
  assert.equal(out.removed, 2);
  const st = Object.fromEntries(db.tables.whatsapp_messages.map((m: any) => [m.id, m.status]));
  assert.equal(st.q1, 'dismissed'); assert.equal(st.q4, 'dismissed'); assert.equal(st.q2, 'pending_manual');
  // An expired offer goes too.
  const db2 = makeDb({ whatsapp_messages: [], appointments: [], slot_offers: [{ tenant_id: T, token: 'wlfedcba9876543210', status: 'sent', expires_at: '2026-01-01T00:00:00Z' }] });
  assert.equal((await pruneStaleQueue(db2, T, [rows[4]], new Date('2026-12-15T10:00:00Z'))).rows.length, 0);
  // Unreadable appointments: everything stays visible.
  const broken: any = makeDb({ whatsapp_messages: [] });
  const realFrom = broken.from.bind(broken);
  broken.from = (t: string) => (t === 'appointments' ? { select: () => ({ eq: () => ({ in: () => Promise.resolve({ data: null, error: { message: 'down' } }) }) }) } : realFrom(t));
  assert.equal((await pruneStaleQueue(broken, T, [rows[0]])).rows.length, 1);
});

await ok('every cancel / move / hold-release path calls it, and new rows carry the appointment id', () => {
  assert.match(raw('./app/api/confirm/route.ts'), /supersedeQueuedForAppointment\(supabase, \{ tenantId: appt\.tenant_id, appointmentId, reason: 'client cancelled'/);
  assert.match(raw('./app/api/confirm/reschedule/route.ts'), /supersedeQueuedForAppointment\(db, \{ tenantId, appointmentId: String\(id\), reason: 'client moved', before: freed \}/);
  assert.match(raw('./lib/waitlistRuntime.js'), /supersedeQueuedForAppointment\(db, \{ tenantId, appointmentId, reason: "deposit hold released"/);
  const cn = raw('./app/api/cancel-notice/route.js');
  assert.ok(cn.indexOf('supersedeQueuedForAppointment(') < cn.indexOf('sendWhatsApp(phone, msg'), 'the business cancel clears it before the notice joins the queue');
  const sup = raw('./app/api/messages/supersede/route.js');
  assert.match(sup, /rpc\("get_user_tenant_id"\)/, 'tenant from the session');
  assert.ok(!/body\??\.tenantId/.test(sup), 'never from the body');
  const msgs = raw('./app/api/messages/route.js');
  assert.match(msgs, /pruneStaleQueue\(admin, tenantId, data \|\| \[\]\)/);
  const wa = raw('./lib/whatsapp.js');
  assert.match(wa, /appointment_id: String\(appointmentId\)/);
  assert.match(wa, /isMissingColumnError\(res\.error\)/, 'written without it until the SQL runs');
  assert.match(raw('./lib/reminders/dailyReminders.js'), /type: 'reminder', tenantId, cloudParams, appointmentId: appt\.id/);
  assert.match(raw('./lib/bookingNotify.js'), /appointmentId: p\.appointmentId,/);
  assert.match(raw('./supabase/migrations/pending/whatsapp-messages-appointment-id.sql'), /add column if not exists appointment_id uuid/);
});

await ok('a slot taken by someone else withdraws offers that never left her queue, and tells nobody it went', async () => {
  const db = makeDb({
    waitlist: [],
    settings: [{ tenant_id: T, business_name: 'סטודיו' }],
    slot_offers: [
      { tenant_id: T, token: 'wlwinner', slot_date: '2026-12-22', slot_start_minute: 600, status: 'claimed', phone: '0521111111', client_name: 'דנה' },
      { tenant_id: T, token: 'wlqueued', slot_date: '2026-12-22', slot_start_minute: 600, status: 'sent', phone: '0522222222', client_name: 'רונית' },
      { tenant_id: T, token: 'wlsentok', slot_date: '2026-12-22', slot_start_minute: 600, status: 'sent', phone: '0523333333', client_name: 'מיכל' },
    ],
    whatsapp_messages: [
      { id: 'o1', tenant_id: T, status: 'pending_manual', message_type: 'waitlist_offer', message_body: 'https://kalmea.app/claim/wlqueued' },
      { id: 'o2', tenant_id: T, status: 'sent', message_type: 'waitlist_offer', message_body: 'https://kalmea.app/claim/wlsentok' },
    ],
  });
  const sent: any[] = [];
  const r: any = await afterWaitlistWin({ db, send: async (phone: string) => { sent.push(phone); return { ok: false, queued: true }; }, notify: async () => {}, tenantId: T, token: 'wlwinner',
    claimed: { slot_date: '2026-12-22', slot_start_minute: 600, slot_hour: 10, service: 'לק', client_name: 'דנה', phone: '0521111111' } });
  assert.equal(r.withdrawn, 1);
  assert.deepEqual(sent, ['0523333333'], 'only the one who really got the offer hears it went');
  assert.equal(db.tables.whatsapp_messages[0].status, 'dismissed');
});

await ok('groups, broadcasts and channels are never a private chat', () => {
  assert.equal(chatKind({ chatId: '972521234567@c.us', sender: '972521234567@c.us' }), 'private');
  assert.equal(chatKind({ chatId: '120363000000000000@g.us', sender: '972521234567@c.us' }), 'group');
  assert.equal(chatKind({ chatId: 'status@broadcast', sender: '972521234567@c.us' }), 'broadcast');
  assert.equal(chatKind({ chatId: '120363000000000000@newsletter' }), 'channel');
  assert.equal(chatKind({ chatId: '972521234567@c.us', sender: '972529999999@c.us' }), 'other', 'someone else inside a private chat');
  assert.equal(chatKind({ chatId: '972521234567@c.us', sender: '972529999999@c.us' }, { outgoing: true }), 'private', 'her own outgoing message');
  assert.equal(chatKind({ chatId: 'abc@lid' }), 'other', 'unknown shapes are ignored, not answered');
  assert.equal(chatKind(null), 'other');
  const route = raw('./app/api/whatsapp-webhook/route.js');
  const post = route.slice(route.indexOf('export async function POST'));
  assert.ok(post.indexOf('isAuthorizedWebhook(request, { body })') < post.indexOf('chatKind('), 'the gate first');
  assert.ok(post.indexOf('chatKind(') < post.indexOf('isOptOutReply(text)'), 'groups ignored before "הסר"');
  assert.ok(post.indexOf('chatKind(') < post.indexOf('generateReply('), 'and before any AI call');
  assert.match(post, /const senderChatId = body\.senderData\?\.chatId \|\| body\.senderData\?\.sender;/, 'the chat, never a group participant');
  assert.ok(post.indexOf('ownerIsTalking(') < post.indexOf('generateReply('), 'no draft while she answers herself');
  assert.match(post, /outgoingMessageReceived[\s\S]*tenantOfInstance\(body\.instanceData\?\.idInstance\)[\s\S]*ownerAnswered\(owner/);
});

await ok('the waiting-list free check: buffers count, and a staff slot only against her own calendar', async () => {
  const day = (rows: any[]) => makeDb({ appointments: rows.map((r) => ({ tenant_id: T, date: '2026-12-22', confirmation_status: 'confirmed', ...r })) });
  const freed = { minute: 600, duration: 60 };
  // 09:00-09:55 with a 10 minute buffer ends 10:05: the freed 10:00 slot clashes once buffers count.
  const before = [{ start_minute: 540, duration: 55, service: 'פנים' }];
  assert.equal(await dayIsFree(day(before), T, '2026-12-22', freed.minute, freed.duration), true, 'old rule, no buffers');
  assert.equal(await dayIsFree(day(before), T, '2026-12-22', freed.minute, freed.duration, { bufferOf: () => 10 }), false, 'with buffers');
  // Staff: another practitioner's visit at the same hour does not make HER slot taken.
  const staff = { id: 's1', is_owner: false };
  const other = [{ start_minute: 600, duration: 60, staff_id: 's2' }];
  assert.equal(await dayIsFree(day(other), T, '2026-12-22', 600, 60, { staff }), true);
  assert.equal(await dayIsFree(day([{ start_minute: 600, duration: 60, staff_id: 's1' }]), T, '2026-12-22', 600, 60, { staff }), false);
  assert.equal(await dayIsFree(day(other), T, '2026-12-22', 600, 60), false, 'the owner\'s slot keeps the whole day (conservative)');
});

await ok('smart reminders: only the earliest claim for a message sends', async () => {
  const c = { tenantId: T, clientId: 'c1', type: 'birthday', referenceId: '2026' };
  const stats: any = { queries: 0 };
  const db = makeDb({ auto_reminders_log: [] });
  const first = await _claimSmartLog(db, c, stats);
  assert.equal(first.state, 'claimed');
  const second = await _claimSmartLog(db, c, stats);
  assert.equal(second.state, 'taken', 'an overlapping run finds the earlier row and stands down');
  assert.equal(db.tables.auto_reminders_log.length, 1, 'and takes its own row back');
  const other = await _claimSmartLog(db, { ...c, referenceId: '2027' }, stats);
  assert.equal(other.state, 'claimed', 'another key is its own claim');
});

console.log(`test-queue-supersede: ${n} ok`);
