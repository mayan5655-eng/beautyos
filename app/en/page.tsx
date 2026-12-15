// app/en/page.tsx
//
// Kalmea in English (owner, 2026-12-02: "תבנה"), for the stage abroad, partners and press. Same workshop design as the
// Hebrew landing (app/LandingPage.jsx, app/landing/waller.css), left to right.
//
// What it does NOT do yet, on purpose:
//   - Send anyone to /signup: sign-up and onboarding are Hebrew-only, and international pricing is not decided. The call to
//     action is "Get early access" by email (Kalmea's contact address, owner decision 2026-11-16).
//   - Claim automatic WhatsApp replies: "coming soon" until the central number sends, as on the Hebrew page.
//   - Show any rating, user count or testimonial: Kalmea has none yet. The quotes are real, public, and attributed.

import Image from "next/image";
import Link from "next/link";
import DemoVideo from "../landing/DemoVideo";
import Motion from "../landing/Motion";
import PublicAnalytics from "../PublicAnalytics";
import Icon from "../Icon";
import { PLAN_PRICES } from "@/lib/pricing";
import "../landing/waller.css";
import { DocumentLang } from "@/lib/i18n/react";

export const metadata = {
  title: "Kalmea: the team a solo esthetician never had",
  description: "Self-booking, reminders, client win-back, checkout and marketing in one place, for estheticians and nail technicians who work alone. Built by an esthetician.",
  alternates: { languages: { he: "/", en: "/en" } },
  openGraph: {
    title: "Kalmea: the team a solo esthetician never had",
    description: "Self-booking, reminders, client win-back, checkout and marketing in one place. Built by an esthetician.",
    images: [{ url: "/og-1200x630.jpg", width: 1200, height: 630, alt: "Kalmea" }],
  },
};

const CONTACT = "mailto:kalmea.app@gmail.com?subject=" + encodeURIComponent("Early access to Kalmea");

const PAINS = [
  { icon: "chat", h: "Messages you couldn't answer.", p: "You're mid-treatment, the phone buzzes, and by the time your hands are free she has booked somewhere else." },
  { icon: "package", h: "Five tools, five bills.", p: "Calendar, checkout, invoices, design and marketing. And none of them talk to each other." },
  { icon: "megaphone", h: "No time to market.", p: "You're the therapist, the receptionist and the social media manager. Marketing waits until the end of the day, again." },
];

const CLIPS = [
  { id: "booking", title: "A client books herself", text: "From your link, even in the middle of the night." },
  { id: "messages", title: "Messages, ready to send", text: "Reminders and win-back notes. You review and send." },
  { id: "leads", title: "A new inquiry", text: "And she doesn't get lost between messages." },
];

const STEPS = [
  { icon: "person", b: "Sign up", p: "Email and password. No credit card." },
  { icon: "contacts", b: "Bring your clients", p: "From your phone contacts or a pasted list, no retyping." },
  { icon: "share", b: "Share your link", p: "In your Instagram bio and on WhatsApp. Clients book themselves." },
];

// Real words of solo estheticians and nail techs, public sources, as said (2026-12-02 workshop research). Not Kalmea customers.
const EP = "https://www.buzzsprout.com/2384812/episodes/";
const VOICES = [
  { text: "The problem was my business never turned off.", who: "Esthetician, The Esthetician Podcast, ep. 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "I would go home and my phone would be going off.", who: "Esthetician, The Esthetician Podcast, ep. 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "I'd be with my family, but like I wasn't really with my family.", who: "Esthetician, The Esthetician Podcast, ep. 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "I'm still in that phase where I just hope that someone rebooks.", who: "Esthetician, The Esthetician Podcast, ep. 108", url: EP + "18684582-108-booked-one-week-dead-the-next-fix-this" },
  { text: "I'm just so busy, I just don't have time to market that.", who: "Esthetician, The Esthetician Podcast, ep. 79", url: EP + "17576344-079-too-busy-is-killing-your-beauty-business-how-estheticians-can-reclaim-time-profit" },
  { text: "They ghosted me after I sent the price.", who: "Nail technician, Scratch Magazine", url: "https://scratchmagazine.co.uk/feature/nail-pros-clients-digital-ghosting" },
];

const FEATURES: Array<[string, string]> = [
  ["calendar", "Clients book themselves, 24/7"],
  ["clock", "Reminders, ready to send"],
  ["heart", "Win back clients after 90 days"],
  ["refresh", "Fill a freed-up slot"],
  ["sparkle", "Posts and reels in your colours"],
  ["receipt", "Checkout, packages, gift vouchers"],
  ["clipboard", "Digital health declaration"],
  ["chart", "AI business advisor"],
  ["chat", "Booking pages in Hebrew, Arabic, English"],
];

const FAQ = [
  { q: "Who is it for?", a: "Estheticians and nail technicians who work alone: one chair, no front desk." },
  { q: "Is it available outside Israel?", a: "Kalmea runs today in Israel, where it was built. We're preparing the international version now. Write to us for early access." },
  { q: "What does it cost?", a: `The launch price in Israel is ${PLAN_PRICES.launch} shekels a month, final, with no cut of your sales, and the first month is free. International pricing is coming soon.` },
  { q: "Does it answer WhatsApp messages for me?", a: "Not yet. Today clients book themselves from your link and every reminder is prepared for you. Automatic WhatsApp replies about prices and availability are coming soon, and you'll always be able to take over." },
];

export default function EnglishLanding() {
  return (
    <div dir="ltr" lang="en" className="wl">
      {/* <html lang dir> follows the page (app/layout.tsx renders it Hebrew/RTL). */}
      <DocumentLang lang="en" />
      <PublicAnalytics />
      <Motion />

      <nav className="nav" aria-label="Main">
        <span className="b"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={600} height={176} priority /></span>
        <span className="l"><a href="#why">Why</a><a href="#see">In the app</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></span>
        <span className="r"><Link href="/" className="login" hrefLang="he">עברית</Link><a href={CONTACT} className="pill a">Get early access</a></span>
      </nav>

      <header className="hero">
        <div className="bg">
          <Image src="/landing/photo-maayan-treatment.jpg" alt="" fill priority fetchPriority="high" sizes="100vw" style={{ objectFit: "cover", objectPosition: "center 28%" }} />
        </div>
        <div className="in">
          <span className="kick rise">Built by an esthetician, for estheticians and nail techs who work alone</span>
          <h1 className="rise">The team a solo esthetician <em>never had.</em></h1>
          <p className="sub rise d2">Calendar, checkout and marketing in one system. Clients book and reschedule themselves, and reminders are ready to send.</p>
          <div className="acts rise d3">
            <a href={CONTACT} className="pill a">Get early access</a>
            <a href="#see" className="pill g">See it in action</a>
          </div>
          <div className="trust">
            {[["spa", "Built by a working esthetician"], ["percent", "No cut of your sales"], ["home", "Running in her own clinic"]].map(([i, t]) => (
              <span key={t}><Icon name={i} size={18} />{t}</span>
            ))}
          </div>
        </div>
      </header>

      <section className="lines dk" id="why">
        <div className="in">
          <span className="eb">01 / The problem</span>
          <h2 className="hd">Sound familiar? <span>Every week, it costs you.</span></h2>
          {PAINS.map((x, i) => (
            <div className="pn" key={x.h}><span className="pico" aria-hidden="true"><Icon name={x.icon} size={40} strokeWidth={1.5} /><b>0{i + 1}</b></span><div><h3>{x.h}</h3><p>{x.p}</p></div></div>
          ))}
        </div>
        <div className="turn"><h2 className="rv">There&apos;s a better way.</h2></div>
        <span className="thread" aria-hidden="true"><i /><b /></span>
      </section>

      <section className="flood">
        <div className="aur" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="fade" />
        <div className="in">
          <span className="eb" style={{ color: "#fff" }}>02 / The fix</span>
          <div className="fixg">
            <div>
              <h2>Clients book themselves. Even at 22:43.</h2>
              <p>A personal booking link that works around the clock.</p>
              <ul className="chips">
                <li><Icon name="calendar" size={22} />She picks a treatment and a time</li>
                <li><Icon name="moon" size={22} />By morning it&apos;s in your calendar</li>
                <li><Icon name="heart" size={22} />Not back in 90 days? A personal note, ready</li>
              </ul>
            </div>
            <div className="phone"><Image src="/landing/app-booking.jpg" alt="Kalmea's booking page on a phone (in Hebrew)" width={560} height={1212} sizes="(max-width: 820px) 60vw, 260px" /></div>
          </div>
        </div>
      </section>

      <section className="uc" id="see">
        <div className="in">
          <span className="eb">03 / In the app</span>
          <h2>What it really looks like</h2>
          <p className="see">Short recordings from Kalmea, on a sample business (the app is shown in Hebrew).</p>
          <div className="stage">
            {CLIPS.map((c) => (
              <div className="clip" key={c.id}>
                <DemoVideo mp4={`/media/landing-${c.id}.mp4`} poster={`/media/landing-${c.id}.jpg`} label={c.title} width={200} webm={undefined} />
                <h3>{c.title}</h3><p>{c.text}</p>
              </div>
            ))}
          </div>
          <p className="note">Names in the recordings are made up, and no message was actually sent.</p>
        </div>
      </section>

      <section className="flow dk" id="how">
        <div className="glow" aria-hidden="true" />
        <div className="in">
          <span className="eb">04 / How it works</span>
          <h2>Three steps. <em>That&apos;s the whole setup.</em></h2>
          <div className="track">
            <div className="rail" aria-hidden="true"><i /></div>
            {STEPS.map((s, i) => (
              <div className="sp" key={s.b}><span className="n" aria-hidden="true">0{i + 1}</span><b><Icon name={s.icon} size={28} style={{ verticalAlign: "-5px", marginInlineEnd: 10 }} />{s.b}</b><p>{s.p}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="proof" aria-label="What solo estheticians say">
        <div className="in"><span className="eb">In their words</span><h2>What solo estheticians say</h2></div>
        <div className="mq-wrap">
          <div className="mq">
            {[0, 1].map((round) => VOICES.map((v) => (
              <figure className="q" key={`${round}-${v.text}`} aria-hidden={round === 1 ? "true" : undefined}>
                <blockquote>{v.text}</blockquote>
                <figcaption><a href={v.url} target="_blank" rel="noopener noreferrer" tabIndex={round === 1 ? -1 : undefined}>{v.who}</a></figcaption>
              </figure>
            )))}
          </div>
        </div>
        <p className="lab">Real quotes from public sources. They are not Kalmea customers.</p>
      </section>

      <section className="founder">
        <div className="in fg">
          <div>
            <span className="eb">Born in the treatment room</span>
            <h2>Built by an esthetician who uses it every day.</h2>
            <p>Kalmea was built by Maayan Babay, a licensed esthetician who runs her own clinic. She knows the messages between treatments, the calendar that has to stay full and the marketing that waits until the end of the day. Kalmea runs her clinic today.</p>
            <p><a href="https://40under40globe.com/kalmea" target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc-ink)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>Read the profile in 40 Under 40 International</a></p>
          </div>
          <DemoVideo mp4="/media/landing-founder.mp4" poster="/media/landing-founder.jpg" label="Maayan, the founder, on who Kalmea is for (in Hebrew)" width={240} sound webm={undefined} />
        </div>
      </section>

      <section className="pricing" id="pricing">
        <div className="in">
          <span className="eb">05 / Pricing</span>
          <h2>The whole team, one price.</h2>
          <div className="plans">
            <div className="pl">
              <div className="nm">A typical booking app</div>
              <div className="sb">A calendar and reminders. Everything else is extra: marketing, payments, invoices, design.</div>
              <ul><li>Calendar</li><li>Reminders</li></ul>
            </div>
            <div className="pl hot">
              <div className="nm">Kalmea<p className="bd2">Launch price, Israel</p></div>
              <div className="pr">₪{PLAN_PRICES.launch} <span className="per">/ month</span></div>
              <p className="sb">Final price, no cut of your sales. First month free. International pricing coming soon.</p>
              <ul>
                {FEATURES.map(([i, t]) => <li key={t} className="tile"><Icon name={i} size={22} />{t}</li>)}
                <li className="tile soon"><Icon name="whatsapp" size={22} />Automatic WhatsApp replies<span className="tag">Coming soon</span></li>
              </ul>
              <a href={CONTACT} className="pill a">Get early access</a>
            </div>
          </div>
        </div>
      </section>

      <section className="faq" id="faq">
        <div className="in">
          <span className="eb">06 / FAQ</span>
          <h2>Questions, answered</h2>
          {FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </div>
      </section>

      <section className="last">
        <h2>Ready when <em>you are.</em></h2>
        <a href={CONTACT} className="pill d">Get early access</a>
        <p className="fine">Write to us and we&apos;ll reply personally.</p>
      </section>

      <footer className="foot">
        <p>© {new Date().getFullYear()} Kalmea · <Link href="/" hrefLang="he">עברית</Link> · <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></p>
      </footer>
    </div>
  );
}
