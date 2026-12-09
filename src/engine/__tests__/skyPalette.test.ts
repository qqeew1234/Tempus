import { describe, expect, it } from 'vitest';
import {
  SKY_KEYFRAMES,
  getAnchoredKeyframes,
  interpolateSky,
  relativeLuminance,
  rgbToHex,
} from '../skyPalette';

describe('skyPalette', () => {
  it('defines all 10 sky_hours keyframes with 4 RGB stops each', () => {
    expect(SKY_KEYFRAMES).toHaveLength(10);
    for (const kf of SKY_KEYFRAMES) {
      expect(kf.stops).toHaveLength(4);
    }
    expect(rgbToHex(SKY_KEYFRAMES[0].stops[0])).toBe('#0B1026');
    expect(rgbToHex(SKY_KEYFRAMES[4].stops[0])).toBe('#2D7FD3');
    expect(rgbToHex(SKY_KEYFRAMES[9].stops[3])).toBe('#22355E');
  });

  it('returns exact keyframe colors at exact keyframe timestamps', () => {
    const noon = interpolateSky(12 + 4 / 60);
    expect(noon.hexStops).toEqual(['#2D7FD3', '#5FA4E8', '#A9CFF3', '#E9F4FD']);
    expect(noon.phaseIndex).toBe(4);
    expect(noon.isDay).toBe(true);
    expect(noon.tone).toBe('light');

    const midnight = interpolateSky(23.5);
    expect(midnight.hexStops).toEqual(['#04060F', '#0A1024', '#14213F', '#22355E']);
    expect(midnight.phaseIndex).toBe(9);
    expect(midnight.isDay).toBe(false);
    expect(midnight.tone).toBe('dark');
  });

  it('smoothly wraps across midnight from 23:30 to 04:58', () => {
    const preMidnight = interpolateSky(23.9);
    const postMidnight = interpolateSky(0.1);
    expect(preMidnight.isDay).toBe(false);
    expect(postMidnight.isDay).toBe(false);
    // Color channels should be very close across the midnight boundary
    expect(Math.abs(preMidnight.stops[0][2] - postMidnight.stops[0][2])).toBeLessThanOrEqual(2);
  });

  it('keeps anchored keyframes strictly monotonic even at extreme latitudes', () => {
    // High-latitude winter (e.g., Reykjavik: sunrise 10:50, sunset 15:30)
    const winter = getAnchoredKeyframes(10.83, 15.5);
    for (let i = 1; i < winter.length; i++) {
      expect(winter[i].hour).toBeGreaterThan(winter[i - 1].hour);
    }
    // High-latitude summer (e.g., sunrise 03:00, sunset 22:30)
    const summer = getAnchoredKeyframes(3.0, 22.5);
    for (let i = 1; i < summer.length; i++) {
      expect(summer[i].hour).toBeGreaterThan(summer[i - 1].hour);
    }
  });

  it('applies weather atmosphere darkening for thunderstorm while preserving time identity', () => {
    const clearNoon = interpolateSky(12.067);
    const stormNoon = interpolateSky(12.067, SKY_KEYFRAMES, {
      condition: 'thunderstorm',
      intensity: 'heavy',
      cloudCover: 95,
    });
    expect(stormNoon.stops[0][2]).toBeLessThan(clearNoon.stops[0][2]);
    expect(stormNoon.tone).toBe('dark');
  });

  it('clamps rgbToHex channels and normalizes hours outside [0, 24)', () => {
    expect(rgbToHex([300, -5, 128])).toBe('#FF0080');
    expect(interpolateSky(-1).hexStops).toEqual(interpolateSky(23).hexStops);
    expect(interpolateSky(25).hexStops).toEqual(interpolateSky(1).hexStops);
  });

  it('computes relative luminance extremes', () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(relativeLuminance([255, 255, 255])).toBeGreaterThan(
      relativeLuminance([128, 128, 128]),
    );
  });

  it('returns default keyframe hours for invalid sunrise/sunset inputs', () => {
    const fallback = getAnchoredKeyframes(Number.NaN, 18);
    expect(fallback.map((k) => k.hour)).toEqual(SKY_KEYFRAMES.map((k) => k.hour));
    const inverted = getAnchoredKeyframes(18, 6);
    expect(inverted.map((k) => k.hour)).toEqual(SKY_KEYFRAMES.map((k) => k.hour));
  });
});
