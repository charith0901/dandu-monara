const MESSAGES = {
  'wrong-code': { icon: 'code', title: 'Room not found', text: 'Check the 5 letters and try again.', retry: true },
  'room-full': { icon: 'crowd', title: 'Room is full', text: 'Four players are already inside.', retry: true },
  'in-progress': { icon: 'wait', title: 'Match in progress', text: 'Try again when this match ends.', retry: true },
  'host-left': { icon: 'exit', title: 'Host left', text: 'The room has closed.', retry: false },
  'connect-failed': { icon: 'broken', title: 'Could not connect', text: 'Your networks blocked a direct link. Try another Wi-Fi or mobile data.', retry: true },
  'server-unreachable': { icon: 'broken', title: 'No connection', text: 'The room service is out of reach. Solo still works.', retry: true },
  graphics: { icon: 'broken', title: 'No 3D graphics', text: 'This browser cannot draw the game. Try an up-to-date Chrome or Safari.', retry: false },
  unsupported: { icon: 'broken', title: 'Online play unavailable', text: 'This browser blocks online play. Solo still works.', retry: false }
};

export const messageFor = (kind) => MESSAGES[kind] ?? MESSAGES['connect-failed'];
