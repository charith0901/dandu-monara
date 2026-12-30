import { locate, pointOnPath } from '../shared/canyon.js';
import {
  COUNTDOWN_SECONDS,
  CRUISE_SPEED,
  FAST_SECONDS,
  FIRE_INTERVAL,
  MATCH_SECONDS,
  MAX_HP,
  PICKUP_RADIUS,
  PICKUP_RESPAWN_SECONDS,
  PICKUP_TYPES,
  RESPAWN_SECONDS,
  SHIELD_SECONDS,
  SPAWN_SHIELD_SECONDS,
  TRIPLE_SECONDS
} from '../shared/constants.js';
import { aimShot } from './aim.js';
import { createBoltPool } from './bolts.js';
import { createBot } from './bots.js';
import { getObstacles, stepCraft } from './flight.js';
import { TAU, distance, setHeading } from './math.js';

const PICKUP_COUNT = 12;
const QUEUE_TARGET = 3;
const STARVED_TICKS = 15;
const START_SPREAD = 0.52;
const RESPAWN_DISTANCE = 0.42;
const BOT_AIM = 0.35;
const BOT_CONE = 0.12;
const IDLE = Object.freeze({ x: 0, y: 0, fire: false, boost: false, roll: 0 });

const createCraftState = ({ id, slot, name, bot }) => ({
  id,
  slot,
  name,
  bot: Boolean(bot),
  p: [0, 45, 0],
  q: [0, 0, 0, 1],
  speed: CRUISE_SPEED,
  bank: 0,
  boost: 0,
  roll: 0,
  energy: 1,
  hp: MAX_HP,
  alive: true,
  respawn: 0,
  shield: 0,
  triple: 0,
  fast: 0,
  score: 0
});

function clearOfObstacles(point) {
  return getObstacles().every(({ p, r }) => Math.hypot(point.x - p[0], point.y - p[1], point.z - p[2]) > r + 14);
}

function openPoint(angle, lateral, height) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const point = pointOnPath(angle + attempt * 0.02, lateral, height);
    if (clearOfObstacles(point)) return point;
  }
  return pointOnPath(angle, 0, height);
}

function place(craft, angle, sense, lateral, height) {
  const point = openPoint(angle, lateral, height);
  craft.p[0] = point.x;
  craft.p[1] = point.y;
  craft.p[2] = point.z;
  setHeading(craft.q, Math.atan2(-point.tangent.x * sense, -point.tangent.z * sense), 0);
  craft.speed = CRUISE_SPEED;
  craft.bank = 0;
  craft.boost = 0;
  craft.roll = 0;
  craft.energy = 1;
}

function createPickups() {
  return Array.from({ length: PICKUP_COUNT }, (_, id) => {
    const angle = ((id + 0.5) / PICKUP_COUNT) * TAU;
    const point = openPoint(angle, Math.sin(id * 2.4) * 24, 42 + Math.sin(id * 1.7) * 20);
    return { id, type: PICKUP_TYPES[id % PICKUP_TYPES.length], p: [point.x, point.y, point.z], active: true };
  });
}

export function createMatch(players, { duration = MATCH_SECONDS } = {}) {
  const bolts = createBoltPool();
  const aim = [0, 0, 0, 1];
  const pilots = new Map();
  const pickupTimers = new Array(PICKUP_COUNT).fill(0);
  let events = [];

  const state = {
    tick: 0,
    time: 0,
    timeLeft: duration,
    phase: 'countdown',
    crafts: players.map(createCraftState),
    pickups: createPickups()
  };

  const startAngle = Math.random() * TAU;
  const order = state.crafts.map((_, index) => index).sort(() => Math.random() - 0.5);
  state.crafts.forEach((craft, index) => {
    const seat = order[index];
    const sense = seat % 2 === 0 ? 1 : -1;
    place(craft, startAngle - sense * START_SPREAD, sense, seat < 2 ? -14 : 14, 48);
    pilots.set(craft.id, { bot: craft.bot ? createBot() : null, queue: [], last: IDLE, ack: 0, starved: 0, cooldown: 0 });
  });

  const emit = (event) => events.push(event);

  function setInput(id, input, seq = 0) {
    const pilot = pilots.get(id);
    if (!pilot || pilot.bot) return;
    pilot.queue.push({ seq, input: { x: input.x, y: input.y, fire: input.fire, boost: input.boost, roll: input.roll } });
  }

  function shoot(craft, pilot) {
    pilot.cooldown = FIRE_INTERVAL;
    aimShot(craft, state.crafts, aim, craft.bot ? BOT_AIM : undefined, craft.bot ? BOT_CONE : undefined);
    const triple = craft.triple > 0;
    bolts.fire(craft, craft.p, aim, triple);
    emit({ type: 'shot', id: craft.id, p: [...craft.p], q: [...aim], kind: triple ? 'triple' : 'single' });
  }

  function drive(craft, pilot, input, dt) {
    const wasRolling = craft.roll !== 0;
    stepCraft(craft, input, dt);
    if (!wasRolling && craft.roll !== 0) emit({ type: 'roll', id: craft.id });
    pilot.cooldown -= dt;
    if (input.fire && pilot.cooldown <= 0 && state.phase === 'play') shoot(craft, pilot);
  }

  function driveFromQueue(craft, pilot, dt) {
    if (pilot.queue.length === 0) {
      pilot.starved += 1;
      if (pilot.starved > STARVED_TICKS) drive(craft, pilot, { ...pilot.last, roll: 0, fire: false }, dt);
      return;
    }
    pilot.starved = 0;
    const count = pilot.queue.length > QUEUE_TARGET ? Math.min(4, pilot.queue.length - QUEUE_TARGET + 1) : 1;
    for (let i = 0; i < count; i += 1) {
      const command = pilot.queue.shift();
      pilot.last = command.input;
      pilot.ack = command.seq;
      drive(craft, pilot, command.input, dt);
    }
  }

  function skipQueue(pilot) {
    if (pilot.queue.length === 0) return;
    pilot.ack = pilot.queue[pilot.queue.length - 1].seq;
    pilot.queue.length = 0;
  }

  function revive(craft) {
    const rivals = state.crafts.filter((other) => other.id !== craft.id && other.alive);
    const rival = rivals[Math.floor(Math.random() * rivals.length)];
    const around = rival ? locate(rival.p[0], rival.p[2]).angle : Math.random() * TAU;
    const sense = Math.random() < 0.5 ? 1 : -1;
    place(craft, around - sense * RESPAWN_DISTANCE, sense, Math.random() * 36 - 18, 36 + Math.random() * 30);
    craft.alive = true;
    craft.hp = MAX_HP;
    craft.respawn = 0;
    craft.shield = SPAWN_SHIELD_SECONDS;
    emit({ type: 'spawn', id: craft.id, p: [...craft.p] });
  }

  function countDown(craft, dt) {
    craft.shield = Math.max(0, craft.shield - dt);
    craft.triple = Math.max(0, craft.triple - dt);
    craft.fast = Math.max(0, craft.fast - dt);
  }

  function onHit(bolt, craft) {
    if (state.phase !== 'play') return;
    const p = [...bolt.p];
    if (craft.shield > 0) {
      emit({ type: 'hit', id: craft.id, by: bolt.by, p, kind: 'shield' });
      return;
    }
    const shooter = state.crafts.find((other) => other.id === bolt.by);
    if (shooter) shooter.score += 1;
    craft.hp -= 1;
    emit({ type: 'hit', id: craft.id, by: bolt.by, p, kind: 'hull' });
    if (craft.hp > 0) return;
    craft.hp = 0;
    craft.alive = false;
    craft.respawn = RESPAWN_SECONDS;
    craft.triple = 0;
    craft.fast = 0;
    craft.boost = 0;
    craft.roll = 0;
    emit({ type: 'kill', id: craft.id, by: bolt.by, p: [...craft.p] });
  }

  function grant(craft, type) {
    if (type === 'shield') craft.shield = SHIELD_SECONDS;
    if (type === 'triple') craft.triple = TRIPLE_SECONDS;
    if (type === 'speed') {
      craft.fast = FAST_SECONDS;
      craft.energy = 1;
    }
  }

  function updatePickups(dt) {
    state.pickups.forEach((pickup, index) => {
      if (!pickup.active) {
        pickupTimers[index] -= dt;
        if (pickupTimers[index] <= 0) pickup.active = true;
        return;
      }
      const taker = state.crafts.find((craft) => craft.alive && distance(craft.p, pickup.p) < PICKUP_RADIUS);
      if (!taker) return;
      grant(taker, pickup.type);
      pickup.active = false;
      pickupTimers[index] = PICKUP_RESPAWN_SECONDS;
      emit({ type: 'pickup', id: taker.id, p: [...pickup.p], kind: pickup.type });
    });
  }

  function updateClock(dt) {
    state.tick += 1;
    state.time += dt;
    if (state.phase === 'countdown' && state.time >= COUNTDOWN_SECONDS) state.phase = 'play';
    else if (state.phase === 'play') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.timeLeft > 0) return;
      state.phase = 'over';
      bolts.clear();
      emit({ type: 'end' });
    }
  }

  function step(dt) {
    updateClock(dt);
    for (const craft of state.crafts) {
      const pilot = pilots.get(craft.id);
      if (!craft.alive) {
        skipQueue(pilot);
        craft.respawn = Math.max(0, craft.respawn - dt);
        if (craft.respawn <= 0) revive(craft);
        continue;
      }
      countDown(craft, dt);
      if (pilot.bot) drive(craft, pilot, pilot.bot.think(craft, state, bolts.list, dt), dt);
      else driveFromQueue(craft, pilot, dt);
    }
    bolts.update(dt, state.crafts, onHit);
    if (state.phase === 'play') updatePickups(dt);
  }

  function replaceWithBot(id) {
    const craft = state.crafts.find((other) => other.id === id);
    const pilot = pilots.get(id);
    if (!craft || !pilot || pilot.bot) return;
    craft.bot = true;
    pilot.queue.length = 0;
    pilot.bot = createBot();
  }

  function takeEvents() {
    const taken = events;
    events = [];
    return taken;
  }

  function acks() {
    const result = {};
    for (const [id, pilot] of pilots) if (!pilot.bot) result[id] = pilot.ack;
    return result;
  }

  return { state, bolts, setInput, step, takeEvents, acks, replaceWithBot };
}
