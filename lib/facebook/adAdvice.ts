// lib/facebook/adAdvice.ts
//
// Up to three plain tips for the "המודעות שלי" screen, from her own numbers only. Pure (no I/O), so every rule is
// tested in test-my-ads.ts. The screen turns each tip into a sentence in her language; this file only decides WHICH
// tips apply and with what numbers.
//
// The rules are deliberately few and cautious. A tip never promises a result ("you will get more clients"); it points
// at a number she can check herself in Meta and says what people usually try. Each one needs at least a week of data,
// because one quiet day says nothing about an ad.
//
//   no_contacts    - an active campaign spent at least MIN_SPEND_NO_CONTACTS and brought no lead or conversation.
//   audience_tired - the same people saw it FREQUENCY_TIRED times or more on average: the audience is probably too
//                    narrow for the budget, or the creative is worn out.
//   budget_capped  - it spends its whole daily budget every day AND brings contacts: the budget, not the ad, is the
//                    limit. (Meta's "ends early in the day" needs hourly data; spending the full budget every day is
//                    the honest version of it from daily totals.)

export type AdviceCampaign = {
  id: string;
  name: string;
  effectiveStatus?: string | null;
  status?: string | null;
  spend: number;
  contacts: number;
  dailyBudget: number | null;
  frequency: number;
};

export type AdviceKind = 'no_contacts' | 'audience_tired' | 'budget_capped';
export type Advice = { kind: AdviceKind; campaignId: string; campaignName: string; amount: number };

export const MAX_TIPS = 3;
export const MIN_DAYS = 7;
export const MIN_SPEND_NO_CONTACTS = 60;
export const FREQUENCY_TIRED = 3.5;
export const BUDGET_USED_SHARE = 0.95;

const isActive = (c: AdviceCampaign) => (c.effectiveStatus || c.status || '') === 'ACTIVE';

/** The days a Meta date preset covers, or 0 when it is too short (or unknown) to judge an ad by. */
export function presetDays(preset: string): number {
  const m = /^last_(\d+)d$/.exec(preset || '');
  if (m) return Number(m[1]);
  if (preset === 'this_month' || preset === 'last_month') return 28;
  return 0;
}

export function adviceFor(campaigns: AdviceCampaign[], days: number): Advice[] {
  if (!Array.isArray(campaigns) || !(days >= MIN_DAYS)) return [];
  const out: Advice[] = [];
  const used = new Set<string>(); // one tip per campaign: the most urgent one
  const push = (kind: AdviceKind, c: AdviceCampaign, amount: number) => {
    if (out.length >= MAX_TIPS || used.has(c.id)) return;
    used.add(c.id);
    out.push({ kind, campaignId: c.id, campaignName: String(c.name || '').slice(0, 80), amount });
  };
  const bySpend = [...campaigns].filter((c) => c && Number.isFinite(c.spend)).sort((a, b) => b.spend - a.spend);

  for (const c of bySpend) {
    if (isActive(c) && c.spend >= MIN_SPEND_NO_CONTACTS && (c.contacts || 0) === 0) push('no_contacts', c, Math.round(c.spend));
  }
  for (const c of bySpend) {
    if (isActive(c) && c.frequency >= FREQUENCY_TIRED) push('audience_tired', c, Math.round(c.frequency * 10) / 10);
  }
  for (const c of bySpend) {
    if (isActive(c) && c.dailyBudget && c.dailyBudget > 0 && (c.contacts || 0) > 0 && c.spend >= c.dailyBudget * days * BUDGET_USED_SHARE) {
      push('budget_capped', c, Math.round(c.dailyBudget));
    }
  }
  return out;
}
