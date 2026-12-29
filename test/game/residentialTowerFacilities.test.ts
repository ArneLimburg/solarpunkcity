import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");
let production: typeof import("../../src/engine/productionTick");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
  production = await import("../../src/engine/productionTick");
});

const CENTER = { q: 0, r: 0 };

function tower() {
  board.setBuilding(CENTER, definitions.BuildingDefinition.ResidentialTower);
  game.unlockAll();
  return board.getPlacedBuilding(CENTER)!;
}

function tileOf(
  host: ReturnType<typeof tower>,
  facility: "Club" | "Supermarket" | "Cinema" | "BikeWorkshop",
) {
  return [
    ...board.getExtensionSites().map((site) => [site.extension, site.tile]),
    ...(host.facilities ?? []).map((entry) => [
      entry.building.type,
      entry.tile,
    ]),
  ].find(([type]) => type === facility)![1];
}

test("a fourth facility and a second one of the same type are rejected", () => {
  const host = tower();
  expect(game.startExtension(host, "Club")).toBe(true);
  // the same type again, under construction
  expect(game.startExtension(host, "Club")).toBe(false);
  expect(game.startExtension(host, "Supermarket")).toBe(true);
  expect(game.startExtension(host, "Cinema")).toBe(true);
  expect(board.getExtensionSites()).toHaveLength(3);
  expect(game.canStartExtension(host, "BikeWorkshop")).toBe(false);
  expect(game.startExtension(host, "BikeWorkshop")).toBe(false);
  game.finishConstruction();
  expect(host.facilities).toHaveLength(3);
  // finished
  expect(game.startExtension(host, "Club")).toBe(false);
  expect(game.startExtension(host, "BikeWorkshop")).toBe(false);
});

test("after a removal another facility is accepted and gets the free tile", () => {
  const host = tower();
  game.startExtension(host, "Club");
  game.startExtension(host, "Supermarket");
  game.startExtension(host, "Cinema");
  expect(
    ["Club", "Supermarket", "Cinema"].map((f) => tileOf(host, f as "Club")),
  ).toEqual([0, 1, 2]);
  game.finishConstruction();
  // the tiles are kept
  expect(tileOf(host, "Supermarket")).toBe(1);
  expect(game.removeExtension(host, "Supermarket")).toBe(true);
  expect(game.canStartExtension(host, "BikeWorkshop")).toBe(true);
  expect(game.startExtension(host, "BikeWorkshop")).toBe(true);
  expect(tileOf(host, "BikeWorkshop")).toBe(1);
  expect(tileOf(host, "Club")).toBe(0);
  // a cancelled site frees its tile too
  const [site] = board.getExtensionSites();
  expect(game.cancelExtension(site)).toBe(true);
  expect(game.startExtension(host, "Supermarket")).toBe(true);
  expect(tileOf(host, "Supermarket")).toBe(1);
});

test("three facilities work at the same time and the tower keeps 90 places", () => {
  const host = tower();
  game.setWeatherOverride({ sun: 1, wind: 0 });
  for (let i = 0; i < 4; i++) {
    board.setBuilding(
      { q: 0, r: 2 + i },
      definitions.BuildingDefinition.SolarField,
    );
  }
  game.setPopulation(60);
  game.getResidents().forEach((resident, index) => {
    game.setHobby(resident.id, index % 2 === 0 ? "Dancing" : "Cinema");
    game.setResidentAge(resident.id, 30);
  });
  for (const facility of ["Supermarket", "Club", "Cinema"] as const) {
    expect(game.startExtension(host, facility)).toBe(true);
  }
  game.finishConstruction();
  game.grantResources({ food: 100 });
  game.calculateWeek();
  // the supermarket needs no workers; the club and the cinema are staffed
  for (const facility of ["Club", "Cinema"]) {
    const report = production.getReport(
      host.facilities!.find(({ building }) => building.type === facility)!,
    )!;
    expect(report.workers).toBeGreaterThan(0);
  }
  expect(host.facilities).toHaveLength(3);
  expect(board.getPlacedResident(host)).toBe(90);
  expect(
    extensions.getResidentPlaces(90, host.extensions, "ResidentialTower"),
  ).toBe(90);
});

test("the limits of the apartment building and the high-rise are unchanged", () => {
  expect(extensions.GROUND_FLOOR_LIMIT.AppartmentBuilding).toBe(1);
  expect(extensions.GROUND_FLOOR_LIMIT.HighRise).toBe(6);
  expect(extensions.GROUND_FLOOR_LIMIT.ResidentialTower).toBe(3);
});
