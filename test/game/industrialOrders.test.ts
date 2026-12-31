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

// a mine, a track of 19 tiles and a steelworks at its end
function layTrack() {
  const mine = finished("Mine", { q: 0, r: 0 });
  for (let q = 1; q <= 19; q++) {
    finished("Track", { q, r: 0 });
  }
  const plant = finished("Steelworks", { q: 20, r: 0 });
  mine.stock = { ore: 1000 };
  return { mine, plant };
}

test("ore from a mine 40 steps away is carried by train when that needs the fewest worker-weeks", async () => {
  const trains = await import("../../src/engine/trains");
  const { mine, plant } = layTrack();
  expect(
    stepDistance.getStepDistance(
      mine.center,
      plant.center,
      { size: 1 },
      Infinity,
    ),
  ).toBe(40);
  const foot = transport.getDeliveryBetween(mine.center, plant.center)!;
  const bike = transport.getDeliveryBetween(
    mine.center,
    plant.center,
    transport.CARGO_BIKE,
  )!;
  const by = (delivery: typeof foot) =>
    transport.getWorkerWeeksPerUnit(delivery);
  const footNeed = 30 * (foot.weeks + 1);

  // without energy: the calculated workers on foot
  const walked = orders.startTrips(
    { ...resources.emptyResources, ore: 1000 },
    capacity(),
    1000,
  );
  expect(walked.workers).toBe(Math.ceil(footNeed / foot.load));
  expect(orders.getTrips().every((trip) => !trip.train)).toBe(true);
  const walkingWeeks = orders
    .getTrips()
    .reduce((sum, trip) => sum + trip.workerWeeks, 0);
  expect(walkingWeeks).toBe(walked.workers * foot.workerWeeks);

  // by bike: one worker per load of a cargo bike
  expect(Math.ceil(footNeed / bike.load)).toBeGreaterThan(1);
  expect(by(bike)).toBeLessThan(by(foot));

  // with energy: one train trip with one driver
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  const again = layTrack();
  const started = orders.startTrips(
    { ...resources.emptyResources, ore: 1000, energy: 10 },
    capacity(),
    1000,
  );
  const trip = orders.getTrips()[0];
  expect(orders.getTrips()).toHaveLength(1);
  expect(trip.train).toBeDefined();
  // the train runs between the first and the last station of its trip
  expect(trip.trainEnd).toBeDefined();
  expect(trip.trainEnd).not.toEqual(trip.train);
  expect(again.mine.stock!.ore).toBeLessThan(1000);
  const delivery = trains.getTrainDelivery(
    { stepsToStation: 2, trackTiles: 18, stepsFromStation: 2 },
    trip.amount,
  );
  expect(trip.weeks).toBe(delivery.weeks);
  expect(trip.workerWeeks).toBe(Math.max(delivery.weeks, delivery.driverWeeks));
  expect(started.workers).toBe(1);
  expect(started.resources.energy).toBe(9);
  expect(trip.workerWeeks / trip.amount).toBeLessThan(by(foot));
  expect(trip.workerWeeks / trip.amount).toBeLessThan(by(bike));
});

test("the train is free again after its way there and back, whatever the legs cost", () => {
  const mine = finished("Mine", { q: 0, r: 0 });
  // the track starts 3 tiles away: a leg of more than 4 steps to the station
  for (let q = 3; q <= 19; q++) {
    finished("Track", { q, r: 0 });
  }
  const plant = finished("Steelworks", { q: 20, r: 0 });
  mine.stock = { ore: 1000 };
  const state = { ...resources.emptyResources, ore: 1000, energy: 10 };
  orders.startTrips(state, capacity(), 1000);
  const trip = orders.getTrips().find((other) => other.train)!;
  expect(trip).toBeDefined();
  // 14 track tiles there and back take 2 weeks, the legs do not count
  expect(trip.workerWeeks).toBe(Math.max(trip.weeks, 2));
  for (let week = 0; week < trip.workerWeeks; week++) {
    orders.arriveTrips(state, 1000, capacity());
  }
  expect(orders.getTrips().filter((other) => other.train)).toEqual([]);
  // the plant has used up what arrived
  mine.stock = { ore: 1000 };
  plant.plantOre = 0;
  orders.startTrips(state, capacity(), 1000);
  expect(orders.getTrips().some((other) => other.train)).toBe(true);
});

test("a train under way is not free: the next order goes on foot", () => {
  const mine = finished("Mine", { q: 0, r: 0 });
  for (let q = 1; q <= 13; q++) {
    finished("Track", { q, r: 0 });
  }
  finished("Steelworks", { q: 14, r: 0 });
  finished("Steelworks", { q: 14, r: -1 });
  mine.stock = { ore: 1000 };
  orders.startTrips(
    { ...resources.emptyResources, ore: 1000, energy: 10 },
    capacity(),
    1000,
  );
  const trips = orders.getTrips();
  expect(trips.filter((trip) => trip.train)).toHaveLength(1);
  expect(trips.filter((trip) => !trip.train).length).toBeGreaterThan(0);
});

test("without energy the ore goes on foot even with a track", () => {
  const mine = finished("Mine", { q: 0, r: 0 });
  for (let q = 1; q <= 13; q++) {
    finished("Track", { q, r: 0 });
  }
  finished("Steelworks", { q: 14, r: 0 });
  mine.stock = { ore: 1000 };
  orders.startTrips(
    { ...resources.emptyResources, ore: 1000 },
    capacity(),
    1000,
  );
  expect(orders.getTrips().length).toBeGreaterThan(0);
  expect(orders.getTrips().every((trip) => !trip.train)).toBe(true);
});

test("the rail report counts trains on the way, delivered goods and missing energy", () => {
  expect(orders.getRailReportAt({ q: 5, r: 0 })).toBeUndefined();
  layTrack();
  const middle = { q: 5, r: 0 };
  // no energy: the free train stands still
  orders.startTrips(
    { ...resources.emptyResources, ore: 1000 },
    capacity(),
    1000,
  );
  expect(orders.getRailReportAt(middle)).toMatchObject({
    length: 19,
    stations: 4,
    trains: 1,
    onTheWay: 0,
    delivered: 0,
    missingEnergy: true,
  });
});

test("the rail report counts the trains on the way and the delivered goods", () => {
  const { mine } = layTrack();
  const middle = { q: 5, r: 0 };
  mine.stock = { ore: 1000 };
  const state = { ...resources.emptyResources, ore: 1000, energy: 10 };
  orders.startTrips(state, capacity(), 1000);
  const trip = orders.getTrips().find((other) => other.train)!;
  expect(orders.getRailReportAt(middle)).toMatchObject({
    onTheWay: 1,
    missingEnergy: false,
  });
  const amount = trip.amount;
  for (let week = 0; week < trip.weeks; week++) {
    orders.arriveTrips(state, 1000, capacity());
  }
  expect(orders.getRailReportAt(middle)!.delivered).toBe(amount);
});

test("stone from a quarry in the mountains is measured from its nearest edge-row tile", async () => {
  const areas = await import("../../src/engine/areas");
  const plant = finished("ConcretePlant", { q: 10, r: -22 });
  const quarry = finished("Quarry", { q: 12, r: -31 });
  const edge = areas.getNearestEdgeTile(quarry.center);
  expect(areas.getArea(quarry.center)).toBe("mountain");
  expect(
    transport.getDeliveryBetween(quarry.center, plant.center)!.weeks,
  ).toBeGreaterThan(0);
  // the same distance as from a quarry that stands on the edge-row tile
  const steps = (from: HexCoordinates) =>
    stepDistance.getStepDistance(from, plant.center, { size: 1 }, Infinity);
  const onEdge = stepDistance.getStepDistance(
    quarry.center,
    plant.center,
    { size: plant.building.size },
    Infinity,
  );
  const standIn = finished("Mine", edge);
  expect(onEdge).toBe(
    stepDistance.getStepDistance(
      standIn.center,
      plant.center,
      { size: plant.building.size },
      Infinity,
    ),
  );
  expect(steps(quarry.center)).toBeLessThan(Infinity);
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
  const onTheWay = orders.getTransportTotals().onTheWay;
  expect(onTheWay).toMatchObject({ wood: 0, planks: 0 });
  expect(onTheWay.stone).toBeGreaterThan(0);
});

test("the next delivery to a steelworks names the ore and the weeks, the supply is shown", () => {
  const lonely = finished("Steelworks", { q: 6, r: -12 });
  expect(orders.getNextDelivery(lonely)).toEqual({
    material: "ore",
    noWay: true,
  });
  const mine = finished("Mine", { q: 0, r: 0 });
  const plant = finished("Steelworks", findTile(mine.center, 40));
  expect(game.getPlantSupplyAt(plant.center)).toEqual({
    material: "ore",
    amount: 0,
  });
  mine.stock = { ore: 1000 };
  orders.startTrips(
    { ...resources.emptyResources, ore: 1000 },
    capacity(),
    1000,
  );
  const next = orders.getNextDelivery(plant)!;
  expect(next).toMatchObject({ material: "ore" });
  expect("weeks" in next && next.weeks).toBeGreaterThan(0);
  expect(game.getNextDeliveryTo(plant.center)).toEqual(next);
  plant.plantOre = 12;
  expect(game.getPlantSupplyAt(plant.center)).toEqual({
    material: "ore",
    amount: 12,
  });
  expect(orders.getTransportTotals().onTheWay.ore).toBeGreaterThan(0);
});

test("a concrete plant shows its stone, other buildings have no supply", () => {
  const plant = finished("ConcretePlant", { q: 4, r: 5 });
  expect(game.getPlantSupplyAt(plant.center)).toEqual({
    material: "stone",
    amount: 0,
  });
  expect(orders.getNextDelivery(plant)).toEqual({
    material: "stone",
    noWay: true,
  });
  const farm = finished("Sawmill", { q: -4, r: 5 });
  expect(game.getPlantSupplyAt(farm.center)).toBeUndefined();
  expect(game.getPlantSupplyAt({ q: 40, r: 40 })).toBeUndefined();
  const center = { q: 1, r: 5 };
  board.placeBuilding(center, definitions.BuildingDefinition.Mine, 100);
  expect(game.getPlantSupplyAt(center)).toBeUndefined();
});

test("a site that lacks steel or concrete names it when no source can reach it", () => {
  const center = { q: 1, r: 5 };
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.HydrogenStorage,
    200,
  );
  const site = board.getPlacedBuilding(center)!;
  site.siteWood = site.remainingWood!;
  expect(orders.getNextDelivery(site)).toEqual({
    material: "steel",
    noWay: true,
  });
  site.siteSteel = site.remainingSteel!;
  expect(orders.getNextDelivery(site)).toBeUndefined();
  site.remainingConcrete = 5;
  site.siteConcrete = 0;
  expect(orders.getNextDelivery(site)).toEqual({
    material: "concrete",
    noWay: true,
  });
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
