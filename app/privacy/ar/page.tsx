// app/privacy/ar/page.tsx
// The Arabic privacy page: the same document (../PrivacyDoc.tsx), in Arabic, right to left.

import type { Metadata } from "next";
import PrivacyDoc from "../PrivacyDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "سياسة الخصوصية · Kalmea",
  description: "سياسة الخصوصية في Kalmea: ما هي المعلومات المحفوظة، ولماذا، وكيف تُحمى.",
  alternates: siteAlternates("/privacy", "ar"),
};

export default function PrivacyPage() {
  return <PrivacyDoc lang="ar" />;
}
