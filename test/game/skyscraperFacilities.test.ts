import { beforeEach, expect, test, vi } from "vitest";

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

const CENTER = { q: 0, r: 0 };
const FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
  "Cinema",
] as const;

function skyscraper() {
  board.setBuilding(CENTER, definitions.BuildingDefinition.Skyscraper);
  game.unlockAll();
  return board.getPlacedBuilding(CENTER)!;
}

test("all six facilities are accepted together and a second one of a type is rejected", () => {
  const host = skyscraper();
  for (const facility of FACILITIES) {
    expect(game.startExtension(host, facility)).toBe(true);
    // the same type again, under construction
    expect(game.startExtension(host, facility)).toBe(false);
  }
  expect(board.getExtensionSites()).toHaveLength(6);
  game.finishConstruction();
  expect(host.facilities).toHaveLength(6);
  for (const facility of FACILITIES) {
    expect(game.canStartExtension(host, facility)).toBe(false);
    expect(game.startExtension(host, facility)).toBe(false);
  }
});

test("a facility costs the same as on the high-rise", () => {
  for (const facility of FACILITIES) {
    expect(extensions.getExtensionCost(facility, "Skyscraper")).toEqual(
      extensions.getExtensionCost(facility, "HighRise"),
    );
  }
});

test("the skyscraper keeps its 1,000 places with facilities", () => {
  const host = skyscraper();
  for (const facility of FACILITIES) {
    game.startExtension(host, facility);
  }
  game.finishConstruction();
  expect(board.getPlacedResident(host)).toBe(1000);
  expect(
    extensions.getResidentPlaces(1000, host.extensions, "Skyscraper"),
  ).toBe(1000);
});

test("the limits of the other houses are unchanged", () => {
  expect(extensions.GROUND_FLOOR_LIMIT.AppartmentBuilding).toBe(1);
  expect(extensions.GROUND_FLOOR_LIMIT.HighRise).toBe(6);
  expect(extensions.GROUND_FLOOR_LIMIT.ResidentialTower).toBe(3);
  expect(extensions.GROUND_FLOOR_LIMIT.Skyscraper).toBe(6);
});
