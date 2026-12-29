import { beforeEach, expect, test, vi } from "vitest";

// everybody aged 65 or older needs care
vi.mock("../../src/population/care", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/care")>()),
  needsCare: (_seed: number, _id: number, age: number) => age >= 65,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const SUPERMARKET = { q: 3, r: 0 };
const SCHOOL = { q: 2, r: 0 };
const CARE = { q: 1, r: 0 };

// `adults` adults, a child and a retiree in a house with a school, a care
// center and a supermarket
function settle(adults: number) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SUPERMARKET, BuildingDefinition.Supermarket);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  board.setBuilding(CARE, BuildingDefinition.CareCenter);
  game.setPopulation(adults + 2);
  game.getResidents().forEach(({ id }, i) => {
    game.setResidentAge(id, i < adults ? 30 : i === adults ? 8 : 80);
  });
  game.grantResources({ food: 100 });
}

test("the care center is in the build menu: 12 wood, 48 labor", () => {
  const { BuildingDefinition, isInBuildMenu } = definitions;
  expect(isInBuildMenu("CareCenter")).toBe(true);
  expect(BuildingDefinition.CareCenter).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
    maxBuilders: 2,
    cost: { wood: 12, labor: 48 },
    recycling: { wood: 6 },
    consumes: { labor: 10, energy: 0 },
  });
});

test("the schools, the care center and the supermarket are staffed in this order before a construction site", () => {
  settle(4);
  game.grantResources({ wood: 50 });
  game.build("WoodStorage", { q: -3, r: 0 });
  const state = game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(CARE)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({ workers: 1 });
  expect(state.workforce).toMatchObject({
    education: 2,
    production: 2,
    construction: 0,
  });
  const retiree = game.getResidents()[5].id;
  expect(game.getCareStatus(retiree)).toEqual({ needed: true, cared: true });
});

test("the care report and the gaps of the state name residents and reasons", () => {
  settle(2); // the school takes both workers, the care center has none
  const state = game.calculateWeek();
  expect(game.getCareReport(CARE)).toMatchObject({
    residents: 1,
    cared: 0,
    workers: 0,
    needed: 1,
  });
  expect(game.getCareReport({ q: -3, r: 0 })).toBeUndefined();
  expect(state.careGaps).toEqual({ noCenter: 0, full: 0, unstaffed: 1 });
});

test("with too few workers the schools come before the care center", () => {
  settle(2);
  game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(CARE)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({ workers: 0 });
});

test("with too few workers the care center comes before the supermarket", () => {
  settle(3);
  game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(CARE)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(SUPERMARKET)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("a care center without residents who need care is not needed", () => {
  board.setBuilding(CARE, definitions.BuildingDefinition.CareCenter);
  game.calculateWeek();
  expect(game.getBuildingReport(CARE)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});
