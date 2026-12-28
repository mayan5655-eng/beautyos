// "סגירת יום" (lib/closeDay.js): one end-of-day sheet from what the dashboard holds.
import assert from 'node:assert/strict';
import { buildCloseDay, SERVICE_MESSAGE_TYPES } from './lib/closeDay.js';

const now = new Date(2026, 11, 28, 19, 0);
const endMinute = (a: { start_minute: number; duration: number }) => a.start_minute + a.duration;
const appointments = [
  { id: 'a1', date: '2026-12-28', start_minute: 600, duration: 60, price: 250, name: 'דנה', confirmation_status: 'confirmed' },
  { id: 'a2', date: '2026-12-28', start_minute: 720, duration: 60, price: 180, name: 'לאה', confirmation_status: 'confirmed' },
  { id: 'a3', date: '2026-12-29', start_minute: 600, duration: 60, price: 200, name: 'מיה', confirmation_status: 'confirmed' },
  { id: 'a4', date: '2026-12-29', start_minute: 720, duration: 60, price: 200, name: 'נועה', confirmation_status: 'pending' },
  { id: 'a5', date: '2026-12-29', start_minute: 800, duration: 60, price: 200, name: 'רות', confirmation_status: 'cancelled' },
  { id: 'a6', date: '2026-12-29', start_minute: 900, duration: 60, kind: 'personal', name: 'רואה חשבון' },
];
const liveReceipts = [{ appointment_id: 'a1', amount: 250, created_at: '2026-12-28T09:30:00Z', payment_method: 'מזומן' }];
const pending = [
  { status: 'pending_manual', message_type: 'reminder', recipient_name: 'נועה' },
  { status: 'pending_manual', message_type: 'lead_bulk', recipient_name: 'ליד' },
];
const log = [
  { status: 'sent', message_type: 'reminder', created_at: '2026-12-28T08:00:00Z' },
  { status: 'failed', message_type: 'booking_confirm', created_at: '2026-12-28T09:00:00Z' },
  { status: 'sent', message_type: 'invariants', created_at: '2026-12-28T09:00:00Z' },
  { status: 'sent', message_type: 'reminder', created_at: '2026-12-20T09:00:00Z' },
];
const d = buildCloseDay({ appointments, liveReceipts, pending, log, now, endMinute });
assert.equal(d.takings.total, 250);
assert.deepEqual(d.unpaid.map((a: { id: string }) => a.id), ['a2'], 'Lea has no payment recorded');
assert.equal(d.unpaidNames, 'לאה');
assert.equal(d.tomorrow.count, 2, 'cancelled and her own time are not counted');
assert.equal(d.tomorrow.confirmed, 1);
assert.equal(d.tomorrow.unconfirmedNames, 'נועה');
assert.equal(d.remindersWaiting, 1, 'a bulk lead message is not a reminder');
assert.deepEqual(d.messages, { sent: 1, waiting: 0, failed: 1 }, 'today only, clients only');
assert.equal(d.allClear, false);
assert.ok(SERVICE_MESSAGE_TYPES.has('reminder') && SERVICE_MESSAGE_TYPES.has('booking_confirm'));

const clear = buildCloseDay({ appointments: [], liveReceipts: [], pending: [], log: [], now, endMinute });
assert.equal(clear.allClear, true);
assert.equal(clear.tomorrow.count, 0);
console.log('12 checks passed');
