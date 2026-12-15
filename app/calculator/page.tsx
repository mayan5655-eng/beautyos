// app/calculator/page.tsx
//
// "כמה כסף מחכה לך ביומן?" - the public money calculator for beauticians who work alone (owner, 2026-12-15). A lead magnet for
// the Instagram reels: the caption's number ("20 לקוחות שלא חזרו 3 חודשים = 5,000 ₪ שמחכים לך") becomes her own number.
// Arabic: app/calculator/ar. Math and copy: lib/moneyCalc.ts. Leads: app/api/calculator-lead.
import MoneyCalculator from "./MoneyCalculator";
import PublicAnalytics from "../PublicAnalytics";
import { COPY } from "@/lib/moneyCalc";
import "./calculator.css";

const c = COPY.he;

export const metadata = {
  title: c.title,
  description: c.description,
  alternates: { canonical: "/calculator", languages: { he: "/calculator", ar: "/calculator/ar", en: "/calculator/en" } },
  openGraph: { title: c.h1, description: c.sub, locale: "he_IL", images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }] },
};

export default function CalculatorPage() {
  return (
    <>
      <PublicAnalytics />
      <MoneyCalculator lang="he" />
    </>
  );
}
