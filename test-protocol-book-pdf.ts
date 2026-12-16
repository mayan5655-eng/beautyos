// The downloadable PDF of "512 פרוטוקולים" (lib/protocolBookPdf.ts, app/api/protocol-book/pdf, owner decision 2026-12-16): only
// a bought book or a paying business downloads (the free month does not); every copy carries her stamp, page numbers and a
// watermark; the base files are kept outside public/ and are only ever served through the signed-in route.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { pdfAllowed, pdfLang, pdfSafe, maskPhone, stampRuns, stampLine, visualRun, stampBookPdf, pdfFileName, PDF_LANGS } from './lib/protocolBookPdf.ts';

const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString().replace(/\r\n/g, '\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

await ok('only full access downloads: a bought book or a paying business; the free month and no session do not', () => {
  assert.equal(pdfAllowed('full'), true);
  assert.equal(pdfAllowed('sample'), false);
  assert.equal(pdfAllowed(null), false);
});

await ok('language: he, ar, en; anything else is Hebrew', () => {
  assert.deepEqual([...PDF_LANGS], ['he', 'ar', 'en']);
  assert.equal(pdfLang('ar'), 'ar'); assert.equal(pdfLang('en'), 'en'); assert.equal(pdfLang('../x'), 'he'); assert.equal(pdfLang(null), 'he');
  assert.equal(pdfFileName('ar'), 'kalmea-512-protocols-ar.pdf');
});

await ok('stamp text: Hebrew and Latin names kept, Arabic name left out (no joined forms in the stamp font), phone masked', () => {
  assert.equal(pdfSafe('מאיה כהן'), 'מאיה כהן');
  assert.equal(pdfSafe('Maya Cohen'), 'Maya Cohen');
  assert.equal(pdfSafe('مايا'), '');
  assert.equal(pdfSafe('a‮b'), 'ab');
  assert.equal(maskPhone('050-123-4567'), '050-***-4567');
  assert.equal(maskPhone('12'), '');
  const runs = stampRuns({ name: 'מאיה כהן', email: 'm@example.com', phone: '0501234567', ref: 'AB12CD34' }, new Date('2026-12-16T10:00:00Z'));
  assert.ok(runs.includes('מאיה כהן'), 'the Hebrew name is a run of its own');
  assert.equal(stampLine({ name: 'مايا', email: 'm@example.com', ref: 'AB12CD34' }, new Date('2026-12-16T10:00:00Z')),
    'Licensed to m@example.com · #AB12CD34 · 2026-12-16 · Kalmea · personal copy, do not share');
});

await ok('text goes to the font in logical order (the layout turns Hebrew itself): never reversed by hand', () => {
  assert.equal(visualRun('אב'), 'אב');
  assert.doesNotMatch(raw('lib/protocolBookPdf.ts'), /\.reverse\(\)/);
});

await ok('stamping keeps every page and writes who the copy is for into the file', async () => {
  const d = await PDFDocument.create();
  for (let i = 0; i < 3; i++) d.addPage([595, 842]);
  const base = await d.save();
  const font = fs.readFileSync('public/design-fonts/Assistant-600.ttf');
  const out = await stampBookPdf(base, font, { name: 'מאיה', email: 'm@example.com', phone: '0501234567', ref: 'AB12CD34' });
  const back = await PDFDocument.load(out);
  assert.equal(back.getPageCount(), 3);
  assert.match(back.getSubject() || '', /m@example\.com.*AB12CD34/);
  assert.match(back.getKeywords() || '', /kalmea-copy-AB12CD34/);
});

await ok('the route: session only, refuses before reading the book, base files outside public/, streamed, no cache', () => {
  const r = raw('app/api/protocol-book/pdf/route.ts');
  assert.match(r, /bookViewerForSession\(\)/);
  assert.ok(r.indexOf('pdfAllowed(viewer.access)') < r.indexOf('readFile('), 'access is checked before any file is read');
  assert.match(r, /status: 401/); assert.match(r, /status: 403/);
  assert.match(r, /'data', 'protocol-book-pdf'/);
  assert.doesNotMatch(r, /'public', 'protocol-book-pdf'|public\/protocol-book-pdf/);
  assert.match(r, /new ReadableStream/);
  assert.match(r, /private, no-store/);
  assert.match(r, /checkIpLimit\(req, 'book-pdf'\)/);
  assert.match(raw('next.config.ts'), /'\/api\/protocol-book\/pdf': \['\.\/data\/protocol-book-pdf\/\*\.pdf'/);
});

await ok('the base files exist for he, ar, en and nothing of the book is under public/', () => {
  for (const l of PDF_LANGS) assert.ok(fs.statSync(`data/protocol-book-pdf/book-${l}.pdf`).size > 1_000_000, `book-${l}.pdf`);
  assert.ok(!fs.existsSync('public/protocol-book-pdf'));
});

await ok('the screen shows the download only with full access, in the chosen edition', () => {
  const s = raw('app/ProtocolBook512.jsx');
  assert.match(s, /\{full && <PdfDownload ed=\{ed\}/);
  assert.match(s, /\/api\/protocol-book\/pdf\?lang=\$\{ed\}/);
});

console.log(`${n} ok`);
