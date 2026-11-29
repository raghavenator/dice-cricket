import { describe, expect, it } from 'vitest';
import type { ClipKind } from '../match3d/outcome';
import { ONLINE_TAIL_MS, clipEnd, timeline } from '../match3d/timing';
import { BALL_GAP_MS, CHECK_GAP_MS, ROLL_MS } from './room';

const KINDS: ClipKind[] = ['ground', 'four', 'six', 'bowled', 'caught', 'lbw', 'survive'];
const CHECKS = new Set<ClipKind>(['bowled', 'caught', 'lbw', 'survive']);

describe('3D clips online', () => {
  it('show their result inside the server gap, so both players stay in step', () => {
    for (const k of KINDS) {
      const gap = CHECKS.has(k) ? CHECK_GAP_MS : BALL_GAP_MS;
      expect(timeline(k, 'online').resultAt).toBeLessThanOrEqual(gap - 150);
    }
  });

  it('keep playing while the next roll is awaited, rather than freezing (the next ball cuts them short)', () => {
    expect(ONLINE_TAIL_MS).toBeGreaterThanOrEqual(Math.max(BALL_GAP_MS, CHECK_GAP_MS) + ROLL_MS);
    for (const k of KINDS) {
      const c = timeline(k, 'online').clip!;
      // Clip time reached when the wait is over, at this clip's pace.
      expect(clipEnd(c)).toBeCloseTo(c.skip + (ONLINE_TAIL_MS / 1000) * c.rate, 5);
    }
  });

  it('leave offline clips ending where they did', () => {
    for (const k of KINDS) expect(timeline(k, 'normal').clip!.until).toBeUndefined();
  });
});
