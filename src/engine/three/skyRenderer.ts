import {
  Color,
  Mesh,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type IUniform,
} from 'three';
import { overcastFor, type WeatherCondition, type WeatherIntensity } from '../skyPalette';
import { getMoonPhase } from '../solar';
import { createSkyMaterial } from './skyShader';
import { createCloudMaterial } from './cloudShader';
import { WeatherSystem } from './weatherSystem';
import { WindSystem } from './windSystem';

/** Per-frame state pushed from the main loop (same shape as the old 2D engine). */
export interface SkyRenderState {
  hourFloat: number;
  sunriseHour: number;
  sunsetHour: number;
  solarElevationDeg: number;
  /** Altitude to shade with (differs from real while a tick preview is active). */
  shaderSunAltitudeDeg?: number;
  sunAzimuthDeg?: number;
  isDay: boolean;
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  cloudCover: number; // 0..100
  windSpeedMs: number;
  windDirectionDeg: number;
  paletteStops?: readonly string[];
  latitude?: number;
  temperatureC?: number;
  wmoCode?: number | null;
  special?: string | null;
  glassRain?: boolean;
}

export interface SkyPointer {
  x: number;
  y: number;
  active: boolean;
}

const CAMERA_Z = 8;
const FOV_DEG = 55;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Compass azimuth + elevation -> camera-space direction (camera faces south). */
function directionFromAzAlt(azimuthDeg: number, altitudeDeg: number, out: Vector3): Vector3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const alt = (altitudeDeg * Math.PI) / 180;
  return out
    .set(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt))
    .normalize();
}

/**
 * Three.js scene: sky shader quad, FBM cloud quad, GPU weather particles,
 * rising fog sheet and fractal lightning. Constructed lazily by the facade
 * after the dynamic chunk loads; the CSS gradient underneath carries the
 * first paint so there is never a spinner or blank frame.
 */
export class ThreeSkyRenderer {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private skyMesh: Mesh;
  private skyMaterial: ShaderMaterial;
  private cloudMesh: Mesh;
  private cloudMaterial: ShaderMaterial;
  private weather: WeatherSystem;
  private wind = new WindSystem();
  private shared: Record<string, IUniform>;

  private time = 0;
  private lastW = 0;
  private lastH = 0;
  private lastDpr = 0;
  private paletteKey = '';
  private cloudOpacity = 0;
  private cloudShade = 0;
  private phenom = {
    storm: 0,
    blizzard: 0,
    hail: 0,
    aurora: 0,
    dust: 0,
    rainbow: 0,
    heat: 0,
    frost: 0,
    glass: 0,
  };
  private mist = 0;
  private overcast = 0;
  private camX = 0;
  private camY = 0;
  private mouseSmooth = new Vector2(0, 0);
  private coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  private prevPointer = { x: 0, y: 0, has: false };
  private mouseVelVec = new Vector2(0, 0);
  private mouseUvSmooth = new Vector2(0.5, 0.5);
  private tmpVel = new Vector2();
  private tmpUv = new Vector2();
  private sunDir = new Vector3(0, 1, 0);
  private moonDir = new Vector3(0, -1, 0);

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = NoToneMapping;

    this.camera = new PerspectiveCamera(FOV_DEG, 1, 0.1, 160);
    this.camera.position.set(0, 0, CAMERA_Z);
    this.camera.lookAt(0, 0, -10);

    this.shared = {
      uTime: { value: 0 },
      uResolution: { value: new Vector2(1, 1) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
      uSunDirection: { value: this.sunDir },
      uMoonDirection: { value: this.moonDir },
      uMoonPhase: { value: 0 },
      uMoonAltitude: { value: -20 },
      uSunAltitude: { value: 0 },
      uPalette0: { value: new Color('#151825') },
      uPalette1: { value: new Color('#2d2a44') },
      uPalette2: { value: new Color('#3a3552') },
      uPalette3: { value: new Color('#564f63') },
      uCloudCover: { value: 0 },
      uOpacity: { value: 0 },
      uSunScreenDir: { value: new Vector2(0, 1) },
      uWindOffset: { value: this.wind.windOffset },
      uWarpClock: { value: 0 },
      uWindNorm: { value: 0 },
      uCloudShade: { value: 0 },
      uStormDark: { value: 0 },
      uWhiteout: { value: 0 },
      uAurora: { value: 0 },
      uDust: { value: 0 },
      uRainbow: { value: 0 },
      uHeatHaze: { value: 0 },
      uGlassIntensity: { value: 0 },
      uFrostIntensity: { value: 0 },
      uOvercast: { value: 0 },
      uCloudSeed: {
        value: new Vector2(
          (Date.now() % 100000) / 1000,
          ((Date.now() % 100000) / 1000) * 1.71,
        ),
      },
      uMouseUv: { value: this.mouseUvSmooth },
      uMouseVel: { value: new Vector2(0, 0) },
      uMouseSpeed: { value: 0 },
      uMouse: { value: this.mouseSmooth },
      uFlash: { value: 0 },
      uFlashPos: { value: new Vector2(0.7, 0.78) },
      uMist: { value: 0 },
    };

    this.skyMaterial = createSkyMaterial(this.shared);
    this.skyMesh = new Mesh(new PlaneGeometry(2, 2), this.skyMaterial);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.position.z = -20;
    this.skyMesh.renderOrder = 0;
    this.scene.add(this.skyMesh);

    this.cloudMaterial = createCloudMaterial(this.shared);
    this.cloudMesh = new Mesh(new PlaneGeometry(2, 2), this.cloudMaterial);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.position.z = -16;
    this.cloudMesh.renderOrder = 5;
    this.scene.add(this.cloudMesh);

    this.weather = new WeatherSystem(this.scene, this.shared);

    this.resize(true);
  }

  private frustumHeightAt(dist: number): number {
    return 2 * Math.tan((FOV_DEG * Math.PI) / 360) * dist;
  }

  private resize(force = false): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    if (!force && w === this.lastW && h === this.lastH && dpr === this.lastDpr) return;
    this.lastW = w;
    this.lastH = h;
    this.lastDpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();

    (this.shared.uResolution.value as Vector2).set(w, h);
    this.shared.uPixelRatio.value = dpr;

    const aspect = this.camera.aspect;
    const skyH = this.frustumHeightAt(CAMERA_Z + 20);
    this.skyMesh.scale.set((skyH * aspect * 1.04) / 2, (skyH * 1.04) / 2, 1);
    const cloudH = this.frustumHeightAt(CAMERA_Z + 16);
    this.cloudMesh.scale.set((cloudH * aspect * 1.14) / 2, (cloudH * 1.14) / 2, 1);

    const fogH = this.frustumHeightAt(CAMERA_Z + 7);
    const boltH = this.frustumHeightAt(CAMERA_Z + 9);
    this.weather.setLayout(fogH * aspect, fogH, boltH * aspect, boltH);
    const glassH = this.frustumHeightAt(CAMERA_Z + 2);
    this.weather.setGlassLayout(glassH * aspect, glassH);
  }

  public render(rawDt: number, state: SkyRenderState, pointer: SkyPointer): void {
    if (document.visibilityState === 'hidden') return;
    const dt = Math.min(0.05, Math.max(0, rawDt)) || 0.016;
    this.time += dt;
    this.resize();

    // --- Cursor velocity tracking (fine pointers only; touch/reduced
    // environments never feed refraction or particle interference) ---
    const pointerUsable = pointer.active && !this.coarsePointer;
    if (pointerUsable) {
      if (this.prevPointer.has) {
        const instX = (pointer.x - this.prevPointer.x) / dt;
        const instY = (pointer.y - this.prevPointer.y) / dt;
        if (Math.hypot(instX, instY) > 1) {
          this.tmpVel.set(instX, instY);
          this.mouseVelVec.lerp(this.tmpVel, 1 - Math.exp(-dt * 18));
        } else {
          // Stopped: exponential decay (~0.90/frame at 60fps) to zero.
          this.mouseVelVec.multiplyScalar(Math.exp(-dt * 6.3));
        }
      }
      this.prevPointer.x = pointer.x;
      this.prevPointer.y = pointer.y;
      this.prevPointer.has = true;
      this.tmpUv.set(
        pointer.x / Math.max(window.innerWidth, 1),
        1 - pointer.y / Math.max(window.innerHeight, 1),
      );
      this.mouseUvSmooth.lerp(this.tmpUv, 1 - Math.exp(-dt * 12));
    } else {
      this.mouseVelVec.set(0, 0);
      this.prevPointer.has = false;
    }
    const speedPx = this.mouseVelVec.length();
    const strength = Math.min(1, speedPx / 900);
    const uniformsEarly = this.shared;
    uniformsEarly.uMouseSpeed.value = strength;
    const inv = speedPx > 0.001 ? strength / speedPx : 0;
    (uniformsEarly.uMouseVel.value as Vector2).set(
      this.mouseVelVec.x * inv,
      -this.mouseVelVec.y * inv,
    );

    // --- Parallax: ease the camera a touch toward the pointer ---
    const ndcX = pointerUsable ? this.mouseUvSmooth.x * 2 - 1 : 0;
    const ndcY = pointerUsable ? this.mouseUvSmooth.y * 2 - 1 : 0;
    const lerpK = 1 - Math.exp(-dt * 3);
    this.camX += (ndcX * 0.55 - this.camX) * lerpK;
    this.camY += (-ndcY * 0.35 - this.camY) * lerpK;
    this.camera.position.set(this.camX, this.camY, CAMERA_Z);
    this.camera.lookAt(this.camX * 0.3, this.camY * 0.3, -10);
    this.mouseSmooth.set(ndcX * 0.5, -ndcY * 0.5);

    // --- Shared uniforms ---
    const uniforms = this.shared;
    uniforms.uTime.value = this.time;
    const shaderAlt = state.shaderSunAltitudeDeg ?? state.solarElevationDeg;
    uniforms.uSunAltitude.value = shaderAlt;

    const azimuth =
      state.sunAzimuthDeg ?? 90 + clamp01((state.hourFloat - state.sunriseHour) / Math.max(state.sunsetHour - state.sunriseHour, 0.1)) * 180;
    // Keep disc directions inside the 55° frame (true noon sun can sit
    // far above it); the altitude uniform above still drives day/dusk.
    const sunDirAlt = Math.max(-35, Math.min(24, shaderAlt));
    directionFromAzAlt(azimuth, sunDirAlt, this.sunDir);
    const moonAltitude = Math.max(-25, Math.min(62, -shaderAlt * 0.95));
    directionFromAzAlt(azimuth + 180, Math.max(-10, Math.min(24, moonAltitude)), this.moonDir);
    uniforms.uMoonAltitude.value = moonAltitude;
    uniforms.uMoonPhase.value = getMoonPhase(new Date());

    // Live palette (only re-parsed when a stop actually changes).
    if (state.paletteStops && state.paletteStops.length >= 4) {
      const key = state.paletteStops.slice(0, 4).join(',');
      if (key !== this.paletteKey) {
        this.paletteKey = key;
        for (let i = 0; i < 4; i++) {
          (uniforms[`uPalette${i}`].value as Color).set(state.paletteStops[i]);
        }
      }
    }

    // Cloud cover with per-condition floors (mirrors the old 2D engine).
    const floor =
      state.condition === 'thunderstorm'
        ? 0.92
        : state.condition === 'rain'
          ? 0.78
          : state.condition === 'fog'
            ? 0.8
            : state.condition === 'cloudy'
              ? 0.62
              : state.condition === 'snow'
                ? 0.15
                : 0;
    const cover = clamp01(Math.max(state.cloudCover / 100, floor));
    uniforms.uCloudCover.value = cover;
    const targetOpacity =
      clamp01(cover * 1.5) *
      (state.condition === 'fog' ? 0.25 : state.condition === 'snow' ? 0.5 : 1);
    this.cloudOpacity += (targetOpacity - this.cloudOpacity) * Math.min(1, dt * 2);
    uniforms.uOpacity.value = this.cloudOpacity;

    // Central wind: smoothed speed + gusts, CPU-integrated offsets/clocks
    // shared by clouds (via uniforms) and the weather particle systems.
    const wind = this.wind.update(dt, state.windSpeedMs, state.windDirectionDeg);
    uniforms.uWarpClock.value = wind.warpClock;
    uniforms.uWindNorm.value = clamp01(wind.visualSpeed / (Math.pow(0.5, 0.45) * 2.75));

    // Heavy rain/storm banks darken their undersides.
    const shadeTarget =
      state.condition === 'thunderstorm'
        ? 0.45
        : state.condition === 'rain'
          ? 0.3
          : state.condition === 'fog'
            ? 0.18
            : state.condition === 'snow'
              ? 0.12
              : 0;
    this.cloudShade += (shadeTarget - this.cloudShade) * Math.min(1, dt * 1.5);
    uniforms.uCloudShade.value = this.cloudShade;

    // Phenomena targets from real data (WMO/temp/wind/latitude/sun) or the
    // test-panel special preset, smoothed over ~2s for gentle crossfades.
    const sp = state.special ?? null;
    const temp = state.temperatureC;
    const latAbs = Math.abs(state.latitude ?? 0);
    const phenomTargets = {
      storm:
        sp === 'storm' ? 1 : state.condition === 'thunderstorm' && wind.smoothedSpeed >= 12 ? 1 : 0,
      blizzard:
        sp === 'blizzard' ? 1 : state.condition === 'snow' && wind.smoothedSpeed >= 8 ? 1 : 0,
      hail: sp === 'hail' ? 1 : state.wmoCode === 96 || state.wmoCode === 99 ? 0.8 : 0,
      aurora:
        sp === 'aurora'
          ? 0.85
          : latAbs >= 60 && shaderAlt < -12 && cover < 0.35
            ? 0.8
            : 0,
      dust:
        sp === 'dust'
          ? 1
          : (state.condition === 'fog' && wind.smoothedSpeed >= 6) ||
              (state.condition === 'cloudy' && wind.smoothedSpeed >= 9 && (temp ?? 0) >= 15)
            ? 0.8
            : 0,
      rainbow:
        sp === 'rainbow'
          ? 0.85
          : state.condition === 'rain' && shaderAlt > 5 && shaderAlt < 42
            ? 0.6
            : 0,
      heat:
        sp === 'heat' ? 0.9 : (temp ?? -99) >= 33 && shaderAlt > 25 ? 0.85 : 0,
      frost:
        sp === 'frost' ? 0.7 : temp !== undefined && temp <= -8 ? clamp01((-8 - temp) / 12) : 0,
      glass:
        state.glassRain !== undefined
          ? state.glassRain
            ? 1
            : 0
          : state.condition === 'rain' || state.condition === 'thunderstorm'
            ? 1
            : 0,
    };
    const phenomK = 1 - Math.exp(-dt / 0.9);
    (Object.keys(phenomTargets) as Array<keyof typeof phenomTargets>).forEach((key) => {
      this.phenom[key] += (phenomTargets[key] - this.phenom[key]) * phenomK;
    });
    uniforms.uStormDark.value = this.phenom.storm;
    uniforms.uWhiteout.value = this.phenom.blizzard;
    uniforms.uAurora.value = this.phenom.aurora;
    uniforms.uDust.value = this.phenom.dust;
    uniforms.uRainbow.value = this.phenom.rainbow;
    uniforms.uHeatHaze.value = this.phenom.heat;
    uniforms.uGlassIntensity.value = this.phenom.glass;
    uniforms.uFrostIntensity.value = this.phenom.frost;
    // Overcast greys the whole sky and occludes sun/moon (shared uniform).
    const overcastTarget = overcastFor(state.condition, state.intensity, state.cloudCover);
    this.overcast += (overcastTarget - this.overcast) * phenomK;
    uniforms.uOvercast.value = this.overcast;
    (uniforms.uSunScreenDir.value as Vector2).set(
      this.sunDir.x,
      Math.max(this.sunDir.y, 0) * 0.75 + 0.12,
    );

    // Horizon mist for heavy rain, lighter for storms/snow; phenomena
    // (storm banks, dust haze, blizzard whiteout) raise it further.
    const mistTarget = Math.max(
      state.condition === 'rain' && state.intensity === 'heavy'
        ? 0.7
        : state.condition === 'thunderstorm'
          ? state.intensity === 'heavy'
            ? 0.65
            : 0.4
          : state.condition === 'fog'
            ? state.intensity === 'heavy'
              ? 0.5
              : 0.35
            : state.condition === 'snow'
              ? 0.15
              : 0,
      this.phenom.storm * 0.65,
      this.phenom.dust * 0.5,
      this.phenom.blizzard * 0.35,
    );
    this.mist += (mistTarget - this.mist) * Math.min(1, dt * 1.5);
    uniforms.uMist.value = this.mist;

    this.weather.update(dt, state, wind, {
      hail: this.phenom.hail,
      dust: this.phenom.dust,
      glass: this.phenom.glass,
      frost: this.phenom.frost,
    });
    this.renderer.render(this.scene, this.camera);
  }

  public triggerLightning(clientX?: number): void {
    this.weather.triggerLightning(clientX, this.canvas.clientWidth || window.innerWidth);
  }

  public dispose(): void {
    this.weather.dispose();
    this.skyMesh.geometry.dispose();
    this.skyMaterial.dispose();
    this.cloudMesh.geometry.dispose();
    this.cloudMaterial.dispose();
    this.renderer.dispose();
  }
}
