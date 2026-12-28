import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let stocks: typeof import("../../src/engine/stocks");
let production: typeof import("../../src/engine/productionTick");
let orders: typeof import("../../src/engine/orders");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  stocks = await import("../../src/engine/stocks");
  production = await import("../../src/engine/productionTick");
  orders = await import("../../src/engine/orders");
});

function place(type: "WoodStorage" | "Sawmill", q: number) {
  board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding({ q, r: 0 })!;
}

function sumOf(material: "wood" | "planks") {
  return stocks.getTotalStock(
    stocks.getStorages(board.getPlacedBuildings(), material),
    material,
  );
}

test("the stocks add up to the game state after building, demolishing and 50 weeks", () => {
  game.build("WoodStorage", { q: 10, r: 0 });
  game.build("WoodStorage", { q: 14, r: 0 });
  expect(sumOf("wood")).toBe(game.getState().resources.wood);
  game.grantResources({ wood: 40 });
  place("Sawmill", -24);
  game.grantResources({ planks: 5 });
  const extra = place("WoodStorage", -20);
  expect(game.demolish(extra)).toBe(true);
  for (let week = 0; week < 50; week++) {
    game.calculateWeek();
  }
  const { resources } = game.getState();
  expect(sumOf("wood")).toBe(resources.wood);
  expect(sumOf("planks")).toBe(resources.planks);
}, 30000);

test("a site takes from the nearer storage first, then from the other", () => {
  // both within 4 steps of the site: the older one first
  const near = place("WoodStorage", 1);
  const far = place("WoodStorage", -2);
  game.grantResources({ wood: 54 });
  near.stock = { wood: 4, planks: 0 };
  far.stock = { wood: 50, planks: 0 };
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  const building = {
    ...homestead,
    cost: { ...homestead.cost, wood: 10, labor: 10 },
    maxBuilders: 10,
  };
  board.placeBuilding({ q: 0, r: 0 }, building, 10, 0);
  const { resources, capacity } = game.getState();
  const after = orders.deliverOrders(resources, capacity);
  expect(board.getConstructionSites()[0].siteWood).toBe(10);
  expect(stocks.getStock(near, "wood")).toBe(0);
  expect(stocks.getStock(far, "wood")).toBe(44);
  expect(after.wood).toBe(44);
});

test("demolishing a storage fills the free space of the others and loses the rest", () => {
  const first = place("WoodStorage", 2);
  const second = place("WoodStorage", 6);
  game.grantResources({ wood: 130 });
  first.stock = { wood: 70, planks: 0 };
  second.stock = { wood: 60, planks: 0 };
  expect(game.demolish(first)).toBe(true);
  expect(stocks.getStock(second, "wood")).toBe(100);
  expect(game.getState().resources.wood).toBe(100);
  expect(sumOf("wood")).toBe(100);
});

test("a producer fills its own stock first", () => {
  const storage = place("WoodStorage", 2);
  const sawmill = place("Sawmill", 6);
  production.deliver(
    { ...definitions.BuildingDefinition.Forest.cost, planks: 0 } as never,
    [],
    [],
    "planks",
    5,
    20,
    sawmill,
  );
  expect(stocks.getStock(sawmill, "planks")).toBe(5);
  expect(stocks.getStock(storage, "planks")).toBe(0);
});
