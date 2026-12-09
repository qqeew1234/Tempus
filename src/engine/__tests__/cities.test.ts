import { describe, expect, it } from 'vitest';
import { DEFAULT_CITY, WORLD_CITIES } from '../cities';

describe('cities presets', () => {
  it('has unique ids and valid coordinates for every preset', () => {
    const ids = WORLD_CITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const city of WORLD_CITIES) {
      expect(city.lat).toBeGreaterThanOrEqual(-90);
      expect(city.lat).toBeLessThanOrEqual(90);
      expect(city.lon).toBeGreaterThanOrEqual(-180);
      expect(city.lon).toBeLessThanOrEqual(180);
      expect(city.name.ko.trim()).not.toBe('');
      expect(city.name.en.trim()).not.toBe('');
      expect(city.country.ko.trim()).not.toBe('');
      expect(city.country.en.trim()).not.toBe('');
    }
  });

  it('uses only valid IANA time zones', () => {
    for (const city of WORLD_CITIES) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: city.timeZone })).not.toThrow();
    }
  });

  it('defaults to Seoul', () => {
    expect(DEFAULT_CITY.id).toBe('seoul');
    expect(DEFAULT_CITY).toBe(WORLD_CITIES[0]);
  });
});
