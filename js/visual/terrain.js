import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { centerRadius, halfWidth, pointOnPath } from '../shared/canyon.js';
import { gatherProbes } from './sightline.js';
import { fbm3, noise3, smoothstep } from './noise.js';
import { DAGOBAS, FALLS, HALLS, LIONS, PADDIES, TEMPLES, WHEELS } from './layout.js';

const TAU = Math.PI * 2;
export const CHUNKS = 30;
const SEGMENTS = 32;
const COLUMNS = CHUNKS * SEGMENTS;
const BANK_ROWS = 4;
const WALL_ROWS = 17;
const HILL_ROWS = 13;
const ROWS = BANK_ROWS + WALL_ROWS + HILL_ROWS;
const GRAIN = 30;
export const HILL_REACH = 150;

function wrapAngle(a) {
  return a - TAU * Math.round(a / TAU);
}

function metresPerRadian(angle) {
  const slope = 165 * Math.cos(3 * angle) + 125 * Math.cos(5 * angle + 1.3);
  return Math.hypot(centerRadius(angle), slope);
}

const scales = new Map();

export function arcTo(angle, target) {
  let scale = scales.get(target);
  if (scale === undefined) {
    scale = metresPerRadian(target);
    scales.set(target, scale);
  }
  return Math.abs(wrapAngle(angle - target)) * scale;
}

export function paddyAmount(angle, side) {
  const a = ((angle % TAU) + TAU) % TAU;
  let amount = 0;
  for (const paddy of PADDIES) {
    if (paddy.side !== side) continue;
    amount = Math.max(amount, smoothstep(paddy.from, paddy.from + 0.02, a) * (1 - smoothstep(paddy.to - 0.02, paddy.to, a)));
  }
  return amount;
}

export function rimHeight(angle, side) {
  const x = Math.cos(angle) * 9;
  const z = Math.sin(angle) * 9;
  let rim = 26 + 32 * smoothstep(0.22, 0.8, noise3(x + side * 31, 3.3, z)) + 8 * noise3(x * 5, side * 5, z * 5);
  if (side < 0) rim *= 0.86;
  const settle = (wanted, arc, reach, soft) => {
    rim += (wanted - rim) * (1 - smoothstep(reach, reach + soft, arc));
  };
  for (const temple of TEMPLES) {
    if (temple.side === side) settle(Math.max(rim, temple.height + 32), arcTo(angle, temple.angle), 16, 18);
  }
  for (const lion of LIONS) {
    if (lion.side === side) settle(Math.max(rim, 48), arcTo(angle, lion.angle), 20, 20);
  }
  for (const wheel of WHEELS) {
    if (wheel.side === side) settle(Math.max(rim, wheel.height + wheel.radius + 6), arcTo(angle, wheel.angle), 14, 16);
  }
  for (const fall of FALLS) {
    if (fall.side === side) settle(fall.height + 0.5, arcTo(angle, fall.angle), fall.width * 0.7, 24);
  }
  return rim;
}

function nicheDepth(angle, side) {
  let depth = 0;
  for (const lion of LIONS) {
    if (lion.side === side) depth += 13 * (1 - smoothstep(16, 24, arcTo(angle, lion.angle)));
  }
  return depth;
}

export function wallDepth(angle, side, y) {
  const r = centerRadius(angle);
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  const k = side * 40;
  const warp = fbm3(x * 0.02 + k, y * 0.015, z * 0.02, 2);
  const tier = y / 19 + warp * 3;
  const base = Math.floor(tier);
  const terrace = smoothstep(0.7, 0.94, tier - base) * 3.4 - (tier - base) * 3.0 + 0.6;
  const buttress = 1 - Math.abs(noise3(x * 0.045 + k, y * 0.006, z * 0.045) * 2 - 1);
  const rough = fbm3(x * 0.1 + k, y * 0.1, z * 0.1, 3);
  let depth = terrace + (1 - buttress * buttress) * 5.6 + rough * 3.4;
  const ease = (wanted, near) => {
    if (near > 0) depth += (wanted - depth) * near;
  };
  for (const fall of FALLS) {
    if (fall.side === side) ease(2.2 + rough, 1 - smoothstep(fall.width * 0.4, fall.width * 0.4 + 9, arcTo(angle, fall.angle)));
  }
  for (const temple of TEMPLES) {
    if (temple.side === side) ease(2.6, (1 - smoothstep(14, 20, arcTo(angle, temple.angle))) * smoothstep(temple.height - 9, temple.height - 3, y));
  }
  for (const wheel of WHEELS) {
    if (wheel.side === side) ease(4.2, 1 - smoothstep(wheel.radius, wheel.radius + 6, Math.hypot(arcTo(angle, wheel.angle), y - wheel.height)));
  }
  for (const lion of LIONS) {
    if (lion.side === side) ease(15 + rough, 1 - smoothstep(16, 24, arcTo(angle, lion.angle)));
  }
  return Math.max(0.3, depth);
}

export function wallPoint(angle, side, y, extra = 0) {
  return pointOnPath(angle, side * (halfWidth(angle) + wallDepth(angle, side, y) + extra), y);
}

export function hillHeight(angle, side, away) {
  const rim = rimHeight(angle, side);
  const r = centerRadius(angle) + side * away;
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  const lump = fbm3(x * 0.013 + side * 9, 1.7, z * 0.013, 3);
  const t = Math.min(1, away / 105);
  const rise = side > 0 ? 20 + 74 * lump : 4 + 24 * lump;
  let y = rim + rise * smoothstep(0, 1, t) + (fbm3(x * 0.05, 4, z * 0.05, 2) - 0.5) * 6 * Math.min(1, away / 12);
  y -= Math.max(0, away - 112) * (side > 0 ? 1.3 : 0.95);
  for (const list of [DAGOBAS, HALLS]) {
    for (const item of list) {
      if (item.side !== side) continue;
      const reach = Math.hypot(arcTo(angle, item.angle), away - item.away);
      const flat = item.radius ? item.radius * 1.35 : 9;
      if (reach > flat + 16) continue;
      item.level ??= rimHeight(item.angle, side) + (side > 0 ? 0.24 : 0.1) * item.away + 3;
      y += (item.level - y) * (1 - smoothstep(flat, flat + 16, reach));
    }
  }
  return y;
}

export function hillPoint(angle, side, away) {
  return pointOnPath(angle, side * (halfWidth(angle) + wallDepth(angle, side, rimHeight(angle, side)) + away), hillHeight(angle, side, away));
}

export function bankHeight(angle, t, side) {
  const x = Math.cos(angle) * 60;
  const z = Math.sin(angle) * 60;
  let rise = smoothstep(0, 1, t) * (1.9 + 1.4 * noise3(x, t * 3, z));
  const paddy = paddyAmount(angle, side);
  rise += (Math.min(1.35, t * 5) + smoothstep(0.55, 0.7, t) * 0.5 - rise) * paddy;
  for (const fall of FALLS) {
    if (fall.side === side) rise *= smoothstep(fall.width * 0.55, fall.width * 0.55 + 9, arcTo(angle, fall.angle));
  }
  return -0.7 + rise;
}

export function chunkOf(angle) {
  const a = ((angle % TAU) + TAU) % TAU;
  return Math.min(CHUNKS - 1, Math.floor((a / TAU) * CHUNKS));
}

function buildSide(side) {
  const count = COLUMNS * (ROWS + 1);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const glow = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let arc = 0;
  const arcs = new Float32Array(COLUMNS + 1);
  for (let i = 0; i < COLUMNS; i++) {
    const angle = (i / COLUMNS) * TAU;
    arcs[i] = arc;
    arc += Math.abs(nicheDepth(((i + 1) / COLUMNS) * TAU, side) - nicheDepth(angle, side)) * 0.8;
    arc += metresPerRadian(angle) * (TAU / COLUMNS);
  }
  arcs[COLUMNS] = arc;
  const wrap = Math.round(arc / GRAIN) / arc;

  for (let i = 0; i < COLUMNS; i++) {
    const angle = (i / COLUMNS) * TAU;
    const half = halfWidth(angle);
    const rim = rimHeight(angle, side);
    const lip = wallDepth(angle, side, rim);
    const paddy = paddyAmount(angle, side);
    const foot = Math.max(-0.7, bankHeight(angle, 1, side) - 0.2);
    const x0 = Math.cos(angle);
    const z0 = Math.sin(angle);
    const tea = smoothstep(0.40, 0.50, noise3(x0 * 7 + side * 3, 7.7, z0 * 7));
    for (let j = 0; j <= ROWS; j++) {
      let y;
      let lateral;
      let field = 0;
      let crop = 0;
      let grass = 0;
      if (j < BANK_ROWS) {
        const t = j / BANK_ROWS;
        lateral = half * (0.64 + 0.36 * t);
        y = bankHeight(angle, t, side);
        field = paddy;
        grass = 1;
      } else if (j <= BANK_ROWS + WALL_ROWS) {
        const t = (j - BANK_ROWS) / WALL_ROWS;
        y = foot + (rim - foot) * t;
        lateral = half + wallDepth(angle, side, y);
        grass = smoothstep(0.9, 1, t);
        if (j === BANK_ROWS) field = paddy;
      } else {
        const t = (j - BANK_ROWS - WALL_ROWS) / HILL_ROWS;
        const away = HILL_REACH * Math.pow(t, 1.35);
        y = hillHeight(angle, side, away);
        lateral = half + lip + away;
        if (side > 0 && j === ROWS) {
          lateral += 480;
          y = 2;
        }
        grass = 1;
        crop = tea * smoothstep(4, 14, away) * (1 - smoothstep(118, 135, away));
      }
      const p = pointOnPath(angle, side * lateral, y);
      const o = (i * (ROWS + 1) + j) * 3;
      position[o] = p.x;
      position[o + 1] = p.y;
      position[o + 2] = p.z;
      glow[o] = crop;
      glow[o + 1] = field;
      glow[o + 2] = grass;
      uv[(o / 3) * 2] = arcs[i] * wrap;
      uv[(o / 3) * 2 + 1] = (Math.min(y, rim) * 1.12 + Math.min(0, lateral - half) + Math.max(0, lateral - half - lip) * (j > BANK_ROWS + WALL_ROWS ? 1.1 : 0)) / GRAIN;
    }
  }

  const at = (i, j) => (((i + COLUMNS) % COLUMNS) * (ROWS + 1) + Math.min(ROWS, Math.max(0, j))) * 3;
  for (let i = 0; i < COLUMNS; i++) {
    for (let j = 0; j <= ROWS; j++) {
      const a = at(i - 1, j);
      const b = at(i + 1, j);
      const c = at(i, j - 1);
      const d = at(i, j + 1);
      const ax = position[b] - position[a];
      const ay = position[b + 1] - position[a + 1];
      const az = position[b + 2] - position[a + 2];
      const bx = position[d] - position[c];
      const by = position[d + 1] - position[c + 1];
      const bz = position[d + 2] - position[c + 2];
      const nx = (bz * ay - by * az) * side;
      const ny = (bx * az - bz * ax) * side;
      const nz = (by * ax - bx * ay) * side;
      const length = Math.hypot(nx, ny, nz) || 1;
      const o = at(i, j);
      normal[o] = nx / length;
      normal[o + 1] = ny / length;
      normal[o + 2] = nz / length;
      const x = position[o];
      const y = position[o + 1];
      const z = position[o + 2];
      const tone = fbm3(x * 0.03, y * 0.05, z * 0.03, 2);
      const recess = Math.min(1, Math.max(0, wallShade(position, at, i, j)));
      const dark = (0.62 + 0.62 * tone) * (0.5 + 0.5 * recess);
      color[o] = dark * (0.98 + 0.16 * tone);
      color[o + 1] = dark * (0.86 + 0.1 * tone);
      color[o + 2] = dark * (0.86 - 0.12 * tone);
    }
  }
  return { position, normal, color, glow, uv, wrapU: arc * wrap };
}

function wallShade(position, at, i, j) {
  const o = at(i, j);
  let sum = 0;
  for (const [di, dj] of [[-2, 0], [2, 0], [0, -1], [0, 1]]) {
    const n = at(i + di, j + dj);
    sum += Math.hypot(position[n], position[n + 2]);
  }
  const own = Math.hypot(position[o], position[o + 2]);
  const inner = own < centerRadius(Math.atan2(position[o + 2], position[o]));
  const bulge = (sum / 4 - own) * (inner ? -1 : 1);
  return 0.78 + bulge * 0.3;
}

const PARTS = [
  { s: 0, meadow: false }, { s: 0, meadow: true }, { s: 1, meadow: false }, { s: 1, meadow: true }
];
const LEVELS = [1, 2, 4];
const MEADOW_SLOPE = 0.645;

function partIndex(geometry, { s, meadow }, step) {
  const { normal, glow } = geometry.attributes;
  const indices = [];
  const perColumn = ROWS + 1;
  const perSide = (SEGMENTS + 1) * perColumn;
  const grassy = v => normal.getY(v) > MEADOW_SLOPE && glow.getZ(v) === 1;
  for (let i = 0; i < SEGMENTS; i += step) {
    for (let j = 0; j < ROWS; j++) {
      const a = s * perSide + i * perColumn + j;
      const b = a + perColumn * step;
      if ((grassy(a) && grassy(b) && grassy(a + 1) && grassy(b + 1)) !== meadow) continue;
      if (s === 1) indices.push(a, b, b + 1, a, b + 1, a + 1);
      else indices.push(a, b + 1, b, a, a + 1, b + 1);
    }
  }
  return indices;
}

function partGeometry(whole, indices) {
  if (!indices.length) return null;
  const slots = new Map();
  const packed = indices.map(v => {
    if (!slots.has(v)) slots.set(v, slots.size);
    return slots.get(v);
  });
  const geometry = new BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(whole.attributes)) {
    const data = new Float32Array(slots.size * itemSize);
    let o = 0;
    for (const v of slots.keys()) for (let k = 0; k < itemSize; k++) data[o++] = array[v * itemSize + k];
    geometry.setAttribute(name, new Float32BufferAttribute(data, itemSize));
  }
  geometry.setIndex(packed);
  geometry.computeBoundingSphere();
  return geometry;
}

function groundProbes(geometry) {
  const level = geometry.index;
  const { position } = geometry.attributes;
  const corner = new Vector3();
  const other = new Vector3();
  const points = [];
  for (let k = 0; k < level.count; k += 6) {
    const quad = [0, 1, 2, 5].map(n => level.getX(k + n));
    corner.fromBufferAttribute(position, quad[0]);
    const reach = Math.max(...quad.map(v => corner.distanceTo(other.fromBufferAttribute(position, v))));
    if (reach < 60) points.push([corner.x, corner.y, corner.z, reach]);
    else {
      const steps = Math.ceil(reach / 24);
      for (const [from, to] of [[0, 3], [1, 2], [0, 1], [3, 2]]) {
        for (let i = 0; i <= steps; i++) {
          corner.fromBufferAttribute(position, quad[from]).lerp(other.fromBufferAttribute(position, quad[to]), i / steps);
          points.push([corner.x, corner.y, corner.z, 14]);
        }
      }
    }
  }
  return gatherProbes(points, 16);
}

function raiseGround(position, sightline) {
  const at = (i, j) => ((i % COLUMNS) * (ROWS + 1) + j) * 3;
  for (const step of LEVELS) {
    for (let i = 0; i < COLUMNS; i += step) {
      for (let j = 0; j < ROWS - 1; j++) sightline.addPatch(position, at(i, j), at(i + step, j), at(i, j + 1), at(i + step, j + 1));
    }
  }
}

export function buildTerrain(batches, sightline) {
  const still = new Matrix4();
  const pieces = [];
  const sides = [buildSide(-1), buildSide(1)];
  const perColumn = ROWS + 1;
  const perSide = (SEGMENTS + 1) * perColumn;
  for (let c = 0; c < CHUNKS; c++) {
    const whole = new BufferGeometry();
    const arrays = { position: 3, normal: 3, color: 3, glow: 3, uv: 2 };
    for (const [name, size] of Object.entries(arrays)) {
      const data = new Float32Array(perSide * 2 * size);
      sides.forEach((source, s) => {
        for (let i = 0; i <= SEGMENTS; i++) {
          const column = (c * SEGMENTS + i) % COLUMNS;
          const from = column * perColumn * size;
          data.set(source[name].subarray(from, from + perColumn * size), (s * perSide + i * perColumn) * size);
          if (name === 'uv' && c * SEGMENTS + i === COLUMNS) {
            for (let j = 0; j < perColumn; j++) data[(s * perSide + i * perColumn + j) * 2] = source.wrapU;
          }
        }
      });
      whole.setAttribute(name, new Float32BufferAttribute(data, size));
    }
    whole.computeBoundingSphere();
    const { center } = whole.boundingSphere;
    for (const part of PARTS) {
      const levels = LEVELS.map(step => partGeometry(whole, partIndex(whole, part, step)));
      if (!levels[0]) continue;
      const item = batches.add(part.meadow ? 'meadow' : 'land', levels.map(level => level ?? levels[0]), still, {
        probes: groundProbes(levels[0])
      });
      pieces.push({ item, x: center.x, z: center.z });
    }
  }
  sides.forEach(({ position }) => raiseGround(position, sightline));
  sightline.seal();
  return {
    update(focus) {
      for (const { item, x, z } of pieces) {
        const distance = Math.hypot(x - focus.x, z - focus.z);
        batches.setLevel(item, distance > 330 ? 2 : distance > 165 ? 1 : 0);
      }
    }
  };
}
