// lib/membershipText.ts
//
// The memberships' counted lines (lib/memberships.ts creditsOf().labelHe, planLineHe) in HER language, for her screens.
// lib/memberships.ts builds them in Hebrew on the server (it also runs the charges, so the browser cannot import it); the
// route sends the numbers next to the Hebrew label, and the screens build the line here with tr(). Same words in Hebrew:
// test-i18n.ts compares the two.
import { tr } from './i18n/tr.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CreditParts = { none?: boolean; available?: number; left?: number; of?: number; carried?: number; label?: string };

/** "נשארו 1 מתוך 2", or the route's own label when the numbers are not there (an older response). */
export function creditsText(c: CreditParts | null | undefined): string {
  if (!c) return '';
  if (typeof c.left !== 'number' || typeof c.of !== 'number') return c.label ? tr(c.label) : '';
  if (c.none) return tr('אין טיפולים זמינים במנוי כרגע');
  const carried = Number(c.carried) || 0;
  return carried > 0
    ? tr('נשארו {0}: {1} מתוך {2} החודש ועוד {3} מהחודש הקודם', [c.available ?? c.left + carried, c.left, c.of, carried])
    : tr('נשארו {0} מתוך {1}', [c.left, c.of]);
}

/** "2 טיפולים בחודש ב-₪260". */
export function planLineText(p: { price?: unknown; credits?: unknown } | null | undefined): string {
  if (!p) return '';
  const n = Number(p.credits);
  const price = round2(Number(p.price));
  return n === 1 ? tr('טיפול אחד בחודש ב-₪{0}', [price]) : tr('{0} טיפולים בחודש ב-₪{1}', [n, price]);
}
