import type { WeatherCondition, WeatherIntensity } from '../engine/skyPalette';

export type Lang = 'ko' | 'en';

export interface I18nPack {
  docTitle: string;
  loadingWeather: string;
  weatherError: string;
  sunriseLabel: string;
  sunsetLabel: string;
  windLabel: string;
  windUnit: string;
  tempGridLabel: string;
  weatherConditionGridLabel: string;
  precipLabel: string;
  rainLabel: string;
  snowLabel: string;
  syncLive: (timeStr: string) => string;
  testToggleLabel: string;
  testActiveLabel: string;
  testPanelTitle: string;
  testLiveBtn: string;
  testStrikeBtn: string;
  globeTitle: string;
  globeSubtitle: string;
  globeMyLocation: string;
  globeClose: string;
  zenToggleLabel: string;
  fullscreenToggleLabel: string;
  shareLabel: string;
  autohideOnLabel: string;
  autohideOffLabel: string;
  lowlightAutoLabel: string;
  lowlightOnLabel: string;
  lowlightOffLabel: string;
  windPresetCalm: string;
  windPresetBreeze: string;
  windPresetGale: string;
  windPresetStorm: string;
  presetStorm: string;
  presetBlizzard: string;
  presetHail: string;
  presetAurora: string;
  presetDust: string;
  presetRainbow: string;
  presetHeat: string;
  presetFrost: string;
  glassToggleLabel: string;
  timeSectionLabel: string;
  cloudSectionLabel: string;
  tempSectionLabel: string;
  timePresetDawn: string;
  timePresetSunrise: string;
  timePresetNoon: string;
  timePresetSunset: string;
  timePresetMidnight: string;
  shareCopiedLabel: string;
  shareText: (phaseName: string, conditionLabel: string) => string;
  manualHideHintLabel: string;
  appUpdatedToastLabel: string;
  copiedLabel: string;
  engineLoadingLabel: string;
  conditions: Record<WeatherCondition, string>;
  intensities: Record<WeatherIntensity, string>;
}

export const I18N: Record<Lang, I18nPack> = {
  ko: {
    docTitle: 'Tempus · 실시간 하늘과 날씨',
    loadingWeather: '실시간 날씨 동기화 중...',
    weatherError: '실시간 날씨를 불러오지 못했습니다. 잠시 후 다시 시도합니다.',
    sunriseLabel: '일출',
    sunsetLabel: '일몰',
    windLabel: '바람',
    windUnit: 'm/s',
    tempGridLabel: '기온',
    weatherConditionGridLabel: '상태',
    precipLabel: '강수',
    rainLabel: '강우',
    snowLabel: '강설',
    syncLive: (t) => `실시간 · ${t} 동기화`,
    testToggleLabel: '기상 테스트',
    testActiveLabel: '테스트 중',
    testPanelTitle: '기상 효과 테스트 도구',
    testLiveBtn: '실시간 복귀',
    testStrikeBtn: '번개 발생',
    globeTitle: '세계 주요 도시 실시간 관측',
    globeSubtitle: '도시 핀을 선택하면 해당 위치의 실시간 시각·하늘·날씨로 전환됩니다.',
    globeMyLocation: '현재 위치로',
    globeClose: 'ESC',
    zenToggleLabel: 'UI 숨기기',
    fullscreenToggleLabel: '전체화면',
    shareLabel: '공유하기',
    autohideOnLabel: '자동 숨김 켜짐',
    autohideOffLabel: '자동 숨김 꺼짐',
    lowlightAutoLabel: '저조도: 자동 (시스템 연동)',
    lowlightOnLabel: '저조도: 켜짐',
    lowlightOffLabel: '저조도: 꺼짐',
    windPresetCalm: '고요 0.5m/s',
    windPresetBreeze: '산들 3m/s',
    windPresetGale: '강풍 9m/s',
    windPresetStorm: '폭풍 16m/s',
    presetStorm: '폭풍/태풍',
    presetBlizzard: '눈보라',
    presetHail: '우박',
    presetAurora: '오로라',
    presetDust: '황사',
    presetRainbow: '무지개',
    presetHeat: '폭염',
    presetFrost: '혹한',
    glassToggleLabel: '유리창 빗방울',
    timeSectionLabel: '시간대 시뮬레이션',
    cloudSectionLabel: '운량 / 흐림도',
    tempSectionLabel: '기온',
    timePresetDawn: '새벽',
    timePresetSunrise: '일출',
    timePresetNoon: '정오',
    timePresetSunset: '일몰',
    timePresetMidnight: '심야',
    shareCopiedLabel: '링크 복사됨',
    shareText: (phaseName, conditionLabel) =>
      `${phaseName} 하늘 · ${conditionLabel} 날씨 — 실시간 월페이퍼 TEMPUS`,
    manualHideHintLabel: '화면 더블클릭으로 UI 표시',
    appUpdatedToastLabel: '새 기상 전선이 도착해 하늘을 새로 단장했습니다',
    copiedLabel: '복사됨',
    engineLoadingLabel: '동기화 중',
    conditions: {
      clear: '맑음',
      cloudy: '구름',
      fog: '안개',
      rain: '비',
      snow: '눈',
      thunderstorm: '천둥 · 번개',
    },
    intensities: {
      light: '약함',
      moderate: '보통',
      heavy: '강함',
    },
  },
  en: {
    docTitle: 'Tempus · Real-Time Sky & Weather',
    loadingWeather: 'Syncing live weather...',
    weatherError: 'Could not load live weather. Please try again shortly.',
    sunriseLabel: 'Sunrise',
    sunsetLabel: 'Sunset',
    windLabel: 'Wind',
    windUnit: 'm/s',
    tempGridLabel: 'Temp',
    weatherConditionGridLabel: 'Condition',
    precipLabel: 'Precip',
    rainLabel: 'Rain',
    snowLabel: 'Snow',
    syncLive: (t) => `LIVE · Synced ${t}`,
    testToggleLabel: 'Weather Lab',
    testActiveLabel: 'Testing',
    testPanelTitle: 'Weather Effect Test Tool',
    testLiveBtn: 'Back to Live',
    testStrikeBtn: 'Strike Bolt',
    globeTitle: 'Observe World Cities Live',
    globeSubtitle: 'Select a city pin to switch to its real-time local sky and weather.',
    globeMyLocation: 'My Location',
    globeClose: 'ESC',
    zenToggleLabel: 'Hide UI',
    fullscreenToggleLabel: 'Fullscreen',
    shareLabel: 'Share',
    autohideOnLabel: 'Auto-hide: On',
    autohideOffLabel: 'Auto-hide: Off',
    lowlightAutoLabel: 'Low-light: Auto',
    lowlightOnLabel: 'Low-light: On',
    lowlightOffLabel: 'Low-light: Off',
    windPresetCalm: 'Calm 0.5m/s',
    windPresetBreeze: 'Breeze 3m/s',
    windPresetGale: 'Gale 9m/s',
    windPresetStorm: 'Storm 16m/s',
    presetStorm: 'Storm/Typhoon',
    presetBlizzard: 'Blizzard',
    presetHail: 'Hail',
    presetAurora: 'Aurora',
    presetDust: 'Yellow dust',
    presetRainbow: 'Rainbow',
    presetHeat: 'Heat haze',
    presetFrost: 'Deep freeze',
    glassToggleLabel: 'Rain on glass',
    timeSectionLabel: 'Time of day',
    cloudSectionLabel: 'Cloud cover / overcast',
    tempSectionLabel: 'Temperature',
    timePresetDawn: 'Dawn',
    timePresetSunrise: 'Sunrise',
    timePresetNoon: 'Noon',
    timePresetSunset: 'Sunset',
    timePresetMidnight: 'Midnight',
    shareCopiedLabel: 'Link copied',
    shareText: (phaseName, conditionLabel) =>
      `${phaseName} sky · ${conditionLabel} — realtime wallpaper by TEMPUS`,
    manualHideHintLabel: 'Double-click to show UI',
    appUpdatedToastLabel: 'A fresh weather front arrived — sky updated',
    copiedLabel: 'Copied',
    engineLoadingLabel: 'Syncing',
    conditions: {
      clear: 'Clear',
      cloudy: 'Cloudy',
      fog: 'Fog',
      rain: 'Rain',
      snow: 'Snow',
      thunderstorm: 'Thunderstorm',
    },
    intensities: {
      light: 'Light',
      moderate: 'Moderate',
      heavy: 'Heavy',
    },
  },
};
