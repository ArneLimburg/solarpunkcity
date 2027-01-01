import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let definitions: typeof import("../../src/engine/gameDefinitions");
let transport: typeof import("../../src/engine/transport");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  definitions = await import("../../src/engine/gameDefinitions");
  transport = await import("../../src/engine/transport");
});

// open land: a tile k hexes away on this line is 2k steps away
const at = (k: number) => ({ q: k, r: -k });
const HOME = { q: 0, r: 0 };

test("up to 4 steps a delivery is free", () => {
  for (const steps of [2, 4]) {
    expect(transport.getDelivery(steps)).toEqual({
      weeks: 0,
      workerWeeks: 0,
      workers: 0,
      load: Infinity,
    });
    expect(transport.getWorkerWeeksPerUnit(transport.getDelivery(steps)!)).toBe(
      0,
    );
  }
});

test("on foot a delivery takes steps / 8 weeks and binds the worker twice as long", () => {
  const delivery = (steps: number) => {
    const d = transport.getDelivery(steps)!;
    return [d.weeks, d.workerWeeks, d.workers, d.load];
  };
  expect(delivery(5)).toEqual([1, 2, 1, 2]);
  expect(delivery(8)).toEqual([1, 2, 1, 2]);
  expect(delivery(9)).toEqual([2, 3, 1, 2]);
  expect(delivery(40)).toEqual([5, 10, 1, 2]);
  expect(transport.getWorkerWeeksPerUnit(transport.getDelivery(9)!)).toBe(1.5);
});

test("without a route there is no delivery", () => {
  expect(transport.getDelivery(Infinity)).toBeUndefined();
});

test("a faster means of transport is a row in the table", () => {
  const cart = { speed: 16, load: 8, workers: 2, foodLoad: 40 };
  expect(transport.getDelivery(9, cart)).toMatchObject({
    weeks: 1,
    workerWeeks: 2,
    workers: 2,
    load: 8,
  });
  expect(Object.keys(transport.TRANSPORTS)).toEqual(["Foot", "CargoBike"]);
});

test("by cargo bike 40 steps take 3 weeks and bind rider and bike for 5", () => {
  expect(transport.getDelivery(40, transport.CARGO_BIKE)).toEqual({
    weeks: 3,
    workerWeeks: 5,
    workers: 1,
    load: 10,
  });
});

test("the delivery between buildings uses the network distance without a limit", () => {
  const house = definitions.BuildingDefinition.WoodenHouse;
  board.placeBuilding(HOME, house);
  board.placeBuilding(at(1), house);
  board.placeBuilding(at(9), house);
  expect(transport.getDeliveryBetween(HOME, at(1))!.weeks).toBe(0); // 2 steps
  const far = transport.getDeliveryBetween(HOME, at(9))!; // 18 steps
  expect([far.weeks, far.workerWeeks]).toEqual([3, 5]);
});

test("there is no delivery across a river, with a finished bridge there is one", () => {
  const bank = board
    .getRiverCourse(board.GRID_RADIUS)
    .find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  board.placeBuilding(west, definitions.BuildingDefinition.WoodenHouse);
  board.placeBuilding(east, definitions.BuildingDefinition.WoodenHouse);
  expect(transport.getDeliveryBetween(west, east)).toBeUndefined();
  board.placeBuilding(bank, definitions.BuildingDefinition.Bridge, 0);
  expect(transport.getDeliveryBetween(west, east)).toBeDefined();
});

test("the best source has the fewest worker-weeks per unit, then the older building", () => {
  const farm = definitions.BuildingDefinition.WoodenHouse;
  board.placeBuilding(HOME, farm);
  // placement order: far, near, free, same distance as near
  const far = at(5); // 10 steps: 3 / 2 = 1.5 worker-weeks per unit
  const near = at(3); // 6 steps: 2 / 2 = 1
  const free = at(2); // 4 steps: free
  const twin = { q: -3, r: 3 }; // 6 steps like near, but younger
  for (const tile of [far, near, free, twin]) {
    board.placeBuilding(tile, farm);
  }
  expect(transport.getBestSource([far, near, twin], HOME)).toEqual(near);
  expect(transport.getBestSource([twin, near], HOME)).toEqual(near);
  expect(transport.getBestSource([far, near, twin, free], HOME)).toEqual(free);
  expect(transport.getBestSource([], HOME)).toBeUndefined();
});

test("a source without a route is not chosen", () => {
  const bank = board
    .getRiverCourse(board.GRID_RADIUS)
    .find((tile) => tile.r === 0)!;
  const west = { q: bank.q - 1, r: 0 };
  const east = { q: bank.q + 1, r: 0 };
  const farm = definitions.BuildingDefinition.WoodenHouse;
  board.placeBuilding(west, farm);
  board.placeBuilding(east, farm);
  expect(transport.getBestSource([east], west)).toBeUndefined();
});
