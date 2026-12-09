import { describe, expect, it } from 'vitest';
import { I18N } from '../i18n';

function keyShape(value: unknown): unknown {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'function') return 'function';
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, keyShape(v)]),
    );
  }
  return typeof value;
}

describe('i18n packs', () => {
  it('keeps ko/en key shapes identical', () => {
    expect(keyShape(I18N.en)).toEqual(keyShape(I18N.ko));
  });

  it('has no empty user-facing strings', () => {
    const walk = (value: unknown) => {
      if (typeof value === 'string') expect(value.trim()).not.toBe('');
      else if (value && typeof value === 'object') Object.values(value).forEach(walk);
    };
    walk(I18N.ko);
    walk(I18N.en);
  });
});
