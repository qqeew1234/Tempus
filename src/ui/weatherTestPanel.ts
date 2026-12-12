import type { WeatherCondition, WeatherIntensity } from '../engine/skyPalette';
import { I18N, type Lang } from './i18n';

export interface WeatherOverride {
  condition: WeatherCondition;
  intensity: WeatherIntensity;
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

export class WeatherTestPanel {
  private container: HTMLElement;
  private toggleBtn: HTMLElement;
  private callbacks: WeatherTestCallbacks;
  private isOpen = false;
  private lang: Lang = 'ko';
  private override: WeatherOverride | null = null;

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

  public update(lang: Lang, override: WeatherOverride | null): void {
    this.lang = lang;
    this.override = override;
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
          <span>${pack.conditions[cond]}</span>
          <span class="obs-trigger-indicator" aria-hidden="true"></span>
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
          <span>${pack.intensities[lvl]}</span>
          <span class="obs-trigger-indicator" aria-hidden="true"></span>
        </button>
      `;
    }).join('');

    this.container.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="text-xs font-semibold tracking-tight ui-ink">${pack.testPanelTitle}</h3>
          <p class="mt-0.5 text-[11px] ui-ink-muted leading-snug">${pack.testPanelSubtitle}</p>
        </div>
        <button
          type="button"
          id="weather-test-live-btn"
          class="test-chip-btn shrink-0"
          data-active="${this.override === null ? 'true' : 'false'}"
        >
          <span>${pack.testLiveBtn}</span>
          <span class="obs-trigger-indicator" aria-hidden="true"></span>
        </button>
      </div>

      <div class="mt-3 grid grid-cols-3 gap-1.5">
        ${conditionButtons}
      </div>

      <div class="mt-3 pt-3 border-t border-current/10 flex items-center justify-between gap-2">
        <span class="text-[11px] ui-ink-muted shrink-0">${pack.testIntensityLabel}</span>
        <div class="flex items-center gap-1.5 flex-1">
          ${intensityButtons}
        </div>
      </div>

      <div class="mt-2.5 flex justify-end">
        <button
          type="button"
          id="weather-test-strike-btn"
          class="test-chip-btn w-full text-center"
        >
          <span>⚡ ${pack.testStrikeBtn}</span>
          <span class="obs-trigger-indicator" aria-hidden="true"></span>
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
        };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-test-intensity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const intensity = btn.dataset.testIntensity as WeatherIntensity;
        const cond = this.override?.condition ?? 'rain';
        this.override = { condition: cond, intensity };
        this.callbacks.onChangeOverride(this.override);
        this.render();
      });
    });

    this.container.querySelector('#weather-test-strike-btn')?.addEventListener('click', () => {
      this.callbacks.onTriggerLightning();
    });
  }
}
