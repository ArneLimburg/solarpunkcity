import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Area } from "../../src/engine/areas";
import type { HexCoordinates } from "../../src/engine/board";
import { emptyResources } from "../../src/engine/resources";
import { hexToPixel, tileKey } from "../../src/engine/hexGeometry";

let areas: typeof import("../../src/engine/areas");
let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let edgeNetwork: typeof import("../../src/engine/edgeNetwork");
let stepDistance: typeof import("../../src/engine/stepDistance");

beforeEach(async () => {
  vi.resetModules();
  areas = await import("../../src/engine/areas");
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  edgeNetwork = await import("../../src/engine/edgeNetwork");
  stepDistance = await import("../../src/engine/stepDistance");
});

// every tile of the area in a generous window around the board
function tilesOf(area: Area): HexCoordinates[] {
  const found: HexCoordinates[] = [];
  const reach = 30 + 5 * board.getExpansions() + 4;
  for (let r = -40; r <= 70; r++) {
    for (let q = -reach - 40; q <= reach + 40; q++) {
      if (areas.getArea({ q, r }) === area) {
        found.push({ q, r });
      }
    }
  }
  return found;
}

describe("areas", () => {
  test("the start board is land", () => {
    expect(areas.getArea({ q: 0, r: 0 })).toBe("land");
    expect(areas.getArea({ q: 0, r: 30 })).toBe("land");
  });

  test("about 1,300 sea tiles on the start board and 13,700 on the full one", () => {
    const start = tilesOf("sea").length;
    expect(start).toBeGreaterThan(1250);
    expect(start).toBeLessThan(1400);
    for (let i = 0; i < board.MAX_EXPANSIONS; i++) {
      board.expandBoard();
    }
    const full = tilesOf("sea").length;
    expect(full).toBeGreaterThan(12_500);
    expect(full).toBeLessThan(14_200);
  });

  test("every sea and mountain tile of the start board keeps its area after each of the 40 growth steps", () => {
    const before = new Map<string, Area>();
    for (const area of ["sea", "mountain"] as const) {
      for (const tile of tilesOf(area)) {
        before.set(`${tile.q},${tile.r}`, area);
      }
    }
    for (let i = 0; i < board.MAX_EXPANSIONS; i++) {
      board.expandBoard();
      for (const [key, area] of before) {
        const [q, r] = key.split(",").map(Number);
        expect(areas.getArea({ q, r })).toBe(area);
      }
    }
  });

  test("beach, river mouth, river valley and positions outside have no area", () => {
    const course = board.getRiverCourse(board.GRID_RADIUS);
    const mouth = course[course.length - 1];
    // the beach and the river mouth right behind the sea edge row
    expect(areas.getArea({ q: mouth.q, r: mouth.r + 1 })).toBeUndefined();
    expect(areas.getArea({ q: mouth.q - 1, r: mouth.r + 2 })).toBeUndefined();
    expect(areas.getArea({ q: -30, r: 31 })).toBeUndefined();
    // the valley of the river behind the mountain edge
    const source = course[0];
    for (let behind = 1; behind <= 3; behind++) {
      expect(
        areas.getArea({ q: source.q + behind / 2, r: source.r - behind }),
      ).toBeUndefined();
    }
    expect(areas.getArea({ q: source.q, r: source.r - 2 })).toBeUndefined();
    // the fourth row, beyond the edge row and far away
    expect(areas.getArea({ q: 10, r: -34 })).toBeUndefined();
    expect(areas.getArea({ q: 300, r: 0 })).toBeUndefined();
    expect(areas.getArea({ q: 0, r: 100 })).toBeUndefined();
  });

  test("the mountain is three rows behind the edge as far as the edge row reaches", () => {
    const mountain = tilesOf("mountain");
    expect(new Set(mountain.map(({ r }) => r))).toEqual(
      new Set([-31, -32, -33]),
    );
    const reach = Math.sqrt(3) * 15;
    for (const tile of mountain) {
      const { x } = hexToPixel(tile.q, tile.r);
      expect(Math.abs(x)).toBeLessThanOrEqual(reach + 1e-6);
    }
  });

  test("a building on sea or mountain tiles changes neither ecology nor used tiles", () => {
    const sea = tilesOf("sea")[0];
    const mountain = tilesOf("mountain")[0];
    const wind = definitions.BuildingDefinition.WindTurbine;
    const placedBefore = board.getPlacedBuildings().length;
    const builtBefore = board.getBuiltTiles().length;
    const ecologyBefore = board.getTileEcologies(0).length;
    const buildingsBefore = board.getTileBuildings(0).length;
    board.placeBuilding(sea, wind);
    board.placeBuilding(mountain, wind, 5);
    expect(board.getBuiltTiles()).toHaveLength(builtBefore);
    expect(board.getTileEcologies(0)).toHaveLength(ecologyBefore);
    expect(board.getTileBuildings(0)).toHaveLength(buildingsBefore);
    expect(board.getPlacedBuildings()).toHaveLength(placedBefore + 1);
    board.clearTile(sea);
    expect(board.getPlacedBuilding(sea)).toBeUndefined();
  });
});

describe("buildings of an area", () => {
  function withArea(type: "WindTurbine" | "SportsField", area: Area) {
    definitions.BuildingDefinition[type] = {
      ...definitions.BuildingDefinition[type],
      area,
    };
  }

  test("a sea building is accepted only with its whole footprint in the sea and free", () => {
    withArea("WindTurbine", "sea");
    const sea = tilesOf("sea")[0];
    expect(game.canPlace("WindTurbine", sea)).toBe(true);
    expect(game.canPlace("WindTurbine", tilesOf("mountain")[0])).toBe(false);
    expect(game.canPlace("WindTurbine", { q: 0, r: 5 })).toBe(false);
    expect(game.canPlace("WindTurbine", { q: 0, r: 31 })).toBe(false);
    board.placeBuilding(sea, definitions.BuildingDefinition.WindTurbine);
    expect(game.canPlace("WindTurbine", sea)).toBe(false);
  });

  test("a mountain building of seven tiles needs all of them in the mountain", () => {
    withArea("SportsField", "mountain");
    const mountain = new Set(tilesOf("mountain").map(tileKey));
    const fits = tilesOf("mountain").filter((center) =>
      board
        .getFootprint(center, 1)
        .every((tile) => mountain.has(tileKey(tile))),
    );
    expect(fits.length).toBeGreaterThan(0);
    expect(game.canPlace("SportsField", fits[0])).toBe(true);
    const edgeRow = tilesOf("mountain").find(({ r }) => r === -31)!;
    expect(game.canPlace("SportsField", edgeRow)).toBe(false);
    board.placeBuilding(fits[0], definitions.BuildingDefinition.SportsField);
    expect(game.canPlace("SportsField", fits[0])).toBe(false);
  });

  test("land buildings are rejected on sea and mountain tiles", () => {
    expect(game.canPlace("WindTurbine", tilesOf("sea")[0])).toBe(false);
    expect(game.canPlace("WindTurbine", tilesOf("mountain")[0])).toBe(false);
    expect(game.canPlace("SportsField", tilesOf("sea")[100])).toBe(false);
  });

  test("demolishing leaves an empty tile, no cleared land", () => {
    withArea("WindTurbine", "sea");
    const sea = tilesOf("sea")[0];
    board.placeBuilding(sea, definitions.BuildingDefinition.WindTurbine);
    const ecology = board.getTileEcologies(0);
    const built = board.getBuiltTiles();
    expect(game.demolish(board.getPlacedBuilding(sea)!)).toBe(true);
    expect(board.getPlacedBuilding(sea)).toBeUndefined();
    expect(board.getTileEcologies(0)).toEqual(ecology);
    expect(board.getBuiltTiles()).toEqual(built);
  });

  test("building over an empty tile does not need a recycling building", () => {
    withArea("WindTurbine", "sea");
    const sea = tilesOf("sea")[0];
    game.grantResources({ wood: 200, planks: 200, stone: 200, concrete: 200 });
    game.build("WindTurbine", sea);
    expect(board.getPlacedBuilding(sea)).toBeDefined();
    expect(game.getClearingResources(tilesOf("sea")[5])).toEqual(
      emptyResources,
    );
  });
});

describe("ways", () => {
  test("the way to a building in the third mountain row is as long as to the edge tile in front of it", () => {
    const wind = definitions.BuildingDefinition.WindTurbine;
    const mountain = tilesOf("mountain").find(({ r }) => r === -33)!;
    const target = { q: 3, r: -20 };
    board.setBuilding(target, wind);
    board.placeBuilding(mountain, wind);
    const far = stepDistance.getStepDistance(mountain, target, {}, 60);
    expect(far).toBeLessThan(Infinity);
    const edge = areas.getNearestEdgeTile(mountain);
    expect(edge.r).toBe(-30);
    board.clearTile(mountain);
    board.setBuilding(edge, wind);
    const near = stepDistance.getStepDistance(edge, target, {}, 60);
    expect(far).toBe(near);
    expect(edgeNetwork.getWayTiles([edge])).toEqual([edge]);
  });

  test("the nearest edge tile of the sea is on the sea edge row, inside the row", () => {
    const sea = tilesOf("sea")[0];
    const edge = areas.getNearestEdgeTile(sea);
    expect(edge.r).toBe(30);
    const far = areas.getNearestEdgeTile({ q: -500, r: 40 });
    expect(far).toEqual({ q: -30, r: 30 });
    expect(board.isOnBoard(far)).toBe(true);
  });
});
