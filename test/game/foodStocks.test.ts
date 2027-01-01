import { beforeEach, expect, test, vi } from "vitest";
import { getFoodCapacity, getStock } from "../../src/engine/stocks";
import type { BuildingType } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let saved: typeof import("../../src/stats/savedGame");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  saved = await import("../../src/stats/savedGame");
});

function place(type: BuildingType, coords: { q: number; r: number }) {
  board.setBuilding(coords, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(coords)!;
}

function foodInStocks() {
  return board
    .getPlacedBuildings()
    .reduce((sum, placed) => sum + getStock(placed, "food"), 0);
}

test("every food producer stores two weeks of its full harvest", () => {
  const capacities: [BuildingType, number][] = [
    ["SettlersCamp", 4],
    ["OrganicHomestead", 6],
    ["Farm", 40],
    ["AgroIndustrial", 120],
    ["VerticalFarm", 600],
  ];
  for (const [type, capacity] of capacities) {
    const placed = place(type, { q: 6, r: 0 });
    expect(getFoodCapacity(placed)).toBe(capacity);
    expect(capacity).toBe(
      2 * definitions.BuildingDefinition[type].produces.food,
    );
  }
  // extra floors double the store of a vertical farm
  const vertical = place("VerticalFarm", { q: 6, r: 0 });
  vertical.extensions = ["ExtraFloors"];
  expect(getFoodCapacity(vertical)).toBe(1200);
  expect(game.getCapacity().food).toBe(1204); // and the camp
  // a supermarket keeps its 100
  const supermarket = place("Supermarket", { q: 9, r: 0 });
  expect(getFoodCapacity(supermarket)).toBe(100);
});

test("the stocks never exceed the food of the state and fill the capacity", () => {
  place("Farm", { q: 3, r: 0 });
  place("OrganicHomestead", { q: -3, r: 0 });
  place("Supermarket", { q: 6, r: 0 });
  for (let week = 0; week < 20; week++) {
    const { resources, capacity } = game.calculateWeek();
    // nothing is granted, so the food lies in the stores only
    expect(foodInStocks()).toBeCloseTo(resources.food);
    expect(resources.food).toBeLessThanOrEqual(capacity.food + 1e-9);
    for (const placed of board.getPlacedBuildings()) {
      expect(getStock(placed, "food")).toBeLessThanOrEqual(
        getFoodCapacity(placed) + 1e-9,
      );
    }
  }
});

test("granted food beyond the stores is a remainder that is eaten first", () => {
  const farm = place("Farm", { q: 3, r: 0 });
  game.grantResources({ food: 100 });
  // the camp (4) and the farm (40) are full, 56 belong to no building
  expect(getStock(farm, "food")).toBe(40);
  expect(foodInStocks()).toBe(44);
  game.calculateWeek();
  // the residents ate the granted food, the stores are still full
  expect(game.getState().resources.food).toBe(44);
  expect(getStock(farm, "food")).toBe(40);
  expect(foodInStocks()).toBe(44);
});

test("a farm without a supermarket keeps surplus food for the next week", () => {
  const farm = place("Farm", { q: 3, r: 0 });
  game.calculateWeek();
  const kept = getStock(farm, "food");
  expect(kept).toBeGreaterThan(0);
  expect(game.getState().resources.food).toBeCloseTo(foodInStocks());
  game.calculateWeek();
  expect(game.getState().resources.food).toBeGreaterThan(0);
});

test("demolishing a farm loses exactly its stock and the preview shows it", () => {
  const farm = place("Farm", { q: 3, r: 0 });
  game.grantResources({ food: 30 }); // 4 in the camp, 26 in the farm
  expect(getStock(farm, "food")).toBe(26);
  const preview = game.getDemolitionPreview(farm);
  expect(preview.lost.food).toBe(26);
  expect(game.demolish(farm)).toBe(true);
  expect(game.getState().resources.food).toBe(4);
  expect(foodInStocks()).toBe(4);
});

test("building over a farm loses the food that lies in it", () => {
  game.unlockAll();
  const farm = place("Farm", { q: 3, r: 0 });
  game.grantResources({ food: 30, wood: 20 });
  expect(getStock(farm, "food")).toBe(26);
  game.build("OrganicHomestead", { q: 3, r: 0 });
  expect(game.getState().resources.food).toBe(4);
});

test("removing a ground-floor supermarket loses the food in it", () => {
  game.unlockAll();
  const host = place("AppartmentBuilding", { q: 3, r: 0 });
  game.startExtension(host, "Supermarket");
  game.finishConstruction();
  game.grantResources({ food: 104 });
  const [facility] = host.facilities!;
  expect(getStock(facility, "food")).toBe(100);
  expect(game.getRemoveExtensionPreview(host, "Supermarket").lost.food).toBe(
    100,
  );
  expect(game.removeExtension(host, "Supermarket")).toBe(true);
  expect(game.getState().resources.food).toBe(4);
});

test("a save without food stocks puts the food into the supermarkets first", async () => {
  game.unlockAll();
  const farm = place("Farm", { q: 3, r: 0 });
  const supermarket = place("Supermarket", { q: 6, r: 0 });
  game.grantResources({ food: 80 });
  expect(foodInStocks()).toBe(80);
  const save = JSON.parse(saved.createSave());
  // the food of an older save lies in no building
  const strip = (
    tiles: { stock?: Record<string, number>; facilities?: never[] }[],
  ) => {
    for (const tile of tiles) {
      delete tile.stock?.food;
      strip(tile.facilities ?? []);
    }
  };
  strip(save.game.board.tiles);
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  saved = await import("../../src/stats/savedGame");
  expect(saved.restoreSave(JSON.stringify(save)).status).toBe("restored");
  expect(game.getState().resources.food).toBe(80);
  const restored = (center: { q: number; r: number }) =>
    getStock(board.getPlacedBuilding(center)!, "food");
  expect(restored(supermarket.center)).toBe(80);
  expect(restored(farm.center)).toBe(0);
  // with more food than the supermarkets hold the producers follow
  expect(foodInStocks()).toBe(80);
});

test("a save with food stocks restores them as they were", async () => {
  const farm = place("Farm", { q: 3, r: 0 });
  game.grantResources({ food: 30 });
  const text = saved.createSave();
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  saved = await import("../../src/stats/savedGame");
  expect(saved.restoreSave(text).status).toBe("restored");
  expect(getStock(board.getPlacedBuilding(farm.center)!, "food")).toBe(26);
  expect(game.getState().resources.food).toBe(30);
});
