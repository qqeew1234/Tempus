import { describe, expect, it, vi } from 'vitest';
import { checkForAppUpdate, consumeJustUpdatedFlag } from '../autoUpdate';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe('checkForAppUpdate', () => {
  it('does not reload when buildId matches', async () => {
    const reloadImpl = vi.fn();
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ buildId: 'build-1' }),
    }) as unknown as typeof fetch;

    const reloaded = await checkForAppUpdate({
      currentBuildId: 'build-1',
      fetchImpl,
      reloadImpl,
      storage: makeMemoryStorage(),
    });

    expect(reloaded).toBe(false);
    expect(reloadImpl).not.toHaveBeenCalled();
  });

  it('reloads once when a newer buildId is detected and prevents reload loops', async () => {
    const reloadImpl = vi.fn();
    const storage = makeMemoryStorage();
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ buildId: 'build-2' }),
    }) as unknown as typeof fetch;

    const first = await checkForAppUpdate({
      currentBuildId: 'build-1',
      fetchImpl,
      reloadImpl,
      storage,
    });
    const second = await checkForAppUpdate({
      currentBuildId: 'build-1',
      fetchImpl,
      reloadImpl,
      storage,
    });

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(reloadImpl).toHaveBeenCalledTimes(1);
    expect(consumeJustUpdatedFlag(storage)).toBe(true);
    expect(consumeJustUpdatedFlag(storage)).toBe(false);
  });

  it('fails silently on network errors', async () => {
    const reloadImpl = vi.fn();
    const fetchImpl = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;

    const reloaded = await checkForAppUpdate({
      currentBuildId: 'build-1',
      fetchImpl,
      reloadImpl,
      storage: makeMemoryStorage(),
    });

    expect(reloaded).toBe(false);
    expect(reloadImpl).not.toHaveBeenCalled();
  });
});
