// lib/cancelSummary.ts
//
// After she cancels an appointment, one summary message instead of up to four (owner decision 5, 2026-12-15).
// Right away she still gets "התור בוטל" with its undo button - that is the cancel itself, and undo has to be one tap away.
// Once the undo window has closed, everything that ran because of the cancel (the message to the client, the offer to the
// waiting list, the offer to fill the slot) used to arrive as its own toast, seconds apart. Now each step only returns its
// line, and she gets them together in one message. A step with nothing to say returns null and adds nothing.

export type CancelLine = { text: string; kind?: 'success' | 'info' | 'error' } | null | undefined;
export type CancelSummary = { text: string; kind: 'success' | 'info' | 'error' };

/** One message from the steps' lines, or null when none of them had anything to say. The most serious kind wins. */
export function cancelSummary(lines: readonly CancelLine[]): CancelSummary | null {
  const real = (lines || []).filter((l): l is { text: string; kind?: 'success' | 'info' | 'error' } => !!l && typeof l.text === 'string' && l.text.trim() !== '');
  if (real.length === 0) return null;
  const kind: CancelSummary['kind'] = real.some((l) => l.kind === 'error') ? 'error' : real.some((l) => l.kind === 'info') ? 'info' : 'success';
  const text = real.map((l) => {
    const t = l.text.trim();
    return /[.!?:]$/.test(t) ? t : `${t}.`;
  }).join(' ');
  return { text, kind };
}
