import { CANYON, locate } from '../shared/canyon.js';
import { BOLT_LIFE, BOLT_SPEED, CRAFT_RADIUS, TRIPLE_SPREAD } from '../shared/constants.js';
import { getObstacles, isDodging } from './flight.js';
import { forwardOf, setHeading } from './math.js';

export const MAX_BOLTS = 128;
const HIT_RADIUS = CRAFT_RADIUS + 1.1;
const MUZZLE_OFFSET = 4;
const direction = [0, 0, 0];

const emptyBolt = () => ({ active: false, by: null, slot: 0, life: 0, p: [0, 0, 0], d: [0, 0, 0], q: [0, 0, 0, 1] });

function segmentDistanceSquared(from, step, center) {
  const lengthSquared = step[0] ** 2 + step[1] ** 2 + step[2] ** 2;
  const x = center[0] - from[0];
  const y = center[1] - from[1];
  const z = center[2] - from[2];
  const t = Math.min(1, Math.max(0, (x * step[0] + y * step[1] + z * step[2]) / lengthSquared));
  return (x - step[0] * t) ** 2 + (y - step[1] * t) ** 2 + (z - step[2] * t) ** 2;
}

export function createBoltPool() {
  const list = Array.from({ length: MAX_BOLTS }, emptyBolt);
  const step = [0, 0, 0];
  let cursor = 0;

  function add(shooter, p, yaw, pitch) {
    const bolt = list[cursor];
    cursor = (cursor + 1) % MAX_BOLTS;
    bolt.active = true;
    bolt.by = shooter.id;
    bolt.slot = shooter.slot;
    bolt.life = BOLT_LIFE;
    setHeading(bolt.q, yaw, pitch);
    forwardOf(bolt.q, bolt.d);
    for (let i = 0; i < 3; i += 1) bolt.p[i] = p[i] + bolt.d[i] * MUZZLE_OFFSET;
  }

  function fire(shooter, p, q, triple) {
    forwardOf(q, direction);
    const yaw = Math.atan2(-direction[0], -direction[2]);
    const pitch = Math.asin(Math.max(-1, Math.min(1, direction[1])));
    add(shooter, p, yaw, pitch);
    if (!triple) return;
    add(shooter, p, yaw + TRIPLE_SPREAD, pitch);
    add(shooter, p, yaw - TRIPLE_SPREAD, pitch);
  }

  function blocked(p) {
    if (p[1] <= CANYON.floor || p[1] > CANYON.wallHeight) return true;
    if (locate(p[0], p[2]).clearance <= 0) return true;
    for (const obstacle of getObstacles()) {
      const dx = p[0] - obstacle.p[0];
      const dy = p[1] - obstacle.p[1];
      const dz = p[2] - obstacle.p[2];
      if (dx * dx + dy * dy + dz * dz < obstacle.r * obstacle.r) return true;
    }
    return false;
  }

  function update(dt, crafts, onHit) {
    for (const bolt of list) {
      if (!bolt.active) continue;
      for (let i = 0; i < 3; i += 1) step[i] = bolt.d[i] * BOLT_SPEED * dt;
      for (const craft of crafts) {
        if (craft.id === bolt.by || !craft.alive || isDodging(craft)) continue;
        if (segmentDistanceSquared(bolt.p, step, craft.p) > HIT_RADIUS * HIT_RADIUS) continue;
        bolt.active = false;
        onHit?.(bolt, craft);
        break;
      }
      if (!bolt.active) continue;
      for (let i = 0; i < 3; i += 1) bolt.p[i] += step[i];
      bolt.life -= dt;
      if (bolt.life <= 0 || blocked(bolt.p)) bolt.active = false;
    }
  }

  function clear() {
    for (const bolt of list) bolt.active = false;
  }

  return { list, fire, update, clear };
}
