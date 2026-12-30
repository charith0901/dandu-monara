import { findTarget } from '../sim/aim.js';
import { MAX_PITCH } from '../sim/flight.js';
import { clamp, forwardOf, wrapAngle } from '../sim/math.js';

const CONE = 0.3;
const TURN_GAIN = 1.8;
const TURN_LIMIT = 0.32;
const CLIMB_LIMIT = 0.4;

const lead = [0, 0, 0];
const forward = [0, 0, 0];

export function assistAim(input, craft, crafts) {
  if (!craft?.alive || !findTarget(craft, crafts, lead, CONE)) return input;
  forwardOf(craft.q, forward);
  const turn = wrapAngle(Math.atan2(-lead[0], -lead[2]) - Math.atan2(-forward[0], -forward[2]));
  const climb = Math.asin(clamp(lead[1], -1, 1)) / MAX_PITCH - input.y;
  input.x += clamp(-turn * TURN_GAIN, -TURN_LIMIT, TURN_LIMIT) * (1 - Math.abs(input.x));
  input.y = clamp(input.y + clamp(climb, -CLIMB_LIMIT, CLIMB_LIMIT) * (1 - Math.abs(input.y)), -1, 1);
  return input;
}
