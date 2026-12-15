// app/calculator/en/page.tsx
//
// The money calculator in English, for English-speaking estheticians in Israel (owner, 2026-12-15). Same page as
// app/calculator/page.tsx, left to right, copy from lib/moneyCalc.ts COPY.en.
import MoneyCalculator from "../MoneyCalculator";
import PublicAnalytics from "../../PublicAnalytics";
import { COPY } from "@/lib/moneyCalc";
import "../calculator.css";
import { DocumentLang } from "@/lib/i18n/react";

const c = COPY.en;

export const metadata = {
  title: c.title,
  description: c.description,
  alternates: { canonical: "/calculator/en", languages: { he: "/calculator", ar: "/calculator/ar", en: "/calculator/en" } },
  openGraph: { title: c.h1, description: c.sub, locale: "en_IL", images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }] },
};

export default function CalculatorPageEn() {
  return (
    <>
      {/* <html lang dir> follows the page (app/layout.tsx renders it Hebrew/RTL). */}
      <DocumentLang lang="en" />
      <PublicAnalytics />
      <MoneyCalculator lang="en" />
    </>
  );
}
