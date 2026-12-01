import type { AutoSettings } from './protocol';
import { useOnline } from './useOnlineStore';

const DICE: { what: keyof AutoSettings; label: string; name: string; help: string }[] = [
  { what: 'roll', label: 'Roll', name: 'Auto roll', help: 'Rolls for you when you are batting' },
  { what: 'batter', label: 'Bat', name: 'Auto batsman', help: 'Sends in the next player in your batting order' },
  { what: 'bowler', label: 'Bowl', name: 'Auto bowler', help: 'Follows your bowling order, or chooses for you' },
];

/** A die face showing three. */
const RollIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="4" fill="#fbf7ef" stroke="#2a2a2a" strokeWidth="1" />
    <circle cx="8" cy="8" r="2" fill="#1d1d1d" />
    <circle cx="12" cy="12" r="2" fill="#1d1d1d" />
    <circle cx="16" cy="16" r="2" fill="#1d1d1d" />
  </svg>
);

/** A cricket bat, angled as if playing a shot. */
const BatIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <g transform="rotate(35 12 12)">
      <rect x="11" y="0.5" width="2" height="7.5" rx="1" fill="#f3e9d2" />
      <rect x="10.5" y="2.5" width="3" height="4.5" rx="1.2" fill="#1d1d1d" />
      <path d="M8.8 8h6.4v12.6a2.6 2.6 0 0 1-2.6 2.6h-1.2a2.6 2.6 0 0 1-2.6-2.6z" fill="#f1d9a6" stroke="#8a6a35" strokeWidth="0.9" />
      <path d="M12 9.5v12" stroke="#d9bb7f" strokeWidth="0.8" />
    </g>
  </svg>
);

/** A red cricket ball with its seam. */
const BallIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <circle cx="12" cy="12" r="9" fill="#b3121f" stroke="#fff" strokeWidth="1.2" />
    <path d="M7.2 5.4c3 3.6 3 9.6 0 13.2M16.8 5.4c-3 3.6-3 9.6 0 13.2" fill="none" stroke="#fff" strokeWidth="1" strokeDasharray="1.4 1.2" />
  </svg>
);

const ICON: Record<keyof AutoSettings, () => JSX.Element> = { roll: RollIcon, batter: BatIcon, bowler: BallIcon };

/**
 * The three Auto switches on the online match screen, always in view beside Roll: a die each for Roll, Bat and Bowl,
 * lit red when on and grey when off, with the state written under it. A tap flips it, at any time.
 */
export function AutoDice({ auto }: { auto: AutoSettings }) {
  const send = useOnline((s) => s.send);
  return (
    <div className="auto-dice" role="group" aria-label="Auto settings">
      {DICE.map(({ what, label, name, help }) => {
        const on = auto[what];
        const Icon = ICON[what];
        return (
          <button
            key={what}
            className={`auto-die ${on ? 'auto-die-on' : ''}`}
            aria-pressed={on}
            aria-label={name}
            title={`${name} is ${on ? 'on' : 'off'}: ${help.toLowerCase()}`}
            onClick={() => send({ t: 'setAuto', what, on: !on })}
          >
            <span className="auto-die-face"><Icon /></span>
            <span className="auto-die-label">{label}</span>
            <span className="auto-die-state">{on ? 'On' : 'Off'}</span>
          </button>
        );
      })}
    </div>
  );
}
