import {
  BufferGeometry, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4,
  OctahedronGeometry, Quaternion, SphereGeometry, Vector3
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { GeometryBuilder, place } from './builder.js';
import { createRandom, noise3 } from './noise.js';
import { FALLS, GUARDIANS, ISLANDS, TEMPLES, GEARS } from './layout.js';
import { CHUNKS, bankHeight, chunkOf, rimHeight, wallPoint } from './terrain.js';

const TAU = Math.PI * 2;
const DENSITY = { low: 0.42, medium: 0.72, high: 1 };
const CELL = {
  cluster: [0.01, 0.51, 0.48, 0.48],
  frond: [0.51, 0.505, 0.48, 0.485],
  fern: [0.01, 0.005, 0.48, 0.48],
  bark: [0.52, 0.02, 0.19, 0.46],
  vine: [0.77, 0.005, 0.22, 0.49]
};
const REACH = { broad: 400, palm: 400, vines: 260, bracket: 270, fern: 190, bloom: 215, lotus: 200 };
const REACH_SCALE = { low: 0.72, medium: 0.88, high: 1 };
const none = new Color(0, 0, 0);
const up = new Vector3(0, 1, 0);

const PALETTES = [
  [0x19f0d0, 0x2aa8ff, 0x7dffb0],
  [0xb05cff, 0x3fd8ff, 0xff5fc8],
  [0x35ffc2, 0xffb03a, 0x2fc4ff],
  [0xff5a9e, 0x8a7bff, 0x2ff0e0]
].map(list => list.map(hex => new Color(hex)));

function barkUv(source) {
  const uv = source.attributes.uv;
  const [u, v, w, h] = CELL.bark;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + (uv.getX(i) % 1.0001) * w, v + (uv.getY(i) % 1.0001) * h);
  return source;
}

function card(builder, origin, along, across, length, width, cell, { bend = 0, segments = 1, color, glow = none, tipGlow = glow, soft = null }) {
  const [cu, cv, cw, ch] = CELL[cell];
  const direction = along.clone().normalize();
  const side = across.clone().normalize();
  const face = new Vector3().crossVectors(side, direction).normalize();
  const p = origin.clone();
  const base = builder.vertexCount;
  const n = new Vector3();
  const q = new Vector3();
  const shade = new Color();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    for (const s of [-1, 1]) {
      q.copy(p).addScaledVector(side, s * width * 0.5);
      if (soft) n.copy(q).sub(soft).normalize().addScaledVector(up, 0.35).normalize();
      else n.copy(face);
      shade.copy(color).multiplyScalar(0.6 + 0.55 * t);
      builder.vertex(q, n, [cu + (s * 0.5 + 0.5) * cw, cv + t * ch], shade, i === segments ? tipGlow : glow);
    }
    direction.y -= bend / segments;
    direction.normalize();
    face.crossVectors(side, direction).normalize();
    p.addScaledVector(direction, length / segments);
  }
  for (let i = 0; i < segments; i++) {
    const a = base + i * 2;
    builder.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
}

function limb(builder, from, to, r0, r1, sides, color, glow = none) {
  const axis = to.clone().sub(from);
  const length = axis.length();
  const matrix = new Matrix4().compose(
    from.clone().addScaledVector(axis, 0.5),
    new Quaternion().setFromUnitVectors(up, axis.normalize()),
    new Vector3(1, 1, 1)
  );
  builder.add(barkUv(new CylinderGeometry(r1, r0, length, sides, 1, true)), matrix, { color, glow });
}

function buildBroadTree(random) {
  const b = new GeometryBuilder();
  const bark = new Color(0.42, 0.44, 0.42);
  const leaf = new Color(0.34, 0.6, 0.4);
  const points = [new Vector3(0, -1, 0), new Vector3(0.5, 3.6, 0.3), new Vector3(-0.3, 7.4, 0.7), new Vector3(0.4, 10.4, 0)];
  const radii = [1.0, 0.56, 0.44, 0.26];
  for (let i = 0; i < 3; i++) limb(b, points[i], points[i + 1], radii[i], radii[i + 1], 6, bark);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    limb(b, new Vector3(Math.cos(a) * 2, -1, Math.sin(a) * 2), new Vector3(Math.cos(a) * 0.3, 2.1, Math.sin(a) * 0.3), 0.32, 0.18, 4, bark);
  }
  const crowns = [
    [new Vector3(0.4, 11.4, 0), 4.6, 7],
    [new Vector3(3.3, 9.2, 1.4), 3.6, 5],
    [new Vector3(-3.2, 8.7, -0.8), 3.7, 5],
    [new Vector3(-0.4, 8.8, 3.4), 3.3, 4],
    [new Vector3(0.7, 9.4, -3.3), 3.4, 4]
  ];
  for (const [centre, radius, count] of crowns) {
    limb(b, points[2], centre, 0.24, 0.1, 4, bark);
    const soft = centre.clone();
    soft.y -= radius * 0.8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + random();
      const tilt = i % 3 === 0 ? 0.95 : 0.22 + random() * 0.4;
      const along = new Vector3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
      const across = new Vector3(-Math.sin(a), (random() - 0.5) * 0.6, Math.cos(a));
      const origin = centre.clone().addScaledVector(along, -radius * 0.72);
      const lit = new Color(0.03, 0.03, 0.03);
      card(b, origin, along, across, radius * 1.9, radius * 1.7, 'cluster', { bend: 0.45, segments: 2, color: leaf, glow: lit, tipGlow: new Color(0.1, 0.1, 0.1), soft });
    }
  }
  for (let i = 0; i < 7; i++) {
    const a = random() * TAU;
    const r = 2 + random() * 3.4;
    b.add(barkUv(new OctahedronGeometry(0.17)), place(Math.cos(a) * r, 6.2 + random() * 2.2, Math.sin(a) * r, 0, 0, 0, 1, 1.7, 1), { glow: new Color(2.4, 2.4, 2.4) });
  }
  return b.build();
}

function buildPalm(random) {
  const b = new GeometryBuilder();
  const bark = new Color(0.4, 0.4, 0.36);
  const leaf = new Color(0.34, 0.66, 0.44);
  const points = [new Vector3(0, -1, 0), new Vector3(0.9, 4, 0), new Vector3(1.4, 8.4, 0.2), new Vector3(1.3, 12, 0.4)];
  for (let i = 0; i < 3; i++) limb(b, points[i], points[i + 1], 0.46 - i * 0.09, 0.37 - i * 0.09, 6, bark);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + random() * 0.3;
    const rise = 0.3 + (i % 3) * 0.32;
    const along = new Vector3(Math.cos(a), rise, Math.sin(a));
    const across = new Vector3(-Math.sin(a), 0, Math.cos(a));
    card(b, points[3], along, across, 6 + random() * 1.4, 2.7, 'frond', {
      bend: 1.35, segments: 4, color: leaf, glow: new Color(0.025, 0.025, 0.025), tipGlow: new Color(0.2, 0.2, 0.2)
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    b.add(barkUv(new SphereGeometry(0.27, 6, 4)), place(1.3 + Math.cos(a) * 0.6, 11.3, 0.4 + Math.sin(a) * 0.6), { glow: new Color(1.8, 1.8, 1.8) });
  }
  return b.build();
}

function buildFern(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.3, 0.62, 0.44);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + random() * 0.4;
    const along = new Vector3(Math.cos(a) * 0.85, 1, Math.sin(a) * 0.85);
    card(b, new Vector3(0, -0.2, 0), along, new Vector3(-Math.sin(a), 0, Math.cos(a)), 3.1, 2.9, i % 2 ? 'fern' : 'frond', {
      bend: 1.0, segments: 2, color: leaf, glow: new Color(0.02, 0.02, 0.02), tipGlow: new Color(0.16, 0.16, 0.16)
    });
  }
  return b.build();
}

function buildBloom(random) {
  const b = new GeometryBuilder();
  const stem = new Color(0.3, 0.5, 0.44);
  const petal = new Color(0.55, 0.75, 0.8);
  const heads = [[0, 3.6, 0, 0.62], [1.1, 2.5, 0.5, 0.46], [-0.8, 2.1, 0.9, 0.42], [-0.3, 1.6, -1.1, 0.36]];
  for (const [x, y, z, r] of heads) {
    limb(b, new Vector3(x * 0.2, -0.3, z * 0.2), new Vector3(x, y, z), 0.1, 0.05, 4, stem, new Color(0.05, 0.05, 0.05));
    b.add(barkUv(new SphereGeometry(r * 0.62, 7, 5)), place(x, y + r * 0.4, z, 0, 0, 0, 1, 1.35, 1), { glow: new Color(2.3, 2.3, 2.3) });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + random();
      const along = new Vector3(Math.cos(a) * 0.9, 1, Math.sin(a) * 0.9);
      card(b, new Vector3(x, y, z), along, new Vector3(-Math.sin(a), 0, Math.cos(a)), r * 2.5, r * 1.1, 'bark', {
        bend: 0.8, segments: 2, color: petal, glow: new Color(0.5, 0.5, 0.5), tipGlow: new Color(0.16, 0.16, 0.16)
      });
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.5;
    card(b, new Vector3(0, -0.3, 0), new Vector3(Math.cos(a), 0.6, Math.sin(a)), new Vector3(-Math.sin(a), 0, Math.cos(a)), 2.3, 1.7, 'fern', {
      bend: 0.8, segments: 2, color: new Color(0.45, 0.85, 0.7), glow: new Color(0.08, 0.08, 0.08)
    });
  }
  return b.build();
}

function buildBracket(random) {
  const b = new GeometryBuilder();
  const cap = new Color(0.5, 0.62, 0.66);
  for (let i = 0; i < 6; i++) {
    const r = 1.9 - i * 0.22 + random() * 0.3;
    const x = (random() - 0.5) * 4.4;
    const y = (i - 2.5) * 1.15;
    b.add(barkUv(new SphereGeometry(r, 9, 3, 0, TAU, 0, Math.PI / 2)), place(x, y, 0.1, 0.1, random() * 3, 0, 1, 0.38, 1), { color: cap, glow: new Color(0.1, 0.1, 0.1) });
    b.add(barkUv(new CylinderGeometry(r * 0.98, r * 0.3, 0.34, 9, 1, true)), place(x, y - 0.13, 0.1), { color: cap, glow: new Color(1.5, 1.5, 1.5) });
  }
  return b.build();
}

function buildVines(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.3, 0.6, 0.4);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.15 + (random() - 0.5) * 0.5;
    const z = random() * 1.1;
    const length = 7 + random() * 8;
    card(b, new Vector3(x, 0, z), new Vector3(0, -1, 0.02), new Vector3(1, 0, (random() - 0.5) * 0.9), length, 1.5, 'vine', {
      segments: 2, color: leaf, glow: new Color(0.02, 0.02, 0.02), tipGlow: new Color(0.13, 0.13, 0.13)
    });
    for (let k = 0; k < 2; k++) {
      b.add(barkUv(new OctahedronGeometry(0.15)), place(x, -length * (0.55 + k * 0.42), z + 0.1, 0, 0, 0, 1, 1.9, 1), { glow: new Color(2.4, 2.4, 2.4) });
    }
  }
  return b.build();
}

function buildLotus() {
  const b = new GeometryBuilder();
  const petal = new Color(0.8, 0.8, 0.85);
  for (const [count, tilt, length, y] of [[8, 0.35, 1.9, 0.12], [6, 0.95, 1.6, 0.2]]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + tilt;
      const along = new Vector3(Math.cos(a), tilt, Math.sin(a));
      card(b, new Vector3(0, y, 0), along, new Vector3(-Math.sin(a), 0, Math.cos(a)), length, 0.75, 'bark', {
        bend: -0.7, segments: 2, color: petal, glow: new Color(0.65, 0.65, 0.65), tipGlow: new Color(0.25, 0.25, 0.25)
      });
    }
  }
  b.add(barkUv(new SphereGeometry(0.4, 7, 5)), place(0, 0.55, 0), { glow: new Color(2.6, 2.6, 2.6) });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2;
    b.add(barkUv(new CylinderGeometry(1.5, 1.5, 0.06, 9)), place(Math.cos(a) * 2.8, 0.1, Math.sin(a) * 2.8), { color: new Color(0.14, 0.4, 0.28), glow: new Color(0.05, 0.05, 0.05) });
  }
  return b.build();
}

function near(list, angle, side, metres) {
  return list.some(item => {
    if (item.side !== undefined && item.side !== side) return false;
    const d = Math.abs(angle - item.angle);
    return Math.min(d, TAU - d) * 440 < metres;
  });
}

export function plantFlora(material, field) {
  const random = createRandom(4242);
  const kinds = {
    broad: { geometry: buildBroadTree(random), shadow: true },
    palm: { geometry: buildPalm(random), shadow: true },
    fern: { geometry: buildFern(random) },
    bloom: { geometry: buildBloom(random) },
    bracket: { geometry: buildBracket(random) },
    vines: { geometry: buildVines(random) },
    lotus: { geometry: buildLotus() }
  };
  const store = {};
  for (const kind of Object.keys(kinds)) store[kind] = Array.from({ length: CHUNKS }, () => []);

  const quaternion = new Quaternion();
  const turn = new Quaternion();
  const lean = new Vector3();
  const forward = new Vector3();

  function palette(angle) {
    const zone = noise3(Math.cos(angle) * 5 + 9, 0.5, Math.sin(angle) * 5 + 9);
    const list = PALETTES[Math.min(3, Math.floor(zone * 4.6))] || PALETTES[0];
    const roll = random();
    return list[roll < 0.6 ? 0 : roll < 0.88 ? 1 : 2];
  }

  function put(kind, angle, p, size, tint, tilt = null, yaw = random() * TAU) {
    quaternion.setFromAxisAngle(up, yaw);
    if (tilt) {
      turn.setFromUnitVectors(up, lean.copy(tilt).normalize());
      quaternion.premultiply(turn);
    }
    const scale = new Vector3(size * (0.9 + random() * 0.2), size * (0.88 + random() * 0.3), size * (0.9 + random() * 0.2));
    store[kind][chunkOf(angle)].push({ matrix: new Matrix4().compose(new Vector3(p.x, p.y, p.z), quaternion, scale), tint });
  }

  for (let c = 0; c < CHUNKS; c++) {
    const pick = () => ((c + random()) / CHUNKS) * TAU;
    for (let i = 0; i < 12; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 11) || near(GUARDIANS, angle, side, 22) || near(TEMPLES, angle, side, 15)) continue;
      const t = 0.8 + random() * 0.24;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side) - 0.4);
      const tilt = new Vector3(-p.outward.x * side * 0.16, 1, -p.outward.z * side * 0.16);
      put(random() < 0.6 ? 'broad' : 'palm', angle, p, 0.8 + random() * 0.75, palette(angle), tilt);
    }
    for (let i = 0; i < 16; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 11) || near(GUARDIANS, angle, side, 25) || near(TEMPLES, angle, side, 16) || near(GEARS, angle, side, 18)) continue;
      const y = 14 + random() * 92;
      const p = wallPoint(angle, side, y, 0.6);
      const tilt = new Vector3(-p.outward.x * side * 0.75, 1, -p.outward.z * side * 0.75);
      put(random() < 0.5 ? 'broad' : 'palm', angle, p, 0.5 + random() * 0.5, palette(angle), tilt);
    }
    for (let i = 0; i < 22; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 9)) continue;
      const rim = rimHeight(angle, side);
      const p = wallPoint(angle, side, rim, 1 + random() * 12);
      p.y = rim + 0.5;
      put(random() < 0.72 ? 'broad' : 'palm', angle, p, 0.95 + random() * 0.95, palette(angle));
    }
    for (let i = 0; i < 34; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      const t = 0.42 + random() * 0.55;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side) - 0.1);
      put('fern', angle, p, 0.8 + random() * 1.1, palette(angle));
    }
    for (let i = 0; i < 26; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 11) || near(TEMPLES, angle, side, 14) || near(GUARDIANS, angle, side, 24)) continue;
      const p = wallPoint(angle, side, 8 + random() * 100, 0.3);
      put('fern', angle, p, 1.1 + random() * 1.3, palette(angle), new Vector3(-p.outward.x * side, 0.8, -p.outward.z * side));
    }
    const groves = 3;
    for (let g = 0; g < groves; g++) {
      const middle = ((c + (g + random()) / groves) / CHUNKS) * TAU;
      const side = (g + c) % 2 ? 1 : -1;
      const tint = palette(middle);
      for (let i = 0; i < 6; i++) {
        const angle = middle + (random() - 0.5) * 0.032;
        const t = 0.34 + random() * 0.5;
        const p = pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side) - 0.1);
        put('bloom', angle, p, 0.8 + random() * 1.0, tint);
      }
      const p = pointOnPath(middle, side * halfWidth(middle) * 0.88, 3);
      field.add(p.x, 3.5, p.z, tint, 23, 1.15);
    }
    for (let i = 0; i < 9; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 11) || near(TEMPLES, angle, side, 15) || near(GUARDIANS, angle, side, 22) || near(GEARS, angle, side, 18)) continue;
      const p = wallPoint(angle, side, 9 + random() * 88, -0.2);
      forward.set(-p.outward.x * side, 0, -p.outward.z * side);
      const tint = palette(angle);
      put('bracket', angle, p, 0.75 + random() * 0.9, tint, null, Math.atan2(forward.x, forward.z));
      field.add(p.x + forward.x * 1.5, p.y - 1, p.z + forward.z * 1.5, tint, 17, 1.2);
    }
    for (let i = 0; i < 12; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (near(FALLS, angle, side, 11) || near(GUARDIANS, angle, side, 26) || near(TEMPLES, angle, side, 16) || near(GEARS, angle, side, 18)) continue;
      const p = wallPoint(angle, side, 32 + random() * 88, -1.1);
      put('vines', angle, p, 0.9 + random() * 1.1, palette(angle), null, Math.atan2(-p.outward.x * side, -p.outward.z * side));
    }
    for (let i = 0; i < 7; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.3 + random() * 0.38), 0.05);
      const tint = palette(angle);
      put('lotus', angle, p, 0.8 + random() * 0.9, tint);
      field.add(p.x, 1.5, p.z, tint, 12, 0.6);
    }
  }

  for (const island of ISLANDS) {
    const tint = palette(island.angle);
    for (let i = 0; i < 9; i++) {
      const a = random() * TAU;
      const r = island.radius * (0.74 + random() * 0.14);
      const p = { x: island.x + Math.cos(a) * r, y: island.y + island.radius * 0.03, z: island.z + Math.sin(a) * r };
      put(i < 2 ? 'palm' : i < 6 ? 'fern' : 'bloom', island.angle, p, i < 2 ? 0.42 : 0.7, tint);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + random();
      const r = island.radius * 0.84;
      const p = { x: island.x + Math.cos(a) * r, y: island.y - island.radius * 0.1, z: island.z + Math.sin(a) * r };
      put('vines', island.angle, p, 0.62, tint, null, Math.PI / 2 - a);
    }
  }

  const group = new Group();
  const meshes = [];
  for (const [kind, { geometry, shadow }] of Object.entries(kinds)) {
    for (let c = 0; c < CHUNKS; c++) {
      const list = store[kind][c];
      if (!list.length) continue;
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      const shared = new BufferGeometry();
      for (const name of Object.keys(geometry.attributes)) shared.setAttribute(name, geometry.attributes[name]);
      shared.setIndex(geometry.index);
      const tints = new Float32Array(list.length * 3);
      const mesh = new InstancedMesh(shared, material, list.length);
      list.forEach((item, i) => {
        mesh.setMatrixAt(i, item.matrix);
        item.tint.toArray(tints, i * 3);
      });
      shared.setAttribute('tint', new InstancedBufferAttribute(tints, 3));
      shared.boundingSphere = geometry.boundingSphere;
      mesh.computeBoundingSphere();
      mesh.userData.reach = REACH[kind];
      mesh.castShadow = false;
      mesh.receiveShadow = Boolean(shadow);
      mesh.userData.full = list.length;
      mesh.userData.shadow = Boolean(shadow);
      mesh.name = `${kind}-${c}`;
      meshes.push(mesh);
      group.add(mesh);
    }
  }

  let scale = 1;
  let shadows = false;

  return {
    group,
    update(focus) {
      for (const mesh of meshes) {
        const sphere = mesh.boundingSphere;
        const distance = sphere.center.distanceTo(focus) - sphere.radius;
        const { reach, full, density } = mesh.userData;
        mesh.visible = distance < reach * scale * 0.72;
        const thin = distance > 130 * scale ? 0.6 : 1;
        mesh.count = Math.max(1, Math.round(full * density * thin));
        mesh.castShadow = shadows && mesh.userData.shadow && distance < 12;
      }
    },
    setQuality(quality) {
      const density = DENSITY[quality] ?? 0.72;
      scale = REACH_SCALE[quality] ?? 0.88;
      shadows = quality === 'high';
      for (const mesh of meshes) mesh.userData.density = density;
    },
    dispose() {
      meshes.forEach(mesh => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
    }
  };
}
