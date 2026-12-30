import {
  CanvasTexture, ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType
} from 'three';
import { createRandom, smoothstep, tileNoise } from './noise.js';

const TAU = Math.PI * 2;

function tileFbm(x, y, period, seed, octaves) {
  let sum = 0;
  let amplitude = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * tileNoise(x, y, period, seed + i * 17);
    total += amplitude;
    amplitude *= 0.5;
    x *= 2;
    y *= 2;
    period *= 2;
  }
  return sum / total;
}

function dataTexture(data, size, colorSpace) {
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function normalsFromHeight(heights, size, strength, wrap = true) {
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => {
    if (wrap) return heights[((y + size) % size) * size + ((x + size) % size)];
    return heights[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))];
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = (dx * inv * 0.5 + 0.5) * 255;
      data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      data[i + 2] = (inv * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  return data;
}

function createFacets(count, stretch, seed) {
  const random = createRandom(seed);
  const cells = Array.from({ length: count * count }, () => ({
    x: random(), y: random(), dx: (random() - 0.5) * 1.5, dy: (random() - 0.5) * 1.5, h: random()
  }));
  const out = { height: 0, edge: 0 };
  return (u, v) => {
    const x = u * count;
    const y = v * count;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let first = 9;
    let second = 9;
    let height = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cell = cells[((yi + j + count) % count) * count + ((xi + i + count) % count)];
        const dx = xi + i + cell.x - x;
        const dy = (yi + j + cell.y - y) * stretch;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < first) {
          second = first;
          first = d;
          height = cell.h + dx * cell.dx + dy * cell.dy;
        } else if (d < second) second = d;
      }
    }
    out.height = height;
    out.edge = second - first;
    return out;
  };
}

export function createRockTextures() {
  const size = 512;
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const large = createFacets(6, 1.7, 5);
  const small = createFacets(17, 1.5, 8);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warpX = (tileFbm(u * 6, v * 6, 6, 3, 3) - 0.5) * 0.09;
      const warpY = (tileFbm(u * 6, v * 6, 6, 33, 3) - 0.5) * 0.09;
      const mass = tileFbm(u * 8, v * 8, 8, 21, 4);
      const a = large((u + warpX + 1) % 1, (v + warpY + 1) % 1);
      const block = a.height;
      const seam = smoothstep(0, 0.13, a.edge);
      const b = small((u + warpX * 1.6 + 1) % 1, (v + warpY * 1.6 + 1) % 1);
      const chip = b.height;
      const groove = smoothstep(0, 0.2, b.edge);
      const grit = tileNoise(u * 128, v * 128, 128, 91);
      const h = block * 0.46 + chip * 0.16 + mass * 0.34 + grit * 0.045 - (1 - seam) * 0.1 - (1 - groove) * 0.035;
      const i = y * size + x;
      heights[i] = h;
      const shade = (0.22 + 0.62 * h + 0.16 * mass) * (0.72 + 0.28 * seam) * (0.88 + 0.12 * groove);
      const warm = tileFbm(u * 3, v * 3, 3, 61, 3);
      color[i * 4] = Math.max(0, Math.min(255, 255 * shade * (0.86 + 0.24 * warm)));
      color[i * 4 + 1] = Math.max(0, Math.min(255, 255 * shade * 0.97));
      color[i * 4 + 2] = Math.max(0, Math.min(255, 255 * shade * (1.1 - 0.2 * warm)));
      color[i * 4 + 3] = 255 * mass;
    }
  }
  return {
    map: dataTexture(color, size, SRGBColorSpace),
    normalMap: dataTexture(normalsFromHeight(heights, size, 9), size, NoColorSpace)
  };
}

export function createMetalTextures() {
  const size = 256;
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const wear = tileFbm(u * 5, v * 5, 5, 13, 5);
      const brushed = tileNoise(u * 8, v * 128, 8, 29) * 0.5 + tileNoise(u * 64, v * 64, 64, 37) * 0.5;
      const pit = smoothstep(0.62, 0.74, tileFbm(u * 14, v * 14, 14, 53, 3));
      const line = Math.min(Math.abs(((v * 4) % 1) - 0.5), 0.5);
      const groove = 1 - smoothstep(0.0, 0.025, line);
      const patina = smoothstep(0.5, 0.68, wear + groove * 0.14);
      const shade = 0.62 + 0.24 * brushed + 0.2 * (1 - wear) - pit * 0.22 - groove * 0.4;
      const i = y * size + x;
      heights[i] = brushed * 0.12 + wear * 0.35 - pit * 0.16 - groove * 0.4;
      color[i * 4] = Math.max(0, 255 * Math.min(1, shade * (1 - 0.72 * patina)));
      color[i * 4 + 1] = Math.max(0, 255 * Math.min(1, shade * (1 - 0.3 * patina)));
      color[i * 4 + 2] = Math.max(0, 255 * Math.min(1, shade * (1 - 0.22 * patina)));
      color[i * 4 + 3] = 255 * wear;
    }
  }
  return {
    map: dataTexture(color, size, SRGBColorSpace),
    normalMap: dataTexture(normalsFromHeight(heights, size, 4), size, NoColorSpace)
  };
}

export function createWaterTexture() {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const a = tileFbm(u * 6, v * 6, 6, 5, 4);
      const ridge = 1 - Math.abs(tileFbm(u * 5, v * 5, 5, 71, 3) * 2 - 1);
      heights[y * size + x] = a * 0.6 + ridge * ridge * 0.4;
    }
  }
  const data = normalsFromHeight(heights, size, 5);
  for (let i = 0; i < heights.length; i++) data[i * 4 + 3] = 255 * Math.min(1, heights[i]);
  return dataTexture(data, size, NoColorSpace);
}

function makeCanvas(size, fill) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (fill) {
    context.fillStyle = fill;
    context.fillRect(0, 0, size, size);
  }
  return { canvas, context };
}

function canvasTexture(canvas, colorSpace) {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawLeaf(g, x, y, angle, length, width, shade, hue) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const gradient = g.createLinearGradient(0, -width, 0, width);
  gradient.addColorStop(0, `hsl(${hue}, 30%, ${shade * 74}%)`);
  gradient.addColorStop(0.5, `hsl(${hue + 8}, 34%, ${shade * 100}%)`);
  gradient.addColorStop(0.52, `hsl(${hue}, 30%, ${shade * 58}%)`);
  gradient.addColorStop(1, `hsl(${hue + 14}, 34%, ${shade * 88}%)`);
  g.fillStyle = gradient;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(length * 0.25, -width, length * 0.7, -width * 0.8, length, 0);
  g.bezierCurveTo(length * 0.7, width * 0.8, length * 0.25, width, 0, 0);
  g.fill();
  g.restore();
}

export function createLeafTexture() {
  const size = 1024;
  const half = size / 2;
  const random = createRandom(9);
  const { canvas, context: g } = makeCanvas(size);
  g.save();
  g.beginPath();
  g.rect(4, 4, half - 8, half - 8);
  g.clip();
  for (let i = 0; i < 150; i++) {
    const a = random() * TAU;
    const r = Math.sqrt(random()) * 172;
    const depth = i / 150;
    drawLeaf(g, half / 2 + Math.cos(a) * r, half / 2 + Math.sin(a) * r, a + (random() - 0.5) * 1.5, 50 + random() * 32, 13 + random() * 8, 0.34 + depth * 0.4, 150 + random() * 24);
  }
  g.restore();
  g.save();
  g.translate(half, 0);
  g.strokeStyle = 'hsl(150,22%,52%)';
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(half / 2, half - 4);
  g.lineTo(half / 2, 22);
  g.stroke();
  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    const y = half - 26 - t * (half - 60);
    const length = (0.42 + 0.58 * Math.sin(Math.PI * (0.16 + t * 0.8))) * 236;
    for (const side of [-1, 1]) {
      drawLeaf(g, half / 2, y, side > 0 ? -0.5 - t * 0.55 : Math.PI + 0.5 + t * 0.55, length, 10, 0.46 + 0.24 * t + random() * 0.07, 148 + random() * 16);
    }
  }
  g.restore();
  g.save();
  g.beginPath();
  g.rect(4, half + 4, half - 8, half - 8);
  g.clip();
  for (let k = 0; k < 9; k++) {
    const lean = (k - 4) / 4;
    const reach = 470 - Math.abs(lean) * 170;
    const steps = 22;
    for (let i = 2; i < steps; i++) {
      const t = i / steps;
      const x = half / 2 + lean * 190 * t * t + lean * 34 * t;
      const y = size - 8 - reach * t * (1 - Math.abs(lean) * t * 0.35);
      const direction = -Math.PI / 2 + lean * t * 1.3;
      const length = 46 * (1 - t * 0.7);
      drawLeaf(g, x, y, direction - 0.95, length, 6, 0.46 + t * 0.3, 146);
      drawLeaf(g, x, y, direction + 0.95, length, 6, 0.42 + t * 0.3, 158);
    }
  }
  g.restore();
  g.save();
  g.translate(half, half);
  g.beginPath();
  g.rect(0, 0, half * 0.48, half);
  g.clip();
  g.fillStyle = 'hsl(150,8%,46%)';
  g.fillRect(0, 0, half, half);
  for (let i = 0; i < 150; i++) {
    const x = random() * half * 0.5;
    g.strokeStyle = `hsla(${130 + random() * 50}, 12%, ${20 + random() * 50}%, 0.5)`;
    g.lineWidth = 2 + random() * 6;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 24 * (random() - 0.5), half * 0.3, x + 24 * (random() - 0.5), half * 0.6, x + 12 * (random() - 0.5), half);
    g.stroke();
  }
  g.restore();
  g.save();
  g.translate(half * 1.76, half);
  g.strokeStyle = 'hsl(150,20%,44%)';
  g.lineWidth = 7;
  g.beginPath();
  for (let i = 0; i <= 40; i++) g.lineTo(Math.sin(i * 0.5) * 9, 6 + (i / 40) * (half - 12));
  g.stroke();
  for (let i = 0; i < 17; i++) {
    const y = 14 + (i / 17) * (half - 44);
    const side = i % 2 ? 1 : -1;
    drawLeaf(g, 0, y, side > 0 ? 0.75 : Math.PI - 0.75, 52 + random() * 34, 13, 0.5 + random() * 0.25, 140 + random() * 30);
  }
  g.restore();
  const image = g.getImageData(0, 0, size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) {
      data[i] = 44;
      data[i + 1] = 84;
      data[i + 2] = 68;
      data[i + 3] = 0;
    }
  }
  g.putImageData(image, 0, 0);
  const texture = canvasTexture(canvas, SRGBColorSpace);
  texture.premultiplyAlpha = false;
  return texture;
}

function drawBlade(g, glow, s, random) {
  g.fillStyle = '#8f9a9a';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 230; i++) {
    const y = s * 1.18 - (i / 230) * s * 1.18;
    for (const side of [-1, 1]) {
      g.strokeStyle = `hsla(${170 + random() * 30}, 10%, ${36 + random() * 52}%, 0.72)`;
      g.lineWidth = 1.6 + random() * 2.4;
      g.beginPath();
      g.moveTo(s / 2, y);
      g.quadraticCurveTo(s / 2 + side * s * 0.24, y - s * 0.06, s / 2 + side * s * 0.52, y - s * 0.23);
      g.stroke();
    }
  }
  const edge = g.createLinearGradient(0, 0, s, 0);
  edge.addColorStop(0, 'rgba(0,14,24,0.85)');
  edge.addColorStop(0.17, 'rgba(0,14,24,0.1)');
  edge.addColorStop(0.83, 'rgba(0,14,24,0.1)');
  edge.addColorStop(1, 'rgba(0,14,24,0.85)');
  g.fillStyle = edge;
  g.fillRect(0, 0, s, s);
  const root = g.createLinearGradient(0, s, 0, 0);
  root.addColorStop(0, 'rgba(0,10,20,0.7)');
  root.addColorStop(0.4, 'rgba(0,10,20,0)');
  root.addColorStop(0.82, 'rgba(255,255,255,0)');
  root.addColorStop(1, 'rgba(255,255,255,0.5)');
  g.fillStyle = root;
  g.fillRect(0, 0, s, s);
  g.fillStyle = '#fbf3d8';
  g.fillRect(s / 2 - 7, 0, 14, s);
  glow.fillStyle = 'rgba(255,255,255,0.8)';
  glow.fillRect(s / 2 - 5, 0, 10, s * 0.72);
  const tip = glow.createLinearGradient(0, 0, 0, s * 0.14);
  tip.addColorStop(0, 'rgba(255,255,255,0.75)');
  tip.addColorStop(1, 'rgba(255,255,255,0)');
  glow.fillStyle = tip;
  glow.fillRect(0, 0, s, s * 0.14);
}

function drawEye(g, glow, s, random) {
  g.fillStyle = '#24745c';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 240; i++) {
    const y = s * 1.2 - (i / 240) * s * 1.2;
    for (const side of [-1, 1]) {
      const gold = random();
      g.strokeStyle = gold > 0.6 ? `hsla(${44 + random() * 30}, 62%, ${38 + random() * 26}%, 0.7)` : `hsla(${155 + random() * 26}, 66%, ${22 + random() * 28}%, 0.75)`;
      g.lineWidth = 1.5 + random() * 2.6;
      g.beginPath();
      g.moveTo(s / 2, y);
      g.quadraticCurveTo(s / 2 + side * s * 0.2, y - s * 0.05, s / 2 + side * s * 0.52, y - s * 0.2);
      g.stroke();
    }
  }
  g.fillStyle = '#e9cf83';
  g.fillRect(s / 2 - 8, s * 0.32, 16, s * 0.68);
  const cx = s / 2;
  const cy = s * 0.21;
  const rings = [
    [0.46, 0.185, '#6b4a12'], [0.42, 0.168, '#d9a63a'], [0.36, 0.146, '#1d7f4d'],
    [0.31, 0.128, '#f0c65a'], [0.265, 0.108, '#19c9c0'], [0.2, 0.08, '#1450c8']
  ];
  for (const [rx, ry, color] of rings) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(cx, cy, s * rx, s * ry, 0, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#0c0a3a';
  g.beginPath();
  g.ellipse(cx, cy + s * 0.022, s * 0.135, s * 0.05, 0, 0, TAU);
  g.fill();
  glow.strokeStyle = 'rgba(255,255,255,1)';
  glow.lineWidth = 15;
  glow.beginPath();
  glow.ellipse(cx, cy, s * 0.232, s * 0.094, 0, 0, TAU);
  glow.stroke();
  glow.strokeStyle = 'rgba(255,255,255,0.42)';
  glow.lineWidth = 9;
  glow.beginPath();
  glow.ellipse(cx, cy, s * 0.4, s * 0.16, 0, 0, TAU);
  glow.stroke();
  glow.fillStyle = 'rgba(255,255,255,0.55)';
  glow.fillRect(s / 2 - 5, s * 0.36, 10, s * 0.6);
}

function drawScales(g, glow, s) {
  g.fillStyle = '#26393d';
  g.fillRect(0, 0, s, s);
  const columns = 12;
  const rows = 16;
  const w = s / columns;
  const h = s / rows;
  for (let row = -1; row <= rows + 1; row++) {
    for (let column = -1; column <= columns; column++) {
      const x = (column + (row % 2 ? 0.5 : 0) + 0.5) * w;
      const y = row * h;
      const gradient = g.createRadialGradient(x, y - h * 0.2, 0, x, y, h * 1.25);
      gradient.addColorStop(0, '#5d6f70');
      gradient.addColorStop(0.62, '#a9b8b4');
      gradient.addColorStop(0.86, '#f4f7ea');
      gradient.addColorStop(1, '#2a3a40');
      g.fillStyle = gradient;
      g.beginPath();
      g.ellipse(x, y, w * 0.56, h * 1.2, 0, 0, Math.PI);
      g.fill();
      g.strokeStyle = 'rgba(8,20,28,0.75)';
      g.lineWidth = 2;
      g.stroke();
    }
  }
}

function drawGold(g, glow, s, random) {
  g.fillStyle = '#d9d3c4';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) {
    const x = random() * s;
    const y = random() * s;
    const r = 3 + random() * 26;
    const patch = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = random() > 0.55;
    patch.addColorStop(0, dark ? 'rgba(74,62,44,0.24)' : 'rgba(255,250,232,0.22)');
    patch.addColorStop(1, 'rgba(128,120,100,0)');
    g.fillStyle = patch;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = random() > 0.5 ? 'rgba(255,255,244,0.4)' : 'rgba(44,34,24,0.35)';
    g.lineWidth = 0.6 + random();
    const x = random() * s;
    const y = random() * s;
    const a = random() * TAU;
    const l = 8 + random() * 44;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.strokeStyle = 'rgba(44,30,14,0.8)';
  g.lineWidth = 5;
  for (let i = 1; i < 4; i++) {
    const y = (i / 4) * s;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(s, y);
    g.stroke();
    for (let k = 0; k < 8; k++) {
      g.beginPath();
      g.arc((k + 0.5) * (s / 8), y, s / 18, Math.PI, 0);
      g.stroke();
    }
  }
  glow.fillStyle = '#fff';
  glow.fillRect(s * 0.9, s * 0.9, s * 0.1, s * 0.1);
}

export function createCraftTextures() {
  const size = 1024;
  const half = size / 2;
  const random = createRandom(31);
  const color = makeCanvas(size, '#808080');
  const light = makeCanvas(size, '#000');
  const cells = [[0, 0, drawBlade], [half, 0, drawEye], [0, half, drawScales], [half, half, drawGold]];
  for (const [x, y, draw] of cells) {
    for (const g of [color.context, light.context]) {
      g.save();
      g.beginPath();
      g.rect(x, y, half, half);
      g.clip();
      g.translate(x, y);
    }
    draw(color.context, light.context, half, random);
    color.context.restore();
    light.context.restore();
  }
  const small = makeCanvas(half);
  small.context.drawImage(color.canvas, 0, 0, half, half);
  const pixels = small.context.getImageData(0, 0, half, half).data;
  const heights = new Float32Array(half * half);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = (pixels[i * 4] * 0.3 + pixels[i * 4 + 1] * 0.6 + pixels[i * 4 + 2] * 0.1) / 255;
  }
  const flipped = new Float32Array(heights.length);
  for (let y = 0; y < half; y++) flipped.set(heights.subarray(y * half, (y + 1) * half), (half - 1 - y) * half);
  const normalMap = dataTexture(normalsFromHeight(flipped, half, 2.2, false), half, NoColorSpace);
  normalMap.wrapS = normalMap.wrapT = ClampToEdgeWrapping;
  return {
    map: canvasTexture(color.canvas, SRGBColorSpace),
    emissiveMap: canvasTexture(light.canvas, NoColorSpace),
    normalMap
  };
}
