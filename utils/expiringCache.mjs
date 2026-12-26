// creates expiring cache
export function createExpiringCache(limit, ttl, now = Date.now) {
  const entries = new Map();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      if (entry.expiresAt <= now()) return undefined;
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value, expiresAt = now() + ttl) {
      entries.delete(key);
      entries.set(key, { value, expiresAt });
      if (entries.size > limit) entries.delete(entries.keys().next().value);
    },
    clear() {
      entries.clear();
    },
  };
}
