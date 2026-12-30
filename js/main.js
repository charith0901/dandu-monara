import { ICONS } from './ui/icons.js';
import { messageFor } from './ui/messages.js';

const canDraw = () => Boolean(document.createElement('canvas').getContext('webgl2'));

const nextPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => setTimeout(resolve, 0));
});

function showUnsupported() {
  const { icon, title, text } = messageFor('graphics');
  const loading = document.getElementById('loading');
  loading.innerHTML = `<div class="card"><span>${ICONS[icon]}</span><h2>${title}</h2><p>${text}</p></div>`;
}

if (canDraw()) {
  await nextPaint();
  await import('./game/app.js');
} else showUnsupported();
