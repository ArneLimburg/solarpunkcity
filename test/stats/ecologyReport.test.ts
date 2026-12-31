import { beforeEach, expect, test, vi } from "vitest";
import type { TileEcology } from "../../src/engine/board";
import {
  buildEcologyReport,
  type EcologyReport,
} from "../../src/stats/statistics";

const tile = (
  location: string,
  type: TileEcology["type"],
  ecology: number,
  site = false,
): TileEcology => ({ location, type, ecology, site });

const forest = (location: string, ecology = 1) =>
  tile(location, "Forest", ecology);

const sum = (report: EcologyReport) =>
  report.sources.reduce((total, { points }) => total + points, 0);

// tiles of `after` that are not in `before` are new and count as unchanged
function report(before: TileEcology[], after: TileEcology[]) {
  const known = new Map(before.map((start) => [start.location, start]));
  const total = (tiles: TileEcology[]) =>
    tiles.reduce((sum, { ecology }) => sum + ecology, 0);
  return buildEcologyReport({
    week: 1,
    changes: after.flatMap((end) =>
      known.has(end.location)
        ? [{ before: known.get(end.location)!, after: end }]
        : [],
    ),
    tiles: after.length,
    openingSum: total(after.map((end) => known.get(end.location) ?? end)),
    closingSum: total(after),
    forestEcology: 1,
  });
}

test("a week without changes has no sources", () => {
  const board = [forest("0,0"), forest("1,0")];
  expect(report(board, board)).toEqual({
    week: 1,
    opening: 100,
    closing: 100,
    change: 0,
    sources: [],
  });
});

test("tiles gained by a board expansion count as unchanged", () => {
  const before = [forest("0,0")];
  const after = [forest("0,0"), forest("1,0")];
  expect(report(before, after)).toEqual({
    week: 1,
    opening: 100,
    closing: 100,
    change: 0,
    sources: [],
  });
});

test("clearing a forest tile and completing a building are separate sources", () => {
  const before = [
    forest("0,0"),
    forest("1,0"),
    forest("2,0"),
    tile("3,0", "WoodenHouse", 0, true),
  ];
  const after = [
    tile("0,0", "WoodenHouse", 0, true), // cleared for a site
    forest("1,0"),
    forest("2,0"),
    tile("3,0", "WoodenHouse", 0.5), // completed
  ];
  const result = report(before, after);
  expect(result.sources.map(({ kind }) => kind).sort()).toEqual([
    "completed",
    "forestCleared",
  ]);
  const cleared = result.sources.find(({ kind }) => kind === "forestCleared")!;
  const completed = result.sources.find(({ kind }) => kind === "completed")!;
  expect(cleared).toMatchObject({ tiles: 1, ecologyPerTile: 1, points: -25 });
  expect(completed).toMatchObject({
    type: "WoodenHouse",
    tiles: 1,
    ecologyPerTile: 0.5,
    points: 12.5,
  });
  expect(sum(result)).toBeCloseTo(result.change, 9);
  expect(result.opening).toBe(75);
  expect(result.closing).toBe(62.5);
});

test("removed buildings, regrowth and changing stands add up to the change", () => {
  const before = [
    tile("0,0", "WoodenHouse", 0.5),
    tile("1,0", "ClearedLand", 0.3),
    forest("2,0", 0.5),
    forest("3,0"),
  ];
  const after = [
    tile("0,0", "ClearedLand", 0.3), // demolished
    forest("1,0", 0.5), // regrown
    forest("2,0", 1), // stands matured
    forest("3,0", 0.5), // stands cut
  ];
  const result = report(before, after);
  const removed = result.sources.find(({ kind }) => kind === "removed")!;
  expect(removed).toMatchObject({ type: "WoodenHouse", tiles: 1 });
  expect(removed.points).toBeCloseTo(-5, 9);
  const growth = result.sources.find(({ kind }) => kind === "forestGrowth")!;
  expect(growth.tiles).toBe(3);
  expect(result.sources.map(({ kind }) => kind)).not.toContain("completed");
  expect(sum(result)).toBeCloseTo(result.change, 9);
});

test("a forest tile that becomes cleared land reports the ecology it keeps", () => {
  const result = report(
    [forest("0,0"), forest("1,0")],
    [tile("0,0", "ClearedLand", 0.3), forest("1,0")],
  );
  expect(result.sources).toHaveLength(1);
  expect(result.sources[0].kind).toBe("forestCleared");
  expect(result.sources[0].points).toBeCloseTo(-35, 9);
  expect(sum(result)).toBeCloseTo(result.change, 9);
});

test("a finished building replaced by a site reports its removal", () => {
  const result = report(
    [tile("0,0", "WoodenHouse", 0.5), forest("1,0")],
    [tile("0,0", "WoodenHouse", 0, true), forest("1,0")],
  );
  expect(result.sources).toHaveLength(1);
  expect(result.sources[0]).toMatchObject({ kind: "removed", points: -25 });
  expect(sum(result)).toBeCloseTo(result.change, 9);
});

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

test("the weekly report starts without one and explains clearing and completing", () => {
  expect(game.getState().ecologyReport).toBeUndefined();
  board.placeBuilding(
    { q: 8, r: 0 },
    definitions.BuildingDefinition.WoodenHouse,
    5,
  );
  const first = game.calculateWeek().ecologyReport!;
  expect(first.week).toBe(1);
  const kinds = first.sources.map(({ kind }) => kind);
  expect(kinds).toContain("forestCleared");
  expect(kinds).not.toContain("completed");
  expect(first.closing).toBeLessThan(first.opening);
  expect(sum(first)).toBeCloseTo(first.change, 6);

  game.finishConstruction();
  const second = game.calculateWeek().ecologyReport!;
  expect(second.opening).toBe(first.closing);
  const completed = second.sources.find(({ kind }) => kind === "completed")!;
  expect(completed.type).toBe("WoodenHouse");
  expect(sum(second)).toBeCloseTo(second.change, 6);
});

test("the recorded satisfaction contributions plus 50 equal the recorded satisfaction", async () => {
  const store = await import("../../src/stats/statisticsStore");
  game.setPopulation(4);
  for (let week = 0; week < 3; week++) {
    store.recordStatistics(game.calculateWeek());
  }
  const { satisfactionReports } = store.getStatistics();
  expect(satisfactionReports).toHaveLength(3);
  for (const { satisfaction, factors } of satisfactionReports) {
    const total = factors.reduce((s, { contribution }) => s + contribution, 0);
    expect(50 + total).toBeCloseTo(satisfaction, 6);
  }
});
