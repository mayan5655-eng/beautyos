// app/bdika/ar/page.tsx
//
// The clinic check in Arabic (owner, 2026-12-21). Same page as app/bdika/page.tsx, right to left, copy from lib/clinicQuiz.ts COPY.ar.
import ClinicQuiz from "../ClinicQuiz";
import PublicAnalytics from "../../PublicAnalytics";
import { COPY } from "@/lib/clinicQuiz";
import "../../calculator/calculator.css";
import "../quiz.css";
import { DocumentLang } from "@/lib/i18n/react";

const c = COPY.ar;

export const metadata = {
  title: c.title,
  description: c.description,
  alternates: { canonical: "/bdika/ar", languages: { he: "/bdika", ar: "/bdika/ar" } },
  openGraph: { title: c.introTitle, description: c.introSub, locale: "ar_IL", images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }] },
};

export default function BdikaPageAr() {
  return (
    <>
      <DocumentLang lang="ar" />
      <PublicAnalytics />
      <ClinicQuiz lang="ar" />
    </>
  );
}
