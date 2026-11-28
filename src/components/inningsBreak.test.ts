import { describe, expect, it } from 'vitest';
import { firstInningsLine } from './inningsBreak';

describe('first innings line', () => {
  it('names who batted and their runs', () => {
    expect(firstInningsLine('You', 42)).toBe('You made 42 runs');
    expect(firstInningsLine('Coastal Cobras', 0)).toBe('Coastal Cobras made 0 runs');
    expect(firstInningsLine('You', 1)).toBe('You made 1 run');
  });
});
