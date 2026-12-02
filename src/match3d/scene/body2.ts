import * as THREE from 'three';
import type { PlayerLook } from './rig';

/**
 * The new player model (playerModel.v2, lab only for now): the body, kit and gear worked out in the player-look
 * prototypes, built in the same bind pose and on the same joints as body.ts, so every pose and clip drives it
 * unchanged. It returns parts in body.ts's form (geometry, material slot, colour, skin weights); body.ts colours,
 * weights and merges them into the same three materials, so it adds no draw calls.
 *
 * - Trousers: one piece from the waist to the crotch (an oval easing into two touching circles), then loose straight
 *   legs from those circles, an elastic waistband, a stripe down each outer seam, and soft folds on the shoe.
 * - Shirt: a flatter chest, the top sloping from a thicker neck to the shoulders, sleeves that roll over the
 *   shoulder from the chest (no ball joint), tucked in at the waistband, a ribbed neckline and hemmed sleeves.
 * - Head: a skull narrowing to the jaw, eyes set in sockets with lids, thin brows, a nose with a bridge, two lips;
 *   close-cropped hair; a cricket cap with a real peak; a glossy helmet with a peak, ear guards and a steel grille.
 * - Pads: thigh bolsters, three knee rolls, six shin bolsters, side wings, an instep flap and straps.
 * - Gloves: a padded mitt with a coloured back and a gauntlet round the wrist.
 */

export type Weigh = (p: THREE.Vector3) => [a: number, b: number, t: number];
export interface V2Part {
  geo: THREE.BufferGeometry;
  /** 0 shirt, 1 trousers, 2 everything else (colours in the vertices). */
  mat: number;
  color: THREE.Color;
  weigh: Weigh;
  /** Kit trim: 1 takes the side's accent colour. */
  accent?: number;
  /** Darkens a vertex (1 leaves it): the waistband's shade, creases. Always applied. */
  tint?: (p: THREE.Vector3) => number;
}
/** Joint heights and bone indices from body.ts (passed in, so the two stay the same). */
export interface V2Joints {
  HIP_Y: number; TORSO_Y: number; HEAD_Y: number; SH_X: number; SH_Y: number; EL_Y: number; HAND_Y: number;
  HP_X: number; HP_Y: number; KN_Y: number; FT_Y: number;
  B: { hips: number; torso: number; head: number; shL: number; elL: number; handL: number; shR: number; elR: number; handR: number;
    hpL: number; knL: number; ftL: number; hpR: number; knR: number; ftR: number };
}

const SHIRT = 0;
const PANTS = 1;
const MISC = 2;
const TAU = Math.PI * 2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const gauss = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
const smooth = (a: number) => a * a * (3 - 2 * a);
const clamp01 = (a: number) => Math.max(0, Math.min(1, a));
const ramp = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
type Keys = [number, number][];
/** A radius from [u, r] keys, eased between them so there are no kinks. */
const keyed = (keys: Keys) => (u: number) => {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, r0] = keys[i];
    const [u1, r1] = keys[i + 1];
    if (u <= u1) return r0 + (r1 - r0) * smooth((u - u0) / (u1 - u0));
  }
  return keys[keys.length - 1][1];
};
const K = (r: number) => () => r;

/** Ready to merge with body.ts's parts: no uvs, indexed, with normals. */
function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.uv1) g.deleteAttribute('uv1');
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/** The normals either side of a tube's seam averaged, so no line shows down it. */
function weldSeam(g: THREE.BufferGeometry, rings: number, segs: number) {
  const n = g.attributes.normal;
  const cols = segs + 1;
  for (let j = 0; j < rings; j++) {
    const i0 = j * cols;
    const i1 = j * cols + segs;
    const v = V(n.getX(i0) + n.getX(i1), n.getY(i0) + n.getY(i1), n.getZ(i0) + n.getZ(i1)).normalize();
    n.setXYZ(i0, v.x, v.y, v.z);
    n.setXYZ(i1, v.x, v.y, v.z);
  }
}

/** A straight tube from a to b: rings at [t, radius], optionally bumped by angle (0 the front) and squashed. */
function limb(a: THREE.Vector3, b: THREE.Vector3, prof: Keys, segs: number, o: { sx?: number; sz?: number; bump?: (t: number, th: number) => number } = {}) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const pos: number[] = [];
  const idx: number[] = [];
  const cols = segs + 1;
  for (const [t, r] of prof)
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * TAU;
      const k = o.bump ? o.bump(t, th) : 1;
      const p = V(Math.sin(th) * r * k * (o.sx ?? 1), t * len, Math.cos(th) * r * k * (o.sz ?? 1)).applyQuaternion(q).add(a);
      pos.push(p.x, p.y, p.z);
    }
  for (let j = 0; j < prof.length - 1; j++)
    for (let i = 0; i < segs; i++) {
      const a0 = j * cols + i;
      idx.push(a0, a0 + 1, a0 + cols, a0 + 1, a0 + cols + 1, a0 + cols);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  weldSeam(g, prof.length, segs);
  return g;
}

/**
 * One smooth tube along a curve through the given points, radius(u) along its length (u 0..1), optionally bumped
 * by which way the surface faces. Each end is rounded shut unless it's an open hem.
 */
function chain(points: THREE.Vector3[], radius: (u: number) => number, radial: number, tubular: number,
  bump?: ((u: number, d: THREE.Vector3) => number) | null, opt: { capStart?: boolean; capEnd?: boolean } = {}) {
  const capStart = opt.capStart !== false;
  const capEnd = opt.capEnd !== false;
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const p = g.attributes.position;
  const d = V(0, 0, 0);
  const f = (x: number) => Math.min(1, Math.sqrt(Math.max(0, x) / 0.035));
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    const c = curve.getPointAt(u);
    const cap = (capStart ? f(u) : 1) * (capEnd ? f(1 - u) : 1);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      d.set(p.getX(k) - c.x, p.getY(k) - c.y, p.getZ(k) - c.z).normalize();
      const r = radius(u) * Math.min(1, cap) * (bump ? bump(u, d) : 1);
      p.setXYZ(k, c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
    }
  }
  g.computeVertexNormals();
  weldSeam(g, tubular + 1, radial);
  return clean(g);
}

/** A unit sphere scaled, turned and moved into place. */
function ball(w: number, h: number, pos: THREE.Vector3, scale: [number, number, number], rot?: [number, number, number]) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(...scale);
  if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  g.translate(pos.x, pos.y, pos.z);
  return clean(g);
}

// ---------------- trousers ----------------
const BAND = 0.05;
const LOBE = 0.092;
function trousers(J: V2Joints) {
  const WAIST_Y = J.TORSO_Y + 0.03;
  const CROTCH_Y = J.HP_Y - 0.15;
  /** Each slice: one oval (fuller over the hips and seat) easing into two touching circles at the crotch. */
  const point = (th: number, s: number, out = 0) => {
    const y = WAIST_Y + (CROTCH_Y - WAIST_Y) * s;
    const R = 0.168 + 0.014 * smooth(clamp01(s / 0.7));
    const D = 0.108 * (Math.cos(th) < 0 ? 1 + 0.12 * gauss(s, 0.55, 0.3) : 1);
    const ex = R * Math.sin(th);
    const ez = D * Math.cos(th);
    const right = Math.sin(th) >= 0 ? 1 : -1;
    const fx = right * (LOBE - LOBE * Math.cos(2 * th));
    const fz = right * LOBE * Math.sin(2 * th);
    const w = smooth(clamp01((s - 0.35) / 0.65)) ** 1.7;
    let x = ex + (fx - ex) * w;
    let z = ez + (fz - ez) * w;
    if (y > WAIST_Y - BAND) {
      const k = 1 + 0.005 * Math.sin(th * 64); // the elastic's gathers
      x *= k;
      z *= k;
    }
    if (out) {
      const len = Math.hypot(x, z) || 1;
      x += (x / len) * out;
      z += (z / len) * out;
    }
    return V(x, y, z);
  };
  return { WAIST_Y, CROTCH_Y, point };
}
function trousersTop(T: ReturnType<typeof trousers>, segs: number, rings: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const cols = segs + 1;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= segs; i++) pos.push(...T.point((i / segs) * TAU, j / rings).toArray());
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < segs; i++) {
      const a = j * cols + i;
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  weldSeam(g, rings + 1, segs);
  // Near the crotch the normals face straight out from each leg's centre, as the legs' do, so no line shows.
  const n = g.attributes.normal;
  for (let j = 0; j <= rings; j++) {
    const k = smooth(ramp(j / rings, 0.75, 1));
    if (!k) continue;
    for (let i = 0; i <= segs; i++) {
      const v = j * cols + i;
      const x = pos[v * 3];
      const r = V(x - Math.sign(x || 1) * LOBE, 0, pos[v * 3 + 2]).normalize();
      const a = V(n.getX(v), n.getY(v), n.getZ(v)).lerp(r, k).normalize();
      n.setXYZ(v, a.x, a.y, a.z);
    }
  }
  return g;
}
/** The side stripe on the trousers' top piece, down the outer seam from under the waistband to the crotch. */
function trousersStripe(T: ReturnType<typeof trousers>, side: number, half: number, n: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const c0 = side > 0 ? Math.PI / 2 : (3 * Math.PI) / 2;
  const cols = 5;
  for (let i = 0; i <= n; i++) {
    const s = 0.2 + (0.8 * i) / n;
    for (let j = 0; j < cols; j++) pos.push(...T.point(c0 - half + (2 * half * j) / (cols - 1), s, 0.0016).toArray());
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** A stripe down a leg tube's outer side (same curve and radius), from u0 to u1. */
function legStripe(points: THREE.Vector3[], radius: (u: number) => number, bump: (u: number, d: THREE.Vector3) => number, side: number, u0: number, u1: number, half: number, n: number) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const pos: number[] = [];
  const idx: number[] = [];
  const out = V(side, 0, 0);
  const cols = 5;
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    const c = curve.getPointAt(u);
    const T = curve.getTangentAt(u);
    const O = out.clone().sub(T.clone().multiplyScalar(out.dot(T))).normalize();
    const F = new THREE.Vector3().crossVectors(T, O).normalize();
    for (let j = 0; j < cols; j++) {
      const a = -half + (2 * half * j) / (cols - 1);
      const d = O.clone().multiplyScalar(Math.cos(a)).add(F.clone().multiplyScalar(Math.sin(a)));
      const r = radius(u) * bump(u, d) * 1.012 + 0.0008;
      pos.push(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      if (side > 0) idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      else idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------- head ----------------
/** The skull: narrowing to the jaw, chin forward, brow, cheekbones, the back of the head and eye sockets. */
function shapeHead(geo: THREE.BufferGeometry, fine: boolean) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    const y = p.getY(i);
    let z = p.getZ(i);
    if (y < 0) {
      x *= 1 - 0.28 * (-y) ** 1.4;
      z = z * (1 - 0.08 * -y) + (z > 0 ? 0.06 * -y : 0);
    }
    if (fine) {
      if (y > 0.12 && y < 0.36 && z > 0.55) z *= 1.03;
      if (Math.abs(x) > 0.45 && y > -0.25 && y < 0.1 && z > 0.3) x *= 1.03;
      if (z < -0.3 && y > -0.1 && y < 0.5) z *= 1.04;
      if (z > 0.75 && y > 0 && y < 0.25 && Math.abs(x) > 0.15 && Math.abs(x) < 0.5) z -= 0.03 * Math.sin(((Math.abs(x) - 0.15) / 0.35) * Math.PI) * Math.sin((y / 0.25) * Math.PI);
    }
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
/** A peak (cap or helmet): a D from the crown's front edge out, with thickness, arched across and angled down. */
function peakGeo(cx: number, cz: number, reach: number, halfA: number, thick: number, droop: number) {
  const sh = new THREE.Shape();
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const a = -halfA + (2 * halfA * i) / n;
    if (i === 0) sh.moveTo(Math.sin(a) * cx, Math.cos(a) * cz);
    else sh.lineTo(Math.sin(a) * cx, Math.cos(a) * cz);
  }
  for (let i = n; i >= 0; i--) {
    const a = -halfA + (2 * halfA * i) / n;
    sh.lineTo(Math.sin(a) * cx * 1.02, Math.cos(a) * (cz + reach) - (1 - Math.cos(a)) * 0.01);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 16 });
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 1.6 * p.getX(i) ** 2 - droop * Math.max(0, p.getZ(i) - cz * 0.85));
  g.computeVertexNormals();
  return g;
}

export function v2Parts(o: PlayerLook, J: V2Joints, fine: boolean, trims: boolean): V2Part[] {
  const { B } = J;
  const parts: V2Part[] = [];
  const c = (v: THREE.ColorRepresentation) => new THREE.Color(v);
  const white = c(0xffffff);
  const skin = c(o.skin);
  const hat = c(o.headColor);
  const add = (geo: THREE.BufferGeometry, mat: number, color: THREE.Color, weigh: Weigh, extra: Partial<V2Part> = {}) =>
    parts.push({ geo: clean(geo), mat, color, weigh, ...extra });
  const q = fine ? 1 : 0.35; // the static fielders far out get fewer segments
  const n = (k: number) => Math.max(5, Math.round(k * q));
  const rigid = (b: number): Weigh => () => [b, b, 0];

  // ---- weights ----
  const legAt = (p: THREE.Vector3, L: boolean): [number, number, number] => {
    const hp = L ? B.hpL : B.hpR;
    const kn = L ? B.knL : B.knR;
    const ft = L ? B.ftL : B.ftR;
    if (p.y > J.HP_Y - 0.1) return [B.hips, hp, ramp(p.y, J.HP_Y, J.HP_Y - 0.14)];
    if (p.y > J.KN_Y - 0.08) return [hp, kn, ramp(p.y, J.KN_Y + 0.07, J.KN_Y - 0.07)];
    return [kn, ft, ramp(p.y, J.FT_Y + 0.09, J.FT_Y + 0.05)];
  };
  const legSide = (s: number): Weigh => (p) => legAt(p, s > 0);
  const torsoWeigh: Weigh = (p) => [B.hips, B.torso, smooth(ramp(p.y, J.TORSO_Y - 0.02, J.TORSO_Y + 0.16))];
  const armAt = (p: THREE.Vector3, pinTorso: boolean): [number, number, number] => {
    const L = p.x >= 0;
    const sh = L ? B.shL : B.shR;
    const el = L ? B.elL : B.elR;
    const hd = L ? B.handL : B.handR;
    if (p.y > J.SH_Y - 0.08) return pinTorso ? [B.torso, sh, smooth(ramp(Math.abs(p.x), 0.115, 0.165))] : [sh, sh, 0];
    if (p.y > J.EL_Y - 0.06) return [sh, el, ramp(p.y, J.EL_Y + 0.06, J.EL_Y - 0.06)];
    return [el, hd, ramp(p.y, J.HAND_Y + 0.05, J.HAND_Y)];
  };
  /** Sleeves: tied to the chest where they leave it. */
  const sleeveWeigh: Weigh = (p) => armAt(p, true);
  /** The bare arm: on its own bones only (pinning it to the chest stretches it in big swings). */
  const skinArmWeigh: Weigh = (p) => armAt(p, false);

  // ---- trousers ----
  const T = trousers(J);
  const trouserWeigh: Weigh = (p) => {
    // Down the middle near the crotch, shared between both legs so spreading them doesn't tear the seam.
    const band = 0.03 + 0.06 * ramp(p.y, J.HP_Y - 0.03, T.CROTCH_Y);
    if (p.y < J.HP_Y - 0.03 && Math.abs(p.x) < band) return [B.hpR, B.hpL, smooth(ramp(p.x, -band, band))];
    return legAt(p, p.x >= 0);
  };
  add(trousersTop(T, n(32), n(14)), PANTS, white, trouserWeigh, { tint: (p) => (p.y > T.WAIST_Y - BAND ? 0.84 : p.y > T.WAIST_Y - BAND - 0.008 ? 0.92 : 1) });
  const legX = (y: number) => (y > J.KN_Y ? LOBE + (J.HP_X - LOBE) * ramp(y, T.CROTCH_Y, J.KN_Y) : J.HP_X);
  const legRad = keyed([[0, 0.071], [0.03, 0.07], [0.1, 0.067], [0.35, 0.068], [0.62, 0.073], [0.85, 0.084], [1, LOBE]]);
  const legR = (y: number) => legRad(clamp01((y - (J.FT_Y + 0.03)) / (T.CROTCH_Y - J.FT_Y - 0.03)));
  const legBump = (u: number, d: THREE.Vector3) => 1 + 0.024 * Math.sin((u - 0.86) * 150 + d.x * 2) * smooth(clamp01((u - 0.85) / 0.05)) * (1 - 0.5 * Math.max(0, -d.z));
  for (const s of [1, -1]) {
    const top = T.CROTCH_Y + 0.0015;
    const bot = J.FT_Y + 0.025;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 8; j++) {
      const y = top - ((top - bot) * j) / 8;
      pts.push(V(legX(y) * s, y, 0));
    }
    const rad = (u: number) => legR(top - u * (top - bot));
    add(chain(pts, rad, n(16), n(22), legBump, { capStart: false }), PANTS, white, legSide(s));
    if (trims && fine) {
      add(trousersStripe(T, s, 0.05, n(24)), PANTS, white, legSide(s), { accent: 1 });
      add(legStripe(pts, rad, legBump, s, 0, 0.96, 0.088, n(28)), PANTS, white, legSide(s), { accent: 1 });
    }
  }

  // ---- shirt: tucked in, flatter chest, sloping shoulders ----
  const torsoBump = (t: number, th: number) => {
    const f = Math.cos(th);
    const sd = Math.abs(Math.sin(th));
    let k = 1 + 0.02 * gauss(t, 0.7, 0.14) * Math.max(0, f) ** 2 + 0.03 * gauss(t, 0.76, 0.12) * Math.max(0, -f) ** 2 - 0.03 * gauss(t, 0.4, 0.14) * sd;
    k *= 1 - 0.16 * smooth(clamp01((t - 0.86) / 0.12)) * (1 - sd);
    return k * (1 + 0.012 * Math.sin(th * 9) * gauss(t, 0.06, 0.05));
  };
  const torsoTop = J.SH_Y + 0.105;
  add(limb(V(0, T.WAIST_Y - 0.02, 0), V(0, torsoTop, 0), [[0, 0.162], [0.035, 0.176], [0.08, 0.175], [0.16, 0.168], [0.3, 0.164], [0.48, 0.174], [0.64, 0.192], [0.76, 0.205], [0.84, 0.208], [0.89, 0.198], [0.93, 0.172], [0.965, 0.13], [1, 0.08]],
    n(34), { sx: 1.02 + (J.SH_X - 0.22) * 0.6, sz: 0.58, bump: torsoBump }), SHIRT, white, torsoWeigh);
  // Neck, wider where it meets the shoulders; a ribbed round neckline.
  add(limb(V(0, J.SH_Y + 0.035, -0.006), V(0, J.HEAD_Y + 0.055, 0.01), [[0, 0.08], [0.3, 0.066], [0.65, 0.056], [1, 0.052]], n(22), { sx: 1.08, sz: 0.94 }), MISC, skin,
    (p) => [B.torso, B.head, ramp(p.y, J.HEAD_Y - 0.045, J.HEAD_Y + 0.035)]);
  add(limb(V(0, J.SH_Y + 0.083, -0.005), V(0, J.SH_Y + 0.101, -0.003), [[0, 0.079], [0.5, 0.077], [1, 0.073]], n(40), { sx: 1.08, sz: 0.93, bump: (_t, th) => 1 + 0.01 * Math.sin(th * 56) }),
    SHIRT, white, torsoWeigh, { accent: trims ? 1 : 0 });

  // ---- arms ----
  for (const s of [1, -1]) {
    const S1 = V(J.SH_X * s, J.SH_Y, 0);
    const E1 = V(J.SH_X * s, J.EL_Y, 0);
    const W1 = V(J.SH_X * s, J.HAND_Y - 0.02, 0);
    const root = V(0.11 * s, J.SH_Y - 0.005, -0.005);
    const over = V((J.SH_X - 0.055) * s, J.SH_Y - 0.018, 0);
    add(chain([V((J.SH_X - 0.03) * s, J.SH_Y, 0), S1.clone().add(V(0.004 * s, -0.05, 0)), E1, W1],
      keyed([[0, 0.058], [0.2, 0.064], [0.4, 0.056], [0.52, 0.047], [0.58, 0.045], [0.66, 0.049], [0.87, 0.037], [1, 0.034]]), n(14), n(20)), MISC, skin, skinArmWeigh);
    const sEnd = S1.clone().lerp(E1, 0.5);
    add(chain([root.clone().add(V(0, 0.006, 0)), over.clone().add(V(0.004 * s, 0.004, 0)), S1.clone().add(V(0.006 * s, -0.05, 0)), sEnd],
      keyed([[0, 0.058], [0.2, 0.068], [0.45, 0.074], [0.75, 0.072], [1, 0.069]]), n(14), n(14), null, { capEnd: false }), SHIRT, white, sleeveWeigh);
    // A clean hem round the end of the sleeve, in the trim colour.
    add(limb(sEnd.clone().lerp(S1, 0.07), sEnd, [[0, 0.0705], [0.5, 0.0712], [1, 0.0705]], n(22)), SHIRT, white, sleeveWeigh, { accent: trims ? 1 : 0 });
    // Hands. (Arms hang in the bind pose: the hand points down, the palm faces the body.)
    const hand = s > 0 ? B.handL : B.handR;
    const hx = J.SH_X * s;
    if (o.gloves === 'bat' || o.gloves === 'keeper') {
      const keeper = o.gloves === 'keeper';
      const gl = c(0xf3f1ea);
      // The mitt (round the bat's handle once the hands are on it), the padded back of the hand in the helmet
      // colour, and the gauntlet round the wrist, part of the forearm so it moves with it.
      add(ball(n(14), n(10), V(hx, J.HAND_Y - 0.045, 0.008), keeper ? [0.058, 0.08, 0.08] : [0.04, 0.052, 0.042]), MISC, gl, rigid(hand));
      add(ball(n(12), n(8), V(hx + 0.024 * s, J.HAND_Y - 0.045, 0.008), keeper ? [0.03, 0.065, 0.06] : [0.022, 0.04, 0.032]), MISC, hat, rigid(hand));
      add(limb(V(hx, J.HAND_Y + 0.09, 0), V(hx, J.HAND_Y - 0.02, 0), [[0, 0.036], [0.25, 0.041], [1, keeper ? 0.05 : 0.043]], n(20)), MISC, gl, skinArmWeigh);
      add(limb(V(hx, J.HAND_Y + 0.05, 0), V(hx, J.HAND_Y + 0.066, 0), [[0, 0.0425], [1, 0.0415]], n(20)), MISC, hat, skinArmWeigh);
    } else {
      // Bare hand: a flat palm and a thumb, the fingers together.
      add(ball(n(14), n(10), V(hx, J.HAND_Y - 0.045, 0.004), [0.022, 0.058, 0.042]), MISC, skin, rigid(hand));
      add(ball(n(10), n(8), V(hx - 0.008 * s, J.HAND_Y - 0.03, 0.038), [0.013, 0.03, 0.013], [-0.5, 0, 0]), MISC, skin, rigid(hand));
    }
  }

  // ---- shoes ----
  const shoe = c(o.shoe ?? 0xf3f3ef);
  const sole = c(0x2a2d30);
  for (const s of [1, -1]) {
    const ft = s > 0 ? B.ftL : B.ftR;
    const at = (x: number, y: number, z: number) => V(J.HP_X * s + x, J.FT_Y + 0.045 + y, z);
    add(ball(n(12), n(8), at(0, -0.045, 0.06), [0.046, 0.038, 0.11]), MISC, shoe, rigid(ft));
    add(ball(n(12), n(8), at(0, -0.035, -0.035), [0.045, 0.052, 0.055]), MISC, shoe, rigid(ft));
    add(ball(n(12), n(8), at(0, -0.02, 0), [0.05, 0.05, 0.06]), MISC, shoe, rigid(ft));
    add(ball(n(12), n(6), at(0, -0.075, 0.03), [0.05, 0.012, 0.142]), MISC, sole, rigid(ft));
  }

  // ---- pads ----
  if (o.pads) for (const s of [1, -1]) padParts(s, J, legX, legR, fine, legSide(s), add, c);

  // ---- head ----
  headParts(o, J, fine, add, c, skin, hat, rigid(B.head));
  return parts;
}

type Add = (geo: THREE.BufferGeometry, mat: number, color: THREE.Color, weigh: Weigh, extra?: Partial<V2Part>) => number;

function headParts(o: PlayerLook, J: V2Joints, fine: boolean, add: Add, c: (v: THREE.ColorRepresentation) => THREE.Color, skin: THREE.Color, hat: THREE.Color, w: Weigh) {
  const HC = V(0, J.HEAD_Y + 0.08, 0.005); // the head's centre
  const at = (x: number, y: number, z: number) => HC.clone().add(V(x, y, z));
  const q = fine ? 1 : 0.5;
  const n = (k: number) => Math.max(6, Math.round(k * q));
  const HS: [number, number, number] = [0.098, 0.122, 0.11];
  const head = shapeHead(new THREE.SphereGeometry(1, n(22), n(16)), fine);
  head.scale(...HS).translate(HC.x, HC.y, HC.z);
  add(head, MISC, skin, w);
  // Ears.
  for (const s of [1, -1]) add(ball(n(10), n(8), at(0.097 * s, -0.004, -0.006), [0.012, 0.028, 0.02]), MISC, skin, w);
  if (fine) {
    const brow = c(0x2b1f17);
    for (const s of [1, -1]) {
      add(ball(10, 8, at(0.034 * s, 0.016, 0.088), [0.013, 0.0075, 0.008]), MISC, c(0xf1ebe3), w); // eye white
      add(ball(8, 6, at(0.034 * s, 0.016, 0.0945), [0.0058, 0.0058, 0.003]), MISC, c(0x2a1a10), w); // iris
      add(ball(10, 6, at(0.034 * s, 0.022, 0.09), [0.0145, 0.0055, 0.0095]), MISC, skin, w); // upper lid
      add(chain([at(0.018 * s, 0.031, 0.1), at(0.035 * s, 0.035, 0.099), at(0.05 * s, 0.031, 0.092)], keyed([[0, 0.0032], [0.4, 0.003], [1, 0.0018]]), 5, 8), MISC, brow, w);
    }
    add(chain([at(0, 0.024, 0.098), at(0, 0, 0.11), at(0, -0.018, 0.118)], keyed([[0, 0.007], [0.6, 0.009], [1, 0.011]]), 8, 8), MISC, skin, w); // nose
    for (const s of [1, -1]) add(ball(8, 6, at(0.0105 * s, -0.022, 0.108), [0.0075, 0.0065, 0.0075]), MISC, skin, w);
    const lip = skin.clone().multiplyScalar(0.78);
    add(ball(10, 6, at(0, -0.045, 0.1), [0.019, 0.0048, 0.0075]), MISC, lip, w);
    add(ball(10, 6, at(0, -0.0525, 0.098), [0.016, 0.0055, 0.0075]), MISC, lip, w);
  }

  if (o.head === 'helmet') {
    const SX = 0.126, SY = 0.132, SZ = 0.146, SB = 0.03;
    const shell = new THREE.SphereGeometry(1, n(24), n(12), 0, TAU, 0, Math.PI / 2 + 0.55);
    const sp = shell.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const y = sp.getY(i);
      if (y < 0) sp.setY(i, y * smooth(clamp01((-sp.getZ(i) + 0.3) / 0.9)));
    }
    shell.scale(SX, SY, SZ).translate(HC.x, HC.y + SB, HC.z - 0.012);
    shell.computeVertexNormals();
    add(shell, MISC, hat, w);
    add(peakGeo(SX * 0.98, SZ * 0.98, 0.05, 1.05, 0.007, 0.32).translate(HC.x, HC.y + SB + 0.003, HC.z - 0.012), MISC, hat, w);
    for (const s of [1, -1]) add(ball(n(12), n(8), at(0.12 * s, -0.035, 0), [0.028, 0.062, 0.064]), MISC, hat, w); // ear guards
    if (fine) {
      const steel = c(0xb9bec6);
      const bar = (y: number, rx: number, rz: number, a0: number) => {
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= 12; j++) {
          const a = -a0 + (2 * a0 * j) / 12;
          pts.push(at(Math.sin(a) * rx, y - 0.012 * Math.abs(Math.sin(a)), -0.004 + Math.cos(a) * rz));
        }
        return pts;
      };
      for (const [y, rx, rz] of [[-0.008, 0.124, 0.152], [-0.048, 0.118, 0.15], [-0.09, 0.1, 0.136]]) add(chain(bar(y, rx, rz, 1.22), K(0.0036), 5, 24), MISC, steel, w);
      for (const x of [-0.034, 0, 0.034]) {
        const zT = -0.004 + Math.sqrt(1 - (x / 0.124) ** 2) * 0.152;
        const zB = -0.004 + Math.sqrt(1 - (x / 0.1) ** 2) * 0.136;
        add(chain([at(x, -0.008, zT + 0.002), at(x, -0.05, (zT + zB) / 2 + 0.006), at(x, -0.092, zB + 0.002)], K(0.0034), 6, 10), MISC, steel, w);
      }
      add(chain([at(0.104, -0.075, 0.01), at(0.06, -0.112, 0.05), at(0, -0.122, 0.07), at(-0.06, -0.112, 0.05), at(-0.104, -0.075, 0.01)], K(0.0042), 5, 16), MISC, c(0x22252a), w);
    } else {
      add(ball(8, 6, at(0, -0.045, 0.14), [0.1, 0.045, 0.012]), MISC, c(0x9aa0a8), w); // the grille, as one plate far out
    }
    return;
  }
  if (o.head === 'cap') {
    // Crown from just above the brows, lower at the back over the hair; six panel seams; a real peak.
    const CX = 0.109, CY = 0.104, CZ = 0.119, CB = 0.046;
    const crown = new THREE.SphereGeometry(1, n(24), n(12), 0, TAU, 0, Math.PI / 2 + 0.42);
    const cp = crown.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const y = cp.getY(i);
      if (y < 0) cp.setY(i, y * smooth(clamp01((-cp.getZ(i) + 0.1) / 0.8)));
    }
    crown.scale(CX, CY, CZ).translate(HC.x, HC.y + CB, HC.z - 0.006);
    crown.computeVertexNormals();
    add(crown, MISC, hat, w);
    add(peakGeo(CX * 0.98, CZ * 0.98, 0.075, 1.15, 0.005, 0.22).translate(HC.x, HC.y + CB + 0.004, HC.z - 0.006), MISC, hat, w);
    if (fine) {
      const seam = hat.clone().multiplyScalar(0.6);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + Math.PI / 6;
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= 6; j++) {
          const t = (j / 6) * (Math.PI / 2 - 0.04);
          pts.push(at(Math.sin(t) * Math.sin(a) * CX * 1.006, CB + Math.cos(t) * CY * 1.006, -0.006 + Math.sin(t) * Math.cos(a) * CZ * 1.006));
        }
        add(chain(pts, K(0.0014), 4, 12), MISC, seam, w);
      }
      add(ball(8, 6, at(0, CB + CY + 0.002, -0.006), [0.011, 0.006, 0.011]), MISC, hat, w);
    }
    return;
  }
  if (o.head === 'umpire') {
    // A wide-brimmed hat.
    add(limb(at(0, 0.035, 0), at(0, 0.043, 0), [[0, 0.2], [1, 0.19]], n(24)), MISC, hat, w);
    add(limb(at(0, 0.04, -0.002), at(0, 0.14, -0.002), [[0, 0.118], [0.7, 0.112], [0.9, 0.1], [1, 0.02]], n(24)), MISC, hat, w);
    return;
  }
  // Close-cropped hair on the crown, back and sides above the ears.
  const hair = shapeHead(new THREE.SphereGeometry(1, n(26), n(12), Math.PI / 2 + 1.05, TAU - 2.1, 0.2, 1.25), fine);
  hair.scale(HS[0] * 1.045, HS[1] * 1.03, HS[2] * 1.045).translate(HC.x, HC.y + 0.004, HC.z - 0.004);
  add(hair, MISC, hat, w);
}

/**
 * A batting pad on one leg (s 1 left, -1 right), built along the straight bind-pose leg: thigh bolsters, three knee
 * rolls, six shin bolsters, side wings, an instep flap, a rolled edge and three straps round the back.
 */
function padParts(s: number, J: V2Joints, legX: (y: number) => number, legR: (y: number) => number, fine: boolean, weigh: Weigh, add: Add, c: (v: THREE.ColorRepresentation) => THREE.Color) {
  const TOP = J.KN_Y + 0.25;
  const BOT = J.FT_Y + 0.1;
  const KT = J.KN_Y + 0.09;
  const KB = J.KN_Y - 0.035;
  const half = (y: number) => 0.094 * (y > KT ? 0.9 : 1);
  const knee = (y: number) => 0.015 * smooth(ramp(y, KB - 0.01, KB + 0.02)) * smooth(ramp(y, KT + 0.01, KT - 0.02));
  const crease = (y: number) => -0.007 * (gauss(y, KT, 0.007) + gauss(y, KB, 0.007));
  const flapK = (y: number) => smooth(ramp(y, BOT + 0.07, BOT));
  const at = (t: number, y: number, out = 0) => {
    const cx = legX(y) * s;
    const base = legR(y) + 0.014;
    const W = half(y) * (1 - 0.18 * flapK(y));
    const FRONT = 0.72;
    let x: number;
    let z: number;
    if (Math.abs(t) <= FRONT) {
      x = (t / FRONT) * W;
      let bolster: number;
      if (y < KT && y > KB) {
        const v = ((y - KB) / (KT - KB)) * 3;
        bolster = 0.012 * Math.sqrt(Math.max(0, Math.sin(Math.PI * (v - Math.floor(v)))));
      } else {
        const N = y < KB ? 6 : 5;
        const u = ((x + W) / (2 * W)) * N;
        const f = u - Math.floor(u);
        const toKnee = y < KB ? KB - y : y - KT;
        const end = Math.sqrt(smooth(clamp01(toKnee / 0.022)));
        bolster = 0.0105 * Math.sqrt(Math.max(0, Math.sin(Math.PI * f) - (1 - end) * 0.9));
      }
      z = base + bolster + knee(y) + crease(y) - 1.2 * x * x + out;
    } else {
      const k = (Math.abs(t) - FRONT) / (1 - FRONT);
      const a = k * Math.PI * 0.5;
      x = Math.sign(t) * (W + 0.022 * Math.sin(a) + out * Math.sin(a));
      z = base + knee(y) * (1 - k) - 1.2 * W * W - 0.078 * (1 - Math.cos(a)) + out * Math.cos(a);
    }
    const fl = flapK(y) * Math.max(0, 1 - Math.abs(t) / 0.8);
    z += 0.035 * fl;
    return V(cx + x * s, y - 0.016 * fl, z);
  };
  // Rows: a few over the thigh and shin bolsters (they run straight down), packed round the knee's three rolls and
  // the ends of the bolsters there, and the flap.
  const ys: number[] = [];
  const span = (y0: number, y1: number, k: number) => { for (let i = 0; i < k; i++) ys.push(y0 + ((y1 - y0) * i) / k); };
  if (fine) {
    span(TOP, KT + 0.03, 5);
    span(KT + 0.03, KB - 0.03, 22);
    span(KB - 0.03, BOT + 0.08, 7);
    span(BOT + 0.08, BOT, 5);
  } else span(TOP, BOT, 10);
  ys.push(BOT);
  const rows = ys.length - 1;
  const cols = fine ? 28 : 10;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const y of ys) for (let i = 0; i <= cols; i++) pos.push(...at(-1 + (2 * i) / cols, y).toArray());
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  const outer = new THREE.BufferGeometry();
  outer.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  outer.setIndex(idx);
  outer.computeVertexNormals();
  // The inside: the pad is a shell, and from behind it would otherwise look hollow. Its own copy of the vertices,
  // a couple of millimetres in and facing inwards (sharing them would cancel the normals and speckle the lighting).
  const nOut = outer.attributes.normal;
  const nv = pos.length / 3;
  const pos2 = pos.slice();
  const nor2: number[] = [];
  for (let i = 0; i < nv; i++) {
    const nx = nOut.getX(i), ny = nOut.getY(i), nz = nOut.getZ(i);
    pos2[i * 3] -= nx * 0.002;
    pos2[i * 3 + 1] -= ny * 0.002;
    pos2[i * 3 + 2] -= nz * 0.002;
    nor2.push(-nx, -ny, -nz);
  }
  const idx2: number[] = [];
  for (let i = 0; i < idx.length; i += 3) idx2.push(idx[i] + nv, idx[i + 2] + nv, idx[i + 1] + nv);
  const front = new THREE.BufferGeometry();
  front.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...pos2], 3));
  front.setAttribute('normal', new THREE.Float32BufferAttribute([...(nOut.array as Float32Array), ...nor2], 3));
  front.setIndex([...idx, ...idx2]);
  const pad = c(0xf4f3ee);
  add(front, MISC, pad, weigh);
  if (!fine) return;
  const edge = (fn: (v: number) => THREE.Vector3, k: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= k; i++) pts.push(fn(i / k));
    return pts;
  };
  const rim = c(0xe6e4dc);
  for (const t of [-1, 1]) add(chain(edge((v) => at(t, TOP + (BOT - TOP) * v, 0.002), 24), K(0.0055), 5, 30), MISC, rim, weigh);
  add(chain(edge((v) => at(-1 + 2 * v, TOP, 0.002), 24), K(0.0065), 5, 24), MISC, rim, weigh);
  add(chain(edge((v) => at(-1 + 2 * v, BOT, 0.002), 24), K(0.006), 5, 24), MISC, rim, weigh);
  const strap = c(0x22263a);
  for (const y of [KT + 0.13, KB - 0.1, J.FT_Y + 0.16]) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) pts.push(at(0.86 + (0.14 * k) / 6, y, 0.004));
    const cx = legX(y) * s;
    const r = legR(y) + 0.008;
    for (let k = 1; k <= 11; k++) {
      const a = Math.PI * (0.62 + (0.76 * k) / 12);
      pts.push(V(cx + Math.sin(a) * r * s, y, Math.cos(a) * r));
    }
    for (let k = 6; k >= 0; k--) pts.push(at(-(0.86 + (0.14 * k) / 6), y, 0.004));
    add(chain(pts, K(0.0042), 5, 32, (_u, d) => 1 + 2.8 * Math.abs(d.y) ** 1.5), MISC, strap, weigh);
    const bk = at(0.93, y, 0.009);
    add(new THREE.BoxGeometry(0.012, 0.026, 0.004).translate(bk.x, bk.y, bk.z), MISC, c(0xb9bec6), weigh);
  }
}

/**
 * The new bat (one mesh, colours in the vertices): a willow blade with a flat face, edges and a spine peaking at
 * the sweet spot, thinner towards the toe, short curved shoulders, a splice and a ribbed grip. Toe at the origin,
 * handle up +y, face towards +z, as bat.ts places it.
 */
export function batV2(): THREE.BufferGeometry {
  const L = 0.565;
  const HW = 0.054;
  const rings = 30;
  const face = 10;
  const backN = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const y = v * L;
    const w = HW * (v > 0.95 ? 1 - 0.55 * smooth((v - 0.95) / 0.05) : 1);
    const edge = 0.026 + 0.01 * gauss(v, 0.42, 0.3);
    const spine = 0.012 + 0.024 * gauss(v, 0.45, 0.25);
    const toe = v < 0.14 ? 0.72 + 0.28 * smooth(v / 0.14) : 1;
    const top = v > 0.95 ? 1 - 0.45 * smooth((v - 0.95) / 0.05) : 1;
    for (let i = 0; i < face; i++) {
      const x = -w + (2 * w * i) / (face - 1);
      pos.push(x, y, 0.003 * (1 - (x / w) ** 2));
    }
    for (let i = 0; i < backN; i++) {
      const tt = (i + 1) / (backN + 1);
      const x = w * Math.cos(tt * Math.PI);
      const k = Math.pow(1 - (x / w) ** 2, 1.4);
      const zEdge = -edge * Math.min(1, Math.sin(tt * Math.PI) * 6);
      pos.push(x, y, (zEdge * (1 - k) - (edge + spine) * k) * toe * top);
    }
  }
  const C = face + backN;
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < C; i++) {
      const a = j * C + i;
      const b = j * C + ((i + 1) % C);
      idx.push(a, b, a + C, b, b + C, a + C);
    }
  for (const [j, flip] of [[0, true], [rings, false]] as const) {
    const ci = pos.length / 3;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < C; i++) {
      x += pos[(j * C + i) * 3];
      y += pos[(j * C + i) * 3 + 1];
      z += pos[(j * C + i) * 3 + 2];
    }
    pos.push(x / C, y / C, z / C);
    for (let i = 0; i < C; i++) {
      const a = j * C + i;
      const b = j * C + ((i + 1) % C);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blade.setIndex(idx);
  blade.computeVertexNormals();
  const parts: [THREE.BufferGeometry, number][] = [
    [blade, 0xe9d3a3],
    [clean(limb(V(0, L - 0.025, -0.014), V(0, L + 0.025, -0.014), [[0, 0.024], [1, 0.0185]], 12)), 0xdcc08b],
    [clean(limb(V(0, L + 0.01, -0.014), V(0, L + 0.3, -0.014), [[0, 0.0188], [0.5, 0.0181], [1, 0.0186]], 14, { bump: (t, th) => 1 + 0.05 * Math.max(0, Math.sin(th * 2 + t * 90)) ** 4 })), 0x1c1e22],
    [ball(12, 6, V(0, L + 0.3, -0.014), [0.0195, 0.012, 0.0195]), 0x1c1e22],
  ];
  for (const [g, col] of parts) {
    const cc = new THREE.Color(col);
    const k = g.attributes.position.count;
    const arr = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) arr.set([cc.r, cc.g, cc.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return parts.map(([g]) => g).reduce((a, b) => {
    const m = mergeTwo(a, b);
    return m;
  });
}
function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const n = a.attributes.position.count;
  const pos = new Float32Array([...(a.attributes.position.array as Float32Array), ...(b.attributes.position.array as Float32Array)]);
  const nor = new Float32Array([...(a.attributes.normal.array as Float32Array), ...(b.attributes.normal.array as Float32Array)]);
  const col = new Float32Array([...(a.attributes.color.array as Float32Array), ...(b.attributes.color.array as Float32Array)]);
  const idx = [...Array.from(a.index!.array), ...Array.from(b.index!.array, (i) => i + n)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
