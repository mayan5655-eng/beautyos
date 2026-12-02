// app/new/page.tsx
//
// The workshop-design draft lived here on 2026-12-02 until it became the real landing page (app/LandingPage.jsx) the same
// day. Kept as a permanent redirect so links already shared to /new still land on it.
import { permanentRedirect } from "next/navigation";

export default function NewLandingRedirect() {
  permanentRedirect("/");
}
