import { useEffect, useState, type CSSProperties } from 'react';

/** Pips on each face, as cells 1-9 of a 3x3 grid (row by row). */
const FACES: Record<number, number[]> = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
/** Faces in screen order, so that neighbours never match. */
const ORDER = [6, 3, 1, 4, 5, 2, 6, 4, 2, 5, 3, 1, 4, 6, 2, 5, 1, 3];

/** About 10 dice on a phone, 20 on a laptop, never more than 22. */
const diceFor = (width: number) => Math.max(10, Math.min(22, Math.round((4 + width / 110) * 1.25)));

/**
 * The page backdrop, behind everything in both games: floodlight beams sweeping over the green (a third in the
 * middle on wide screens) and faint dice drifting up through it. CSS animations only. During a match (the swipe
 * layout) the dice go and the beams hold still; with reduced motion everything holds still.
 */
export function Backdrop() {
  const [count, setCount] = useState(() => (typeof window === 'undefined' ? 8 : diceFor(window.innerWidth)));
  useEffect(() => {
    const onResize = () => setCount(diceFor(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const dice = Array.from({ length: count }, (_, i) => {
    const face = ORDER[i % ORDER.length];
    const dur = 22 + ((i * 7) % 13);
    return {
      face,
      small: i % 2 === 1,
      style: {
        // Spread evenly across the width, nudged so they don't rise in columns.
        left: `${((i + 0.5) / count) * 100 + (((i * 37) % 7) - 3)}%`,
        animationDuration: `${dur}s`,
        // Started part-way, so the screen opens already full of dice.
        animationDelay: `-${((i * 5.3) % dur).toFixed(1)}s`,
        // Where it sits when nothing moves (reduced motion).
        '--still-y': `${-12 - ((i * 41) % 76)}vh`,
      } as CSSProperties,
      spin: i % 3 === 0 ? 'bd-die bd-ccw' : 'bd-die',
    };
  });

  return (
    <div className="backdrop" aria-hidden>
      <div className="bd-beam bd-beam-l" />
      <div className="bd-beam bd-beam-m" />
      <div className="bd-beam bd-beam-r" />
      {dice.map((d, i) => (
        <span key={i} className={d.small ? 'bd-rise bd-small' : 'bd-rise'} style={d.style}>
          <span className={d.spin}>
            {FACES[d.face].map((c) => (
              <span
                key={c}
                className={d.face === 1 ? 'bd-pip bd-pip-red' : 'bd-pip'}
                style={{ gridArea: `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}` }}
              />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}
