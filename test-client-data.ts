// Client data export and erasure (lib/clientData.ts + the two routes): scoped to one business, honest about what it did, and the
// accounting records stay without her identity. The fake database uses the REAL column names (whatsapp_messages.recipient_phone, not
// `phone`): a fake with the wrong column once let an erase that did nothing pass these tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { exportClientData, exportToCsv, eraseClientData, phoneVariants, isTableMissing, isColumnMissing, ANONYMOUS_NAME_HE } from './lib/clientData.ts';

type Row = Record<string, unknown>;
// Columns each table really has; a query on any other column answers 42703 like Postgres.
const COLUMNS: Record<string, string[]> = {
  clients: ['id', 'tenant_id', 'name', 'phone', 'notes', 'allergies'],
  appointments: ['id', 'tenant_id', 'client_id', 'name', 'client_phone', 'note', 'date'],
  receipts: ['id', 'tenant_id', 'client_id', 'client_name', 'amount', 'note', 'created_at'],
  receipt_voids: ['id', 'tenant_id', 'receipt_id', 'reason'],
  forms: ['id', 'tenant_id', 'client_id', 'form_type', 'answers', 'sign_token'],
  skin_scans: ['id', 'tenant_id', 'client_id', 'score'],
  client_photos: ['id', 'tenant_id', 'client_id', 'path'],
  packages: ['id', 'tenant_id', 'client_id', 'client_name', 'total_sessions'],
  reviews: ['id', 'tenant_id', 'client_id'],
  auto_reminders_log: ['id', 'tenant_id', 'client_id'],
  leads: ['id', 'tenant_id', 'client_id', 'name', 'phone', 'email'],
  slot_offers: ['id', 'tenant_id', 'client_id', 'phone'],
  client_pages: ['id', 'tenant_id', 'client_id', 'token_id'],
  owner_notifications: ['id', 'tenant_id', 'appointment_id', 'body', 'kind', 'title'],
  visit_feedback: ['id', 'tenant_id', 'appointment_id', 'client_id', 'client_name', 'mood', 'body'],
  whatsapp_messages: ['id', 'tenant_id', 'recipient_phone', 'recipient_name', 'message_body'],
  waitlist: ['id', 'tenant_id', 'phone', 'client_name'],
  whatsapp_inbound: ['id', 'tenant_id', 'phone', 'body', 'source', 'created_at'],
  grow_payments: ['id', 'tenant_id', 'client_id', 'client_name'],
  client_memberships: ['id', 'tenant_id', 'client_id', 'client_name', 'client_phone', 'status', 'cancelled_by', 'cancelled_at', 'token_id', 'process_id', 'next_retry_on', 'charge_lock_at', 'link_id'],
  grow_card_tokens: ['id', 'tenant_id', 'client_id', 'revoked_at', 'token_ref'],
  membership_redemptions: ['id', 'tenant_id', 'client_id', 'membership_id'],
  treatment_results: ['id', 'tenant_id', 'client_id', 'before_url', 'after_url'],
  follow_ups: ['id', 'tenant_id', 'client_id', 'lead_id', 'phone', 'name', 'kind'],
};
function fakeDb(tables: Record<string, Row[]>, opts: { missingTables?: string[]; failDelete?: string[]; files?: Record<string, Array<{ name: string; id: string | null }>>; wrongColumn?: Record<string, string> } = {}) {
  const removed: string[] = [];
  const db = {
    tables, removed,
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const cols: string[] = [];
      let mode: 'select' | 'delete' | 'update' = 'select';
      let patch: Row = {};
      const use = (c: string) => { cols.push(c); };
      const api: any = {
        select() { return api; },
        delete() { mode = 'delete'; return api; },
        update(p: Row) { mode = 'update'; patch = p; Object.keys(p).forEach(use); return api; },
        eq(c: string, v: unknown) { use(c); filters.push((r) => r[c] === v); return api; },
        neq(c: string, v: unknown) { use(c); filters.push((r) => r[c] !== v); return api; },
        is(c: string, v: unknown) { use(c); filters.push((r) => (v === null ? r[c] === null || r[c] === undefined : r[c] === v)); return api; },
        in(c: string, vs: unknown[]) { use(c); filters.push((r) => vs.includes(r[c])); return api; },
        or(expr: string) {
          // "message_body.ilike.%050...%,message_body.ilike.%+972...%"
          const parts = expr.split(',').map((p) => p.match(/^(\w+)\.ilike\.%(.*)%$/)).filter(Boolean) as RegExpMatchArray[];
          parts.forEach((m) => use(m[1]));
          filters.push((r) => parts.some((m) => String(r[m[1]] ?? '').includes(m[2])));
          return api;
        },
        async maybeSingle() { const r = await run(); return { data: (r.data as Row[])?.[0] ?? null, error: r.error }; },
        then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) { return run().then(res, rej); },
      };
      async function run(): Promise<{ data: Row[] | null; error: { code: string; message?: string } | null }> {
        if (opts.missingTables?.includes(table)) return { data: null, error: { code: '42P01' } };
        const known = COLUMNS[table] || [];
        if (opts.wrongColumn?.[table]) cols.push(opts.wrongColumn[table]);
        const bad = cols.find((c) => !known.includes(c));
        if (bad) return { data: null, error: { code: '42703', message: `column ${bad} does not exist` } };
        const all = tables[table] || [];
        const hit = all.filter((r) => filters.every((f) => f(r)));
        if (mode === 'delete') {
          if (opts.failDelete?.includes(table)) return { data: null, error: { code: '23503' } };
          tables[table] = all.filter((r) => !hit.includes(r));
          return { data: hit.map((r) => ({ id: r.id })), error: null };
        }
        if (mode === 'update') { for (const r of hit) Object.assign(r, patch); return { data: hit.map((r) => ({ id: r.id })), error: null }; }
        return { data: hit.map((r) => ({ ...r })), error: null };
      }
      return api;
    },
    storage: {
      from: () => ({
        async list(folder: string, o: { limit: number; offset: number }) { const all = opts.files?.[folder] || []; return { data: all.slice(o.offset, o.offset + o.limit), error: null }; },
        async remove(paths: string[]) { removed.push(...paths); return { error: null }; },
      }),
    },
  };
  return db;
}

const T = 't1', OTHER = 't2';
const seed = () => ({
  clients: [
    { id: 'c1', tenant_id: T, name: 'דנה', phone: '0501234567', notes: 'אלרגית ללק' },
    { id: 'c2', tenant_id: T, name: 'רחל', phone: '0507654321' },
    { id: 'c1', tenant_id: OTHER, name: 'אחרת', phone: '0521111111' }, // same id in another business: must never be touched
  ],
  appointments: [
    { id: 'a1', tenant_id: T, client_id: 'c1', name: 'דנה', client_phone: '0501234567', note: 'רגישה', date: '2026-10-01' },
    { id: 'a2', tenant_id: T, client_id: 'c2', name: 'רחל', client_phone: '0507654321', date: '2026-10-02' },
    { id: 'a3', tenant_id: OTHER, client_id: 'c1', name: 'אחרת', date: '2026-10-03' },
    { id: 'a4', tenant_id: T, client_id: null, name: 'דנה', client_phone: '050-123-4567', date: '2026-09-01' }, // an old online booking with no link to her card
  ],
  receipts: [
    { id: 'r1', tenant_id: T, client_id: 'c1', client_name: 'דנה', amount: 250, note: 'שולם במזומן, דנה', created_at: '2026-10-01' },
    { id: 'r2', tenant_id: T, client_id: 'c2', client_name: 'רחל', amount: 100, created_at: '2026-10-02' },
  ],
  receipt_voids: [{ id: 'v1', tenant_id: T, receipt_id: 'r1', reason: 'טעות' }],
  forms: [
    { id: 'f1', tenant_id: T, client_id: 'c1', form_type: 'general', answers: { x: 1 }, sign_token: 'SECRET-TOKEN' },
    { id: 'f2', tenant_id: T, client_id: 'c2', form_type: 'general' },
  ],
  skin_scans: [{ id: 's1', tenant_id: T, client_id: 'c1', score: 80 }],
  client_photos: [{ id: 'p1', tenant_id: T, client_id: 'c1', path: `${T}/clients/c1/a.jpg` }],
  packages: [{ id: 'k1', tenant_id: T, client_id: 'c1', client_name: 'דנה', total_sessions: 5 }],
  reviews: [], auto_reminders_log: [{ id: 'l1', tenant_id: T, client_id: 'c1' }],
  leads: [
    { id: 'ld1', tenant_id: T, client_id: 'c1', name: 'דנה', phone: '0501234567', email: 'dana@example.com' },
    { id: 'ld2', tenant_id: T, client_id: null, name: 'דנה (פנייה ישנה)', phone: '972501234567' },
    { id: 'ld3', tenant_id: T, client_id: null, name: 'אחרת', phone: '0529999999' },
  ],
  slot_offers: [{ id: 'so1', tenant_id: T, client_id: 'c1', phone: '0501234567' }],
  follow_ups: [{ id: 'fu1', tenant_id: T, client_id: null, lead_id: null, phone: '0501234567', name: 'דנה', kind: 'missed_call' }],
  client_pages: [{ id: 'cp1', tenant_id: T, client_id: 'c1', token_id: 'x'.repeat(22) }],
  owner_notifications: [
    { id: 'n1', tenant_id: T, appointment_id: 'a1', body: 'דנה · 0501234567' },
    { id: 'n2', tenant_id: T, appointment_id: 'a2', body: 'רחל' },
  ],
  whatsapp_messages: [
    { id: 'm1', tenant_id: T, recipient_phone: '972501234567', recipient_name: 'דנה', message_body: 'שלום דנה' },
    { id: 'm2', tenant_id: T, recipient_phone: '972507654321', recipient_name: 'רחל', message_body: 'היי רחל' },
    { id: 'm3', tenant_id: OTHER, recipient_phone: '972501234567', message_body: 'אצל עסק אחר' },
    { id: 'm4', tenant_id: T, recipient_phone: '972500000000', recipient_name: 'הבעלים', message_body: 'תור חדש · דנה · 0501234567' }, // the owner's copy: addressed to HER
  ],
  waitlist: [{ id: 'w1', tenant_id: T, phone: '0501234567', client_name: 'דנה' }],
  // what she wrote on WhatsApp goes with her (2026-12-27 audit); another client's message stays
  whatsapp_inbound: [{ id: 'in1', tenant_id: T, phone: '0501234567', body: 'אני בהריון, זה בסדר?', source: 'greenapi', created_at: '2026-12-01' }, { id: 'in2', tenant_id: T, phone: '0529999999', body: 'שלום', source: 'greenapi', created_at: '2026-12-01' }],
  grow_payments: [{ id: 'g1', tenant_id: T, client_id: 'c1', client_name: 'דנה' }],
  // her before/after results (MD-13): one still private, one published (public URL); another client's; one never linked
  treatment_results: [
    { id: 'tr1', tenant_id: T, client_id: 'c1', before_url: `${T}/results/before_a.jpg`, after_url: `https://p.supabase.co/storage/v1/object/public/community-images/${T}/results/after_a.jpg` },
    { id: 'tr2', tenant_id: T, client_id: 'c2', before_url: null, after_url: `${T}/results/after_b.jpg` },
    { id: 'tr3', tenant_id: T, client_id: null, before_url: null, after_url: `${T}/results/after_c.jpg` },
  ],
}) as Record<string, Row[]>;

// phone shapes and error classification
assert.deepEqual(phoneVariants('050-123-4567').sort(), ['+972501234567', '0501234567', '050-123-4567', '050-1234567', '972501234567'].sort());
assert.deepEqual(phoneVariants('abc'), []);
assert.ok(phoneVariants('0501234567').includes('050-1234567'), 'the dashed form the old bookings stored');
assert.ok(isTableMissing({ code: '42P01' }) && isTableMissing({ code: 'PGRST205' }) && !isTableMissing({ code: '42703' }), 'only a missing TABLE is skippable');
assert.ok(isColumnMissing({ code: '42703' }) && isColumnMissing({ code: 'PGRST204' }) && !isColumnMissing({ code: '42P01' }), 'a missing COLUMN is its own, serious, case');

// ── export ──
{
  const db = fakeDb(seed());
  const r = await exportClientData(db as never, T, 'c1');
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal((r.data.client as Row).name, 'דנה');
    assert.equal(r.data.sections.appointments.length, 1);
    assert.equal(r.data.sections.payments.length, 1);
    assert.equal(r.data.sections.payment_cancellations.length, 1);
    assert.equal(r.data.sections.whatsapp_messages.length, 1, 'her messages (matched on recipient_phone), not another business\'s message to the same number');
    assert.equal(r.data.sections.whatsapp_messages[0].message_body, 'שלום דנה');
    assert.equal(r.data.sections.messages_to_owner_about_her.length, 1, 'the owner\'s copies that quote her phone are included');
    assert.equal(r.data.sections.owner_notifications.length, 1, 'the owner notification about her booking');
    assert.equal(r.data.sections.leads.length, 1, 'her converted lead');
    assert.equal(r.data.sections.leads_by_phone.length, 2, 'leads by phone, in any shape');
    assert.equal(r.data.sections.slot_offers.length, 1);
    assert.equal(r.data.sections.waitlist.length, 1);
    assert.ok(!('sign_token' in r.data.sections.forms[0]) && !JSON.stringify(r.data).includes('SECRET-TOKEN'), 'secret-like fields are never exported');
    assert.ok(!JSON.stringify(r.data).includes('אחרת'), 'nothing from another business');
    assert.equal(r.data.sections.before_after_results.length, 1, 'her linked before/after result is in her copy');
    assert.ok(r.data.notes.some((n) => n.startsWith('treatment_results')), 'it says plainly that results never linked to her card are not included');
    const csv = exportToCsv(r.data);
    assert.ok(csv.startsWith('﻿') && csv.includes('תורים (1)') && csv.includes('תשלומים (1)') && csv.includes('250'));
  }
  const missing = await exportClientData(db as never, T, 'nope');
  assert.ok(!missing.ok && missing.status === 404);
  const wrongBusiness = await exportClientData(db as never, 't3', 'c1');
  assert.ok(!wrongBusiness.ok && wrongBusiness.status === 404, 'a business cannot read a client that is not hers');
}
{
  const db = fakeDb({ clients: [{ id: 'c9', tenant_id: T, name: '=HYPERLINK("http://x")', phone: '' }] });
  const r = await exportClientData(db as never, T, 'c9');
  assert.ok(r.ok && exportToCsv(r.data).includes(`"'=HYPERLINK(""http://x"")"`), 'formulas in a name are neutralised in the CSV');
}

// ── erase ──
{
  const data = seed();
  const files = { [`${T}/clients/c1`]: [{ name: 'a.jpg', id: 'x1' }, { name: 'scans', id: null }], [`${T}/clients/c1/scans`]: [{ name: 's1.jpg', id: 'x2' }] };
  const db = fakeDb(data, { files });
  const r = await eraseClientData(db as never, T, 'c1');
  assert.ok(r.ok, JSON.stringify(r.steps));
  assert.ok(!data.clients.some((c) => c.id === 'c1' && c.tenant_id === T), 'her card is gone');
  assert.ok(data.clients.some((c) => c.id === 'c1' && c.tenant_id === OTHER), 'the other business\'s client with the same id is untouched');
  assert.ok(data.clients.some((c) => c.id === 'c2'));
  assert.equal(data.forms.filter((f) => f.client_id === 'c1').length, 0);
  assert.equal(data.forms.filter((f) => f.client_id === 'c2').length, 1);
  assert.equal(data.skin_scans.length, 0); assert.equal(data.client_photos.length, 0); assert.equal(data.auto_reminders_log.length, 0);
  assert.deepEqual(data.whatsapp_messages.map((m) => m.id).sort(), ['m2', 'm3'], 'her messages AND the owner\'s copy quoting her are gone; another client\'s and another business\'s stay');
  assert.equal(data.waitlist.length, 0);
  assert.deepEqual(data.whatsapp_inbound.map((m) => m.id), ['in2'], 'her WhatsApp messages are erased, another client\'s stay');
  assert.deepEqual(data.leads.map((l) => l.id), ['ld3'], 'her lead (linked and by phone) is gone; an unrelated lead stays');
  assert.equal(data.slot_offers.length, 0);
  assert.deepEqual(data.owner_notifications.map((n) => n.id), ['n2'], 'the owner notifications about her bookings are gone');
  assert.deepEqual(db.removed.sort(), [`${T}/clients/c1/a.jpg`, `${T}/clients/c1/scans/s1.jpg`, `${T}/results/after_a.jpg`, `${T}/results/before_a.jpg`].sort(), 'her files, including those in a sub-folder, and her result photos (private and published), and nothing else');
  assert.deepEqual(data.treatment_results.map((x) => x.id), ['tr2', 'tr3'], 'her results are gone; another client\'s and an unlinked one stay');
  const a1 = data.appointments.find((a) => a.id === 'a1')!;
  assert.equal(a1.name, ANONYMOUS_NAME_HE); assert.equal(a1.client_phone, null); assert.equal(a1.note, null); assert.equal(a1.client_id, null); assert.equal(a1.date, '2026-10-01');
  const a4 = data.appointments.find((a) => a.id === 'a4')!;
  assert.equal(a4.name, ANONYMOUS_NAME_HE); assert.equal(a4.client_phone, null, 'an old booking that was never linked to her card is anonymised by phone');
  const r1 = data.receipts.find((x) => x.id === 'r1')!;
  assert.equal(r1.amount, 250, 'the amount is kept'); assert.equal(r1.client_name, ANONYMOUS_NAME_HE); assert.equal(r1.client_id, null); assert.equal(r1.note, null, 'the free-text note can carry her name');
  assert.equal(data.receipts.find((x) => x.id === 'r2')!.client_name, 'רחל');
  assert.equal(data.packages[0].client_name, ANONYMOUS_NAME_HE);
  assert.equal(data.grow_payments[0].client_name, ANONYMOUS_NAME_HE, 'card payments through Grow lose her name too');
  assert.equal(data.appointments.find((a) => a.id === 'a3')!.name, 'אחרת', 'another business\'s appointment untouched');
  assert.ok(r.steps.some((s) => s.table === 'treatment_results' && s.action === 'deleted' && s.count === 1 && /not covered/.test(s.note || '')), 'her results are deleted, and results never linked to her card are reported as NOT covered');
  assert.ok(r.steps.some((s) => s.table === 'result photos' && s.action === 'deleted' && s.count === 2));
  const again = await eraseClientData(db as never, T, 'c1');
  assert.ok(!again.ok && again.error === 'not found');
}
// a COLUMN that does not exist is a failure, not a skip: the card must survive (this is what hid the message-log bug)
{
  const data = seed();
  const r = await eraseClientData(fakeDb(data, { wrongColumn: { whatsapp_messages: 'phone' } }) as never, T, 'c1');
  assert.ok(!r.ok, 'a wrong column must not be reported as success');
  assert.ok(data.clients.some((c) => c.id === 'c1' && c.tenant_id === T), 'the card is kept');
  assert.ok(r.steps.some((s) => s.action === 'failed' && s.note === 'column missing'));
}
// a step that fails keeps the card, so it can be run again
{
  const data = seed();
  const r = await eraseClientData(fakeDb(data, { failDelete: ['forms'] }) as never, T, 'c1');
  assert.ok(!r.ok && data.clients.some((c) => c.id === 'c1' && c.tenant_id === T));
  assert.ok(r.steps.some((s) => s.table === 'forms' && s.action === 'failed'));
}
// a TABLE this install does not have is skipped, not a failure
{
  const data = seed();
  const r = await eraseClientData(fakeDb(data, { missingTables: ['slot_offers', 'auto_reminders_log', 'waitlist'] }) as never, T, 'c1');
  assert.ok(r.ok, JSON.stringify(r.steps));
  assert.ok(r.steps.filter((s) => s.action === 'skipped' && /table not on this install/.test(s.note || '')).length >= 3);
}
// two cards with the same phone: the phone-based deletes do not run, so the other card's messages survive
{
  const data = seed();
  data.clients.push({ id: 'c3', tenant_id: T, name: 'דנה (כפולה)', phone: '972501234567' });
  const r = await eraseClientData(fakeDb(data) as never, T, 'c1');
  assert.ok(r.ok);
  assert.ok(data.whatsapp_messages.some((m) => m.id === 'm1'), 'a phone two cards share is not erased by phone');
  assert.ok(r.steps.some((s) => s.table === 'phone-based tables' && s.action === 'skipped'));
}
// more files than one page, and unknown client
{
  const many = Array.from({ length: 250 }, (_, i) => ({ name: `f${i}.jpg`, id: `id${i}` }));
  const db = fakeDb(seed(), { files: { [`${T}/clients/c1`]: many } });
  assert.ok((await eraseClientData(db as never, T, 'c1')).ok);
  assert.equal(db.removed.filter((p) => p.includes('/clients/')).length, 250, 'every file is removed, not just the first page');
  const data = seed(); const before = JSON.stringify(data);
  const r = await eraseClientData(fakeDb(data) as never, T, 'zzz');
  assert.ok(!r.ok && JSON.stringify(data) === before);
}

// her private notes ("איך היה?"): gone by card AND by appointment, with the owner notifications that quoted them
{
  const data = seed();
  data.visit_feedback = [
    { id: 'vf1', tenant_id: T, appointment_id: 'a1', client_id: 'c1', client_name: 'דנה', mood: 'unhappy', body: 'הצבע לא יצא טוב' },
    { id: 'vf2', tenant_id: T, appointment_id: 'a4', client_id: null, client_name: 'דנה', mood: 'unhappy', body: 'חיכיתי חצי שעה' }, // by appointment only
    { id: 'vf3', tenant_id: T, appointment_id: 'a2', client_id: 'c2', client_name: 'רחל', mood: 'unhappy', body: 'של רחל' },
    { id: 'vf4', tenant_id: OTHER, appointment_id: 'a3', client_id: 'c1', client_name: 'אחרת', mood: 'happy', body: null },
  ];
  data.owner_notifications.push(
    { id: 'n3', tenant_id: T, appointment_id: 'a4', kind: 'visit_feedback', title: 'דנה כתבה לך משהו פרטי', body: 'חיכיתי חצי שעה' },
    { id: 'n4', tenant_id: T, appointment_id: null, kind: 'visit_feedback', title: 'דנה כתבה לך משהו פרטי', body: 'הצבע לא יצא טוב' }, // sent before notifications carried the appointment
    { id: 'n5', tenant_id: T, appointment_id: null, kind: 'visit_feedback', title: 'רחל כתבה לך משהו פרטי', body: 'של רחל' },
  );
  const r = await eraseClientData(fakeDb(data) as never, T, 'c1');
  assert.ok(r.ok, JSON.stringify(r.steps));
  assert.deepEqual(data.visit_feedback.map((f) => f.id).sort(), ['vf3', 'vf4'], 'her notes (by card and by appointment) are gone; another client and another business stay');
  const left = JSON.stringify([data.visit_feedback, data.owner_notifications]);
  for (const s of ['הצבע לא יצא טוב', 'חיכיתי חצי שעה', 'דנה כתבה']) assert.ok(!left.includes(s), `nothing left quotes her: ${s}`);
  assert.deepEqual(data.owner_notifications.map((n) => n.id).sort(), ['n2', 'n5'], 'the notifications quoting her notes are gone, another client\'s stays');
  // what /api/reviews/summary reads (visit_feedback by tenant, unhappy) can no longer return her name or words
  const fbAfter = (data.visit_feedback || []).filter((f) => f.tenant_id === T && f.mood === 'unhappy');
  assert.ok(!fbAfter.some((f) => f.client_name === 'דנה'));
}
// before add_visit_feedback runs: the table is missing, and deletion still succeeds
{
  const data = seed();
  const r = await eraseClientData(fakeDb(data, { missingTables: ['visit_feedback'] }) as never, T, 'c1');
  assert.ok(r.ok, JSON.stringify(r.steps));
  assert.ok(!data.clients.some((c) => c.id === 'c1' && c.tenant_id === T));
  assert.ok(r.steps.some((s) => s.table === 'visit_feedback' && s.action === 'skipped'));
}
// a failed note cleanup is a failed deletion: the card is kept
{
  const data = seed();
  data.visit_feedback = [{ id: 'vf1', tenant_id: T, appointment_id: 'a1', client_id: 'c1', client_name: 'דנה', mood: 'unhappy', body: 'x' }];
  const r = await eraseClientData(fakeDb(data, { failDelete: ['visit_feedback'] }) as never, T, 'c1');
  assert.ok(!r.ok && data.clients.some((c) => c.id === 'c1' && c.tenant_id === T));
  assert.ok(r.steps.some((s) => s.table.startsWith('visit_feedback') && s.action === 'failed'));
}
// the note on an UNLINKED booking: a failed delete stops everything before the booking loses its phone, and a retry finds it
{
  const data = seed();
  data.visit_feedback = [{ id: 'vf2', tenant_id: T, appointment_id: 'a4', client_id: null, client_name: 'דנה', mood: 'unhappy', body: 'חיכיתי חצי שעה' }];
  data.owner_notifications.push({ id: 'n4', tenant_id: T, appointment_id: null, kind: 'visit_feedback', title: 'דנה כתבה לך משהו פרטי', body: 'חיכיתי חצי שעה' });
  const before = JSON.stringify(data.appointments);
  const first = await eraseClientData(fakeDb(data, { failDelete: ['visit_feedback'] }) as never, T, 'c1');
  assert.ok(!first.ok, 'a failed note delete is a failed erasure');
  assert.equal(JSON.stringify(data.appointments), before, 'no appointment was anonymised: a4 keeps the phone a retry needs');
  assert.ok(data.clients.some((c) => c.id === 'c1' && c.tenant_id === T), 'the card is kept');
  assert.equal(data.visit_feedback.length, 1);
  const retry = await eraseClientData(fakeDb(data) as never, T, 'c1');
  assert.ok(retry.ok, JSON.stringify(retry.steps));
  const left = JSON.stringify([data.visit_feedback, data.owner_notifications, data.appointments.filter((a) => a.tenant_id === T)]);
  for (const s of ['חיכיתי חצי שעה', 'דנה כתבה', '"דנה"', '0501234567', '050-123-4567']) assert.ok(!left.includes(s), `nothing left after the retry: ${s}`);
}
assert.ok(fs.readFileSync('app/api/reviews/feedback/route.js', 'utf8').includes('appointmentId: appt.id'), 'a private-note notification carries its appointment, so deletion finds it');

// her client membership (lib/memberships.ts): billing stops, nothing of her stays, the public link and the saved card are dead
{
  const data = seed();
  const link = 'a'.repeat(48);
  data.client_memberships = [
    { id: 'mb1', tenant_id: T, client_id: 'c1', client_name: 'דנה', client_phone: '0501234567', status: 'active', token_id: 'tk1', process_id: 'proc1', link_id: link, next_retry_on: null },
    { id: 'mb2', tenant_id: T, client_id: 'c2', client_name: 'רחל', client_phone: '0507654321', status: 'active', token_id: 'tk2', link_id: 'b'.repeat(48) },
    { id: 'mb3', tenant_id: OTHER, client_id: 'c1', client_name: 'אחרת', status: 'active', token_id: 'tk3', link_id: 'c'.repeat(48) },
  ];
  data.grow_card_tokens = [
    { id: 'tk1', tenant_id: T, client_id: 'c1', token_ref: 'sealed', revoked_at: null },
    { id: 'tk2', tenant_id: T, client_id: 'c2', token_ref: 'sealed', revoked_at: null },
    { id: 'tk3', tenant_id: OTHER, client_id: 'c1', token_ref: 'sealed', revoked_at: null },
  ];
  data.membership_redemptions = [{ id: 'rd1', tenant_id: T, client_id: 'c1', membership_id: 'mb1' }];
  const r = await eraseClientData(fakeDb(data) as never, T, 'c1');
  assert.ok(r.ok, JSON.stringify(r));
  const m1 = data.client_memberships.find((m) => m.id === 'mb1')!;
  assert.equal(m1.status, 'cancelled', 'billing stops: the daily run charges only active / past-due memberships');
  assert.equal(m1.cancelled_by, 'erased');
  assert.equal(m1.client_id, null); assert.equal(m1.client_name, ANONYMOUS_NAME_HE); assert.equal(m1.client_phone, null);
  assert.equal(m1.token_id, null); assert.equal(m1.process_id, null);
  assert.notEqual(m1.link_id, link); assert.ok(!/^[0-9a-f]{48}$/.test(String(m1.link_id)), 'her old link can never match again');
  assert.ok(data.grow_card_tokens.find((t) => t.id === 'tk1')!.revoked_at, 'the card saved for it is revoked');
  assert.equal(data.grow_card_tokens.find((t) => t.id === 'tk1')!.client_id, null);
  assert.equal(data.membership_redemptions[0].client_id, null);
  assert.equal(data.client_memberships.find((m) => m.id === 'mb2')!.status, 'active', 'another client untouched');
  assert.equal(data.client_memberships.find((m) => m.id === 'mb3')!.client_name, 'אחרת', 'the same client id in another business untouched');
  assert.equal(data.grow_card_tokens.find((t) => t.id === 'tk3')!.revoked_at, null);
  assert.ok(!JSON.stringify(data.client_memberships.filter((m) => m.tenant_id === T && m.id === 'mb1')).includes('0501234567'));
  // before the migration: nothing to erase, and the card is still deleted
  const r2 = await eraseClientData(fakeDb(seed(), { missingTables: ['client_memberships'] }) as never, T, 'c1');
  assert.ok(r2.ok && r2.steps.some((x) => x.table === 'client_memberships' && x.action === 'skipped'));
  // a failure keeps the card so it can be run again
  const d3 = seed(); d3.client_memberships = [{ id: 'mb1', tenant_id: T, client_id: 'c1', status: 'active', link_id: link }];
  const r3 = await eraseClientData(fakeDb(d3, { wrongColumn: { client_memberships: 'nope' } }) as never, T, 'c1');
  assert.ok(!r3.ok && d3.clients.some((c) => c.id === 'c1' && c.tenant_id === T));
  const sql = fs.readFileSync('supabase/migrations/add_client_memberships_2026-11-11.sql', 'utf8');
  assert.ok(/create trigger client_memberships_on_client_delete after delete on public\.clients/.test(sql), 'any other deletion of a client card stops her membership too');
}

// ── the routes ──
const exp = fs.readFileSync('app/api/clients/export/route.ts', 'utf8');
const era = fs.readFileSync('app/api/clients/erase/route.ts', 'utf8');
for (const [name, src] of [['export', exp], ['erase', era]] as const) {
  assert.ok(src.includes("rpc('get_user_tenant_id')"), `${name}: the business comes from the session`);
  assert.ok(!/body\??\.(tenantId|tenant_id)/.test(src), `${name}: never from the request body`);
  assert.ok(src.includes('export async function POST') && !/export async function GET/.test(src), `${name}: POST only`);
  assert.ok(src.includes('checkTenantLimit'), `${name}: rate limited`);
}
assert.ok(era.includes('isDemoTenantId') && era.includes('confirmName'), 'erase: no demo, typed confirmation');
assert.ok(!era.includes('requireActiveTenant'), 'erase stays available to a business whose trial ended: honouring a deletion request is a legal duty');
assert.ok(!exp.includes('requireActiveTenant'), 'export is a read, so it stays open for a business on hold');
assert.ok(fs.readFileSync('app/beautyos.jsx', 'utf8').includes('<ClientPrivacyPanel'), 'the client card offers both');

console.log('client data: ok');
