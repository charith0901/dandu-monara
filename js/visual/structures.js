import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh,
  OctahedronGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { GeometryBuilder, place } from './builder.js';
import { GATES, GEARS, GUARDIANS, ISLANDS, TEMPLES } from './layout.js';
import { createRandom, fbm3 } from './noise.js';

const TAU = Math.PI * 2;
const STONE = new Color(0.62, 0.66, 0.66);
const PALE = new Color(0.86, 0.86, 0.8);
const CARVED = new Color(1.5, 1.42, 1.22);
const LIMESTONE = new Color(2.1, 1.98, 1.68);
const DARK = new Color(0.34, 0.38, 0.4);
const GOLD = new Color(1.25, 0.82, 0.36);
const AGED = new Color(0.42, 0.62, 0.52);
const AMBER = new Color(1.0, 0.5, 0.14);
const TEAL = new Color(0.08, 0.95, 0.85);
const AZURE = new Color(0.16, 0.6, 1.0);
const VIOLET = new Color(0.62, 0.32, 1.0);
const lit = (color, strength) => color.clone().multiplyScalar(strength);

const box = (w, h, d) => new BoxGeometry(w, h, d);
const tube = (a, b, h, n = 12, open = false) => new CylinderGeometry(a, b, h, n, 1, open);
const ring = (r, t, n = 32, m = 6, arc = TAU) => new TorusGeometry(r, t, m, n, arc);

function lump(seed) {
  const g = new SphereGeometry(1, 18, 12);
  const p = g.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm3(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2 + 9, 3);
    const crag = 0.78 + n * 0.5;
    const down = Math.max(0, -v.y);
    const pinch = 1 - 0.42 * down * down;
    v.x *= crag * pinch;
    v.z *= crag * pinch;
    v.y = v.y > 0 ? v.y * 0.1 : v.y * (0.95 + n * 0.7);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function pillar(stone, x, z, y, height, radius, random, intact) {
  stone.add(box(radius * 2.7, radius * 0.9, radius * 2.7), place(x, y + radius * 0.45, z), { color: STONE, planar: 1.1 });
  stone.add(tube(radius * 0.82, radius, height, 8), place(x, y + height / 2, z, 0, random() * 2, intact ? 0 : (random() - 0.5) * 0.12), { color: PALE, planar: 1.1 });
  if (intact) {
    stone.add(tube(radius * 1.5, radius * 0.85, radius * 0.9, 8), place(x, y + height + radius * 0.4, z), { color: STONE, planar: 1.1 });
    stone.add(box(radius * 3, radius * 0.6, radius * 3), place(x, y + height + radius * 1.1, z), { color: PALE, planar: 1.1 });
  }
}

function buildIsland(kind, r, seed) {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const random = createRandom(seed);
  const glow = [TEAL, AMBER, VIOLET][kind];
  stone.add(lump(seed), place(0, 0, 0, 0, 0, 0, r * 0.98), { color: DARK, uvScale: 3 });
  for (let i = 0; i < 7; i++) {
    const a = random() * TAU;
    const d = r * (0.12 + random() * 0.44);
    const size = r * (0.05 + random() * 0.06);
    stone.add(new OctahedronGeometry(1), place(Math.cos(a) * d, -r * (0.98 - d / r * 0.75), Math.sin(a) * d, (random() - 0.5) * 0.7, 0, (random() - 0.5) * 0.7, size, size * 4, size), { glow: lit(AZURE, 1.7) });
  }
  metal.add(ring(r * 0.8, r * 0.035, 36, 5), place(0, -r * 0.16, 0, Math.PI / 2), { color: GOLD, planar: 1.4 });
  metal.add(ring(r * 0.835, r * 0.014, 36, 4), place(0, -r * 0.16, 0, Math.PI / 2), { glow: lit(glow, 2.6) });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    metal.add(box(r * 0.16, r * 0.24, r * 0.14), place(Math.cos(a) * r * 0.79, -r * 0.16, Math.sin(a) * r * 0.79, 0, -a), { color: AGED, planar: 1.4 });
  }
  const floor = r * 0.07;
  if (kind === 0) {
    [0.62, 0.55, 0.48].forEach((w, i) => stone.add(tube(r * w, r * (w + 0.015), r * 0.07, 28), place(0, floor + r * (0.035 + i * 0.07), 0), { color: i % 2 ? STONE : PALE, planar: 1.1 }));
    const profile = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const w = t < 0.12 ? 0.42 : 0.41 * Math.pow(Math.max(0, 1 - Math.pow((t - 0.12) / 0.9, 2.3)), 0.55);
      profile.push(new Vector2(r * Math.max(0.05, w), r * (0.26 + t * 0.42)));
    }
    stone.add(new LatheGeometry(profile, 24), place(0, 0, 0), { color: PALE, uvScale: 2 });
    metal.add(ring(r * 0.425, r * 0.02, 32, 5), place(0, r * 0.31, 0, Math.PI / 2), { color: GOLD });
    metal.add(ring(r * 0.4, r * 0.01, 32, 4), place(0, r * 0.36, 0, Math.PI / 2), { glow: lit(TEAL, 2.4) });
    metal.add(box(r * 0.18, r * 0.12, r * 0.18), place(0, r * 0.71, 0), { color: GOLD, planar: 1.4 });
    for (let i = 0; i < 6; i++) metal.add(tube(r * (0.075 - i * 0.011), r * (0.088 - i * 0.011), r * 0.05, 10), place(0, r * (0.8 + i * 0.06), 0), { color: i % 2 ? AGED : GOLD });
    metal.add(new OctahedronGeometry(r * 0.055), place(0, r * 1.2, 0, 0, 0, 0, 1, 1.6, 1), { glow: lit(TEAL, 3) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.3;
      const whole = random() > 0.45;
      pillar(stone, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, floor, r * (whole ? 0.34 : 0.1 + random() * 0.18), r * 0.03, random, whole);
    }
  } else if (kind === 1) {
    stone.add(box(r * 1.18, r * 0.08, r * 1.18), place(0, floor + r * 0.03, 0), { color: STONE, planar: 1.1 });
    stone.add(box(r * 1.02, r * 0.08, r * 1.02), place(0, floor + r * 0.1, 0), { color: PALE, planar: 1.1 });
    const deck = floor + r * 0.14;
    const heights = [];
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 4; k++) {
        if ((i === 1 || i === 2) && (k === 1 || k === 2)) continue;
        const whole = i === 0 || k === 3 || random() > 0.55;
        heights.push(whole);
        pillar(stone, (i - 1.5) * r * 0.29, (k - 1.5) * r * 0.29, deck, r * (whole ? 0.52 : 0.12 + random() * 0.25), r * 0.036, random, whole);
      }
    }
    stone.add(box(r * 0.11, r * 0.07, r * 1.02), place(-r * 0.435, deck + r * 0.6, 0), { color: STONE, planar: 1.1 });
    stone.add(box(r * 1.02, r * 0.07, r * 0.11), place(0, deck + r * 0.6, r * 0.435), { color: STONE, planar: 1.1 });
    stone.add(box(r * 0.55, r * 0.06, r * 0.16), place(-r * 0.2, deck + r * 0.67, r * 0.435), { color: PALE, planar: 1.1 });
    metal.add(tube(r * 0.17, r * 0.21, r * 0.09, 8), place(0, deck + r * 0.04, 0), { color: GOLD, planar: 1.4 });
    metal.add(new OctahedronGeometry(r * 0.11), place(0, deck + r * 0.36, 0, 0, 0.4, 0, 1, 2.3, 1), { glow: lit(AMBER, 2.6) });
    metal.add(ring(r * 0.2, r * 0.014, 24, 5), place(0, deck + r * 0.36, 0, 1.2, 0.3), { color: GOLD });
    metal.add(ring(r * 0.25, r * 0.012, 24, 5), place(0, deck + r * 0.36, 0, 1.9, -0.4), { color: GOLD });
  } else {
    stone.add(tube(r * 0.6, r * 0.64, r * 0.1, 10), place(0, floor + r * 0.04, 0), { color: STONE, planar: 1.1 });
    const deck = floor + r * 0.09;
    stone.add(tube(r * 0.62, r * 0.62, r * 0.12, 32).rotateX(Math.PI / 2), place(0, deck + r * 0.52, 0), { color: STONE, planar: 1.1 });
    [0.6, 0.47, 0.34, 0.2].forEach((w, i) => {
      metal.add(ring(r * w, r * 0.024, 36, 5), place(0, deck + r * 0.52, 0, 0, 0, 0, 1, 1, 3.4), { color: i % 2 ? AGED : GOLD });
      if (i < 3) metal.add(ring(r * (w - 0.065), r * 0.011, 36, 4), place(0, deck + r * 0.52, 0, 0, 0, 0, 1, 1, 7), { glow: lit(i === 1 ? TEAL : VIOLET, 2.4) });
    });
    for (const face of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        metal.add(new ConeGeometry(r * 0.035, r * 0.13, 4), place(Math.cos(a) * r * 0.27, deck + r * 0.52 + Math.sin(a) * r * 0.27, face * r * 0.07, 0, 0, a - Math.PI / 2, 1, 1, 0.5), { color: GOLD });
      }
    }
    metal.add(new SphereGeometry(r * 0.1, 12, 8), place(0, deck + r * 0.52, 0), { glow: lit(VIOLET, 2.6) });
    for (const x of [-0.56, 0.56]) pillar(stone, x * r, 0, floor, r * 0.72, r * 0.06, random, true);
  }
  return { stone: stone.build(), metal: metal.build(), glow };
}

function buildGate(radius) {
  const still = new GeometryBuilder();
  const spin = new GeometryBuilder();
  still.add(ring(radius, 2.0, 96, 8), place(0, 0, 0, 0, 0, 0, 1, 1, 0.8), { color: AGED, uvScale: 14 });
  still.add(ring(radius + 1.9, 0.55, 96, 6), place(0, 0, 0, 0, 0, 0, 1, 1, 2.3), { color: GOLD, uvScale: 14 });
  still.add(ring(radius - 1.95, 0.3, 96, 5), place(0, 0, 0), { glow: lit(TEAL, 2.9) });
  for (const z of [-1.62, 1.62]) still.add(ring(radius + 0.15, 0.2, 96, 4), place(0, 0, z), { glow: lit(AZURE, 1.9) });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const major = i % 6 === 0;
    const reach = major ? 9.5 : i % 2 ? 3.4 : 5.4;
    const d = radius + 2 + reach / 2;
    still.add(new ConeGeometry(major ? 2.3 : 1.35, reach, 4), place(Math.cos(a) * d, Math.sin(a) * d, 0, 0, 0, a - Math.PI / 2, 1, 1, 0.42), { color: major ? GOLD : AGED, planar: 0.1 });
    if (major) {
      still.add(box(6.2, 7, 4.6), place(Math.cos(a) * radius, Math.sin(a) * radius, 0, 0, 0, a), { color: GOLD, planar: 0.1 });
      for (const z of [-2.5, 2.5]) {
        still.add(ring(1.7, 0.28, 18, 5), place(Math.cos(a) * radius, Math.sin(a) * radius, z), { color: AGED });
        still.add(new SphereGeometry(1.15, 10, 6), place(Math.cos(a) * radius, Math.sin(a) * radius, z, 0, 0, 0, 1, 1, 0.45), { glow: lit(TEAL, 2.7) });
      }
    }
  }
  spin.add(ring(radius + 5.2, 0.26, 96, 4), place(0, 0, 0), { color: GOLD });
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    spin.add(box(i % 4 ? 0.5 : 1.7, 0.42, 0.7), place(Math.cos(a) * (radius + 5.2), Math.sin(a) * (radius + 5.2), 0, 0, 0, a), { glow: lit(i % 4 ? TEAL : AMBER, i % 4 ? 1.7 : 2.4) });
  }
  return { still: still.build(), spin: spin.build() };
}

function buildGear() {
  const still = new GeometryBuilder();
  const spin = new GeometryBuilder();
  still.add(ring(1.03, 0.06, 48, 6), place(0, 0, -0.05, 0, 0, 0, 1, 1, 2.4), { color: STONE, uvScale: 5 });
  still.add(tube(1.0, 1.0, 0.1, 40).rotateX(Math.PI / 2), place(0, 0, -0.14), { color: new Color(0.16, 0.24, 0.25), planar: 0.9 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    still.add(box(0.2, 0.3, 0.26), place(Math.cos(a) * 1.08, Math.sin(a) * 1.08, -0.06, 0, 0, a), { color: AGED, planar: 0.7 });
  }
  spin.add(ring(0.8, 0.055, 48, 6), place(0, 0, 0), { color: GOLD, uvScale: 5 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    spin.add(box(0.11, 0.09, 0.11), place(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0, 0, 0, a), { color: i % 2 ? GOLD : AGED, planar: 0.7 });
  }
  spin.add(ring(0.7, 0.016, 48, 4), place(0, 0, 0.02), { glow: lit(TEAL, 2.7) });
  spin.add(ring(0.46, 0.04, 36, 6), place(0, 0, 0.02), { color: AGED });
  spin.add(ring(0.39, 0.012, 36, 4), place(0, 0, 0.03), { glow: lit(AMBER, 2.5) });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    spin.add(new ConeGeometry(0.062, 0.24, 4), place(Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0.0, 0, 0, a - Math.PI / 2, 1, 1, 0.6), { color: GOLD, planar: 0.7 });
    if (i % 2 === 0) spin.add(new ConeGeometry(0.075, 0.24, 4), place(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.05, 0, 0, a - Math.PI / 2, 1, 1, 0.5), { color: GOLD, planar: 0.7 });
  }
  spin.add(new SphereGeometry(0.13, 14, 8), place(0, 0, 0.05, 0, 0, 0, 1, 1, 0.7), { glow: lit(TEAL, 2.5) });
  return { still: still.build(), spin: spin.build() };
}

function buildGuardian() {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const rock = { color: CARVED, planar: 0.07 };
  const pale = { color: LIMESTONE, planar: 0.07 };
  const gold = { color: GOLD, planar: 0.07 };
  const aged = { color: AGED, planar: 0.07 };
  stone.add(box(34, 7, 22), place(0, 2, -1), rock);
  stone.add(box(30, 4, 19), place(0, 7, -1), pale);
  metal.add(box(30.6, 0.7, 19.6), place(0, 8.4, -1), { glow: lit(TEAL, 1.6) });
  for (const s of [-1, 1]) {
    stone.add(tube(3.9, 4.6, 14, 9).rotateX(Math.PI / 2), place(s * 7.2, 12.4, 2.5, 0.05, s * 0.22), rock);
    stone.add(tube(3.4, 4.1, 9.5, 8), place(s * 9.2, 7.4, 9, 0.06), pale);
    metal.add(new SphereGeometry(4.1, 12, 8), place(s * 9, 12.8, 9.2), gold);
    metal.add(ring(2.1, 0.34, 18, 5), place(s * 9, 13, 13), { glow: lit(AMBER, 2.2) });
    for (let i = 0; i < 3; i++) {
      metal.add(new SphereGeometry(5.7 - i * 0.7, 12, 6, 0, TAU, 0, Math.PI * 0.52), place(s * (11.6 + i * 0.9), 32.4 - i * 2.4, 0, 0, 0, -s * (0.45 + i * 0.16), 1, 0.8, 1), i % 2 ? aged : gold);
    }
    stone.add(tube(2.5, 3.0, 13, 8), place(s * 13.4, 25, 1.2, -0.16, 0, s * 0.09), rock);
    metal.add(tube(3.15, 3.15, 1.6, 10), place(s * 13.6, 21.4, 1.8, -0.16), gold);
    stone.add(tube(2.2, 2.7, 12.5, 8), place(s * 12, 17.2, 6.2, -1.12, 0, -s * 0.2), pale);
    stone.add(box(4.6, 2.6, 5.6), place(s * 9.7, 17.2, 11.6, 0.1), rock);
    for (let i = 0; i < 4; i++) stone.add(box(0.95, 1.9, 3), place(s * 9.7 + (i - 1.5) * 1.12, 16.6, 14.6, 0.5), pale);
    metal.add(new SphereGeometry(1.3, 12, 7), place(s * 2.15, 43.3, 5.05, 0, 0, s * 0.16, 1.15, 0.62, 0.5), { glow: lit(TEAL, 3.2) });
    stone.add(box(3.6, 0.85, 1.7), place(s * 2.2, 44.6, 5.0, 0, 0, s * 0.2), rock);
    metal.add(ring(1.55, 0.42, 16, 5), place(s * 5.6, 41.6, 0.8, 0, Math.PI / 2), gold);
    metal.add(new SphereGeometry(0.75, 8, 6), place(s * 5.9, 41.6, 0.8), { glow: lit(AMBER, 2.4) });
  }
  stone.add(tube(9.4, 7.2, 18, 10), place(0, 24, 0, 0, 0.3, 0, 1, 1, 0.72), rock);
  metal.add(tube(7.9, 7.9, 2.6, 12), place(0, 16.4, 0, 0, 0, 0, 1, 1, 0.82), gold);
  for (let i = 0; i < 4; i++) metal.add(ring(7.6 - i * 1.1, 0.62, 22, 5, Math.PI), place(0, 33.4 - i * 0.2, 1.2 + i * 1.2, 0.5, 0, Math.PI), i % 2 ? aged : gold);
  metal.add(ring(3.9, 0.6, 26, 6), place(0, 26, 6.4), gold);
  metal.add(ring(2.8, 0.28, 24, 5), place(0, 26, 6.9), { glow: lit(TEAL, 2.6) });
  metal.add(new SphereGeometry(1.9, 14, 9), place(0, 26, 6.6, 0, 0, 0, 1, 1, 0.6), { glow: lit(TEAL, 3) });
  stone.add(tube(3.4, 4.3, 5, 9), place(0, 35.6, 0), rock);
  stone.add(new SphereGeometry(5.6, 16, 12), place(0, 42, 0, 0, 0, 0, 0.94, 1.12, 0.98), pale);
  stone.add(box(6.4, 3.4, 3.6), place(0, 38.2, 3.3, 0.08), rock);
  stone.add(new ConeGeometry(1.05, 3.6, 4), place(0, 42, 5.9, -0.22, 0.78, 0), pale);
  stone.add(box(3.6, 0.5, 0.8), place(0, 39.4, 5.15), { color: DARK });
  metal.add(tube(5.9, 5.7, 1.7, 18), place(0, 46.2, 0), gold);
  [4.9, 3.9, 2.9, 1.9].forEach((w, i) => {
    metal.add(tube(w * 0.84, w, 2.1, 14), place(0, 48 + i * 2.2, 0), i % 2 ? gold : aged);
    metal.add(tube(w * 0.92, w * 0.92, 0.28, 14), place(0, 49.1 + i * 2.2, 0), { glow: lit(AMBER, 1.7) });
  });
  metal.add(new ConeGeometry(1.2, 4.4, 10), place(0, 58, 0), gold);
  for (let i = 0; i < 13; i++) {
    const a = ((i - 6) / 6) * 1.75;
    const x = Math.sin(a);
    const y = Math.cos(a);
    const reach = 17.5;
    metal.add(new ConeGeometry(1.9, reach, 4), place(x * reach * 0.62, 41 + y * reach * 0.62, -4.4, 0, 0, -a, 1, 1, 0.24), i % 2 ? aged : gold);
    metal.add(tube(1.9, 1.9, 0.5, 14).rotateX(Math.PI / 2), place(x * 16, 41 + y * 16, -4.1, 0, 0, -a, 0.9, 1.25, 1), gold);
    metal.add(ring(1.15, 0.24, 16, 4), place(x * 16, 41 + y * 16, -3.7, 0, 0, -a, 0.9, 1.25, 1), { glow: lit(TEAL, 2.4) });
    metal.add(new SphereGeometry(0.62, 8, 6), place(x * 16, 41 + y * 16, -3.8), { glow: lit(AZURE, 2.6) });
  }
  return { stone: stone.build(), metal: metal.build() };
}

function buildTemple() {
  const stone = new GeometryBuilder();
  const metal = new GeometryBuilder();
  const rock = { color: CARVED, planar: 0.09 };
  const pale = { color: LIMESTONE, planar: 0.09 };
  const dark = { color: DARK, planar: 0.09 };
  stone.add(box(27, 2.4, 5.4), place(0, -1, 0.4), rock);
  stone.add(box(24, 1.2, 4.4), place(0, 0.8, 0.4), pale);
  stone.add(box(22, 14, 3), place(0, 7.6, -1.4), dark);
  for (const x of [-9.6, -6.6, -3.7, 3.7, 6.6, 9.6]) {
    stone.add(tube(0.62, 0.78, 11, 8), place(x, 6.9, 1.1), pale);
    stone.add(box(2, 0.9, 2), place(x, 1.8, 1.1), rock);
    stone.add(tube(1.25, 0.65, 1.1, 8), place(x, 12.6, 1.1), rock);
  }
  [[25, 1.5, 4.6, 13.9], [22, 1.1, 4.1, 15.2], [18, 2.6, 3.5, 17], [19.4, 0.9, 4, 18.7], [12.5, 2.5, 3, 20.3], [13.8, 0.8, 3.4, 21.9]].forEach(([w, h, d, y], i) => stone.add(box(w, h, d), place(0, y, -0.4), i % 2 ? pale : rock));
  metal.add(new LatheGeometry([new Vector2(2.6, 0), new Vector2(2.4, 1.7), new Vector2(1.1, 3), new Vector2(0.4, 4.4), new Vector2(0.05, 6)], 14), place(0, 22.2, -0.6), { color: GOLD, uvScale: 2 });
  metal.add(box(4.6, 7.4, 0.4), place(0, 5, 0.26), { glow: lit(AMBER, 1.55) });
  metal.add(tube(2.3, 2.3, 0.4, 20).rotateX(Math.PI / 2), place(0, 8.7, 0.26), { glow: lit(AMBER, 1.55) });
  for (let i = 0; i < 3; i++) metal.add(ring(2.7 + i * 0.75, 0.32, 24, 5, Math.PI), place(0, 8.7, 0.7 - i * 0.12), { color: i % 2 ? AGED : GOLD });
  for (const s of [-1, 1]) {
    stone.add(box(0.8, 7.6, 1.4), place(s * 2.75, 5, 0.5), pale);
    for (const [x, y, w, h] of [[5.15, 6.4, 1.1, 3.6], [8.1, 6.4, 1.1, 3.6], [3.4, 17, 0.9, 1.3], [6.4, 17, 0.9, 1.3]]) {
      metal.add(box(w, h, 0.3), place(s * x, y, y > 10 ? 1.4 : 0.2), { glow: lit(AMBER, 1.35) });
    }
    metal.add(new SphereGeometry(0.5, 8, 6), place(s * 11.6, 3.6, 2.2), { glow: lit(AMBER, 2.8) });
    stone.add(tube(0.35, 0.6, 2.4, 6), place(s * 11.6, 2, 2.2), rock);
  }
  for (let i = 0; i < 7; i++) stone.add(box(7.6, 0.8, 1.1), place(0, -0.2 - i * 0.8, 3.2 + i * 0.35), i % 2 ? rock : pale);
  metal.add(box(18.4, 0.25, 0.3), place(0, 15.75, 1.75), { glow: lit(TEAL, 2) });
  return { stone: stone.build(), metal: metal.build() };
}

function basis(point, side) {
  const z = new Vector3(-point.outward.x * side, 0, -point.outward.z * side);
  const y = new Vector3(0, 1, 0);
  const x = new Vector3().crossVectors(y, z);
  return new Matrix4().makeBasis(x, y, z).setPosition(point.x, point.y, point.z);
}

export function buildStructures(materials, field) {
  const group = new Group();
  const spinning = [];

  function add(geometry, material, matrix, cast = true) {
    const mesh = new Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.userData.cast = cast;
    group.add(mesh);
    return mesh;
  }

  function spin(geometry, matrix, speed) {
    const mesh = add(geometry, materials.bronze, matrix, false);
    spinning.push({ mesh, base: matrix.clone(), speed });
  }

  for (const gate of GATES) {
    const { still, spin: rotor } = buildGate(gate.radius);
    const x = new Vector3(gate.outward.x, 0, gate.outward.z);
    const z = new Vector3(-gate.tangent.x, 0, -gate.tangent.z);
    const y = new Vector3().crossVectors(z, x);
    const matrix = new Matrix4().makeBasis(x, y, z).setPosition(gate.x, gate.y, gate.z);
    add(still, materials.bronze, matrix);
    spin(rotor, matrix, 0.12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const p = new Vector3(Math.cos(a) * gate.radius, Math.sin(a) * gate.radius, 0).applyMatrix4(matrix);
      field.add(p.x, p.y, p.z, TEAL, 27, 0.55);
    }
  }

  const islandCache = new Map();
  for (const island of ISLANDS) {
    if (!islandCache.has(island.kind)) islandCache.set(island.kind, buildIsland(island.kind, 1, 51 + island.kind * 7));
    const { stone, metal } = islandCache.get(island.kind);
    const yaw = Math.atan2(-island.tangent.x, -island.tangent.z) + (island.index % 3) * 0.2 - 0.2;
    const matrix = place(island.x, island.y, island.z, 0, yaw, 0, island.radius);
    add(stone, materials.stone, matrix);
    add(metal, materials.bronze, matrix);
  }

  const gear = buildGear();
  GEARS.forEach((item, i) => {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 2.4), item.height);
    const matrix = basis(p, item.side).multiply(place(0, 0, 0, 0, 0, 0, item.radius, item.radius, item.radius * 0.8));
    add(gear.still, materials.bronze, matrix, false);
    spin(gear.spin, matrix, i % 2 ? 0.16 : -0.16);
    field.add(p.x - p.outward.x * item.side * 5, p.y, p.z - p.outward.z * item.side * 5, TEAL, item.radius * 2.1, 0.75);
  });

  const guardian = buildGuardian();
  for (const item of GUARDIANS) {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 12.5), 0.5);
    const matrix = basis(p, item.side).multiply(place(0, 0, 0, 0, 0, 0, 1.12));
    add(guardian.stone, materials.stone, matrix);
    add(guardian.metal, materials.bronze, matrix);
    for (const [x, y, z, color, reach, strength] of [[0, 50, 2, TEAL, 34, 0.7], [0, 28, 12, TEAL, 24, 0.8], [0, 5, 14, AMBER, 30, 0.8]]) {
      const v = new Vector3(x, y, z).applyMatrix4(matrix);
      field.add(v.x, v.y, v.z, color, reach, strength);
    }
  }

  const temple = buildTemple();
  for (const item of TEMPLES) {
    const p = pointOnPath(item.angle, item.side * (halfWidth(item.angle) + 1.9), item.height);
    const matrix = basis(p, item.side);
    add(temple.stone, materials.stone, matrix);
    add(temple.metal, materials.bronze, matrix, false);
    for (const [x, y, reach] of [[0, 6, 30], [-11, 3, 18], [11, 3, 18], [0, -9, 20]]) {
      const v = new Vector3(x, y, 7).applyMatrix4(matrix);
      field.add(v.x, v.y, v.z, AMBER, reach, 0.85);
    }
  }

  const turn = new Matrix4();
  return {
    group,
    update(time) {
      for (const item of spinning) {
        item.mesh.matrix.multiplyMatrices(item.base, turn.makeRotationZ(time * item.speed));
        item.mesh.matrixWorldNeedsUpdate = true;
      }
    },
    setQuality(quality) {
      group.children.forEach(mesh => {
        mesh.castShadow = mesh.userData.cast && quality !== 'low';
      });
    }
  };
}
