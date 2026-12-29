import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let stepDistance: typeof import("../../src/engine/stepDistance");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  stepDistance = await import("../../src/engine/stepDistance");
});

type Tile = { q: number; r: number };

const ORIGIN: Tile = { q: 0, r: 0 };
// west of the river, more than 32 steps from the origin
const FAR: Tile = { q: -20, r: 0 };

function finished(
  type: "Woodcutter" | "WoodStorage" | "CargoBikeDepot",
  at: Tile,
) {
  board.setBuilding(at, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(at)!;
}

// a site that needs `wood` wood
function site(at: Tile, wood: number) {
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  board.placeBuilding(
    at,
    {
      ...homestead,
      cost: { ...homestead.cost, wood, labor: 10 },
      maxBuilders: 10,
    },
    10,
    0,
  );
  return board.getPlacedBuilding(at)!;
}

function start(labor = 10) {
  const { resources, capacity } = game.getState();
  orders.startTrips(resources, capacity, labor);
  return orders.getTrips();
}

// the first tile west of the river that is `steps` steps from `from`
function findTileAt(from: Tile, steps: number): Tile {
  for (let q = -30; q <= 0; q++) {
    for (let r = -30; r <= 30; r++) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        (q !== from.q || r !== from.r) &&
        stepDistance.getStepDistance(from, tile, { size: 1 }, 60) === steps
      ) {
        return tile;
      }
    }
  }
  throw new Error(`no tile at ${steps} steps`);
}

test("40 steps take 3 weeks by bike and bind rider and bike for 5", () => {
  const depot = finished("CargoBikeDepot", { q: 1, r: -1 });
  finished("Woodcutter", ORIGIN).yard = 10;
  site(findTileAt(ORIGIN, 40), 10);
  const trips = start();
  expect(trips).toHaveLength(1);
  expect(trips[0]).toMatchObject({
    amount: 10,
    weeks: 3,
    workerWeeks: 5,
    depot,
  });
  // rider and bike are bound until the fifth week is over
  const { resources, capacity } = game.getState();
  for (let week = 1; week < 5; week++) {
    orders.arriveTrips(resources, 1, capacity);
    expect(orders.getTrips()).toHaveLength(1);
  }
  orders.arriveTrips(resources, 1, capacity);
  expect(orders.getTrips()).toHaveLength(0);
});

test("the fifth delivery at the same time goes on foot", () => {
  const depot = finished("CargoBikeDepot", { q: 1, r: -1 });
  const sources = [
    ORIGIN,
    { q: 0, r: -1 },
    { q: 1, r: 0 },
    { q: 2, r: -2 },
    { q: 2, r: -1 },
  ].map((tile) => finished("Woodcutter", tile));
  for (const source of sources) {
    source.yard = 10;
  }
  site(FAR, 42);
  const trips = start();
  expect(trips.map((trip) => trip.depot)).toEqual([
    depot,
    depot,
    depot,
    depot,
    undefined,
  ]);
  expect(trips.map((trip) => trip.amount)).toEqual([10, 10, 10, 10, 2]);
});

// whether a woodcutter on `source` gets a bike from a depot at the origin
function getsBike(source: Tile) {
  finished("CargoBikeDepot", ORIGIN);
  finished("Woodcutter", source).yard = 10;
  site(FAR, 20);
  const trips = start();
  return trips[0].depot !== undefined;
}

test("a source 16 steps from the depot gets a bike", async () => {
  expect(getsBike(findTileAt(ORIGIN, 16))).toBe(true);
});

test("a source 17 steps from the depot gets no bike", async () => {
  expect(getsBike(findTileAt(ORIGIN, 17))).toBe(false);
});

test("the nearest depot lends the bike, ties go to the older one", () => {
  finished("CargoBikeDepot", { q: 3, r: -3 });
  const older = finished("CargoBikeDepot", { q: 1, r: -1 });
  finished("CargoBikeDepot", { q: -1, r: 1 });
  finished("Woodcutter", ORIGIN).yard = 10;
  site(FAR, 10);
  expect(start()[0].depot).toBe(older);
});

test("a site gets 2 wood at once", () => {
  finished("CargoBikeDepot", { q: 1, r: -1 });
  finished("Woodcutter", ORIGIN).yard = 3;
  site(FAR, 2);
  const trips = start();
  expect(trips.map((trip) => trip.amount)).toEqual([2]);
  expect(trips[0].depot).toBeDefined();
});

test("a wood storage gets its delivery only when 10 wood are in the yard", () => {
  const depot = finished("CargoBikeDepot", { q: 1, r: -1 });
  const cutter = finished("Woodcutter", ORIGIN);
  finished("WoodStorage", FAR);
  cutter.yard = 6;
  expect(start()).toHaveLength(0);
  cutter.yard = 10;
  const trips = start();
  expect(trips.map((trip) => trip.amount)).toEqual([10]);
  expect(trips[0].depot).toBe(depot);
});

test("a wood storage goes on foot if no bike is free when 10 wood are there", () => {
  const depot = finished("CargoBikeDepot", { q: 1, r: -1 });
  const cutter = finished("Woodcutter", ORIGIN);
  finished("WoodStorage", FAR);
  cutter.yard = 10;
  // all four bikes are away
  for (let bike = 0; bike < orders.BIKES_PER_DEPOT; bike++) {
    (orders.getTrips() as import("../../src/engine/orders").Trip[]).push({
      material: "wood",
      amount: 0,
      back: 0,
      source: cutter,
      destination: cutter,
      weeks: 3,
      workerWeeks: 5,
      elapsed: 0,
      depot,
    });
  }
  const added = start().slice(orders.BIKES_PER_DEPOT);
  expect(added[0]).toMatchObject({ amount: 2 });
  expect(added[0].depot).toBeUndefined();
});

test("without a depot a wood storage is served at once", () => {
  const cutter = finished("Woodcutter", ORIGIN);
  finished("WoodStorage", FAR);
  cutter.yard = 6;
  expect(start()[0]).toMatchObject({ amount: 2 });
});

test("the cargo bike depot is hidden, needs no staff and gives wood back", () => {
  expect(definitions.isInBuildMenu("CargoBikeDepot")).toBe(false);
  expect(definitions.BuildingDefinition.CargoBikeDepot).toMatchObject({
    size: 1,
    ecology: 0.2,
    maxBuilders: 2,
    cost: { wood: 10, labor: 24 },
    consumes: { labor: 0 },
    recycling: { wood: 5 },
  });
});
