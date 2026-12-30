export const TAU = Math.PI * 2;

export const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);
export const lerp = (from, to, t) => from + (to - from) * t;
export const approach = (rate, dt) => 1 - Math.exp(-rate * dt);

export function wrapAngle(angle) {
  let wrapped = (angle + Math.PI) % TAU;
  if (wrapped < 0) wrapped += TAU;
  return wrapped - Math.PI;
}

export function setHeading(q, yaw, pitch) {
  const cy = Math.cos(yaw / 2);
  const sy = Math.sin(yaw / 2);
  const cp = Math.cos(pitch / 2);
  const sp = Math.sin(pitch / 2);
  q[0] = cy * sp;
  q[1] = sy * cp;
  q[2] = -sy * sp;
  q[3] = cy * cp;
  return q;
}

export function setHeadingFromDirection(q, x, y, z) {
  const flat = Math.hypot(x, z);
  return setHeading(q, Math.atan2(-x, -z), Math.atan2(y, flat));
}

export function forwardOf(q, out) {
  const [x, y, z, w] = q;
  out[0] = -2 * (x * z + w * y);
  out[1] = -2 * (y * z - w * x);
  out[2] = -(1 - 2 * (x * x + y * y));
  return out;
}

export function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
