// lib/protocolBookPdf.ts
//
// The downloadable PDF of "512 פרוטוקולים". The base files (data/protocol-book-pdf/book-<lang>.pdf) are built from the same data
// as the screen by scripts/protocol-book-pdf/build.mjs and carry no page numbers and no name. Every download gets its own copy
// here: page numbers, a footer line with who it was made for and a short reference, a light diagonal watermark with her email,
// her name on the cover and in the file's metadata. So a copy that travels says whose it was.
//
// Who may download (owner decision 2026-12-16): someone who bought the book, and a paying Kalmea business (both read 'full' in
// lib/protocolBook.ts). The free month reads the samples and gets no PDF.
import { PDFDocument, rgb, degrees, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { BookAccess } from './protocolBook.ts';

export type PdfLang = 'he' | 'ar' | 'en';
export const PDF_LANGS: readonly PdfLang[] = ['he', 'ar', 'en'];

export function pdfLang(v: unknown): PdfLang {
  return v === 'ar' || v === 'en' ? v : 'he';
}

/** Only full access downloads. The free month ('sample') and anyone not signed in (null) do not. */
export function pdfAllowed(access: BookAccess | null): boolean {
  return access === 'full';
}

export type PdfOwner = { name?: string | null; email?: string | null; phone?: string | null; ref: string };

const HEBREW = /[֐-׿]/;
const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

/**
 * Text for a PDF line, in logical order. A Hebrew name becomes a run of its own and is turned to visual order only when drawn
 * (visualRun). Arabic needs joined letter forms the stamp font does not
 * have, so an Arabic name is left out (the email and phone still identify the copy). Anything else outside the font is dropped.
 */
export function pdfSafe(s: string | null | undefined): string {
  const t = String(s ?? '').replace(/[\u0000-\u001F\u200E\u200F\u202A-\u202E]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!t || ARABIC.test(t)) return '';
  return t.replace(/[^ -~\u00A0-\u00FF\u0590-\u05FF\u2013\u2014]/g, '').trim();
}

/** Phone shown as digits, with the middle hidden: 050-***-4567. Enough to identify, not enough to call. */
export function maskPhone(p: string | null | undefined): string {
  const d = String(p ?? '').replace(/\D/g, '');
  if (d.length < 7) return '';
  return `${d.slice(0, 3)}-***-${d.slice(-4)}`;
}

/** The footer line as runs: each Hebrew run is drawn on its own so its letters run right to left and the rest stays in place. */
export function stampRuns(o: PdfOwner, date: Date = new Date()): string[] {
  const parts = [pdfSafe(o.name), pdfSafe(o.email), maskPhone(o.phone), `#${o.ref}`, date.toISOString().slice(0, 10)].filter(Boolean);
  const runs: string[] = ['Licensed to '];
  parts.forEach((p, i) => { if (i) runs.push(' · '); runs.push(p); });
  runs.push(' · Kalmea · personal copy, do not share');
  return runs;
}

export function stampLine(o: PdfOwner, date: Date = new Date()): string {
  return stampRuns(o, date).join('');
}

export function hasHebrew(s: string): boolean {
  return HEBREW.test(s);
}

/**
 * The font layout (fontkit, inside pdf-lib) lays a run that starts with Hebrew right to left by itself, and then turns the WHOLE
 * run, Latin included (checked 2026-12-16 by reading back glyph positions). So text is handed over in logical order and a Hebrew
 * name is always a run of its own (stampRuns), never mixed with the email or the reference.
 */
export function visualRun(s: string): string {
  return s;
}

export function pdfFileName(lang: PdfLang): string {
  return `kalmea-512-protocols-${lang}.pdf`;
}

const INK = rgb(0x1f / 255, 0x3a / 255, 0x30 / 255);
const SOFT = rgb(0x5d / 255, 0x6b / 255, 0x63 / 255);

function fit(font: PDFFont, runs: string[], size: number, max: number): number {
  let s = size;
  while (s > 5 && runs.reduce((w, r) => w + font.widthOfTextAtSize(r, s), 0) > max) s -= 0.5;
  return s;
}

/** Runs side by side, centred on the page. */
function drawRuns(page: PDFPage, font: PDFFont, runs: string[], y: number, size: number, color: ReturnType<typeof rgb>, opacity = 1): void {
  const widths = runs.map((r) => font.widthOfTextAtSize(r, size));
  let x = (page.getWidth() - widths.reduce((a, b) => a + b, 0)) / 2;
  runs.forEach((r, i) => { if (r) page.drawText(visualRun(r), { x, y, size, font, color, opacity }); x += widths[i]; });
}

/** One personal copy: the base PDF with page numbers, the stamp line, the watermark and the metadata. */
export async function stampBookPdf(base: Uint8Array, fontBytes: Uint8Array, owner: PdfOwner, date: Date = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.load(base, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  const runs = stampRuns(owner, date);
  const mark = (pdfSafe(owner.email).replace(/[^\u0020-\u007E]/g, '') || `#${owner.ref}`);
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const ms = 26;
    const mw = font.widthOfTextAtSize(mark, ms);
    // Watermark: diagonal, centred, very light, so it never gets in the way of reading.
    page.drawText(mark, { x: width / 2 - (mw / 2) * Math.SQRT1_2, y: height / 2 - (mw / 2) * Math.SQRT1_2, size: ms, font, color: INK, opacity: 0.06, rotate: degrees(45) });
    drawRuns(page, font, runs, 18, fit(font, runs, 6.5, width - 60), SOFT, 0.85);
    if (i === 0) {
      const who = pdfSafe(owner.name) || pdfSafe(owner.email);
      if (who) drawRuns(page, font, [who, ` · #${owner.ref}`], 46, 10, SOFT);
      return;
    }
    const n = String(i + 1);
    page.drawText(n, { x: (width - font.widthOfTextAtSize(n, 9)) / 2, y: 32, size: 9, font, color: INK });
  });
  doc.setSubject(`Licensed to ${pdfSafe(owner.email) || owner.ref} (#${owner.ref})`);
  doc.setKeywords([`kalmea-copy-${owner.ref}`]);
  doc.setModificationDate(date);
  return doc.save({ useObjectStreams: true });
}
