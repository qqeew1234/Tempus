import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DynamicBrandLogo,
  buildTempusLogoSvg,
  logoDayProgress,
  resolveLogoTimeBand,
  resolveRingGradient,
  type DynamicLogoInput,
} from '../dynamicLogo';

const PALETTE = ['#151825', '#22233A', '#3A3552', '#564F63'] as const;

function input(overrides: Partial<DynamicLogoInput> = {}): DynamicLogoInput {
  return {
    hours: 12,
    minutes: 0,
    condition: 'clear',
    sunAltitudeDeg: 40,
    paletteStops: PALETTE,
    ...overrides,
  };
}

describe('buildTempusLogoSvg', () => {
  it('builds the three-layer 64x64 ring mark from the live palette', () => {
    const svg = buildTempusLogoSvg(input());
    expect(svg).toContain('viewBox="0 0 64 64"');
    expect(svg).toContain('<rect x="2" y="2" width="60" height="60" rx="16" fill="#151825"/>');
    expect(svg).toContain(
      '<circle cx="32" cy="32" r="19" fill="none" stroke="#3A3552" stroke-width="9"/>',
    );
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-dasharray="119.38"');
    expect(svg).toContain('transform="rotate(-90 32 32)"');
    // 12:00 is halfway through the day.
    expect(svg).toContain('stroke-dashoffset="59.69"');
    expect(svg).toContain('stop-color="#FDE047"');
    expect(svg).toContain('stop-color="#FB923C"');
  });

  it('keeps a minimum 2% progress tick just after midnight', () => {
    expect(logoDayProgress(0, 0)).toBe(0.02);
    expect(logoDayProgress(0, 1)).toBe(0.02);
    expect(logoDayProgress(12, 0)).toBe(0.5);
    const svg = buildTempusLogoSvg(input({ hours: 0, minutes: 0, sunAltitudeDeg: -30 }));
    expect(svg).toContain('stroke-dashoffset="116.99"');
    // Night + clear gradient.
    expect(svg).toContain('stop-color="#93C5FD"');
    expect(svg).toContain('stop-color="#E2E8F0"');
  });

  it('falls back to the default plate/track colors without a palette', () => {
    const svg = buildTempusLogoSvg({
      hours: 6,
      minutes: 30,
      condition: 'rain',
      sunAltitudeDeg: 0,
    });
    expect(svg).toContain('fill="#151825"');
    expect(svg).toContain('stroke="#3A3552"');
    // Twilight + rain gradient.
    expect(svg).toContain('stop-color="#60A5FA"');
    expect(svg).toContain('stop-color="#4F46E5"');
  });
});

describe('logo time band & gradient mapping', () => {
  it('splits bands at solar altitude +6 / -6', () => {
    expect(resolveLogoTimeBand(6.01)).toBe('day');
    expect(resolveLogoTimeBand(6)).toBe('twilight');
    expect(resolveLogoTimeBand(0)).toBe('twilight');
    expect(resolveLogoTimeBand(-6)).toBe('twilight');
    expect(resolveLogoTimeBand(-6.01)).toBe('night');
  });

  it('maps every weather condition to its spec gradient per band', () => {
    expect(resolveRingGradient('clear', 'day')).toEqual(['#FDE047', '#FB923C']);
    expect(resolveRingGradient('clear', 'twilight')).toEqual(['#F59E84', '#C084FC']);
    expect(resolveRingGradient('clear', 'night')).toEqual(['#93C5FD', '#E2E8F0']);
    // 'cloudy' in app terms is the spec's 'clouds' row.
    expect(resolveRingGradient('cloudy', 'day')).toEqual(['#CBD5E1', '#64748B']);
    expect(resolveRingGradient('cloudy', 'twilight')).toEqual(['#D8B4FE', '#94A3B8']);
    expect(resolveRingGradient('cloudy', 'night')).toEqual(['#94A3B8', '#475569']);
    expect(resolveRingGradient('fog', 'twilight')).toEqual(['#CBD5E1', '#64748B']);
    expect(resolveRingGradient('rain', 'night')).toEqual(['#38BDF8', '#1D4ED8']);
    expect(resolveRingGradient('snow', 'day')).toEqual(['#FFFFFF', '#BAE6FD']);
    expect(resolveRingGradient('thunderstorm', 'day')).toEqual(['#FACC15', '#7C3AED']);
    expect(resolveRingGradient('thunderstorm', 'night')).toEqual(['#FDE047', '#4C1D95']);
  });
});

describe('DynamicBrandLogo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function installFakeDom() {
    const slot = { innerHTML: '' };
    const link = { href: '' };
    vi.stubGlobal('document', {
      querySelector: () => link,
      createElement: () => ({ setAttribute: () => {} }),
      head: { appendChild: () => {} },
    });
    return { slot: slot as unknown as HTMLElement, link };
  }

  it('syncs header + favicon and only rebuilds when the key changes', () => {
    const { slot, link } = installFakeDom();
    const logo = new DynamicBrandLogo(slot);

    expect(logo.update(input())).toBe(true);
    expect(slot.innerHTML).toContain('viewBox="0 0 64 64"');
    expect(link.href).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(link.href.split(',')[1])).toBe(slot.innerHTML);

    // Same minute / weather / band / background: no DOM churn.
    expect(logo.update(input())).toBe(false);

    // Weather-test override (same minute, new condition) rebuilds immediately.
    expect(logo.update(input({ condition: 'rain' }))).toBe(true);
    expect(decodeURIComponent(link.href.split(',')[1])).toContain('#38BDF8');

    // Minute rollover rebuilds.
    expect(logo.update(input({ condition: 'rain', minutes: 1 }))).toBe(true);

    // Coming back to live weather in the same minute rebuilds again.
    expect(logo.update(input({ minutes: 1 }))).toBe(true);
    expect(decodeURIComponent(link.href.split(',')[1])).toContain('#FDE047');
  });
});
