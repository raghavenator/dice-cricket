import { useEffect, useRef, useState, type ReactNode } from 'react';
import { highlight } from './highlight';

/**
 * The match controls over the bottom of the 3D stage, shared by both games: the dice in the bottom-left corner, the
 * actions (a "more" menu, Auto, and a big round Roll) in the bottom-right, and between them, just above, either the
 * latest commentary as bubbles or a sheet (a pick, the result) when there is something to do.
 */
export function GamePad({ dice, actions, sheet, feed }: { dice: ReactNode; actions: ReactNode; sheet?: ReactNode; feed?: ReactNode }) {
  return (
    <div className="pad">
      <div className="pad-above">{sheet || feed}</div>
      <div className="pad-row">
        <div className="pad-dice">{dice}</div>
        <div className="pad-actions">{actions}</div>
      </div>
    </div>
  );
}

/**
 * The latest few lines of commentary as bubbles: the newest at the bottom, nearest the buttons, popping in;
 * older ones above it, fading. A four, six or wicket is edged in its colour.
 */
export function CommentaryFeed({ lines, max = 3, empty }: { lines: string[]; max?: number; empty?: ReactNode }) {
  if (!lines.length) return empty ? <div className="pad-feed"><p className="pad-bubble pad-bubble-new">{empty}</p></div> : null;
  const shown = lines.slice(0, max).reverse();
  return (
    <div className="pad-feed" aria-live="polite">
      {shown.map((c, i) => {
        const age = shown.length - 1 - i;
        const kind = c.includes('OUT!') ? 'out' : c.includes('SIX!') ? 'six' : c.includes('FOUR!') ? 'four' : '';
        return (
          <p
            key={`${lines.length - age}-${c}`}
            className={`pad-bubble pad-age-${age} ${age === 0 ? 'pad-bubble-new' : ''} ${kind ? `pad-bubble-${kind}` : ''}`}
            aria-hidden={age > 0 || undefined}
          >
            {highlight(c)}
          </p>
        );
      })}
    </div>
  );
}

/** The "⋯" button and the menu it opens above it (settings and less-used controls). Closes on a tap outside. */
export function PadMore({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="pad-more" ref={box}>
      <button className={`pad-btn pad-more-btn ${open ? 'pad-btn-on' : ''}`} aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden>⋯</span>
      </button>
      {open && (
        // A button marked data-close closes the menu as well as doing its job.
        <div className="pad-menu" role="dialog" aria-label={label} onClick={(e) => (e.target as HTMLElement).closest('[data-close]') && setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * A panel over the field just above the controls, for a decision (a pick) or the result. `timer` drains a thin bar
 * along its top edge over the time left (keyed by `timerKey`, so each new deadline starts it full).
 */
export function PadSheet({ kicker, title, aside, tone, timer, children }: {
  kicker?: ReactNode; title: ReactNode; aside?: ReactNode; tone?: 'wicket'; timer?: { ms: number; key: string | number }; children?: ReactNode;
}) {
  return (
    <section className={`pad-sheet ${tone ? `pad-sheet-${tone}` : ''}`} aria-label={typeof title === 'string' ? title : undefined}>
      {timer && <span key={timer.key} className="pad-timer" style={{ animationDuration: `${Math.max(0, timer.ms)}ms` }} aria-hidden />}
      <header className="pad-sheet-head">
        <span className="pad-sheet-titles">
          {kicker && <span className="pad-kicker">{kicker}</span>}
          <span className="pad-title">{title}</span>
        </span>
        {aside && <span className="pad-aside">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

export interface PickRowProps {
  /** Batting position or shirt number, shown small on the left. */
  no?: number | string;
  name: string;
  /** Marked as a bowler in the team (a small red ball beside the name). */
  bowler?: boolean;
  /** Figures or similar, right-aligned. */
  stat?: string;
  /** Why it can't be picked, or "suggested". */
  note?: string;
  suggested?: boolean;
  disabled?: boolean;
  onPick: () => void;
}

/** A list of players to pick from: one row each, the suggested one marked with a bar in the team's colour. */
export function PickList({ rows, label }: { rows: (PickRowProps & { id: string })[]; label: string }) {
  return (
    <div className="pick-list" role="list" aria-label={label}>
      {rows.map((r) => (
        <button
          key={r.id}
          role="listitem"
          className={`pick-row ${r.suggested ? 'pick-row-sugg' : ''}`}
          disabled={r.disabled}
          onClick={r.onPick}
          title={r.note}
        >
          <span className="pick-no">{r.no ?? ''}</span>
          <span className="pick-name">
            <span className="pick-full">{r.name}</span>
            <span className="pick-last">{lastWord(r.name)}</span>
            {r.bowler && <span className="pick-ball" title="Bowler" aria-label="bowler" />}
          </span>
          {r.note && <span className="pick-note">{r.note}</span>}
          {r.stat && <span className="pick-stat">{r.stat}</span>}
        </button>
      ))}
    </div>
  );
}

const lastWord = (s: string) => s.trim().split(/\s+/).pop() || s;
