// lib/i18n/ownerServerTr.ts
//
// The owner's tables on the SERVER: API routes and server-built texts (errors she sees in a toast, push notifications, report
// sentences) in her business's language.
//
// Why not tr(): tr() reads one module-level language, set by her browser. On the server one process answers many businesses at
// once, so a module-level language would leak one request's language into another. Here the language is an argument.
//
// The approach for API errors (documented in fix-owner-i18n.md): a route keeps writing its messages in Hebrew, as tr() keys, and
// translates them once on the way out with ownerTrFor(lang) - see ownerJsonError() / localizeOwnerBody() below. The Hebrew is
// the key, so a message that has no entry yet still reaches her, in Hebrew, exactly as before.
import { langOfSettings, normalizeLang, type Lang } from './core.ts';
import { trWith, type Args, type Table } from './tr.ts';
import OWNER_AR from './strings/owner.ar.json' with { type: 'json' };
import OWNER_EN from './strings/owner.en.json' with { type: 'json' };

export const OWNER_TABLES: Record<Lang, Table | null> = { he: null, ar: OWNER_AR as Table, en: OWNER_EN as Table };

export type OwnerTr = (he: string, args?: Args) => string;

/** tr() for a given language, over the owner's tables. */
export const ownerTrFor = (lang: Lang | null | undefined): OwnerTr => {
  const table = OWNER_TABLES[normalizeLang(lang)] || null;
  return (he, args) => trWith(table, he, args);
};

/** A message that MAY be one of the product's Hebrew strings, in `lang`; anything else unchanged (like trv). */
export const ownerTrvFor = (lang: Lang | null | undefined) => {
  const table = OWNER_TABLES[normalizeLang(lang)] || null;
  return <T>(value: T): T | string => {
    if (!table || typeof value !== 'string') return value;
    return Object.prototype.hasOwnProperty.call(table, value) && table[value] ? table[value] : value;
  };
};

type Db = { from: (t: string) => any };

/**
 * Her business's language, read once per request with the client the route already has. Any failure is Hebrew (the
 * messages then go out exactly as before this file existed).
 */
export async function ownerLangOf(db: Db | null | undefined, tenantId: string | null | undefined): Promise<Lang> {
  if (!db || !tenantId) return 'he';
  try {
    const { data } = await db.from('settings').select('branding').eq('tenant_id', tenantId).maybeSingle();
    return langOfSettings(data);
  } catch {
    return 'he';
  }
}

/**
 * A JSON body on its way to her browser, with its `error` / `message` (when they are product strings) in `lang`.
 * Used by routes whose many returns all go through one place.
 */
export function localizeOwnerBody<T extends Record<string, unknown>>(body: T, lang: Lang): T {
  if (lang === 'he' || !body || typeof body !== 'object') return body;
  const trv = ownerTrvFor(lang);
  const out: Record<string, unknown> = { ...body };
  for (const k of ['error', 'message', 'msg']) if (typeof out[k] === 'string') out[k] = trv(out[k]);
  return out as T;
}

/**
 * One line for an AI prompt written in Hebrew: the language to answer her in (her app's language). Hebrew businesses get ''
 * (their prompts are unchanged). Placed LAST in a prompt, so it overrides any "in Hebrew" written above it. Names of her
 * services, products and clients are her own words and stay exactly as written; JSON keys stay as they are.
 */
export function aiLanguageLine(lang: Lang | null | undefined): string {
  const l = normalizeLang(lang);
  if (l === 'he') return '';
  const name = l === 'ar' ? 'Arabic (simple Modern Standard Arabic as used in Arab beauty businesses in Israel, addressing her in the feminine)' : 'English (plain, warm, natural English)';
  return `\n\nLANGUAGE (overrides every "Hebrew" / "בעברית" / "עברית בלבד" instruction above): write every text you return in ${name}, including messages, captions, hashtags and day names. Keep exactly as written: JSON keys, numbers, and the names of her business, services, products and clients.`;
}
