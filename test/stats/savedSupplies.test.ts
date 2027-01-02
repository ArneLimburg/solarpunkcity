import { beforeEach, describe, expect, test, vi } from "vitest";
import type { HexCoordinates, PlacedBuilding } from "../../src/engine/board";

// Steel, concrete, ore and stone at buildings survive a save, and saves that
// were damaged by their loss stay playable.

type Modules = {
  board: typeof import("../../src/engine/board");
  game: typeof import("../../src/game/game");
  saved: typeof import("../../src/stats/savedGame");
  definitions: typeof import("../../src/engine/gameDefinitions");
  orders: typeof import("../../src/engine/orders");
  statistics: typeof import("../../src/stats/statisticsStore");
};

let m: Modules;

async function load(): Promise<Modules> {
  vi.resetModules();
  return {
    board: await import("../../src/engine/board"),
    game: await import("../../src/game/game"),
    saved: await import("../../src/stats/savedGame"),
    definitions: await import("../../src/engine/gameDefinitions"),
    orders: await import("../../src/engine/orders"),
    statistics: await import("../../src/stats/statisticsStore"),
  };
}

beforeEach(async () => {
  m = await load();
});

function finished(
  type: keyof Modules["definitions"]["BuildingDefinition"],
  at: HexCoordinates,
) {
  m.board.setBuilding(at, m.definitions.BuildingDefinition[type]);
  return m.board.getPlacedBuilding(at)!;
}

// a steel and concrete site, a steelworks and a concrete plant with supplies
function createCity() {
  const steelworks = finished("Steelworks", { q: 2, r: 5 });
  steelworks.stock = { steel: 100 };
  steelworks.plantOre = 12;
  const concretePlant = finished("ConcretePlant", { q: -2, r: 5 });
  concretePlant.stock = { concrete: 100 };
  concretePlant.plantStone = 9;
  const center = { q: 5, r: 2 };
  m.board.placeBuilding(
    center,
    m.definitions.BuildingDefinition.LargeWindTurbine,
    500,
  );
  const site = m.board.getPlacedBuilding(center)!;
  site.siteSteel = 7;
  site.siteConcrete = 11;
  // restoring gives every food storage its entry, also the empty settlers' camp
  m.board.getPlacedBuilding({ q: 0, r: 0 })!.stock = { food: 0 };
  return { steelworks, concretePlant, site };
}

function week() {
  m.statistics.recordStatistics(m.game.calculateWeek());
}

async function reload(text: string) {
  m = await load();
  expect(m.saved.restoreSave(text).status).toBe("restored");
}

describe("supplies at buildings", () => {
  test("are the same after save and restore", async () => {
    const { steelworks, concretePlant, site } = createCity();
    const text = m.saved.createSave();
    await reload(text);
    const at = (center: HexCoordinates) => m.board.getPlacedBuilding(center)!;
    expect(at(steelworks.center).plantOre).toBe(12);
    expect(at(concretePlant.center).plantStone).toBe(9);
    expect(at(site.center).siteSteel).toBe(7);
    expect(at(site.center).siteConcrete).toBe(11);
    expect(JSON.parse(m.saved.createSave()).game.board).toEqual(
      JSON.parse(text).game.board,
    );
  });

  test("are delivered after loading and the city stays saveable", async () => {
    createCity();
    await reload(m.saved.createSave());
    for (let i = 0; i < 12; i++) {
      week();
      for (const site of m.board.getConstructionSites()) {
        expect(site.siteSteel).not.toBeNaN();
        expect(site.siteConcrete).not.toBeNaN();
      }
      const text = m.saved.createSave();
      expect(text).not.toMatch(/"(remaining|site)(Steel|Concrete)":null/);
      await reload(text);
    }
  }, 60_000);

  test("a site without the delivered amount starts with 0", async () => {
    const { site } = createCity();
    const save = JSON.parse(m.saved.createSave());
    for (const tile of save.game.board.tiles) {
      if (tile.type === "LargeWindTurbine") {
        delete tile.siteSteel;
        delete tile.siteConcrete;
      }
    }
    await reload(JSON.stringify(save));
    const restored = m.board.getPlacedBuilding(site.center)!;
    expect(restored.siteSteel).toBe(0);
    expect(restored.siteConcrete).toBe(0);
  });

  test("null in a damaged save counts as nothing delivered and the full cost remaining", async () => {
    const { site } = createCity();
    const save = JSON.parse(m.saved.createSave());
    for (const tile of save.game.board.tiles) {
      if (tile.type === "LargeWindTurbine") {
        tile.siteSteel = null;
        tile.remainingConcrete = null;
      }
    }
    await reload(JSON.stringify(save));
    const restored = m.board.getPlacedBuilding(site.center)!;
    const { cost } = m.definitions.BuildingDefinition.LargeWindTurbine;
    expect(restored.siteSteel).toBe(0);
    expect(restored.remainingSteel).toBe(site.remainingSteel);
    expect(restored.siteConcrete).toBe(0);
    expect(restored.remainingConcrete).toBe(cost.concrete);
    for (let i = 0; i < 3; i++) {
      week();
    }
    expect(m.saved.createSave()).not.toContain("null,");
  });

  test("null in the way back of a trip counts as 0", async () => {
    createCity();
    const save = JSON.parse(m.saved.createSave());
    const trip = {
      material: "steel",
      amount: 3,
      back: null,
      weeks: 1,
      workerWeeks: 1,
      elapsed: 0,
      source: null,
      destination: null,
    };
    save.game.orders.trips = [trip];
    await reload(JSON.stringify(save));
    expect(m.orders.getTrips()[0].back).toBe(0);
  });
});

describe("the fields of a placed building", () => {
  type NumberKeys = {
    [K in keyof PlacedBuilding]-?: NonNullable<PlacedBuilding[K]> extends number
      ? K
      : never;
  }[keyof PlacedBuilding];

  // a new number field of PlacedBuilding is a type error here until it is
  // listed, and the test below then checks that it survives a save
  const NUMBER_KEYS: Record<NumberKeys, true> = {
    sequence: true,
    remainingWork: true,
    siteWood: true,
    remainingWood: true,
    siteConcrete: true,
    remainingConcrete: true,
    siteSteel: true,
    remainingSteel: true,
    plantOre: true,
    plantStone: true,
    workRate: true,
    originalPlan: true,
    sawmillWood: true,
    yard: true,
    maintenanceArrears: true,
    clearedSince: true,
    tile: true,
  };

  test("every number field that is exported is restored", () => {
    const center = { q: 3, r: 3 };
    const placed = finished("Farm", center);
    const keys = Object.keys(NUMBER_KEYS) as NumberKeys[];
    keys.forEach((key, index) => {
      placed[key] = 101 + index;
    });
    m.board.restoreBoard(JSON.parse(JSON.stringify(m.board.exportBoard())));
    const restored = m.board.getPlacedBuilding(center)!;
    keys.forEach((key, index) => {
      expect(restored[key], key).toBe(101 + index);
    });
  });
});
