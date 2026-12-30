import { CANYON, locate, pointOnPath } from '../shared/canyon.js';
import { BOLT_SPEED } from '../shared/constants.js';
import { MAX_PITCH } from './flight.js';
import { clamp, distance, forwardOf, wrapAngle } from './math.js';

const between = (low, high) => low + Math.random() * (high - low);

export function createBot() {
  const input = { x: 0, y: 0, fire: false, boost: false, roll: 0 };
  const goal = [0, 0, 0];
  const forward = [0, 0, 0];
  const motion = [0, 0, 0];
  const skill = between(0.55, 0.85);
  let targetId = null;
  let retarget = 0;
  let breakOff = 0;
  let burst = 0;
  let rest = between(0.4, 1.2);
  let dodgeCheck = 0;
  let time = between(0, 100);
  let lane = between(-22, 22);
  let height = between(26, 62);

  function chooseTarget(self, crafts) {
    let lowest = Infinity;
    targetId = null;
    for (const craft of crafts) {
      if (craft.id === self.id || !craft.alive) continue;
      const cost = distance(craft.p, self.p) * between(0.6, 1.5) + (craft.shield > 0 ? 120 : 0);
      if (cost >= lowest) continue;
      lowest = cost;
      targetId = craft.id;
    }
    retarget = between(2.5, 4.5);
    lane = between(-22, 22);
    height = between(24, 66);
  }

  function followCanyon(place, sense) {
    const point = pointOnPath(place.angle + sense * 0.17, lane, height);
    goal[0] = point.x;
    goal[1] = point.y;
    goal[2] = point.z;
  }

  function nearbyPickup(self, pickups) {
    for (const pickup of pickups) {
      if (!pickup.active) continue;
      const range = distance(pickup.p, self.p);
      if (range > 110 || range < 1) continue;
      const facing = (pickup.p[0] - self.p[0]) * forward[0] + (pickup.p[1] - self.p[1]) * forward[1] + (pickup.p[2] - self.p[2]) * forward[2];
      if (facing / range > 0.82) return pickup;
    }
    return null;
  }

  function threatened(self, bolts) {
    for (const bolt of bolts) {
      if (!bolt.active || bolt.by === self.id) continue;
      const x = self.p[0] - bolt.p[0];
      const y = self.p[1] - bolt.p[1];
      const z = self.p[2] - bolt.p[2];
      const along = x * bolt.d[0] + y * bolt.d[1] + z * bolt.d[2];
      if (along < 0 || along > 70) continue;
      if (x * x + y * y + z * z - along * along < 30) return true;
    }
    return false;
  }

  function think(self, state, bolts, dt) {
    time += dt;
    retarget -= dt;
    breakOff -= dt;
    dodgeCheck -= dt;
    forwardOf(self.q, forward);

    let target = state.crafts.find((craft) => craft.id === targetId);
    if (retarget <= 0 || !target?.alive) {
      chooseTarget(self, state.crafts);
      target = state.crafts.find((craft) => craft.id === targetId);
    }

    const place = locate(self.p[0], self.p[2]);
    const tangent = pointOnPath(place.angle).tangent;
    const sense = forward[0] * tangent.x + forward[2] * tangent.z >= 0 ? 1 : -1;
    const pickup = nearbyPickup(self, state.pickups);
    let range = Infinity;
    let attacking = false;

    if (target) {
      range = distance(target.p, self.p);
      const apart = wrapAngle(locate(target.p[0], target.p[2]).angle - place.angle);
      if (range < 32 && breakOff <= 0) breakOff = between(1.2, 2.2);
      if (breakOff > 0) followCanyon(place, sense);
      else if (Math.abs(apart) * CANYON.radius > 170) followCanyon(place, Math.sign(apart));
      else {
        attacking = true;
        forwardOf(target.q, motion);
        const travel = range / BOLT_SPEED;
        const wobble = (range * 0.042) / skill;
        goal[0] = target.p[0] + motion[0] * target.speed * travel + Math.sin(time * 1.3) * wobble;
        goal[1] = target.p[1] + motion[1] * target.speed * travel + Math.sin(time * 1.9 + 2) * wobble * 0.7;
        goal[2] = target.p[2] + motion[2] * target.speed * travel + Math.cos(time * 1.1) * wobble;
      }
    } else followCanyon(place, sense);

    if (pickup && (!attacking || range > 120)) {
      attacking = false;
      goal[0] = pickup.p[0];
      goal[1] = pickup.p[1];
      goal[2] = pickup.p[2];
    }

    const x = goal[0] - self.p[0];
    const y = goal[1] - self.p[1];
    const z = goal[2] - self.p[2];
    const flat = Math.hypot(x, z);
    const yaw = Math.atan2(-forward[0], -forward[2]);
    const turn = wrapAngle(Math.atan2(-x, -z) - yaw);
    const climb = Math.atan2(y, flat);
    input.x = clamp(-turn * 2.4, -1, 1);
    input.y = clamp(climb / MAX_PITCH, -1, 1);

    const aligned = attacking && range < 240 && Math.abs(turn) < 0.13 && Math.abs(climb - Math.asin(clamp(forward[1], -1, 1))) < 0.12;
    if (burst > 0) burst -= dt;
    else rest -= dt;
    if (aligned && burst <= 0 && rest <= 0) {
      burst = between(0.5, 1) * skill;
      rest = between(0.35, 1) / skill;
    }
    input.fire = aligned && burst > 0;
    input.boost = self.energy > 0.45 && Math.abs(turn) < 0.4 && (range > 200 || breakOff > 0);
    input.roll = 0;
    if (dodgeCheck <= 0 && threatened(self, bolts)) {
      dodgeCheck = between(0.8, 1.8);
      if (Math.random() < 0.4 * skill) input.roll = place.lateral * sense > 0 ? 1 : -1;
    }
    return input;
  }

  return { think };
}
