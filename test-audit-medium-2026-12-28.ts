// Medium findings of the 2026-12-27 audit, server side (AUDIT_FAILURES_KALMEA.md).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');

// the manual reminder reads a client's phone only inside her own business
assert.match(rd('app/api/send-reminder-manual/route.js'), /\.select\("phone"\)\s*\n\s*\.eq\("id", appt\.client_id\)[\s\S]{0,200}\.eq\("tenant_id", tenantId\)/);
// erasing a client removes what she wrote on WhatsApp
assert.match(rd('lib/clientData.ts'), /\['whatsapp_inbound', 'phone', 'whatsapp_inbound'\]/);
// the calendar feed never carries appointment notes to Google / Apple
assert.match(rd('app/api/calendar-feed/[token]/route.ts'), /details: undefined,/);
assert.doesNotMatch(rd('app/api/calendar-feed/[token]/route.ts'), /a\.notes/);
// bulk lead send: a cap per batch, a time limit, and no second copy of a message already waiting in her queue
const bulk = rd('app/api/leads/send-bulk/route.js');
assert.match(bulk, /const MAX_BULK = 200;/);
assert.match(bulk, /export const maxDuration = 60;/);
assert.match(bulk, /leadList\.length > MAX_BULK/);
assert.ok(bulk.indexOf('alreadyQueued.has(v)') < bulk.indexOf('await sendWhatsApp(lead.phone'), 'checked before sending');
console.log('8 checks passed');
