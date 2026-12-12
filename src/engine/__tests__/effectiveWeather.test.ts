import { describe, expect, it } from 'vitest';
import { resolveEffectiveWeather } from '../effectiveWeather';
import type { WeatherSnapshot } from '../weatherService';

const liveWeather: WeatherSnapshot = {
  condition: 'rain',
  intensity: 'moderate',
  label: { ko: '비', en: 'Rain' },
  wmoCode: 63,
  temperatureC: 18,
  cloudCover: 70,
  windSpeedMs: 5,
  windDirectionDeg: 180,
  precipitationMm: 2,
  rainMm: 2,
  snowfallCm: 0,
  isDay: true,
  sunriseHour: 6.8,
  sunsetHour: 18.3,
  timeZone: 'Asia/Seoul',
  fetchedAt: new Date(),
};

describe('resolveEffectiveWeather', () => {
  it('falls back to calm clear defaults with no live weather or override', () => {
    expect(resolveEffectiveWeather(null, null)).toMatchObject({
      condition: 'clear',
      cloudCover: 12,
      windSpeedMs: 2,
      precipitationMm: 0,
    });
  });

  it('passes live weather through unchanged', () => {
    expect(resolveEffectiveWeather(liveWeather, null)).toMatchObject({
      condition: 'rain',
      intensity: 'moderate',
      cloudCover: 70,
      windSpeedMs: 5,
      windDirectionDeg: 180,
      rainMm: 2,
    });
  });

  it('override wins over live weather', () => {
    const eff = resolveEffectiveWeather(liveWeather, {
      condition: 'thunderstorm',
      intensity: 'heavy',
    });
    expect(eff.condition).toBe('thunderstorm');
    expect(eff.cloudCover).toBe(96);
    expect(eff.rainMm).toBe(18);
    expect(eff.windSpeedMs).toBe(12.5);
  });

  it('uses the override wind preset when provided', () => {
    const eff = resolveEffectiveWeather(liveWeather, {
      condition: 'rain',
      intensity: 'moderate',
      windSpeedMs: 16,
    });
    expect(eff.windSpeedMs).toBe(16);
  });

  it('derives precipitation from snow override', () => {
    const eff = resolveEffectiveWeather(null, { condition: 'snow', intensity: 'moderate' });
    expect(eff.snowfallCm).toBeCloseTo(1.8);
    expect(eff.precipitationMm).toBeCloseTo(1.8 * 1.2);
    expect(eff.rainMm).toBe(0);
  });
});
