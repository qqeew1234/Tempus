import type { InterpolatedSky, WeatherCondition } from '../engine/skyPalette';
import { formatHourToHM, type LocalTimeParts } from '../engine/solar';
import type { LocationInfo, WeatherSnapshot } from '../engine/weatherService';
import { I18N, type Lang } from './i18n';

export interface HudUpdateInput {
  lang: Lang;
  location: LocationInfo;
  timeParts: LocalTimeParts;
  solarElevationDeg: number;
  sky: InterpolatedSky;
  weather: WeatherSnapshot | null;
  weatherFailed: boolean;
  effectiveCondition: WeatherCondition;
  effectiveWindSpeedMs: number;
  effectivePrecip: {
    precipitationMm: number;
    rainMm: number;
    snowfallCm: number;
  };
  isTestMode: boolean;
}

const STOP_LABELS = ['0%', '33%', '67%', '100%'] as const;

export class HudController {
  private lastTone: 'light' | 'dark' | null = null;
  private lastPhaseIndex = -1;
  private lastHexKey = '';
  private lastWeatherKey = '';
  private ticksInitialized = false;
  private elCache = new Map<string, HTMLElement | null>();

  /** Static HUD elements are resolved once instead of scanning the DOM per update. */
  private el(id: string): HTMLElement | null {
    if (!this.elCache.has(id)) {
      this.elCache.set(id, document.getElementById(id));
    }
    return this.elCache.get(id) ?? null;
  }

  public update(input: HudUpdateInput): void {
    const pack = I18N[input.lang];
    document.documentElement.lang = input.lang;
    document.title = pack.docTitle;

    // 1. Sky Gradient & Adaptive Ink Tone
    const gradEl = this.el('sky-gradient');
    if (gradEl) {
      gradEl.style.background = input.sky.gradientCss;
    }

    if (this.lastTone !== input.sky.tone) {
      this.lastTone = input.sky.tone;
      document.body.dataset.skyTone = input.sky.tone;
    }

    // 2. Top Dock Location & Language Buttons
    const countryName = input.location.country[input.lang]?.trim() || '';
    const cityName = input.location.name[input.lang]?.trim() || '';
    const fullLocation =
      countryName && cityName && !cityName.includes(countryName)
        ? `${countryName} · ${cityName}`
        : cityName || countryName;

    this.setText('hud-location-name', fullLocation);
    this.setText('weather-test-toggle-label', pack.testToggleLabel);

    const pulseEl = this.el('live-pulse-bars');
    if (pulseEl) {
      pulseEl.dataset.tone = input.isTestMode ? 'test' : 'live';
    }

    const koBtn = this.el('lang-ko-btn');
    const enBtn = this.el('lang-en-btn');
    if (koBtn) {
      koBtn.dataset.active = input.lang === 'ko' ? 'true' : 'false';
      koBtn.setAttribute('aria-pressed', String(input.lang === 'ko'));
    }
    if (enBtn) {
      enBtn.dataset.active = input.lang === 'en' ? 'true' : 'false';
      enBtn.setAttribute('aria-pressed', String(input.lang === 'en'));
    }

    // 3. Central Minimal Focal Readout
    const phaseNum = String(input.sky.phaseIndex + 1).padStart(2, '0');
    this.setText('hud-phase-index', `${phaseNum}/10`);

    const elevRounded = Math.round(input.solarElevationDeg);
    const elevSign = elevRounded >= 0 ? '+' : '';
    const sunriseStr = formatHourToHM(input.weather?.sunriseHour ?? 6.78);
    const sunsetStr = formatHourToHM(input.weather?.sunsetHour ?? 18.37);
    this.setText(
      'hud-solar-elev',
      `${pack.solarElevationLabel} ${elevSign}${elevRounded}° · ${pack.sunriseLabel} ${sunriseStr} · ${pack.sunsetLabel} ${sunsetStr}`,
    );

    const testBadge = this.el('hud-test-badge');
    if (testBadge) {
      testBadge.classList.toggle('hidden', !input.isTestMode);
    }

    this.setText('hud-date-line', input.timeParts.formattedDate[input.lang]);
    this.setText('hud-clock-hm', input.timeParts.formattedHM);
    this.setText('hud-clock-s', input.timeParts.formattedS);
    this.setText('hud-clock-tz', input.timeParts.tzAbbr);
    this.setText('hud-phase-name', input.sky.phaseName[input.lang]);

    // Concise live weather line (built with textContent: location names come
    // from third-party geocoding APIs and must never be parsed as HTML)
    const weatherLine = this.el('hud-weather-line');
    if (weatherLine) {
      const segments: { text: string; mono?: boolean }[] = !input.weather
        ? [
            { text: fullLocation },
            { text: input.weatherFailed ? pack.weatherError : pack.loadingWeather },
          ]
        : [
            { text: fullLocation },
            { text: `${Math.round(input.weather.temperatureC)}°C`, mono: true },
            {
              text: input.isTestMode
                ? pack.conditions[input.effectiveCondition]
                : input.weather.label[input.lang],
            },
            { text: `${pack.windLabel} ${input.effectiveWindSpeedMs.toFixed(1)} ${pack.windUnit}`, mono: true },
            { text: this.precipText(pack, input), mono: true },
          ];
      const weatherKey = segments.map((seg) => seg.text).join('|') + `|${input.lang}`;
      if (weatherKey !== this.lastWeatherKey) {
        this.lastWeatherKey = weatherKey;
        this.renderWeatherLine(weatherLine, segments);
      }
    }

    this.setText('hud-interaction-hint', pack.hints[input.effectiveCondition]);

    // 4. Right-Edge 10-Tick Sky Progress Indicator (read-only)
    this.updatePhaseTicks(input.sky.phaseIndex);

    // 5. Bottom Dock Live 4-Stop HEX Swatches
    const hexKey = input.sky.hexStops.join(',');
    if (hexKey !== this.lastHexKey) {
      this.lastHexKey = hexKey;
      const swatchBox = this.el('hud-swatches');
      if (swatchBox) {
        swatchBox.innerHTML = input.sky.hexStops
          .map(
            (hex, i) => `
            <span class="swatch-chip font-mono text-[11px] ui-ink-sub" title="${STOP_LABELS[i]}">
              <span class="swatch-dot" style="background: ${hex};"></span>
              <span>${hex}</span>
            </span>
          `,
          )
          .join('');
      }
    }

    // 6. Sync Status
    const syncLabel = this.el('hud-sync-label');
    if (syncLabel) {
      if (input.isTestMode) {
        syncLabel.textContent = pack.testModeLabel;
      } else if (input.weather) {
        const t = input.weather.fetchedAt;
        const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
        syncLabel.textContent = pack.syncLive(hhmm);
      } else {
        syncLabel.textContent = 'LIVE';
      }
    }
  }

  private precipText(pack: (typeof I18N)[Lang], input: HudUpdateInput): string {
    const { snowfallCm, rainMm, precipitationMm } = input.effectivePrecip;
    if (snowfallCm > 0) return `${pack.snowLabel} ${snowfallCm.toFixed(1)} cm/h`;
    if (rainMm > 0) return `${pack.rainLabel} ${rainMm.toFixed(1)} mm/h`;
    if (precipitationMm > 0) return `${pack.precipLabel} ${precipitationMm.toFixed(1)} mm/h`;
    return `${pack.precipLabel} 0 mm`;
  }

  private renderWeatherLine(
    line: HTMLElement,
    segments: { text: string; mono?: boolean }[],
  ): void {
    const nodes: Node[] = [];
    segments.forEach((seg, i) => {
      if (i > 0) {
        const dot = document.createElement('span');
        dot.className = 'opacity-40';
        dot.textContent = '·';
        nodes.push(dot);
      }
      const span = document.createElement('span');
      if (seg.mono) span.className = 'font-mono';
      span.textContent = seg.text;
      nodes.push(span);
    });
    line.replaceChildren(...nodes);
  }

  private updatePhaseTicks(activeIndex: number): void {
    const container = this.el('sky-phase-ticks');
    if (!container) return;

    if (!this.ticksInitialized) {
      this.ticksInitialized = true;
      container.innerHTML = Array.from({ length: 10 }, (_, idx) => {
        return `<span class="phase-tick" data-tick-idx="${idx}" data-active="${idx === activeIndex ? 'true' : 'false'}"></span>`;
      }).join('');
      this.lastPhaseIndex = activeIndex;
      return;
    }

    if (this.lastPhaseIndex !== activeIndex) {
      this.lastPhaseIndex = activeIndex;
      container.querySelectorAll<HTMLElement>('.phase-tick').forEach((el, idx) => {
        el.dataset.active = idx === activeIndex ? 'true' : 'false';
      });
    }
  }

  private setText(id: string, value: string): void {
    const el = this.el(id);
    if (el && el.textContent !== value) {
      el.textContent = value;
    }
  }
}
