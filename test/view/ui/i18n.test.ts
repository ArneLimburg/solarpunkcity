import { afterEach, expect, test, vi } from "vitest";
import de from "../../../src/view/ui/locales/de.json";
import en from "../../../src/view/ui/locales/en.json";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function keys(value: object, prefix = ""): string[] {
  return Object.entries(value)
    .flatMap(([key, child]) =>
      typeof child === "object"
        ? keys(child, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    )
    .sort();
}

async function load(language: string) {
  const documentElement = { lang: "" };
  vi.stubGlobal("navigator", { language });
  vi.stubGlobal("document", { documentElement });
  const module = await import("../../../src/view/ui/i18n");
  return { ...module, documentElement };
}

test("English and German have exactly the same keys", () => {
  expect(keys(de)).toEqual(keys(en));
  expect(keys(en).length).toBeGreaterThan(0);
});

test.each([
  ["de-DE", "de"],
  ["de", "de"],
  ["DE-at", "de"],
  ["en-US", "en"],
  ["fr", "en"],
])("chooses the language of %s", async (browserLanguage, expected) => {
  const {
    chooseLanguage,
    default: i18next,
    documentElement,
  } = await load(browserLanguage);
  expect(chooseLanguage(browserLanguage)).toBe(expected);
  expect(i18next.language).toBe(expected);
  expect(documentElement.lang).toBe(expected);
});

test("translates and falls back to English", async () => {
  const { default: i18next } = await load("de-DE");
  expect(i18next.t("menu.cancelPlacement")).toBe("Platzierung abbrechen");
  expect(i18next.t("menu.cancelPlacement", { lng: "fr" })).toBe(
    "Cancel placement",
  );
});
