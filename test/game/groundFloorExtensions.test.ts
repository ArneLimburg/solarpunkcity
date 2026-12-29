import { beforeEach, expect, test, vi } from "vitest";
import { GROUND_FLOOR_FACILITIES } from "../../src/engine/extensions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
});

const FACILITIES = GROUND_FLOOR_FACILITIES;

function apartment(q = 2) {
  board.placeBuilding(
    { q, r: 5 },
    definitions.BuildingDefinition.AppartmentBuilding,
  );
  return board.getPlacedBuilding({ q, r: 5 })!;
}

test.each([
  ["Supermarket", { wood: 15, planks: 0, labor: 59, maxBuilders: 3 }],
  ["RetroArcade", { wood: 0, planks: 12, labor: 12, maxBuilders: 2 }],
  ["MusicSchool", { wood: 0, planks: 18, labor: 36, maxBuilders: 2 }],
  ["Club", { wood: 0, planks: 18, labor: 36, maxBuilders: 2 }],
  ["BikeWorkshop", { wood: 9, planks: 0, labor: 18, maxBuilders: 2 }],
] as const)(
  "the %s extension of an apartment building costs %j",
  (type, cost) => {
    expect(extensions.getExtensionCost(type, "AppartmentBuilding")).toEqual({
      ...cost,
      concrete: 0,
      steel: 0,
    });
    const site = extensions.getExtensionSiteBuilding(
      type,
      "AppartmentBuilding",
    );
    expect(site.cost).toMatchObject({
      wood: cost.wood,
      planks: cost.planks,
      labor: cost.labor,
    });
    expect(site.maxBuilders).toBe(cost.maxBuilders);
    expect(extensions.isGroundFloorExtension(type)).toBe(true);
  },
);

test("other building types do not take ground-floor extensions", () => {
  game.unlockAll();
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition.Farm);
  const farm = board.getPlacedBuilding({ q: 2, r: 5 })!;
  for (const facility of FACILITIES) {
    expect(extensions.getExtensionCost(facility, "Farm")).toBeUndefined();
    expect(extensions.getExtensionRequiredResources(facility, "Farm")).toBe(
      undefined,
    );
    expect(game.canStartExtension(farm, facility)).toBe(false);
  }
  expect(extensions.isGroundFloorExtension("FieldSolar")).toBe(false);
});

test("a construction site rejects them", () => {
  game.unlockAll();
  game.grantResources({ wood: 100, planks: 100 });
  game.build("AppartmentBuilding", { q: 2, r: 5 });
  const site = board.getPlacedBuilding({ q: 2, r: 5 })!;
  for (const facility of FACILITIES) {
    expect(game.canStartExtension(site, facility)).toBe(false);
  }
});

test("a building has at most one ground-floor extension", () => {
  game.unlockAll();
  const host = apartment();
  expect(game.startExtension(host, "BikeWorkshop")).toBe(true);
  // under construction
  expect(game.canStartExtension(host, "Club")).toBe(false);
  expect(game.startExtension(host, "BikeWorkshop")).toBe(false);
  game.finishConstruction();
  expect(host.extensions).toEqual(["BikeWorkshop"]);
  // finished
  expect(game.canStartExtension(host, "Club")).toBe(false);
  // after removal another one can follow
  expect(game.removeExtension(host, "BikeWorkshop")).toBe(true);
  expect(game.startExtension(host, "Club")).toBe(true);
  // cancelled
  const [site] = board.getExtensionSites();
  expect(game.cancelExtension(site)).toBe(true);
  expect(game.canStartExtension(host, "Supermarket")).toBe(true);
});

test("the club extension is locked until energy has been produced", () => {
  const host = apartment();
  game.grantResources({ planks: 100 });
  expect(game.canStartExtension(host, "Club")).toBe(false);
  expect(
    extensions.getExtensionRequiredResources("Club", "AppartmentBuilding"),
  ).toContain("energy");
  game.unlockAll();
  expect(game.canStartExtension(host, "Club")).toBe(true);
});

test("a full apartment building keeps 15 residents during construction and has 12 afterwards", () => {
  game.unlockAll();
  const camp = definitions.BuildingDefinition.SettlersCamp.resident;
  const host = apartment();
  const house = apartment(3);
  game.setPopulation(camp + 15);
  expect(game.getOccupants(host)).toHaveLength(15);
  expect(game.getOccupants(house)).toHaveLength(0);

  game.startExtension(host, "Supermarket");
  expect(board.getPlacedResident(host)).toBe(15);
  expect(game.getOccupants(host)).toHaveLength(15);

  game.finishConstruction();
  expect(host.extensions).toEqual(["Supermarket"]);
  expect(board.getPlacedResident(host)).toBe(12);
  expect(game.getOccupants(host)).toHaveLength(12);
  expect(game.getOccupants(house)).toHaveLength(3);
});

test("the residents above 12 are unhoused if there is no free home", () => {
  game.unlockAll();
  const camp = definitions.BuildingDefinition.SettlersCamp.resident;
  const host = apartment();
  game.setPopulation(camp + 15);
  game.startExtension(host, "RetroArcade");
  game.finishConstruction();
  const unhoused = game
    .getResidents()
    .filter(({ id }) => game.getHome(id) === undefined);
  expect(unhoused).toHaveLength(3);
});

test("free housing and growth count 12 places while the extension is finished and 15 after its removal", () => {
  game.unlockAll();
  const host = apartment();
  const total = () =>
    board
      .getPlacedBuildings()
      .reduce((sum, placed) => sum + board.getPlacedResident(placed), 0);
  const base = total();
  game.startExtension(host, "MusicSchool");
  game.finishConstruction();
  expect(total()).toBe(base - 3);
  game.setPopulation(base - 3);
  game.grantResources({ food: 1000 });
  expect(game.getState().population).toBe(base - 3);
  // no room: the housing limits growth
  expect(game.getState().possibleGrowth).toBe(0);

  game.removeExtension(host, "MusicSchool");
  expect(total()).toBe(base);
  expect(board.getPlacedResident(host)).toBe(15);
  expect(game.getState().possibleGrowth).toBeGreaterThan(0);
});

test("removing the extension takes the unhoused residents back at once", () => {
  game.unlockAll();
  const camp = definitions.BuildingDefinition.SettlersCamp.resident;
  const host = apartment();
  game.setPopulation(camp + 15);
  game.startExtension(host, "BikeWorkshop");
  game.finishConstruction();
  game.removeExtension(host, "BikeWorkshop");
  expect(game.getOccupants(host)).toHaveLength(15);
  expect(game.removeExtension(host, "BikeWorkshop")).toBe(false);
});
