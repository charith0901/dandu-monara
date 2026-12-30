import { MESSAGE, decodePing, encodePing } from './protocol.js';

const FAST_CHANNEL_ID = 100;
const FAST_BUFFER_LIMIT = 16384;
const CLOSE_DELAY = 300;

export function createLink(connection, { onControl, onBinary, onClose }) {
  let fast = null;
  let closed = false;
  const link = { ping: 0, lastSeen: performance.now(), control, send, sendReliable, beat, close };

  function openFastChannel() {
    if (closed) return;
    try {
      fast = connection.peerConnection.createDataChannel('fast', {
        negotiated: true,
        id: FAST_CHANNEL_ID,
        ordered: false,
        maxRetransmits: 0
      });
      fast.binaryType = 'arraybuffer';
      fast.onmessage = (event) => receive(event.data);
    } catch {
      fast = null;
    }
  }

  function receive(data) {
    if (closed) return;
    link.lastSeen = performance.now();
    if (typeof data === 'string') {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message && typeof message === 'object') onControl(message);
      return;
    }
    if (!(data instanceof ArrayBuffer) || data.byteLength < 2) return;
    const view = new DataView(data);
    const type = view.getUint8(0);
    if (type === MESSAGE.ping && data.byteLength === 9) {
      send(encodePing(MESSAGE.pong, decodePing(view)));
    } else if (type === MESSAGE.pong && data.byteLength === 9) {
      const sample = Math.max(0, performance.now() - decodePing(view));
      link.ping = link.ping ? link.ping + (sample - link.ping) * 0.3 : sample;
    } else {
      onBinary(type, view);
    }
  }

  function control(message) {
    if (!closed && connection.open) connection.send(JSON.stringify(message));
  }

  function sendReliable(view) {
    if (!closed && connection.open) connection.send(view.buffer);
  }

  function send(view) {
    if (closed) return;
    if (fast?.readyState !== 'open') {
      sendReliable(view);
      return;
    }
    if (fast.bufferedAmount > FAST_BUFFER_LIMIT) return;
    try {
      fast.send(view.buffer);
    } catch {
      fast = null;
    }
  }

  function beat(now) {
    send(encodePing(MESSAGE.ping, now));
  }

  function ended() {
    if (closed) return;
    closed = true;
    onClose();
  }

  function close(message, immediate = false) {
    if (closed) return;
    if (message) control(message);
    closed = true;
    if (immediate) connection.close();
    else setTimeout(() => connection.close(), CLOSE_DELAY);
  }

  connection.on('data', receive);
  connection.on('close', ended);
  connection.on('error', () => {
    connection.close();
    ended();
  });
  if (connection.open) openFastChannel();
  else connection.on('open', openFastChannel);

  return link;
}
