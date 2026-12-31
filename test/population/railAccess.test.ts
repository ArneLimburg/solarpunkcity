import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import type { RailCandidate } from "../../src/population/railAccess";
import { hasFoodSource } from "../../src/population/groceries";
import { isInNeighborhood } from "../../src/population/leisure";
import {
  getAccessDistance,
  getBaseReach,
  hasRail,
  RAIL_OFFSET,
  setRailWay,
  WALK_REACH,
  withRail,
} from "../../src/population/reach";
import {
  createEnrollments,
  getReachableSchools,
  isBikeSchool,
  updateEnrollments,
  type SchoolSite,
} from "../../src/population/schools";

const HOME = { q: 0, r: 0 };
const FAR = { q: 12, r: 0 }; // out of reach on foot and by bike
const NEAR = { q: 2, r: 0 };

afterEach(() => setRailWay(() => Infinity));

const school = (
  name: string,
  center: { q: number; r: number },
  places: number,
  sequence = 0,
): SchoolSite<string> => ({ school: name, center, sequence, places });

test("without rail rules a seat adds no place", () => {
  expect(getAccessDistance(HOME, FAR, {}, withRail(WALK_REACH))).toBe(Infinity);
});

test("the rail flag keeps the base reach", () => {
  expect(hasRail(WALK_REACH)).toBe(false);
  expect(hasRail(withRail(WALK_REACH))).toBe(true);
  expect(getBaseReach(withRail(16))).toBe(16);
  expect(getBaseReach(16)).toBe(16);
});

test("a place beyond the reach counts only with a seat and a way over the rails", () => {
  setRailWay(() => 30);
  expect(getAccessDistance(HOME, FAR, {}, WALK_REACH)).toBeGreaterThan(
    WALK_REACH,
  );
  expect(getAccessDistance(HOME, FAR, {}, withRail(WALK_REACH))).toBe(
    RAIL_OFFSET + 30,
  );
  setRailWay(() => Infinity);
  expect(getAccessDistance(HOME, FAR, {}, withRail(WALK_REACH))).toBe(Infinity);
  // a place in walking distance keeps its own distance
  setRailWay(() => 30);
  expect(getAccessDistance(HOME, NEAR, {}, withRail(WALK_REACH))).toBeLessThan(
    WALK_REACH,
  );
});

test("a school is in rail reach with a seat, not without one or without a way", () => {
  const far = school("far", FAR, 5);
  setRailWay(() => 30);
  expect(getReachableSchools(HOME, [far], withRail(WALK_REACH))).toHaveLength(
    1,
  );
  expect(getReachableSchools(HOME, [far], WALK_REACH)).toHaveLength(0);
  setRailWay(() => Infinity);
  expect(getReachableSchools(HOME, [far], withRail(WALK_REACH))).toHaveLength(
    0,
  );
});

test("a free school in walking distance is preferred to one by train", () => {
  setRailWay(() => 30);
  const far = school("far", FAR, 5, 0);
  const near = school("near", NEAR, 5, 1);
  expect(
    getReachableSchools(HOME, [far, near], withRail(WALK_REACH)).map(
      (site) => site.school,
    ),
  ).toEqual(["near", "far"]);
  const state = createEnrollments<string>();
  updateEnrollments(
    state,
    [{ id: 1, home: HOME, reach: withRail(WALK_REACH) }],
    [far, near],
    1,
  );
  expect(state.enrolled.get(1)?.school).toBe("near");
});

test("a child takes the school by train when the school in walking distance is full and has the bike school score", () => {
  setRailWay(() => 30);
  const far = school("far", FAR, 5, 0);
  const near = school("near", NEAR, 0, 1);
  const state = createEnrollments<string>();
  updateEnrollments(
    state,
    [{ id: 1, home: HOME, reach: withRail(WALK_REACH) }],
    [far, near],
    1,
  );
  expect(state.enrolled.get(1)?.school).toBe("far");
  expect(isBikeSchool(HOME, far)).toBe(true);
});

test("leisure and shops in rail reach count with a seat only", () => {
  setRailWay(() => 30);
  expect(isInNeighborhood(HOME, FAR, withRail(WALK_REACH))).toBe(true);
  expect(isInNeighborhood(HOME, FAR, WALK_REACH)).toBe(false);
  expect(hasFoodSource(HOME, [{ center: FAR }], withRail(WALK_REACH))).toBe(
    true,
  );
  expect(hasFoodSource(HOME, [{ center: FAR }], WALK_REACH)).toBe(false);
  setRailWay(() => Infinity);
  expect(isInNeighborhood(HOME, FAR, withRail(WALK_REACH))).toBe(false);
  expect(hasFoodSource(HOME, [{ center: FAR }], withRail(WALK_REACH))).toBe(
    false,
  );
});

// --- the weekly tick with real tracks ---

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
});

// a home at the middle, a supermarket 12 tiles east and, if asked, a track of
// 25 tiles along the south with stations next to both
function settle(track: boolean) {
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.HighRise);
  population.setPopulation(100, 0, unlocked);
  board.setBuilding({ q: 12, r: 0 }, BuildingDefinition.Supermarket);
  population.updateHomes(0);
  if (track) {
    for (let q = -12; q <= 12; q++) {
      board.setBuilding({ q, r: 3 }, BuildingDefinition.Track);
    }
  }
}

function supplied(labor: number, energy: number): number {
  population.staffRail(labor, energy, 1);
  population.staffSupermarkets(15, 1);
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  );
  const residents = population.getSatisfactionResidents(1);
  return residents.filter(({ groceries }) => groceries).length;
}

test("the residents of a home reach a supermarket by train with a driver and energy", async () => {
  settle(false);
  expect(supplied(5, 5)).toBe(0); // no track
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
  settle(true);
  const rail = population.staffRail(5, 5, 1);
  expect(rail.drivers).toBeGreaterThan(0);
  expect(rail.energy).toBeGreaterThan(0);
  expect(supplied(5, 5)).toBeGreaterThan(0);
});

test("residents without a home get no seat", () => {
  for (let q = -12; q <= 12; q++) {
    board.setBuilding({ q, r: 3 }, BuildingDefinition.Track);
  }
  population.setPopulation(5, 0, unlocked); // the camp holds two, no homes
  expect(population.staffRail(5, 5, 1)).toEqual({ drivers: 0, energy: 0 });
});

test("without a driver or without energy nobody gets a seat", () => {
  settle(true);
  expect(population.staffRail(0, 5, 1)).toEqual({ drivers: 0, energy: 0 });
  expect(supplied(0, 5)).toBe(0);
  expect(population.staffRail(5, 0, 1)).toEqual({ drivers: 2, energy: 0 });
  expect(supplied(5, 0)).toBe(0);
});

// --- the seats of the trains (railAccess.ts) ---

describe("seats of the trains", () => {
  let assignRail: typeof import("../../src/population/railAccess").assignRail;
  let getRailDistance: typeof import("../../src/population/railAccess").getRailDistance;

  beforeEach(async () => {
    ({ assignRail, getRailDistance } = await import(
      "../../src/population/railAccess"
    ));
  });

  // a track of 25 tiles along r = 3 with stations at the tiles q = -12, -6, 0,
  // 6 and 12
  function lay() {
    for (let q = -12; q <= 12; q++) {
      board.setBuilding({ q, r: 3 }, BuildingDefinition.Track);
    }
  }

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

  test("the way over the rails to a place next to the home is walk + track + walk", () => {
    lay();
    expect(getRailDistance(HOME, { q: -3, r: 0 }, {})).toBe(24);
  });

  test("without tracks nobody gets a seat or a driver", () => {
    const week = assignRail([candidate(1, 8)], 5, 5);
    expect(week).toEqual({
      seated: new Set(),
      drivers: 0,
      energy: 0,
      reports: [],
    });
  });

  test("a resident with a far workplace gets a seat for work and the report counts it", () => {
    lay();
    const worker = candidate(1, 30);
    worker.targets = { school: [], work: [], leisure: [], shop: [] };
    worker.work = { center: FAR };
    const week = assignRail([worker], 5, 5);
    expect([...week.seated]).toEqual([1]);
    expect(week.reports).toHaveLength(1);
    expect(week.reports[0]).toMatchObject({
      trains: 2,
      places: 100,
      passengers: { school: 0, work: 1, leisure: 0, shop: 0 },
      unseated: 0,
      noDriver: false,
      noEnergy: false,
    });
    expect(week.reports[0].tiles.has("-12,3")).toBe(true);
  });

  test("a full train leaves residents without a seat", () => {
    lay();
    const askers = Array.from({ length: 300 }, (_, i) => candidate(i, 30));
    const [report] = assignRail(askers, 5, 5).reports;
    expect(report.places).toBe(200);
    expect(report.passengers.school).toBe(200);
    expect(report.unseated).toBe(100);
  });

  test("without a driver or without energy the places are missing", () => {
    lay();
    const [noDriver] = assignRail([candidate(1, 30)], 0, 5).reports;
    expect(noDriver).toMatchObject({ places: 0, noDriver: true });
    expect(noDriver.noEnergy).toBe(false);
    expect(noDriver.unseated).toBe(1);
    const [noEnergy] = assignRail([candidate(1, 30)], 5, 0).reports;
    expect(noEnergy).toMatchObject({ places: 0, noDriver: false });
    expect(noEnergy.noEnergy).toBe(true);
  });

  test("a resident who has a place in walking distance gets a seat after the others", () => {
    lay();
    // 300 residents ask for 200 places (two trains); the first 150 have no
    // place in reach on foot, the others have a leisure site next door (the
    // reach of the two groups differs by one step, so that they do not share
    // a list)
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
  });
});
