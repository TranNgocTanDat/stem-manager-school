const PREFIX = 'stemmgr:'
export const DATA_VERSION = 2

export const storage = {
  get<T>(key: string, fallback: T): T {
    try { const raw = localStorage.getItem(PREFIX + key); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
  },
  set<T>(key: string, value: T) { localStorage.setItem(PREFIX + key, JSON.stringify(value)) },
  clearAll() { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)) },
}
