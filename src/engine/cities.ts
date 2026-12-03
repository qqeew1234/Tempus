export interface CityPreset {
  readonly id: string;
  readonly name: {
    readonly ko: string;
    readonly en: string;
  };
  readonly country: {
    readonly ko: string;
    readonly en: string;
  };
  readonly lat: number;
  readonly lon: number;
  readonly timeZone: string;
}

export const WORLD_CITIES: readonly CityPreset[] = [
  {
    id: 'seoul',
    name: { ko: '서울', en: 'Seoul' },
    country: { ko: '대한민국', en: 'South Korea' },
    lat: 37.5665,
    lon: 126.978,
    timeZone: 'Asia/Seoul',
  },
  {
    id: 'tokyo',
    name: { ko: '도쿄', en: 'Tokyo' },
    country: { ko: '일본', en: 'Japan' },
    lat: 35.6762,
    lon: 139.6503,
    timeZone: 'Asia/Tokyo',
  },
  {
    id: 'singapore',
    name: { ko: '싱가포르', en: 'Singapore' },
    country: { ko: '싱가포르', en: 'Singapore' },
    lat: 1.3521,
    lon: 103.8198,
    timeZone: 'Asia/Singapore',
  },
  {
    id: 'sydney',
    name: { ko: '시드니', en: 'Sydney' },
    country: { ko: '호주', en: 'Australia' },
    lat: -33.8688,
    lon: 151.2093,
    timeZone: 'Australia/Sydney',
  },
  {
    id: 'dubai',
    name: { ko: '두바이', en: 'Dubai' },
    country: { ko: '아랍에미리트', en: 'UAE' },
    lat: 25.2048,
    lon: 55.2708,
    timeZone: 'Asia/Dubai',
  },
  {
    id: 'cairo',
    name: { ko: '카이로', en: 'Cairo' },
    country: { ko: '이집트', en: 'Egypt' },
    lat: 30.0444,
    lon: 31.2357,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'london',
    name: { ko: '런던', en: 'London' },
    country: { ko: '영국', en: 'United Kingdom' },
    lat: 51.5072,
    lon: -0.1276,
    timeZone: 'Europe/London',
  },
  {
    id: 'paris',
    name: { ko: '파리', en: 'Paris' },
    country: { ko: '프랑스', en: 'France' },
    lat: 48.8566,
    lon: 2.3522,
    timeZone: 'Europe/Paris',
  },
  {
    id: 'reykjavik',
    name: { ko: '레이캬비크', en: 'Reykjavik' },
    country: { ko: '아이슬란드', en: 'Iceland' },
    lat: 64.1466,
    lon: -21.9426,
    timeZone: 'Atlantic/Reykjavik',
  },
  {
    id: 'new-york',
    name: { ko: '뉴욕', en: 'New York' },
    country: { ko: '미국', en: 'United States' },
    lat: 40.7128,
    lon: -74.006,
    timeZone: 'America/New_York',
  },
  {
    id: 'san-francisco',
    name: { ko: '샌프란시스코', en: 'San Francisco' },
    country: { ko: '미국', en: 'United States' },
    lat: 37.7749,
    lon: -122.4194,
    timeZone: 'America/Los_Angeles',
  },
  {
    id: 'sao-paulo',
    name: { ko: '상파울루', en: 'São Paulo' },
    country: { ko: '브라질', en: 'Brazil' },
    lat: -23.5505,
    lon: -46.6333,
    timeZone: 'America/Sao_Paulo',
  },
] as const;

export const DEFAULT_CITY: CityPreset = WORLD_CITIES[0];
