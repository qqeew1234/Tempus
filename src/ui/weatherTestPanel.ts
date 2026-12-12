import type { WeatherCondition, WeatherIntensity } from '../engine/skyPalette';
import { I18N, type Lang } from './i18n';

export interface WeatherOverride {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
  windSpeedMs?: number;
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
        };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelector('#weather-test-strike-btn')?.addEventListener('click', () => {
      this.callbacks.onTriggerLightning();
    });
  }
}
