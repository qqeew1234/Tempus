import { describe, expect, it } from 'vitest';
import {
  formatHourToHM,
  getCelestialProgress,
  estimateSunAltitudeDeg,
  getLocalTimeParts,
  getMoonPhase,
  getSolarAzimuthDeg,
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
    expect(seoul.metaDate).toBe('2026. 12. 03 THU');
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

  it('computes solar azimuth sweeping east -> south -> west (Seoul)', () => {
    const morning = new Date('2026-06-21T00:00:00Z'); // 09:00 KST
    const noon = new Date('2026-06-21T03:00:00Z'); // 12:00 KST
    const evening = new Date('2026-06-21T06:00:00Z'); // 15:00 KST
    const azMorning = getSolarAzimuthDeg(morning, 37.5665, 126.978);
    const azNoon = getSolarAzimuthDeg(noon, 37.5665, 126.978);
    const azEvening = getSolarAzimuthDeg(evening, 37.5665, 126.978);
    expect(azNoon).toBeGreaterThan(150);
    expect(azNoon).toBeLessThan(210);
    expect(azMorning).toBeLessThan(azNoon);
    expect(azEvening).toBeGreaterThan(azNoon);
    for (const az of [azMorning, azNoon, azEvening]) {
      expect(az).toBeGreaterThanOrEqual(0);
      expect(az).toBeLessThan(360);
    }
  });

  it('computes lunar phase (new ~0, full ~0.5)', () => {
    const newMoon = getMoonPhase(new Date('2026-02-17T12:00:00Z'));
    expect(Math.min(newMoon, 1 - newMoon)).toBeLessThan(0.04);
    const fullMoon = getMoonPhase(new Date('2026-01-03T10:00:00Z'));
    expect(Math.abs(fullMoon - 0.5)).toBeLessThan(0.04);
  });

  it('estimates preview sun altitude from the display hour', () => {
    expect(estimateSunAltitudeDeg(6.78, 6.78, 18.37)).toBeCloseTo(0, 1);
    expect(estimateSunAltitudeDeg(12.5, 6.78, 18.37)).toBeGreaterThan(55);
    expect(estimateSunAltitudeDeg(0, 6.78, 18.37)).toBeLessThan(-25);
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
