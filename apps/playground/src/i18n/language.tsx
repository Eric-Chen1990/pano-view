import { localeStorageKey, rememberPlaygroundLocale } from "./locale-preference";
import { chineseHome } from "../public-content";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { PanoUiTranslationProvider } from "@ericchen1990/pano-view";
import { isPlaygroundLocale, translateMessage, type PlaygroundLocale, type Translate } from "./locale";

type PlaygroundLanguage = {
  locale: PlaygroundLocale;
  setLocale: (locale: PlaygroundLocale) => void;
  t: Translate;
};

const LanguageContext = createContext<PlaygroundLanguage | null>(null);

function initialLocale(): PlaygroundLocale {
  if (window.location.pathname === chineseHome) return "zh-CN";
  if (window.location.pathname === "/") return "en";

  try {
    const stored = window.localStorage.getItem(localeStorageKey);
    return isPlaygroundLocale(stored) ? stored : "en";
  } catch {
    return "en";
  }
}

export function PlaygroundLanguageProvider({ children }: { children: ReactNode }) {
  const [locale, updateLocale] = useState(initialLocale);
  const language = useMemo<PlaygroundLanguage>(() => ({
    locale,
    setLocale(next) {
      updateLocale(next);
      rememberPlaygroundLocale(next);
    },
    t: (message, values) => translateMessage(locale, message, values),
  }), [locale]);

  return (
    <LanguageContext.Provider value={language}>
      <PanoUiTranslationProvider translate={language.t}>
        {children}
      </PanoUiTranslationProvider>
    </LanguageContext.Provider>
  );
}

export function usePlaygroundLanguage(): PlaygroundLanguage {
  const language = useContext(LanguageContext);
  if (!language) throw new Error("Missing PlaygroundLanguageProvider");
  return language;
}
