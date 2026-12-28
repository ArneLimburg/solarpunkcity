import { beforeEach, expect, test, vi } from "vitest";

let game: typeof import("../../src/game/game");
let board: typeof import("../../src/engine/board");
let stands: typeof import("../../src/engine/forestStands");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  definitions = await import("../../src/engine/gameDefinitions");
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  stands = await import("../../src/engine/forestStands");
});

// far from the river and the camp, every tile in reach is forest
const HOME = { q: -20, r: 5 };
// within 4 steps of HOME, so the wood of the woodcutter arrives without carriers
const STORAGE = { q: -20, r: 7 };
const SPOT = { q: -20, r: 15 };

function place(
  type: "Woodcutter" | "WoodStorage" | "SportsField" | "Supermarket",
  at = HOME,
) {
  game.build(type, at);
  game.finishConstruction();
  return board.getPlacedBuilding(at)!;
}

const woodStock = () => game.getState().resources.wood;
// the wood of the camp's yard would take a carrier away from the woodcutter
const emptyCampYard = () => {
  board.getPlacedBuilding({ q: 0, r: 0 })!.yard = 0;
};
const week = () => game.getState().week;
const stateOf = (tile: { q: number; r: number }) =>
  stands.getStandState(board.getPlacedBuilding(tile)!, week());
const ecologySum = () =>
  board
    .getTileBuildings(week())
    .reduce((sum, building) => sum + building.ecology, 0);

// builds wood storages on all tiles in reach of a center but `keep` of them
function blockAllBut(keep: number) {
  const tiles = board
    .getFootprint(HOME, 3)
    .filter(({ q, r }) => q !== HOME.q || r !== HOME.r)
    .filter(board.isOnBoard);
  for (const tile of tiles.slice(keep)) {
    place("WoodStorage", tile);
  }
}

// the wood a woodcutter harvested in the last week
const harvested = (cutter: { center: { q: number; r: number } }) =>
  game.getBuildingReport(cutter.center)?.produced.wood ?? 0;

test("harvesting one stand delivers exactly 1 wood and lowers the ecology", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  blockAllBut(2); // two tiles allow exactly one wood
  const before = woodStock();
  const ecology = ecologySum();
  game.calculateWeek();
  // the settlers' camp gathers a stand as well, into its yard
  const camp = game.getBuildingReport({ q: 0, r: 0 })?.produced.wood ?? 0;
  expect(woodStock() - before).toBe(1);
  expect(harvested(cutter)).toBe(1);
  const tiles = board
    .getFootprint(HOME, 3)
    .filter((tile) => board.getBuilding(tile)?.type === "Forest");
  const mature = tiles.map((tile) => stateOf(tile).mature);
  expect(mature.reduce((sum, count) => sum + count, 0)).toBe(5);
  expect(ecologySum()).toBeCloseTo(ecology - ((1 + camp) * 0.5) / 3);
});

test("a week without free capacity cuts no stand", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  cutter.yard = 10;
  game.grantResources({ wood: 100 - woodStock() });
  game.calculateWeek();
  const tiles = board
    .getFootprint(HOME, 3)
    .filter((tile) => board.getBuilding(tile)?.type === "Forest");
  expect(tiles.every((tile) => stateOf(tile).mature === 3)).toBe(true);
});

test("the nearest tiles are cut first, ties in the order of q and r", () => {
  place("WoodStorage", STORAGE);
  place("Woodcutter");
  game.calculateWeek();
  // four wood: the six neighbors cut by q, then r: two tiles with two stands
  const neighbors = board
    .getFootprint(HOME, 1)
    .filter(({ q, r }) => q !== HOME.q || r !== HOME.r)
    .sort((a, b) => a.q - b.q || a.r - b.r);
  expect(neighbors.map((tile) => stateOf(tile).mature)).toEqual([
    0, 2, 3, 3, 3, 3,
  ]);
});

test("harvested stands regrow without a woodcutter", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  game.calculateWeek();
  const cutAt = week() - 1; // the cut happened in the tick that just ended
  const cutTile = board
    .getFootprint(HOME, 1)
    .filter(({ q, r }) => q !== HOME.q || r !== HOME.r)
    .sort((a, b) => a.q - b.q || a.r - b.r)[0];
  expect(stateOf(cutTile)).toEqual({
    mature: 0,
    saplings: 0,
    timers: [25, 25, 25],
  });
  // the woodcutter is replaced by a storage
  game.build("WoodStorage", cutter.center);
  game.finishConstruction();
  while (week() < cutAt + 8) {
    game.calculateWeek();
  }
  expect(stateOf(cutTile).saplings).toBe(3);
  expect(stateOf(cutTile).mature).toBe(0);
  while (week() < cutAt + 26) {
    game.calculateWeek();
  }
  expect(stateOf(cutTile).mature).toBe(3);
}, 30_000);

test("building on a tile with two mature stands credits 2 wood once", () => {
  const tile = { q: -20, r: 20 };
  stands.cutStands(board.getPlacedBuilding(tile)!, week(), 1);
  expect(game.getClearingResources(tile).wood).toBe(2);
  const before = woodStock();
  game.build("Woodcutter", tile);
  expect(board.getConstructionSites()[0].siteWood).toBe(2);
  expect(woodStock()).toBe(before);
  // the stands are gone with the forest tile
  expect(board.getPlacedBuilding(tile)!.cutWeeks).toBeUndefined();
  expect(board.getBuilding(tile)?.type).toBe("Woodcutter");
});

test("cleared land becomes forest after 8 weeks, its stands mature 26 weeks later", () => {
  const cutter = place("Woodcutter", SPOT);
  expect(game.demolish(cutter)).toBe(true);
  const clearedAt = week();
  expect(board.getBuilding(SPOT)?.type).toBe("ClearedLand");
  while (week() < clearedAt + 7) {
    game.calculateWeek();
  }
  expect(board.getBuilding(SPOT)?.type).toBe("ClearedLand");
  game.calculateWeek();
  expect(board.getBuilding(SPOT)?.type).toBe("Forest");
  expect(stateOf(SPOT)).toEqual({
    mature: 0,
    saplings: 0,
    timers: [26, 26, 26],
  });
  while (week() < clearedAt + 8 + 25) {
    game.calculateWeek();
  }
  expect(stateOf(SPOT).mature).toBe(0);
  game.calculateWeek();
  expect(stateOf(SPOT).mature).toBe(3);
}, 30_000);

test("a building on cleared land stops its regrowth", () => {
  const cutter = place("Woodcutter", SPOT);
  game.demolish(cutter);
  place("WoodStorage", SPOT);
  for (let i = 0; i < 10; i++) {
    game.calculateWeek();
  }
  expect(board.getBuilding(SPOT)?.type).toBe("WoodStorage");
});

test("simulation: 4 wood a week in the long run, less on less forest, back after a pause", () => {
  place("WoodStorage", STORAGE);
  const cutter = place("Woodcutter");
  // sports players near the camp have leisure, so that the satisfaction does
  // not lower the output of the woodcutter
  place("SportsField", { q: 0, r: 3 });
  // and a supermarket gives them local food
  place("Supermarket", { q: 3, r: 0 });
  // its worker is made up by a third adult in a house next to it
  board.setBuilding({ q: 3, r: 1 }, definitions.BuildingDefinition.WoodenHouse);
  game.setPopulation(3);
  for (const { id } of game.getState().residents) {
    game.setResidentAge(id, 30);
  }
  // the stock is used up every week, so the capacity never limits the harvest
  const run = (weeks: number) => {
    let total = 0;
    for (let i = 0; i < weeks; i++) {
      game.grantResources({
        wood: -woodStock(),
        food: 100 - game.getState().resources.food,
      });
      emptyCampYard();
      game.calculateWeek();
      total += harvested(cutter);
    }
    return total / weeks;
  };
  run(60);
  expect(run(100)).toBeGreaterThan(3.9);
  // half of the 35 tiles in reach are built over
  const tiles = board
    .getFootprint(HOME, 3)
    .filter((tile) => board.getBuilding(tile)?.type === "Forest");
  for (const tile of tiles.slice(0, 18)) {
    place("WoodStorage", tile);
  }
  run(60);
  const reduced = run(100);
  expect(reduced).toBeLessThan(3);
  expect(reduced).toBeGreaterThan(1);
  // a pause: the storage is full, nothing is cut
  game.grantResources({ wood: game.getState().capacity.wood - woodStock() });
  const feed = () =>
    game.grantResources({ food: 100 - game.getState().resources.food });
  for (let i = 0; i < 30; i++) {
    feed();
    game.calculateWeek();
  }
  expect(harvested(cutter)).toBe(0);
  expect(cutter.yard).toBe(10);
  game.grantResources({ wood: -woodStock() });
  emptyCampYard();
  // the full yard is emptied by the orders after the harvest of this week
  feed();
  game.calculateWeek();
  expect(harvested(cutter)).toBe(0);
  expect(cutter.yard).toBe(0);
  emptyCampYard();
  feed();
  game.calculateWeek();
  expect(harvested(cutter)).toBe(4);
}, 240000);
