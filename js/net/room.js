import { createClientSession } from './client.js';
import { codeFromUrl } from './code.js';
import { createEmitter } from './emitter.js';
import { NetError } from './errors.js';
import { createHostSession } from './host.js';

const BEAT_INTERVAL = 1000;
const NAME_LENGTH = 14;

function cleanName(name) {
  const text = String(name ?? '').replace(/[\p{C}<>]/gu, '').trim();
  return [...text].slice(0, NAME_LENGTH).join('') || 'Pilot';
}

export function createNet() {
  const { on, emit } = createEmitter();
  let session = null;
  let attempt = null;
  let beatTimer = 0;
  let lastBeat = 0;

  function beat() {
    const now = performance.now();
    if (now - lastBeat > BEAT_INTERVAL * 3) session.forgive(now);
    lastBeat = now;
    session.beat(now);
  }

  function wake() {
    if (document.visibilityState === 'visible') session?.wake();
  }

  function unload(event) {
    const active = session !== null;
    end(true);
    if (active && event.persisted) emit('error', { kind: 'connect-failed' });
  }

  function detach() {
    clearInterval(beatTimer);
    document.removeEventListener('visibilitychange', wake);
    globalThis.removeEventListener('online', wake);
    globalThis.removeEventListener('pagehide', unload);
    session = null;
  }

  function end(immediate) {
    attempt?.abort();
    attempt = null;
    const ending = session;
    if (!ending) return;
    detach();
    ending.close(immediate);
  }

  async function open(create, options) {
    end(false);
    const controller = new AbortController();
    attempt = controller;
    const { signal } = controller;
    const isCurrent = () => !signal.aborted;
    try {
      const next = await create({
        ...options,
        cleanName,
        signal,
        name: cleanName(options.name),
        emit: (type, value) => {
          if (isCurrent()) emit(type, value);
        },
        fail: (kind) => {
          if (!isCurrent()) return;
          controller.abort();
          attempt = null;
          detach();
          emit('error', { kind });
        }
      });
      if (!isCurrent()) {
        next.close(true);
        throw new NetError('cancelled');
      }
      session = next;
    } catch (error) {
      if (attempt === controller) attempt = null;
      throw error;
    }
    lastBeat = performance.now();
    beatTimer = setInterval(beat, BEAT_INTERVAL);
    session.beat(lastBeat);
    document.addEventListener('visibilitychange', wake);
    globalThis.addEventListener('online', wake);
    globalThis.addEventListener('pagehide', unload);
    emit('lobby', { players: session.players });
    return session;
  }

  return {
    on,
    codeFromUrl,
    async host({ name } = {}) {
      const { code, link } = await open(createHostSession, { name });
      return { code, link };
    },
    async join(code, { name } = {}) {
      const { id, slot } = await open(createClientSession, { code, name });
      return { id, slot };
    },
    leave() {
      end(false);
    },
    start(payload) {
      session?.start(payload);
    },
    sendInput(seq, input) {
      session?.sendInput(seq, input);
    },
    broadcast(state, events, acks) {
      session?.broadcast(state, events, acks);
    },
    get role() {
      return session?.role ?? null;
    },
    get id() {
      return session?.id ?? null;
    },
    get code() {
      return session?.code ?? null;
    },
    get players() {
      return session?.players ?? [];
    },
    get ping() {
      return session?.ping ?? 0;
    }
  };
}
