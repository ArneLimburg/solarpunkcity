import { beforeEach, describe, expect, test, vi } from "vitest";

type BoardModule = typeof import("../../src/engine/board");
type DefinitionsModule = typeof import("../../src/engine/gameDefinitions");

let board: BoardModule;
let definitions: DefinitionsModule;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  definitions = await import("../../src/engine/gameDefinitions");
});

function rowLength(r: number): number {
  let count = 0;
  const { qMin, qMax } = board.getBoardBounds();
  for (let q = qMin; q <= qMax; q++) {
    if (board.isOnBoard({ q, r })) {
      count++;
    }
  }
  return count;
}

describe("board bounds", () => {
  test("the start bounds accept exactly the 2,791 tiles of the hex board", () => {
    expect(board.getBoardBounds()).toEqual({
      qMin: -30,
      qMax: 30,
      sMin: -30,
      sMax: 30,
    });
    let count = 0;
    for (let q = -40; q <= 40; q++) {
      for (let r = -40; r <= 40; r++) {
        const onHexBoard =
          Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 30;
        expect(board.isOnBoard({ q, r })).toBe(onHexBoard);
        if (onHexBoard) {
          count++;
        }
      }
    }
    expect(count).toBe(2791);
    expect(board.getExpansions()).toBe(0);
  });

  test("one growth step adds 610 forest tiles and makes every row 10 longer", () => {
    const rows = new Map<number, number>();
    for (let r = -30; r <= 30; r++) {
      rows.set(r, rowLength(r));
    }
    const before = board.getTileBuildings(0).length;
    const version = board.getBoardVersion();
    board.expandBoard();
    expect(board.getExpansions()).toBe(1);
    expect(board.getBoardBounds()).toEqual({
      qMin: -35,
      qMax: 35,
      sMin: -35,
      sMax: 35,
    });
    expect(board.getBoardVersion()).toBeGreaterThan(version);
    expect(board.getTileBuildings(0).length - before).toBe(610);
    for (let r = -30; r <= 30; r++) {
      expect(rowLength(r)).toBe(rows.get(r)! + 10);
    }
    expect(board.isOnBoard({ q: 0, r: -31 })).toBe(false);
    expect(board.isOnBoard({ q: 0, r: 31 })).toBe(false);
    const river = board
      .getRiverCourse(30)
      .filter((tile) => board.getBuilding(tile) !== undefined);
    expect(river).toHaveLength(61);
    for (let r = -30; r <= 30; r++) {
      let rivers = 0;
      for (let q = -40; q <= 40; q++) {
        if (
          board.getBuilding({ q, r }) === definitions.BuildingDefinition.River
        ) {
          rivers++;
        }
      }
      expect(rivers).toBe(1);
    }
    const newTile = { q: -35, r: 0 };
    expect(board.getBuilding(newTile)).toBe(
      definitions.BuildingDefinition.Forest,
    );
    expect(board.getPlacedBuilding(newTile)!.cutWeeks).toBeUndefined();
  });

  test("the ecology averages over the larger board", () => {
    const average = () => {
      const tileBuildings = board.getTileBuildings(0);
      return (
        tileBuildings.reduce((sum, b) => sum + b.ecology, 0) /
        tileBuildings.length
      );
    };
    board.placeBuilding({ q: 2, r: 2 }, definitions.BuildingDefinition.Farm);
    const small = average();
    board.expandBoard();
    expect(board.getTileBuildings(0)).toHaveLength(2791 + 610);
    expect(average()).toBeGreaterThan(small);
  });

  test("a building can be placed on a tile that exists after a growth step", () => {
    const tile = { q: 33, r: -30 };
    expect(board.isOnBoard(tile)).toBe(false);
    board.expandBoard();
    expect(board.isOnBoard(tile)).toBe(true);
    board.placeBuilding(tile, definitions.BuildingDefinition.Farm);
    expect(board.getBuilding(tile)).toBe(definitions.BuildingDefinition.Farm);
  });
});

describe("growth trigger", () => {
  test("no growth below 25 %, growth at exactly 25 %", () => {
    expect(board.shouldExpand(99, 400, 0, 10)).toBe(false);
    expect(board.shouldExpand(100, 400, 0, 10)).toBe(true);
  });

  test("none once the limit is reached", () => {
    expect(board.shouldExpand(400, 400, 9, 10)).toBe(true);
    expect(board.shouldExpand(400, 400, 10, 10)).toBe(false);
    expect(board.shouldExpand(400, 400, 0, 0)).toBe(false);
  });

  test("the board grows at most 40 steps by default", () => {
    expect(board.MAX_EXPANSIONS).toBe(40);
    expect(board.shouldExpand(400, 400, 39)).toBe(true);
    expect(board.shouldExpand(400, 400, 40)).toBe(false);
    expect(board.expandBoardIfNeeded()).toBe(false);
    expect(board.getExpansions()).toBe(0);
  });

  test("at most one step per tick", () => {
    // the camp is the only built tile: 1 of 2,791 is far below 25 %
    expect(board.expandBoardIfNeeded(5)).toBe(false);
    for (let q = -5; q <= 5; q++) {
      for (let r = -5; r <= 5; r++) {
        if (
          board.isOnBoard({ q, r }) &&
          board.getBuilding({ q, r }) === definitions.BuildingDefinition.Forest
        ) {
          board.setBuilding({ q, r }, definitions.BuildingDefinition.Farm);
        }
      }
    }
    let built = board.getBuiltTiles().length;
    for (let q = -30; q <= 30; q++) {
      for (let r = -30; r <= 30; r++) {
        if (
          board.isOnBoard({ q, r }) &&
          board.getBuilding({ q, r }) ===
            definitions.BuildingDefinition.Forest &&
          built < 0.25 * 2791
        ) {
          board.setBuilding({ q, r }, definitions.BuildingDefinition.Farm);
          built++;
        }
      }
    }
    expect(board.expandBoardIfNeeded(5)).toBe(true);
    expect(board.getExpansions()).toBe(1);
    // the larger board dilutes the share below 25 % again
    expect(board.expandBoardIfNeeded(5)).toBe(false);
    expect(board.getExpansions()).toBe(1);
  });
});
