import * as THREE from 'three';
import type { Limb, Player } from './rig';

/**
 * Hands on the handle (playerModel.v2, lab only). The striker's poses put his hands near the bat but not on it
 * (several centimetres off its line, which the old ball hands hid); the new model's mitts would show that. So after
 * the pose and the bat are placed, each arm is turned to bring its mitt onto the handle: the top hand just above
 * the bottom one, where clips.ts already puts the grip.
 *
 * Only the arm's own joints move (the shoulder's swing, a limited twist along the upper arm, the elbow's hinge), so
 * the arm can't twist and pinch, and the elbow and forearm are kept out of the chest. A small search, from the pose's
 * angles each frame, so it's smooth from one frame to the next.
 */

/** Where the mitt sits on the hand bone (body2.ts builds it there). */
const MITT = new THREE.Vector3(0, -0.045, 0.008);
const _h = new THREE.Vector3();
const _e = new THREE.Vector3();
const _t = new THREE.Vector3();
const _l = new THREE.Vector3();

function reach(arm: Limb, torso: THREE.Object3D, target: THREE.Vector3) {
  const { sh, el, hand } = arm;
  const p0 = [sh.rotation.x, sh.rotation.y, sh.rotation.z, el.rotation.x];
  const set = (p: number[]) => {
    sh.rotation.set(p[0], p[1], p[2]);
    el.rotation.x = p[3];
    sh.updateMatrixWorld(true);
  };
  // How far a point is inside the chest (0 outside): an ellipse round the torso, in the torso bone's own space.
  const inside = (w: THREE.Vector3) => {
    torso.worldToLocal(_l.copy(w));
    if (_l.y < -0.08 || _l.y > 0.62) return 0;
    return Math.max(0, 1 - ((_l.x / 0.245) ** 2 + (_l.z / 0.16) ** 2));
  };
  const cost = (p: number[]) => {
    set(p);
    hand.localToWorld(_h.copy(MITT));
    el.getWorldPosition(_e);
    let c = _h.distanceToSquared(target) + 0.002 * ((p[0] - p0[0]) ** 2 + (p[2] - p0[2]) ** 2) + 0.001 * (p[1] - p0[1]) ** 2;
    for (const k of [0, 0.25, 0.5]) c += 0.08 * inside(_t.copy(_e).lerp(_h, k)) ** 2;
    return c;
  };
  let p = p0.slice();
  let best = cost(p);
  let step = 0.15;
  for (let it = 0; it < 160 && step > 2e-4; it++) {
    let improved = false;
    for (let k = 0; k < 4; k++)
      for (const d of [step, -step]) {
        const q = p.slice();
        q[k] += d;
        q[1] = Math.max(p0[1] - 1.3, Math.min(p0[1] + 1.3, q[1]));
        q[3] = Math.max(-2.6, Math.min(0, q[3])); // the elbow only bends one way
        const c = cost(q);
        if (c < best) {
          best = c;
          p = q;
          improved = true;
        }
      }
    if (!improved) step *= 0.6;
  }
  set(p);
}

/**
 * Bring the striker's mitts onto the handle: the grip at `grip`, the bat's up direction `up`. `weight` 0..1 eases
 * it out (as he passes the bat to one hand and lets it hang after the ball). The pose must already be applied and
 * the player's matrices up to date.
 */
export function handsOnHandle(P: Player, grip: THREE.Vector3, up: THREE.Vector3, weight: number) {
  if (weight <= 0) return;
  const hl = P.armL.hand.localToWorld(new THREE.Vector3().copy(MITT));
  const hr = P.armR.hand.localToWorld(new THREE.Vector3().copy(MITT));
  // The top hand is whichever is higher up the handle in the pose.
  const leftTop = hl.clone().sub(grip).dot(up) >= hr.clone().sub(grip).dot(up);
  const top = grip.clone().addScaledVector(up, 0.052);
  const bottom = grip.clone().addScaledVector(up, -0.052);
  const goals: [Limb, THREE.Vector3, THREE.Vector3][] = [
    [P.armL, hl, leftTop ? top : bottom],
    [P.armR, hr, leftTop ? bottom : top],
  ];
  for (const [arm, from, to] of goals) reach(arm, P.torso, from.lerp(to, weight));
}
