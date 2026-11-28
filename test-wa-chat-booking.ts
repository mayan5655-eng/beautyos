// test-wa-chat-booking.ts — the WhatsApp bot that books in the conversation (lib/waBooking).
//
// Whole conversations are played here with a SCRIPTED model and a FAKE calendar: no API call, no database, no message.
// What is being protected is the one rule of lib/waBooking/agent.js: the model can say anything, but a time is free only
// if her calendar says so and an appointment exists only if her booking route made it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chatBookingOn, CHAT_BOOKING_FLAG, CHAT_BOOKING_ENV } from './lib/waBooking/gate.js';
import { chatSlots, regularOf, parseTime, slotLabel } from './lib/waBooking/slots.js';
import { chatBookingTools, chatBookingExecutor, runChatBooking, MAX_STEPS } from './lib/waBooking/agent.js';
import { buildSystemPrompt } from './lib/botPrompt.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log(`ok - ${name}`); };

// A business open Sunday to Thursday, 9 to 17. 2026-11-29 is a Sunday.
const settings = { business_name: 'סטודיו בדיקה', business_hours: { 0: { open: 9, close: 17 }, 1: { open: 9, close: 17 }, 2: { open: 9, close: 17 }, 3: { open: 9, close: 17 }, 4: { open: 9, close: 17 }, 5: null, 6: null }, branding: {} };
const facial = { name: 'טיפול פנים קלאסי', duration: 60, price: 280 };
const gel = { name: "לק ג'ל", duration: 45, price: 120 };
const services = [facial, gel];
const TODAY = '2026-11-29';
const now = new Date('2026-11-29T08:00:00+02:00');
const T = '11111111-1111-4111-8111-111111111111';
const PHONE = '972500000010';

await ok('off unless the platform AND the business switched it on', () => {
  const on = { automations: { feature_flags: { [CHAT_BOOKING_FLAG]: true } } };
  assert.equal(chatBookingOn(on, {}), false, 'no platform switch');
  assert.equal(chatBookingOn(on, { [CHAT_BOOKING_ENV]: 'true' }), false, 'only the exact value 1');
  assert.equal(chatBookingOn({ automations: {} }, { [CHAT_BOOKING_ENV]: '1' }), false, 'no business flag');
  assert.equal(chatBookingOn({ automations: { feature_flags: { [CHAT_BOOKING_FLAG]: 'true' } } }, { [CHAT_BOOKING_ENV]: '1' }), false, 'strictly true');
  assert.equal(chatBookingOn(null, { [CHAT_BOOKING_ENV]: '1' }), false);
  assert.equal(chatBookingOn(on, { [CHAT_BOOKING_ENV]: '1' }), true);
  // The flag lives in a bag a business cannot write from the app.
  assert.match(fs.readFileSync('lib/settingsColumns.ts', 'utf8'), /AUTOMATIONS_PROTECTED_KEYS = \[[^\]]*'feature_flags'/);
});

await ok('offered times come from her hours, her calendar, her buffers and her notice', () => {
  const busy = [{ date: TODAY, start: 9 * 60, end: 15 * 60 }];
  const got = chatSlots({ settings, service: facial, busy, now, today: TODAY });
  assert.ok(got.length > 0 && got.length <= 4);
  for (const s of got) {
    const wd = new Date(s.date + 'T12:00:00Z').getUTCDay();
    assert.ok(wd <= 4, `${s.date} is a day she works`);
    assert.ok(s.minute >= 9 * 60 && s.minute + 60 <= 17 * 60, 'the whole treatment inside her hours');
    assert.ok(!(s.date === TODAY && s.minute < 15 * 60), 'never over an appointment');
    assert.equal(s.time, `${String(Math.floor(s.minute / 60)).padStart(2, '0')}:${String(s.minute % 60).padStart(2, '0')}`);
  }
  assert.equal(got[0].label, 'יום ראשון 29.11 בשעה 15:00');
  // At most two a day, so the client is offered more than one day.
  assert.ok(new Set(got.map((s) => s.date)).size >= 2);
  // The self-booking notice (two hours): at 14:30 nothing before 16:30 today.
  const late = chatSlots({ settings, service: facial, busy: [], now: new Date('2026-11-29T14:30:00+02:00'), today: TODAY });
  assert.ok(late.every((s) => s.date !== TODAY || s.minute >= 16 * 60 + 30));
  // Her buffer after the treatment keeps the next appointment clear: with 30 minutes after a 60-minute treatment, 09:00 before a 10:00 appointment is not free.
  const buffered = chatSlots({ settings, service: { ...facial, buffer_minutes: 30 }, busy: [{ date: '2026-11-30', start: 600, end: 1020 }], now, today: TODAY, from: '2026-11-30', days: 1 });
  assert.deepEqual(buffered, []);
  // The part of the day she asked for, and the time she usually comes first.
  assert.ok(chatSlots({ settings, service: gel, busy: [], now, today: TODAY, part: 'evening' }).every((s) => s.minute >= 16 * 60));
  const usual = chatSlots({ settings, service: gel, busy: [], now, today: TODAY, from: '2026-11-30', preferMinute: 13 * 60, perDay: 1, limit: 2 });
  assert.deepEqual(usual.map((s) => s.minute), [13 * 60, 13 * 60]);
  // Not further ahead than she allows (21 days by default).
  assert.deepEqual(chatSlots({ settings, service: gel, busy: [], now, today: TODAY, from: '2027-02-01' }), []);
  assert.deepEqual(chatSlots({ settings, service: null, busy: [], now, today: TODAY }), []);
});

await ok('a regular: her treatment, her time of day, the day her rhythm says', () => {
  const appts = [
    { date: '2026-10-01', service: facial.name, start_minute: 960, confirmation_status: 'confirmed' },
    { date: '2026-10-29', service: facial.name, start_minute: 960, confirmation_status: 'confirmed' },
    { date: '2026-11-26', service: facial.name, start_minute: 990, confirmation_status: 'confirmed' },
    { date: '2026-11-10', service: gel.name, start_minute: 600, confirmation_status: 'cancelled' },
    { date: '2026-12-20', service: gel.name, start_minute: 600, confirmation_status: 'confirmed' }, // the future is not a habit
  ];
  const r = regularOf(appts, TODAY, ['cosmetics']);
  assert.deepEqual(r, { service: facial.name, usualMinute: 960, lastDate: '2026-11-26', intervalDays: 28, basis: 'service', dueDate: '2026-12-24' });
  assert.equal(regularOf([], TODAY, ['cosmetics']), null, 'a new client is asked, never guessed');
  assert.equal(parseTime('16:00'), 960); assert.equal(parseTime('9'), 540); assert.equal(parseTime('25:00'), null); assert.equal(parseTime('ארבע'), null);
  assert.equal(slotLabel('2026-12-01', 630), 'יום שלישי 1.12 בשעה 10:30');
});

await ok('the tools accept only her own services, by name', () => {
  const tools = chatBookingTools(services);
  assert.deepEqual(tools.map((t) => t.name), ['find_free_times', 'book_time']);
  for (const t of tools) {
    assert.deepEqual(t.input_schema.properties.service.enum, [facial.name, gel.name]);
    assert.equal(t.input_schema.additionalProperties, false);
    assert.deepEqual([...t.input_schema.required].sort(), Object.keys(t.input_schema.properties).sort());
  }
  // The phone is never an input: a booking is only ever for the sender.
  assert.ok(!JSON.stringify(tools).includes('phone'));
  assert.deepEqual(chatBookingTools([]), [], 'nothing to book: no tools');
});

// ── The doors, faked ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Door = { status: number; body: Record<string, unknown> };
function world(opts: { answer?: (p: Record<string, unknown>) => Door; busy?: Array<{ date: string; start: number; end: number }>; busyFails?: boolean; bookThrows?: boolean; allowance?: number; knownName?: string; preferMinute?: number | null } = {}) {
  const booked: Array<Record<string, unknown>> = [];
  let left = opts.allowance ?? 2;
  const doors = {
    busy: async () => { if (opts.busyFails) throw new Error('down'); return opts.busy ?? []; },
    book: async (payload: object) => { const p = payload as Record<string, unknown>; if (opts.bookThrows) throw new Error('down'); const a: Door = (opts.answer || (() => ({ status: 200, body: { success: true } })))(p); if (a.body.success === true) booked.push(p); return a; },
    mayBook: () => left-- > 0,
  };
  const exec = chatBookingExecutor({ settings, services, tenantId: T, phone: PHONE, knownName: opts.knownName ?? 'דנה כהן', preferMinute: opts.preferMinute ?? null, bookUrl: `https://x/book?t=${T}`, now, today: TODAY, doors });
  return { exec, booked };
}
/** A model that says what the script says: each entry is one response. */
function scripted(script: Array<{ stop_reason: string; content: unknown[] }>) {
  const calls: Array<{ messages: Array<{ role: string; content: unknown }>; tools: unknown[] }> = [];
  // `params: object` is the agent's own contract for the model call (lib/waBooking/agent.js): the script only records it.
  return { calls, create: async (params: object) => { calls.push(JSON.parse(JSON.stringify(params))); const next = script[calls.length - 1]; if (!next) throw new Error('the script ended'); return next; } };
}
const use = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input });
const say = (text: string) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
const params = { model: 'm', max_tokens: 100, system: 's' };

await ok('"מתי יש לך תור?": the bot looks in the calendar and offers what it found', async () => {
  const w = world({ busy: [{ date: TODAY, start: 540, end: 1020 }] });
  const model = scripted([
    { stop_reason: 'tool_use', content: [use('a1', 'find_free_times', { service: facial.name, from_date: '', part_of_day: 'any' })] },
    say('יש לי בשבילך יום שני 30.11 בשעה 09:00 או בשעה 13:00. מה מתאים לך?'),
  ]);
  const out = await runChatBooking({ create: model.create, params, messages: [{ role: 'user', content: 'היי, מתי יש לך תור לטיפול פנים?' }], tools: chatBookingTools(services), run: w.exec.run });
  assert.equal(out.steps, 2);
  assert.match(out.text, /30\.11/);
  // What the model was shown before it spoke: the real times, as a tool result answering its own call.
  const second = model.calls[1].messages;
  assert.equal(second[1].role, 'assistant');
  const result = (second[2].content as Array<{ type: string; tool_use_id: string; content: string }>)[0];
  assert.equal(result.type, 'tool_result'); assert.equal(result.tool_use_id, 'a1');
  const shown = JSON.parse(result.content);
  assert.equal(shown.ok, true);
  assert.ok(shown.times.length >= 2 && shown.times.every((t: { date: string }) => t.date !== TODAY), 'today is full, so nothing today');
  assert.equal(shown.times[0].label, 'יום שני 30.11 בשעה 09:00');
  assert.equal(w.exec.booked(), null); assert.equal(w.booked.length, 0, 'offering books nothing');
});

await ok('"כן, שני ב-9": booked through the door, for the sender, under her own name', async () => {
  const w = world();
  const model = scripted([
    { stop_reason: 'tool_use', content: [use('b1', 'book_time', { service: facial.name, date: '2026-11-30', time: '09:00', client_name: 'מישהי אחרת' })] },
    say('נקבע לך טיפול פנים קלאסי ביום שני 30.11 בשעה 09:00. נתראה!'),
  ]);
  const out = await runChatBooking({ create: model.create, params, messages: [{ role: 'user', content: 'כן, שני ב-9 מעולה' }], tools: chatBookingTools(services), run: w.exec.run });
  assert.match(out.text, /נקבע/);
  assert.deepEqual(w.booked, [{ tenantId: T, name: 'דנה כהן', phone: PHONE, service: facial.name, date: '2026-11-30', startMinute: 540, duration: 60, price: 280, src: 'whatsapp_chat' }]);
  assert.deepEqual(w.exec.booked(), { service: facial.name, date: '2026-11-30', minute: 540, label: 'יום שני 30.11 בשעה 09:00' });
});

await ok('what the booking route refuses, the bot cannot book', async () => {
  // The slot went in the meantime: look again.
  let w = world({ answer: () => ({ status: 409, body: { success: false, code: 'slot_taken', error: 'השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?' } }) });
  assert.deepEqual(await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }), { ok: false, reason: 'time_no_longer_free', message: 'השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?' });
  assert.equal(w.exec.booked(), null);
  // Her terms, her cancellation policy, a paused business: answered on her page, so the link.
  for (const error of ['כדי לקבוע תור צריך לאשר את תנאי ההזמנה', 'כדי לקבוע תור צריך לאשר את מדיניות הביטולים', 'ההזמנות אונליין סגורות כרגע.']) {
    w = world({ answer: () => ({ status: 400, body: { success: false, error } }) });
    assert.deepEqual(await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }), { ok: false, reason: 'needs_booking_page', message: error, booking_link: `https://x/book?t=${T}` });
    assert.equal(w.booked.length, 0);
  }
  // A 200 that does not say success is not a booking.
  w = world({ answer: () => ({ status: 200, body: {} }) });
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }) as { reason: string }).reason, 'needs_booking_page');
  assert.equal(w.exec.booked(), null);
});

await ok('what the model invents never reaches the calendar', async () => {
  const w = world({ knownName: '' });
  assert.equal((await w.exec.run('book_time', { service: 'בוטוקס', date: '2026-11-30', time: '10:00', client_name: 'רוני' }) as { reason: string }).reason, 'unknown_service');
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: 'מחר', time: '10:00', client_name: 'רוני' }) as { reason: string }).reason, 'bad_date_or_time');
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: 'בערב', client_name: 'רוני' }) as { reason: string }).reason, 'bad_date_or_time');
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '  ' }) as { reason: string }).reason, 'need_client_name', 'a new number is asked her name first');
  assert.equal((await w.exec.run('find_free_times', { service: 'בוטוקס', from_date: '', part_of_day: 'any' }) as { reason: string }).reason, 'unknown_service');
  assert.equal((await w.exec.run('delete_everything', {}) as { reason: string }).reason, 'unknown_tool');
  assert.equal(w.booked.length, 0);
  // A new client who gave her name is booked under it.
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: ' רוני  לוי ' }) as { ok: boolean }).ok, true);
  assert.equal(w.booked[0].name, 'רוני לוי');
});

await ok('one booking per message, a daily ceiling per sender, and a door that is down books nothing', async () => {
  let w = world();
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }) as { ok: boolean }).ok, true);
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-12-01', time: '10:00', client_name: '' }) as { reason: string }).reason, 'already_booked_in_this_message');
  assert.equal(w.booked.length, 1);
  w = world({ allowance: 0 });
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }) as { reason: string }).reason, 'needs_booking_page');
  assert.equal(w.booked.length, 0);
  w = world({ bookThrows: true });
  assert.equal((await w.exec.run('book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' }) as { reason: string }).reason, 'needs_booking_page');
  assert.equal(w.exec.booked(), null);
  w = world({ busyFails: true });
  assert.equal((await w.exec.run('find_free_times', { service: gel.name, from_date: '', part_of_day: 'any' }) as { reason: string }).reason, 'needs_booking_page');
  w = world({ busy: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map((i) => ({ date: new Date(Date.UTC(2026, 10, 29 + i)).toISOString().slice(0, 10), start: 0, end: 1440 })) });
  const none = await w.exec.run('find_free_times', { service: gel.name, from_date: '', part_of_day: 'any' }) as { ok: boolean; times: unknown[] };
  assert.equal(none.ok, true); assert.deepEqual(none.times, [], 'a full calendar is said, not invented around');
});

await ok('nothing half-said is sent: a refusal, a cut-off reply, a model that never stops calling tools', async () => {
  const tools = chatBookingTools(services);
  for (const stop of ['refusal', 'max_tokens']) {
    const w = world();
    const model = scripted([{ stop_reason: stop, content: [{ type: 'text', text: 'נקבע לך' }, use('x', 'book_time', { service: gel.name, date: '2026-11-30', time: '10:00', client_name: '' })] }]);
    const out = await runChatBooking({ create: model.create, params, messages: [{ role: 'user', content: 'כן' }], tools, run: w.exec.run });
    assert.equal(out.text, ''); assert.equal(out.stopped, stop);
    assert.equal(w.booked.length, 0, `a tool call that arrived with ${stop} is not run`);
  }
  const w = world();
  const loop = { stop_reason: 'tool_use', content: [use('l', 'find_free_times', { service: gel.name, from_date: '', part_of_day: 'any' })] };
  const model = scripted(Array.from({ length: MAX_STEPS }, () => loop));
  const out = await runChatBooking({ create: model.create, params, messages: [{ role: 'user', content: 'היי' }], tools, run: w.exec.run });
  assert.equal(out.text, ''); assert.equal(out.stopped, 'max_steps'); assert.equal(model.calls.length, MAX_STEPS);
  // A tool that throws is told to the model as an error, and the turn goes on.
  const boom = scripted([{ stop_reason: 'tool_use', content: [use('t', 'find_free_times', {})] }, say('רגע, בודקת')]);
  const out2 = await runChatBooking({ create: boom.create, params, messages: [{ role: 'user', content: 'היי' }], tools, run: async () => { throw new Error('x'); } });
  assert.equal(out2.text, 'רגע, בודקת');
  assert.equal((boom.calls[1].messages[2].content as Array<{ is_error?: boolean }>)[0].is_error, true);
});

await ok('the prompt: unchanged for everyone else, and with the two rules for a business that books in the chat', () => {
  const base = { settings, services, tenantId: T, appUrl: 'https://x' };
  const plain = buildSystemPrompt(base);
  assert.ok(plain.includes(`3. כשלקוחה רוצה לקבוע תור, או שואלת על זמינות/תורים, הפני אותה לקישור הקביעה: https://x/book?t=${T}`));
  assert.ok(plain.endsWith('6. כדי לקבוע תור — תמיד הפני לקישור הקביעה.'));
  assert.ok(!plain.includes('find_free_times'));
  assert.equal(buildSystemPrompt({ ...base, chatBooking: null }), plain);
  const chat = buildSystemPrompt({ ...base, chatBooking: { todayLine: 'היום יום ראשון, 29 בנובמבר 2026 (2026-11-29), השעה עכשיו 08:00.', clientLine: 'מי שכותבת: דנה כהן, לקוחה מוכרת של העסק.' } });
  assert.ok(chat.includes('(2026-11-29)') && chat.includes('דנה כהן'));
  assert.ok(chat.includes('find_free_times') && chat.includes('book_time'));
  assert.ok(chat.includes('לעולם אל תציעי יום או שעה שהכלי לא החזיר'));
  assert.ok(chat.includes(`https://x/book?t=${T}`), 'the link is still the way out');
  assert.ok(!chat.includes('6. כדי לקבוע תור — תמיד הפני לקישור הקביעה.'));
});

await ok('wiring: behind the gate, through the two public doors, and her replies still wait for her', () => {
  const route = fs.readFileSync('app/api/whatsapp-webhook/route.js', 'utf8');
  const gateAt = route.indexOf('if (chatBookingOn(settings)) {'), callAt = route.indexOf('await chatBookingReply(');
  assert.ok(gateAt > 0 && callAt > gateAt, 'the bot that books is only reached through the gate');
  assert.ok(route.indexOf('const systemPrompt = buildSystemPrompt({ settings, services, tenantId, appUrl: APP_URL });') > callAt, 'and the old answer is still below it');
  assert.ok(route.includes('type: "ai_agent_reply"'));
  // ai_agent_reply is not a type that sends itself: the bot's words wait in her queue until she sends them.
  const wa = fs.readFileSync('lib/whatsapp.js', 'utf8');
  const utility = /const UTILITY_TYPES = new Set\(\[([^\]]*)\]\)/.exec(wa);
  assert.ok(utility && !utility[1].includes('ai_agent_reply'));
  const wiring = fs.readFileSync('app/api/whatsapp-webhook/chatBooking.js', 'utf8');
  assert.ok(wiring.includes('import { GET as availabilityGET } from "../availability/route";'));
  assert.ok(wiring.includes('import { POST as bookPOST } from "../book-appointment/route";'));
  assert.ok(!/from\("appointments"\)\s*\.insert|\.from\("appointments"\)\.(insert|update|delete)/.test(wiring), 'the bot never writes an appointment itself');
  assert.ok(!/from\(["']appointments["']\)\.(insert|update|delete|upsert)/.test(fs.readFileSync('lib/waBooking/agent.js', 'utf8')));
  // Nothing about it is shown anywhere in the product while it is not on for everyone.
  for (const f of ['app/beautyos.jsx', 'app/screens/SettingsScreen.jsx', 'app/LandingPage.jsx']) assert.ok(!fs.readFileSync(f, 'utf8').includes('wa_chat_booking'), f);
});

console.log(`wa chat booking: ${n} ok`);
