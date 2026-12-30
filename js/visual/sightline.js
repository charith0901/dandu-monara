import { Vector3 } from 'three';

const TAU = Math.PI * 2;
const CELL = 4;
const HALF = 680;
const SIZE = (HALF * 2) / CELL;
const BINS = 480;
const MARGIN = 1.5;
const NEAREST = 8;
const EMPTY = -1e6;

const RINGS = [];
for (let r = NEAREST; r < 640; r += r < 100 ? 4 : r < 300 ? 8 : 13) RINGS.push(r);
const RING_COUNT = RINGS.length;
const FARTHEST = RINGS[RING_COUNT - 1];
const ringAt = new Uint8Array(Math.ceil(FARTHEST) + 2);
for (let d = 0, k = 0; d < ringAt.length; d++) {
  while (k < RING_COUNT && RINGS[k] <= d) k++;
  ringAt[d] = k;
}
const COS = new Float32Array(BINS);
const SIN = new Float32Array(BINS);
for (let i = 0; i < BINS; i++) {
  COS[i] = Math.cos((i / BINS) * TAU);
  SIN[i] = Math.sin((i / BINS) * TAU);
}

export function createSightline() {
  const ground = new Float32Array(SIZE * SIZE).fill(Infinity);
  const horizon = new Float32Array(BINS * RING_COUNT);
  const eye = new Vector3();
  const corner = new Vector3();
  let from = 0;
  let span = BINS;
  let open = true;

  function cellOf(x, z) {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? -1 : j * SIZE + i;
  }

  function addPatch(position, a, b, c, d) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz] = [a, b, c, d].flatMap(o => [position[o], position[o + 1], position[o + 2]]);
    const across = Math.max(1, Math.ceil(Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(dx - cx, dz - cz)) / 1.6));
    const along = Math.max(1, Math.ceil(Math.max(Math.hypot(cx - ax, cz - az), Math.hypot(dx - bx, dz - bz)) / 1.6));
    for (let i = 0; i <= across; i++) {
      const u = i / across;
      for (let j = 0; j <= along; j++) {
        const v = j / along;
        const p = (1 - u) * (1 - v);
        const q = u * (1 - v);
        const r = (1 - u) * v;
        const s = u * v;
        const cell = cellOf(ax * p + bx * q + cx * r + dx * s, az * p + bz * q + cz * r + dz * s);
        const y = ay * p + by * q + cy * r + dy * s;
        if (cell >= 0 && y < ground[cell]) ground[cell] = y;
      }
    }
  }

  function seal() {
    for (let i = 0; i < ground.length; i++) ground[i] = ground[i] === Infinity ? EMPTY : ground[i] - MARGIN;
  }

  function lookFrom(camera) {
    const e = camera.matrixWorld.elements;
    eye.set(e[12], e[13], e[14]);
    const facing = Math.atan2(-e[10], -e[8]);
    let left = 0;
    let right = 0;
    let steep = false;
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        corner.set(x, y, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
        if (Math.abs(corner.y) > 0.94) steep = true;
        const turn = Math.atan2(corner.z, corner.x) - facing;
        const angle = turn - TAU * Math.round(turn / TAU);
        left = Math.min(left, angle);
        right = Math.max(right, angle);
      }
    }
    if (steep || Math.abs(e[9]) > 0.75 || right - left > 3) {
      from = 0;
      span = BINS;
    } else {
      from = Math.floor(((facing + left) / TAU) * BINS) - 3;
      span = Math.min(BINS, Math.ceil(((right - left) / TAU) * BINS) + 7);
    }
    const under = cellOf(eye.x, eye.z);
    open = under < 0 || eye.y < ground[under] + MARGIN + 0.5;
    if (open) return;
    for (let n = 0; n < span; n++) {
      const bin = (((from + n) % BINS) + BINS) % BINS;
      const cx = COS[bin] / CELL;
      const cz = SIN[bin] / CELL;
      const ox = (eye.x + HALF) / CELL;
      const oz = (eye.z + HALF) / CELL;
      let highest = EMPTY;
      const base = bin * RING_COUNT;
      for (let k = 0; k < RING_COUNT; k++) {
        const r = RINGS[k];
        const i = (ox + cx * r) | 0;
        const j = (oz + cz * r) | 0;
        if (i >= 0 && j >= 0 && i < SIZE && j < SIZE) {
          const slope = (ground[j * SIZE + i] - eye.y) / r;
          if (slope > highest) highest = slope;
        }
        horizon[base + k] = highest;
      }
    }
  }

  function sees(x, y, z, radius) {
    const dx = x - eye.x;
    const dz = z - eye.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    const near = distance - radius;
    if (near < NEAREST) return true;
    const middle = (Math.atan2(dz, dx) / TAU) * BINS;
    const reach = (radius / distance / TAU) * BINS * 1.05;
    let first = Math.floor(middle - reach);
    let last = Math.ceil(middle + reach);
    if (span < BINS) {
      const start = first - from - BINS * Math.floor((first - from) / BINS);
      const end = start + last - first;
      if (start >= span) {
        if (end < BINS) return false;
        first = from;
        last = Math.min(from + end - BINS, from + span - 1);
      } else {
        first = from + start;
        last = Math.min(from + end, from + span - 1);
      }
    }
    if (open) return true;
    const rise = y + radius - eye.y;
    const slope = rise / (rise > 0 ? near : distance + radius);
    const ring = ringAt[Math.min(ringAt.length - 1, Math.floor(near))] - 1;
    if (ring < 0) return true;
    for (let i = first; i <= last; i++) {
      const bin = ((i % BINS) + BINS) % BINS;
      if (horizon[bin * RING_COUNT + ring] <= slope) return true;
    }
    return false;
  }

  function seesProbe(probes, i) {
    return sees(probes[i], probes[i + 1], probes[i + 2], probes[i + 3]);
  }

  function seesAny(target) {
    const { outline, probes } = target;
    if (!seesProbe(outline, 0)) return false;
    if (probes.length === 4) return true;
    if (seesProbe(probes, target.last)) return true;
    for (let i = 0; i < probes.length; i += 4) {
      if (seesProbe(probes, i)) {
        target.last = i;
        return true;
      }
    }
    return false;
  }

  return { addPatch, seal, lookFrom, sees, seesAny, eye };
}

const shapes = new WeakMap();

function shapeProbes(geometry) {
  if (shapes.has(geometry)) return shapes.get(geometry);
  const p = geometry.attributes.position;
  const { index } = geometry;
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const middle = new Vector3();
  const points = [];
  const size = geometry.boundingSphere.radius / 3;
  for (let i = 0; i < index.count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(p, index.getX(i + k)));
    middle.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
    points.push([middle.x, middle.y, middle.z, Math.max(...corners.map(corner => corner.distanceTo(middle)))]);
  }
  shapes.set(geometry, gatherProbes(points, size));
  return shapes.get(geometry);
}

export function meshProbes(geometry, matrix) {
  const probes = shapeProbes(geometry).slice();
  const spot = new Vector3();
  const scale = matrix.getMaxScaleOnAxis();
  for (let i = 0; i < probes.length; i += 4) {
    spot.fromArray(probes, i).applyMatrix4(matrix).toArray(probes, i);
    probes[i + 3] *= scale;
  }
  return probes;
}

export function gatherProbes(points, cell = 18) {
  const boxes = new Map();
  for (const [x, y, z, r] of points) {
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    const box = boxes.get(key);
    if (!box) boxes.set(key, [x - r, y - r, z - r, x + r, y + r, z + r]);
    else {
      box[0] = Math.min(box[0], x - r);
      box[1] = Math.min(box[1], y - r);
      box[2] = Math.min(box[2], z - r);
      box[3] = Math.max(box[3], x + r);
      box[4] = Math.max(box[4], y + r);
      box[5] = Math.max(box[5], z + r);
    }
  }
  const probes = [];
  for (const [ax, ay, az, bx, by, bz] of boxes.values()) {
    probes.push((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.hypot(bx - ax, by - ay, bz - az) / 2);
  }
  return new Float32Array(probes);
}

export function sightTarget(probes) {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const spot = new Vector3();
  for (let i = 0; i < probes.length; i += 4) {
    const r = probes[i + 3];
    spot.fromArray(probes, i);
    low.min(spot.addScalar(-r));
    high.max(spot.addScalar(2 * r));
  }
  const middle = low.add(high).multiplyScalar(0.5);
  let reach = 0;
  for (let i = 0; i < probes.length; i += 4) reach = Math.max(reach, spot.fromArray(probes, i).distanceTo(middle) + probes[i + 3]);
  return { probes, outline: new Float32Array([middle.x, middle.y, middle.z, reach]), last: 0 };
}
