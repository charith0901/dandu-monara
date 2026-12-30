import { NET_HZ, SIM_HZ } from '../shared/constants.js';
import { blend } from './rotation.js';

const BUFFER_SIZE = 24;
const MIN_DELAY = 1.6 / NET_HZ;
const MAX_DELAY = 0.3;
const MAX_EXTRAPOLATION = 0.15;
const MAX_CLOCK_ERROR = 0.5;
const TELEPORT_SPEED = 250;
const SMOOTH_FIELDS = ['speed', 'bank', 'energy'];

function copyCraft(target, source) {
  const { p, q } = target;
  Object.assign(target, source);
  target.p = p;
  target.q = q;
  return target;
}

function findCraft(crafts, index, id) {
  const guess = crafts[index];
  return guess?.id === id ? guess : crafts.find((craft) => craft.id === id);
}

function jumped(a, b, span) {
  const distance = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  return a.alive !== b.alive || distance > TELEPORT_SPEED * span;
}

export function createInterpolator() {
  const buffer = [];
  const output = [];
  let offset = null;
  let jitter = 0;
  let delay = 2 / NET_HZ;
  let clock = 0;
  let lastNow = 0;

  function reset() {
    buffer.length = 0;
    offset = null;
    jitter = 0;
    delay = 2 / NET_HZ;
  }

  function push(state, now = performance.now()) {
    const time = state.tick / SIM_HZ;
    const newest = buffer.at(-1);
    if (newest && time === newest.time) {
      newest.crafts = state.crafts;
      return;
    }
    if (newest && time < newest.time) reset();
    const sample = now / 1000 - time;
    if (offset === null || Math.abs(sample - offset) > MAX_CLOCK_ERROR) {
      offset = sample;
      clock = 0;
    } else {
      const error = sample - offset;
      offset += error * 0.08;
      jitter += (Math.abs(error) - jitter) * 0.08;
    }
    buffer.push({ time, crafts: state.crafts });
    if (buffer.length > BUFFER_SIZE) buffer.shift();
  }

  function advance(now) {
    const seconds = now / 1000;
    const dt = Math.min(0.1, Math.max(0, seconds - lastNow));
    lastNow = seconds;
    const wanted = Math.min(MAX_DELAY, MIN_DELAY + jitter * 3);
    delay += (wanted - delay) * Math.min(1, dt * 2);
    const target = seconds - offset - delay;
    if (!clock || Math.abs(target - clock) > MAX_CLOCK_ERROR) {
      clock = target;
    } else {
      clock += dt;
      clock += (target - clock) * Math.min(1, dt * 5);
    }
  }

  function sampleCraft(target, a, b, before, after, t, span) {
    copyCraft(target, a);
    if (jumped(a, b, span)) {
      for (let i = 0; i < 3; i++) target.p[i] = a.p[i];
      for (let i = 0; i < 4; i++) target.q[i] = a.q[i];
      return;
    }
    const smoothBefore = before && !jumped(before.craft, a, before.span);
    const smoothAfter = after && !jumped(b, after.craft, after.span);
    const t2 = t * t;
    const t3 = t2 * t;
    for (let i = 0; i < 3; i++) {
      const step = b.p[i] - a.p[i];
      const startSlope = smoothBefore ? ((b.p[i] - before.craft.p[i]) * span) / (span + before.span) : step;
      const endSlope = smoothAfter ? ((after.craft.p[i] - a.p[i]) * span) / (span + after.span) : step;
      target.p[i] = a.p[i] * (2 * t3 - 3 * t2 + 1)
        + startSlope * (t3 - 2 * t2 + t)
        + b.p[i] * (3 * t2 - 2 * t3)
        + endSlope * (t3 - t2);
    }
    blend(target.q, a.q, b.q, t);
    for (const key of SMOOTH_FIELDS) {
      if (typeof a[key] === 'number') target[key] = a[key] + (b[key] - a[key]) * t;
    }
    if (typeof a.roll === 'number') {
      const continues = Math.abs(b.roll - a.roll) < 0.6 && a.roll * b.roll >= 0 && Math.abs(b.roll) >= Math.abs(a.roll);
      if (continues) target.roll = a.roll + (b.roll - a.roll) * t;
      else if (a.roll !== 0 && b.roll === 0) target.roll = a.roll + (Math.sign(a.roll) - a.roll) * t;
    }
  }

  function extrapolateCraft(target, a, b, span, ahead) {
    copyCraft(target, b);
    const factor = a && !jumped(a, b, span) && b.alive !== false ? ahead / span : 0;
    for (let i = 0; i < 3; i++) target.p[i] = b.p[i] + (factor ? (b.p[i] - a.p[i]) * factor : 0);
    for (let i = 0; i < 4; i++) target.q[i] = b.q[i];
  }

  function neighbour(frame, index, id, span) {
    const craft = frame && findCraft(frame.crafts, index, id);
    return craft ? { craft, span } : null;
  }

  function sample(now = performance.now()) {
    if (!buffer.length) {
      output.length = 0;
      return output;
    }
    advance(now);
    let index = buffer.length - 1;
    while (index > 0 && buffer[index].time > clock) index--;
    const from = buffer[index];
    const to = buffer[index + 1];
    const previous = buffer[index - 1];
    const following = buffer[index + 2];
    const source = from.crafts;
    output.length = source.length;
    for (let i = 0; i < source.length; i++) {
      const a = source[i];
      output[i] ??= { p: [0, 0, 0], q: [0, 0, 0, 1] };
      const b = to && findCraft(to.crafts, i, a.id);
      if (b) {
        const span = to.time - from.time;
        const t = Math.max(0, Math.min(1, (clock - from.time) / span));
        const before = previous && neighbour(previous, i, a.id, from.time - previous.time);
        const after = following && neighbour(following, i, a.id, following.time - to.time);
        sampleCraft(output[i], a, b, before, after, t, span);
      } else {
        const ahead = Math.max(0, Math.min(MAX_EXTRAPOLATION, clock - from.time));
        const last = previous && findCraft(previous.crafts, i, a.id);
        extrapolateCraft(output[i], last, a, previous ? from.time - previous.time : 1, ahead);
      }
    }
    return output;
  }

  return { push, sample, reset };
}
