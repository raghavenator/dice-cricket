import type { KeyboardEvent } from 'react';
import { useGame } from '../store/useGameStore';
import silhouette from '../assets/batter-silhouette.png';

/** Up and Down move between menu items, as on the home screen. */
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

/** The Local Sim menu, laid out like the home screen's. */
export function LocalSim() {
  const go = useGame((s) => s.go);
  const active = useGame((s) => s.tournaments.filter((t) => t.status === 'active').length);
  const activeSeries = useGame((s) => s.series.filter((x) => x.status === 'active').length);

  return (
    <div className="screen home">
      <div className="title-screen">
        <img className="title-silhouette" src={silhouette} alt="" aria-hidden draggable={false} />
        <header className="title-head">
          <h1 className="title-logo title-logo-sub">Local Sim</h1>
          <p className="title-tagline">Play on this device.</p>
        </header>

        <nav className="title-menu home-menu" aria-label="Local Sim" onKeyDown={moveFocus}>
          <button className="title-item" style={order(0)} onClick={() => go({ name: 'exTeams' })}>
            Exhibition Match
          </button>
          <button className="title-item" style={order(1)} onClick={() => go({ name: 'tournaments' })}>
            Tournament
            {active > 0 && <span className="title-extra">{active} in progress</span>}
          </button>
          <button className="title-item" style={order(2)} onClick={() => go({ name: 'seriesList' })}>
            Bilateral Series
            {activeSeries > 0 && <span className="title-extra">{activeSeries} in progress</span>}
          </button>
          <button className="title-item title-back" style={order(3)} onClick={() => go({ name: 'home' })}>
            ← Home
          </button>
        </nav>
      </div>
    </div>
  );
}
