import { beforeEach, expect, test, vi } from "vitest";
import type { TileEcology } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let stands: typeof import("../../src/engine/forestStands");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  stands = await import("../../src/engine/forestStands");
  definitions = await import("../../src/engine/gameDefinitions");
});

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

const sumOf = (tiles: TileEcology[]) =>
  tiles.reduce((total, { ecology }) => total + ecology, 0);

function expectKeptEqualsFull(week: number) {
  const full = board.getTileEcologies(week);
  const kept = board.getEcologyTotals(week);
  expect(kept.tiles).toBe(full.length);
  expect(kept.sum).toBeCloseTo(sumOf(full), 9);
  const counts = new Map<string, number>();
  for (const { type } of full) {
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  expect(board.getTileCounts()).toEqual(counts);
  expect(board.getBuiltTileCount()).toBe(board.getBuiltTiles().length);
}

test("after 100 weeks of building, clearing, harvesting, regrowth and growth the kept values equal a full calculation", () => {
  const random = seededRandom(7);
  const { WoodenHouse, ClearedLand, Forest } = definitions.BuildingDefinition;
  const pick = () => {
    const { qMin, qMax } = board.getBoardBounds();
    for (;;) {
      const tile = {
        q: qMin + Math.floor(random() * (qMax - qMin + 1)),
        r: Math.floor(random() * 61) - 30,
      };
      if (board.isOnBoard(tile)) {
        return tile;
      }
    }
  };
  let previous = board.getTileEcologies(0);
  for (let week = 1; week <= 100; week++) {
    for (let i = 0; i < 6; i++) {
      const tile = pick();
      const choice = random();
      if (choice < 0.25) {
        board.placeBuilding(tile, WoodenHouse, 3);
      } else if (choice < 0.4) {
        board.setBuilding(tile, ClearedLand, { clearedSince: week });
      } else if (choice < 0.5) {
        board.setBuilding(tile, Forest);
      } else if (choice < 0.9) {
        const placed = board.getPlacedBuilding(tile)!;
        if (placed.building === Forest) {
          stands.cutStands(placed, week, 1 + Math.floor(random() * 3));
        }
      } else {
        board.placeBuilding(tile, WoodenHouse);
      }
    }
    for (const site of board.getConstructionSites()) {
      board.workOnSite(site, 2);
    }
    board.completeSites();
    board.regrowClearedLand(week);
    if (week % 25 === 0) {
      board.expandBoard();
    }
    expectKeptEqualsFull(week);

    const now = board.getTileEcologies(week);
    const changes = board.takeEcologyChanges(week);
    expect(changes.tiles).toBe(now.length);
    expect(changes.closingSum).toBeCloseTo(sumOf(now), 9);
    const known = new Map(previous.map((tile) => [tile.location, tile]));
    expect(changes.openingSum).toBeCloseTo(
      sumOf(now.map((tile) => known.get(tile.location) ?? tile)),
      9,
    );
    const reported = new Map(
      changes.changes.map((change) => [change.after.location, change]),
    );
    for (const after of now) {
      const before = known.get(after.location);
      if (before && JSON.stringify(before) !== JSON.stringify(after)) {
        expect(reported.get(after.location)).toEqual({ before, after });
      }
    }
    previous = now;
  }
  expect(board.getExpansions()).toBe(4);
});

test("the kept values grow the board like the full calculation", () => {
  const { WoodenHouse } = definitions.BuildingDefinition;
  expect(board.expandBoardIfNeeded()).toBe(false);
  const total = board.getTileEcologies(0).length;
  const tiles = board.getFootprint({ q: 0, r: 5 }, 20);
  let built = 0;
  for (const tile of tiles) {
    if (built < 0.25 * total && board.getBuilding(tile)?.type === "Forest") {
      board.setBuilding(tile, WoodenHouse);
      built++;
    }
  }
  expect(board.getBuiltTileCount()).toBe(board.getBuiltTiles().length);
  expect(board.expandBoardIfNeeded()).toBe(true);
  expect(board.getExpansions()).toBe(1);
});

test("a week without changes looks at no forest tile", () => {
  board.regrowClearedLand(1);
  board.takeEcologyChanges(1);
  const looked = board.getTilesLooked();
  board.regrowClearedLand(2);
  board.getEcologyTotals(2);
  board.completeSites();
  expect(board.takeEcologyChanges(2).changes).toEqual([]);
  expect(board.getTilesLooked()).toBe(looked);
});

test("only the stands that grow up and the cut ones are looked at", () => {
  const tile = { q: -20, r: 5 };
  stands.cutStands(board.getPlacedBuilding(tile)!, 1, 2);
  board.getEcologyTotals(1);
  const looked = board.getTilesLooked();
  board.getEcologyTotals(1 + stands.REGROWTH_WEEKS);
  expect(board.getTilesLooked()).toBe(looked + 1);
  board.getEcologyTotals(2 + stands.REGROWTH_WEEKS);
  expect(board.getTilesLooked()).toBe(looked + 1);
});

test("a tile off the board does not count", () => {
  const sea = { q: 0, r: 40 };
  board.placeBuilding(sea, definitions.BuildingDefinition.WoodenHouse);
  board.clearTile(sea);
  expect(board.getTileCounts().get("WoodenHouse")).toBeUndefined();
  expectKeptEqualsFull(0);
});

test("the baseline of the save is the board at the end of the last week", () => {
  const { WoodenHouse } = definitions.BuildingDefinition;
  const before = board.getTileEcologies(0);
  board.setBuilding({ q: -20, r: 5 }, WoodenHouse);
  expect(board.exportEcologyBaseline(0)).toEqual(before);
  // a tile that the board gained since is not part of the baseline
  board.expandBoard();
  expect(board.exportEcologyBaseline(0)).toEqual(before);
  board.restoreEcologyBaseline(
    [
      ...before,
      { location: "999,999", type: "Forest", ecology: 1, site: false },
    ],
    0,
  );
  const { changes } = board.takeEcologyChanges(0);
  expect(changes.map(({ after }) => after.location)).toContain("-20,5");
  expect(board.exportEcologyBaseline(0)).toEqual(board.getTileEcologies(0));
});
