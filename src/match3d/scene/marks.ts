import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STUMPS_Z } from '../field';
import { canvasTexture, type Kit } from './kit';

/** Where the dice are painted: [x, z, width]. One beyond the keeper, one out on the off side (-x). */
const SPOTS: [number, number, number][] = [
  [0, -STUMPS_Z - 20, 5.5],
  [-16, -2, 4],
];
/** The "DICE CRICKET" title, out on the leg side (+x): [x, z, width]. */
const TITLE_SPOT: [number, number, number] = [18, -2, 12];
const TITLE_W = 1024;
const TITLE_H = 160;
/** Painted longer along the camera's line of sight, as real ground logos are, so they look square on screen. */
const STRETCH = 1.9;

/** A die like the dice emoji: top, front and right faces showing, with the red one on top. */
export function drawDie(g: CanvasRenderingContext2D, w: number) {
  const s = w * 0.56; // front face size
  const d = w * 0.24; // depth of the top and side faces
  const x0 = w * 0.08;
  const y0 = w * 0.08 + d;
  const face = (pts: [number, number][], fill: string) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = w * 0.012;
    g.strokeStyle = 'rgba(40, 40, 40, 0.55)';
    g.stroke();
  };
  // Top, right side, front.
  face([[x0, y0], [x0 + d, y0 - d], [x0 + s + d, y0 - d], [x0 + s, y0]], '#f4f4f0');
  face([[x0 + s, y0], [x0 + s + d, y0 - d], [x0 + s + d, y0 + s - d], [x0 + s, y0 + s]], '#cfd2d4');
  face([[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]], '#ffffff');
  const pip = (x: number, y: number, r: number, c: string) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  };
  // Top: the red one, squashed into the slanted face.
  const top = (u: number, v: number) => [x0 + u * s + v * d, y0 - v * d] as const;
  const [tx, ty] = top(0.5, 0.5);
  g.save();
  g.translate(tx, ty);
  g.scale(1, 0.45);
  pip(0, 0, s * 0.15, '#e0262f');
  g.restore();
  // Front: two pips on the diagonal.
  for (const [u, v] of [[0.28, 0.28], [0.72, 0.72]]) pip(x0 + u * s, y0 + v * s, s * 0.085, '#222');
  // Right side: three pips down the diagonal.
  const side = (u: number, v: number) => [x0 + s + u * d, y0 - u * d + v * s] as const;
  for (const [u, v] of [[0.25, 0.22], [0.5, 0.5], [0.75, 0.78]]) {
    const [x, y] = side(u, v);
    g.save();
    g.translate(x, y);
    g.scale(0.5, 1);
    pip(0, 0, s * 0.075, '#222');
    g.restore();
  }
}

/** "DICE CRICKET" as on the home screen: chunky white letters with a dark green outline, the I's in red. */
export function drawTitle(g: CanvasRenderingContext2D, w: number, h: number) {
  g.clearRect(0, 0, w, h);
  const size = h * 0.72;
  g.font = `${size}px 'Russo One', system-ui, sans-serif`;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const text = 'DICE CRICKET';
  const gap = size * 0.06;
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  // Shrink to fit if the font is wider than expected.
  const k = Math.min(1, (w * 0.94) / total);
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(k, k);
  for (const pass of ['outline', 'fill'] as const) {
    let x = -total / 2;
    [...text].forEach((ch, i) => {
      if (pass === 'outline') {
        g.lineWidth = size * 0.16;
        g.strokeStyle = '#0b2a15';
        g.strokeText(ch, x, 0);
      } else {
        // A light stroke under the fill makes the letters bolder, as the home title does.
        const red = ch === 'I';
        g.lineWidth = size * 0.05;
        g.strokeStyle = red ? '#e0262f' : '#e9eeeb';
        g.strokeText(ch, x, 0);
        g.fillStyle = red ? '#e0262f' : '#ffffff';
        g.fillText(ch, x, 0);
      }
      x += widths[i] + gap;
    });
  }
  g.restore();
}

/** The title lying on the grass (its own texture, so one more draw call). */
function paintTitle(kit: Kit, scene: THREE.Scene, mat: (map: THREE.Texture) => THREE.Material) {
  const tex = canvasTexture(kit, TITLE_W, TITLE_H, drawTitle);
  if (!tex) return;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  // The font loads after the page starts: redraw once it is ready, so the letters are Russo One.
  document.fonts?.load(`${TITLE_H}px 'Russo One'`).then(() => {
    const c = tex.image as HTMLCanvasElement;
    drawTitle(c.getContext('2d')!, c.width, c.height);
    tex.needsUpdate = true;
  }).catch(() => {});
  const [x, z, width] = TITLE_SPOT;
  const geo = new THREE.PlaneGeometry(width, width * (TITLE_H / TITLE_W) * STRETCH);
  geo.rotateX(-Math.PI / 2);
  // Turned to read from the pitch looking out to the leg side, which is where the camera is when it shows the title.
  geo.rotateY(-Math.PI / 2);
  geo.translate(x, 0.015, z);
  const mesh = new THREE.Mesh(kit.own(geo), kit.own(mat(tex)));
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  scene.add(mesh);
}

/** The painted dice (one mesh, one texture) and the title beside them: two draw calls. Players' shadows fall across them. */
export function paintDieMarks(kit: Kit, scene: THREE.Scene) {
  const tex = canvasTexture(kit, 256, 256, (g, w) => drawDie(g, w));
  if (!tex) return;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  const planes = SPOTS.map(([x, z, size]) => {
    const g = new THREE.PlaneGeometry(size, size * STRETCH);
    // Lying flat with the picture's top pointing away from the broadcast camera, so it reads the right way up.
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.015, z);
    return g;
  });
  const geo = mergeGeometries(planes)!;
  planes.forEach((g) => g.dispose());
  const mat = (map: THREE.Texture) => new THREE.MeshStandardMaterial({
    map, transparent: true, opacity: 0.8, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(kit.own(geo), kit.own(mat(tex)));
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  scene.add(mesh);
  paintTitle(kit, scene, mat);
}
