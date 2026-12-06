// Step illustrations for the nail chapters (18 manicure, 19 gel/builder/acrylic, 20 pedicure), matched by step title.
// Each drawing appears at most once per protocol, at the first step it fits. A step's own "illustration" field wins.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const RULES = [
  [[18, 19, 20], /^(בדיקת ציפורן מתועדת|בדיקה ותיעוד|זיהוי בלי אבחנה|בדיקת הבוהן מקרוב)$/, 'nail-anatomy.svg'],
  [[18, 19], /^קביעת אורך וצורה$/, 'nail-shapes.svg'],
  [[18, 19], /^(קיצור ועיצוב|עיצוב הקצה|קיצור)$/, 'nail-file.svg'],
  [[18, 19, 20], /^(דחיפת (העור|הקוטיקולה|קוטיקולה)|דחיפה רכה|דחיפה במקל עץ|דחיפת העור סביב הציפורן|קוטיקולה: דחיפה)/, 'nail-push.svg'],
  [[18], /^גזירת עור מת/, 'nail-trim.svg'],
  [[19, 20], /^(שכבת בסיס|שכבות דקות עם פס רחב|בסיס ושכבות צבע דקות)$/, 'nail-gel-layers.svg'],
  [[19], /השיא|לתת לקשת/, 'nail-apex.svg'],
  [[19], /^(עטיפה|הגנה ועטיפה|הסרה בהשריה)$/, 'nail-soakoff.svg'],
  [[20], /^(גזירת ציפורניים ישרה|גזירה ישרה|ציפורניים: ישר וקטן|ציפורניים קצרות וישרות|גזירה ופצירה|גזירה של ציפורן|גזירה והחלקת)/, 'toe-straight.svg'],
];
// returns one file name (or '') per step
export function illFor(p) {
  const used = new Set();
  return p.steps.map((s) => {
    if (s.illustration) { used.add(s.illustration); return s.illustration; }
    const r = RULES.find(([ch, re, f]) => ch.includes(p.chapter) && re.test(s.title) && !used.has(f));
    if (!r) return '';
    used.add(r[2]); return r[2];
  });
}
const cache = {};
export const illSvg = (f) => (cache[f] ??= readFileSync(path.join(DIR, 'illustrations', f), 'utf8'));
