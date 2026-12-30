export const CANYON = {
  radius: 420,
  floor: 0,
  ceiling: 90,
  wallHeight: 90
};

const TAU = Math.PI * 2;

export function centerRadius(angle) {
  return CANYON.radius + 55 * Math.sin(3 * angle) + 25 * Math.sin(5 * angle + 1.3);
}

function centerSlope(angle) {
  return 165 * Math.cos(3 * angle) + 125 * Math.cos(5 * angle + 1.3);
}

export function halfWidth(angle) {
  return 50 + 11 * Math.sin(4 * angle + 0.7) + 6 * Math.sin(9 * angle);
}

export function pointOnPath(angle, lateral = 0, height = 45) {
  const r = centerRadius(angle);
  const s = centerSlope(angle);
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  const length = Math.hypot(r, s);
  const tx = (s * c - r * n) / length;
  const tz = (s * n + r * c) / length;
  return {
    x: r * c + tz * lateral,
    y: height,
    z: r * n - tx * lateral,
    tangent: { x: tx, y: 0, z: tz },
    outward: { x: tz, y: 0, z: -tx }
  };
}

export function clearanceAt(x, z) {
  const angle = Math.atan2(z, x);
  const r = centerRadius(angle);
  return halfWidth(angle) - Math.abs((Math.hypot(x, z) - r) * (r / Math.hypot(r, centerSlope(angle))));
}

export function locate(x, z) {
  const angle = (Math.atan2(z, x) + TAU) % TAU;
  const r = centerRadius(angle);
  const s = centerSlope(angle);
  const lateral = (Math.hypot(x, z) - r) * (r / Math.hypot(r, s));
  const width = halfWidth(angle);
  return { angle, lateral, halfWidth: width, clearance: width - Math.abs(lateral) };
}
