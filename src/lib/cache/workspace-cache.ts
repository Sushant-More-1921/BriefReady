const memoryCache = new Map<string, unknown>();

export function getWorkspaceCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  const hit = memoryCache.get(key);
  return hit !== undefined ? (hit as T) : null;
}

export function setWorkspaceCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  memoryCache.set(key, value);
}

export function invalidateWorkspaceCache(prefix: string): void {
  if (typeof window === "undefined") return;
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}
