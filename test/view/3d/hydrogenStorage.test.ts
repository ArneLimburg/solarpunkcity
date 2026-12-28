import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let production: typeof import("../../../src/engine/productionTick");
let resources: typeof import("../../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  definitions = await import("../../../src/engine/gameDefinitions");
  production = await import("../../../src/engine/productionTick");
  resources = await import("../../../src/engine/resources");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
});

const center = { q: 1, r: 5 };

function placeSite() {
  board.placeBuilding(
    center,
    definitions.BuildingDefinition.HydrogenStorage,
    200,
  );
  return board.getPlacedBuilding(center)!;
}

test("the hydrogen storage has the specified figures and is in the build menu", () => {
  expect(definitions.BuildingDefinition.HydrogenStorage).toMatchObject({
    size: 1,
    ecology: 0,
    cost: { steel: 30, planks: 20, labor: 200 },
    produces: { hydrogen: 0 },
    consumes: { labor: 0, hydrogen: 0 },
    storage: { hydrogen: 300 },
  });
  expect(definitions.BuildingTypes.HydrogenStorage.category).toBe("STORAGE");
  expect(definitions.isInBuildMenu("HydrogenStorage")).toBe(true);
});

test("a finished hydrogen storage raises the hydrogen cap by 300", () => {
  const before = game.getCapacity().hydrogen;
  board.setBuilding(center, definitions.BuildingDefinition.HydrogenStorage);
  expect(game.getCapacity().hydrogen).toBe(before + 300);
});

test("building it does not pay steel upfront", () => {
  game.grantResources({ steel: 30, planks: 20 });
  game.build("HydrogenStorage", center);
  expect(game.getState().resources.steel).toBe(30);
  expect(board.getPlacedBuilding(center)?.remainingSteel).toBe(30);
});

test("a construction site takes its steel and planks from the stock", () => {
  const site = placeSite();
  // the planks are on the site (the orders deliver them), the steel comes
  // from the stock
  site.siteWood = 20;
  const stock = { ...resources.emptyResources, steel: 30, planks: 20 };
  let result = stock;
  for (let week = 0; week < 50; week++) {
    result = production.construct(4, result).resources;
  }
  expect(site.remainingWork).toBeLessThanOrEqual(0);
  expect(site.remainingSteel).toBeCloseTo(0);
  expect(result.steel).toBeCloseTo(0);
  expect(site.siteWood).toBeCloseTo(0);
  expect(result.planks).toBe(20); // the stock of planks is not touched
  expect(board.completeSites()).toEqual([site]);
  expect(site.remainingSteel).toBeUndefined();
});

test("without steel the site is not finished", () => {
  const site = placeSite();
  site.siteWood = 20;
  let result = { ...resources.emptyResources, planks: 20 };
  for (let week = 0; week < 60; week++) {
    result = production.construct(4, result).resources;
  }
  expect(site.remainingWork).toBe(200);
  expect(site.remainingSteel).toBe(30);
  expect(production.getSiteProgress(site).status).toBe("waitingForMaterials");
});
