import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";

let board: typeof import("../../../src/engine/board");
let settlers: typeof import("../../../src/view/walking/walkability") &
  typeof import("../../../src/view/walking/walkers");
let definitions: typeof import("../../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  settlers = {
    ...(await import("../../../src/view/walking/walkability")),
    ...(await import("../../../src/view/walking/walkers")),
  };
  definitions = await import("../../../src/engine/gameDefinitions");
});

const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;

test("about every eighth tile is a spot, always the same ones", () => {
  let count = 0;
  for (let q = -30; q < 30; q++) {
    for (let r = -30; r < 30; r++) {
      const spot = settlers.isExcursionSpot({ q, r });
      expect(settlers.isExcursionSpot({ q, r })).toBe(spot);
      count += spot ? 1 : 0;
    }
  }
  expect(count / 3600).toBeGreaterThan(0.1);
  expect(count / 3600).toBeLessThan(0.15);
});

test("strolls end on spots while one is reachable", () => {
  board.setBuilding(
    { q: -8, r: 2 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  expect(settlers.getUsableSpots().length).toBeGreaterThan(0);
  const walker = settlers.createWalker(1, 7);
  for (let i = 0; i < 60; i++) {
    settlers.planWalk(walker);
    expect(walker.blocked).toBe(false);
    expect(settlers.isExcursionSpot(walker.destination[0])).toBe(true);
    expect(settlers.isUsable(walker.destination[0])).toBe(true);
  }
});

test("hikes and the way back end on spots", () => {
  board.setBuilding(
    { q: -8, r: 2 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  expect(settlers.getHikeSpots().length).toBeGreaterThan(0);
  const walker = settlers.createWalker(1, 7);
  for (let i = 0; i < 20; i++) {
    settlers.startHike(walker);
    settlers.planWalk(walker);
    expect(settlers.isHikeTile(walker.destination[0])).toBe(true);
    expect(settlers.isExcursionSpot(walker.destination[0])).toBe(true);
    walker.hike = "back";
    settlers.planWalk(walker); // the way back
    expect(walker.hike).toBe("back");
    expect(settlers.isUsable(walker.destination[0])).toBe(true);
    expect(settlers.isExcursionSpot(walker.destination[0])).toBe(true);
    walker.hike = undefined;
  }
});

test("without a spot any reachable tile is chosen", () => {
  board.setBuilding(
    { q: -8, r: 2 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  // rivers on every spot: they are no usable tiles any more
  for (const spot of settlers.getUsableSpots()) {
    board.setBuilding(spot, definitions.BuildingDefinition.River);
  }
  expect(settlers.getUsableSpots()).toHaveLength(0);
  expect(settlers.getUsableTiles().length).toBeGreaterThan(1);
  const walker = settlers.createWalker(1, 7);
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    settlers.planWalk(walker);
    expect(walker.blocked).toBe(false);
    expect(settlers.isUsable(walker.destination[0])).toBe(true);
    seen.add(key(walker.destination[0]));
  }
  expect(seen.size).toBeGreaterThan(1);
});

test("the spots stay the same when buildings are placed elsewhere", () => {
  board.setBuilding(
    { q: -8, r: 2 },
    definitions.BuildingDefinition.WoodenHouse,
  );
  const before = settlers.getUsableSpots().map(key);
  const far = { q: 12, r: -10 };
  board.setBuilding(far, definitions.BuildingDefinition.WoodenHouse);
  const after = settlers.getUsableSpots();
  expect(after.map(key)).toEqual(expect.arrayContaining(before));
  const added = after.filter((tile) => !before.includes(key(tile)));
  expect(added.length).toBeGreaterThan(0);
  for (const tile of added) {
    expect(board.getFootprint(far, 3).some((t) => key(t) === key(tile))).toBe(
      true,
    );
  }
});
