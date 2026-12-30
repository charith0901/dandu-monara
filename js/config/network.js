export const NETWORK = {
  server: {
    host: '0.peerjs.com',
    port: 443,
    path: '/',
    key: 'peerjs',
    secure: true
  },
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    {
      urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
      username: 'peerjs',
      credential: 'peerjsp'
    }
  ],
  iceTransportPolicy: 'all',
  roomPrefix: 'dandu-monara-3-',
  serverTimeout: 12000,
  joinTimeout: 18000,
  silenceTimeout: 8000
};
