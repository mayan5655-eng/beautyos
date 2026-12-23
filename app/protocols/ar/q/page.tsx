// The list of public questions from the book (lib/bookQuestions.ts), in ar. Only while the book is on sale.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { bookSaleEnabled } from '@/lib/bookSale';
import { QuestionList, listMeta } from '../../q/QuestionPage';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = listMeta('ar');

export default function Questions() {
  if (!bookSaleEnabled()) notFound();
  return <QuestionList lang="ar" />;
}
