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
  const cutter = finished("Woodcutter", source);
  cutter.yard = 10;
  // the buildings that the placement preview marks
  const marked = orders.getDepotSources(ORIGIN).includes(cutter);
  finished("CargoBikeDepot", ORIGIN);
  site(FAR, 20);
  const trips = start();
  // the preview and the rules agree
  expect(trips[0].depot !== undefined).toBe(marked);
  return marked;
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

test("the preview marks yards and storages within 16 steps only", () => {
  const near = finished("Woodcutter", findTileAt(ORIGIN, 16));
  const far = finished("Woodcutter", findTileAt(ORIGIN, 17));
  const storage = finished("WoodStorage", { q: 1, r: 0 });
  const marked = orders.getDepotSources(ORIGIN);
  expect(marked).toEqual(expect.arrayContaining([near, storage]));
  expect(marked).not.toContain(far);
  // the settlers camp has a yard, too
  expect(marked.map(({ building }) => building.type).sort()).toEqual([
    "SettlersCamp",
    "WoodStorage",
    "Woodcutter",
  ]);
});

test("the game reports a depot and the centers the preview marks", () => {
  finished("CargoBikeDepot", { q: 1, r: -1 });
  const cutter = finished("Woodcutter", { q: 0, r: -1 });
  expect(game.getDepotReportAt({ q: 1, r: -1 })).toMatchObject({ bikes: 4 });
  expect(game.getDepotReportAt({ q: 9, r: 9 })).toBeUndefined();
  expect(game.getDepotSourceCenters(ORIGIN)).toContainEqual(cutter.center);
});

test("a depot under construction has no report", () => {
  board.placeBuilding(
    { q: 1, r: -1 },
    definitions.BuildingDefinition.CargoBikeDepot,
    10,
    0,
  );
  expect(
    orders.getDepotReport(board.getPlacedBuilding({ q: 1, r: -1 })!),
  ).toBeUndefined();
});

test("the depot report counts the bikes away and what they delivered", () => {
  const depot = finished("CargoBikeDepot", { q: 1, r: -1 });
  expect(orders.getDepotReport(depot)).toEqual({
    away: 0,
    bikes: 4,
    delivered: 0,
  });
  expect(orders.getDepotReport(finished("Woodcutter", ORIGIN))).toBeUndefined();
  finished("Woodcutter", { q: 0, r: -1 }).yard = 10;
  site(FAR, 10);
  start();
  expect(orders.getDepotReport(depot)!.away).toBe(1);
  const { resources, capacity } = game.getState();
  for (let week = 0; week < 3; week++) {
    orders.arriveTrips(resources, 1, capacity);
  }
  expect(orders.getDepotReport(depot)).toMatchObject({
    away: 1,
    delivered: 10,
  });
  orders.arriveTrips(resources, 1, capacity);
  expect(orders.getDepotReport(depot)).toMatchObject({ away: 1, delivered: 0 });
});

test("the cargo bike depot needs no staff and gives wood back", () => {
  expect(definitions.isInBuildMenu("CargoBikeDepot")).toBe(true);
  expect(definitions.BuildingDefinition.CargoBikeDepot).toMatchObject({
    size: 1,
    ecology: 0.2,
    maxBuilders: 2,
    cost: { wood: 0, planks: 10, labor: 24 },
    consumes: { labor: 0 },
    recycling: { wood: 5 },
  });
});
