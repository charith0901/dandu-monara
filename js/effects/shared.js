export const CELL = {
  glow: 0,
  feather: 1,
  smoke: 2,
  ring: 3,
  star: 4,
  ember: 5,
  mist: 6,
  splinter: 7,
  petal: 8,
  bird: 9
};

export const VERTEX_COMMON = `
uniform float uTime;
varying float vFade;
#ifdef USE_FOG
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif

float fogVisibility(float depth) {
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      return exp(-fogDensity * fogDensity * depth * depth);
    #else
      return 1.0 - smoothstep(fogNear, fogFar, depth);
    #endif
  #else
    return 1.0;
  #endif
}
`;

export const ATLAS_UV = `
vec2 atlasUv(vec2 corner, float cell) {
  vec2 inside = mix(vec2(0.02), vec2(0.98), corner + 0.5);
  return (vec2(mod(cell, 4.0), floor(cell * 0.25)) + inside) * vec2(0.25, 1.0 / 3.0);
}
`;

export function toLinear(THREE, hex) {
  const color = new THREE.Color(hex);
  return [color.r, color.g, color.b];
}
