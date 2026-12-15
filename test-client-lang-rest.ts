// The rest of the client-facing texts in the business's language (settings.branding.language), after test-client-messages-lang.ts
// and test-pilot-arabic.ts. The same two promises:
//   1. a Hebrew business gets exactly the bytes it got before (each Hebrew text below is pinned literally);
//   2. Arabic and English contain no Hebrew of ours (names and the law's own Hebrew lines aside), and Arabic keeps Western digits.
import assert from 'node:assert/strict';
import { buildSystemPrompt } from './lib/botPrompt.ts';
import { sensitiveMessage } from './lib/botAuto.ts';
import {
  isOptOutReply, optOutAckText, withAdLabel, withMarketingFooter, MARKETING_FOOTER, MARKETING_FOOTER_AR, MARKETING_FOOTER_EN, AD_LABEL,
} from './lib/marketingConsent.js';

const HEB = /[֐-׿]/;
const EASTERN_DIGITS = /[٠-٩]/;
const noHebrew = (s: string, what: string) => assert.ok(!HEB.test(s), `${what}: ${s}`);

// ── The promotional label and removal line ──
{
  const he = withMarketingFooter('שלום');
  assert.equal(he, `${AD_LABEL}\nשלום\n\n${MARKETING_FOOTER}`, 'Hebrew unchanged');
  assert.equal(withMarketingFooter('שלום', 'he'), he);
  const en = withMarketingFooter('Hi Dana\nA special offer', 'en');
  assert.ok(en.startsWith(`${AD_LABEL} | Ad\n`), en);
  assert.ok(en.includes(`${MARKETING_FOOTER_EN}\n${MARKETING_FOOTER}`), 'the Hebrew line the law names stays, the English one beside it');
  assert.equal(withAdLabel(en, 'en'), en, 'idempotent');
  assert.equal(withAdLabel(en), en, 'recognised as English without lang');
  assert.equal(withAdLabel('A reminder of your appointment', 'en'), 'A reminder of your appointment', 'not promotional: untouched');
  const ar = withMarketingFooter('مرحبا', 'ar');
  assert.ok(ar.includes(MARKETING_FOOTER_AR) && !ar.includes(MARKETING_FOOTER_EN), 'Arabic unchanged by the English variant');
}

// ── Opt-out ──
for (const t of ['stop', 'STOP', 'Stop.', 'unsubscribe', 'Unsubscribe me', 'remove me', 'Please stop', 'stop messages', 'opt out', 'remove me from the list', 'no more messages'])
  assert.equal(isOptOutReply(t), true, t);
for (const t of ['cancel', 'Cancel', 'cancel my appointment', 'I want to cancel', 'can you stop by at 5?', 'please remove the polish'])
  assert.equal(isOptOutReply(t), false, t);
assert.equal(isOptOutReply('הסר'), true);
assert.equal(isOptOutReply('إزالة'), true);
assert.equal(isOptOutReply('إلغاء'), false);
const ACK_HE = 'הוסרת מרשימת ההודעות. מעכשיו לא יישלחו אלייך הודעות שיווק. תזכורות לתורים ימשיכו להגיע.';
assert.equal(optOutAckText('stop'), ACK_HE, 'a Hebrew business answers "stop" in Hebrew, as before');
assert.equal(optOutAckText('stop', 'he'), ACK_HE);
assert.equal(optOutAckText('הסר', 'en'), ACK_HE, 'she wrote Hebrew: Hebrew');
noHebrew(optOutAckText('stop', 'en'), 'English ack');
assert.ok(/removed/.test(optOutAckText('STOP', 'en')));
noHebrew(optOutAckText('إزالة', 'en'), 'Arabic ack');

// ── The bot ──
{
  const base = { services: [{ name: 'טיפול פנים', price: 300, duration: 60 }], tenantId: 't1', appUrl: 'https://kalmea.app' };
  const he = buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו' } as any });
  assert.equal(buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו', branding: { language: 'he' } } as any }), he);
  assert.ok(he.includes('1. דברי תמיד בעברית'));
  const en = buildSystemPrompt({ ...base, settings: { business_name: 'Studio', branding: { language: 'en' } } as any });
  assert.ok(en.includes('אנגלית או עברית') && en.includes('אם לא ברור, עני באנגלית'));
  assert.ok(!en.includes('דברי תמיד בעברית'));
  const ar = buildSystemPrompt({ ...base, settings: { business_name: 'Studio', branding: { language: 'ar' } } as any });
  assert.ok(ar.includes('אם לא ברור, עני בערבית') && !ar.includes('אנגלית'));
  for (const t of ['I am pregnant, can I do a peel?', 'I take Accutane', 'I want to cancel', 'my skin is burning', 'I want a refund', 'Can I reschedule?'])
    assert.equal(sensitiveMessage(t), true, t);
  for (const t of ['How much is a facial?', 'Do you have time next Tuesday?', 'What is the address?', 'I love the paint colour'])
    assert.equal(sensitiveMessage(t), false, t);
}

console.log('client-lang-rest: ok');
