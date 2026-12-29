import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";
import { getWeather } from "../../src/engine/weather";

// counts the distance checks of the power networks
vi.mock("../../src/engine/hexGeometry", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/engine/hexGeometry")>();
  return { ...actual, hexDistance: vi.fn(actual.hexDistance) };
});

// Math.random() = 0.5 gives the game seed 2 ** 31
const SEED = 2 ** 31;

let areas: typeof import("../../src/engine/areas");
let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let achievements: typeof import("../../src/engine/achievements");
let power: typeof import("../../src/engine/powerNetwork");
let geometry: typeof import("../../src/engine/hexGeometry");

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  areas = await import("../../src/engine/areas");
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  achievements = await import("../../src/engine/achievements");
  power = await import("../../src/engine/powerNetwork");
  geometry = await import("../../src/engine/hexGeometry");
});

const def = (type: import("../../src/engine/gameDefinitions").BuildingType) =>
  definitions.BuildingDefinition[type];
const at = (q: number, r: number): HexCoordinates => ({ q, r });
const turbine = (tile: HexCoordinates) =>
  board.placeBuilding(tile, def("OffshoreWindTurbine"));
const pylon = (tile: HexCoordinates) => board.placeBuilding(tile, def("Pylon"));
const findWeek = (matches: (week: number) => boolean) =>
  Array.from({ length: 2000 }, (_, week) => week).find(matches)!;

// a column of the start board whose tiles 10 and 11 rows behind the edge row
// (r = 30) and the tiles 5 further are sea
function seaColumn(): number {
  const isSea = (q: number, r: number) => areas.getArea(at(q, r)) === "sea";
  const q = Array.from({ length: 31 }, (_, i) => i - 15).find(
    (candidate) =>
      [40, 41, 45, 46].every((r) => isSea(candidate, r)) && candidate !== 0,
  );
  expect(q).toBeDefined();
  return q!;
}

test("the offshore wind turbine is unlocked by concrete and steel", () => {
  const start = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.isUnlocked("OffshoreWindTurbine", start)).toBe(false);
  expect(
    [
      ...(achievements.getLockReason("OffshoreWindTurbine", start) ?? []),
    ].sort(),
  ).toEqual(["concrete", "steel"]);
  expect(
    achievements.isUnlocked(
      "OffshoreWindTurbine",
      new Set([...start, "concrete"]),
    ),
  ).toBe(false);
  expect(
    achievements.isUnlocked(
      "OffshoreWindTurbine",
      new Set([...start, "concrete", "steel"]),
    ),
  ).toBe(true);
});

test("it is built at sea only", () => {
  const q = seaColumn();
  expect(game.canPlace("OffshoreWindTurbine", at(q, 40))).toBe(true);
  expect(game.canPlace("OffshoreWindTurbine", at(0, 0))).toBe(false);
  expect(game.canPlace("OffshoreWindTurbine", at(0, 30))).toBe(false);
  expect(game.canPlace("LargeWindTurbine", at(q, 40))).toBe(false);
  game.unlockAll();
  game.grantResources({ concrete: 400, steel: 400 });
  expect(game.canBuild("OffshoreWindTurbine", at(q, 40))).toBe(true);
  expect(game.canBuild("OffshoreWindTurbine", at(0, 0))).toBe(false);
});

test("two turbines must be 4 tiles apart, sites included", () => {
  const q = seaColumn();
  turbine(at(q, 40));
  expect(game.canPlace("OffshoreWindTurbine", at(q, 43))).toBe(false);
  expect(game.canPlace("OffshoreWindTurbine", at(q, 44))).toBe(true);
});

test("a construction site of a turbine keeps the distance too", () => {
  const q = seaColumn();
  board.placeBuilding(at(q, 41), def("OffshoreWindTurbine"), 10);
  expect(game.canPlace("OffshoreWindTurbine", at(q, 44))).toBe(false);
  expect(game.canPlace("OffshoreWindTurbine", at(q, 45))).toBe(true);
});

test("the output follows the wind and counts as wind", () => {
  const week = findWeek((w) => getWeather(SEED, w).type === "Windy");
  const { wind } = getWeather(SEED, week);
  expect(wind).toBeGreaterThan(0);
  turbine(at(seaColumn(), 40));
  const result = game.distributeEnergy(week);
  expect(result.produced).toBeCloseTo(950 * wind, 3);
  expect(result.sources.wind).toBeCloseTo(950 * wind, 3);
  expect(result.sources.other).toBe(0);
});

test.each(["Fog", "Storm"] as const)("it produces nothing in %s", (type) => {
  const week = findWeek((w) => getWeather(SEED, w).type === type);
  turbine(at(seaColumn(), 40));
  expect(game.distributeEnergy(week).produced).toBe(0);
});

// a pylon at the edge row, a sawmill next to it, a first turbine `first` rows
// behind the edge row and a second one `gap` rows behind the first
function chain(first: number, gap: number) {
  const q = seaColumn();
  pylon(at(q, 30));
  board.placeBuilding(at(q - 1, 30), def("Sawmill"));
  const sawmill = board.getPlacedBuilding(at(q - 1, 30))!;
  sawmill.sawmillWood = 4;
  turbine(at(q, 30 + first));
  turbine(at(q, 30 + first + gap));
  return { q, first, gap, sawmill };
}

test("a chain of turbines at 5 tiles supplies a sawmill through a pylon 10 tiles from the first", () => {
  const { q, sawmill } = chain(10, 5);
  expect(power.inSameNetwork(at(q, 40), at(q, 45))).toBe(true);
  expect(power.inSameNetwork(at(q, 45), at(q - 1, 30))).toBe(true);
  expect(game.distributeEnergy().unpowered.has(sawmill)).toBe(false);
});

test("turbines 6 tiles apart are not connected", () => {
  const { q } = chain(10, 6);
  expect(power.inSameNetwork(at(q, 40), at(q - 1, 30))).toBe(true);
  expect(power.inSameNetwork(at(q, 40), at(q, 46))).toBe(false);
  expect(power.inSameNetwork(at(q, 46), at(q - 1, 30))).toBe(false);
});

test("a pylon 11 tiles from the first turbine is not connected and the sawmill stays dark", () => {
  const { q, sawmill } = chain(11, 5);
  expect(power.inSameNetwork(at(q, 41), at(q, 46))).toBe(true);
  expect(power.inSameNetwork(at(q, 41), at(q - 1, 30))).toBe(false);
  expect(power.inSameNetwork(at(q, 46), at(q - 1, 30))).toBe(false);
  expect(game.distributeEnergy().unpowered.has(sawmill)).toBe(true);
});

test("a turbine under construction is not connected", () => {
  const q = seaColumn();
  pylon(at(q, 30));
  board.placeBuilding(at(q, 40), def("OffshoreWindTurbine"), 10);
  expect(power.inSameNetwork(at(q, 40), at(q, 30))).toBe(false);
});

test("a turbine is connected to land only through a pylon, not through other turbines", () => {
  const q = seaColumn();
  expect(game.isConnectedToLand(at(q, 40))).toBe(false); // nothing there
  turbine(at(q, 40));
  turbine(at(q, 45));
  expect(game.isConnectedToLand(at(q, 40))).toBe(false);
  expect(game.isConnectedToLand(at(q, 45))).toBe(false);
  pylon(at(q, 30));
  expect(game.isConnectedToLand(at(q, 40))).toBe(true);
  expect(game.isConnectedToLand(at(q, 45))).toBe(true);
});

test("on the start board a first turbine can reach a pylon on the sea edge row", () => {
  const sea = Array.from({ length: 60 }, (_, i) => i - 30)
    .flatMap((q) => Array.from({ length: 20 }, (_, i) => at(q, 31 + i)))
    .filter((tile) => areas.getArea(tile) === "sea");
  const first = sea.reduce((a, b) => (b.r < a.r ? b : a));
  const edgeTile = Array.from({ length: 61 }, (_, i) => at(i - 30, 30)).find(
    (tile) => board.isOnBoard(tile) && geometry.hexDistance(tile, first) <= 10,
  );
  expect(edgeTile).toBeDefined();
  pylon(edgeTile!);
  turbine(first);
  expect(power.inSameNetwork(first, edgeTile!)).toBe(true);
});

test("the networks of 1,000 turbines do not compare every pair", () => {
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < 25; j++) {
      turbine(at(i * 6, 40 + j * 6));
    }
  }
  pylon(at(0, 30));
  vi.mocked(geometry.hexDistance).mockClear();
  const { networks } = power.getPowerNetworks();
  // 1,000 turbines 6 tiles apart, none connected to another, one with the
  // pylon, and the settlers' camp
  expect(networks).toHaveLength(1001);
  expect(vi.mocked(geometry.hexDistance).mock.calls.length).toBeLessThan(
    20_000,
  );
});

test("turbines without a connection to land help nobody", () => {
  const q = seaColumn();
  turbine(at(q, 40));
  board.placeBuilding(at(q, 12), def("Sawmill"));
  const sawmill = board.getPlacedBuilding(at(q, 12))!;
  sawmill.sawmillWood = 4;
  const result = game.distributeEnergy();
  expect(result.produced).toBeGreaterThan(0);
  expect(result.unpowered.has(sawmill)).toBe(true);
});
