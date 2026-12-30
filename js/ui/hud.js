import { Vector3 } from 'three';
import { FAST_SECONDS, FINALE_SECONDS, MAX_HP, RESPAWN_SECONDS, SHIELD_SECONDS, SLOT_COLORS, TRIPLE_SECONDS } from '../shared/constants.js';
import { findTarget } from '../sim/aim.js';
import { forwardOf } from '../sim/math.js';
import { ICONS, emblem } from './icons.js';

const POWERS = [
  { key: 'shield', icon: 'shield', seconds: SHIELD_SECONDS },
  { key: 'triple', icon: 'triple', seconds: TRIPLE_SECONDS },
  { key: 'fast', icon: 'speed', seconds: FAST_SECONDS }
];
const AIM_DISTANCE = 150;
const EDGE_X = 0.56;
const EDGE_Y = 0.6;
const EDGE_SPREAD = 0.11;

export const slotColor = (slot) => `#${SLOT_COLORS[slot].toString(16).padStart(6, '0')}`;

function element(parent, className, html = '') {
  const node = document.createElement('div');
  node.className = className;
  node.innerHTML = html;
  parent.append(node);
  return node;
}

function setter(apply) {
  let last;
  return (value) => {
    if (value === last) return;
    last = value;
    apply(value);
  };
}

export function createHud(root) {
  const find = (selector) => root.querySelector(selector);
  const markers = find('#markers');
  const crosshair = find('#crosshair');
  const hurt = find('#hurt');
  const center = find('#center');
  const clock = find('#clock');
  const point = new Vector3();
  const forward = [0, 0, 0];
  const lead = [0, 0, 0];
  const chips = new Map();
  const pointers = new Map();
  let width = window.innerWidth;
  let height = window.innerHeight;

  const hull = Array.from({ length: MAX_HP }, () => element(find('#hull'), 'plate'));
  const setHull = setter((hp) => hull.forEach((plate, index) => plate.classList.toggle('lost', index >= hp)));
  const energyBar = find('#energy i');
  const setEnergy = setter((value) => (energyBar.style.transform = `scaleX(${value / 100})`));
  const setBoosting = setter((value) => find('#energy').classList.toggle('active', value));
  const setClock = setter((seconds) => {
    clock.firstElementChild.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    clock.classList.toggle('finale', seconds <= FINALE_SECONDS);
  });
  const setLocked = setter((value) => crosshair.classList.toggle('locked', value));
  const setSeen = setter((value) => root.classList.toggle('down', !value));

  const powers = POWERS.map(({ key, icon, seconds }) => {
    const node = element(find('#powers'), 'power', ICONS[icon]);
    const show = setter((level) => {
      node.classList.toggle('on', level > 0);
      node.style.setProperty('--left', level / 40);
    });
    return { key, seconds, show };
  });

  function restart(node, name) {
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
  }

  function setup(crafts, selfId) {
    chips.clear();
    pointers.clear();
    markers.replaceChildren();
    find('#scores-left').replaceChildren();
    find('#scores-right').replaceChildren();
    root.classList.remove('down');
    center.replaceChildren();
    crafts.forEach((craft, index) => {
      const side = find(index < 2 ? '#scores-left' : '#scores-right');
      const chip = element(side, craft.id === selfId ? 'chip self' : 'chip', `${emblem(craft.slot)}<b>0</b>`);
      chip.style.setProperty('--slot', slotColor(craft.slot));
      const value = chip.querySelector('b');
      chips.set(craft.id, {
        chip,
        score: setter((score) => {
          value.textContent = score;
          if (score > 0) restart(chip, 'bump');
        }),
        leader: setter((leads) => chip.classList.toggle('leader', leads))
      });
      if (craft.id === selfId) return;
      const node = element(markers, 'marker', `<i></i>${emblem(craft.slot)}<span></span>`);
      node.style.setProperty('--slot', slotColor(craft.slot));
      const health = node.querySelector('span');
      pointers.set(craft.id, {
        node,
        arrow: node.querySelector('i'),
        visible: setter((value) => node.classList.toggle('on', value)),
        away: setter((value) => node.classList.toggle('away', value)),
        locked: setter((value) => node.classList.toggle('locked', value)),
        shielded: setter((value) => node.classList.toggle('shielded', value)),
        health: setter((hp) => (health.style.transform = `scaleX(${hp / MAX_HP})`))
      });
    });
  }

  function placeMarker(craft, camera, locked) {
    const pointer = pointers.get(craft.id);
    if (!pointer) return;
    pointer.visible(craft.alive);
    if (!craft.alive) return;
    pointer.health(craft.hp);
    pointer.shielded(craft.shield > 0);
    pointer.locked(locked);
    point.fromArray(craft.p);
    point.y += 5;
    point.applyMatrix4(camera.matrixWorldInverse);
    const behind = point.z > -1;
    const viewX = point.x;
    const viewY = point.y;
    point.applyMatrix4(camera.projectionMatrix);
    const away = behind || Math.abs(point.x) > 0.95 || Math.abs(point.y) > 0.9;
    let x = point.x;
    let y = point.y;
    let angle = 0;
    if (away) {
      angle = Math.atan2(viewX, viewY);
      const spread = angle + (craft.slot - 1.5) * EDGE_SPREAD;
      x = Math.sin(spread) * EDGE_X;
      y = Math.cos(spread) * EDGE_Y;
    }
    pointer.away(away);
    pointer.node.style.transform = `translate(${((x + 1) * width) / 2}px, ${((1 - y) * height) / 2}px)`;
    if (away) pointer.arrow.style.transform = `rotate(${angle.toFixed(2)}rad) translateY(-95%)`;
  }

  function measure() {
    width = window.innerWidth;
    height = window.innerHeight;
  }

  function update({ crafts, self, phase, timeLeft, camera }) {
    setClock(Math.ceil(timeLeft));
    let top = 0;
    for (const craft of crafts) top = Math.max(top, craft.score);
    for (const craft of crafts) {
      const chip = chips.get(craft.id);
      if (!chip) continue;
      chip.score(craft.score);
      chip.leader(top > 0 && craft.score === top);
    }
    if (!self) return;
    setSeen(self.alive);
    setHull(self.hp);
    setEnergy(Math.round(self.energy * 100));
    setBoosting(self.boost > 0);
    for (const { key, seconds, show } of powers) show(Math.ceil(Math.min(1, self[key] / seconds) * 40));
    const target = self.alive && phase === 'play' ? findTarget(self, crafts, lead) : null;
    setLocked(Boolean(target));
    for (const craft of crafts) placeMarker(craft, camera, craft === target);
    if (!self.alive) {
      const ring = center.firstElementChild;
      ring?.style.setProperty('--left', self.respawn / RESPAWN_SECONDS);
      return;
    }
    forwardOf(self.q, forward);
    point.set(self.p[0] + forward[0] * AIM_DISTANCE, self.p[1] + forward[1] * AIM_DISTANCE, self.p[2] + forward[2] * AIM_DISTANCE).project(camera);
    crosshair.style.transform = `translate(${((point.x + 1) * width) / 2}px, ${((1 - point.y) * height) / 2}px)`;
  }

  window.addEventListener('resize', measure);

  const showCount = (value) => element(replaceCenter(), value > 0 ? 'count' : 'count go', value > 0 ? value : ICONS.boost);

  function replaceCenter() {
    center.replaceChildren();
    return center;
  }

  return {
    setup,
    update,
    showCount,
    showRespawn: () => element(replaceCenter(), 'respawn', ICONS.burst),
    showKill: (slot) => (element(replaceCenter(), 'kill', `${ICONS.burst}${emblem(slot)}`).style.setProperty('--slot', slotColor(slot))),
    clearCenter: replaceCenter,
    hitConfirmed: () => restart(crosshair, 'hit'),
    hurt: () => restart(hurt, 'on')
  };
}
