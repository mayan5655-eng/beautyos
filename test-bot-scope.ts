// The WhatsApp bot stays a narrow business assistant (2026-12-02, from the workshop's stress test): WhatsApp Business
// terms section 4.7 bars a general-purpose AI assistant on the platform, and a wrong answer about skin or health costs a
// solo business the trust it runs on. Its replies still wait in her manual queue (ai_agent_reply is not a utility type).
import assert from 'node:assert/strict';
import { buildSystemPrompt } from './lib/botPrompt.ts';
import { readFileSync } from 'node:fs';

const prompt = buildSystemPrompt({ settings: { business_name: 'סטודיו' }, services: [{ name: 'טיפול פנים', price: 300, duration: 60 }], tenantId: 't', appUrl: 'https://x.example' });

assert.match(prompt, /את עונה רק על העסק: טיפולים, מחירים, שעות, זמינות וקביעת תור/, 'only business topics');
assert.match(prompt, /על כל נושא אחר[^\n]*תעבירי את הפנייה למטפלת/, 'anything else goes to her');
assert.match(prompt, /אל תתני ייעוץ רפואי/, 'no medical or skin advice');
assert.match(prompt, /https:\/\/x\.example\/book\?t=t/, 'booking still goes through her link');
const utility = readFileSync('lib/whatsapp.js', 'utf8').match(/const UTILITY_TYPES = new Set\(\[([^\]]*)\]\)/);
assert.ok(utility && !utility[1].includes('ai_agent_reply'), 'bot replies never send by themselves: they wait for her');

console.log('bot scope: ok');
