import type { WeatherCondition } from '../engine/skyPalette';

/**
 * Dynamic 12-hour clock ring brand mark, shared by the header logo and the
 * tab favicon so both always render the identical SVG. Three bold layers
 * only (background plate, fixed translucent track, progress ring) so it
 * stays legible at 16px: the progress ring sweeps the current 12-hour clock
 * position and its gradient follows the live weather condition and solar
 * time band.
 */

export type LogoTimeBand = 'day' | 'twilight' | 'night';

export interface DynamicLogoInput {
  hours: number;
  minutes: number;
  /** Effective condition (weather-test overrides included). */
  condition: WeatherCondition;
  sunAltitudeDeg: number;
  /** Live sky palette hex stops; [0] is the plate (the track is fixed). */
  paletteStops?: readonly string[];
}

export const LOGO_DEFAULT_BACKGROUND = '#151825';
/** Fixed track so the empty arc stays distinct from the plate in any sky. */
export const LOGO_TRACK_COLOR = 'rgba(255, 255, 255, 0.12)';

const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ≈ 119.38
const GRADIENT_ID = 'tempus-ring-gradient';

type RingWeather = 'clear' | 'clouds' | 'fog' | 'rain' | 'snow' | 'thunderstorm';

const RING_GRADIENTS: Record<RingWeather, Record<LogoTimeBand, readonly [string, string]>> = {
  clear: {
    day: ['#FDE047', '#FB923C'],
    twilight: ['#F59E84', '#C084FC'],
    night: ['#93C5FD', '#E2E8F0'],
  },
  clouds: {
    day: ['#CBD5E1', '#64748B'],
    twilight: ['#D8B4FE', '#94A3B8'],
    night: ['#CBD5E1', '#64748B'],
  },
  fog: {
    day: ['#E2E8F0', '#94A3B8'],
    twilight: ['#CBD5E1', '#64748B'],
    night: ['#E2E8F0', '#94A3B8'],
  },
  rain: {
    day: ['#38BDF8', '#2563EB'],
    twilight: ['#60A5FA', '#4F46E5'],
    night: ['#38BDF8', '#1D4ED8'],
  },
  snow: {
    day: ['#FFFFFF', '#BAE6FD'],
    twilight: ['#F8FAFC', '#C7D2FE'],
    night: ['#FFFFFF', '#93C5FD'],
  },
  thunderstorm: {
    day: ['#FACC15', '#7C3AED'],
    twilight: ['#FDE047', '#6D28D9'],
    night: ['#FDE047', '#4C1D95'],
  },
};

export function resolveLogoTimeBand(sunAltitudeDeg: number): LogoTimeBand {
  if (sunAltitudeDeg > 6) return 'day';
  if (sunAltitudeDeg < -6) return 'night';
  return 'twilight';
}

export function resolveRingGradient(
  condition: WeatherCondition,
  band: LogoTimeBand,
): readonly [string, string] {
  const weather: RingWeather = condition === 'cloudy' ? 'clouds' : condition;
  return RING_GRADIENTS[weather][band];
}

/**
 * Fraction of the 12-hour clock elapsed. Exactly 12:00/00:00 renders the
 * full ring; other times keep a 3% floor so the tick is always visible.
 * (21:16 → 9:16 → (9×60+16)/720 ≈ 77%, just past the 9 o'clock mark.)
 */
export function logoClockProgress(hours: number, minutes: number): number {
  const minutesIn12h = (hours % 12) * 60 + minutes;
  return minutesIn12h === 0 ? 1 : Math.max(0.03, minutesIn12h / 720);
}

export interface BuildLogoOptions {
  /**
   * Include the dark rounded plate behind the ring. The tab favicon keeps
   * it for legibility on light browser chrome; the header mark omits it so
   * only the track + progress ring render over the sky.
   */
  withBackground?: boolean;
}

export function buildTempusLogoSvg(
  input: DynamicLogoInput,
  options: BuildLogoOptions = {},
): string {
  const withBackground = options.withBackground ?? true;
  const background = input.paletteStops?.[0] ?? LOGO_DEFAULT_BACKGROUND;
  const track = LOGO_TRACK_COLOR;
  const [gradientStart, gradientEnd] = resolveRingGradient(
    input.condition,
    resolveLogoTimeBand(input.sunAltitudeDeg),
  );
  const progress = logoClockProgress(input.hours, input.minutes);
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const plate = withBackground
    ? `<rect x="2" y="2" width="60" height="60" rx="16" fill="${background}"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="${GRADIENT_ID}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gradientStart}"/><stop offset="100%" stop-color="${gradientEnd}"/></linearGradient></defs>${plate}<circle cx="32" cy="32" r="19" fill="none" stroke="${track}" stroke-width="9"/><circle cx="32" cy="32" r="19" fill="none" stroke="url(#${GRADIENT_ID})" stroke-width="9" stroke-linecap="round" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 32 32)"/></svg>`;
}

/**
 * Keeps the header mark and `<link rel="icon">` in sync with the live
 * time/weather/sky state. The DOM is only touched when the
 * `HH:MM | condition | time band | background` key actually changes, so the
 * per-second HUD loop never rewrites the favicon within the same minute.
 */
export class DynamicBrandLogo {
  private lastKey: string | null = null;

  constructor(private headerSlot: HTMLElement | null) {}

  /** Returns true when the logo was rebuilt and written to the DOM. */
  public update(input: DynamicLogoInput): boolean {
    const band = resolveLogoTimeBand(input.sunAltitudeDeg);
    const background = input.paletteStops?.[0] ?? LOGO_DEFAULT_BACKGROUND;
    const key = [
      `${String(input.hours).padStart(2, '0')}:${String(input.minutes).padStart(2, '0')}`,
      input.condition,
      band,
      background,
    ].join('|');
    if (key === this.lastKey) return false;
    this.lastKey = key;

    // Header mark: transparent plate-less ring over the sky. Favicon:
    // same ring on the dark rounded plate for light browser chrome.
    if (this.headerSlot) {
      this.headerSlot.innerHTML = buildTempusLogoSvg(input, { withBackground: false });
    }
    const faviconSvg = buildTempusLogoSvg(input, { withBackground: true });

    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'icon');
      link.setAttribute('type', 'image/svg+xml');
      document.head.appendChild(link);
    }
    link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faviconSvg)}`;
    return true;
  }
}
