import * as THREE from 'three';

const CELL_SIZE = 128;
const COLUMNS = 4;
const ROWS = 2;

const clamp = (v) => Math.min(1, Math.max(0, v));

function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(0, 1, x - ix);
  const fy = smooth(0, 1, y - iy);
  const top = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
  const bottom = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function cloud(x, y) {
  return valueNoise(x, y) * 0.53 + valueNoise(x * 2.1, y * 2.1) * 0.29 + valueNoise(x * 4.3, y * 4.3) * 0.18;
}

function glow(x, y, r) {
  return [Math.exp(-r * r * 5) * smooth(1, 0.6, r), smooth(0.22, 0, r)];
}

function feather(x, y) {
  const along = (y + 0.95) / 1.9;
  if (along <= 0 || along >= 1) return [0, 0];
  const width = 0.4 * Math.pow(Math.sin(Math.PI * Math.pow(along, 1.7)), 0.75) + 0.02;
  const side = Math.abs(x) / width;
  const barbs = 0.72 + 0.28 * Math.sin((along * 30 + Math.abs(x) * 16) * 2.4);
  const body = smooth(1, 0.72, side) * barbs * smooth(0, 0.08, along) * smooth(1, 0.94, along);
  const shaft = smooth(0.035, 0.012, Math.abs(x)) * smooth(0.96, 0.8, along);
  const eye = Math.hypot(x * 1.15, y - 0.42);
  const ring = smooth(0.25, 0.21, eye) * smooth(0.09, 0.13, eye);
  return [clamp(Math.max(body, shaft)), clamp(Math.max(ring, shaft * 0.6))];
}

function smoke(x, y, r) {
  const n = cloud(x * 2.6 + 7, y * 2.6 + 3);
  return [clamp(smooth(1, 0.1, r + (n - 0.5) * 0.9) * (0.35 + n)) * smooth(1, 0.72, r), 0];
}

function ring(x, y, r) {
  const edge = Math.exp(-Math.pow((r - 0.82) * 26, 2));
  const inner = smooth(0.25, 0.8, r) * smooth(0.86, 0.8, r) * 0.1;
  return [clamp(edge + inner) * smooth(1, 0.94, r), edge * 0.25];
}

function star(x, y, r) {
  const horizontal = Math.exp(-Math.abs(y) * 26) * smooth(1, 0, Math.abs(x));
  const vertical = Math.exp(-Math.abs(x) * 26) * smooth(1, 0, Math.abs(y));
  const core = Math.exp(-r * r * 16);
  const v = clamp(horizontal + vertical + core) * smooth(1, 0.8, r);
  return [v, clamp(core * 1.3 + v * 0.3)];
}

function ember(x, y, r) {
  return [clamp(Math.exp(-r * r * 9) + smooth(0.32, 0.16, r)) * smooth(1, 0.7, r), smooth(0.34, 0.1, r)];
}

function mist(x, y, r) {
  const n = cloud(x * 1.7 + 21, y * 1.7 + 11);
  return [smooth(1, 0, r) * (0.45 + 0.75 * n), 0];
}

function flake(x, y) {
  const d = Math.abs(x) * 2.1 + Math.abs(y) * 1.1;
  return [smooth(1, 0.86, d), smooth(0.05, 0.0, Math.abs(x + y * 0.12)) * smooth(1, 0.8, d)];
}

const PAINTERS = [glow, feather, smoke, ring, star, ember, mist, flake];

export function createAtlas() {
  const width = CELL_SIZE * COLUMNS;
  const height = CELL_SIZE * ROWS;
  const data = new Uint8Array(width * height * 4);
  PAINTERS.forEach((paint, cell) => {
    const left = (cell % COLUMNS) * CELL_SIZE;
    const top = Math.floor(cell / COLUMNS) * CELL_SIZE;
    for (let j = 0; j < CELL_SIZE; j++) {
      for (let i = 0; i < CELL_SIZE; i++) {
        const x = ((i + 0.5) / CELL_SIZE) * 2 - 1;
        const y = ((j + 0.5) / CELL_SIZE) * 2 - 1;
        const [shape, heat] = paint(x, y, Math.hypot(x, y));
        const index = ((top + j) * width + left + i) * 4;
        data[index] = Math.round(clamp(shape) * 255);
        data[index + 1] = Math.round(clamp(heat) * 255);
        data[index + 3] = 255;
      }
    }
  });
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
