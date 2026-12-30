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
const STICK_TRAVEL = 0.62;
const MOUSE_DEADZONE = 0.06;

const curve = (value) => Math.sign(value) * Math.abs(value) ** 1.35;

export function createInput({ surface, stickZone, stick, knob, fire, boost, roll }) {
  const input = { x: 0, y: 0, fire: false, boost: false, roll: 0 };
  const held = new Set();
  const touch = { id: null, x: 0, y: 0, originX: 0, originY: 0, fire: false, boost: false };
  const mouse = { active: false, x: 0, y: 0, fire: false, boost: false };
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
    pendingRoll = direction || (axisX() < 0 ? -1 : 1);
  }

  function axisX() {
    const keys = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    if (keys) return keys;
    if (touch.id !== null) return curve(touch.x);
    return mouse.active ? mouse.x : 0;
  }

  function axisY() {
    const keys = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
    if (keys) return keys;
    if (touch.id !== null) return curve(touch.y);
    return mouse.active ? mouse.y : 0;
  }

  const mouseAxis = (offset, size) => {
    const value = clamp(offset / (size * 0.42), -1, 1);
    const strength = Math.max(0, Math.abs(value) - MOUSE_DEADZONE) / (1 - MOUSE_DEADZONE);
    return Math.sign(value) * strength ** 1.2;
  };

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    mouse.active = true;
    mouse.x = mouseAxis(event.clientX - window.innerWidth / 2, window.innerWidth * 0.8);
    mouse.y = mouseAxis(window.innerHeight / 2 - event.clientY, window.innerHeight);
  });

  document.documentElement.addEventListener('pointerleave', () => {
    mouse.active = false;
  });

  surface.addEventListener('pointerdown', (event) => {
    if (!enabled || event.pointerType !== 'mouse') return;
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
    pendingRoll = 0;
  }

  function read() {
    input.x = axisX();
    input.y = axisY();
    input.fire = held.has('fire') || touch.fire || mouse.fire;
    input.boost = held.has('boost') || touch.boost || mouse.boost;
    input.roll = pendingRoll;
    pendingRoll = 0;
    return input;
  }

  function setEnabled(value) {
    enabled = value;
    reset();
  }

  return { read, setEnabled };
}
