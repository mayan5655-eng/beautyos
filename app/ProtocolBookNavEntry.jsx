"use client";
// app/ProtocolBookNavEntry.jsx
//
// The "ספר הפרוטוקולים" entry in the "עוד" sheet. Renders NOTHING until the book's content is in
// (lib/protocol-book/ready.ts, kept equal to bookReady() by test-protocol-book.ts), so no entry ever leads to an empty screen or a 404.
import { PROTOCOL_BOOK_READY } from "@/lib/protocol-book/ready";
import { tr } from "@/lib/i18n/tr";

const book = (
  <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" style={{ fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }}>
    <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5v13" />
  </svg>
);

/** @param {{ onOpen: () => void }} props */
export default function ProtocolBookNavEntry({ onOpen }) {
  if (!PROTOCOL_BOOK_READY) return null;
  return (
    <button data-testid="protocol-book-more" onClick={onOpen}
      style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 7,
        padding: "14px 6px", borderRadius: "var(--r-md)", cursor: "pointer", fontFamily: "inherit",
        border: "1px solid var(--line)", background: "var(--surface-2)", color: "var(--ink-2)" }}>
      {book}
      <span style={{ fontSize: "var(--t-sm)", fontWeight: 600 }}>{tr("ספר הפרוטוקולים")}</span>
    </button>
  );
}
