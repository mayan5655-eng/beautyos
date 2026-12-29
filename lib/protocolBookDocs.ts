// lib/protocolBookDocs.ts
//
// SERVER ONLY. The searchable documents of "512 פרוטוקולים" (lib/protocolSearch.ts buildDoc), read from data/protocol-book/<ed>/
// once per edition per server instance (about a second), then kept. Shared by the book's own search
// (app/api/protocol-book/search) and the business advisor's protocol context (lib/advisor/protocolContext.ts), so both read
// the same book the same way.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { buildDoc, type Doc, type Ed } from './protocolSearch.ts';

const DIR = path.join(process.cwd(), 'data', 'protocol-book');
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

export function protocolDocsFor(ed: Ed): Promise<Doc[]> {
  let p = DOCS.get(ed);
  if (!p) {
    p = load(ed);
    p.catch(() => DOCS.delete(ed));
    DOCS.set(ed, p);
  }
  return p;
}
