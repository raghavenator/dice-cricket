import { useEffect, useRef, useState } from 'react';

export type ScoreFlashKind = 'four' | 'six' | 'wicket';

/** How long the score glows before it starts to change, and the time between each run or wicket ticking on. */
export const TICK_DELAY_MS = 350;
export const TICK_STEP_MS = 75;

interface Props {
  runs: number;
  wickets: number;
  /** Which innings this is: a new innings shows its score straight away. */
  inningsKey: number;
  /** The latest boundary or wicket (its id changes for each one). */
  flash: { id: number; kind: ScoreFlashKind } | null;
}

/**
 * The big runs/wickets on the scoreboard. After a four or six the runs glow (after a wicket, the wickets) in that ball's colour
 * (blue, purple, red, as in the commentary), then counts the runs on one by one, or the wicket, with a little pop
 * on each tick. Other balls change it at once. Shared by the offline and online match screens.
 */
export function ScoreTicker({ runs, wickets, inningsKey, flash }: Props) {
  const [shown, setShown] = useState({ runs, wickets });
  const [glow, setGlow] = useState<{ id: number; kind: ScoreFlashKind } | null>(null);
  const [tick, setTick] = useState(0);
  const lastFlash = useRef(flash?.id ?? 0);
  const lastInnings = useRef(inningsKey);
  const target = useRef({ runs, wickets });
  /** The score before the latest change, and when it changed: the boundary or wicket can arrive a moment after the score. */
  const before = useRef({ runs, wickets });
  const changedAt = useRef(0);
  const timers = useRef<number[]>([]);
  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  useEffect(() => {
    const now = { runs, wickets };
    const changed = runs !== target.current.runs || wickets !== target.current.wickets;
    if (changed) {
      before.current = target.current;
      target.current = now;
      changedAt.current = performance.now();
    }
    const isNewFlash = flash != null && flash.id !== lastFlash.current;
    const sameInnings = inningsKey === lastInnings.current;
    lastFlash.current = flash?.id ?? 0;
    lastInnings.current = inningsKey;
    clear();

    if (!sameInnings) {
      setGlow(null);
      setShown(now);
      return;
    }
    if (isNewFlash) {
      setGlow(flash);
      const from = performance.now() - changedAt.current < 600 ? before.current : now;
      const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce || runs < from.runs || wickets < from.wickets) {
        setShown(now);
        return;
      }
      // Glow on the old score, then count the runs on one by one, then the wicket.
      setShown(from);
      const steps: { runs: number; wickets: number }[] = [];
      for (let r = from.runs + 1; r <= runs; r++) steps.push({ runs: r, wickets: from.wickets });
      for (let w = from.wickets + 1; w <= wickets; w++) steps.push({ runs, wickets: w });
      steps.forEach((step, i) =>
        timers.current.push(
          window.setTimeout(() => {
            setShown(step);
            setTick((t) => t + 1);
          }, TICK_DELAY_MS + i * TICK_STEP_MS),
        ),
      );
      return;
    }
    // Any other ball: show it straight away (after a moment, in case its boundary or wicket is just behind it).
    if (changed) timers.current.push(window.setTimeout(() => setShown(now), 50));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, wickets, inningsKey, flash?.id]);

  // Only the part that changed lights up: the runs for a four or six, the wickets for a wicket.
  const lit = glow ? (glow.kind === 'wicket' ? 'wickets' : 'runs') : null;
  const part = (name: 'runs' | 'wickets', value: number) => (
    <span key={`${name}-${lit === name ? glow!.id : 0}`} className={`sb-ticker-part ${lit === name ? `sb-ticker-${glow!.kind}` : ''}`}>
      <span key={lit === name ? tick : 0} className={lit === name && tick ? 'sb-ticker-pop' : undefined}>{value}</span>
    </span>
  );
  return (
    <span className="sb-ticker">
      {part('runs', shown.runs)}/{part('wickets', shown.wickets)}
    </span>
  );
}
