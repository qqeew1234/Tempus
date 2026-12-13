export type RGB = readonly [number, number, number];

export type WeatherCondition =
  | 'clear'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'thunderstorm';

export type WeatherIntensity = 'light' | 'moderate' | 'heavy';

export interface SkyKeyframe {
  readonly id: string;
  readonly index: number;
  readonly hour: number;
  readonly name: {
    readonly en: string;
    readonly ko: string;
  };
  readonly stops: readonly [RGB, RGB, RGB, RGB];
}

export interface WeatherAtmosphereMod {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  cloudCover: number; // 0..100
}

export interface InterpolatedSky {
  stops: [RGB, RGB, RGB, RGB];
  hexStops: [string, string, string, string];
  gradientCss: string;
  phaseIndex: number;
  phaseName: { en: string; ko: string };
  isDay: boolean;
  tone: 'light' | 'dark';
  lightRgb: RGB;
}

export const SKY_KEYFRAMES: readonly SkyKeyframe[] = [
  {
    id: 'sky-0458',
    index: 0,
    hour: 4 + 58 / 60,
    name: { en: 'Astronomical Dawn', ko: '천문 박명' },
    stops: [
      [11, 16, 38],
      [27, 35, 80],
      [58, 63, 122],
      [110, 90, 147],
    ],
  },
  {
    id: 'sky-0612',
    index: 1,
    hour: 6 + 12 / 60,
    name: { en: 'Blue Hour', ko: '블루 아워' },
    stops: [
      [30, 42, 90],
      [62, 90, 154],
      [143, 166, 207],
      [215, 195, 211],
    ],
  },
  {
    id: 'sky-0647',
    index: 2,
    hour: 6 + 47 / 60,
    name: { en: 'First Light', ko: '여명 · 일출' },
    stops: [
      [75, 94, 156],
      [165, 140, 184],
      [242, 167, 160],
      [255, 211, 165],
    ],
  },
  {
    id: 'sky-0830',
    index: 3,
    hour: 8.5,
    name: { en: 'Morning Haze', ko: '아침 안개' },
    stops: [
      [143, 184, 224],
      [191, 214, 236],
      [232, 238, 243],
      [247, 239, 226],
    ],
  },
  {
    id: 'sky-1204',
    index: 4,
    hour: 12 + 4 / 60,
    name: { en: 'High Noon', ko: '정오' },
    stops: [
      [45, 127, 211],
      [95, 164, 232],
      [169, 207, 243],
      [233, 244, 253],
    ],
  },
  {
    id: 'sky-1540',
    index: 5,
    hour: 15 + 40 / 60,
    name: { en: 'Afternoon Gold', ko: '오후의 빛' },
    stops: [
      [111, 163, 216],
      [185, 201, 217],
      [235, 215, 177],
      [246, 197, 138],
    ],
  },
  {
    id: 'sky-1755',
    index: 6,
    hour: 17 + 55 / 60,
    name: { en: 'Golden Hour', ko: '골든 아워' },
    stops: [
      [242, 193, 78],
      [242, 154, 74],
      [232, 100, 76],
      [166, 61, 85],
    ],
  },
  {
    id: 'sky-1822',
    index: 7,
    hour: 18 + 22 / 60,
    name: { en: 'Sunset Fire', ko: '노을 · 일몰' },
    stops: [
      [43, 27, 74],
      [138, 47, 94],
      [232, 85, 74],
      [255, 180, 94],
    ],
  },
  {
    id: 'sky-1848',
    index: 8,
    hour: 18 + 48 / 60,
    name: { en: 'Dusk Violet', ko: '황혼' },
    stops: [
      [20, 27, 61],
      [61, 44, 107],
      [140, 79, 142],
      [229, 138, 134],
    ],
  },
  {
    id: 'sky-2330',
    index: 9,
    hour: 23.5,
    name: { en: 'Midnight', ko: '심야' },
    stops: [
      [4, 6, 15],
      [10, 16, 36],
      [20, 33, 63],
      [34, 53, 94],
    ],
  },
] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

export function rgbToHex(rgb: RGB): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`.toUpperCase();
}

export function relativeLuminance(rgb: RGB): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

/**
 * Anchors keyframe timestamps around the location's real sunrise (index 2: First Light)
 * and sunset (index 7: Sunset Fire), while guaranteeing strict monotonic ordering in [0, 24).
 */
export function getAnchoredKeyframes(
  sunriseHour?: number,
  sunsetHour?: number,
): SkyKeyframe[] {
  if (
    typeof sunriseHour !== 'number' ||
    typeof sunsetHour !== 'number' ||
    !Number.isFinite(sunriseHour) ||
    !Number.isFinite(sunsetHour) ||
    sunsetHour <= sunriseHour + 2
  ) {
    return SKY_KEYFRAMES.map((k) => ({ ...k }));
  }

  const sr = clamp(sunriseHour, 2.5, 11.0);
  const ss = clamp(sunsetHour, Math.max(sr + 3.0, 13.0), 22.5);
  const dayLen = ss - sr;
  const solarNoon = (sr + ss) / 2;

  const rawHours = [
    Math.max(0.5, sr - 1.8),             // 0: Astronomical Dawn
    Math.max(1.0, sr - 0.6),             // 1: Blue Hour
    sr,                                   // 2: First Light (Sunrise)
    sr + dayLen * 0.15,                   // 3: Morning Haze
    solarNoon,                            // 4: High Noon
    sr + dayLen * 0.77,                   // 5: Afternoon Gold
    Math.max(solarNoon + 0.8, ss - 0.45), // 6: Golden Hour
    ss,                                   // 7: Sunset Fire (Sunset)
    Math.min(23.1, ss + 0.45),            // 8: Dusk Violet
    Math.min(23.85, Math.max(22.5, ss + 2.8)), // 9: Midnight
  ];

  // Enforce strict monotonicity with minimum 0.25h gap
  const minGap = 0.25;
  for (let i = 1; i < rawHours.length; i++) {
    if (rawHours[i] <= rawHours[i - 1] + minGap) {
      rawHours[i] = rawHours[i - 1] + minGap;
    }
  }
  // If pushed past 23.85, compress backwards
  if (rawHours[rawHours.length - 1] > 23.85) {
    rawHours[rawHours.length - 1] = 23.85;
    for (let i = rawHours.length - 2; i >= 0; i--) {
      if (rawHours[i] >= rawHours[i + 1] - minGap) {
        rawHours[i] = Math.max(0.1, rawHours[i + 1] - minGap);
      }
    }
  }

  return SKY_KEYFRAMES.map((kf, i) => ({
    ...kf,
    hour: rawHours[i],
  }));
}

/**
 * Overcast factor (0..1) for a condition/intensity/cloud-cover combination:
 * how much the sky should grey out and the sun/moon should be occluded.
 * Shared by the palette tint, the sky/cloud shaders and the rain slate.
 */
export function overcastFor(
  condition: WeatherCondition,
  intensity: WeatherIntensity,
  cloudCover: number,
): number {
  const cover = clamp(cloudCover / 100, 0, 1);
  const byIntensity = (light: number, moderate: number, heavy: number) =>
    intensity === 'heavy' ? heavy : intensity === 'moderate' ? moderate : light;
  switch (condition) {
    case 'clear':
      // Driven purely by the cloud-cover slider (default cover stays ~0).
      return clamp((cover - 0.15) / 0.85, 0, 1) * 0.85;
    case 'cloudy':
      return clamp(Math.max(byIntensity(0.25, 0.55, 0.85), cover), 0, 1);
    case 'fog':
      return clamp(Math.max(byIntensity(0.65, 0.75, 0.85), cover * 0.9), 0, 1);
    case 'rain':
    case 'snow':
      return clamp(Math.max(byIntensity(0.6, 0.8, 0.95), cover), 0, 1);
    case 'thunderstorm':
      return clamp(Math.max(byIntensity(0.9, 0.95, 1.0), cover), 0, 1);
  }
}

/** Daytime overcast slate targets per stop (zenith → horizon). */
const OVERCAST_SLATE: readonly RGB[] = [
  [71, 85, 105],
  [100, 116, 139],
  [148, 163, 184],
  [203, 213, 225],
];
const OVERCAST_WEIGHTS = [0.92, 0.88, 0.8, 0.72] as const;

function applyWeatherTint(stops: [RGB, RGB, RGB, RGB], mod?: WeatherAtmosphereMod): [RGB, RGB, RGB, RGB] {
  if (!mod || mod.condition === 'clear') {
    if (!mod || mod.cloudCover < 15) return stops;
  }

  const intensityScale = mod.intensity === 'heavy' ? 1.0 : mod.intensity === 'moderate' ? 0.72 : 0.45;
  let desaturate = 0;
  let darken = 0;
  let tint: RGB = [110, 124, 142];
  let tintWeight = 0;

  switch (mod.condition) {
    case 'clear': {
      const c = clamp((mod.cloudCover - 30) / 70, 0, 1);
      desaturate = c * 0.14;
      darken = c * 0.05;
      break;
    }
    case 'cloudy': {
      const c = clamp(mod.cloudCover / 100, 0.35, 1);
      desaturate = 0.22 * c;
      darken = 0.1 * c;
      tint = [132, 144, 160];
      tintWeight = 0.14 * c;
      break;
    }
    case 'fog': {
      desaturate = 0.45 * intensityScale;
      darken = 0.06 * intensityScale;
      tint = [184, 194, 204];
      tintWeight = 0.26 * intensityScale;
      break;
    }
    case 'rain': {
      desaturate = 0.42 * intensityScale;
      darken = 0.22 * intensityScale;
      tint = [62, 78, 98];
      tintWeight = 0.24 * intensityScale;
      break;
    }
    case 'snow': {
      desaturate = 0.36 * intensityScale;
      darken = 0.08 * intensityScale;
      tint = [176, 192, 212];
      tintWeight = 0.2 * intensityScale;
      break;
    }
    case 'thunderstorm': {
      desaturate = 0.55 * intensityScale;
      darken = 0.42 * intensityScale;
      tint = [24, 32, 52];
      tintWeight = 0.38 * intensityScale;
      break;
    }
  }

  const oc = overcastFor(mod.condition, mod.intensity, mod.cloudCover);
  const tinted = stops.map((rgb) => {
    const gray = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    let r = lerp(rgb[0], gray, desaturate);
    let g = lerp(rgb[1], gray, desaturate);
    let b = lerp(rgb[2], gray, desaturate);

    r = lerp(r, tint[0], tintWeight);
    g = lerp(g, tint[1], tintWeight);
    b = lerp(b, tint[2], tintWeight);

    const mul = 1 - darken;
    return [
      clamp(Math.round(r * mul), 0, 255),
      clamp(Math.round(g * mul), 0, 255),
      clamp(Math.round(b * mul), 0, 255),
    ] as RGB;
  }) as [RGB, RGB, RGB, RGB];

  if (oc <= 0.001) return tinted;
  // Grey the whole ramp toward the overcast slate. Targets scale with the
  // ramp's overall dayness (brightest stop) so a daytime ramp keeps the
  // full slate range (dark zenith → pale horizon) while night ramps stay
  // proportionally dim instead of washing out.
  const maxLum = Math.max(
    ...tinted.map((rgb) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]),
  );
  const dayness = clamp(maxLum / 180, 0, 1);
  const nightScale = 0.3 + 0.7 * dayness;
  return tinted.map((rgb, i) => {
    const slate = OVERCAST_SLATE[i] ?? tint;
    const w = oc * (OVERCAST_WEIGHTS[i] ?? 0.8);
    return [
      clamp(Math.round(lerp(rgb[0], slate[0] * nightScale, w)), 0, 255),
      clamp(Math.round(lerp(rgb[1], slate[1] * nightScale, w)), 0, 255),
      clamp(Math.round(lerp(rgb[2], slate[2] * nightScale, w)), 0, 255),
    ] as RGB;
  }) as [RGB, RGB, RGB, RGB];
}

export function interpolateSky(
  hourFloat: number,
  keyframes: readonly SkyKeyframe[] = SKY_KEYFRAMES,
  weatherMod?: WeatherAtmosphereMod,
): InterpolatedSky {
  const h = ((hourFloat % 24) + 24) % 24;
  const n = keyframes.length;

  let prevIdx = n - 1;
  let nextIdx = 0;

  for (let i = 0; i < n; i++) {
    const curr = keyframes[i];
    const next = keyframes[(i + 1) % n];
    if (i < n - 1) {
      if (h >= curr.hour && h < next.hour) {
        prevIdx = i;
        nextIdx = i + 1;
        break;
      }
    } else {
      // Midnight wrap segment: keyframes[n-1].hour -> keyframes[0].hour + 24
      if (h >= curr.hour || h < next.hour) {
        prevIdx = i;
        nextIdx = 0;
        break;
      }
    }
  }

  const prev = keyframes[prevIdx];
  const next = keyframes[nextIdx];

  const span = nextIdx === 0 ? 24 - prev.hour + next.hour : next.hour - prev.hour;
  const elapsed =
    nextIdx === 0
      ? h >= prev.hour
        ? h - prev.hour
        : 24 - prev.hour + h
      : h - prev.hour;
  const t = span > 0 ? clamp(elapsed / span, 0, 1) : 0;

  const baseStops: [RGB, RGB, RGB, RGB] = [
    lerpRgb(prev.stops[0], next.stops[0], t),
    lerpRgb(prev.stops[1], next.stops[1], t),
    lerpRgb(prev.stops[2], next.stops[2], t),
    lerpRgb(prev.stops[3], next.stops[3], t),
  ];

  const stops = applyWeatherTint(baseStops, weatherMod);
  const hexStops: [string, string, string, string] = [
    rgbToHex(stops[0]),
    rgbToHex(stops[1]),
    rgbToHex(stops[2]),
    rgbToHex(stops[3]),
  ];

  const gradientCss = `linear-gradient(180deg, ${hexStops[0]} 0%, ${hexStops[1]} 33%, ${hexStops[2]} 67%, ${hexStops[3]} 100%)`;

  // Nearest phase for display label & 10-tick indicator
  const phaseKf = t < 0.5 ? prev : next;

  // Daytime is roughly between First Light (index 2) and Sunset Fire (index 7)
  const sunriseH = keyframes[2]?.hour ?? 6.78;
  const sunsetH = keyframes[7]?.hour ?? 18.37;
  const isDay = h >= sunriseH && h < sunsetH;

  // Determine HUD ink tone from weighted luminance of middle/lower stops
  const avgLum =
    relativeLuminance(stops[0]) * 0.2 +
    relativeLuminance(stops[1]) * 0.3 +
    relativeLuminance(stops[2]) * 0.3 +
    relativeLuminance(stops[3]) * 0.2;
  // Overcast ramps sit in the mid-luminance band; bias toward dark ink so
  // text over the pale horizon slate stays readable.
  const ocTone = weatherMod
    ? overcastFor(weatherMod.condition, weatherMod.intensity, weatherMod.cloudCover)
    : 0;
  const tone: 'light' | 'dark' = avgLum > 0.34 - ocTone * 0.12 ? 'light' : 'dark';

  const lightRgb: RGB = isDay
    ? [255, 244, 214]
    : [186, 212, 255];

  return {
    stops,
    hexStops,
    gradientCss,
    phaseIndex: phaseKf.index,
    phaseName: phaseKf.name,
    isDay,
    tone,
    lightRgb,
  };
}
