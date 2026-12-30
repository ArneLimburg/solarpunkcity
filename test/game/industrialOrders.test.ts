import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let production: typeof import("../../src/engine/productionTick");
let stepDistance: typeof import("../../src/engine/stepDistance");
let transport: typeof import("../../src/engine/transport");
let resources: typeof import("../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  production = await import("../../src/engine/productionTick");
  stepDistance = await import("../../src/engine/stepDistance");
  transport = await import("../../src/engine/transport");
  resources = await import("../../src/engine/resources");
});

function finished(
  type: keyof typeof definitions.BuildingDefinition,
  at: HexCoordinates,
) {
  board.setBuilding(at, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(at)!;
}

const capacity = () => game.getState().capacity;

// a forest tile that is exactly `steps` steps away from the source
function findTile(from: HexCoordinates, steps: number): HexCoordinates {
  for (let q = -25; q <= 25; q++) {
    for (let r = -25; r <= 25; r++) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        board.getBuilding(tile)?.type === "Forest" &&
        stepDistance.getStepDistance(from, tile, { size: 1 }, Infinity) ===
          steps
      ) {
        return tile;
      }
    }
  }
  throw new Error(`no tile ${steps} steps away`);
}

test("a steelworks within 4 steps of a mine gets its ore at once, without carriers", () => {
  const mine = finished("Mine", { q: 2, r: 5 });
  const plant = finished("Steelworks", { q: 4, r: 5 });
  mine.stock = { ore: 100 };
  expect(transport.getDeliveryBetween(mine.center, plant.center)!.weeks).toBe(
    0,
  );
  const state = { ...resources.emptyResources, ore: 100 };
  const after = orders.deliverOrders(state, capacity());
  // one week of consumption
  expect(plant.plantOre).toBe(30);
  expect(mine.stock.ore).toBe(70);
  expect(after.ore).toBe(70);
  const started = orders.startTrips(after, capacity(), 10);
  expect(started.workers).toBe(0);
  expect(orders.getTrips()).toEqual([]);
});

test("a concrete plant orders its stone from a quarry within 4 steps", () => {
  const quarry = finished("Quarry", { q: 2, r: 5 });
  const plant = finished("ConcretePlant", { q: 4, r: 5 });
  quarry.stock = { stone: 100 };
  orders.deliverOrders({ ...resources.emptyResources, stone: 100 }, capacity());
  expect(plant.plantStone).toBe(46);
  expect(quarry.stock.stone).toBe(54);
});

test("ore from a mine 40 steps away needs the calculated workers on foot and by bike", () => {
  const mine = finished("Mine", { q: 0, r: 0 });
  const at = findTile(mine.center, 40);
  const plant = finished("Steelworks", at);
  mine.stock = { ore: 1000 };
  const state = { ...resources.emptyResources, ore: 1000 };
  const foot = transport.getDeliveryBetween(mine.center, plant.center)!;
  const footNeed = 30 * (foot.weeks + 1);

  // on foot: one worker takes the load of a trip
  const walked = orders.startTrips(state, capacity(), 1000);
  expect(walked.workers).toBe(Math.ceil(footNeed / foot.load));
  expect(orders.getTrips().every((trip) => trip.material === "ore")).toBe(true);
  expect(orders.getTrips().every((trip) => !trip.depot)).toBe(true);
  expect(walked.resources.ore).toBe(1000 - footNeed);

  // the ore arrives after the delivery time and the plant has its supply
  for (let week = 1; week < foot.weeks; week++) {
    orders.arriveTrips(walked.resources, 1000, capacity());
    expect(plant.plantOre).toBeUndefined();
  }
  orders.arriveTrips(walked.resources, 1000, capacity());
  expect(plant.plantOre).toBe(footNeed);
});

test("a cargo bike depot near the mine brings the ore with fewer workers", () => {
  const mine = finished("Mine", { q: 0, r: 0 });
  const at = findTile(mine.center, 40);
  const plant = finished("Steelworks", at);
  finished("CargoBikeDepot", { q: 2, r: 0 });
  mine.stock = { ore: 1000 };
  const state = { ...resources.emptyResources, ore: 1000 };
  const foot = transport.getDeliveryBetween(mine.center, plant.center)!;
  const bike = transport.getDeliveryBetween(
    mine.center,
    plant.center,
    transport.CARGO_BIKE,
  )!;
  const started = orders.startTrips(state, capacity(), 1000);
  const trips = orders.getTrips();
  const byBike = trips.filter((trip) => trip.depot);
  expect(byBike).toHaveLength(orders.BIKES_PER_DEPOT);
  expect(byBike.every((trip) => trip.amount === bike.load)).toBe(true);
  expect(byBike.every((trip) => trip.weeks === bike.weeks)).toBe(true);
  // the rest walks, ordered for the longer time on foot
  const onFoot = trips.filter((trip) => !trip.depot);
  const bikeOre = orders.BIKES_PER_DEPOT * bike.load;
  const walkingNeed = 30 * (foot.weeks + 1) - bikeOre;
  expect(onFoot.reduce((sum, trip) => sum + trip.amount, 0)).toBe(walkingNeed);
  expect(started.workers).toBe(
    orders.BIKES_PER_DEPOT + Math.ceil(walkingNeed / foot.load),
  );
  expect(plant.plantOre).toBeUndefined();
});

test("a stone shipment on its way counts as ordered", () => {
  const quarry = finished("Quarry", { q: 0, r: 0 });
  const at = findTile(quarry.center, 20);
  finished("ConcretePlant", at);
  quarry.stock = { stone: 1000 };
  const state = { ...resources.emptyResources, stone: 1000 };
  const first = orders.startTrips(state, capacity(), 1000);
  const trips = orders.getTrips().length;
  expect(trips).toBeGreaterThan(0);
  const second = orders.startTrips(first.resources, capacity(), 1000);
  expect(second.workers).toBe(0);
  expect(orders.getTrips()).toHaveLength(trips);
  expect(orders.getTransportTotals().onTheWay).toEqual({ wood: 0, planks: 0 });
});

test("a site with planks and steel waits until both have arrived and reports the missing one", () => {
  const center = { q: 1, r: 5 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.HydrogenStorage,
    200,
  );
  const site = board.getPlacedBuilding(center)!;
  const sawmill = finished("Sawmill", { q: 3, r: 5 });
  sawmill.stock = { planks: 20 };
  const state = { ...resources.emptyResources, planks: 20 };
  const week = (current: typeof state) => {
    const delivered = orders.deliverOrders(current, capacity());
    return production.construct(4, delivered);
  };
  // the planks arrive, the steel does not
  let result = week(state);
  expect(site.siteWood).toBe(20);
  expect(site.siteSteel).toBe(0);
  expect(result.workers).toBe(0);
  expect(production.getSiteProgress(site)).toMatchObject({
    status: "waitingForMaterials",
    missing: "steel",
  });
  // the steelworks has steel: the site works
  const steelworks = finished("Steelworks", { q: 2, r: 5 });
  steelworks.stock = { steel: 100 };
  result = week({ ...result.resources, steel: 100 });
  // 30 steel arrived: what was used plus what is in the supply
  expect(30 - site.remainingSteel! + site.siteSteel!).toBeCloseTo(30);
  expect(steelworks.stock.steel).toBe(70);
  expect(result.workers).toBe(4);
  expect(site.remainingWork).toBe(196);
});

test("cancelling a site gives back the steel in its supply", () => {
  const center = { q: 1, r: 5 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.HydrogenStorage,
    200,
  );
  const site = board.getPlacedBuilding(center)!;
  site.siteSteel = 12;
  expect(game.getDemolitionPreview(site).recycling.steel).toBe(12);
});
