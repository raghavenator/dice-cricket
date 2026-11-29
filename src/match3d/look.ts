/**
 * Which player model the 3D clips build: the low-poly rigged body (scene/body.ts) by default, or the older
 * capsule players (rig.ts makePlayer), which the lab can still switch back to for comparison.
 */
export const playerModel = {
  rigged: true,
  /** Shirt badges: a die on the left breast, the team crest on the right and "DICE CRICKET" across the belly (scene/badges.ts). */
  badges: true,
  /**
   * The lean build: slim hips with the shirt worn untucked over them (instead of a round trouser top and belt),
   * and wider, squarer shoulders so the arms sit on them (scene/body.ts). The lab can switch back to compare.
   */
  lean: true,
};

/**
 * Painted marks on the grass, like a ground's sponsor logos: dice behind the keeper and on the off side, and
 * "DICE CRICKET" on the leg side (scene/marks.ts). The lab can switch them off to compare.
 */
export const fieldLook = { dieMarks: true };
