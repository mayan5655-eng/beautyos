// app/calculator/ar/page.tsx
//
// The money calculator in Arabic, for Arabic-speaking beauticians in Israel (owner, 2026-12-15). Same page as
// app/calculator/page.tsx, right to left, copy from lib/moneyCalc.ts COPY.ar.
import MoneyCalculator from "../MoneyCalculator";
import PublicAnalytics from "../../PublicAnalytics";
import { COPY } from "@/lib/moneyCalc";
import "../calculator.css";
import { DocumentLang } from "@/lib/i18n/react";

const c = COPY.ar;

export const metadata = {
  title: c.title,
  description: c.description,
  alternates: { canonical: "/calculator/ar", languages: { he: "/calculator", ar: "/calculator/ar", en: "/calculator/en" } },
  openGraph: { title: c.h1, description: c.sub, locale: "ar_IL", images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }] },
};

export default function CalculatorPageAr() {
  return (
    <>
      {/* <html lang dir> follows the page (app/layout.tsx renders it Hebrew/RTL). */}
      <DocumentLang lang="ar" />
      <PublicAnalytics />
      <MoneyCalculator lang="ar" />
    </>
  );
}
