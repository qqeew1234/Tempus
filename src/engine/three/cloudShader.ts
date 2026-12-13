import { ShaderMaterial, type IUniform } from 'three';
import { MOUSE_DISPLACE_GLSL, NOISE_GLSL } from './glslNoise';

/**
 * Perspective cloud deck: screen rays are intersected with overhead cloud
 * planes (cloudUV = rayDir.xz / (rayDir.y + horizonOffset)), so clouds
 * overhead loom large while the deck compresses toward the horizon and
 * melts into aerial haze. Lighting is a 2-tap directional sample (self-
 * shadowing + Henyey-Greenstein forward scattering) — no volumetric
 * raymarching, no domain-warp aurora. Low layer drifts at full visual
 * wind speed, high veil at ~0.35x; forms evolve only gradually.
 */
export const CLOUD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldDirection;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldDirection = worldPos.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const CLOUD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldDirection;

uniform float uTime;
uniform vec2 uResolution;
uniform float uCloudCover;
uniform float uOpacity;
uniform float uSunAltitude;
uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform vec3 uPalette2;
uniform vec3 uPalette3;
uniform vec2 uWindOffset;
uniform float uWarpClock;
uniform vec2 uMouse;
uniform float uFlash;
uniform vec2 uFlashPos;
uniform float uCloudShade;
uniform vec2 uCloudSeed;
uniform float uOvercast;

${NOISE_GLSL}

${MOUSE_DISPLACE_GLSL}

float cloudDensity(vec2 puv) {
  // Slow internal morph only (condensation drift over tens of seconds);
  // the deck itself translates rigidly with the accumulated wind offset.
  vec2 morph = vec2(uWarpClock * 0.0035, uWarpClock * 0.0021);
  float low = fbm(puv * 0.72 + uWindOffset * 1.4 + morph + uCloudSeed);
  float mid = fbm(puv * 1.9 + uWindOffset * 0.9 + vec2(1.9, 4.2) + uCloudSeed * 1.3);
  float high = fbm(puv * 3.4 + uWindOffset * 0.49 + vec2(3.7, 1.3) + uCloudSeed * 1.7);
  return low * 0.62 + mid * 0.34 + high * 0.20;
}

void main() {
  float alt = uSunAltitude;
  float dayF = smoothstep(-1.0, 9.0, alt);
  float nightF = 1.0 - smoothstep(-13.0, -3.0, alt);
  float duskF = exp(-abs(alt - 0.5) * 0.14);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 duv = mouseDisplace(vUv);
  vec3 rayDir = normalize(vWorldDirection + vec3((duv - vUv) * 1.6, 0.0));

  // Perspective projection onto the overhead cloud plane.
  float horizonOffset = 0.13;
  vec2 cloudUV = rayDir.xz / (max(rayDir.y, 0.0) + horizonOffset);
  cloudUV += (uMouse * vec2(aspect, 1.0)) * 0.012;

  float dens = cloudDensity(cloudUV);
  float thr = mix(0.92, 0.30, uCloudCover);
  // Overcast decks close up: lower the coverage threshold as uOvercast rises.
  thr -= uOvercast * 0.14;
  float cov = smoothstep(thr, thr + 0.30, dens);

  // 2-tap directional lighting: sample toward the light (sun by day,
  // moon by night) for self-shadowing and sun-facing highlights.
  vec3 lightDir = alt > -1.0 ? normalize(uSunDirection) : normalize(uMoonDirection);
  vec2 lightPlane = lightDir.xz;
  float lpLen = length(lightPlane);
  lightPlane = lpLen > 0.001 ? lightPlane / lpLen : vec2(0.0, 1.0);
  float densLight = cloudDensity(cloudUV + lightPlane * 0.30);
  float facing = clamp((dens - densLight) * 2.2, 0.0, 1.0);
  float shadowed = clamp((densLight - dens) * 2.2, 0.0, 1.0);

  // Henyey-Greenstein forward scattering toward the light source.
  float mu = dot(rayDir, lightDir);
  float g = 0.55;
  float phase = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, 0.001), 1.5);
  float forwardGlow = phase * 0.06;

  vec3 shadowCol = mix(vec3(0.16, 0.19, 0.28), vec3(0.50, 0.54, 0.64), dayF);
  shadowCol = mix(shadowCol, uPalette2 * 0.55, 0.35);
  vec3 litCol = mix(vec3(0.30, 0.35, 0.48), vec3(1.0, 0.99, 0.96), dayF);
  vec3 base = mix(shadowCol, litCol, clamp(facing * 0.9 + dens * 0.35 * (1.0 - shadowed), 0.0, 1.0));
  // Heavy weather darkens the underside (rain/storm banks).
  base *= 1.0 - uCloudShade * cov * (1.0 - facing);
  base *= 1.0 - shadowed * 0.35;

  // Overcast daylight desaturates the deck toward cool grey.
  float litLum = dot(litCol, vec3(0.299, 0.587, 0.114));
  litCol = mix(litCol, vec3(litLum) * vec3(0.94, 1.0, 1.08), uOvercast * 0.5 * dayF);

  vec3 warm = mix(vec3(1.0, 0.38, 0.16), vec3(1.0, 0.72, 0.42), dayF);
  vec3 col = base
    + facing * (warm * duskF * 0.9 + vec3(0.9) * dayF * 0.22)
    + forwardGlow * (warm * duskF * 1.2 + vec3(1.0) * dayF * 0.5);

  // Night: clouds become dark silhouettes with only a faint moonlit rim
  // on moon-facing edges — never self-lit.
  vec3 nightCol = vec3(0.035, 0.045, 0.085)
    + vec3(0.55, 0.66, 0.90) * facing * (0.10 + 0.25 * forwardGlow);
  col = mix(col, nightCol, nightF * 0.88);

  // Aerial perspective: melt into the horizon sky color near eye level,
  // and fade out entirely for rays below the horizon.
  vec3 horizonCol = mix(uPalette3, vec3(0.62, 0.76, 0.92), dayF);
  horizonCol += warm * duskF * 0.25;
  col = mix(horizonCol, col, smoothstep(0.0, 0.18, rayDir.y));

  // Sheet lightning glow inside the cloud bank.
  vec2 fuv = (duv - uFlashPos) * vec2(aspect, 1.0);
  float sheet = exp(-dot(fuv, fuv) * 10.0) * 1.4 + 0.22;
  col += vec3(0.62, 0.72, 1.0) * uFlash * sheet;

  float a = cov * uOpacity;
  a *= mix(0.45, 1.0, smoothstep(0.0, 0.30, duv.y));
  a *= smoothstep(-0.01, 0.12, rayDir.y);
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
      uSunDirection: shared.uSunDirection,
      uMoonDirection: shared.uMoonDirection,
      uPalette2: shared.uPalette2,
      uPalette3: shared.uPalette3,
      uWindOffset: shared.uWindOffset,
      uWarpClock: shared.uWarpClock,
      uMouse: shared.uMouse,
      uFlash: shared.uFlash,
      uFlashPos: shared.uFlashPos,
      uMouseUv: shared.uMouseUv,
      uMouseVel: shared.uMouseVel,
      uMouseSpeed: shared.uMouseSpeed,
      uCloudShade: shared.uCloudShade,
      uCloudSeed: shared.uCloudSeed,
      uOvercast: shared.uOvercast,
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
}
