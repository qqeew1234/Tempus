import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
  type IUniform,
  type Scene,
  Vector2,
} from 'three';
import type { SkyRenderState } from './skyRenderer';
import { NOISE_GLSL } from './glslNoise';

/**
 * GPU weather layer: wind-slanted rain streaks and depth-sorted snow are
 * stateless `Points` shaders (positions derived from uTime on the GPU),
 * fog is a rising FBM sheet, and lightning combines a fractal bolt with a
 * sheet-lightning flash envelope shared with the sky/cloud shaders.
 */

const MAX_RAIN = 1600;
const MAX_SNOW = 900;
const MAX_BOLT_VERTICES = 900;

const RAIN_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uWindSlant;
uniform float uPixelRatio;
attribute float aScale;
attribute float aSpeed;
varying float vAlpha;
varying float vSlant;
varying float vHalfW;

void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * (24.0 * aSpeed) + 20.0, 40.0) - 20.0;
  p.x += uWindSlant * (20.0 - p.y) * 0.22;
  p.x = mod(p.x + 36.0, 72.0) - 36.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 1.0);
  gl_PointSize = clamp((22.0 * aScale) * (12.0 / dist) * uPixelRatio, 5.0 * uPixelRatio, 34.0 * uPixelRatio);
  // Half-width of the streak in point-coord units (~0.75 device px), so the
  // rendered line stays ~1.5px thick at any point size / DPI.
  vHalfW = clamp((0.75 * uPixelRatio) / max(gl_PointSize, 1.0), 0.01, 0.45);
  vAlpha = smoothstep(2.5, 6.0, dist) * (1.0 - smoothstep(26.0, 34.0, dist) * 0.6);
  vSlant = uWindSlant;
  gl_Position = projectionMatrix * mv;
}
`;

const RAIN_FRAGMENT = /* glsl */ `
uniform float uAlpha;
varying float vAlpha;
varying float vSlant;
varying float vHalfW;

void main() {
  vec2 pc = gl_PointCoord;
  float slant = vSlant * 0.9;
  float d = abs((pc.x - 0.5) + (pc.y - 0.5) * slant) / sqrt(1.0 + slant * slant);
  float column = 1.0 - smoothstep(vHalfW * 0.35, vHalfW, d);
  float yFade = pow(max(sin(3.14159 * pc.y), 0.0), 1.5);
  float a = column * yFade * vAlpha * uAlpha * 0.32;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.72, 0.82, 0.98), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SNOW_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uWindDrift;
uniform float uPixelRatio;
attribute float aScale;
attribute float aSeed;
varying float vAlpha;
varying float vNear;

void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * (1.2 + aScale * 1.1) + 20.0, 40.0) - 20.0;
  p.x += sin(uTime * (0.5 + aSeed * 1.4) + aSeed * 43.7) * (0.5 + aScale * 0.8);
  p.x += uWindDrift * (20.0 - p.y) * 0.06;
  p.x = mod(p.x + 36.0, 72.0) - 36.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 1.0);
  gl_PointSize = clamp((16.0 * aScale) * (10.0 / dist) * uPixelRatio, 1.5 * uPixelRatio, 54.0 * uPixelRatio);
  vNear = 1.0 - smoothstep(6.0, 16.0, dist);
  // Far flakes read as small soft dots; near flakes bloom into faint bokeh.
  vAlpha = mix(0.62, 0.34, vNear) * (1.0 - smoothstep(28.0, 36.0, dist) * 0.5);
  gl_Position = projectionMatrix * mv;
}
`;

const SNOW_FRAGMENT = /* glsl */ `
uniform float uAlpha;
varying float vAlpha;
varying float vNear;

void main() {
  // 1:1 circular bokeh mask: far flakes are small crisp dots, near flakes
  // melt out to the sprite edge with no hard rim.
  float d = length(gl_PointCoord - 0.5);
  float inner = mix(0.06, 0.22, vNear);
  float outer = mix(0.30, 0.50, vNear);
  float a = (1.0 - smoothstep(inner, outer, d)) * vAlpha * uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.96, 0.98, 1.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FOG_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FOG_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
uniform float uAlpha;
uniform vec3 uColor;
uniform float uFlash;

${NOISE_GLSL}

void main() {
  float dens = fbm(vec2(vUv.x * 3.0, vUv.y * 1.4) + vec2(uTime * 0.012, -uTime * 0.004));
  float shape = smoothstep(0.32, 0.72, dens);
  float vertical = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6);
  float edges = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
  float a = shape * vertical * edges * uAlpha * 0.85;
  if (a < 0.003) discard;
  vec3 col = uColor + vec3(0.62, 0.72, 1.0) * uFlash * 0.35;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

interface BoltPoint {
  x: number;
  y: number;
}

export class WeatherSystem {
  /** Current sheet-lightning envelope (0..~1.4), shared into sky/cloud shaders. */
  public flashIntensity = 0;

  private rain: Points;
  private rainMaterial: ShaderMaterial;
  private snow: Points;
  private snowMaterial: ShaderMaterial;
  private fogMesh: Mesh;
  private fogMaterial: ShaderMaterial;
  private bolt: LineSegments;
  private boltMaterial: LineBasicMaterial;
  private boltGlow: Points;
  private boltGlowMaterial: PointsMaterial;
  private boltPositions: Float32Array;

  private shared: Record<string, IUniform>;
  private flashAge = 10;
  private autoTimer = 2.5;
  private boltWidth = 40;
  private boltHeight = 24;

  constructor(scene: Scene, shared: Record<string, IUniform>) {
    this.shared = shared;

    // --- Rain (GPU-stateless streak points) ---
    const rainGeo = new BufferGeometry();
    {
      const expected = MAX_RAIN * 3;
      const pos = new Float32Array(expected);
      const scale = new Float32Array(MAX_RAIN);
      const speed = new Float32Array(MAX_RAIN);
      for (let i = 0; i < MAX_RAIN; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 72;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 40;
        pos[i * 3 + 2] = -3 - Math.random() * 25;
        scale[i] = 0.6 + Math.random() * 1.0;
        speed[i] = 0.75 + Math.random() * 0.7;
      }
      rainGeo.setAttribute('position', new BufferAttribute(pos, 3));
      rainGeo.setAttribute('aScale', new BufferAttribute(scale, 1));
      rainGeo.setAttribute('aSpeed', new BufferAttribute(speed, 1));
    }
    this.rainMaterial = new ShaderMaterial({
      vertexShader: RAIN_VERTEX,
      fragmentShader: RAIN_FRAGMENT,
      uniforms: {
        uTime: shared.uTime,
        uWindSlant: { value: 0.2 },
        uPixelRatio: shared.uPixelRatio,
        uAlpha: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.rain = new Points(rainGeo, this.rainMaterial);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 10;
    scene.add(this.rain);

    // --- Snow (GPU-stateless soft points with sine turbulence) ---
    const snowGeo = new BufferGeometry();
    {
      const pos = new Float32Array(MAX_SNOW * 3);
      const scale = new Float32Array(MAX_SNOW);
      const seed = new Float32Array(MAX_SNOW);
      for (let i = 0; i < MAX_SNOW; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 72;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 40;
        pos[i * 3 + 2] = -3 - Math.random() * 25;
        scale[i] = 0.6 + Math.random() * 1.8;
        seed[i] = Math.random();
      }
      snowGeo.setAttribute('position', new BufferAttribute(pos, 3));
      snowGeo.setAttribute('aScale', new BufferAttribute(scale, 1));
      snowGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    }
    this.snowMaterial = new ShaderMaterial({
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      uniforms: {
        uTime: shared.uTime,
        uWindDrift: { value: 0 },
        uPixelRatio: shared.uPixelRatio,
        uAlpha: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.snow = new Points(snowGeo, this.snowMaterial);
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.snow.renderOrder = 11;
    scene.add(this.snow);

    // --- Fog sheet ---
    this.fogMaterial = new ShaderMaterial({
      vertexShader: FOG_VERTEX,
      fragmentShader: FOG_FRAGMENT,
      uniforms: {
        uTime: shared.uTime,
        uAlpha: { value: 0 },
        uColor: { value: new Color('#dbe7f2') },
        uFlash: shared.uFlash,
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.fogMesh = new Mesh(new PlaneGeometry(1, 1), this.fogMaterial);
    this.fogMesh.frustumCulled = false;
    this.fogMesh.visible = false;
    this.fogMesh.renderOrder = 9;
    scene.add(this.fogMesh);

    // --- Lightning bolt (fractal polyline, regenerated per strike) ---
    this.boltPositions = new Float32Array(MAX_BOLT_VERTICES * 3);
    const boltGeo = new BufferGeometry();
    boltGeo.setAttribute('position', new BufferAttribute(this.boltPositions, 3));
    boltGeo.setDrawRange(0, 0);
    this.boltMaterial = new LineBasicMaterial({
      color: new Color('#d7e6ff'),
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.bolt = new LineSegments(boltGeo, this.boltMaterial);
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.bolt.renderOrder = 12;
    scene.add(this.bolt);

    // Soft sprite glow sharing the bolt geometry so the 1px line reads as
    // a luminous channel instead of a hairline.
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gctx = glowCanvas.getContext('2d');
    if (gctx) {
      const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(190,214,255,0.55)');
      grad.addColorStop(1, 'rgba(160,190,255,0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 64, 64);
    }
    this.boltGlowMaterial = new PointsMaterial({
      color: new Color('#bcd4ff'),
      size: 0.85,
      map: new CanvasTexture(glowCanvas),
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.boltGlow = new Points(boltGeo, this.boltGlowMaterial);
    this.boltGlow.frustumCulled = false;
    this.boltGlow.visible = false;
    this.boltGlow.renderOrder = 12;
    scene.add(this.boltGlow);
  }

  /** Frustum sizes (world units) at the fog and bolt planes, for layout. */
  public setLayout(fogWidth: number, fogHeight: number, boltWidth: number, boltHeight: number): void {
    this.fogMesh.scale.set(fogWidth * 1.25, fogHeight * 0.62, 1);
    this.fogMesh.position.set(0, -fogHeight * 0.19, -7);
    this.boltWidth = boltWidth;
    this.boltHeight = boltHeight;
  }

  public triggerLightning(clientX?: number, canvasWidthPx?: number): void {
    let ndcX: number;
    if (typeof clientX === 'number' && canvasWidthPx && canvasWidthPx > 0) {
      ndcX = (clientX / canvasWidthPx) * 2 - 1;
      ndcX = Math.max(-0.85, Math.min(0.85, ndcX));
    } else {
      ndcX = (Math.random() - 0.5) * 1.4;
    }
    this.buildBolt(ndcX);
    this.flashAge = 0;
  }

  private buildBolt(ndcX: number): void {
    const topY = this.boltHeight * 0.5;
    const bottomY = -this.boltHeight * 0.08;
    const startX = ndcX * (this.boltWidth / 2);
    const endX = startX + (Math.random() - 0.5) * this.boltWidth * 0.14;

    const main: BoltPoint[] = [];
    const displace = (a: BoltPoint, b: BoltPoint, depth: number): void => {
      if (depth <= 0) {
        main.push(b);
        return;
      }
      const mid: BoltPoint = {
        x: (a.x + b.x) / 2 + (Math.random() - 0.5) * this.boltWidth * 0.06 * (depth / 5),
        y: (a.y + b.y) / 2 + (Math.random() - 0.5) * this.boltHeight * 0.02 * (depth / 5),
      };
      displace(a, mid, depth - 1);
      displace(mid, b, depth - 1);
    };
    const start: BoltPoint = { x: startX, y: topY };
    main.push(start);
    displace(start, { x: endX, y: bottomY }, 6);

    const polylines: BoltPoint[][] = [main];
    // 2-3 branches forking downward from the main channel.
    const branchCount = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < branchCount; i++) {
      const fromIdx = 3 + Math.floor(Math.random() * Math.max(1, main.length - 6));
      const from = main[fromIdx];
      if (!from) continue;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const branch: BoltPoint[] = [from];
      let bx = from.x;
      let by = from.y;
      const steps = 4 + Math.floor(Math.random() * 3);
      for (let s = 0; s < steps; s++) {
        bx += dir * this.boltWidth * (0.015 + Math.random() * 0.02);
        by -= this.boltHeight * (0.04 + Math.random() * 0.05);
        branch.push({ x: bx, y: by });
      }
      polylines.push(branch);
    }

    let cursor = 0;
    for (const line of polylines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i];
        const b = line[i + 1];
        if (!a || !b || cursor + 6 > this.boltPositions.length) break;
        this.boltPositions[cursor++] = a.x;
        this.boltPositions[cursor++] = a.y;
        this.boltPositions[cursor++] = -9;
        this.boltPositions[cursor++] = b.x;
        this.boltPositions[cursor++] = b.y;
        this.boltPositions[cursor++] = -9;
      }
    }
    const geo = this.bolt.geometry;
    geo.setDrawRange(0, cursor / 3);
    geo.attributes.position.needsUpdate = true;
    this.bolt.visible = true;
    this.boltGlow.visible = true;

    const flashPos = this.shared.uFlashPos?.value as Vector2 | undefined;
    flashPos?.set(ndcX * 0.5 + 0.5, 0.78);
  }

  private envelope(t: number): number {
    if (t > 1.2) return 0;
    let v = Math.exp(-t * 6.5);
    if (t > 0.09) v += Math.exp(-(t - 0.09) * 9) * 0.8;
    if (t < 0.35 && Math.sin(t * 110) > 0.55) v += 0.22;
    return Math.min(v, 1.4);
  }

  public update(dt: number, state: SkyRenderState): void {
    const { condition, intensity } = state;
    const windSign = Math.sin((state.windDirectionDeg * Math.PI) / 180) >= 0 ? 1 : -1;
    const windFactor = Math.min(1, state.windSpeedMs / 12);

    // Rain + storm share the streak system.
    const raining = condition === 'rain' || condition === 'thunderstorm';
    this.rain.visible = raining;
    if (raining) {
      const geo = this.rain.geometry;
      const count =
        intensity === 'heavy'
          ? MAX_RAIN
          : intensity === 'moderate'
            ? Math.round(MAX_RAIN * 0.7)
            : Math.round(MAX_RAIN * 0.42);
      geo.setDrawRange(0, count);
      this.rainMaterial.uniforms.uWindSlant.value = windSign * (0.08 + windFactor * 0.75);
      this.rainMaterial.uniforms.uAlpha.value =
        intensity === 'heavy' ? 1 : intensity === 'moderate' ? 0.8 : 0.55;
    }

    const snowing = condition === 'snow';
    this.snow.visible = snowing;
    if (snowing) {
      const geo = this.snow.geometry;
      const count =
        intensity === 'heavy' ? MAX_SNOW : intensity === 'moderate' ? Math.round(MAX_SNOW * 0.66) : Math.round(MAX_SNOW * 0.4);
      geo.setDrawRange(0, count);
      this.snowMaterial.uniforms.uWindDrift.value = windSign * state.windSpeedMs * 0.35;
      this.snowMaterial.uniforms.uAlpha.value =
        intensity === 'heavy' ? 1 : intensity === 'moderate' ? 0.9 : 0.7;
    }

    const foggy = condition === 'fog';
    this.fogMesh.visible = foggy;
    if (foggy) {
      this.fogMaterial.uniforms.uAlpha.value =
        intensity === 'heavy' ? 0.95 : intensity === 'moderate' ? 0.7 : 0.45;
      const palette1 = this.shared.uPalette1?.value as Color | undefined;
      const fogColor = this.fogMaterial.uniforms.uColor.value as Color;
      if (palette1) fogColor.copy(palette1).lerp(new Color('#ffffff'), 0.35);
    }

    // Automatic strikes while a UI thunderstorm is active.
    if (condition === 'thunderstorm') {
      this.autoTimer -= dt;
      if (this.autoTimer <= 0) {
        this.triggerLightning();
        const base = intensity === 'heavy' ? 2.2 : intensity === 'moderate' ? 3.8 : 5.5;
        this.autoTimer = base + Math.random() * base * 0.8;
      }
    }

    this.flashAge += dt;
    this.flashIntensity = this.envelope(this.flashAge);
    if (this.shared.uFlash) {
      this.shared.uFlash.value = this.flashIntensity * 0.85;
    }
    this.boltMaterial.opacity = Math.min(1, this.flashIntensity * 1.2);
    this.boltGlowMaterial.opacity = Math.min(1, this.flashIntensity * 0.55);
    if (this.flashIntensity < 0.02) {
      this.bolt.visible = false;
      this.boltGlow.visible = false;
    }
  }

  public dispose(): void {
    this.rain.geometry.dispose();
    this.rainMaterial.dispose();
    this.snow.geometry.dispose();
    this.snowMaterial.dispose();
    this.fogMesh.geometry.dispose();
    this.fogMaterial.dispose();
    this.bolt.geometry.dispose();
    this.boltMaterial.dispose();
    this.boltGlowMaterial.map?.dispose();
    this.boltGlowMaterial.dispose();
  }
}
