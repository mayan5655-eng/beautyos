// One public question from the book (lib/bookQuestions.ts), in ar. Only while the book is on sale.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { bookSaleEnabled } from '@/lib/bookSale';
import { QuestionPage, questionMeta } from '../../../q/QuestionPage';
import { questionContent } from '../../../q/content';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = questionContent('ar', (await params).slug);
  return c ? questionMeta('ar', c) : {};
}

export default async function Question({ params }: Props) {
  if (!bookSaleEnabled()) notFound();
  const c = questionContent('ar', (await params).slug);
  if (!c) notFound();
  return <QuestionPage lang="ar" c={c} />;
}
