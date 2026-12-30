import { MAX_PITCH, YAW_RATE } from '../sim/flight.js';
import { clamp } from '../sim/math.js';

const KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'fire', KeyF: 'fire',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyQ: 'rollLeft', KeyE: 'rollRight'
};
const TICK = 1 / 60;
const STICK_TRAVEL = 0.42;
const MOUSE_SENSITIVITY = 0.003;
const MOUSE_TURN_GAIN = 3.4;
const MOUSE_TURN_LIMIT = 1.4;
const MOUSE_HOLD_TICKS = 50;
const MOUSE_LEVEL_RATE = 0.022;
const KEY_PRESS_RATE = 0.075;
const KEY_RELEASE_RATE = 0.16;
const KEY_CLIMB = 0.8;

const curve = (value) => Math.sign(value) * Math.abs(value) ** 1.35;

export function createInput({ surface, stickZone, stick, knob, fire, boost, roll, onRelease }) {
  const input = { x: 0, y: 0, fire: false, boost: false, roll: 0 };
  const finePointer = window.matchMedia('(pointer: fine)');
  const held = new Set();
  const touch = { id: null, x: 0, y: 0, originX: 0, originY: 0, fire: false, boost: false };
  const mouse = { turn: 0, climb: 0, idle: 0, fire: false, boost: false };
  const keys = { x: 0, y: 0 };
  let pendingRoll = 0;
  let enabled = false;

  function moveKnob() {
    const travel = stick.offsetWidth * STICK_TRAVEL * 0.5;
    knob.style.transform = `translate(${touch.x * travel}px, ${-touch.y * travel}px)`;
  }

  function stickDown(event) {
    if (!enabled || touch.id !== null || event.pointerType === 'mouse') return;
    event.preventDefault();
    touch.id = event.pointerId;
    stickZone.setPointerCapture(event.pointerId);
    const zone = stickZone.getBoundingClientRect();
    const half = stick.offsetWidth / 2;
    touch.originX = clamp(event.clientX, zone.left + half, zone.right - half);
    touch.originY = clamp(event.clientY, zone.top + half, zone.bottom - half);
    stick.style.left = `${touch.originX - zone.left - half}px`;
    stick.style.top = `${touch.originY - zone.top - half}px`;
    stick.classList.add('held');
    stickMove(event);
  }

  function stickMove(event) {
    if (event.pointerId !== touch.id) return;
    const travel = stick.offsetWidth * STICK_TRAVEL;
    let x = (event.clientX - touch.originX) / travel;
    let y = (touch.originY - event.clientY) / travel;
    const length = Math.hypot(x, y);
    if (length > 1) {
      touch.originX += (x - x / length) * travel;
      touch.originY -= (y - y / length) * travel;
      x /= length;
      y /= length;
    }
    touch.x = x;
    touch.y = y;
    moveKnob();
  }

  function stickUp(event) {
    if (event.pointerId !== touch.id) return;
    releaseStick();
  }

  function releaseStick() {
    touch.id = null;
    touch.x = 0;
    touch.y = 0;
    stick.style.left = '';
    stick.style.top = '';
    stick.classList.remove('held');
    moveKnob();
  }

  function holdButton(element, change) {
    const press = (event) => {
      event.preventDefault();
      if (!enabled) return;
      element.setPointerCapture(event.pointerId);
      element.classList.add('held');
      change(true);
    };
    const release = () => {
      element.classList.remove('held');
      change(false);
    };
    element.addEventListener('pointerdown', press);
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('lostpointercapture', release);
  }

  function requestRoll(direction) {
    pendingRoll = direction || (input.x < 0 ? -1 : 1);
  }

  const heldAxis = (positive, negative) => (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);

  function easeKey(value, target) {
    const rate = target === 0 || Math.sign(target) !== Math.sign(value || target) ? KEY_RELEASE_RATE : KEY_PRESS_RATE;
    return value + clamp(target - value, -rate, rate);
  }

  function axisX() {
    if (keys.x !== 0) return keys.x;
    if (touch.id !== null) return curve(touch.x);
    return clamp(mouse.turn * MOUSE_TURN_GAIN, -1, 1);
  }

  function axisY() {
    if (keys.y !== 0) return keys.y * KEY_CLIMB;
    if (touch.id !== null) return curve(touch.y);
    return mouse.climb;
  }

  function updateKeys() {
    keys.x = easeKey(keys.x, heldAxis('right', 'left'));
    keys.y = easeKey(keys.y, heldAxis('up', 'down'));
    if (keys.x !== 0) mouse.turn = 0;
    if (keys.y !== 0) mouse.climb = 0;
  }

  function settleMouse() {
    mouse.turn -= clamp(mouse.turn * MOUSE_TURN_GAIN, -1, 1) * YAW_RATE * TICK;
    mouse.idle += 1;
    if (mouse.idle > MOUSE_HOLD_TICKS) mouse.climb *= 1 - MOUSE_LEVEL_RATE;
  }

  window.addEventListener('pointermove', (event) => {
    if (!enabled || event.pointerType !== 'mouse') return;
    mouse.turn = clamp(mouse.turn + event.movementX * MOUSE_SENSITIVITY, -MOUSE_TURN_LIMIT, MOUSE_TURN_LIMIT);
    mouse.climb = clamp(mouse.climb - (event.movementY * MOUSE_SENSITIVITY) / MAX_PITCH, -1, 1);
    mouse.idle = 0;
  });

  function captureMouse() {
    if (!enabled || !finePointer.matches || document.pointerLockElement) return;
    Promise.resolve(surface.requestPointerLock?.()).catch(() => undefined);
  }

  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && enabled) onRelease();
    else if (document.pointerLockElement && !enabled) document.exitPointerLock();
  });

  surface.addEventListener('pointerdown', (event) => {
    if (!enabled || event.pointerType !== 'mouse') return;
    captureMouse();
    if (event.button === 0) mouse.fire = true;
    if (event.button === 2) mouse.boost = true;
  });

  window.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') return;
    if (event.button === 0) mouse.fire = false;
    if (event.button === 2) mouse.boost = false;
  });

  window.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    const action = KEYS[event.code];
    if (!enabled || !action || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (action === 'rollLeft') requestRoll(-1);
    else if (action === 'rollRight') requestRoll(1);
    else held.add(action);
  });

  window.addEventListener('keyup', (event) => held.delete(KEYS[event.code]));
  window.addEventListener('blur', reset);

  stickZone.addEventListener('pointerdown', stickDown);
  stickZone.addEventListener('pointermove', stickMove);
  stickZone.addEventListener('pointerup', stickUp);
  stickZone.addEventListener('pointercancel', stickUp);
  holdButton(fire, (down) => (touch.fire = down));
  holdButton(boost, (down) => (touch.boost = down));
  holdButton(roll, (down) => down && requestRoll(0));

  function reset() {
    held.clear();
    releaseStick();
    touch.fire = false;
    touch.boost = false;
    mouse.fire = false;
    mouse.boost = false;
    mouse.turn = 0;
    mouse.climb = 0;
    keys.x = 0;
    keys.y = 0;
    pendingRoll = 0;
  }

  function read() {
    updateKeys();
    input.x = axisX();
    input.y = axisY();
    input.fire = held.has('fire') || touch.fire || mouse.fire;
    input.boost = held.has('boost') || touch.boost || mouse.boost;
    input.roll = pendingRoll;
    pendingRoll = 0;
    settleMouse();
    return input;
  }

  function setEnabled(value) {
    enabled = value;
    reset();
    if (enabled) captureMouse();
    else if (document.pointerLockElement) document.exitPointerLock();
  }

  return { read, setEnabled };
}
