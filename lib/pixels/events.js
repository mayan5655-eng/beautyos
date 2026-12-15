// lib/pixels/events.js
//
// Fires conversion events through whatever pixel the page actually loaded. Each call is a no-op when its pixel is absent
// (no ID set, blocked by the visitor, not loaded yet), and can never throw into the booking / signup flow.

const safe = (fn) => { try { fn(); } catch { /* tracking must never break a booking or a signup */ } };

/** A client finished booking on a cosmetician's page (tenant pixels only exist there). */
export function trackBookingDone() {
  if (typeof window === 'undefined') return;
  safe(() => { if (typeof window.fbq === 'function') { window.fbq('track', 'Schedule'); window.fbq('track', 'Lead'); } });
  safe(() => { if (window.ttq && typeof window.ttq.track === 'function') window.ttq.track('SubmitForm'); });
  safe(() => { if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead'); });
}
