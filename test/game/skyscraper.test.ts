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
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  homeEnergy = await import("../../src/engine/homeEnergy");
  achievements = await import("../../src/engine/achievements");
});

const center = { q: 1, r: 5 };

test("the skyscraper has the figures of the ticket and is not in the menu", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingTypes.Skyscraper.category).toBe("RESIDENTIAL");
  expect(isInBuildMenu("Skyscraper")).toBe(false);
  expect(BuildingDefinition.Skyscraper).toEqual({
    type: "Skyscraper",
    size: 7,
    resident: 1000,
    ecology: 0,
    cost: { ...emptyResources, concrete: 2500, steel: 800, labor: 12000 },
    maxBuilders: 200,
    produces: emptyResources,
    consumes: emptyResources,
  });
});

test("the skyscraper covers seven tiles and can be placed", () => {
  const spot = { q: 1, r: 1 };
  expect(game.canPlace("Skyscraper", spot)).toBe(true);
  const edge = { q: board.GRID_RADIUS, r: 0 };
  expect(game.canPlace("Skyscraper", edge)).toBe(false);
  board.placeBuilding(spot, definitions.BuildingDefinition.Skyscraper);
  const tiles = board.getFootprint(spot, 1);
  expect(tiles).toHaveLength(7);
  for (const tile of tiles) {
    expect(board.getPlacedBuilding(tile)?.center).toEqual(spot);
  }
});

test("the skyscraper is unlocked by concrete and steel", () => {
  const start = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.getLockReason("Skyscraper", start)).toEqual([
    "steel",
    "concrete",
  ]);
  const both = new Set([...start, "concrete" as const, "steel" as const]);
  expect(achievements.isUnlocked("Skyscraper", both)).toBe(true);
});

test("1,000 residents move in, the next one does not, demolition leaves them unhoused", () => {
  board.placeBuilding(center, definitions.BuildingDefinition.Skyscraper);
  const home = board.getPlacedBuilding(center)!;
  game.grantResources({ food: 100000 });
  game.setPopulation(1010); // the camp takes a few, the rest does not fit
  expect(game.getOccupants(home)).toHaveLength(1000);
  expect(game.getState().population).toBe(1010);
  expect(game.demolish(home)).toBe(true);
  expect(game.getState().population).toBe(1010);
  expect(game.getOccupants(home)).toHaveLength(0);
});

test("the energy demand per resident equals that of the high-rise", () => {
  const { Skyscraper, HighRise } = definitions.BuildingDefinition;
  expect(homeEnergy.isHome(Skyscraper)).toBe(true);
  expect(homeEnergy.hasEnergyReport(Skyscraper)).toBe(true);
  const perResident = (building: typeof Skyscraper, occupants: number) =>
    homeEnergy.getHomeEnergy(building, occupants, weather).gross -
    homeEnergy.getHomeEnergy(building, 0, weather).gross;
  expect(perResident(Skyscraper, 1000) / 1000).toBe(
    perResident(HighRise, 300) / 300,
  );
});
