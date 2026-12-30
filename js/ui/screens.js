import { MAX_PLAYERS } from '../shared/constants.js';
import { slotColor } from './hud.js';
import { ICONS, emblem, fillIcons, swapIcon } from './icons.js';
import { messageFor } from './messages.js';

const CODE_LENGTH = 5;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const TOAST_MS = 2600;

const byId = (id) => document.getElementById(id);

export function createScreens(actions) {
  const root = document.documentElement;
  const letters = byId('letters');
  const slots = byId('slots');
  let typed = '';
  let toastTimer = 0;
  let retry = null;

  fillIcons(document.body);

  function show(name) {
    root.dataset.screen = name;
    document.activeElement?.blur();
  }

  const bind = (id, action) => byId(id).addEventListener('click', () => {
    actions.tap();
    action();
  });

  function drawCode(target, text) {
    target.replaceChildren(
      ...Array.from({ length: CODE_LENGTH }, (_, index) => {
        const tile = document.createElement('b');
        tile.textContent = text[index] ?? '';
        tile.classList.toggle('next', index === text.length);
        return tile;
      })
    );
  }

  function type(letter) {
    if (typed.length >= CODE_LENGTH) return;
    typed += letter;
    drawCode(slots, typed);
    if (typed.length === CODE_LENGTH) actions.enterCode(typed);
  }

  function erase() {
    typed = typed.slice(0, -1);
    drawCode(slots, typed);
  }

  function showEntry() {
    typed = '';
    drawCode(slots, typed);
    show('entry');
  }

  for (const letter of LETTERS) {
    const key = document.createElement('button');
    key.textContent = letter;
    key.addEventListener('click', () => {
      actions.tap();
      type(letter);
    });
    letters.append(key);
  }
  const eraser = document.createElement('button');
  eraser.innerHTML = ICONS.erase;
  eraser.setAttribute('aria-label', 'Delete letter');
  eraser.className = 'erase';
  eraser.addEventListener('click', () => {
    actions.tap();
    erase();
  });
  letters.append(eraser);

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') actions.escape();
    if (root.dataset.screen !== 'entry' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Backspace') erase();
    else if (/^[a-z]$/i.test(event.key)) type(event.key.toUpperCase());
  });

  window.addEventListener('paste', (event) => {
    if (root.dataset.screen !== 'entry') return;
    const text = event.clipboardData.getData('text').toUpperCase().match(/[A-Z]{5}(?![A-Z])/);
    if (!text) return;
    typed = '';
    for (const letter of text[0]) type(letter);
  });

  bind('solo', actions.solo);
  bind('host', actions.host);
  bind('join', showEntry);
  bind('share', actions.share);
  bind('start', actions.start);
  bind('home', actions.home);
  bind('again', actions.again);
  bind('leave', actions.home);
  bind('resume', actions.resume);
  bind('mute', actions.mute);
  bind('full', actions.fullscreen);
  bind('gauge', actions.meter);
  bind('quit', actions.pause);
  bind('turn', () => root.classList.add('upright'));
  bind('message-close', () => {
    hideMessage();
    actions.home();
  });
  bind('message-retry', () => {
    const action = retry;
    hideMessage();
    action?.();
  });
  document.querySelectorAll('.back').forEach((button) => button.addEventListener('click', () => {
    actions.tap();
    actions.home();
  }));

  function showLobby({ code, players, selfId, hosting }) {
    drawCode(byId('code'), code);
    root.classList.toggle('hosting', hosting);
    byId('seats').replaceChildren(
      ...Array.from({ length: MAX_PLAYERS }, (_, slot) => {
        const player = players.find((other) => other.slot === slot);
        const seat = document.createElement('div');
        seat.className = player ? 'seat taken' : 'seat';
        if (player?.id === selfId) seat.classList.add('self');
        seat.style.setProperty('--slot', slotColor(slot));
        seat.innerHTML = player ? emblem(slot) : ICONS.bot;
        return seat;
      })
    );
    show('lobby');
  }

  function showResult({ crafts, selfId, hosting }) {
    const ranked = [...crafts].sort((a, b) => b.score - a.score);
    const best = ranked[0].score;
    root.classList.toggle('hosting', hosting);
    byId('podium').replaceChildren(
      ...ranked.map((craft) => {
        const winner = best > 0 && craft.score === best;
        const column = document.createElement('div');
        column.className = `rank${winner ? ' winner' : ''}${craft.id === selfId ? ' self' : ''}`;
        column.style.setProperty('--slot', slotColor(craft.slot));
        column.style.setProperty('--level', best > 0 ? craft.score / best : 0);
        column.innerHTML = `${winner ? ICONS.crown : ''}<b>${craft.score}</b><div>${emblem(craft.slot)}</div>`;
        return column;
      })
    );
    show('result');
  }

  function showMessage(kind, onRetry) {
    const { icon, title, text, retry: canRetry } = messageFor(kind);
    retry = canRetry ? onRetry : null;
    byId('message-icon').innerHTML = ICONS[icon];
    byId('message-title').textContent = title;
    byId('message-text').textContent = text;
    byId('message-retry').hidden = !retry;
    root.classList.add('messaging');
  }

  function hideMessage() {
    root.classList.remove('messaging');
  }

  function toast(text) {
    const node = byId('toast');
    clearTimeout(toastTimer);
    node.textContent = text;
    node.classList.add('on');
    toastTimer = setTimeout(() => node.classList.remove('on'), TOAST_MS);
  }

  return {
    show,
    showEntry,
    showLobby,
    showResult,
    showMessage,
    hideMessage,
    toast,
    setConnecting: (value) => root.classList.toggle('connecting', value),
    setMuted: (value) => swapIcon(byId('mute'), value ? 'muted' : 'sound')
  };
}
