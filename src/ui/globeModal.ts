import { WORLD_CITIES, type CityPreset } from '../engine/cities';
import { getLocalTimeParts } from '../engine/solar';
import { I18N, type Lang } from './i18n';

export interface GlobeModalCallbacks {
  onSelectCity: (city: CityPreset) => void;
  onSelectMyLocation: () => void;
  onClose: () => void;
}

/**
 * Stylized equirectangular continent silhouettes in exact (lon + 180, 90 - lat)
 * coordinate space (viewBox 0 0 360 180) so city pins align accurately.
 */
const WORLD_MAP_SVG = `
<svg viewBox="0 0 360 180" class="w-full h-full block" aria-hidden="true">
  <!-- Subtle Graticule -->
  <g stroke="rgba(186,212,244,0.1)" stroke-width="0.4" fill="none">
    <line x1="0" y1="30" x2="360" y2="30" />
    <line x1="0" y1="60" x2="360" y2="60" />
    <line x1="0" y1="90" x2="360" y2="90" stroke-dasharray="2 2" stroke="rgba(186,212,244,0.2)" />
    <line x1="0" y1="120" x2="360" y2="120" />
    <line x1="0" y1="150" x2="360" y2="150" />
    <line x1="60" y1="0" x2="60" y2="180" />
    <line x1="120" y1="0" x2="120" y2="180" />
    <line x1="180" y1="0" x2="180" y2="180" stroke-dasharray="2 2" />
    <line x1="240" y1="0" x2="240" y2="180" />
    <line x1="300" y1="0" x2="300" y2="180" />
  </g>
  <!-- Continents (Equirectangular x = lon + 180, y = 90 - lat) -->
  <g fill="rgba(148, 190, 232, 0.16)" stroke="rgba(186, 218, 252, 0.34)" stroke-width="0.65" stroke-linejoin="round">
    <!-- North America -->
    <path d="M 18 22 L 50 18 L 95 22 L 122 32 L 116 48 L 106 52 L 98 64 L 84 68 L 76 76 L 68 72 L 62 56 L 54 48 L 48 36 L 30 30 Z" />
    <!-- Greenland -->
    <path d="M 126 10 L 154 12 L 150 26 L 136 30 L 124 22 Z" />
    <!-- Iceland -->
    <path d="M 155 24 L 163 24 L 162 28 L 155 28 Z" />
    <!-- South America -->
    <path d="M 102 80 L 122 80 L 144 96 L 140 116 L 124 134 L 114 146 L 108 144 L 106 118 L 98 98 Z" />
    <!-- Europe -->
    <path d="M 171 36 L 184 30 L 194 22 L 210 22 L 218 32 L 214 44 L 198 50 L 186 48 L 174 52 L 170 46 Z" />
    <!-- UK / Ireland -->
    <path d="M 172 32 L 178 32 L 179 40 L 173 40 Z" />
    <!-- Africa -->
    <path d="M 164 56 L 186 52 L 214 58 L 222 72 L 230 82 L 220 104 L 208 124 L 196 124 L 188 106 L 182 90 L 164 82 L 162 68 Z" />
    <!-- Madagascar -->
    <path d="M 225 104 L 230 104 L 228 116 L 224 114 Z" />
    <!-- Asia -->
    <path d="M 214 22 L 260 18 L 312 22 L 342 26 L 336 38 L 316 44 L 308 54 L 298 66 L 284 74 L 278 86 L 268 78 L 258 76 L 252 66 L 236 68 L 224 60 L 214 48 Z" />
    <!-- Japan -->
    <path d="M 314 46 L 322 44 L 324 56 L 316 60 Z" />
    <!-- Maritime SE Asia -->
    <path d="M 278 88 L 296 88 L 304 96 L 284 96 Z" />
    <!-- Australia -->
    <path d="M 294 106 L 318 104 L 334 114 L 332 128 L 316 130 L 296 124 Z" />
    <!-- New Zealand -->
    <path d="M 346 126 L 354 126 L 352 138 L 345 136 Z" />
  </g>
</svg>
`;

export class GlobeModal {
  private container: HTMLElement;
  private callbacks: GlobeModalCallbacks;
  private isOpen = false;
  private lang: Lang = 'ko';
  private selectedId = 'current';

  constructor(container: HTMLElement, callbacks: GlobeModalCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });
  }

  public get openState(): boolean {
    return this.isOpen;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen || e.key !== 'Tab') return;
    const focusables = Array.from(
      this.container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true');
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (!active || active === first || !this.container.contains(active)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (!active || active === last || !this.container.contains(active)) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  public open(lang: Lang, selectedId: string): void {
    const wasOpen = this.isOpen;
    this.lang = lang;
    this.selectedId = selectedId;
    this.isOpen = true;
    this.render();
    this.container.classList.remove('hidden');
    if (!wasOpen) {
      document.addEventListener('keydown', this.onKeyDown);
    }
    const stage = document.getElementById('main-stage-content');
    if (stage) stage.dataset.blurred = 'true';
    const trigger = document.getElementById('globe-trigger-btn');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    this.container.querySelector<HTMLElement>('#globe-close-btn')?.focus({ preventScroll: true });
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    document.removeEventListener('keydown', this.onKeyDown);
    this.container.classList.add('hidden');
    const stage = document.getElementById('main-stage-content');
    if (stage) stage.dataset.blurred = 'false';
    const trigger = document.getElementById('globe-trigger-btn');
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus({ preventScroll: true });
    }
    this.callbacks.onClose();
  }

  public update(lang: Lang, selectedId: string): void {
    this.lang = lang;
    this.selectedId = selectedId;
    if (this.isOpen) {
      const hadFocusInside = this.container.contains(document.activeElement);
      this.render();
      if (hadFocusInside) {
        this.container
          .querySelector<HTMLElement>('#globe-close-btn')
          ?.focus({ preventScroll: true });
      }
    }
  }

  private render(): void {
    const pack = I18N[this.lang];
    const now = new Date();

    const labelPosMap: Record<string, 'top' | 'bottom' | 'left' | 'right'> = {
      london: 'left',
      paris: 'bottom',
      seoul: 'left',
      tokyo: 'right',
      cairo: 'left',
      dubai: 'right',
    };

    const pinsHtml = WORLD_CITIES.map((city) => {
      const xPct = ((city.lon + 180) / 360) * 100;
      const yPct = ((90 - city.lat) / 180) * 100;
      const local = getLocalTimeParts(now, city.timeZone);
      const isSelected = this.selectedId === city.id;
      const label = city.name[this.lang];
      const labelPos = labelPosMap[city.id] ?? 'top';

      return `
        <button
          type="button"
          class="city-pin-btn"
          data-city-id="${city.id}"
          data-label-pos="${labelPos}"
          data-selected="${isSelected ? 'true' : 'false'}"
          style="left: ${xPct.toFixed(2)}%; top: ${yPct.toFixed(2)}%;"
          aria-label="${label} (${local.formattedHM})"
        >
          <span class="city-pin-ring" aria-hidden="true"></span>
          <span class="city-pin-core" aria-hidden="true"></span>
          <span class="city-pin-label">
            ${label} <span class="font-mono opacity-75 ml-0.5">${local.formattedHM}</span>
          </span>
        </button>
      `;
    }).join('');

    this.container.innerHTML = `
      <div class="globe-card w-full max-w-4xl p-5 sm:p-7 flex flex-col gap-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="globe-modal-title" class="text-base sm:text-lg font-semibold tracking-tight text-slate-50">
              ${pack.globeTitle}
            </h2>
            <p class="mt-0.5 text-xs sm:text-[13px] text-slate-300/80">
              ${pack.globeSubtitle}
            </p>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              id="globe-my-location-btn"
              class="obs-trigger-btn inline-flex flex-col items-center justify-center gap-1 px-1 py-1 text-xs font-medium cursor-pointer"
            >
              <span>${pack.globeMyLocation}</span>
              <span class="obs-trigger-indicator" aria-hidden="true"></span>
            </button>
            <button
              type="button"
              id="globe-close-btn"
              class="obs-trigger-btn inline-flex flex-col items-center justify-center gap-1 px-1 py-1 text-xs font-mono cursor-pointer"
            >
              <span>${pack.globeClose}</span>
              <span class="obs-trigger-indicator" aria-hidden="true"></span>
            </button>
          </div>
        </div>

        <div class="relative w-full aspect-[2/1] overflow-hidden bg-slate-950/60">
          ${WORLD_MAP_SVG}
          <div class="absolute inset-0">
            ${pinsHtml}
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#globe-close-btn')?.addEventListener('click', () => {
      this.close();
    });

    this.container.querySelector('#globe-my-location-btn')?.addEventListener('click', () => {
      this.callbacks.onSelectMyLocation();
      this.close();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-city-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cityId;
        const city = WORLD_CITIES.find((c) => c.id === id);
        if (city) {
          this.callbacks.onSelectCity(city);
          this.close();
        }
      });
    });
  }
}
