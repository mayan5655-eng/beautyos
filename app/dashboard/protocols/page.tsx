// app/dashboard/protocols/page.tsx: "ספר הפרוטוקולים" (the Protocol Book).
//
//   1. No content yet (lib/protocol-book/content.ts bookReady() false) -> notFound(), FIRST: the book does not exist.
//   2. The business comes from the session only, never from the URL. No session -> /login.
//   3. tenants.protocol_book_unlocked decides chapters 11+. Read with HER session (RLS: her own row only). Fails CLOSED:
//      column not migrated yet, no row, any error -> locked, so the free part works before the migration runs.
//   4. Only the protocols she may read are sent to the browser (openProtocols); a locked chapter sends its name only.
// Does not read or write public.treatment_protocols (her own protocols list, a separate thing).
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { resolveViewer } from '@/lib/academyData';
import { BOOK, bookReady } from '@/lib/protocol-book/content';
import { openProtocols, readUnlocked } from '@/lib/protocol-book/access';
import ProtocolBook from '@/components/protocol-book/ProtocolBook';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ספר הפרוטוקולים' };

export default async function ProtocolsPage() {
  if (!bookReady()) notFound();
  const session = await createClient();
  const viewer = await resolveViewer(session as never);
  if (!viewer) redirect('/login');
  let unlocked = false;
  try {
    const res = await session.from('tenants').select('protocol_book_unlocked').eq('id', viewer.tenantId).maybeSingle();
    unlocked = readUnlocked(res as never);
  } catch {
    unlocked = false;
  }
  const book = { ...BOOK, protocols: openProtocols(BOOK, unlocked) };
  return <ProtocolBook book={book} unlocked={unlocked} />;
}
