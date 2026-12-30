export function createEmitter() {
  const listeners = new Map();
  return {
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type).delete(fn);
    },
    emit(type, value) {
      const set = listeners.get(type);
      if (set) for (const fn of [...set]) fn(value);
    }
  };
}
