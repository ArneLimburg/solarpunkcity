import { beforeEach, expect, test, vi } from "vitest";
import { getStock } from "../../src/engine/stocks";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

function addSupermarket(coords = { q: 10, r: 0 }) {
  board.setBuilding(coords, definitions.BuildingDefinition.Supermarket);
}

function workersOfFarm() {
  return game.getBuildingReport({ q: 0, r: 0 })!.workers;
}

test("the supermarket is a storage building with the specified values", () => {
  const supermarket = definitions.BuildingDefinition.Supermarket;
  expect(definitions.BuildingTypes.Supermarket).toEqual({
    category: "SUPPLIES",
    icon: "storage/supermarket.svg",
  });
  expect(supermarket.size).toBe(1);
  expect(supermarket.resident).toBe(0);
  expect(supermarket.ecology).toBe(0);
  expect(supermarket.cost.wood).toBe(10);
  expect(supermarket.cost.labor).toBe(39);
  expect(supermarket.maxBuilders).toBe(3);
  expect(supermarket.storage?.food).toBe(100);
  expect(supermarket.recycling?.wood).toBe(5);
});

test("a new game has the store of the camp, each supermarket adds 100", () => {
  expect(game.getState().capacity.food).toBe(4);
  addSupermarket({ q: 10, r: 0 });
  expect(game.getState().capacity.food).toBe(104);
  addSupermarket({ q: 12, r: 0 });
  expect(game.getState().capacity.food).toBe(204);
});

test("a supermarket under construction adds no capacity", () => {
  game.grantResources({ wood: 10 });
  game.build("Supermarket", { q: 10, r: 0 });
  expect(game.getState().capacity.food).toBe(4);
});

test("a farm without a supermarket keeps surplus food for the next week", () => {
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Farm);
  const state = game.calculateWeek();
  expect(state.resources.food).toBe(8);
  expect(state.foodBalance).toBeGreaterThan(0);
  expect(getStock(board.getPlacedBuilding({ q: 0, r: 0 })!, "food")).toBe(8);
});

test("without a supermarket a farm is staffed to fill its own store", () => {
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Farm);
  game.calculateWeek();
  expect(workersOfFarm()).toBe(2); // 5 food per worker, store of 40
});

test("with a supermarket food buildings are staffed to fill it", () => {
  addSupermarket();
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Farm);
  const state = game.calculateWeek();
  expect(workersOfFarm()).toBe(2); // all labor, before the forests
  expect(state.resources.food).toBe(8); // 10 produced, 2 eaten
  expect(state.workforce?.forestry).toBe(0);
});

test("staffing stops once the stock reaches the capacity", () => {
  addSupermarket();
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Farm);
  game.grantResources({ food: 140 });
  game.calculateWeek();
  expect(workersOfFarm()).toBe(1); // the stock is full: only the demand
  expect(game.getState().resources.food).toBe(140); // capped
});

test("the food above the capacity is lost after the weekly tick", () => {
  addSupermarket();
  game.grantResources({ food: 500 });
  expect(game.calculateWeek().resources.food).toBeLessThanOrEqual(104);
});

test("growth uses the food before capping", () => {
  board.setBuilding(
    { q: 0, r: 0 },
    definitions.BuildingDefinition.AppartmentBuilding,
  );
  board.setBuilding({ q: 5, r: 0 }, definitions.BuildingDefinition.Farm);
  const state = game.calculateWeek();
  expect(state.resources.food).toBe(8); // the farm keeps its surplus
  expect(state.population).toBe(3);
});

test("building over a supermarket drops the capacity, the food and gives wood", () => {
  addSupermarket({ q: 0, r: 0 });
  game.grantResources({ food: 100 });
  expect(game.canBuild("OrganicHomestead", { q: 0, r: 0 })).toBe(true);
  game.build("OrganicHomestead", { q: 0, r: 0 });
  const state = game.getState();
  expect(state.capacity.food).toBe(0);
  expect(state.resources.food).toBe(0);
  // 5 recycled wood: 4 into the site (cost 4), the remaining wood has no room
  expect(board.getConstructionSites()[0].siteWood).toBe(4);
  expect(state.resources.wood).toBe(0);
});

test("building elsewhere keeps the food of a supermarket", () => {
  addSupermarket();
  game.grantResources({ food: 40 });
  game.grantResources({ wood: 10 });
  game.build("OrganicHomestead", { q: 0, r: 0 });
  // the 4 that lie in the camp are lost with it
  expect(game.getState().resources.food).toBe(36);
});
