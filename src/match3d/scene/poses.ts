import type { Pose } from './rig';

// Joint-angle poses, from the prototype unless marked new. Right-arm bowler over the wicket, right-handed batters.

// ---- bowler: the bowling arm's shRX increases through the action ----
export const P_GATHER: Pose = { hipLX: -1.2, kneeL: 1.5, hipRX: 0.25, kneeR: 0.6, toeR: 0.4, torsoX: -0.05, torsoY: -0.6, hipTwist: -0.35, headY: 0.85,
  shLX: -2.6, shLZ: 0.1, elL: -0.4, shRX: -1.3, shRZ: 0.25, elR: -1.9 };
export const P_LOAD: Pose = { hipLX: -0.8, kneeL: 0.4, hipRX: 0.3, kneeR: 0.5, torsoX: -0.15, torsoY: -0.9, hipTwist: -0.5, headY: 1.2,
  shLX: -2.9, shLZ: 0.2, elL: 0, shRX: 0.6, shRZ: -0.1, elR: 0 };
export const P_RELEASE: Pose = { hipLX: -0.6, kneeL: 0.1, hipRX: 0.55, kneeR: 0.3, toeR: 0.5, torsoX: 0.35, torsoY: -0.1, hipTwist: -0.15, headY: 0.2,
  shLX: -0.3, shLZ: 0.4, elL: -0.6, shRX: Math.PI + 0.3, shRZ: -0.1, elR: 0 };
export const P_FOLLOW: Pose = { hipLX: -0.4, kneeL: 0.35, hipRX: 0.9, kneeR: 0.9, torsoX: 0.75, torsoY: 0.5, hipTwist: 0.2, headX: -0.3, headY: -0.3,
  shLX: 0.5, shLZ: 0.3, elL: -0.5, shRX: 2 * Math.PI + 0.4, shRZ: 0.5, elR: -0.2 };
/** New: both arms up, appealing. */
export const P_APPEAL: Pose = { hipLX: -0.2, kneeL: 0.2, hipRX: 0.2, kneeR: 0.2, torsoX: -0.1, headX: -0.25,
  shLX: -2.7, shLZ: 0.35, elL: -0.2, shRX: -2.7, shRZ: -0.35, elR: -0.2 };
/** New: catching ball at chest height, hands together in front. */
export const P_CATCH: Pose = { hipLX: -0.45, hipRX: -0.45, kneeL: 0.6, kneeR: 0.6, torsoX: 0.25, headX: 0.1,
  shLX: -1.35, shRX: -1.35, shLZ: -0.25, shRZ: 0.25, elL: -0.5, elR: -0.5 };
/** New: celebration, one arm punched up. */
export const P_CELEBRATE: Pose = { hipLX: -0.1, hipRX: 0.1, torsoX: -0.1, headX: -0.3,
  shRX: -2.9, shRZ: -0.2, elR: -0.1, shLX: -0.3, shLZ: 0.4, elL: -1.2 };
/** New: bowler's hands on head after beating the bat. */
export const P_DESPAIR: Pose = { hipLX: -0.1, hipRX: 0.1, torsoX: -0.15, headX: -0.2,
  shLX: -2.5, shLZ: 0.5, elL: -2.1, shRX: -2.5, shRZ: -0.5, elR: -2.1 };
/** New: forward defensive block, bat angled down in front of the pad. */
export const P_BLOCK: Pose = { hipLZ: 0.5, hipLX: -0.35, kneeL: 0.6, hipRZ: -0.15, kneeR: 0.3, torsoX: 0.6, torsoZ: -0.2, torsoY: 0.15, headY: 1.0, headX: -0.5,
  shLX: -0.7, shLZ: -0.05, elL: -0.25, shRX: -0.6, shRZ: 0.25, elR: -0.5 };
/** New: fielder ready, crouched a little. */
export const P_READY: Pose = { hipLX: -0.35, hipRX: -0.35, kneeL: 0.55, kneeR: 0.55, hipLZ: 0.15, hipRZ: -0.15, torsoX: 0.35, headX: -0.25,
  shLX: -0.4, shRX: -0.4, shLZ: 0.2, shRZ: -0.2, elL: -0.6, elR: -0.6 };
/** New: bending to pick the ball up. */
export const P_PICKUP: Pose = { hipLX: -1.1, hipRX: 0.2, kneeL: 1.2, kneeR: 0.5, torsoX: 1.0, headX: -0.4,
  shRX: -1.4, shRZ: 0.05, elR: -0.1, shLX: -0.4, shLZ: 0.2, elL: -0.6 };

// ---- striker ----
export const P_STANCE: Pose = { hipLZ: 0.17, hipRZ: -0.17, hipLX: -0.28, hipRX: -0.28, kneeL: 0.5, kneeR: 0.5, torsoX: 0.38, torsoY: 0.15, headY: 1.15, headX: -0.3,
  shLX: -0.55, shRX: -0.55, shLZ: -0.28, shRZ: 0.28, elL: -0.45, elR: -0.45 };
export const P_BACKLIFT: Pose = { hipLZ: 0.2, hipRZ: -0.17, hipLX: -0.4, kneeL: 0.7, hipRX: -0.28, kneeR: 0.5, torsoX: 0.35, headY: 1.2, headX: -0.3,
  shLX: -1.1, shLZ: -0.7, elL: -0.4, shRX: -1.0, shRZ: -0.3, elR: -1.5 };
export const P_STRIDE: Pose = { hipLZ: 0.55, hipLX: -0.2, kneeL: 0.45, hipRZ: -0.15, kneeR: 0.35, torsoX: 0.5, torsoZ: -0.2, headY: 1.1, headX: -0.35,
  shLX: -1.0, shLZ: -0.6, elL: -0.3, shRX: -0.9, shRZ: -0.2, elR: -1.3 };
export const P_CONTACT: Pose = { hipLZ: 0.55, hipLX: -0.2, kneeL: 0.5, hipRZ: -0.15, kneeR: 0.35, torsoX: 0.55, torsoZ: -0.25, torsoY: 0.3, headY: 0.9, headX: -0.45,
  shLX: -0.45, shLZ: 0.15, elL: -0.1, shRX: -0.5, shRZ: 0.35, elR: -0.4 };
/** Leg-side finish (flick / pull). */
export const P_FLICK: Pose = { hipLZ: 0.55, hipLX: -0.2, kneeL: 0.5, hipRZ: -0.15, kneeR: 0.35, torsoX: 0.35, torsoY: 0.8, headY: 0.3, headX: -0.2,
  shLX: -1.3, shLZ: 0.5, elL: -0.9, shRX: -1.4, shRZ: 0.5, elR: -0.6 };
/** New: off-side / straight finish (drive), bat high. */
export const P_DRIVE: Pose = { hipLZ: 0.5, hipLX: -0.35, kneeL: 0.55, hipRZ: -0.15, kneeR: 0.3, torsoX: 0.3, torsoY: 0.1, headY: 0.9, headX: -0.2,
  shLX: -2.3, shLZ: -0.2, elL: -0.7, shRX: -2.1, shRZ: 0.1, elR: -0.9 };
// ---- off-side strokes (battingLook.offShots) ----
// Arms come from the proven contact, drive and flick poses (so both hands stay on the handle); the new parts are
// the legs (footwork), the torso and the bat's angle (in clips.ts).
const ARMS_CONTACT = { shLX: -0.45, shLZ: 0.15, elL: -0.1, shRX: -0.5, shRZ: 0.35, elR: -0.4 };
const ARMS_DRIVE = { shLX: -2.3, shLZ: -0.2, elL: -0.7, shRX: -2.1, shRZ: 0.1, elR: -0.9 };
const ARMS_FLICK = { shLX: -1.3, shLZ: 0.5, elL: -0.9, shRX: -1.4, shRZ: 0.5, elR: -0.6 };
const ARMS_BACKLIFT = { shLX: -1.1, shLZ: -0.7, elL: -0.4, shRX: -1.0, shRZ: -0.3, elR: -1.5 };
/** a small trigger step, back and across, as the bowler lands. */
export const P_TRIGGER: Pose = { hipLZ: 0.12, hipRZ: -0.22, hipLX: -0.3, hipRX: -0.22, kneeL: 0.5, kneeR: 0.45, torsoX: 0.4, torsoY: 0.15, headY: 1.15, headX: -0.3,
  ...ARMS_BACKLIFT };
/** a long front-foot stride down the pitch, front knee bent, back leg long behind. */
export const P_FF_STRIDE: Pose = { hipLZ: 0.8, hipLX: -0.2, kneeL: 0.55, hipRZ: -0.55, hipRX: 0.1, kneeR: 0.05, torsoX: 0.55, torsoZ: -0.3, headY: 1.05, headX: -0.45,
  ...ARMS_BACKLIFT };
/** front-foot contact, weight over the bent front knee, head over the ball. */
export const P_FF_CONTACT: Pose = { hipLZ: 0.75, hipLX: -0.2, kneeL: 0.6, hipRZ: -0.6, hipRX: 0.1, kneeR: 0.0, torsoX: 0.62, torsoZ: -0.42, torsoY: 0.25, headY: 0.85, headX: -0.5,
  ...ARMS_CONTACT };
/** cover-drive contact, reaching out towards the off side over the front knee. */
export const P_COVER_CONTACT: Pose = { hipLZ: 0.72, hipLX: -0.35, kneeL: 0.65, hipRZ: -0.55, hipRX: 0.15, kneeR: 0.0, torsoX: 0.68, torsoZ: -0.42, torsoY: 0.1, headY: 0.75, headX: -0.55,
  ...ARMS_CONTACT, shLX: -0.6, shRX: -0.65 };
/** straight drive finish, bat high, still balanced on the front foot. */
export const P_STRAIGHT_FINISH: Pose = { hipLZ: 0.72, hipLX: -0.25, kneeL: 0.55, hipRZ: -0.55, hipRX: 0.1, kneeR: 0.05, torsoX: 0.3, torsoY: 0.1, headY: 0.9, headX: -0.2,
  ...ARMS_DRIVE };
/** cover drive finish, the chest turned towards cover and the bat over the front shoulder. */
export const P_COVER_FINISH: Pose = { hipLZ: 0.7, hipLX: -0.35, kneeL: 0.6, hipRZ: -0.55, hipRX: 0.15, kneeR: 0.05, torsoX: 0.35, torsoZ: -0.15, torsoY: -0.3, headY: 0.6, headX: -0.25,
  ...ARMS_DRIVE, shLX: -2.0, shRX: -1.85 };
/** arms wrapped right through after a drive, the bat behind the head. */
const ARMS_WRAP = { shLX: -2.5, shLZ: -0.35, elL: -1.3, shRX: -2.3, shRZ: -0.05, elR: -1.55 };
/** straight / off drive follow-through: the bat wrapped behind the head, the back heel up as the weight goes through. */
export const P_DRIVE_THROUGH: Pose = { hipLZ: 0.7, hipLX: -0.25, kneeL: 0.5, hipRZ: -0.5, hipRX: -0.15, kneeR: 0.4, torsoX: 0.22, torsoY: 0.0, headY: 0.8, headX: -0.15,
  ...ARMS_WRAP };
/** cover drive follow-through: turned further towards cover, the bat wrapped over the shoulder. */
export const P_COVER_THROUGH: Pose = { hipLZ: 0.68, hipLX: -0.35, kneeL: 0.55, hipRZ: -0.5, hipRX: -0.1, kneeR: 0.4, torsoX: 0.28, torsoZ: -0.1, torsoY: -0.5, headY: 0.5, headX: -0.2,
  ...ARMS_WRAP };
/** cut follow-through: the bat carried right round, the chest opened towards the leg side. */
export const P_CUT_THROUGH: Pose = { hipLZ: 0.08, hipLX: -0.1, kneeL: 0.3, hipRZ: -0.1, hipRX: -0.3, kneeR: 0.4, torsoX: 0.18, torsoY: 0.9, headY: 0.2, headX: -0.15,
  shLX: -1.7, shLZ: 0.5, elL: -1.4, shRX: -1.8, shRZ: 0.45, elR: -1.1 };
/** late cut follow-through: the dab steered on down towards third man and held there. */
export const P_LATE_THROUGH: Pose = { hipLZ: 0.04, hipLX: -0.05, kneeL: 0.35, hipRZ: -0.1, hipRX: -0.4, kneeR: 0.55, torsoX: 0.35, torsoY: -1.0, headY: 0.2, headX: -0.4,
  shLX: -0.95, shLZ: 0.2, elL: -0.2, shRX: -1.0, shRZ: 0.45, elR: -0.4 };
/** off-drive contact (modelled on a classic off drive): very low over a deeply bent front knee, head over the ball. */
export const P_OFF_CONTACT: Pose = { hipLZ: 0.82, hipLX: -0.3, kneeL: 0.72, hipRZ: -0.62, hipRX: 0.12, kneeR: 0.0, torsoX: 0.68, torsoZ: -0.45, torsoY: 0.2, headY: 0.8, headX: -0.6,
  ...ARMS_CONTACT };
/** off-drive finish, checked and held high: hands up in front of the face, elbows high, bat pointing up; the back foot dragged up on its toe. */
export const P_OFF_HOLD: Pose = { hipLZ: 0.72, hipLX: -0.3, kneeL: 0.55, hipRZ: -0.45, hipRX: -0.25, kneeR: 0.55, toeR: 0.5, torsoX: 0.38, torsoZ: -0.2, torsoY: 0.15, headY: 0.75, headX: -0.25,
  shLX: -1.55, shLZ: -0.4, elL: -1.45, shRX: -1.4, shRZ: 0.0, elR: -1.75 };
/** back foot, weight back and tall, high backlift for a cut. */
export const P_BF_LOAD: Pose = { hipLZ: 0.08, hipLX: -0.15, kneeL: 0.3, hipRZ: -0.08, hipRX: -0.3, kneeR: 0.45, torsoX: 0.22, torsoY: 0.1, headY: 1.1, headX: -0.25,
  ...ARMS_BACKLIFT, shLX: -1.5, shRX: -1.4 };
/** square cut at contact, arms out level on the off side, bat flat. */
export const P_CUT_CONTACT: Pose = { hipLZ: 0.08, hipLX: -0.1, kneeL: 0.3, hipRZ: -0.1, hipRX: -0.4, kneeR: 0.5, torsoX: 0.28, torsoZ: -0.15, torsoY: -0.3, headY: 0.75, headX: -0.3,
  ...ARMS_CONTACT, shLX: -1.2, shRX: -1.25 };
/** cut finish, the bat carried round across the body. */
export const P_CUT_FINISH: Pose = { hipLZ: 0.08, hipLX: -0.1, kneeL: 0.3, hipRZ: -0.1, hipRX: -0.35, kneeR: 0.45, torsoX: 0.2, torsoY: 0.6, headY: 0.4, headX: -0.2,
  ...ARMS_FLICK };
/** late cut at contact, opened late and low beside the back hip. */
export const P_LATE_CONTACT: Pose = { hipLZ: 0.04, hipLX: -0.05, kneeL: 0.35, hipRZ: -0.1, hipRX: -0.45, kneeR: 0.6, torsoX: 0.45, torsoZ: -0.1, torsoY: -0.5, headY: 0.6, headX: -0.5,
  ...ARMS_CONTACT };
/** late cut finish, a short dab, the bat stopping low. */
export const P_LATE_FINISH: Pose = { hipLZ: 0.04, hipLX: -0.05, kneeL: 0.35, hipRZ: -0.1, hipRX: -0.42, kneeR: 0.58, torsoX: 0.4, torsoY: -0.6, headY: 0.45, headX: -0.4,
  ...ARMS_CONTACT, shLX: -0.65, shRX: -0.7 };
/** New: shouldering arms (leave): bat held up high, out of the way. */
export const P_LEAVE: Pose = { hipLZ: 0.45, hipLX: -0.15, kneeL: 0.45, hipRZ: -0.15, kneeR: 0.35, torsoX: 0.3, torsoY: 0.2, headY: 1.0, headX: -0.4,
  shLX: -2.6, shLZ: -0.3, elL: -0.8, shRX: -2.5, shRZ: -0.1, elR: -1.0 };
export const P_REACH: Pose = { hipLX: -0.95, kneeL: 0.75, hipRX: 0.55, kneeR: 0.35, torsoX: 0.7, headX: -0.3,
  shRX: -1.35, shRZ: -0.1, elR: -0.05, shLX: 0.4, shLZ: 0.15, elL: -0.6 };
export const P_STAND_BAT: Pose = { hipLZ: 0.06, hipRZ: -0.06, shRZ: -0.15, shRX: -0.3, elR: -0.3, shLZ: 0.1, elL: -0.2 };
/** New: walking off, head down. */
export const P_DEJECTED: Pose = { hipLZ: 0.05, hipRZ: -0.05, torsoX: 0.15, headX: 0.45, shRX: -0.2, shRZ: -0.12, elR: -0.3, shLZ: 0.08, elL: -0.1 };

// ---- others ----
export const P_NS: Pose = { hipLZ: 0.08, hipRZ: -0.1, kneeL: 0.08, torsoX: 0.05, shRZ: -0.3, shRX: -0.35, elR: -0.25, shLZ: 0.12, shLX: 0.05, elL: -0.3 };
export const P_KEEPER: Pose = { hipLX: -1.45, hipRX: -1.45, kneeL: 2.3, kneeR: 2.3, hipLZ: 0.32, hipRZ: -0.32, torsoX: 0.6, headX: -0.5,
  shLX: -1.0, shRX: -1.0, shLZ: -0.12, shRZ: 0.12, elL: -0.25, elR: -0.25 };
export const P_KEEP_UP: Pose = { hipLX: -0.3, hipRX: -0.3, kneeL: 0.5, kneeR: 0.5, hipLZ: 0.15, hipRZ: -0.15, torsoX: 0.25, headY: -0.6,
  shLX: -0.5, shRX: -0.5, elL: -0.6, elR: -0.6 };
export const P_UMPIRE: Pose = { hipLZ: 0.06, hipRZ: -0.06, shLZ: 0.07, shRZ: -0.07, elL: -0.25, elR: -0.25, torsoX: 0.04 };
/** New: umpire's finger raised (right arm straight up). */
export const P_UMPIRE_OUT: Pose = { hipLZ: 0.06, hipRZ: -0.06, shLZ: 0.07, elL: -0.25, torsoX: -0.02, headX: -0.1,
  shRX: -2.95, shRZ: -0.05, elR: -0.05 };
