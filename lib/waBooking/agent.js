// lib/waBooking/agent.js
//
// The WhatsApp bot that books in the conversation: it offers free times and, when the client picks one, books it.
//
// ── The one rule ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// The model never decides what is free and never writes to the calendar. It has two tools and nothing else:
//
//   find_free_times   asks THIS code for times; the answer comes from her real calendar (lib/waBooking/slots.js)
//   book_time         asks THIS code to book; the booking goes through the same door as her booking page
//                     (/api/book-appointment), which checks her hours, the notice, double booking, her terms, her
//                     cancellation policy - everything - again, at that moment
//
// So a wrong sentence from the model can cost a wrong sentence, never a wrong appointment: a time it invents is refused
// by the door, a treatment it invents is refused here, and the phone number it books for is the sender's, which it is never
// asked for and cannot change. One booking per run, and a daily ceiling per sender in the caller.
//
// No database, no network, no SDK import: the model call and both doors are passed in (`create`, `doors`), which is what
// lets test-wa-chat-booking.ts play whole conversations with a scripted model and a fake calendar.
import { chatSlots, parseTime, slotLabel, PARTS_OF_DAY } from './slots.js';

export const MAX_STEPS = 4;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The two tools, for one business: the treatment is one of HER active services by name, nothing else is accepted. */
export function chatBookingTools(services) {
  const names = [...new Set((services || []).map((s) => String(s?.name || '').trim()).filter(Boolean))];
  if (!names.length) return []; // nothing to book: the bot answers as it always did
  return [
    {
      name: 'find_free_times',
      description: 'מחזיר זמנים פנויים אמיתיים מהיומן של העסק לטיפול מסוים. חובה לקרוא לכלי הזה לפני שמציעים ללקוחה שעה כלשהי, ולהציע רק זמנים שהוא החזיר.',
      input_schema: {
        type: 'object',
        properties: {
          service: { type: 'string', enum: names, description: 'שם הטיפול, בדיוק כפי שהוא ברשימת השירותים' },
          from_date: { type: 'string', description: 'התאריך הראשון לחיפוש בפורמט YYYY-MM-DD, או מחרוזת ריקה כדי לחפש מהיום' },
          part_of_day: { type: 'string', enum: PARTS_OF_DAY, description: 'any, או morning (עד 12:00), afternoon (12:00 עד 16:00), evening (מ-16:00)' },
        },
        required: ['service', 'from_date', 'part_of_day'],
        additionalProperties: false,
      },
    },
    {
      name: 'book_time',
      description: 'קובע תור ביומן. לקרוא רק אחרי שהלקוחה בחרה במפורש זמן אחד מתוך מה ש-find_free_times החזיר בשיחה הזאת.',
      input_schema: {
        type: 'object',
        properties: {
          service: { type: 'string', enum: names, description: 'שם הטיפול, בדיוק כפי שהוא ברשימת השירותים' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          time: { type: 'string', description: 'HH:MM בשעון 24 שעות' },
          client_name: { type: 'string', description: 'שם הלקוחה כפי שהיא אמרה בשיחה, או מחרוזת ריקה כשהיא לקוחה מוכרת' },
        },
        required: ['service', 'date', 'time', 'client_name'],
        additionalProperties: false,
      },
    },
  ];
}

/**
 * Runs the tools for one inbound message.
 *
 * @param {object} c
 * @param {object} c.settings
 * @param {Array<{name: string, duration?: number, price?: number, buffer_minutes?: number}>} c.services  her ACTIVE services
 * @param {string} c.tenantId
 * @param {string} c.phone           the sender's phone: the only phone a booking is ever made for
 * @param {string} [c.knownName]     her name on the client card, when the phone is a known client
 * @param {number|null} [c.preferMinute]  the time of day she usually comes
 * @param {string} c.bookUrl
 * @param {Date} c.now
 * @param {string} c.today
 * @param {{busy: () => Promise<Array<{date: string, start: number, end: number}>>, book: (payload: object) => Promise<{status: number, body: any}>, mayBook?: () => boolean}} c.doors
 * @returns {{run: (name: string, input: any) => Promise<object>, booked: () => (null | {service: string, date: string, minute: number, label: string})}}
 */
export function chatBookingExecutor(c) {
  let booked = null;
  const serviceOf = (name) => (c.services || []).find((s) => String(s?.name || '').trim() === String(name || '').trim()) || null;
  const needsPage = (why) => ({ ok: false, reason: 'needs_booking_page', message: why, booking_link: c.bookUrl });

  async function find(input) {
    const service = serviceOf(input?.service);
    if (!service) return { ok: false, reason: 'unknown_service', services: (c.services || []).map((s) => s.name) };
    const part = PARTS_OF_DAY.includes(input?.part_of_day) ? input.part_of_day : 'any';
    const from = ISO.test(String(input?.from_date || '')) ? input.from_date : c.today;
    let busy;
    try { busy = await c.doors.busy(); } catch { return needsPage('היומן לא נטען כרגע'); }
    const times = chatSlots({ settings: c.settings, service, busy, now: c.now, today: c.today, from, part, preferMinute: c.preferMinute ?? null });
    if (!times.length) return { ok: true, times: [], note: 'אין זמן פנוי בטווח הזה. אפשר לחפש מתאריך מאוחר יותר או בחלק אחר של היום.' };
    return { ok: true, service: service.name, times: times.map((t) => ({ date: t.date, time: t.time, label: t.label })) };
  }

  async function book(input) {
    if (booked) return { ok: false, reason: 'already_booked_in_this_message', label: booked.label };
    const service = serviceOf(input?.service);
    if (!service) return { ok: false, reason: 'unknown_service', services: (c.services || []).map((s) => s.name) };
    const minute = parseTime(input?.time);
    if (!ISO.test(String(input?.date || '')) || minute === null) return { ok: false, reason: 'bad_date_or_time' };
    const name = String(c.knownName || input?.client_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) return { ok: false, reason: 'need_client_name', message: 'שאלי אותה איך קוראים לה, ואז קבעי.' };
    if (c.doors.mayBook && !c.doors.mayBook()) return needsPage('נקבעו כבר תורים מהשיחה הזאת היום');
    let res;
    try {
      res = await c.doors.book({ tenantId: c.tenantId, name, phone: c.phone, service: service.name, date: input.date, startMinute: minute, duration: service.duration, price: service.price, src: 'whatsapp_chat' });
    } catch { return needsPage('הקביעה לא הצליחה כרגע'); }
    const body = res?.body || {};
    if (res?.status >= 200 && res.status < 300 && body.success === true) {
      booked = { service: service.name, date: input.date, minute, label: slotLabel(input.date, minute) };
      return { ok: true, booked: booked.label, service: service.name };
    }
    // The slot went in the meantime: the model looks again and offers others.
    if (body.code === 'slot_taken') return { ok: false, reason: 'time_no_longer_free', message: String(body.error || '') };
    // Her terms, her cancellation policy, a card, an intake form, a closed business: all of these are answered on her page.
    return needsPage(String(body.error || 'את התור הזה צריך להשלים בעמוד הקביעה'));
  }

  return {
    run: (name, input) => (name === 'find_free_times' ? find(input) : name === 'book_time' ? book(input) : Promise.resolve({ ok: false, reason: 'unknown_tool' })),
    booked: () => booked,
  };
}

/**
 * The conversation turn: the model, its tool calls, its final words.
 *
 * @param {object} p
 * @param {(params: object) => Promise<{stop_reason: string, content: Array<any>}>} p.create  one model call (the caller wraps the SDK and the spend guard)
 * @param {object} p.params      model, max_tokens, system, output_config... everything but messages and tools
 * @param {Array<{role: string, content: any}>} p.messages
 * @param {Array<object>} p.tools
 * @param {(name: string, input: any) => Promise<object>} p.run
 * @returns {Promise<{text: string, steps: number, stopped: string}>}  text is '' when there is nothing safe to send
 */
export async function runChatBooking({ create, params, messages, tools, run, maxSteps = MAX_STEPS }) {
  const convo = [...messages];
  for (let step = 1; step <= maxSteps; step++) {
    const res = await create({ ...params, tools, messages: convo });
    const stop = res?.stop_reason || '';
    // A refusal can cut a tool call off mid-input, and a reply cut at max_tokens is half a sentence: neither is sent or run.
    if (stop === 'refusal' || stop === 'max_tokens') return { text: '', steps: step, stopped: stop };
    const calls = (res?.content || []).filter((b) => b?.type === 'tool_use');
    if (!calls.length) {
      const text = (res?.content || []).map((b) => (b?.type === 'text' ? b.text : '')).filter(Boolean).join('\n').trim();
      return { text, steps: step, stopped: stop || 'end_turn' };
    }
    convo.push({ role: 'assistant', content: res.content });
    const results = [];
    for (const call of calls) {
      let result;
      try { result = await run(call.name, call.input && typeof call.input === 'object' ? call.input : {}); }
      catch { result = { ok: false, reason: 'tool_failed' }; }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result), ...(result && result.ok === false && result.reason === 'tool_failed' ? { is_error: true } : {}) });
    }
    convo.push({ role: 'user', content: results });
  }
  // Out of steps while still calling tools: say nothing rather than send a sentence that was never finished.
  return { text: '', steps: maxSteps, stopped: 'max_steps' };
}
