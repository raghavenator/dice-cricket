import { useEffect, useState, type KeyboardEvent } from 'react';
import { Die } from '../components/Die';
import { getTeam, currentInnings } from '../engine/match';
import { formatOvers } from '../engine/stats';
import { useGame } from '../store/useGameStore';

/** Up and Down move between menu items, like a console title screen. */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
  if (items.length === 0) return;
  e.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
  items[next].focus();
}

/** Each menu item's place in the slide-in, one after another. */
const order = (i: number) => ({ ['--i' as string]: i });

/** Pips on each face, as cells 1-9 of a 3x3 grid (row by row). */
const FACES: Record<number, number[]> = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

/** A flat die face at the left of a menu item: the items count one to six down the menu. */
function MenuDie({ value }: { value: number }) {
  return (
    <span className="menu-die" aria-hidden>
      {FACES[value].map((c) => (
        <span
          key={c}
          className={value === 1 ? 'menu-pip menu-pip-red' : 'menu-pip'}
          style={{ gridArea: `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}` }}
        />
      ))}
    </span>
  );
}

const TITLE_ROLL_EVERY_MS = 5000;
const TITLE_ROLL_MS = 1000;
/** Rests at an angle like the dice emoji: its top and right side show beside the number facing you. */
const TITLE_TILT: [number, number] = [-24, -32];

/** The title's die: every few seconds it hops and rolls to a different number. Still for anyone who prefers less motion. */
function TitleDie() {
  const [roll, setRoll] = useState({ value: 6, id: 0 });

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const next = () =>
      setRoll((r) => {
        // Never the same number twice in a row, so every roll visibly changes.
        const value = 1 + ((r.value + Math.floor(Math.random() * 5)) % 6);
        return { value, id: r.id + 1 };
      });
    const first = window.setTimeout(next, 1200);
    const every = window.setInterval(next, TITLE_ROLL_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);

  return (
    // Two identical hops taken in turn: changing the animation's name restarts it, while the die keeps its last face.
    <div className={`title-dice ${roll.id ? `title-dice-hop-${roll.id % 2}` : ''}`} aria-hidden>
      <Die value={roll.value} rollId={roll.id} duration={TITLE_ROLL_MS} size={52} tilt={TITLE_TILT} />
    </div>
  );
}

export function Home() {
  const go = useGame((s) => s.go);
  const live = useGame((s) => s.live);
  const tournaments = useGame((s) => s.tournaments);
  const active = tournaments.filter((t) => t.status === 'active').length;
  const activeSeries = useGame((s) => s.series.filter((x) => x.status === 'active').length);
  const resumable = live && !live.match.result ? live.match : null;
  const inProgress = active + activeSeries;
  const score = resumable && currentInnings(resumable);

  const items: { key: string; label: string; extra?: string; featured?: boolean; onClick: () => void }[] = [
    ...(import.meta.env.VITE_ONLINE_URL
      ? [{ key: 'online', label: 'Online 1v1', extra: 'Play someone now', featured: true, onClick: () => window.location.assign('./online.html') }]
      : []),
    ...(resumable && score
      ? [
          {
            key: 'resume',
            label: 'Resume Match',
            extra: `${getTeam(resumable, score.battingTeamId).short} ${score.runs}/${score.wickets} (${formatOvers(score.legalBalls)})`,
            onClick: () => go({ name: 'match' }),
          },
        ]
      : []),
    { key: 'sim', label: 'Local Sim', extra: inProgress > 0 ? `${inProgress} in progress` : undefined, onClick: () => go({ name: 'localSim' }) },
    { key: 'teams', label: 'Teams', onClick: () => go({ name: 'teams' }) },
    { key: 'stats', label: 'Stats & History', onClick: () => go({ name: 'stats' }) },
    { key: 'backup', label: 'Backup & Restore', onClick: () => go({ name: 'backup' }) },
  ];

  return (
    <div className="screen home">
      <div className="title-screen">
        <header className="title-head">
          <TitleDie />
          <h1 className="title-logo">
            D<span className="title-logo-red">i</span>ce Cr<span className="title-logo-red">i</span>cket
          </h1>
        </header>

        <nav className="title-menu home-menu dice-menu" aria-label="Main menu" onKeyDown={moveFocus}>
          {items.map((it, i) => (
            <button
              key={it.key}
              className={it.featured ? 'title-item title-featured' : 'title-item'}
              style={order(i)}
              onClick={it.onClick}
            >
              {it.featured && <span className="title-shine" aria-hidden />}
              <MenuDie value={(i % 6) + 1} />
              <span className="dice-label">
                {it.label}
                {it.extra && <span className="title-extra">{it.extra}</span>}
              </span>
            </button>
          ))}
        </nav>
        <p className="title-tagline title-rules">One die. 1–4 and 6 score runs, and a 5 means a wicket check.</p>
      </div>
    </div>
  );
}
