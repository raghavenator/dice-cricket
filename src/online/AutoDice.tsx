import { AutoDie } from '../components/AutoDie';
import { saveAutoPref } from './autoPrefs';
import type { AutoSettings } from './protocol';
import { useOnline } from './useOnlineStore';

const DICE: { what: keyof AutoSettings; icon: 'roll' | 'bat' | 'bowl'; label: string; name: string; help: string }[] = [
  { what: 'roll', icon: 'roll', label: 'Roll', name: 'Auto roll', help: 'rolls for you when you are batting' },
  { what: 'batter', icon: 'bat', label: 'Bat', name: 'Auto batsman', help: 'sends in the next player in your batting order' },
  { what: 'bowler', icon: 'bowl', label: 'Bowl', name: 'Auto bowler', help: 'follows your bowling order, or chooses for you' },
];

/**
 * The three Auto switches on the online match screen, always in view beside Roll: a die each for Roll, Bat and Bowl
 * (the shared AutoDie). A tap flips it, at any time.
 */
export function AutoDice({ auto }: { auto: AutoSettings }) {
  const send = useOnline((s) => s.send);
  return (
    <div className="auto-dice" role="group" aria-label="Auto settings">
      {DICE.map(({ what, icon, label, name, help }) => (
        <AutoDie key={what} icon={icon} label={label} name={name} help={help} on={auto[what]} onToggle={() => {
          saveAutoPref(what, !auto[what]);
          send({ t: 'setAuto', what, on: !auto[what] });
        }} />
      ))}
    </div>
  );
}
