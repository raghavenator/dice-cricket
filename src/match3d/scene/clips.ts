import * as THREE from 'three';
import { HIT_ORIGIN, type Vec3 } from '../field';
import type { DeliveryPlan } from '../plan';
import { CLIP, RESULT } from '../timing';
import { keyedQ, qToe, setBat } from './bat';
import type { Cast } from './cast';
import { battingLook, playerModel } from '../look';
import { handsOnHandle } from './reach';
import {
  P_OFF_CONTACT, P_OFF_HOLD, P_BF_LOAD, P_COVER_CONTACT, P_COVER_FINISH, P_COVER_THROUGH, P_CUT_THROUGH, P_DRIVE_THROUGH, P_LATE_THROUGH, P_CUT_CONTACT, P_CUT_FINISH, P_FF_CONTACT, P_FF_STRIDE, P_LATE_CONTACT, P_LATE_FINISH,
  P_STRAIGHT_FINISH, P_TRIGGER,
} from './poses';
import {
  P_APPEAL, P_BACKLIFT, P_BLOCK, P_CATCH, P_CELEBRATE, P_CONTACT, P_DEJECTED, P_DESPAIR, P_DRIVE, P_FLICK, P_FOLLOW, P_GATHER, P_KEEPER, P_KEEP_UP,
  P_LEAVE, P_LOAD, P_NS, P_PICKUP, P_READY, P_REACH, P_RELEASE, P_STANCE, P_STAND_BAT, P_STRIDE, P_UMPIRE, P_UMPIRE_OUT,
} from './poses';
import { angDiff, applyPose, clamp01, keyed, lerpPose, runPose, smooth, STRIDE, type Player, type Pose } from './rig';
import { breakWicket, resetWicket, type Wicket } from './stage';

/**
 * Poses every player, the bat and the ball for clip time t. A pure function of (plan, t):
 * the same t always gives the same frame, so skipping and pausing are free.
 */
const C = CLIP.contact;
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q = new THREE.Quaternion();

// ---- bowler: the prototype's action, entered late in the run-up and slightly quicker ----
const OLD_RELEASE = 2.315;
const OLD_START = 1.1;
const oldTime = (t: number) =>
  t < CLIP.release ? OLD_START + (t * (OLD_RELEASE - OLD_START)) / CLIP.release : OLD_RELEASE + (t - CLIP.release);
const BZ0 = 18.5;
/**
 * The follow-through with the bowling arm's angle taken back by a full turn (2π + 0.4 is the same as 0.4).
 * The delivery winds the arm through a whole circle; everything after it blends from here, so the arm moves
 * the short way instead of spinning back through that circle.
 */
const P_FOLLOW_ON: Pose = { ...P_FOLLOW, shRX: P_FOLLOW.shRX - 2 * Math.PI };

function bowlerAt(P: Player, plan: DeliveryPlan | null, t: number) {
  const T = oldTime(t);
  let pose: Pose;
  let x = -0.75;
  let z: number;
  let ry = Math.PI;
  if (T < 1.5) {
    z = BZ0 + (13.4 - BZ0) * (T / 1.5);
    pose = runPose((BZ0 - z) * STRIDE);
  } else if (T < 2.0) {
    const u = (T - 1.5) / 0.5;
    z = 13.4 - 2.0 * u;
    pose = lerpPose(runPose((BZ0 - 13.4) * STRIDE), P_GATHER, smooth(clamp01(u * 2)));
    pose.lift = (pose.lift || 0) + 0.35 * Math.sin(Math.PI * u);
  } else if (T < 2.45) {
    const u = (T - 2.0) / 0.45;
    z = 11.4 - 1.8 * (1 - (1 - u) * (1 - u));
    pose = keyed([[0, P_GATHER], [0.35, P_LOAD], [0.7, P_RELEASE], [1, P_FOLLOW]], u, false);
  } else {
    const u = clamp01((T - 2.45) / 1.35);
    const e = 1 - (1 - u) * (1 - u);
    z = 9.6 - 3.0 * e;
    x = -0.75 - 1.4 * e;
    ry = Math.PI + 0.44 * smooth(clamp01(u * 3));
    pose = lerpPose(P_FOLLOW_ON, runPose(3.3 * e * STRIDE, 1 - u), smooth(clamp01(u * 4)));
  }
  if (plan) {
    const after = t - C;
    if (plan.kind === 'caught' && plan.cAndB && plan.hit?.type === 'catch') {
      // Caught and bowled: move under the return catch and take it.
      const catchT = C + plan.hit.flight;
      const k = smooth(clamp01((t - (C + 0.1)) / (plan.hit.flight - 0.1)));
      x += (plan.hit.catchAt.x - x) * k;
      z += (plan.hit.catchAt.z + 0.45 - z) * k;
      ry += angDiff(ry, Math.PI) * k;
      pose = lerpPose(pose, P_CATCH, k);
      pose = lerpPose(pose, P_CELEBRATE, smooth(clamp01((t - catchT - 0.3) / 0.35)));
    } else if (plan.kind === 'lbw' || plan.kind === 'bowled' || plan.kind === 'caught') {
      const appeal = plan.kind === 'lbw' ? P_APPEAL : P_CELEBRATE;
      pose = lerpPose(pose, appeal, smooth(clamp01((after - 0.15) / 0.35)));
    } else if (plan.survive === 'beaten' || plan.survive === 'edgePad') {
      pose = lerpPose(pose, P_DESPAIR, smooth(clamp01((after - 0.2) / 0.35)));
    }
  }
  P.root.position.set(x, 0, z);
  P.root.rotation.y = ry;
  applyPose(P, pose);
}

// ---- striker ----
const S_FROM = new THREE.Vector3(0.4, 0, -9.2);
const S_TO = new THREE.Vector3(-1.1, 0, 8.2);
const S_ROT = -Math.PI / 2 + 0.2;
const N_FROM = new THREE.Vector3(2.1, 0, 8.7);
const N_TO = new THREE.Vector3(1.6, 0, -8.2);
const N_ROT = Math.PI + 0.15;
const N_IDLE_Q = qToe(0.45, -0.85, -0.3);
const Q_STANCE = qToe(0.05, -1, -0.2);
const Q_BACKLIFT = qToe(0.1, 0.5, -0.86);
const Q_STRIDE = qToe(0, 0.75, -0.66);
const Q_CONTACT = qToe(-0.1, -0.95, 0.25);
const Q_FLICK = qToe(0.55, 0.5, 0.67);
const Q_DRIVE = qToe(0.35, 0.85, -0.35);
const Q_LEAVE = qToe(0.3, 0.9, -0.2);
const Q_BLOCK = qToe(-0.25, -0.9, 0.35);
/** The bat carried in the right hand, hanging down by his side, the toe just off the ground ahead of him. */
const Q_CARRY = qToe(-0.18, -0.97, 0.15);

type Swing = [[number, Pose][], [number, THREE.Quaternion][], [number, THREE.Vector3][]?];

/** Off-side strokes (battingLook.offShots), chosen by where the ball goes: theta 0 is straight, negative the off side. */
export type OffShot = 'straight' | 'off' | 'cover' | 'cut' | 'lateCut';
export function offShotOf(plan: DeliveryPlan | null): OffShot | null {
  if (!battingLook.offShots || !plan?.hit || plan.hit.theta > 0.35) return null;
  const th = plan.hit.theta;
  if (th > -0.3) return 'straight';
  if (th > -0.75) return 'off';
  if (th > -1.3) return 'cover';
  if (th > -2.0) return 'cut';
  return 'lateCut';
}

const ZERO = new THREE.Vector3();
/** Footwork: where the batter's feet (root) have moved to, in metres. +z is down the pitch, -x is the off side. */
const step = (x: number, z: number) => new THREE.Vector3(x, 0, z);

/**
 * The off-side strokes, each with its own footwork: a small trigger step back and across as the bowler lands, then
 * either a long stride down the pitch (drives) or back and across to the off side (cuts), and its own contact and
 * finish. The bat keys are the toe's direction, as qToe takes it.
 */
function offSwing(shot: OffShot): Swing {
  const trig = step(-0.06, -0.06);
  const front = shot === 'straight' || shot === 'off' || shot === 'cover';
  const feet: Vec3Key[] = front
    ? [[0, ZERO], [C - 0.62, ZERO], [C - 0.45, trig], [C - 0.25, trig], [C - 0.06, step(shot === 'cover' ? -0.24 : shot === 'off' ? -0.12 : -0.02, 0.42)]]
    : [[0, ZERO], [C - 0.62, ZERO], [C - 0.45, trig], [C - 0.3, trig], [C - 0.12, step(-0.32, shot === 'cut' ? -0.22 : -0.3)]];
  // Swing through the ball to the finish, carry on into a clear follow-through, hold it, then ease off a little.
  const finishAt = C + 0.2;
  const throughAt = C + 0.42;
  const holdTo = C + 0.9;
  const easeAt = C + 1.15;
  const ease = (a: Pose, b: Pose) => lerpPose(b, a, 0.3);
  const easeQ = (a: THREE.Quaternion, b: THREE.Quaternion) => b.clone().slerp(a, 0.3);
  switch (shot) {
    case 'off': {
      // Modelled on a classic off drive: low over the front knee at contact, then the bat checked high in front of
      // the face and held there (no wrap), with the back foot dragged through on its toe.
      const qContact = qToe(-0.18, -0.96, 0.2);
      const qRise = qToe(-0.05, 0.6, 0.8);
      const qHold = qToe(-0.22, 0.94, -0.25);
      const settle = lerpPose(P_OFF_HOLD, P_STAND_BAT, 0.15);
      return [
        [[0, P_STANCE], [C - 0.62, P_STANCE], [C - 0.45, P_TRIGGER], [C - 0.28, P_BACKLIFT], [C - 0.1, P_FF_STRIDE], [C, P_OFF_CONTACT], [C + 0.14, lerpPose(P_OFF_CONTACT, P_OFF_HOLD, 0.55)], [C + 0.3, P_OFF_HOLD], [holdTo, P_OFF_HOLD], [easeAt, settle]],
        [[0, Q_STANCE], [C - 0.62, Q_STANCE], [C - 0.45, Q_BACKLIFT], [C - 0.28, Q_BACKLIFT], [C - 0.1, Q_STRIDE], [C, qContact], [C + 0.14, qRise], [C + 0.3, qHold], [holdTo, qHold], [easeAt, qHold]],
        feet,
      ];
    }
    case 'straight':
    case 'cover': {
      const contact = shot === 'cover' ? P_COVER_CONTACT : P_FF_CONTACT;
      const finish = shot === 'cover' ? P_COVER_FINISH : P_STRAIGHT_FINISH;
      const through = shot === 'cover' ? P_COVER_THROUGH : P_DRIVE_THROUGH;
      const qContact = shot === 'cover' ? qToe(-0.4, -0.88, 0.25) : qToe(0.02, -0.97, 0.25);
      const qFinish = shot === 'cover' ? qToe(0.6, 0.6, -0.52) : qToe(0.22, 0.88, -0.42);
      const qThrough = shot === 'cover' ? qToe(0.82, 0.18, -0.55) : qToe(0.35, 0.33, -0.88);
      return [
        [[0, P_STANCE], [C - 0.62, P_STANCE], [C - 0.45, P_TRIGGER], [C - 0.28, P_BACKLIFT], [C - 0.1, P_FF_STRIDE], [C, contact], [finishAt, finish], [throughAt, through], [holdTo, through], [easeAt, ease(finish, through)]],
        [[0, Q_STANCE], [C - 0.62, Q_STANCE], [C - 0.45, Q_BACKLIFT], [C - 0.28, Q_BACKLIFT], [C - 0.1, Q_STRIDE], [C, qContact], [finishAt, qFinish], [throughAt, qThrough], [holdTo, qThrough], [easeAt, easeQ(qFinish, qThrough)]],
        feet,
      ];
    }
    case 'cut':
    case 'lateCut': {
      const late = shot === 'lateCut';
      const contact = late ? P_LATE_CONTACT : P_CUT_CONTACT;
      const finish = late ? P_LATE_FINISH : P_CUT_FINISH;
      const through = late ? P_LATE_THROUGH : P_CUT_THROUGH;
      const qLoad = qToe(-0.25, 0.75, -0.6);
      const qContact = late ? qToe(-0.5, -0.6, -0.62) : qToe(-0.93, -0.2, 0.3);
      const qFinish = late ? qToe(-0.25, -0.55, -0.8) : qToe(0.2, 0.45, -0.87);
      const qThrough = late ? qToe(-0.15, 0.2, -0.97) : qToe(0.65, 0.12, -0.75);
      const fin = late ? C + 0.14 : finishAt;
      return [
        [[0, P_STANCE], [C - 0.62, P_STANCE], [C - 0.45, P_TRIGGER], [C - 0.22, P_BF_LOAD], [C, contact], [fin, finish], [throughAt, through], [holdTo, through], [easeAt, ease(finish, through)]],
        [[0, Q_STANCE], [C - 0.62, Q_STANCE], [C - 0.45, Q_BACKLIFT], [C - 0.22, qLoad], [C, qContact], [fin, qFinish], [throughAt, qThrough], [holdTo, qThrough], [easeAt, easeQ(qFinish, qThrough)]],
        feet,
      ];
    }
  }
}
type Vec3Key = [number, THREE.Vector3];

/** Where the batter's feet are at time t (footwork keys, eased like the poses). */
function feetAt(keys: Vec3Key[] | undefined, t: number, out: THREE.Vector3): THREE.Vector3 {
  if (!keys) return out.set(0, 0, 0);
  if (t <= keys[0][0]) return out.copy(keys[0][1]);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i];
    const [t1, b] = keys[i + 1];
    if (t <= t1) return out.lerpVectors(a, b, smooth((t - t0) / (t1 - t0)));
  }
  return out.copy(keys[keys.length - 1][1]);
}

/** The striker's swing for this plan: [pose keys, bat keys, footwork keys]. */
function swing(plan: DeliveryPlan | null): Swing {
  const off = offShotOf(plan);
  if (off) return offSwing(off);
  if (plan?.kind === 'lbw') {
    // Pads up: front leg across, bat held high, no shot.
    const pad = lerpPose(P_STRIDE, P_BACKLIFT, 0.5);
    return [
      [[0, P_STANCE], [C - 0.85, P_STANCE], [C - 0.3, P_BACKLIFT], [C - 0.05, pad], [C + 0.6, pad]],
      [[0, Q_STANCE], [C - 0.85, Q_STANCE], [C - 0.3, Q_BACKLIFT], [C - 0.05, Q_STRIDE], [C + 0.6, Q_STRIDE]],
    ];
  }
  if (plan?.kind === 'bowled') {
    // Too late: the bat is still coming down as the ball hits the stumps.
    const late = 0.14;
    return [
      [[0, P_STANCE], [C - 0.85, P_STANCE], [C - 0.3 + late, P_BACKLIFT], [C - 0.12 + late, P_STRIDE], [C + late, P_CONTACT], [C + 0.27 + late, P_DRIVE], [C + 0.6, P_DRIVE]],
      [[0, Q_STANCE], [C - 0.85, Q_STANCE], [C - 0.3 + late, Q_BACKLIFT], [C - 0.12 + late, Q_STRIDE], [C + late, Q_CONTACT], [C + 0.27 + late, Q_DRIVE], [C + 0.6, Q_DRIVE]],
    ];
  }
  if (plan?.survive === 'beaten' || plan?.survive === 'edgePad') {
    // Forward push (play and miss) or a defensive block (inside edge onto the pad): short, no follow-through.
    const end = plan.survive === 'edgePad' ? P_BLOCK : P_CONTACT;
    const qEnd = plan.survive === 'edgePad' ? Q_BLOCK : Q_CONTACT;
    return [
      [[0, P_STANCE], [C - 0.85, P_STANCE], [C - 0.3, P_BACKLIFT], [C - 0.12, P_STRIDE], [C, end], [C + 0.6, end]],
      [[0, Q_STANCE], [C - 0.85, Q_STANCE], [C - 0.3, Q_BACKLIFT], [C - 0.12, Q_STRIDE], [C, qEnd], [C + 0.6, qEnd]],
    ];
  }
  if (plan?.survive === 'leave') {
    return [
      [[0, P_STANCE], [C - 0.85, P_STANCE], [C - 0.3, P_BACKLIFT], [C - 0.12, P_STRIDE], [C + 0.05, P_LEAVE], [C + 0.6, P_LEAVE]],
      [[0, Q_STANCE], [C - 0.85, Q_STANCE], [C - 0.3, Q_BACKLIFT], [C - 0.12, Q_STRIDE], [C + 0.05, Q_LEAVE], [C + 0.6, Q_LEAVE]],
    ];
  }
  const leg = plan?.hit ? plan.hit.theta > 0.35 : false;
  const finish = leg ? P_FLICK : P_DRIVE;
  const qFinish = leg ? Q_FLICK : Q_DRIVE;
  return [
    [[0, P_STANCE], [C - 0.85, P_STANCE], [C - 0.3, P_BACKLIFT], [C - 0.12, P_STRIDE], [C, P_CONTACT], [C + 0.27, finish], [C + 0.5, finish]],
    [[0, Q_STANCE], [C - 0.85, Q_STANCE], [C - 0.3, Q_BACKLIFT], [C - 0.12, Q_STRIDE], [C, Q_CONTACT], [C + 0.27, qFinish], [C + 0.5, qFinish]],
  ];
}

/** Run a batter from one end to the other between r0 and r1, grounding the bat at the end. */
function runner(P: Player, bat: THREE.Group, t: number, from: THREE.Vector3, to: THREE.Vector3, rot0: number, startPose: Pose, startQ: THREE.Quaternion, r0: number, r1: number) {
  const d = v2.copy(to).sub(from);
  const L = d.length();
  d.divideScalar(L);
  const runRot = Math.atan2(d.x, d.z);
  const u = clamp01((t - r0) / (r1 - r0));
  const e = 0.5 * u + 0.5 * smooth(u);
  const bi = smooth(clamp01((t - r0) / 0.25));
  const bo = smooth(clamp01((u - 0.82) / 0.18));
  P.root.position.copy(from).addScaledVector(d, L * e);
  P.root.rotation.y = rot0 + angDiff(rot0, runRot) * bi;
  const ph = L * e * STRIDE;
  const rp = runPose(ph);
  rp.shRX = -0.35 - 0.2 * Math.sin(ph);
  rp.elR = -0.6;
  rp.shRZ = -0.12;
  applyPose(P, lerpPose(lerpPose(startPose, rp, bi), P_REACH, bo));
  P.root.updateMatrixWorld(true);
  q.slerpQuaternions(startQ, qToe(d.x * 0.5, -0.86, d.z * 0.5), bi).slerp(qToe(d.x * 0.8, -0.6, d.z * 0.8), bo);
  P.armR.hand.getWorldPosition(v1);
  setBat(bat, v1, q);
}

/** Sweet spot of the striker's bat this frame (written by strikerAt). */
export const sweetSpot = new THREE.Vector3();

const feet = new THREE.Vector3();
const runFrom = new THREE.Vector3();
const runQ = new THREE.Quaternion();

function strikerAt(c: Cast, plan: DeliveryPlan | null, t: number) {
  const P = c.striker;
  const [poses, bats, footwork] = swing(plan);
  const runs = plan?.kind === 'ground';
  const r0 = C + 0.4;
  if (runs && t >= r0) {
    // Set off from wherever the footwork left the feet.
    runFrom.copy(S_FROM).add(feetAt(footwork, r0, feet));
    // Set off from the pose the swing had reached at r0 (the old swing has finished by then; a follow-through may not have).
    runner(P, c.strikerBat, t, runFrom, S_TO, S_ROT, keyed(poses, r0), keyedQ(bats, r0, runQ), r0, r0 + 2.0);
    return;
  }
  P.root.position.copy(S_FROM).add(feetAt(footwork, t, feet));
  P.root.rotation.y = S_ROT;
  let pose = keyed(poses, t);
  // After the ball he settles (head down if out, otherwise standing), arms by his sides.
  let carry = 0;
  if (plan && plan.kind !== 'ground') {
    const out = plan.kind === 'bowled' || plan.kind === 'lbw' || plan.kind === 'caught';
    const settle = out ? RESULT[plan.kind] - 0.1 : C + 1.0;
    carry = smooth(clamp01((t - settle) / 0.5));
    pose = lerpPose(pose, out ? P_DEJECTED : P_STAND_BAT, carry);
  }
  applyPose(P, pose);
  P.root.updateMatrixWorld(true);
  P.armL.hand.getWorldPosition(v1);
  P.armR.hand.getWorldPosition(v2);
  // Held in both hands while batting; as he settles it passes to the right hand and hangs down by his side, so it
  // never keeps a swing's angle (a high drive's would run up through his chest once the arms drop).
  const grip = v1.add(v2).multiplyScalar(0.5).lerp(v2, carry);
  keyedQ(bats, t, q);
  if (carry > 0) q.slerp(Q_CARRY, carry);
  const up = setBat(c.strikerBat, grip, q);
  // The new model (lab only): his mitts onto the handle, easing off as he lets the bat hang after the ball.
  if (playerModel.v2 && playerModel.rigged) {
    handsOnHandle(P, grip, up, 1 - carry);
    P.root.updateMatrixWorld(true);
  }
  sweetSpot.copy(c.strikerBat.position).addScaledVector(up, 0.2);
}

function nonStrikerAt(c: Cast, plan: DeliveryPlan | null, t: number) {
  const P = c.nonStriker;
  const r0 = C + 0.4;
  if (plan?.kind === 'ground' && t >= r0) {
    runner(P, c.nonStrikerBat, t, N_FROM, N_TO, N_ROT, P_NS, N_IDLE_Q, r0, r0 + 2.0);
    return;
  }
  let z = 9.4;
  let pose = P_NS;
  const b0 = CLIP.release - 0.25;
  if (t >= b0) {
    const u = clamp01((t - b0) / 0.7);
    z = 9.4 - 0.7 * smooth(u);
    pose = lerpPose(P_NS, runPose(0.7 * smooth(u) * STRIDE * 1.5, 0.4), Math.sin(Math.PI * u));
  }
  P.root.position.set(2.1, 0, z);
  P.root.rotation.y = N_ROT;
  applyPose(P, pose);
  P.root.updateMatrixWorld(true);
  P.armR.hand.getWorldPosition(v1);
  setBat(c.nonStrikerBat, v1, N_IDLE_Q);
}

function keeperAt(P: Player, plan: DeliveryPlan | null, t: number) {
  const gather = plan?.kind === 'survive' && plan.survive !== 'edgePad';
  const up = smooth(clamp01((t - (C - (gather ? 0.1 : -0.05))) / (gather ? 0.25 : 0.5)));
  applyPose(P, lerpPose(P_KEEPER, P_KEEP_UP, up));
}

function umpireAt(P: Player, plan: DeliveryPlan | null, t: number) {
  const finger = plan?.kind === 'lbw' ? smooth(clamp01((t - (RESULT.lbw - 0.35)) / 0.25)) : 0;
  applyPose(P, lerpPose(P_UMPIRE, P_UMPIRE_OUT, finger));
}

/** Where the hands are, relative to the feet, in the catching pose facing ry. */
function handsOffset(P: Player, ry: number): THREE.Vector3 {
  P.root.position.set(0, 0, 0);
  P.root.rotation.y = ry;
  applyPose(P, P_CATCH);
  P.root.updateMatrixWorld(true);
  const a = P.armL.hand.getWorldPosition(new THREE.Vector3());
  const b = P.armR.hand.getWorldPosition(new THREE.Vector3());
  return a.add(b).multiplyScalar(0.5);
}

/** The one fielder who moves: chases a ground shot or takes a catch. */
function fielderAt(c: Cast, plan: DeliveryPlan | null, flight: ((t: number) => Vec3) | null, spots: THREE.Vector3[], t: number) {
  const idx = plan?.fielder ?? null;
  c.lite.forEach((g, i) => (g.visible = i !== idx));
  const P = c.fielder;
  if (!plan || !flight || idx === null || idx < 0) {
    P.root.visible = false;
    return;
  }
  P.root.visible = true;
  const start = spots[idx];
  const face = Math.atan2(HIT_ORIGIN.x - start.x, HIT_ORIGIN.z - start.z);
  let pos = v1.copy(start);
  let ry = face;
  let pose: Pose = P_READY;

  if (plan.hit?.type === 'catch') {
    const ct = plan.hit.catchAt;
    const toStriker = new THREE.Vector3(HIT_ORIGIN.x - ct.x, 0, HIT_ORIGIN.z - ct.z).normalize();
    // Stand so the hands (in the catching pose) are where the ball arrives.
    const hands = handsOffset(P, Math.atan2(toStriker.x, toStriker.z));
    const end = new THREE.Vector3(ct.x - hands.x, 0, ct.z - hands.z);
    const k = smooth(clamp01((t - C) / (plan.hit.flight - 0.05)));
    pos = v1.copy(start).lerp(end, k);
    const moving = k > 0 && k < 1;
    pose = moving ? lerpPose(P_READY, runPose((t - C) * 9, 0.6), 0.8) : P_READY;
    pose = lerpPose(pose, P_CATCH, smooth(clamp01((t - (C + plan.hit.flight - 0.3)) / 0.3)));
    pose = lerpPose(pose, P_CELEBRATE, smooth(clamp01((t - (C + plan.hit.flight + 0.3)) / 0.35)));
    ry = Math.atan2(toStriker.x, toStriker.z);
  } else {
    // Chase: run at the ball's resting point (or where it crosses the rope) and stop just short.
    const goal = flight(12);
    const g = new THREE.Vector3(goal.x, 0, goal.z);
    const total = Math.max(0, start.distanceTo(g) - 0.8);
    const dir = g.clone().sub(start).normalize();
    const run = Math.max(0, t - (C + 0.2));
    const s = Math.min(total, run * 6.5);
    pos = v1.copy(start).addScaledVector(dir, s);
    const arrived = s >= total - 1e-6 && total > 0;
    ry = face + angDiff(face, Math.atan2(dir.x, dir.z)) * smooth(clamp01(run / 0.25));
    pose = run > 0 && !arrived ? runPose(s * STRIDE) : arrived && plan.kind === 'ground' ? P_PICKUP : P_READY;
  }
  P.root.position.copy(pos);
  P.root.rotation.y = ry;
  applyPose(P, pose);
}

export interface Scene3d {
  cast: Cast;
  wicket: Wicket;
  spots: THREE.Vector3[];
}

/** Pose everything for clip time t. */
export function poseAt(s: Scene3d, plan: DeliveryPlan | null, flight: ((t: number) => Vec3) | null, t: number) {
  const c = s.cast;
  bowlerAt(c.bowler, plan, t);
  strikerAt(c, plan, t);
  nonStrikerAt(c, plan, t);
  keeperAt(c.keeper, plan, t);
  umpireAt(c.umpire, plan, t);
  fielderAt(c, plan, flight, s.spots, t);
  if (plan?.kind === 'bowled') breakWicket(s.wicket, t - C);
  else resetWicket(s.wicket);

  c.bowler.root.updateMatrixWorld(true);
  const inHand = !flight || t < CLIP.release;
  if (inHand) c.bowler.armR.hand.getWorldPosition(c.ball.position);
  else {
    const p = flight(t);
    c.ball.position.set(p.x, p.y, p.z);
  }
  c.trail.forEach((g, i) => {
    const tt = t - (i + 1) * 0.025;
    g.visible = !!flight && tt > CLIP.release && tt < C + 1.4;
    if (g.visible && flight) {
      const p = flight(tt);
      g.position.set(p.x, p.y, p.z);
    }
  });
}
