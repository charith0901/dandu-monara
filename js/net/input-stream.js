import { decodeInputs, encodeInputs, inputRound } from './protocol.js';

const HISTORY = 20;
const BUNDLE = 2;

export function createInputSender(send) {
  const history = [];
  let unsent = 0;
  let last = null;
  let round = 0;

  return {
    push(seq, input) {
      const entry = {
        seq,
        input: { x: input.x, y: input.y, fire: Boolean(input.fire), boost: Boolean(input.boost), roll: input.roll || 0 }
      };
      const urgent = !last
        || entry.input.roll !== 0
        || entry.input.fire !== last.fire
        || entry.input.boost !== last.boost;
      last = entry.input;
      history.push(entry);
      if (history.length > HISTORY) history.shift();
      unsent++;
      if (!urgent && unsent < BUNDLE) return;
      unsent = 0;
      send(encodeInputs(round, history));
    },
    acknowledge(seq) {
      while (history.length && history[0].seq <= seq) history.shift();
    },
    reset(nextRound) {
      round = nextRound;
      history.length = 0;
      unsent = 0;
      last = null;
    }
  };
}

export function createInputReceiver(deliver) {
  let latest = -1;
  let round = 0;
  return {
    receive(view) {
      if (inputRound(view) !== round) return;
      for (const { seq, input } of decodeInputs(view)) {
        if (seq <= latest) continue;
        latest = seq;
        deliver(seq, input);
      }
    },
    reset(nextRound) {
      round = nextRound;
      latest = -1;
    }
  };
}
