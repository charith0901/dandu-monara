import { NETWORK } from '../config/network.js';
import { linkForCode, parseCode } from './code.js';
import { NetError } from './errors.js';
import { createInputSender } from './input-stream.js';
import { createLink } from './link.js';
import { MESSAGE } from './protocol.js';
import { kindForPeerError, openPeer } from './signaling.js';
import { createSnapshotReceiver } from './snapshot-stream.js';

const REFUSALS = new Set(['room-full', 'in-progress']);

export async function createClientSession({ code: text, name, signal, emit, fail }) {
  const code = parseCode(text);
  if (!code) throw new NetError('wrong-code');
  const peer = await openPeer(null, signal);

  return new Promise((resolve, reject) => {
    let joined = false;
    let closed = false;
    let players = [];
    const connection = peer.connect(NETWORK.roomPrefix + code, { reliable: true, serialization: 'raw' });
    const link = createLink(connection, { onControl, onBinary, onClose: dropped });
    const inputs = createInputSender(link.send);
    const snapshots = createSnapshotReceiver((update) => {
      inputs.acknowledge(update.ack);
      emit('snapshot', update);
    });
    const session = {
      role: 'client',
      id: null,
      slot: -1,
      code,
      link: linkForCode(code),
      get players() {
        return players;
      },
      get ping() {
        return Math.round(link.ping);
      },
      start() {},
      sendInput: inputs.push,
      broadcast() {},
      beat(now) {
        if (now - link.lastSeen > NETWORK.silenceTimeout) dropped();
        else link.beat(now);
      },
      forgive(now) {
        link.lastSeen = now;
      },
      wake() {},
      close
    };

    function finishJoin() {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }

    function close(immediate) {
      if (closed) return;
      closed = true;
      link.close(joined ? { t: 'bye' } : null, immediate);
      if (immediate) peer.destroy();
      else setTimeout(() => peer.destroy(), 500);
    }

    function refuse(kind) {
      if (joined || closed) return;
      finishJoin();
      close(true);
      reject(new NetError(kind));
    }

    function lose(kind) {
      if (closed) return;
      close(true);
      fail(kind);
    }

    function dropped() {
      if (joined) lose(globalThis.navigator.onLine === false ? 'connect-failed' : 'host-left');
      else refuse('connect-failed');
    }

    function cancel() {
      refuse('cancelled');
    }

    function onControl(message) {
      if (closed) return;
      if (!joined) {
        if (message.t === 'refused') refuse(REFUSALS.has(message.kind) ? message.kind : 'connect-failed');
        if (message.t !== 'welcome') return;
        joined = true;
        finishJoin();
        session.id = message.id;
        session.slot = message.slot;
        players = message.players;
        resolve(session);
        return;
      }
      if (message.t === 'lobby') {
        players = message.players;
        emit('lobby', { players });
      } else if (message.t === 'start') {
        inputs.reset(message.round);
        snapshots.reset();
        emit('start', message.payload);
      } else if (message.t === 'layout') {
        snapshots.receiveLayout(message.layout);
      } else if (message.t === 'events') {
        snapshots.receiveEvents(message.serial, message.events);
      } else if (message.t === 'left') {
        emit('left', { id: message.id, name: message.name });
      } else if (message.t === 'bye') {
        lose('host-left');
      }
    }

    function onBinary(type, view) {
      if (joined && !closed && type === MESSAGE.snapshot) snapshots.receive(view);
    }

    const timer = setTimeout(() => refuse('connect-failed'), NETWORK.joinTimeout);
    signal.addEventListener('abort', cancel);
    peer.on('error', (error) => refuse(kindForPeerError(error.type)));
    connection.on('open', () => link.control({ t: 'hello', name }));
  });
}
