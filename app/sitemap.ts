// app/sitemap.ts
//
// /sitemap.xml used to be answered by app/[slug]/page.tsx - the catch-all for a tenant's booking page - with its
// "no business at this address" HTML and a 200 (the same bug robots.ts was written for). A file-convention route
// outranks the dynamic segment.
//
// Lists the pages that are Kalmea's own and meant to be found. Businesses' booking pages are deliberately NOT
// listed: a cosmetician's page is hers to share, and putting every one of them in a public index is a decision
// for her (an opt-in), not a default.

import type { MetadataRoute } from 'next';
import { APP_URL } from '../lib/appUrl.ts';
import { bookSaleEnabled } from '../lib/bookSale.ts';
import { BOOK_QUESTIONS, questionPath } from '../lib/bookQuestions.ts';

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [['/', 1], ['/ar', 0.9], ['/en', 0.9], ['/signup', 0.8], ['/signup/ar', 0.7], ['/signup/en', 0.7], ['/demo', 0.7], ['/privacy', 0.3], ['/terms', 0.3], ['/privacy/ar', 0.2], ['/privacy/en', 0.2], ['/terms/ar', 0.2], ['/terms/en', 0.2], ['/accessibility/ar', 0.2], ['/accessibility/en', 0.2], ['/accessibility', 0.3], ['/tutorials', 0.5], ['/calculator', 0.7], ['/calculator/ar', 0.6], ['/calculator/en', 0.6], ['/bdika', 0.7], ['/bdika/ar', 0.6]];
  // The book and its public question pages (lib/bookQuestions.ts), only while the book is on sale (they 404 otherwise).
  if (bookSaleEnabled()) {
    pages.push(['/protocols', 0.8], ['/protocols/ar', 0.7], ['/protocols/q', 0.6], ['/protocols/ar/q', 0.5]);
    for (const q of BOOK_QUESTIONS) pages.push([questionPath('he', q.slug), 0.6], [questionPath('ar', q.slug), 0.5]);
  }
  return pages.map(([path, priority]) => ({ url: `${APP_URL}${path}`, priority }));
}
