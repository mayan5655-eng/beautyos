// app/protocols/welcome/ar/page.tsx
//
// Where Grow sends a "512 פרוטוקולים" buyer after paying (ar). Not behind BOOK_SALE_ENABLED: a buyer who paid must always land
// somewhere. Without a valid one-time link it says only that the link is not valid (app/protocols/welcome/WelcomePage.tsx).
import type { Metadata } from 'next';
import WelcomePage from '.././WelcomePage';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '512 · Kalmea', robots: { index: false, follow: false } };

export default function BookWelcomeAR() {
  return <WelcomePage lang="ar" />;
}
