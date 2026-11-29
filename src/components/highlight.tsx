import type { ReactNode } from 'react';

/** Commentary text with FOUR! / SIX! / OUT! picked out in their colours. */
const HIGHLIGHT: Record<string, string> = { 'FOUR!': 'comm-four', 'SIX!': 'comm-six', 'OUT!': 'comm-out' };

export function highlight(text: string): ReactNode[] {
  return text.split(/(FOUR!|SIX!|OUT!)/).map((part, i) =>
    HIGHLIGHT[part] ? <span key={i} className={HIGHLIGHT[part]}>{part}</span> : part,
  );
}
