import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { BuildingType } from "../../src/engine/gameDefinitions";
import type { HexCoordinates } from "../../src/engine/board";

// The city of weekCharacterization.test.ts, saved after 60 weeks and restored
// into freshly loaded modules.

// mulberry32
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Modules = {
  board: typeof import("../../src/engine/board");
  game: typeof import("../../src/game/game");
  saved: typeof import("../../src/stats/savedGame");
  statistics: typeof import("../../src/stats/statisticsStore");
  definitions: typeof import("../../src/engine/gameDefinitions");
};

let m: Modules;

async function load(seed: number): Promise<Modules> {
  vi.resetModules();
  vi.spyOn(Math, "random").mockImplementation(seededRandom(seed));
  return {
    board: await import("../../src/engine/board"),
    game: await import("../../src/game/game"),
    saved: await import("../../src/stats/savedGame"),
    statistics: await import("../../src/stats/statisticsStore"),
    definitions: await import("../../src/engine/gameDefinitions"),
  };
}

beforeEach(async () => {
  m = await load(20260101);
});

function place(type: BuildingType, coords: HexCoordinates) {
  if (!m.game.canBuild(type, coords)) {
    throw new Error(`cannot build ${type} at ${coords.q},${coords.r}`);
  }
  m.game.build(type, coords);
}

// the first free place for a building, searched ring by ring around the camp
function placeNear(type: BuildingType, from = 0) {
  for (let radius = from; radius < 14; radius++) {
    // 0 - radius: no negative zero for the first ring
    for (let q = 0 - radius; q <= radius; q++) {
      for (let r = 0 - radius; r <= radius; r++) {
        if (m.game.canBuild(type, { q, r })) {
          m.game.build(type, { q, r });
          return;
        }
      }
    }
  }
  throw new Error(`no place for ${type}`);
}

// a city with schools, daycares, care centers, bike workshops, a stadium and
// children of every age, so that every part of the save has content
function actRich(week: number) {
  const { game } = m;
  if (week === 0) {
    game.unlockAll();
    game.grantResources({ wood: 400, planks: 100, food: 400 });
    for (const type of [
      "Farm",
      "Farm",
      "SolarField",
      "SolarField",
      "WindTurbine",
      "AppartmentBuilding",
      "AppartmentBuilding",
      "AppartmentBuilding",
      "WoodenHouse",
      "CommunityGarden",
      "Playground",
      "School",
      "Daycare",
      "CareCenter",
      "BikeWorkshop",
      "Supermarket",
      "Cinema",
      "RetroArcade",
      "SportsField",
      "Stadium",
    ] as BuildingType[]) {
      placeNear(type);
    }
    game.finishConstruction();
    // solar panels over single fields: two finished, three ordered
    const farm = m.board
      .getPlacedBuildings()
      .find(({ building }) => building.type === "Farm")!;
    game.startExtension(farm, "FieldSolar", 0);
    game.startExtension(farm, "FieldSolar", 3);
    game.finishConstruction();
    game.startExtension(farm, "FieldSolar", 1);
    game.startExtension(farm, "FieldSolar", 2);
    game.startExtension(farm, "FieldSolar", 5);
    game.setPopulation(70);
    const residents = game.getResidents();
    const ages = [1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 70, 80, 90, 95];
    for (const [index, age] of ages.entries()) {
      game.setResidentAge(residents[index].id, age);
      if (age <= 16) {
        game.setParents(residents[index].id, [
          residents[20 + index].id,
          residents[40 + index].id,
        ]);
      }
    }
  }
  if (week === 20) {
    placeNear("WoodenHouse");
    placeNear("School");
  }
}

// a small city for the sample saves: buildings, an extension, construction
// sites, residents of all life stages
function actSample(week: number) {
  const { game } = m;
  if (week === 0) {
    game.unlockAll();
    game.grantResources({ wood: 300, planks: 40, food: 100 });
    for (const type of [
      "Farm",
      "SolarField",
      "WindTurbine",
      "AppartmentBuilding",
      "WoodenHouse",
      "Woodcutter",
      "WoodStorage",
      "Sawmill",
      "CommunityGarden",
      "School",
    ] as BuildingType[]) {
      placeNear(type);
    }
    game.finishConstruction();
    const farm = m.board
      .getPlacedBuildings()
      .find(({ building }) => building.type === "Farm")!;
    game.startExtension(farm, "FieldSolar", 0);
    game.finishConstruction();
    game.startExtension(farm, "FieldSolar", 1);
    game.setPopulation(12);
    const residents = game.getResidents();
    for (const [index, age] of [2, 7, 14, 70, 85].entries()) {
      game.setResidentAge(residents[index].id, age);
    }
  }
  if (week === 3) {
    placeNear("WoodenHouse");
    placeNear("Playground");
  }
  if (week === 6) {
    // far from the storage: its planks go on a trip
    placeNear("WoodenHouse", 9);
  }
}

let scenario: "start" | "rich" | "sample" = "start";

function act(week: number) {
  if (scenario === "sample") {
    actSample(week);
    return;
  }
  if (scenario === "rich") {
    actRich(week);
    return;
  }
  const { game, board } = m;
  switch (week) {
    case 0:
      game.unlockAll();
      game.grantResources({ wood: 200 });
      place("Farm", { q: -6, r: 2 });
      place("WoodenHouse", { q: 2, r: 0 });
      place("WoodenHouse", { q: 2, r: -2 });
      place("AppartmentBuilding", { q: -1, r: -1 });
      place("Woodcutter", { q: -1, r: 2 });
      place("WoodStorage", { q: -2, r: 2 });
      place("SolarField", { q: -2, r: -2 });
      place("WindTurbine", { q: -3, r: -2 });
      place("Sawmill", { q: 0, r: -3 });
      place("Sawmill", { q: 1, r: -4 });
      place("CommunityGarden", { q: 1, r: -1 });
      place("Playground", { q: 1, r: -2 });
      game.finishConstruction();
      game.grantResources({ food: 20 });
      game.setPopulation(14);
      for (const [index, { id }] of game.getResidents().slice(0, 5).entries()) {
        game.setResidentAge(id, 7 + index * 2);
      }
      place("School", { q: -2, r: 0 });
      place("AppartmentBuilding", { q: -3, r: 0 });
      break;
    case 30:
      place("WoodenHouse", { q: 3, r: -1 });
      break;
    case 50:
      game.demolish(board.getPlacedBuilding({ q: -6, r: 2 })!);
      break;
    case 70:
      game.demolish(board.getPlacedBuilding({ q: -2, r: -2 })!);
      game.demolish(board.getPlacedBuilding({ q: -3, r: -2 })!);
      break;
    default:
  }
}

// the tick of a week as the app runs it: the statistics watch it
function tick(week: number) {
  act(week);
  m.statistics.recordStatistics(m.game.calculateWeek());
}

function runWeeks(from: number, to: number) {
  for (let week = from; week < to; week++) {
    tick(week);
  }
}

const SAVE_WEEK = 60;
const TOTAL_WEEKS = 100;

// runs a city up to the save week, saves it, runs it on, then restores the save
// into modules that never ran a week and compares every week from there on
async function expectSameDevelopment(saveWeek: number, total: number) {
  // the uninterrupted run
  const expected: { state: unknown; residents: unknown }[] = [];
  runWeeks(0, saveWeek);
  const text = m.saved.createSave();
  const statistics = m.statistics.getStatistics();
  for (let week = saveWeek; week < total; week++) {
    tick(week);
    expected.push({
      state: m.game.getState(),
      residents: m.game.getResidents(),
    });
  }
  const finalStatistics = m.statistics.getStatistics();

  m = await load(1);
  const result = m.saved.restoreSave(text);
  expect(result).toEqual({
    status: "restored",
    week: saveWeek,
    population: expect.any(Number),
  });
  expect(m.statistics.getStatistics()).toEqual(statistics);
  for (let week = saveWeek; week < total; week++) {
    tick(week);
    const at = expected[week - saveWeek];
    expect(m.game.getState(), `state of week ${week}`).toEqual(at.state);
    expect(m.game.getResidents(), `residents of week ${week}`).toEqual(
      at.residents,
    );
  }
  expect(m.statistics.getStatistics()).toEqual(finalStatistics);
}

describe("a restored city", () => {
  test("develops exactly like the city that was never interrupted", async () => {
    await expectSameDevelopment(SAVE_WEEK, TOTAL_WEEKS);
  }, 120_000);

  test("with schools, daycares, care centers, workshops and a stadium", async () => {
    scenario = "rich";
    try {
      await expectSameDevelopment(40, 70);
      const { state } = {
        state: m.game.getState(),
      };
      // the city has what the save has to carry
      expect(state.schools.length).toBeGreaterThan(0);
      expect(m.saved.createSave()).toContain("bikeWorkshops");
    } finally {
      scenario = "start";
    }
  }, 180_000);

  test("a new game can be saved and restored", async () => {
    const { week, population } = m.game.getState();
    const text = m.saved.createSave();
    const state = m.game.getState();
    m = await load(5);
    expect(m.saved.restoreSave(text)).toEqual({
      status: "restored",
      week,
      population,
    });
    expect(m.game.getState().resources).toEqual(state.resources);
    expect(m.game.getState().weather).toEqual(state.weather);
  });

  test("keeps the homes of the housed and the unhoused without a home", async () => {
    runWeeks(0, 3);
    const { game } = m;
    game.setPopulation(game.getState().housing + game.getPopulation() + 20);
    const homes = game
      .getResidents()
      .map(({ id }) => [id, game.getHome(id)?.center] as const);
    expect(homes.some(([, home]) => home === undefined)).toBe(true);
    expect(homes.some(([, home]) => home !== undefined)).toBe(true);
    const text = m.saved.createSave();
    m = await load(9);
    expect(m.saved.restoreSave(text).status).toBe("restored");
    expect(
      m.game.getResidents().map(({ id }) => [id, m.game.getHome(id)?.center]),
    ).toEqual(homes);
  });

  test("the header is readable without the state", () => {
    runWeeks(0, 3);
    const save = JSON.parse(m.saved.createSave());
    expect(save).toMatchObject({
      version: m.saved.SAVE_VERSION,
      week: 3,
      population: m.game.getState().population,
      savedAt: expect.any(Number),
    });
    expect(Object.keys(save)).toEqual([
      "version",
      "week",
      "population",
      "savedAt",
      "game",
    ]);
  });
});

describe("a save from before the solar panels belonged to single fields", () => {
  type Legacy = {
    nextSequence: number;
    tiles: {
      type: string;
      sequence: number;
      center: number[];
      extensions?: string[];
      fields?: number[];
    }[];
    extensionSites: Record<string, unknown>[];
  };

  test("a finished whole-farm extension covers all fields, an order becomes one site per field", async () => {
    m.game.unlockAll();
    for (let farm = 0; farm < 3; farm++) {
      placeNear("Farm");
    }
    m.game.finishConstruction();
    const save = JSON.parse(m.saved.createSave());
    const board = save.game.board as Legacy;
    const [finished, ordered, bare] = board.tiles.filter(
      ({ type }) => type === "Farm",
    );
    // the structure from before: the extension of a finished farm is one entry
    // and an order is one site without a field
    finished.extensions = ["FieldSolar"];
    const site = (host: typeof ordered, extra: Record<string, unknown>) => ({
      type: "Farm",
      sequence: board.nextSequence++,
      center: host.center,
      host: host.sequence,
      extension: "FieldSolar",
      remainingWork: 100,
      workRate: 1,
      originalPlan: 100,
      ...extra,
    });
    board.extensionSites = [
      site(ordered, { siteWood: 3, remainingWood: 7, remainingSteel: 2 }),
      site(bare, { remainingWork: 100.5 }),
    ];
    const text = JSON.stringify(save);
    const legacySequence = board.extensionSites[0].sequence as number;
    const following = board.nextSequence;

    m = await load(7);
    expect(m.saved.restoreSave(text).status).toBe("restored");
    const farms = m.board
      .getPlacedBuildings()
      .filter(({ building }) => building.type === "Farm")
      .sort((a, b) => a.sequence - b.sequence);
    // finished on all fields
    const [done, orderedFarm, bareFarm] = farms;
    expect(done.extensions).toEqual(Array(6).fill("FieldSolar"));
    expect(done.fields).toEqual([0, 1, 2, 3, 4, 5]);
    // one site per field with the work and the material shared out
    const sites = m.board.getExtensionSites();
    const of = (farm: typeof done) => sites.filter((one) => one.host === farm);
    expect(of(orderedFarm).map(({ tile }) => tile)).toEqual([0, 1, 2, 3, 4, 5]);
    const sum = (farm: typeof done, key: "remainingWork" | "siteWood") =>
      of(farm).reduce((total, one) => total + (one[key] ?? 0), 0);
    expect(sum(orderedFarm, "remainingWork")).toBe(100);
    expect(sum(orderedFarm, "siteWood")).toBe(3);
    expect(of(orderedFarm).map(({ siteWood }) => siteWood)).toEqual([
      1, 1, 1, 0, 0, 0,
    ]);
    expect(of(orderedFarm).map(({ remainingWood }) => remainingWood)).toEqual([
      2, 1, 1, 1, 1, 1,
    ]);
    expect(of(orderedFarm).every(({ remainingSteel }) => !remainingSteel)).toBe(
      true,
    );
    expect(sum(bareFarm, "remainingWork")).toBeCloseTo(100.5);
    expect(of(bareFarm)).toHaveLength(6);
    expect(of(bareFarm)[0].siteWood).toBe(0);
    // every site has its own sequence; the first keeps the one of the order
    const sequences = sites.map(({ sequence }) => sequence);
    expect(new Set(sequences).size).toBe(12);
    expect(of(orderedFarm)[0].sequence).toBe(legacySequence);
    expect(Math.max(...sequences)).toBeGreaterThanOrEqual(following);
    expect(bare.extensions).toBeUndefined();
    // the city runs on
    for (let week = 0; week < 5; week++) {
      expect(() => m.game.calculateWeek()).not.toThrow();
    }
    expect(m.saved.restoreSave(m.saved.createSave()).status).toBe("restored");
  });
});

describe("a save that is not readable", () => {
  // the parsed save, edited without types
  type Json = { [key: string]: unknown } & {
    game: {
      board: { tiles: { type: string }[] };
      statistics: { history: unknown };
    };
    version: number;
  };
  function change(edit: (save: Json) => void): string {
    const save = JSON.parse(m.saved.createSave());
    edit(save);
    return JSON.stringify(save);
  }

  function unchanged(text: string, expectedResult: object) {
    const { game, statistics, board, saved } = m;
    const state = game.getState();
    const stats = statistics.getStatistics();
    const buildings = board.getPlacedBuildings().length;
    expect(saved.restoreSave(text)).toMatchObject(expectedResult);
    expect(game.getState()).toEqual(state);
    expect(statistics.getStatistics()).toEqual(stats);
    expect(board.getPlacedBuildings().length).toBe(buildings);
  }

  beforeEach(() => {
    runWeeks(0, 5);
  });

  test("another version", () => {
    unchanged(
      change((save) => {
        save.version = m.saved.SAVE_VERSION + 1;
      }),
      { status: "unreadable", week: 5, population: expect.any(Number) },
    );
  });

  test("broken JSON", () => {
    unchanged("{ not json", { status: "unreadable" });
  });

  test("JSON that is no save", () => {
    unchanged("null", { status: "unreadable" });
  });

  test("an unknown building type", () => {
    unchanged(
      change((save) => {
        save.game.board.tiles[0].type = "Spaceport";
      }),
      { status: "unreadable", week: 5, population: expect.any(Number) },
    );
  });

  test("a version without the header", () => {
    unchanged(JSON.stringify({ version: 0 }), {
      status: "unreadable",
      reason: "version 0, expected 3",
    });
  });

  test("impossible data in a part that follows the board", () => {
    const { game } = m;
    const resources = game.getState().resources;
    const week = game.getState().week;
    const result = m.saved.restoreSave(
      change((save) => {
        save.game.statistics.history = 5;
      }),
    );
    expect(result).toMatchObject({ status: "unreadable", week: 5 });
    expect(game.getState().resources).toEqual(resources);
    expect(game.getState().week).toBe(week);
    // the game runs on
    tick(5);
    expect(game.getState().week).toBe(6);
  });

  test("a save without a game", () => {
    unchanged(JSON.stringify({ version: 1, week: 1 }), {
      status: "unreadable",
      week: 1,
    });
  });
});

describe("the size of a save", () => {
  test("a city with 100,000 residents in homes needs at most 4,500,000 characters", () => {
    const { board, game, definitions, saved } = m;
    const home = {
      ...definitions.BuildingDefinition.AppartmentBuilding,
      resident: 20_000,
    };
    for (let i = 0; i < 6; i++) {
      board.placeBuilding({ q: 2 + i, r: 0 }, home);
    }
    game.setPopulation(100_000);
    expect(game.getState().population).toBe(100_000);
    expect(game.getHome(game.getResidents()[99_999].id)).toBeDefined();
    const text = saved.createSave();
    expect(text.length).toBeLessThanOrEqual(4_500_000);
  }, 60_000);
});

// keys and types of a value without the values; the elements of a list are
// merged into one structure
type Shape = string | Shape[] | { [key: string]: Shape };

function merge(a: Shape | undefined, b: Shape): Shape {
  if (a === undefined || JSON.stringify(a) === JSON.stringify(b)) return b;
  if (typeof a === "object" && typeof b === "object") {
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === 0 ? b : a;
    }
    if (!Array.isArray(a) && !Array.isArray(b)) {
      const merged: { [key: string]: Shape } = { ...a };
      for (const [key, value] of Object.entries(b)) {
        merged[key] = merge(merged[key], value);
      }
      return merged;
    }
  }
  const names = (shape: Shape) =>
    typeof shape === "string" ? shape.split("|") : [JSON.stringify(shape)];
  return [...new Set([...names(a), ...names(b)])].sort().join("|");
}

function shapeOf(value: unknown): Shape {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    const merged = value
      .map(shapeOf)
      .reduce<Shape | undefined>(merge, undefined);
    return merged === undefined ? [] : [merged];
  }
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as object)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, shapeOf(item)]),
    );
  }
  return typeof value;
}

describe("the structure of the save", () => {
  test("is the one committed for SAVE_VERSION", () => {
    // the city with the most content: schools, daycares, a stadium ...
    scenario = "rich";
    runWeeks(0, 40);
    scenario = "start";
    const save = JSON.parse(m.saved.createSave());
    const file = new URL(
      `./saveStructure/version-${m.saved.SAVE_VERSION}.json`,
      import.meta.url,
    );
    const structure = `${JSON.stringify(shapeOf({ ...save, savedAt: 0 }), null, 2)}\n`;
    // a version without a file gets one written (and has to commit it)
    const exists = existsSync(file);
    if (!exists) {
      mkdirSync(new URL(".", file), { recursive: true });
      writeFileSync(file, structure);
    }
    expect(
      exists,
      `wrote ${file.pathname} for the new SAVE_VERSION: commit it`,
    ).toBe(true);
    // compared as data: prettier formats the committed file
    expect(
      JSON.parse(structure),
      "The structure of the save changed. Compatible (the current code still " +
        "opens every older save of this version, missing data gets a " +
        "default): update test/stats/saveStructure/version-<SAVE_VERSION>.json " +
        "and commit one more sample test/stats/saves/version-<SAVE_VERSION>-<k>.json; " +
        "the older samples stay. Breaking (no sensible default, or data was " +
        "removed, renamed or changed its type): raise SAVE_VERSION in " +
        "src/stats/savedGame.ts and commit a new structure file and a first " +
        "sample. A missing file is written by this test.",
    ).toEqual(JSON.parse(readFileSync(file, "utf8")));
  }, 120_000);
});

describe("the sample saves", () => {
  const dir = new URL("./saves/", import.meta.url);
  const prefix = () => `version-${m.saved.SAVE_VERSION}-`;
  const samples = () =>
    existsSync(dir)
      ? readdirSync(dir).filter(
          (name) => name.startsWith(prefix()) && name.endsWith(".json"),
        )
      : [];

  test("a sample of the current version is committed", async () => {
    const written = samples().length > 0;
    if (!written) {
      scenario = "sample";
      runWeeks(0, 10);
      // goods on their way: go on until a trip is under way
      const orders = await import("../../src/engine/orders");
      let week = 10;
      while (orders.getTrips().length === 0 && week < 40) {
        tick(week++);
      }
      scenario = "start";
      expect(
        orders.getTrips().length,
        "goods are on their way",
      ).toBeGreaterThan(0);
      const save = JSON.parse(m.saved.createSave());
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        new URL(`${prefix()}1.json`, dir),
        JSON.stringify({ ...save, savedAt: 0 }),
      );
    }
    expect(
      written,
      `wrote test/stats/saves/${prefix()}1.json for the new SAVE_VERSION: commit it`,
    ).toBe(true);
  }, 60_000);

  test("every sample is restored and the city runs 4 more weeks", async () => {
    const names = samples();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const text = readFileSync(new URL(name, dir), "utf8");
      // the board alone (every forest tile) takes about 300 KB
      expect(text.length, `${name} is a small city`).toBeLessThan(500_000);
      m = await load(3);
      const advice =
        `The sample ${name} cannot be restored or run any more: give the ` +
        "missing data a default, or raise SAVE_VERSION if that is impossible.";
      let week = 0;
      try {
        const result = m.saved.restoreSave(text);
        expect(result.status, JSON.stringify(result)).toBe("restored");
        week = m.game.getState().week;
        for (let i = 0; i < 4; i++) {
          m.statistics.recordStatistics(m.game.calculateWeek());
        }
      } catch (error) {
        throw new Error(`${advice} (${(error as Error).message})`);
      }
      expect(m.game.getState().week, advice).toBe(week + 4);
    }
  }, 60_000);
});
