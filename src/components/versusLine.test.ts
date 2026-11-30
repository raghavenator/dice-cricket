import { describe, expect, it } from 'vitest';
import { applyBall, createMatch, simulate } from '../engine/match';
import type { MatchState, Rolls } from '../engine/types';
import { PRESET_TEAMS } from '../data/presets';
import { inkOn, versusLine } from './versusLine';

const [A, B] = PRESET_TEAMS;
const r = (roll1: number): Rolls => ({ roll1, fielderIdx: 0 });
const play = (m: MatchState, ...rolls: Rolls[]) => rolls.reduce(applyBall, m);
const fresh = () => createMatch('t', A, B, { format: 'limited', overs: 2, bowlerMode: 'auto' }, () => 0.3);

describe('versusLine', () => {
  it('shows the toss before the first ball, with an empty bar', () => {
    const m = fresh();
    const l = versusLine(m);
    expect(l.main).toBe(m.tossText);
    expect(l.target).toBeNull();
    expect(l.progress).toBe(0);
  });

  it('names the match "N-over match" in the first over, or by the name it is given', () => {
    const m = play(fresh(), r(4));
    expect(versusLine(m).main).toBe('2-over match · Innings 1');
    expect(versusLine(m, 'Super Over').main).toBe('Super Over · Innings 1');
  });

  it('projects the first-innings score once an over is done, and fills the bar through the overs', () => {
    const m = play(fresh(), r(4), r(4), r(1), r(1), r(2), r(6));
    const l = versusLine(m);
    expect(l.main).toBe('Projected 36');
    expect(l.chasing).toBe(false);
    expect(l.progress).toBe(0.5);
  });

  it('shows the chase and the target in the second innings', () => {
    let m = fresh();
    m = simulate(m, () => 0.1, 'innings');
    const target = m.innings[1].target!;
    m = play(m, r(4));
    const l = versusLine(m);
    expect(l.chasing).toBe(true);
    expect(l.target).toBe(target);
    expect(l.main).toBe(`Need ${target - 4} off 11 balls`);
    expect(l.progress).toBeCloseTo(4 / target);
  });
});

describe('inkOn', () => {
  it('picks dark text on light colours and white on dark ones', () => {
    expect(inkOn('#ffd23a')).not.toBe('#fff');
    expect(inkOn('#1f3a93')).toBe('#fff');
  });
});
