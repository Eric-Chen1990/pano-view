import { readPlaygroundLocale, rememberPlaygroundLocale } from "./locale-preference";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PanoUiTranslationProvider } from "@ericchen1990/pano-view";
import {
  getPlaygroundHomeLocale,
  getPlaygroundHomePath,
  playgroundLocales,
  translateMessage,
  type PlaygroundLocale,
  type Translate,
} from "./locale";

type PlaygroundLanguage = {
  locale: PlaygroundLocale;
  setLocale: (locale: PlaygroundLocale) => void;
  t: Translate;
};

const LanguageContext = createContext<PlaygroundLanguage | null>(null);

function initialLocale(): PlaygroundLocale {
  const { pathname } = window.location;
  const homeLocale = pathname === "/" ? undefined : getPlaygroundHomeLocale(pathname);
  return homeLocale ?? readPlaygroundLocale() ?? browserLocale();
}

function browserLocale(): PlaygroundLocale {
  const tag = navigator.language.toLowerCase();
  const language = tag.split("-")[0];
  const match = playgroundLocales.find(({ id }) => id.toLowerCase() === tag)
    ?? playgroundLocales.find(({ id }) => id.split("-")[0] === language);
  return match?.id ?? "en";
}

export function PlaygroundLanguageProvider({ children }: { children: ReactNode }) {
  const [locale, updateLocale] = useState(initialLocale);

  useEffect(() => {
    function syncHomeLocale() {
      const homeLocale = getPlaygroundHomeLocale(window.location.pathname);
      if (!homeLocale) return;
      updateLocale(homeLocale);
    }

    window.addEventListener("popstate", syncHomeLocale);
    return () => window.removeEventListener("popstate", syncHomeLocale);
  }, []);

  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const homePath = getPlaygroundHomePath(locale);
    if (getPlaygroundHomeLocale(pathname) && pathname !== homePath) {
      window.history.replaceState(window.history.state, "", `${homePath}${search}${hash}`);
    }
  }, [locale]);

  const language = useMemo<PlaygroundLanguage>(() => ({
    locale,
    setLocale(next) {
      const { pathname, search, hash } = window.location;
      if (getPlaygroundHomeLocale(pathname) && next !== locale) {
        window.history.pushState(null, "", `${getPlaygroundHomePath(next)}${search}${hash}`);
      }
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
