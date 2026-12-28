import { beforeEach, expect, test, vi } from "vitest";
import type { Resources } from "../../src/engine/resources";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let production: typeof import("../../src/engine/productionTick");
let stepDistance: typeof import("../../src/engine/stepDistance");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  production = await import("../../src/engine/productionTick");
  stepDistance = await import("../../src/engine/stepDistance");
});

type Tile = { q: number; r: number };

const SOURCE = { q: -1, r: 1 };

function finished(type: "Woodcutter" | "WoodStorage" | "Sawmill", at: Tile) {
  board.setBuilding(at, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(at)!;
}

// a forest tile with the given number of steps from the source
function tileAt(steps: number): Tile {
  for (let q = -12; q <= 12; q++) {
    for (let r = -12; r <= 12; r++) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        board.getBuilding(tile)?.type === "Forest" &&
        stepDistance.getStepDistance(SOURCE, tile, { size: 1 }, Infinity) ===
          steps
      ) {
        return tile;
      }
    }
  }
  throw new Error(`no tile ${steps} steps away`);
}

// a sawmill with 10 planks in stock
function plankStore() {
  const sawmill = finished("Sawmill", SOURCE);
  sawmill.stock = { wood: 0, planks: 10 };
  return sawmill;
}

// a site that needs 6 planks
function plankSite(at: Tile) {
  board.placeBuilding(
    at,
    definitions.BuildingDefinition.AppartmentBuilding,
    240,
    0,
  );
  return board.getPlacedBuilding(at)!;
}

function withResources(overrides: Partial<Resources>): Resources {
  return { ...game.getState().resources, ...overrides };
}

// one weekly tick of the transport: trips arrive, new ones start, free
// deliveries arrive (the sites do not work here)
function week(resources: Resources, labor = 10) {
  const { capacity } = game.getState();
  const arrived = orders.arriveTrips(resources, labor, capacity);
  const started = orders.startTrips(
    arrived.resources,
    capacity,
    labor - arrived.workers,
  );
  return {
    resources: orders.deliverOrders(started.resources, capacity),
    workers: arrived.workers + started.workers,
  };
}

test("a site 16 steps away gets its planks after 2 weeks, the workers are free after 4", () => {
  const store = plankStore();
  const site = plankSite(tileAt(16));
  let resources = withResources({ planks: 10 });
  const siteWood: number[] = [];
  const workers: number[] = [];
  for (let i = 0; i < 6; i++) {
    const result = week(resources);
    resources = result.resources;
    siteWood.push(site.siteWood!);
    workers.push(result.workers);
  }
  // 6 planks, 2 per trip and one worker per trip
  expect(siteWood).toEqual([0, 0, 6, 6, 6, 6]);
  expect(workers).toEqual([3, 3, 3, 3, 0, 0]);
  expect(store.stock!.planks).toBe(4);
  expect(resources.planks).toBe(4);
  expect(orders.getTrips()).toHaveLength(0);
});

test("a site never gets more than it needs, with trips under way", () => {
  plankStore();
  const site = plankSite(tileAt(16));
  let resources = withResources({ planks: 10 });
  for (let i = 0; i < 8; i++) {
    resources = week(resources).resources;
    const onItsWay = orders
      .getTrips()
      .reduce((sum, trip) => sum + trip.amount, 0);
    expect(site.siteWood! + onItsWay).toBeLessThanOrEqual(6);
  }
  expect(site.siteWood).toBe(6);
});

test("a site within 4 steps gets the output of the same week without a carrier", () => {
  const woodcutter = finished("Woodcutter", { q: -20, r: 5 });
  board.placeBuilding(
    { q: -20, r: 7 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      cost: {
        ...definitions.BuildingDefinition.OrganicHomestead.cost,
        wood: 12,
        labor: 10,
      },
      maxBuilders: 10,
    },
    10,
    0,
  );
  const site = board.getPlacedBuilding({ q: -20, r: 7 })!;
  const { workforce } = game.calculateWeek();
  expect(woodcutter.yard).toBe(0);
  expect(site.siteWood).toBe(4);
  expect(workforce!.transport).toBe(0);
  expect(orders.getTrips()).toHaveLength(0);
});

test("without free workers nothing starts and the producer pauses when its yard is full", () => {
  const cutter = finished("Woodcutter", SOURCE);
  cutter.yard = 10;
  board.placeBuilding(
    tileAt(16),
    definitions.BuildingDefinition.OrganicHomestead,
    10,
    0,
  );
  const result = week(withResources({ wood: 0 }), 0);
  expect(result.workers).toBe(0);
  expect(orders.getTrips()).toHaveLength(0);
  expect(cutter.yard).toBe(10);
  const work = production.runWoodProductions(
    { ...game.getState().resources, labor: 2 },
    game.getState().capacity,
    1,
    0,
  );
  expect(work.forestry).toBe(0);
  expect(production.getReport(cutter)).toMatchObject({ status: "not-needed" });
});

test("demolishing the destination brings the goods back to the source", () => {
  const store = plankStore();
  const at = tileAt(16);
  plankSite(at);
  let resources = withResources({ planks: 10 });
  resources = week(resources).resources;
  expect(store.stock!.planks).toBe(4);
  board.setBuilding(at, definitions.BuildingDefinition.Forest);
  for (let i = 0; i < 4; i++) {
    resources = week(resources).resources;
  }
  expect(store.stock!.planks).toBe(10);
  expect(resources.planks).toBe(10);
  expect(orders.getTrips()).toHaveLength(0);
});

test("what does not fit on arrival goes back to the source", () => {
  const store = plankStore();
  const site = plankSite(tileAt(16));
  let resources = withResources({ planks: 10 });
  resources = week(resources).resources;
  // granted planks filled most of the site in the meantime
  site.siteWood = 4;
  for (let i = 0; i < 4; i++) {
    resources = week(resources).resources;
  }
  expect(site.siteWood).toBe(6);
  expect(store.stock!.planks).toBe(8);
  expect(resources.planks).toBe(8);
});

test("goods are lost if the source is gone when the worker comes back", () => {
  plankStore();
  const site = plankSite(tileAt(16));
  let resources = withResources({ planks: 10 });
  resources = week(resources).resources;
  board.setBuilding(SOURCE, definitions.BuildingDefinition.Forest);
  board.setBuilding(site.center, definitions.BuildingDefinition.Forest);
  for (let i = 0; i < 4; i++) {
    resources = week(resources).resources;
  }
  expect(resources.planks).toBe(4);
  expect(orders.getTrips()).toHaveLength(0);
});

test("a sawmill orders for the delivery time plus one week", () => {
  const cutter = finished("Woodcutter", SOURCE);
  cutter.yard = 10;
  const sawmill = finished("Sawmill", tileAt(16));
  let resources = withResources({ wood: 0 });
  resources = week(resources).resources;
  // 2 weeks of delivery plus one week at 4 wood
  expect(cutter.yard).toBe(0);
  expect(sawmill.sawmillWood ?? 0).toBe(0);
  resources = week(resources).resources;
  resources = week(resources).resources;
  expect(sawmill.sawmillWood).toBe(10);
  expect(resources.wood).toBe(0);
});

test("a wood storage gets wood from a yard on foot and what does not fit goes back", () => {
  const cutter = finished("Woodcutter", SOURCE);
  cutter.yard = 4;
  const storage = finished("WoodStorage", tileAt(16));
  let resources = withResources({ wood: 0 });
  resources = week(resources).resources;
  expect(cutter.yard).toBe(0);
  // the storage fills up in the meantime
  storage.stock = { wood: 98, planks: 0 };
  resources = { ...resources, wood: 98 };
  for (let i = 0; i < 4; i++) {
    resources = week(resources).resources;
  }
  expect(storage.stock.wood).toBe(100);
  expect(resources.wood).toBe(100);
  expect(cutter.yard).toBe(2);
});

test("a yard sends no carrier while a storage within 4 steps has room", () => {
  const cutter = finished("Woodcutter", SOURCE);
  cutter.yard = 10;
  const farStorage = finished("WoodStorage", tileAt(16));
  const nearStorage = finished("WoodStorage", { q: -1, r: -1 });
  const result = week(withResources({ wood: 0 }));
  expect(result.workers).toBe(0);
  expect(farStorage.stock?.wood ?? 0).toBe(0);
  expect(nearStorage.stock?.wood).toBe(10);
});
