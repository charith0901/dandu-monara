import { pointOnPath, halfWidth } from '../shared/canyon.js';
import { createRandom } from './noise.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export const ARCHES = [40, 160, 280].map((deg, index) => {
  const angle = deg * DEG;
  const radius = Math.min(29, halfWidth(angle) - 10);
  return { index, angle, radius, spring: 34, rise: 25, ...pointOnPath(angle, 0, 0) };
});

export const PILLARS = [
  [8, -15, 34, 8.5, 0],
  [27, 17, 24, 7, 1],
  [66, 13, 42, 8, 2],
  [92, -17, 30, 8.5, 0],
  [126, 16, 22, 7, 1],
  [141, -13, 46, 8, 2],
  [188, 17, 36, 9, 0],
  [214, -16, 25, 7.5, 1],
  [233, 15, 44, 7.5, 2],
  [255, -12, 32, 8.5, 0],
  [304, 16, 24, 7.5, 1],
  [318, -16, 40, 8, 2],
  [341, 13, 30, 8.5, 0]
].map(([deg, lateral, height, radius, kind], index) => {
  const angle = deg * DEG;
  return { index, angle, lateral, height, radius, kind, ...pointOnPath(angle, lateral, 0) };
});

export const FALLS = [
  [17, 1, 13, 66],
  [34, -1, 9, 50],
  [57, 1, 16, 76],
  [84, -1, 11, 54],
  [112, 1, 13, 70],
  [134, -1, 10, 50],
  [152, 1, 15, 74],
  [181, -1, 12, 56],
  [206, 1, 12, 64],
  [222, -1, 14, 58],
  [246, 1, 13, 70],
  [271, -1, 11, 52],
  [296, 1, 15, 76],
  [327, -1, 12, 54],
  [349, 1, 11, 64]
].map(([deg, side, width, height]) => ({ angle: deg * DEG, side, width, height }));

export const LIONS = [
  [49, -1],
  [103, 1],
  [170, -1],
  [237, 1],
  [287, 1],
  [334, -1]
].map(([deg, side]) => ({ angle: deg * DEG, side }));

export const WHEELS = [
  [24, -1, 26, 10],
  [97, -1, 28, 11],
  [145, 1, 30, 11],
  [196, 1, 28, 10],
  [262, -1, 28, 11],
  [312, 1, 28, 11]
].map(([deg, side, height, radius]) => ({ angle: deg * DEG, side, height, radius }));

export const TEMPLES = [
  [3, 1, 9],
  [43, 1, 12],
  [77, 1, 8],
  [120, 1, 11],
  [203, -1, 9],
  [265, 1, 10],
  [320, 1, 12],
  [356, -1, 9]
].map(([deg, side, height]) => ({ angle: deg * DEG, side, height }));

export const DAGOBAS = [
  [14, 1, 62, 17],
  [30, -1, 40, 13],
  [72, 1, 58, 19],
  [110, -1, 42, 14],
  [133, 1, 60, 18],
  [178, 1, 58, 17],
  [226, 1, 64, 20],
  [248, -1, 42, 14],
  [284, 1, 60, 18],
  [338, 1, 62, 18]
].map(([deg, side, away, radius]) => ({ angle: deg * DEG, side, away, radius }));

export const HALLS = [
  [22, 1, 26],
  [53, 1, 30],
  [88, 1, 24],
  [125, -1, 22],
  [158, 1, 28],
  [192, 1, 26],
  [215, -1, 24],
  [241, 1, 28],
  [274, 1, 24],
  [302, -1, 22],
  [328, 1, 28],
  [352, 1, 26]
].map(([deg, side, away]) => ({ angle: deg * DEG, side, away }));

export const FORTRESSES = [[94, 640, 1], [211, 655, 0.86], [333, 645, 0.94]].map(([deg, distance, size], i) => ({
  x: Math.cos(deg * DEG) * distance, z: Math.sin(deg * DEG) * distance, turn: i * 2.1, size
}));

export const PADDIES = [
  [10, 22, 1],
  [60, 76, -1],
  [98, 112, -1],
  [122, 138, 1],
  [184, 200, 1],
  [208, 220, 1],
  [250, 264, 1],
  [290, 306, -1],
  [342, 354, -1]
].map(([from, to, side]) => ({ from: from * DEG, to: to * DEG, side }));

function archObstacles(arch) {
  const list = [];
  const add = (lateral, y) => list.push({
    p: [arch.x + arch.outward.x * lateral, y, arch.z + arch.outward.z * lateral],
    r: 3.4
  });
  for (let i = 0; i < 6; i++) {
    add(-arch.radius, 3 + i * 6);
    add(arch.radius, 3 + i * 6);
  }
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    add(Math.cos(a) * arch.radius, arch.spring + Math.sin(a) * arch.rise);
  }
  return list;
}

function pillarObstacles(pillar) {
  const list = [];
  const { radius, height } = pillar;
  const step = radius * 0.85;
  const count = Math.max(2, Math.round((height - radius * 0.7) / step));
  for (let i = 0; i <= count; i++) {
    list.push({ p: [pillar.x, radius * 0.3 + (i / count) * (height - radius * 0.95), pillar.z], r: radius * 0.98 });
  }
  list.push({ p: [pillar.x, height + radius * 0.35, pillar.z], r: radius * 0.55 });
  return list;
}

export const OBSTACLES = [
  ...ARCHES.flatMap(archObstacles),
  ...PILLARS.flatMap(pillarObstacles)
];

export const WATERFALLS = FALLS.map(fall => {
  const base = pointOnPath(fall.angle, fall.side * (halfWidth(fall.angle) - 0.5), 0.3);
  return {
    p: [base.x, base.y, base.z],
    width: fall.width,
    height: fall.height,
    inward: [-base.outward.x * fall.side, 0, -base.outward.z * fall.side]
  };
});

export const FIREFLY_ZONES = (() => {
  const random = createRandom(77);
  const zones = [];
  for (let i = 0; i < 24; i++) {
    const angle = ((i + random() * 0.6) / 24) * TAU;
    const side = i % 2 ? 1 : -1;
    const point = pointOnPath(angle, side * (halfWidth(angle) - 14), 10 + random() * 10);
    zones.push([point.x, point.y, point.z]);
  }
  return zones;
})();
