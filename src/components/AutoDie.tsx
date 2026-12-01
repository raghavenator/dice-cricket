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

const ICON = { roll: RollIcon, bat: BatIcon, bowl: BallIcon };

/**
 * One Auto switch as a die (both games, styles in styles.css as .auto-die): lit red with a blue rim when on, grey
 * when off, its label and On/Off under it. Put them in an `.auto-dice` row.
 */
export function AutoDie({ icon, label, name, on, help, onToggle }: {
  icon: keyof typeof ICON; label: string; name: string; on: boolean; help: string; onToggle: () => void;
}) {
  const Icon = ICON[icon];
  return (
    <button
      className={`auto-die ${on ? 'auto-die-on' : ''}`}
      aria-pressed={on}
      aria-label={name}
      title={`${name} is ${on ? 'on' : 'off'}: ${help}`}
      onClick={onToggle}
    >
      <span className="auto-die-face"><Icon /></span>
      <span className="auto-die-label">{label}</span>
      <span className="auto-die-state">{on ? 'On' : 'Off'}</span>
    </button>
  );
}
