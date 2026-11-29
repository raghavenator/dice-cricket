import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { badgeGeometry } from './badges';
import type { Kit } from './kit';
import { playerModel } from '../look';
import type { Player, PlayerLook } from './rig';

/**
 * Low-poly rigged player: one skinned mesh (about 2k triangles) on the same joints as the capsule rig in rig.ts,
 * so every pose and clip drives it unchanged. Three materials (shirt, trousers, and everything else with its
 * colours in the vertices) make it three draw calls, against about twenty for the capsule player.
 *
 * Built in the bind pose: standing straight, arms down. Model space: +y up, +z the player's front, +x their left.
 */

// Joint heights in the bind pose (they match the offsets in rig.ts makePlayer, so applyPose's leg maths holds).
const HIP_Y = 0.945; // hips bone: 0.45 + 0.44 leg + 0.055, as applyPose sets it for straight legs
const TORSO_Y = HIP_Y + 0.07;
const NECK_Y = TORSO_Y + 0.56;
const HEAD_Y = NECK_Y + 0.07;
const SH_X = 0.22;
/** The lean build's shoulder joints sit further out, on its squarer shoulders. */
const SH_X_LEAN = 0.245;
const shoulderX = () => (playerModel.lean ? SH_X_LEAN : SH_X);
const SH_Y = TORSO_Y + 0.5;
const EL_Y = SH_Y - 0.3;
const HAND_Y = EL_Y - 0.29;
const HP_X = 0.1;
const HP_Y = HIP_Y - 0.02;
const KN_Y = HP_Y - 0.45;
const FT_Y = KN_Y - 0.44;

enum B { hips, torso, neck, head, shL, elL, handL, shR, elR, handR, hpL, knL, ftL, hpR, knR, ftR }
const SHIRT = 0;
const PANTS = 1;
const MISC = 2;

/** Skin weights for a vertex at p: (1 - t) on bone a, t on bone b. */
type Weigh = (p: THREE.Vector3) => [a: number, b: number, t: number];
const rigid = (b: number): Weigh => () => [b, b, 0];
const ramp = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));
/** Upper part on `top`, lower part on `bottom`, blended over a band around a joint at height y. */
const across = (top: number, bottom: number, y: number, band: number): Weigh => (p) => [top, bottom, ramp(p.y, y + band, y - band)];

interface Part {
  geo: THREE.BufferGeometry;
  mat: number;
  color: THREE.Color;
  weigh: Weigh;
}

/** A closed tube around the vertical through (x, z): rings at the profile's [y, radius] points, squashed by sx/sz. */
function tube(profile: [number, number][], x: number, z: number, sx = 1, sz = 1, segs = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [y, r] of profile) {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(x + Math.sin(a) * r * sx, y, z + Math.cos(a) * r * sz);
    }
  }
  for (let j = 0; j < profile.length - 1; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * segs + i;
      const b = j * segs + ((i + 1) % segs);
      const c = a + segs;
      const d = b + segs;
      // Profiles run top to bottom and angles round from the front towards +x: this order faces outwards.
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The trouser leg's profile, hip to ankle: [height, radius]. */
const LEG: [number, number][] = [[HP_Y + 0.06, 0.02], [HP_Y + 0.04, 0.075], [HP_Y - 0.01, 0.09], [HP_Y - 0.15, 0.085], [KN_Y + 0.15, 0.068],
  [KN_Y + 0.04, 0.06], [KN_Y - 0.03, 0.06], [KN_Y - 0.15, 0.058], [FT_Y + 0.15, 0.047], [FT_Y + 0.06, 0.046], [FT_Y + 0.03, 0.02]];
/** Slimmer at the top of the thigh, for the lean build. */
const LEG_SLIM: [number, number][] = [[HP_Y + 0.05, 0.02], [HP_Y + 0.035, 0.06], [HP_Y - 0.02, 0.068], [HP_Y - 0.15, 0.066], [KN_Y + 0.15, 0.061],
  ...LEG.slice(5)];
const LEG_Z = 1.05;
/** A leg profile's radius at height y. */
function legRadius(leg: [number, number][], y: number): number {
  for (let i = 0; i < leg.length - 1; i++) {
    const [y0, r0] = leg[i];
    const [y1, r1] = leg[i + 1];
    if (y <= y0 && y >= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return leg[leg.length - 1][1];
}

/**
 * A batting pad: a shell standing just off the front and sides of the shin, from above the knee to the ankle,
 * open at the back so the leg shows there. Vertical ridges like a real pad's bolsters.
 */
function padShell(x: number, leg: [number, number][]): THREE.BufferGeometry {
  const ARC = 1.75; // radians either side of the front, a little past the sides
  const cols = 12;
  const pos: number[] = [];
  const idx: number[] = [];
  const ys: number[] = [];
  for (let y = KN_Y + 0.13; y > FT_Y + 0.07; y -= 0.06) ys.push(y);
  ys.push(FT_Y + 0.07);
  for (const y of ys) {
    for (let i = 0; i <= cols; i++) {
      const a = -ARC + (2 * ARC * i) / cols;
      const r = legRadius(leg, y) + 0.022 + 0.005 * Math.max(0, Math.cos(a * 3.5));
      pos.push(x + Math.sin(a) * r, y, Math.cos(a) * r * LEG_Z * 1.12);
    }
  }
  const w = cols + 1;
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * w + i;
      const b = a + 1;
      idx.push(a, a + w, b, b, a + w, b + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A shared primitive scaled and moved into place (a fresh copy). */
function shape(src: THREE.BufferGeometry, pos: [number, number, number], scale: [number, number, number], rotX = 0): THREE.BufferGeometry {
  const g = src.clone();
  g.deleteAttribute('uv');
  g.scale(...scale);
  if (rotX) g.rotateX(rotX);
  g.translate(...pos);
  return g;
}

function build(kit: Kit, o: PlayerLook): THREE.BufferGeometry {
  const sphere = kit.memo('body:sphere', () => kit.own(new THREE.SphereGeometry(1, 12, 9)));
  const dome = kit.memo('body:dome', () => kit.own(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2)));
  const disc = kit.memo('body:disc', () => kit.own(new THREE.CylinderGeometry(1, 1, 1, 12)));
  const box = kit.memo('body:box', () => kit.own(new THREE.BoxGeometry(1, 1, 1)));
  const c = (v: THREE.ColorRepresentation) => new THREE.Color(v);
  const white = c(0xffffff);
  const skin = c(o.skin);
  const hat = c(o.headColor);
  const glove = c(o.gloves ? 0xf3f1ea : o.skin);
  const shoe = c(o.shoe ?? 0xf0f0f0);
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: number, color: THREE.Color, weigh: Weigh) => parts.push({ geo, mat, color, weigh });

  // ---- torso, collar, trousers top, belt ----
  const slim = playerModel.lean;
  if (slim) {
    // Shirt worn untucked: it hangs straight down over the hips, just wider than the trousers there.
    // Squarer shoulders reaching out over the shoulder joints, so the sleeves sit on them rather than in the chest.
    add(tube([[0.9, 0.112], [0.93, 0.122], [1.0, 0.128], [1.1, 0.135], [1.22, 0.152], [1.33, 0.168], [1.44, 0.176], [1.5, 0.172],
      [1.545, 0.15], [1.575, 0.1], [1.6, 0.04]], 0, 0, 1.32, 0.78, 14), SHIRT, white, (p) => [B.hips, B.torso, ramp(p.y, 0.97, 1.08)]);
    // A slim trouser top: straight down from under the shirt to between the thighs, with no bowl below them.
    add(tube([[1.0, 0.105], [0.94, 0.116], [0.89, 0.108], [0.86, 0.075], [0.85, 0.02]], 0, 0, 1.1, 0.74, 14), PANTS, white, rigid(B.hips));
  } else {
    add(tube([[0.93, 0.125], [1.0, 0.13], [1.1, 0.135], [1.22, 0.152], [1.33, 0.168], [1.44, 0.172], [1.52, 0.152], [1.57, 0.1], [1.6, 0.04]], 0, 0, 1.26, 0.8, 14),
      SHIRT, white, (p) => [B.hips, B.torso, ramp(p.y, 0.97, 1.08)]);
    add(tube([[1.08, 0.125], [1.06, 0.146], [0.98, 0.155], [0.9, 0.155], [0.84, 0.14], [0.8, 0.08]], 0, 0, 1.2, 0.9, 14),
      PANTS, white, rigid(B.hips));
    add(tube([[1.06, 0.149], [1.035, 0.155]], 0, 0, 1.2, 0.9, 14), MISC, c(0x2a2a2a), rigid(B.hips));
  }
  add(tube([[1.6, 0.068], [1.545, 0.085], [1.53, 0.07]], 0, -0.004, 1.12, 1), SHIRT, white, rigid(B.torso));

  // ---- neck and head ----
  add(tube([[1.56, 0.052], [1.64, 0.048], [1.7, 0.045]], 0, 0.005), MISC, skin, (p) => [B.torso, B.head, ramp(p.y, 1.6, 1.68)]);
  // The head reaches H(0.198), so hair, caps and helmets must all come above that or skin shows through.
  const H = (dy: number) => HEAD_Y + dy;
  add(shape(sphere, [0, H(0.08), 0.005], [0.1, 0.118, 0.11]), MISC, skin, rigid(B.head));
  add(shape(box, [0, H(0.07), 0.112], [0.024, 0.04, 0.03]), MISC, skin, rigid(B.head)); // nose
  for (const s of [1, -1]) add(shape(sphere, [0.1 * s, H(0.075), 0], [0.018, 0.032, 0.024]), MISC, skin, rigid(B.head)); // ears
  if (o.head === 'cap') {
    add(shape(dome, [0, H(0.09), 0], [0.114, 0.125, 0.12]), MISC, hat, rigid(B.head));
    add(shape(disc, [0, H(0.1), 0.1], [0.1, 0.012, 0.09]), MISC, hat, rigid(B.head));
  } else if (o.head === 'helmet') {
    add(shape(dome, [0, H(0.085), -0.005], [0.13, 0.155, 0.138]), MISC, hat, rigid(B.head));
    add(shape(disc, [0, H(0.095), 0.1], [0.11, 0.012, 0.08]), MISC, hat, rigid(B.head));
    add(shape(box, [0, H(0.065), -0.1], [0.17, 0.05, 0.05]), MISC, hat, rigid(B.head)); // neck guard
    const metal = c(0x8c9196);
    for (const y of [0.0, 0.025, 0.05]) add(shape(box, [0, H(y), 0.135], [0.19, 0.008, 0.008]), MISC, metal, rigid(B.head));
    for (const x of [-0.035, 0.035]) add(shape(box, [x, H(0.025), 0.137], [0.008, 0.07, 0.008]), MISC, metal, rigid(B.head));
  } else if (o.head === 'umpire') {
    add(shape(disc, [0, H(0.12), 0], [0.2, 0.012, 0.2]), MISC, hat, rigid(B.head));
    add(shape(disc, [0, H(0.17), 0], [0.112, 0.09, 0.115]), MISC, hat, rigid(B.head));
  } else {
    // Tilted back: the hairline sits up on the forehead and the hair comes down over the back of the head.
    add(shape(dome, [0, H(0.08), -0.004], [0.112, 0.132, 0.13], -0.22), MISC, hat, rigid(B.head));
  }

  // ---- arms: short sleeve on the upper arm, then a tapered arm bending at the elbow ----
  for (const [s, sh, el, hand] of [[1, B.shL, B.elL, B.handL], [-1, B.shR, B.elR, B.handR]] as const) {
    const x = shoulderX() * s;
    add(tube([[SH_Y + 0.045, 0.01], [SH_Y + 0.035, 0.05], [SH_Y + 0.0, 0.07], [SH_Y - 0.06, 0.068], [SH_Y - 0.14, 0.063], [SH_Y - 0.19, 0.061]], x - 0.012 * x / Math.abs(x), 0),
      SHIRT, white, rigid(sh));
    add(tube([[SH_Y - 0.17, 0.054], [EL_Y + 0.06, 0.051], [EL_Y, 0.047], [EL_Y - 0.07, 0.05], [EL_Y - 0.18, 0.042], [HAND_Y + 0.02, 0.034], [HAND_Y, 0.01]], x, 0),
      MISC, skin, across(sh, el, EL_Y, 0.04));
    const g: [number, number, number] = o.gloves === 'keeper' ? [0.075, 0.068, 0.09] : o.gloves ? [0.055, 0.062, 0.06] : [0.042, 0.055, 0.048];
    add(shape(sphere, [x, HAND_Y - 0.025, 0.008], g), MISC, glove, rigid(hand));
  }

  // ---- legs: one tapered trouser leg bending at the knee, a shoe, and batting pads ----
  for (const [s, hp, kn, ft] of [[1, B.hpL, B.knL, B.ftL], [-1, B.hpR, B.knR, B.ftR]] as const) {
    const x = HP_X * s;
    const leg = slim ? LEG_SLIM : LEG;
    add(tube(leg, x, 0, 1, LEG_Z), PANTS, white, across(hp, kn, KN_Y, 0.045));
    // Shoe: narrower and lower at the toe.
    const sg = new THREE.BoxGeometry(1, 1, 1, 1, 1, 3);
    sg.deleteAttribute('uv');
    const p = sg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const front = p.getZ(i) + 0.5; // 0 heel .. 1 toe
      p.setX(i, p.getX(i) * (1 - 0.25 * front * front));
      if (p.getY(i) > 0) p.setY(i, p.getY(i) - 0.35 * front * front);
    }
    sg.computeVertexNormals();
    sg.scale(0.1, 0.08, 0.27);
    sg.translate(x, FT_Y + 0.005, 0.055);
    add(sg, MISC, shoe, rigid(ft));
    if (o.pads) {
      const pad = c(0xf4f4f0);
      add(padShell(x, leg), MISC, pad, across(hp, kn, KN_Y, 0.045));
      add(shape(sphere, [x, KN_Y + 0.02, 0.075], [0.07, 0.055, 0.04]), MISC, pad, across(hp, kn, KN_Y, 0.045)); // knee roll
    }
  }

  // Colours and skin weights into the vertices, then one merged geometry with a group per material.
  const v = new THREE.Vector3();
  const byMat: THREE.BufferGeometry[][] = [[], [], []];
  for (const part of parts) {
    const g = part.geo;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(g.attributes.position, i);
      const [a, b, t] = part.weigh(v);
      col.set([part.color.r, part.color.g, part.color.b], i * 3);
      si.set([a, b, 0, 0], i * 4);
      sw.set([1 - t, t, 0, 0], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    byMat[part.mat].push(g);
  }
  const perMat = byMat.map((gs) => {
    const m = mergeGeometries(gs, false)!;
    gs.forEach((g) => g.dispose());
    return m;
  });
  const merged = mergeGeometries(perMat, true)!;
  perMat.forEach((g) => g.dispose());
  return merged;
}

/** A rigged player with the same joints (and Player shape) as makePlayer, for poses and clips to drive. */
export function makeRiggedPlayer(kit: Kit, parent: THREE.Object3D, o: PlayerLook): Player {
  const bone = (p: THREE.Object3D | null, x: number, y: number, z = 0) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    p?.add(b);
    return b;
  };
  // Positions are relative to the parent joint, as in makePlayer.
  const hips = bone(null, 0, HIP_Y);
  const torso = bone(hips, 0, TORSO_Y - HIP_Y);
  const neck = bone(torso, 0, NECK_Y - TORSO_Y);
  const head = bone(neck, 0, HEAD_Y - NECK_Y);
  head.rotation.order = 'YXZ';
  const arm = (s: number) => {
    const sh = bone(torso, shoulderX() * s, SH_Y - TORSO_Y);
    const el = bone(sh, 0, EL_Y - SH_Y);
    const hand = bone(el, 0, HAND_Y - EL_Y);
    return { sh, el, hand };
  };
  const leg = (s: number) => {
    const hp = bone(hips, HP_X * s, HP_Y - HIP_Y);
    const kn = bone(hp, 0, KN_Y - HP_Y);
    const ft = bone(kn, 0, FT_Y - KN_Y);
    return { hp, kn, ft };
  };
  const armL = arm(1);
  const armR = arm(-1);
  const legL = leg(1);
  const legR = leg(-1);
  // Same order as the B enum.
  const bones = [hips, torso, neck, head, armL.sh, armL.el, armL.hand, armR.sh, armR.el, armR.hand, legL.hp, legL.kn, legL.ft, legR.hp, legR.kn, legR.ft];

  const root = new THREE.Group();
  root.add(hips);
  const misc = kit.memo('body:misc', () => kit.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
  const mesh = new THREE.SkinnedMesh(kit.own(build(kit, o)), [o.shirt, o.pants, misc]);
  mesh.castShadow = true;
  // Poses reach well beyond the bind pose, so cull against a sphere that holds any of them.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));

  let numberPlate: THREE.Mesh | undefined;
  if (o.number) {
    numberPlate = new THREE.Mesh(
      kit.memo('plate', () => kit.own(new THREE.PlaneGeometry(0.22, 0.22))),
      kit.own(new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.8 })),
    );
    numberPlate.position.set(0, 0.33, -0.137);
    numberPlate.rotation.y = Math.PI;
    numberPlate.visible = false;
    torso.add(numberPlate);
  }

  if (o.badge) {
    // Die and team crest on the chest; they ride on the torso like the number on the back.
    const badges = new THREE.Mesh(badgeGeometry(kit), o.badge);
    badges.name = 'badges';
    torso.add(badges);
  }

  parent.add(root);
  return { root, hips, torso, head, armL, armR, legL, legR, numberPlate };
}

/**
 * Freeze a posed rigged player into plain meshes for the static fielders: the side's clothes (in the shirt
 * material, as the capsule fielders are) and everything else. Two draw calls, no skinning cost.
 */
export function bakeRigged(kit: Kit, P: Player, sideMat: THREE.Material): THREE.Group {
  const mesh = P.root.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
  P.root.updateMatrixWorld(true);
  const sk = mesh.skeleton;
  const toLocal = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const mats = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(toLocal, b.matrixWorld).multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix));
  const src = mesh.geometry;
  const n = src.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const m = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (let i = 0; i < n; i++) {
    m.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = src.attributes.skinWeight.getComponent(i, k);
      if (!w) continue;
      tmp.copy(mats[src.attributes.skinIndex.getComponent(i, k)]);
      for (let e = 0; e < 16; e++) m.elements[e] += tmp.elements[e] * w;
    }
    p.fromBufferAttribute(src.attributes.position, i).applyMatrix4(m);
    q.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm.setFromMatrix4(m)).normalize();
    pos.set([p.x, p.y, p.z], i * 3);
    nor.set([q.x, q.y, q.z], i * 3);
  }
  const position = new THREE.BufferAttribute(pos, 3);
  const normal = new THREE.BufferAttribute(nor, 3);
  const index = src.index!.array;
  const out = new THREE.Group();
  const piece = (groups: number[], mat: THREE.Material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', position);
    g.setAttribute('normal', normal);
    g.setAttribute('color', src.attributes.color);
    const ids: number[] = [];
    for (const gi of groups) {
      const { start, count } = src.groups[gi];
      for (let i = start; i < start + count; i++) ids.push(index[i]);
    }
    g.setIndex(ids);
    g.computeBoundingSphere();
    const mesh2 = new THREE.Mesh(kit.own(g), mat);
    mesh2.castShadow = false;
    out.add(mesh2);
  };
  piece([SHIRT, PANTS], sideMat);
  piece([MISC], kit.memo('body:misc', () => kit.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))));
  // The chest badges, frozen where the pose put them.
  const badges = P.root.getObjectByName('badges') as THREE.Mesh | undefined;
  if (badges) {
    const g = badges.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, badges.matrixWorld));
    out.add(new THREE.Mesh(kit.own(g), badges.material));
  }
  P.root.removeFromParent();
  return out;
}
