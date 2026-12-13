import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  // the real forest is harvested by woodcutters only (woodcutter.test.ts);
  // these tests are about other rules and use one that produces passively
  definitions.BuildingDefinition.Forest.produces.wood = 0.5;
  definitions.BuildingDefinition.Forest.consumes.labor = 1;
  // a food source near the camp, so that the groceries factor does not lower
  // the satisfaction and with it the output
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
});

const SAWMILL = { q: -5, r: 3 };
const SECOND_SAWMILL = { q: -6, r: 3 };
const SITE = { q: -8, r: 3 };

function addSawmill(coords = SAWMILL) {
  // one power plant on the river powers all sawmills of these tests
  const river = board
    .getRiverCourse(board.GRID_RADIUS)
    .find(({ r }) => r === -10)!;
  if (board.getBuilding(river)?.type !== "HydroPowerPlant") {
    board.placeBuilding(river, definitions.BuildingDefinition.HydroPowerPlant);
  }
  board.setBuilding(coords, definitions.BuildingDefinition.Sawmill);
  return board.getPlacedBuilding(coords)!;
}

function addWoodStorage() {
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.WoodStorage,
  );
}

test("forestry fills the supply of a sawmill without wood storage, then it saws", () => {
  const sawmill = addSawmill();
  // one wood per week at efficiency 1; satisfaction above 50 % raises it
  let supply = 0;
  do {
    game.calculateWeek();
    expect(sawmill.sawmillWood).toBeGreaterThanOrEqual(Math.min(4, supply + 1));
    supply = sawmill.sawmillWood!;
  } while (sawmill.sawmillWood! < 4);
  expect(game.getState().resources.wood).toBe(0);
  const state = game.calculateWeek();
  // 2 planks at efficiency 1, more with a satisfaction above 50 %
  expect(state.resources.planks).toBeCloseTo(2 * state.workEfficiency);
  expect(game.getBuildingReport(SAWMILL)).toMatchObject({
    workers: 2,
    consumed: { wood: 4, labor: 2 },
  });
  expect(sawmill.sawmillWood).toBe(0);
});

test("forestry stops when sites, supplies and stock are full", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 4;
  // planks are full, so the sawmill does not work
  game.grantResources({ planks: 20 });
  const { workforce } = game.calculateWeek();
  expect(workforce!.forestry).toBe(0);
  expect(sawmill.sawmillWood).toBe(4);
  expect(game.getState().resources.wood).toBe(0);
});

test("the supply never exceeds the consumption of a week", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 3.5;
  game.grantResources({ planks: 20 });
  game.calculateWeek();
  expect(sawmill.sawmillWood).toBe(4);
});

test("construction sites are supplied before sawmills, sawmills before the stock", () => {
  const first = addSawmill(SAWMILL);
  const second = addSawmill(SECOND_SAWMILL);
  addWoodStorage();
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  board.placeBuilding(SITE, { ...homestead, maxBuilders: 0 }, 4, 3.5);
  // plank storage is full: sawmills do not work, forestry works
  game.grantResources({ planks: 40 });
  first.sawmillWood = 3.75;
  second.sawmillWood = 0;
  game.calculateWeek(); // 2 workers deliver 1 wood in total
  const [site] = board.getConstructionSites();
  expect(site.siteWood).toBeCloseTo(4);
  expect(first.sawmillWood).toBeCloseTo(4);
  expect(second.sawmillWood).toBeCloseTo(0.25);
  expect(game.getState().resources.wood).toBe(0);
});

test("a sawmill below its consumption consumes nothing and keeps its supply", () => {
  const sawmill = addSawmill();
  addWoodStorage();
  sawmill.sawmillWood = 1;
  game.grantResources({ wood: 2 });
  game.calculateWeek();
  expect(game.getBuildingReport(SAWMILL)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
  // forestry delivered 1 wood into the supply; the stock stays
  expect(sawmill.sawmillWood).toBe(2);
  expect(game.getState().resources.wood).toBe(2);
});

test("a sawmill uses its supply before the stock", () => {
  const sawmill = addSawmill();
  addWoodStorage();
  sawmill.sawmillWood = 3;
  game.grantResources({ wood: 5 });
  const { resources } = game.calculateWeek();
  expect(resources.planks).toBe(2);
  expect(resources.wood).toBe(4);
  expect(sawmill.sawmillWood).toBe(0);
  expect(game.getBuildingReport(SAWMILL)!.consumed.wood).toBe(4);
});

test("replacing a sawmill discards its supply", () => {
  const sawmill = addSawmill();
  sawmill.sawmillWood = 4;
  game.build("OrganicHomestead", SAWMILL);
  const replaced = board.getPlacedBuilding(SAWMILL)!;
  expect(replaced).not.toBe(sawmill);
  expect(replaced.sawmillWood).toBeUndefined();
});
