// app/terms/page.tsx
// Public, no auth (lib/supabase/middleware.ts). The document is in ./TermsDoc.tsx, shared with /terms/ar and /terms/en.

import type { Metadata } from "next";
import TermsDoc from "./TermsDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "תנאי שימוש · Kalmea",
  description: "תנאי השימוש של קלמיה: מה את מקבלת, מה באחריותך, והמחיר.",
  alternates: siteAlternates("/terms", "he"),
};

export default function TermsPage() {
  return <TermsDoc />;
}
