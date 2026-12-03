/**
 * The web keeps a few short handoffs in sessionStorage (the consultation reason carried from Book to
 * checkout: src/lib/consultations/pendingConsultationReason.ts). React Native has no sessionStorage, so
 * those helpers would silently drop the reason. This gives them an in-memory one: it lasts while the app
 * runs and is never written to disk (the reason is health information). Import it once for its effect.
 */

type MemoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "clear" | "key"> & { readonly length: number };

const g = globalThis as unknown as { sessionStorage?: MemoryStorage };

if (!g.sessionStorage) {
  const items = new Map<string, string>();
  g.sessionStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

export {};
