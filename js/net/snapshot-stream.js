import {
  decodeSnapshot,
  describeState,
  encodeSnapshot,
  matchesState,
  setSnapshotAck,
  snapshotVersion
} from './protocol.js';

export function createSnapshotSender() {
  let layout = null;
  let version = 0;
  let serial = 0;

  return {
    restart() {
      layout = null;
    },
    send(links, state, events, acks) {
      serial++;
      if (!layout || !matchesState(layout, state)) {
        version = (version + 1) % 65536;
        layout = describeState(state, version);
        const message = { t: 'layout', layout };
        for (const { link } of links) link.control(message);
        const view = encodeSnapshot(layout, state, serial);
        for (const { id, link } of links) {
          setSnapshotAck(view, acks?.[id] ?? 0);
          link.sendReliable(new DataView(view.buffer.slice(0)));
        }
      } else {
        const view = encodeSnapshot(layout, state, serial);
        for (const { id, link } of links) {
          setSnapshotAck(view, acks?.[id] ?? 0);
          link.send(view);
        }
      }
      if (events?.length) {
        const message = { t: 'events', serial, events };
        for (const { link } of links) link.control(message);
      }
    }
  };
}

export function createSnapshotReceiver(deliver) {
  let layout = null;
  let latest = null;
  let queued = [];

  function flush() {
    if (!latest) return;
    let count = 0;
    while (count < queued.length && queued[count].serial <= latest.serial) count++;
    const events = queued.splice(0, count).flatMap((entry) => entry.events);
    deliver({ state: latest.state, events, ack: latest.ack });
  }

  return {
    reset() {
      layout = null;
      latest = null;
      queued = [];
    },
    receiveLayout(next) {
      layout = next;
    },
    receiveEvents(serial, events) {
      if (!Array.isArray(events)) return;
      queued.push({ serial, events });
      if (latest && latest.serial >= serial) flush();
    },
    receive(view) {
      if (!layout || snapshotVersion(view) !== layout.version || view.byteLength !== layout.bytes) return;
      const next = decodeSnapshot(layout, view);
      if (latest && next.serial <= latest.serial) return;
      latest = next;
      flush();
    }
  };
}
