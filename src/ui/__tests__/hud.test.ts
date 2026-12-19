import { afterEach, describe, expect, it, vi } from 'vitest';
import { interpolateSky } from '../../engine/skyPalette';
import { getLocalTimeParts } from '../../engine/solar';
import type { LocationInfo } from '../../engine/weatherService';
import { I18N } from '../i18n';
import { HudController, type HudUpdateInput } from '../hud';

class FakeElement {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  className = '';
  textContent = '';
  innerHTML = '';
  children: unknown[] = [];
  listeners: Record<string, Array<(e: unknown) => void>> = {};
  classList = {
    toggle: (_cls: string, _force?: boolean) => {},
  };

  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }

  addEventListener(type: string, fn: (e: unknown) => void): void {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }

  dispatchClick(target: unknown): void {
    for (const fn of this.listeners.click ?? []) fn({ target });
  }

  querySelector(_sel: string): FakeElement | null {
    return null;
  }

  replaceChildren(...nodes: unknown[]): void {
    this.children = nodes;
    this.textContent = nodes
      .map((n) => (n instanceof FakeElement ? n.textContent : ''))
      .join('');
  }

  querySelectorAll(): FakeElement[] {
    return [];
  }
}

const SEOUL: LocationInfo = {
  id: 'seoul',
  isCurrentLocation: true,
  source: 'default',
  name: { ko: '서울', en: 'Seoul' },
  country: { ko: '대한민국', en: 'South Korea' },
  lat: 37.5665,
  lon: 126.978,
  timeZone: 'Asia/Seoul',
};

function installFakeDocument() {
  const elements = new Map<string, FakeElement>();
  const getElementById = vi.fn((id: string): FakeElement | null => {
    if (!elements.has(id)) elements.set(id, new FakeElement());
    return elements.get(id) ?? null;
  });

  const fakeDocument = {
    documentElement: { lang: '' },
    body: { dataset: {} as Record<string, string> },
    title: '',
    getElementById,
    createElement: () => new FakeElement(),
  };
  vi.stubGlobal('document', fakeDocument);
  return { elements, getElementById, fakeDocument };
}

function makeInput(): HudUpdateInput {
  const now = new Date();
  return {
    lang: 'ko',
    location: SEOUL,
    timeParts: getLocalTimeParts(now, SEOUL.timeZone),
    solarElevationDeg: 42,
    sky: interpolateSky(12),
    weather: null,
    weatherFailed: false,
    effectiveCondition: 'clear',
    effectiveWindSpeedMs: 1.2,
    effectivePrecip: { precipitationMm: 0, rainMm: 0, snowfallCm: 0 },
    isTestMode: false,
  };
}

describe('HudController', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('updates the HUD without recursing in the element cache (regression: stack overflow froze the clock at 00:00)', () => {
    const { elements, getElementById, fakeDocument } = installFakeDocument();
    const hud = new HudController();
    const input = makeInput();

    expect(() => hud.update(input)).not.toThrow();

    expect(elements.get('hud-clock-hm')?.textContent).toBe(input.timeParts.formattedHM);
    expect(elements.get('hud-clock-s')?.textContent).toBe(input.timeParts.formattedS);
    expect(elements.get('hud-meta-line')?.textContent).toBe(
      `${input.timeParts.metaDate} · 정오`,
    );
    expect(elements.get('sky-gradient')?.style.background).toBe(input.sky.gradientCss);
    expect(fakeDocument.body.dataset.skyTone).toBe(input.sky.tone);
    expect(fakeDocument.documentElement.lang).toBe('ko');

    // Mini grid carries weather data only (location lives in the header),
    // with dash placeholders while no snapshot is loaded yet.
    const gridHtml = elements.get('hud-weather-grid')?.innerHTML ?? '';
    expect(gridHtml).not.toContain('대한민국');
    expect(gridHtml).toContain('기온');
    expect(gridHtml).toContain('상태');
    expect(gridHtml).toContain('바람');
    expect(gridHtml).toContain('일출 / 일몰');
    expect(gridHtml).not.toContain('강수');

    // Swatches are click-to-copy buttons carrying their HEX value.
    const swatchesHtml = elements.get('hud-swatches')?.innerHTML ?? '';
    expect(swatchesHtml).toContain('<button');
    expect(swatchesHtml).toContain('data-hex="#');

    // Second update reuses the cache instead of re-scanning the DOM.
    const clockLookupsBefore = getElementById.mock.calls.filter(
      ([id]) => id === 'hud-clock-hm',
    ).length;
    expect(() => hud.update(input)).not.toThrow();
    const clockLookupsAfter = getElementById.mock.calls.filter(
      ([id]) => id === 'hud-clock-hm',
    ).length;
    expect(clockLookupsAfter).toBe(clockLookupsBefore);
  });

  it('adds the precip column only while precipitation is falling', () => {
    const { elements } = installFakeDocument();
    const hud = new HudController();
    const base = makeInput();
    const weather = {
      condition: 'rain' as const,
      intensity: 'moderate' as const,
      label: { ko: '비', en: 'Rain' },
      wmoCode: 61,
      temperatureC: 7.4,
      cloudCover: 80,
      windSpeedMs: 2.34,
      windDirectionDeg: 180,
      precipitationMm: 2.4,
      rainMm: 2.4,
      snowfallCm: 0,
      isDay: false,
      sunriseHour: 6.78,
      sunsetHour: 18.37,
      timeZone: 'Asia/Seoul',
      fetchedAt: new Date(),
    };

    hud.update({ ...base, weather, effectivePrecip: { precipitationMm: 2.4, rainMm: 2.4, snowfallCm: 0 } });
    const rainy = elements.get('hud-weather-grid')?.innerHTML ?? '';
    expect(rainy).toContain('강수');
    expect(rainy).toContain('2.4 mm/h');
    expect(rainy).toContain('7°C');

    hud.update({ ...base, weather, effectivePrecip: { precipitationMm: 0, rainMm: 0, snowfallCm: 0 } });
    const dry = elements.get('hud-weather-grid')?.innerHTML ?? '';
    expect(dry).not.toContain('강수');
  });

  it('shows loading, initial error, live, and stale-error states on #hud-sync-label', () => {
    const { elements } = installFakeDocument();
    const hud = new HudController();
    const base = makeInput();
    const fetchedAt = new Date(2026, 11, 19, 9, 5);
    const weather = {
      condition: 'clear' as const,
      intensity: 'light' as const,
      label: { ko: '맑음', en: 'Clear' },
      wmoCode: 0,
      temperatureC: 10,
      cloudCover: 0,
      windSpeedMs: 1,
      windDirectionDeg: 0,
      precipitationMm: 0,
      rainMm: 0,
      snowfallCm: 0,
      isDay: true,
      sunriseHour: 7,
      sunsetHour: 17,
      timeZone: 'Asia/Seoul',
      fetchedAt,
    };

    hud.update({ ...base, weather: null, weatherFailed: false });
    const syncLabel = elements.get('hud-sync-label');
    expect(syncLabel?.textContent).toBe(I18N.ko.loadingWeather);
    expect(syncLabel?.dataset.state).toBe('loading');

    hud.update({ ...base, weather: null, weatherFailed: true });
    expect(syncLabel?.textContent).toBe(I18N.ko.weatherError);
    expect(syncLabel?.dataset.state).toBe('error');

    hud.update({ ...base, weather, weatherFailed: false });
    expect(syncLabel?.textContent).toBe(I18N.ko.syncLive('09:05'));
    expect(syncLabel?.dataset.state).toBeUndefined();

    hud.update({ ...base, weather, weatherFailed: true });
    expect(syncLabel?.textContent).toBe(`${I18N.ko.syncLive('09:05')} · !`);
    expect(syncLabel?.dataset.state).toBe('error');
  });

  it('sets swatch copied feedback only when navigator.clipboard.writeText resolves', async () => {
    const { elements } = installFakeDocument();
    const hud = new HudController();
    hud.update(makeInput());

    const label = new FakeElement();
    label.textContent = '#112233';
    const btn = new FakeElement();
    btn.dataset.hex = '#112233';
    btn.querySelector = () => label;
    const clickTarget = { closest: () => btn };
    const swatches = elements.get('hud-swatches');

    // Clipboard unavailable
    vi.stubGlobal('navigator', {});
    swatches?.dispatchClick(clickTarget);
    await Promise.resolve();
    expect(btn.dataset.copied).toBeUndefined();
    expect(label.textContent).toBe('#112233');

    // Clipboard rejected
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) },
    });
    swatches?.dispatchClick(clickTarget);
    await Promise.resolve();
    await Promise.resolve();
    expect(btn.dataset.copied).toBeUndefined();
    expect(label.textContent).toBe('#112233');

    // Clipboard resolved
    vi.stubGlobal('window', {
      setTimeout: vi.fn(() => 1),
      clearTimeout: vi.fn(),
    });
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn(() => Promise.resolve()) },
    });
    swatches?.dispatchClick(clickTarget);
    await Promise.resolve();
    await Promise.resolve();
    expect(btn.dataset.copied).toBe('true');
    expect(label.textContent).toBe(I18N.ko.copiedLabel);
  });
});
