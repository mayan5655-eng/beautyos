// The dashboard boot reads no client's health data (audit 2026-12-28): the client list is a named column list without
// allergies or medical, and those are read one client at a time when her card, her edit form or the next-client card
// is on screen (lib/clientColumns.js).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const rd = (p: string) => readFileSync(p, 'utf8');
const { CLIENT_LIST_COLUMNS, CLIENT_CORE_COLUMNS, CLIENT_HEALTH_COLUMNS, stripHealth, healthOf, hasHealthData, fetchClientHealth } = await import('./lib/clientColumns.js');

let n = 0;
const ok = () => { n++; };

// 1. The list columns carry no health field, and neither does the fallback.
for (const list of [CLIENT_LIST_COLUMNS, CLIENT_CORE_COLUMNS]) {
  const cols = list.split(',').map((c: string) => c.trim());
  assert.ok(!cols.includes('*'), 'no * in the client list columns');
  for (const h of ['allergies', 'medical', 'medical_notes', 'health', 'intake']) assert.ok(!cols.includes(h), `${h} is not read for every client`);
  ok();
}
assert.deepEqual(CLIENT_HEALTH_COLUMNS, ['allergies', 'medical']); ok();

// 2. The boot reads clients with the named list (and a missing-column fallback to the core list, never to "*").
const app = rd('app/beautyos.jsx');
assert.match(app, /readAllRows\(supabase, "clients", \{ columns: CLIENT_LIST_COLUMNS \}\)/); ok();
assert.match(app, /readAllRows\(supabase, "clients", \{ columns: CLIENT_CORE_COLUMNS \}\)/); ok();
assert.doesNotMatch(app, /readAllRows\(supabase, "clients"\)/, 'no unnamed whole-table client read'); ok();

// 3. No browser file reads clients with select("*") or an unnamed readAllRows.
const walk = (dir: string, out: string[] = []) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (p !== join('app', 'api')) walk(p, out); }
    else if (/\.(jsx|tsx|js|ts)$/.test(f)) out.push(p);
  }
  return out;
};
for (const f of walk('app')) {
  const src = rd(f);
  assert.doesNotMatch(src, /from\(\s*["']clients["']\s*\)\s*\.select\(\s*["']\*["']/, `${f}: clients select("*") in browser code`);
  assert.doesNotMatch(src, /readAllRows\([^,]+,\s*["']clients["']\s*\)/, `${f}: unnamed readAllRows on clients`);
}
ok();

// 4. Rows that a write returns go into the list stripped, and their health into the on-demand store.
const row = { id: 'c1', name: 'רונית', allergies: 'לטקס', medical: 'הריון', notes: 'אוהבת שקט' };
assert.deepEqual(stripHealth(row), { id: 'c1', name: 'רונית', notes: 'אוהבת שקט' }); ok();
assert.deepEqual(healthOf(row), { allergies: 'לטקס', medical: 'הריון' }); ok();
assert.deepEqual(healthOf({ id: 'c2' }), { allergies: '', medical: '' }); ok();
assert.equal(hasHealthData({ allergies: ' ', medical: '' }), false); ok();
assert.equal(hasHealthData({ allergies: '', medical: 'סוכרת' }), true); ok();
for (const m of [/setClients\(prev=>prev\.map\(c=>c\.id===editingClient\.id\?stripHealth\(data\[0\]\):c\)\)/, /setClients\(prev=>\[\.\.\.prev,stripHealth\(data\[0\]\)\]\)/]) { assert.match(app, m); ok(); }

// 5. The one-client read asks for one id and the health columns only, and fails soft.
const calls: any[] = [];
const db = (result: any) => ({ from: (t: string) => ({ select: (c: string) => ({ eq: (k: string, v: string) => ({ maybeSingle: async () => { calls.push({ t, c, k, v }); return result; } }) }) }) });
const got = await fetchClientHealth(db({ data: { id: 'c1', allergies: 'לטקס', medical: null }, error: null }), 'c1');
assert.deepEqual(got, { ok: true, allergies: 'לטקס', medical: '' }); ok();
assert.deepEqual(calls[0], { t: 'clients', c: 'id,allergies,medical', k: 'id', v: 'c1' }); ok();
assert.equal((await fetchClientHealth(db({ data: null, error: { message: 'boom' } }), 'c1')).ok, false); ok();
assert.equal((await fetchClientHealth(db({ data: null, error: null }), 'c1')).ok, false); ok();
assert.equal((await fetchClientHealth({ from: () => { throw new Error('offline'); } }, 'c1')).ok, false); ok();

// 6. The edit form opens only after her health fields are read, so a save cannot wipe them; the card and the
//    next-client card read them from the on-demand store and say so when the read failed.
assert.match(app, /const openEditClient = async \(client\) => \{[\s\S]{0,200}const h = await ensureClientHealth\(client\.id\);\s*if \(!h\) \{ toast\(/); ok();
assert.match(app, /allergies:h\.allergies\|\|"",medical:h\.medical\|\|""/); ok();
assert.match(app, /const c=cHealth\?\.status==="ok"\?\{\.\.\.selectedClient,allergies:cHealth\.allergies,medical:cHealth\.medical\}:selectedClient;/); ok();
assert.match(app, /data-testid="client-health-error"/); ok();
assert.match(app, /<HealthPrefetch healthPrefetchId=\{client\.id\} onNeed=\{ensureNextClientAllergies\}\/>/); ok();

console.log(`${n} checks passed`);
