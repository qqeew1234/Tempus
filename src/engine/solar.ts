export interface LocalTimeParts {
  hour: number;
  minute: number;
  second: number;
  hourFloat: number;
  formattedHM: string;
  formattedS: string;
  formattedDate: { ko: string; en: string };
  /** Editorial dashboard meta date, e.g. `2026. 12. 12 SAT`. */
  metaDate: string;
  tzAbbr: string;
}

const TZ_ABBR_MAP: Record<string, string> = {
  'Asia/Seoul': 'KST',
  'Asia/Tokyo': 'JST',
  'Asia/Singapore': 'SGT',
  'Australia/Sydney': 'AEDT',
  'Asia/Dubai': 'GST',
  'Africa/Cairo': 'EET',
  'Europe/London': 'GMT',
  'Europe/Paris': 'CET',
  'Atlantic/Reykjavik': 'GMT',
  'America/New_York': 'EST',
  'America/Los_Angeles': 'PST',
  'America/Sao_Paulo': 'BRT',
  UTC: 'UTC',
};

interface TzFormatters {
  time: Intl.DateTimeFormat;
  dateKo: Intl.DateTimeFormat;
  dateEn: Intl.DateTimeFormat;
  meta: Intl.DateTimeFormat;
}

const WEEKDAY_SHORT_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

// Intl.DateTimeFormat construction is expensive and this runs every animation
// frame, so cache one formatter set per IANA time zone.
const formatterCache = new Map<string, TzFormatters>();

function getFormatters(timeZone: string): TzFormatters | null {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  try {
    const formatters: TzFormatters = {
      time: new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZoneName: 'short',
      }),
      dateKo: new Intl.DateTimeFormat('ko-KR', {
        timeZone,
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      }),
      dateEn: new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      meta: new Intl.DateTimeFormat('en-GB', {
        timeZone,
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    };
    formatterCache.set(timeZone, formatters);
    return formatters;
  } catch {
    return null;
  }
}

export function getLocalTimeParts(date: Date, timeZone: string): LocalTimeParts {
  let hour = date.getHours();
  let minute = date.getMinutes();
  let second = date.getSeconds();
  let tzAbbr = TZ_ABBR_MAP[timeZone] ?? '';
  let dateKo = '';
  let dateEn = '';
  let metaDate = '';

  const formatters = getFormatters(timeZone);
  if (formatters) {
    for (const part of formatters.time.formatToParts(date)) {
      if (part.type === 'hour') hour = Number(part.value) % 24;
      if (part.type === 'minute') minute = Number(part.value);
      if (part.type === 'second') second = Number(part.value);
      if (part.type === 'timeZoneName' && !tzAbbr) tzAbbr = part.value;
    }
    dateKo = formatters.dateKo.format(date);
    dateEn = formatters.dateEn.format(date);
    let metaYear = '';
    let metaMonth = '';
    let metaDay = '';
    let metaWeekday = '';
    for (const part of formatters.meta.formatToParts(date)) {
      if (part.type === 'year') metaYear = part.value;
      else if (part.type === 'month') metaMonth = part.value;
      else if (part.type === 'day') metaDay = part.value;
      else if (part.type === 'weekday') metaWeekday = part.value;
    }
    metaDate = `${metaYear}. ${metaMonth}. ${metaDay} ${metaWeekday.toUpperCase()}`;
  } else {
    // Fallback to local system clock/date if timezone string is invalid
    dateKo = date.toLocaleDateString('ko-KR');
    dateEn = date.toLocaleDateString('en-US');
    const pad = (n: number) => String(n).padStart(2, '0');
    metaDate = `${date.getFullYear()}. ${pad(date.getMonth() + 1)}. ${pad(date.getDate())} ${WEEKDAY_SHORT_EN[date.getDay()]}`;
  }

  const hourFloat = hour + minute / 60 + second / 3600;
  const formattedHM = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const formattedS = String(second).padStart(2, '0');

  return {
    hour,
    minute,
    second,
    hourFloat,
    formattedHM,
    formattedS,
    formattedDate: { ko: dateKo, en: dateEn },
    metaDate,
    tzAbbr,
  };
}

export function formatHourToHM(hourFloat: number): string {
  const wrapped = ((hourFloat % 24) + 24) % 24;
  const totalMin = Math.round(wrapped * 60) % (24 * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface SolarAngles {
  declRad: number;
  hourAngleRad: number;
  latRad: number;
  elevRad: number;
}

function computeSolarAngles(date: Date, lat: number, lon: number): SolarAngles {
  const rad = Math.PI / 180;
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000);
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;

  // Fractional year in radians
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // True solar time (minutes)
  const trueSolarTime = (((utcHours * 60 + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  const hourAngleDeg = trueSolarTime / 4 - 180;
  const hourAngleRad = hourAngleDeg * rad;
  const latRad = lat * rad;

  const sinElev =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngleRad);

  return {
    declRad: decl,
    hourAngleRad,
    latRad,
    elevRad: Math.asin(Math.max(-1, Math.min(1, sinElev))),
  };
}

/**
 * Simplified NOAA solar elevation angle in degrees (-90..+90)
 * given UTC date, latitude (deg), and longitude (deg).
 */
export function getSolarElevationDeg(date: Date, lat: number, lon: number): number {
  return computeSolarAngles(date, lat, lon).elevRad / (Math.PI / 180);
}

/**
 * Solar azimuth in degrees clockwise from north (0=N, 90=E, 180=S, 270=W),
 * using the same simplified NOAA model as the elevation calculation.
 */
export function getSolarAzimuthDeg(date: Date, lat: number, lon: number): number {
  const { declRad, hourAngleRad, latRad, elevRad } = computeSolarAngles(date, lat, lon);
  const cosAz =
    (Math.sin(declRad) - Math.sin(elevRad) * Math.sin(latRad)) /
    (Math.cos(elevRad) * Math.cos(latRad));
  const azimuthFromNorth = Math.acos(Math.max(-1, Math.min(1, cosAz))) / (Math.PI / 180);
  // Morning sun is east of south (<180°), afternoon/evening mirrors west.
  return hourAngleRad > 0 ? 360 - azimuthFromNorth : azimuthFromNorth;
}

const SYNODIC_DAYS = 29.530588853;
/** Known new moon reference: 2000-01-06 18:14 UTC. */
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14);

/** Lunar phase as a fraction of the synodic cycle (0 = new, 0.5 = full). */
export function getMoonPhase(date: Date): number {
  const days = (date.getTime() - NEW_MOON_EPOCH_MS) / 86_400_000;
  const age = ((days % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS;
  return age / SYNODIC_DAYS;
}

/**
 * Approximate sun altitude for a display hour (used when previewing a
 * phase-tick sky, where the real solar elevation no longer applies).
 * Peaks near `peakAltDeg` at midday and dips below the horizon at night.
 */
export function estimateSunAltitudeDeg(
  hourFloat: number,
  sunriseHour: number,
  sunsetHour: number,
  peakAltDeg = 62,
): number {
  const { isSun, progress } = getCelestialProgress(hourFloat, sunriseHour, sunsetHour);
  if (isSun) return Math.sin(progress * Math.PI) * peakAltDeg;
  return -(10 + Math.sin(progress * Math.PI) * 42);
}

export function getCelestialProgress(
  hourFloat: number,
  sunriseHour = 6.78,
  sunsetHour = 18.37,
): { isSun: boolean; progress: number } {
  const h = ((hourFloat % 24) + 24) % 24;
  if (h >= sunriseHour && h <= sunsetHour) {
    const span = Math.max(1, sunsetHour - sunriseHour);
    return {
      isSun: true,
      progress: Math.max(0, Math.min(1, (h - sunriseHour) / span)),
    };
  }

  const nightSpan = Math.max(1, 24 - (sunsetHour - sunriseHour));
  const nightElapsed = h > sunsetHour ? h - sunsetHour : 24 - sunsetHour + h;
  return {
    isSun: false,
    progress: Math.max(0, Math.min(1, nightElapsed / nightSpan)),
  };
}
