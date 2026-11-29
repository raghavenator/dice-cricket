import type { ClipKind } from './outcome';

/**
 * Every timing for the 3D clips, in one place. Tune here.
 *
 * Clips are authored in "clip time" (seconds) at normal speed. A speed profile can skip the start of the clip
 * (the run-up) and play it faster; wall time = (clipTime - skip) / rate.
 */
export const CLIP = {
  /** Bowler lets go of the ball. Die 1 lands here. */
  release: 0.75,
  /** Ball pitches. */
  bounce: 1.13,
  /** Ball reaches the bat (or pad, stumps, or passes the edge). Die 2 lands here. */
  contact: 1.27,
  /** Run-up start that "fast" and "online" skip, so they open at the gather. */
  gather: 0.45,
} as const;

/** When the big result label appears, in clip time at normal speed. */
export const RESULT: Record<ClipKind, number> = {
  ground: 1.9,
  four: 2.3,
  six: 2.5,
  bowled: 1.8,
  lbw: 2.1,
  caught: 2.5,
  survive: 1.8,
};

/** How long the clip keeps playing after the label appears. */
export const HOLD = 0.5;

/**
 * Online, the clip keeps playing after its label for this long after the roll (wall time), so the batters finish
 * their runs and the fielders chase the ball while the next roll is awaited, instead of the scene freezing. The next
 * ball cuts it short as soon as anyone rolls. It covers the longest wait: a wicket-check gap plus the roll timer.
 */
export const ONLINE_TAIL_MS = 5000;

/** Online one-die balls must finish inside the server's BALL_GAP_MS, so they label shortly after contact. */
const ONLINE_EARLY: Partial<Record<ClipKind, number>> = {
  ground: CLIP.contact + 0.45,
  four: CLIP.contact + 0.5,
  six: CLIP.contact + 0.55,
};

export type Speed = 'normal' | 'fast' | 'instant' | 'online' | 'reduced';

interface Profile {
  skip: number;
  rate: number;
  result?: number;
}

function profile(kind: ClipKind, speed: Speed): Profile | null {
  switch (speed) {
    case 'normal':
      return { skip: 0, rate: 1 };
    case 'fast':
      return { skip: CLIP.gather, rate: 1.8 };
    case 'online':
      // Wicket-check balls have CHECK_GAP_MS (2.7 s), enough for the full clip.
      return kind in ONLINE_EARLY ? { skip: CLIP.gather, rate: 1.35, result: ONLINE_EARLY[kind] } : { skip: 0, rate: 1 };
    default:
      return null;
  }
}

const isCheck = (kind: ClipKind) => kind === 'bowled' || kind === 'caught' || kind === 'lbw' || kind === 'survive';

export interface Timeline {
  /** Milliseconds after the roll. */
  die1At: number;
  /** Only for wicket checks. */
  die2At: number | null;
  /** Label appears, and the ball is applied to the score and commentary. */
  resultAt: number;
  /** The clip stops rendering. */
  endAt: number;
  /** 3D clip playback; null means no clip (label only). `until` (clip time) keeps it playing past result + HOLD. */
  clip: { skip: number; rate: number; result: number; until?: number } | null;
}

/** Breathing room between the end of one clip and the next ball. */
export const FIT_GAP_MS = 200;
/** Fastest a fitted clip may play before it's not worth showing (label only instead). */
export const FIT_MAX_RATE = 2.6;

/**
 * A clip that fits a fixed roll-to-roll period (offline auto-roll): normal pace when it fits, otherwise
 * started at the gather and sped up, and label only when the period is too short for a clip.
 */
export function fitTimeline(kind: ClipKind, periodMs: number): Timeline {
  const budget = (periodMs - FIT_GAP_MS) / 1000;
  const full = RESULT[kind] + HOLD;
  if (budget >= full) return timeline(kind, 'normal');
  const rate = (full - CLIP.gather) / budget;
  if (budget <= 0 || rate > FIT_MAX_RATE) return timeline(kind, 'instant');
  return build(kind, { skip: CLIP.gather, rate });
}

export function timeline(kind: ClipKind, speed: Speed): Timeline {
  const check = isCheck(kind);
  if (speed === 'instant') return { die1At: 0, die2At: check ? 0 : null, resultAt: 0, endAt: 900, clip: null };
  if (speed === 'reduced') return { die1At: 200, die2At: check ? 350 : null, resultAt: 500, endAt: 1400, clip: null };
  const t = build(kind, profile(kind, speed)!);
  if (speed === 'online' && t.clip) t.clip.until = t.clip.skip + (ONLINE_TAIL_MS / 1000) * t.clip.rate;
  return t;
}

/** Clip time at which a clip stops rendering (its last frame stays up after that). */
export const clipEnd = (clip: NonNullable<Timeline['clip']>) => Math.max(clip.result + HOLD, clip.until ?? 0);

function build(kind: ClipKind, p: Profile): Timeline {
  const check = isCheck(kind);
  const result = p.result ?? RESULT[kind];
  const wall = (t: number) => Math.round((Math.max(0, t - p.skip) / p.rate) * 1000);
  return {
    die1At: wall(CLIP.release),
    die2At: check ? wall(CLIP.contact) : null,
    resultAt: wall(result),
    endAt: wall(result + HOLD),
    clip: { skip: p.skip, rate: p.rate, result },
  };
}
