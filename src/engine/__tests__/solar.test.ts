import { describe, expect, it } from 'vitest';
import {
  formatHourToHM,
  getCelestialProgress,
  getLocalTimeParts,
  getSolarElevationDeg,
} from '../solar';

describe('solar utilities', () => {
  it('formats fractional hours into HH:MM accurately', () => {
    expect(formatHourToHM(6 + 47 / 60)).toBe('06:47');
    expect(formatHourToHM(18 + 22 / 60)).toBe('18:22');
    expect(formatHourToHM(0)).toBe('00:00');
    expect(formatHourToHM(23.999)).toBe('00:00');
  });

  it('formats local date and weekday for the given IANA timezone', () => {
    const sample = new Date('2026-12-03T11:00:00Z'); // 20:00 KST on Thu Dec 3, 2026
    const seoul = getLocalTimeParts(sample, 'Asia/Seoul');
    expect(seoul.formattedHM).toBe('20:00');
    expect(seoul.formattedDate.ko).toContain('2026');
    expect(seoul.formattedDate.ko).toContain('12월');
    expect(seoul.formattedDate.ko).toContain('3일');
    expect(seoul.formattedDate.ko).toContain('목요일');
    expect(seoul.formattedDate.en).toContain('2026');
    expect(seoul.formattedDate.en).toContain('Dec');
  });

  it('falls back to the system clock for an invalid time zone', () => {
    const sample = new Date('2026-12-03T11:00:00Z');
    expect(() => getLocalTimeParts(sample, 'Not/AZone')).not.toThrow();
    expect(getLocalTimeParts(sample, 'Not/AZone').formattedHM).toMatch(/^\d{2}:\d{2}$/);
  });

  it('computes a high solar elevation at summer noon and a negative one at midnight (Seoul)', () => {
    const noonKst = new Date('2026-06-21T03:00:00Z'); // 12:00 KST
    const midnightKst = new Date('2026-06-21T15:00:00Z'); // 00:00 KST next day
    expect(getSolarElevationDeg(noonKst, 37.5665, 126.978)).toBeGreaterThan(40);
    expect(getSolarElevationDeg(midnightKst, 37.5665, 126.978)).toBeLessThan(0);
  });

  it('tracks sun/moon progress within [0, 1] across the whole day', () => {
    expect(getCelestialProgress(12, 6.78, 18.37).isSun).toBe(true);
    expect(getCelestialProgress(12, 6.78, 18.37).progress).toBeCloseTo(0.45, 1);
    expect(getCelestialProgress(0, 6.78, 18.37).isSun).toBe(false);
    for (let h = 0; h < 24; h += 0.5) {
      const { progress } = getCelestialProgress(h, 6.78, 18.37);
      expect(progress).toBeGreaterThanOrEqual(0);
      expect(progress).toBeLessThanOrEqual(1);
    }
  });
});
