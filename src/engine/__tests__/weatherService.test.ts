import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectIpOrDefaultLocation,
  fetchLiveWeather,
  formatPlaceName,
  mapWmoCode,
} from '../weatherService';

describe('weatherService.mapWmoCode', () => {
  it('maps clear and cloudy WMO codes accurately', () => {
    expect(mapWmoCode(0).condition).toBe('clear');
    expect(mapWmoCode(2).condition).toBe('cloudy');
    expect(mapWmoCode(3)).toMatchObject({ condition: 'cloudy', intensity: 'heavy' });
  });

  it('maps fog codes accurately', () => {
    expect(mapWmoCode(45).condition).toBe('fog');
    expect(mapWmoCode(48)).toMatchObject({ condition: 'fog', intensity: 'heavy' });
  });

  it('maps drizzle, rain, and shower codes accurately', () => {
    expect(mapWmoCode(51)).toMatchObject({ condition: 'rain', intensity: 'light' });
    expect(mapWmoCode(63)).toMatchObject({ condition: 'rain', intensity: 'moderate' });
    expect(mapWmoCode(65)).toMatchObject({ condition: 'rain', intensity: 'heavy' });
    expect(mapWmoCode(82)).toMatchObject({ condition: 'rain', intensity: 'heavy' });
  });

  it('maps snow codes accurately', () => {
    expect(mapWmoCode(71)).toMatchObject({ condition: 'snow', intensity: 'light' });
    expect(mapWmoCode(75)).toMatchObject({ condition: 'snow', intensity: 'heavy' });
    expect(mapWmoCode(86)).toMatchObject({ condition: 'snow', intensity: 'heavy' });
  });

  it('maps thunderstorm codes accurately', () => {
    expect(mapWmoCode(95).condition).toBe('thunderstorm');
    expect(mapWmoCode(99)).toMatchObject({ condition: 'thunderstorm', intensity: 'heavy' });
  });
});

describe('weatherService.formatPlaceName', () => {
  it('combines distinct city and locality names', () => {
    expect(formatPlaceName('서울특별시', '강남구', '서울')).toBe('서울특별시 강남구');
  });

  it('avoids duplicate names when city and locality match or overlap', () => {
    expect(formatPlaceName('파주시', '파주시', '경기도')).toBe('파주시');
    expect(formatPlaceName('Seoul', 'Seoul', 'Seoul')).toBe('Seoul');
    expect(formatPlaceName('서울특별시 강남구', '강남구', '서울')).toBe('서울특별시 강남구');
  });

  it('falls back to subdivision when city and locality are empty', () => {
    expect(formatPlaceName('', '', '경기도')).toBe('경기도');
    expect(formatPlaceName(null, null, null)).toBeNull();
  });
});

describe('weatherService.fetchLiveWeather', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps a successful Open-Meteo payload, parsing sunrise/sunset hours', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          timezone: 'Asia/Seoul',
          current: {
            temperature_2m: 21.4,
            weather_code: 63,
            cloud_cover: 55,
            wind_speed_10m: 3.1,
            wind_direction_10m: 140,
            precipitation: 0.4,
            rain: 0.4,
            snowfall: 0,
            is_day: 1,
          },
          daily: { sunrise: ['2026-12-04T06:47'], sunset: ['2026-12-04T18:22'] },
        }),
      })),
    );

    const snap = await fetchLiveWeather(37.5665, 126.978);
    expect(snap.condition).toBe('rain');
    expect(snap.intensity).toBe('moderate');
    expect(snap.temperatureC).toBeCloseTo(21.4);
    expect(snap.sunriseHour).toBeCloseTo(6 + 47 / 60, 5);
    expect(snap.sunsetHour).toBeCloseTo(18 + 22 / 60, 5);
    expect(snap.timeZone).toBe('Asia/Seoul');
    expect(snap.isDay).toBe(true);
  });

  it('falls back safely when numeric fields are NaN/missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          current: { temperature_2m: Number.NaN, weather_code: 0 },
          daily: {},
        }),
      })),
    );

    const snap = await fetchLiveWeather(37.5665, 126.978, 'Asia/Tokyo');
    expect(snap.temperatureC).toBe(15);
    expect(snap.sunriseHour).toBeCloseTo(6.78, 5);
    expect(snap.timeZone).toBe('Asia/Tokyo');
  });

  it('throws on HTTP failure and on out-of-range coordinates', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
    );
    await expect(fetchLiveWeather(37.5665, 126.978)).rejects.toThrow('503');
    await expect(fetchLiveWeather(999, 126.978)).rejects.toThrow(RangeError);
    await expect(fetchLiveWeather(Number.NaN, 126.978)).rejects.toThrow(RangeError);
  });
});

describe('weatherService.detectIpOrDefaultLocation reverseGeocode validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('encodes coordinates rounded to 6 decimals when calling reverse-geocode', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('get.geojs.io')) {
        return {
          ok: true,
          json: async () => ({
            latitude: 37.56651234,
            longitude: 126.97801234,
            city: 'Seoul',
            country: 'KR',
            timezone: 'Asia/Seoul',
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ city: '서울', countryName: '대한민국' }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    await detectIpOrDefaultLocation();
    const geoCalls = fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.includes('api.bigdatacloud.net'));
    expect(geoCalls).toHaveLength(2);
    for (const url of geoCalls) {
      expect(url).toContain('latitude=37.566512');
      expect(url).toContain('longitude=126.978012');
    }
  });

  it('skips reverse-geocode when IP coordinates are out of range', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        latitude: 120,
        longitude: -200,
        city: 'Fallback City',
        country: 'XX',
        timezone: 'UTC',
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const loc = await detectIpOrDefaultLocation();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loc.name.en).toBe('Fallback City');
  });
});
