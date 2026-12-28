import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import type { Resources } from "../../src/engine/resources";

// neutral weather and full work efficiency: exact figures
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
});

function place(q: number, building: Building, r = 4) {
  const center = { q, r };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

// steelworks (oldest first) next to power plants that carry them
function setUp(count = 1) {
  const { Steelworks, HydroPowerPlant } = definitions.BuildingDefinition;
  const works = [];
  for (let index = 0; index < count; index++) {
    works.push(place(index * 2, Steelworks));
  }
  for (let index = 0; index < 6; index++) {
    place(index, definitions.BuildingDefinition.Pylon, 3);
    place(index, HydroPowerPlant, 2);
  }
  return works;
}

function grant(resources: Partial<Resources>) {
  game.grantResources(resources);
}

test.each([
  { scrap: 22, ore: 30, hydrogen: 11, steel: 20, fromScrap: 20 },
  { scrap: 22, ore: 0, hydrogen: 0, steel: 20, fromScrap: 20 },
  { scrap: 11, ore: 30, hydrogen: 11, steel: 20, fromScrap: 10 },
  { scrap: 11, ore: 0, hydrogen: 0, steel: 10, fromScrap: 10 },
  { scrap: 11, ore: 30, hydrogen: 0, steel: 10, fromScrap: 10 },
  { scrap: 11, ore: 0, hydrogen: 11, steel: 10, fromScrap: 10 },
  { scrap: 0, ore: 30, hydrogen: 11, steel: 20, fromScrap: 0 },
  { scrap: 0, ore: 0, hydrogen: 0, steel: 0, fromScrap: 0 },
])(
  "scrap $scrap, ore $ore, hydrogen $hydrogen gives $steel steel",
  ({ scrap, ore, hydrogen, steel, fromScrap }) => {
    const [works] = setUp();
    grant({ scrap, ore, hydrogen });
    game.calculateWeek();
    const report = game.getBuildingReport(works.center)!;
    expect(report.produced.steel).toBeCloseTo(steel);
    expect(game.getState().resources.steel).toBeCloseTo(steel);
    if (scrap > 0) {
      expect(report.scrapSteel).toBeCloseTo(fromScrap);
    } else {
      expect(report.scrapSteel).toBeUndefined();
    }
    const oreSteel = steel - fromScrap;
    // ore and hydrogen by the recipe in proportion, scrap 1.1 per steel
    expect(report.consumed.scrap ?? 0).toBeCloseTo(fromScrap * 1.1);
    if (steel > 0) {
      expect(report.consumed.ore).toBeCloseTo(oreSteel * 1.5);
      expect(report.consumed.hydrogen).toBeCloseTo(oreSteel * 0.55);
      expect(report.consumed.energy).toBeCloseTo(
        fromScrap * 0.6 + oreSteel * 0.7,
      );
      expect(report.workers).toBe(8);
    }
  },
);

test("11 scrap and enough ore and hydrogen use 15 ore, 5.5 hydrogen, 7 energy", () => {
  const [works] = setUp();
  grant({ scrap: 11, ore: 30, hydrogen: 11 });
  game.calculateWeek();
  expect(game.getBuildingReport(works.center)!.consumed).toMatchObject({
    ore: 15,
    hydrogen: 5.5,
  });
  expect(game.getBuildingReport(works.center)!.consumed.energy).toBeCloseTo(13);
});

test("22 scrap need 12 energy and 8 workers", () => {
  const [works] = setUp();
  grant({ scrap: 22 });
  game.calculateWeek();
  const { consumed } = game.getBuildingReport(works.center)!;
  expect(consumed.energy).toBeCloseTo(12);
  expect(consumed.labor).toBe(8);
});

test("ore and hydrogen that are not needed stay in stock", () => {
  const [works] = setUp();
  grant({ scrap: 22, ore: 30, hydrogen: 11 });
  game.calculateWeek();
  expect(game.getBuildingReport(works.center)!.consumed).toMatchObject({
    ore: 0,
    hydrogen: 0,
  });
});

test("a full steel storage uses no scrap", () => {
  const [works] = setUp();
  grant({ scrap: 22, steel: 100 });
  game.calculateWeek();
  expect(game.getBuildingReport(works.center)).toMatchObject({
    status: "not-needed",
    workers: 0,
  });
  expect(game.getState().resources.scrap).toBe(22);
});

test("a steelworks without workers uses no scrap", () => {
  const [works] = setUp();
  grant({ scrap: 22 });
  game.setPopulation(0);
  game.calculateWeek();
  const report = game.getBuildingReport(works.center)!;
  expect(report.workers).toBe(0);
  expect(report.produced.steel).toBe(0);
  expect(game.getState().resources.scrap).toBe(22);
});

test("the older of two steelworks uses 22 of 30 scrap, the other 8", () => {
  const [older, newer] = setUp(2);
  grant({ scrap: 30 });
  game.calculateWeek();
  expect(game.getBuildingReport(older.center)!.consumed.scrap).toBeCloseTo(22);
  expect(game.getBuildingReport(newer.center)!.consumed.scrap).toBeCloseTo(8);
  expect(game.getBuildingReport(older.center)!.scrapSteel).toBeCloseTo(20);
  expect(game.getBuildingReport(newer.center)!.scrapSteel).toBeCloseTo(8 / 1.1);
});
