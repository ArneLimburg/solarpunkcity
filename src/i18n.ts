import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import de from "./locales/de.json";
import en from "./locales/en.json";

export type Language = "en" | "de";

// German if the browser language starts with "de" (case-insensitive), otherwise English
export function chooseLanguage(browserLanguage: string): Language {
  return browserLanguage.toLowerCase().startsWith("de") ? "de" : "en";
}

const lng = chooseLanguage(navigator.language);
document.documentElement.lang = lng;

void i18next.use(initReactI18next).init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng,
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

export default i18next;
