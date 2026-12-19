import type { WeatherCondition, WeatherIntensity } from './skyPalette';
import { DEFAULT_CITY, type CityPreset } from './cities';

export interface LocationInfo {
  id: string;
  isCurrentLocation: boolean;
  source?: 'gps' | 'ip' | 'default';
  name: { ko: string; en: string };
  country: { ko: string; en: string };
  lat: number;
  lon: number;
  timeZone: string;
}

export interface WmoMapping {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  label: { ko: string; en: string };
}

export interface WeatherSnapshot {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  label: { ko: string; en: string };
  wmoCode: number;
  temperatureC: number;
  cloudCover: number; // 0..100
  windSpeedMs: number;
  windDirectionDeg: number;
  precipitationMm: number;
  rainMm: number;
  snowfallCm: number;
  isDay: boolean;
  sunriseHour: number;
  sunsetHour: number;
  timeZone: string;
  fetchedAt: Date;
}

export function mapWmoCode(code: number): WmoMapping {
  if (code === 0) {
    return { condition: 'clear', intensity: 'light', label: { ko: '맑음', en: 'Clear' } };
  }
  if (code === 1) {
    return { condition: 'clear', intensity: 'light', label: { ko: '대체로 맑음', en: 'Mainly Clear' } };
  }
  if (code === 2) {
    return { condition: 'cloudy', intensity: 'light', label: { ko: '구름 조금', en: 'Partly Cloudy' } };
  }
  if (code === 3) {
    return { condition: 'cloudy', intensity: 'heavy', label: { ko: '흐림', en: 'Overcast' } };
  }
  if (code === 45 || code === 48) {
    return {
      condition: 'fog',
      intensity: code === 48 ? 'heavy' : 'moderate',
      label: { ko: '안개', en: 'Fog' },
    };
  }
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
    const intensity: WeatherIntensity =
      code === 51 || code === 56 ? 'light' : code === 55 || code === 57 ? 'heavy' : 'moderate';
    return { condition: 'rain', intensity, label: { ko: '이슬비', en: 'Drizzle' } };
  }
  if (code === 61 || code === 63 || code === 65 || code === 66 || code === 67) {
    const intensity: WeatherIntensity =
      code === 61 || code === 66 ? 'light' : code === 65 || code === 67 ? 'heavy' : 'moderate';
    return { condition: 'rain', intensity, label: { ko: '비', en: 'Rain' } };
  }
  if (code === 71 || code === 73 || code === 75 || code === 77) {
    const intensity: WeatherIntensity =
      code === 71 || code === 77 ? 'light' : code === 75 ? 'heavy' : 'moderate';
    return { condition: 'snow', intensity, label: { ko: '눈', en: 'Snow' } };
  }
  if (code === 80 || code === 81 || code === 82) {
    const intensity: WeatherIntensity =
      code === 80 ? 'light' : code === 82 ? 'heavy' : 'moderate';
    return { condition: 'rain', intensity, label: { ko: '소나기', en: 'Rain Showers' } };
  }
  if (code === 85 || code === 86) {
    return {
      condition: 'snow',
      intensity: code === 86 ? 'heavy' : 'moderate',
      label: { ko: '눈 소나기', en: 'Snow Showers' },
    };
  }
  if (code === 95 || code === 96 || code === 99) {
    return {
      condition: 'thunderstorm',
      intensity: code === 99 ? 'heavy' : 'moderate',
      label: { ko: '천둥 · 번개', en: 'Thunderstorm' },
    };
  }

  return { condition: 'clear', intensity: 'light', label: { ko: '맑음', en: 'Clear' } };
}

/** Fetch with an abort timeout so a hung third-party API can never stall location/weather sync. */
async function fetchWithTimeout(url: string, timeoutMs = 8_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function locationFromCity(
  city: CityPreset,
  options?: { source?: LocationInfo['source']; isCurrentLocation?: boolean },
): LocationInfo {
  return {
    id: city.id,
    isCurrentLocation: options?.isCurrentLocation ?? false,
    source: options?.source ?? 'default',
    name: { ...city.name },
    country: { ...city.country },
    lat: city.lat,
    lon: city.lon,
    timeZone: city.timeZone,
  };
}

function parseIsoHour(iso?: string): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) + Number(match[2]) / 60;
}

export function formatPlaceName(
  city?: string | null,
  locality?: string | null,
  subdivision?: string | null,
): string | null {
  const c = city?.trim() || '';
  const l = locality?.trim() || '';
  const s = subdivision?.trim() || '';

  if (c && l && c !== l) {
    if (c.includes(l)) return c;
    if (l.includes(c)) return l;
    return `${c} ${l}`;
  }
  return c || l || s || null;
}

async function reverseGeocode(
  lat: number,
  lon: number,
): Promise<{ name: { ko: string; en: string }; country: { ko: string; en: string } } | null> {
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lon) ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  const encodedLat = encodeURIComponent(lat.toFixed(6));
  const encodedLon = encodeURIComponent(lon.toFixed(6));
  try {
    const [koRes, enRes] = await Promise.all([
      fetchWithTimeout(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodedLat}&longitude=${encodedLon}&localityLanguage=ko`,
      ),
      fetchWithTimeout(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodedLat}&longitude=${encodedLon}&localityLanguage=en`,
      ),
    ]);
    const koData = koRes.ok ? await koRes.json() : null;
    const enData = enRes.ok ? await enRes.json() : null;

    const koName = formatPlaceName(
      koData?.city,
      koData?.locality,
      koData?.principalSubdivision,
    );
    const enName = formatPlaceName(
      enData?.city,
      enData?.locality,
      enData?.principalSubdivision,
    );
    const koCountry = typeof koData?.countryName === 'string' ? koData.countryName.trim() : '';
    const enCountry = typeof enData?.countryName === 'string' ? enData.countryName.trim() : '';

    if (koName || enName || koCountry || enCountry) {
      return {
        name: {
          ko: koName || enName || '현재 위치',
          en: enName || koName || 'Current Location',
        },
        country: {
          ko: koCountry || enCountry || '',
          en: enCountry || koCountry || '',
        },
      };
    }
  } catch {
    // Ignore reverse geocode errors
  }
  return null;
}

function getCurrentPositionOnce(
  options: PositionOptions,
): Promise<{ pos: GeolocationPosition | null; denied: boolean }> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ pos, denied: false }),
      (err) => resolve({ pos: null, denied: err.code === 1 }),
      options,
    );
  });
}

export async function requestPreciseGeolocation(): Promise<LocationInfo | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return null;
  }

  const browserTz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_CITY.timeZone;

  let { pos, denied } = await getCurrentPositionOnce({
    enableHighAccuracy: true,
    timeout: 30_000,
    maximumAge: 0,
  });

  if (!pos && !denied) {
    const fallback = await getCurrentPositionOnce({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 0,
    });
    pos = fallback.pos;
  }

  if (!pos) return null;

  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;
  const geo = await reverseGeocode(lat, lon);

  return {
    id: 'current',
    isCurrentLocation: true,
    source: 'gps',
    name: geo?.name ?? { ko: '현재 위치', en: 'Current Location' },
    country: geo?.country ?? { ko: '', en: '' },
    lat,
    lon,
    timeZone: browserTz,
  };
}

export async function detectIpOrDefaultLocation(): Promise<LocationInfo> {
  const browserTz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_CITY.timeZone;

  try {
    const res = await fetchWithTimeout('https://get.geojs.io/v1/ip/geo.json');
    if (res.ok) {
      const data = await res.json();
      const lat = Number(data.latitude);
      const lon = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const geo = await reverseGeocode(lat, lon);
        return {
          id: 'current',
          isCurrentLocation: true,
          source: 'ip',
          name: geo?.name ?? {
            ko: data.city || '현재 위치',
            en: data.city || 'Current Location',
          },
          country: geo?.country ?? {
            ko: data.country || '',
            en: data.country || '',
          },
          lat,
          lon,
          timeZone: data.timezone || browserTz,
        };
      }
    }
  } catch {
    // Ignore IP fallback failure
  }

  return locationFromCity(DEFAULT_CITY, { source: 'default', isCurrentLocation: true });
}

export function watchGeolocationPermission(onGranted: () => void): void {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return;
  }
  navigator.permissions
    .query({ name: 'geolocation' as PermissionName })
    .then((status) => {
      status.addEventListener('change', () => {
        if (status.state === 'granted') {
          onGranted();
        }
      });
    })
    .catch(() => {
      // Permissions API not supported for geolocation
    });
}

export async function fetchLiveWeather(
  lat: number,
  lon: number,
  fallbackTimeZone = DEFAULT_CITY.timeZone,
): Promise<WeatherSnapshot> {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new RangeError(`Invalid coordinates: lat=${lat}, lon=${lon}`);
  }
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lat.toFixed(4))}` +
    `&longitude=${encodeURIComponent(lon.toFixed(4))}` +
    `&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation,rain,snowfall,is_day` +
    `&daily=sunrise,sunset` +
    `&wind_speed_unit=ms` +
    `&timezone=auto` +
    `&forecast_days=1`;

  const res = await fetchWithTimeout(url, 10_000);
  if (!res.ok) {
    throw new Error(`Open-Meteo request failed: ${res.status}`);
  }
  const data = await res.json();
  const cur = data.current ?? {};
  const wmoCode = Math.trunc(numOr(cur.weather_code, 0));
  const mapped = mapWmoCode(wmoCode);

  const sunriseHour = parseIsoHour(data.daily?.sunrise?.[0]) ?? 6.78;
  const sunsetHour = parseIsoHour(data.daily?.sunset?.[0]) ?? 18.37;

  return {
    condition: mapped.condition,
    intensity: mapped.intensity,
    label: mapped.label,
    wmoCode,
    temperatureC: numOr(cur.temperature_2m, 15),
    cloudCover: numOr(cur.cloud_cover, 0),
    windSpeedMs: numOr(cur.wind_speed_10m, 2),
    windDirectionDeg: numOr(cur.wind_direction_10m, 220),
    precipitationMm: numOr(cur.precipitation, 0),
    rainMm: numOr(cur.rain, 0),
    snowfallCm: numOr(cur.snowfall, 0),
    isDay: cur.is_day === 1,
    sunriseHour,
    sunsetHour,
    timeZone: typeof data.timezone === 'string' && data.timezone ? data.timezone : fallbackTimeZone,
    fetchedAt: new Date(),
  };
}
