// app/terms/ar/page.tsx
// The Arabic terms page: the same document (../TermsDoc.tsx), in Arabic, right to left.

import type { Metadata } from "next";
import TermsDoc from "../TermsDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "شروط الاستخدام · Kalmea",
  description: "شروط استخدام Kalmea: ماذا تحصلين عليه، ما هي مسؤوليتك، والسعر.",
  alternates: siteAlternates("/terms", "ar"),
};

export default function TermsPage() {
  return <TermsDoc lang="ar" />;
}
