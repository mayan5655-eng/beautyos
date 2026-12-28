// app/bdika/page.tsx
//
// "בדיקה קצרה לקליניקה שלך" - the public clinic check (owner, 2026-12-21): where the organic reels send people. 7 questions,
// a result that names the problem without solving it, a line of hope, the free month, and an optional "call me back".
// Arabic: app/bdika/ar. Copy and scoring: lib/clinicQuiz.ts. Optional details: app/api/quiz-lead.
import ClinicQuiz from "./ClinicQuiz";
import PublicAnalytics from "../PublicAnalytics";
import { COPY } from "@/lib/clinicQuiz";
import "../calculator/calculator.css";
import "./quiz.css";

const c = COPY.he;

export const metadata = {
  title: c.title,
  description: c.description,
  alternates: { canonical: "/bdika", languages: { he: "/bdika", ar: "/bdika/ar" } },
  openGraph: { title: c.introTitle, description: c.introSub, locale: "he_IL", images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }] },
};

export default function BdikaPage() {
  return (
    <>
      <PublicAnalytics />
      <ClinicQuiz lang="he" />
    </>
  );
}
