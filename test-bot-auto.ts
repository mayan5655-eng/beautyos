// Stage 2 of the AI receptionist (lib/botAuto.ts): a bot reply goes out by itself only when the pilot allows the business, she
// turned it on, the model marked it simple, the client's message is not sensitive, it is short and links only to her booking page.
// Everything else stays a draft. And it goes out from HER number only (lib/whatsapp.js ownInstanceCredentials), never the central one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  botAutoEnabled, botAutoOn, sensitiveMessage, parseVerdict, onlyBookingLinks, decideBotAutoSend, verdictRuleHe,
  VERDICT_SAFE, VERDICT_HUMAN, MAX_AUTO_CHARS,
} from './lib/botAuto.ts';
import { buildSystemPrompt } from './lib/botPrompt.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const T = '11111111-2222-3333-4444-555555555555';
const ENV = { BOT_AUTO_ENABLED: '1', BOT_AUTO_TENANTS: T };
const ON = { automations: { bot_auto: true } };
const APP = 'https://kalmea.app';
const base = { env: ENV, tenantId: T, settings: ON, clientText: 'עד מתי אתן פתוחות היום?', reply: 'היום עד 19:00', simple: true, appUrl: APP };

ok('the pilot flag: off by default, only listed businesses', () => {
  assert.equal(botAutoEnabled({}, T), false);
  assert.equal(botAutoEnabled({ BOT_AUTO_ENABLED: '1' }, T), false);
  assert.equal(botAutoEnabled(ENV, 'someone-else'), false);
  assert.equal(botAutoEnabled(ENV, T), true);
});

ok('her switch: only an explicit true', () => {
  for (const s of [null, {}, { automations: null }, { automations: { bot_auto: 'true' } }, { automations: { bot_auto: 1 } }]) assert.equal(botAutoOn(s as never), false);
  assert.equal(botAutoOn(ON), true);
});

ok('the verdict line is removed and read; missing or unclear = for her', () => {
  assert.deepEqual(parseVerdict(`שלום\nאנחנו פתוחות עד 19:00\n${VERDICT_SAFE}`), { reply: 'שלום\nאנחנו פתוחות עד 19:00', simple: true });
  assert.deepEqual(parseVerdict(`תשובה\n${VERDICT_HUMAN}`), { reply: 'תשובה', simple: false });
  assert.deepEqual(parseVerdict('תשובה בלי סיווג'), { reply: 'תשובה בלי סיווג', simple: false });
  assert.equal(parseVerdict(`א\n${VERDICT_SAFE}\n${VERDICT_HUMAN}`).simple, false);
  assert.equal(parseVerdict(`א\n**${VERDICT_SAFE}**`).simple, true);
});

ok('sensitive words always go to her', () => {
  for (const t of ['אני בהריון, מותר לי פילינג?', 'יש לי פריחה אחרי הטיפול', 'אני רוצה לבטל את התור', 'אפשר להזיז למחר?', 'אני לוקחת רואקוטן', 'מגיע לי החזר']) {
    assert.equal(sensitiveMessage(t), true, t);
    assert.deepEqual(decideBotAutoSend({ ...base, clientText: t }), { auto: false, why: 'sensitive' });
  }
  assert.equal(sensitiveMessage('כמה עולה טיפול פנים?'), false);
});

ok('links: only her booking page', () => {
  assert.equal(onlyBookingLinks('אין קישור', APP), true);
  assert.equal(onlyBookingLinks('https://kalmea.app/book?t=1&date=2026-12-15', APP), true);
  assert.equal(onlyBookingLinks('https://evil.example/book', APP), false);
  assert.equal(onlyBookingLinks('https://kalmea.app/dashboard', APP), false);
});

ok('every gate, in order', () => {
  assert.deepEqual(decideBotAutoSend(base), { auto: true, why: 'simple' });
  assert.equal(decideBotAutoSend({ ...base, env: {} }).why, 'not_enabled');
  assert.equal(decideBotAutoSend({ ...base, settings: {} }).why, 'switch_off');
  assert.equal(decideBotAutoSend({ ...base, reply: '' }).why, 'empty');
  assert.equal(decideBotAutoSend({ ...base, simple: false }).why, 'model_human');
  assert.equal(decideBotAutoSend({ ...base, reply: 'א'.repeat(MAX_AUTO_CHARS + 1) }).why, 'too_long');
  assert.equal(decideBotAutoSend({ ...base, reply: 'https://x.example' }).why, 'foreign_link');
});

ok('the prompt carries the verdict rule only when automatic sending is possible', () => {
  const args = { settings: { business_name: 'סטודיו' }, services: [], tenantId: T, appUrl: APP };
  const off = buildSystemPrompt(args);
  assert.equal(buildSystemPrompt({ ...args, autoVerdict: false }), off);
  assert.ok(!off.includes(VERDICT_SAFE));
  assert.ok(buildSystemPrompt({ ...args, autoVerdict: true }).endsWith(verdictRuleHe()));
});

ok('wiring: her own number only, and her queue when it is not connected', () => {
  const w = readFileSync('lib/whatsapp.js', 'utf8');
  assert.match(w, /const botAutoReply = String\(options\.type \|\| ""\) === "ai_agent_reply" && options\.botAuto === true;/);
  // 2026-12-29: the missed-call reply (lib/followUps.ts) shares this path: ownAuto = botAutoReply || the own-number types.
  assert.match(w, /const ownAuto = botAutoReply \|\| isOwnNumberAutoType\(options\.type\);/);
  assert.match(w, /const cred = ownAuto \? await ownInstanceCredentials\(options\.tenantId\) : await resolveCredentials\(options\.tenantId\);/);
  assert.match(w, /if \(!cred\.connected && ownAuto\) return fallbackToQueue\("not_connected"/);
  assert.ok(w.indexOf('isDemoTenantId(options.tenantId)') < w.indexOf('const botAutoReply'), 'a demo business is refused before anything');
  const h = readFileSync('app/api/whatsapp-webhook/route.js', 'utf8');
  assert.match(h, /botAuto: auto === true/);
  const ui = readFileSync('app/beautyos.jsx', 'utf8');
  assert.match(ui, /deployFlags\.botAuto&&deployFlags\.autoSend&&/);
});

console.log(`\n${n} passed`);
