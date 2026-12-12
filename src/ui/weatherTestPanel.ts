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

    // Intensity has no effect under clear skies, so the row dims out.
    const intensityDisabled = activeCondition === 'clear';

    this.container.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <h3 class="test-panel-title">${pack.testPanelTitle}</h3>
        <button
          type="button"
          id="weather-test-live-btn"
          class="test-live-btn shrink-0"
          data-active="${this.override === null && !this.previewing ? 'true' : 'false'}"
        >
          ${pack.testLiveBtn}
        </button>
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
        this.override = {
          condition: cond,
          intensity: this.override?.intensity ?? 'moderate',
          windSpeedMs: this.override?.windSpeedMs,
          special: this.override?.special ?? null,
          glassRain: this.override?.glassRain,
        };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-test-intensity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const intensity = btn.dataset.testIntensity as WeatherIntensity;
        const cond = this.override?.condition ?? 'rain';
        this.override = {
          condition: cond,
          intensity,
          windSpeedMs: this.override?.windSpeedMs,
          special: this.override?.special ?? null,
          glassRain: this.override?.glassRain,
        };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-wind-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.override = {
          condition: this.override?.condition ?? 'rain',
          intensity: this.override?.intensity ?? 'moderate',
          windSpeedMs: Number(btn.dataset.windSpeed),
          special: this.override?.special ?? null,
          glassRain: this.override?.glassRain,
        };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-special]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.special as PhenomenonKey;
        const preset = SPECIAL_PRESETS.find((p) => p.key === key);
        if (!preset) return;
        if (this.override?.special === key) {
          this.override = { ...this.override, special: null };
        } else {
          this.override = {
            condition: preset.condition,
            intensity: preset.intensity,
            windSpeedMs: preset.windSpeedMs,
            special: key,
            glassRain: this.override?.glassRain,
          };
        }
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelector('#weather-test-glass-toggle')?.addEventListener('click', () => {
      this.override = {
        condition: this.override?.condition ?? 'rain',
        intensity: this.override?.intensity ?? 'moderate',
        windSpeedMs: this.override?.windSpeedMs,
        special: this.override?.special ?? null,
        glassRain: !(this.override?.glassRain ?? false),
      };
      this.callbacks.onChangeOverride(this.override);
      this.render();
    });

    this.container.querySelector('#weather-test-strike-btn')?.addEventListener('click', () => {
      this.callbacks.onTriggerLightning();
    });
  }
}
