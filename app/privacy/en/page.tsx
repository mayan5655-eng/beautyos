// app/privacy/en/page.tsx
// The English privacy page: the same document (../PrivacyDoc.tsx), in English, left to right.

import type { Metadata } from "next";
import PrivacyDoc from "../PrivacyDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "Privacy Policy · Kalmea",
  description: "Kalmea's privacy policy: what information is kept, why, and how it is protected.",
  alternates: siteAlternates("/privacy", "en"),
};

export default function PrivacyPage() {
  return <PrivacyDoc lang="en" />;
}
