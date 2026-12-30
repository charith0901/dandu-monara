import { lerp } from '../sim/math.js';

const TELEPORT = 40;

export const createPose = () => ({ p: [0, 0, 0], q: [0, 0, 0, 1], bank: 0, roll: 0 });

export function copyPose(from, to) {
  for (let i = 0; i < 3; i += 1) to.p[i] = from.p[i];
  for (let i = 0; i < 4; i += 1) to.q[i] = from.q[i];
  to.bank = from.bank;
  to.roll = from.roll;
  return to;
}

export function blendPose(from, to, t, out) {
  const gap = Math.hypot(to.p[0] - from.p[0], to.p[1] - from.p[1], to.p[2] - from.p[2]);
  if (gap > TELEPORT) return copyPose(to, out);
  for (let i = 0; i < 3; i += 1) out.p[i] = lerp(from.p[i], to.p[i], t);
  let dot = 0;
  for (let i = 0; i < 4; i += 1) dot += from.q[i] * to.q[i];
  const sign = dot < 0 ? -1 : 1;
  let length = 0;
  for (let i = 0; i < 4; i += 1) {
    out.q[i] = lerp(from.q[i] * sign, to.q[i], t);
    length += out.q[i] ** 2;
  }
  length = Math.sqrt(length) || 1;
  for (let i = 0; i < 4; i += 1) out.q[i] /= length;
  out.bank = lerp(from.bank, to.bank, t);
  out.roll = from.roll === 0 || to.roll === 0 || Math.sign(from.roll) !== Math.sign(to.roll) ? to.roll : lerp(from.roll, to.roll, t);
  return out;
}
