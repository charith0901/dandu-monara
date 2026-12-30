import {
  BufferGeometry, Float32BufferAttribute, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, RGBAFormat, RGBFormat,
  ShaderMaterial, UnsignedInt101111Type, Vector2, WebGLRenderTarget
} from 'three';

const PROFILES = {
  low: { samples: 0, levels: 3, first: 4 },
  medium: { samples: 2, levels: 4, first: 2 },
  high: { samples: 4, levels: 5, first: 2 }
};

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

function pass(fragmentShader, uniforms) {
  return new ShaderMaterial({
    vertexShader, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false
  });
}

export function createPost(renderer) {
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(triangle);
  quad.frustumCulled = false;

  const bright = pass(`
    uniform sampler2D source;
    uniform vec2 texel;
    varying vec2 vUv;
    vec3 pick(vec2 uv) {
      vec3 c = min(texture2D(source, uv).rgb, vec3(6.0));
      float level = max(c.r, max(c.g, c.b));
      float soft = clamp(level - 0.85, 0.0, 0.7);
      soft = soft * soft / 1.4;
      return c * max(soft, level - 1.2) / max(level, 0.0001) / (1.0 + level * 0.25);
    }
    void main() {
      vec3 sum = pick(vUv + texel * vec2(-1.0, -1.0)) + pick(vUv + texel * vec2(1.0, -1.0));
      sum += pick(vUv + texel * vec2(-1.0, 1.0)) + pick(vUv + texel * vec2(1.0, 1.0));
      gl_FragColor = vec4(sum * 0.25, 1.0);
    }
  `, { source: { value: null }, texel: { value: new Vector2() } });

  const down = pass(`
    uniform sampler2D source;
    uniform vec2 texel;
    varying vec2 vUv;
    void main() {
      vec3 sum = texture2D(source, vUv).rgb * 4.0;
      sum += texture2D(source, vUv - texel).rgb + texture2D(source, vUv + texel).rgb;
      sum += texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb;
      gl_FragColor = vec4(sum / 8.0, 1.0);
    }
  `, { source: { value: null }, texel: { value: new Vector2() } });

  const up = pass(`
    uniform sampler2D source;
    uniform sampler2D base;
    uniform vec2 texel;
    uniform float spread;
    varying vec2 vUv;
    void main() {
      vec3 sum = texture2D(source, vUv + vec2(-texel.x * 2.0, 0.0)).rgb + texture2D(source, vUv + vec2(texel.x * 2.0, 0.0)).rgb;
      sum += texture2D(source, vUv + vec2(0.0, -texel.y * 2.0)).rgb + texture2D(source, vUv + vec2(0.0, texel.y * 2.0)).rgb;
      sum += 2.0 * (texture2D(source, vUv + texel).rgb + texture2D(source, vUv - texel).rgb);
      sum += 2.0 * (texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb);
      gl_FragColor = vec4(texture2D(base, vUv).rgb + sum / 12.0 * spread, 1.0);
    }
  `, { source: { value: null }, base: { value: null }, texel: { value: new Vector2() }, spread: { value: 0.85 } });

  const composite = pass(`
    uniform sampler2D source;
    uniform sampler2D bloom;
    uniform float strength;
    uniform float exposure;
    varying vec2 vUv;
    vec3 film(vec3 x) {
      return clamp((x * (2.43 * x + 0.05)) / (x * (2.36 * x + 0.62) + 0.13), 0.0, 1.0);
    }
    void main() {
      vec3 color = texture2D(source, vUv).rgb + texture2D(bloom, vUv).rgb * strength;
      vec2 q = vUv - 0.5;
      color *= exposure * (1.0 - dot(q, q) * 0.5);
      color = film(color);
      color = pow(color, vec3(1.0 / 2.2));
      float grey = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(vec3(grey), color, 1.12);
      color += vec3(0.030, 0.006, 0.045) * (1.0 - grey) * (1.0 - grey);
      float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(color + (grain - 0.5) / 255.0, 1.0);
    }
  `, {
    source: { value: null }, bloom: { value: null },
    strength: { value: 0.42 }, exposure: { value: 0.80 }
  });

  const pixels = renderer.extensions.has('EXT_color_buffer_float')
    ? { type: UnsignedInt101111Type, format: RGBFormat }
    : { type: HalfFloatType, format: RGBAFormat };
  let profile = PROFILES.high;
  let width = 1;
  let height = 1;
  let main = null;
  let downs = [];
  let ups = [];

  function target(w, h, options = {}) {
    return new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      ...pixels, minFilter: LinearFilter, magFilter: LinearFilter,
      depthBuffer: false, generateMipmaps: false, ...options
    });
  }

  function release() {
    if (main) main.dispose();
    downs.forEach(t => t.dispose());
    ups.forEach(t => t.dispose());
    downs = [];
    ups = [];
  }

  function build() {
    release();
    main = target(width, height, { depthBuffer: true, resolveDepthBuffer: false, samples: profile.samples });
    let w = Math.ceil(width / profile.first);
    let h = Math.ceil(height / profile.first);
    for (let i = 0; i < profile.levels; i++) {
      downs.push(target(w, h));
      if (i < profile.levels - 1) ups.push(target(w, h));
      w = Math.ceil(w / 2);
      h = Math.ceil(h / 2);
    }
  }

  function draw(material, output) {
    quad.material = material;
    renderer.setRenderTarget(output);
    renderer.render(quad, camera);
  }

  return {
    setSize(w, h) {
      if (w === width && h === height && main) return;
      width = w;
      height = h;
      build();
    },
    setQuality(quality) {
      const next = PROFILES[quality] || PROFILES.medium;
      if (next === profile && main) return;
      profile = next;
      build();
    },
    render(scene, view) {
      if (!main) build();
      renderer.setRenderTarget(main);
      renderer.render(scene, view);
      bright.uniforms.source.value = main.texture;
      bright.uniforms.texel.value.set(profile.first * 0.25 / width, profile.first * 0.25 / height);
      draw(bright, downs[0]);
      for (let i = 1; i < downs.length; i++) {
        down.uniforms.source.value = downs[i - 1].texture;
        down.uniforms.texel.value.set(1 / downs[i - 1].width, 1 / downs[i - 1].height);
        draw(down, downs[i]);
      }
      let source = downs[downs.length - 1];
      for (let i = ups.length - 1; i >= 0; i--) {
        up.uniforms.source.value = source.texture;
        up.uniforms.base.value = downs[i].texture;
        up.uniforms.texel.value.set(0.5 / source.width, 0.5 / source.height);
        draw(up, ups[i]);
        source = ups[i];
      }
      composite.uniforms.source.value = main.texture;
      composite.uniforms.bloom.value = source.texture;
      draw(composite, null);
    }
  };
}
