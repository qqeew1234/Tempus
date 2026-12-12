import { afterEach, describe, expect, it, vi } from 'vitest';
import { interpolateSky } from '../../engine/skyPalette';
import { getLocalTimeParts } from '../../engine/solar';
import type { LocationInfo } from '../../engine/weatherService';
import { HudController, type HudUpdateInput } from '../hud';

class FakeElement {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  className = '';
  textContent = '';
  innerHTML = '';
  children: unknown[] = [];
  classList = {
    toggle: (_cls: string, _force?: boolean) => {},
  };

  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }

  addEventListener(_type: string, _fn: unknown): void {}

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
    expect(elements.get('hud-date-line')?.textContent).toBe(
      input.timeParts.formattedDate.ko,
    );
    expect(elements.get('sky-gradient')?.style.background).toBe(input.sky.gradientCss);
    expect(fakeDocument.body.dataset.skyTone).toBe(input.sky.tone);
    expect(fakeDocument.documentElement.lang).toBe('ko');

    // Weather line carries weather data only (location lives in the header).
    expect(elements.get('hud-weather-line')?.textContent).not.toContain('대한민국');
    expect(elements.get('hud-weather-line')?.textContent).toContain('동기화 중');

    // Phase ticks are labelled preview buttons for all 10 phases.
    const ticksHtml = elements.get('sky-phase-ticks')?.innerHTML ?? '';
    expect(ticksHtml).toContain('data-tick-idx="0"');
    expect(ticksHtml).toContain('data-tick-idx="9"');
    expect(ticksHtml).toContain('천문 박명');
    expect(ticksHtml).toContain('심야');
    expect(ticksHtml).toContain('<button');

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
});
