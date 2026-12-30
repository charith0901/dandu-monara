import { createAudio } from '../audio/index.js';
import { assistAim } from './assist.js';
import { createClientSession } from './client-session.js';
import { createFpsMeter } from './fps-meter.js';
import { createGraphicsProbe } from './graphics-probe.js';
import { createHostSession } from './host-session.js';
import { createInput } from './input.js';
import { createQualityControl } from './quality.js';
import { createTicker } from './ticker.js';
import { createView } from './view.js';
import { createInterpolator, createNet, createPredictor } from '../net/index.js';
import { COUNTDOWN_SECONDS, MAX_PLAYERS, SIM_HZ, SLOT_NAMES } from '../shared/constants.js';
import { setObstacles } from '../sim/flight.js';
import { createHud } from '../ui/hud.js';
import { createScreens } from '../ui/screens.js';
import { OBSTACLES } from '../visual/index.js';

const STEP = 1 / SIM_HZ;
const MAX_FRAME = 0.1;
const MAX_HIDDEN_FRAME = 1.2;
const RESULT_DELAY = 1.8;
const MUTE_KEY = 'dandu-monara-muted';
const FPS_KEY = 'dandu-monara-fps';
const NEUTRAL = Object.freeze({ x: 0, y: 0, fire: false, boost: false, roll: 0 });
const ESCAPE_PAUSE = 400;
const DEMO_SECONDS = 3600;

const root = document.documentElement;
const byId = (id) => document.getElementById(id);
const touch = window.matchMedia('(pointer: coarse)').matches;
root.classList.toggle('touch', touch);

setObstacles(OBSTACLES);

const audio = createAudio();
const net = createNet();
const quality = createQualityControl({ touch, onChange: (next) => applyQuality(next) });
const view = createView(byId('view'), quality.current());
const hud = createHud(byId('hud'));
const probe = createGraphicsProbe(view.context);
const meter = createFpsMeter(byId('fps'), byId('view'), probe);
const controls = createInput({
  surface: byId('view'),
  stickZone: byId('stick-zone'),
  stick: byId('stick'),
  knob: byId('knob'),
  fire: byId('fire'),
  boost: byId('boost'),
  roll: byId('roll'),
  onRelease: () => {
    releasedAt = performance.now();
    pause();
  }
});

let session = null;
let setting = quality.current();
let mode = 'menu';
let roomCode = '';
let roomLink = '';
let selfId = null;
let paused = false;
let accumulator = 0;
let clock = 0;
let countShown = 0;
let endTimer = 0;
let resultShown = false;
let boosting = false;
let introduced = false;
let attempt = 0;
let muted = readFlag(MUTE_KEY);
let crafts = [];
let releasedAt = -Infinity;

const online = () => mode === 'host' || mode === 'client';
const inMatch = () => session !== null && mode !== 'menu';

function readFlag(key) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function saveFlag(key, value) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    return;
  }
}

function applyQuality(next) {
  setting = next;
  root.dataset.quality = `${next.quality} ${next.ratio}`;
  view.setQuality(next);
}

function fillWithBots(players) {
  const roster = players.map(({ id, slot }) => ({ id, slot, name: SLOT_NAMES[slot], bot: false }));
  const taken = new Set(roster.map(({ slot }) => slot));
  for (let slot = 0; slot < MAX_PLAYERS; slot += 1) {
    if (!taken.has(slot)) roster.push({ id: `bot-${slot}`, slot, name: SLOT_NAMES[slot], bot: true });
  }
  return roster.sort((a, b) => a.slot - b.slot);
}

function closeSession() {
  session?.close();
  session = null;
  crafts = [];
  view.clear();
}

function openSession(next) {
  closeSession();
  session = next;
  accumulator = 0;
  countShown = 0;
  endTimer = 0;
  resultShown = false;
  introduced = false;
  boosting = false;
  paused = false;
}

function startDemo() {
  openSession(createHostSession({ players: fillWithBots([]), duration: DEMO_SECONDS }));
}

function enterMatch() {
  screens.show('play');
  controls.setEnabled(true);
  quality.pause();
  ticker.setBackground(mode === 'host');
}

function playSolo() {
  mode = 'solo';
  selfId = 'solo';
  openSession(createHostSession({ players: fillWithBots([{ id: selfId, slot: 0 }]), selfId }));
  enterMatch();
}

function playHost() {
  const players = fillWithBots(net.players);
  net.start({ players });
  openSession(createHostSession({ players, selfId, net }));
  enterMatch();
}

function playClient() {
  openSession(createClientSession({ net, selfId, createInterpolator, createPredictor }));
  enterMatch();
}

function goHome() {
  attempt += 1;
  if (online()) net.leave();
  mode = 'menu';
  selfId = null;
  controls.setEnabled(false);
  ticker.setBackground(false);
  screens.setConnecting(false);
  screens.hideMessage();
  screens.show('menu');
  startDemo();
}

function fail(kind, retry) {
  const wasOnline = online();
  goHome();
  if (wasOnline || retry) screens.showMessage(kind, retry);
}

async function connect(role, action, retry) {
  if (online()) return;
  mode = role;
  attempt += 1;
  const current = attempt;
  screens.setConnecting(true);
  try {
    const result = await action();
    if (current !== attempt) return;
    screens.setConnecting(false);
    onConnected(result);
  } catch (error) {
    if (current !== attempt) return;
    fail(error?.kind ?? 'connect-failed', retry);
  }
}

function hostRoom() {
  return connect('host', () => net.host({ name: '' }), hostRoom);
}

function joinRoom(code) {
  roomCode = code;
  return connect('client', () => net.join(code, { name: '' }), screens.showEntry);
}

function onConnected(result) {
  if (mode === 'host') {
    roomCode = result.code;
    roomLink = result.link;
  }
  selfId = net.id;
  if (!inOnlineMatch()) refreshLobby();
}

const inOnlineMatch = () => online() && session !== null && session.selfId !== null;

function refreshLobby() {
  screens.showLobby({ code: roomCode, players: net.players, selfId, hosting: mode === 'host' });
}

async function shareRoom() {
  const url = roomLink;
  if (navigator.share && touch) {
    try {
      await navigator.share({ title: 'Dandu Monara', text: `Room ${roomCode}`, url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    screens.toast('Link copied');
  } catch {
    screens.toast(url);
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else enterFullscreen();
}

function enterFullscreen() {
  root.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => undefined);
}

function pause() {
  if (!inMatch() || root.dataset.screen !== 'play') return;
  controls.setEnabled(false);
  paused = mode === 'solo';
  if (paused) audio.suspend();
  screens.show('paused');
}

function resume() {
  if (root.dataset.screen !== 'paused') return;
  paused = false;
  audio.resume();
  if (resultShown) return;
  enterMatch();
}

const screens = createScreens({
  tap: () => {
    audio.unlock();
    audio.play('tap', { gain: 0.6 });
  },
  solo: () => {
    if (touch) enterFullscreen();
    playSolo();
  },
  host: hostRoom,
  enterCode: joinRoom,
  share: shareRoom,
  start: playHost,
  home: () => {
    audio.resume();
    goHome();
  },
  again: () => (mode === 'host' ? playHost() : playSolo()),
  resume,
  pause,
  escape: () => performance.now() - releasedAt > ESCAPE_PAUSE && (root.dataset.screen === 'paused' ? resume() : pause()),
  mute: () => {
    muted = !muted;
    audio.setMuted(muted);
    screens.setMuted(muted);
    saveFlag(MUTE_KEY, muted);
  },
  fullscreen: toggleFullscreen,
  meter: () => {
    meter.setEnabled(!meter.enabled);
    saveFlag(FPS_KEY, meter.enabled);
  }
});

net.on('lobby', () => {
  if (root.dataset.screen === 'lobby') refreshLobby();
});
net.on('start', () => {
  if (mode === 'client') playClient();
});
net.on('left', ({ id }) => {
  const player = session?.state?.crafts.find((craft) => craft.id === id);
  if (inOnlineMatch() && player) screens.toast(`${SLOT_NAMES[player.slot]} left. A bot took over.`);
});
net.on('error', ({ kind }) => {
  if (root.classList.contains('connecting')) return;
  fail(kind, null);
});

function onShot(event, own) {
  audio.play('shot', own ? { gain: 0.7 } : { p: event.p });
}

function onHit(event, own, mine) {
  const victim = findCraft(event.id);
  if (victim) view.effects.sparks(event.p, victim.slot);
  if (own) {
    if (event.kind === 'shield') {
      audio.play('hit', { gain: 0.5 });
      return;
    }
    audio.play('hurt', {});
    hud.hurt();
    view.camera.shake(0.6);
  } else if (mine) {
    audio.play('hit', {});
    if (event.kind === 'hull') hud.hitConfirmed();
  } else audio.play('hit', { p: event.p, gain: 0.5 });
}

function onKill(event, own, mine) {
  const victim = findCraft(event.id);
  if (victim) view.effects.explosion(event.p, victim.slot);
  audio.play('explosion', { p: event.p });
  if (own) {
    hud.showRespawn();
    view.camera.shake(1);
  } else if (mine && victim) hud.showKill(victim.slot);
}

function onPickup(event, own) {
  view.effects.pickup(event.p, event.kind);
  audio.play(event.kind === 'shield' ? 'shield' : 'pickup', own ? {} : { p: event.p, gain: 0.5 });
}

function onSpawn(own) {
  if (!own) return;
  hud.clearCenter();
  const craft = findCraft(selfId);
  if (craft) view.camera.snap(craft);
  audio.play('respawn', {});
}

const findCraft = (id) => session.state.crafts.find((craft) => craft.id === id);

function handleEvent(event) {
  const own = event.id === selfId;
  const mine = event.by === selfId;
  const shooter = event.type === 'shot' && findCraft(event.id);
  if (shooter) view.effects.muzzle(event.p, event.q, shooter.slot);
  if (mode === 'menu') {
    if (event.type === 'hit') view.effects.sparks(event.p, findCraft(event.id).slot);
    if (event.type === 'kill') view.effects.explosion(event.p, findCraft(event.id).slot);
    return;
  }
  if (event.type === 'shot') onShot(event, own);
  else if (event.type === 'hit') onHit(event, own, mine);
  else if (event.type === 'kill') onKill(event, own, mine);
  else if (event.type === 'pickup') onPickup(event, own);
  else if (event.type === 'spawn') onSpawn(own);
  else if (event.type === 'roll') audio.play('roll', own ? {} : { p: event.p ?? findCraft(event.id)?.p, gain: 0.5 });
}

function updateCountdown(state) {
  if (state.phase === 'countdown') {
    const count = Math.max(1, Math.ceil(COUNTDOWN_SECONDS - state.time));
    if (count === countShown) return;
    countShown = count;
    hud.showCount(count);
    audio.play('countdown', {});
  } else if (countShown > 0) {
    countShown = 0;
    if (state.phase !== 'play') return;
    hud.showCount(0);
    audio.play('go', {});
  }
}

function finish(state) {
  resultShown = true;
  controls.setEnabled(false);
  hud.clearCenter();
  const best = Math.max(...state.crafts.map((craft) => craft.score));
  const own = state.crafts.find((craft) => craft.id === selfId);
  audio.play(best > 0 && own?.score === best ? 'win' : 'lose', {});
  screens.showResult({ crafts: state.crafts, selfId, hosting: mode !== 'client' });
}

function playerInput() {
  const input = controls.read();
  if (root.dataset.screen !== 'play') return input;
  return assistAim(input, crafts.find((craft) => craft.id === selfId), crafts);
}

function advance(dt, limit) {
  accumulator = Math.min(accumulator + dt, limit);
  while (accumulator >= STEP) {
    accumulator -= STEP;
    session.tick(inMatch() && !resultShown ? playerInput() : NEUTRAL);
  }
}

function cameraMode(self, state) {
  if (!self) return 'showcase';
  return state.phase === 'over' ? 'circle' : 'chase';
}

function frame(elapsed, now) {
  const dt = Math.min(elapsed, MAX_FRAME);
  if (!session || paused) return;
  if (inMatch()) quality.frame(elapsed);
  clock += dt;
  advance(dt, MAX_FRAME);
  if (!session.ready) return;

  crafts = session.sample(accumulator / STEP, now);
  const { state } = session;
  const self = inMatch() ? crafts.find((craft) => craft.id === selfId) : null;
  if (inMatch() && !introduced && crafts.length > 0) {
    introduced = true;
    hud.setup(state.crafts, selfId);
    if (self) view.camera.snap(self);
  }
  for (const event of session.takeEvents()) handleEvent(event);

  if (meter.enabled) probe.begin();
  view.draw({
    crafts,
    bolts: session.bolts.list,
    pickups: state.pickups,
    focus: self ?? crafts[0],
    mode: cameraMode(self, state),
    dt,
    time: clock
  });
  if (meter.enabled) probe.end();

  root.dataset.phase = state.phase;
  if (!inMatch()) {
    audio.update(dt, { active: false, speed: 0, boost: 0, timeLeft: Infinity, listenerP: crafts[0].p, listenerQ: crafts[0].q });
    return;
  }

  updateCountdown(state);
  hud.update({ crafts, self, phase: state.phase, timeLeft: state.timeLeft, camera: view.lens });
  const active = Boolean(self?.alive) && !resultShown;
  if (active && self.boost && !boosting) audio.play('boost', {});
  boosting = active && Boolean(self.boost);
  if (self) audio.update(dt, { active, speed: self.speed, boost: self.boost, timeLeft: state.timeLeft, listenerP: self.p, listenerQ: self.q });
  if (state.phase !== 'over') return;
  endTimer += dt;
  if (!resultShown && endTimer > RESULT_DELAY) finish(state);
}

function timedFrame(elapsed, now) {
  if (!meter.enabled || paused) return frame(elapsed, now);
  const start = performance.now();
  frame(elapsed, now);
  meter.worked(performance.now() - start);
  meter.frame(elapsed, setting);
}

function prepare() {
  const { state } = createHostSession({ players: fillWithBots([]) });
  view.warmUp(state.crafts, state.pickups);
}

const ticker = createTicker({
  onFrame: timedFrame,
  onHidden: (elapsed) => {
    if (mode === 'host' && session) advance(elapsed, MAX_HIDDEN_FRAME);
  }
});

byId('view').addEventListener('webglcontextrestored', () => window.location.reload());

window.addEventListener('resize', () => {
  quality.pause();
  view.resize();
});

document.addEventListener('visibilitychange', () => {
  quality.pause();
  if (document.hidden) {
    if (mode === 'solo') pause();
    audio.suspend();
  } else if (!paused) audio.resume();
});

audio.setMuted(muted);
screens.setMuted(muted);
meter.setEnabled(readFlag(FPS_KEY));
applyQuality(quality.current());
prepare();
goHome();
ticker.start();

const invited = net.codeFromUrl();
if (invited) joinRoom(invited);
