import {
  BackSide, Color, FogExp2, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat,
  ShaderChunk, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget
} from 'three';

export const SUN_DIRECTION = new Vector3(0.62, 0.17, -0.76).normalize();
export const SUNLIGHT_DIRECTION = new Vector3(0.62, 0.52, -0.62).normalize();

export const vec = v => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;

export const AIR_GLSL = `
vec3 dmAir(vec3 dir) {
  float h = clamp(dir.y * 1.9 + 0.04, 0.0, 1.0);
  float m = max(dot(dir, ${vec(SUN_DIRECTION)}) * 0.5 + 0.5, 0.0);
  float m3 = m * m * m;
  vec3 low = mix(vec3(0.74, 0.31, 0.13), vec3(1.05, 0.47, 0.13), m3);
  vec3 high = mix(vec3(0.42, 0.19, 0.15), vec3(0.86, 0.34, 0.07), m3);
  vec3 air = mix(low, high, sqrt(h));
  return air + vec3(0.42, 0.24, 0.06) * m3 * m3 * m3 * m3;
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
      return 1.0 - exp(-thick * thick - thick * 0.5 * exp(-max(vFogRay.w, 0.0) * 0.035));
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
  return new FogExp2(new Color(0.9, 0.46, 0.16), 0.0019);
}

const TOP = 1.45;
const BOTTOM = 0.12;

export const skyPainting = { value: null };

export const SKY_GLSL = `
uniform sampler2D painting;
vec3 dmSky(vec3 dir) {
  float v = sqrt(clamp((asin(clamp(dir.y, -1.0, 1.0)) + ${BOTTOM.toFixed(3)}) / ${(TOP + BOTTOM).toFixed(3)}, 0.0, 1.0));
  return textureLod(painting, vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, v), 0.0).rgb;
}
`;

function paintSky(renderer) {
  const target = new WebGLRenderTarget(2048, 640, {
    type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false
  });
  target.texture.wrapS = RepeatWrapping;
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      ${AIR_GLSL}
      float hash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) {
        float sum = 0.0;
        float a = 0.5;
        for (int i = 0; i < 6; i++) {
          sum += a * noise(p);
          p = p * 2.07 + 3.1;
          a *= 0.5;
        }
        return sum;
      }
      float ridge(vec2 around, float seed, float rough) {
        vec3 q = vec3(around * rough, seed);
        return fbm(q) + 0.35 * (1.0 - abs(noise(q * 1.7) * 2.0 - 1.0));
      }
      void main() {
        float az = (vUv.x - 0.5) * 6.2831853;
        float el = mix(-${BOTTOM.toFixed(3)}, ${TOP.toFixed(3)}, vUv.y * vUv.y);
        vec3 dir = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
        vec2 around = vec2(cos(az), sin(az));
        vec3 sun = ${vec(SUN_DIRECTION)};
        float c = max(dot(dir, sun), 0.0);
        vec3 color = dmAir(dir);

        vec3 p = vec3(around * 2.4, el * 7.5);
        vec3 warp = vec3(fbm(p * 1.3 + 4.0), fbm(p * 1.3 + 9.0), fbm(p * 1.1 + 17.0)) - 0.5;
        float bank = fbm(p + warp * 1.7);
        float stroke = noise(vec3(around * 30.0 + warp.xy * 9.0, el * 120.0 + warp.z * 24.0));
        float cover = smoothstep(0.40, 0.66, bank + (stroke - 0.5) * 0.07 + 0.05 * smoothstep(0.0, 0.3, el));
        vec3 away = p + sun * 0.42 + vec3(0.0, 0.0, 0.42);
        float shade = smoothstep(-0.10, 0.16, bank - fbm(away + warp * 1.7));
        vec3 shadow = mix(vec3(0.42, 0.155, 0.135), vec3(0.74, 0.22, 0.07), c * c);
        vec3 light = mix(vec3(1.08, 0.50, 0.17), vec3(1.40, 0.80, 0.22), c * c);
        vec3 cloud = mix(shadow, light, shade) * (0.94 + 0.12 * stroke);
        cover *= smoothstep(0.015, 0.12, el) * 0.92;
        color = mix(color, cloud, cover);
        float wisps = smoothstep(0.52, 0.80, fbm(vec3(around * 3.0, el * 26.0) + warp * 1.2));
        color = mix(color, vec3(1.20, 0.72, 0.30), wisps * 0.38 * smoothstep(0.02, 0.1, el) * (1.0 - smoothstep(0.5, 1.0, el)));

        color += vec3(1.1, 0.62, 0.20) * pow(c, 24.0) * 0.55 + vec3(1.5, 1.0, 0.45) * pow(c, 260.0) * 1.2;
        color = mix(color, vec3(4.6, 3.5, 1.9), smoothstep(0.99845, 0.99880, c));

        for (int i = 0; i < 4; i++) {
          float k = float(i);
          float high = 0.115 - k * 0.026;
          float top = -0.045 + high * ridge(around, 3.0 + k * 7.0, 2.6 + k * 1.5) * 1.55;
          if (i == 1) {
            float cone = abs(atan(sin(az + 2.35), cos(az + 2.35)));
            top = max(top, 0.150 - cone * 0.62 - 0.018 * noise(vec3(around * 40.0, 2.0)));
          }
          float mask = smoothstep(0.0025, -0.0025, el - top);
          vec3 stone = mix(vec3(0.33, 0.19, 0.24), vec3(0.24, 0.17, 0.09), k / 3.0);
          vec3 misty = mix(dmAir(vec3(dir.x, 0.0, dir.z)), stone, 0.34 + k * 0.13);
          misty = mix(misty, dmAir(vec3(dir.x, 0.0, dir.z)) * 1.04, smoothstep(top, top - 0.075, el) * 0.7);
          color = mix(color, misty, mask);
        }
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(previous);
  quad.geometry.dispose();
  material.dispose();
  return target.texture;
}

export function createSky(renderer) {
  skyPainting.value = paintSky(renderer);
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: { painting: skyPainting },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100.0, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        gl_FragColor = vec4(dmSky(normalize(vDir)), 1.0);
      }
    `
  });
  const mesh = new Mesh(new SphereGeometry(1, 32, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'sky';
  return mesh;
}
