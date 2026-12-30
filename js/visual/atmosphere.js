import {
  BackSide, Color, FogExp2, Mesh, ShaderChunk, ShaderMaterial, SphereGeometry, Vector3
} from 'three';

export const MOON_DIRECTION = new Vector3(0.42, 0.5, -0.78).normalize();
export const MOONLIGHT_DIRECTION = new Vector3(0.46, 0.78, -0.55).normalize();

const vec = v => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;

export const AIR_GLSL = `
vec3 dmAir(vec3 dir) {
  float h = clamp(dir.y * 1.7 + 0.12, 0.0, 1.0);
  vec3 air = mix(vec3(0.013, 0.070, 0.100), vec3(0.009, 0.020, 0.070), sqrt(h));
  float m = max(dot(dir, ${vec(MOON_DIRECTION)}), 0.0);
  float m4 = m * m * m * m;
  air += vec3(0.05, 0.085, 0.12) * m4 + vec3(0.10, 0.13, 0.16) * m4 * m4 * m4;
  return air;
}
`;

ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec4 vFogRay;
#endif
`;

ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = -mvPosition.z;
  vFogRay.xyz = vec3(dot(viewMatrix[0].xyz, mvPosition.xyz), dot(viewMatrix[1].xyz, mvPosition.xyz), dot(viewMatrix[2].xyz, mvPosition.xyz));
  vFogRay.w = vFogRay.y - dot(viewMatrix[1].xyz, viewMatrix[3].xyz);
#endif
`;

ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec4 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${AIR_GLSL}
  float dmFogAmount() {
    #ifdef FOG_EXP2
      float thick = fogDensity * vFogDepth;
      return 1.0 - exp(-thick * thick - thick * 0.55 * exp(-max(vFogRay.w, 0.0) * 0.07));
    #else
      return smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  }
#endif
`;

ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, dmAir(normalize(vFogRay.xyz)), dmFogAmount());
#endif
`;

export function createFog() {
  return new FogExp2(new Color(0.02, 0.09, 0.12), 0.0041);
}

export function createSky() {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100.0, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      uniform float time;
      varying vec3 vDir;
      ${AIR_GLSL}
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 color = dmAir(dir);
        float up = smoothstep(0.08, 0.45, dir.y);
        vec3 cell = dir * 110.0;
        float star = hash(floor(cell));
        float d = length(fract(cell) - 0.5);
        color += up * step(0.985, star) * smoothstep(0.32, 0.0, d) * vec3(0.75, 0.9, 1.0) * (0.4 + 0.9 * fract(star * 913.0));
        float veil = noise(dir * vec3(3.0, 9.0, 3.0) + vec3(time * 0.01, 0.0, 0.0));
        float ribbon = smoothstep(0.5, 0.95, veil) * up;
        color += ribbon * mix(vec3(0.0, 0.16, 0.13), vec3(0.10, 0.03, 0.17), noise(dir * 4.0 + 7.0));
        vec3 moon = ${vec(MOON_DIRECTION)};
        float c = dot(dir, moon);
        float disc = smoothstep(0.99655, 0.99675, c);
        if (disc > 0.0) {
          vec3 side = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
          vec3 top = cross(side, moon);
          vec2 uv = vec2(dot(dir, side), dot(dir, top)) / 0.082;
          float maria = noise(vec3(uv * 2.4, 3.0)) * 0.6 + noise(vec3(uv * 6.0, 9.0)) * 0.3;
          vec3 face = mix(vec3(1.25, 1.3, 1.25), vec3(0.62, 0.78, 0.9), smoothstep(0.35, 0.75, maria));
          face *= 0.72 + 0.4 * sqrt(max(0.0, 1.0 - dot(uv, uv)));
          color = mix(color, face, disc);
        }
        color += vec3(0.16, 0.24, 0.30) * pow(max(c, 0.0), 90.0);
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  const mesh = new Mesh(new SphereGeometry(1, 24, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'sky';
  return mesh;
}
