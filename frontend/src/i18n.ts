/**
 * Interface language (Arabic default, English optional) — react-i18next.
 *
 * Keys are the Arabic texts themselves: `tr("الرئيسية")` returns the English entry from locales/en.json when the
 * language is English, and the Arabic key otherwise (or when a translation is missing). Interpolation: `{{v0}}`.
 *
 * The language is read once at start-up (localStorage) and switching reloads the page. That keeps it simple:
 * module-level labels (navigation, enums, FAQ) are evaluated in the right language, and the right Bootstrap
 * build (RTL or LTR) is loaded before the first render. Must be imported before App (see main.tsx).
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";

export type Lang = "ar" | "en";
const STORAGE_KEY = "lang";

export const lang: Lang = (() => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
})();

export const isEnglish = lang === "en";
/** BCP-47 locale for dates and numbers. */
export const locale = isEnglish ? "en-GB" : "ar-SY";

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en as Record<string, string> } },
  lng: lang,
  fallbackLng: false,
  keySeparator: false, // keys are sentences: dots and colons are text, not paths
  nsSeparator: false,
  interpolation: { escapeValue: false }, // React escapes
  returnEmptyString: false,
  initAsync: false,
});

document.documentElement.lang = lang;
document.documentElement.dir = isEnglish ? "ltr" : "rtl";
if (isEnglish) document.title = (en as Record<string, string>)[document.title] ?? document.title;

/** Translate an Arabic UI text (the text is its own key). */
export function tr(text: string, values?: Record<string, unknown>): string {
  return i18n.t(text, { ...values, defaultValue: text }) as string;
}

export function setLanguage(next: Lang) {
  if (next === lang) return;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* private mode: stays Arabic */
  }
  window.location.reload();
}

export default i18n;
