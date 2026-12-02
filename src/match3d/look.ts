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
  /**
   * The new player model (scene/body2.ts): a one-piece trouser top and loose legs, a flatter chest and sloping
   * shoulders, new faces, caps and helmets, reference-style pads, padded mitts and a new bat, with the hands put
   * on the handle in the batter's clips. Lab only for now: off in both games, and the lab turns it on.
   */
  v2: false,
};

/**
 * Player look upgrades: on in both games; the lab can switch each off (or all of them with ?oldlook) to compare.
 * `rimLight`: a soft light along each player's outline (scene/playerShade.ts). `contactShadows`: armpits, inner
 * thighs, under the chin and the like darkened in the vertex colours (scene/body.ts). `kitTrim`: cuffs, side
 * panels and trouser stripes in each side's accent colour. `outwardTubes`: the torso and neck the right way out
 * (without it they are inside out, which shades the upper chest dark). `detail`: shaped hands and gloves, soled shoes, strapped
 * pads and a helmet with a curved peak, grille and ear guards, on the players near the camera (the static fielders
 * keep the simpler build). `faces`: eyes, brows, a mouth and a jaw on the players near the camera, beards, haircuts,
 * and a range of heights for the static fielders. None adds a draw call.
 */
export const playerLook = { rimLight: true, contactShadows: true, kitTrim: true, outwardTubes: true, detail: true, faces: true };

/**
 * Painted marks on the grass, like a ground's sponsor logos: dice behind the keeper and on the off side, and
 * "DICE CRICKET" on the leg side (scene/marks.ts). The lab can switch them off to compare.
 */
export const fieldLook = { dieMarks: true };

/**
 * Off-side strokes with their own footwork and follow-through (straight, off and cover drives on the front foot,
 * square and late cuts on the back foot) in place of the one drive (scene/clips.ts); leg-side shots keep the flick.
 * On in both games; the lab can switch them off to compare. `closeUp` is a lab-only camera on the batter
 * (scene/director.ts) for judging them.
 */
export const battingLook = { offShots: true, closeUp: false };
