import { NETWORK } from '../config/network.js';
import { NetError } from './errors.js';

const PEERJS_URL = new URL('../../vendor/peerjs/peerjs.min.js', import.meta.url).href;

let library = null;

function loadLibrary() {
  if (globalThis.Peer) return Promise.resolve(globalThis.Peer);
  library ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PEERJS_URL;
    script.onload = () => resolve(globalThis.Peer);
    script.onerror = () => {
      library = null;
      script.remove();
      reject(new NetError('connect-failed'));
    };
    document.head.append(script);
  });
  return library;
}

export function kindForPeerError(type) {
  if (type === 'browser-incompatible') return 'unsupported';
  if (type === 'peer-unavailable') return 'wrong-code';
  if (type === 'webrtc') return 'connect-failed';
  return 'server-unreachable';
}

export async function openPeer(id, signal) {
  if (!globalThis.RTCPeerConnection || !globalThis.WebSocket) throw new NetError('unsupported');
  if (globalThis.navigator.onLine === false) throw new NetError('server-unreachable');
  const Peer = await loadLibrary();
  if (signal.aborted) throw new NetError('cancelled');
  const options = {
    ...NETWORK.server,
    debug: 0,
    config: {
      iceServers: NETWORK.iceServers,
      iceTransportPolicy: NETWORK.iceTransportPolicy
    }
  };
  const peer = id ? new Peer(id, options) : new Peer(options);
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      peer.off('open', opened);
      peer.off('error', failed);
      if (error) {
        peer.on('error', () => {});
        peer.destroy();
        reject(error);
      } else {
        resolve(peer);
      }
    };
    const opened = () => settle(null);
    const failed = (error) => {
      settle(new NetError(error.type === 'unavailable-id' ? 'code-taken' : kindForPeerError(error.type)));
    };
    const cancel = () => settle(new NetError('cancelled'));
    const timer = setTimeout(() => settle(new NetError('server-unreachable')), NETWORK.serverTimeout);
    signal.addEventListener('abort', cancel);
    peer.on('open', opened);
    peer.on('error', failed);
  });
}
