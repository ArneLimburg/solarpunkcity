import i18next from "i18next";
import { expect, test } from "vitest";
import de from "../../../src/view/ui/locales/de.json";
import en from "../../../src/view/ui/locales/en.json";
import type { FactorReport } from "../../../src/population/satisfaction";
import {
  FACTOR_ICONS,
  formatChange,
  formatContribution,
  getFactorSections,
  getSatisfactionChange,
  getSatisfactionIcon,
  roundSatisfaction,
} from "../../../src/view/ui/satisfactionFormat";

const i18n = i18next.createInstance();
void i18n.init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: "en",
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");
const tDe = i18n.getFixedT("de");

test("the icon follows the rounded value", () => {
  expect(roundSatisfaction(59.6)).toBe(60);
  expect(getSatisfactionIcon(60)).toBe("sentiment_satisfied");
  expect(getSatisfactionIcon(59.6)).toBe("sentiment_satisfied");
  expect(getSatisfactionIcon(59)).toBe("sentiment_neutral");
  expect(getSatisfactionIcon(40)).toBe("sentiment_neutral");
  expect(getSatisfactionIcon(39)).toBe("sentiment_dissatisfied");
});

test("the change is left out in the first week", () => {
  expect(getSatisfactionChange(50, [])).toBeUndefined();
  expect(
    getSatisfactionChange(50, [{ week: 0, population: 1, satisfaction: 50 }]),
  ).toBeUndefined();
});

test("the change compares with the previous completed week", () => {
  const history = [
    { week: 0, population: 1, satisfaction: 50 },
    { week: 1, population: 1, satisfaction: 62.4 },
    { week: 2, population: 1, satisfaction: 70 },
  ];
  expect(getSatisfactionChange(65, history)).toBe(3);
  expect(getSatisfactionChange(50, history)).toBe(-12);
});

test("the change has a symbol, also without one", () => {
  expect(formatChange(3)).toBe("▲ 3");
  expect(formatChange(-2)).toBe("▼ 2");
  expect(formatChange(0)).toBe("● 0");
});

test("contributions carry their sign", () => {
  expect(formatContribution(12.2)).toBe("+12");
  expect(formatContribution(-4.6)).toBe("−5");
  expect(formatContribution(0.2)).toBe("±0");
  expect(formatContribution(-0.2)).toBe("±0");
});

const report = (
  id: FactorReport["id"],
  extra: Partial<FactorReport> = {},
): FactorReport => ({
  id,
  score: 62.5,
  contribution: 3.4,
  residents: 8,
  withoutPlace: 0,
  withoutAccess: 0,
  overloaded: 0,
  partialAccess: 0,
  overloadedParents: 0,
  ...extra,
});

test("a section per factor with icon, score, contribution and detail", () => {
  const sections = getFactorSections(
    [report("school", { contribution: -5, withoutPlace: 3 })],
    t,
  );
  expect(sections).toEqual([
    {
      id: "school",
      icon: "school",
      name: "School",
      score: "63",
      contribution: "−5",
      detail: "Children 6–17 · 3 of 8 without a place",
    },
  ]);
  expect(
    getFactorSections(
      [report("school", { contribution: -5, withoutPlace: 3 })],
      tDe,
    )[0].detail,
  ).toBe("Kinder 6–17 · 3 von 8 ohne Platz");
});

test("the school detail names overcrowded classes", () => {
  const [section] = getFactorSections(
    [report("school", { withoutPlace: 0, overcrowded: 4 })],
    t,
  );
  expect(section.detail).toContain("4 in overcrowded classes");
  const [german] = getFactorSections(
    [report("school", { overcrowded: 4 })],
    i18n.getFixedT("de"),
  );
  expect(german.detail).toContain("4 in überfüllten Klassen");
});

test("the school detail names the long way to school by bike", () => {
  const [section] = getFactorSections([report("school", { byBike: 3 })], t);
  expect(section.detail).toContain("3 with a long way to school by bike");
  const [german] = getFactorSections(
    [report("school", { byBike: 3 })],
    i18n.getFixedT("de"),
  );
  expect(german.detail).toContain("3 mit langem Schulweg per Fahrrad");
});

test("the daily life detail shows the residents with partly filled time", () => {
  const daily = report("dailyLife", {
    withoutAccess: 2,
    partialAccess: 3,
    overloaded: 1,
  });
  expect(getFactorSections([daily], t)[0].detail).toBe(
    "Ages 3+ · 2 without leisure · 3 partly · 1 overloaded",
  );
  expect(getFactorSections([daily], tDe)[0].detail).toBe(
    "Ab 3 Jahren · 2 ohne Freizeit · 3 teilweise · 1 überlastet",
  );
});

test("every factor has an icon and texts in both languages", () => {
  for (const id of Object.keys(FACTOR_ICONS) as FactorReport["id"][]) {
    for (const translate of [t, tDe]) {
      const [section] = getFactorSections([report(id)], translate);
      expect(section.icon).not.toBe("");
      expect(section.name).not.toContain("satisfaction.");
      expect(section.detail).not.toContain("satisfaction.");
    }
  }
});
