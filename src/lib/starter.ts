const STARTER_KEY = "tmb:selected-question";

let cached: string | null | undefined;
let storageBound = false;
const listeners = new Set<() => void>();

function readStored() {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(STARTER_KEY);
  } catch {
    return null;
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function handleStorage(event: StorageEvent) {
  if (event.key !== STARTER_KEY) return;
  cached = event.newValue;
  notify();
}

export function getSelectedStarter() {
  if (typeof window === "undefined") return null;
  if (cached === undefined) cached = readStored();
  return cached;
}

export function getServerStarter(): string | null {
  return null;
}

export function setSelectedStarter(value: string | null) {
  cached = value;
  if (typeof window !== "undefined") {
    try {
      if (value) window.sessionStorage.setItem(STARTER_KEY, value);
      else window.sessionStorage.removeItem(STARTER_KEY);
    } catch {
      // Storage can be unavailable in private or restricted browsing contexts.
    }
  }
  notify();
}

export function subscribeToStarter(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined" && !storageBound) {
    storageBound = true;
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined" && storageBound) {
      storageBound = false;
      window.removeEventListener("storage", handleStorage);
    }
  };
}
