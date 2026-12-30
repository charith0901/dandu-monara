import { BufferGeometry, Color, Float32BufferAttribute, Matrix3, Matrix4, Euler, Quaternion, Vector3 } from 'three';

const point = new Vector3();
const direction = new Vector3();
const normalMatrix = new Matrix3();
const identity = new Matrix4();
const white = new Color(1, 1, 1);
const black = new Color(0, 0, 0);
const euler = new Euler();
const quaternion = new Quaternion();
const position = new Vector3();
const scaling = new Vector3();

export function place(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new Matrix4().compose(
    position.set(x, y, z),
    quaternion.setFromEuler(euler.set(rx, ry, rz)),
    scaling.set(sx, sy, sz)
  );
}

export class GeometryBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.glows = [];
    this.indices = [];
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  vertex(p, n, uv, color, glow) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.uvs.push(uv[0], uv[1]);
    this.colors.push(color.r, color.g, color.b);
    this.glows.push(glow.r, glow.g, glow.b);
    return this.vertexCount - 1;
  }

  add(source, matrix = identity, { color = white, glow = black, uvScale = 1, planar = 0, shade = null } = {}) {
    const base = this.vertexCount;
    const p = source.attributes.position;
    const n = source.attributes.normal;
    const uv = source.attributes.uv;
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(matrix);
      direction.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
      let u = uv ? uv.getX(i) * uvScale : 0;
      let v = uv ? uv.getY(i) * uvScale : 0;
      if (planar) {
        const ax = Math.abs(direction.x);
        const ay = Math.abs(direction.y);
        const az = Math.abs(direction.z);
        if (ay > ax && ay > az) {
          u = point.x * planar;
          v = point.z * planar;
        } else if (ax > az) {
          u = point.z * planar;
          v = point.y * planar;
        } else {
          u = point.x * planar;
          v = point.y * planar;
        }
      }
      const s = shade ? shade(point, direction) : 1;
      this.positions.push(point.x, point.y, point.z);
      this.normals.push(direction.x, direction.y, direction.z);
      this.uvs.push(u, v);
      this.colors.push(color.r * s, color.g * s, color.b * s);
      this.glows.push(glow.r, glow.g, glow.b);
    }
    if (source.index) {
      for (let i = 0; i < source.index.count; i++) this.indices.push(base + source.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.indices.push(base + i);
    }
    source.dispose();
    return this;
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('glow', new Float32BufferAttribute(this.glows, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}
