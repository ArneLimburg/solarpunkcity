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

test("the goods on their way and in the yards are summed up", () => {
  plankStore();
  plankSite(tileAt(16));
  const cutter = finished("Woodcutter", { q: -20, r: 5 });
  cutter.yard = 3;
  expect(orders.getTransportTotals()).toEqual({
    onTheWay: { wood: 0, planks: 0, stone: 0, ore: 0, steel: 0, concrete: 0 },
    waiting: 3,
  });
  week(withResources({ planks: 10 }));
  expect(orders.getTransportTotals().onTheWay).toMatchObject({ planks: 6 });
});

test("the delivery to a site shows the amount and the weeks, the source waits without workers", () => {
  const store = plankStore();
  const site = plankSite(tileAt(16));
  week(withResources({ planks: 10 }), 0);
  expect(orders.isWaitingForCarriers(store)).toBe(true);
  expect(orders.getNextDelivery(site)).toBeUndefined();
  week(withResources({ planks: 10 }));
  expect(orders.isWaitingForCarriers(store)).toBe(false);
  expect(orders.getNextDelivery(site)).toEqual({
    material: "planks",
    amount: 6,
    weeks: 2,
  });
  week(withResources({ planks: 4 }));
  expect(orders.getNextDelivery(site)).toEqual({
    material: "planks",
    amount: 6,
    weeks: 1,
  });
});

test("the yard report covers yards and sawmill stocks, nothing else", () => {
  const cutter = finished("Woodcutter", { q: -20, r: 5 });
  expect(game.getYardReport(cutter.center)).toEqual({
    stored: 0,
    capacity: 10,
    waitingForCarriers: false,
  });
  cutter.yard = 7;
  expect(game.getYardReport(cutter.center)!.stored).toBe(7);
  const store = plankStore();
  expect(game.getYardReport(store.center)).toEqual({
    stored: 10,
    capacity: 20,
    waitingForCarriers: false,
  });
  const storage = finished("WoodStorage", { q: -20, r: 8 });
  expect(game.getYardReport(storage.center)).toBeUndefined();
  const site = plankSite(tileAt(16));
  expect(game.getYardReport(site.center)).toBeUndefined();
  expect(game.getYardReport({ q: 30, r: 30 })).toBeUndefined();
  expect(game.getNextDeliveryTo({ q: 30, r: 30 })).toBeUndefined();
  week(withResources({ planks: 10 }));
  expect(game.getNextDeliveryTo(site.center)).toMatchObject({
    material: "planks",
    weeks: 2,
  });
});

test("without carriers a yard waits for them and keeps its wood", () => {
  const cutter = finished("Woodcutter", SOURCE);
  game.setYardWood(cutter.center, 10);
  expect(cutter.yard).toBe(10);
  board.placeBuilding(
    tileAt(16),
    definitions.BuildingDefinition.OrganicHomestead,
    10,
    0,
  );
  game.setCarriersAvailable(false);
  game.calculateWeek();
  expect(game.getYardReport(cutter.center)).toMatchObject({
    waitingForCarriers: true,
  });
  expect(orders.getTrips()).toHaveLength(0);
});

test("a wood storage without a way from the yard does not count as near", () => {
  const cutter = finished("Woodcutter", SOURCE);
  game.setYardWood(cutter.center, 10);
  const reachable = finished("WoodStorage", tileAt(16));
  // a storage with room on an island: no way on foot
  const island = { q: -20, r: 8 };
  for (const [dq, dr] of [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ]) {
    board.setBuilding(
      { q: island.q + dq, r: island.r + dr },
      definitions.BuildingDefinition.River,
    );
  }
  const stranded = finished("WoodStorage", island);
  expect(
    stepDistance.getStepDistance(SOURCE, island, { size: 1 }, Infinity),
  ).toBe(Infinity);
  expect(stranded.stock?.wood ?? 0).toBe(0);
  const { capacity } = game.getState();
  expect(() =>
    orders.startTrips(withResources({ wood: 10 }), capacity, 10),
  ).not.toThrow();
  expect(orders.getTrips().length).toBeGreaterThan(0);
  expect(orders.getTrips()[0].destination).toBe(reachable);
  expect(orders.getTrips()[0].weeks).toBeGreaterThanOrEqual(1);
});

test("the carriers of the trips under way have the trip as their workplace", () => {
  const cutter = finished("Woodcutter", SOURCE);
  game.setYardWood(cutter.center, 10);
  board.placeBuilding(
    tileAt(16),
    definitions.BuildingDefinition.OrganicHomestead,
    10,
    0,
  );
  const { workforce } = game.calculateWeek();
  expect(orders.getTrips().length).toBeGreaterThan(0);
  expect(workforce!.transport).toBe(orders.getTrips().length);
  const everyone = game.getResidents().map(({ id }) => id);
  const places = game.getWorkplaces(everyone);
  const carriers = [...places].filter(([, key]) => key.startsWith("trip:"));
  expect(carriers).toHaveLength(workforce!.transport);
  // nobody has a building place besides the trip: one place per adult
  expect(places.size).toBe(new Set([...places.keys()]).size);
  const first = new Set(carriers.map(([id]) => id));
  // the trip stays the workplace of the same carriers in the next week
  game.calculateWeek();
  const stayed = [...game.getWorkplaces(first)].filter(([, key]) =>
    key.startsWith("trip:"),
  );
  expect(stayed.length).toBeGreaterThan(0);
  expect(stayed.every(([id]) => first.has(id))).toBe(true);
});

test("a site that is fully supplied has no next delivery", () => {
  plankStore();
  const site = plankSite(tileAt(16));
  site.siteWood = 6;
  expect(orders.getNextDelivery(site)).toBeUndefined();
});

test("a site without a source shows no way, a woodcutter shows nothing", () => {
  const site = plankSite(tileAt(16));
  expect(orders.getNextDelivery(site)).toEqual({
    material: "planks",
    noWay: true,
  });
  const cutter = finished("Woodcutter", { q: -20, r: 5 });
  expect(orders.getNextDelivery(cutter)).toBeUndefined();
});

test("a sawmill shows the wood on its way", () => {
  const sawmill = finished("Sawmill", tileAt(16));
  const cutter = finished("Woodcutter", SOURCE);
  cutter.yard = 10;
  expect(orders.getNextDelivery(sawmill)).toBeUndefined();
  week(withResources({ wood: 0 }));
  expect(orders.getNextDelivery(sawmill)).toMatchObject({ material: "wood" });
});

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

test("the carrier trips are the trips under way: as many as the carriers of the week, with a stable key", () => {
  const store = plankStore();
  const site = plankSite(tileAt(16));
  expect(orders.getCarrierTrips()).toEqual([]);
  const first = week(withResources({ planks: 10 }));
  const trips = orders.getCarrierTrips();
  expect(trips).toHaveLength(first.workers);
  expect(trips.length).toBeGreaterThan(0);
  expect(trips[0]).toEqual({
    key: expect.stringMatching(/^carry:\d+$/),
    material: "planks",
    kind: "site",
    source: board.getPlacedFootprint(store),
    destination: board.getPlacedFootprint(site),
    bike: false,
    loaded: true,
  });
  // the next week: the same trips with the same keys
  const second = week(withResources({ planks: 4 }));
  expect(orders.getCarrierTrips().map(({ key }) => key)).toEqual(
    trips.map(({ key }) => key),
  );
  expect(orders.getCarrierTrips()).toHaveLength(second.workers);
  // the goods arrived: the carrier walks back without them
  week(withResources({ planks: 4 }));
  expect(orders.getCarrierTrips()).toHaveLength(trips.length);
  expect(orders.getCarrierTrips().every(({ loaded }) => !loaded)).toBe(true);
  // the trips are over
  week(withResources({ planks: 4 }));
  week(withResources({ planks: 4 }));
  expect(orders.getCarrierTrips()).toEqual([]);
});

test("the carriers of a weekly tick are the carrier trips", () => {
  plankStore();
  plankSite(tileAt(16));
  game.addResidents(10);
  game.calculateWeek();
  const carriers = production.getWorkforce()!.transport;
  expect(carriers).toBeGreaterThan(0);
  expect(orders.getCarrierTrips()).toHaveLength(carriers);
});

test("a trip names the receiver and shows the bike of a depot, a trip of a building that is gone is not shown", () => {
  const source = plankStore();
  const receivers = [
    ["Sawmill", { q: -3, r: 4 }, "sawmill"],
    ["Steelworks", { q: -6, r: 4 }, "steelworks"],
    ["ConcretePlant", { q: -9, r: 4 }, "concretePlant"],
    ["WoodStorage", { q: -12, r: 4 }, "woodStorage"],
  ] as const;
  for (const [type, at] of receivers) {
    board.setBuilding(at, definitions.BuildingDefinition[type]);
  }
  const depot = finished("Sawmill", { q: -15, r: 4 });
  const saved = (destination: number | null, extra = {}) => ({
    material: "wood" as const,
    amount: 0,
    back: 0,
    source: source.sequence,
    destination,
    weeks: 2,
    workerWeeks: 4,
    elapsed: 1,
    ...extra,
  });
  orders.restoreOrders({
    trips: [
      ...receivers.map(([, at]) =>
        saved(board.getPlacedBuilding(at)!.sequence),
      ),
      saved(board.getPlacedBuilding(receivers[0][1])!.sequence, {
        depot: depot.sequence,
      }),
      saved(null),
    ],
  });
  const shown = orders.getCarrierTrips();
  // the trip to a building that is gone is left out
  expect(shown.map(({ kind }) => kind)).toEqual([
    "sawmill",
    "steelworks",
    "concretePlant",
    "woodStorage",
    "sawmill",
  ]);
  expect(shown.map(({ bike }) => bike)).toEqual([
    false,
    false,
    false,
    false,
    true,
  ]);
  expect(shown.every(({ loaded }) => !loaded)).toBe(true);
  expect(new Set(shown.map(({ key }) => key)).size).toBe(5);
});
