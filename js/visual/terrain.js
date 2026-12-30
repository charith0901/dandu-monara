import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Uint16BufferAttribute } from 'three';
import { centerRadius, halfWidth, pointOnPath } from '../shared/canyon.js';
import { fbm3, noise3, smoothstep } from './noise.js';
import { FALLS, GEARS, GUARDIANS, TEMPLES } from './layout.js';

const TAU = Math.PI * 2;
export const CHUNKS = 30;
const SEGMENTS = 32;
const COLUMNS = CHUNKS * SEGMENTS;
const BANK_ROWS = 4;
const WALL_ROWS = 34;
const CAP_ROWS = 3;
const ROWS = BANK_ROWS + WALL_ROWS + CAP_ROWS;

function wrapAngle(a) {
  return a - TAU * Math.round(a / TAU);
}

function metresPerRadian(angle) {
  const slope = 165 * Math.cos(3 * angle) + 125 * Math.cos(5 * angle + 1.3);
  return Math.hypot(centerRadius(angle), slope);
}

function arcTo(angle, target) {
  return Math.abs(wrapAngle(angle - target)) * metresPerRadian(target);
}

export function rimHeight(angle, side) {
  const x = Math.cos(angle) * 9;
  const z = Math.sin(angle) * 9;
  return 124 + 44 * smoothstep(0.25, 0.8, noise3(x + side * 31, 3.3, z)) + 10 * noise3(x * 4, side * 5, z * 4);
}

function nicheDepth(angle, side) {
  let depth = 0;
  for (const guardian of GUARDIANS) {
    if (guardian.side === side) depth += 21 * (1 - smoothstep(15, 24, arcTo(angle, guardian.angle)));
  }
  return depth;
}

export function wallDepth(angle, side, y) {
  const r = centerRadius(angle);
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  const k = side * 40;
  const warp = fbm3(x * 0.02 + k, y * 0.015, z * 0.02, 2);
  const tier = y / 17 + warp * 3;
  const base = Math.floor(tier);
  const terrace = smoothstep(0.7, 0.92, tier - base) * 3.6 - (tier - base) * 3.2 + 0.6;
  const buttress = 1 - Math.abs(noise3(x * 0.055 + k, y * 0.006, z * 0.055) * 2 - 1);
  const rough = fbm3(x * 0.11 + k, y * 0.13, z * 0.11, 3);
  let depth = terrace + (1 - buttress * buttress) * 5.4 + rough * 3.6 + Math.max(0, y - 108) * 0.45;

  for (const fall of FALLS) {
    if (fall.side !== side) continue;
    const near = 1 - smoothstep(fall.width * 0.4, fall.width * 0.4 + 9, arcTo(angle, fall.angle));
    if (near > 0) depth += (2.2 + rough - depth) * near;
  }
  for (const temple of TEMPLES) {
    if (temple.side !== side) continue;
    const near = 1 - smoothstep(13, 20, arcTo(angle, temple.angle));
    const tall = smoothstep(temple.height - 9, temple.height - 3, y) * (1 - smoothstep(temple.height + 24, temple.height + 32, y));
    if (near * tall > 0) depth += (2.6 - depth) * near * tall;
  }
  for (const gear of GEARS) {
    if (gear.side !== side) continue;
    const reach = Math.hypot(arcTo(angle, gear.angle), y - gear.height);
    const near = 1 - smoothstep(gear.radius, gear.radius + 6, reach);
    if (near > 0) depth += (4.2 - depth) * near;
  }
  for (const guardian of GUARDIANS) {
    if (guardian.side !== side) continue;
    const near = 1 - smoothstep(15, 24, arcTo(angle, guardian.angle));
    const tall = 1 - smoothstep(60, 76, y);
    if (near * tall > 0) depth += (24 - depth) * near * tall;
  }
  return Math.max(0.3, depth);
}

export function wallPoint(angle, side, y, extra = 0) {
  return pointOnPath(angle, side * (halfWidth(angle) + wallDepth(angle, side, y) + extra), y);
}

export function bankHeight(angle, t, side) {
  const x = Math.cos(angle) * 60;
  const z = Math.sin(angle) * 60;
  let rise = smoothstep(0, 1, t) * (1.9 + 1.4 * noise3(x, t * 3, z));
  for (const fall of FALLS) {
    if (fall.side === side) rise *= smoothstep(fall.width * 0.55, fall.width * 0.55 + 9, arcTo(angle, fall.angle));
  }
  return -0.7 + rise;
}

export function chunkOf(angle) {
  const a = ((angle % TAU) + TAU) % TAU;
  return Math.min(CHUNKS - 1, Math.floor((a / TAU) * CHUNKS));
}

export class GlowField {
  constructor() {
    this.bins = Array.from({ length: CHUNKS }, () => []);
  }

  add(x, y, z, color, radius, strength = 1) {
    const chunk = chunkOf(Math.atan2(z, x));
    const source = { x, y, z, r: color.r * strength, g: color.g * strength, b: color.b * strength, reach: radius * radius };
    for (const step of [-1, 0, 1]) this.bins[(chunk + step + CHUNKS) % CHUNKS].push(source);
  }

  sample(chunk, x, y, z, out) {
    let r = 0;
    let g = 0;
    let b = 0;
    const bin = this.bins[(chunk + CHUNKS) % CHUNKS];
    for (let i = 0; i < bin.length; i++) {
      const s = bin[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const dz = s.z - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < s.reach) {
        const f = 1 - d / s.reach;
        const w = f * f;
        r += s.r * w;
        g += s.g * w;
        b += s.b * w;
      }
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
    return out;
  }
}

function buildSide(side, field) {
  const count = COLUMNS * (ROWS + 1);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const glow = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const sample = [0, 0, 0];
  let arc = 0;
  const arcs = new Float32Array(COLUMNS + 1);
  for (let i = 0; i < COLUMNS; i++) {
    const angle = (i / COLUMNS) * TAU;
    arcs[i] = arc;
    arc += Math.abs(nicheDepth(((i + 1) / COLUMNS) * TAU, side) - nicheDepth(angle, side)) * 0.8;
    arc += metresPerRadian(angle) * (TAU / COLUMNS);
  }
  arcs[COLUMNS] = arc;
  const wrap = Math.round(arc / 15) / arc;

  for (let i = 0; i < COLUMNS; i++) {
    const angle = (i / COLUMNS) * TAU;
    const half = halfWidth(angle);
    const rim = rimHeight(angle, side);
    const foot = Math.max(-0.7, bankHeight(angle, 1, side) - 0.2);
    for (let j = 0; j <= ROWS; j++) {
      let y;
      let lateral;
      if (j < BANK_ROWS) {
        const t = j / BANK_ROWS;
        lateral = half * (0.64 + 0.36 * t);
        y = bankHeight(angle, t, side);
      } else if (j <= BANK_ROWS + WALL_ROWS) {
        const t = (j - BANK_ROWS) / WALL_ROWS;
        y = foot + (rim - foot) * t;
        lateral = half + wallDepth(angle, side, y);
      } else {
        const t = (j - BANK_ROWS - WALL_ROWS) / CAP_ROWS;
        y = rim + 9 * Math.sin(t * 2) - 26 * Math.max(0, t - 0.6);
        lateral = half + wallDepth(angle, side, rim) + 46 * t;
      }
      const p = pointOnPath(angle, side * lateral, y);
      const o = (i * (ROWS + 1) + j) * 3;
      position[o] = p.x;
      position[o + 1] = p.y;
      position[o + 2] = p.z;
      const along = y * 1.12 + Math.min(0, lateral - half) + Math.max(0, j - BANK_ROWS - WALL_ROWS) * 14;
      uv[(o / 3) * 2] = arcs[i] * wrap;
      uv[(o / 3) * 2 + 1] = along / 15;
    }
  }

  const at = (i, j) => (((i + COLUMNS) % COLUMNS) * (ROWS + 1) + Math.min(ROWS, Math.max(0, j))) * 3;
  for (let i = 0; i < COLUMNS; i++) {
    const chunk = Math.floor(i / SEGMENTS);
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
      let nx = (bz * ay - by * az) * side;
      let ny = (bx * az - bz * ax) * side;
      let nz = (by * ax - bx * ay) * side;
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;
      const o = at(i, j);
      normal[o] = nx;
      normal[o + 1] = ny;
      normal[o + 2] = nz;
      const x = position[o];
      const y = position[o + 1];
      const z = position[o + 2];
      const tone = fbm3(x * 0.03, y * 0.05, z * 0.03, 2);
      const recess = Math.min(1, Math.max(0, wallShade(position, at, i, j)));
      const dark = (0.24 + 0.52 * tone) * (0.55 + 0.45 * recess);
      color[o] = dark * (0.78 + 0.3 * tone);
      color[o + 1] = dark * 0.95;
      color[o + 2] = dark * (1.12 - 0.2 * tone);
      field.sample(chunk, x, y, z, sample);
      const limit = 1.45 / Math.max(1.45, sample[0] + sample[1] + sample[2]);
      glow[o] = sample[0] * limit;
      glow[o + 1] = sample[1] * limit;
      glow[o + 2] = sample[2] * limit;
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
  const inner = own < centreLine(position[o], position[o + 2]);
  const bulge = (sum / 4 - own) * (inner ? -1 : 1);
  return 0.75 + bulge * 0.32;
}

function centreLine(x, z) {
  return centerRadius(Math.atan2(z, x));
}

function gridIndex(step) {
  const indices = [];
  const perColumn = ROWS + 1;
  const perSide = (SEGMENTS + 1) * perColumn;
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < SEGMENTS; i += step) {
      for (let j = 0; j < ROWS; j++) {
        const a = s * perSide + i * perColumn + j;
        const b = a + perColumn * step;
        if (s === 1) indices.push(a, b, b + 1, a, b + 1, a + 1);
        else indices.push(a, b + 1, b, a, a + 1, b + 1);
      }
    }
  }
  return new Uint16BufferAttribute(indices, 1);
}

export function buildTerrain(material, field) {
  const group = new Group();
  const sides = [buildSide(-1, field), buildSide(1, field)];
  const perColumn = ROWS + 1;
  const perSide = (SEGMENTS + 1) * perColumn;
  const fine = gridIndex(1);
  const coarse = gridIndex(2);
  for (let c = 0; c < CHUNKS; c++) {
    const geometry = new BufferGeometry();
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
      geometry.setAttribute(name, new Float32BufferAttribute(data, size));
    }
    geometry.setIndex(fine);
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = `canyon-${c}`;
    group.add(mesh);
  }
  return {
    group,
    update(focus) {
      for (const mesh of group.children) {
        const sphere = mesh.geometry.boundingSphere;
        const index = sphere.center.distanceTo(focus) - sphere.radius > 60 ? coarse : fine;
        if (mesh.geometry.index !== index) mesh.geometry.setIndex(index);
      }
    }
  };
}
