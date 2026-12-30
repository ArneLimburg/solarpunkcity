import { describe, expect, test, vi } from "vitest";

// the statuses of the placed producers in the last tick
const reports = vi.hoisted(() => new Map<unknown, string | undefined>());
vi.mock("../../src/engine/productionTick", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/productionTick")>()),
  getReport: (placed: unknown) => ({ status: reports.get(placed) }),
}));
import {
  getPlacedBuilding,
  placeBuilding,
  placeExtension,
  removeExtensionSite,
  type HexCoordinates,
} from "../../src/engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../../src/engine/gameDefinitions";
import type { GameState } from "../../src/game/game";
import { getYearlyNeed } from "../../src/engine/maintenance";
import { emptyResources } from "../../src/engine/resources";
import {
  evaluateHighlight,
  followHighlight,
  getBlockedProducers,
  getHighlightTiles,
  getMissingInput,
  getSchoolGap,
  stepIndex,
} from "../../src/stats/highlight";
import type { SiteReport, SiteStatus } from "../../src/stats/statistics";

// places a building and reports it as a site of the last tick
function place(
  type: BuildingType,
  center: HexCoordinates,
  status: SiteStatus,
): SiteReport {
  placeBuilding(center, BuildingDefinition[type]);
  return {
    id: getPlacedBuilding(center)!.sequence,
    type,
    center,
    percent: 0,
    builders: 0,
    status,
  };
}

// the query reads nothing but the report of the last tick
const withReport = (sites?: SiteReport[]) =>
  ({
    siteReport: sites && { week: 1, sites },
  }) as GameState;

const materials = {
  kind: "constructionSites",
  status: "waitingForMaterials",
} as const;
const builders = {
  kind: "constructionSites",
  status: "waitingForBuilders",
} as const;

describe("evaluateHighlight", () => {
  test("returns the waiting sites of the status in placement order", () => {
    const first = place("Sawmill", { q: 3, r: 0 }, "waitingForMaterials");
    const second = place("Sawmill", { q: -3, r: 4 }, "waitingForBuilders");
    const third = place("Sawmill", { q: 0, r: 4 }, "waitingForMaterials");
    const working = place("Sawmill", { q: 2, r: 4 }, "working");
    // the report lists the sites in another order
    const state = withReport([third, working, second, first]);
    expect(evaluateHighlight(state, materials)).toEqual({
      centers: [first.center, third.center],
      reason: "waitingForMaterials",
    });
    expect(evaluateHighlight(state, builders).centers).toEqual([second.center]);
  });

  test("marks the farm of an extension site that waits, until the site is gone", () => {
    const site = place("Farm", { q: 3, r: 5 }, "waitingForMaterials");
    const farm = getPlacedBuilding(site.center)!;
    const extension = placeExtension(farm, "FieldSolar");
    const report = { ...site, id: extension.sequence, extension: "FieldSolar" };
    expect(
      evaluateHighlight(withReport([report as SiteReport]), materials).centers,
    ).toEqual([site.center]);
    removeExtensionSite(extension);
    expect(
      evaluateHighlight(withReport([report as SiteReport]), materials).centers,
    ).toEqual([]);
  });

  test("marks the residential sites that wait for materials or builders", () => {
    const home = place(
      "OrganicHomestead",
      { q: 3, r: 1 },
      "waitingForBuilders",
    );
    const other = place("Sawmill", { q: 3, r: 2 }, "waitingForBuilders");
    const working = place("OrganicHomestead", { q: 3, r: 3 }, "working");
    const waiting = place(
      "OrganicHomestead",
      { q: 4, r: 3 },
      "waitingForMaterials",
    );
    expect(
      evaluateHighlight(withReport([waiting, working, other, home]), {
        kind: "residentialSites",
      }),
    ).toEqual({
      centers: [home.center, waiting.center],
      reason: "residentialSites",
    });
  });

  test("is empty without sites, without a report and for sites that are gone", () => {
    expect(evaluateHighlight(withReport([]), builders).centers).toEqual([]);
    expect(evaluateHighlight(withReport(), builders).centers).toEqual([]);
    const gone: SiteReport = {
      id: -1,
      type: "Sawmill",
      center: { q: -4, r: -4 },
      percent: 0,
      builders: 0,
      status: "waitingForBuilders",
    };
    expect(evaluateHighlight(withReport([gone]), builders)).toEqual({
      centers: [],
      reason: "waitingForBuilders",
    });
  });
});

describe("evaluateHighlight for schools", () => {
  const school = (q: number, teachers: number, waiting: number) => ({
    type: "School",
    center: { q, r: 0 },
    teachers,
    maxTeachers: 2,
    needed: 2,
    used: 0,
    places: 0,
    waiting,
    grades: [],
    students: [],
  });
  const state = {
    schools: [school(1, 1, 2), school(2, 2, 3), school(3, 0, 0)],
    schoolGaps: {
      waiting: 5,
      withoutSchool: 1,
      homes: [
        { center: { q: 4, r: 4 }, children: 1 },
        { center: { q: -4, r: -4 }, children: 1 },
      ],
    },
  } as unknown as GameState;

  test("classifies schools with a waiting list", () => {
    expect(getSchoolGap(state.schools[0])).toBe("tooFewTeachers");
    expect(getSchoolGap(state.schools[1])).toBe("full");
    expect(getSchoolGap(state.schools[2])).toBeUndefined();
  });

  test("a school that got all the teachers it needed is full", () => {
    expect(getSchoolGap({ ...school(1, 1, 2), needed: 1 } as never)).toBe(
      "full",
    );
  });

  test("marks the schools of a gap in placement order", () => {
    expect(
      evaluateHighlight(state, { kind: "schools", gap: "tooFewTeachers" }),
    ).toEqual({ centers: [{ q: 1, r: 0 }], reason: "tooFewTeachers" });
    expect(evaluateHighlight(state, { kind: "schools", gap: "full" })).toEqual({
      centers: [{ q: 2, r: 0 }],
      reason: "full",
    });
  });

  test("marks the homes that are still standing", () => {
    placeBuilding({ q: 4, r: 4 }, BuildingDefinition.AppartmentBuilding);
    expect(evaluateHighlight(state, { kind: "homesWithoutSchool" })).toEqual({
      centers: [{ q: 4, r: 4 }],
      reason: "homesWithoutSchool",
    });
  });
});

describe("evaluateHighlight for leisure sites", () => {
  const site = (offer: string, q: number, used: number, capacity: number) => ({
    offer,
    used,
    capacity,
    type: "Cinema",
    center: { q, r: 0 },
  });
  const state = {
    leisure: {
      sites: [
        site("Cinema", 1, 50, 50),
        site("Cinema", 2, 20, 50),
        site("Sports", 3, 30, 30),
      ],
      unstaffedTheaters: [{ q: 7, r: 0 }],
      unstaffedMusicSchools: [{ q: 8, r: 0 }],
    },
  } as unknown as GameState;

  test("marks the full sites of the offer", () => {
    expect(
      evaluateHighlight(state, {
        kind: "leisureSites",
        offer: "Cinema",
        gap: "full",
      }),
    ).toEqual({ centers: [{ q: 1, r: 0 }], reason: "leisureFull" });
  });

  test("marks the theaters that are not fully staffed", () => {
    expect(
      evaluateHighlight(state, {
        kind: "leisureSites",
        offer: "Theater",
        gap: "unstaffed",
      }),
    ).toEqual({ centers: [{ q: 7, r: 0 }], reason: "theaterUnstaffed" });
  });

  test("marks the music schools that are not fully staffed, not the theaters", () => {
    expect(
      evaluateHighlight(state, {
        kind: "leisureSites",
        offer: "Making music",
        gap: "unstaffed",
      }),
    ).toEqual({ centers: [{ q: 8, r: 0 }], reason: "musicSchoolUnstaffed" });
  });
});

describe("evaluateHighlight by material", () => {
  test("marks only the sites that wait for the material", () => {
    const planks = {
      ...place("Sawmill", { q: 3, r: 2 }, "waitingForMaterials"),
      missing: "planks" as const,
    };
    const steel = {
      ...place("Sawmill", { q: 4, r: 2 }, "waitingForMaterials"),
      missing: "steel" as const,
    };
    const state = withReport([steel, planks]);
    expect(
      evaluateHighlight(state, { ...materials, material: "planks" }),
    ).toEqual({ centers: [planks.center], reason: "waitingForMaterials" });
    expect(
      evaluateHighlight(state, { ...materials, material: "steel" }).centers,
    ).toEqual([steel.center]);
    expect(evaluateHighlight(state, materials).centers).toHaveLength(2);
  });

  test("marks the producers of a material that do not work", () => {
    const working = getPlacedBuilding(
      place("Sawmill", { q: 5, r: 2 }, "working").center,
    )!;
    const idle = getPlacedBuilding(
      place("Sawmill", { q: 6, r: 2 }, "working").center,
    )!;
    const hungry = getPlacedBuilding(
      place("Sawmill", { q: 7, r: 2 }, "working").center,
    )!;
    reports.set(working, undefined);
    reports.set(hungry, "missing-resources");
    reports.set(idle, "no-workers");
    expect(
      evaluateHighlight(withReport(), {
        kind: "producers",
        material: "planks",
      }),
    ).toEqual({
      centers: [idle.center, hungry.center],
      reason: "producers",
    });
    expect(getBlockedProducers("planks").map(({ status }) => status)).toEqual([
      "no-workers",
      "missing-resources",
    ]);
    expect(getBlockedProducers("steel")).toEqual([]);
  });
});

describe("getMissingInput", () => {
  test("is the first input that the stock does not cover", () => {
    const stock = { ...emptyResources, wood: 10 };
    expect(getMissingInput("Sawmill", stock)).toBe("energy");
    expect(getMissingInput("Sawmill", emptyResources)).toBe("wood");
  });

  test("falls back to the first input when all are covered, and may be none", () => {
    const stock = { ...emptyResources, wood: 10, energy: 10 };
    expect(getMissingInput("Sawmill", stock)).toBe("wood");
    expect(getMissingInput("Woodcutter", stock)).toBeUndefined();
  });
});

describe("evaluateHighlight of food producers", () => {
  test("returns the farms of the status that are still on the map", () => {
    const first = place("Farm", { q: 3, r: -4 }, "working");
    const second = place("Farm", { q: -3, r: -3 }, "working");
    const state = {
      foodProducers: [
        { id: second.id, center: second.center, status: "no-workers" },
        { id: first.id, center: first.center, status: "no-workers" },
        { id: -1, center: { q: -5, r: 5 }, status: "no-workers" },
        { id: 99, center: { q: 5, r: -5 }, status: "missing-resources" },
      ],
    } as GameState;
    expect(
      evaluateHighlight(state, { kind: "foodProducers", status: "no-workers" }),
    ).toEqual({
      centers: [first.center, second.center],
      reason: "no-workers",
    });
  });

  test("with a resource only the farms that lack it", () => {
    const first = place("Farm", { q: 3, r: -4 }, "working");
    const second = place("Farm", { q: -3, r: -3 }, "working");
    const state = {
      foodProducers: [
        {
          id: first.id,
          center: first.center,
          status: "missing-resources",
          missing: ["energy"],
        },
        {
          id: second.id,
          center: second.center,
          status: "missing-resources",
          missing: ["water"],
        },
      ],
    } as GameState;
    expect(
      evaluateHighlight(state, {
        kind: "foodProducers",
        status: "missing-resources",
        resource: "water",
      }),
    ).toEqual({
      centers: [second.center],
      reason: "missing-resources",
      resource: "water",
    });
  });
});

describe("evaluateHighlight for energy", () => {
  const report = (
    storages: { stored: number }[],
    unpowered = [{ q: 6, r: 0 }],
  ) =>
    ({
      energyReport: {
        unpowered,
        storages: storages.map((storage, index) => ({
          center: { q: 6, r: 1 + index },
          capacity: 10,
          ...storage,
        })),
      },
    }) as unknown as GameState;

  test("marks the unpowered buildings that are still on the map", () => {
    placeBuilding({ q: 6, r: 0 }, BuildingDefinition.Sawmill);
    const state = report(
      [],
      [
        { q: 6, r: 0 },
        { q: 99, r: 99 },
      ],
    );
    expect(evaluateHighlight(state, { kind: "withoutEnergy" })).toEqual({
      centers: [{ q: 6, r: 0 }],
      reason: "withoutEnergy",
    });
    expect(
      evaluateHighlight({} as GameState, { kind: "withoutEnergy" }).centers,
    ).toEqual([]);
  });

  test("marks only the empty storages", () => {
    placeBuilding({ q: 6, r: 1 }, BuildingDefinition.Sawmill);
    placeBuilding({ q: 6, r: 2 }, BuildingDefinition.Sawmill);
    const state = report([{ stored: 0 }, { stored: 5 }]);
    expect(evaluateHighlight(state, { kind: "emptyStorages" })).toEqual({
      centers: [{ q: 6, r: 1 }],
      reason: "emptyStorages",
    });
    expect(
      evaluateHighlight({} as GameState, { kind: "emptyStorages" }).centers,
    ).toEqual([]);
  });

  test("marks exactly the buildings below 100 % condition", () => {
    const centers = [
      { q: -6, r: -2 },
      { q: -6, r: -1 },
      { q: -6, r: 0 },
    ];
    centers.forEach((center) =>
      placeBuilding(center, BuildingDefinition.Sawmill),
    );
    const [fine, edge, neglected] = centers.map(
      (center) => getPlacedBuilding(center)!,
    );
    const yearly = getYearlyNeed(fine);
    fine.maintenanceArrears = 0;
    edge.maintenanceArrears = yearly;
    neglected.maintenanceArrears = 3 * yearly;
    expect(evaluateHighlight({} as GameState, { kind: "neglected" })).toEqual({
      centers: [centers[2]],
      reason: "neglected",
    });
  });
});

describe("getHighlightTiles", () => {
  test("covers every footprint tile of the sizes 1, 7 and 19", () => {
    const small = { q: 5, r: 0 };
    const medium = { q: -8, r: 3 };
    const large = { q: 0, r: -9 };
    place("Sawmill", small, "working");
    place("LargeSchool", medium, "working");
    place("Stadium", large, "working");
    expect(BuildingDefinition.Sawmill.size).toBe(1);
    expect(BuildingDefinition.LargeSchool.size).toBe(7);
    expect(BuildingDefinition.Stadium.size).toBe(19);
    expect(getHighlightTiles([small])).toHaveLength(1);
    expect(getHighlightTiles([medium])).toHaveLength(7);
    expect(getHighlightTiles([large])).toHaveLength(19);
    expect(getHighlightTiles([small, medium, large])).toHaveLength(27);
    expect(getHighlightTiles([])).toEqual([]);
  });

  test("leaves out footprint tiles off the board and treats a gone building as one tile", () => {
    const edge = { q: 15, r: -30 };
    place("Stadium", edge, "working");
    const tiles = getHighlightTiles([edge]);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(19);
    expect(getHighlightTiles([{ q: 0, r: 40 }])).toEqual([]);
  });
});

describe("stepIndex and followHighlight", () => {
  test("the arrows wrap around", () => {
    expect(stepIndex(0, 3, 1)).toBe(1);
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(0, 1, 1)).toBe(0);
  });

  test("the index follows the building, or the nearest valid index", () => {
    const centers = [
      { q: 1, r: 0 },
      { q: 2, r: 0 },
    ];
    expect(followHighlight({ q: 2, r: 0 }, 5, centers)).toBe(1);
    expect(followHighlight({ q: 9, r: 9 }, 5, centers)).toBe(1);
    expect(followHighlight({ q: 9, r: 9 }, 0, centers)).toBe(0);
    expect(followHighlight(undefined, 0, [])).toBe(0);
  });
});
