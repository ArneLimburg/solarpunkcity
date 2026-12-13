import { describe, expect, test } from "vitest";
import {
  getPlacedBuilding,
  placeBuilding,
  type HexCoordinates,
} from "../../src/engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../../src/engine/gameDefinitions";
import type { GameState } from "../../src/game/game";
import {
  evaluateHighlight,
  followHighlight,
  getHighlightTiles,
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
