import { beforeEach, expect, test, vi } from "vitest";
import { emptyResources } from "../../src/engine/resources";

// the weather is set by each test
const weather = vi.hoisted(() => ({ sun: 1, wind: 1 }));
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", ...weather }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let homeEnergy: typeof import("../../src/engine/homeEnergy");
let achievements: typeof import("../../src/engine/achievements");

beforeEach(async () => {
  vi.resetModules();
  weather.sun = 1;
  weather.wind = 1;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  homeEnergy = await import("../../src/engine/homeEnergy");
  achievements = await import("../../src/engine/achievements");
});

const center = { q: 1, r: 5 };

function placeHydro() {
  const tile = board
    .getRiverCourse(board.GRID_RADIUS)
    .find(({ r }) => r === -10)!;
  board.placeBuilding(tile, definitions.BuildingDefinition.HydroPowerPlant);
}

test("the high-rise has the figures of the ticket and is not in the menu", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingTypes.HighRise.category).toBe("RESIDENTIAL");
  expect(isInBuildMenu("HighRise")).toBe(false);
  expect(BuildingDefinition.HighRise).toEqual({
    type: "HighRise",
    size: 7,
    resident: 300,
    ecology: 0,
    cost: { ...emptyResources, concrete: 600, steel: 120, labor: 3000 },
    maxBuilders: 40,
    produces: emptyResources,
    consumes: emptyResources,
  });
  expect(BuildingDefinition.HighRise.recycling).toBeUndefined();
});

test("the high-rise covers seven tiles and can be placed", () => {
  const spot = { q: 1, r: 1 };
  expect(game.canPlace("HighRise", spot)).toBe(true);
  const edge = { q: board.GRID_RADIUS, r: 0 };
  expect(game.canPlace("HighRise", edge)).toBe(false);
  board.placeBuilding(spot, definitions.BuildingDefinition.HighRise);
  const tiles = board.getFootprint(spot, 1);
  expect(tiles).toHaveLength(7);
  for (const tile of tiles) {
    expect(board.getPlacedBuilding(tile)?.center).toEqual(spot);
  }
});

test("the high-rise is unlocked by concrete and steel", () => {
  const start = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.getRequiredResources("HighRise")).toEqual([
    "labor",
    "steel",
    "concrete",
  ]);
  expect(achievements.getLockReason("HighRise", start)).toEqual([
    "steel",
    "concrete",
  ]);
  const withConcrete = new Set([...start, "concrete" as const]);
  expect(achievements.getLockReason("HighRise", withConcrete)).toEqual([
    "steel",
  ]);
  const both = new Set([...withConcrete, "steel" as const]);
  expect(achievements.isUnlocked("HighRise", both)).toBe(true);
  // the menu does not offer it, so it is never announced
  expect(achievements.getNewlyUnlocked("steel", both)).not.toContain(
    "HighRise",
  );
});

test("a high-rise site uses exactly 600 concrete and 120 steel and at most 40 builders", () => {
  const building = definitions.BuildingDefinition.HighRise;
  board.placeBuilding(center, building, building.cost.labor);
  game.grantResources({ steel: 300, concrete: 900, food: 1000 });
  game.setPopulation(200);
  let maxBuilders = 0;
  for (let week = 0; week < 400 && board.isUnderConstruction(center); week++) {
    game.grantResources({ food: 1000 });
    game.calculateWeek();
    maxBuilders = Math.max(
      maxBuilders,
      game.getConstructionReport(center)?.builders ?? 0,
    );
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  expect(maxBuilders).toBeGreaterThan(0);
  expect(maxBuilders).toBeLessThanOrEqual(40);
  const { resources } = game.getState();
  expect(resources.steel).toBeCloseTo(180);
  expect(resources.concrete).toBeCloseTo(300);
}, 60000);

test("the energy demand is 4 when empty and 10.9 when full", () => {
  const { HighRise } = definitions.BuildingDefinition;
  expect(homeEnergy.isHome(HighRise)).toBe(true);
  expect(homeEnergy.hasEnergyReport(HighRise)).toBe(true);
  expect(homeEnergy.getHomeEnergy(HighRise, 0, weather).gross).toBe(4000);
  expect(homeEnergy.getHomeEnergy(HighRise, 300, weather).gross).toBe(10900);
});

test("the rooftop supplies 1.5 at sun factor 1 and 0.75 at 0.5, wind is ignored", () => {
  const { HighRise } = definitions.BuildingDefinition;
  expect(
    homeEnergy.getHomeEnergy(HighRise, 300, { sun: 1, wind: 3 }),
  ).toMatchObject({ rooftop: 1500, exported: 0, request: 9400 });
  expect(
    homeEnergy.getHomeEnergy(HighRise, 300, { sun: 0.5, wind: 0 }),
  ).toMatchObject({ rooftop: 750, request: 10150 });
  // an empty high-rise still needs more than its rooftop gives
  expect(homeEnergy.getHomeEnergy(HighRise, 0, { sun: 1, wind: 0 })).toEqual({
    gross: 4000,
    rooftop: 1500,
    exported: 0,
    request: 2500,
  });
});

test("residents move into a finished high-rise up to 300, growth stays limited", () => {
  placeHydro();
  board.placeBuilding(center, definitions.BuildingDefinition.HighRise);
  const home = board.getPlacedBuilding(center)!;
  game.grantResources({ food: 100000 });
  game.setPopulation(500);
  expect(game.getOccupants(home)).toHaveLength(300);
  game.setPopulation(100);
  const before = game.getState().population;
  const state = game.calculateWeek();
  expect(state.population - before).toBeLessThanOrEqual(10);
  expect(state.population).toBeLessThanOrEqual(300 + 2);
  expect(game.getOccupants(home).length).toBeGreaterThan(0);
});

test("a high-rise without enough energy counts as without electricity", () => {
  weather.sun = 0;
  placeHydro(); // 10 energy: not enough for a full high-rise (10.9)
  board.placeBuilding(center, definitions.BuildingDefinition.HighRise);
  const home = board.getPlacedBuilding(center)!;
  game.grantResources({ food: 100000 });
  game.setPopulation(300);
  const state = game.calculateWeek();
  expect(game.getOccupants(home).length).toBeGreaterThan(200);
  expect(state.buildingsWithoutEnergy).toBe(1);
  const report = game.getHomeEnergyReport(center)!;
  expect(report.grid).toBe(0);
  expect(report.unmet).toBeGreaterThan(report.rooftop);
});
