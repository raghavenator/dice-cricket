import * as THREE from 'three';
import type { Crest } from '../kits';
import { canvasTexture, type Kit } from './kit';
import { drawDie, drawTitle } from './marks';

/**
 * Shirt badges: a die on the player's left breast (where a kit maker's logo sits), the team crest on the
 * right, and "DICE CRICKET" across the belly where a sponsor's name goes. One small picture per side (die and
 * crest side by side, the title in a strip below), on three patches merged into one mesh: one draw call.
 */

const W = 512;
/** Height of the die and crest squares. */
const H = 256;
/** Height of the title strip under them (the title's own shape, 6.4 : 1). */
const TH = 80;
const ALL_H = H + TH;
/** Where the squares end, as a texture v (v runs up from the bottom). */
const V_SPLIT = TH / ALL_H;

/** The crest as in Quick Match (online/TeamCrest.tsx): a shield in the team's colour with its short name. */
function drawCrest(g: CanvasRenderingContext2D, size: number, crest: Crest) {
  const k = size / 115;
  g.save();
  g.translate((size - 100 * k) / 2, 0);
  g.scale(k, k);
  const shield = new Path2D('M50 9 L88 20 V52 C88 76 71 93 50 104 C29 93 12 76 12 52 V20 Z');
  g.fillStyle = '#f2f4f1';
  g.fill(new Path2D('M50 3 L94 16 V52 C94 80 74 100 50 112 C26 100 6 80 6 52 V16 Z'));
  g.fillStyle = crest.color;
  g.fill(shield);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fill(new Path2D('M12 62 L88 38 V50 L12 74 Z'));
  const shine = g.createLinearGradient(0, 9, 0, 104);
  shine.addColorStop(0, 'rgba(255,255,255,0.35)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0)');
  shine.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = shine;
  g.fill(shield);
  const label = crest.short.slice(0, 4).toUpperCase();
  g.font = `${label.length > 3 ? 20 : 25}px 'Russo One', system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.strokeText(label, 50, 60);
  g.fillStyle = '#fff';
  g.fillText(label, 50, 60);
  g.restore();
}

function drawBadge(g: CanvasRenderingContext2D, crest: Crest | undefined) {
  g.clearRect(0, 0, W, ALL_H);
  g.save();
  g.translate(0, H);
  drawTitle(g, W, TH);
  g.restore();
  // The die drawing leaves a margin; scale it up a little to fill its half.
  g.save();
  g.translate(-6, -2);
  g.scale(1.12, 1.12);
  drawDie(g, H);
  g.restore();
  if (crest) {
    g.save();
    g.translate(H, 0);
    drawCrest(g, H, crest);
    g.restore();
  }
}

export type BadgeSide = 'bat' | 'field';

/** The badge material for one side (shared by everyone on it); its picture changes with the team. */
export function badgeMaterial(kit: Kit, side: BadgeSide): THREE.MeshStandardMaterial {
  return kit.memo(`badge:${side}`, () => {
    const tex = canvasTexture(kit, W, ALL_H, (g) => drawBadge(g, undefined));
    if (tex) tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    // Cut out rather than blended, so the badges never sort wrongly against the shirt.
    return kit.own(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }));
  });
}

const drawn = new WeakMap<THREE.Texture, string>();

/** Show this team's crest on a side's badges (redrawn only when the team changes, and once the font loads). */
export function setBadgeCrest(kit: Kit, side: BadgeSide, crest: Crest | undefined) {
  const tex = badgeMaterial(kit, side).map;
  if (!tex) return;
  const key = crest ? `${crest.short}/${crest.color}` : '';
  if (drawn.get(tex) === key) return;
  drawn.set(tex, key);
  const redraw = () => {
    drawBadge((tex.image as HTMLCanvasElement).getContext('2d')!, crest);
    tex.needsUpdate = true;
  };
  redraw();
  document.fonts?.load("25px 'Russo One'").then(() => drawn.get(tex) === key && redraw()).catch(() => {});
}

/** Merge indexed geometries with position, normal and uv into one. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const size = parts[0].attributes[name].itemSize;
    const arr = new Float32Array(parts.reduce((n, p) => n + p.attributes[name].array.length, 0));
    let at = 0;
    for (const p of parts) {
      arr.set(p.attributes[name].array as Float32Array, at);
      at += p.attributes[name].array.length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const idx: number[] = [];
  let base = 0;
  for (const p of parts) {
    for (const i of p.index!.array) idx.push(i + base);
    base += p.attributes.position.count;
  }
  g.setIndex(idx);
  return g;
}

/** Torso front at height y (torso space) and across-offset x: the shirt's surface, from body.ts's torso shape. */
function chestZ(x: number, halfW: number, depth: number): number {
  return depth * Math.sqrt(Math.max(0, 1 - (x / halfW) ** 2));
}

/**
 * The three patches, in the torso's space. Player's left breast (+x) shows the die, the right breast (-x) the
 * crest, both angled to follow the chest; the title is a strip bent round the belly.
 */
export function badgeGeometry(kit: Kit): THREE.BufferGeometry {
  return kit.memo('badge:geo', () => {
    const patch = (side: 1 | -1) => {
      const g = new THREE.PlaneGeometry(0.075, 0.075);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, uv.getX(i) * 0.5 + (side === 1 ? 0 : 0.5));
        uv.setY(i, V_SPLIT + uv.getY(i) * (1 - V_SPLIT));
      }
      g.rotateY(0.3 * side);
      g.translate(0.09 * side, 0.36, 0.128);
      return g;
    };
    // The belly strip: 0.24 m wide, bent to sit just off the shirt (torso half-width 0.19 m, depth 0.12 m there).
    const width = 0.24;
    const strip = new THREE.PlaneGeometry(width, width / (W / TH), 10, 1);
    const pos = strip.attributes.position;
    const uv = strip.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, chestZ(pos.getX(i), 0.19, 0.122) + 0.005);
      uv.setY(i, uv.getY(i) * V_SPLIT);
    }
    strip.translate(0, 0.19, 0);
    strip.computeVertexNormals();
    const parts = [patch(1), patch(-1), strip];
    const g = merge(parts);
    parts.forEach((p) => p.dispose());
    return kit.own(g);
  });
}
