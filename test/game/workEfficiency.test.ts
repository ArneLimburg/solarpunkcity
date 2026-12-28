import { beforeEach, expect, test, vi } from "vitest";
import { getWorkEfficiency } from "../../src/population/satisfaction";

// the city satisfaction of every week, set by the tests
const mocked = vi.hoisted(() => ({ satisfaction: 50 }));

vi.mock("../../src/population/satisfaction", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/population/satisfaction")>();
  return {
    ...original,
    calculateSatisfaction: (
      ...args: Parameters<typeof original.calculateSatisfaction>
    ) => ({
      ...original.calculateSatisfaction(...args),
      satisfaction: mocked.satisfaction,
    }),
  };
});

// no births and no weather: these tests are about the work efficiency
vi.mock("../../src/population/families", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/families")>()),
  BIRTH_SHARE: 0,
}));
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getHarvestWeatherFactor: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  mocked.satisfaction = 50;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const SAWMILL = { q: -5, r: 3 };

function addSawmill() {
  // next to the sawmill: one power network
  board.placeBuilding(
    { q: -4, r: 3 },
    definitions.BuildingDefinition.HydroPowerPlant,
  );
  board.setBuilding(SAWMILL, definitions.BuildingDefinition.Sawmill);
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.WoodStorage,
  );
}

// the planks of a week in which the sawmill works with the given satisfaction
// of the week before
function planksAfter(satisfaction: number): number {
  addSawmill();
  mocked.satisfaction = satisfaction;
  game.calculateWeek(); // its satisfaction counts for the next week
  const before = game.getState().resources.planks;
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  // the wood of the camp's yard would take a carrier away from the sawmill
  board.getPlacedBuilding({ q: 0, r: 0 })!.yard = 0;
  game.calculateWeek();
  return game.getState().resources.planks - before;
}

test("the multiplier is 0.75 at 0 %, 1 at 50 % and 1.25 at 100 %", () => {
  expect(getWorkEfficiency(0)).toBe(0.75);
  expect(getWorkEfficiency(50)).toBe(1);
  expect(getWorkEfficiency(100)).toBe(1.25);
  expect(getWorkEfficiency(60)).toBeCloseTo(1.05);
});

test("a new game starts with the multiplier 1", () => {
  expect(game.getState().workEfficiency).toBe(1);
});

test("the sawmill output follows the satisfaction of the week before", () => {
  expect(planksAfter(50)).toBe(2);
});

test("a satisfied city gets 1.25 times the planks", () => {
  expect(planksAfter(100)).toBe(2.5);
});

test("an unsatisfied city gets 0.75 times the planks", () => {
  expect(planksAfter(0)).toBe(1.5);
});

test("the change takes effect in the following week", () => {
  addSawmill();
  mocked.satisfaction = 100;
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  const first = game.calculateWeek();
  // the week itself still works with the multiplier of the week before
  expect(first.resources.planks).toBe(2);
  expect(first.workEfficiency).toBe(1.25);
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  expect(game.calculateWeek().resources.planks).toBe(2 + 2.5);
});

test("construction progress and passive production do not change", () => {
  game.setWeatherOverride({ sun: 1, wind: 1 });
  board.setBuilding(
    { q: -20, r: 5 },
    definitions.BuildingDefinition.SolarField,
  );
  board.setBuilding(
    { q: -20, r: -5 },
    definitions.BuildingDefinition.WindTurbine,
  );
  game.build("Woodcutter", { q: -20, r: 0 });
  const remaining = () => board.getConstructionSites()[0].remainingWork;
  const start = remaining()!;
  const energy = game.getState().energyProduced;

  game.calculateWeek();
  const normalEnergy = game.getState().energyProduced;
  const normalProgress = start - remaining()!;
  expect(normalProgress).toBeGreaterThan(0);

  // the multiplier is 1.25 from now on
  mocked.satisfaction = 100;
  game.calculateWeek();
  expect(game.getState().workEfficiency).toBe(1.25);
  const before = remaining()!;
  game.calculateWeek();
  expect(before - remaining()!).toBe(normalProgress);
  expect(game.getState().energyProduced).toBe(normalEnergy);
  expect(energy).toBe(0);
  expect(normalEnergy).toBeGreaterThan(0);
});

// the food workers of a week with a farm that gives 4 food per worker
async function foodWorkersAfter(satisfaction: number): Promise<number> {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  const forest = definitions.BuildingDefinition.Forest;
  mocked.satisfaction = satisfaction;
  game.setPopulation(20);
  board.setBuilding(
    { q: 0, r: 0 },
    {
      ...forest,
      produces: { ...forest.produces, food: 32 },
      consumes: { ...forest.consumes, labor: 8 },
    },
  );
  game.calculateWeek(); // sets the multiplier of the next week
  game.calculateWeek();
  return game.getBuildingReport({ q: 0, r: 0 })!.workers;
}

test("with a multiplier above 1 the farms need fewer workers", async () => {
  const normal = await foodWorkersAfter(50);
  const happy = await foodWorkersAfter(100);
  expect(normal).toBeGreaterThan(1);
  expect(happy).toBeLessThan(normal);
});
