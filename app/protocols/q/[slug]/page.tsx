// One public question from the book (lib/bookQuestions.ts), in he. Only while the book is on sale.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { bookSaleEnabled } from '@/lib/bookSale';
import { QuestionPage, questionMeta } from '../QuestionPage';
import { questionContent } from '../content';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = questionContent('he', (await params).slug);
  return c ? questionMeta('he', c) : {};
}

export default async function Question({ params }: Props) {
  if (!bookSaleEnabled()) notFound();
  const c = questionContent('he', (await params).slug);
  if (!c) notFound();
  return <QuestionPage lang="he" c={c} />;
}
