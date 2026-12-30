import {
  BufferGeometry, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4,
  OctahedronGeometry, Quaternion, SphereGeometry, Vector3
} from 'three';
import { halfWidth, pointOnPath } from '../shared/canyon.js';
import { GeometryBuilder, place } from './builder.js';
import { createRandom } from './noise.js';
import { gatherProbes } from './sightline.js';
import { DAGOBAS, FALLS, HALLS, LIONS, PILLARS, TEMPLES, WHEELS } from './layout.js';
import { arcTo, bankHeight, CHUNKS, chunkOf, hillPoint, paddyAmount, rimHeight, wallPoint } from './terrain.js';

const TAU = Math.PI * 2;
const DENSITY = { low: 0.42, medium: 0.72, high: 1 };
const CELL = {
  cluster: [0.01, 0.51, 0.48, 0.48],
  frond: [0.51, 0.505, 0.48, 0.485],
  fern: [0.01, 0.005, 0.48, 0.48],
  bark: [0.52, 0.02, 0.19, 0.46],
  vine: [0.77, 0.005, 0.22, 0.49]
};
const REACH = { broad: 330, coconut: 330, palmyra: 330, shrub: 210, fern: 170, flower: 200, vines: 190, lotus: 170, rice: 150 };
const REACH_SCALE = { low: 0.7, medium: 0.88, high: 1 };
const none = new Color(0, 0, 0);
const up = new Vector3(0, 1, 0);

const BLOSSOM = [0xff6f8f, 0xffd24a, 0xfff2dc, 0xf0452c].map(hex => new Color(hex));
const FRUIT = [0xf08a1c, 0xd8b23a].map(hex => new Color(hex));
const LILY = [0xe8a7d8, 0x9a7cf0, 0xfff0f4].map(hex => new Color(hex));
const MARK = new Color(0.001, 0, 0);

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
  const bark = new Color(0.62, 0.50, 0.40);
  const leaf = new Color(0.50, 0.66, 0.26);
  const points = [new Vector3(0, -1, 0), new Vector3(0.5, 3.4, 0.3), new Vector3(-0.3, 6.4, 0.7)];
  const radii = [1.0, 0.6, 0.42];
  for (let i = 0; i < 2; i++) limb(b, points[i], points[i + 1], radii[i], radii[i + 1], 6, bark);
  const crowns = [
    [new Vector3(0.4, 9.6, 0), 4.6, 6],
    [new Vector3(3.8, 7.9, 1.4), 3.5, 4],
    [new Vector3(-3.8, 7.7, -0.8), 3.6, 4],
    [new Vector3(-0.4, 7.6, 3.8), 3.3, 4],
    [new Vector3(0.7, 8.0, -3.8), 3.4, 4]
  ];
  for (const [centre, radius, count] of crowns) {
    limb(b, points[2], centre, 0.26, 0.1, 4, bark);
    const soft = centre.clone();
    soft.y -= radius * 0.8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + random();
      const tilt = i % 3 === 0 ? 0.95 : 0.22 + random() * 0.4;
      const along = new Vector3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
      const across = new Vector3(-Math.sin(a), (random() - 0.5) * 0.6, Math.cos(a));
      card(b, centre.clone().addScaledVector(along, -radius * 0.72), along, across, radius * 1.9, radius * 1.7, 'cluster', { bend: 0.45, segments: 2, color: leaf, soft });
    }
  }
  return b.build();
}

function buildCoconut(random) {
  const b = new GeometryBuilder();
  const bark = new Color(0.82, 0.68, 0.54);
  const leaf = new Color(0.56, 0.74, 0.26);
  const points = [new Vector3(0, -1, 0), new Vector3(1.0, 3.4, 0), new Vector3(1.7, 8.2, 0.2), new Vector3(1.8, 13.4, 0.4)];
  for (let i = 0; i < 3; i++) limb(b, points[i], points[i + 1], 0.42 - i * 0.08, 0.34 - i * 0.07, 6, bark);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + random() * 0.3;
    const rise = [0.95, 0.35, -0.05][i % 3];
    card(b, points[3], new Vector3(Math.cos(a), rise, Math.sin(a)), new Vector3(-Math.sin(a), 0, Math.cos(a)), 5.6 + random() * 1.2, 2.3, 'frond', {
      bend: 1.55, segments: 4, color: leaf
    });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    b.add(barkUv(new SphereGeometry(0.34, 6, 5)), place(1.8 + Math.cos(a) * 0.55, 12.8 - (i % 2) * 0.35, 0.4 + Math.sin(a) * 0.55), { color: new Color(1.6, 1.6, 1.6), glow: MARK });
  }
  return b.build();
}

function buildPalmyra(random) {
  const b = new GeometryBuilder();
  const bark = new Color(0.46, 0.38, 0.32);
  const leaf = new Color(0.46, 0.60, 0.30);
  limb(b, new Vector3(0, -1, 0), new Vector3(0.2, 6, 0), 0.52, 0.42, 7, bark);
  limb(b, new Vector3(0.2, 6, 0), new Vector3(0.1, 12.6, 0), 0.42, 0.36, 7, bark);
  const top = new Vector3(0.1, 13, 0);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996;
    const e = 1.35 - (i / 16) * 2.0;
    const along = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const across = new Vector3(-Math.sin(a), 0.3 * (random() - 0.5), Math.cos(a));
    card(b, top.clone().addScaledVector(along, 0.8), along, across, 2.7, 3.1, 'fern', { bend: 0.35, segments: 1, color: leaf });
  }
  return b.build();
}

function buildShrub(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.44, 0.60, 0.22);
  const soft = new Vector3(0, -0.8, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + random() * 0.5;
    const tilt = i % 2 ? 1.0 : 0.35;
    const along = new Vector3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
    card(b, new Vector3(0, 0.5, 0), along, new Vector3(-Math.sin(a), 0, Math.cos(a)), 2.4, 2.8, 'cluster', { bend: 0.5, segments: 1, color: leaf, soft });
  }
  return b.build();
}

function buildFern(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.46, 0.64, 0.22);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + random() * 0.4;
    card(b, new Vector3(0, -0.2, 0), new Vector3(Math.cos(a) * 0.85, 1, Math.sin(a) * 0.85), new Vector3(-Math.sin(a), 0, Math.cos(a)), 3.0, 2.7, i % 2 ? 'fern' : 'frond', { bend: 1.0, segments: 2, color: leaf });
  }
  return b.build();
}

function buildFlower(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.44, 0.62, 0.24);
  const soft = new Vector3(0, -0.6, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + random() * 0.5;
    const tilt = i % 2 ? 1.05 : 0.4;
    const along = new Vector3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
    card(b, new Vector3(0, 0.6, 0), along, new Vector3(-Math.sin(a), 0, Math.cos(a)), 2.2, 2.4, 'cluster', { bend: 0.4, segments: 1, color: leaf, soft });
  }
  for (let i = 0; i < 15; i++) {
    const a = random() * TAU;
    const e = random() * 1.4;
    const r = 2.0 + random() * 0.4;
    const x = Math.cos(a) * Math.cos(e) * r;
    const y = 0.7 + Math.sin(e) * r;
    const z = Math.sin(a) * Math.cos(e) * r;
    b.add(barkUv(new OctahedronGeometry(0.24)), place(x, y, z, a, e, 0, 1.25, 0.6, 1.25), { color: new Color(2.1, 2.1, 2.1), glow: MARK });
  }
  return b.build();
}

function buildVines(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.44, 0.60, 0.24);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.05 + (random() - 0.5) * 0.5;
    card(b, new Vector3(x, 0, random() * 1.1), new Vector3(0, -1, 0.02), new Vector3(1, 0, (random() - 0.5) * 0.9), 5 + random() * 7, 1.6, 'vine', { segments: 2, color: leaf });
  }
  return b.build();
}

function buildLotus() {
  const b = new GeometryBuilder();
  for (const [x, z, s] of [[0, 0, 1], [2.9, 1.1, 0.8]]) {
    for (const [count, tilt, length, y] of [[7, 0.4, 1.0, 0.25], [5, 1.0, 0.85, 0.3]]) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + tilt;
        card(b, new Vector3(x, y, z), new Vector3(Math.cos(a), tilt, Math.sin(a)), new Vector3(-Math.sin(a), 0, Math.cos(a)), length * s, 0.5 * s, 'bark', {
          bend: -0.7, segments: 2, color: new Color(1.9, 1.9, 1.9), glow: MARK
        });
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.15;
    const r = 1.9 + (i % 3) * 0.9;
    b.add(barkUv(new CylinderGeometry(0.95, 0.95, 0.06, 8)), place(Math.cos(a) * r, 0.08, Math.sin(a) * r), { color: new Color(0.30, 0.52, 0.16) });
  }
  return b.build();
}

function buildRice(random) {
  const b = new GeometryBuilder();
  const leaf = new Color(0.78, 0.92, 0.26);
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 1.7 + random() * 0.6;
    const z = (Math.floor(i / 3) - 1) * 1.7 + random() * 0.6;
    const a = random() * TAU;
    card(b, new Vector3(x, -0.1, z), new Vector3((random() - 0.5) * 0.3, 1, 0), new Vector3(Math.cos(a), 0, Math.sin(a)), 1.5, 1.9, 'fern', { color: leaf });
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

function nearSpot(angle, side, away) {
  return DAGOBAS.some(item => item.side === side && Math.hypot(arcTo(angle, item.angle), away - item.away) < item.radius * 1.7)
    || HALLS.some(item => item.side === side && Math.hypot(arcTo(angle, item.angle), away - item.away) < 13);
}

export function plantFlora(material, sight) {
  const random = createRandom(4242);
  const kinds = {
    broad: { geometry: buildBroadTree(random), shadow: true },
    coconut: { geometry: buildCoconut(random), shadow: true },
    palmyra: { geometry: buildPalmyra(random), shadow: true },
    shrub: { geometry: buildShrub(random) },
    fern: { geometry: buildFern(random) },
    flower: { geometry: buildFlower(random) },
    vines: { geometry: buildVines(random) },
    lotus: { geometry: buildLotus() },
    rice: { geometry: buildRice(random) }
  };
  const store = {};
  for (const kind of Object.keys(kinds)) store[kind] = Array.from({ length: CHUNKS }, () => []);

  const quaternion = new Quaternion();
  const turn = new Quaternion();
  const lean = new Vector3();
  const pickOf = list => list[Math.floor(random() * list.length)];

  function put(kind, angle, p, size, tint, tilt = null, yaw = random() * TAU) {
    quaternion.setFromAxisAngle(up, yaw);
    if (tilt) {
      turn.setFromUnitVectors(up, lean.copy(tilt).normalize());
      quaternion.premultiply(turn);
    }
    const scale = new Vector3(size * (0.9 + random() * 0.2), size * (0.88 + random() * 0.3), size * (0.9 + random() * 0.2));
    store[kind][chunkOf(angle)].push({ matrix: new Matrix4().compose(new Vector3(p.x, p.y, p.z), quaternion, scale), tint });
  }

  const tree = () => {
    const roll = random();
    return roll < 0.42 ? 'coconut' : roll < 0.6 ? 'palmyra' : 'broad';
  };

  for (let c = 0; c < CHUNKS; c++) {
    const pick = () => ((c + random()) / CHUNKS) * TAU;
    const blocked = (angle, side, room) => near(FALLS, angle, side, 11) || near(TEMPLES, angle, side, room) || near(LIONS, angle, side, room + 7);
    for (let i = 0; i < 14; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      const paddy = paddyAmount(angle, side) > 0.3;
      if (blocked(angle, side, 13)) continue;
      const t = paddy ? 0.9 + random() * 0.12 : 0.62 + random() * 0.42;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side) - 0.4);
      const tilt = new Vector3(-p.outward.x * side * 0.2, 1, -p.outward.z * side * 0.2);
      put(tree(), angle, p, 0.8 + random() * 0.6, pickOf(FRUIT), tilt);
    }
    for (let i = 0; i < 9; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (blocked(angle, side, 16) || near(WHEELS, angle, side, 15)) continue;
      const p = wallPoint(angle, side, 10 + random() * Math.max(4, rimHeight(angle, side) - 14), 0.4);
      put(random() < 0.5 ? 'broad' : 'shrub', angle, p, 0.45 + random() * 0.4, pickOf(FRUIT), new Vector3(-p.outward.x * side * 0.7, 1, -p.outward.z * side * 0.7));
    }
    for (let i = 0; i < 26; i++) {
      const angle = pick();
      const side = i % 3 ? 1 : -1;
      const away = 1 + Math.pow(random(), 1.6) * 100;
      if (near(FALLS, angle, side, 9) || nearSpot(angle, side, away)) continue;
      put(tree(), angle, hillPoint(angle, side, away), 0.8 + random() * 0.75, pickOf(FRUIT));
    }
    for (let i = 0; i < 26; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      const away = 0.5 + random() * random() * 60;
      if (near(FALLS, angle, side, 9) || nearSpot(angle, side, away)) continue;
      put(random() < 0.7 ? 'shrub' : 'flower', angle, hillPoint(angle, side, away), 0.8 + random() * 1.0, pickOf(BLOSSOM));
    }
    for (let i = 0; i < 30; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (paddyAmount(angle, side) > 0.2 || blocked(angle, side, 9)) continue;
      const t = 0.36 + random() * 0.6;
      const p = pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side) - 0.1);
      const roll = random();
      put(roll < 0.45 ? 'fern' : roll < 0.75 ? 'shrub' : 'flower', angle, p, 0.7 + random() * 0.8, pickOf(BLOSSOM));
    }
    for (let i = 0; i < 64; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (paddyAmount(angle, side) < 0.8) continue;
      const t = 0.24 + random() * 0.62;
      put('rice', angle, pointOnPath(angle, side * halfWidth(angle) * (0.64 + 0.36 * t), bankHeight(angle, t, side)), 1.1 + random() * 0.5, FRUIT[0]);
    }
    for (let i = 0; i < 18; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (blocked(angle, side, 15) || near(WHEELS, angle, side, 15)) continue;
      const p = wallPoint(angle, side, 6 + random() * Math.max(6, rimHeight(angle, side) - 10), 0.3);
      put('fern', angle, p, 0.8 + random() * 0.9, FRUIT[0], new Vector3(-p.outward.x * side, 0.8, -p.outward.z * side));
    }
    for (let i = 0; i < 9; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      if (blocked(angle, side, 16) || near(WHEELS, angle, side, 15)) continue;
      const rim = rimHeight(angle, side);
      const p = wallPoint(angle, side, rim - random() * rim * 0.35, -1.0);
      put('vines', angle, p, 0.5 + random() * 0.45, FRUIT[0], null, Math.atan2(-p.outward.x * side, -p.outward.z * side));
    }
    for (let i = 0; i < 9; i++) {
      const angle = pick();
      const side = i % 2 ? 1 : -1;
      put('lotus', angle, pointOnPath(angle, side * halfWidth(angle) * (0.32 + random() * 0.34), 0.05), 0.9 + random() * 0.8, pickOf(LILY));
    }
  }

  for (const pillar of PILLARS) {
    const { radius, height } = pillar;
    if (pillar.kind === 2) put('broad', pillar.angle, { x: pillar.x, y: height + 0.8, z: pillar.z }, 0.72, FRUIT[0]);
    for (let i = 0; i < 9; i++) {
      const a = random() * TAU;
      const r = radius * (0.72 + random() * 0.16);
      put(i < 1 ? 'coconut' : i < 6 ? 'shrub' : 'flower', pillar.angle, { x: pillar.x + Math.cos(a) * r, y: height - 0.3, z: pillar.z + Math.sin(a) * r }, i < 1 ? 0.5 : 0.5 + random() * 0.3, pickOf(BLOSSOM));
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + random();
      const r = radius * 0.93;
      put('vines', pillar.angle, { x: pillar.x + Math.cos(a) * r, y: height - 0.6, z: pillar.z + Math.sin(a) * r }, 0.8, FRUIT[0], null, Math.PI / 2 - a);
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
      const tints = new Float32Array(list.length * 4);
      const mesh = new InstancedMesh(shared, material, list.length);
      list.forEach((item, i) => {
        mesh.setMatrixAt(i, item.matrix);
        item.tint.toArray(tints, i * 4);
        tints[i * 4 + 3] = REACH[kind];
      });
      shared.setAttribute('tint', new InstancedBufferAttribute(tints, 4));
      shared.boundingSphere = geometry.boundingSphere;
      mesh.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere;
      const spot = new Vector3();
      mesh.userData.probes = gatherProbes(list.map(({ matrix }) => {
        spot.copy(center).applyMatrix4(matrix);
        return [spot.x, spot.y, spot.z, radius * matrix.getMaxScaleOnAxis() * 1.03 + 0.3];
      }), 24);
      mesh.userData.reach = REACH[kind];
      mesh.castShadow = false;
      mesh.renderOrder = -2;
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
        mesh.userData.depth = distance;
        mesh.userData.near = distance < reach * scale;
        const thin = distance > 150 * scale ? 0.7 : 1;
        mesh.count = Math.max(1, Math.round(full * density * thin));
        mesh.castShadow = shadows && mesh.userData.shadow && distance < 12;
      }
    },
    setQuality(quality) {
      const density = DENSITY[quality] ?? 0.72;
      scale = REACH_SCALE[quality] ?? 0.88;
      sight.value = scale;
      shadows = quality === 'high';
      for (const mesh of meshes) {
        mesh.userData.density = density;
        mesh.receiveShadow = mesh.userData.shadow && quality !== 'low';
      }
    },
    dispose() {
      meshes.forEach(mesh => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
    }
  };
}
