import { Color, DoubleSide, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial } from 'three';
import { SUN_DIRECTION, vec } from './atmosphere.js';
import { createLeafTexture, createMetalTextures, createRockTextures, createStoneTextures } from './textures.js';

const vertexHead = `
attribute vec3 glow;
#ifdef DM_TINT
attribute vec4 tint;
uniform float dmSight;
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
  vec4 dmSpot = vec4(transformed, 1.0);
  vec3 dmUp = objectNormal;
  vHue = 0.0;
  #ifdef USE_BATCHING
    dmSpot = batchingMatrix * dmSpot;
    dmUp = mat3(batchingMatrix) * dmUp;
  #endif
  #ifdef USE_INSTANCING
    vHue = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 437.58);
    #ifdef DM_TINT
      transformed *= 1.0 - smoothstep(tint.w * dmSight * 0.8, tint.w * dmSight, distance(instanceMatrix[3].xyz, cameraPosition));
    #endif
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

const tintBody = `
  #include <color_vertex>
  #ifdef DM_TINT
    vColor.rgb = mix(vColor.rgb, vColor.rgb * tint.rgb * 1.6, step(0.001, glow.r));
  #endif
`;

function patch(material, { tint = false, sway = 0, surface = '', light = '', plain = false, key }, { clock, sight }) {
  material.defines = material.defines || {};
  if (tint) material.defines.DM_TINT = '';
  if (sway) material.defines.DM_SWAY = sway.toFixed(4);
  material.onBeforeCompile = shader => {
    shader.uniforms.dmTime = clock;
    shader.uniforms.dmSight = sight;
    shader.vertexShader = vertexHead + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBody}`)
      .replace('#include <color_vertex>', tintBody);
    shader.fragmentShader = fragmentHead + shader.fragmentShader
      .replace('#include <specularmap_fragment>', `#include <specularmap_fragment>\n${surface}`)
      .replace('#include <emissivemap_fragment>', light);
    if (plain) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

const landGround = `
  vec4 dmRock = texture2D(map, vMapUv * 0.37);
  vec3 dmGrain = texture2D(map, vMapUv * 4.6).rgb;
  float dmBroad = texture2D(map, vSpot.xz * 0.0052 + vSpot.y * 0.003).a;
`;

const landRock = `
  float dmStreak = texture2D(map, vec2(vMapUv.x * 1.9, vMapUv.y * 0.09)).a;
  vec3 dmStone = diffuseColor.rgb * (0.85 + 0.7 * dmRock.g) * mix(vec3(1.16, 0.80, 0.52), vec3(1.05, 0.93, 0.76), dmBroad);
  vec3 dmFace = abs(cross(dFdx(vSpot), dFdy(vSpot)));
  vec2 dmWall = dmFace.x > dmFace.z ? vSpot.zy : vSpot.xy;
  if (dmFace.y > max(dmFace.x, dmFace.z)) dmWall = vSpot.xz;
  vec3 dmNear = texture2D(map, dmWall * 0.105).rgb;
  float dmClose = 1.0 - smoothstep(60.0, 190.0, distance(vSpot, cameraPosition));
  dmStone *= mix(1.0, 0.30 + 1.65 * dmNear.g, 0.35 + 0.55 * dmClose);
  dmStone *= mix(1.0, 0.26, smoothstep(0.46, 0.66, dmStreak) * (1.0 - smoothstep(0.35, 0.75, vUp)) * 0.85);
  dmStone *= 1.0 - 0.45 * smoothstep(9.0, 0.0, vSpot.y);
`;

const landGrass = `
  vec3 dmGrass = mix(vec3(0.030, 0.105, 0.028), vec3(0.165, 0.200, 0.045), dmBroad * 0.9 + 0.35 * (dmGrain.g - 0.4));
  dmGrass *= 0.45 + 1.5 * dmGrain.g;

  float dmLine = vSpot.y * 0.62 + (dmRock.a - 0.5) * 1.3;
  float dmBlur = clamp(fwidth(dmLine) * 1.6, 0.0, 1.0);
  float dmRow = abs(fract(dmLine) - 0.5) * 2.0;
  float dmBush = mix(smoothstep(0.12, 0.42, dmRow), 0.72, dmBlur);
  vec3 dmTea = mix(vec3(0.075, 0.060, 0.022), mix(vec3(0.022, 0.135, 0.040), vec3(0.085, 0.285, 0.070), dmGrain.g * 1.5), dmBush);
  dmGrass = mix(dmGrass, dmTea, smoothstep(0.35, 0.6, vGlow.r + (dmRock.a - 0.5) * 0.3));
`;

const landPaddy = `

  float dmPlot = smoothstep(0.4, 0.6, vGlow.g);
  float dmFlood = 0.0;
  if (dmPlot > 0.0) {
    vec2 dmCell = vec2(vMapUv.x * 2.1 + 0.12 * sin(vMapUv.y * 18.0), vMapUv.y * 5.2);
    vec2 dmId = floor(dmCell);
    vec2 dmIn = fract(dmCell);
    float dmPick = fract(sin(dot(dmId, vec2(41.3, 289.1))) * 9173.1);
    float dmBund = min(min(dmIn.x, 1.0 - dmIn.x) * 2.4, min(dmIn.y, 1.0 - dmIn.y));
    vec3 dmYoung = mix(vec3(0.075, 0.330, 0.050), vec3(0.24, 0.40, 0.055), dmPick) * (0.62 + 0.9 * texture2D(map, vMapUv * vec2(18.0, 6.0)).g);
    dmFlood = step(0.74, fract(dmPick * 7.0)) * smoothstep(0.07, 0.11, dmBund) * dmPlot;
    vec3 dmPaddy = mix(vec3(0.105, 0.085, 0.030), dmYoung, smoothstep(0.05, 0.10, dmBund));
    dmPaddy = mix(dmPaddy, vec3(0.05, 0.05, 0.02), dmFlood);
    diffuseColor.rgb = mix(diffuseColor.rgb, dmPaddy, dmPlot);
  }
  specularStrength = 0.10 + 0.25 * smoothstep(10.0, 0.0, vSpot.y) * (1.0 - dmGreen);
`;

const landSurface = `${landGround}${landRock}
  float dmGreen = smoothstep(0.34, 0.74, vUp + (dmRock.a - 0.5) * 0.9 + 0.55 * vGlow.b);
  dmGreen = max(dmGreen, smoothstep(0.55, 0.66, dmBroad + (dmRock.a - 0.5) * 0.5) * 0.75);
${landGrass}
  diffuseColor.rgb = mix(dmStone, dmGrass, dmGreen);
${landPaddy}`;

const meadowSurface = `${landGround}
  const float dmGreen = 1.0;
${landGrass}
  diffuseColor.rgb = dmGrass;
${landPaddy}`;

const landLight = `
  totalEmissiveRadiance += dmFlood * vec3(0.74, 0.40, 0.16) * (0.75 + 0.25 * sin(vSpot.x * 1.7 + dmTime) * sin(vSpot.z * 1.3));
`;

const stoneSurface = `
  float dmAge = texture2D(map, vMapUv * 0.31).a;
  float dmMoss = smoothstep(0.55, 0.9, vUp * 0.62 + (dmAge - 0.5) * 1.3 + 0.16);
  float dmDrip = smoothstep(0.52, 0.72, texture2D(map, vec2(vMapUv.x * 1.7, vMapUv.y * 0.08)).a) * (1.0 - vUp);
  float dmClean = smoothstep(1.35, 1.9, vColor.g);
  diffuseColor.rgb *= 1.0 - 0.42 * dmDrip * (1.0 - 0.6 * dmClean);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.105, 0.022) * (0.5 + texture2D(map, vMapUv * 3.0).g), dmMoss * 0.7 * (1.0 - dmClean));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.79, 0.68) * (0.86 + 0.2 * dmAge) * (1.0 - 0.22 * dmDrip), dmClean);
  specularStrength = 0.18;
`;

const lampLight = 'totalEmissiveRadiance += vGlow * (0.92 + 0.08 * sin(dmTime * 7.0 + vSpot.x * 3.0));';

const leafLight = `
  float dmToSun = max(dot(normalize(vSpot - cameraPosition), ${vec(SUN_DIRECTION)}), 0.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.5, 1.05, 0.35) * (0.06 + 0.8 * dmToSun * dmToSun * dmToSun);
`;

export function createWorldMaterials() {
  const clock = { value: 0 };
  const sight = { value: 1 };
  const shared = { clock, sight };
  const rock = createRockTextures();
  const carved = createStoneTextures();
  const metal = createMetalTextures();
  const leaves = createLeafTexture();

  const ground = {
    map: rock.map, normalMap: rock.normalMap, vertexColors: true, shininess: 24, specular: 0x8a6a48
  };
  const land = patch(new MeshPhongMaterial(ground), { surface: landSurface, light: landLight, key: 'dm-land' }, shared);
  const meadow = patch(new MeshPhongMaterial(ground), { surface: meadowSurface, light: landLight, plain: true, key: 'dm-meadow' }, shared);
  land.normalScale.set(0.75, 0.75);
  meadow.normalScale.set(0.75, 0.75);

  const stone = patch(new MeshPhongMaterial({
    map: carved.map, normalMap: carved.normalMap, vertexColors: true, shininess: 20, specular: 0x7a6248
  }), { surface: stoneSurface, light: lampLight, key: 'dm-stone' }, shared);
  stone.normalScale.set(0.8, 0.8);

  const bronze = patch(new MeshStandardMaterial({
    map: metal.map, normalMap: metal.normalMap, vertexColors: true, metalness: 0.75, roughness: 0.42
  }), { light: lampLight, key: 'dm-bronze' }, shared);
  bronze.normalScale.set(0.5, 0.5);

  const foliage = patch(new MeshLambertMaterial({
    map: leaves, vertexColors: true, alphaTest: 0.42, side: DoubleSide
  }), {
    tint: true, sway: 0.011, key: 'dm-foliage', light: leafLight,
    surface: 'diffuseColor.rgb *= mix(vec3(0.78, 1.0, 0.72), vec3(1.45, 1.12, 0.55), vHue * vHue * vHue);'
  }, shared);
  foliage.color = new Color(0.66, 0.82, 0.66);

  return { clock, sight, land, meadow, stone, bronze, foliage };
}
