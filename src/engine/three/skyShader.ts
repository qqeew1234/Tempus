import { ShaderMaterial, type IUniform } from 'three';
import { MOUSE_DISPLACE_GLSL, NOISE_GLSL } from './glslNoise';

/**
 * Fullscreen sky shader: a physically-flavoured atmosphere gradient
 * (Rayleigh horizon scatter + Mie sun glow) blended with the site's live
 * sky palette, sun disc/halo, a phase-lit moon, procedural stars and
 * meteors, sheet-lightning illumination, rain mist and final dithering
 * to hide 8-bit banding in dark skies.
 */
export const SKY_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldDirection;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldDirection = worldPos.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldDirection;

uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform float uMoonPhase;
uniform float uMoonAltitude;
uniform float uSunAltitude;
uniform vec3 uPalette0;
uniform vec3 uPalette1;
uniform vec3 uPalette2;
uniform vec3 uPalette3;
uniform float uCloudCover;
uniform float uFlash;
uniform vec2 uFlashPos;
uniform float uMist;
uniform float uStormDark;
uniform float uWhiteout;
uniform float uAurora;
uniform float uDust;
uniform float uRainbow;
uniform float uHeatHaze;
uniform float uOvercast;

${NOISE_GLSL}

${MOUSE_DISPLACE_GLSL}

float hash31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  // Subtle cursor refraction: displaced UV drives the palette/mist/flash,
  // and a matching view-direction wobble shimmers sun, moon and stars.
  vec2 duv = mouseDisplace(vUv);
  // Heat shimmer only in the lowest band (below the clock/dashboard area
  // of interest the DOM text itself is never distorted — canvas only).
  duv.y += sin(duv.x * 140.0 + uTime * 5.0) * 0.0024 * uHeatHaze
    * (1.0 - smoothstep(0.0, 0.20, duv.y));
  vec3 dir = normalize(vWorldDirection + vec3((duv - vUv) * 1.6, 0.0));
  float alt = uSunAltitude;
  float dayF = smoothstep(-1.0, 9.0, alt);
  float nightF = 1.0 - smoothstep(-13.0, -3.0, alt);
  float duskF = exp(-abs(alt - 0.5) * 0.14);

  // Live site palette as the base gradient (duv.y = 1 is the screen top).
  float t = 1.0 - duv.y;
  vec3 pal = uPalette0;
  pal = mix(pal, uPalette1, smoothstep(0.0, 0.42, t));
  pal = mix(pal, uPalette2, smoothstep(0.42, 0.74, t));
  pal = mix(pal, uPalette3, smoothstep(0.74, 1.0, t));

  // Rayleigh/Mie atmosphere approximation around the sun direction.
  vec3 sunDir = normalize(uSunDirection);
  float muRaw = dot(dir, sunDir);
  float mu = max(muRaw, 0.0);
  float horizonBand = pow(clamp(1.0 - max(dir.y, 0.0), 0.0, 1.0), 2.4);
  vec3 rayleigh = mix(vec3(0.10, 0.30, 0.78), vec3(0.98, 0.42, 0.16), duskF)
    * horizonBand * (0.30 + 0.70 * dayF);
  vec3 mie = pow(mu, 7.0) * vec3(1.0, 0.55, 0.26) * duskF * 0.55
    + pow(mu, 48.0) * vec3(1.0, 0.72, 0.42) * dayF * 0.38;
  // Cloud deck dims both the sun glow and the disc (no sun through storm/fog).
  mie *= 1.0 - uCloudCover * 0.55;
  mie *= 1.0 - uOvercast * 0.6;
  vec3 zenith = mix(vec3(0.010, 0.018, 0.055), vec3(0.10, 0.33, 0.85), dayF);
  vec3 horizon = mix(vec3(0.045, 0.065, 0.125), vec3(0.62, 0.76, 0.92), dayF);
  vec3 phys = mix(horizon, zenith, pow(clamp(dir.y * 1.35 + 0.20, 0.0, 1.0), 0.85));
  phys += rayleigh * 0.38 + mie;

  vec3 col = mix(pal, phys, 0.48);
  col = mix(col, uPalette3 * 0.72, 1.0 - smoothstep(-0.28, 0.03, dir.y));

  // Overcast slate ramp: heavy cloud cover greys the whole sky toward a
  // cool slate (zenith #475569 → horizon #CBD5E1 by day; dimmer at night),
  // so no clear blue survives under rain/storm/fog.
  if (uOvercast > 0.001) {
    vec3 slateZen = mix(vec3(0.10, 0.13, 0.20), vec3(0.278, 0.333, 0.412), dayF);
    vec3 slateHor = mix(vec3(0.24, 0.28, 0.36), vec3(0.796, 0.835, 0.882), dayF);
    float hMix = pow(clamp(dir.y * 1.35 + 0.20, 0.0, 1.0), 0.85);
    vec3 slate = mix(slateHor, slateZen, hMix);
    col = mix(col, slate, uOvercast * 0.72);
  }

  // Heat shimmer luminance bands in the lowest sky strip: rising hot-air
  // columns modulate brightness in moving vertical bands so the shimmer
  // reads even against a featureless clear gradient.
  if (uHeatHaze > 0.001) {
    float heatBand = (1.0 - smoothstep(0.0, 0.18, duv.y)) * uHeatHaze;
    col *= 1.0 + sin(duv.x * 220.0 + uTime * 7.0) * 0.07 * heatBand;
    col *= 1.0 + sin(duv.x * 57.0 - uTime * 3.1) * 0.04 * heatBand;
  }

  // Sun disc + halo.
  float sunVis = smoothstep(-1.6, 0.4, alt);
  float sunDisc = smoothstep(0.99930, 0.99960, muRaw);
  float sunHalo = pow(mu, 300.0) * 0.85 + pow(mu, 24.0) * 0.16;
  vec3 sunTint = mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.93, 0.78), dayF);
  float sunOcc = sunVis * (1.0 - uCloudCover * 0.90);
  // The disc itself is occluded superlinearly: under a deck it must vanish
  // into a soft bright patch, never a hard-edged white ball. Past the
  // overcast threshold the disc is gone entirely; only a faint indirect
  // glow around the sun's position remains.
  float discOcc = pow(max(1.0 - uCloudCover, 0.0), 1.5);
  float discVis = 1.0 - smoothstep(0.35, 0.70, uOvercast);
  float haloVis = 1.0 - uOvercast * 0.82;
  col += sunTint * (sunDisc * 1.9 * discOcc * discVis + sunHalo * sunOcc * haloVis) * sunVis
    * (0.35 + 0.65 * max(dayF, duskF * 0.8));

  // Moon disc with elliptical terminator from the real lunar phase.
  vec3 moonDir = normalize(uMoonDirection);
  float moonMu = dot(dir, moonDir);
  vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir) + vec3(0.0001, 0.0, 0.0));
  vec3 mUp = cross(moonDir, mRight);
  vec2 mp = vec2(dot(dir, mRight), dot(dir, mUp)) / 0.017;
  float ml = length(mp);
  float moonVis = smoothstep(-1.0, 3.0, uMoonAltitude);
  if (ml < 1.25 && moonVis > 0.001) {
    float ph = fract(uMoonPhase);
    float mx = mp.x;
    float mph = ph;
    if (ph > 0.5) {
      mx = -mp.x;
      mph = 1.0 - ph;
    }
    float term = cos(6.2831853 * mph) * sqrt(max(0.0, 1.0 - mp.y * mp.y));
    float lit = smoothstep(-0.07, 0.07, mx - term);
    float disc = 1.0 - smoothstep(0.94, 1.0, ml);
    float shade = mix(0.06, 1.0, lit);
    float haloM = pow(max(moonMu, 0.0), 700.0) * 0.7 + pow(max(moonMu, 0.0), 30.0) * 0.10;
    col += (vec3(0.90, 0.94, 1.0) * shade * 1.5 * disc
      + vec3(0.62, 0.72, 1.0) * haloM) * nightF * moonVis
      * (1.0 - smoothstep(0.30, 0.65, uOvercast));
  }

  // Procedural twinkling stars (deep night only, dimmed by cloud cover).
  float starF = nightF * (1.0 - uCloudCover * 0.85) * smoothstep(-0.02, 0.12, dir.y);
  if (starF > 0.003) {
    vec3 sp = dir * 140.0;
    vec3 cell = floor(sp);
    float h = hash31(cell);
    if (h > 0.997) {
      float d = length(fract(sp) - 0.5);
      float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + h * 80.0);
      float star = (1.0 - smoothstep(0.0, 0.35, d)) * ((h - 0.997) / 0.003) * tw;
      vec3 scol = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.88, 0.72), fract(h * 7.0));
      col += scol * star * starF * 1.6;
    }
  }

  // Occasional meteor on clear nights: ~0.55s streak every ~12s, with
  // aspect-corrected distance, a pow(t,3) tapered tail and a soft round
  // core glow only at the head. Widths are in height-relative units, so
  // the core stays ~1.5px at 1080p regardless of aspect ratio.
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  if (starF > 0.01 && uCloudCover < 0.4) {
    float cycleIdx = floor(uTime * 0.08333 + 0.37);
    float cyc = fract(uTime * 0.08333 + 0.37);
    float lifeFrac = 0.55 * 0.08333;
    if (cyc < lifeFrac) {
      float mt = cyc / lifeFrac;
      float h1 = fract(cycleIdx * 12.34);
      float h2 = fract(cycleIdx * 7.71 + 3.1);
      float h3 = fract(cycleIdx * 5.37 + 1.7);
      vec2 start = vec2(0.14 + 0.58 * h1, 0.70 + 0.22 * h2);
      float dirX = h3 > 0.5 ? 0.82 : -0.82;
      vec2 vel = normalize(vec2(dirX, -0.38));
      vec2 head = start + vel * (mt * 0.42);
      vec2 tail = head - vel * 0.15;
      vec2 asp = vec2(aspect, 1.0);
      vec2 rel = (duv - tail) * asp;
      vec2 seg = vel * 0.15 * asp;
      float hh = clamp(dot(rel, seg) / max(dot(seg, seg), 1e-6), 0.0, 1.0);
      float dist = length(rel - seg * hh);
      float taper = pow(hh, 3.0);
      float halfW = 0.00085 * taper + 0.00008;
      float streak = (1.0 - smoothstep(0.0, halfW, dist)) * taper;
      float headDist = length((duv - head) * asp);
      float core = exp(-headDist * headDist / (0.0022 * 0.0022));
      float env = sin(3.14159 * mt);
      float meteor = (streak * 0.85 + core * 1.6) * env;
      col += vec3(0.82, 0.88, 1.0) * meteor * starF * 1.6;
    }
  }

  // Phenomena overlays (CPU-smoothed intensities, ~2s crossfades):
  // storm slate, dust ochre shift, blizzard whiteout near the horizon.
  if (uStormDark > 0.001) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 slate = vec3(0.30, 0.34, 0.42) * (0.35 + 0.65 * dayF) * (lum * 2.2 + 0.25);
    col = mix(col, slate, uStormDark * 0.55);
  }
  if (uDust > 0.001) {
    vec3 dustCol = mix(vec3(0.42, 0.33, 0.21), vec3(0.78, 0.62, 0.38), dayF);
    col = mix(col, dustCol * (0.45 + 0.8 * dayF), uDust * 0.5);
  }
  if (uWhiteout > 0.001) {
    vec3 whiteCol = vec3(0.82, 0.86, 0.92) * (0.22 + 0.78 * dayF);
    float wBand = 1.0 - smoothstep(0.0, 0.55, duv.y);
    col = mix(col, whiteCol, uWhiteout * (0.16 + wBand * 0.5));
  }

  // Aurora: slow vertical ray curtains in the upper night sky.
  if (uAurora > 0.001) {
    float edge = 0.60 + 0.045 * sin(duv.x * 7.0 + uTime * 0.11)
      + (vnoise(vec2(duv.x * 2.0 - uTime * 0.05, 3.7)) - 0.5) * 0.10;
    float band = smoothstep(edge - 0.04, edge + 0.22, duv.y)
      * (1.0 - smoothstep(0.86, 1.0, duv.y));
    float rays = fbm(vec2(duv.x * 38.0 - uTime * 0.07, duv.y * 1.3 + uTime * 0.01));
    float rayShape = smoothstep(0.52, 0.85, rays);
    vec3 acol = mix(vec3(0.10, 0.85, 0.45), vec3(0.15, 0.65, 0.85), smoothstep(0.55, 0.80, duv.y));
    acol = mix(acol, vec3(0.55, 0.35, 0.90), smoothstep(0.80, 0.98, duv.y));
    col += acol * band * (0.12 + 0.50 * rayShape) * uAurora * 0.22;
  }

  // Rainbow: one continuous spectrum arc (no separated stripes), centred
  // low-right so the arc spans the upper sky and fades before the horizon.
  if (uRainbow > 0.001) {
    vec2 rp = (duv - vec2(0.60, -0.48)) * vec2(aspect, 1.0);
    float rd = length(rp);
    float band = smoothstep(0.83, 0.875, rd) * (1.0 - smoothstep(0.925, 0.985, rd));
    float tt = clamp((rd - 0.83) / 0.14, 0.0, 1.0);
    vec3 spectrum = mix(vec3(0.85, 0.25, 0.18), vec3(0.30, 0.75, 0.35), smoothstep(0.05, 0.45, tt));
    spectrum = mix(spectrum, vec3(0.22, 0.38, 0.92), smoothstep(0.55, 0.98, tt));
    float rAlpha = band * uRainbow * 0.30
      * (1.0 - uCloudCover * 0.40) * (0.35 + 0.65 * dayF)
      * smoothstep(0.02, 0.16, duv.y);
    col += spectrum * rAlpha;
  }

  // Sheet lightning: localised glow at the strike origin + ambient lift.
  vec2 fuv = (duv - uFlashPos) * vec2(aspect, 1.0);
  float sheet = exp(-dot(fuv, fuv) * 14.0) * 1.6 + 0.28;
  col += vec3(0.62, 0.70, 1.0) * uFlash * sheet;

  // Rain / storm mist pooling at the horizon.
  float mistBand = 1.0 - smoothstep(0.0, 0.55, duv.y);
  vec3 mistCol = mix(vec3(0.10, 0.12, 0.18), vec3(0.62, 0.68, 0.78), dayF);
  col = mix(col, mistCol, mistBand * uMist * 0.55);

  // Interleaved gradient noise dither removes 8-bit banding in dark skies.
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (ign - 0.5) / 240.0;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSkyMaterial(shared: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: {
      uTime: shared.uTime,
      uResolution: shared.uResolution,
      uSunDirection: shared.uSunDirection,
      uMoonDirection: shared.uMoonDirection,
      uMoonPhase: shared.uMoonPhase,
      uMoonAltitude: shared.uMoonAltitude,
      uSunAltitude: shared.uSunAltitude,
      uPalette0: shared.uPalette0,
      uPalette1: shared.uPalette1,
      uPalette2: shared.uPalette2,
      uPalette3: shared.uPalette3,
      uCloudCover: shared.uCloudCover,
      uFlash: shared.uFlash,
      uFlashPos: shared.uFlashPos,
      uMist: shared.uMist,
      uStormDark: shared.uStormDark,
      uWhiteout: shared.uWhiteout,
      uAurora: shared.uAurora,
      uDust: shared.uDust,
      uRainbow: shared.uRainbow,
      uHeatHaze: shared.uHeatHaze,
      uOvercast: shared.uOvercast,
      uMouseUv: shared.uMouseUv,
      uMouseVel: shared.uMouseVel,
      uMouseSpeed: shared.uMouseSpeed,
    },
    depthWrite: false,
    depthTest: false,
  });
}
