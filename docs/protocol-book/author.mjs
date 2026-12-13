// The owner's sign-off line under every protocol's sources (owner's wording, Dec 2026).
// Fill "name" in author.json exactly as she wants it printed. Empty name: the old "awaiting review" line stays.
import { readFileSync, existsSync } from 'node:fs';
const F = new URL('./author.json', import.meta.url);
const A = existsSync(F) ? JSON.parse(readFileSync(F, 'utf8')) : {};
export const AUTHOR = (A.name || '').trim();
// signoff: the owner confirmed (Dec 2026) that the book was written and checked by a cosmetician; the name is optional.
export const REVIEW_LINE = A.signoff ? `המידע מבוסס על מקורות מקצועיים ורפואיים (ברשימה למעלה), לא הומצא. נכתב ונבדק בידי קוסמטיקאית${AUTHOR ? `: ${AUTHOR}` : ''}.` : '';
