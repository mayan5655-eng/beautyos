"use client";
// app/landing/DocLang.jsx
//
// Renders nothing. The homepage is a server component inside a Hebrew <html> (app/layout.tsx is static); its own wrapper
// already carries the right dir and lang in the server HTML, and this moves <html lang dir> too once the script runs, so
// the scrollbar side, native controls and anything portalled to <body> follow (lib/i18n/react.tsx useDocumentLang).
import { useDocumentLang } from "@/lib/i18n/react";

export default function DocLang({ lang }) {
  useDocumentLang(lang === "he" ? null : lang);
  return null;
}
