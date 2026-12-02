import { PRESET_TEAMS } from './presets';

/**
 * Player names can't be typed (so nobody can give a player an inappropriate name): new teams get names made from
 * the sample squads' first names and surnames, and the Teams screen's dice picks another from the same pool.
 */
const split = PRESET_TEAMS.flatMap((t) => t.players.map((p) => p.name.split(' ')));
export const FIRST_NAMES = [...new Set(split.map((n) => n[0]))];
export const SURNAMES = [...new Set(split.map((n) => n.slice(1).join(' ')))];

/** A random name, not one of those in `taken` (the rest of the squad). */
export function randomPlayerName(taken: Iterable<string> = [], rng: () => number = Math.random): string {
  const used = new Set(taken);
  for (let i = 0; i < 200; i++) {
    const name = `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${SURNAMES[Math.floor(rng() * SURNAMES.length)]}`;
    if (!used.has(name)) return name;
  }
  return `${FIRST_NAMES[0]} ${SURNAMES[0]}`;
}

/** Eleven different names for a new squad. */
export function randomSquadNames(rng: () => number = Math.random): string[] {
  const names: string[] = [];
  while (names.length < 11) names.push(randomPlayerName(names, rng));
  return names;
}

/**
 * Team names can't be typed either: a place and a nickname, in the sample teams' style ("Harbour Hawks"), with the
 * short code made from the nickname ("HAW").
 */
export const TEAM_PLACES = ['Harbour', 'Riverside', 'Summit', 'Coastal', 'Desert', 'Northern', 'Southern', 'Eastern', 'Western', 'Valley',
  'Highland', 'Lakeside', 'Island', 'Metro', 'Capital', 'Golden', 'Royal', 'Forest', 'Mountain', 'Bayside'];
export const TEAM_NICKNAMES = ['Hawks', 'Rhinos', 'Strikers', 'Cobras', 'Falcons', 'Knights', 'Lions', 'Tigers', 'Eagles', 'Panthers',
  'Sharks', 'Wolves', 'Bulls', 'Titans', 'Warriors', 'Rangers', 'Raiders', 'Comets', 'Thunder', 'Stallions'];

/** A random team name and its short code, not one of the names or codes in `taken`. */
export function randomTeamName(taken: { name: string; short: string }[] = [], rng: () => number = Math.random): { name: string; short: string } {
  const names = new Set(taken.map((t) => t.name.toLowerCase()));
  const shorts = new Set(taken.map((t) => t.short.toUpperCase()));
  for (let i = 0; i < 400; i++) {
    const nick = TEAM_NICKNAMES[Math.floor(rng() * TEAM_NICKNAMES.length)];
    const name = `${TEAM_PLACES[Math.floor(rng() * TEAM_PLACES.length)]} ${nick}`;
    if (names.has(name.toLowerCase())) continue;
    // The nickname's first three letters, or four if three are taken.
    const short = [nick.slice(0, 3), nick.slice(0, 4)].map((s) => s.toUpperCase()).find((s) => !shorts.has(s));
    if (short) return { name, short };
  }
  return { name: `${TEAM_PLACES[0]} ${TEAM_NICKNAMES[0]}`, short: 'NEW' };
}
