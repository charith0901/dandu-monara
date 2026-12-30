import * as THREE from 'three';

const FRAGMENT = `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec4 vColor;
varying float vFade;
varying float vGround;

void main() {
  vec4 texel = texture2D(uAtlas, vUv);
  float alpha = texel.r * vFade * clamp(vGround, 0.0, 1.0);
  if (alpha < 0.003) discard;
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vec3 tint = vColor.rgb * (0.5 + texel.b);
  gl_FragColor = vec4(mix(tint, vec3(1.0, 0.86, 0.58) * peak, texel.g * 0.75), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * (1.0 - vColor.a));
}
`;

export function createQuadMaterial(vertexShader, clock, atlas) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: clock,
      uAtlas: { value: atlas }
    },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor
  });
}

export function createQuadMesh(attributes, buffer, material, count) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  attributes.forEach(([name, size, offset]) => {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
  });
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
