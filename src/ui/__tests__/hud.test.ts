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
