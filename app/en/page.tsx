// app/en/page.tsx
//
// Kalmea's homepage in English (owner, 2026-12-15), for English-speaking estheticians and nail techs in Israel: the same
// page as / (app/LandingPage.jsx), left to right, with a real sign-up (/signup/en) that opens her business in English.
// Until 2026-12-15 this was a separate "Get early access" page that only collected an email, because sign-up was
// Hebrew-only. Words: lib/i18n/strings/site.en.json.
import { createClient } from "@/lib/supabase/server";
import { verifiedUserFromSession } from "@/lib/supabase/sessionGate";
import LandingPage from "../LandingPage";
import LandingV2 from "../landing/LandingV2";
import { LANDING_V2 } from "@/lib/landingVersion";
import { siteAlternates } from "@/lib/i18n/siteTr";

const TITLE = "Kalmea: run your beauty business, for estheticians and nail techs";
const DESCRIPTION = "Appointments, clients, payments and marketing in one place, for estheticians and nail technicians who work alone. First month free.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: siteAlternates("/", "en"),
  openGraph: {
    title: TITLE,
    description: "Calendar, clients, payments and marketing in one place. First month free.",
    locale: "en_IL",
    images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-1200x630.jpg"] },
};

export default async function EnglishHome() {
  const supabase = await createClient();
  const user = await verifiedUserFromSession(supabase);
  return LANDING_V2 ? <LandingV2 signedIn={!!user} lang="en" /> : <LandingPage signedIn={!!user} lang="en" />;
}
