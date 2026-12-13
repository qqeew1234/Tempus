import type { WeatherCondition, WeatherIntensity } from './skyPalette';
import type { WeatherSnapshot } from './weatherService';

export interface EffectiveWeather {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  cloudCover: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  precipitationMm: number;
  rainMm: number;
  snowfallCm: number;
}

export interface WeatherOverrideInput {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  windSpeedMs?: number;
  /** Test-panel cloud-cover slider (0..100); wins over the condition table. */
  cloudCover?: number;
}

const FALLBACK: EffectiveWeather = {
  condition: 'clear',
  intensity: 'light',
  cloudCover: 12,
  windSpeedMs: 2.0,
  windDirectionDeg: 220,
  precipitationMm: 0,
  rainMm: 0,
  snowfallCm: 0,
};

/** Synthesizes plausible atmosphere numbers for a test-panel weather override. */
function fromOverride(override: WeatherOverrideInput): EffectiveWeather {
  const { condition: cond, intensity } = override;
  const tableCover =
    cond === 'clear'
      ? 8
      : cond === 'cloudy'
        ? intensity === 'heavy'
          ? 92
          : intensity === 'moderate'
            ? 68
            : 42
        : cond === 'fog'
          ? 75
          : cond === 'thunderstorm'
            ? 96
            : 82;
  const cloudCover = Math.max(0, Math.min(100, override.cloudCover ?? tableCover));
  const defaultWindSpeedMs =
    cond === 'thunderstorm'
      ? 12.5
      : cond === 'rain'
        ? intensity === 'heavy'
          ? 8.5
          : 4.5
        : cond === 'snow'
          ? 3.2
          : 2.4;
  const windSpeedMs = override.windSpeedMs ?? defaultWindSpeedMs;
  const rainMm =
    cond === 'thunderstorm'
      ? intensity === 'heavy'
        ? 18.0
        : intensity === 'moderate'
          ? 10.5
          : 5.0
      : cond === 'rain'
        ? intensity === 'heavy'
          ? 9.2
          : intensity === 'moderate'
            ? 3.6
            : 0.8
        : 0;
  const snowfallCm =
    cond === 'snow'
      ? intensity === 'heavy'
        ? 4.2
        : intensity === 'moderate'
          ? 1.8
          : 0.5
      : 0;
  const precipitationMm = rainMm > 0 ? rainMm : snowfallCm > 0 ? snowfallCm * 1.2 : 0;
  return {
    condition: cond,
    intensity,
    cloudCover,
    windSpeedMs,
    windDirectionDeg: 225,
    precipitationMm,
    rainMm,
    snowfallCm,
  };
}

/**
 * Single source of truth for the weather the sky/HUD should render:
 * test override wins, then the latest live snapshot, then calm clear defaults.
 */
export function resolveEffectiveWeather(
  weather: WeatherSnapshot | null,
  override: WeatherOverrideInput | null,
): EffectiveWeather {
  if (override) return fromOverride(override);
  if (weather) {
    return {
      condition: weather.condition,
      intensity: weather.intensity,
      cloudCover: weather.cloudCover,
      windSpeedMs: weather.windSpeedMs,
      windDirectionDeg: weather.windDirectionDeg,
      precipitationMm: weather.precipitationMm,
      rainMm: weather.rainMm,
      snowfallCm: weather.snowfallCm,
    };
  }
  return { ...FALLBACK };
}
