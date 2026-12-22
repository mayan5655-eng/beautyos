// app/api/protocol-book/search/route.ts
//
// The smart search of "512 פרוטוקולים" (lib/protocolSearch.ts): a question in her words ("פילינג בהריון") over the WHOLE content
// of every protocol, for the signed-in person.
//   GET /api/protocol-book/search?q=...&ed=he|ar|en
//   200 { hits: [{ id, sec, snippet }] }   401 not signed in
// A protocol she may not open yet (lib/protocolBook.ts protocolOpen) comes back with its section but WITHOUT a snippet, so the
// paid text never reaches a trial account's browser: only its title, which is open to everyone, and where the answer is.
import { NextResponse } from 'next/server';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { protocolOpen } from '@/lib/protocolBook';
import { buildDoc, searchDocs, type Doc, type Ed } from '@/lib/protocolSearch';
import { bookAccessForSession } from '../access';

export const dynamic = 'force-dynamic';

const DIR = path.join(process.cwd(), 'data', 'protocol-book');
const NO_STORE = { 'Cache-Control': 'private, no-store' };
// Built once per edition per server instance (about a second), then every search is a few tens of milliseconds.
const DOCS = new Map<Ed, Promise<Doc[]>>();

async function load(ed: Ed): Promise<Doc[]> {
  const forms = JSON.parse(await readFile(path.join(DIR, 'forms.json'), 'utf8')) as Record<string, Partial<Record<Ed, string>>>;
  const name = (id: string) => (forms[id] && (forms[id][ed] || forms[id].he)) || '';
  // Literal folder names and a ".json" ending keep the build's file tracing to the book folder (next.config outputFileTracingIncludes).
  const sub = ed === 'ar' ? 'ar' : ed === 'en' ? 'en' : 'he';
  const ids = (await readdir(path.join(DIR, sub))).filter((f) => /^\d{2}-\d{2}-[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
  const out: Doc[] = [];
  for (const id of ids) out.push(buildDoc(JSON.parse(await readFile(path.join(DIR, sub, `${id}.json`), 'utf8')), name));
  return out;
}

function docsFor(ed: Ed): Promise<Doc[]> {
  let p = DOCS.get(ed);
  if (!p) {
    p = load(ed);
    p.catch(() => DOCS.delete(ed));
    DOCS.set(ed, p);
  }
  return p;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').slice(0, 120).trim();
  const want = url.searchParams.get('ed');
  const ed: Ed = want === 'en' || want === 'ar' ? want : 'he';

  const access = await bookAccessForSession();
  if (access === null) return NextResponse.json({ error: 'not signed in' }, { status: 401, headers: NO_STORE });
  if (q.length < 2) return NextResponse.json({ hits: [] }, { headers: NO_STORE });

  const hits = searchDocs(await docsFor(ed), q, 25).map((h) => ({
    id: h.id,
    sec: h.sec,
    snippet: protocolOpen(h.id, access) ? h.snippet : '',
  }));
  return NextResponse.json({ hits }, { headers: NO_STORE });
}
