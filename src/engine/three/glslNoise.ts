/** Shared 2D value-noise / FBM chunks for the sky, cloud and fog shaders. */
export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.03 + vec2(11.3, 7.7);
    amp *= 0.5;
  }
  return v;
}
`;

/**
 * Cursor refraction helper shared by sky/cloud/fog shaders: displaces UV
 * inside a ~0.14-of-height radius around uMouseUv by a radial push plus
 * the mouse velocity direction, clamped to a subtle 0.015 UV maximum.
 * Needs uMouseUv / uMouseVel / uMouseSpeed / uResolution uniforms declared.
 */
export const MOUSE_DISPLACE_GLSL = /* glsl */ `
uniform vec2 uMouseUv;
uniform vec2 uMouseVel;
uniform float uMouseSpeed;

vec2 mouseDisplace(vec2 uv) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 dAsp = (uv - uMouseUv) * vec2(aspect, 1.0);
  float dist = length(dAsp);
  float fall = 1.0 - smoothstep(0.0, 0.14, dist);
  fall *= fall;
  if (fall <= 0.001 || uMouseSpeed <= 0.001) return uv;
  vec2 dir = dist > 0.0001 ? dAsp / dist : vec2(0.0);
  vec2 off = (dir * 0.005 + uMouseVel * 0.011) * fall * uMouseSpeed;
  float om = length(off);
  if (om > 0.015) off *= 0.015 / om;
  return uv + off;
}
`;
