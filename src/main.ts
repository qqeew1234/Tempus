import './styles/main.css';
import { DEFAULT_CITY, type CityPreset } from './engine/cities';
import {
  getAnchoredKeyframes,
  interpolateSky,
  type SkyKeyframe,
  type WeatherCondition,
  type WeatherIntensity,
} from './engine/skyPalette';
import { getLocalTimeParts, getSolarElevationDeg } from './engine/solar';
import {
  detectIpOrDefaultLocation,
  fetchLiveWeather,
  requestPreciseGeolocation,
  watchGeolocationPermission,
  type LocationInfo,
  type WeatherSnapshot,
} from './engine/weatherService';
import { SkyCanvasEngine } from './engine/skyCanvas';
import { GlobeModal } from './ui/globeModal';
import { HudController } from './ui/hud';
import { WeatherTestPanel, type WeatherOverride } from './ui/weatherTestPanel';
import type { Lang } from './ui/i18n';

const STORAGE_LANG_KEY = 'tempus_lang_v1';
const WEATHER_REFRESH_MS = 10 * 60 * 1000;

interface AppState {
  lang: Lang;
  location: LocationInfo;
  weather: WeatherSnapshot | null;
  weatherOverride: WeatherOverride | null;
  keyframes: SkyKeyframe[];
}

function getInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ko' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors
  }
  return (navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

function bootstrap(): void {
  const canvasEl = document.getElementById('sky-canvas') as HTMLCanvasElement | null;
  const mouseLightEl = document.getElementById('mouse-light');
  const globeModalEl = document.getElementById('globe-modal');
  const globeTriggerBtn = document.getElementById('globe-trigger-btn');
  const testPanelEl = document.getElementById('weather-test-panel');
  const testToggleBtn = document.getElementById('weather-test-toggle');

  if (!canvasEl || !globeModalEl || !globeTriggerBtn || !testPanelEl || !testToggleBtn) {
    return;
  }

  const state: AppState = {
    lang: getInitialLang(),
    location: {
      id: DEFAULT_CITY.id,
      isCurrentLocation: true,
      source: 'default',
      name: { ...DEFAULT_CITY.name },
      country: { ...DEFAULT_CITY.country },
      lat: DEFAULT_CITY.lat,
      lon: DEFAULT_CITY.lon,
      timeZone: DEFAULT_CITY.timeZone,
    },
    weather: null,
    weatherOverride: null,
    keyframes: getAnchoredKeyframes(),
  };

  const canvasEngine = new SkyCanvasEngine(canvasEl);
  const hud = new HudController();

  // Smooth sky hour transition when switching cities on the Globe map
  let displayHourFloat = getLocalTimeParts(new Date(), state.location.timeZone).hourFloat;

  // Cursor glow inertia
  const mouse = {
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.4,
    tx: window.innerWidth * 0.5,
    ty: window.innerHeight * 0.4,
    visible: false,
  };

  const getEffectiveWeather = (): {
    condition: WeatherCondition;
    intensity: WeatherIntensity;
    cloudCover: number;
    windSpeedMs: number;
    windDirectionDeg: number;
    precipitationMm: number;
    rainMm: number;
    snowfallCm: number;
  } => {
    if (state.weatherOverride) {
      const cond = state.weatherOverride.condition;
      const intensity = state.weatherOverride.intensity;
      const cloudCover =
        cond === 'clear'
          ? 8
          : cond === 'cloudy'
            ? intensity === 'heavy'
              ? 92
              : intensity === 'moderate'
                ? 68
                : 42
            : cond === 'fog'
              ? 75
              : cond === 'thunderstorm'
                ? 96
                : 82;
      const windSpeedMs =
        cond === 'thunderstorm'
          ? 12.5
          : cond === 'rain'
            ? intensity === 'heavy'
              ? 8.5
              : 4.5
            : cond === 'snow'
              ? 3.2
              : 2.4;
      const rainMm =
        cond === 'thunderstorm'
          ? intensity === 'heavy'
            ? 18.0
            : intensity === 'moderate'
              ? 10.5
              : 5.0
          : cond === 'rain'
            ? intensity === 'heavy'
              ? 9.2
              : intensity === 'moderate'
                ? 3.6
                : 0.8
            : 0;
      const snowfallCm =
        cond === 'snow'
          ? intensity === 'heavy'
            ? 4.2
            : intensity === 'moderate'
              ? 1.8
              : 0.5
          : 0;
      const precipitationMm = rainMm > 0 ? rainMm : snowfallCm > 0 ? snowfallCm * 1.2 : 0;
      return {
        condition: cond,
        intensity,
        cloudCover,
        windSpeedMs,
        windDirectionDeg: 225,
        precipitationMm,
        rainMm,
        snowfallCm,
      };
    }

    if (state.weather) {
      return {
        condition: state.weather.condition,
        intensity: state.weather.intensity,
        cloudCover: state.weather.cloudCover,
        windSpeedMs: state.weather.windSpeedMs,
        windDirectionDeg: state.weather.windDirectionDeg,
        precipitationMm: state.weather.precipitationMm,
        rainMm: state.weather.rainMm,
        snowfallCm: state.weather.snowfallCm,
      };
    }

    return {
      condition: 'clear',
      intensity: 'light',
      cloudCover: 12,
      windSpeedMs: 2.0,
      windDirectionDeg: 220,
      precipitationMm: 0,
      rainMm: 0,
      snowfallCm: 0,
    };
  };

  async function syncWeatherForCurrentLocation(): Promise<void> {
    try {
      const snapshot = await fetchLiveWeather(
        state.location.lat,
        state.location.lon,
        state.location.timeZone,
      );
      state.weather = snapshot;
      if (snapshot.timeZone) {
        state.location.timeZone = snapshot.timeZone;
      }
      state.keyframes = getAnchoredKeyframes(snapshot.sunriseHour, snapshot.sunsetHour);
      hudDirty = true;
    } catch {
      // Keep last known weather or clear fallback
    }
  }

  let locationRequestId = 0;
  let preciseInFlight = false;

  async function selectMyLocation(options?: { skipIpFallback?: boolean }): Promise<void> {
    const reqId = ++locationRequestId;

    // 1. Fast non-blocking IP fallback while browser permission prompt is open
    const ipPromise =
      !options?.skipIpFallback && state.location.source !== 'gps'
        ? detectIpOrDefaultLocation().then(async (ipLoc) => {
            if (reqId !== locationRequestId || state.location.source === 'gps') return;
            state.location = ipLoc;
            hudDirty = true;
            await syncWeatherForCurrentLocation();
            globeModal.update(state.lang, state.location.id);
          })
        : Promise.resolve();

    // 2. High-accuracy GPS request in parallel (30s timeout so user can click Allow calmly)
    preciseInFlight = true;
    try {
      const gpsLoc = await requestPreciseGeolocation();
      if (gpsLoc && reqId === locationRequestId) {
        state.location = gpsLoc;
        hudDirty = true;
        await syncWeatherForCurrentLocation();
        globeModal.update(state.lang, state.location.id);
      }
    } finally {
      preciseInFlight = false;
    }

    await ipPromise;
  }

  async function selectCity(city: CityPreset): Promise<void> {
    ++locationRequestId;
    state.location = {
      id: city.id,
      isCurrentLocation: false,
      source: 'default',
      name: { ...city.name },
      country: { ...city.country },
      lat: city.lat,
      lon: city.lon,
      timeZone: city.timeZone,
    };
    state.weather = null;
    hudDirty = true;
    await syncWeatherForCurrentLocation();
    globeModal.update(state.lang, state.location.id);
  }

  const globeModal = new GlobeModal(globeModalEl, {
    onSelectCity: (city) => {
      void selectCity(city);
    },
    onSelectMyLocation: () => {
      void selectMyLocation();
    },
    onClose: () => {},
  });

  const testPanel = new WeatherTestPanel(testPanelEl, testToggleBtn, {
    onChangeOverride: (override) => {
      state.weatherOverride = override;
      hudDirty = true;
    },
    onTriggerLightning: () => {
      canvasEngine.triggerLightning();
    },
  });
  testPanel.update(state.lang, state.weatherOverride);

  // UI Event Bindings
  globeTriggerBtn.addEventListener('click', () => {
    if (globeModal.openState) {
      globeModal.close();
    } else {
      testPanel.toggle(false);
      globeModal.open(state.lang, state.location.id);
    }
  });

  const setLang = (next: Lang) => {
    if (state.lang === next) return;
    state.lang = next;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, next);
    } catch {
      // Ignore storage errors
    }
    globeModal.update(state.lang, state.location.id);
    testPanel.update(state.lang, state.weatherOverride);
    hudDirty = true;
  };

  document.getElementById('lang-ko-btn')?.addEventListener('click', () => setLang('ko'));
  document.getElementById('lang-en-btn')?.addEventListener('click', () => setLang('en'));

  window.addEventListener(
    'pointermove',
    (e) => {
      canvasEngine.setPointer(e.clientX, e.clientY, true);
      if (e.pointerType === 'mouse') {
        mouse.tx = e.clientX;
        mouse.ty = e.clientY;
        mouse.visible = true;
      }
    },
    { passive: true },
  );

  window.addEventListener('pointerleave', () => {
    canvasEngine.clearPointer();
    mouse.visible = false;
  });

  // Click / tap sky during thunderstorm triggers a lightning bolt above that X
  window.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, #globe-modal, #weather-test-panel, header, footer')) {
      return;
    }
    const eff = getEffectiveWeather();
    if (eff.condition === 'thunderstorm') {
      canvasEngine.triggerLightning(e.clientX);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (globeModal.openState) globeModal.close();
      testPanel.toggle(false);
    }
  });

  // Main Animation & Real-Time Loop
  let lastTs = performance.now();
  let lastHudSec = -1;
  let hudDirty = true;

  const frame = (ts: number) => {
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const now = new Date();
    const timeParts = getLocalTimeParts(now, state.location.timeZone);

    // Smoothly interpolate displayHourFloat (handles city switches gracefully)
    let diff = timeParts.hourFloat - displayHourFloat;
    if (diff > 12) diff -= 24;
    if (diff < -12) diff += 24;
    if (Math.abs(diff) > 0.0005) {
      displayHourFloat = (displayHourFloat + diff * Math.min(1, rawDt * 4.5) + 24) % 24;
    } else {
      displayHourFloat = timeParts.hourFloat;
    }

    const eff = getEffectiveWeather();
    const solarElev = getSolarElevationDeg(now, state.location.lat, state.location.lon);
    const sky = interpolateSky(displayHourFloat, state.keyframes, {
      condition: eff.condition,
      intensity: eff.intensity,
      cloudCover: eff.cloudCover,
    });

    // Update Canvas
    canvasEngine.render(rawDt, {
      hourFloat: displayHourFloat,
      sunriseHour: state.weather?.sunriseHour ?? 6.78,
      sunsetHour: state.weather?.sunsetHour ?? 18.37,
      solarElevationDeg: solarElev,
      isDay: sky.isDay,
      condition: eff.condition,
      intensity: eff.intensity,
      cloudCover: eff.cloudCover,
      windSpeedMs: eff.windSpeedMs,
      windDirectionDeg: eff.windDirectionDeg,
    });

    // Update Cursor Glow
    if (mouseLightEl) {
      const s = Math.min(1, rawDt * 8.5);
      mouse.x += (mouse.tx - mouse.x) * s;
      mouse.y += (mouse.ty - mouse.y) * s;
      mouseLightEl.style.opacity = mouse.visible ? '1' : '0';
      mouseLightEl.style.transform = `translate3d(${(mouse.x - 140).toFixed(1)}px, ${(mouse.y - 140).toFixed(1)}px, 0)`;
      const [lr, lg, lb] = sky.lightRgb;
      mouseLightEl.style.background = `radial-gradient(circle at center, rgba(${lr}, ${lg}, ${lb}, ${sky.isDay ? 0.18 : 0.14}) 0%, rgba(${lr}, ${lg}, ${lb}, 0.04) 44%, transparent 72%)`;
    }

    // Update HUD smoothly (every frame during city transition or once per second)
    if (hudDirty || timeParts.second !== lastHudSec || Math.abs(diff) > 0.002) {
      hudDirty = false;
      lastHudSec = timeParts.second;
      hud.update({
        lang: state.lang,
        location: state.location,
        timeParts,
        solarElevationDeg: solarElev,
        sky,
        weather: state.weather,
        effectiveCondition: eff.condition,
        effectiveWindSpeedMs: eff.windSpeedMs,
        effectivePrecip: {
          precipitationMm: eff.precipitationMm,
          rainMm: eff.rainMm,
          snowfallCm: eff.snowfallCm,
        },
        isTestMode: state.weatherOverride !== null,
      });
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);

  // Initial location detection & live weather fetch
  void selectMyLocation();

  // Auto-upgrade to precise GPS immediately when user grants permission (no page reload)
  watchGeolocationPermission(() => {
    if (state.location.isCurrentLocation && state.location.source !== 'gps' && !preciseInFlight) {
      void selectMyLocation({ skipIpFallback: true });
    }
  });

  // Fallback for browsers (e.g. Safari) that don't fire permissions.onchange reliably
  window.addEventListener('focus', () => {
    if (
      !state.location.isCurrentLocation ||
      state.location.source === 'gps' ||
      preciseInFlight ||
      !navigator.permissions?.query
    ) {
      return;
    }
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (status.state === 'granted' && state.location.source !== 'gps' && !preciseInFlight) {
          void selectMyLocation({ skipIpFallback: true });
        }
      })
      .catch(() => {});
  });

  setInterval(() => {
    void syncWeatherForCurrentLocation();
  }, WEATHER_REFRESH_MS);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
