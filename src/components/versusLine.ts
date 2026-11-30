import { BALLS_PER_OVER, currentInnings, matchTotal, oversLimit } from '../engine/match';
import { battingCard, formatOvers, ratio } from '../engine/stats';
import type { MatchState } from '../engine/types';

/** Dark or light text, whichever reads better on a team's colour. */
export function inkOn(hex: string): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return '#fff';
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return lum > 0.4 ? '#14100a' : '#fff';
}

export interface VersusLine {
  /** Overs, run rate and the like (the top line in the middle). */
  info: string[];
  /** The headline in the middle: the chase, the toss, a lead, or a projected score. */
  main: string;
  /** True when `main` is the chase, so it stands out. */
  chasing: boolean;
  /** What the right side shows: the target while chasing, otherwise nothing. */
  target: number | null;
  /** How far the bar is filled (0 to 1): towards the target while chasing, otherwise through the overs. Null hides it. */
  progress: number | null;
}

/** Works out the text and bar for the versus scoreboard (pure, so it can be tested). */
/** `name` stands in for "N-over match" (the online Super Over passes its own); without it nothing changes. */
export function versusLine(m: MatchState, name?: string): VersusLine {
  const inn = currentInnings(m);
  const idx = m.innings.length - 1;
  const limit = oversLimit(m.settings);
  const info = [`${formatOvers(inn.legalBalls)}${limit ? `/${limit}` : ''} ov`, `RR ${ratio(inn.runs * 6, inn.legalBalls)}`];
  const overs = limit ? Math.min(1, inn.legalBalls / (limit * BALLS_PER_OVER)) : null;
  if (inn.target !== null && !inn.done && !m.result) {
    const need = Math.max(0, inn.target - inn.runs);
    const progress = Math.min(1, inn.runs / Math.max(1, inn.target));
    if (limit !== null) {
      const left = limit * BALLS_PER_OVER - inn.legalBalls;
      const ov = formatOvers(left);
      const leftTxt = left > 30 ? `${ov} over${ov === '1' ? '' : 's'}` : `${left} ball${left === 1 ? '' : 's'}`;
      info.push(`Req. RR ${ratio(need * 6, left)}`);
      return { info, main: `Need ${need} off ${leftTxt}`, chasing: true, target: inn.target, progress };
    }
    return { info, main: `Need ${need} to win`, chasing: true, target: inn.target, progress };
  }
  if (m.settings.format === 'test' && idx > 0 && !m.result) {
    const diff = matchTotal(m, inn.battingTeamId) - matchTotal(m, inn.bowlingTeamId);
    const main = diff === 0 ? 'Scores level' : diff > 0 ? `Lead by ${diff}` : `Trail by ${-diff}`;
    return { info, main, chasing: false, target: null, progress: overs };
  }
  if (idx === 0 && !inn.balls.length) return { info, main: m.tossText, chasing: false, target: null, progress: overs };
  if (limit && inn.legalBalls >= BALLS_PER_OVER && !inn.done) {
    const projected = Math.round((inn.runs / inn.legalBalls) * limit * BALLS_PER_OVER);
    return { info, main: `Projected ${projected}`, chasing: false, target: null, progress: overs };
  }
  const main = m.settings.format === 'test' ? `Test match · Innings ${idx + 1}` : `${name ?? `${m.settings.overs}-over match`} · Innings ${idx + 1}`;
  return { info, main, chasing: false, target: null, progress: overs };
}

export interface CreaseBatter {
  id: string;
  /** Last name only, to fit the board. */
  name: string;
  full: string;
  runs: number;
  balls: number;
  onStrike: boolean;
}

/** The two batters at the crease, striker first (fewer between a wicket and the next batter coming in). */
export function creaseBatters(m: MatchState): CreaseBatter[] {
  const idx = m.innings.length - 1;
  return battingCard(m, idx)
    .filter((r) => r.atCrease)
    .sort((a, b) => Number(b.onStrike) - Number(a.onStrike))
    .map((r) => ({ id: r.playerId, name: lastName(r.name), full: r.name, runs: r.runs, balls: r.balls, onStrike: r.onStrike }));
}

/** A player's last name ("Harry Stokesby" -> "Stokesby"). */
export function lastName(full: string): string {
  return full.trim().split(/\s+/).pop() || full;
}
