import { beforeEach, expect, test, vi } from "vitest";
import { INNER_HEIGHT, getMountainHeight } from "../../src/view/3d/mountains";
import { hexToPixel } from "../../src/engine/hexGeometry";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let power: typeof import("../../src/engine/powerNetwork");
let areas: typeof import("../../src/engine/areas");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  power = await import("../../src/engine/powerNetwork");
  areas = await import("../../src/engine/areas");
  game.unlockAll();
});

// the center of a plant fills the three rows behind the edge (left of the valley)
const CENTER = { q: 12, r: -32 };

test("the plant is accepted on the mountain tiles only", () => {
  expect(game.canPlace("PumpedStorage", CENTER)).toBe(true);
  // land
  expect(game.canPlace("PumpedStorage", { q: 0, r: 0 })).toBe(false);
  expect(game.canPlace("PumpedStorage", { q: 12, r: -29 })).toBe(false);
  // the ring would reach the edge row (land) or leave the mountain rows
  expect(game.canPlace("PumpedStorage", { q: 12, r: -31 })).toBe(false);
  expect(game.canPlace("PumpedStorage", { q: 12, r: -33 })).toBe(false);
  // the ring would leave the area at the side of the rows or reach the sea
  expect(game.canPlace("PumpedStorage", { q: 1, r: -32 })).toBe(false);
  expect(game.canPlace("PumpedStorage", { q: 0, r: 40 })).toBe(false);
  // the ring would reach the valley of the river
  expect(game.canPlace("PumpedStorage", { q: 18, r: -32 })).toBe(false);
});

test("two plants fit side by side", () => {
  game.build("PumpedStorage", CENTER);
  expect(game.canPlace("PumpedStorage", CENTER)).toBe(false);
  expect(game.canPlace("PumpedStorage", { q: 14, r: -32 })).toBe(false);
  expect(game.canPlace("PumpedStorage", { q: 15, r: -32 })).toBe(true);
  game.build("PumpedStorage", { q: 15, r: -32 });
  expect(board.getConstructionSites()).toHaveLength(2);
});

test("its planks reach the site from a yard that has a way to the edge row", () => {
  const sawmill = { q: 12, r: -29 };
  board.setBuilding(sawmill, definitions.BuildingDefinition.Sawmill);
  game.grantResources({ planks: 10 });
  expect(board.getPlacedBuilding(sawmill)!.stock?.planks).toBe(10);
  game.build("PumpedStorage", CENTER);
  const [site] = board.getConstructionSites();
  expect(site.siteWood).toBe(0);
  orders.deliverOrders(game.getState().resources, game.getState().capacity);
  expect(site.siteWood).toBeGreaterThan(0);
});

test("a plant next to a building on the edge row is in its power network", () => {
  const neighbor = { q: 12, r: -30 };
  board.placeBuilding(neighbor, definitions.BuildingDefinition.SolarField);
  const plant = definitions.BuildingDefinition.PumpedStorage;
  board.placeBuilding(CENTER, plant);
  expect(power.inSameNetwork(neighbor, CENTER)).toBe(true);
  // a plant without a neighbor stands alone
  board.placeBuilding({ q: 4, r: -32 }, plant);
  expect(power.inSameNetwork(neighbor, { q: 4, r: -32 })).toBe(false);
});

test("the ground under all mountain tiles is flat, also on the full board", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  for (const expansions of [0, 1, board.MAX_EXPANSIONS]) {
    while (board.getExpansions() < expansions) {
      board.expandBoard();
    }
    const bounds = board.getBoardBounds();
    let count = 0;
    for (const r of [-31, -32, -33]) {
      for (let q = bounds.qMin - 4; q <= bounds.qMax + 4; q++) {
        if (areas.getArea({ q, r }) !== "mountain") continue;
        const { x, z } = hexToPixel(q, r);
        expect(
          getMountainHeight(
            x,
            z,
            board.GRID_RADIUS,
            course,
            expansions * board.EXPANSION_STEP,
          ),
        ).toBeCloseTo(INNER_HEIGHT, 6);
        count++;
      }
    }
    expect(count).toBeGreaterThan(50);
  }
});
