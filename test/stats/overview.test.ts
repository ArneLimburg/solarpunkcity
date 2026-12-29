import { describe, expect, test, vi } from "vitest";
import {
  getPlacedBuilding,
  placeBuilding,
  type HexCoordinates,
} from "../../src/engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../../src/engine/gameDefinitions";
import type { SiteMaterial } from "../../src/engine/productionTick";
import type { GameState } from "../../src/game/game";
import {
  getDailyLifeReport,
  getEducationSummary,
  getFactorHint,
  getFactorHints,
  getOverviewTiles,
  type OverviewTile,
} from "../../src/stats/overview";
import type { Workforce } from "../../src/engine/productionTick";

// the statuses of the placed producers in the last tick
const reports = vi.hoisted(() => new Map<unknown, string>());
vi.mock("../../src/engine/productionTick", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/productionTick")>()),
  getReport: (placed: unknown) =>
    reports.has(placed) ? { status: reports.get(placed) } : undefined,
}));

// a finished building
function place(type: BuildingType, center: HexCoordinates) {
  placeBuilding(center, BuildingDefinition[type]);
  return getPlacedBuilding(center);
}
import { emptyResources } from "../../src/engine/resources";
import type { OfferReport } from "../../src/population/leisure";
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
    overloadedParents: 0,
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
    ...(status === "waitingForMaterials" && { missing: "planks" as const }),
  };
}

// a healthy settlement in week 5; every test changes what it checks
function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    resources: { ...emptyResources, food: 100 },
    capacity: { ...emptyResources, food: 500 },
    population: 50,
    citySize: "camp",
    housing: 100,
    satisfaction: 80,
    satisfactionFactors: [factor("school"), factor("dailyLife")],
    freeLaborShare: 40,
    foodBalance: 10,
    workforce: {
      food: 5,
      construction: 0,
      maintenance: 0,
      production: 0,
      forestry: 0,
      education: 0,
      transport: 0,
      free: 20,
    },
    week: 5,
    energyProduced: 100,
    energyUsed: 50,
    buildingsWithoutEnergy: 0,
    energyStored: 0,
    energyCapacity: 0,
    possibleGrowth: 5,
    populationChanges: { births: 0, newcomers: 0, deaths: 0, leavers: 0 },
    previousWeek: { resources: emptyResources, population: 50 },
    foodReport: {} as GameState["foodReport"],
    siteReport: { week: 5, sites: [] },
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
    foodProducers: [],
    toddlers: 0,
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

  const shrunk = (
    changes: Partial<GameState["populationChanges"]>,
    overrides: Partial<GameState> = {},
  ) =>
    makeState({
      population: 46,
      possibleGrowth: 0,
      populationChanges: {
        births: 0,
        newcomers: 0,
        deaths: 0,
        leavers: 0,
        ...changes,
      },
      ...overrides,
    });
  const homeSite = (status: SiteStatus, id: number): SiteReport => ({
    ...site(status, id),
    type: "OrganicHomestead",
  });
  const fullHousing = (...sites: SiteReport[]) =>
    makeState({
      housing: 50,
      possibleGrowth: 0,
      siteReport: { week: 5, sites },
    });

  test("red when the population shrank and residents left of hunger", () => {
    const state = shrunk({ leavers: 3, deaths: 1 });
    expect(tile(state, "population")).toMatchObject({
      status: "red",
      hint: {
        cause: { kind: "hunger", change: -4, count: 3 },
        hint: "food",
        action: { kind: "detail", page: "food" },
      },
    });
  });

  test("yellow without a hint action when only deaths shrank it", () => {
    const state = shrunk({ deaths: 4 }, { possibleGrowth: 5 });
    const { status, hint } = tile(state, "population");
    expect(status).toBe("yellow");
    expect(hint).toEqual({ cause: { kind: "deaths", change: -4, count: 4 } });
  });

  test("yellow without possible growth and free housing: satisfaction", () => {
    const state = makeState({ possibleGrowth: 0 });
    expect(tile(state, "population")).toMatchObject({
      status: "yellow",
      hint: {
        cause: { kind: "lowSatisfaction" },
        action: { kind: "detail", page: "satisfaction" },
      },
    });
  });

  test("yellow without housing: build homes", () => {
    expect(tile(fullHousing(), "population").hint).toEqual({
      cause: { kind: "noHousing", homes: 0, places: 0 },
      hint: "housing",
      action: { kind: "build", category: "RESIDENTIAL" },
    });
    // other sites do not count as homes
    expect(tile(fullHousing(site("working")), "population").hint).toMatchObject(
      { cause: { homes: 0 }, hint: "housing" },
    );
  });

  test("yellow without housing: homes that wait are shown on the map", () => {
    const state = fullHousing(
      homeSite("waitingForMaterials", 1),
      homeSite("working", 2),
      site("waitingForBuilders", 3),
    );
    expect(tile(state, "population").hint).toEqual({
      cause: { kind: "noHousing", homes: 2, places: 6 },
      hint: "homesWaiting",
      action: { kind: "highlight", query: { kind: "residentialSites" } },
    });
  });

  test("yellow without housing: homes that progress need no action", () => {
    const state = fullHousing(homeSite("working", 1), homeSite("finished", 2));
    expect(tile(state, "population").hint).toEqual({
      cause: { kind: "noHousing", homes: 1, places: 3 },
      hint: "homesBuilding",
    });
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
    expect(food(3, 0).hint).toBeUndefined();
  });

  const farm = (
    id: number,
    status?: "no-workers" | "missing-resources",
    missing?: (keyof typeof emptyResources)[],
  ) => ({
    id,
    center: { q: id, r: 0 },
    status,
    ...(missing && { missing }),
  });
  const withFarms = (...farms: ReturnType<typeof farm>[]) =>
    tile(
      makeState({
        foodBalance: -2.5,
        resources: { ...emptyResources, food: 10 },
        foodProducers: farms,
      }),
      "food",
    ).hint;

  test("weeks left are rounded down, missing food up, build farms otherwise", () => {
    expect(withFarms(farm(1), farm(2, undefined))).toEqual({
      cause: { kind: "food", weeks: 4, reason: "short", count: 3 },
      hint: "foodShort",
      action: { kind: "build", category: "SUPPLIES" },
    });
  });

  test("farms without workers mark them on the map", () => {
    expect(withFarms(farm(1, "no-workers"), farm(2, "no-workers"))).toEqual({
      cause: { kind: "food", weeks: 4, reason: "no-workers", count: 2 },
      hint: "foodLabor",
      action: {
        kind: "highlight",
        query: { kind: "foodProducers", status: "no-workers" },
      },
    });
  });

  test("farms missing one resource name it and mark the farms", () => {
    expect(withFarms(farm(1, "missing-resources", ["energy"]))).toEqual({
      cause: {
        kind: "food",
        weeks: 4,
        reason: "missing-resources",
        count: 1,
        resource: "energy",
      },
      hint: "foodResources",
      values: { resource: "energy" },
      action: {
        kind: "highlight",
        query: {
          kind: "foodProducers",
          status: "missing-resources",
          resource: "energy",
        },
      },
    });
  });

  test("the resource that most farms lack wins", () => {
    const hint = withFarms(
      farm(1, "missing-resources", ["water"]),
      farm(2, "missing-resources", ["energy"]),
      farm(3, "missing-resources", ["water", "energy"]),
      farm(4, "missing-resources", ["water"]),
    );
    expect(hint?.cause).toMatchObject({ resource: "water", count: 3 });
  });

  test("a tie goes to the first resource of Resources", () => {
    const hint = withFarms(
      farm(1, "missing-resources", ["energy"]),
      farm(2, "missing-resources", ["water"]),
    );
    expect(hint?.cause).toMatchObject({ resource: "water", count: 1 });
  });

  test("farms missing resources without a list fall back to too little food", () => {
    expect(withFarms(farm(1, "missing-resources"))?.cause).toMatchObject({
      reason: "short",
    });
  });

  test("farms without workers come before farms missing resources", () => {
    const hint = withFarms(farm(1, "missing-resources"), farm(2, "no-workers"));
    expect(hint?.cause).toMatchObject({ reason: "no-workers", count: 1 });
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

  test("the yellow hint leads to the free labor on the satisfaction page", () => {
    expect(tile(withSites("working"), "construction").hint).toBeUndefined();
    expect(tile(withSites("waitingForBuilders"), "construction").hint).toEqual({
      cause: { kind: "waitingSites", status: "waitingForBuilders", count: 1 },
      hint: "builders",
      action: { kind: "detail", page: "satisfaction" },
    });
  });

  describe("the red hint", () => {
    const missingState = (...missing: SiteMaterial[]) =>
      makeState({
        resources: { ...emptyResources, food: 100 },
        siteReport: {
          week: 5,
          sites: missing.map((material, i) => ({
            ...site("waitingForMaterials", i),
            missing: material,
          })),
        },
      });

    test("names the material most sites wait for and the producer to build", () => {
      expect(
        tile(missingState("steel", "planks", "planks"), "construction").hint,
      ).toEqual({
        cause: { kind: "waitingForMaterial", material: "planks", count: 2 },
        hint: "buildProducer",
        producer: { type: "Sawmill" },
        action: { kind: "build", category: "MATERIALS" },
      });
    });

    test("breaks a tie by the order of the resources", () => {
      expect(
        tile(missingState("steel", "planks"), "construction").hint?.cause,
      ).toEqual({ kind: "waitingForMaterial", material: "planks", count: 1 });
      expect(
        tile(missingState("concrete", "wood"), "construction").hint?.cause,
      ).toEqual({ kind: "waitingForMaterial", material: "wood", count: 1 });
    });

    test("marks a producer without workers on the map", () => {
      const sawmill = place("Sawmill", { q: 6, r: 0 });
      reports.set(sawmill, "no-workers");
      expect(tile(missingState("planks"), "construction").hint).toEqual({
        cause: { kind: "waitingForMaterial", material: "planks", count: 1 },
        hint: "producerNoWorkers",
        producer: { type: "Sawmill" },
        action: {
          kind: "highlight",
          query: { kind: "producers", material: "planks" },
        },
      });
    });

    test("names the missing input of a producer without resources", () => {
      const steelworks = place("Steelworks", { q: 7, r: 0 });
      reports.set(steelworks, "missing-resources");
      expect(tile(missingState("steel"), "construction").hint).toMatchObject({
        hint: "producerMissingInput",
        producer: { type: "Steelworks", input: "ore" },
      });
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

  test("shows the toddlers below school age of the state", () => {
    const state = makeState({ toddlers: 2 });
    expect(tile(state, "education")).toMatchObject({
      children: 10,
      toddlers: 2,
      status: "green",
    });
  });

  test("no toddlers in an empty roster", () => {
    expect(tile(makeState(), "education")).toMatchObject({ toddlers: 0 });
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
    needed: 2,
    used: 10,
    places: 10,
    classes: 1,
    classSize: 10,
    waiting,
    byBike: 0,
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
      action: { kind: "build", category: "SPORTS" },
    });
  });

  describe("daily life: the offer that lacks the most", () => {
    const offerReport = (
      offer: OfferReport["offer"],
      counts: Partial<OfferReport>,
    ): OfferReport => ({
      offer,
      eligible: 10,
      served: 0,
      partly: 0,
      without: 0,
      noSite: 0,
      full: 0,
      unstaffed: 0,
      used: 0,
      capacity: 0,
      ...counts,
    });
    const lacking = (...offers: OfferReport[]) =>
      tile(
        makeState({
          satisfaction: 50,
          leisure: {
            offers,
            sites: [],
            unstaffedTheaters: [],
            unstaffedMusicSchools: [],
          },
          satisfactionFactors: [
            {
              ...factor("dailyLife", { withoutAccess: 3, overloaded: 2 }),
              score: 1,
            },
          ],
        }),
        "satisfaction",
      ).hint;

    test("no site in reach for most of them opens the build menu", () => {
      expect(
        lacking(
          offerReport("Gardening", { without: 2, noSite: 2 }),
          offerReport("Cinema", { without: 5, noSite: 3, full: 2 }),
        ),
      ).toEqual({
        cause: { kind: "missingOffer", offer: "Cinema", count: 5 },
        hint: "leisureNoSite",
        values: { offer: "Cinema", count: 3 },
        action: { kind: "build", category: "CULTURE" },
      });
    });

    test.each([
      ["Gardening", "SPORTS"],
      ["Sports", "SPORTS"],
      ["Playground", "SPORTS"],
      ["Cinema", "CULTURE"],
      ["Theater", "CULTURE"],
      ["Making music", "CULTURE"],
      ["Arcade gaming", "CULTURE"],
      ["Rock music", "CULTURE"],
      ["Classical music", "CULTURE"],
      ["Dancing", "CULTURE"],
    ] as const)("no site for %s opens %s", (offer, category) => {
      expect(
        lacking(offerReport(offer, { without: 2, noSite: 2 }))?.action,
      ).toEqual({ kind: "build", category });
    });

    test("a full site shows the full sites of the offer on the map", () => {
      expect(
        lacking(offerReport("Sports", { without: 4, noSite: 1, full: 3 })),
      ).toEqual({
        cause: { kind: "missingOffer", offer: "Sports", count: 4 },
        hint: "leisureFull",
        values: { offer: "Sports", count: 3 },
        action: {
          kind: "highlight",
          query: { kind: "leisureSites", offer: "Sports", gap: "full" },
        },
      });
    });

    test("an unstaffed theater shows the theaters that lack actors", () => {
      expect(
        lacking(
          offerReport("Theater", { without: 3, noSite: 1, unstaffed: 2 }),
        ),
      ).toEqual({
        cause: { kind: "missingOffer", offer: "Theater", count: 3 },
        hint: "theaterActors",
        values: { offer: "Theater", count: 2 },
        action: {
          kind: "highlight",
          query: { kind: "leisureSites", offer: "Theater", gap: "unstaffed" },
        },
      });
    });

    test("an unstaffed music school names the missing teachers", () => {
      expect(
        lacking(
          offerReport("Making music", { without: 3, noSite: 1, unstaffed: 2 }),
        ),
      ).toEqual({
        cause: { kind: "missingOffer", offer: "Making music", count: 3 },
        hint: "musicSchoolTeachers",
        values: { offer: "Making music", count: 2 },
        action: {
          kind: "highlight",
          query: {
            kind: "leisureSites",
            offer: "Making music",
            gap: "unstaffed",
          },
        },
      });
    });

    test("nature watching names the forest and has no button", () => {
      expect(
        lacking(offerReport("Nature watching", { without: 2, noSite: 2 })),
      ).toEqual({
        cause: { kind: "missingOffer", offer: "Nature watching", count: 2 },
        hint: "natureForest",
        values: { offer: "Nature watching", count: 2 },
      });
    });

    test("equal counts go to the first offer in hobby order", () => {
      expect(
        lacking(
          offerReport("Gardening", { without: 2, noSite: 2 }),
          offerReport("Playground", { without: 2, noSite: 2 }),
        )?.cause,
      ).toEqual({ kind: "missingOffer", offer: "Gardening", count: 2 });
    });

    test("the coarse hint stays if no offer lacks residents", () => {
      expect(lacking(offerReport("Cinema", { served: 10 }))?.hint).toBe(
        "leisure",
      );
    });

    test("the family factors keep the cause of the offer", () => {
      const state = makeState({
        satisfaction: 50,
        leisure: {
          offers: [offerReport("Cinema", { without: 2, noSite: 2 })],
          sites: [],
          unstaffedTheaters: [],
          unstaffedMusicSchools: [],
        },
        satisfactionFactors: [
          factor("dailyLife", { withoutAccess: 3, overloaded: 2 }),
          factor("childrenWellBeing", { weakestFactor: "dailyLife" }),
        ],
      });
      expect(getFactorHint(state, "childrenWellBeing").cause).toEqual({
        kind: "missingOffer",
        offer: "Cinema",
        count: 2,
      });
    });

    test.each([
      [{ noSource: 5, full: 2, unstaffed: 3 }, "noSource", 5, true],
      [{ noSource: 0, full: 4, unstaffed: 3 }, "full", 4, true],
      [{ noSource: 1, full: 1, unstaffed: 7 }, "unstaffed", 7, false],
    ] as const)(
      "missing local food %j: reason %s, build advice %s",
      (groceryGaps, reason, count, advice) => {
        const hint = getFactorHint(makeState({ groceryGaps }), "groceries");
        expect(hint.cause).toEqual({ kind: "groceries", reason, count });
        expect(hint.hint).toBe(advice ? "groceries" : undefined);
        expect(hint.action).toEqual(
          advice ? { kind: "build", category: "SUPPLIES" } : undefined,
        );
      },
    );

    test.each([
      [{ noCenter: 5, full: 2, unstaffed: 3 }, "noCenter", 5, true],
      [{ noCenter: 0, full: 4, unstaffed: 3 }, "full", 4, true],
      [{ noCenter: 1, full: 1, unstaffed: 7 }, "unstaffed", 7, false],
    ] as const)(
      "missing care %j: reason %s, build advice %s",
      (careGaps, reason, count, advice) => {
        const hint = getFactorHint(makeState({ careGaps }), "care");
        expect(hint.cause).toEqual({ kind: "care", reason, count });
        expect(hint.hint).toBe(advice ? "care" : undefined);
        expect(hint.action).toEqual(
          advice ? { kind: "build", category: "EDUCATION" } : undefined,
        );
      },
    );

    test("the wind noise factor has a cause without a hint or an action", () => {
      const state = makeState({ satisfaction: 50 });
      expect(getFactorHint(state, "windNoise")).toEqual({
        cause: { kind: "weakestFactor", factor: "windNoise" },
      });
    });

    test("the daily life report carries the table of the offers", () => {
      const offers = [offerReport("Cinema", { without: 2 })];
      const state = makeState({
        leisure: {
          offers,
          sites: [],
          unstaffedTheaters: [],
          unstaffedMusicSchools: [],
        },
        satisfactionFactors: [factor("dailyLife")],
      });
      expect(getDailyLifeReport(state)?.offers).toBe(offers);
    });
  });

  describe("daily life: otherwise the workforce is the cause", () => {
    const overloaded = factor("dailyLife", { withoutAccess: 1, overloaded: 2 });
    const withWorkforce = (workforce: Partial<Workforce>) =>
      tile(
        makeState({
          satisfaction: 50,
          freeLaborShare: 12.4,
          workforce: { ...state0.workforce!, ...workforce },
          satisfactionFactors: [{ ...overloaded, score: 1 }],
        }),
        "satisfaction",
      ).hint;
    const state0 = makeState();

    test("construction sites lead to the construction page", () => {
      // food 5, construction 12, free 20 of 37
      expect(withWorkforce({ construction: 12 })).toEqual({
        cause: { kind: "dailyLife", free: 12, area: "construction", share: 32 },
        hint: "constructionLabor",
        action: { kind: "detail", page: "construction" },
      });
    });

    test("another area leads to the population page", () => {
      expect(withWorkforce({ forestry: 9 })).toEqual({
        cause: { kind: "dailyLife", free: 12, area: "forestry", share: 26 },
        hint: "moreResidents",
        action: { kind: "detail", page: "population" },
      });
    });

    test("equal counts take the first area; without a workforce none", () => {
      expect(withWorkforce({ construction: 5 })?.cause).toMatchObject({
        area: "food",
      });
      const none = makeState({
        satisfaction: 50,
        freeLaborShare: null,
        workforce: undefined,
        satisfactionFactors: [{ ...overloaded, score: 1 }],
      });
      expect(tile(none, "satisfaction").hint?.cause).toEqual({
        kind: "dailyLife",
        free: 0,
        area: "food",
        share: 0,
      });
    });

    test("equal numbers of overloaded and without leisure count as overloaded", () => {
      expect(
        hint(factor("dailyLife", { withoutAccess: 2, overloaded: 2 }))?.cause,
      ).toMatchObject({ kind: "dailyLife" });
    });
  });

  test("groceries opens the build menu in SUPPLIES", () => {
    expect(hint(factor("groceries"), 30)).toEqual({
      cause: { kind: "groceries", reason: "noSource", count: 0 },
      hint: "groceries",
      action: { kind: "build", category: "SUPPLIES" },
    });
  });

  describe("family factors take the hint of the weakest factor of the group", () => {
    const family = (
      id: FactorReport["id"],
      weakestFactor?: FactorReport["id"],
    ) => hint(factor(id, { weakestFactor }));

    test("children: school opens the build menu, cause stays the family factor", () => {
      expect(family("childrenWellBeing", "school")).toEqual({
        cause: cause("childrenWellBeing"),
        hint: "school",
        action: { kind: "build", category: "EDUCATION" },
      });
    });

    test("retired parents: groceries open the build menu", () => {
      expect(family("retiredParentsWellBeing", "groceries")).toEqual({
        cause: cause("retiredParentsWellBeing"),
        hint: "groceries",
        action: { kind: "build", category: "SUPPLIES" },
      });
    });

    test("a daily life group keeps the finer cause", () => {
      const state = makeState({
        satisfaction: 50,
        satisfactionFactors: [
          {
            ...factor("childrenWellBeing", { weakestFactor: "dailyLife" }),
            score: 1,
          },
          factor("dailyLife", { overloaded: 2 }),
        ],
      });
      expect(tile(state, "satisfaction").hint).toMatchObject({
        cause: { kind: "dailyLife", area: "food" },
        hint: "moreResidents",
      });
    });
  });

  describe("factor rows", () => {
    test("only factors below 50 get a hint", () => {
      const state = makeState({
        satisfactionFactors: [
          { ...factor("food"), score: 49 },
          { ...factor("school"), score: 50 },
        ],
      });
      expect(Object.keys(getFactorHints(state))).toEqual(["food"]);
    });
  });

  describe("daily life report", () => {
    test("workforce split, shares and the residents without time", () => {
      const state = makeState({
        satisfactionFactors: [
          factor("dailyLife", {
            overloaded: 4,
            overloadedParents: 3,
            withoutAccess: 2,
            partialAccess: 1,
          }),
        ],
        workforce: {
          food: 5,
          construction: 5,
          maintenance: 0,
          production: 0,
          forestry: 0,
          education: 0,
          transport: 0,
          atHome: 0,
          free: 10,
        },
      });
      const report = getDailyLifeReport(state)!;
      expect(report).toMatchObject({
        freeShare: 40,
        overloaded: 4,
        overloadedParents: 3,
        withoutAccess: 2,
        partialAccess: 1,
      });
      expect(report.workforce.map((w) => w.area)).toEqual([
        "food",
        "construction",
        "maintenance",
        "production",
        "forestry",
        "education",
        "transport",
        "atHome",
        "free",
      ]);
      expect(report.workforce[8]).toEqual({
        area: "free",
        count: 10,
        share: 50,
      });
    });

    test("undefined before the first tick or without the factor", () => {
      expect(
        getDailyLifeReport(makeState({ workforce: undefined })),
      ).toBeUndefined();
      expect(
        getDailyLifeReport(makeState({ satisfactionFactors: [] })),
      ).toBeUndefined();
    });

    test("an empty workforce has no division by zero", () => {
      const none = {
        food: 0,
        construction: 0,
        maintenance: 0,
        production: 0,
        forestry: 0,
        education: 0,
        transport: 0,
        atHome: 0,
        free: 0,
      };
      expect(
        getDailyLifeReport(makeState({ workforce: none }))!.workforce[0].share,
      ).toBe(0);
    });
  });

  test("the family factors without a weak factor lead to the satisfaction page", () => {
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
