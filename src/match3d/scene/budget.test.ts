import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { DEFAULT_KITS } from '../kits';
import { playerModel } from '../look';
import { planDelivery } from '../plan';
import { CLIP } from '../timing';
import { createWorld, type World } from './world';

/**
 * Per-frame cost as the renderer sees it: one draw call per visible mesh (per material group) inside the camera's view, plus one per
 * shadow-casting mesh inside the sun's shadow camera (three.js culls the rest of both passes).
 */
function cost(scene: THREE.Scene, camera: THREE.Camera) {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const sun = scene.children.find((o) => (o as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight;
  sun.shadow.camera.position.copy(sun.position);
  sun.shadow.camera.lookAt(sun.target.position);
  sun.shadow.camera.updateMatrixWorld(true);
  const frustum = (c: THREE.Camera) =>
    new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  const view = frustum(camera);
  const shadowView = frustum(sun.shadow.camera);
  let calls = 0;
  let shadow = 0;
  let triangles = 0;
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const inView = !m.frustumCulled || view.intersectsObject(m);
    // A mesh with several materials draws once per material group.
    const draws = Array.isArray(m.material) ? m.geometry.groups.length : 1;
    if (inView) {
      calls += draws;
      const g = m.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    if (m.castShadow && shadowView.intersectsObject(m)) shadow += draws;
  });
  return { calls, shadow, total: calls + shadow, triangles: Math.round(triangles) };
}

// The default players (the rigged body, with shirt badges), and the older capsule players the lab can still switch to.
const world = createWorld(true);
playerModel.rigged = false;
const capsules = createWorld(true);
playerModel.rigged = true;
afterAll(() => {
  world.dispose();
  capsules.dispose();
});

/** Cost at the busiest moments: broadcast camera before contact, everyone in shot, on a portrait phone and a wide screen. */
function busiest(w: World) {
  return ([[CLIP.release, 0.46], [CLIP.release, 16 / 9], [CLIP.contact + 0.6, 0.46]] as const).map(([t, aspect]) => {
    w.setDelivery(planDelivery({ kind: 'caught', runs: 0, check: true, cAndB: false }, 3), DEFAULT_KITS, { striker: 4, nonStriker: 7, bowler: 10, fielder: 3 });
    w.update(t, aspect);
    return cost(w.scene, w.camera);
  });
}

describe('3D performance budget', () => {
  it('stays within the draw-call and triangle budget for phones', () => {
    for (const c of busiest(world)) {
      // Measured at 57 with the shirt badges (+3 shirt-number plates and +2 for the marks on the grass in a browser; neither has a canvas in node).
      expect(c.total).toBeLessThan(147);
      expect(c.triangles).toBeLessThan(60000);
    }
  });

  it('the capsule players stay within it too, with more draw calls than the rigged players', () => {
    const rigged = busiest(world);
    busiest(capsules).forEach((c, i) => {
      // Measured at 145 (+5 in a browser, as above).
      expect(c.total).toBeLessThan(147);
      expect(c.total).toBeGreaterThan(rigged[i].total);
      expect(c.triangles).toBeLessThan(60000);
    });
  });
});
