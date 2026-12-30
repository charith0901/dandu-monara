import { NET_HZ, SIM_HZ } from '../shared/constants.js';
import { createMatch } from '../sim/match.js';
import { blendPose, copyPose, createPose } from './pose.js';

const STEP = 1 / SIM_HZ;
const SEND_EVERY = SIM_HZ / NET_HZ;

export function createHostSession({ players, selfId = null, net = null, duration }) {
  const match = createMatch(players, { duration });
  const { state, bolts } = match;
  const previous = state.crafts.map((craft) => copyPose(craft, createPose()));
  const display = state.crafts.map((craft) => ({ ...craft, ...copyPose(craft, createPose()) }));
  const cleanups = [];
  let localEvents = [];
  let netEvents = [];
  let seq = 0;

  if (net) {
    cleanups.push(net.on('input', ({ id, seq: number, input }) => match.setInput(id, input, number)));
    cleanups.push(net.on('left', ({ id }) => match.replaceWithBot(id)));
  }

  function tick(input) {
    state.crafts.forEach((craft, index) => copyPose(craft, previous[index]));
    if (selfId !== null) {
      seq += 1;
      match.setInput(selfId, input, seq);
    }
    match.step(STEP);
    const events = match.takeEvents();
    if (events.length > 0) localEvents.push(...events);
    if (!net) return;
    if (events.length > 0) netEvents.push(...events);
    if (state.tick % SEND_EVERY !== 0) return;
    net.broadcast(state, netEvents, match.acks());
    netEvents = [];
  }

  function sample(alpha) {
    state.crafts.forEach((craft, index) => {
      const shown = display[index];
      const { p, q } = shown;
      Object.assign(shown, craft);
      shown.p = p;
      shown.q = q;
      blendPose(previous[index], craft, alpha, shown);
    });
    return display;
  }

  function takeEvents() {
    const taken = localEvents;
    localEvents = [];
    return taken;
  }

  return {
    state,
    bolts,
    selfId,
    ready: true,
    tick,
    sample,
    takeEvents,
    close: () => cleanups.forEach((off) => off())
  };
}
