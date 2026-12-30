import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry,
  Matrix4, Mesh, SphereGeometry, TorusGeometry, Vector2, Vector3
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { GeometryBuilder, place } from './builder.js';
import { ARCHES, DAGOBAS, FORTRESSES, HALLS, LIONS, PILLARS, TEMPLES, WHEELS } from './layout.js';
import { createRandom, fbm3, noise3, smoothstep } from './noise.js';
import { meshProbes } from './sightline.js';
import { hillPoint } from './terrain.js';

const TAU = Math.PI * 2;
const STONE = new Color(1.15, 1.0, 0.82);
const PALE = new Color(1.32, 1.2, 0.98);
const WORN = new Color(0.8, 0.68, 0.54);
const BRICK = new Color(1.15, 0.62, 0.40);
const LIME = new Color(2.5, 2.38, 2.12);
const TILE = new Color(1.25, 0.46, 0.24);
const TIMBER = new Color(0.52, 0.27, 0.14);
const GOLD = new Color(1.6, 1.0, 0.36);
const AGED = new Color(0.72, 0.62, 0.38);
const HIDE = new Color(0.52, 0.47, 0.44);
const TUSK = new Color(2.2, 2.0, 1.6);
const LAMP = new Color(1.5, 0.72, 0.2);

const box = (w, h, d) => new BoxGeometry(w, h, d);
const tube = (a, b, h, n = 12, open = false) => new CylinderGeometry(a, b, h, n, 1, open);
const ring = (r, t, n = 32, m = 6, arc = TAU) => new TorusGeometry(r, t, m, n, arc);
const ball = (r, n = 10, m = 7) => new SphereGeometry(r, n, m);
const lathe = (points, n = 16) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), n);

function hipRoof(b, x, y, z, w, d, h, inset, color, yaw = 0) {
  const g = new CylinderGeometry(inset * Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1, false);
  g.rotateY(Math.PI / 4);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  b.add(flat, place(x, y + h / 2, z, 0, yaw, 0, w, h, d), { color, planar: 0.4 });
}

function pavilion(b, metal, x, y, z, w, d, { posts = 3, height = 3.4, yaw = 0 } = {}) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const spot = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  b.add(box(w * 1.05, 0.9, d * 1.05), place(x, y + 0.3, z, 0, yaw), { color: STONE, planar: 0.2 });
  for (let i = 0; i < posts; i++) {
    for (const side of [-1, 1]) {
      const [px, pz] = spot((i / (posts - 1) - 0.5) * w * 0.86, side * d * 0.42);
      b.add(tube(0.17, 0.21, height, 5), place(px, y + 0.7 + height / 2, pz), { color: TIMBER, planar: 0.3 });
    }
  }
  b.add(box(w * 0.62, height, d * 0.5), place(x, y + 0.7 + height / 2, z, 0, yaw), { color: PALE, planar: 0.2 });
  hipRoof(b, x, y + height + 0.5, z, w * 1.34, d * 1.42, height * 0.42, 0.62, TILE, yaw);
  hipRoof(b, x, y + height * 1.42 + 0.45, z, w * 0.86, d * 0.92, height * 0.9, 0.12, TILE, yaw);
  metal.add(new ConeGeometry(0.16, 1.5, 6), place(x, y + height * 2.32 + 0.9, z), { color: GOLD });
}

function buildRock(radius, height, seed, columns, rows, profile, crownGrass = 1, grain = 22) {
  const position = [];
  const normal = [];
  const color = [];
  const glow = [];
  const uv = [];
  const index = [];
  const at = (i, j) => {
    const a = (i / columns) * TAU;
    const v = Math.min(1, j / rows);
    const y = v * height;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const bulge = 0.84 + 0.34 * noise3(c * 1.7 + seed, v * 1.6, s * 1.7) + 0.13 * (fbm3(c * 5 + seed, v * 7, s * 5, 3) - 0.5);
    const r = radius * profile(v) * bulge;
    return new Vector3(c * r, y, s * r);
  };
  const push = (p, n, u, v, shade, grass) => {
    position.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    color.push(shade * 1.08, shade * 0.92, shade * 0.76);
    glow.push(0, 0, grass);
    uv.push(u, v);
  };
  const around = Math.max(2, Math.round((TAU * radius) / grain));
  const n = new Vector3();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const p = at(i, j);
      const du = at(i + 1, j).sub(at(i - 1, j));
      const dv = at(i, Math.min(rows, j + 1)).sub(at(i, Math.max(0, j - 1)));
      n.crossVectors(dv, du).normalize();
      const v = j / rows;
      const shade = 0.72 + 0.62 * fbm3(p.x * 0.05 + seed, p.y * 0.04, p.z * 0.05, 3);
      push(p, n, (i / columns) * around, p.y / grain, shade, smoothstep(0.97, 1, v) * crownGrass);
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i;
        const b = a + columns + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const up = new Vector3(0, 1, 0);
  const middle = position.length / 3;
  push(new Vector3(0, height * 1.004, 0), up, 0, 0, 0.9, crownGrass);
  const lip = middle + 1;
  for (let i = 0; i <= columns; i++) {
    const p = at(i, rows);
    push(p, up, p.x / 15, p.z / 15, 0.9, crownGrass);
    if (i < columns) index.push(middle, lip + i + 1, lip + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.setAttribute('glow', new Float32BufferAttribute(glow, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

function buildArch(arch) {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const { radius, spring, rise } = arch;
  for (const s of [-1, 1]) {
    const x = s * radius;
    [[9, 5, 0], [7.6, 3, 4], [6.8, 1.2, 6]].forEach(([w, h, y], i) => stone.add(box(w, h, w), place(x, y + h / 2 - 1.4, 0), { color: i % 2 ? PALE : STONE, planar: 0.11 }));
    stone.add(tube(2.5, 2.9, spring - 9, 8), place(x, 5 + (spring - 9) / 2, 0), { color: STONE, planar: 0.11 });
    for (let i = 0; i < 3; i++) stone.add(tube(3.1, 3.1, 0.8, 8), place(x, 10 + i * 6.6, 0), { color: PALE, planar: 0.11 });
    stone.add(tube(4.2, 2.6, 2.6, 8), place(x, spring - 3.2, 0), { color: PALE, planar: 0.11 });
    stone.add(box(8.6, 1.6, 7), place(x, spring - 1.2, 0), { color: STONE, planar: 0.11 });
    metal.add(tube(3.0, 3.0, 0.5, 12), place(x, 8, 0), { color: GOLD });
    metal.add(tube(3.0, 3.0, 0.5, 12), place(x, spring - 5, 0), { color: GOLD });
    stone.add(ring(3.3, 1.25, 18, 7, 4.6), place(x + s * 4.4, spring + 3.4, 0, 0, s > 0 ? 0 : Math.PI, 0.6), { color: PALE, planar: 0.11 });
    stone.add(ball(2.7, 10, 8), place(x + s * 2.4, spring + 1.4, 0, 0, 0, 0, 1.35, 1, 1.05), { color: STONE, planar: 0.11 });
    for (const z of [-2.3, 2.3]) metal.add(ball(0.75, 8, 6), place(x + s * 3.3, spring + 2.5, z), { color: GOLD });
  }
  const count = 22;
  const spot = t => new Vector2(Math.cos(t) * radius, spring + Math.sin(t) * rise);
  for (let i = 0; i < count; i++) {
    const a = spot((i / count) * Math.PI);
    const b = spot(((i + 1) / count) * Math.PI);
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    const long = a.distanceTo(b) * 1.09;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    stone.add(box(long, 3.5, 4.4), place(x, y, 0, 0, 0, turn), { color: i % 2 ? STONE : PALE, planar: 0.11 });
    stone.add(box(long, 0.9, 5.6), place(x + Math.sin(turn) * -2, y + Math.cos(turn) * -2 * 1, 0, 0, 0, turn), { color: PALE, planar: 0.11 });
    const nx = Math.sin(turn);
    const ny = -Math.cos(turn);
    const middle = Math.abs(i - (count - 1) / 2) < 2;
    if (!middle) stone.add(new ConeGeometry(1.5, i % 2 ? 3.2 : 4.8, 5), place(x + nx * 3.3, y + ny * 3.3, 0, 0, 0, Math.atan2(ny, nx) - Math.PI / 2, 1, 1, 0.55), { color: i % 2 ? PALE : STONE, planar: 0.11 });
    if (i % 2) for (const z of [-2.35, 2.35]) metal.add(ball(0.62, 8, 5), place(x, y, z, 0, 0, 0, 1, 1, 0.4), { color: GOLD });
  }
  const top = spring + rise;
  stone.add(ball(4.3, 14, 10), place(0, top + 1.6, 0, 0, 0, 0, 1.1, 1, 0.78), { color: PALE, planar: 0.11 });
  for (const z of [-1, 1]) {
    for (const s of [-1, 1]) {
      metal.add(ball(0.95, 10, 7), place(s * 1.75, top + 2.6, z * 3.0, 0, 0, 0, 1, 0.8, 0.5), { color: GOLD, glow: LAMP.clone().multiplyScalar(0.35) });
      stone.add(new ConeGeometry(0.5, 1.8, 5), place(s * 1.7, top - 1.3, z * 3.0, 0, 0, Math.PI), { color: LIME, planar: 0.2 });
      stone.add(box(2.3, 0.7, 0.9), place(s * 1.9, top + 3.8, z * 2.9, 0, 0, s * 0.35), { color: WORN, planar: 0.2 });
    }
    stone.add(ball(1.0, 8, 6), place(0, top + 1.3, z * 3.4), { color: STONE, planar: 0.2 });
    stone.add(box(4.6, 0.7, 0.8), place(0, top - 0.6, z * 3.05), { color: WORN, planar: 0.2 });
  }
  for (let i = 0; i < 5; i++) metal.add(new ConeGeometry(0.9, 4.4 - Math.abs(i - 2) * 0.8, 5), place((i - 2) * 1.9, top + 6.8 - Math.abs(i - 2) * 0.9, 0, 0, 0, -(i - 2) * 0.24, 1, 1, 0.5), { color: GOLD });
  return { stone: stone.build(), metal: metal.build() };
}

function buildCrown(kind) {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const random = createRandom(61 + kind);
  if (kind === 0) {
    stone.add(tube(6.3, 6.6, 1.5, 20), place(0, 0.4, 0), { color: BRICK, planar: 0.2 });
    pavilion(stone, metal, 0, 1.1, 0, 6.4, 5, { posts: 4, height: 2.9 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      stone.add(tube(0.28, 0.34, 1.6 + random() * 1.6, 6), place(Math.cos(a) * 5.7, 1.9, Math.sin(a) * 5.7), { color: PALE, planar: 0.3 });
    }
  } else if (kind === 1) {
    stone.add(tube(5.2, 5.5, 1.2, 24), place(0, 0.4, 0), { color: STONE, planar: 0.2 });
    stone.add(tube(3.9, 4.1, 0.8, 24), place(0, 1.3, 0), { color: BRICK, planar: 0.2 });
    for (let r = 0; r < 2; r++) {
      const count = r ? 8 : 13;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        const h = random() > 0.35 ? 4.4 - r * 0.4 : 1.2 + random() * 2;
        const d = r ? 3.2 : 4.8;
        stone.add(tube(0.23, 0.29, h, 8), place(Math.cos(a) * d, 1 + h / 2, Math.sin(a) * d, (random() - 0.5) * 0.08, 0, (random() - 0.5) * 0.08), { color: PALE, planar: 0.3 });
        if (h > 4) stone.add(tube(0.46, 0.26, 0.5, 8), place(Math.cos(a) * d, 1.2 + h, Math.sin(a) * d), { color: STONE, planar: 0.3 });
      }
    }
    metal.add(tube(0.5, 0.8, 1, 10), place(0, 2.1, 0), { color: AGED });
    metal.add(new ConeGeometry(0.42, 1.2, 8), place(0, 3.1, 0), { color: GOLD, glow: LAMP });
  } else {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      if (i % 4 !== 0) stone.add(box(2.1, 1.5, 0.7), place(Math.cos(a) * 5.4, 0.7, Math.sin(a) * 5.4, 0, -a + Math.PI / 2), { color: i % 2 ? STONE : BRICK, planar: 0.2 });
    }
    stone.add(tube(2.6, 2.9, 1.3, 14), place(0, 0.6, 0), { color: STONE, planar: 0.2 });
  }
  return { stone: stone.build(), metal: kind === 2 ? null : metal.build() };
}

function buildDagoba() {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const white = { color: LIME, planar: 1.2 };
  stone.add(box(2.7, 0.3, 2.7), place(0, -0.08, 0), { color: STONE, planar: 1.5 });
  stone.add(box(2.45, 0.1, 2.45), place(0, 0.1, 0), { color: PALE, planar: 1.5 });
  [[1.04, 0.09, 0.2], [0.99, 0.09, 0.28], [0.94, 0.09, 0.36]].forEach(([r, h, y]) => stone.add(tube(r, r * 1.012, h, 36), place(0, y, 0), white));
  const dome = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const a = -0.22 + t * (Math.PI / 2 + 0.22);
    dome.push([Math.max(0.12, Math.cos(a) * 0.88), 0.58 + Math.sin(a) * (a < 0 ? 0.8 : 0.72)]);
  }
  stone.add(lathe(dome, 36), place(0, 0, 0), { color: LIME, uvScale: 3 });
  stone.add(box(0.42, 0.24, 0.42), place(0, 1.36, 0), white);
  stone.add(box(0.48, 0.05, 0.48), place(0, 1.5, 0), white);
  stone.add(lathe([[0.16, 1.52], [0.15, 1.6], [0.1, 1.82], [0.055, 2.1], [0.02, 2.28]], 14), place(0, 0, 0), { color: LIME, uvScale: 1 });
  metal.add(lathe([[0.03, 2.26], [0.05, 2.32], [0.03, 2.4], [0.008, 2.52]], 10), place(0, 0, 0), { color: GOLD, glow: new Color(0.25, 0.14, 0.03) });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    stone.add(box(0.34, 0.5, 0.16), place(Math.sin(a) * 1.02, 0.42, Math.cos(a) * 1.02, 0, a), white);
    stone.add(box(0.28, 0.12, 0.17), place(Math.sin(a) * 1.02, 0.72, Math.cos(a) * 1.02, 0, a), white);
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    stone.add(tube(0.014, 0.018, 0.36, 5), place(Math.cos(a) * 1.2, 0.33, Math.sin(a) * 1.2), { color: PALE });
  }
  return { stone: stone.build(), metal: metal.build() };
}

function buildLion() {
  const stone = new GeometryBuilder();
  const rock = { color: BRICK, planar: 0.14 };
  const pale = { color: PALE, planar: 0.12 };
  stone.add(box(38, 5, 20), place(0, 0.5, -2), rock);
  stone.add(box(35, 2.4, 17), place(0, 4, -3), { color: STONE, planar: 0.12 });
  stone.add(box(31, 14, 8), place(0, 11, -9), rock);
  stone.add(box(26, 9, 7), place(0, 21, -10), rock);
  for (const s of [-1, 1]) {
    stone.add(ball(4.6, 14, 10), place(s * 10, 8.2, -1, 0, 0, 0, 1.12, 1.0, 1.7), pale);
    stone.add(tube(4.0, 4.9, 13, 12), place(s * 10, 14, -5.6, -0.22), pale);
    for (let i = 0; i < 3; i++) {
      const x = s * 10 + (i - 1) * 3.3;
      stone.add(ball(2.05, 10, 8), place(x, 6.9, 5.4, 0, 0, 0, 0.92, 1, 1.5), pale);
      stone.add(new ConeGeometry(0.95, 3.6, 7), place(x, 6.1, 8.9, 1.95), { color: LIME, planar: 0.2 });
    }
  }
  for (let i = 0; i < 22; i++) stone.add(box(8.4, 1.05, 1.6), place(0, 0.8 + i * 1.05, 7.8 - i * 0.82), i % 2 ? { color: STONE, planar: 0.12 } : pale);
  for (const s of [-1, 1]) stone.add(box(1.2, 2.4, 19), place(s * 4.8, 13, -0.8, 0.9), rock);
  stone.add(ball(8.4, 18, 14), place(0, 31, -6, 0, 0, 0, 1.12, 1, 0.9), pale);
  for (let i = 0; i < 15; i++) {
    const a = -0.45 + (i / 14) * (Math.PI + 0.9);
    stone.add(ball(2.5, 7, 5), place(Math.cos(a) * 9.8, 31 + Math.sin(a) * 9, -6, 0, 0, 0, 1, 1, 1.25), { color: i % 2 ? BRICK : STONE, planar: 0.12 });
  }
  for (const s of [-1, 1]) {
    stone.add(ball(3.0, 10, 8), place(s * 2.3, 28.4, 0.4, 0, 0, 0, 1, 0.82, 1), { color: STONE, planar: 0.12 });
    stone.add(ball(1.5, 10, 7), place(s * 3.6, 33.2, 0.5, 0, 0, s * 0.25, 1.2, 0.72, 0.8), { color: LIME, planar: 0.2 });
    stone.add(ball(0.62, 8, 6), place(s * 3.5, 33.1, 1.6), { color: WORN });
    stone.add(box(4.4, 1.1, 1.8), place(s * 3.7, 35, 0.6, 0, 0, s * 0.3), rock);
    stone.add(new ConeGeometry(0.62, 2.8, 6), place(s * 2.5, 25.4, 1.7, Math.PI), { color: LIME, planar: 0.2 });
  }
  stone.add(ball(1.5, 9, 7), place(0, 30.4, 2.6, 0, 0, 0, 1.25, 0.8, 0.8), rock);
  stone.add(box(6.6, 1.5, 2.2), place(0, 24, 0.2), { color: WORN, planar: 0.12 });
  stone.add(ball(3.2, 10, 7), place(0, 22.6, -0.6, 0, 0, 0, 1.25, 0.6, 0.9), pale);
  return stone.build();
}

function buildTemple() {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const rock = { color: STONE, planar: 0.13 };
  const pale = { color: PALE, planar: 0.13 };
  const dark = { color: new Color(0.36, 0.24, 0.17), planar: 0.13 };
  stone.add(box(27, 2.4, 5.4), place(0, -1, 0.4), { color: BRICK, planar: 0.13 });
  stone.add(box(24, 1.2, 4.4), place(0, 0.8, 0.4), pale);
  stone.add(box(22, 14, 3), place(0, 7.6, -1.4), { color: BRICK, planar: 0.13 });
  for (const x of [-9.6, -6.6, -3.7, 3.7, 6.6, 9.6]) {
    stone.add(tube(0.62, 0.78, 11, 8), place(x, 6.9, 1.1), pale);
    stone.add(box(2, 0.9, 2), place(x, 1.8, 1.1), rock);
    stone.add(tube(1.25, 0.65, 1.1, 8), place(x, 12.6, 1.1), rock);
  }
  [[25, 1.5, 4.6, 13.9], [22, 1.1, 4.1, 15.2], [18, 2.6, 3.5, 17], [19.4, 0.9, 4, 18.7]].forEach(([w, h, d, y], i) => stone.add(box(w, h, d), place(0, y, -0.4), i % 2 ? pale : rock));
  hipRoof(stone, 0, 19, -0.6, 17, 6.4, 2.4, 0.62, TILE);
  hipRoof(stone, 0, 21.2, -0.6, 11.5, 4.4, 3.6, 0.2, TILE);
  metal.add(new ConeGeometry(0.45, 3, 8), place(0, 26, -0.6), { color: GOLD });
  stone.add(box(4.6, 7.4, 0.4), place(0, 5, 0.2), dark);
  stone.add(tube(2.3, 2.3, 0.4, 20).rotateX(Math.PI / 2), place(0, 8.7, 0.2), dark);
  for (let i = 0; i < 3; i++) stone.add(ring(2.7 + i * 0.75, 0.36, 20, 5, Math.PI), place(0, 8.7, 0.7 - i * 0.12), i % 2 ? rock : pale);
  for (const s of [-1, 1]) {
    stone.add(box(0.8, 7.6, 1.4), place(s * 2.75, 5, 0.5), pale);
    for (const x of [5.15, 8.1]) stone.add(box(1.2, 3.6, 0.3), place(s * x, 6.4, 0.2), dark);
    metal.add(new ConeGeometry(0.34, 1.1, 6), place(s * 1.5, 2.2, 0.8), { color: GOLD, glow: LAMP });
    stone.add(box(1.3, 0.9, 1.3), place(s * 1.5, 1.4, 0.8), rock);
  }
  const steps = 15;
  for (let i = 0; i < steps; i++) stone.add(box(7.2, 0.8, 1.1), place(0, 0.6 - i * 0.8, 3.0 + i * 0.5), i % 2 ? rock : pale);
  for (const s of [-1, 1]) {
    stone.add(box(0.8, 1.2, 11.5), place(s * 4.1, -4.4, 6.8, Math.atan2(0.8, 0.5) - 0.02), rock);
    stone.add(box(2, 2.6, 0.6), place(s * 4.4, -8.9, 10.9), pale);
    stone.add(tube(1, 1, 0.6, 16).rotateX(Math.PI / 2), place(s * 4.4, -7.6, 10.9), pale);
    metal.add(ball(0.5, 8, 6), place(s * 4.4, -7.9, 11.25, 0, 0, 0, 1, 1.4, 0.4), { color: AGED });
  }
  [[4.2, 0], [3.4, 0.14], [2.5, 0.26], [1.4, 0.38]].forEach(([r, y], i) => {
    stone.add(new CylinderGeometry(r, r, 0.34, 24, 1, false, -Math.PI / 2, Math.PI), place(0, -10.35 + y, 11), i % 2 ? { color: WORN, planar: 0.2 } : { color: LIME.clone().multiplyScalar(0.62), planar: 0.2 });
  });
  return { stone: stone.build(), metal: metal.build() };
}

function buildWheel() {
  const still = new GeometryBuilder();
  const spin = new GeometryBuilder();
  still.add(ring(1.04, 0.075, 40, 6), place(0, 0, -0.05, 0, 0, 0, 1, 1, 2.2), { color: STONE, uvScale: 5 });
  still.add(tube(1.0, 1.0, 0.1, 32).rotateX(Math.PI / 2), place(0, 0, -0.14), { color: BRICK, planar: 1.2 });
  spin.add(ring(0.8, 0.06, 40, 6), place(0, 0, 0), { color: GOLD, uvScale: 5 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    spin.add(box(0.12, 0.09, 0.12), place(Math.cos(a) * 0.89, Math.sin(a) * 0.89, 0, 0, 0, a), { color: i % 2 ? GOLD : AGED, planar: 0.7 });
  }
  spin.add(ring(0.47, 0.045, 32, 6), place(0, 0, 0.02), { color: AGED });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    spin.add(new ConeGeometry(0.085, 0.32, 4), place(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0, 0, 0, a - Math.PI / 2, 1, 1, 0.6), { color: i % 2 ? GOLD : AGED, planar: 0.7 });
    if (i % 2 === 0) spin.add(new ConeGeometry(0.1, 0.3, 4), place(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.05, 0, 0, a - Math.PI / 2, 1, 1, 0.5), { color: GOLD, planar: 0.7 });
  }
  spin.add(ball(0.14, 14, 8), place(0, 0, 0.05, 0, 0, 0, 1, 1, 0.7), { color: GOLD, glow: LAMP.clone().multiplyScalar(0.5) });
  return { still: still.build(), spin: spin.build() };
}

function buildElephant() {
  const b = new GeometryBuilder();
  const skin = { color: HIDE, planar: 0.5 };
  b.add(ball(1.5, 12, 9), place(0, 2.7, 0, 0, 0, 0, 0.88, 0.95, 1.3), skin);
  b.add(ball(0.95, 10, 8), place(0, 3.4, -2.1, 0, 0, 0, 0.92, 1.05, 0.95), skin);
  for (const [x, z] of [[-0.75, -1], [0.75, -1], [-0.75, 1.1], [0.75, 1.1]]) b.add(tube(0.38, 0.42, 2.4, 7), place(x, 1.1, z), skin);
  for (const s of [-1, 1]) {
    b.add(ball(0.95, 8, 6), place(s * 1.0, 3.4, -1.75, 0, s * 0.5, s * 0.15, 0.75, 1, 0.14), skin);
    b.add(new ConeGeometry(0.11, 1.2, 6), place(s * 0.42, 2.55, -3.05, 1.9, 0, 0), { color: TUSK });
  }
  [[2.9, -2.95, 0.36, 0.3, 0.2], [2.1, -3.2, 0.3, 0.24, 0.1], [1.35, -3.3, 0.24, 0.17, -0.1]].forEach(([y, z, r0, r1, tilt]) => b.add(tube(r0, r1, 0.95, 7), place(0, y, z, tilt), skin));
  b.add(tube(0.06, 0.04, 1.5, 4), place(0, 2.5, 2.0, 0.15), skin);
  return b.build();
}

function buildFortress(add) {
  const height = 205;
  const radius = 88;
  const rock = buildRock(radius, height, 12, 56, 26, v => 1.34 - 0.42 * smoothstep(0, 0.34, v) + 0.16 * smoothstep(0.42, 0.86, v) - 0.05 * smoothstep(0.93, 1, v), 0.8, 95);
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const random = createRandom(5);
  [[120, 5, 92, 1], [92, 6, 68, 6], [62, 8, 46, 12]].forEach(([w, h, d, y], i) => {
    stone.add(box(w, h, d), place(0, y, 0, 0, 0.3), { color: i % 2 ? PALE : BRICK, planar: 0.08 });
    const count = 18 - i * 4;
    for (let k = 0; k < count; k++) {
      const u = (k / (count - 1) - 0.5) * w;
      for (const s of [-1, 1]) stone.add(box(2.2, 2.6, 1.6), place(u * Math.cos(0.3) + s * d * 0.5 * Math.sin(0.3), y + h / 2 + 1, -u * Math.sin(0.3) + s * d * 0.5 * Math.cos(0.3), 0, 0.3), { color: PALE, planar: 0.08 });
    }
  });
  const big = (x, z, y, w, d, h) => pavilion(stone, metal, x, y, z, w, d, { posts: 6, height: h, yaw: 0.3 });
  big(0, 0, 16, 34, 24, 9);
  big(0, 0, 33, 19, 14, 8);
  big(-40, 12, 8, 18, 14, 7);
  big(38, -10, 8, 18, 14, 7);
  big(-24, -28, 8, 14, 11, 6);
  big(28, 26, 8, 14, 11, 6);
  big(50, 22, 3, 12, 10, 5);
  for (const [x, z, h] of [[-54, -20, 30], [52, -30, 26]]) {
    stone.add(tube(4.2, 5.4, h, 10), place(x, h / 2, z), { color: PALE, planar: 0.08 });
    stone.add(tube(6, 4.6, 2.4, 10), place(x, h + 1, z), { color: STONE, planar: 0.08 });
    hipRoof(stone, x, h + 2.4, z, 13, 13, 8, 0.05, TILE);
    metal.add(new ConeGeometry(0.6, 6, 6), place(x, h + 12.6, z), { color: GOLD });
  }
  for (let i = 0; i < 34; i++) {
    const a = random() * TAU;
    const r = 58 + random() * 20;
    const size = 4 + random() * 5;
    stone.add(ball(size, 7, 5), place(Math.cos(a) * r, size * 0.8, Math.sin(a) * r, 0, random() * 3, 0, 1.15, 0.9, 1), { color: new Color(0.26, 0.36, 0.1), planar: 0.1 });
  }
  const palace = stone.build();
  const spires = metal.build();
  for (const { x, z, turn, size } of FORTRESSES) {
    add(rock, 'land', place(x, 0, z, 0, turn, 0, size), { cast: false, far: true });
    const top = place(x, height * size, z, 0, turn, 0, size);
    add(palace, 'stone', top, { cast: false, far: true });
    add(spires, 'bronze', top, { cast: false, far: true });
  }
}

function basis(point, side) {
  const z = new Vector3(-point.outward.x * side, 0, -point.outward.z * side);
  const y = new Vector3(0, 1, 0);
  const x = new Vector3().crossVectors(y, z);
  return new Matrix4().makeBasis(x, y, z).setPosition(point.x, point.y, point.z);
}

export function buildStructures(materials, batches) {
  const group = new Group();
  const spinning = [];
  const near = [];

  function add(geometry, kind, matrix, { cast = true, far = false } = {}) {
    const { center, radius } = geometry.boundingSphere;
    const item = batches.add(kind, [geometry], matrix, {
      cast,
      probes: meshProbes(geometry, matrix),
      spot: center.clone().applyMatrix4(matrix),
      radius: radius * matrix.getMaxScaleOnAxis()
    });
    if (!far) near.push({ item, at: new Vector3().setFromMatrixPosition(matrix) });
  }

  buildFortress(add);
  add(buildRock(215, 15, 3, 40, 2, () => 1, 1), 'land', place(0, 0, 0), { cast: false, far: true });

  for (const arch of ARCHES) {
    const { stone, metal } = buildArch(arch);
    const x = new Vector3(arch.outward.x, 0, arch.outward.z);
    const z = new Vector3(arch.tangent.x, 0, arch.tangent.z);
    const matrix = new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(arch.x, 0, arch.z);
    add(stone, 'stone', matrix);
    add(metal, 'bronze', matrix, { cast: false });
  }

  const crowns = [0, 1, 2].map(buildCrown);
  for (const item of PILLARS) {
    const rock = buildRock(item.radius, item.height + 2, 20 + item.index * 3, 20, 10, v => 1.1 - 0.26 * smoothstep(0, 0.4, v) + 0.16 * smoothstep(0.5, 0.9, v));
    add(rock, 'land', place(item.x, -2, item.z));
    const yaw = Math.atan2(item.tangent.x, item.tangent.z) + (item.index % 3) * 0.25;
    const matrix = place(item.x, item.height - 0.2, item.z, 0, yaw, 0, item.radius / 8);
    add(crowns[item.kind].stone, 'stone', matrix);
    if (crowns[item.kind].metal) add(crowns[item.kind].metal, 'bronze', matrix, { cast: false });
  }

  const wheel = buildWheel();
  WHEELS.forEach((item, i) => {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 2.4), item.height);
    const matrix = basis(p, item.side).multiply(place(0, 0, 0, 0, 0, 0, item.radius, item.radius, item.radius * 0.8));
    add(wheel.still, 'stone', matrix, { cast: false });
    const mesh = new Mesh(wheel.spin, materials.bronze);
    const { center, radius } = wheel.spin.boundingSphere;
    const hub = center.clone().applyMatrix4(matrix);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    mesh.name = 'wheel';
    mesh.userData.probes = new Float32Array([hub.x, hub.y, hub.z, radius * matrix.getMaxScaleOnAxis()]);
    mesh.userData.at = new Vector3().setFromMatrixPosition(matrix);
    group.add(mesh);
    spinning.push({ mesh, base: matrix.clone(), speed: i % 2 ? 0.16 : -0.16 });
  });

  const lion = buildLion();
  for (const item of LIONS) {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 7), 1.2);
    add(lion, 'stone', basis(p, item.side));
  }

  const temple = buildTemple();
  for (const item of TEMPLES) {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 1.9), item.height);
    const matrix = basis(p, item.side);
    add(temple.stone, 'stone', matrix);
    add(temple.metal, 'bronze', matrix, { cast: false });
  }

  const dagoba = buildDagoba();
  for (const item of DAGOBAS) {
    const p = hillPoint(item.angle, item.side, item.away);
    const matrix = basis(p, item.side).multiply(place(0, 0.6, 0, 0, 0, 0, item.radius));
    add(dagoba.stone, 'stone', matrix, { cast: false, far: true });
    add(dagoba.metal, 'bronze', matrix, { cast: false });
  }

  const hall = { stone: new GeometryBuilder(), metal: new GeometryBuilder() };
  pavilion(hall.stone, hall.metal, 0, 0, 0, 11, 8, { posts: 5, height: 3.8 });
  pavilion(hall.stone, hall.metal, 9.5, -0.3, 3, 6, 5, { posts: 3, height: 2.8 });
  const hallStone = hall.stone.build();
  const hallMetal = hall.metal.build();
  for (const item of HALLS) {
    const p = hillPoint(item.angle, item.side, item.away);
    const matrix = basis(p, item.side);
    add(hallStone, 'stone', matrix);
    add(hallMetal, 'bronze', matrix, { cast: false });
  }

  const random = createRandom(88);
  const elephant = buildElephant();
  for (const deg of [12, 36, 69, 107, 149, 185, 210, 252, 293, 322]) {
    const side = random() > 0.5 ? 1 : -1;
    const herd = [];
    for (let i = 0; i < 3; i++) {
      const angle = ((deg + (random() - 0.5) * 2.4) * Math.PI) / 180;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.58 + random() * 0.16), -0.9);
      herd.push(place(p.x, p.y, p.z, 0, random() * TAU, 0, i === 2 ? 0.62 : 0.95 + random() * 0.25));
    }
    herd.forEach(matrix => add(elephant, 'stone', matrix, { cast: false, far: true }));
  }

  const turn = new Matrix4();
  let sight = 420;
  return {
    group,
    update(time, focus) {
      for (const { mesh, base, speed } of spinning) {
        mesh.userData.near = mesh.userData.at.distanceTo(focus) < sight;
        if (!mesh.userData.near) continue;
        mesh.matrix.multiplyMatrices(base, turn.makeRotationZ(time * speed));
        mesh.matrixWorld.copy(mesh.matrix);
      }
      for (const { item, at } of near) item.near = at.distanceTo(focus) < sight;
    },
    setQuality(quality) {
      for (const { mesh } of spinning) mesh.receiveShadow = quality !== 'low';
      sight = quality === 'low' ? 300 : quality === 'medium' ? 370 : 430;
    }
  };
}
