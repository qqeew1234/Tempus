import type { WeatherCondition, WeatherIntensity } from '../engine/skyPalette';
import { I18N, type Lang } from './i18n';

export type PhenomenonKey =
  | 'storm'
  | 'blizzard'
  | 'hail'
  | 'aurora'
  | 'dust'
  | 'rainbow'
  | 'heat'
  | 'frost';

export interface WeatherOverride {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  windSpeedMs?: number;
  special?: PhenomenonKey | null;
  glassRain?: boolean;
  /** Simulated hour of day (0..24); unset = real time / tick preview. */
  timeHour?: number;
  /** Cloud-cover slider (0..100); unset = condition table value. */
  cloudCover?: number;
  /** Temperature override (°C) driving frost/heat phenomena + HUD readout. */
  temperatureC?: number;
}

const TIME_PRESETS: ReadonlyArray<{
  labelKey:
    | 'timePresetDawn'
    | 'timePresetSunrise'
    | 'timePresetNoon'
    | 'timePresetSunset'
    | 'timePresetMidnight';
  hour: number;
}> = [
  { labelKey: 'timePresetDawn', hour: 5.5 },
  { labelKey: 'timePresetSunrise', hour: 6.78 },
  { labelKey: 'timePresetNoon', hour: 12.07 },
  { labelKey: 'timePresetSunset', hour: 18.37 },
  { labelKey: 'timePresetMidnight', hour: 23.5 },
];

const TEMP_PRESETS: readonly number[] = [-15, 5, 20, 36];

function fmtClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface WeatherTestCallbacks {
  onChangeOverride: (override: WeatherOverride | null) => void;
  onTriggerLightning: () => void;
}

const CONDITIONS: readonly WeatherCondition[] = [
  'clear',
  'cloudy',
  'fog',
  'rain',
  'snow',
  'thunderstorm',
];

const INTENSITIES: readonly WeatherIntensity[] = ['light', 'moderate', 'heavy'];

const SPECIAL_PRESETS: ReadonlyArray<{
  key: PhenomenonKey;
  labelKey:
    | 'presetStorm'
    | 'presetBlizzard'
    | 'presetHail'
    | 'presetAurora'
    | 'presetDust'
    | 'presetRainbow'
    | 'presetHeat'
    | 'presetFrost';
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  windSpeedMs: number;
}> = [
  { key: 'storm', labelKey: 'presetStorm', condition: 'thunderstorm', intensity: 'heavy', windSpeedMs: 16 },
  { key: 'blizzard', labelKey: 'presetBlizzard', condition: 'snow', intensity: 'heavy', windSpeedMs: 12 },
  { key: 'hail', labelKey: 'presetHail', condition: 'rain', intensity: 'moderate', windSpeedMs: 6 },
  { key: 'aurora', labelKey: 'presetAurora', condition: 'clear', intensity: 'light', windSpeedMs: 1 },
  { key: 'dust', labelKey: 'presetDust', condition: 'cloudy', intensity: 'moderate', windSpeedMs: 9 },
  { key: 'rainbow', labelKey: 'presetRainbow', condition: 'rain', intensity: 'light', windSpeedMs: 3 },
  { key: 'heat', labelKey: 'presetHeat', condition: 'clear', intensity: 'light', windSpeedMs: 2 },
  { key: 'frost', labelKey: 'presetFrost', condition: 'clear', intensity: 'light', windSpeedMs: 1 },
];

const WIND_PRESETS: ReadonlyArray<{
  speed: number;
  labelKey: 'windPresetCalm' | 'windPresetBreeze' | 'windPresetGale' | 'windPresetStorm';
}> = [
  { speed: 0.5, labelKey: 'windPresetCalm' },
  { speed: 3, labelKey: 'windPresetBreeze' },
  { speed: 9, labelKey: 'windPresetGale' },
  { speed: 16, labelKey: 'windPresetStorm' },
];

export class WeatherTestPanel {
  private container: HTMLElement;
  private toggleBtn: HTMLElement;
  private callbacks: WeatherTestCallbacks;
  private isOpen = false;
  private lang: Lang = 'ko';
  private override: WeatherOverride | null = null;
  private previewing = false;

  constructor(
    container: HTMLElement,
    toggleBtn: HTMLElement,
    callbacks: WeatherTestCallbacks,
  ) {
    this.container = container;
    this.toggleBtn = toggleBtn;
    this.callbacks = callbacks;

    this.toggleBtn.addEventListener('click', () => {
      this.toggle();
    });
  }

  public toggle(forceOpen?: boolean): void {
    this.isOpen = typeof forceOpen === 'boolean' ? forceOpen : !this.isOpen;
    this.container.classList.toggle('hidden', !this.isOpen);
    this.toggleBtn.setAttribute('aria-expanded', String(this.isOpen));
    if (this.isOpen) {
      this.render();
    }
  }

  public update(
    lang: Lang,
    override: WeatherOverride | null,
    previewing = false,
  ): void {
    this.lang = lang;
    this.override = override;
    this.previewing = previewing;
    if (this.isOpen) {
      this.render();
    }
  }

  private withPatch(patch: Partial<WeatherOverride>): WeatherOverride {
    const base: WeatherOverride = this.override ?? { condition: 'clear', intensity: 'moderate' };
    return { ...base, ...patch };
  }

  private render(): void {
    const pack = I18N[this.lang];
    const activeCondition = this.override?.condition ?? null;
    const activeIntensity = this.override?.intensity ?? 'moderate';

    const conditionButtons = CONDITIONS.map((cond) => {
      const isActive = activeCondition === cond;
      return `
        <button
          type="button"
          class="test-chip-btn"
          data-test-cond="${cond}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${pack.conditions[cond]}
        </button>
      `;
    }).join('');

    const intensityButtons = INTENSITIES.map((lvl) => {
      const isActive = this.override !== null && activeIntensity === lvl;
      return `
        <button
          type="button"
          class="test-chip-btn flex-1"
          data-test-intensity="${lvl}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${pack.intensities[lvl]}
        </button>
      `;
    }).join('');

    const windButtons = WIND_PRESETS.map((preset) => {
      const isActive = this.override?.windSpeedMs === preset.speed;
      return `
        <button
          type="button"
          class="test-chip-btn"
          data-wind-speed="${preset.speed}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${pack[preset.labelKey]}
        </button>
      `;
    }).join('');

    const specialButtons = SPECIAL_PRESETS.map((preset) => {
      const isActive = this.override?.special === preset.key;
      return `
        <button
          type="button"
          class="test-chip-btn"
          data-special="${preset.key}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${pack[preset.labelKey]}
        </button>
      `;
    }).join('');

    const timeSliderValue = Math.round((((this.override?.timeHour ?? 12.07) % 24) + 24) % 24 * 60);
    const cloudSliderValue = Math.round(this.override?.cloudCover ?? 60);
    const tempSliderValue = Math.round(this.override?.temperatureC ?? 20);
    const timeButtons = TIME_PRESETS.map((preset) => {
      const isActive = this.override?.timeHour === preset.hour;
      return `
        <button
          type="button"
          class="test-chip-btn"
          data-time-hour="${preset.hour}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${pack[preset.labelKey]}
        </button>
      `;
    }).join('');
    const tempButtons = TEMP_PRESETS.map((temp) => {
      const isActive = this.override?.temperatureC === temp;
      return `
        <button
          type="button"
          class="test-chip-btn"
          data-temp-preset="${temp}"
          data-active="${isActive ? 'true' : 'false'}"
        >
          ${temp}°C
        </button>
      `;
    }).join('');

    // Intensity has no effect under clear skies, so the row dims out.
    const intensityDisabled = activeCondition === 'clear';
    const isLive = this.override === null && !this.previewing;

    this.container.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <h2 class="test-panel-title">${pack.testPanelTitle}</h2>
        <button
          type="button"
          id="weather-test-live-btn"
          class="test-live-btn shrink-0"
          data-active="${isLive ? 'true' : 'false'}"
          ${isLive ? 'disabled aria-disabled="true"' : ''}
        >
          ${pack.testLiveBtn}
        </button>
      </div>

      <div class="mt-3">
        <div class="test-section-label">${pack.timeSectionLabel}</div>
        <div class="grid grid-cols-5 gap-1.5">
          ${timeButtons}
        </div>
        <div class="mt-2 flex items-center gap-2">
          <input
            id="weather-test-time-slider"
            type="range"
            min="0"
            max="1439"
            step="15"
            value="${timeSliderValue}"
            class="test-slider flex-1"
            aria-label="${pack.timeSectionLabel}"
          />
          <span id="weather-test-time-label" class="test-slider-value">${fmtClock(timeSliderValue)}</span>
        </div>
      </div>

      <div class="mt-3 pt-3 test-section">
        <div class="test-section-label">${pack.cloudSectionLabel}</div>
        <div class="flex items-center gap-2">
          <input
            id="weather-test-cloud-slider"
            type="range"
            min="0"
            max="100"
            step="1"
            value="${cloudSliderValue}"
            class="test-slider flex-1"
            aria-label="${pack.cloudSectionLabel}"
          />
          <span id="weather-test-cloud-label" class="test-slider-value">${cloudSliderValue}%</span>
        </div>
      </div>

      <div class="mt-3 pt-3 test-section">
        <div class="test-section-label">${pack.tempSectionLabel}</div>
        <div class="grid grid-cols-4 gap-1.5">
          ${tempButtons}
        </div>
        <div class="mt-2 flex items-center gap-2">
          <input
            id="weather-test-temp-slider"
            type="range"
            min="-15"
            max="40"
            step="1"
            value="${tempSliderValue}"
            class="test-slider flex-1"
            aria-label="${pack.tempSectionLabel}"
          />
          <span id="weather-test-temp-label" class="test-slider-value">${tempSliderValue}°C</span>
        </div>
      </div>

      <div class="mt-3 grid grid-cols-3 gap-1.5">
        ${conditionButtons}
      </div>

      <div class="test-intensity-row mt-3 pt-3 flex items-center justify-between gap-2" data-disabled="${intensityDisabled ? 'true' : 'false'}">
        <div class="flex items-center gap-1.5 flex-1">
          ${intensityButtons}
        </div>
      </div>

      <div class="test-intensity-row mt-3 pt-3">
        <div class="grid grid-cols-4 gap-1.5">
          ${windButtons}
        </div>
      </div>

      <div class="test-intensity-row mt-3 pt-3">
        <div class="grid grid-cols-3 gap-1.5">
          ${specialButtons}
          <button
            type="button"
            class="test-chip-btn"
            id="weather-test-glass-toggle"
            data-active="${this.override?.glassRain === true ? 'true' : 'false'}"
          >
            ${pack.glassToggleLabel}
          </button>
        </div>
      </div>

      <div class="mt-2">
        <button
          type="button"
          id="weather-test-strike-btn"
          class="test-strike-btn"
        >
          ⚡ ${pack.testStrikeBtn}
        </button>
      </div>
    `;

    this.container.querySelector('#weather-test-live-btn')?.addEventListener('click', () => {
      this.override = null;
      this.callbacks.onChangeOverride(null);
      this.render();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-test-cond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cond = btn.dataset.testCond as WeatherCondition;
        this.override = this.withPatch({ condition: cond });
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-test-intensity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const intensity = btn.dataset.testIntensity as WeatherIntensity;
        this.override = this.withPatch({
          condition: this.override?.condition ?? 'rain',
          intensity,
        });
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-wind-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.override = this.withPatch({
          condition: this.override?.condition ?? 'rain',
          windSpeedMs: Number(btn.dataset.windSpeed),
        });
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    // Time-of-day presets + temperature presets re-render (discrete clicks).
    this.container.querySelectorAll<HTMLButtonElement>('[data-time-hour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.override = this.withPatch({ timeHour: Number(btn.dataset.timeHour) });
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-temp-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.override = this.withPatch({ temperatureC: Number(btn.dataset.tempPreset) });
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    // Sliders fire continuously: update the override + readout label only,
    // never re-render (that would tear the drag handle out mid-gesture).
    const liveBtn = this.container.querySelector<HTMLButtonElement>('#weather-test-live-btn');
    const syncLiveBtn = () => {
      if (!liveBtn) return;
      const nowLive = this.override === null && !this.previewing;
      liveBtn.dataset.active = nowLive ? 'true' : 'false';
      liveBtn.disabled = nowLive;
      if (nowLive) {
        liveBtn.setAttribute('aria-disabled', 'true');
      } else {
        liveBtn.removeAttribute('aria-disabled');
      }
    };

    const timeSlider = this.container.querySelector<HTMLInputElement>('#weather-test-time-slider');
    const timeLabel = this.container.querySelector('#weather-test-time-label');
    timeSlider?.addEventListener('input', () => {
      const mins = Number(timeSlider.value);
      this.override = this.withPatch({ timeHour: mins / 60 });
      this.callbacks.onChangeOverride(this.override);
      if (timeLabel) timeLabel.textContent = fmtClock(mins);
      syncLiveBtn();
    });

    const cloudSlider = this.container.querySelector<HTMLInputElement>('#weather-test-cloud-slider');
    const cloudLabel = this.container.querySelector('#weather-test-cloud-label');
    cloudSlider?.addEventListener('input', () => {
      const value = Number(cloudSlider.value);
      this.override = this.withPatch({ cloudCover: value });
      this.callbacks.onChangeOverride(this.override);
      if (cloudLabel) cloudLabel.textContent = `${value}%`;
      syncLiveBtn();
    });

    const tempSlider = this.container.querySelector<HTMLInputElement>('#weather-test-temp-slider');
    const tempLabel = this.container.querySelector('#weather-test-temp-label');
    tempSlider?.addEventListener('input', () => {
      const value = Number(tempSlider.value);
      this.override = this.withPatch({ temperatureC: value });
      this.callbacks.onChangeOverride(this.override);
      if (tempLabel) tempLabel.textContent = `${value}°C`;
      syncLiveBtn();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-special]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.special as PhenomenonKey;
        const preset = SPECIAL_PRESETS.find((p) => p.key === key);
        if (!preset) return;
        if (this.override?.special === key) {
          this.override = { ...this.override, special: null };
        } else {
          this.override = this.withPatch({
            condition: preset.condition,
            intensity: preset.intensity,
            windSpeedMs: preset.windSpeedMs,
            special: key,
          });
        }
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelector('#weather-test-glass-toggle')?.addEventListener('click', () => {
      this.override = this.withPatch({
        condition: this.override?.condition ?? 'rain',
        glassRain: !(this.override?.glassRain ?? false),
      });
      this.callbacks.onChangeOverride(this.override);
      this.render();
    });

    this.container.querySelector('#weather-test-strike-btn')?.addEventListener('click', () => {
      this.callbacks.onTriggerLightning();
    });
  }
}
