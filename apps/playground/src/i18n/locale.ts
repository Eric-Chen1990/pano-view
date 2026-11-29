import { chineseHome } from "../public-content";
import { zhCN } from "./zh-CN";

export const playgroundLocales = [
  { id: "en", nativeName: "English", homePath: "/" },
  { id: "zh-CN", nativeName: "简体中文", homePath: chineseHome },
] as const;

export type PlaygroundLocale = (typeof playgroundLocales)[number]["id"];

export function isPlaygroundLocale(value: string | null): value is PlaygroundLocale {
  return playgroundLocales.some((item) => item.id === value);
}

export function getPlaygroundHomeLocale(pathname: string): PlaygroundLocale | undefined {
  return playgroundLocales.find((item) => item.homePath === pathname)?.id;
}

export function getPlaygroundHomePath(locale: PlaygroundLocale): string {
  return playgroundLocales.find((item) => item.id === locale)?.homePath ?? "/";
}

type MessageValues = Readonly<Record<string, string | number>>;

export type LocalizedMessage = string | { text: string; values: MessageValues };
export type Translate = (message: LocalizedMessage, values?: MessageValues) => string;

export function message(text: string, values: MessageValues): LocalizedMessage {
  return { text, values };
}

export function translateMessage(locale: PlaygroundLocale, message: LocalizedMessage, values?: MessageValues) {
  const key = typeof message === "string" ? message : message.text;
  const parameters = typeof message === "string" ? values : message.values;
  const text = locale === "zh-CN" && Object.prototype.hasOwnProperty.call(zhCN, key) ? zhCN[key] : key;
  return parameters
    ? text.replace(/\{(\w+)\}/g, (token, key: string) => String(parameters[key] ?? token))
    : text;
}
