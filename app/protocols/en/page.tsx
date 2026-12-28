// app/protocols/en/page.tsx
//
// "512 פרוטוקולים" sold on its own, in en (lib/bookSale.ts). Exists only while BOOK_SALE_ENABLED is on: otherwise a plain 404, so
// nothing about a sale that is not live can be seen (owner rule: nothing inactive is shown).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { bookSaleEnabled } from '@/lib/bookSale';
import SalePage from '../SalePage';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '512 Protocols · Kalmea', description: 'The Kalmea protocol book: 512 treatments, step by step.' };

export default function BookSaleEN() {
  if (!bookSaleEnabled()) notFound();
  return <SalePage lang="en" />;
}
