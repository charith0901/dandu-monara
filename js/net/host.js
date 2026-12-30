import { NETWORK } from '../config/network.js';
import { MAX_PLAYERS } from '../shared/constants.js';
import { createCode, linkForCode } from './code.js';
import { NetError } from './errors.js';
import { createInputReceiver } from './input-stream.js';
import { createLink } from './link.js';
import { MESSAGE } from './protocol.js';
import { openPeer } from './signaling.js';
import { createSnapshotSender } from './snapshot-stream.js';

const CODE_ATTEMPTS = 5;
const HELLO_TIMEOUT = 10000;
const HOST_ID = 'p1';
const RECONNECT_FIRST = 1000;
const RECONNECT_LIMIT = 15000;

async function openRoom(signal) {
  for (let attempt = 1; ; attempt++) {
    const code = createCode();
    try {
      return { code, peer: await openPeer(NETWORK.roomPrefix + code, signal) };
    } catch (error) {
      if (error.kind !== 'code-taken') throw error;
      if (attempt === CODE_ATTEMPTS) throw new NetError('server-unreachable');
    }
  }
}

export async function createHostSession({ name, cleanName, signal, emit }) {
  const { code, peer } = await openRoom(signal);
  const guests = new Map();
  const pending = new Set();
  const snapshots = createSnapshotSender();
  const host = { id: HOST_ID, slot: 0, name, host: true };
  let players = [host];
  let nextId = 2;
  let round = 0;
  let playing = false;
  let closed = false;
  let retryDelay = RECONNECT_FIRST;
  let retryTimer = 0;

  function listPlayers() {
    const list = [host];
    for (const guest of guests.values()) {
      list.push({ id: guest.id, slot: guest.slot, name: guest.name, host: false });
    }
    return list.sort((a, b) => a.slot - b.slot);
  }

  function sendAll(message) {
    for (const guest of guests.values()) guest.link.control(message);
  }

  function updateLobby() {
    players = listPlayers();
    sendAll({ t: 'lobby', players });
    emit('lobby', { players });
  }

  function freeSlot() {
    const used = new Set(players.map((player) => player.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    return slot;
  }

  function remove(guest) {
    if (!guests.delete(guest.id)) return;
    const gone = { id: guest.id, name: guest.name };
    sendAll({ t: 'left', ...gone });
    emit('left', gone);
    updateLobby();
  }

  function accept(connection) {
    let guest = null;
    const waiting = { link: null, timer: 0 };

    const refuse = (kind) => {
      finishWaiting();
      waiting.link.close({ t: 'refused', kind });
    };
    const finishWaiting = () => {
      clearTimeout(waiting.timer);
      pending.delete(waiting);
    };

    const greet = (message) => {
      if (playing) return refuse('in-progress');
      if (guests.size + 1 >= MAX_PLAYERS) return refuse('room-full');
      finishWaiting();
      const id = `p${nextId++}`;
      guest = {
        id,
        slot: freeSlot(),
        name: cleanName(message.name),
        link: waiting.link,
        active: false,
        inputs: createInputReceiver((seq, input) => emit('input', { id, seq, input }))
      };
      guests.set(id, guest);
      players = listPlayers();
      guest.link.control({ t: 'welcome', id, slot: guest.slot, players });
      updateLobby();
    };

    waiting.link = createLink(connection, {
      onControl(message) {
        if (closed) return;
        if (!guest && message.t === 'hello') greet(message);
        else if (guest && message.t === 'bye') {
          guest.link.close(null, true);
          remove(guest);
        }
      },
      onBinary(type, view) {
        if (guest?.active && playing && type === MESSAGE.inputs) guest.inputs.receive(view);
      },
      onClose() {
        finishWaiting();
        if (guest && !closed) remove(guest);
      }
    });
    waiting.timer = setTimeout(() => {
      pending.delete(waiting);
      waiting.link.close(null, true);
    }, HELLO_TIMEOUT + NETWORK.joinTimeout);
    pending.add(waiting);
  }

  function reconnect() {
    clearTimeout(retryTimer);
    if (closed || peer.destroyed || !peer.disconnected) return;
    peer.reconnect();
  }

  peer.on('connection', accept);
  peer.on('error', () => {});
  peer.on('open', () => {
    retryDelay = RECONNECT_FIRST;
  });
  peer.on('disconnected', () => {
    if (closed) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(reconnect, retryDelay);
    retryDelay = Math.min(RECONNECT_LIMIT, retryDelay * 2);
  });

  return {
    role: 'host',
    id: HOST_ID,
    slot: 0,
    code,
    link: linkForCode(code),
    get players() {
      return players;
    },
    get ping() {
      let worst = 0;
      for (const { link } of guests.values()) worst = Math.max(worst, link.ping);
      return Math.round(worst);
    },
    start(payload) {
      round = (round + 1) % 65536;
      playing = true;
      snapshots.restart();
      for (const guest of guests.values()) {
        guest.active = true;
        guest.inputs.reset(round);
        guest.link.control({ t: 'start', round, payload });
      }
    },
    sendInput() {},
    broadcast(state, events, acks) {
      const active = [...guests.values()].filter((guest) => guest.active);
      if (active.length) snapshots.send(active, state, events, acks);
      if (state.phase === 'over') playing = false;
    },
    beat(now) {
      for (const guest of [...guests.values()]) {
        if (now - guest.link.lastSeen > NETWORK.silenceTimeout) {
          guest.link.close(null, true);
          remove(guest);
        } else {
          guest.link.beat(now);
        }
      }
    },
    forgive(now) {
      for (const guest of guests.values()) guest.link.lastSeen = now;
    },
    wake: reconnect,
    close(immediate) {
      closed = true;
      clearTimeout(retryTimer);
      for (const waiting of pending) {
        clearTimeout(waiting.timer);
        waiting.link.close(null, true);
      }
      for (const guest of guests.values()) guest.link.close({ t: 'bye' }, immediate);
      if (immediate) peer.destroy();
      else setTimeout(() => peer.destroy(), 500);
    }
  };
}
