import { describe, expect, it } from 'vitest';
import { WindSystem } from '../three/windSystem';

describe('WindSystem', () => {
  it('smooths wind speed changes over a few seconds instead of jumping', () => {
    const wind = new WindSystem();
    const first = wind.update(0.05, 10, 225);
    expect(first.smoothedSpeed).toBeGreaterThan(0);
    expect(first.smoothedSpeed).toBeLessThan(2);

    let frame = first;
    for (let i = 0; i < 80; i++) frame = wind.update(0.05, 10, 225);
    expect(frame.smoothedSpeed).toBeGreaterThan(9);
  });

  it('integrates offsets/clocks monotonically without reversing jumps', () => {
    const wind = new WindSystem();
    let prevOffsetX = 0;
    let prevRain = 0;
    let prevWarp = 0;
    for (let t = 0; t < 8; t += 0.05) {
      const target = t < 4 ? 2 : 16;
      const frame = wind.update(0.05, target, 45);
      expect(frame.windOffset.x).toBeGreaterThanOrEqual(prevOffsetX);
      expect(frame.rainClock).toBeGreaterThanOrEqual(prevRain);
      expect(frame.warpClock).toBeGreaterThanOrEqual(prevWarp);
      // Per-step movement stays bounded by the integrated effective wind.
      expect(frame.windOffset.x - prevOffsetX).toBeLessThan(0.05);
      prevOffsetX = frame.windOffset.x;
      prevRain = frame.rainClock;
      prevWarp = frame.warpClock;
    }
    expect(prevOffsetX).toBeGreaterThan(0);
  });

  it('keeps gust in [0,1] and effective speed at or above the smoothed base', () => {
    const wind = new WindSystem();
    let sawGustPeak = false;
    for (let t = 0; t < 45; t += 0.05) {
      const frame = wind.update(0.1, 11, 180);
      expect(frame.gust).toBeGreaterThanOrEqual(0);
      expect(frame.gust).toBeLessThanOrEqual(1);
      expect(frame.effectiveSpeed).toBeGreaterThanOrEqual(frame.smoothedSpeed);
      expect(frame.effectiveSpeed).toBeLessThanOrEqual(frame.smoothedSpeed * 1.9 + 1e-9);
      expect(frame.visualSpeed).toBeLessThanOrEqual(Math.pow(0.5, 0.45) * 2.75 + 1e-9);
      if (frame.gust > 0.6) sawGustPeak = true;
    }
    expect(sawGustPeak).toBe(true);
  });
});
