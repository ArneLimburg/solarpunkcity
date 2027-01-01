import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates, PlacedBuilding } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let stepDistance: typeof import("../../src/engine/stepDistance");
let transport: typeof import("../../src/engine/transport");
let trains: typeof import("../../src/engine/trains");
let resources: typeof import("../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  stepDistance = await import("../../src/engine/stepDistance");
  transport = await import("../../src/engine/transport");
  trains = await import("../../src/engine/trains");
  resources = await import("../../src/engine/resources");
});

function finished(
  type: keyof typeof definitions.BuildingDefinition,
  at: HexCoordinates,
  food?: number,
) {
  board.setBuilding(at, {
    ...definitions.BuildingDefinition[type],
    // a big food storage, so that the load is the limit
    ...(food !== undefined && {
      storage: { ...resources.emptyResources, food },
    }),
  });
  return board.getPlacedBuilding(at)!;
}

const capacity = () => game.getState().capacity;
const state = (food = 0, energy = 0) => ({
  ...resources.emptyResources,
  food,
  energy,
});

function orderFood(
  demand: [PlacedBuilding, number][],
  reserve: [PlacedBuilding, number][] = [],
) {
  return { demand: new Map(demand), reserve: new Map(reserve) };
}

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

// a supermarket and a producer with `food` in stock, 16 steps apart
function setup(food: number, capacityFood = 1000) {
  const market = finished("Supermarket", { q: 0, r: 0 }, capacityFood);
  const farm = finished(
    "OrganicHomestead",
    findTile(market.center, 16),
    capacityFood,
  );
  farm.stock = { food };
  return { market, farm };
}

test("loads for food: 10 on foot, 50 by cargo bike, 500 by train; other goods keep theirs", () => {
  expect(transport.withLoad(transport.FOOT, "food").load).toBe(10);
  expect(transport.withLoad(transport.CARGO_BIKE, "food").load).toBe(50);
  expect(trains.TRAIN.foodGoods).toBe(500);
  expect(transport.withLoad(transport.FOOT, "wood").load).toBe(2);
  expect(transport.withLoad(transport.CARGO_BIKE, "planks").load).toBe(10);
  expect(trains.TRAIN.goods).toBe(100);
  expect(
    trains.getTrainDelivery(
      { stepsToStation: 0, trackTiles: 20, stepsFromStation: 0 },
      300,
      transport.FOOT,
      500,
    ).trips,
  ).toBe(1);
  expect(
    trains.getTrainDelivery(
      { stepsToStation: 0, trackTiles: 20, stepsFromStation: 0 },
      300,
    ).trips,
  ).toBe(3);
});

test("20 food over 16 steps start 2 trips on foot that bind a worker for 4 weeks each", () => {
  const { market, farm } = setup(20);
  const started = orders.startTrips(
    state(20),
    capacity(),
    100,
    orderFood([[market, 5]]),
  );
  const trips = orders.getTrips();
  expect(trips).toHaveLength(2);
  expect(started.workers).toBe(2);
  expect(trips.map((trip) => trip.amount)).toEqual([10, 10]);
  expect(trips.map((trip) => trip.workerWeeks)).toEqual([4, 4]);
  expect(trips.every((trip) => trip.material === "food")).toBe(true);
  expect(farm.stock!.food).toBe(0);
  // the food is on its way: it leaves the storage
  expect(started.resources.food).toBe(0);
  expect(orders.getCarrierTrips()[0]).toMatchObject({
    material: "food",
    kind: "supermarket",
    loaded: true,
  });
  expect(orders.getTransportTotals().onTheWay.wood).toBe(0);
});

test("20 food over 16 steps start 1 trip by bike for 2 weeks", () => {
  const { market, farm } = setup(20);
  finished("CargoBikeDepot", findTile(farm.center, 2));
  orders.startTrips(state(20), capacity(), 100, orderFood([[market, 5]]));
  const trips = orders.getTrips();
  expect(trips).toHaveLength(1);
  expect(trips[0].depot).toBeDefined();
  expect(trips[0].workerWeeks).toBe(2);
  expect(trips[0].amount).toBe(15);
  expect(orders.getCarrierTrips()[0].bike).toBe(true);
});

test("300 food at once take 30 trips on foot", () => {
  const { market } = setup(300);
  orders.startTrips(state(300), capacity(), 100, orderFood([[market, 100]]));
  expect(orders.getTrips()).toHaveLength(30);
  expect(orders.getTrips().every((trip) => trip.amount === 10)).toBe(true);
});

test("300 food at once take 6 trips by cargo bike", () => {
  const { market, farm } = setup(300);
  finished("CargoBikeDepot", findTile(farm.center, 2));
  finished("CargoBikeDepot", findTile(farm.center, 2));
  orders.startTrips(state(300), capacity(), 100, orderFood([[market, 100]]));
  expect(orders.getTrips()).toHaveLength(6);
  expect(orders.getTrips().every((trip) => trip.depot)).toBe(true);
  expect(orders.getTrips().every((trip) => trip.amount === 50)).toBe(true);
});

test("300 food at once take 1 trip by train", () => {
  const market = finished("Supermarket", { q: 0, r: 0 }, 1000);
  for (let q = 1; q <= 19; q++) {
    finished("Track", { q, r: 0 });
  }
  const farm = finished("OrganicHomestead", { q: 20, r: 0 }, 1000);
  farm.stock = { food: 300 };
  const started = orders.startTrips(
    state(300, 10),
    capacity(),
    100,
    orderFood([[market, 100]]),
  );
  expect(orders.getTrips()).toHaveLength(1);
  expect(orders.getTrips()[0].train).toBeDefined();
  expect(orders.getTrips()[0].amount).toBe(300);
  expect(started.resources.energy).toBe(9);
});

test("a supermarket orders up to 2 + delivery weeks of demand, minus stock and food on its way", () => {
  const { market, farm } = setup(1000);
  market.stock = { food: 7 };
  // on foot over 16 steps: 2 weeks, so 4 weeks of 5 food
  orders.startTrips(state(1007), capacity(), 100, orderFood([[market, 5]]));
  // 20 - 7 = 13 are needed: one full load starts, the 3 that are left wait
  // because the stock and the food on its way last 17 / 5 >= 3 weeks
  const sum = orders.getTrips().reduce((total, trip) => total + trip.amount, 0);
  expect(sum).toBe(10);
  expect(farm.stock!.food).toBe(1000 - sum);
  // nothing more while the food is on its way
  const before = orders.getTrips().length;
  orders.startTrips(state(1007), capacity(), 100, orderFood([[market, 5]]));
  expect(orders.getTrips()).toHaveLength(before);
});

test("a supermarket never orders more than its free space", () => {
  const { market } = setup(1000, 30);
  orders.startTrips(state(1000), capacity(), 100, orderFood([[market, 100]]));
  const sum = orders.getTrips().reduce((total, trip) => total + trip.amount, 0);
  expect(sum).toBe(30);
});

test("the supermarket that lasts the fewest weeks orders first, ties go to the older one", () => {
  const first = finished("Supermarket", { q: 2, r: 0 }, 1000);
  const second = finished("Supermarket", { q: -2, r: 0 }, 1000);
  const third = finished("Supermarket", { q: 0, r: 2 }, 1000);
  const idle = finished("Supermarket", { q: 0, r: -2 }, 1000);
  const farm = finished("OrganicHomestead", { q: 0, r: 0 }, 1000);
  farm.stock = { food: 12 };
  // all within 4 steps of the farm: the free delivery on the spot
  second.stock = { food: 2 };
  third.stock = { food: 2 };
  first.stock = { food: 8 };
  orders.deliverOrders(
    state(24),
    capacity(),
    orderFood([
      [first, 5],
      [second, 5],
      [third, 5],
      [idle, 0],
    ]),
  );
  // second and third last 0.4 weeks, the older (second) first: it gets its 8
  // (2 weeks of 5 minus 2), the third the 4 that are left
  expect(second.stock!.food).toBe(10);
  expect(third.stock!.food).toBe(6);
  expect(first.stock!.food).toBe(8);
  expect(idle.stock).toBeUndefined();
});

test("food orders come before all other goods", () => {
  const { market, farm } = setup(100);
  const sawmill = finished("Sawmill", { q: 3, r: 3 });
  const yard = finished("WoodStorage", { q: 5, r: 3 });
  yard.stock = { wood: 50 };
  orders.startTrips(
    { ...state(100), wood: 50 },
    capacity(),
    1,
    orderFood([[market, 5]]),
  );
  // the only worker carries food
  expect(orders.getTrips()).toHaveLength(1);
  expect(orders.getTrips()[0].material).toBe("food");
  expect(farm.stock!.food).toBeLessThan(100);
  expect(sawmill.sawmillWood).toBeUndefined();
});

test("food is taken from every finished producer, the best source first", () => {
  const market = finished("Supermarket", { q: 0, r: 0 }, 1000);
  const near = finished("OrganicHomestead", { q: 4, r: 0 }, 1000);
  const vertical = finished("VerticalFarm", { q: 0, r: 8 }, 1000);
  vertical.stock = { food: 200 };
  near.stock = { food: 0 };
  orders.startTrips(state(200), capacity(), 100, orderFood([[market, 5]]));
  expect(orders.getTrips().length).toBeGreaterThan(0);
  expect(orders.getTrips().every((trip) => trip.source === vertical)).toBe(
    true,
  );
});

test("farms, homesteads and camps keep back what residents took there last week", () => {
  const { market, farm } = setup(30);
  orders.startTrips(
    state(30),
    capacity(),
    100,
    orderFood([[market, 100]], [[farm, 25]]),
  );
  const sum = orders.getTrips().reduce((total, trip) => total + trip.amount, 0);
  expect(sum).toBe(5);
  expect(farm.stock!.food).toBe(25);
  // nothing above the reserve: no trip
  orders.startTrips(
    state(25),
    capacity(),
    100,
    orderFood([[market, 100]], [[farm, 25]]),
  );
  expect(
    orders.getTrips().reduce((total, trip) => total + trip.amount, 0),
  ).toBe(5);
});

test("a trip starts with a full load, a smaller one only if the food lasts less than 1 + delivery weeks", () => {
  const { market, farm } = setup(1000);
  // 16 steps: 2 weeks; stock lasts 4 weeks (demand 1, stock 4): no urgency
  market.stock = { food: 4 };
  orders.startTrips(state(1004), capacity(), 100, orderFood([[market, 1]]));
  // 1 * 4 - 4 = 0: nothing is needed
  expect(orders.getTrips()).toEqual([]);
  expect(farm.stock!.food).toBe(1000);
  // demand 3, stock 8 lasts less than 3 weeks: the small load starts
  market.stock = { food: 8 };
  orders.startTrips(state(1008), capacity(), 100, orderFood([[market, 3]]));
  expect(orders.getTrips()).toHaveLength(1);
  expect(orders.getTrips()[0].amount).toBe(4);
});

test("a small load by bike waits while the food lasts 1 + delivery weeks", () => {
  const { market, farm } = setup(100);
  finished("CargoBikeDepot", findTile(farm.center, 2));
  // the bike takes 1 week: 25 food last 2.5 weeks, so 5 of 30 wait
  market.stock = { food: 25 };
  orders.startTrips(state(125), capacity(), 100, orderFood([[market, 10]]));
  expect(orders.getTrips()).toEqual([]);
  // 15 food last 1.5 weeks: the small load of 15 starts
  market.stock = { food: 15 };
  orders.startTrips(state(115), capacity(), 100, orderFood([[market, 10]]));
  expect(orders.getTrips().map((trip) => trip.amount)).toEqual([15]);
});

test("full loads start one after the other", () => {
  const { market } = setup(1000);
  market.stock = { food: 60 };
  orders.startTrips(state(1060), capacity(), 100, orderFood([[market, 25]]));
  // 25 * 4 - 60 = 40: four full loads of 10
  expect(orders.getTrips().map((trip) => trip.amount)).toEqual([
    10, 10, 10, 10,
  ]);
});

test("without a free worker the food stays where it is and the producer waits", () => {
  const { market, farm } = setup(20);
  const started = orders.startTrips(
    state(20),
    capacity(),
    0,
    orderFood([[market, 5]]),
  );
  expect(started.workers).toBe(0);
  expect(orders.getTrips()).toEqual([]);
  expect(farm.stock!.food).toBe(20);
  expect(orders.isWaitingForCarriers(farm)).toBe(true);
});

test("up to 4 steps the food arrives in the same week without workers", () => {
  const market = finished("Supermarket", { q: 0, r: 0 }, 1000);
  const farm = finished("OrganicHomestead", findTile(market.center, 4), 1000);
  farm.stock = { food: 50 };
  const after = orders.deliverOrders(
    state(50),
    capacity(),
    orderFood([[market, 5]]),
  );
  expect(market.stock!.food).toBe(10);
  expect(farm.stock!.food).toBe(40);
  expect(after.food).toBe(50);
  const started = orders.startTrips(
    after,
    capacity(),
    100,
    orderFood([[market, 5]]),
  );
  expect(started.workers).toBe(0);
  // without food orders nothing is ordered
  expect(orders.deliverOrders(state(50), capacity()).food).toBe(50);
});

test("the food arrives at the supermarket and the worker walks back", () => {
  const { market, farm } = setup(20);
  let now = orders.startTrips(
    state(20),
    capacity(),
    100,
    orderFood([[market, 5]]),
  ).resources;
  expect(now.food).toBe(0);
  now = orders.arriveTrips(now, 100, capacity()).resources;
  expect(market.stock).toBeUndefined();
  now = orders.arriveTrips(now, 100, capacity()).resources;
  expect(market.stock!.food).toBe(20);
  expect(now.food).toBe(20);
  expect(orders.getCarrierTrips().every((trip) => !trip.loaded)).toBe(true);
  orders.arriveTrips(now, 100, capacity());
  orders.arriveTrips(now, 100, capacity());
  expect(orders.getTrips()).toEqual([]);
  expect(farm.stock!.food).toBe(0);
});

test("food that finds no room goes back to its producer, what does not fit there is lost", () => {
  const { market, farm } = setup(20);
  let now = orders.startTrips(
    state(20),
    capacity(),
    100,
    orderFood([[market, 5]]),
  ).resources;
  // the supermarket fills up during the trip, the producer is full again
  market.stock = { food: 1000 };
  farm.stock = { food: 995 };
  now = orders.arriveTrips(now, 100, capacity()).resources;
  now = orders.arriveTrips(now, 100, capacity()).resources;
  expect(market.stock.food).toBe(1000);
  for (let week = 0; week < 3; week++) {
    now = orders.arriveTrips(now, 100, capacity()).resources;
  }
  expect(orders.getTrips()).toEqual([]);
  expect(farm.stock.food).toBe(1000);
  // 20 came back, 5 fit, 15 are lost
  expect(now.food).toBe(5);
});

test("food whose supermarket is demolished during the trip goes back to its producer", () => {
  const { market, farm } = setup(20);
  let now = orders.startTrips(
    state(20),
    capacity(),
    100,
    orderFood([[market, 5]]),
  ).resources;
  board.clearTile(market.center);
  expect(orders.getCarrierTrips()).toEqual([]);
  for (let week = 0; week < 4; week++) {
    now = orders.arriveTrips(now, 100, capacity()).resources;
  }
  expect(orders.getTrips()).toEqual([]);
  expect(farm.stock!.food).toBe(20);
  expect(now.food).toBe(20);
});

test("trips with food are saved like all trips", () => {
  const { market } = setup(20);
  orders.startTrips(state(20), capacity(), 100, orderFood([[market, 5]]));
  const saved = orders.exportOrders();
  expect(saved.trips[0].material).toBe("food");
  const before = orders.getTrips().map((trip) => trip.amount);
  orders.restoreOrders(JSON.parse(JSON.stringify(saved)));
  expect(orders.getTrips().map((trip) => trip.amount)).toEqual(before);
  expect(() =>
    orders.restoreOrders({
      trips: [{ ...saved.trips[0], material: "gold" as "food" }],
    }),
  ).toThrow();
});

test("wood, planks and industrial goods keep their loads and trips", () => {
  const sawmill = finished("Sawmill", { q: 0, r: 0 });
  const yard = finished("WoodStorage", findTile(sawmill.center, 16));
  yard.stock = { wood: 100 };
  orders.startTrips({ ...state(), wood: 100 }, capacity(), 100);
  const trips = orders.getTrips();
  expect(trips.length).toBeGreaterThan(0);
  expect(trips.every((trip) => trip.material === "wood")).toBe(true);
  expect(trips.every((trip) => trip.amount === 2)).toBe(true);
  expect(trips.every((trip) => trip.workerWeeks === 4)).toBe(true);
  expect(orders.getTransportTotals().onTheWay.wood).toBe(2 * trips.length);
});
