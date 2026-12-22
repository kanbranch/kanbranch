import { useSyncExternalStore } from "react";

/** Keeps a setting in this browser and tells every open tab, this one too. */
export function storeSetting(key: string, value: string): void {
  localStorage.setItem(key, value);
  tellThisTab(key, value);
}

/** Forgets a setting in this browser, so it has its default again, and tells every open tab. */
export function clearSetting(key: string): void {
  localStorage.removeItem(key);
  tellThisTab(key, null);
}

/** What is stored under `key` now, or null. */
export function readSetting(key: string): string | null {
  return localStorage.getItem(key);
}

/** What is stored under `key`, or null, current as it changes, here or in another tab. */
export function useStoredSetting(key: string): string | null {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(key));
}

/** Browsers send this event to the other tabs only. */
function tellThisTab(key: string, newValue: string | null): void {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
