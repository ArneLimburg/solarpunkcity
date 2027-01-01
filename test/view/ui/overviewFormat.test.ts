import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import type { OverviewHint, OverviewTile } from "../../../src/stats/overview";
import {
  STATUS_ICONS,
  getHintTexts,
  getTileChange,
  getTileValue,
  hasDetail,
} from "../../../src/view/ui/overviewFormat";

const t = ((key: string, options?: object) =>
  `${key} ${JSON.stringify(options ?? {})}`) as unknown as TFunction;

const base = { status: "green" } as const;

test("the value of each tile", () => {
  const tiles: OverviewTile[] = [
    {
      ...base,
      id: "population",
      residents: 5,
      citySize: "camp",
      change: 1,
      possibleGrowth: 2,
    },
    {
      ...base,
      id: "satisfaction",
      percent: 61.6,
      change: null,
      weakestFactor: null,
    },
    { ...base, id: "food", balance: -1.3, stock: 10.4, capacity: 50 },
    { ...base, id: "energy", produced: 10, used: 4.6, withoutEnergy: 0 },
    {
      ...base,
      id: "construction",
      sites: 2,
      waitingForMaterials: 0,
      waitingForBuilders: 1,
    },
    { ...base, id: "education", children: 3, toddlers: 2, withoutPlace: 1 },
  ];
  expect(tiles.map((tile) => getTileValue(t, tile))).toEqual([
    'statistics.overview.value.population {"residents":5}',
    'statistics.overview.value.satisfaction {"percent":62}',
    'statistics.overview.value.food {"stock":10,"capacity":50,"balance":"−1"}',
    'statistics.overview.value.energy {"used":"5","produced":"10"}',
    'statistics.overview.value.construction {"sites":2}',
    'statistics.overview.value.education {"children":3,"toddlers":2,"withoutPlace":1}',
  ]);
});

test("the texts of a leisure hint name the offer", () => {
  const texts = getHintTexts(t, {
    cause: { kind: "missingOffer", offer: "Cinema", count: 5 },
    hint: "leisureNoSite",
    values: { offer: "Cinema", count: 3 },
  });
  expect(texts.cause).toBe(
    'statistics.overview.cause.missingOffer {"offer":"statistics.overview.leisure.offer.Cinema {}","count":5}',
  );
  expect(texts.hint).toContain(
    '"offer":"statistics.overview.leisure.offer.Cinema {}"',
  );
  expect(texts.hint).toContain('"count":3');
  expect(texts.action).toBeUndefined();
});

test("the cause of missing local food names the reason", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "groceries", reason: "unstaffed", count: 7 },
    }),
  ).toEqual({
    cause: 'statistics.overview.cause.groceries.unstaffed {"count":7}',
  });
});

test("the cause of missing care names the reason", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "care", reason: "full", count: 4 },
    }),
  ).toEqual({
    cause: 'statistics.overview.cause.care.full {"count":4}',
  });
});

test("the texts of a hint", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "weakestFactor", factor: "school" },
      hint: "school",
      action: { kind: "build", category: "EDUCATION" },
    }),
  ).toEqual({
    cause:
      'statistics.overview.cause.weakestFactor {"name":"satisfaction.factors.school.name {}"}',
    hint: "statistics.overview.hint.school {}",
    action: "statistics.overview.action.build {}",
  });
});

test("the texts of the energy hints", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "withoutEnergy", count: 3, missing: 7 },
      hint: "weakSun",
      action: { kind: "build", category: "ENERGY" },
      extra: { kind: "highlight", query: { kind: "withoutEnergy" } },
    }),
  ).toEqual({
    cause: 'statistics.overview.cause.withoutEnergy {"count":3,"missing":7}',
    hint: "statistics.overview.hint.weakSun {}",
    action: "statistics.overview.action.build {}",
    extra: "statistics.overview.action.highlight {}",
  });
  expect(
    getHintTexts(t, {
      cause: { kind: "energyUsed", percent: 95 },
      hint: "generation",
      action: { kind: "build", category: "ENERGY" },
    }).cause,
  ).toBe('statistics.overview.cause.energyUsed {"percent":95}');
});

test("the texts of the hints of waiting sites", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "waitingSites", status: "waitingForBuilders", count: 2 },
      hint: "builders",
      action: { kind: "detail", page: "satisfaction" },
    }).cause,
  ).toBe('statistics.overview.cause.waitingForBuilders {"count":2}');
  expect(
    getHintTexts(t, {
      cause: { kind: "waitingForMaterial", material: "planks", count: 2 },
      hint: "producerMissingInput",
      producer: { type: "Steelworks", input: "ore" },
      action: {
        kind: "highlight",
        query: { kind: "producers", material: "planks" },
      },
    }),
  ).toEqual({
    cause:
      'statistics.overview.cause.waitingForMaterial {"count":2,"material":"demolish.resources.planks {}"}',
    hint: 'statistics.overview.hint.producerMissingInput {"producer":"building.Steelworks.name {}","input":"demolish.resources.ore {}"}',
    action: "statistics.overview.action.highlight {}",
  });
});

test("the cause of a food hint names the weeks left and the reason", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "food", weeks: 3, reason: "no-workers", count: 2 },
      hint: "foodLabor",
      action: { kind: "build", category: "SUPPLIES" },
    }).cause,
  ).toBe(
    'statistics.overview.cause.foodWeeks {"count":3} · statistics.overview.cause.food.no-workers {"count":2}',
  );
});

test("a food hint with a missing resource names it in cause and hint", () => {
  const texts = getHintTexts(t, {
    cause: {
      kind: "food",
      weeks: 3,
      reason: "missing-resources",
      count: 2,
      resource: "energy",
    },
    hint: "foodResources",
    values: { resource: "energy" },
  });
  expect(texts.cause).toBe(
    'statistics.overview.cause.foodWeeks {"count":3} · statistics.overview.cause.food.withoutResource {"count":2,"resource":"demolish.resources.energy {}"}',
  );
  expect(texts.hint).toBe(
    'statistics.overview.hint.foodResources {"resource":"demolish.resources.energy {}"}',
  );
});

test("the texts of the population causes", () => {
  const cause = (c: OverviewHint["cause"]) => getHintTexts(t, { cause: c });
  expect(cause({ kind: "hunger", change: -4, count: 3 })).toEqual({
    cause: 'statistics.overview.cause.hunger {"change":"−4","count":3}',
  });
  expect(cause({ kind: "deaths", change: -2, count: 2 })).toEqual({
    cause: 'statistics.overview.cause.deaths {"change":"−2","count":2}',
  });
  expect(cause({ kind: "lowSatisfaction" })).toEqual({
    cause: "statistics.overview.cause.lowSatisfaction {}",
  });
  expect(cause({ kind: "noHousing", homes: 0, places: 0 })).toEqual({
    cause: "statistics.overview.cause.noHousing {}",
  });
  expect(cause({ kind: "noHousing", homes: 1, places: 8 })).toEqual({
    cause:
      'statistics.overview.cause.noHousing {} statistics.overview.cause.homesBuilding {"count":1,"places":8}',
  });
});

test("the cause text of a daily life hint", () => {
  expect(
    getHintTexts(t, {
      cause: { kind: "dailyLife", free: 12, area: "construction", share: 30 },
      hint: "constructionLabor",
      action: { kind: "detail", page: "construction" },
    }).cause,
  ).toBe(
    'statistics.overview.cause.dailyLife {"free":12,"area":"statistics.overview.area.construction {}","share":30}',
  );
});

test("the change exists for population and satisfaction only", () => {
  const population = (change: number | null): OverviewTile => ({
    ...base,
    id: "population",
    residents: 5,
    citySize: "camp",
    change,
    possibleGrowth: 0,
  });
  expect(getTileChange(population(2))).toBe("+2");
  expect(getTileChange(population(-3))).toBe("−3");
  expect(getTileChange(population(0))).toBe("±0");
  expect(getTileChange(population(null))).toBeUndefined();
  expect(
    getTileChange({
      ...base,
      id: "satisfaction",
      percent: 50,
      change: 1.5,
      weakestFactor: null,
    }),
  ).toBe("+2");
  expect(
    getTileChange({
      ...base,
      id: "satisfaction",
      percent: 50,
      change: -0.3,
      weakestFactor: null,
    }),
  ).toBe("−<1");
  expect(
    getTileChange({
      ...base,
      id: "education",
      children: 1,
      toddlers: 0,
      withoutPlace: 0,
    }),
  ).toBeUndefined();
});

test("the texts of the education hints", () => {
  const cause = {
    kind: "schoolPlaces",
    withoutPlace: 4,
    waiting: 3,
    noReach: 0,
  } as const;
  expect(
    getHintTexts(t, {
      cause,
      hint: "schoolTeachers",
      values: { type: "School", teachers: 1, maxTeachers: 2 },
      action: { kind: "highlight", query: { kind: "schools", gap: "full" } },
    }),
  ).toEqual({
    cause:
      'statistics.overview.cause.withoutPlace {"count":4} · statistics.overview.cause.schoolFull {"count":3}',
    hint: 'statistics.overview.hint.schoolTeachers {"type":"School","teachers":1,"maxTeachers":2,"school":"building.School.name {}"}',
    action: "statistics.overview.action.highlight {}",
  });
  expect(
    getHintTexts(t, {
      cause: { ...cause, waiting: 0, noReach: 2 },
      hint: "noSchoolInReach",
      values: { count: 2 },
      action: { kind: "build", category: "EDUCATION" },
    }).cause,
  ).toBe(
    'statistics.overview.cause.withoutPlace {"count":4} · statistics.overview.cause.noSchoolInReach {"count":2}',
  );
});

test("six tiles have a detail page and every status has an icon", () => {
  expect(
    (
      [
        "population",
        "satisfaction",
        "food",
        "energy",
        "construction",
        "education",
      ] as const
    ).filter(hasDetail),
  ).toEqual([
    "population",
    "satisfaction",
    "food",
    "energy",
    "construction",
    "education",
  ]);
  expect(Object.keys(STATUS_ICONS)).toEqual([
    "neutral",
    "green",
    "yellow",
    "red",
  ]);
});
