// app/accessibility/en/page.tsx
// The accessibility statement in English (../AccessibilityDoc.tsx).

import type { Metadata } from "next";
import AccessibilityDoc from "../AccessibilityDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "Accessibility Statement · Kalmea",
  description: "Kalmea's accessibility statement: what we did to make the site accessible, known limitations, and how to contact us.",
  alternates: siteAlternates("/accessibility", "en"),
};

export default function AccessibilityPage() {
  return <AccessibilityDoc lang="en" />;
}
