import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, LatheGeometry,
  Matrix3, Matrix4, OctahedronGeometry, Quaternion, Sphere, SphereGeometry, TorusGeometry, Vector2, Vector3
} from 'three';
import { SLOT_COLORS } from '../shared/constants.js';
import { place } from './builder.js';

const TAU = Math.PI * 2;
let detail = 1;
const cut = (n, least) => Math.max(least, Math.round(n * detail));
const orb = (r, w, h, ...rest) => new SphereGeometry(r, cut(w, 4), cut(h, 3), ...rest);
const hoop = (r, t, m, n) => new TorusGeometry(r, t, cut(m, 3), cut(n, 6));
const drum = (a, b, h, n, ...rest) => new CylinderGeometry(a, b, h, cut(n, 3), ...rest);
const cone = (r, h, n) => new ConeGeometry(r, h, cut(n, 3));
const turned = (points, n) => new LatheGeometry(points, cut(n, 6));
const CELLS = { hide: [0, 0.5], panel: [0.5, 0.5], wood: [0, 0], gold: [0.5, 0] };
const INSET = 0.006;
const GLOW_UV = [0.975, 0.025];
const METAL = [0.92, 0, 0];
const WOOD = [0, 0, 0];
const CLOTH = [0, 0, 1];
const SKIN = [0.12, 0, 0];
const REGALIA = [0.5, 0, 0.35];
const BODY = [0, 0, 0, 0];
const RIDER = [5, 0, 0, 0];

const TIMBER = new Color(0.62, 0.225, 0.085);
const DARKWOOD = new Color(0.27, 0.09, 0.042);
const BRASS = new Color(0.92, 0.50, 0.17);
const IRON = new Color(0.40, 0.25, 0.15);
const GILT = new Color(1.42, 0.86, 0.26);
const PLANK = new Color(0.86, 0.30, 0.115);
const REGAL = new Color(1.75, 1.08, 0.34);
const BRONZED = new Color(0.66, 0.30, 0.145);
const HAIR = new Color(0.06, 0.03, 0.022);
const SHADE = new Color(0.10, 0.045, 0.025);

export function clothColor(slot) {
  const color = new Color(SLOT_COLORS[slot % SLOT_COLORS.length]);
  return color.multiplyScalar(slot % SLOT_COLORS.length === 3 ? 1.05 : 1.5);
}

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
    d.aMat.push(mat[0], mat[1], mat[2]);
    d.aAnim.push(anim[0], anim[1], anim[2], anim[3]);
    return this.count - 1;
  }

  solid(source, matrix, color, { mat = METAL, cell = 'gold', anim = BODY, mirror = false } = {}) {
    const p = source.attributes.position;
    const n = source.attributes.normal;
    const uv = source.attributes.uv;
    const point = new Vector3();
    const normal = new Vector3();
    const normals = new Matrix3().getNormalMatrix(matrix);
    const glowing = mat[1] > 1;
    const [cu, cv] = CELLS[cell];
    const low = cell === 'gold' ? 0.06 : INSET;
    const span = cell === 'gold' ? 0.42 : 0.5 - INSET * 2;
    for (const side of mirror ? [1, -1] : [1]) {
      const base = this.count;
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(matrix);
        normal.fromBufferAttribute(n, i).applyMatrix3(normals).normalize();
        point.x *= side;
        normal.x *= side;
        const u = glowing ? GLOW_UV[0] : cu + INSET + (uv.getX(i) % 1.0001) * (cell === 'gold' ? 0.42 : 0.5 - INSET * 2);
        const v = glowing ? GLOW_UV[1] : cv + low + (uv.getY(i) % 1.0001) * span;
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

  rod(from, to, r0, r1, color, options = {}, sides = 7) {
    const a = new Vector3(...from);
    const axis = new Vector3(...to).sub(a);
    const length = axis.length();
    const matrix = new Matrix4().compose(
      a.clone().addScaledVector(axis, 0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()),
      new Vector3(1, 1, 1)
    );
    this.solid(drum(r1, r0, length, sides, 1, true), matrix, color, { mat: WOOD, cell: 'wood', ...options });
  }

  spear(from, to, r, options = {}) {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const axis = b.clone().sub(a).normalize();
    this.rod(from, to, r, r * 0.8, DARKWOOD, options, 6);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);
    const set = (offset, scale) => new Matrix4().compose(b.clone().addScaledVector(axis, offset), turn, new Vector3(1, 1, scale));
    this.solid(drum(r * 1.7, r * 1.7, r * 2.4, 7), set(-r * 1.6, 1), BRASS, { ...options, mat: METAL, cell: 'gold' });
    this.solid(cone(r * 2.1, r * 7.5, 4), set(r * 3.2, 0.45), IRON, { ...options, mat: METAL, cell: 'gold' });
  }

  build() {
    const g = new BufferGeometry();
    const sizes = { position: 3, normal: 3, uv: 2, color: 3, aMat: 3, aAnim: 4 };
    for (const [name, size] of Object.entries(sizes)) g.setAttribute(name, new Float32BufferAttribute(this.data[name], size));
    g.setIndex(this.indices);
    return g;
  }
}

function loft(builder, points, { segments: rings, sides: around, paint, cell = 'wood', repeat = 1, anim = BODY }) {
  const segments = cut(rings, 6);
  const sides = cut(around, 6);
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(0, p[1], p[0])), false, 'centripetal');
  const radii = new CatmullRomCurve3(points.map((p, i) => new Vector3(p[2], p[3], i * 0.001)), false, 'centripetal');
  const [cu, cv] = CELLS[cell];
  const base = builder.count;
  const x = new Vector3(1, 0, 0);
  const n = new Vector3();
  const p = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const t = curve.getPoint(u);
    const forward = curve.getTangent(u).normalize();
    const up = new Vector3().crossVectors(forward, x).normalize();
    const r = radii.getPoint(u);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.copy(t).addScaledVector(x, s * r.x).addScaledVector(up, c * r.y);
      n.copy(x).multiplyScalar(s / Math.max(0.05, r.x)).addScaledVector(up, c / Math.max(0.05, r.y)).normalize();
      const { color, mat } = paint(u, a);
      builder.vertex(p, n, cu + INSET + (j / sides) * (0.5 - INSET * 2), cv + INSET + ((u * repeat) % 1.0001) * (0.5 - INSET * 2), color, mat, anim);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < sides; j++) {
      const a = base + i * (sides + 1) + j;
      const b = a + sides + 1;
      builder.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

const slatProfile = t => (t < 0.6 ? 0.72 + 0.28 * (t / 0.6) : Math.pow(Math.max(0, 1 - Math.pow((t - 0.6) / 0.4, 2.4)), 0.6));
const panelProfile = t => {
  if (t < 0.45) return 0.24 + 0.30 * t;
  if (t < 0.79) return 0.375 + 0.625 * Math.sin(((t - 0.45) / 0.34) * Math.PI * 0.5);
  return Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.79) / 0.21, 2)));
};

function feather(builder, { root, along, normal, length, width, cell, bend = 0, segments: joints = 6, from, to, mat, anim, ridge = 0.08 }) {
  const segments = cell === 'panel' ? cut(joints, 6) : cut(joints, 2);
  const direction = along.clone().normalize();
  const n = normal.clone().addScaledVector(direction, -normal.dot(direction)).normalize();
  const side = new Vector3().crossVectors(direction, n).normalize();
  const profile = cell === 'panel' ? panelProfile : slatProfile;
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
      q.copy(p).addScaledVector(side, s * w * width * 0.5).addScaledVector(n, s === 0 ? ridge * w * width : 0);
      m.copy(n).addScaledVector(side, s * 0.4).normalize();
      const u = cell === 'panel' ? 0.5 + s * 0.5 * w : 0.5 + s * 0.12;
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

function buildHull(b, cloth) {
  const tone = new Color();
  const stations = [
    [2.35, 0.34, 0.2, 0.16], [1.8, 0.2, 0.62, 0.48], [0.9, 0.04, 0.96, 0.78], [-0.3, 0, 1.06, 0.88],
    [-1.3, 0.1, 0.9, 0.8], [-1.95, 0.28, 0.58, 0.58], [-2.35, 0.45, 0.24, 0.3], [-2.5, 0.52, 0.06, 0.08]
  ];
  loft(b, stations, {
    segments: 20, sides: 20, repeat: 1.4,
    paint(u, a) {
      const under = Math.cos(a);
      tone.copy(TIMBER).lerp(DARKWOOD, under < -0.2 ? 0.55 : 0.08);
      return { color: tone.clone(), mat: WOOD };
    }
  });
  for (const [z, y, rx, ry, t] of [[1.45, 0.12, 0.8, 0.64, 0.05], [0.62, 0.02, 1.01, 0.83, 0.06], [-0.75, 0.03, 1.03, 0.88, 0.06], [-1.55, 0.16, 0.8, 0.74, 0.05]]) {
    b.solid(hoop(1, t, 5, 26), place(0, y, z, 0, 0, 0, rx, ry, 2.2), BRASS);
  }
  b.solid(hoop(1, 0.085, 6, 24), place(0, 0.80, 0.18, Math.PI / 2, 0, 0, 0.66, 0.92, 1.3), DARKWOOD, { mat: WOOD, cell: 'wood' });
  b.solid(drum(0.64, 0.6, 0.06, 20), place(0, 0.80, 0.18, 0, 0, 0, 1, 1, 1.4), SHADE, { mat: WOOD, cell: 'wood' });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    b.solid(orb(0.055, 6, 4), place(Math.cos(a) * 0.66, 0.91, 0.18 + Math.sin(a) * 0.92), GILT);
  }
  b.solid(new BoxGeometry(0.05, 0.34, 2.5), place(1.0, 0.2, 0.0, 0, 0, -0.12), cloth, { mat: [0.1, 0, 0.3], cell: 'hide', mirror: true });
  for (let i = 0; i < 5; i++) b.solid(drum(0.13, 0.13, 0.06, 10), place(1.035, 0.2, -0.96 + i * 0.48, 0, 0, Math.PI / 2 - 0.12), GILT, { mirror: true });
  const keel = [[2.2, 0.1], [1.0, -0.72], [-0.4, -0.88], [-1.6, -0.62], [-2.5, 0.1], [-2.95, 0.9]];
  for (let i = 0; i < keel.length - 1; i++) b.rod([0, keel[i][1], keel[i][0]], [0, keel[i + 1][1], keel[i + 1][0]], 0.11, 0.11, DARKWOOD);
  {
    const x = 0.78;
    const run = [[-2.45, -0.82], [-2.2, -1.12], [-1.6, -1.26], [1.5, -1.26], [1.95, -1.16]];
    for (let i = 0; i < run.length - 1; i++) b.rod([x, run[i][1], run[i][0]], [x, run[i + 1][1], run[i + 1][0]], 0.062, 0.062, DARKWOOD, { mirror: true }, 6);
    for (const z of [-1.1, 0.1, 1.2]) {
      b.rod([x, -1.24, z], [0.5, -0.5, z + 0.12], 0.045, 0.045, IRON, { mirror: true, mat: METAL, cell: 'gold' }, 5);
      b.solid(drum(0.09, 0.09, 0.16, 7), place(x, -1.26, z, Math.PI / 2), BRASS, { mirror: true });
    }
  }
}

function buildProw(b, cloth) {
  const tone = new Color();
  const neck = [
    [-1.75, 0.1, 0.44, 0.44], [-2.4, 0.55, 0.36, 0.38], [-2.82, 1.15, 0.27, 0.31], [-2.95, 1.8, 0.21, 0.26],
    [-3.0, 2.4, 0.18, 0.21], [-3.2, 2.78, 0.21, 0.21], [-3.55, 2.86, 0.23, 0.2], [-3.85, 2.76, 0.12, 0.12]
  ];
  loft(b, neck, {
    segments: 26, sides: 12, repeat: 1,
    paint(u) {
      const band = Math.floor(u * 13) % 2;
      if (u > 0.16 && u < 0.78) tone.copy(cloth).lerp(TIMBER, band ? 0.1 : 0.82);
      else tone.copy(TIMBER);
      return { color: tone.clone(), mat: WOOD };
    }
  });
  for (const [z, y, r, tilt] of [[-2.1, 0.33, 0.43, 0.9], [-2.64, 0.86, 0.33, 0.95], [-2.91, 1.5, 0.255, 1.35], [-2.98, 2.12, 0.205, 1.5]]) {
    b.solid(hoop(r, 0.05, 5, 16), place(0, y, z, tilt, 0, 0, 1, 1.1, 1.8), BRASS);
  }
  b.solid(cone(0.115, 0.62, 7), place(0, 2.64, -4.08, -1.9, 0, 0, 0.8, 1, 1.05), BRASS);
  b.solid(orb(0.075, 8, 6), place(0.2, 2.9, -3.56), GILT, { mirror: true });
  b.solid(orb(0.036, 6, 5), place(0.262, 2.9, -3.585), HAIR, { mat: WOOD, cell: 'hide', mirror: true });
  for (let i = 0; i < 7; i++) {
    const f = (i - 3) / 3;
    const reach = 0.88 - Math.abs(f) * 0.12;
    const matrix = place(0, 2.98, -3.3, 0.62).multiply(place(0, 0, 0, 0, 0, -f * 0.66));
    b.solid(drum(0.014, 0.022, reach, 4), matrix.clone().multiply(place(0, reach / 2, 0)), BRASS);
    b.solid(new OctahedronGeometry(0.105), matrix.clone().multiply(place(0, reach + 0.06, 0, 0, 0, 0, 1, 1.6, 0.45)), i % 2 ? GILT : cloth, { mat: [0.35, 0, 0], cell: 'hide' });
  }
}

const POD = 1.337;

function buildPods(b) {
  const engine = [3, 0, 0, 0];
  const glow = new Color(0.04, 0.2, 0.15);
  const both = { mirror: true };
  const body = [[0.12, -1.25], [0.2, -1.1], [0.3, -0.9], [0.37, -0.55], [0.38, 0.35], [0.32, 0.6], [0.27, 0.8], [0.34, 1.05], [0.42, 1.3], [0.38, 1.32], [0.24, 1.05]];
  b.solid(turned(body.map(([r, y]) => new Vector2(r, y)), 14), place(POD, -0.34, 0.35, Math.PI / 2), BRASS, both);
  b.solid(cone(0.13, 0.55, 7), place(POD, -0.34, -1.12, -Math.PI / 2), IRON, both);
  for (const [z, r] of [[-0.4, 0.38], [0.1, 0.4], [0.62, 0.39], [1.12, 0.31], [1.62, 0.42]]) b.solid(hoop(r, 0.045, 5, 16), place(POD, -0.34, z), IRON, both);
  b.solid(orb(0.29, 12, 8), place(POD, -0.34, 1.48, 0, 0, 0, 1, 1, 0.55), glow, { mat: [0, 2.4, 0], anim: engine, mirror: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    b.solid(new BoxGeometry(0.06, 0.045, 0.7), place(POD + Math.cos(a) * 0.4, -0.34 + Math.sin(a) * 0.4, 0.1, 0, 0, a), DARKWOOD, { mat: WOOD, cell: 'wood', mirror: true });
  }
  b.rod([0.72, 0.02, 0.1], [POD, -0.2, 0.1], 0.13, 0.11, DARKWOOD, both);
  b.rod([0.72, 0.02, -0.5], [POD, -0.24, -0.35], 0.09, 0.08, DARKWOOD, both);
  b.rod([POD, -0.72, 0.5], [POD, -0.72, -1.75], 0.12, 0.085, BRASS, { mirror: true, mat: METAL, cell: 'gold' }, 8);
  for (const z of [0.45, -0.3, -1.0, -1.7]) b.solid(hoop(0.115, 0.034, 5, 10), place(POD, -0.72, z), IRON, both);
}

const RIBS = 7;

function leading(s, out) {
  return out.set(0.86 + 3.95 * s, 0.2 + 0.3 * s, -0.95 - 0.5 * Math.sin(Math.PI * Math.min(1, s * 1.1)) + 1.05 * s * s);
}

function trailing(s, out) {
  return out.set(0.86 + 3.6 * s, 0.05 + 0.32 * s, 1.75 + 0.3 * Math.sin(Math.PI * s) - 0.75 * s * s * s);
}

function buildWings(b, cloth) {
  const a = new Vector3();
  const c = new Vector3();
  const p = new Vector3();
  const du = new Vector3();
  const dv = new Vector3();
  const tone = new Color();
  const step = detail < 0.7 ? 2 : 3;
  const columns = (RIBS - 1) * step;
  const rows = detail < 0.7 ? 4 : 6;
  const surface = (s, t, out) => {
    leading(s, a);
    trailing(s, c);
    const slack = Math.sin(Math.PI * ((s * (RIBS - 1)) % 1));
    const chord = t * (1 - 0.13 * slack);
    out.copy(a).lerp(c, chord);
    out.y += 0.26 * Math.sin(Math.PI * Math.pow(chord, 0.75)) - 0.09 * slack * Math.sin(Math.PI * t);
    return out;
  };
  const [cu, cv] = CELLS.wood;
  for (const side of [1, -1]) {
    const anim = [1, side, 0, 0];
    const base = b.count;
    for (let i = 0; i <= columns; i++) {
      const s = i / columns;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        surface(s, t, p);
        surface(Math.min(1, s + 0.02), t, du).sub(surface(Math.max(0, s - 0.02), t, dv));
        const n = surface(s, Math.min(1, t + 0.05), dv).sub(surface(s, Math.max(0, t - 0.05), c.clone())).cross(du).normalize();
        const dye = s > 0.79 ? 1 : 0;
        const hem = t > 0.93 ? 1 : 0;
        tone.copy(PLANK).lerp(TIMBER, (Math.floor(s * (RIBS - 1)) % 2) * 0.5).lerp(cloth, dye).lerp(BRASS, hem * 0.6);
        b.vertex(new Vector3(p.x * side, p.y, p.z), new Vector3(n.x * side, n.y, n.z), cu + INSET + t * (0.5 - INSET * 2), cv + INSET + s * (0.5 - INSET * 2), tone, dye ? CLOTH : WOOD, anim);
      }
    }
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const v = base + i * (rows + 1) + j;
        const w = v + rows + 1;
        if (side > 0) b.indices.push(v, v + 1, w, v + 1, w + 1, w);
        else b.indices.push(v, w, v + 1, v + 1, w, w + 1);
      }
    }
    for (let i = 0; i < 8; i++) {
      leading(i / 8, a);
      leading((i + 1) / 8, c);
      b.rod([a.x * side, a.y, a.z], [c.x * side, c.y, c.z], 0.125 - i * 0.008, 0.117 - i * 0.008, DARKWOOD, { anim }, 6);
    }
    for (let i = 0; i < RIBS; i++) {
      const s = i / (RIBS - 1);
      const marks = [0, 0.35, 0.7, 1].map(t => surface(s, t, new Vector3()));
      marks.forEach((m, k) => {
        m.y += 0.07;
        if (k < 3) b.rod([m.x * side, m.y, m.z], [marks[k + 1].x * side, marks[k + 1].y + 0.07, marks[k + 1].z], 0.052, 0.046, DARKWOOD, { anim }, 5);
      });
      const end = marks[3];
      const lean = 0.10 + 0.13 * s;
      b.spear([end.x * side, end.y - 0.02, end.z - 0.1], [(end.x + lean) * side, end.y + 0.16, end.z + 0.72], 0.047, { anim });
      if (i > 0) {
        leading(s, a);
        b.solid(hoop(0.13, 0.036, 5, 10), place(a.x * side, a.y, a.z, 0, Math.PI / 2), BRASS, { anim });
      }
    }
    for (let l = 0; l < 2; l++) {
      const count = l ? 11 : 13;
      for (let i = 0; i < count; i++) {
        const s = 0.02 + (i / (count - 1)) * 0.95;
        leading(s, a);
        a.y += l ? 0.12 : 0.09;
        a.z += 0.04;
        const angle = 1.56 - s * 0.38;
        feather(b, {
          root: new Vector3(a.x * side, a.y + i * 0.003, a.z), along: new Vector3(Math.cos(angle) * side, l ? 0.10 : 0.12, Math.sin(angle)), normal: new Vector3(0, 1, 0),
          length: (l ? 0.62 : 1.05) * (1 - 0.18 * s), width: 0.40, segments: 3, bend: -0.2, cell: 'wood',
          from: l ? BRASS : TIMBER, to: l ? GILT : TIMBER, mat: l ? METAL : WOOD, anim
        });
      }
    }
    leading(1, a);
    b.spear([a.x * side, a.y, a.z], [(a.x + 0.6) * side, a.y + 0.08, a.z + 0.24], 0.07, { anim });
  }
}

function buildTail(b, cloth) {
  const root = new Vector3();
  const along = new Vector3(0, 0, 1);
  const normal = new Vector3(0, 1, 0);
  const deep = cloth.clone().multiplyScalar(0.72);
  const stem = TIMBER.clone().lerp(cloth, 0.3);
  const layers = [
    { count: 11, length: 3.35, width: 1.16, cell: 'panel', mat: CLOTH, reach: 1, from: deep, to: cloth },
    { count: 10, length: 2.35, width: 0.92, cell: 'panel', mat: CLOTH, reach: 0.9, from: stem, to: cloth },
    { count: 9, length: 1.15, width: 0.46, cell: 'wood', mat: METAL, reach: 0.82, from: BRASS, to: GILT }
  ];
  layers.forEach((layer, l) => {
    for (let i = 0; i < layer.count; i++) {
      const f = ((i / (layer.count - 1)) * 2 - 1) * layer.reach;
      feather(b, {
        root, along, normal, length: layer.length * (1 - 0.08 * f * f), width: layer.width, cell: layer.cell,
        segments: l < 2 ? 9 : 3, bend: 0.12, ridge: 0.05, from: layer.from, to: layer.to, mat: layer.mat, anim: [2, f, l + (i % 2) * 0.35, i * 1.3 + l]
      });
    }
  });
  b.solid(orb(0.3, 10, 7), place(0, 0.34, 2.2, 0, 0, 0, 1.1, 0.8, 1.1), BRASS);
}

function buildCrown(b, x, y, z, r, tilt, color) {
  const at = matrix => place(x, y, z, 0, 0, tilt).multiply(matrix);
  const options = { anim: RIDER };
  b.solid(orb(r, 8, 7), at(place(0, 0, 0, 0, 0, 0, 0.9, 1.1, 0.95)), BRONZED, { ...options, mat: SKIN, cell: 'hide' });
  b.solid(orb(r * 1.05, 8, 6), at(place(0, r * 0.05, r * 0.24, 0, 0, 0, 0.95, 1.12, 0.92)), HAIR, { ...options, mat: SKIN, cell: 'hide' });
  b.solid(drum(r * 1.0, r * 1.16, r * 0.85, 9), at(place(0, r * 0.6, r * 0.08)), REGAL, { ...options, mat: REGALIA });
  b.solid(drum(r * 0.62, r * 0.84, r * 0.6, 8), at(place(0, r * 1.24, 0)), BRASS, options);
  b.solid(hoop(r * 0.84, r * 0.13, 4, 9), at(place(0, r * 1.0, 0, Math.PI / 2)), color, { ...options, mat: [0.3, 0, 0], cell: 'hide' });
  b.solid(cone(r * 0.56, r * 1.5, 7), at(place(0, r * 2.2, 0)), REGAL, { ...options, mat: REGALIA });
}

function buildRider(b, cloth) {
  const y = 0.82;
  const z = 0.22;
  const skin = { mat: SKIN, cell: 'hide', anim: RIDER };
  const gold = { anim: RIDER, mat: REGALIA };
  const lathe = (points, n = 12) => turned(points.map(([r, h]) => new Vector2(r, h)), n);
  b.solid(lathe([[0.40, 0.02], [0.38, 0.2], [0.31, 0.6], [0.27, 0.95], [0.24, 1.02]], 14), place(0, y, z, 0, 0, 0, 1.05, 1, 0.82), cloth, { mat: CLOTH, cell: 'hide', anim: RIDER });
  b.solid(hoop(0.4, 0.035, 5, 18), place(0, y + 0.05, z, Math.PI / 2, 0, 0, 1.05, 0.82, 1), REGAL, gold);
  b.solid(drum(0.27, 0.27, 0.13, 14), place(0, y + 1.0, z, 0, 0, 0, 1.05, 1, 0.85), REGAL, gold);
  b.solid(new BoxGeometry(0.2, 0.72, 0.03), place(0, y + 0.62, z - 0.27, 0.12), REGAL, gold);
  b.solid(lathe([[0.22, 1.02], [0.235, 1.16], [0.29, 1.36], [0.345, 1.54], [0.31, 1.68], [0.14, 1.76], [0.1, 1.86]], 14), place(0, y, z, 0, 0, 0, 1.08, 1, 0.66), BRONZED, skin);
  b.solid(hoop(0.2, 0.055, 5, 16), place(0, y + 1.68, z - 0.01, Math.PI / 2 - 0.12, 0, 0, 1.25, 0.95, 1), REGAL, gold);
  for (const s of [1, -1]) {
    b.solid(orb(0.135, 9, 7), place(s * 0.37, y + 1.58, z), BRONZED, skin);
    b.solid(orb(0.215, 9, 6, 0, TAU, 0, Math.PI * 0.55), place(s * 0.40, y + 1.60, z, 0, 0, -s * 0.5), REGAL, gold);
  }
  const arm = (points) => {
    b.rod(points[0], points[1], 0.105, 0.085, BRONZED, skin, 8);
    b.rod(points[1], points[2], 0.09, 0.062, BRONZED, skin, 8);
    b.solid(orb(0.09, 7, 6), place(...points[1]), BRONZED, skin);
    b.solid(orb(0.085, 7, 6), place(...points[2]), BRONZED, skin);
    const middle = i => new Vector3(...points[i]).lerp(new Vector3(...points[i + 1]), i ? 0.8 : 0.45);
    for (const i of [0, 1]) {
      const m = middle(i);
      const axis = new Vector3(...points[i + 1]).sub(new Vector3(...points[i])).normalize();
      const matrix = new Matrix4().compose(m, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis), new Vector3(1, 1, 1));
      b.solid(drum(i ? 0.088 : 0.115, i ? 0.088 : 0.115, 0.1, 9), matrix, REGAL, gold);
    }
  };
  arm([[-0.38, y + 1.56, z], [-0.72, y + 1.22, z - 0.12], [-0.5, y + 0.92, z - 0.62]]);
  arm([[0.38, y + 1.56, z], [0.80, y + 1.34, z + 0.04], [0.98, y + 1.72, z - 0.18]]);
  b.rod([-0.5, y - 0.2, z - 0.72], [-0.5, y + 1.02, z - 0.6], 0.035, 0.03, DARKWOOD, {}, 6);
  b.solid(orb(0.075, 8, 6), place(-0.5, y + 1.04, z - 0.6), GILT);
  b.rod([0.22, y - 0.2, z - 0.72], [0.22, y + 0.72, z - 0.66], 0.03, 0.026, DARKWOOD, {}, 6);
  b.solid(hoop(0.24, 0.035, 5, 16), place(0, y + 0.55, z - 0.86, -0.5), BRASS);
  b.spear([0.98, y - 0.05, z - 0.16], [0.98, y + 3.35, z - 0.2], 0.036, { anim: RIDER });

  const banner = (origin, across, down, columns, rows, taper, color, phase) => {
    const base = b.count;
    const o = new Vector3(...origin);
    const u = new Vector3(...across);
    const v = new Vector3(...down);
    const n = new Vector3().crossVectors(u, v).normalize();
    const [cu, cv] = CELLS.hide;
    const p = new Vector3();
    const tone = new Color();
    for (let i = 0; i <= columns; i++) {
      for (let j = 0; j <= rows; j++) {
        const s = i / columns;
        const t = j / rows;
        const [ss, tt] = taper(s, t);
        p.copy(o).addScaledVector(u, ss).addScaledVector(v, tt);
        tone.copy(color).lerp(GILT, t > 0.92 || (phase === 0 && (s < 0.01 || s > 0.99)) ? 0.8 : 0);
        b.vertex(p, n, cu + INSET + s * 0.48, cv + INSET + t * 0.48, tone, CLOTH, [4, phase ? s : t, phase, s * 2]);
        if (i < columns && j < rows) {
          const a = base + i * (rows + 1) + j;
          b.indices.push(a, a + rows + 1, a + 1, a + 1, a + rows + 1, a + rows + 2);
        }
      }
    }
  };
  banner([-0.36, y + 1.66, z + 0.2], [0.72, 0, 0], [0, -1.35, 0.85], 6, 8, (s, t) => [0.5 + (s - 0.5) * (0.72 + 0.62 * t), t], cloth, 0);
  banner([0.98, y + 3.05, z - 0.16], [0, -0.12, 1.75], [0, -0.72, 0], 8, 4, (s, t) => [s, 0.5 * s * 0.7 + t * (1 - 0.7 * s)], cloth, 1);

  const head = y + 2.0;
  for (const s of [1, -1]) {
    b.solid(orb(0.034, 6, 5), place(s * 0.064, head + 0.02, z - 0.185, 0, 0, 0, 1.2, 0.8, 0.6), new Color(1, 0.95, 0.85), { anim: RIDER, mat: WOOD, cell: 'hide' });
    b.solid(new BoxGeometry(0.095, 0.026, 0.04), place(s * 0.05, head - 0.085, z - 0.19, 0, 0, s * 0.45), HAIR, { anim: RIDER, mat: WOOD, cell: 'hide' });
  }
  buildCrown(b, 0, head, z - 0.02, 0.185, 0, cloth);
  [0.30, 0.52, 0.72, 0.9].forEach((x, i) => {
    const r = 0.142 - i * 0.012;
    for (const s of [1, -1]) buildCrown(b, s * x, head - 0.01 - i * 0.012 + 0.02 * i * i * 0.4, z + 0.03 + i * 0.03, r, -s * (0.09 + i * 0.075), cloth);
  });
  buildCrown(b, 0, head + 0.66, z, 0.105, 0, cloth);
}

const cache = new Map();

export function craftGeometry(slot, fineness = 1) {
  const index = slot % SLOT_COLORS.length;
  const key = `${index}/${fineness}`;
  if (!cache.has(key)) {
    detail = fineness;
    const b = new CraftBuilder();
    const cloth = clothColor(index);
    buildHull(b, cloth);
    buildProw(b, cloth);
    buildPods(b);
    buildWings(b, cloth);
    buildTail(b, cloth);
    buildRider(b, cloth);
    const geometry = b.build();
    geometry.boundingSphere = new Sphere(new Vector3(0, 0.6, 0), 8.5);
    cache.set(key, geometry);
  }
  return cache.get(key);
}

export const POD_OFFSET = POD;
