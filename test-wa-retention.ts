// What clients write on WhatsApp is deleted after six months (owner 2026-12-28): the daily purge, its schedule and its cutoff.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INBOUND_RETENTION_DAYS, inboundCutoff } from './lib/waRetention.js';
import { CRON_JOBS } from './lib/cronHeartbeat.js';

assert.equal(INBOUND_RETENTION_DAYS, 183, 'six months');
assert.equal(inboundCutoff(new Date('2026-12-28T00:00:00Z')), '2026-06-28T00:00:00.000Z');
const route = readFileSync('app/api/wa-inbound/purge/route.js', 'utf8');
assert.match(route, /from\("whatsapp_inbound"\)\.delete\(\)\.lt\("created_at", cutoff\)/, 'deletes only older messages, only this table');
assert.equal((route.match(/\.delete\(\)/g) || []).length, 1, 'nothing else is deleted');
assert.equal(CRON_JOBS['wa-inbound-purge'].path, '/api/wa-inbound/purge');
const crons = JSON.parse(readFileSync('vercel.json', 'utf8')).crons as { path: string; schedule: string }[];
assert.ok(crons.some((c) => c.path === '/api/wa-inbound/purge' && c.schedule === '23 2 * * *'), 'scheduled daily');
console.log('6 checks passed');
