import { describe, expect, test } from "vitest";
import type { GameState } from "../../src/game/game";
import {
  getEducationSummary,
  getOverviewTiles,
  type OverviewTile,
} from "../../src/stats/overview";
import { emptyResources } from "../../src/engine/resources";
import type { FactorReport } from "../../src/population/satisfaction";
import type { SiteReport, SiteStatus } from "../../src/stats/statistics";

function factor(
  id: FactorReport["id"],
  extra: Partial<FactorReport> = {},
): FactorReport {
  return {
    id,
    score: 100,
    contribution: 0,
    residents: 10,
    withoutPlace: 0,
    withoutAccess: 0,
    overloaded: 0,
    partialAccess: 0,
    ...extra,
  };
}

function site(status: SiteStatus, id = 1): SiteReport {
  return {
    id,
    type: "Sawmill",
    center: { q: 0, r: 0 },
    percent: 0,
    builders: 0,
    status,
  };
}

// a healthy settlement in week 5; every test changes what it checks
function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    resources: { ...emptyResources, food: 100 },
    capacity: { ...emptyResources, food: 500 },
    population: 50,
    housing: 100,
    satisfaction: 80,
    satisfactionFactors: [factor("school"), factor("dailyLife")],
    freeLaborShare: 40,
    foodBalance: 10,
    workforce: {
      food: 5,
      construction: 0,
      production: 0,
      forestry: 0,
      education: 0,
      free: 20,
    },
    week: 5,
    energyProduced: 100,
    energyUsed: 50,
    buildingsWithoutEnergy: 0,
    energyStored: 0,
    energyCapacity: 0,
    possibleGrowth: 5,
    previousWeek: { resources: emptyResources, population: 50 },
    foodReport: {} as GameState["foodReport"],
    siteReport: { week: 5, sites: [] },
    schools: [],
    schoolGaps: { waiting: 0, withoutSchool: 0, homes: [] },
    ...overrides,
  } as GameState;
}

function tile<Id extends OverviewTile["id"]>(
  state: GameState,
  id: Id,
  previousSatisfaction?: number,
) {
  return getOverviewTiles(state, previousSatisfaction).find(
    (t) => t.id === id,
  ) as Extract<OverviewTile, { id: Id }>;
}

const withSites = (...statuses: SiteStatus[]) =>
  makeState({
    siteReport: {
      week: 5,
      sites: statuses.map((status, i) => site(status, i)),
    },
  });

describe("order and neutral", () => {
  test("six tiles in order, all green for a healthy settlement", () => {
    const tiles = getOverviewTiles(makeState());
    expect(tiles.map((t) => t.id)).toEqual([
      "population",
      "satisfaction",
      "food",
      "energy",
      "construction",
      "education",
    ]);
    expect(tiles.map((t) => t.status)).toEqual(Array(6).fill("green"));
  });

  test("week 0 makes every tile neutral", () => {
    const state = makeState({
      week: 0,
      foodReport: undefined,
      siteReport: undefined,
      satisfaction: 10,
      foodBalance: -5,
    });
    expect(getOverviewTiles(state).map((t) => t.status)).toEqual(
      Array(6).fill("neutral"),
    );
  });

  test("a missing site report alone is neutral", () => {
    const state = makeState({ siteReport: undefined });
    expect(tile(state, "construction").status).toBe("neutral");
  });
});

describe("population", () => {
  test("values and change", () => {
    const state = makeState({
      population: 53,
      previousWeek: { resources: emptyResources, population: 50 },
    });
    expect(tile(state, "population")).toMatchObject({
      residents: 53,
      change: 3,
      possibleGrowth: 5,
      status: "green",
    });
  });

  test("red with fewer residents, yellow without possible growth", () => {
    const fewer = makeState({
      population: 49,
      possibleGrowth: 0,
      previousWeek: { resources: emptyResources, population: 50 },
    });
    expect(tile(fewer, "population").status).toBe("red");
    const same = makeState({ possibleGrowth: 0 });
    expect(tile(same, "population").status).toBe("yellow");
  });

  test("green without a previous week", () => {
    const state = makeState({ previousWeek: undefined, possibleGrowth: 0 });
    expect(tile(state, "population")).toMatchObject({
      change: null,
      status: "green",
    });
  });
});

describe("satisfaction", () => {
  test("boundaries 40 and 60", () => {
    const status = (satisfaction: number) =>
      tile(makeState({ satisfaction }), "satisfaction").status;
    expect(status(39.9)).toBe("red");
    expect(status(40)).toBe("yellow");
    expect(status(59.9)).toBe("yellow");
    expect(status(60)).toBe("green");
  });

  test("change and weakest factor", () => {
    const state = makeState({
      satisfaction: 70,
      satisfactionFactors: [
        factor("food", { score: 80 }),
        factor("dailyLife", { score: 30 }),
        factor("ecology", { score: 10, residents: 0 }),
        factor("groceries", { score: 50 }),
      ],
    });
    expect(tile(state, "satisfaction", 65)).toMatchObject({
      percent: 70,
      change: 5,
      weakestFactor: "dailyLife",
    });
  });

  test("no previous value and no applicable factor", () => {
    const state = makeState({ satisfactionFactors: [] });
    expect(tile(state, "satisfaction")).toMatchObject({
      change: null,
      weakestFactor: null,
    });
  });
});

describe("food", () => {
  const food = (foodBalance: number, stock: number) =>
    tile(
      makeState({
        foodBalance,
        resources: { ...emptyResources, food: stock },
      }),
      "food",
    );

  test("values", () => {
    expect(food(-5, 100)).toMatchObject({
      balance: -5,
      stock: 100,
      capacity: 500,
    });
  });

  test("red below 4 weeks of stock, yellow from 4 weeks", () => {
    expect(food(-10, 39).status).toBe("red");
    expect(food(-10, 40).status).toBe("yellow");
  });

  test("green with a balance of 0 or more", () => {
    expect(food(0, 0).status).toBe("green");
    expect(food(3, 0).status).toBe("green");
  });
});

describe("energy", () => {
  const energy = (
    energyProduced: number,
    energyUsed: number,
    buildingsWithoutEnergy = 0,
  ) =>
    tile(
      makeState({ energyProduced, energyUsed, buildingsWithoutEnergy }),
      "energy",
    );

  test("values", () => {
    expect(energy(100, 50, 0)).toMatchObject({
      produced: 100,
      used: 50,
      withoutEnergy: 0,
    });
  });

  test("red with a building without energy", () => {
    expect(energy(100, 100, 1).status).toBe("red");
    expect(energy(0, 0, 1).status).toBe("red");
  });

  test("yellow above 90 % used, green at exactly 90 %", () => {
    expect(energy(100, 90).status).toBe("green");
    expect(energy(100, 91).status).toBe("yellow");
  });

  test("green without consumers", () => {
    expect(energy(0, 0).status).toBe("green");
  });

  // week 5: the energy was generated in week 4 (January)
  const sources = (solar: number, wind: number, other = 0) => ({
    solar,
    wind,
    hydrogen: 0,
    pumpedStorage: 0,
    other,
  });
  const red = (
    type: "Sunny" | "Fog" | "Windy" | "Cloudy",
    generated: ReturnType<typeof sources>,
    storages: { stored: number }[] = [],
    deficit = 4.2,
  ) =>
    tile(
      makeState({
        buildingsWithoutEnergy: 2,
        energyReport: {
          weather: { type, sun: 1, wind: 1 },
          sources: generated,
          deficit,
          unpowered: [],
          storages: storages.map((storage) => ({
            center: { q: 0, r: 0 },
            capacity: 10,
            ...storage,
          })),
        },
      }),
      "energy",
    ).hint;

  test("red: the buildings without energy and the energy missing", () => {
    expect(red("Sunny", sources(0, 0))).toEqual({
      cause: { kind: "withoutEnergy", count: 2, missing: 5 },
      hint: "generation",
      action: { kind: "build", category: "ENERGY" },
      extra: { kind: "highlight", query: { kind: "withoutEnergy" } },
    });
    expect(red("Sunny", sources(0, 0), [], 0)!.cause).toMatchObject({
      missing: 0,
    });
  });

  test("red without a report still names the buildings", () => {
    const hint = tile(makeState({ buildingsWithoutEnergy: 1 }), "energy").hint;
    expect(hint).toMatchObject({
      cause: { kind: "withoutEnergy", count: 1, missing: 0 },
      hint: "generation",
    });
  });

  test("red: weak weather for a source of at least a third", () => {
    // fog is far below 75 % of the January expectation for sun and wind
    expect(red("Fog", sources(40, 0, 60))!.hint).toBe("weakSun");
    expect(red("Fog", sources(0, 40, 60))!.hint).toBe("weakWind");
    // sun first when both are weak
    expect(red("Fog", sources(50, 50))!.hint).toBe("weakSun");
  });

  test("red: a source below a third does not count", () => {
    expect(red("Fog", sources(33, 0, 67))!.hint).toBe("generation");
    expect(red("Fog", sources(34, 0, 66))!.hint).toBe("weakSun");
    expect(red("Fog", sources(0, 0))!.hint).toBe("generation");
  });

  test("red: the weather must be below 75 % of the expected factor", () => {
    // cloudy wind (1.0) is above, sunny wind (0.7) is above 0.75 × 0.8955
    expect(red("Cloudy", sources(0, 100))!.hint).toBe("generation");
    expect(red("Sunny", sources(0, 100))!.hint).toBe("generation");
    // windy weather is not weak for sun (0.9 > 0.75 × 0.667)
    expect(red("Windy", sources(100, 0))!.hint).toBe("generation");
  });

  test("red: weak weather comes before empty storages", () => {
    expect(red("Fog", sources(100, 0), [{ stored: 0 }])!.hint).toBe("weakSun");
  });

  test("red: all storages empty", () => {
    expect(red("Sunny", sources(100, 0), [{ stored: 0 }])!.hint).toBe(
      "storagesEmpty",
    );
    expect(
      red("Sunny", sources(100, 0), [{ stored: 0 }, { stored: 2 }])!.hint,
    ).toBe("generation");
    expect(red("Sunny", sources(100, 0), [])!.hint).toBe("generation");
  });

  test("yellow: the percent used and the build menu", () => {
    expect(energy(100, 91).hint).toEqual({
      cause: { kind: "energyUsed", percent: 91 },
      hint: "generation",
      action: { kind: "build", category: "ENERGY" },
    });
    expect(energy(100, 50).hint).toBeUndefined();
  });
});

describe("construction", () => {
  test("values and green without sites", () => {
    expect(tile(makeState(), "construction")).toMatchObject({
      sites: 0,
      waitingForMaterials: 0,
      waitingForBuilders: 0,
      status: "green",
    });
  });

  test("working and finished sites are green", () => {
    const state = withSites("working", "finished");
    expect(tile(state, "construction")).toMatchObject({
      sites: 1,
      status: "green",
    });
  });

  test("yellow waiting for builders, red waiting for materials", () => {
    expect(tile(withSites("waitingForBuilders"), "construction")).toMatchObject(
      { sites: 1, waitingForBuilders: 1, status: "yellow" },
    );
    expect(
      tile(
        withSites("waitingForBuilders", "waitingForMaterials"),
        "construction",
      ),
    ).toMatchObject({
      sites: 2,
      waitingForMaterials: 1,
      waitingForBuilders: 1,
      status: "red",
    });
  });

  test("the yellow and red hints mark the waiting sites on the map", () => {
    expect(tile(withSites("working"), "construction").hint).toBeUndefined();
    expect(tile(withSites("waitingForBuilders"), "construction").hint).toEqual({
      cause: { kind: "waitingSites", status: "waitingForBuilders", count: 1 },
      hint: "builders",
      action: {
        kind: "highlight",
        query: { kind: "constructionSites", status: "waitingForBuilders" },
      },
    });
    expect(
      tile(
        withSites("waitingForBuilders", "waitingForMaterials"),
        "construction",
      ).hint,
    ).toEqual({
      cause: { kind: "waitingSites", status: "waitingForMaterials", count: 1 },
      hint: "materials",
      action: {
        kind: "highlight",
        query: { kind: "constructionSites", status: "waitingForMaterials" },
      },
    });
  });
});

describe("education", () => {
  test("red with a child without a place", () => {
    const state = makeState({
      satisfactionFactors: [
        factor("school", { residents: 8, withoutPlace: 1 }),
      ],
    });
    expect(tile(state, "education")).toMatchObject({
      children: 8,
      withoutPlace: 1,
      status: "red",
    });
  });

  test("green when every child has a place", () => {
    expect(tile(makeState(), "education")).toMatchObject({
      children: 10,
      withoutPlace: 0,
      status: "green",
    });
  });

  test("green without children of school age", () => {
    const state = makeState({ satisfactionFactors: [] });
    expect(tile(state, "education")).toMatchObject({
      children: 0,
      withoutPlace: 0,
      status: "green",
    });
  });
});

describe("education hint", () => {
  const school = (
    center: { q: number; r: number },
    teachers: number,
    waiting: number,
  ): GameState["schools"][number] => ({
    type: "School",
    center,
    teachers,
    maxTeachers: 2,
    used: 10,
    places: 10,
    waiting,
    grades: [],
    students: [],
  });
  const red = (overrides: Partial<GameState>) =>
    tile(
      makeState({
        satisfactionFactors: [
          factor("school", { residents: 8, withoutPlace: 3 }),
        ],
        ...overrides,
      }),
      "education",
    );

  test("no hint without a known reason or a problem", () => {
    expect(red({}).hint).toBeUndefined();
    expect(tile(makeState(), "education").hint).toBeUndefined();
  });

  test("a school with a waiting list and too few teachers comes first", () => {
    const hint = red({
      schools: [
        school({ q: 1, r: 0 }, 2, 3),
        school({ q: 2, r: 0 }, 1, 1),
        school({ q: 3, r: 0 }, 0, 2),
      ],
      schoolGaps: {
        waiting: 3,
        withoutSchool: 2,
        homes: [{ center: { q: 0, r: 1 }, children: 2 }],
      },
    }).hint;
    expect(hint).toEqual({
      cause: { kind: "schoolPlaces", withoutPlace: 3, waiting: 3, noReach: 2 },
      hint: "schoolTeachers",
      values: { type: "School", teachers: 1, maxTeachers: 2 },
      action: {
        kind: "highlight",
        query: { kind: "schools", gap: "tooFewTeachers" },
      },
    });
  });

  test("a full school opens the build menu", () => {
    const hint = red({
      schools: [school({ q: 1, r: 0 }, 2, 3), school({ q: 2, r: 0 }, 1, 0)],
      schoolGaps: { waiting: 3, withoutSchool: 1, homes: [] },
    }).hint;
    expect(hint).toMatchObject({
      hint: "schoolFull",
      action: { kind: "build", category: "EDUCATION" },
    });
  });

  test("children without a reachable school mark their homes", () => {
    const hint = red({
      schools: [school({ q: 1, r: 0 }, 2, 0)],
      schoolGaps: {
        waiting: 0,
        withoutSchool: 2,
        homes: [{ center: { q: 0, r: 1 }, children: 2 }],
      },
    }).hint;
    expect(hint).toMatchObject({
      cause: { waiting: 0, noReach: 2 },
      hint: "noSchoolInReach",
      values: { count: 2 },
      action: { kind: "highlight", query: { kind: "homesWithoutSchool" } },
    });
  });

  test("the summary adds up the schools", () => {
    expect(
      getEducationSummary(
        makeState({
          schools: [school({ q: 1, r: 0 }, 2, 3), school({ q: 2, r: 0 }, 1, 0)],
          schoolGaps: { waiting: 3, withoutSchool: 1, homes: [] },
        }),
      ),
    ).toEqual({
      schools: 2,
      teachers: 3,
      maxTeachers: 4,
      used: 20,
      places: 20,
      waiting: 3,
      withoutSchool: 1,
    });
  });
});

describe("satisfaction hint", () => {
  // the weakest factor has the lowest score; 50 % satisfaction is yellow
  const hint = (weakest: FactorReport, satisfaction = 50) =>
    tile(
      makeState({
        satisfaction,
        satisfactionFactors: [factor("groceries"), { ...weakest, score: 1 }],
      }),
      "satisfaction",
    ).hint;
  const cause = (id: FactorReport["id"]) => ({
    kind: "weakestFactor",
    factor: id,
  });

  test("ecology and food lead to a detail page", () => {
    expect(hint(factor("ecology"))).toEqual({
      cause: cause("ecology"),
      hint: "ecology",
      action: { kind: "detail", page: "satisfaction" },
    });
    expect(hint(factor("food"))).toEqual({
      cause: cause("food"),
      hint: "food",
      action: { kind: "detail", page: "food" },
    });
  });

  test("school opens the build menu in EDUCATION", () => {
    expect(hint(factor("school"))).toEqual({
      cause: cause("school"),
      hint: "school",
      action: { kind: "build", category: "EDUCATION" },
    });
  });

  test("daily life: leisure when more lack access than are overloaded", () => {
    expect(
      hint(factor("dailyLife", { withoutAccess: 3, overloaded: 2 })),
    ).toEqual({
      cause: cause("dailyLife"),
      hint: "leisure",
      action: { kind: "build", category: "LEISURE" },
    });
  });

  test("daily life: otherwise too little free labor", () => {
    const labor = {
      cause: cause("dailyLife"),
      hint: "labor",
      action: { kind: "detail", page: "satisfaction" },
    };
    expect(
      hint(factor("dailyLife", { withoutAccess: 2, overloaded: 2 })),
    ).toEqual(labor);
    expect(hint(factor("dailyLife", { withoutAccess: 0 }))).toEqual(labor);
  });

  test("groceries opens the build menu in STORAGE", () => {
    expect(hint(factor("groceries"), 30)).toEqual({
      cause: cause("groceries"),
      hint: "groceries",
      action: { kind: "build", category: "STORAGE" },
    });
  });

  test("the family factors lead to the satisfaction page", () => {
    expect(hint(factor("childrenWellBeing"))).toEqual({
      cause: cause("childrenWellBeing"),
      hint: "children",
      action: { kind: "detail", page: "satisfaction" },
    });
    expect(hint(factor("retiredParentsWellBeing"))).toEqual({
      cause: cause("retiredParentsWellBeing"),
      hint: "parents",
      action: { kind: "detail", page: "satisfaction" },
    });
  });

  test("green and neutral tiles and a tile without factor have no hint", () => {
    expect(tile(makeState(), "satisfaction").hint).toBeUndefined();
    const neutral = makeState({
      week: 0,
      foodReport: undefined,
      siteReport: undefined,
      satisfaction: 10,
    });
    expect(tile(neutral, "satisfaction").hint).toBeUndefined();
    const none = makeState({ satisfaction: 10, satisfactionFactors: [] });
    expect(tile(none, "satisfaction").hint).toBeUndefined();
  });
});
