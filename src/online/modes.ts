import { BALLS_PER_OVER, ballsBowledBy, bowlerOptions, currentInnings, newInnings, type BowlerOption } from '../engine/match';
import type { MatchSettings, MatchState, Player, Team } from '../engine/types';
import { onlineSettings, type Lineup } from './lineup';
import { nextBatterOptions, ownedId } from './rules';

/**
 * How a room plays. Rooms people make (private and open) are always "standard": full teams, any overs. The two short
 * modes are only for matchmaking: "five" is Quick Match (5-a-side, 5 overs) and "super" is a Super Over (3 batters
 * and a bowler, one over a side, a tie means another).
 */
export type Mode = 'standard' | 'five' | 'super';
export type QuickMode = Exclude<Mode, 'standard'>;

export const isQuickMode = (v: unknown): v is QuickMode => v === 'five' || v === 'super';

export const MODE_OVERS: Record<QuickMode, number> = { five: 5, super: 1 };

/** Starters in each short mode: batters first, then bowlers. The rest of the squad is on the bench. */
export const STARTERS: Record<QuickMode, { batters: number; bowlers: number }> = {
  five: { batters: 3, bowlers: 2 },
  super: { batters: 3, bowlers: 1 },
};

export const startersIn = (mode: QuickMode): number => STARTERS[mode].batters + STARTERS[mode].bowlers;

/** A short name, for menus and the match list. */
export const modeName = (mode: Mode): string => (mode === 'five' ? '5-a-side' : mode === 'super' ? 'Super Over' : '');

/** Where a short mode's starters are kept, per team: apart from the full lineups used in rooms people make. */
export const squadKey = (teamId: string, mode: QuickMode) => `${teamId}@${mode}`;

/** One line on how it is played. */
export const modeLine = (mode: QuickMode): string => (mode === 'five' ? '5-a-side · 5 overs' : '3 batters, 1 bowler · 1 over');

/** The overs a room plays, from its mode (standard rooms choose their own). */
export const modeOvers = (mode: Mode, overs: number): number => (mode === 'standard' ? overs : MODE_OVERS[mode]);

/** Match settings: 5-a-side lets a bowler bowl 2 of the 5 overs; a Super Over ends at 2 wickets. */
export function modeSettings(mode: Mode, overs: number): MatchSettings {
  const base = onlineSettings(modeOvers(mode, overs));
  if (mode === 'five') return { ...base, bowlerCap: 2 };
  if (mode === 'super') return { ...base, wickets: 2 };
  return base;
}

/**
 * The starters a team gets until its captain changes them: the top of the batting order, then the bowlers listed
 * lowest (5-a-side: the bottom two; Super Over: the bottom one). Bowlers go last, so a Super Over bowler never bats.
 */
export function defaultModeLineup(team: Team, mode: QuickMode): Lineup {
  const { batters, bowlers } = STARTERS[mode];
  const bowl = team.players.filter((p) => p.bowler).slice(-bowlers).map((p) => p.id);
  // A team with too few marked bowlers takes its lowest-listed players instead.
  for (let i = team.players.length - 1; bowl.length < bowlers && i >= 0; i--) {
    const id = team.players[i].id;
    if (!bowl.includes(id)) bowl.unshift(id);
  }
  const ordered = team.players.map((p) => p.id).filter((id) => bowl.includes(id));
  const bat = team.players.map((p) => p.id).filter((id) => !bowl.includes(id)).slice(0, batters);
  return { battingOrder: [...bat, ...ordered], bowlers: ordered };
}

/** Why these starters cannot play, in words for the player, or null when they are fine. */
export function modeLineupProblem(team: Team, l: Lineup, mode: QuickMode): string | null {
  const { batters, bowlers } = STARTERS[mode];
  const n = batters + bowlers;
  const squad = new Set(team.players.map((p) => p.id));
  if (l.battingOrder.length !== n || new Set(l.battingOrder).size !== n || !l.battingOrder.every((id) => squad.has(id)))
    return `Pick ${n} different players from your squad`;
  const tail = l.battingOrder.slice(batters);
  if (l.bowlers.length !== bowlers || !l.bowlers.every((id, i) => id === tail[i]))
    return bowlers === 1 ? 'Pick a bowler' : `Pick ${bowlers} bowlers`;
  if (l.bowlingPlan) return 'Bowlers are chosen over by over during the match';
  return null;
}

/**
 * Overs each player may bowl, by their match id. 5-a-side: the two bowlers 2 each and the third batter 1.
 * Super Over: the bowler, once. Nobody else bowls.
 */
export function bowlingQuota(mode: QuickMode, lineup: Lineup, ownerId: string): Map<string, number> {
  const own = (id: string) => ownedId(ownerId, id);
  if (mode === 'super') return new Map([[own(lineup.bowlers[0]), 1]]);
  return new Map([
    [own(lineup.bowlers[0]), 2],
    [own(lineup.bowlers[1]), 2],
    [own(lineup.battingOrder[STARTERS.five.batters - 1]), 1],
  ]);
}

/** Can the overs left be shared out within the quotas, with nobody bowling two in a row? */
function canFinish(left: number, prev: string | null, room: Map<string, number>): boolean {
  if (left === 0) return true;
  for (const [id, n] of room) {
    if (n <= 0 || id === prev) continue;
    room.set(id, n - 1);
    const ok = canFinish(left - 1, id, room);
    room.set(id, n);
    if (ok) return true;
  }
  return false;
}

/**
 * Who may bowl the coming over in a short mode: the engine's options (no two in a row, the over cap), narrowed to the
 * players with overs left in their quota, and to picks that still leave a legal bowler for every over after.
 */
export function modeBowlerOptions(m: MatchState, mode: QuickMode, lineup: Lineup, ownerId: string): BowlerOption[] {
  const inn = currentInnings(m);
  const quota = bowlingQuota(mode, lineup, ownerId);
  const overs = m.settings.overs;
  const over = Math.floor(inn.legalBalls / BALLS_PER_OVER);
  const room = new Map([...quota].map(([id, n]) => [id, n - Math.ceil(ballsBowledBy(inn, id) / BALLS_PER_OVER)]));
  return bowlerOptions(m).map((o) => {
    const id = o.player.id;
    const q = quota.get(id);
    if (q === undefined) return { player: o.player, eligible: false, reason: 'Does not bowl' };
    if (!o.eligible) return o;
    if (room.get(id)! <= 0) return { player: o.player, eligible: false, reason: q === 1 ? 'Bowls 1 over' : `Max ${q} overs` };
    room.set(id, room.get(id)! - 1);
    const ok = canFinish(overs - over - 1, id, room);
    room.set(id, room.get(id)! + 1);
    return ok ? { player: o.player, eligible: true } : { player: o.player, eligible: false, reason: 'Needed for a later over' };
  });
}

/** The automatic pick in a short mode: a proper bowler with the fewest overs, before the third batter. */
export function suggestModeBowler(m: MatchState, mode: QuickMode, lineup: Lineup, ownerId: string): string {
  const inn = currentInnings(m);
  const quota = bowlingQuota(mode, lineup, ownerId);
  const ok = modeBowlerOptions(m, mode, lineup, ownerId).filter((o) => o.eligible);
  if (!ok.length) throw new Error('No one can bowl this over');
  // Proper bowlers (the bigger quota) first, so the third batter's over comes when they have bowled theirs.
  ok.sort((a, b) => quota.get(b.player.id)! - quota.get(a.player.id)! || ballsBowledBy(inn, a.player.id) - ballsBowledBy(inn, b.player.id));
  return ok[0].player.id;
}

/** Who can come in next. In a Super Over the bowler never bats, so only the batters left. */
export function modeBatterOptions(m: MatchState, mode: Mode): Player[] {
  const options = nextBatterOptions(m);
  return mode === 'super' ? options.filter((p) => !p.bowler) : options;
}

/** After a tied Super Over: another, same sides and players, and the side that batted second bats first. */
export function nextSuperOver(prev: MatchState, id: string, createdAt: number, number: number): MatchState {
  const order: [string, string] = [prev.order[1], prev.order[0]];
  const first = prev.teams.find((t) => t.id === order[0])!;
  return {
    id,
    createdAt,
    teams: structuredClone(prev.teams),
    settings: { ...prev.settings },
    tossText: `Super Over ${number}: the last one was tied, so ${first.name} bat first`,
    order,
    innings: [newInnings(order[0], order[1], null)],
    result: null,
  };
}
