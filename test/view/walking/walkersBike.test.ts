import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import type { Walker } from "../../../src/view/walking/walkers";

let board: typeof import("../../../src/engine/board");
let settlers: typeof import("../../../src/view/walking/walkability") &
  typeof import("../../../src/view/walking/walkers");
let definitions: typeof import("../../../src/engine/gameDefinitions");

const START = { q: -8, r: 0 };
const GOAL = { q: -5, r: 0 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  settlers = {
    ...(await import("../../../src/view/walking/walkability")),
    ...(await import("../../../src/view/walking/walkers")),
  };
  definitions = await import("../../../src/engine/gameDefinitions");
  const house = definitions.BuildingDefinition.WoodenHouse;
  board.setBuilding(START, house);
  board.setBuilding(GOAL, house);
});

function create(bike: boolean): Walker {
  const walker = settlers.createWalker(1, 3);
  walker.bike = bike;
  walker.rest = START;
  walker.x = settlers.tileX(START);
  walker.z = settlers.tileZ(START);
  return walker;
}

function walkToWork(walker: Walker) {
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  const cycling = [walker.cycling];
  const seen: string[] = [];
  for (let i = 0; i < 4000 && !walker.working; i++) {
    settlers.advanceWalker(walker, 0.1);
    cycling.push(walker.cycling);
    seen.push(...settlers.drainEdges(walker));
  }
  return { cycling, seen };
}

test("the bike speed is twice the walking speed", () => {
  expect(settlers.BIKE_SPEED).toBe(2 * settlers.WALK_SPEED);
  const distance = (bike: boolean) => {
    const walker = create(bike);
    settlers.startTask(walker, "work", [GOAL]);
    settlers.planRoute(walker);
    settlers.advanceWalker(walker, 0.5);
    return Math.hypot(
      walker.x - settlers.tileX(START),
      walker.z - settlers.tileZ(START),
    );
  };
  expect(distance(false)).toBeCloseTo(0.5 * settlers.WALK_SPEED);
  expect(distance(true)).toBeCloseTo(0.5 * settlers.BIKE_SPEED);
});

test("a settler with bike reach cycles to work and gets off there", () => {
  const walker = create(true);
  const { cycling } = walkToWork(walker);
  expect(cycling.slice(0, -1).every(Boolean)).toBe(true);
  expect(walker.working).toBe(true);
  expect(walker.cycling).toBe(false);
});

test("a settler without bike reach walks to work", () => {
  const walker = create(false);
  const { cycling } = walkToWork(walker);
  expect(cycling.some(Boolean)).toBe(false);
  expect(settlers.getActivity(walker)).toBe("Working");
});

test("cycled edges are reported like walked ones", () => {
  const walked = walkToWork(create(false)).seen;
  const cycled = walkToWork(create(true)).seen;
  expect(walked.length).toBeGreaterThan(0);
  expect(cycled).toEqual(walked);
});

test("the activity of a cycling settler is the cycling variant", () => {
  const walker = create(true);
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  expect(settlers.getActivity(walker)).toBe("Cycling to work");
  settlers.startTask(walker, "-5,0", [GOAL], true);
  settlers.planRoute(walker);
  expect(settlers.getActivity(walker)).toBe("Cycling to school");
  walker.bike = false;
  settlers.planRoute(walker);
  expect(settlers.getActivity(walker)).toBe("Walking to school");
});

test("a cycling settler on a visit rides to the spot and gets off", () => {
  const walker = create(true);
  const spot = { x: settlers.tileX(GOAL) + 0.2, z: settlers.tileZ(GOAL) };
  settlers.startVisit(walker, { site: "-5,0", ...spot, heading: 0 }, [GOAL]);
  settlers.planRoute(walker);
  expect(walker.cycling).toBe(true);
  expect(settlers.getActivity(walker)).toBe("Cycling to the community garden");
  for (let i = 0; i < 4000 && walker.visitStage === "route"; i++) {
    settlers.advanceWalker(walker, 0.1);
  }
  expect(walker.visitStage).toBe("tending");
  expect(walker.cycling).toBe(false);
});

test("a settler without a route does not cycle", () => {
  const walker = create(true);
  const river = definitions.BuildingDefinition.River;
  for (const tile of board.getFootprint(START, 2)) {
    if (tile.q !== START.q || tile.r !== START.r) {
      board.setBuilding(tile, river);
    }
  }
  settlers.startTask(walker, "work", [GOAL]);
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(true);
  expect(walker.cycling).toBe(false);
});

test("a settler with bike reach cycles home but walks on random walks and hikes", () => {
  const home: HexCoordinates[] = [GOAL];
  const walker = create(true);
  settlers.setHome(walker, home);
  walker.homeStage = "going";
  settlers.planWalk(walker);
  expect(walker.homeStage).toBe("going");
  expect(walker.cycling).toBe(true);
  expect(settlers.getActivity(walker)).toBe("Cycling home");
  for (let i = 0; i < 4000 && walker.homeStage === "going"; i++) {
    settlers.advanceWalker(walker, 0.1);
  }
  expect(walker.cycling).toBe(false);

  const roaming = create(true);
  settlers.planWalk(roaming);
  expect(roaming.path.length).toBeGreaterThan(0);
  expect(roaming.cycling).toBe(false);

  const hiker = create(true);
  settlers.startHike(hiker);
  settlers.planWalk(hiker);
  expect(hiker.hike).toBe("out");
  expect(hiker.cycling).toBe(false);
});

test("a roaming settler that was set cycling by hand keeps its plain activity", () => {
  const walker = create(false);
  walker.cycling = true;
  walker.hike = "out";
  expect(settlers.getActivity(walker)).toBe("Hiking");
  walker.hike = undefined;
  walker.walking = true;
  expect(settlers.getActivity(walker)).toBe("Walking");
});
