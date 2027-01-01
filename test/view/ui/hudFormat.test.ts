import i18next from "i18next";
import { describe, expect, test } from "vitest";
import type { Resources } from "../../../src/engine/resources";
import type { GameState } from "../../../src/game/game";
import de from "../../../src/view/ui/locales/de.json";
import en from "../../../src/view/ui/locales/en.json";
import {
  formatBalance,
  formatChange,
  formatNextDelivery,
  getTransportRows,
  getWarnings,
  formatConstructionSites,
  formatEnergy,
  formatStoredEnergy,
  formatFood,
  formatFreeRow,
  formatPercent,
  formatPlanks,
  formatPopulation,
  formatStock,
  formatWater,
  wholeUnits,
  formatWood,
  formatFactor,
  getFurtherStocks,
  chooseEntries,
  getSlots,
  getWaitingSites,
  isLaborShort,
  WEATHER_ICONS,
  type HudEntry,
} from "../../../src/view/ui/hudFormat";
import { emptyResources } from "../../../src/engine/resources";
import { WEATHER_TYPES } from "../../../src/engine/weather";

const i18n = i18next.createInstance();
void i18n.init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: "en",
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");
const tDe = i18n.getFixedT("de");

test("the transport rows hide the rows with 0 and only wood waits in yards", () => {
  const none = { wood: 0, planks: 0, stone: 0, ore: 0, steel: 0, concrete: 0 };
  const totals = { onTheWay: { ...none, wood: 3.04 }, waiting: 5 };
  expect(getTransportRows(totals, "wood")).toEqual([
    { id: "onTheWay", amount: 3.04 },
    { id: "waiting", amount: 5 },
  ]);
  expect(getTransportRows(totals, "planks")).toEqual([]);
  expect(
    getTransportRows(
      { onTheWay: { ...none, planks: 2 }, waiting: 4 },
      "planks",
    ),
  ).toEqual([{ id: "onTheWay", amount: 2 }]);
  expect(
    getTransportRows({ onTheWay: { ...none, steel: 4 }, waiting: 4 }, "steel"),
  ).toEqual([{ id: "onTheWay", amount: 4 }]);
  expect(getTransportRows({ onTheWay: none, waiting: 0 }, "wood")).toEqual([]);
});

test("the next delivery is written in English and German", () => {
  const planks = { material: "planks", amount: 2, weeks: 3 } as const;
  expect(formatNextDelivery(planks, t)).toBe("2 planks in 3 weeks");
  expect(formatNextDelivery(planks, tDe)).toBe("2 Bretter in 3 Wochen");
  const one = { material: "planks", amount: 1, weeks: 1 } as const;
  expect(formatNextDelivery(one, t)).toBe("1 plank in 1 week");
  expect(formatNextDelivery(one, tDe)).toBe("1 Brett in 1 Woche");
  const wood = { material: "wood", amount: 1.5, weeks: 2 } as const;
  expect(formatNextDelivery(wood, t)).toBe("2 wood in 2 weeks");
  expect(formatNextDelivery(wood, tDe)).toBe("2 Holz in 2 Wochen");
  const little = { material: "planks", amount: 0.4, weeks: 1 } as const;
  expect(formatNextDelivery(little, t)).toBe("<1 plank in 1 week");
  expect(formatNextDelivery(little, tDe)).toBe("<1 Brett in 1 Woche");
  const none = { material: "wood", noWay: true } as const;
  expect(formatNextDelivery(none, t)).toBe("No way to this place");
  expect(formatNextDelivery(none, tDe)).toBe("Kein Weg zu diesem Ort");
});

test("weather types, life stages and activities have a translation", () => {
  const stages = ["Child", "Adult", "Retired"];
  const activities = [
    "Walking",
    "Walking to the community garden",
    "Tending the community garden",
    "Going to the playground",
    "Playing at the playground",
    "Going to the arcade",
    "Playing arcade games",
    "Going to the sports field",
    "Playing sports",
    "Going to the theater",
    "Watching a play",
    "Walking to the theater",
    "Rehearsing",
    "Going to the cinema",
    "Watching a film",
    "Going to the music school",
    "Practicing an instrument",
    "Walking to the cinema",
    "Showing a film",
    "Going to the club",
    "Dancing at the club",
    "Walking to the club",
    "Playing music",
    "Going to a concert",
    "Listening to a concert",
    "Walking to the stage",
    "Walking to the concert hall",
    "Playing a concert",
    "Going to the stadium",
    "Watching a match",
    "Walking to the stadium",
    "Playing a match",
    "Setting up the stage",
    "Walking to construction site",
    "Building",
    "Walking to farm",
    "Farming",
    "Walking to forest",
    "Working in the forest",
    "Walking to sawmill",
    "Sawing planks",
    "Walking to school",
    "Attending school",
    "Teaching",
    "Working",
    "Gardening",
    "Observing a butterfly",
    "Hiking",
    "Going home",
    "At home",
    "Idle",
    "Cycling to the community garden",
    "Cycling to the playground",
    "Cycling to the arcade",
    "Cycling to the sports field",
    "Cycling to the theater",
    "Cycling to the cinema",
    "Cycling to the music school",
    "Cycling to the club",
    "Cycling to a concert",
    "Cycling to the stage",
    "Cycling to the concert hall",
    "Cycling to the stadium",
    "Cycling to construction site",
    "Cycling to farm",
    "Cycling to forest",
    "Cycling to sawmill",
    "Cycling to school",
    "Cycling to work",
    "Cycling home",
    "Carries wood to the wood storage",
    "Carries wood to the sawmill",
    "Carries wood to the construction site",
    "Carries planks to the construction site",
    "Carries steel to the construction site",
    "Carries concrete to the construction site",
    "Carries ore to the steelworks",
    "Carries stone to the concrete plant",
    "Carries food to the supermarket",
    "Returns from a delivery",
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
    "foggy",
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
  citySize: "camp",
  ageBands: [],
  lifeStageCounts: { Child: 0, Adult: 0, Retired: 0 },
  toddlers: 0,
  housing: 15,
  ecology: 80.5,
  satisfaction: 70,
  satisfactionFactors: [],
  freeLaborShare: 25.9,
  workEfficiency: 1,
  foodBalance: 2.6,
  constructionSites: 2,
  sitesWaitingForWood: 0,
  workforce: {
    food: 4,
    construction: 3,
    maintenance: 0,
    production: 0,
    forestry: 2,
    education: 0,
    transport: 0,
    atHome: 0,
    free: 3,
  },
  transport: {
    onTheWay: { wood: 0, planks: 0, stone: 0, ore: 0, steel: 0, concrete: 0 },
    waiting: 0,
  },
  week: 0,
  energyProduced: 0,
  energyUsed: 0,
  buildingsWithoutEnergy: 0,
  energyStored: 0,
  energyCapacity: 0,
  energyReport: undefined,
  waterProduced: 0,
  waterUsed: 0,
  weather: { type: "Cloudy", sun: 1, wind: 1 },
  drought: false,
  frost: false,
  possibleGrowth: 1,
  populationChanges: { births: 0, newcomers: 0, deaths: 0, leavers: 0 },
  previousWeek: undefined,
  foodReport: undefined,
  siteReport: undefined,
  foodProducers: [],
  ecologyReport: undefined,
  schools: [],
  schoolGaps: { waiting: 0, withoutSchool: 0, homes: [] },
  groceryGaps: { noSource: 0, full: 0, unstaffed: 0 },
  careGaps: { noCenter: 0, full: 0, unstaffed: 0 },
  leisure: {
    offers: [],
    sites: [],
    unstaffedTheaters: [],
    unstaffedMusicSchools: [],
  },
};

test("people, food and wood", () => {
  expect(formatPopulation(state)).toBe("12 / 15");
  expect(formatFood(state)).toBe("18 / 100");
  expect(formatWood(state)).toBe("38 / 100");
});

test("the weekly balance has a sign and a whole number", () => {
  expect(formatBalance(3.54, t, "en")).toBe("+4 / wk");
  expect(formatBalance(-1.5, t, "en")).toBe("−2 / wk");
  expect(formatBalance(-0.3, t, "en")).toBe("−<1 / wk");
  expect(formatBalance(0, t, "en")).toBe("+0 / wk");
  expect(formatBalance(2, tDe, "de")).toBe("+2 / Wo.");
  expect(formatBalance(2.4, tDe, "de")).toBe("+2 / Wo.");
});

test("the change since the previous week", () => {
  expect(formatChange(10, undefined)).toBeUndefined();
  expect(formatChange(12.9, 10.2)).toBe("▲ 2");
  expect(formatChange(7, 10)).toBe("▼ 3");
  expect(formatChange(5.5, 5.1)).toBe("±0");
});

test("warnings for missing wood storage, missing energy and negative food", () => {
  expect(getWarnings(state)).toEqual([]);
  expect(
    getWarnings({
      ...state,
      capacity: { ...state.capacity, wood: 0 },
      buildingsWithoutEnergy: 1,
      foodBalance: -1,
    }),
  ).toEqual(["noWoodStorage", "withoutEnergy", "negativeFood"]);
  for (const warning of ["noWoodStorage", "withoutEnergy", "negativeFood"]) {
    expect(t(`status.warning.${warning}`)).not.toBe(
      `status.warning.${warning}`,
    );
    expect(tDe(`status.warning.${warning}`)).not.toBe(
      t(`status.warning.${warning}`),
    );
  }
});

test("energy as used / produced", () => {
  expect(formatEnergy({ ...state, energyUsed: 6, energyProduced: 10 })).toBe(
    "6 / 10",
  );
});

test("stored energy as stored / capacity", () => {
  expect(
    formatStoredEnergy({ ...state, energyStored: 12.9, energyCapacity: 40 }),
  ).toBe("12 / 40");
});

test("water as used / produced and stone and concrete as stock / capacity", () => {
  expect(formatWater({ ...state, waterUsed: 3.9, waterProduced: 20 })).toBe(
    "3 / 20",
  );
  const stocked = {
    ...state,
    resources: { ...state.resources, stone: 12.5, concrete: 3 },
    capacity: { ...state.capacity, stone: 100, concrete: 50 },
  };
  expect(formatStock(stocked, "stone")).toBe("12 / 100");
  expect(formatStock(stocked, "concrete")).toBe("3 / 50");
});

test("workers", () => {
  expect(formatFreeRow(state, state.workforce!)).toBe("3 (25 %)");
});

test("the workers button is an error below 10 % free labor only", () => {
  expect(isLaborShort({ ...state, freeLaborShare: 9.9 })).toBe(true);
  expect(isLaborShort({ ...state, freeLaborShare: 10 })).toBe(false);
  expect(isLaborShort({ ...state, freeLaborShare: 90 })).toBe(false);
  expect(isLaborShort({ ...state, freeLaborShare: null })).toBe(false);
});

test("ecology, satisfaction and construction sites", () => {
  expect(formatPercent(80.5)).toBe("80 %");
  expect(formatConstructionSites(state, t)).toBe("2");
});

describe("construction sites that wait for materials", () => {
  const site = (
    id: number,
    status: "working" | "waitingForMaterials",
    missingAll?: (keyof Resources)[],
  ) => ({
    id,
    type: "Farm" as const,
    center: { q: id, r: 0 },
    percent: 0,
    builders: 0,
    status,
    ...(missingAll && { missingAll }),
  });
  const withSites = (...sites: ReturnType<typeof site>[]) => ({
    ...state,
    siteReport: { week: 1, sites },
  });

  test("no waiting site", () => {
    const sites = withSites(site(1, "working"));
    expect(formatConstructionSites(sites, t)).toBe("2");
    expect(getWaitingSites(sites).count).toBe(0);
  });

  test("one material", () => {
    expect(
      formatConstructionSites(
        withSites(site(1, "waitingForMaterials", ["planks"])),
        t,
      ),
    ).toBe("2 (1 waiting: planks)");
  });

  test("several materials, each once in the order of Resources", () => {
    const sites = withSites(
      site(1, "waitingForMaterials", ["steel"]),
      site(2, "waitingForMaterials", ["planks", "steel"]),
      site(3, "working"),
    );
    expect(getWaitingSites(sites)).toEqual({
      count: 2,
      materials: ["planks", "steel"],
    });
    expect(formatConstructionSites(sites, t)).toBe(
      "2 (2 waiting: planks, steel)",
    );
  });

  test("a site that waits only for steel or concrete counts", () => {
    const sites = withSites(
      site(1, "waitingForMaterials", ["steel"]),
      site(2, "waitingForMaterials", ["concrete"]),
    );
    expect(formatConstructionSites(sites, t)).toBe(
      "2 (2 waiting: steel, concrete)",
    );
  });

  test("a site without the list of materials still counts", () => {
    expect(getWaitingSites(withSites(site(1, "waitingForMaterials")))).toEqual({
      count: 1,
      materials: [],
    });
  });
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

test("further stocks only above 0, wood, planks, ore, hydrogen and steel have their own entry", () => {
  expect(getFurtherStocks(state.resources)).toEqual([]);
  expect(
    getFurtherStocks({
      ...state.resources,
      wood: 5,
      planks: 7,
      ore: 2,
      hydrogen: 3,
      steel: 4,
      glass: 1,
    }),
  ).toEqual(["glass"]);
});

const row = (...warned: string[]): HudEntry[] =>
  (
    [
      "population",
      "workers",
      "food",
      "wood",
      "planks",
      "stone",
      "water",
      "energy",
    ] as const
  ).map((id) => ({ id, warning: warned.includes(id) }));
const ids = (entries: HudEntry[]) => entries.map(({ id }) => id);

test("chooseEntries shows the first entries without a warning", () => {
  const { visible, arrowError } = chooseEntries(row(), 4);
  expect(ids(visible)).toEqual(["population", "workers", "food", "wood"]);
  expect(arrowError).toBe(false);
});

test("chooseEntries lets a hidden warning replace the last entry without a warning", () => {
  const { visible, arrowError } = chooseEntries(row("energy"), 4);
  expect(ids(visible)).toEqual(["population", "workers", "food", "energy"]);
  expect(visible[3]!.warning).toBe(true);
  expect(arrowError).toBe(false);
});

test("chooseEntries keeps the order and skips visible warnings", () => {
  const { visible } = chooseEntries(row("wood", "energy"), 4);
  expect(ids(visible)).toEqual(["population", "workers", "wood", "energy"]);
});

test("chooseEntries replaces one entry per hidden warning", () => {
  const { visible, arrowError } = chooseEntries(
    row("stone", "water", "energy"),
    5,
  );
  expect(ids(visible)).toEqual([
    "population",
    "workers",
    "stone",
    "water",
    "energy",
  ]);
  expect(arrowError).toBe(false);
});

test("chooseEntries turns the arrow red when no entry can be replaced", () => {
  const { visible, arrowError } = chooseEntries(
    row("workers", "food", "wood", "energy"),
    4,
  );
  expect(ids(visible)).toEqual(["population", "workers", "food", "wood"]);
  expect(arrowError).toBe(true);
});

test("chooseEntries never replaces the population", () => {
  const { visible, arrowError } = chooseEntries(row("workers", "energy"), 2);
  expect(ids(visible)).toEqual(["population", "workers"]);
  expect(arrowError).toBe(true);
});

test("chooseEntries works with other numbers of slots", () => {
  expect(chooseEntries(row(), 8).visible).toHaveLength(8);
  expect(chooseEntries(row("energy"), 8).arrowError).toBe(false);
  expect(ids(chooseEntries(row("energy"), 3).visible)).toEqual([
    "population",
    "workers",
    "energy",
  ]);
});

test("getSlots is four in portrait and fits the width in landscape", () => {
  expect(getSlots(320, 568)).toBe(4);
  expect(getSlots(412, 915)).toBe(4);
  expect(getSlots(740, 360)).toBe(11);
  expect(getSlots(100, 300)).toBe(1);
  // the date takes room in the row on desktop
  expect(getSlots(1280, 800)).toBe(20);
  expect(getSlots(1280, 800, 112)).toBe(18);
});

test("wholeUnits rounds down and treats a missing value as 0", () => {
  expect(wholeUnits(3.7)).toBe(3);
  expect(wholeUnits(undefined)).toBe(0);
});
