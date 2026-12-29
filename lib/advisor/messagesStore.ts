// lib/advisor/messagesStore.ts
//
// advisor_messages reads and writes that know about the `cards` column (supabase/migrations/advisor_messages_cards_2026-12-28.sql).
// Until that migration runs the column is missing: the history is read with the old columns, and an answer is saved without its
// cards (they were still shown to her live). A degrade, never a crash, and never a lost answer.
import { isMissingColumnError } from '../pgError.ts';
import type { ActionCard } from './actionCards.ts';

type Db = { from: (t: string) => any };

/** Her conversation, oldest first, with the cards when the column exists. Returns the query's { data, error }. */
export async function readAdvisorHistory(db: Db, tenantId: string): Promise<{ data: any[] | null; error: any }> {
  const read = (cols: string) => db
    .from('advisor_messages')
    .select(cols)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })
    .limit(100);
  const first = await read('id, role, content, created_at, cards');
  if (first.error && isMissingColumnError(first.error)) return read('id, role, content, created_at');
  return first;
}

/** Save one assistant answer; with its cards when there are any and the column exists. */
export async function insertAssistantMessage(db: Db, tenantId: string, content: string, cards: ActionCard[]): Promise<{ error: any; cardsSaved: boolean }> {
  if (!cards.length) {
    const r = await db.from('advisor_messages').insert({ tenant_id: tenantId, role: 'assistant', content });
    return { error: r.error || null, cardsSaved: false };
  }
  const r = await db.from('advisor_messages').insert({ tenant_id: tenantId, role: 'assistant', content, cards });
  if (r.error && isMissingColumnError(r.error)) {
    console.warn('[advisor] advisor_messages.cards is missing (migration not run): the answer is saved without its cards');
    const again = await db.from('advisor_messages').insert({ tenant_id: tenantId, role: 'assistant', content });
    return { error: again.error || null, cardsSaved: false };
  }
  return { error: r.error || null, cardsSaved: !r.error };
}
