// app/api/voice-intent/route.ts
// "Beauty Voice" — turns a spoken Hebrew command into a structured intent.
// This route does LANGUAGE UNDERSTANDING ONLY: it extracts fields and resolves
// relative dates. Matching names/services against the tenant's data, the
// confirmation step, and the actual booking all happen on the client.
//
// SECURITY: requires an authenticated session (like /api/advisor). No tenant
// data is sent to the model — only the transcript + today's date.

import { capNoticeOf } from '@/lib/ai/capMessages'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireActiveTenant } from '@/lib/planGuard'
import Anthropic from '@anthropic-ai/sdk'
import { trackedCreate } from '@/lib/ai/usage'
import { MODELS, EFFORT } from '@/lib/ai/models'
import { voiceActionAllowed } from '@/lib/ai/demoPolicy'
import { isDemoTenantId } from '@/lib/demoTenants'
import { checkIpLimit, checkTenantLimit } from '@/lib/rateLimit'
import { DemoBlockedError } from '@/lib/ai/callCaps'
import { userMessageForAiError } from '@/lib/ai/aiErrorResponse'
import { normalizeLang, type Lang } from '@/lib/i18n/core'
import { voiceBookingVisible } from '@/lib/featureFlags'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(request: NextRequest) {
  try {
    // Auth gate — never an open endpoint.
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'לא מחובר' }, { status: 401 })

    // Plan gate: a tenant whose trial has lapsed or whose account is paused
    // cannot spend or mutate. Placed before any AI call so a blocked tenant
    // never costs money. Fails open, so it cannot lock out a paying user.
    const guard = await requireActiveTenant(supabase)
    if (!guard.ok) return guard.response

    // Resolved purely so the AI spend below can be attributed. This route has
    // always had a session but never needed the tenant id for anything, so it
    // never asked for it. A null here does not block the request - failing to
    // meter must not cost her the feature - it just records the call as
    // unattributed.
    const { data: tenantId } = await supabase.rpc('get_user_tenant_id')

    // Voice control is hidden unless her switch is on (lib/featureFlags.ts voiceBookingVisible); the route now refuses too (map
    // 2026-12-28 round 2), before anything is spent. No tenant = no switch = off. Her own settings row, through her session.
    {
      if (!tenantId) return NextResponse.json({ error: 'not available' }, { status: 404 })
      const { data: st, error: stErr } = await supabase.from('settings').select('automations').eq('tenant_id', tenantId as string).maybeSingle()
      if (stErr || !voiceBookingVisible(st as never)) return NextResponse.json({ error: 'not available' }, { status: 404 })
    }

    // The public demo is shared by every visitor: bound each address, before anything is read or spent.
    if (isDemoTenantId(tenantId as string | null)) {
      const limited = checkIpLimit(request, 'voice-intent-demo') || checkTenantLimit(tenantId as string, 'voice-intent-demo')
      if (limited) return limited
    }

    const body = await request.json()
    const transcript: string = (body?.transcript || '').toString().trim()
    // today = "YYYY-MM-DD" from the client, so the model can resolve "מחר" etc.
    const today: string = (body?.today || '').toString().trim()
    if (!transcript) return NextResponse.json({ error: 'לא נקלט טקסט' }, { status: 400 })
    // Her system language (lib/i18n): the microphone listened in it, so the command arrives in it.
    const lang: Lang = normalizeLang(body?.lang)
    const languageNote = lang === 'he' ? '' : `

שפה: הפקודה נאמרה ב${lang === 'ar' ? 'ערבית' : 'אנגלית'} (המערכת של העסק מוגדרת לשפה הזו), ולפעמים מעורבת במילים בעברית.
- הביני אותה באותה סכמה ובאותם כללים. ביטויי זמן כמו ${lang === 'ar' ? '"بكرا"/"غدًا" (מחר), "اليوم" (היום), "الساعة عشرة" (10:00)' : '"tomorrow" (מחר), "today" (היום), "at ten thirty" (10:30)'} נפתרים כרגיל.
- כסף: ${lang === 'ar' ? '"شيكل"' : '"shekels"/"NIS"'} = שקלים. מזומן/אשראי/ביט: ${lang === 'ar' ? '"كاش"/"نقدًا"→cash, "بطاقة"/"فيزا"→card, "بيت"→bit' : '"cash"→cash, "card"/"credit"→card, "Bit"→bit'}.
- client_name ו-service: כפי שנאמרו, באותיות שבהן נאמרו.
- "clarification", אם יש, נכתבת ב${lang === 'ar' ? 'ערבית, בלשון נקבה' : 'אנגלית'}.`

    const systemPrompt = `את מנוע הבנת-כוונות לפקודות קוליות בעברית של קוסמטיקאית במערכת ניהול עסק.
היום הוא ${today || 'לא ידוע'} (פורמט YYYY-MM-DD).${languageNote}

המשימה: להחזיר אך ורק אובייקט JSON תקין (בלי טקסט נוסף, בלי סימוני קוד) לפי הסכמה:
{
  "action": "book_appointment" | "show_day" | "revenue_summary" | "cancel_appointment" | "create_receipt" | "call_client" | "unknown",
  "client_name": string | null,   // שם הלקוחה כפי שנאמר, או null
  "date": string | null,          // תאריך מוחלט YYYY-MM-DD אחרי פתרון ביטויים יחסיים
  "time": string | null,          // שעה בפורמט 24 שעות HH:MM, כולל דקות אם נאמרו
  "service": string | null,       // שם השירות אם נאמר, אחרת null
  "period": "today" | "month" | null, // לסיכום הכנסות בלבד
  "amount": number | null,        // סכום בשקלים (מספר) — להוצאת קבלה
  "payment_method": "cash" | "card" | "bit" | null, // אמצעי תשלום אם נאמר
  "confidence": number,           // 0..1
  "clarification": string | null  // שאלה קצרה אם חסר מידע קריטי, אחרת null
}

זיהוי הכוונה (action):
- "book_appointment" — קביעת/הזמנת תור חדש. דוגמה: "קבעי תור לרונית מחר בעשר".
- "show_day" — הצגת התורים של יום מסוים. דוגמאות: "מה יש לי מחר", "מי התורים שלי היום", "מה יש לי ביום שלישי". מלאי "date".
- "revenue_summary" — סיכום הכנסות. דוגמאות: "כמה הכנסתי היום" → period "today"; "כמה הכנסתי החודש" → period "month".
- "cancel_appointment" — ביטול תור קיים. דוגמאות: "בטלי את התור של רונית מחר", "תבטלי לדנה את התור". מלאי "client_name", ו-"date" אם נאמר.
- "create_receipt" — הוצאת קבלה ללקוחה. דוגמאות: "תרשמי תשלום לרונית 200 שקל", "תוציאי קבלה לרונית על 200 שקל" (אותו דבר, גם אם היא אומרת קבלה), "קבלה לדנה 350 באשראי". מלאי "client_name" ו-"amount" (מספר), ו-"payment_method" אם נאמר.
- "call_client" — חיוג ללקוחה. דוגמאות: "תתקשרי לרונית", "חייגי לדנה". מלאי "client_name".
- אחרת → "unknown".

כללים:
- פתרי ביטויי זמן יחסיים לפי היום: "מחר", "מחרתיים", "יום ראשון הקרוב", "בעוד שבוע", "היום" → תאריך מוחלט YYYY-MM-DD.
- שעה: "בעשר"→"10:00", "עשר וחצי"→"10:30", "רבע לתשע"→"08:45". שמרי דקות אם נאמרו. אם לא נאמרה שעה → null.
- amount: חלצי את הסכום כמספר בלבד (למשל "200 שקל"→200, "350"→350). אם לא נאמר סכום → null.
- payment_method: "מזומן"→"cash"; "אשראי"/"כרטיס"/"בכרטיס"→"card"; "ביט"→"bit". אם לא נאמר → null.
- אל תמציאי שם לקוחה, שירות, תאריך או שעה שלא נאמרו — במקרה כזה null.
- שדות שלא רלוונטיים לכוונה → null (למשל time ב-show_day, service ב-cancel_appointment).
- אם חסר מידע קריטי (למשל ביטול בלי שם לקוחה) — מלאי "clarification" בשאלה קצרה בעברית.
- החזירי JSON בלבד.`

    const aiResponse = await trackedCreate(anthropic, {
      // Room for Haiku 5.5's thinking as well as the JSON: thinking counts against max_tokens.
      model: MODELS.cheap,
      max_tokens: 2000,
      output_config: { effort: EFFORT.cheap },
      system: systemPrompt,
      messages: [{ role: 'user', content: transcript }],
    }, { tenantId: (tenantId as string) || null, callSite: 'voice-intent' })

    const rawText = aiResponse.content
      .map((b: any) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim()

    // Be forgiving: strip code fences and pull the first {...} block.
    let intent: any = { action: 'unknown', confidence: 0, raw: transcript }
    try {
      const cleaned = rawText.replace(/```json|```/g, '').trim()
      const match = cleaned.match(/\{[\s\S]*\}/)
      if (match) intent = { ...JSON.parse(match[0]), raw: transcript }
    } catch {
      // keep the safe default (unknown)
    }

    // A DEMO tenant gets read-only answers only (lib/ai/demoPolicy.ts): a command that would write, send or charge is refused here, by the
    // server, with the existing demo notice - the client never receives a "book" or "cancel" intent it could act on.
    if (!voiceActionAllowed(tenantId as string | null, intent?.action)) {
      return NextResponse.json({ error: new DemoBlockedError('voice-intent').message }, { status: 403 })
    }

    return NextResponse.json({ intent, ...capNoticeOf(aiResponse) })
  } catch (err: any) {
    console.error('Error in /api/voice-intent:', err)
    return NextResponse.json({ error: userMessageForAiError(err) }, { status: 500 })
  }
}
