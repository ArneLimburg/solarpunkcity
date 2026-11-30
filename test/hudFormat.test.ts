import i18next from "i18next";
import { expect, test } from "vitest";
import type { GameState } from "../src/game";
import de from "../src/locales/de.json";
import en from "../src/locales/en.json";
import {
  formatConstructionSites,
  formatEnergy,
  formatFood,
  formatFreeRow,
  formatPercent,
  formatPlanks,
  formatPopulation,
  formatSatisfactionDetail,
  formatWood,
  formatWorkersButton,
  formatFactor,
  getFurtherStocks,
  WEATHER_ICONS,
} from "../src/hudFormat";
import { emptyResources } from "../src/resources";
import { WEATHER_TYPES } from "../src/weather";

const i18n = i18next.createInstance();
void i18n.init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: "en",
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");
const tDe = i18n.getFixedT("de");

test("weather types, life stages and activities have a translation", () => {
  const stages = ["Child", "Adult", "Retired"];
  const activities = [
    "Walking",
    "Walking to the community garden",
    "Tending the community garden",
    "Walking to construction site",
    "Building",
    "Walking to farm",
    "Farming",
    "Walking to forest",
    "Working in the forest",
    "Walking to sawmill",
    "Sawing planks",
    "Working",
    "Gardening",
    "Observing a butterfly",
    "Hiking",
    "Going home",
    "At home",
    "Idle",
  ];
  for (const [group, ids] of [
    ["weather", WEATHER_TYPES],
    ["lifeStage", stages],
    ["activity", activities],
  ] as const) {
    expect(Object.keys(en[group])).toEqual(ids);
    expect(Object.keys(de[group])).toEqual(ids);
    // English shows the ID itself
    for (const id of ids) expect(t(`${group}.${id}`)).toBe(id);
  }
  expect(tDe("weather.Sunny")).toBe("Sonnig");
  expect(tDe("activity.Idle")).toBe("Untätig");
});

test("every weather type has its icon", () => {
  expect(WEATHER_TYPES.map((type) => WEATHER_ICONS[type])).toEqual([
    "sunny",
    "cloud",
    "rainy",
    "air",
    "thunderstorm",
  ]);
});

test("weather factors are formatted in whole percent", () => {
  expect(formatFactor(1.25)).toBe("125 %");
  expect(formatFactor(0)).toBe("0 %");
  expect(formatFactor(0.7049)).toBe("70 %");
});

const state: GameState = {
  achieved: ["wood", "food", "labor"],
  resources: { ...emptyResources, food: 18.7, wood: 38.2, labor: 3 },
  capacity: { ...emptyResources, wood: 100, food: 100 },
  population: 12.4,
  residents: [],
  housing: 15,
  ecology: 80.5,
  satisfaction: 70,
  satisfactionFactors: [],
  history: [],
  ageBands: [],
  lifeStageCounts: { Child: 0, Adult: 0, Retired: 0 },
  freeLaborShare: 25.9,
  laborFactor: 60.2,
  workEfficiency: 1,
  foodBalance: 2.6,
  constructionSites: 2,
  sitesWaitingForWood: 0,
  workforce: {
    food: 4,
    construction: 3,
    production: 0,
    forestry: 2,
    education: 0,
    free: 3,
  },
  week: 0,
  energyProduced: 0,
  energyUsed: 0,
  buildingsWithoutEnergy: 0,
  weather: { type: "Cloudy", sun: 1, wind: 1 },
  drought: false,
  frost: false,
};

test("people, food and wood", () => {
  expect(formatPopulation(state)).toBe("12 / 15");
  expect(formatFood(state, t)).toBe("18 / 100 (+2/wk)");
  expect(formatFood({ ...state, foodBalance: -1.5 }, t)).toBe(
    "18 / 100 (−1/wk)",
  );
  expect(formatFood(state, tDe)).toBe("18 / 100 (+2/Wo.)");
  expect(formatWood(state)).toBe("38 / 100");
});

test("energy as used / produced", () => {
  expect(formatEnergy({ ...state, energyUsed: 6, energyProduced: 10 })).toBe(
    "6 / 10",
  );
});

test("workers", () => {
  expect(formatWorkersButton(state, t)).toBe("Workers: 3 free");
  expect(formatWorkersButton(state, tDe)).toBe("Arbeiter: 3 frei");
  expect(formatFreeRow(state, state.workforce!)).toBe("3 (25 %)");
});

test("ecology, satisfaction and construction sites", () => {
  expect(formatPercent(80.5)).toBe("80 %");
  expect(formatSatisfactionDetail(state, t)).toBe("ecology 80 %, work 60 %");
  expect(formatConstructionSites(state, t)).toBe("2");
  expect(formatConstructionSites({ ...state, sitesWaitingForWood: 1 }, t)).toBe(
    "2 (1 waiting for material)",
  );
});

test("planks as stock and capacity", () => {
  expect(
    formatPlanks({
      ...state,
      resources: { ...state.resources, planks: 12.8 },
      capacity: { ...state.capacity, planks: 20 },
    }),
  ).toBe("12 / 20");
});

test("further stocks only above 0, wood and planks have their own entry", () => {
  expect(getFurtherStocks(state.resources)).toEqual([]);
  expect(
    getFurtherStocks({
      ...state.resources,
      wood: 5,
      planks: 7,
      ore: 2,
      steel: 0,
    }),
  ).toEqual(["ore"]);
});
