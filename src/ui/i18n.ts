import type { WeatherCondition, WeatherIntensity } from '../engine/skyPalette';

export type Lang = 'ko' | 'en';

export interface I18nPack {
  docTitle: string;
  loadingWeather: string;
  weatherError: string;
  solarElevationLabel: string;
  sunriseLabel: string;
  sunsetLabel: string;
  windLabel: string;
  windUnit: string;
  precipLabel: string;
  rainLabel: string;
  snowLabel: string;
  syncLive: (timeStr: string) => string;
  testModeLabel: string;
  testToggleLabel: string;
  testPanelTitle: string;
  testPanelSubtitle: string;
  testLiveBtn: string;
  testIntensityLabel: string;
  testStrikeBtn: string;
  globeTitle: string;
  globeSubtitle: string;
  globeMyLocation: string;
  globeClose: string;
  hints: Record<WeatherCondition, string>;
  conditions: Record<WeatherCondition, string>;
  intensities: Record<WeatherIntensity, string>;
}

export const I18N: Record<Lang, I18nPack> = {
  ko: {
    docTitle: 'Tempus · 실시간 하늘과 날씨',
    loadingWeather: '실시간 날씨 동기화 중...',
    weatherError: '실시간 날씨를 불러오지 못했습니다. 잠시 후 다시 시도합니다.',
    solarElevationLabel: '태양 고도',
    sunriseLabel: '일출',
    sunsetLabel: '일몰',
    windLabel: '풍속',
    windUnit: 'm/s',
    precipLabel: '강수',
    rainLabel: '강우',
    snowLabel: '강설',
    syncLive: (t) => `실시간 · ${t} 동기화`,
    testModeLabel: '기상 테스트 모드',
    testToggleLabel: '기상 테스트',
    testPanelTitle: '기상 효과 테스트 도구',
    testPanelSubtitle: '하늘 시간대는 실시간으로 유지되며 기상 효과만 테스트합니다.',
    testLiveBtn: '실시간 복귀',
    testIntensityLabel: '강도',
    testStrikeBtn: '번개 발생',
    globeTitle: '세계 주요 도시 실시간 관측',
    globeSubtitle: '도시 핀을 선택하면 해당 위치의 실시간 시각·하늘·날씨로 전환됩니다.',
    globeMyLocation: '현재 위치로',
    globeClose: 'ESC',
    hints: {
      clear: '커서를 움직여 대기의 빛을 느껴보세요.',
      cloudy: '실시간 운량과 바람에 따라 구름이 흘러갑니다.',
      fog: '커서를 움직이면 주변 안개가 부드럽게 걷힙니다.',
      rain: '커서가 보이지 않는 우산이 되어 빗줄기를 갈라냅니다.',
      snow: '커서를 휘저으면 눈송이가 바람을 따라 흩날립니다.',
      thunderstorm: '화면을 클릭하거나 탭하면 해당 상공에서 번개가 내리칩니다.',
    },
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
    solarElevationLabel: 'Solar Elev',
    sunriseLabel: 'Sunrise',
    sunsetLabel: 'Sunset',
    windLabel: 'Wind',
    windUnit: 'm/s',
    precipLabel: 'Precip',
    rainLabel: 'Rain',
    snowLabel: 'Snow',
    syncLive: (t) => `LIVE · Synced ${t}`,
    testModeLabel: 'Weather Test Mode',
    testToggleLabel: 'Weather Lab',
    testPanelTitle: 'Weather Effect Test Tool',
    testPanelSubtitle: 'Sky time remains real-time; only weather effects are simulated.',
    testLiveBtn: 'Back to Live',
    testIntensityLabel: 'Intensity',
    testStrikeBtn: 'Strike Bolt',
    globeTitle: 'Observe World Cities Live',
    globeSubtitle: 'Select a city pin to switch to its real-time local sky and weather.',
    globeMyLocation: 'My Location',
    globeClose: 'ESC',
    hints: {
      clear: 'Move your cursor to interact with the atmospheric glow.',
      cloudy: 'Cloud layers drift with real-time wind and cloud cover.',
      fog: 'Move your cursor to gently part the surrounding mist.',
      rain: 'Your cursor acts as an invisible umbrella deflecting raindrops.',
      snow: 'Sweep your cursor to swirl snowflakes in the wind.',
      thunderstorm: 'Click or tap anywhere in the sky to trigger a lightning bolt.',
    },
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
