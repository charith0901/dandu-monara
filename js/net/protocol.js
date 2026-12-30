export const MESSAGE = {
  snapshot: 1,
  inputs: 2,
  ping: 3,
  pong: 4
};

export const LIST_KEYS = ['crafts', 'pickups'];
export const SNAPSHOT_HEADER = 11;

const INPUT_HEADER = 4;
const INPUT_BYTES = 13;
const PING_BYTES = 9;

function fieldSize(value) {
  if (typeof value === 'number') return 1;
  if (typeof value === 'boolean') return 0;
  if (Array.isArray(value) && value.every((item) => typeof item === 'number')) return value.length;
  return -1;
}

function isFixed(value) {
  return typeof value === 'string' || value === null;
}

function describe(record) {
  const fields = [];
  const fixed = {};
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (isFixed(value)) {
      fixed[key] = value;
      continue;
    }
    const size = fieldSize(value);
    if (size >= 0) fields.push([key, size, Array.isArray(value)]);
  }
  return { fields, fixed };
}

function matches(layout, record) {
  for (const [key, size, isArray] of layout.fields) {
    const value = record[key];
    if (Array.isArray(value) !== isArray) return false;
    if (isArray ? value.length !== size : typeof value !== (size ? 'number' : 'boolean')) return false;
  }
  for (const key in layout.fixed) {
    if (record[key] !== layout.fixed[key]) return false;
  }
  for (const key in record) {
    if (isFixed(record[key]) && !(key in layout.fixed)) return false;
  }
  return true;
}

export function describeState(state, version) {
  const layout = { version, root: describe(state), lists: {} };
  for (const key of LIST_KEYS) layout.lists[key] = (state[key] ?? []).map(describe);
  let bytes = SNAPSHOT_HEADER + layoutBytes(layout.root);
  for (const key of LIST_KEYS) for (const item of layout.lists[key]) bytes += layoutBytes(item);
  layout.bytes = bytes;
  return layout;
}

function layoutBytes({ fields }) {
  return fields.reduce((total, [, size]) => total + (size ? size * 4 : 1), 0);
}

export function matchesState(layout, state) {
  if (!matches(layout.root, state)) return false;
  for (const key of LIST_KEYS) {
    const items = state[key] ?? [];
    const layouts = layout.lists[key];
    if (items.length !== layouts.length) return false;
    for (let i = 0; i < items.length; i++) if (!matches(layouts[i], items[i])) return false;
  }
  return true;
}

function writeRecord(view, offset, layout, record) {
  for (const [key, size, isArray] of layout.fields) {
    const value = record[key];
    if (isArray) {
      for (let i = 0; i < size; i++, offset += 4) view.setFloat32(offset, value[i], true);
    } else if (size) {
      view.setFloat32(offset, value, true);
      offset += 4;
    } else {
      view.setUint8(offset++, value ? 1 : 0);
    }
  }
  return offset;
}

function readRecord(view, offset, layout, record) {
  for (const [key, size, isArray] of layout.fields) {
    if (isArray) {
      const value = new Array(size);
      for (let i = 0; i < size; i++, offset += 4) value[i] = view.getFloat32(offset, true);
      record[key] = value;
    } else if (size) {
      record[key] = view.getFloat32(offset, true);
      offset += 4;
    } else {
      record[key] = view.getUint8(offset++) === 1;
    }
  }
  return offset;
}

export function encodeSnapshot(layout, state, serial) {
  const view = new DataView(new ArrayBuffer(layout.bytes));
  view.setUint8(0, MESSAGE.snapshot);
  view.setUint16(1, layout.version, true);
  view.setUint32(7, serial, true);
  let offset = writeRecord(view, SNAPSHOT_HEADER, layout.root, state);
  for (const key of LIST_KEYS) {
    const layouts = layout.lists[key];
    for (let i = 0; i < layouts.length; i++) offset = writeRecord(view, offset, layouts[i], state[key][i]);
  }
  return view;
}

export function setSnapshotAck(view, ack) {
  view.setUint32(3, ack, true);
}

export function snapshotVersion(view) {
  return view.getUint16(1, true);
}

export function decodeSnapshot(layout, view) {
  const state = { ...layout.root.fixed };
  let offset = readRecord(view, SNAPSHOT_HEADER, layout.root, state);
  for (const key of LIST_KEYS) {
    state[key] = layout.lists[key].map((item) => {
      const record = { ...item.fixed };
      offset = readRecord(view, offset, item, record);
      return record;
    });
  }
  return { state, ack: view.getUint32(3, true), serial: view.getUint32(7, true) };
}

export function encodeInputs(round, entries) {
  const view = new DataView(new ArrayBuffer(INPUT_HEADER + entries.length * INPUT_BYTES));
  view.setUint8(0, MESSAGE.inputs);
  view.setUint8(1, entries.length);
  view.setUint16(2, round, true);
  let offset = INPUT_HEADER;
  for (const { seq, input } of entries) {
    view.setUint32(offset, seq, true);
    view.setFloat32(offset + 4, input.x, true);
    view.setFloat32(offset + 8, input.y, true);
    view.setUint8(offset + 12, (input.fire ? 1 : 0) | (input.boost ? 2 : 0) | ((Math.sign(input.roll) + 1) << 2));
    offset += INPUT_BYTES;
  }
  return view;
}

function readAxis(view, offset) {
  const value = view.getFloat32(offset, true);
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

export function inputRound(view) {
  return view.byteLength >= INPUT_HEADER ? view.getUint16(2, true) : -1;
}

export function decodeInputs(view) {
  const count = Math.min(view.getUint8(1), Math.floor((view.byteLength - INPUT_HEADER) / INPUT_BYTES));
  const entries = [];
  for (let i = 0; i < count; i++) {
    const offset = INPUT_HEADER + i * INPUT_BYTES;
    const flags = view.getUint8(offset + 12);
    entries.push({
      seq: view.getUint32(offset, true),
      input: {
        x: readAxis(view, offset + 4),
        y: readAxis(view, offset + 8),
        fire: (flags & 1) !== 0,
        boost: (flags & 2) !== 0,
        roll: Math.min(2, (flags >> 2) & 3) - 1
      }
    });
  }
  return entries;
}

export function encodePing(type, time) {
  const view = new DataView(new ArrayBuffer(PING_BYTES));
  view.setUint8(0, type);
  view.setFloat64(1, time, true);
  return view;
}

export function decodePing(view) {
  return view.getFloat64(1, true);
}
