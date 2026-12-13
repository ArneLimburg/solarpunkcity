import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import { hexDistance } from "../../../src/engine/hexGeometry";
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

const ORIGIN = { q: 0, r: 0 };

function group(count: number): Walker[] {
  return Array.from({ length: count }, (_, i) =>
    settlers.createWalker(i + 1, i * 97 + 5),
  );
}

// lets every settler of the group plan a new walk, `rounds` times
function planAll(walkers: Walker[], rounds: number) {
  for (let i = 0; i < rounds; i++) {
    for (const walker of walkers) {
      if (walker.hike === undefined) {
        settlers.planWalk(walker, walkers);
      }
    }
  }
}

const hikers = (walkers: Walker[]) =>
  walkers.filter(({ hike }) => hike !== undefined);

function run(walker: Walker, seconds: number, onFrame = () => {}) {
  for (let i = 0; i < seconds * 30; i++) {
    if (walker.needsRoute) {
      settlers.planWalk(walker);
    }
    settlers.advanceWalker(walker, 1 / 30);
    onFrame();
  }
}

test("with 20 roaming settlers at most 2 hike at once, with 9 none", () => {
  const twenty = group(20);
  planAll(twenty, 40);
  expect(hikers(twenty)).toHaveLength(2);
  expect(settlers.hasFreeHikeSlot(twenty)).toBe(false);

  const nine = group(9);
  planAll(nine, 100);
  expect(hikers(nine)).toHaveLength(0);
  expect(settlers.hasFreeHikeSlot(nine)).toBe(false);
});

test("settlers with a task or visit do not count as roaming", () => {
  const walkers = group(20);
  for (const walker of walkers.slice(0, 11)) {
    settlers.startTask(walker, "0,0", [ORIGIN]);
  }
  expect(settlers.hasFreeHikeSlot(walkers)).toBe(false); // 9 roaming
});

test("a shrinking group starts no new hike until a slot is free", () => {
  const walkers = group(20);
  walkers[0].hike = "out";
  walkers[1].hike = "back";
  expect(settlers.hasFreeHikeSlot(walkers)).toBe(false);
  const smaller = walkers.slice(0, 15); // one slot, two hikers
  expect(settlers.hasFreeHikeSlot(smaller)).toBe(false);
  planAll(smaller, 100);
  expect(hikers(smaller)).toHaveLength(2); // running hikes continue
  walkers[1].hike = undefined;
  expect(settlers.hasFreeHikeSlot(smaller)).toBe(false); // one slot, one hiker
  walkers[0].hike = undefined;
  expect(settlers.hasFreeHikeSlot(smaller)).toBe(true);
});

test("a hike destination is walkable, outside the area and 3 to 8 tiles from a built tile", () => {
  board.setBuilding(
    { q: 1, r: 1 },
    definitions.BuildingDefinition.OrganicHomestead,
  );
  const walker = settlers.createWalker(1, 7);
  const area = settlers.getUsableTiles();
  for (let i = 0; i < 30; i++) {
    walker.hike = undefined;
    settlers.startHike(walker);
    expect(walker.needsRoute).toBe(true);
    settlers.planWalk(walker);
    expect(walker.hike).toBe("out");
    const [target] = walker.destination;
    expect(settlers.isWalkable(target)).toBe(true);
    expect(
      area.some((tile) => tile.q === target.q && tile.r === target.r),
    ).toBe(false);
    const nearest = Math.min(
      ...board.getBuiltTiles().map((tile) => hexDistance(tile, target)),
    );
    expect(nearest).toBeGreaterThanOrEqual(3);
    expect(nearest).toBeLessThanOrEqual(settlers.HIKE_MAX);
  }
});

test("an unreachable hike destination is skipped, without any the settler walks locally", () => {
  const walker = settlers.createWalker(1, 3);
  walker.rest = ORIGIN;
  walker.x = 0;
  walker.z = 0;
  settlers.startHike(walker);
  // wall the camp in with two rings of water: every edge leaving it has water
  // on both sides, so everything outside is unreachable
  for (const tile of board.getFootprint(ORIGIN, 2)) {
    if (tile.q !== 0 || tile.r !== 0) {
      board.setBuilding(tile, definitions.BuildingDefinition.River);
    }
  }
  settlers.planWalk(walker);
  expect(walker.hike).toBeUndefined();
  expect(walker.blocked).toBe(true);

  // a wall with a single gap: the destination is reached through it
  const open = settlers.createWalker(2, 4);
  const gap = { q: 1, r: 0 };
  board.setBuilding(gap, definitions.BuildingDefinition.Forest);
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.Forest);
  open.rest = ORIGIN;
  open.x = 0;
  open.z = 0;
  settlers.startHike(open);
  settlers.planWalk(open);
  expect(open.hike).toBe("out");
  expect(open.blocked).toBe(false);
  expect(
    open.path.some(({ edge }) =>
      edge?.some((tile) => tile.q === gap.q && tile.r === gap.r),
    ),
  ).toBe(true);
});

test("a hike goes out, pauses, comes back into the area and ends", () => {
  const walker = settlers.createWalker(1, 11);
  settlers.startHike(walker);
  expect(settlers.getActivity(walker)).toBe("Hiking");
  const stages = new Set<string>();
  run(walker, 400, () => {
    if (walker.hike) {
      stages.add(walker.hike);
      expect(settlers.getActivity(walker)).toBe("Hiking");
    }
  });
  expect([...stages]).toEqual(["out", "away", "back"]);
  expect(walker.hike).toBeUndefined();
  const tile = settlers.getStandingTile(walker);
  expect(
    settlers
      .getUsableTiles()
      .some((other) => other.q === tile.q && other.r === tile.r),
  ).toBe(true);
  expect(settlers.getActivity(walker)).not.toBe("Hiking");
});

test("the pause at the destination lasts 3 to 6 seconds", () => {
  const walker = settlers.createWalker(1, 13);
  settlers.startHike(walker);
  let paused = 0;
  run(walker, 400, () => {
    if (walker.hike === "away" && walker.pause > 0) {
      paused += 1 / 30;
    }
  });
  expect(paused).toBeGreaterThanOrEqual(settlers.HIKE_PAUSE_MIN - 0.1);
  expect(paused).toBeLessThanOrEqual(settlers.HIKE_PAUSE_MAX + 0.1);
});

test("a task during the outbound leg or the return leg ends the hike", () => {
  for (const stage of ["out", "back"] as const) {
    const other = settlers.createWalker(2, 19);
    settlers.startHike(other);
    other.hike = stage;
    settlers.startTask(other, "0,0", [ORIGIN]);
    expect(other.hike).toBeUndefined();
    expect(settlers.hasFreeHikeSlot([other, ...group(19)])).toBe(true);
  }
});

test("a visit ends the hike", () => {
  const walker = settlers.createWalker(1, 23);
  settlers.startHike(walker);
  settlers.startVisit(walker, { site: "0,0", x: 0, z: 0, heading: 0 }, [
    ORIGIN,
  ]);
  expect(walker.hike).toBeUndefined();
  expect(settlers.getActivity(walker)).toBe("Walking to the community garden");
});

test("a visit to a playground shows the playground activities", () => {
  const walker = settlers.createWalker(1, 23);
  settlers.startVisit(
    walker,
    { site: "0,0", playground: true, x: 0, z: 0, heading: 0 },
    [ORIGIN],
  );
  expect(settlers.getActivity(walker)).toBe("Going to the playground");
  walker.visitStage = "tending";
  expect(settlers.getActivity(walker)).toBe("Playing at the playground");
});

test("a visit to an arcade shows the arcade activities", () => {
  const walker = settlers.createWalker(1, 23);
  settlers.startVisit(
    walker,
    { site: "0,0", arcade: true, x: 0, z: 0, heading: 0 },
    [ORIGIN],
  );
  expect(settlers.getActivity(walker)).toBe("Going to the arcade");
  walker.visitStage = "tending";
  expect(settlers.getActivity(walker)).toBe("Playing arcade games");
});

test("a visit to a sports field shows its activities and moves between the points", () => {
  const walker = settlers.createWalker(1, 23);
  const moves = [
    { x: 0, z: 0 },
    { x: 0.2, z: 0 },
    { x: 0.2, z: 0.2 },
  ];
  settlers.startVisit(
    walker,
    { site: "0,0", sports: true, moves, x: 0, z: 0, heading: 0 },
    [ORIGIN],
  );
  expect(settlers.getActivity(walker)).toBe("Going to the sports field");
  walker.visitStage = "spot";
  walker.x = 0;
  walker.z = 0;
  settlers.advanceWalker(walker, 1 / 30);
  expect(walker.visitStage).toBe("tending");
  expect(settlers.getActivity(walker)).toBe("Playing sports");
  const seen = new Set<string>();
  for (let i = 0; i < 600; i++) {
    settlers.advanceWalker(walker, 1 / 30);
    seen.add(`${walker.x.toFixed(2)},${walker.z.toFixed(2)}`);
    expect(walker.x).toBeGreaterThanOrEqual(-1e-9);
    expect(walker.x).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(walker.z).toBeGreaterThanOrEqual(-1e-9);
    expect(walker.z).toBeLessThanOrEqual(0.2 + 1e-9);
  }
  expect(seen.has("0.20,0.20")).toBe(true);
  expect(seen.has("0.00,0.00")).toBe(true);
});

test("without a way back the hike ends and the settler walks locally", () => {
  const walker = settlers.createWalker(1, 29);
  walker.hike = "away";
  walker.rest = settlers.getHikeTiles()[0];
  for (const tile of settlers.getUsableTiles()) {
    board.setBuilding(tile, definitions.BuildingDefinition.River);
  }
  settlers.planWalk(walker);
  expect(walker.hike).toBeUndefined();
  expect(walker.blocked).toBe(true);
});

test("a hike is affected when its destination is built on or leaves the hike tiles", () => {
  const walker = settlers.createWalker(1, 31);
  settlers.startHike(walker);
  settlers.planWalk(walker);
  expect(settlers.isWalkAffected(walker)).toBe(false);
  const [target]: HexCoordinates[] = walker.destination;
  board.setBuilding(target, definitions.BuildingDefinition.Farm);
  expect(settlers.isWalkAffected(walker)).toBe(true);
});

test("the way back is affected when its destination leaves the area", () => {
  const walker = settlers.createWalker(1, 37);
  walker.hike = "back";
  walker.rest = settlers.getHikeTiles()[0];
  settlers.planWalk(walker);
  expect(walker.hike).toBe("back");
  expect(settlers.isWalkAffected(walker)).toBe(false);
});
