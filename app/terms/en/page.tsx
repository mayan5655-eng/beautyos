// app/terms/en/page.tsx
// The English terms page: the same document (../TermsDoc.tsx), in English, left to right.

import type { Metadata } from "next";
import TermsDoc from "../TermsDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "Terms of Service · Kalmea",
  description: "Kalmea's terms of service: what you get, what you are responsible for, and the price.",
  alternates: siteAlternates("/terms", "en"),
};

export default function TermsPage() {
  return <TermsDoc lang="en" />;
}
