import { BOLT_SPEED } from '../shared/constants.js';
import { forwardOf, setHeadingFromDirection } from './math.js';

const RANGE = 270;
const CONE = 0.17;
const STRENGTH = 0.9;

const forward = [0, 0, 0];
const motion = [0, 0, 0];
const best = [0, 0, 0];

export function findTarget(shooter, crafts, lead = best, cone = CONE) {
  forwardOf(shooter.q, forward);
  let chosen = null;
  let closest = Math.cos(cone);
  for (const craft of crafts) {
    if (craft.id === shooter.id || !craft.alive) continue;
    const gapX = craft.p[0] - shooter.p[0];
    const gapY = craft.p[1] - shooter.p[1];
    const gapZ = craft.p[2] - shooter.p[2];
    const range = Math.hypot(gapX, gapY, gapZ);
    if (range > RANGE || range < 6) continue;
    forwardOf(craft.q, motion);
    let x = gapX;
    let y = gapY;
    let z = gapZ;
    for (let pass = 0; pass < 3; pass += 1) {
      const travel = (craft.speed * Math.hypot(x, y, z)) / BOLT_SPEED;
      x = gapX + motion[0] * travel;
      y = gapY + motion[1] * travel;
      z = gapZ + motion[2] * travel;
    }
    const length = Math.hypot(x, y, z);
    const match = (x * forward[0] + y * forward[1] + z * forward[2]) / length;
    if (match <= closest) continue;
    closest = match;
    chosen = craft;
    lead[0] = x / length;
    lead[1] = y / length;
    lead[2] = z / length;
  }
  return chosen;
}

export function aimShot(shooter, crafts, out, strength = STRENGTH, cone = CONE) {
  const target = findTarget(shooter, crafts, best, cone);
  forwardOf(shooter.q, forward);
  if (!target) {
    for (let i = 0; i < 4; i += 1) out[i] = shooter.q[i];
    return out;
  }
  return setHeadingFromDirection(
    out,
    forward[0] + (best[0] - forward[0]) * strength,
    forward[1] + (best[1] - forward[1]) * strength,
    forward[2] + (best[2] - forward[2]) * strength
  );
}
