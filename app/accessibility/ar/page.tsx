// app/accessibility/ar/page.tsx
// The accessibility statement in Arabic (../AccessibilityDoc.tsx).

import type { Metadata } from "next";
import AccessibilityDoc from "../AccessibilityDoc";
import { siteAlternates } from "@/lib/i18n/siteTr";

export const metadata: Metadata = {
  title: "تصريح الإتاحة · Kalmea",
  description: "تصريح الإتاحة في Kalmea: ما فعلناه لكي يكون الموقع متاحًا، القيود المعروفة، وكيف تتوجّهين إلينا.",
  alternates: siteAlternates("/accessibility", "ar"),
};

export default function AccessibilityPage() {
  return <AccessibilityDoc lang="ar" />;
}
