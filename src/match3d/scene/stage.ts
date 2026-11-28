import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOUNDARY_R, STUMPS_Z } from '../field';
import { fieldLook } from '../look';
import { addMesh, canvasTexture, texRand, type Kit } from './kit';
import { paintDieMarks } from './marks';

export const SKY = 0xbcd4ea;

export interface Wicket {
  group: THREE.Group;
  stumps: THREE.Mesh[];
  bails: THREE.Mesh[];
}

export interface Stage {
  sun: THREE.DirectionalLight;
  /** The striker's stumps (they get knocked over). */
  wicket: Wicket;
}

/** Ground, pitch, creases, stumps, boundary rope and lights. */
export function buildStage(kit: Kit, scene: THREE.Scene, mobile: boolean): Stage {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 90, 230);

  scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x5d7a35, 1.1));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.4);
  sun.position.set(-16, 32, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 22, bottom: -22, near: 1, far: 90 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const rnd = texRand(7);
  const grass = canvasTexture(kit, 256, 256, (g, w, h) => {
    g.fillStyle = '#7ea24a';
    g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#719642';
    g.fillRect(0, h / 2, w, h / 2);
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,210,0.06)' : 'rgba(20,45,0,0.08)';
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd(), 1 + rnd() * 3);
    }
  }, [40, 40]);
  const ground = addMesh(scene, kit.own(new THREE.PlaneGeometry(400, 400)),
    kit.own(new THREE.MeshStandardMaterial({ map: grass, color: grass ? 0xffffff : 0x789c46, roughness: 1 })),
    [0, 0, 0], [1, 1, 1], [-Math.PI / 2, 0, 0], false);
  ground.receiveShadow = true;

  const pitchTex = canvasTexture(kit, 128, 512, (g, w, h) => {
    g.fillStyle = '#cdb58b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,245,220,0.14)' : 'rgba(120,95,60,0.10)';
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (const y of [h * 0.1, h * 0.9]) {
      const gr = g.createRadialGradient(w / 2, y, 2, w / 2, y, 44);
      gr.addColorStop(0, 'rgba(150,118,78,0.45)');
      gr.addColorStop(1, 'rgba(150,118,78,0)');
      g.fillStyle = gr;
      g.fillRect(0, y - 60, w, 120);
    }
  });
  const pitch = addMesh(scene, kit.own(new THREE.PlaneGeometry(3.05, 24)),
    kit.own(new THREE.MeshStandardMaterial({ map: pitchTex, color: pitchTex ? 0xffffff : 0xcdb58b, roughness: 0.95 })),
    [0, 0.01, 0], [1, 1, 1], [-Math.PI / 2, 0, 0], false);
  pitch.receiveShadow = true;

  // Dice and the title painted on the grass (see look.ts).
  if (fieldLook.dieMarks) paintDieMarks(kit, scene);

  // Creases: all 14 lines merged into one mesh (one draw call).
  const lines: THREE.BufferGeometry[] = [];
  const stripe = (x: number, z: number, w: number, d: number) => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.02, z);
    lines.push(g);
  };
  for (const e of [1, -1]) {
    stripe(0, e * STUMPS_Z, 2.64, 0.05);
    stripe(0, e * 8.84, 6.0, 0.05);
    for (const sx of [-1.32, 1.32]) stripe(sx, e * STUMPS_Z, 0.05, 2.44);
  }
  const creases = new THREE.Mesh(kit.own(mergeGeometries(lines)!), kit.mat('crease', 0xf6f6f0, 0.9));
  lines.forEach((g) => g.dispose());
  creases.receiveShadow = true;
  scene.add(creases);

  const wood = kit.mat('stump', 0xeadfc4, 0.55);
  const wicketParts = (): { geo: THREE.BufferGeometry; pos: [number, number, number]; scale: [number, number, number] }[] => [
    ...[-0.114, 0, 0.114].map((x) => ({ geo: kit.cyl as THREE.BufferGeometry, pos: [x, 0.355, 0] as [number, number, number], scale: [0.018, 0.71, 0.018] as [number, number, number] })),
    ...[-0.057, 0.057].map((x) => ({ geo: kit.box as THREE.BufferGeometry, pos: [x, 0.72, 0] as [number, number, number], scale: [0.11, 0.015, 0.015] as [number, number, number] })),
  ];
  // The bowler's-end wicket never moves: one merged mesh.
  const still = wicketParts().map((p) => {
    const g = p.geo.clone();
    g.scale(...p.scale);
    g.translate(p.pos[0], p.pos[1], p.pos[2] + STUMPS_Z);
    return g;
  });
  const farWicket = new THREE.Mesh(kit.own(mergeGeometries(still)!), wood);
  still.forEach((g) => g.dispose());
  farWicket.castShadow = true;
  scene.add(farWicket);
  // The striker's wicket gets knocked over, so its stumps and bails stay separate.
  const group = new THREE.Group();
  const parts = wicketParts().map((p) => addMesh(group, p.geo, wood, p.pos, p.scale));
  group.position.z = -STUMPS_Z;
  scene.add(group);
  const wicket: Wicket = { group, stumps: parts.slice(0, 3), bails: parts.slice(3) };

  // Boundary rope.
  const rope = new THREE.Mesh(kit.own(new THREE.TorusGeometry(BOUNDARY_R, 0.14, 4, 120)), kit.mat('rope', 0xf2f2f2, 0.6));
  rope.rotation.x = -Math.PI / 2;
  rope.position.y = 0.1;
  scene.add(rope);

  // Boundary boards a few metres beyond the rope: one open cylinder, alternating panels.
  const boardsTex = canvasTexture(kit, 512, 32, (g, w, h) => {
    const cols = ['#1f4fa8', '#f2f2f2', '#c0392b', '#f2c230'];
    for (let i = 0; i < 8; i++) {
      g.fillStyle = cols[i % cols.length];
      g.fillRect((i * w) / 8, 0, w / 8, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, h - 4, w, 4);
  }, [12, 1]);
  const boards = new THREE.Mesh(
    kit.own(new THREE.CylinderGeometry(BOUNDARY_R + 4, BOUNDARY_R + 4, 1.1, 96, 1, true)),
    kit.own(new THREE.MeshStandardMaterial({ map: boardsTex, color: boardsTex ? 0xffffff : 0x2a5fb0, roughness: 0.7, side: THREE.DoubleSide })),
  );
  boards.position.y = 0.55;
  scene.add(boards);

  return { sun, wicket };
}

/** Put the striker's stumps and bails back. */
export function resetWicket(w: Wicket) {
  [-0.114, 0, 0.114].forEach((x, i) => {
    w.stumps[i].position.set(x, 0.355, 0);
    w.stumps[i].rotation.set(0, 0, 0);
  });
  [-0.057, 0.057].forEach((x, i) => {
    w.bails[i].position.set(x, 0.72, 0);
    w.bails[i].rotation.set(0, 0, 0);
  });
}

/** Stumps knocked back and bails flying, `tau` seconds after the ball hits. */
export function breakWicket(w: Wicket, tau: number) {
  resetWicket(w);
  if (tau <= 0) return;
  const k = Math.min(1, tau / 0.25);
  w.stumps.forEach((s, i) => {
    // Middle stump goes furthest; pivot about the base.
    const lean = (i === 1 ? 0.9 : 0.45) * k;
    const side = (i - 1) * 0.25 * k;
    s.rotation.set(-lean, 0, side);
    s.position.set(s.position.x + Math.sin(side) * 0.355, 0.355 * Math.cos(lean), -Math.sin(lean) * 0.355);
  });
  w.bails.forEach((b, i) => {
    const t = Math.min(tau, 1.1);
    const vx = (i ? 0.9 : -0.7);
    const y = 0.72 + 3.2 * t - 4.9 * t * t;
    b.position.set(b.position.x + vx * t, Math.max(0.01, y), -2.2 * t);
    b.rotation.set(9 * t * (i ? 1 : -1), 4 * t, 7 * t);
  });
}
