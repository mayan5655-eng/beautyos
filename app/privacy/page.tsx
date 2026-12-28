// app/privacy/page.tsx
// Public, no auth (lib/supabase/middleware.ts). The document is in ./PrivacyDoc.tsx, shared with /privacy/ar and /privacy/en.

import type { Metadata } from "next";
import PrivacyDoc from "./PrivacyDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "מדיניות פרטיות · Kalmea",
  description: "מדיניות הפרטיות של קלמיה: איזה מידע נשמר, למה, ואיך הוא מוגן.",
  alternates: siteAlternates("/privacy", "he"),
};

export default function PrivacyPage() {
  return <PrivacyDoc />;
}
