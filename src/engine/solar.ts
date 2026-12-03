export interface LocalTimeParts {
  hour: number;
  minute: number;
  second: number;
  hourFloat: number;
  formattedHM: string;
  formattedS: string;
  formattedDate: { ko: string; en: string };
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

export function getLocalTimeParts(date: Date, timeZone: string): LocalTimeParts {
  let hour = date.getHours();
  let minute = date.getMinutes();
  let second = date.getSeconds();
  let tzAbbr = TZ_ABBR_MAP[timeZone] ?? '';

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }).formatToParts(date);

    for (const p of parts) {
      if (p.type === 'hour') hour = Number(p.value) % 24;
      if (p.type === 'minute') minute = Number(p.value);
      if (p.type === 'second') second = Number(p.value);
      if (p.type === 'timeZoneName' && !tzAbbr) tzAbbr = p.value;
    }
  } catch {
    // Fallback to local system clock if timezone string is invalid
  }

  const hourFloat = hour + minute / 60 + second / 3600;
  const formattedHM = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const formattedS = String(second).padStart(2, '0');

  let dateKo = '';
  let dateEn = '';
  try {
    dateKo = new Intl.DateTimeFormat('ko-KR', {
      timeZone,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(date);
    dateEn = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    dateKo = date.toLocaleDateString('ko-KR');
    dateEn = date.toLocaleDateString('en-US');
  }

  return {
    hour,
    minute,
    second,
    hourFloat,
    formattedHM,
    formattedS,
    formattedDate: { ko: dateKo, en: dateEn },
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

/**
 * Simplified NOAA solar elevation angle in degrees (-90..+90)
 * given UTC date, latitude (deg), and longitude (deg).
 */
export function getSolarElevationDeg(date: Date, lat: number, lon: number): number {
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

  return Math.asin(Math.max(-1, Math.min(1, sinElev))) / rad;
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
