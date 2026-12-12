import { ShaderMaterial, type IUniform } from 'three';
import { NOISE_GLSL } from './glslNoise';

/**
 * Procedural FBM cloud layer: two parallax strata (fast low deck, slow high
 * veil) driven by live cloud cover and wind, with a sun/moon-lit silver
 * lining sampled from the density gradient toward the sun.
 */
export const CLOUD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CLOUD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform float uCloudCover;
uniform float uOpacity;
uniform float uSunAltitude;
uniform vec2 uSunScreenDir;
uniform vec2 uWindVec;
uniform vec2 uMouse;
uniform float uFlash;
uniform vec2 uFlashPos;

${NOISE_GLSL}

void main() {
  float alt = uSunAltitude;
  float dayF = smoothstep(-1.0, 9.0, alt);
  float nightF = 1.0 - smoothstep(-13.0, -3.0, alt);
  float duskF = exp(-abs(alt - 0.5) * 0.14);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 cuv = vUv * vec2(aspect, 1.0);
  vec2 windOff = uWindVec * uTime;

  // Low deck (fast) + high veil (slow), counter-parallaxed by the mouse.
  float d1 = fbm(cuv * 2.4 + windOff * 2.0 + vec2(0.0, uTime * 0.002) + uMouse * 0.010);
  float d2 = fbm(cuv * 5.2 - windOff * 0.8 + vec2(3.7, 1.3) - uMouse * 0.018);
  float dens = d1 * 0.70 + d2 * 0.45;

  float thr = mix(0.92, 0.30, uCloudCover);
  float cov = smoothstep(thr, thr + 0.42, dens);

  // Silver lining: density sampled toward the sun reveals lit edges.
  float densSun = fbm((cuv + uSunScreenDir * 0.035) * 2.4 + windOff * 2.0
    + vec2(0.0, uTime * 0.002) + uMouse * 0.010);
  float lining = clamp((densSun - dens) * 7.0, 0.0, 1.0) * cov;

  vec3 shadowCol = mix(vec3(0.16, 0.19, 0.28), vec3(0.52, 0.56, 0.66), dayF);
  vec3 litCol = mix(vec3(0.30, 0.35, 0.48), vec3(0.96, 0.98, 1.0), dayF);
  vec3 base = mix(shadowCol, litCol, clamp(dens * 1.15, 0.0, 1.0));

  vec3 warm = mix(vec3(1.0, 0.38, 0.16), vec3(1.0, 0.72, 0.42), dayF);
  vec3 col = base + lining
    * (warm * duskF * 0.85 + vec3(0.50, 0.62, 0.88) * nightF * 0.55 + vec3(0.9) * dayF * 0.22);

  // Sheet lightning glow inside the cloud bank.
  vec2 fuv = (vUv - uFlashPos) * vec2(aspect, 1.0);
  float sheet = exp(-dot(fuv, fuv) * 10.0) * 1.4 + 0.22;
  col += vec3(0.62, 0.72, 1.0) * uFlash * sheet;

  float a = cov * uOpacity;
  a *= mix(0.45, 1.0, smoothstep(0.0, 0.30, vUv.y));
  if (a < 0.003) discard;

  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createCloudMaterial(shared: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: CLOUD_VERTEX_SHADER,
    fragmentShader: CLOUD_FRAGMENT_SHADER,
    uniforms: {
      uTime: shared.uTime,
      uResolution: shared.uResolution,
      uCloudCover: shared.uCloudCover,
      uOpacity: shared.uOpacity,
      uSunAltitude: shared.uSunAltitude,
      uSunScreenDir: shared.uSunScreenDir,
      uWindVec: shared.uWindVec,
      uMouse: shared.uMouse,
      uFlash: shared.uFlash,
      uFlashPos: shared.uFlashPos,
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
}
