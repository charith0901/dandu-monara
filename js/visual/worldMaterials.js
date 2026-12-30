import { DoubleSide, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial } from 'three';
import { createLeafTexture, createMetalTextures, createRockTextures } from './textures.js';

const vertexHead = `
attribute vec3 glow;
#ifdef DM_TINT
attribute vec3 tint;
#endif
uniform float dmTime;
varying vec3 vGlow;
varying float vUp;
varying float vHue;
varying vec3 vSpot;
`;

const fragmentHead = `
varying vec3 vGlow;
varying float vUp;
varying float vHue;
varying vec3 vSpot;
uniform float dmTime;
`;

const vertexBody = `
  vGlow = glow;
  #ifdef DM_TINT
    vGlow *= tint;
  #endif
  vec4 dmSpot = vec4(transformed, 1.0);
  vec3 dmUp = objectNormal;
  vHue = 0.0;
  #ifdef USE_INSTANCING
    vHue = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 437.58);
    dmSpot = instanceMatrix * dmSpot;
    dmUp = mat3(instanceMatrix) * dmUp;
  #endif
  dmSpot = modelMatrix * dmSpot;
  dmUp = mat3(modelMatrix) * dmUp;
  vUp = normalize(dmUp).y;
  #ifdef DM_SWAY
    float dmLift = max(transformed.y, 0.0);
    float dmWave = sin(dmTime * 1.1 + dmSpot.x * 0.13 + dmSpot.z * 0.11) + 0.5 * sin(dmTime * 2.3 + dmSpot.y * 0.6 + dmSpot.x);
    transformed.x += dmWave * DM_SWAY * dmLift;
    transformed.z += dmWave * DM_SWAY * 0.6 * dmLift;
  #endif
  vSpot = dmSpot.xyz;
`;

function patch(material, { tint = false, sway = 0, surface = '', light = 'totalEmissiveRadiance += vGlow * diffuseColor.rgb;', key }, clock) {
  material.defines = material.defines || {};
  if (tint) material.defines.DM_TINT = '';
  if (sway) material.defines.DM_SWAY = sway.toFixed(4);
  material.onBeforeCompile = shader => {
    shader.uniforms.dmTime = clock;
    shader.vertexShader = vertexHead + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBody}`);
    shader.fragmentShader = fragmentHead + shader.fragmentShader
      .replace('#include <specularmap_fragment>', `#include <specularmap_fragment>\n${surface}`)
      .replace('#include <emissivemap_fragment>', light);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

const mossSurface = `
  vec4 dmRock = texture2D(map, vMapUv * 0.23);
  diffuseColor.rgb *= 0.62 + 0.75 * dmRock.g;
  float dmBroad = texture2D(map, vSpot.xy * 0.0061 + vSpot.zy * 0.0047).a;
  float dmMoss = smoothstep(0.30, 0.78, vUp + (dmRock.a - 0.5) * 1.1 + 0.12);
  #ifdef DM_OVERGROWN
    float dmCreep = smoothstep(0.50, 0.62, dmBroad + (dmRock.a - 0.5) * 0.55 + (texture2D(map, vMapUv).g - 0.4) * 0.22);
    dmMoss = max(dmMoss, dmCreep * 0.9);
  #endif
  dmMoss *= 1.0 - smoothstep(1.6, 2.4, vGlow.r + vGlow.g + vGlow.b);
  float dmFuzz = texture2D(map, vMapUv * 3.1).g;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.016, 0.085, 0.050), vec3(0.065, 0.150, 0.040), dmBroad) * (0.35 + 1.7 * dmFuzz), dmMoss * 0.9);
  float dmWet = smoothstep(30.0, 0.0, vSpot.y) * 0.8 + smoothstep(0.52, 0.72, dmRock.a) * 0.7;
  diffuseColor.rgb *= 1.0 - 0.35 * min(dmWet, 1.0);
  specularStrength = (0.22 + 1.5 * dmWet) * (1.0 - 0.8 * dmMoss);
`;

export function createWorldMaterials() {
  const clock = { value: 0 };
  const rock = createRockTextures();
  const metal = createMetalTextures();
  const leaves = createLeafTexture();

  const stone = patch(new MeshPhongMaterial({
    map: rock.map, normalMap: rock.normalMap, vertexColors: true, shininess: 42, specular: 0x5f8fa6
  }), { surface: mossSurface, key: 'dm-stone' }, clock);
  stone.normalScale.set(1.1, 1.1);

  const cliff = patch(new MeshPhongMaterial({
    map: rock.map, normalMap: rock.normalMap, vertexColors: true, shininess: 38, specular: 0x4f8098
  }), { surface: mossSurface, key: 'dm-cliff' }, clock);
  cliff.defines.DM_OVERGROWN = '';
  cliff.normalScale.set(1.35, 1.35);

  const bronze = patch(new MeshStandardMaterial({
    map: metal.map, normalMap: metal.normalMap, vertexColors: true, metalness: 0.85, roughness: 0.46
  }), {
    key: 'dm-bronze',
    light: 'totalEmissiveRadiance += vGlow * (0.86 + 0.14 * sin(dmTime * 1.7 + vSpot.y * 0.25)) * mix(diffuseColor.rgb, vec3(1.0), step(1.2, vGlow.r + vGlow.g + vGlow.b));'
  }, clock);
  bronze.normalScale.set(0.5, 0.5);

  const foliage = patch(new MeshLambertMaterial({
    map: leaves, vertexColors: true, alphaTest: 0.42, side: DoubleSide
  }), {
    tint: true, sway: 0.012, key: 'dm-foliage',
    surface: 'diffuseColor.rgb *= mix(vec3(0.62, 0.95, 0.95), vec3(1.55, 1.18, 0.52), vHue * vHue);',
    light: 'totalEmissiveRadiance += vGlow * (0.35 + 0.65 * diffuseColor.g) * (0.82 + 0.18 * sin(dmTime * 1.3 + vSpot.x * 0.4 + vSpot.z * 0.3));'
  }, clock);

  return {
    clock, stone, cliff, bronze, foliage,
    dispose() {
      [stone, cliff, bronze, foliage].forEach(material => material.dispose());
      [rock.map, rock.normalMap, metal.map, metal.normalMap, leaves].forEach(texture => texture.dispose());
    }
  };
}
