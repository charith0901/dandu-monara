export function multiply(out, a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

export function multiplyInverse(out, a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  out[0] = -aw * bx + ax * bw - ay * bz + az * by;
  out[1] = -aw * by + ax * bz + ay * bw - az * bx;
  out[2] = -aw * bz - ax * by + ay * bx + az * bw;
  out[3] = aw * bw + ax * bx + ay * by + az * bz;
  return out;
}

export function normalize(q) {
  const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  for (let i = 0; i < 4; i++) q[i] /= length;
  return q;
}

export function blend(out, a, b, t) {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  for (let i = 0; i < 4; i++) out[i] = a[i] + (b[i] * sign - a[i]) * t;
  return normalize(out);
}
