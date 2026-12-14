const STORAGE_RELOADED_BUILD_KEY = 'tempus_reloaded_build_v1';
const STORAGE_JUST_UPDATED_KEY = 'tempus_just_updated_v1';
const DEFAULT_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const VISIBILITY_THROTTLE_MS = 30 * 1000;

export type UpdateStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface AutoUpdateOptions {
  currentBuildId: string;
  intervalMs?: number;
  versionUrl?: string;
  fetchImpl?: typeof fetch;
  reloadImpl?: () => void;
  storage?: UpdateStorage | null;
}

export function consumeJustUpdatedFlag(storage: UpdateStorage | null = safeSessionStorage()): boolean {
  try {
    if (storage?.getItem(STORAGE_JUST_UPDATED_KEY) !== 'true') return false;
    storage.removeItem(STORAGE_JUST_UPDATED_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function checkForAppUpdate(options: AutoUpdateOptions): Promise<boolean> {
  const {
    currentBuildId,
    versionUrl = '/version.json',
    fetchImpl = window.fetch.bind(window),
    reloadImpl = () => window.location.reload(),
    storage = safeSessionStorage(),
  } = options;

  if (!currentBuildId) return false;

  try {
    const sep = versionUrl.includes('?') ? '&' : '?';
    const res = await fetchImpl(`${versionUrl}${sep}t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return false;

    const data = (await res.json()) as { buildId?: unknown };
    const latestBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
    if (!latestBuildId || latestBuildId === currentBuildId) return false;

    try {
      if (storage?.getItem(STORAGE_RELOADED_BUILD_KEY) === latestBuildId) {
        return false;
      }
      storage?.setItem(STORAGE_RELOADED_BUILD_KEY, latestBuildId);
      storage?.setItem(STORAGE_JUST_UPDATED_KEY, 'true');
    } catch {
      // Proceed with reload even if storage is unavailable.
    }

    reloadImpl();
    return true;
  } catch {
    return false;
  }
}

export function startAutoUpdate(options: AutoUpdateOptions): () => void {
  const intervalMs = options.intervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  const reloadImpl = options.reloadImpl ?? (() => window.location.reload());
  const storage = options.storage ?? safeSessionStorage();
  let lastCheckAt = Date.now();
  let inFlight = false;

  const runCheck = () => {
    if (inFlight) return;
    inFlight = true;
    lastCheckAt = Date.now();
    void checkForAppUpdate(options).finally(() => {
      inFlight = false;
    });
  };

  const timer = window.setInterval(runCheck, intervalMs);

  const onVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastCheckAt < VISIBILITY_THROTTLE_MS) return;
    runCheck();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onPreloadError = () => {
    const marker = `preload:${options.currentBuildId}`;
    try {
      if (storage?.getItem(STORAGE_RELOADED_BUILD_KEY) === marker) return;
      storage?.setItem(STORAGE_RELOADED_BUILD_KEY, marker);
      storage?.setItem(STORAGE_JUST_UPDATED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    reloadImpl();
  };
  window.addEventListener('vite:preloadError', onPreloadError);

  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('vite:preloadError', onPreloadError);
  };
}

function safeSessionStorage(): UpdateStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
