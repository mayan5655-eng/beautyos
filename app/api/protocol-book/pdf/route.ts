// app/api/protocol-book/pdf/route.ts
//
// GET /api/protocol-book/pdf?lang=he|ar|en -> her personal PDF copy of "512 פרוטוקולים" (lib/protocolBookPdf.ts).
// Only from the session: someone who bought the book, or a paying Kalmea business. The free month and anyone else get 403, not
// signed in 401. Every copy is made for this request (page numbers, her name/email/phone and a reference on every page, a light
// watermark): the base files sit in data/protocol-book-pdf, outside public/, and are never served as they are.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkIpLimit } from '@/lib/rateLimit';
import { pdfAllowed, pdfLang, pdfFileName, stampBookPdf } from '@/lib/protocolBookPdf';
import { bookViewerForSession } from '../access';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(req: Request) {
  const limited = checkIpLimit(req, 'book-pdf');
  if (limited) return limited;
  const viewer = await bookViewerForSession();
  if (!viewer) return NextResponse.json({ error: 'not signed in' }, { status: 401, headers: NO_STORE });
  if (!pdfAllowed(viewer.access)) return NextResponse.json({ locked: true }, { status: 403, headers: NO_STORE });
  const lang = pdfLang(new URL(req.url).searchParams.get('lang'));
  let base: Uint8Array, font: Uint8Array;
  try {
    base = await readFile(path.join(process.cwd(), 'data', 'protocol-book-pdf', `book-${lang}.pdf`));
    font = await readFile(path.join(process.cwd(), 'public', 'design-fonts', 'Assistant-600.ttf'));
  } catch (e) {
    console.error('[book-pdf] base file missing:', lang, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
  }
  // A short reference that is the same for her every time and says nothing by itself: lets her copy be traced back to her account.
  const ref = createHash('sha256').update(`kalmea-book-pdf:${viewer.userId}`).digest('hex').slice(0, 8).toUpperCase();
  const pdf = await stampBookPdf(base, font, { name: viewer.name, email: viewer.email, phone: viewer.phone, ref });
  console.log('[book-pdf] copy made', { lang, ref, bytes: pdf.length });
  // Streamed in chunks: a function's plain response is capped at 4.5 MB on Vercel, streamed responses are not, and a copy is ~25 MB.
  let at = 0;
  const CHUNK = 1 << 20;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= pdf.length) { c.close(); return; }
      c.enqueue(pdf.subarray(at, Math.min(at + CHUNK, pdf.length)));
      at += CHUNK;
    },
  });
  return new Response(body, {
    headers: { ...NO_STORE, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${pdfFileName(lang)}"`, 'X-Robots-Tag': 'noindex' },
  });
}
