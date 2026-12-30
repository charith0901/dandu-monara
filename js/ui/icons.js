const line = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const solid = (body) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  play: solid('<path d="M8 4.800v14.400c0 .8.9 1.200 1.500.8l10.500-7.200c.6-.4.6-1.200 0-1.600L9.500 4C8.900 3.600 8 4 8 4.800z"/>'),
  host: line('<circle cx="9" cy="9" r="3.200"/><path d="M3 19c.5-3.300 2.900-5 6-5 1.500 0 2.900.4 4 1.200M18 13v7M14.500 16.500h7"/>'),
  join: line('<path d="M13 4h5a1.500 1.500 0 0 1 1.500 1.500v13A1.500 1.500 0 0 1 18 20h-5M4 12h10M10.500 8l4 4-4 4"/>'),
  share: line('<circle cx="6" cy="12" r="2.400"/><circle cx="17.500" cy="5.500" r="2.400"/><circle cx="17.500" cy="18.500" r="2.400"/><path d="M8.200 10.900l7.200-4.200M8.200 13.100l7.200 4.200"/>'),
  back: line('<path d="M14.500 5l-7 7 7 7"/>'),
  home: line('<path d="M4 11.500L12 4l8 7.500M6 10v9.500h12V10M10 19.500V14h4v5.500"/>'),
  again: line('<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.800 3.500v4.300h-4.300"/>'),
  pause: solid('<rect x="6.500" y="5" width="3.800" height="14" rx="1.200"/><rect x="13.700" y="5" width="3.800" height="14" rx="1.200"/>'),
  sound: line('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>'),
  muted: line('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>'),
  full: line('<path d="M4 9V4.500h4.500M15.500 4.500H20V9M20 15v4.500h-4.500M8.500 19.500H4V15"/>'),
  gauge: line('<path d="M4.500 17.500a9 9 0 1 1 15 0M12 13.500l4-5"/><circle cx="12" cy="14" r="1.400" fill="currentColor"/>'),
  wait: line('<path d="M7 3.500h10M7 20.500h10M8 3.500c0 4.500 8 6 8 8.500s-8 4-8 8.500M16 3.500c0 4.500-8 6-8 8.500s8 4 8 8.500"/>'),
  fire: line('<circle cx="12" cy="12" r="6.500"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/>'),
  boost: line('<path d="M6 13l6-6 6 6M6 19l6-6 6 6"/>'),
  roll: line('<path d="M4.500 13.500a7.500 7.500 0 1 1 3 5M4 17.500l3.500 1 1-3.500"/><path d="M8.500 12h7M12 10.200v3.600"/>'),
  mouse: line('<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 6.500v3.500"/>'),
  turn: line('<rect x="3" y="8" width="18" height="10" rx="2"/><path d="M8 4.500c3-2 7-1.500 9 .8M17.500 2.500v3h-3"/>'),
  shield: line('<path d="M12 3l7.500 2.800v5.700c0 4.500-3 7.700-7.500 9.500-4.500-1.800-7.500-5-7.500-9.500V5.800z"/>'),
  triple: line('<path d="M12 19V5M9.500 7.500L12 5l2.500 2.500M6.500 19L4 8M2.700 10.800L4 8l2.500 1.700M17.500 19L20 8M17.500 9.700L20 8l1.300 2.800"/>'),
  speed: solid('<path d="M13.500 2.500L5 13.500h5.500L9.500 21.500 19 10h-6z"/>'),
  crown: solid('<path d="M3.500 7.500l4.300 3.600L12 4.500l4.200 6.600 4.300-3.600-1.700 10H5.200zM5.500 19h13v1.500h-13z"/>'),
  bot: line('<rect x="5" y="8" width="14" height="10.500" rx="3"/><path d="M12 8V4.500M9.500 12.500v1.500M14.500 12.500v1.500"/><circle cx="12" cy="3.700" r=".8"/>'),
  burst: solid('<path d="M12 1.500l2.200 6 5.800-2.700-2.700 5.700 5.200 2.300-5.700 1.800 2 5.900-5-3.200L12 22.500l-1.800-5.200-5 3.200 2-5.900-5.700-1.800 5.200-2.300L4 4.800l5.800 2.700z"/>'),
  erase: line('<path d="M9 6h11v12H9l-5.500-6zM12 10l4 4M16 10l-4 4"/>'),
  code: line('<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 12h.01M12 10l3 4M15 10l-3 4"/>'),
  crowd: line('<circle cx="8" cy="9" r="2.800"/><circle cx="16" cy="9" r="2.800"/><path d="M2.500 18.500c.4-3 2.500-4.500 5.500-4.500s5.100 1.500 5.500 4.500M15 14c3.400-.3 6 1.300 6.500 4.500"/>'),
  exit: line('<path d="M11 4H6a1.500 1.500 0 0 0-1.500 1.500v13A1.500 1.500 0 0 0 6 20h5M10 12h10M16.500 8l4 4-4 4"/>'),
  broken: line('<path d="M9.500 14.500l-2 2a3.200 3.200 0 0 1-4.500-4.500l3-3M14.500 9.500l2-2a3.200 3.200 0 0 1 4.500 4.500l-3 3M9 4.500l.7 2.500M4.500 9L7 9.700M15 19.500l-.7-2.500M19.500 15l-2.500-.7"/>')
};

const SHAPES = [
  '<path d="M12 3l9 16H3z"/>',
  '<circle cx="12" cy="12" r="8.500"/>',
  '<rect x="4.500" y="4.500" width="15" height="15"/>',
  '<path d="M12 2l9 10-9 10-9-10z"/>'
];

export const emblem = (slot) => solid(SHAPES[slot % SHAPES.length]);

export function fillIcons(root) {
  for (const element of root.querySelectorAll('[data-icon]')) {
    element.insertAdjacentHTML('afterbegin', ICONS[element.dataset.icon]);
  }
}

export function swapIcon(element, name) {
  if (element.dataset.icon === name) return;
  element.dataset.icon = name;
  element.querySelector('svg').outerHTML = ICONS[name];
}
