import { beforeEach, expect, test, vi } from "vitest";

// records the clubs that the weekly tick offers
const offered = vi.hoisted(() => ({ clubs: [] as unknown[] }));
vi.mock("../../../src/population/leisure", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../src/population/leisure")>();
  return {
    ...actual,
    updateLeisure: (...args: Parameters<typeof actual.updateLeisure>) => {
      offered.clubs = args[11] ?? [];
      return actual.updateLeisure(...args);
    },
  };
});

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");
let definitions: typeof import("../../../src/engine/gameDefinitions");

const CLUB = { q: 2, r: 0 };

beforeEach(async () => {
  vi.resetModules();
  offered.clubs = [];
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  definitions = await import("../../../src/engine/gameDefinitions");
});

// two adult dancers in an apartment building at the origin; energy from solar
// fields; the club at CLUB
function setup({ energy = true } = {}) {
  const { BuildingDefinition } = definitions;
  game.setWeatherOverride({ sun: 1, wind: 1 });
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  if (energy) {
    // next to the club: one power network
    board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.SolarField);
    board.setBuilding({ q: 4, r: 0 }, BuildingDefinition.SolarField);
  }
  for (const { id } of game.getState().residents) {
    game.setResidentAge(id, 30);
  }
  // the roster records are the ones of the game: everybody dances
  for (const resident of game.getState().residents) {
    resident.hobby = "Dancing";
  }
  board.setBuilding(CLUB, BuildingDefinition.Club);
}

function tick() {
  game.grantResources({ food: 100 });
  game.calculateWeek();
  return game.getBuildingReport(CLUB)!;
}

test("the club is a leisure building with a DJ and energy", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingDefinition.Club).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
    maxBuilders: 2,
    cost: { planks: 12, labor: 24 },
    consumes: { labor: 1, energy: 2 },
  });
  expect(BuildingTypes.Club.category).toBe("LEISURE");
  expect(isInBuildMenu("Club")).toBe(true);
});

test("a club with dancers nearby, energy and a DJ runs and is offered", () => {
  setup();
  const report = tick();
  expect(report.status).toBeUndefined();
  expect(report.workers).toBe(1);
  expect(offered.clubs).toHaveLength(1);
});

test("without energy the club does not run and is not offered", () => {
  setup({ energy: false });
  const report = tick();
  expect(report.status).toBe("missing-resources");
  expect(report.workers).toBe(0);
  expect(offered.clubs).toHaveLength(0);
});

test("without a free worker the club has no DJ and is not offered", () => {
  setup();
  // a construction site takes all the labor of the two adults
  game.grantResources({ wood: 1000 });
  board.placeBuilding(
    { q: 4, r: 4 },
    { ...definitions.BuildingDefinition.WoodenHouse, maxBuilders: 10 },
    100,
    0,
  );
  const report = tick();
  expect(report.status).toBe("no-workers");
  expect(offered.clubs).toHaveLength(0);
});

test("without dancers in the neighborhood the club is not needed", () => {
  setup();
  board.setBuilding(CLUB, definitions.BuildingDefinition.Forest);
  const far = { q: 12, r: 0 };
  board.setBuilding(far, definitions.BuildingDefinition.Club);
  game.calculateWeek();
  const report = game.getBuildingReport(far)!;
  expect(report.status).toBe("not-needed");
  expect(report.workers).toBe(0);
  expect(offered.clubs).toHaveLength(0);
});
