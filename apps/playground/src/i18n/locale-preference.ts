import type { PlaygroundLocale } from "./locale";

export const localeStorageKey = "pano-view.playground.locale";

export function rememberPlaygroundLocale(locale: PlaygroundLocale) {
  try {
    window.localStorage.setItem(localeStorageKey, locale);
  } catch {
    // Navigation still works when persistent storage is unavailable.
  }
}
