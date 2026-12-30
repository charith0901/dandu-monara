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
      const h = block * 0.40 + chip * 0.13 + mass * 0.52 + grit * 0.05 - (1 - seam) * 0.025 - (1 - groove) * 0.012;
      const i = y * size + x;
      heights[i] = h;
      const shade = (0.24 + 0.42 * h + 0.36 * mass) * (0.92 + 0.08 * seam) * (0.96 + 0.04 * groove);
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

export function createStoneTextures() {
  const size = 256;
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const random = createRandom(19);
  const rows = 8;
  const tones = Array.from({ length: rows * 8 }, () => random());
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const wobble = (tileFbm(u * 8, v * 8, 8, 7, 3) - 0.5) * 0.012;
      const rowPlace = (v + wobble) * rows;
      const row = ((Math.floor(rowPlace) % rows) + rows) % rows;
      const columnPlace = (u + wobble) * 4 + (row % 2) * 0.5;
      const column = ((Math.floor(columnPlace) % 4) + 4) % 4;
      const fy = rowPlace - Math.floor(rowPlace);
      const fx = columnPlace - Math.floor(columnPlace);
      const joint = Math.min(Math.min(fx, 1 - fx) * 2, Math.min(fy, 1 - fy));
      const mortar = smoothstep(0.02, 0.1, joint);
      const mass = tileFbm(u * 8, v * 8, 8, 23, 4);
      const pits = tileFbm(u * 32, v * 32, 32, 47, 2);
      const tone = tones[row * 8 + column];
      const h = mortar * 0.5 + mass * 0.4 + pits * 0.18;
      const shade = 0.34 + 0.26 * mass + 0.16 * tone + 0.12 * pits - (1 - mortar) * 0.2;
      const i = y * size + x;
      heights[i] = h;
      color[i * 4] = 255 * Math.min(1, shade * 1.03);
      color[i * 4 + 1] = 255 * Math.min(1, shade * 0.96);
      color[i * 4 + 2] = 255 * Math.min(1, shade * 0.85);
      color[i * 4 + 3] = 255 * mass;
    }
  }
  return {
    map: dataTexture(color, size, SRGBColorSpace),
    normalMap: dataTexture(normalsFromHeight(heights, size, 5), size, NoColorSpace)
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

function stains(g, s, random, count, dark, light) {
  for (let i = 0; i < count; i++) {
    const x = random() * s;
    const y = random() * s;
    const r = 6 + random() * 46;
    const patch = g.createRadialGradient(x, y, 0, x, y, r);
    patch.addColorStop(0, random() > 0.5 ? dark : light);
    patch.addColorStop(1, 'rgba(128,96,64,0)');
    g.fillStyle = patch;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function drawHide(g, mask, s, random) {
  g.fillStyle = '#d9cdb8';
  g.fillRect(0, 0, s, s);
  stains(g, s, random, 260, 'rgba(96,62,36,0.20)', 'rgba(255,250,232,0.20)');
  for (let i = 0; i < 420; i++) {
    const x = random() * s;
    g.strokeStyle = random() > 0.5 ? 'rgba(255,248,226,0.16)' : 'rgba(80,46,26,0.16)';
    g.lineWidth = 0.8 + random() * 2;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 14 * (random() - 0.5), s * 0.3, x + 14 * (random() - 0.5), s * 0.7, x + 8 * (random() - 0.5), s);
    g.stroke();
  }
  for (const y of [0.08, 0.30, 0.52, 0.74]) {
    g.strokeStyle = 'rgba(66,34,18,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, y * s);
    g.lineTo(s, y * s);
    g.stroke();
    g.lineWidth = 2.5;
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.moveTo((i + 0.2) * (s / 40), y * s - 7);
      g.lineTo((i + 0.7) * (s / 40), y * s + 7);
      g.stroke();
    }
  }
  mask.fillStyle = 'rgb(0,255,0)';
  mask.fillRect(0, 0, s, s);
}

function drawPanel(g, mask, s, random) {
  g.fillStyle = '#e8dcc4';
  g.fillRect(0, 0, s, s);
  mask.fillStyle = 'rgb(0,255,0)';
  mask.fillRect(0, 0, s, s);
  for (let i = 0; i < 150; i++) {
    const y = s * 1.25 - (i / 150) * s * 1.25;
    for (const side of [-1, 1]) {
      g.strokeStyle = random() > 0.45 ? `rgba(70,40,24,${0.18 + random() * 0.25})` : 'rgba(255,252,238,0.38)';
      g.lineWidth = 1.6 + random() * 3;
      g.beginPath();
      g.moveTo(s / 2, y);
      g.quadraticCurveTo(s / 2 + side * s * 0.2, y - s * 0.05, s / 2 + side * s * 0.52, y - s * 0.22);
      g.stroke();
    }
  }
  stains(g, s, random, 90, 'rgba(90,54,32,0.20)', 'rgba(255,248,226,0.18)');
  const cx = s / 2;
  const cy = s * 0.21;
  const rings = [
    [0.44, 0.176, '#4a2210'], [0.41, 0.164, '#e0a13c'], [0.345, 0.139, '#5a2a12'], [0.32, 0.129, '#f0c878'],
    [0.255, 0.103, '#0f6f6c'], [0.185, 0.075, '#142a5c']
  ];
  for (const [rx, ry, color] of rings) {
    for (const [target, fill] of [[g, color], [mask, '#000']]) {
      target.fillStyle = fill;
      target.beginPath();
      target.ellipse(cx, cy, s * rx, s * ry, 0, 0, TAU);
      target.fill();
    }
  }
  g.fillStyle = '#f3d78e';
  g.beginPath();
  g.ellipse(cx, cy + s * 0.026, s * 0.055, s * 0.022, 0, 0, TAU);
  g.fill();
  for (const [target, fill] of [[g, '#5b2c14'], [mask, '#000']]) {
    target.fillStyle = fill;
    target.fillRect(cx - 11, s * 0.37, 22, s * 0.63);
  }
  g.fillStyle = '#a8662e';
  g.fillRect(cx - 7, s * 0.37, 6, s * 0.63);
}

function drawWood(g, mask, s, random) {
  const planks = 8;
  const w = s / planks;
  for (let k = 0; k < planks; k++) {
    const tone = 0.72 + random() * 0.42;
    g.fillStyle = `rgb(${196 * tone},${166 * tone},${138 * tone})`;
    g.fillRect(k * w, 0, w, s);
    for (let i = 0; i < 46; i++) {
      const x = k * w + random() * w;
      g.strokeStyle = random() > 0.35 ? `rgba(58,24,10,${0.14 + random() * 0.3})` : 'rgba(255,226,180,0.22)';
      g.lineWidth = 0.7 + random() * 2.2;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 9 * (random() - 0.5), s * 0.3, x + 9 * (random() - 0.5), s * 0.7, x + 5 * (random() - 0.5), s);
      g.stroke();
    }
    g.fillStyle = 'rgba(28,10,4,0.92)';
    g.fillRect(k * w - 2.5, 0, 5, s);
    g.fillStyle = 'rgba(255,214,160,0.35)';
    g.fillRect(k * w + 3, 0, 2.5, s);
    const joint = random() * s;
    g.fillStyle = 'rgba(28,10,4,0.85)';
    g.fillRect(k * w, joint, w, 4);
    for (let i = 0; i < 8; i++) {
      for (const x of [0.2, 0.8]) {
        g.fillStyle = 'rgba(30,14,8,0.9)';
        g.beginPath();
        g.arc(k * w + x * w, (i + 0.5) * (s / 8), 4.4, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,206,130,0.9)';
        g.beginPath();
        g.arc(k * w + x * w - 1, (i + 0.5) * (s / 8) - 1, 2.2, 0, TAU);
        g.fill();
      }
    }
  }
  stains(g, s, random, 120, 'rgba(50,20,8,0.22)', 'rgba(255,210,150,0.12)');
  mask.fillStyle = 'rgb(0,255,0)';
  mask.fillRect(0, 0, s, s);
}

function drawGold(g, mask, s, random) {
  g.fillStyle = '#d9d0bd';
  g.fillRect(0, 0, s, s);
  stains(g, s, random, 420, 'rgba(70,58,40,0.24)', 'rgba(255,248,228,0.22)');
  stains(g, s, random, 40, 'rgba(70,130,104,0.34)', 'rgba(70,130,104,0.2)');
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = random() > 0.5 ? 'rgba(255,255,244,0.4)' : 'rgba(44,30,20,0.35)';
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
  g.strokeStyle = 'rgba(44,26,14,0.8)';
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
  mask.fillStyle = 'rgb(0,255,0)';
  mask.fillRect(0, 0, s, s);
  mask.fillStyle = 'rgb(255,255,0)';
  mask.fillRect(s * 0.9, s * 0.9, s * 0.1, s * 0.1);
}

export function createCraftTextures() {
  const size = 1024;
  const half = size / 2;
  const random = createRandom(31);
  const color = makeCanvas(size, '#808080');
  const light = makeCanvas(size, '#000');
  const cells = [[0, 0, drawHide], [half, 0, drawPanel], [0, half, drawWood], [half, half, drawGold]];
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
    mask: canvasTexture(light.canvas, NoColorSpace),
    normalMap
  };
}
