// app/ar/page.tsx
//
// Kalmea's homepage in Arabic (owner, 2026-12-15), for Arabic-speaking beauticians and nail techs in Israel: the same page
// as / (app/LandingPage.jsx), right to left, with a real sign-up (/signup/ar) that opens her business in Arabic. The words
// (lib/i18n/strings/site.ar.json) are in the everyday Arabic of beauticians in the north and the Triangle, not formal MSA.
import { createClient } from "@/lib/supabase/server";
import { verifiedUserFromSession } from "@/lib/supabase/sessionGate";
import LandingPage from "../LandingPage";
import LandingV2 from "../landing/LandingV2";
import { LANDING_V2 } from "@/lib/landingVersion";
import { siteAlternates } from "@/lib/i18n/siteTr";

const TITLE = "Kalmea: إدارة مصلحتك، لخبيرات التجميل والأظافر";
const DESCRIPTION = "مواعيد، زبونات، دفعات وتسويق بمكان واحد، لخبيرات التجميل والأظافر اللي بشتغلوا لحالهن. أول شهر مجاني.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: siteAlternates("/", "ar"),
  openGraph: {
    title: TITLE,
    description: "مواعيد، زبونات، دفعات وتسويق بمكان واحد. أول شهر مجاني.",
    locale: "ar_IL",
    images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-1200x630.jpg"] },
};

export default async function ArabicHome() {
  const supabase = await createClient();
  const user = await verifiedUserFromSession(supabase);
  return LANDING_V2 ? <LandingV2 signedIn={!!user} lang="ar" /> : <LandingPage signedIn={!!user} lang="ar" />;
}
