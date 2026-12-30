import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute,
  Matrix3, Matrix4, OctahedronGeometry, SphereGeometry, TorusGeometry, Vector3
} from 'three';
import { place } from './builder.js';

const TAU = Math.PI * 2;
const CELLS = { blade: [0, 0.5], eye: [0.5, 0.5], scales: [0, 0], gold: [0.5, 0] };
const INSET = 0.006;
const GLOW_UV = [0.975, 0.025];
const GOLD_MAT = [1, 0, 0];
const GLOW_MAT = [0, 3.2, 0];
const BODY = [0, 0, 0, 0];

export const LIVERIES = [
  { deep: 0x0a3f96, mid: 0x0a9aa6, bright: 0x35f0c8, cover: 0x1677d8, gold: 0xf0b04a },
  { deep: 0x8a2a0c, mid: 0xd9681c, bright: 0xffc24d, cover: 0xc23a18, gold: 0xf6cf72 },
  { deep: 0x6a0f5c, mid: 0xc42a7c, bright: 0xff7fae, cover: 0x9a1f9c, gold: 0xf2b86a },
  { deep: 0x2a1c9c, mid: 0x5b48d8, bright: 0xa996ff, cover: 0x2f55e0, gold: 0xe6bd74 }
].map(livery => Object.fromEntries(Object.entries(livery).map(([key, hex]) => [key, new Color(hex)])));

class CraftBuilder {
  constructor() {
    this.data = { position: [], normal: [], uv: [], color: [], aMat: [], aAnim: [] };
    this.indices = [];
  }

  get count() {
    return this.data.position.length / 3;
  }

  vertex(p, n, u, v, color, mat, anim) {
    const d = this.data;
    d.position.push(p.x, p.y, p.z);
    d.normal.push(n.x, n.y, n.z);
    d.uv.push(u, v);
    d.color.push(color.r, color.g, color.b);
    d.aMat.push(...mat);
    d.aAnim.push(...anim);
    return this.count - 1;
  }

  solid(source, matrix, color, { mat = GOLD_MAT, anim = BODY, mirror = false } = {}) {
    const p = source.attributes.position;
    const n = source.attributes.normal;
    const uv = source.attributes.uv;
    const point = new Vector3();
    const normal = new Vector3();
    const normals = new Matrix3().getNormalMatrix(matrix);
    const glowing = mat[1] > 1;
    for (const side of mirror ? [1, -1] : [1]) {
      const base = this.count;
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(matrix);
        normal.fromBufferAttribute(n, i).applyMatrix3(normals).normalize();
        point.x *= side;
        normal.x *= side;
        const u = glowing ? GLOW_UV[0] : 0.5 + INSET + (uv.getX(i) % 1.0001) * 0.42;
        const v = glowing ? GLOW_UV[1] : 0.06 + (uv.getY(i) % 1.0001) * 0.42;
        this.vertex(point, normal, u, v, color, mat, anim);
      }
      const read = source.index ? i => source.index.getX(i) : i => i;
      const total = source.index ? source.index.count : p.count;
      for (let i = 0; i < total; i += 3) {
        const a = base + read(i);
        const b = base + read(i + 1);
        const c = base + read(i + 2);
        if (side > 0) this.indices.push(a, b, c);
        else this.indices.push(a, c, b);
      }
    }
    source.dispose();
  }

  build() {
    const g = new BufferGeometry();
    const sizes = { position: 3, normal: 3, uv: 2, color: 3, aMat: 3, aAnim: 4 };
    for (const [name, size] of Object.entries(sizes)) {
      g.setAttribute(name, new Float32BufferAttribute(this.data[name], size));
    }
    g.setIndex(this.indices);
    return g;
  }
}

function loft(builder, points, { segments, sides, paint, mat, cell = 'scales', repeat = 1 }) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(0, p[1], p[0])), false, 'centripetal');
  const radii = new CatmullRomCurve3(points.map(p => new Vector3(p[2], p[3], 0)), false, 'centripetal');
  const [cu, cv] = CELLS[cell];
  const base = builder.count;
  const x = new Vector3(1, 0, 0);
  const n = new Vector3();
  const p = new Vector3();
  const rows = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const t = curve.getPoint(u);
    const forward = curve.getTangent(u).normalize();
    const up = new Vector3().crossVectors(forward, x).normalize();
    if (up.y < 0 && Math.abs(up.y) > 0.3) up.negate();
    const r = radii.getPoint(u);
    rows.push({ t, up, r, u });
  }
  rows.forEach(({ t, up, r, u }) => {
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.copy(t).addScaledVector(x, s * r.x).addScaledVector(up, c * r.y);
      n.copy(x).multiplyScalar(s / Math.max(0.05, r.x)).addScaledVector(up, c / Math.max(0.05, r.y)).normalize();
      const { color, m } = paint(u, a, mat);
      const v = (u * repeat) % 1.0001;
      builder.vertex(p, n, cu + INSET + (j / sides) * (0.5 - INSET * 2), cv + INSET + v * (0.5 - INSET * 2), color, m, BODY);
    }
  });
  const flip = points[points.length - 1][0] > points[0][0];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < sides; j++) {
      const a = base + i * (sides + 1) + j;
      const b = a + sides + 1;
      if (flip) builder.indices.push(a, a + 1, b, a + 1, b + 1, b);
      else builder.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

const bladeProfile = t => (t < 0.55 ? 0.34 + 0.66 * Math.sin((t / 0.55) * Math.PI * 0.5) : Math.pow(Math.max(0, 1 - Math.pow((t - 0.55) / 0.45, 2.6)), 0.6));
const eyeProfile = t => {
  if (t < 0.5) return 0.2 + 0.18 * t;
  if (t < 0.79) return 0.29 + 0.71 * Math.sin(((t - 0.5) / 0.29) * Math.PI * 0.5);
  return Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.79) / 0.21, 2)));
};

function feather(builder, { root, along, normal, length, width, cell = 'blade', bend = 0, segments = 6, from, to, mat, anim, ridge = 0.1 }) {
  const direction = along.clone().normalize();
  const n = normal.clone().addScaledVector(direction, -normal.dot(direction)).normalize();
  const side = new Vector3().crossVectors(direction, n).normalize();
  const profile = cell === 'eye' ? eyeProfile : bladeProfile;
  const [cu, cv] = CELLS[cell];
  const p = root.clone();
  const q = new Vector3();
  const m = new Vector3();
  const color = new Color();
  const base = builder.count;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const w = profile(t);
    color.copy(from).lerp(to, t);
    for (const s of [-1, 0, 1]) {
      const half = w * width * 0.5;
      q.copy(p).addScaledVector(side, s * half).addScaledVector(n, s === 0 ? ridge * w * width : 0);
      m.copy(n).addScaledVector(side, s * 0.45).normalize();
      const u = cell === 'eye' ? 0.5 + s * 0.5 * w : 0.5 + s * 0.5;
      builder.vertex(q, m, cu + INSET + u * (0.5 - INSET * 2), cv + INSET + t * (0.5 - INSET * 2), color, mat, anim);
    }
    p.addScaledVector(direction, length / segments);
    direction.addScaledVector(n, bend / segments).normalize();
    n.crossVectors(side, direction).normalize();
  }
  for (let i = 0; i < segments; i++) {
    const a = base + i * 3;
    for (const k of [0, 1]) builder.indices.push(a + k, a + k + 1, a + k + 3, a + k + 1, a + k + 4, a + k + 3);
  }
}

function buildBody(b, livery) {
  const { deep, mid, bright, cover, gold } = livery;
  const tone = new Color();
  const hull = [
    [2.45, 0.2, 0.12, 0.1], [1.9, 0.12, 0.42, 0.36], [1.1, 0.04, 0.72, 0.62], [0.2, 0, 0.9, 0.8],
    [-0.8, 0.02, 0.92, 0.86], [-1.6, 0.25, 0.72, 0.76], [-2.15, 0.72, 0.47, 0.54], [-2.5, 1.3, 0.33, 0.38],
    [-2.72, 1.88, 0.26, 0.29], [-3.0, 2.34, 0.25, 0.27], [-3.42, 2.56, 0.33, 0.32], [-3.82, 2.5, 0.24, 0.23], [-4.05, 2.43, 0.1, 0.1]
  ];
  loft(b, hull, {
    segments: 34, sides: 14, repeat: 3.2, mat: null,
    paint(u, a) {
      const under = Math.cos(a) < -0.35;
      if (u < 0.42) tone.copy(mid).lerp(cover, u / 0.42);
      else tone.copy(cover).lerp(deep, Math.min(1, (u - 0.42) / 0.2));
      if (under && u < 0.52) {
        return { color: tone.copy(gold).multiplyScalar(0.62).clone(), m: [0.95, 0, 0] };
      }
      return { color: tone.clone(), m: [0.35, 0, 1] };
    }
  });
  const collars = [[-1.18, 0.12, 0.93, 0.18], [-1.72, 0.36, 0.72, 0.5], [-2.12, 0.7, 0.54, 0.75], [-2.42, 1.16, 0.41, 1.0], [-2.62, 1.6, 0.33, 1.1]];
  for (const [z, y, r, tilt] of collars) {
    b.solid(new TorusGeometry(r, 0.065, 5, 18), place(0, y, z, tilt, 0, 0, 1, 1.03, 1.7), gold);
  }
  b.solid(new TorusGeometry(0.62, 0.028, 4, 22), place(0, 0.52, -1.93, 0.62), bright, { mat: GLOW_MAT });
  for (let i = 0; i < 6; i++) {
    b.solid(new ConeGeometry(0.17 - i * 0.012, 0.62 - i * 0.04, 4), place(0, 0.84 - i * 0.075, -0.75 + i * 0.5, 1.15, 0, 0, 0.7, 1, 1), gold);
  }
  b.solid(new BoxGeometry(0.05, 0.05, 2.5), place(0.42, 0.72, 0.25, -0.09, -0.06, 0), bright, { mat: GLOW_MAT, mirror: true });
  const mantle = new Vector3();
  for (let row = 0; row < 5; row++) {
    const count = 7 - (row > 2 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2 ? 0.5 : 0) - (count - 1) / 2) / count) * 2.5;
      const z = -1.0 + row * 0.56;
      const rx = row > 3 ? 0.78 : 0.92;
      mantle.set(Math.sin(a) * rx, Math.cos(a) * 0.82 + 0.04, z);
      feather(b, {
        root: mantle, along: new Vector3(Math.sin(a) * 0.12, 0.13, 1), normal: new Vector3(Math.sin(a), Math.cos(a), 0),
        length: 0.95, width: 0.5, segments: 4, bend: -0.16,
        from: deep, to: row % 2 ? cover : mid, mat: [0.3, 0.35, 1], anim: BODY
      });
    }
  }
  b.solid(new ConeGeometry(0.15, 0.62, 7), place(0, 2.36, -4.26, -1.78, 0, 0, 0.9, 1, 1.05), gold);
  b.solid(new ConeGeometry(0.1, 0.34, 6), place(0, 2.27, -4.12, -1.5), gold);
  b.solid(new SphereGeometry(0.085, 8, 6), place(0.27, 2.62, -3.56), bright, { mat: [0, 4.4, 0], mirror: true });
  b.solid(new TorusGeometry(0.13, 0.034, 5, 12), place(0.265, 2.62, -3.55, 0, 1.4, 0), gold, { mirror: true });
  b.solid(new BoxGeometry(0.03, 0.1, 0.5), place(0.29, 2.45, -3.3, 0.35, -0.12, 0), new Color(0.95, 0.95, 0.86), { mat: [0.1, 0, 0], mirror: true });
  b.solid(new TorusGeometry(0.3, 0.04, 5, 16), place(0, 2.52, -3.12, 0.5), gold);
  for (let i = 0; i < 7; i++) {
    const f = (i - 3) / 3;
    const reach = 1.02 - Math.abs(f) * 0.12;
    const matrix = place(0, 2.8, -3.28, 0.5, 0, 0).multiply(place(0, 0, 0, 0, 0, -f * 0.62));
    b.solid(new CylinderGeometry(0.012, 0.02, reach, 4), matrix.clone().multiply(place(0, reach / 2, 0)), gold);
    b.solid(new OctahedronGeometry(0.1), matrix.clone().multiply(place(0, reach + 0.08, 0, 0, 0, 0, 1, 1.6, 0.5)), bright, { mat: [0, 2.6, 0] });
  }
}

function buildEngine(b, livery) {
  const { bright, gold, mid } = livery;
  const engine = [3, 0, 0, 0];
  b.solid(new SphereGeometry(0.36, 14, 10), place(0, -0.28, 2.0), bright, { mat: [0, 3.6, 0], anim: engine });
  b.solid(new TorusGeometry(0.47, 0.085, 6, 16), place(0, -0.28, 1.86), gold);
  b.solid(new CylinderGeometry(0.44, 0.6, 1.3, 14, 1, true), place(0, -0.24, 1.2, Math.PI / 2 - 0.05), gold);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.solid(new ConeGeometry(0.17, 0.78, 4), place(Math.cos(a) * 0.55, -0.28 + Math.sin(a) * 0.55, 2.06, Math.PI / 2 - Math.sin(a) * 0.26, 0, -Math.cos(a) * 0.26, 1, 1, 0.5), i % 2 ? gold : mid, { mat: [1, 0, 0.4] });
  }
  b.solid(new CylinderGeometry(0.21, 0.27, 1.5, 12), place(1.22, -0.2, 0.15, Math.PI / 2), gold, { mirror: true });
  b.solid(new ConeGeometry(0.27, 0.7, 12), place(1.22, -0.2, -0.95, -Math.PI / 2), mid, { mat: [0.9, 0, 0.5], mirror: true });
  b.solid(new TorusGeometry(0.25, 0.05, 6, 14), place(1.22, -0.2, 0.9), gold, { mirror: true });
  b.solid(new SphereGeometry(0.19, 10, 7), place(1.22, -0.2, 0.92), bright, { mat: GLOW_MAT, anim: engine, mirror: true });
  b.solid(new TorusGeometry(0.275, 0.022, 4, 14), place(1.22, -0.2, -0.45), bright, { mat: GLOW_MAT, mirror: true });
  b.solid(new CylinderGeometry(0.055, 0.075, 1.5, 7), place(1.22, -0.36, -1.35, Math.PI / 2), gold, { mirror: true });
  b.solid(new BoxGeometry(0.7, 0.12, 0.7), place(0.85, -0.05, 0.1, 0, 0, -0.2), gold, { mirror: true });
}

function wingLine(t, out) {
  const x = 0.72 + 3.55 * t;
  const z = t < 0.42 ? -0.62 - 1.0 * Math.sin((t / 0.42) * Math.PI * 0.5) : -1.62 + 1.25 * Math.pow((t - 0.42) / 0.58, 1.7);
  return out.set(x, 0.22 + 0.32 * t, z);
}

function buildWings(b, livery) {
  const { deep, mid, bright, cover, gold } = livery;
  const p = new Vector3();
  const q = new Vector3();
  const pale = gold.clone().lerp(new Color(1, 1, 1), 0.2);
  const layers = [
    { count: 20, length: [1.95, 2.75], width: 0.56, lift: -0.05, from: deep, to: mid, mat: [0.25, 0.55, 1] },
    { count: 17, length: [1.4, 1.75], width: 0.5, lift: 0.03, from: deep, to: cover, mat: [0.3, 0.3, 1] },
    { count: 14, length: [0.95, 1.05], width: 0.47, lift: 0.1, from: mid, to: bright, mat: [0.4, 0.22, 1] },
    { count: 12, length: [0.58, 0.6], width: 0.42, lift: 0.17, from: gold, to: pale, mat: [0.95, 0, 0.15] }
  ];
  for (const side of [1, -1]) {
    const anim = [1, side, 0, 0];
    layers.forEach((layer, l) => {
      for (let i = 0; i < layer.count; i++) {
        const t = 0.03 + (i / (layer.count - 1)) * 0.97;
        wingLine(t, p);
        p.y += layer.lift * (1 - 0.4 * t);
        p.z += 0.08;
        const angle = t < 0.42 ? 1.62 - t * 0.55 : 1.39 - Math.pow((t - 0.42) / 0.58, 1.25) * 1.02;
        const along = new Vector3(Math.cos(angle) * side, 0.02 - l * 0.012, Math.sin(angle));
        const length = layer.length[0] + (layer.length[1] - layer.length[0]) * Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.12));
        feather(b, {
          root: new Vector3(p.x * side, p.y + i * 0.004, p.z), along, normal: new Vector3(0, 1, 0),
          length: length * (0.98 + (i % 2) * 0.05), width: layer.width * (1 + 0.12 * t), segments: l === 0 ? 5 : 4, bend: l === 0 ? 0.1 : -0.05,
          from: layer.from, to: layer.to, mat: layer.mat, anim: [1, side, l, i * 0.7]
        });
      }
    });
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      wingLine(i / steps, p);
      wingLine((i + 1) / steps, q);
      const middle = p.clone().add(q).multiplyScalar(0.5);
      const length = p.distanceTo(q);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const matrix = new Matrix4().makeTranslation(middle.x * side, middle.y + 0.09, middle.z);
      matrix.multiply(place(0, 0, 0, Math.PI / 2, 0, -yaw * side));
      const r = 0.155 - i * 0.0105;
      b.solid(new CylinderGeometry(r * 0.94, r, length * 1.1, 6, 1, true), matrix, gold, { anim });
    }
    b.solid(new SphereGeometry(0.27, 8, 6), place(0.8 * side, 0.3, -0.62), gold, { anim });
    b.solid(new SphereGeometry(0.2, 8, 6), place(2.21 * side, 0.45, -1.62), gold, { anim });
    b.solid(new SphereGeometry(0.12, 8, 6), place(2.21 * side, 0.6, -1.66), bright, { mat: GLOW_MAT, anim });
    b.solid(new OctahedronGeometry(0.16), place(4.3 * side, 0.62, -0.42, 0, 0, 0, 1, 0.6, 2.2), bright, { mat: GLOW_MAT, anim });
  }
}

function buildTail(b, livery) {
  const { mid, bright, gold } = livery;
  const tintA = new Color(1, 1, 1);
  const root = new Vector3();
  const along = new Vector3(0, 0, 1);
  const normal = new Vector3(0, 1, 0);
  const layers = [
    { count: 13, length: 3.75, width: 1.12, cell: 'eye', mat: [0.25, 1.15, 0.6], reach: 1 },
    { count: 12, length: 2.85, width: 0.98, cell: 'eye', mat: [0.25, 1.0, 0.6], reach: 0.92 },
    { count: 9, length: 2.0, width: 0.8, cell: 'eye', mat: [0.25, 0.85, 0.6], reach: 0.82 },
    { count: 9, length: 1.2, width: 0.52, cell: 'blade', mat: [0.9, 0.1, 0.3], reach: 0.8 }
  ];
  layers.forEach((layer, l) => {
    for (let i = 0; i < layer.count; i++) {
      const f = ((i / (layer.count - 1)) * 2 - 1) * layer.reach;
      const eye = layer.cell === 'eye';
      feather(b, {
        root, along, normal, length: layer.length * (1 - 0.1 * f * f), width: layer.width, cell: layer.cell,
        segments: eye ? 9 : 4, bend: 0.12, ridge: 0.05,
        from: eye ? tintA.clone().lerp(mid, 0.35) : gold, to: eye ? tintA.clone().lerp(bright, 0.18) : gold,
        mat: layer.mat, anim: [2, f, l + (i % 2) * 0.35, i * 1.3 + l]
      });
    }
  });
  b.solid(new SphereGeometry(0.34, 12, 8), place(0, 0.26, 2.12, 0, 0, 0, 1, 0.8, 1.1), gold);
}

const cache = new Map();

export function craftGeometry(slot) {
  const key = slot % LIVERIES.length;
  if (!cache.has(key)) {
    const b = new CraftBuilder();
    const livery = LIVERIES[key];
    buildBody(b, livery);
    buildEngine(b, livery);
    buildWings(b, livery);
    buildTail(b, livery);
    cache.set(key, b.build());
  }
  return cache.get(key);
}
