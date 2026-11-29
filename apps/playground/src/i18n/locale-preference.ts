import { isPlaygroundLocale, type PlaygroundLocale } from "./locale";

const localeStorageKey = "pano-view.playground.locale";

export function readPlaygroundLocale(): PlaygroundLocale | undefined {
  try {
    const stored = window.localStorage.getItem(localeStorageKey);
    return isPlaygroundLocale(stored) ? stored : undefined;
  } catch {
    return undefined;
  }
}

export function rememberPlaygroundLocale(locale: PlaygroundLocale) {
  try {
    window.localStorage.setItem(localeStorageKey, locale);
  } catch {
    // Navigation still works when persistent storage is unavailable.
  }
}
