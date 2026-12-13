import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import type { OverviewTile } from "../../../src/stats/overview";
import {
  STATUS_ICONS,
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
    { ...base, id: "housing", residents: 4, places: 6 },
    { ...base, id: "labor", freeShare: 33.4, workforce: undefined },
    { ...base, id: "labor", freeShare: null, workforce: undefined },
    { ...base, id: "energy", produced: 10, used: 4.6, withoutEnergy: 0 },
    {
      ...base,
      id: "construction",
      sites: 2,
      waitingForMaterials: 0,
      waitingForBuilders: 1,
    },
    { ...base, id: "education", children: 3, withoutPlace: 1 },
    { ...base, id: "leisure", withoutAccess: 2, capApplies: false },
  ];
  expect(tiles.map((tile) => getTileValue(t, tile))).toEqual([
    'statistics.overview.value.population {"residents":5}',
    'statistics.overview.value.satisfaction {"percent":62}',
    'statistics.overview.value.food {"stock":10,"capacity":50,"balance":"−1.3"}',
    'statistics.overview.value.housing {"residents":4,"places":6}',
    'statistics.overview.value.labor {"share":33}',
    "statistics.overview.value.laborNone {}",
    'statistics.overview.value.energy {"used":4.6,"produced":10}',
    'statistics.overview.value.construction {"sites":2}',
    'statistics.overview.value.education {"children":3,"withoutPlace":1}',
    'statistics.overview.value.leisure {"withoutAccess":2}',
  ]);
});

test("the change exists for population and satisfaction only", () => {
  const population = (change: number | null): OverviewTile => ({
    ...base,
    id: "population",
    residents: 5,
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
  ).toBe("+1.5");
  expect(
    getTileChange({ ...base, id: "housing", residents: 1, places: 2 }),
  ).toBeUndefined();
});

test("four tiles have a detail page and every status has an icon", () => {
  expect(
    (
      [
        "population",
        "satisfaction",
        "food",
        "housing",
        "labor",
        "energy",
        "construction",
        "education",
        "leisure",
      ] as const
    ).filter(hasDetail),
  ).toEqual(["population", "satisfaction", "food", "construction"]);
  expect(Object.keys(STATUS_ICONS)).toEqual([
    "neutral",
    "green",
    "yellow",
    "red",
  ]);
});
