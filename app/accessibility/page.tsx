// app/accessibility/page.tsx
// The accessibility statement in Hebrew. The document is ./AccessibilityDoc.tsx, shared with /accessibility/ar and /accessibility/en.

import type { Metadata } from "next";
import AccessibilityDoc from "./AccessibilityDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "הצהרת נגישות · Kalmea",
  description: "הצהרת הנגישות של Kalmea: מה עשינו כדי שהאתר יהיה נגיש, מגבלות ידועות, ואיך לפנות אלינו.",
  alternates: siteAlternates("/accessibility", "he"),
};

export default function AccessibilityPage() {
  return <AccessibilityDoc />;
}
