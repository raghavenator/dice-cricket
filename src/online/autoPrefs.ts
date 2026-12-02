import { ALIAS } from './alias';
import type { AutoSettings } from './protocol';

const KEY = `dice-cricket-online-auto${ALIAS}`;

/** Auto roll, Auto batsman and Auto bowler all start off, until the player turns one on. */
export const DEFAULT_AUTO: AutoSettings = { roll: false, batter: false, bowler: false };

/** The player's Auto switches, remembered in this browser and applied to every room they join. */
export function loadAutoPrefs(): AutoSettings {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof AutoSettings, unknown>>;
    return {
      roll: o.roll === true,
      batter: o.batter === true,
      bowler: o.bowler === true,
    };
  } catch {
    return { ...DEFAULT_AUTO };
  }
}

export function saveAutoPref(what: keyof AutoSettings, on: boolean): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadAutoPrefs(), [what]: on }));
  } catch {
    // Not remembered: the next room starts with the default.
  }
}
