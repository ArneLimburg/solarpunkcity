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

const SCHOOL = { q: 2, r: 0 };
const DAYCARE = { q: 1, r: 0 };
const CARE = { q: 0, r: 1 };

// `adults` adults, a school child, a toddler and a retiree in a house with a
// school, a daycare and a care center
function settle(adults: number) {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  board.setBuilding(DAYCARE, BuildingDefinition.Daycare);
  board.setBuilding(CARE, BuildingDefinition.CareCenter);
  game.setPopulation(adults + 3);
  game.getResidents().forEach(({ id }, i) => {
    game.setResidentAge(
      id,
      i < adults ? 30 : i === adults ? 8 : i === adults + 1 ? 3 : 80,
    );
  });
  game.grantResources({ food: 100 });
}

test("the daycare is a building of the menu ticket: hidden, 12 wood, 48 labor", () => {
  const { BuildingDefinition, isInBuildMenu } = definitions;
  expect(isInBuildMenu("Daycare")).toBe(false);
  expect(BuildingDefinition.Daycare).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
    maxBuilders: 2,
    cost: { wood: 12, labor: 48 },
    recycling: { wood: 6 },
    consumes: { labor: 10, energy: 0 },
  });
});

test("the daycare workers count as education", () => {
  settle(4);
  const state = game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(DAYCARE)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(CARE)).toMatchObject({ workers: 1 });
  expect(state.workforce).toMatchObject({ education: 3, production: 1 });
  const toddler = game.getResidents()[5].id;
  expect(game.getDaycareStatus(toddler)).toEqual({
    lookedAfter: true,
    atHome: false,
  });
});

test("with too few workers the schools come before the daycare", () => {
  settle(2);
  game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(DAYCARE)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  expect(game.getBuildingReport(CARE)).toMatchObject({ workers: 0 });
});

test("with too few workers the daycare comes before the care center", () => {
  settle(3);
  game.calculateWeek();
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({ workers: 2 });
  expect(game.getBuildingReport(DAYCARE)).toMatchObject({ workers: 1 });
  expect(game.getBuildingReport(CARE)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("a daycare without children is not needed", () => {
  board.setBuilding(DAYCARE, definitions.BuildingDefinition.Daycare);
  game.calculateWeek();
  expect(game.getBuildingReport(DAYCARE)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});
