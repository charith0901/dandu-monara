import { CANYON, clearanceAt, locate, pointOnPath } from '../shared/canyon.js';
import { BOOST_SPEED, CRAFT_RADIUS, CRUISE_SPEED } from '../shared/constants.js';
import { approach, clamp, forwardOf, setHeading, wrapAngle } from './math.js';

export const MAX_PITCH = 0.7;
export const YAW_RATE = 1.9;
const BOOST_YAW_RATE = 1.5;
const FAST_FACTOR = 1.25;
const ROLL_SECONDS = 0.7;
const ROLL_COST = 0.22;
const ROLL_SLIDE = 26;
const BOOST_DRAIN = 0.34;
const ENERGY_REGEN = 0.17;
const BOOST_RESTART = 0.15;
const FLOOR = CANYON.floor + 4;
const CEILING = CANYON.ceiling - 6;
const SOFT_EDGE = 18;
const LOOK_AHEAD = 0.95;
const AHEAD_MARGIN = 17;
const GUIDE_RATE = 1.7;
const WALL_MARGIN = CRAFT_RADIUS + 1.4;

const direction = [0, 0, 0];
let obstacles = [];
let spheres = new Float64Array(0);
let tallest = 0;

export function setObstacles(list) {
  obstacles = list;
  spheres = new Float64Array(list.length * 4);
  tallest = 0;
  list.forEach(({ p, r }, index) => {
    spheres.set([p[0], p[1], p[2], r], index * 4);
    tallest = Math.max(tallest, p[1] + r);
  });
}

export function insideObstacle(x, y, z) {
  if (y > tallest) return false;
  for (let i = 0; i < spheres.length; i += 4) {
    const dx = x - spheres[i];
    const dz = z - spheres[i + 2];
    const r = spheres[i + 3];
    if (dx > r || dx < -r || dz > r || dz < -r) continue;
    const dy = y - spheres[i + 1];
    if (dx * dx + dy * dy + dz * dz < r * r) return true;
  }
  return false;
}

export function getObstacles() {
  return obstacles;
}

export const isDodging = (craft) => craft.roll !== 0 && Math.abs(craft.roll) < 0.8;

function updateRoll(craft, input, dt) {
  if (craft.roll !== 0) {
    const next = craft.roll + (Math.sign(craft.roll) * dt) / ROLL_SECONDS;
    craft.roll = Math.abs(next) >= 1 ? 0 : next;
  } else if (input.roll && craft.energy >= ROLL_COST) {
    craft.energy -= ROLL_COST;
    craft.roll = (Math.sign(input.roll) * dt) / ROLL_SECONDS;
  }
}

function updateSpeed(craft, input, dt) {
  const canBoost = craft.boost ? craft.energy > 0 : craft.energy > BOOST_RESTART;
  craft.boost = input.boost && canBoost ? 1 : 0;
  const change = craft.boost ? -BOOST_DRAIN : ENERGY_REGEN;
  craft.energy = clamp(craft.energy + change * dt, 0, 1);
  const base = craft.boost ? BOOST_SPEED : CRUISE_SPEED;
  const target = craft.fast > 0 ? base * FAST_FACTOR : base;
  craft.speed += (target - craft.speed) * approach(2.8, dt);
}

const yielding = (craft, input) => clamp(1 - Math.max(Math.abs(input.x), Math.abs(craft.bank)) * 1.4, 0, 1);

function guideAhead(craft, input, yaw, dt) {
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  const reach = craft.speed * LOOK_AHEAD;
  const limit = GUIDE_RATE * yielding(craft, input) * dt;
  let nearest = Infinity;
  let away = 0;
  for (let i = 0; i < spheres.length; i += 4) {
    const r = spheres[i + 3];
    const ox = spheres[i] - craft.p[0];
    const oz = spheres[i + 2] - craft.p[2];
    const along = ox * dx + oz * dz;
    if (along < 0 || along > reach + r || along >= nearest || Math.abs(spheres[i + 1] - craft.p[1]) > r + CRAFT_RADIUS) continue;
    const aside = oz * dx - ox * dz;
    if (Math.abs(aside) >= r + CRAFT_RADIUS + 1) continue;
    nearest = along;
    away = aside >= 0 ? limit : -limit;
  }
  if (away !== 0) return yaw + away;
  const aheadX = craft.p[0] + dx * reach;
  const aheadZ = craft.p[2] + dz * reach;
  if (clearanceAt(aheadX, aheadZ) >= AHEAD_MARGIN) return yaw;
  const ahead = locate(aheadX, aheadZ);
  const { tangent } = pointOnPath(ahead.angle);
  const sense = dx * tangent.x + dz * tangent.z >= 0 ? 1 : -1;
  const error = wrapAngle(Math.atan2(-tangent.x * sense, -tangent.z * sense) - yaw);
  const urgency = clamp((AHEAD_MARGIN - ahead.clearance) / AHEAD_MARGIN, 0, 1);
  return yaw + clamp(error, -limit * urgency, limit * urgency);
}

function steerFromWall(craft, input, yaw, dt) {
  if (clearanceAt(craft.p[0], craft.p[2]) >= SOFT_EDGE) return yaw;
  const place = locate(craft.p[0], craft.p[2]);
  const { tangent, outward } = pointOnPath(place.angle);
  const side = Math.sign(place.lateral) || 1;
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  const heading = (dx * outward.x + dz * outward.z) * side;
  if (heading <= -0.05) return yaw;
  const along = dx * tangent.x + dz * tangent.z >= 0 ? 1 : -1;
  const tx = tangent.x * along - outward.x * side * 0.12;
  const tz = tangent.z * along - outward.z * side * 0.12;
  const error = wrapAngle(Math.atan2(-tx, -tz) - yaw);
  const urgency = clamp((SOFT_EDGE - place.clearance) / (SOFT_EDGE - WALL_MARGIN), 0, 1);
  const limit = 3.4 * urgency * yielding(craft, input) * dt;
  return yaw + clamp(error, -limit, limit);
}

function collideWithWall(craft, dt) {
  if (clearanceAt(craft.p[0], craft.p[2]) >= WALL_MARGIN) return;
  const place = locate(craft.p[0], craft.p[2]);
  const side = Math.sign(place.lateral) || 1;
  const { outward } = pointOnPath(place.angle);
  const push = (WALL_MARGIN - place.clearance) * side;
  craft.p[0] -= outward.x * push;
  craft.p[2] -= outward.z * push;
  craft.speed *= 1 - 0.9 * dt;
}

function avoidObstacles(craft, yaw, dt) {
  let turned = yaw;
  for (let i = 0; i < spheres.length; i += 4) {
    const dx = craft.p[0] - spheres[i];
    const dy = craft.p[1] - spheres[i + 1];
    const dz = craft.p[2] - spheres[i + 2];
    const reach = spheres[i + 3] + CRAFT_RADIUS;
    const squared = dx * dx + dy * dy + dz * dz;
    if (squared >= reach * reach) continue;
    const length = Math.sqrt(squared) || 1;
    const push = (reach - length) / length;
    craft.p[0] += dx * push;
    craft.p[1] += dy * push;
    craft.p[2] += dz * push;
    const side = Math.cos(turned) * dx - Math.sin(turned) * dz;
    turned -= (side >= 0 ? 1 : -1) * 2.6 * dt;
  }
  return turned;
}

export function stepCraft(craft, input, dt) {
  forwardOf(craft.q, direction);
  let yaw = Math.atan2(-direction[0], -direction[2]);
  let pitch = Math.asin(clamp(direction[1], -1, 1));

  updateRoll(craft, input, dt);
  updateSpeed(craft, input, dt);

  craft.bank += (clamp(input.x, -1, 1) - craft.bank) * approach(7, dt);
  yaw -= craft.bank * (craft.boost ? BOOST_YAW_RATE : YAW_RATE) * dt;

  const lowest = -MAX_PITCH * clamp((craft.p[1] - FLOOR) / SOFT_EDGE, 0, 1);
  const highest = MAX_PITCH * clamp((CEILING - craft.p[1]) / SOFT_EDGE, 0, 1);
  const wanted = clamp(clamp(input.y, -1, 1) * MAX_PITCH, lowest, highest);
  pitch += (wanted - pitch) * approach(4.2, dt);

  yaw = guideAhead(craft, input, yaw, dt);
  yaw = steerFromWall(craft, input, yaw, dt);
  yaw = avoidObstacles(craft, yaw, dt);
  setHeading(craft.q, yaw, pitch);

  const flat = Math.cos(pitch) * craft.speed * dt;
  const slide = craft.roll === 0 ? 0 : Math.sign(craft.roll) * ROLL_SLIDE * Math.sin(Math.abs(craft.roll) * Math.PI) * dt;
  craft.p[0] += -Math.sin(yaw) * flat + Math.cos(yaw) * slide;
  craft.p[1] = clamp(craft.p[1] + Math.sin(pitch) * craft.speed * dt, FLOOR, CEILING);
  craft.p[2] += -Math.cos(yaw) * flat - Math.sin(yaw) * slide;
  collideWithWall(craft, dt);
  return craft;
}
