import { pointOnPath, halfWidth } from '../shared/canyon.js';
import { createRandom } from './noise.js';

const DEG = Math.PI / 180;

export const GATES = [40, 160, 280].map((deg, index) => {
  const angle = deg * DEG;
  const radius = Math.min(31, halfWidth(angle) - 9);
  return { index, angle, height: 52, radius, ...pointOnPath(angle, 0, 52) };
});

export const ISLANDS = [
  [8, -14, 40, 9.5, 0],
  [27, 18, 66, 8, 1],
  [72, 12, 46, 9, 2],
  [92, -17, 58, 10, 0],
  [126, 15, 38, 8.5, 1],
  [141, -12, 70, 9, 2],
  [188, 16, 50, 10, 0],
  [214, -15, 40, 8.5, 2],
  [229, 14, 68, 8, 1],
  [252, -10, 48, 9.5, 0],
  [304, 15, 44, 9, 1],
  [318, -16, 64, 9, 2],
  [341, 10, 52, 9.5, 0]
].map(([deg, lateral, height, radius, kind], index) => {
  const angle = deg * DEG;
  return { index, angle, radius, kind, ...pointOnPath(angle, lateral, height) };
});

export const FALLS = [
  [17, 1, 13, 128],
  [34, -1, 10, 112],
  [57, 1, 16, 132],
  [84, -1, 12, 120],
  [112, 1, 14, 128],
  [134, -1, 11, 110],
  [152, 1, 15, 132],
  [181, -1, 13, 124],
  [206, 1, 12, 118],
  [222, -1, 16, 132],
  [246, 1, 13, 126],
  [271, -1, 12, 116],
  [296, 1, 15, 130],
  [327, -1, 13, 124],
  [349, 1, 11, 116]
].map(([deg, side, width, height]) => ({ angle: deg * DEG, side, width, height }));

export const GUARDIANS = [
  [49, -1],
  [103, 1],
  [170, -1],
  [237, -1],
  [287, 1],
  [334, 1]
].map(([deg, side]) => ({ angle: deg * DEG, side }));

export const GEARS = [
  [24, -1, 48, 15],
  [65, -1, 62, 13],
  [97, -1, 40, 16],
  [122, -1, 58, 13],
  [145, 1, 44, 15],
  [196, 1, 56, 16],
  [214, 1, 42, 13],
  [259, 1, 60, 15],
  [308, -1, 46, 16],
  [340, -1, 64, 13]
].map(([deg, side, height, radius]) => ({ angle: deg * DEG, side, height, radius }));

export const TEMPLES = [
  [3, 1, 16],
  [43, 1, 24],
  [77, 1, 14],
  [118, 1, 30],
  [165, 1, 18],
  [203, -1, 22],
  [229, 1, 14],
  [265, 1, 20],
  [314, 1, 26],
  [356, -1, 16]
].map(([deg, side, height]) => ({ angle: deg * DEG, side, height }));

function gateObstacles(gate) {
  const list = [];
  const count = 24;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const lateral = Math.cos(a) * gate.radius;
    list.push({
      p: [
        gate.x + gate.outward.x * lateral,
        gate.y + Math.sin(a) * gate.radius,
        gate.z + gate.outward.z * lateral
      ],
      r: 3.2
    });
  }
  return list;
}

function islandObstacles(island) {
  const r = island.radius;
  return [
    { p: [island.x, island.y - r * 0.35, island.z], r: r * 0.92 },
    { p: [island.x, island.y + r * 0.45, island.z], r: r * 0.62 }
  ];
}

export const OBSTACLES = [
  ...GATES.flatMap(gateObstacles),
  ...ISLANDS.flatMap(islandObstacles)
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
    const angle = ((i + random() * 0.6) / 24) * Math.PI * 2;
    const side = i % 2 ? 1 : -1;
    const point = pointOnPath(angle, side * (halfWidth(angle) - 12), 7 + random() * 6);
    zones.push([point.x, point.y, point.z]);
  }
  return zones;
})();
