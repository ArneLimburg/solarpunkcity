import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let definitions: typeof import("../../src/engine/gameDefinitions");
let reach: typeof import("../../src/population/reach");
let leisure: typeof import("../../src/population/leisure");
let groceries: typeof import("../../src/population/groceries");
let schools: typeof import("../../src/population/schools");
let mobility: typeof import("../../src/population/mobility");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  definitions = await import("../../src/engine/gameDefinitions");
  reach = await import("../../src/population/reach");
  leisure = await import("../../src/population/leisure");
  groceries = await import("../../src/population/groceries");
  schools = await import("../../src/population/schools");
  mobility = await import("../../src/population/mobility");
});

const HOME = { q: 0, r: 0 };
// open land: a tile k hexes away on this line is 2k steps away
const at = (k: number): HexCoordinates => ({ q: k, r: -k });

// a river that cannot be crossed, in the column q = 2 over the whole board
function buildRiver() {
  const { qMin, qMax } = board.getBoardBounds();
  expect(2).toBeGreaterThanOrEqual(qMin);
  expect(2).toBeLessThanOrEqual(qMax);
  for (let r = -100; r <= 100; r++) {
    if (board.isOnBoard({ q: 2, r })) {
      board.setBuilding({ q: 2, r }, definitions.BuildingDefinition.River);
    }
  }
}

test("a hydro power plant in the river is no way to the other bank", () => {
  const middle = board
    .getRiverCourse(board.GRID_RADIUS)
    .find((tile) => tile.r === 0)!;
  const west = { q: middle.q - 1, r: 0 };
  const east = { q: middle.q + 1, r: 0 };
  board.placeBuilding(middle, definitions.BuildingDefinition.HydroPowerPlant);
  expect(reach.getReachDistance(west, east)).toBe(Infinity);
  expect(reach.getReachDistance(west, middle)).toBeLessThan(Infinity);
  expect(reach.getReachDistance(east, middle)).toBeLessThan(Infinity);
});

test("the reaches are 8 and 16 steps", () => {
  expect([reach.WALK_REACH, reach.BIKE_REACH]).toEqual([8, 16]);
});

test("two adjacent tiles are 2 steps apart, each tile farther adds 2", () => {
  expect(reach.getReachDistance(HOME, { q: 1, r: 0 })).toBe(2);
  expect(reach.getReachDistance(HOME, at(1))).toBe(2);
  expect(reach.getReachDistance(HOME, at(4))).toBe(8);
  expect(reach.getReachDistance(HOME, at(8))).toBe(16);
  expect(reach.getReachDistance(HOME, at(9))).toBe(Infinity);
});

test("the distance is measured to the outer boundary of a footprint", () => {
  // a footprint of radius 1 around the center: its nearest tile is 3 tiles away
  expect(reach.getReachDistance(HOME, at(4), { size: 7 })).toBe(6);
});

test("a supermarket 4 tiles away supplies a home, across a river it does not", () => {
  const supermarket = [
    { type: "Supermarket" as const, center: { q: 4, r: 0 } },
  ];
  expect(groceries.hasFoodSource(HOME, supermarket)).toBe(true);
  buildRiver();
  expect(groceries.hasFoodSource(HOME, supermarket)).toBe(false);
  expect(groceries.hasFoodSource(HOME, supermarket, reach.BIKE_REACH)).toBe(
    false,
  );
  expect(groceries.getNearestFoodSource(HOME, supermarket)).toBeUndefined();
  // on the same bank it still does
  expect(
    groceries.hasFoodSource({ q: 4, r: 1 }, [{ center: { q: 4, r: 4 } }]),
  ).toBe(true);
});

test("a building block that forces a detour longer than 8 steps removes access", () => {
  const target = { q: 4, r: 0 };
  expect(reach.getReachDistance(HOME, target)).toBe(8);
  board.placeBuilding(
    { q: 2, r: 0 },
    definitions.BuildingDefinition.AgroIndustrial,
  );
  expect(reach.getReachDistance(HOME, target)).toBeGreaterThan(8);
  expect(groceries.hasFoodSource(HOME, [{ center: target }])).toBe(false);
});

test("the leisure offers and the theater audience use the network distance", () => {
  const state = leisure.createLeisureState<string>();
  const gardener = (id: number, home: HexCoordinates) => ({
    id,
    hobby: "Gardening" as const,
    age: 30,
    home,
  });
  const site = { garden: "g", center: { q: 4, r: 0 }, sequence: 0 };
  const noForest = () => Infinity;
  expect(
    leisure.updateLeisure(state, [gardener(1, HOME)], [site], noForest).has(1),
  ).toBe(true);
  buildRiver();
  expect(
    leisure.updateLeisure(state, [gardener(1, HOME)], [site], noForest).has(1),
  ).toBe(false);
  const goer = { ...gardener(2, HOME), hobby: "Theater" as const };
  expect(leisure.hasTheaterAudience({ q: 4, r: 0 }, [goer])).toBe(false);
  expect(leisure.isInNeighborhood(HOME, { q: 4, r: 0 })).toBe(false);
});

test("the school catchment follows the child's reach over the network", () => {
  const school = { school: "s", center: HOME, sequence: 0, places: 5 };
  const reachable = (home: HexCoordinates, childReach?: number) =>
    schools.getReachableSchools(home, [school], childReach).length;
  expect(reachable(at(4))).toBe(1); // 8 steps
  expect(reachable(at(6))).toBe(0); // 12 steps without bike reach
  expect(reachable(at(6), reach.BIKE_REACH)).toBe(1);
  expect(reachable(at(9), reach.BIKE_REACH)).toBe(0); // 18 steps
  buildRiver();
  expect(reachable({ q: 4, r: 0 })).toBe(0);
});

test("the bike workshop catchment and the bike reach use the network distance", () => {
  const resident = { age: 30, home: { q: 4, r: 0 } };
  expect(mobility.hasBikeCustomer(HOME, [resident])).toBe(true);
  expect(mobility.getReach(resident, [HOME])).toBe(reach.BIKE_REACH);
  buildRiver();
  expect(mobility.hasBikeCustomer(HOME, [resident])).toBe(false);
  expect(mobility.getReach(resident, [HOME])).toBe(reach.WALK_REACH);
});

test("the nearest forest tile decides about nature watching, not the number of forest tiles", () => {
  const home = HOME;
  expect(reach.getForestDistance(home)).toBe(2);
  // all land becomes a field, then forest grows back on chosen tiles only
  const fieldsWithForestAt = (forest: HexCoordinates[]) => {
    for (let q = -100; q <= 100; q++) {
      for (let r = -100; r <= 100; r++) {
        const tile = { q, r };
        if (
          board.isOnBoard(tile) &&
          board.getBuilding(tile)?.type === "Forest"
        ) {
          board.setBuilding(
            tile,
            definitions.BuildingDefinition.AgroIndustrial,
          );
        }
      }
    }
    for (const tile of forest) {
      board.setBuilding(tile, definitions.BuildingDefinition.Forest);
    }
  };
  const watcher = (reachSteps: number) => ({
    id: 1,
    hobby: "Nature watching" as const,
    age: 30,
    home,
    reach: reachSteps,
  });
  const access = (reachSteps: number) =>
    leisure
      .updateLeisure(
        leisure.createLeisureState<string>(),
        [watcher(reachSteps)],
        [],
        reach.getForestDistance,
      )
      .has(1);
  // the nearest forest tile at 8 steps: access on foot
  fieldsWithForestAt([at(4)]);
  expect(reach.getForestDistance(home)).toBe(8);
  expect(access(reach.WALK_REACH)).toBe(true);
  // at 10 steps: bike reach is needed, however much forest lies behind it
  fieldsWithForestAt([at(5), at(6), at(7)]);
  expect(reach.getForestDistance(home)).toBe(10);
  expect(access(reach.WALK_REACH)).toBe(false);
  expect(access(reach.BIKE_REACH)).toBe(true);
  // at 18 steps: out of reach even by bike
  fieldsWithForestAt([at(9)]);
  expect(reach.getForestDistance(home)).toBe(Infinity);
  expect(access(reach.BIKE_REACH)).toBe(false);
});

test("the distances are cached per board version", () => {
  expect(reach.getReachDistance(HOME, at(4))).toBe(8);
  expect(reach.getReachDistance(HOME, at(4))).toBe(8);
  board.placeBuilding(at(2), definitions.BuildingDefinition.WoodenHouse);
  expect(reach.getReachDistance(HOME, at(4))).toBe(8);
  board.placeBuilding(
    { q: 2, r: 0 },
    definitions.BuildingDefinition.AgroIndustrial,
  );
  expect(reach.getReachDistance(HOME, { q: 4, r: 0 })).toBeGreaterThan(8);
});

test("the distance to a site is computed once per home, not per resident", () => {
  const sites = [at(3), at(-3)].map((center, sequence) => ({
    school: `s${sequence}`,
    center,
    sequence,
    places: 5,
  }));
  const children = Array.from({ length: 300 }, (_, id) => ({
    id,
    home: HOME,
  }));
  const before = reach.getDistanceComputations();
  schools.getReachableByChild(children, sites);
  expect(reach.getDistanceComputations() - before).toBe(2);
  // a second week without changes computes none
  schools.getReachableByChild(children, sites);
  expect(reach.getDistanceComputations() - before).toBe(2);
});

test("a new site, a demolished site, a new bridge and a cleared forest tile update the list", () => {
  const site = (center: HexCoordinates, sequence = 0) => ({
    school: "s",
    center,
    sequence,
    places: 5,
  });
  const count = (home: HexCoordinates, sites = [site(at(3))]) =>
    schools.getReachableSchools(home, sites).length;
  expect(count(HOME)).toBe(1);
  expect(count(HOME, [site(at(3)), site(at(-2), 1)])).toBe(2); // new site
  expect(count(HOME, [])).toBe(0); // demolished site
  // a new bridge
  const bank = board
    .getRiverCourse(board.GRID_RADIUS)
    .find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  expect(count(west, [site(east)])).toBe(0);
  board.placeBuilding(bank, definitions.BuildingDefinition.Bridge, 0);
  expect(count(west, [site(east)])).toBe(1);
  // a cleared forest tile
  expect(reach.getForestDistance(HOME)).toBe(2);
  for (const tile of [
    { q: 1, r: 0 },
    { q: 0, r: 1 },
    { q: 1, r: -1 },
  ]) {
    board.setBuilding(tile, definitions.BuildingDefinition.AgroIndustrial);
  }
  expect(reach.getForestDistance(HOME)).toBe(2);
});

test("a site far outside the reach is not looked at", () => {
  const before = reach.getDistanceComputations();
  expect(reach.getReachDistance(HOME, at(23), { size: 7 })).toBe(Infinity);
  expect(reach.getDistanceComputations()).toBe(before);
});

test("ties between sites at the same distance go to the placement order", () => {
  const sites = [at(2), at(-2)].map((center, i) => ({
    school: `s${i}`,
    center,
    sequence: 1 - i, // the second one is older
    places: 5,
  }));
  expect(
    schools.getReachableSchools(HOME, sites).map(({ school }) => school),
  ).toEqual(["s1", "s0"]);
});

test("all reaches of one tick for 300 homes take less than 200 ms", () => {
  const homes: HexCoordinates[] = [];
  const { qMin, qMax } = board.getBoardBounds();
  for (let q = qMin; q <= qMax && homes.length < 300; q += 2) {
    for (let r = -20; r <= 20 && homes.length < 300; r += 2) {
      if (board.isOnBoard({ q, r })) {
        homes.push({ q, r });
      }
    }
  }
  expect(homes).toHaveLength(300);
  const sites = [at(3), at(-3), { q: 5, r: 5 }].map((center) => ({
    type: "Supermarket" as const,
    center,
  }));
  const allReaches = () => {
    for (const home of homes) {
      groceries.hasFoodSource(home, sites, reach.BIKE_REACH);
      reach.getForestDistance(home);
      for (const site of sites) {
        reach.getReachDistance(home, site.center, { size: 7 });
      }
    }
  };
  // the corners of the board exist after the first tick of a game; a
  // building changes the board, so the distances of the next tick start fresh
  allReaches();
  // best of five, each after a board change, so that a slow CI machine
  // running with coverage does not fail the test on one noisy run
  let best = Infinity;
  for (const r of [7, 9, 11, 13, 15]) {
    board.placeBuilding({ q: 3, r }, definitions.BuildingDefinition.Farm);
    const start = performance.now();
    allReaches();
    best = Math.min(best, performance.now() - start);
  }
  expect(best).toBeLessThan(200);
});
