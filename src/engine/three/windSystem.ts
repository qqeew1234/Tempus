import { Vector2 } from 'three';

/**
 * Central wind controller shared by every weather layer. The target wind
 * speed is smoothed over ~2-3s, a low-frequency gust combination modulates
 * it, and all shader clocks/offsets are *integrated* on the CPU
 * (`offset += speed * dt`) so changing wind speed never makes clouds,
 * rain or snow jump or run backwards.
 */
export interface WindFrame {
  /** Smoothed base wind (m/s). */
  smoothedSpeed: number;
  /** Gust coefficient 0..1 (intermittent peaks). */
  gust: number;
  /** smoothed * (1 + gust * 0.9) — the instantaneous felt wind. */
  effectiveSpeed: number;
  /** Accumulated wind offset in shader UV units (shared Vector2). */
  windOffset: Vector2;
  /** Accumulated cloud domain-warp clock. */
  warpClock: number;
  /** Accumulated rain fall clock (gust-weighted). */
  rainClock: number;
  /** Accumulated snow fall clock (slows as wind lays flakes sideways). */
  snowFallClock: number;
  /** Accumulated fog scroll clock. */
  fogClock: number;
  /** Non-linearly compressed visual speed (cloud drift), ratio-capped. */
  visualSpeed: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export class WindSystem {
  public readonly windOffset = new Vector2(0, 0);
  public warpClock = 0;
  public rainClock = 0;
  public snowFallClock = 0;
  public fogClock = 0;

  private smoothedSpeed = 0;
  private gustValue = 0;
  private gustClock = 0;
  private gustPhases = [Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2];

  public update(dtRaw: number, targetWindSpeedMs: number, windDirectionDeg: number): WindFrame {
    const dt = Math.min(0.05, Math.max(0, dtRaw));

    // Smooth acceleration toward the target over roughly 2-3 seconds.
    const k = 1 - Math.exp(-dt / 1.1);
    this.smoothedSpeed += (targetWindSpeedMs - this.smoothedSpeed) * k;

    // Gusts: low-frequency sines accumulated with a wind-scaled phase rate,
    // so stronger base wind means larger and more frequent gusts.
    const freqMul = 0.6 + Math.min(this.smoothedSpeed / 8, 1.4);
    this.gustClock += dt * freqMul;
    const [p0, p1, p2] = this.gustPhases;
    const raw =
      0.55 * Math.sin(this.gustClock * 0.45 + p0) +
      0.3 * Math.sin(this.gustClock * 0.9 + p1) +
      0.15 * Math.sin(this.gustClock * 1.9 + p2);
    this.gustValue = Math.pow(clamp01(raw * 0.5 + 0.5), 1.5);

    const effectiveSpeed = this.smoothedSpeed * (1 + this.gustValue * 0.9);

    // Visual drift speed is compressed (pow 0.45) and capped so storm winds
    // never look more than ~2.75x faster than a calm 0.5 m/s drift.
    const visualSpeed = Math.min(
      Math.pow(Math.max(effectiveSpeed, 0.01), 0.45),
      Math.pow(0.5, 0.45) * 2.75,
    );

    // Integrate the wind offset (never uTime * speed in the shader).
    const dirRad = (windDirectionDeg * Math.PI) / 180;
    const dirX = Math.sin(dirRad);
    const dirY = Math.cos(dirRad) * 0.35;
    this.windOffset.x += dirX * visualSpeed * dt * 0.0033;
    this.windOffset.y += dirY * visualSpeed * dt * 0.0033;

    this.warpClock += dt * (0.25 + visualSpeed * 0.4);
    const rainGust = this.gustValue * clamp01(this.smoothedSpeed / 6);
    this.rainClock += dt * (1 + rainGust * 0.55);
    this.snowFallClock += dt * (1 - clamp01(effectiveSpeed / 18) * 0.3);
    this.fogClock += dt * (1 + effectiveSpeed * 0.05);

    return {
      smoothedSpeed: this.smoothedSpeed,
      gust: this.gustValue,
      effectiveSpeed,
      windOffset: this.windOffset,
      warpClock: this.warpClock,
      rainClock: this.rainClock,
      snowFallClock: this.snowFallClock,
      fogClock: this.fogClock,
      visualSpeed,
    };
  }
}
