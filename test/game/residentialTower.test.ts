import { beforeEach, expect, test, vi } from "vitest";
import { emptyResources } from "../../src/engine/resources";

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

test("the residential tower has the figures of the ticket and is in the menu", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingTypes.ResidentialTower.category).toBe("RESIDENTIAL");
  expect(isInBuildMenu("ResidentialTower")).toBe(true);
  expect(BuildingDefinition.ResidentialTower).toEqual({
    type: "ResidentialTower",
    size: 3,
    resident: 90,
    ecology: 0,
    cost: { ...emptyResources, concrete: 240, labor: 1200 },
    maxBuilders: 20,
    produces: emptyResources,
    consumes: emptyResources,
  });
  expect(BuildingDefinition.ResidentialTower.recycling).toBeUndefined();
});

test("concrete alone unlocks the residential tower", () => {
  const start = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.getRequiredResources("ResidentialTower")).toEqual([
    "labor",
    "concrete",
  ]);
  expect(achievements.getLockReason("ResidentialTower", start)).toEqual([
    "concrete",
  ]);
  const withConcrete = new Set([...start, "concrete" as const]);
  expect(achievements.isUnlocked("ResidentialTower", withConcrete)).toBe(true);
});

test("a site uses exactly 240 concrete and at most 20 builders", () => {
  const building = definitions.BuildingDefinition.ResidentialTower;
  board.placeBuilding(center, building, building.cost.labor);
  game.grantResources({ concrete: 500, food: 1000 });
  game.setPopulation(100);
  let maxBuilders = 0;
  for (let week = 0; week < 200 && board.isUnderConstruction(center); week++) {
    game.grantResources({ food: 1000 });
    game.calculateWeek();
    maxBuilders = Math.max(
      maxBuilders,
      game.getConstructionReport(center)?.builders ?? 0,
    );
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  expect(maxBuilders).toBeGreaterThan(0);
  expect(maxBuilders).toBeLessThanOrEqual(20);
  const { resources } = game.getState();
  expect(resources.concrete).toBeCloseTo(260);
  expect(resources.wood).toBeGreaterThanOrEqual(0);
  expect(resources.planks).toBe(0);
  expect(resources.steel).toBe(0);
}, 60000);

test("without concrete the site waits and reports concrete as missing", () => {
  const building = definitions.BuildingDefinition.ResidentialTower;
  board.placeBuilding(center, building, building.cost.labor);
  game.grantResources({ food: 1000 });
  game.setPopulation(100);
  const state = game.calculateWeek();
  expect(board.isUnderConstruction(center)).toBe(true);
  expect(game.getConstructionReport(center)!.builders).toBe(0);
  expect(state.siteReport!.sites).toEqual([
    expect.objectContaining({
      type: "ResidentialTower",
      status: "waitingForMaterials",
      missing: "concrete",
    }),
  ]);
});

test("the energy demand is 1.2 when empty and 3.27 when full", () => {
  const { ResidentialTower } = definitions.BuildingDefinition;
  expect(homeEnergy.isHome(ResidentialTower)).toBe(true);
  expect(homeEnergy.hasEnergyReport(ResidentialTower)).toBe(true);
  expect(homeEnergy.getHomeEnergy(ResidentialTower, 0, weather).gross).toBe(
    1200,
  );
  expect(homeEnergy.getHomeEnergy(ResidentialTower, 90, weather).gross).toBe(
    3270,
  );
});

test("the rooftop supplies 0.6 at sun factor 1, wind is ignored", () => {
  const { ResidentialTower } = definitions.BuildingDefinition;
  expect(
    homeEnergy.getHomeEnergy(ResidentialTower, 90, { sun: 1, wind: 3 }),
  ).toMatchObject({ rooftop: 600, exported: 0, request: 2670 });
});

test("residents move into a finished residential tower up to 90", () => {
  board.placeBuilding(center, definitions.BuildingDefinition.ResidentialTower);
  const home = board.getPlacedBuilding(center)!;
  game.grantResources({ food: 100000 });
  game.setPopulation(200);
  expect(game.getOccupants(home)).toHaveLength(90);
});
