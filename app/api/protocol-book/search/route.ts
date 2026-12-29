// app/api/protocol-book/search/route.ts
//
// The smart search of "512 פרוטוקולים" (lib/protocolSearch.ts): a question in her words ("פילינג בהריון") over the WHOLE content
// of every protocol, for the signed-in person.
//   GET /api/protocol-book/search?q=...&ed=he|ar|en
//   200 { hits: [{ id, sec, snippet }] }   401 not signed in
// A protocol she may not open yet (lib/protocolBook.ts protocolOpen) comes back with its section but WITHOUT a snippet, so the
// paid text never reaches a trial account's browser: only its title, which is open to everyone, and where the answer is.
import { NextResponse } from 'next/server';
import { protocolOpen } from '@/lib/protocolBook';
import { searchDocs, type Ed } from '@/lib/protocolSearch';
import { protocolDocsFor } from '@/lib/protocolBookDocs';
import { bookAccessForSession } from '../access';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
// The documents are built once per edition per server instance (lib/protocolBookDocs.ts), then every search is a few tens of milliseconds.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').slice(0, 120).trim();
  const want = url.searchParams.get('ed');
  const ed: Ed = want === 'en' || want === 'ar' ? want : 'he';

  const access = await bookAccessForSession();
  if (access === null) return NextResponse.json({ error: 'not signed in' }, { status: 401, headers: NO_STORE });
  if (q.length < 2) return NextResponse.json({ hits: [] }, { headers: NO_STORE });

  const hits = searchDocs(await protocolDocsFor(ed), q, 25).map((h) => ({
    id: h.id,
    sec: h.sec,
    snippet: protocolOpen(h.id, access) ? h.snippet : '',
  }));
  return NextResponse.json({ hits }, { headers: NO_STORE });
}
