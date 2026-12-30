import { blend, multiply, multiplyInverse, normalize } from './rotation.js';

const MAX_PENDING = 180;
const SETTLE_RATE = 9;
const SNAP_DISTANCE = 14;
const IDENTITY = [0, 0, 0, 1];

function copyInto(target, source) {
  for (const key in source) {
    const value = source[key];
    if (Array.isArray(value)) {
      const list = Array.isArray(target[key]) ? target[key] : (target[key] = []);
      list.length = value.length;
      for (let i = 0; i < value.length; i++) list[i] = value[i];
    } else {
      target[key] = value;
    }
  }
  return target;
}

export function createPredictor(stepCraft) {
  const pending = [];
  const truth = {};
  const shift = [0, 0, 0];
  const turn = [0, 0, 0, 1];
  let view = null;
  let ready = false;

  function clearError() {
    shift.fill(0);
    copyRotation(turn, IDENTITY);
  }

  function copyRotation(target, source) {
    for (let i = 0; i < 4; i++) target[i] = source[i];
  }

  function show() {
    copyInto(view, truth);
    for (let i = 0; i < 3; i++) view.p[i] += shift[i];
    normalize(multiply(view.q, turn, truth.q));
    return view;
  }

  function reset() {
    pending.length = 0;
    clearError();
    view = null;
    ready = false;
  }

  function apply(seq, input, dt, craft) {
    if (!ready || craft !== view) {
      view = craft;
      copyInto(truth, craft);
      clearError();
      ready = true;
    }
    pending.push({ seq, dt, input: { ...input } });
    if (pending.length > MAX_PENDING) pending.shift();
    if (truth.alive !== false) stepCraft(truth, input, dt);
    const keep = Math.exp(-SETTLE_RATE * dt);
    for (let i = 0; i < 3; i++) shift[i] *= keep;
    blend(turn, IDENTITY, turn, keep);
    return show();
  }

  function reconcile(serverCraft, ack) {
    while (pending.length && pending[0].seq <= ack) pending.shift();
    const wasAlive = truth.alive;
    copyInto(truth, serverCraft);
    if (truth.alive !== false) {
      for (const { input, dt } of pending) stepCraft(truth, input, dt);
    }
    if (!ready) {
      view = copyInto({}, truth);
      clearError();
      ready = true;
      return view;
    }
    const gap = Math.hypot(view.p[0] - truth.p[0], view.p[1] - truth.p[1], view.p[2] - truth.p[2]);
    if (gap > SNAP_DISTANCE || wasAlive !== truth.alive) {
      clearError();
    } else {
      for (let i = 0; i < 3; i++) shift[i] = view.p[i] - truth.p[i];
      normalize(multiplyInverse(turn, view.q, truth.q));
    }
    return show();
  }

  return { apply, reconcile, reset };
}
