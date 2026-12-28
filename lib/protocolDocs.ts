// lib/protocolDocs.ts
//
// SERVER ONLY. The protocol book's searchable documents, read from data/protocol-book once per edition per server instance.
// Shared by the book's own search (app/api/protocol-book/search) and the advisor (app/api/advisor, stage 5 2026-12-28), so
// both read the same book the same way. Moved here unchanged from the search route.
// Each route that calls this lists './data/protocol-book/**/*' under next.config outputFileTracingIncludes.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { buildDoc, type Doc, type Ed } from './protocolSearch.ts';

export const PROTOCOL_DIR = path.join(process.cwd(), 'data', 'protocol-book');
const DOCS = new Map<Ed, Promise<Doc[]>>();

async function load(ed: Ed): Promise<Doc[]> {
  const forms = JSON.parse(await readFile(path.join(PROTOCOL_DIR, 'forms.json'), 'utf8')) as Record<string, Partial<Record<Ed, string>>>;
  const name = (id: string) => (forms[id] && (forms[id][ed] || forms[id].he)) || '';
  // Literal folder names and a ".json" ending keep the build's file tracing to the book folder (next.config outputFileTracingIncludes).
  const sub = ed === 'ar' ? 'ar' : ed === 'en' ? 'en' : 'he';
  const ids = (await readdir(path.join(PROTOCOL_DIR, sub))).filter((f) => /^\d{2}-\d{2}-[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
  const out: Doc[] = [];
  for (const id of ids) out.push(buildDoc(JSON.parse(await readFile(path.join(PROTOCOL_DIR, sub, `${id}.json`), 'utf8')), name));
  return out;
}

/** Built once per edition per server instance (about a second), then every search is a few tens of milliseconds. */
export function docsFor(ed: Ed): Promise<Doc[]> {
  let p = DOCS.get(ed);
  if (!p) {
    p = load(ed);
    p.catch(() => DOCS.delete(ed));
    DOCS.set(ed, p);
  }
  return p;
}

/** One protocol's JSON in an edition (falls back to Hebrew). Ids are validated by the caller (lib/protocolBook.ts validProtocolId). */
export async function readProtocol(id: string, ed: Ed): Promise<Record<string, unknown> | null> {
  for (const sub of ed === 'he' ? ['he'] : [ed, 'he']) {
    try { return JSON.parse(await readFile(path.join(PROTOCOL_DIR, sub, `${id}.json`), 'utf8')); } catch { /* next edition */ }
  }
  return null;
}
