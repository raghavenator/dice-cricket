import { describe, expect, it } from 'vitest';
import { PRESET_TEAMS } from '../data/presets';
import { applyBall, setBowler } from '../engine/match';
import type { MatchState } from '../engine/types';
import { applyLineup } from './lineup';
import {
  defaultModeLineup, modeBatterOptions, modeBowlerOptions, modeLineupProblem, modeSettings, nextSuperOver, suggestModeBowler,
} from './modes';
import { createOnlineMatch } from './rules';

const [hawks, rhinos] = PRESET_TEAMS;
const dot = { roll1: 5, roll2: 1, fielderIdx: 0 };

/** A 5-a-side match with the default starters, hawks (HHH) batting first. */
function fiveMatch(): MatchState {
  const side = (ownerId: string, team = hawks) => ({ ownerId, nickname: ownerId, team: applyLineup(team, defaultModeLineup(team, 'five')) });
  return createOnlineMatch('m', side('HHH'), side('GGG', rhinos), modeSettings('five', 0), { winnerId: 'HHH', choice: 'bat' }, 0);
}

/** Bowl a whole over of dots by this bowler. */
const over = (m: MatchState, id: string) => {
  let x = setBowler(m, id);
  for (let i = 0; i < 6; i++) x = applyBall(x, dot);
  return x;
};

describe('short-mode lineups', () => {
  it('start with the top three batters and the bottom bowlers, bowlers last', () => {
    for (const team of PRESET_TEAMS) {
      const five = defaultModeLineup(team, 'five');
      const bowlers = team.players.filter((p) => p.bowler).map((p) => p.id);
      expect(five.bowlers).toEqual(bowlers.slice(-2));
      expect(five.battingOrder.slice(3)).toEqual(five.bowlers);
      expect(five.battingOrder.slice(0, 3)).toEqual(team.players.map((p) => p.id).filter((id) => !five.bowlers.includes(id)).slice(0, 3));
      expect(modeLineupProblem(team, five, 'five')).toBeNull();
      const sup = defaultModeLineup(team, 'super');
      expect(sup.bowlers).toEqual(bowlers.slice(-1));
      expect(sup.battingOrder).toHaveLength(4);
      expect(modeLineupProblem(team, sup, 'super')).toBeNull();
    }
  });

  it('refuse the wrong number of players, repeats, outsiders and bowlers out of place', () => {
    const d = defaultModeLineup(hawks, 'five');
    expect(modeLineupProblem(hawks, { ...d, battingOrder: d.battingOrder.slice(1) }, 'five')).toMatch(/Pick 5/);
    expect(modeLineupProblem(hawks, { ...d, battingOrder: [d.battingOrder[0], ...d.battingOrder.slice(0, 4)] }, 'five')).toMatch(/Pick 5/);
    expect(modeLineupProblem(hawks, { ...d, battingOrder: ['nobody', ...d.battingOrder.slice(1)] }, 'five')).toMatch(/Pick 5/);
    expect(modeLineupProblem(hawks, { ...d, bowlers: d.battingOrder.slice(0, 2) }, 'five')).toMatch(/bowlers/);
    expect(modeLineupProblem(hawks, { ...d, bowlingPlan: d.bowlers }, 'five')).toMatch(/during the match/);
  });
});

describe('5-a-side bowling', () => {
  const m0 = fiveMatch();
  const lineup = defaultModeLineup(rhinos, 'five');
  const [b1, b2] = lineup.bowlers.map((id) => `GGG/${id}`);
  const third = `GGG/${lineup.battingOrder[2]}`;
  const eligible = (m: MatchState) => modeBowlerOptions(m, 'five', lineup, 'GGG').filter((o) => o.eligible).map((o) => o.player.id);

  it('starts with only the two bowlers and the third batter', () => {
    expect(eligible(m0).sort()).toEqual([b1, b2, third].sort());
  });

  it('stops a bowler after two overs and the third batter after one', () => {
    let m = over(m0, b1);
    m = over(m, b2);
    m = over(m, b1);
    expect(eligible(m)).toEqual(expect.not.arrayContaining([b1]));
    m = over(m, third);
    expect(eligible(m)).toEqual([b2]);
  });

  it('rules out a pick that would leave nobody for a later over', () => {
    // After b1 and the third batter, b1 again would leave b2 for over 4 and nobody for over 5.
    let m = over(m0, b1);
    m = over(m, third);
    expect(eligible(m)).toEqual([b2]);
    expect(modeBowlerOptions(m, 'five', lineup, 'GGG').find((o) => o.player.id === b1)?.reason).toBe('Needed for a later over');
    m = over(m, b2);
    m = over(m, b1);
    expect(eligible(m)).toEqual([b2]);
    m = over(m, b2);
    expect(m.innings[0]).toMatchObject({ done: true, endReason: 'overs' });
  });

  it('picks a proper bowler with the fewest overs when choosing automatically', () => {
    let m = m0;
    for (let i = 0; i < 5; i++) m = over(m, suggestModeBowler(m, 'five', lineup, 'GGG'));
    const counts = new Map<string, number>();
    for (const b of m.innings[0].balls) counts.set(b.bowlerId, (counts.get(b.bowlerId) ?? 0) + 1);
    expect(Object.fromEntries(counts)).toEqual({ [b1]: 12, [b2]: 12, [third]: 6 });
    // The third batter's over comes last, once the bowlers have bowled theirs.
    expect(m.innings[0].balls.filter((_, i) => i % 6 === 0).map((b) => b.bowlerId)).toEqual([b1, b2, b1, b2, third]);
  });
});

describe('Super Over', () => {
  const side = (ownerId: string, team = hawks) => ({ ownerId, nickname: ownerId, team: applyLineup(team, defaultModeLineup(team, 'super')) });
  const m0 = createOnlineMatch('s', side('HHH'), side('GGG', rhinos), modeSettings('super', 0), { winnerId: 'HHH', choice: 'bat' }, 0);

  it('never sends the bowler in to bat', () => {
    const wicket = { roll1: 5, roll2: 4, fielderIdx: 0 };
    let m = setBowler(m0, modeBowlerOptions(m0, 'super', defaultModeLineup(rhinos, 'super'), 'GGG').find((o) => o.eligible)!.player.id);
    m = applyBall(m, wicket);
    const names = modeBatterOptions(m, 'super').map((p) => p.bowler);
    expect(names).toEqual([false]);
  });

  it('after a tie, plays another with the other side batting first', () => {
    const next = nextSuperOver({ ...m0, result: { kind: 'tie', text: 'Match tied' } }, 's2', 5, 2);
    expect(next.order).toEqual([m0.order[1], m0.order[0]]);
    expect(next.innings).toHaveLength(1);
    expect(next.result).toBeNull();
    expect(next.tossText).toMatch(/Super Over 2/);
  });
});
