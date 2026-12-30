import { CLIPS } from './clips.js';
import { createDrums } from './drums.js';
import { createEngine } from './engine.js';
import { createLoader } from './loader.js';
import { SOUND_NAMES, synthesizeInSteps } from './recipes.js';
import { createScore } from './score.js';
import { BOOST_SPEED, CRUISE_SPEED } from '../shared/constants.js';

const SAMPLE_RATE = 44100;
const MAX_VOICES = 18;
const REPEAT_SECONDS = 0.035;
const HEARING_METRES = 260;
const CONTROL_SECONDS = 0.04;
const SLICE_MS = 5;
const MASTER_LEVEL = 0.8;
const LEVELS = {
  shot: 0.3, hit: 0.8, hurt: 0.55, explosion: 0.75, pickup: 0.5, shield: 0.45, boost: 0.5, roll: 0.5,
  respawn: 0.5, countdown: 0.6, go: 0.65, win: 0.75, lose: 0.7, tap: 0.4, drumLow: 0.8, drumHigh: 0.55, drumRim: 0.5
};
const VARIED = new Set(['shot', 'hit', 'explosion', 'roll']);

function openContext() {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Context) return null;
  try {
    return new Context({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}

function limiterCurve() {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024 - 1) * 2;
    const size = Math.abs(x);
    curve[i] = Math.sign(x) * (size < 0.6 ? size : 0.6 + 0.34 * Math.tanh((size - 0.6) / 0.34));
  }
  return curve;
}

export function createAudio({ openContext: open = openContext, clips = CLIPS, folder } = {}) {
  const loader = createLoader(clips, folder);
  const samples = new Map();
  const buffers = new Map();
  const lastPlayed = new Map();
  let context = null;
  let master = null;
  let effects = null;
  let engine = null;
  let drums = null;
  let score = null;
  let muted = false;
  let paused = false;
  let voices = 0;
  let sinceControl = CONTROL_SECONDS;
  let listenerP = null;
  let listenerQ = null;
  let pan = 0;
  let nearness = 1;

  function prepareHere() {
    const waiting = SOUND_NAMES.filter((name) => !samples.has(name));
    let steps = null;
    function next() {
      const deadline = performance.now() + SLICE_MS;
      while (performance.now() < deadline) {
        if (!steps) {
          if (waiting.length === 0) return;
          steps = synthesizeInSteps(waiting[0], SAMPLE_RATE);
        }
        const result = steps.next();
        if (!result.done) continue;
        samples.set(waiting.shift(), result.value);
        steps = null;
      }
      setTimeout(next, 10);
    }
    next();
  }

  function prepareInWorker() {
    try {
      const worker = new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => samples.set(data.name, data.samples);
      worker.onerror = () => {
        worker.terminate();
        prepareHere();
      };
      worker.postMessage(SAMPLE_RATE);
    } catch {
      prepareHere();
    }
  }

  prepareInWorker();

  function bufferFor(name) {
    const recorded = loader.get(name);
    if (recorded) return recorded;
    let buffer = buffers.get(name);
    if (!buffer) {
      const data = samples.get(name);
      if (!data) return null;
      buffer = context.createBuffer(1, data.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(data);
      buffers.set(name, buffer);
    }
    return buffer;
  }

  function start(name, when, gain, rate, panning) {
    const buffer = bufferFor(name);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const volume = context.createGain();
    volume.gain.value = gain * LEVELS[name];
    source.connect(volume);
    let tail = volume;
    if (panning && context.createStereoPanner) {
      tail = context.createStereoPanner();
      tail.pan.value = panning;
      volume.connect(tail);
    }
    tail.connect(effects);
    voices++;
    source.onended = () => {
      voices--;
      source.disconnect();
      volume.disconnect();
      tail.disconnect();
    };
    source.start(when);
  }

  function build() {
    master = context.createGain();
    master.gain.value = muted ? 0 : MASTER_LEVEL;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    const half = context.createGain();
    half.gain.value = 0.5;
    const limiter = context.createWaveShaper();
    limiter.curve = limiterCurve();
    master.connect(compressor).connect(half).connect(limiter).connect(context.destination);
    effects = context.createGain();
    effects.connect(master);
    engine = createEngine(context, master);
    drums = createDrums((name, when, gain, rate) => start(name, when, gain, rate, 0));
    score = createScore(context, master, loader, clips);
    loader.decode(context);
  }

  function place(p) {
    pan = 0;
    nearness = 1;
    if (!p || !listenerP) return;
    const dx = p[0] - listenerP[0];
    const dy = p[1] - listenerP[1];
    const dz = p[2] - listenerP[2];
    const distance = Math.hypot(dx, dy, dz);
    nearness = distance >= HEARING_METRES ? 0
      : (1 / (1 + (distance / 45) ** 1.5)) * (1 - (distance / HEARING_METRES) ** 4);
    if (!listenerQ || distance < 0.01) return;
    const [x, y, z, w] = listenerQ;
    const side = dx * (1 - 2 * (y * y + z * z)) + dy * 2 * (x * y + w * z) + dz * 2 * (x * z - w * y);
    pan = (side / distance) * 0.75 * Math.min(1, distance / 12);
  }

  return {
    unlock() {
      if (!context) {
        context = open();
        if (!context) return;
        build();
      }
      if (!paused && context.state !== 'running') context.resume?.()?.catch?.(() => {});
    },
    setMuted(value) {
      muted = Boolean(value);
      master?.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, context.currentTime, 0.03);
    },
    suspend() {
      paused = true;
      drums?.stop();
      context?.suspend?.()?.catch?.(() => {});
    },
    resume() {
      paused = false;
      context?.resume?.()?.catch?.(() => {});
    },
    update(dt, { active = false, speed = 0, boost = 0, timeLeft = 0, listenerP: p, listenerQ: q }) {
      listenerP = p || null;
      listenerQ = q || null;
      if (!context || paused) return;
      const build = drums.update(context.currentTime, timeLeft, score.has('finale'));
      sinceControl += dt;
      if (sinceControl < CONTROL_SECONDS) return;
      sinceControl = 0;
      const push = Math.min(1, Math.max(0, Number(boost) || 0));
      engine.update(active, speed, push, score.has('engine'));
      score.update({
        playing: active,
        build,
        pace: Math.max(0, speed) / CRUISE_SPEED,
        drive: Math.min(1, Math.max(0, (speed - CRUISE_SPEED) / (BOOST_SPEED - CRUISE_SPEED))),
        boost: push
      });
    },
    play(name, { p, gain = 1 } = {}) {
      if (!context || paused || muted || !(name in LEVELS)) return;
      const now = context.currentTime;
      if (now - (lastPlayed.get(name) ?? -1) < REPEAT_SECONDS) return;
      place(p);
      const loudness = gain * nearness;
      if (loudness < 0.012) return;
      if (voices >= MAX_VOICES && name === 'shot') return;
      if (voices >= MAX_VOICES * 2) return;
      lastPlayed.set(name, now);
      start(name, now, loudness, VARIED.has(name) ? 0.95 + Math.random() * 0.1 : 1, pan);
    }
  };
}
