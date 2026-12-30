const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 5;

export function createCode() {
  const limit = 256 - (256 % ALPHABET.length);
  const byte = new Uint8Array(1);
  let code = '';
  while (code.length < CODE_LENGTH) {
    crypto.getRandomValues(byte);
    if (byte[0] < limit) code += ALPHABET[byte[0] % ALPHABET.length];
  }
  return code;
}

export function parseCode(text) {
  const raw = String(text ?? '').trim();
  const fromLink = raw.match(/[?&#]room=([a-z]+)/i);
  const code = (fromLink ? fromLink[1] : raw.replace(/[\s-]/g, '')).toUpperCase();
  return /^[A-Z]{5}$/.test(code) ? code : null;
}

export function codeFromUrl() {
  const { search, hash } = globalThis.location;
  return parseCode(search.match(/[?&]room=[a-z]+/i)?.[0] ?? hash.match(/[#&]room=[a-z]+/i)?.[0]);
}

export function linkForCode(code) {
  const base = globalThis.location.href.split(/[?#]/)[0];
  return `${base}?room=${code}`;
}
