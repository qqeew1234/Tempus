import './styles/main.css';
import { DEFAULT_CITY, type CityPreset } from './engine/cities';
import {
  SKY_KEYFRAMES,
  getAnchoredKeyframes,
  interpolateSky,
  type SkyKeyframe,
} from './engine/skyPalette';
import {
  estimateSunAltitudeDeg,
  getLocalTimeParts,
  getSolarAzimuthDeg,
  getSolarElevationDeg,
} from './engine/solar';
import {
  detectIpOrDefaultLocation,
  fetchLiveWeather,
  locationFromCity,
  requestPreciseGeolocation,
  watchGeolocationPermission,
  type LocationInfo,
  type WeatherSnapshot,
} from './engine/weatherService';
import { resolveEffectiveWeather } from './engine/effectiveWeather';
import { SkyCanvasEngine } from './engine/skyCanvas';
import { GlobeModal } from './ui/globeModal';
import { DynamicBrandLogo } from './ui/dynamicLogo';
import { HudController } from './ui/hud';
import { WeatherTestPanel, type WeatherOverride } from './ui/weatherTestPanel';
import { I18N, type Lang } from './ui/i18n';

const STORAGE_LANG_KEY = 'tempus_lang_v1';
const STORAGE_AUTOHIDE_KEY = 'tempus_autohide_v1';
const STORAGE_LOW_LIGHT_KEY = 'tempus_lowlight_v1';

type LowLightMode = 'auto' | 'on' | 'off';
const WEATHER_REFRESH_MS = 10 * 60 * 1000;

interface AppState {
  lang: Lang;
  location: LocationInfo;
  weather: WeatherSnapshot | null;
  weatherFailed: boolean;
  weatherOverride: WeatherOverride | null;
  keyframes: SkyKeyframe[];
}

function getInitialLowLightMode(): LowLightMode {
  try {
    const saved = localStorage.getItem(STORAGE_LOW_LIGHT_KEY);
    if (saved === 'auto' || saved === 'on' || saved === 'off') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

function getInitialAutoHideEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_AUTOHIDE_KEY) !== 'false';
  } catch {
    return true;
  }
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
  const zenToggleBtn = document.getElementById('zen-toggle-btn');
  const fullscreenToggleBtn = document.getElementById('fullscreen-toggle-btn');
  const manualHintEl = document.getElementById('manual-hide-hint');
  const manualHintLabelEl = document.getElementById('manual-hide-hint-label');
  const shareBtn = document.getElementById('share-btn');
  const shareCopiedLabelEl = document.getElementById('share-copied-label');
  const autohideToggleBtn = document.getElementById('autohide-toggle-btn');
  const lowlightToggleBtn = document.getElementById('lowlight-toggle-btn');
  const lowlightDimEl = document.getElementById('lowlight-dim');
  const lowLightMq = window.matchMedia('(prefers-color-scheme: dark)');
  let autoHideEnabled = getInitialAutoHideEnabled();
  let lowLightMode: LowLightMode = getInitialLowLightMode();
  let lastDimTone = '';

  if (!canvasEl || !globeModalEl || !globeTriggerBtn || !testPanelEl || !testToggleBtn) {
    return;
  }

  const state: AppState = {
    lang: getInitialLang(),
    location: locationFromCity(DEFAULT_CITY, { source: 'default', isCurrentLocation: true }),
    weather: null,
    weatherFailed: false,
    weatherOverride: null,
    keyframes: getAnchoredKeyframes(),
  };

  const canvasEngine = new SkyCanvasEngine(canvasEl);
  const hud = new HudController();
  const brandLogo = new DynamicBrandLogo(document.getElementById('tempus-brand-logo'));

  // Smooth sky hour transition when switching cities on the Globe map
  let displayHourFloat = getLocalTimeParts(new Date(), state.location.timeZone).hourFloat;

  // Phase-tick preview: when set, the sky eases to that keyframe hour
  // instead of the real time (clock readout stays real-time).
  let previewHourFloat: number | null = null;

  // Latest phase/condition labels for the share sheet text.
  let sharePhaseName = '';
  let shareConditionLabel = '';

  // Cursor glow inertia
  const mouse = {
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.4,
    tx: window.innerWidth * 0.5,
    ty: window.innerHeight * 0.4,
    visible: false,
  };

  const getEffectiveWeather = () =>
    resolveEffectiveWeather(state.weather, state.weatherOverride);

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
      state.weatherFailed = false;
      hudDirty = true;
    } catch {
      // Keep last known weather; surface the failure only when nothing is loaded yet.
      state.weatherFailed = true;
      hudDirty = true;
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
    state.location = locationFromCity(city);
    state.weather = null;
    state.weatherFailed = false;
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
      // "Back to live" also leaves any phase-tick sky preview.
      if (override === null && previewHourFloat !== null) {
        previewHourFloat = null;
        testPanel.update(state.lang, null, false);
      }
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

  const applyChromeLabels = (lang: Lang) => {
    const pack = I18N[lang];
    zenToggleBtn?.setAttribute('aria-label', pack.zenToggleLabel);
    zenToggleBtn?.setAttribute('title', pack.zenToggleLabel);
    fullscreenToggleBtn?.setAttribute('aria-label', pack.fullscreenToggleLabel);
    fullscreenToggleBtn?.setAttribute('title', pack.fullscreenToggleLabel);
    shareBtn?.setAttribute('aria-label', pack.shareLabel);
    shareBtn?.setAttribute('title', pack.shareLabel);
    if (autohideToggleBtn) {
      const autoLabel = autoHideEnabled ? pack.autohideOnLabel : pack.autohideOffLabel;
      autohideToggleBtn.setAttribute('aria-label', autoLabel);
      autohideToggleBtn.setAttribute('title', autoLabel);
    }
    if (lowlightToggleBtn) {
      const lowLabel =
        lowLightMode === 'auto'
          ? pack.lowlightAutoLabel
          : lowLightMode === 'on'
            ? pack.lowlightOnLabel
            : pack.lowlightOffLabel;
      lowlightToggleBtn.setAttribute('aria-label', lowLabel);
      lowlightToggleBtn.setAttribute('title', lowLabel);
    }
    if (shareCopiedLabelEl) shareCopiedLabelEl.textContent = pack.shareCopiedLabel;
    if (manualHintLabelEl) manualHintLabelEl.textContent = pack.manualHideHintLabel;
  };
  applyChromeLabels(state.lang);

  const setLang = (next: Lang) => {
    if (state.lang === next) return;
    state.lang = next;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, next);
    } catch {
      // Ignore storage errors
    }
    applyChromeLabels(state.lang);
    globeModal.update(state.lang, state.location.id);
    testPanel.update(state.lang, state.weatherOverride, previewHourFloat !== null);
    hudDirty = true;
  };

  document.getElementById('lang-ko-btn')?.addEventListener('click', () => setLang('ko'));
  document.getElementById('lang-en-btn')?.addEventListener('click', () => setLang('en'));

  // Phase-tick preview: click a tick to ease the sky to that phase,
  // click it again (or use "Back to live") to return to real time.
  document.getElementById('sky-phase-ticks')?.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tick-idx]');
    if (!item) return;
    const keyframe = SKY_KEYFRAMES[Number(item.dataset.tickIdx)];
    if (!keyframe) return;
    previewHourFloat = previewHourFloat === keyframe.hour ? null : keyframe.hour;
    hudDirty = true;
    testPanel.update(state.lang, state.weatherOverride, previewHourFloat !== null);
  });

  // Wallpaper chrome controls: manual hide (button / double-click) and
  // 5s idle auto-hide, plus fullscreen. Pointer/touch only, no custom
  // keyboard shortcuts. All timers/listeners are torn down on pagehide.
  const IDLE_HIDE_MS = 5000;
  const MANUAL_HINT_MS = 2000;
  let manualHidden = false;
  let idleHidden = false;
  let overChrome = false;
  let idleTimer: number | undefined;
  let manualHintTimer: number | undefined;
  const chromeCleanups: Array<() => void> = [];

  const panelIsOpen = () =>
    testPanelEl ? !testPanelEl.classList.contains('hidden') : false;

  const scheduleIdle = () => {
    window.clearTimeout(idleTimer);
    // Suspended while disabled, manually hidden, hovering chrome, or panel open.
    if (!autoHideEnabled || manualHidden || overChrome || panelIsOpen()) return;
    idleTimer = window.setTimeout(() => {
      idleHidden = true;
      document.body.dataset.idleHidden = 'true';
    }, IDLE_HIDE_MS);
  };

  const noteActivity = (e?: Event) => {
    if (idleHidden) {
      idleHidden = false;
      document.body.dataset.idleHidden = 'false';
    }
    const t = e?.target as HTMLElement | null | undefined;
    overChrome =
      typeof t?.closest === 'function'
        ? Boolean(t.closest('#app-header, #app-footer'))
        : false;
    scheduleIdle();
  };

  const setManualHidden = (next: boolean) => {
    manualHidden = next;
    document.body.dataset.manualHidden = String(next);
    zenToggleBtn?.setAttribute('aria-pressed', String(next));
    if (zenToggleBtn) zenToggleBtn.dataset.active = String(next);
    window.clearTimeout(idleTimer);
    if (next) {
      idleHidden = false;
      document.body.dataset.idleHidden = 'false';
      testPanel.toggle(false);
      manualHintEl?.classList.add('manual-hint-visible');
      window.clearTimeout(manualHintTimer);
      manualHintTimer = window.setTimeout(() => {
        manualHintEl?.classList.remove('manual-hint-visible');
      }, MANUAL_HINT_MS);
    } else {
      manualHintEl?.classList.remove('manual-hint-visible');
      window.clearTimeout(manualHintTimer);
      scheduleIdle();
    }
  };

  const onZenToggleClick = () => setManualHidden(!manualHidden);
  zenToggleBtn?.addEventListener('click', onZenToggleClick);
  chromeCleanups.push(() => zenToggleBtn?.removeEventListener('click', onZenToggleClick));

  const onDblClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      typeof target?.closest === 'function' &&
      target.closest('button, a, #globe-modal, #weather-test-panel, header, footer')
    ) {
      return;
    }
    if (globeModal.openState) return;
    setManualHidden(!manualHidden);
  };
  window.addEventListener('dblclick', onDblClick);
  chromeCleanups.push(() => window.removeEventListener('dblclick', onDblClick));

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
  };
  fullscreenToggleBtn?.addEventListener('click', toggleFullscreen);
  chromeCleanups.push(() =>
    fullscreenToggleBtn?.removeEventListener('click', toggleFullscreen),
  );
  const onFullscreenChange = () => {
    const on = Boolean(document.fullscreenElement);
    if (fullscreenToggleBtn) {
      fullscreenToggleBtn.dataset.active = String(on);
      fullscreenToggleBtn.setAttribute('aria-pressed', String(on));
    }
  };
  document.addEventListener('fullscreenchange', onFullscreenChange);
  chromeCleanups.push(() =>
    document.removeEventListener('fullscreenchange', onFullscreenChange),
  );

  // Auto-hide preference: persisted, and the 5s idle timer only runs
  // while enabled (turning it off cancels the timer and un-hides chrome).
  const applyAutoHideState = () => {
    if (!autohideToggleBtn) return;
    autohideToggleBtn.dataset.active = String(autoHideEnabled);
    autohideToggleBtn.setAttribute('aria-pressed', String(autoHideEnabled));
    const pack = I18N[state.lang];
    const label = autoHideEnabled ? pack.autohideOnLabel : pack.autohideOffLabel;
    autohideToggleBtn.setAttribute('aria-label', label);
    autohideToggleBtn.setAttribute('title', label);
  };
  const onAutoHideToggle = () => {
    autoHideEnabled = !autoHideEnabled;
    try {
      localStorage.setItem(STORAGE_AUTOHIDE_KEY, String(autoHideEnabled));
    } catch {
      // Ignore storage errors; the in-memory state still applies.
    }
    applyAutoHideState();
    if (!autoHideEnabled) {
      window.clearTimeout(idleTimer);
      idleHidden = false;
      document.body.dataset.idleHidden = 'false';
    } else {
      scheduleIdle();
    }
  };
  autohideToggleBtn?.addEventListener('click', onAutoHideToggle);
  chromeCleanups.push(() =>
    autohideToggleBtn?.removeEventListener('click', onAutoHideToggle),
  );
  applyAutoHideState();

  // Low-light: auto (follows OS dark mode) -> on -> off, persisted.
  const applyLowLight = () => {
    const effective =
      lowLightMode === 'on' || (lowLightMode === 'auto' && lowLightMq.matches);
    document.documentElement.dataset.lowLight = String(effective);
    if (lowlightToggleBtn) {
      lowlightToggleBtn.dataset.mode = lowLightMode;
      lowlightToggleBtn.setAttribute('aria-pressed', String(effective));
      const pack = I18N[state.lang];
      const label =
        lowLightMode === 'auto'
          ? pack.lowlightAutoLabel
          : lowLightMode === 'on'
            ? pack.lowlightOnLabel
            : pack.lowlightOffLabel;
      lowlightToggleBtn.setAttribute('aria-label', label);
      lowlightToggleBtn.setAttribute('title', label);
    }
  };
  const onLowLightToggle = () => {
    lowLightMode = lowLightMode === 'auto' ? 'on' : lowLightMode === 'on' ? 'off' : 'auto';
    try {
      localStorage.setItem(STORAGE_LOW_LIGHT_KEY, lowLightMode);
    } catch {
      // Ignore storage errors; the in-memory state still applies.
    }
    applyLowLight();
  };
  lowlightToggleBtn?.addEventListener('click', onLowLightToggle);
  chromeCleanups.push(() =>
    lowlightToggleBtn?.removeEventListener('click', onLowLightToggle),
  );
  const onLowLightSystemChange = () => {
    if (lowLightMode === 'auto') applyLowLight();
  };
  if (typeof lowLightMq.addEventListener === 'function') {
    lowLightMq.addEventListener('change', onLowLightSystemChange);
    chromeCleanups.push(() => lowLightMq.removeEventListener('change', onLowLightSystemChange));
  } else if (typeof lowLightMq.addListener === 'function') {
    lowLightMq.addListener(onLowLightSystemChange);
    chromeCleanups.push(() => lowLightMq.removeListener(onLowLightSystemChange));
  }
  applyLowLight();

  // Share: OS share sheet on touch devices with Web Share API, otherwise
  // copy the site URL with a brief check + label feedback on the button.
  let shareFeedbackTimer: number | undefined;
  const copySiteLink = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.origin);
    } catch {
      // Clipboard unavailable in this context; feedback still confirms tap.
    }
    if (shareBtn) shareBtn.dataset.copied = 'true';
    window.clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = window.setTimeout(() => {
      if (shareBtn) delete shareBtn.dataset.copied;
    }, 1500);
  };
  const onShareClick = async () => {
    const isTouchDevice =
      window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (isTouchDevice && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'TEMPUS',
          text: I18N[state.lang].shareText(sharePhaseName, shareConditionLabel),
          url: window.location.origin,
        });
        return;
      } catch (err) {
        // User dismissed the sheet: stay silent instead of copying.
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    void copySiteLink();
  };
  shareBtn?.addEventListener('click', onShareClick);
  chromeCleanups.push(() => {
    shareBtn?.removeEventListener('click', onShareClick);
    window.clearTimeout(shareFeedbackTimer);
  });

  const onIdleActivity = (e: Event) => noteActivity(e);
  const activityEvents: Array<[string, AddEventListenerOptions]> = [
    ['mousemove', { passive: true }],
    ['mousedown', { passive: true }],
    ['wheel', { passive: true }],
    ['touchstart', { passive: true }],
  ];
  for (const [type, opts] of activityEvents) {
    window.addEventListener(type, onIdleActivity, opts);
    chromeCleanups.push(() => window.removeEventListener(type, onIdleActivity));
  }

  // Opening the weather panel suspends idle hiding; closing resumes it.
  const panelObserver = new MutationObserver(() => {
    if (panelIsOpen()) {
      window.clearTimeout(idleTimer);
    } else {
      scheduleIdle();
    }
  });
  if (testPanelEl) {
    panelObserver.observe(testPanelEl, { attributes: true, attributeFilter: ['class'] });
  }
  chromeCleanups.push(() => panelObserver.disconnect());

  scheduleIdle();

  window.addEventListener(
    'pagehide',
    () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(manualHintTimer);
      for (const cleanup of chromeCleanups) cleanup();
    },
    { once: true },
  );

  window.addEventListener(
    'pointermove',
    (e) => {
      noteActivity(e);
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
    noteActivity(e);
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, #globe-modal, #weather-test-panel, header, footer')) {
      return;
    }
    const eff = getEffectiveWeather();
    if (eff.condition === 'thunderstorm') {
      canvasEngine.triggerLightning(e.clientX);
    }
  });

  // No custom keyboard shortcuts for wallpaper controls (pointer/touch
  // only); Escape keeps its pre-existing modal/panel dismissal role.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const target = e.target as HTMLElement | null;
    if (typeof target?.closest === 'function' && target.closest('input, textarea, [contenteditable]')) {
      return;
    }
    if (globeModal.openState) globeModal.close();
    testPanel.toggle(false);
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

    // Smoothly interpolate displayHourFloat toward the target hour
    // (real time, a tick preview, or a city switch on the Globe map).
    const targetHourFloat = previewHourFloat ?? timeParts.hourFloat;
    let diff = targetHourFloat - displayHourFloat;
    if (diff > 12) diff -= 24;
    if (diff < -12) diff += 24;
    if (Math.abs(diff) > 0.0005) {
      displayHourFloat = (displayHourFloat + diff * Math.min(1, rawDt * 4.5) + 24) % 24;
    } else {
      displayHourFloat = targetHourFloat;
    }

    const eff = getEffectiveWeather();
    const solarElev = getSolarElevationDeg(now, state.location.lat, state.location.lon);
    const sky = interpolateSky(displayHourFloat, state.keyframes, {
      condition: eff.condition,
      intensity: eff.intensity,
      cloudCover: eff.cloudCover,
    });

    sharePhaseName = sky.phaseName[state.lang];
    shareConditionLabel =
      state.weather && state.weatherOverride === null
        ? state.weather.label[state.lang]
        : I18N[state.lang].conditions[eff.condition];

    // Sun altitude the shader shades with: preview-aware while ticking.
    const shaderSunAltitude =
      previewHourFloat !== null
        ? estimateSunAltitudeDeg(
            displayHourFloat,
            state.weather?.sunriseHour ?? 6.78,
            state.weather?.sunsetHour ?? 18.37,
          )
        : solarElev;

    // Low-light dim strength bucket follows the shaded sun altitude.
    const dimTone = shaderSunAltitude > 0 ? 'day' : 'night';
    if (dimTone !== lastDimTone) {
      lastDimTone = dimTone;
      lowlightDimEl?.setAttribute('data-tone', dimTone);
    }

    // Update Canvas
    canvasEngine.render(rawDt, {
      hourFloat: displayHourFloat,
      sunriseHour: state.weather?.sunriseHour ?? 6.78,
      sunsetHour: state.weather?.sunsetHour ?? 18.37,
      solarElevationDeg: solarElev,
      shaderSunAltitudeDeg:
        previewHourFloat !== null ? shaderSunAltitude : undefined,
      sunAzimuthDeg:
        previewHourFloat !== null
          ? undefined
          : getSolarAzimuthDeg(now, state.location.lat, state.location.lon),
      isDay: sky.isDay,
      condition: eff.condition,
      intensity: eff.intensity,
      cloudCover: eff.cloudCover,
      windSpeedMs: eff.windSpeedMs,
      windDirectionDeg: eff.windDirectionDeg,
      paletteStops: sky.hexStops,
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
        weatherFailed: state.weatherFailed,
        effectiveCondition: eff.condition,
        effectiveWindSpeedMs: eff.windSpeedMs,
        effectivePrecip: {
          precipitationMm: eff.precipitationMm,
          rainMm: eff.rainMm,
          snowfallCm: eff.snowfallCm,
        },
        isTestMode: state.weatherOverride !== null,
        engineLoading: !canvasEngine.ready && !canvasEngine.failed,
      });

      // Header logo + favicon follow the effective (incl. test-override)
      // condition; the controller rebuilds only when its key changes.
      brandLogo.update({
        hours: timeParts.hour,
        minutes: timeParts.minute,
        condition: eff.condition,
        sunAltitudeDeg: solarElev,
        paletteStops: sky.hexStops,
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
