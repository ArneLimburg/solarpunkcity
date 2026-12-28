import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// neutral weather: these tests check the water rules, not the weather
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  game.grantResources({ wood: 100, planks: 100, labor: 100 });
});

const riverTile = () =>
  board.getRiverCourse(board.GRID_RADIUS).find(({ r }) => r === -10)!;

function place(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

// a building that only consumes water and produces ore
function consumer(water: number): Building {
  const { Forest } = definitions.BuildingDefinition;
  return {
    ...Forest,
    produces: { ...Forest.produces, wood: 0, ore: 1 },
    consumes: { ...Forest.consumes, water },
    // room for the ore, otherwise it is not needed
    storage: { ...Forest.produces, ore: 100 },
    recycling: undefined,
  };
}

test("the well and the waterworks have the specified figures", () => {
  const { Well, Waterworks } = definitions.BuildingDefinition;
  expect(Well).toMatchObject({
    size: 1,
    ecology: -0.5,
    cost: { wood: 10, labor: 40 },
    produces: { water: 20 },
    consumes: { labor: 1 },
  });
  expect(Waterworks).toMatchObject({
    size: 1,
    ecology: -1,
    cost: { planks: 30, labor: 300 },
    produces: { water: 200 },
    consumes: { labor: 4, energy: 0.1 },
  });
  expect(definitions.isInBuildMenu("Well")).toBe(true);
  expect(definitions.isInBuildMenu("Waterworks")).toBe(true);
});

test("a well can be built on any free land tile", () => {
  expect(game.canPlace("Well", { q: 1, r: 1 })).toBe(true);
  expect(game.canPlace("Well", riverTile())).toBe(false);
});

test("a waterworks can only be built next to the river", () => {
  const river = riverTile();
  const beside = { q: river.q + 1, r: river.r };
  expect(board.getBuilding(beside)?.type).not.toBe("River");
  expect(game.canPlace("Waterworks", beside)).toBe(true);
  expect(game.canPlace("Waterworks", { q: 1, r: 1 })).toBe(false);
  expect(game.canPlace("Waterworks", river)).toBe(false);
});

test("a waterworks is accepted by canBuild only next to the river", () => {
  const river = riverTile();
  const beside = { q: river.q + 1, r: river.r };
  game.unlockAll();
  expect(game.canBuild("Waterworks", beside)).toBe(true);
  expect(game.canBuild("Waterworks", { q: 1, r: 1 })).toBe(false);
});

test("a well does not take labor from the construction sites", () => {
  place(1, definitions.BuildingDefinition.Well);
  game.build("Woodcutter", { q: -20, r: -5 });
  game.calculateWeek();
  // the only free worker builds, the well stays without workers
  expect(game.getState().workforce).toMatchObject({
    forestry: 0,
    construction: 1,
    free: 0,
  });
});

test("a well produces water with its labor", () => {
  place(1, definitions.BuildingDefinition.Well);
  game.calculateWeek();
  expect(game.getWaterFigures()).toEqual({ produced: 20, used: 0 });
});

test("without labor a well produces nothing", () => {
  const well = place(1, {
    ...definitions.BuildingDefinition.Well,
    consumes: {
      ...definitions.BuildingDefinition.Well.consumes,
      labor: 1000,
    },
  });
  game.calculateWeek();
  expect(game.getWaterFigures()).toEqual({ produced: 0, used: 0 });
  expect(game.getBuildingReport(well.center)?.status).toBe("missing-resources");
});

test("a waterworks produces water with energy only", () => {
  // next to the waterworks: one power network
  board.placeBuilding(
    { q: 2, r: 5 },
    definitions.BuildingDefinition.HydroPowerPlant,
  );
  const works = place(1, {
    ...definitions.BuildingDefinition.Waterworks,
    consumes: {
      ...definitions.BuildingDefinition.Waterworks.consumes,
      labor: 1,
    },
  });
  game.calculateWeek();
  expect(game.getWaterFigures().produced).toBe(200);
  expect(game.getBuildingReport(works.center)?.produced.water).toBe(200);
});

test("a hydro power plant on the river does not stop a waterworks beside it", () => {
  const river = riverTile();
  const beside = { q: river.q + 1, r: river.r };
  board.placeBuilding(river, definitions.BuildingDefinition.HydroPowerPlant);
  expect(game.canPlace("Waterworks", beside)).toBe(true);
});

test("a waterworks without energy produces no water", () => {
  const works = place(1, {
    ...definitions.BuildingDefinition.Waterworks,
    consumes: {
      ...definitions.BuildingDefinition.Waterworks.consumes,
      labor: 1,
    },
  });
  game.calculateWeek();
  expect(game.getWaterFigures().produced).toBe(0);
  expect(game.getBuildingReport(works.center)?.status).toBe(
    "missing-resources",
  );
});

test("a water consumer gets all of its water or none, oldest first", () => {
  place(1, definitions.BuildingDefinition.Well);
  const first = place(2, consumer(15));
  const second = place(3, consumer(10));
  const third = place(4, consumer(5));
  game.calculateWeek();
  expect(game.getWaterFigures()).toEqual({ produced: 20, used: 20 });
  expect(game.getBuildingReport(first.center)?.status).toBeUndefined();
  expect(game.getBuildingReport(second.center)?.status).toBe(
    "missing-resources",
  );
  expect(game.getBuildingReport(third.center)?.status).toBeUndefined();
});

test("unused water is not carried into the next week", () => {
  const well = place(1, definitions.BuildingDefinition.Well);
  game.calculateWeek();
  board.setBuilding(well.center, definitions.BuildingDefinition.Forest);
  const consumerPlaced = place(2, consumer(5));
  game.calculateWeek();
  expect(game.getWaterFigures()).toEqual({ produced: 0, used: 0 });
  expect(game.getBuildingReport(consumerPlaced.center)?.status).toBe(
    "missing-resources",
  );
  expect(game.getState().resources.water).toBe(0);
});
