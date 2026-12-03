import type { WeatherCondition, WeatherIntensity } from './skyPalette';
import { getCelestialProgress } from './solar';

export interface CanvasRenderState {
  hourFloat: number;
  sunriseHour: number;
  sunsetHour: number;
  solarElevationDeg: number;
  isDay: boolean;
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  cloudCover: number; // 0..100
  windSpeedMs: number;
  windDirectionDeg: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  alpha: number;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

interface CloudPuff {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  opacity: number;
  layer: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: number; // 0.35..1.0
  vxOffset: number;
}

interface SplashParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  depth: number; // 0.3..1.0
  vy: number;
  vx: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
}

interface LightningSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  alpha: number;
}

interface LightningBolt {
  segments: LightningSegment[];
  life: number;
  maxLife: number;
}

interface FogBand {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  baseAlpha: number;
}

export class SkyCanvasEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private simTime = 0;
  private reducedMotion = false;

  private stars: Star[] = [];
  private meteors: Meteor[] = [];
  private meteorTimer = 0;

  private clouds: CloudPuff[] = [];
  private fogBands: FogBand[] = [];
  private raindrops: RainDrop[] = [];
  private splashes: SplashParticle[] = [];
  private snowflakes: SnowFlake[] = [];
  private bolts: LightningBolt[] = [];
  private lightningTimer = 1.6;
  private flashAlpha = 0;

  private pointer = {
    x: -9999,
    y: -9999,
    vx: 0,
    vy: 0,
    active: false,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D context for #sky-canvas');
    }
    this.ctx = ctx;

    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    this.resize();
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w === this.width && h === this.height && dpr === this.dpr) return;

    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);

    this.initStaticLayers();
  }

  public setPointer(x: number, y: number, active = true): void {
    if (this.pointer.active) {
      this.pointer.vx = (x - this.pointer.x) * 0.6 + this.pointer.vx * 0.4;
      this.pointer.vy = (y - this.pointer.y) * 0.6 + this.pointer.vy * 0.4;
    }
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
  }

  public clearPointer(): void {
    this.pointer.active = false;
    this.pointer.vx = 0;
    this.pointer.vy = 0;
  }

  public triggerLightning(targetX?: number): void {
    const w = this.width || window.innerWidth;
    const h = this.height || window.innerHeight;
    const startX =
      typeof targetX === 'number'
        ? Math.max(w * 0.08, Math.min(w * 0.92, targetX))
        : w * (0.14 + Math.random() * 0.72);
    const startY = h * (0.04 + Math.random() * 0.14);
    const endX = startX + (Math.random() - 0.5) * w * 0.22;
    const endY = h * (0.62 + Math.random() * 0.3);

    const segments: LightningSegment[] = [];
    this.buildBoltSegments(segments, startX, startY, endX, endY, 130, 5, 2.8, 1.0);

    this.bolts.push({
      segments,
      life: 0,
      maxLife: 0.42 + Math.random() * 0.18,
    });
    this.flashAlpha = Math.max(this.flashAlpha, 0.55 + Math.random() * 0.25);
  }

  private buildBoltSegments(
    out: LightningSegment[],
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    displace: number,
    depth: number,
    width: number,
    alpha: number,
  ): void {
    if (depth <= 0) {
      out.push({ x1, y1, x2, y2, width, alpha });
      return;
    }

    const midX = (x1 + x2) / 2 + (Math.random() - 0.5) * displace;
    const midY = (y1 + y2) / 2 + (Math.random() - 0.5) * displace * 0.35;

    this.buildBoltSegments(out, x1, y1, midX, midY, displace * 0.54, depth - 1, width, alpha);
    this.buildBoltSegments(out, midX, midY, x2, y2, displace * 0.54, depth - 1, width, alpha);

    // Occasional branching fork
    if (depth >= 2 && Math.random() < 0.34) {
      const branchLen = Math.hypot(x2 - x1, y2 - y1) * (0.35 + Math.random() * 0.28);
      const angle = Math.atan2(y2 - y1, x2 - x1) + (Math.random() < 0.5 ? -0.55 : 0.55);
      const bx = midX + Math.cos(angle) * branchLen;
      const by = midY + Math.sin(angle) * branchLen;
      this.buildBoltSegments(
        out,
        midX,
        midY,
        bx,
        by,
        displace * 0.4,
        depth - 2,
        Math.max(0.8, width * 0.55),
        alpha * 0.7,
      );
    }
  }

  private initStaticLayers(): void {
    const w = this.width;
    const h = this.height;

    this.stars = Array.from({ length: 120 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h * 0.78,
      r: Math.random() * 1.45 + 0.4,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 1.5 + 0.45,
      alpha: Math.random() * 0.65 + 0.2,
    }));

    this.clouds = Array.from({ length: 14 }, (_, i) => ({
      x: Math.random() * (w + 400) - 200,
      y: h * (0.08 + (i % 5) * 0.11 + Math.random() * 0.06),
      rx: 130 + Math.random() * 190,
      ry: 38 + Math.random() * 52,
      speed: 7 + Math.random() * 14,
      opacity: 0.16 + Math.random() * 0.2,
      layer: i % 3,
    }));

    this.fogBands = Array.from({ length: 10 }, (_, i) => ({
      x: Math.random() * (w + 600) - 300,
      y: h * (0.45 + (i / 10) * 0.55),
      rx: 260 + Math.random() * 320,
      ry: 65 + Math.random() * 85,
      speed: 8 + Math.random() * 14,
      baseAlpha: 0.12 + Math.random() * 0.12,
    }));

    this.meteors = [];
    this.raindrops = [];
    this.splashes = [];
    this.snowflakes = [];
  }

  private ensureRainCount(target: number): void {
    const w = this.width;
    const h = this.height;
    while (this.raindrops.length < target) {
      const depth = 0.35 + Math.random() * 0.65;
      this.raindrops.push({
        x: Math.random() * (w + 260) - 130,
        y: Math.random() * h,
        len: 12 + depth * 22,
        speed: 440 + depth * 560,
        depth,
        vxOffset: 0,
      });
    }
    if (this.raindrops.length > target) {
      this.raindrops.length = target;
    }
  }

  private ensureSnowCount(target: number): void {
    const w = this.width;
    const h = this.height;
    while (this.snowflakes.length < target) {
      const depth = 0.3 + Math.random() * 0.7;
      this.snowflakes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + depth * 4.2,
        depth,
        vy: 24 + depth * 58,
        vx: 0,
        swayPhase: Math.random() * Math.PI * 2,
        swayFreq: 0.7 + Math.random() * 1.2,
        swayAmp: 12 + depth * 22,
      });
    }
    if (this.snowflakes.length > target) {
      this.snowflakes.length = target;
    }
  }

  private spawnMeteor(): void {
    const w = this.width;
    const h = this.height;
    const fromRight = Math.random() > 0.35;
    const x = fromRight ? w * (0.35 + Math.random() * 0.6) : w * (Math.random() * 0.55);
    const y = h * (0.05 + Math.random() * 0.28);
    const speed = 560 + Math.random() * 340;
    const angle = fromRight
      ? Math.PI * 0.74 + Math.random() * 0.12
      : Math.PI * 0.22 + Math.random() * 0.12;
    this.meteors.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: 85 + Math.random() * 90,
      life: 0,
      maxLife: 0.7 + Math.random() * 0.45,
    });
  }

  public render(rawDt: number, state: CanvasRenderState): void {
    this.resize();
    const dt = this.reducedMotion ? 0 : Math.min(0.05, Math.max(0, rawDt));
    this.simTime += dt;

    // Decay pointer velocity smoothly
    this.pointer.vx *= Math.pow(0.05, dt || 0.016);
    this.pointer.vy *= Math.pow(0.05, dt || 0.016);

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isPrecip =
      state.condition === 'rain' ||
      state.condition === 'snow' ||
      state.condition === 'thunderstorm';
    const cloudNorm = Math.max(
      state.cloudCover / 100,
      state.condition === 'thunderstorm'
        ? 0.92
        : state.condition === 'rain'
          ? 0.78
          : state.condition === 'cloudy'
            ? 0.62
            : 0,
    );

    // 1. Stars & Meteors
    this.drawStarsAndMeteors(dt, state, cloudNorm, isPrecip);

    // 2. Sun or Moon
    this.drawCelestialBody(state, cloudNorm);

    // 3. Clouds
    if (cloudNorm > 0.18 || state.condition === 'cloudy' || isPrecip) {
      this.drawClouds(dt, state, cloudNorm);
    }

    // 4. Fog / Mist
    if (state.condition === 'fog') {
      this.drawFog(dt, state.intensity);
    }

    // 5. Rain (for rain & thunderstorm)
    if (state.condition === 'rain' || state.condition === 'thunderstorm') {
      this.drawRain(dt, state);
    } else if (this.splashes.length > 0) {
      this.updateAndDrawSplashes(dt);
    }

    // 6. Snow
    if (state.condition === 'snow') {
      this.drawSnow(dt, state);
    }

    // 7. Thunderstorm Lightning & Ambient Flash
    if (state.condition === 'thunderstorm' || this.bolts.length > 0 || this.flashAlpha > 0.005) {
      this.drawLightning(dt, state);
    }
  }

  private drawStarsAndMeteors(
    dt: number,
    state: CanvasRenderState,
    cloudNorm: number,
    isPrecip: boolean,
  ): void {
    const ctx = this.ctx;
    const skyClearFactor = Math.max(0, 1 - cloudNorm * 0.92) * (isPrecip ? 0.15 : 1);
    const nightVisibility = state.isDay ? 0.06 : 1.0;
    const factor = nightVisibility * skyClearFactor;
    if (factor < 0.02) return;

    for (const st of this.stars) {
      const tw = 0.45 + 0.55 * Math.sin(this.simTime * st.speed + st.phase);
      const a = st.alpha * tw * factor;
      if (a < 0.01) continue;
      ctx.fillStyle = `rgba(226, 238, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!state.isDay && skyClearFactor > 0.4 && !this.reducedMotion) {
      this.meteorTimer += dt;
      if (this.meteorTimer > 2.8) {
        this.meteorTimer = 0;
        if (Math.random() < 0.65) this.spawnMeteor();
      }
    }

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life += dt;
      const prog = m.life / m.maxLife;
      if (prog >= 1) {
        this.meteors.splice(i, 1);
        continue;
      }
      const alpha = Math.sin(prog * Math.PI) * 0.9 * factor;
      const mag = Math.hypot(m.vx, m.vy) || 1;
      const tx = m.x - (m.vx / mag) * m.len;
      const ty = m.y - (m.vy / mag) * m.len;
      const mg = ctx.createLinearGradient(m.x, m.y, tx, ty);
      mg.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      mg.addColorStop(0.35, `rgba(176, 214, 255, ${(alpha * 0.45).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(176, 214, 255, 0)');
      ctx.strokeStyle = mg;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
  }

  private drawCelestialBody(state: CanvasRenderState, cloudNorm: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const { isSun, progress } = getCelestialProgress(
      state.hourFloat,
      state.sunriseHour,
      state.sunsetHour,
    );

    const bx = w * (0.08 + progress * 0.84);
    let by: number;
    if (isSun) {
      const elevNorm = Math.max(0, Math.min(1, state.solarElevationDeg / 75));
      by = h * (0.64 - elevNorm * 0.52);
    } else {
      const nightDepth = Math.min(1, Math.abs(Math.min(0, state.solarElevationDeg)) / 45);
      const moonArc = Math.sin(progress * Math.PI) * (0.55 + 0.45 * nightDepth);
      by = h * (0.62 - moonArc * 0.46);
    }
    const visibility = Math.max(0.15, 1 - cloudNorm * 0.78);

    if (isSun) {
      const isGolden = progress < 0.16 || progress > 0.84;
      const sunR = isGolden ? 32 : 26;
      const outerR = sunR * 5.4;
      const glow = ctx.createRadialGradient(bx, by, 0, bx, by, outerR);
      glow.addColorStop(
        0,
        isGolden
          ? `rgba(255, 234, 178, ${(0.92 * visibility).toFixed(3)})`
          : `rgba(255, 252, 232, ${(0.92 * visibility).toFixed(3)})`,
      );
      glow.addColorStop(
        0.18,
        isGolden
          ? `rgba(255, 206, 132, ${(0.58 * visibility).toFixed(3)})`
          : `rgba(255, 245, 202, ${(0.52 * visibility).toFixed(3)})`,
      );
      glow.addColorStop(
        0.45,
        isGolden
          ? `rgba(255, 162, 92, ${(0.22 * visibility).toFixed(3)})`
          : `rgba(255, 234, 176, ${(0.18 * visibility).toFixed(3)})`,
      );
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(bx, by, outerR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const moonR = 22;
      const outerR = moonR * 4.8;
      const mGlow = ctx.createRadialGradient(bx, by, 0, bx, by, outerR);
      mGlow.addColorStop(0, `rgba(234, 242, 255, ${(0.82 * visibility).toFixed(3)})`);
      mGlow.addColorStop(0.2, `rgba(206, 224, 255, ${(0.44 * visibility).toFixed(3)})`);
      mGlow.addColorStop(0.5, `rgba(147, 197, 253, ${(0.15 * visibility).toFixed(3)})`);
      mGlow.addColorStop(1, 'rgba(147, 197, 253, 0)');
      ctx.fillStyle = mGlow;
      ctx.beginPath();
      ctx.arc(bx, by, outerR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawClouds(dt: number, state: CanvasRenderState, cloudNorm: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const windFactor = 0.6 + Math.min(state.windSpeedMs, 18) * 0.14;
    const isStorm = state.condition === 'thunderstorm';
    const isRain = state.condition === 'rain';

    const baseRgb = isStorm
      ? [28, 36, 54]
      : isRain
        ? [74, 88, 108]
        : state.isDay
          ? [245, 249, 255]
          : [92, 112, 148];

    const visibleCount = Math.max(3, Math.round(this.clouds.length * cloudNorm));

    for (let i = 0; i < visibleCount; i++) {
      const c = this.clouds[i];
      c.x += c.speed * windFactor * dt;
      if (c.x - c.rx > w + 120) {
        c.x = -c.rx - 120;
      }

      const alpha = c.opacity * cloudNorm * (isStorm ? 1.55 : isRain ? 1.25 : 0.9);
      const grad = ctx.createRadialGradient(c.x, c.y, c.ry * 0.1, c.x, c.y, c.rx);
      grad.addColorStop(0, `rgba(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}, ${Math.min(0.62, alpha).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}, 0)`);

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(1, c.ry / c.rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFog(dt: number, intensity: WeatherIntensity): void {
    const ctx = this.ctx;
    const w = this.width;
    const mult = intensity === 'heavy' ? 1.35 : intensity === 'moderate' ? 1.0 : 0.65;

    for (const band of this.fogBands) {
      band.x += band.speed * dt;
      if (band.x - band.rx > w + 200) {
        band.x = -band.rx - 200;
      }

      // Gently part mist around cursor
      let cursorAtten = 1;
      if (this.pointer.active) {
        const dist = Math.hypot(band.x - this.pointer.x, band.y - this.pointer.y);
        if (dist < 260) {
          cursorAtten = 0.35 + (dist / 260) * 0.65;
        }
      }

      const alpha = Math.min(0.45, band.baseAlpha * mult * cursorAtten);
      const grad = ctx.createRadialGradient(band.x, band.y, 10, band.x, band.y, band.rx);
      grad.addColorStop(0, `rgba(226, 234, 242, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(214, 224, 236, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(214, 224, 236, 0)');

      ctx.save();
      ctx.translate(band.x, band.y);
      ctx.scale(1, band.ry / band.rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, band.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawRain(dt: number, state: CanvasRenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const isStorm = state.condition === 'thunderstorm';
    const baseCount = isStorm
      ? 260
      : state.intensity === 'heavy'
        ? 220
        : state.intensity === 'moderate'
          ? 145
          : 80;
    const targetCount = Math.round(baseCount * Math.min(1.25, Math.max(0.65, w / 1280)));
    this.ensureRainCount(targetCount);

    // Wind slant in px/s
    const windSign = Math.sin((state.windDirectionDeg * Math.PI) / 180) >= 0 ? 1 : -1;
    const windPx = windSign * Math.min(260, Math.max(25, state.windSpeedMs * 16));
    const umbrellaR = 96;

    ctx.lineCap = 'round';

    for (const d of this.raindrops) {
      const vx = windPx * (0.6 + d.depth * 0.5) + d.vxOffset;
      const vy = d.speed;
      d.x += vx * dt;
      d.y += vy * dt;
      d.vxOffset *= Math.pow(0.08, dt || 0.016);

      // Interactive cursor umbrella repulsion
      if (this.pointer.active) {
        const dx = d.x - this.pointer.x;
        const dy = d.y - this.pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < umbrellaR && dist > 1) {
          const push = ((umbrellaR - dist) / umbrellaR) * 280;
          d.vxOffset += (dx / dist) * push * 0.35;
          d.x += (dx / dist) * (umbrellaR - dist) * 0.35;
          if (Math.random() < 0.08 && this.splashes.length < 70) {
            this.spawnSplash(d.x, d.y, dx > 0 ? 1 : -1);
          }
        }
      }

      if (d.y > h + 20) {
        if (Math.random() < 0.14 && this.splashes.length < 70) {
          this.spawnSplash(d.x, h - 3, 0);
        }
        d.y = -20 - Math.random() * 60;
        d.x = Math.random() * (w + 280) - 140;
        d.vxOffset = 0;
      }

      const alpha = (0.16 + d.depth * 0.36) * (isStorm ? 1.15 : 1.0);
      const tailX = d.x - (vx / vy) * d.len;
      const tailY = d.y - d.len;

      ctx.strokeStyle = `rgba(210, 232, 255, ${Math.min(0.75, alpha).toFixed(3)})`;
      ctx.lineWidth = 0.7 + d.depth * 0.9;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }

    this.updateAndDrawSplashes(dt);
  }

  private spawnSplash(x: number, y: number, dirBias: number): void {
    const count = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) {
      this.splashes.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 90 + dirBias * 40,
        vy: -(35 + Math.random() * 65),
        life: 0,
        maxLife: 0.25 + Math.random() * 0.2,
        r: 1.0 + Math.random() * 1.1,
      });
    }
  }

  private updateAndDrawSplashes(dt: number): void {
    const ctx = this.ctx;
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.splashes.splice(i, 1);
        continue;
      }
      s.vy += 320 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const alpha = (1 - s.life / s.maxLife) * 0.55;
      ctx.fillStyle = `rgba(218, 238, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSnow(dt: number, state: CanvasRenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const baseCount =
      state.intensity === 'heavy' ? 190 : state.intensity === 'moderate' ? 125 : 70;
    const targetCount = Math.round(baseCount * Math.min(1.25, Math.max(0.65, w / 1280)));
    this.ensureSnowCount(targetCount);

    const windSign = Math.sin((state.windDirectionDeg * Math.PI) / 180) >= 0 ? 1 : -1;
    const windBase = windSign * Math.min(48, Math.max(6, state.windSpeedMs * 4.2));
    const gustRadius = 140;

    for (const f of this.snowflakes) {
      const sway = Math.sin(this.simTime * f.swayFreq + f.swayPhase) * f.swayAmp;

      // Interactive cursor wind swirl
      if (this.pointer.active) {
        const dx = f.x - this.pointer.x;
        const dy = f.y - this.pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < gustRadius && dist > 1) {
          const factor = (1 - dist / gustRadius) * f.depth;
          f.vx += (this.pointer.vx * 1.4 + (dx / dist) * 28) * factor * dt * 8;
        }
      }

      f.vx *= Math.pow(0.18, dt || 0.016);
      f.x += (windBase * f.depth + sway + f.vx) * dt;
      f.y += f.vy * dt;

      if (f.y > h + 12) {
        f.y = -12;
        f.x = Math.random() * w;
        f.vx = 0;
      }
      if (f.x > w + 20) f.x = -20;
      if (f.x < -20) f.x = w + 20;

      const alpha = 0.32 + f.depth * 0.56;
      if (f.depth > 0.78) {
        // Soft bokeh foreground snowflake
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.45);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(232, 244, 255, ${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(232, 244, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 1.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(244, 250, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawLightning(dt: number, state: CanvasRenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    if (state.condition === 'thunderstorm' && !this.reducedMotion) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.triggerLightning();
        const interval =
          state.intensity === 'heavy'
            ? 2.2 + Math.random() * 3.0
            : state.intensity === 'moderate'
              ? 3.8 + Math.random() * 4.5
              : 5.5 + Math.random() * 5.5;
        this.lightningTimer = interval;
      }
    }

    // Full-sky ambient flash decay
    if (this.flashAlpha > 0.004) {
      ctx.fillStyle = `rgba(216, 232, 255, ${(this.flashAlpha * 0.38).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      this.flashAlpha *= Math.pow(0.008, dt || 0.016);
    } else {
      this.flashAlpha = 0;
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life += dt;
      const prog = bolt.life / bolt.maxLife;
      if (prog >= 1) {
        this.bolts.splice(i, 1);
        continue;
      }

      // Brief flicker curve
      const fade = (1 - prog) * (prog < 0.25 ? 1 : 0.72 + Math.sin(prog * 38) * 0.28);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const seg of bolt.segments) {
        // Outer electric glow
        ctx.strokeStyle = `rgba(147, 197, 253, ${(seg.alpha * fade * 0.45).toFixed(3)})`;
        ctx.lineWidth = seg.width * 3.6;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Bright core
        ctx.strokeStyle = `rgba(248, 252, 255, ${(seg.alpha * fade).toFixed(3)})`;
        ctx.lineWidth = seg.width;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
