// lib/botAuto.ts
//
// Stage 2 of the AI receptionist (Dec 2026): the WhatsApp bot may SEND a reply by itself, but only a simple one.
//
// Until now every bot reply waited in her manual queue as a draft (ai_agent_reply is not a utility type, lib/whatsapp.js).
// With this on, a reply goes out by itself only when ALL of these hold:
//   1. the deployment allows it for this business: BOT_AUTO_ENABLED=1 and the business is in BOT_AUTO_TENANTS (pilot list);
//   2. she turned it on: settings.automations.bot_auto === true (Settings > automations, shown only when 1 holds);
//   3. the model marked its own answer as simple: hours, prices and treatments from her list, her own Q&A, free times;
//   4. the client's message touches nothing sensitive (health, pregnancy, a reaction, a complaint, money back, cancelling or
//      moving an appointment): checked here in code, so a model that misjudges cannot send on those;
//   5. the reply itself is short and links only to her booking page.
// Anything else stays a draft for her, exactly as today. The send then still goes through every gate lib/whatsapp.js has
// (the platform's automatic sending switch, the daily ceilings, the fallback to her manual queue), and a demo business never
// sends anything. Off by default at every level.

export const VERDICT_SAFE = 'סיווג: פשוט';
export const VERDICT_HUMAN = 'סיווג: למטפלת';
export const MAX_AUTO_CHARS = 700;

type Env = Record<string, string | undefined>;

export function botAutoEnabled(env: Env, tenantId: string | null | undefined): boolean {
  if (String(env.BOT_AUTO_ENABLED || '').trim() !== '1' || !tenantId) return false;
  const list = String(env.BOT_AUTO_TENANTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(String(tenantId).trim().toLowerCase());
}

/** Her own switch, in the same automations jsonb as her other automatic messages. */
export function botAutoOn(settings: { automations?: unknown } | null | undefined): boolean {
  const a = settings && settings.automations;
  return !!a && typeof a === 'object' && (a as Record<string, unknown>).bot_auto === true;
}

/** Words that always send the conversation to her, whatever the model thinks. */
const SENSITIVE = [
  'הריון', 'בהריון', 'הנקה', 'מניקה', 'תרופ', 'רואקוטן', 'אקוטן', 'אנטיביוטיקה', 'סטרואיד', 'אלרגי', 'רגיש',
  'כאב', 'כואב', 'שורף', 'צורב', 'פריחה', 'גירוד', 'מגרד', 'נפיחות', 'נפוח', 'אדמומי', 'כוויה', 'פצע', 'זיהום', 'מוגלה', 'דימום',
  'תגובה', 'סרטן', 'כימותרפי', 'סוכרת', 'מחלה', 'רופא',
  'תלונה', 'מאוכזב', 'לא מרוצ', 'החזר', 'זיכוי', 'פיצוי', 'עורך דין', 'עו"ד',
  'לבטל', 'ביטול', 'מבטלת', 'להזיז', 'לדחות', 'לשנות את התור', 'להחליף תור',
];

// The same subjects in Arabic, for businesses that chose Arabic. Written in the normalised spelling sensitiveMessage compares in
// (no diacritics, every alef form as ا, final ى as ي). A false match only sends the answer to her queue, so the list leans wide;
// short roots that sit inside everyday words (ألم inside الموعد, حمل inside تحميل) are left out on purpose.
const SENSITIVE_AR = [
  'حامل', 'الحمل', 'رضاعة', 'ترضع', 'مرضعة', 'دواء', 'ادوية', 'روكتان', 'روكيتان', 'اكيوتان', 'مضاد حيوي', 'كورتيزون', 'حساسية', 'حساسة',
  'وجع', 'يوجع', 'بيوجع', 'بوجعني', 'حرق', 'يحرق', 'حكة', 'بحك', 'احمرار', 'طفح', 'حبوب حمرا', 'تورم', 'انتفاخ', 'منفوخ', 'التهاب', 'جرح', 'نزيف', 'صديد',
  'سرطان', 'كيماوي', 'سكري', 'مرض', 'طبيب', 'دكتور',
  'شكوى', 'مش راضية', 'غير راضية', 'زعلانة', 'استرجاع', 'استرداد', 'ترجيع المصاري', 'تعويض', 'محامي',
  'الغاء', 'الغي', 'بلغي', 'تاجيل', 'اجل الموعد', 'تغيير الموعد', 'اغير الموعد', 'غير الموعد', 'نقل الموعد',
];

// And in English, for businesses that chose English. Whole words (or a word's start), case-insensitive: "pain" must not match "paint".
const SENSITIVE_EN = /\b(?:pregnan\w*|breastfeed\w*|nursing|medication\w*|medicine\w*|roaccutane|accutane|isotretinoin|antibiotic\w*|steroid\w*|allerg\w*|sensitiv\w*|pain(?:s|ful)?|hurts?|burn\w*|stings?|stinging|rash\w*|itch\w*|swell\w*|swollen|redness|infect\w*|bleed\w*|reaction\w*|cancer|chemo\w*|diabet\w*|doctor|complain\w*|disappointed|unhappy|refund\w*|compensat\w*|lawyer|cancel\w*|reschedul\w*|postpone\w*|change\s+(?:my|the)\s+appointment|move\s+(?:my|the)\s+appointment)\b/i;

const normAr = (t: string) => t.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');

export function sensitiveMessage(text: string | null | undefined): boolean {
  const t = String(text || '').replace(/[֑-ׇ]/g, '');
  if (SENSITIVE.some((w) => t.includes(w))) return true;
  const a = normAr(t);
  if (SENSITIVE_AR.some((w) => a.includes(w))) return true;
  return SENSITIVE_EN.test(t);
}

/**
 * The model ends its answer with one line: VERDICT_SAFE or VERDICT_HUMAN. That line is removed before anything is sent or
 * shown. A missing or unclear line counts as "for her".
 */
export function parseVerdict(raw: string | null | undefined): { reply: string; simple: boolean } {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  let simple = false;
  let found = false;
  const kept = lines.filter((l) => {
    const s = l.trim().replace(/[.*_]/g, '');
    if (s === VERDICT_SAFE) { simple = !found; found = true; return false; }
    if (s === VERDICT_HUMAN) { simple = false; found = true; return false; }
    return true;
  });
  return { reply: kept.join('\n').trim(), simple: found && simple };
}

/** Only links to her own booking page may go out by themselves. */
export function onlyBookingLinks(reply: string, appUrl: string): boolean {
  const urls = String(reply || '').match(/https?:\/\/[^\s)]+/g) || [];
  let host = '';
  try { host = new URL(appUrl).host; } catch { return urls.length === 0; }
  return urls.every((u) => {
    try { const x = new URL(u); return x.host === host && x.pathname === '/book'; } catch { return false; }
  });
}

export type AutoDecision = { auto: boolean; why: string };

export function decideBotAutoSend({
  env, tenantId, settings, clientText, reply, simple, appUrl,
}: {
  env: Env; tenantId: string; settings: { automations?: unknown } | null | undefined;
  clientText: string; reply: string; simple: boolean; appUrl: string;
}): AutoDecision {
  if (!botAutoEnabled(env, tenantId)) return { auto: false, why: 'not_enabled' };
  if (!botAutoOn(settings)) return { auto: false, why: 'switch_off' };
  if (!reply) return { auto: false, why: 'empty' };
  if (!simple) return { auto: false, why: 'model_human' };
  if (sensitiveMessage(clientText)) return { auto: false, why: 'sensitive' };
  if (reply.length > MAX_AUTO_CHARS) return { auto: false, why: 'too_long' };
  if (!onlyBookingLinks(reply, appUrl)) return { auto: false, why: 'foreign_link' };
  return { auto: true, why: 'simple' };
}

/** Added to the bot's system prompt only when automatic sending is possible for this business. */
export function verdictRuleHe(): string {
  return `בסוף כל תשובה, בשורה נפרדת ואחרונה, כתבי סיווג אחד בלבד:
"${VERDICT_SAFE}" אם התשובה היא רק שעות פעילות, מחיר או טיפול מהרשימה, תשובה מתוך השאלות והתשובות שהמטפלת הגדירה, או הצעת שעות פנויות מהיומן עם הקישורים שלהן.
"${VERDICT_HUMAN}" בכל מקרה אחר: שאלה על העור, בריאות, הריון, תרופות או תגובה לטיפול, תלונה, ביטול או הזזת תור, בקשה מיוחדת, או כל דבר שאינך בטוחה בו.
הלקוחה לא רואה את שורת הסיווג.`;
}
