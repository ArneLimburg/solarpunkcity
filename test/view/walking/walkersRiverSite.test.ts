import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import type { Walker } from "../../../src/view/walking/walkers";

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

const site = () =>
  board.getRiverCourse(board.GRID_RADIUS).find((tile) => tile.r === 0)!;
const westBank = () => ({ q: site().q - 2, r: 0 });
const eastBank = () => ({ q: site().q + 2, r: 0 });

function place(walker: Walker, tile: HexCoordinates) {
  walker.rest = tile;
  walker.x = settlers.tileX(tile);
  walker.z = settlers.tileZ(tile);
  walker.path = [];
  walker.step = 0;
}

function build(type: "Bridge" | "HydroPowerPlant") {
  board.placeBuilding(site(), definitions.BuildingDefinition[type], 10);
}

// walks from the bank to the site and works there
function workAtSite(from: HexCoordinates) {
  const walker = settlers.createWalker(1, 3);
  place(walker, from);
  settlers.startTask(walker, "work", [site()]);
  settlers.planRoute(walker);
  for (let i = 0; i < 4000 && !walker.working; i++) {
    settlers.advanceWalker(walker, 0.1);
  }
  expect(walker.working).toBe(true);
  expect(walker.x).toBe(settlers.tileX(site()));
  return walker;
}

const onWestBank = (tile: HexCoordinates) =>
  settlers.tileX(tile) < settlers.tileX(site());

const leaves: [string, (walker: Walker) => void][] = [
  ["a cleared task", (walker) => settlers.clearTask(walker)],
  [
    "a new task",
    (walker) => settlers.startTask(walker, "other", [westBank(), eastBank()]),
  ],
  ["a walk", (walker) => settlers.planWalk(walker)],
];

test.each(["Bridge", "HydroPowerPlant"] as const)(
  "a builder of a %s site leaves it to the bank it came from",
  (type) => {
    build(type);
    for (const [from, west] of [
      [westBank(), true],
      [eastBank(), false],
    ] as const) {
      for (const [, leave] of leaves) {
        const walker = workAtSite(from);
        leave(walker);
        const tile = settlers.getStandingTile(walker);
        expect(onWestBank(tile)).toBe(west);
        expect(walker.rest).toEqual(tile);
      }
    }
  },
);

test.each(["Bridge", "HydroPowerPlant"] as const)(
  "a figure placed at a %s site leaves to the bank of its home",
  (type) => {
    build(type);
    for (const [home, west] of [
      [westBank(), true],
      [eastBank(), false],
    ] as const) {
      const house = { q: home.q + (west ? -2 : 2), r: 0 };
      board.setBuilding(house, definitions.BuildingDefinition.WoodenHouse);
      const walker = settlers.createWalker(1, 3);
      settlers.setHome(walker, [house]);
      settlers.startTask(walker, "work", [site()]);
      settlers.placeAtWork(walker);
      settlers.clearTask(walker);
      expect(onWestBank(settlers.getStandingTile(walker))).toBe(west);
    }
  },
);

test("a figure without a reachable home bank is placed at the nearest land tile", () => {
  build("Bridge");
  const walker = settlers.createWalker(1, 3);
  settlers.startTask(walker, "work", [site()]);
  settlers.placeAtWork(walker);
  const tile = settlers.getStandingTile(walker);
  expect(tile).not.toEqual(site());
  expect(board.getBuilding(tile)!.type).not.toBe("River");
  // a home that no bank reaches
  const island = { q: 0, r: 8 };
  settlers.setHome(walker, [island]);
  settlers.placeAtWork(walker);
  expect(board.getBuilding(settlers.getStandingTile(walker))!.type).not.toBe(
    "River",
  );
});

test("a figure placed on a land tile keeps it", () => {
  const walker = settlers.createWalker(1, 3);
  settlers.startTask(walker, "work", [westBank()]);
  settlers.placeAtWork(walker);
  expect(settlers.getStandingTile(walker)).toEqual(westBank());
});
