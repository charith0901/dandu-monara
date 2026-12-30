import { FIRE_INTERVAL, SIM_HZ } from '../shared/constants.js';
import { aimShot } from '../sim/aim.js';
import { createBoltPool } from '../sim/bolts.js';
import { stepCraft } from '../sim/flight.js';
import { blendPose, copyPose, createPose } from './pose.js';

const STEP = 1 / SIM_HZ;

export function createClientSession({ net, selfId, createInterpolator, createPredictor }) {
  const bolts = createBoltPool();
  const interpolator = createInterpolator();
  const predictor = createPredictor(stepCraft);
  const previous = createPose();
  const shown = createPose();
  const aim = [0, 0, 0, 1];
  let own = null;
  let ownView = null;
  let latest = null;
  let crafts = [];
  let events = [];
  let seq = 0;
  let cooldown = 0;

  const off = net.on('snapshot', ({ state, events: incoming, ack }) => {
    latest = state;
    interpolator.push(state, performance.now());
    reconcile(state.crafts.find((craft) => craft.id === selfId), ack);
    for (const event of incoming) {
      if (event.type === 'shot') {
        if (event.id === selfId) continue;
        const shooter = state.crafts.find((craft) => craft.id === event.id);
        if (shooter) bolts.fire(shooter, event.p, event.q, event.kind === 'triple');
      }
      if (event.type === 'end') bolts.clear();
      events.push(event);
    }
  });

  function reconcile(serverCraft, ack) {
    if (!serverCraft) return;
    const wasAlive = own?.alive;
    own = predictor.reconcile(serverCraft, ack);
    if (!wasAlive) copyPose(own, previous);
  }

  function tick(input) {
    seq += 1;
    net.sendInput(seq, input);
    bolts.update(STEP, crafts);
    if (!own?.alive) return;
    copyPose(own, previous);
    own = predictor.apply(seq, input, STEP, own);
    cooldown -= STEP;
    if (!input.fire || cooldown > 0 || latest.phase !== 'play') return;
    cooldown = FIRE_INTERVAL;
    aimShot(own, crafts, aim);
    const triple = own.triple > 0;
    bolts.fire(own, own.p, aim, triple);
    events.push({ type: 'shot', id: selfId, p: [...own.p], q: [...aim], kind: triple ? 'triple' : 'single' });
  }

  function sample(alpha, now) {
    const others = interpolator.sample(now);
    if (!own) return (crafts = [...others]);
    blendPose(previous, own, alpha, shown);
    ownView = Object.assign(ownView ?? {}, own);
    ownView.p = shown.p;
    ownView.q = shown.q;
    ownView.bank = shown.bank;
    ownView.roll = shown.roll;
    crafts = others.map((craft) => (craft.id === selfId ? ownView : craft));
    return crafts;
  }

  function takeEvents() {
    const taken = events;
    events = [];
    return taken;
  }

  return {
    bolts,
    selfId,
    tick,
    sample,
    takeEvents,
    close: off,
    get state() {
      return latest;
    },
    get ready() {
      return latest !== null;
    }
  };
}
