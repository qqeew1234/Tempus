import { describe, expect, it } from 'vitest';
import { mapWmoCode } from '../weatherService';

describe('weatherService.mapWmoCode', () => {
  it('maps clear and cloudy WMO codes accurately', () => {
    expect(mapWmoCode(0).condition).toBe('clear');
    expect(mapWmoCode(2).condition).toBe('cloudy');
    expect(mapWmoCode(3)).toMatchObject({ condition: 'cloudy', intensity: 'heavy' });
  });

  it('maps fog codes accurately', () => {
    expect(mapWmoCode(45).condition).toBe('fog');
    expect(mapWmoCode(48)).toMatchObject({ condition: 'fog', intensity: 'heavy' });
  });

  it('maps drizzle, rain, and shower codes accurately', () => {
    expect(mapWmoCode(51)).toMatchObject({ condition: 'rain', intensity: 'light' });
    expect(mapWmoCode(63)).toMatchObject({ condition: 'rain', intensity: 'moderate' });
    expect(mapWmoCode(65)).toMatchObject({ condition: 'rain', intensity: 'heavy' });
    expect(mapWmoCode(82)).toMatchObject({ condition: 'rain', intensity: 'heavy' });
  });

  it('maps snow codes accurately', () => {
    expect(mapWmoCode(71)).toMatchObject({ condition: 'snow', intensity: 'light' });
    expect(mapWmoCode(75)).toMatchObject({ condition: 'snow', intensity: 'heavy' });
    expect(mapWmoCode(86)).toMatchObject({ condition: 'snow', intensity: 'heavy' });
  });

  it('maps thunderstorm codes accurately', () => {
    expect(mapWmoCode(95).condition).toBe('thunderstorm');
    expect(mapWmoCode(99)).toMatchObject({ condition: 'thunderstorm', intensity: 'heavy' });
  });
});
