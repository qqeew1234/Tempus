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
  private ticksInitialized = false;

  public update(input: HudUpdateInput): void {
    const pack = I18N[input.lang];
    document.documentElement.lang = input.lang;
    document.title = pack.docTitle;

    // 1. Sky Gradient & Adaptive Ink Tone
    const gradEl = document.getElementById('sky-gradient');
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

    const pulseEl = document.getElementById('live-pulse-bars');
    if (pulseEl) {
      pulseEl.dataset.tone = input.isTestMode ? 'test' : 'live';
    }

    const koBtn = document.getElementById('lang-ko-btn');
    const enBtn = document.getElementById('lang-en-btn');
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

    const testBadge = document.getElementById('hud-test-badge');
    if (testBadge) {
      testBadge.classList.toggle('hidden', !input.isTestMode);
    }

    this.setText('hud-date-line', input.timeParts.formattedDate[input.lang]);
    this.setText('hud-clock-hm', input.timeParts.formattedHM);
    this.setText('hud-clock-s', input.timeParts.formattedS);
    this.setText('hud-clock-tz', input.timeParts.tzAbbr);
    this.setText('hud-phase-name', input.sky.phaseName[input.lang]);

    // Concise live weather line
    const weatherLine = document.getElementById('hud-weather-line');
    if (weatherLine) {
      if (!input.weather) {
        weatherLine.innerHTML = `
          <span>${fullLocation}</span>
          <span class="opacity-40">·</span>
          <span>${pack.loadingWeather}</span>
        `;
      } else {
        const tempStr = `${Math.round(input.weather.temperatureC)}°C`;
        const condLabel = input.isTestMode
          ? pack.conditions[input.effectiveCondition]
          : input.weather.label[input.lang];
        const windStr = `${pack.windLabel} ${input.effectiveWindSpeedMs.toFixed(1)} ${pack.windUnit}`;

        const { snowfallCm, rainMm, precipitationMm } = input.effectivePrecip;
        let precipStr = `${pack.precipLabel} 0 mm`;
        if (snowfallCm > 0) {
          precipStr = `${pack.snowLabel} ${snowfallCm.toFixed(1)} cm/h`;
        } else if (rainMm > 0) {
          precipStr = `${pack.rainLabel} ${rainMm.toFixed(1)} mm/h`;
        } else if (precipitationMm > 0) {
          precipStr = `${pack.precipLabel} ${precipitationMm.toFixed(1)} mm/h`;
        }

        weatherLine.innerHTML = `
          <span>${fullLocation}</span>
          <span class="opacity-40">·</span>
          <span class="font-mono">${tempStr}</span>
          <span class="opacity-40">·</span>
          <span>${condLabel}</span>
          <span class="opacity-40">·</span>
          <span class="font-mono">${windStr}</span>
          <span class="opacity-40">·</span>
          <span class="font-mono">${precipStr}</span>
        `;
      }
    }

    this.setText('hud-interaction-hint', pack.hints[input.effectiveCondition]);

    // 4. Right-Edge 10-Tick Sky Progress Indicator (read-only)
    this.updatePhaseTicks(input.sky.phaseIndex);

    // 5. Bottom Dock Live 4-Stop HEX Swatches
    const hexKey = input.sky.hexStops.join(',');
    if (hexKey !== this.lastHexKey) {
      this.lastHexKey = hexKey;
      const swatchBox = document.getElementById('hud-swatches');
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
    const syncLabel = document.getElementById('hud-sync-label');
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

  private updatePhaseTicks(activeIndex: number): void {
    const container = document.getElementById('sky-phase-ticks');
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
    const el = document.getElementById(id);
    if (el && el.textContent !== value) {
      el.textContent = value;
    }
  }
}
