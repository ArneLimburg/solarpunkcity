import { beforeEach, expect, test, vi } from "vitest";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import type { RailCandidate } from "../../src/population/railAccess";

let board: typeof import("../../src/engine/board");
let assignRail: typeof import("../../src/population/railAccess").assignRail;
let getRailDistance: typeof import("../../src/population/railAccess").getRailDistance;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  ({ assignRail, getRailDistance } = await import(
    "../../src/population/railAccess"
  ));
});

// seats of the trains on real tracks: a track of 25 tiles along r = 3 with
// stations at the tiles q = -12, -6, 0, 6 and 12
function lay() {
  for (let q = -12; q <= 12; q++) {
    board.setBuilding({ q, r: 3 }, BuildingDefinition.Track);
  }
}

const HOME = { q: 0, r: 0 };
const FAR = { q: 12, r: 0 };

function candidate(id: number, age: number): RailCandidate {
  return {
    id,
    age,
    home: HOME,
    reach: 8,
    targets: {
      school: [{ center: FAR }],
      work: [],
      leisure: [{ center: { q: 1, r: 0 } }, { center: FAR }],
      shop: [],
    },
  };
}

test("residents ride from school age, a toddler gets no seat", () => {
  lay();
  // 3 lives far from the station
  const away = { ...candidate(3, 8), home: { q: 0, r: -20 } };
  const week = assignRail([candidate(1, 8), candidate(2, 2), away], 5, 5);
  expect([...week.seated]).toEqual([1]);
  expect(week.drivers).toBeGreaterThan(0);
  expect(week.energy).toBe(1);
});

test("the shortest way over the rails is found for a far site, none for a near one", () => {
  lay();
  expect(getRailDistance(HOME, FAR, {})).toBeLessThanOrEqual(40);
  expect(getRailDistance(HOME, { q: 0, r: -20 }, {})).toBe(Infinity);
});

test("a resident who sits in one network takes no seat in another", () => {
  lay();
  // a single tile has no station and no train
  board.setBuilding({ q: 20, r: -20 }, BuildingDefinition.Track);
  for (let q = -12; q <= 12; q++) {
    board.setBuilding({ q, r: -3 }, BuildingDefinition.Track);
  }
  const week = assignRail([candidate(1, 8)], 5, 5);
  expect([...week.seated]).toEqual([1]);
  expect(week.energy).toBe(1);
});

test("probe", () => {
  lay();
  expect(getRailDistance(HOME, { q: -3, r: 0 }, {})).toBe(24);
});

test("without tracks nobody gets a seat or a driver", () => {
  const week = assignRail([candidate(1, 8)], 5, 5);
  expect(week).toEqual({ seated: new Set(), drivers: 0, energy: 0 });
});

test("a resident who has a place in walking distance gets a seat after the others", () => {
  lay();
  // 300 residents ask for 200 places (two trains); the first 150 have no place
  // in reach on foot, the others have a leisure site next door (the reach of
  // the two groups differs by one step, so that they do not share a list)
  const askers = Array.from({ length: 300 }, (_, i) => {
    const resident = candidate(i, 30);
    resident.targets.school = [];
    resident.reach = i < 150 ? 8 : 9;
    resident.targets.leisure =
      i < 150
        ? [{ center: FAR }]
        : [{ center: FAR }, { center: { q: -3, r: 0 } }];
    return resident;
  });
  const week = assignRail(askers, 5, 5);
  expect(week.seated.size).toBe(200);
  expect([...week.seated].filter((id) => id < 150)).toHaveLength(150);
  expect(board.getPlacedBuildings().length).toBeGreaterThan(0);
});
