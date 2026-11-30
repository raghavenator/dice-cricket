import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { BOUNDARY_R, FIELD_POSITIONS, fieldSpot, STUMPS_Z } from '../field';
import { DEFAULT_KITS } from '../kits';
import type { ClipKind, Outcome } from '../outcome';
import { planDelivery } from '../plan';
import { CLIP, HOLD, RESULT } from '../timing';
import { battingLook } from '../look';
import type { DeliveryPlan } from '../plan';
import { offShotOf, sweetSpot } from './clips';
import { createWorld } from './world';

// Builds the real scene graph in node (no WebGL, no canvas textures) and steps every clip.
const world = createWorld();
afterAll(() => world.dispose());

const KINDS: ClipKind[] = ['ground', 'four', 'six', 'bowled', 'caught', 'lbw', 'survive'];
const runsOf = (k: ClipKind) => (k === 'four' ? 4 : k === 'six' ? 6 : k === 'ground' ? 2 : 0);
const out = (kind: ClipKind, cAndB = false): Outcome => ({ kind, runs: runsOf(kind), check: !['ground', 'four', 'six'].includes(kind), cAndB });

function finite(o: THREE.Object3D) {
  let ok = true;
  o.traverse((x) => {
    if (![x.position.x, x.position.y, x.position.z, x.rotation.x, x.rotation.y, x.rotation.z].every(Number.isFinite)) ok = false;
  });
  return ok;
}

describe('3D world', () => {
  it('plays every clip without NaNs, for many seeds', () => {
    for (const kind of KINDS)
      for (const seed of [1, 2, 3, 17, 99]) {
        world.setDelivery(planDelivery(out(kind, kind === 'caught' && seed === 3), seed), DEFAULT_KITS, { striker: 1, nonStriker: 2, bowler: 9, fielder: 4 });
        const end = RESULT[kind] + HOLD;
        for (let i = 0; i <= 60; i++) world.update((end * i) / 60, i % 2 ? 0.5 : 16 / 9);
        expect(finite(world.scene)).toBe(true);
        expect(finite(world.camera)).toBe(true);
      }
  });

  it("never spins the bowler's arm back round after the follow-through", () => {
    // The delivery winds the arm through a full circle; after it, the arm must move the short way to every pose.
    for (const kind of KINDS)
      for (const cAndB of kind === 'caught' ? [false, true] : [false]) {
        world.setDelivery(planDelivery(out(kind, cAndB), 3), DEFAULT_KITS, {});
        const end = RESULT[kind] + HOLD;
        for (let t = CLIP.release + 0.15; t <= end; t += 1 / 60) {
          world.update(t, 16 / 9);
          expect(Math.abs(world.cast.bowler.armR.sh.rotation.x)).toBeLessThanOrEqual(Math.PI);
        }
      }
  });

  it('meets the bat at contact, hits the stumps when bowled and the pad when lbw', () => {
    world.setDelivery(planDelivery(out('ground'), 5), DEFAULT_KITS, {});
    world.update(CLIP.contact, 1.6);
    const sweet = world.flight!(CLIP.contact);
    expect(world.cast.ball.position.distanceTo(new THREE.Vector3(sweet.x, sweet.y, sweet.z))).toBeLessThan(1e-6);

    world.setDelivery(planDelivery(out('bowled'), 5), DEFAULT_KITS, {});
    world.update(CLIP.contact, 1.6);
    expect(world.cast.ball.position.z).toBeCloseTo(-STUMPS_Z, 5);

    world.setDelivery(planDelivery(out('lbw'), 5), DEFAULT_KITS, {});
    world.update(CLIP.contact, 1.6);
    const pad = world.cast.striker.legL.kn.getWorldPosition(new THREE.Vector3());
    expect(world.cast.ball.position.distanceTo(pad)).toBeLessThan(0.4);
  });

  it('draws a far-away ball bigger so it stays visible', () => {
    world.setDelivery(planDelivery(out('six'), 21), DEFAULT_KITS, {});
    world.update(CLIP.release + 0.05, 1.6);
    const near = world.cast.ball.scale.x;
    world.update(CLIP.contact + 2.0, 1.6);
    expect(world.cast.ball.scale.x).toBeGreaterThan(near);
  });

  it('never lets the chasing fielder reach a four before it crosses the rope', () => {
    for (const seed of [2, 5, 8, 13, 21, 34, 55, 89]) {
      const p = planDelivery(out('four'), seed);
      world.setDelivery(p, DEFAULT_KITS, {});
      let t = CLIP.contact;
      while (Math.hypot(world.flight!(t).x, world.flight!(t).z) < BOUNDARY_R && t < 8) t += 0.01;
      world.update(t, 1.6);
      expect(world.cast.fielder.root.position.distanceTo(world.cast.ball.position)).toBeGreaterThan(1);
    }
  });

  it('misses with the bat when bowled, and shows the stumps as the ball hits', () => {
    world.setDelivery(planDelivery(out('bowled'), 6), DEFAULT_KITS, {});
    world.update(CLIP.contact, 1.6);
    const bat = world.cast.strikerBat.position;
    expect(bat.distanceTo(world.cast.ball.position)).toBeGreaterThan(0.3);
    expect(world.camera.position.distanceTo(new THREE.Vector3(0, 0.4, -STUMPS_Z))).toBeLessThan(5);
    world.update(CLIP.contact + 0.3, 1.6);
    expect(world.cast.ball.position.z).toBeLessThan(-STUMPS_Z);
  });

  it('cuts to the umpire for the lbw decision', () => {
    world.setDelivery(planDelivery(out('lbw'), 6), DEFAULT_KITS, {});
    world.update(RESULT.lbw, 1.6);
    expect(world.camera.position.distanceTo(world.cast.umpire.root.position)).toBeLessThan(6);
  });

  it('plays each dot-ball variant: beaten and left into the keeper\'s gloves, inside edge onto the pad', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40 && seen.size < 3; seed++) {
      const p = planDelivery(out('survive'), seed);
      if (seen.has(p.survive!)) continue;
      seen.add(p.survive!);
      world.setDelivery(p, DEFAULT_KITS, {});
      if (p.survive === 'edgePad') {
        world.update(CLIP.contact + 0.1, 1.6);
        const knee = world.cast.striker.legL.kn.getWorldPosition(new THREE.Vector3());
        expect(world.cast.ball.position.distanceTo(knee)).toBeLessThan(0.4);
        world.update(CLIP.contact + 1, 1.6);
        expect(world.cast.ball.position.y).toBeCloseTo(0.05, 3);
      } else {
        world.update(CLIP.contact, 1.6);
        world.update(RESULT.survive, 1.6);
        const k = world.cast.keeper;
        const hands = k.armL.hand.getWorldPosition(new THREE.Vector3()).add(k.armR.hand.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
        expect(hands.distanceTo(world.cast.ball.position)).toBeLessThan(0.1);
      }
    }
    expect(seen.size).toBe(3);
  });

  it('raises the umpire\'s finger for lbw', () => {
    world.setDelivery(planDelivery(out('lbw'), 8), DEFAULT_KITS, {});
    world.update(RESULT.lbw + 0.2, 1.6);
    expect(world.cast.umpire.armR.sh.rotation.x).toBeLessThan(-2.5);
  });

  it('puts the catcher under a catch, and the bowler under caught and bowled', () => {
    const p = planDelivery(out('caught'), 11);
    world.setDelivery(p, DEFAULT_KITS, {});
    const catchT = CLIP.contact + (p.hit?.type === 'catch' ? p.hit.flight : 0);
    world.update(catchT, 1.6);
    const hands = world.cast.fielder.armL.hand.getWorldPosition(new THREE.Vector3())
      .add(world.cast.fielder.armR.hand.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    expect(hands.distanceTo(world.cast.ball.position)).toBeLessThan(0.9);
    expect(world.cast.fielder.root.visible).toBe(true);
    expect(world.cast.lite[p.fielder!].visible).toBe(false);
    const spot = fieldSpot(FIELD_POSITIONS[p.fielder!]);
    expect(Math.hypot(world.cast.ball.position.x - spot.x, world.cast.ball.position.z - spot.z)).toBeLessThan(2.5);

    const cb = planDelivery(out('caught', true), 4);
    world.setDelivery(cb, DEFAULT_KITS, {});
    world.update(CLIP.contact + (cb.hit?.type === 'catch' ? cb.hit.flight : 0), 1.6);
    const bh = world.cast.bowler.armR.hand.getWorldPosition(new THREE.Vector3());
    expect(bh.distanceTo(world.cast.ball.position)).toBeLessThan(1.0);
  });

  it("keeps the striker's bat in his hand and out of his body as he settles after the ball", () => {
    const chest = new THREE.Vector3();
    const handR = new THREE.Vector3();
    const up = new THREE.Vector3();
    const closest = new THREE.Vector3();
    for (const kind of ['bowled', 'lbw', 'caught', 'four', 'six', 'survive'] as ClipKind[])
      for (const seed of [1, 3, 5]) {
        world.setDelivery(planDelivery(out(kind), seed), DEFAULT_KITS, {});
        for (const t of [RESULT[kind] + HOLD, RESULT[kind] + HOLD + 1.5]) {
          world.update(t, 16 / 9);
          const s = world.cast.striker;
          const bat = world.cast.strikerBat;
          up.set(0, 1, 0).applyQuaternion(bat.quaternion);
          // The blade and handle run from the bat's origin (toe end) up to about 0.85 m.
          s.torso.localToWorld(chest.set(0, 0.25, 0));
          const k = Math.min(0.85, Math.max(0, chest.clone().sub(bat.position).dot(up)));
          closest.copy(bat.position).addScaledVector(up, k);
          expect(closest.distanceTo(chest), `${kind} seed ${seed} t ${t}`).toBeGreaterThan(0.2);
          // Once settled, the handle is in the right hand.
          if (t > RESULT[kind] + HOLD) {
            s.armR.hand.getWorldPosition(handR);
            expect(bat.position.clone().addScaledVector(up, 0.74).distanceTo(handR), `${kind} handle`).toBeLessThan(0.05);
          }
        }
      }
  });

  describe('off-side strokes', () => {
    afterAll(() => { battingLook.offShots = true; });
    // Each stroke, by where the ball goes (theta: 0 straight, negative the off side).
    const AIMS: [string, number][] = [['straight', 0.05], ['off', -0.5], ['cover', -1.0], ['cut', -1.6], ['lateCut', -2.25]];
    const aimed = (kind: ClipKind, theta: number, seed: number): DeliveryPlan => {
      const p = planDelivery(out(kind), seed);
      const h = p.hit!;
      return { ...p, hit: h.type === 'catch' ? h : { ...h, theta } };
    };

    it('are on in the games, and the lab can switch back to the single drive', () => {
      expect(battingLook.offShots).toBe(true);
      battingLook.offShots = false;
      expect(offShotOf(aimed('four', -1.0, 3))).toBeNull();
      battingLook.offShots = true;
      for (const [name, theta] of AIMS) expect(offShotOf(aimed('four', theta, 3))).toBe(name);
      // Leg-side shots keep the flick.
      expect(offShotOf(aimed('four', 1.0, 3))).toBeNull();
    });

    it('play each stroke cleanly, meet the ball with the bat, and set off running from where the footwork ended', () => {
      battingLook.offShots = true;
      for (const [, theta] of AIMS)
        for (const kind of ['ground', 'four', 'six'] as ClipKind[]) {
          world.setDelivery(aimed(kind, theta, 5), DEFAULT_KITS, {});
          for (let i = 0; i <= 60; i++) world.update(((RESULT[kind] + HOLD) * i) / 60, 16 / 9);
          expect(finite(world.scene)).toBe(true);
          world.update(CLIP.contact, 16 / 9);
          const ball = world.flight!(CLIP.contact);
          expect(sweetSpot.distanceTo(new THREE.Vector3(ball.x, ball.y, ball.z))).toBeLessThan(1e-6);
          // The contact is at a sensible height and in front of the batter's crease area.
          expect(ball.y).toBeGreaterThan(0.1);
          expect(ball.y).toBeLessThan(1.6);
          if (kind === 'ground') {
            // No jump when the run starts: the batter is where the footwork left him.
            world.update(CLIP.contact + 0.4 - 1e-3, 16 / 9);
            const before = world.cast.striker.root.position.clone();
            world.update(CLIP.contact + 0.4 + 1e-3, 16 / 9);
            expect(world.cast.striker.root.position.distanceTo(before)).toBeLessThan(0.05);
          }
        }
    });
  });
});
