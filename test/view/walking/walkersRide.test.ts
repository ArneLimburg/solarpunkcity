import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import type { Walker } from "../../../src/view/walking/walkers";
import { hexToPixel } from "../../../src/engine/hexGeometry";

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let walkers: typeof import("../../../src/view/walking/walkers");
let passengers: typeof import("../../../src/view/walking/passengers");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  walkers = await import("../../../src/view/walking/walkers");
  passengers = await import("../../../src/view/walking/passengers");
});

// a straight track of 21 tiles: stations at both ends and every 6th tile
const TRACK: HexCoordinates[] = Array.from({ length: 21 }, (_, i) => ({
  q: -12 + i,
  r: 0,
}));
const WEST = TRACK[0];
const EAST = TRACK[20];
const SOUTH_WEST = { q: -13, r: 2 };
const FAR = { q: 8, r: 2 };

function lay(tiles: HexCoordinates[] = TRACK) {
  for (const tile of tiles) {
    board.placeBuilding(tile, definitions.BuildingDefinition.Track, 0);
  }
}

// a rider at the west end with a task at the east end
function createRider(): Walker {
  const walker = walkers.createWalker(1, 9);
  const { x, z } = hexToPixel(SOUTH_WEST.q, SOUTH_WEST.r);
  walker.rest = SOUTH_WEST;
  walker.x = x;
  walker.z = z;
  walker.rider = true;
  walkers.startTask(walker, "work", [FAR]);
  return walker;
}

function run(walker: Walker, seconds: number, onFrame?: () => void) {
  for (let t = 0; t < seconds; t += 1 / 30) {
    if (walker.needsRoute) {
      walkers.planRoute(walker);
    }
    walkers.advanceWalker(walker, 1 / 30);
    onFrame?.();
  }
}

test("a rider takes the train when it makes the way shorter", () => {
  lay();
  const walker = createRider();
  walkers.planRoute(walker);
  const rides = walker.path.filter((point) => point.ride);
  expect(rides).toHaveLength(1);
  // from the station at the west end to a station near the destination
  expect(rides[0].ride!.from).toEqual(WEST);
  expect(rides[0].ride!.to.q).toBeGreaterThanOrEqual(6);
  // a settler who walks, and a carrier, go on foot
  const on = createRider();
  on.rider = false;
  walkers.planRoute(on);
  expect(on.path.some((point) => point.ride)).toBe(false);
  const carrier = createRider();
  carrier.carry = {} as never;
  walkers.planRoute(carrier);
  expect(carrier.path.some((point) => point.ride)).toBe(false);
});

test("a rider walks on when there is no track, no way or no gain", () => {
  const walker = createRider();
  // no track
  walkers.planRoute(walker);
  expect(walker.path.some((point) => point.ride)).toBe(false);
  // a short way: the walk is shorter than the way over the station
  lay();
  const near = createRider();
  near.destination = [{ q: -12, r: 3 }];
  walkers.planRoute(near);
  expect(near.path.some((point) => point.ride)).toBe(false);
});

test("a rider whose station has no way on foot walks", () => {
  // a track of two tiles with a river all around it
  const tiles = [
    { q: 5, r: 5 },
    { q: 6, r: 5 },
  ];
  lay(tiles);
  const around = new Set<string>();
  for (const { q, r } of tiles) {
    for (const [dq, dr] of [
      [1, 0],
      [1, -1],
      [0, -1],
      [-1, 0],
      [-1, 1],
      [0, 1],
    ]) {
      around.add(`${q + dq},${r + dr}`);
    }
  }
  for (const key of around) {
    const [q, r] = key.split(",").map(Number);
    if (!tiles.some((t) => t.q === q && t.r === r)) {
      board.setBuilding({ q, r }, definitions.BuildingDefinition.River);
    }
  }
  const walker = createRider();
  walker.destination = [{ q: -3, r: 5 }];
  walkers.planRoute(walker);
  expect(walker.path.some((point) => point.ride)).toBe(false);
});

test("a rider walks to the station, waits, rides hidden and appears at the target station", () => {
  lay();
  let boarded = false;
  let arrived = false;
  passengers.setTrainService({
    standing: () => (boarded ? "train" : undefined),
    arrived: () => arrived,
  });
  const walker = createRider();
  walkers.planRoute(walker);
  const target = walker.path.find((point) => point.ride)!.ride!.to;
  // walking to the station
  run(walker, 1);
  expect(walker.ride).toBeUndefined();
  expect(walker.walking).toBe(true);
  // waiting at the station: no train yet
  run(walker, 10, () => {
    if (walker.ride) {
      expect(walker.ride.stage).toBe("waiting");
    }
  });
  expect(walker.ride?.stage).toBe("waiting");
  expect(walker.walking).toBe(false);
  const station = hexToPixel(WEST.q, WEST.r);
  expect(walker.x).toBeCloseTo(station.x);
  expect(walker.z).toBeCloseTo(station.z);
  // a train stands: the figure boards and rides, away from the station
  boarded = true;
  run(walker, 0.1);
  expect(walker.ride).toMatchObject({ stage: "riding", train: "train" });
  run(walker, 5);
  expect(walker.ride?.stage).toBe("riding");
  // the train arrives: the figure stands at the target station
  arrived = true;
  run(walker, 1 / 30);
  expect(walker.ride).toBeUndefined();
  const end = hexToPixel(target.q, target.r);
  expect(Math.hypot(walker.x - end.x, walker.z - end.z)).toBeLessThan(0.1);
  expect(walkers.getStandingTile(walker)).toEqual(target);
  // and walks on to its workplace
  run(walker, 60);
  expect(walker.working).toBe(true);
});

test("a figure changes the station without a train after thirty seconds", () => {
  lay();
  const walker = createRider();
  walkers.planRoute(walker);
  const target = walker.path.find((point) => point.ride)!.ride!.to;
  // no train service at all
  run(walker, 1);
  let waited = 0;
  while (!walker.ride && waited++ < 600) {
    run(walker, 1 / 30);
  }
  expect(walker.ride?.stage).toBe("waiting");
  run(walker, 25);
  expect(walker.ride).toBeDefined();
  run(walker, 6);
  expect(walker.ride).toBeUndefined();
  expect(walker.x).not.toBeCloseTo(hexToPixel(WEST.q, WEST.r).x);
  run(walker, 60);
  expect(walker.working).toBe(true);
  expect(walkers.getStandingTile(walker).q).toBeGreaterThan(target.q - 3);
});

test("a demolished track lets the figure continue on foot", () => {
  lay();
  const walker = createRider();
  walkers.planRoute(walker);
  run(walker, 6);
  expect(walker.ride?.stage).toBe("waiting");
  board.setBuilding(TRACK[10], definitions.BuildingDefinition.Forest);
  run(walker, 1 / 30);
  expect(walker.ride).toBeUndefined();
  expect(walker.needsRoute).toBe(true);
  expect(walker.path).toEqual([]);
  // the new route is on foot and reaches the workplace
  run(walker, 120);
  expect(walker.path.some((point) => point.ride)).toBe(false);
  expect(walker.working).toBe(true);
});

test("a figure sent by train waits at the first station and stands at the second", () => {
  lay();
  const walker = walkers.createWalker(1, 9);
  walkers.startRideNow(walker, { from: WEST, to: EAST });
  run(walker, 1);
  expect(walker.ride?.stage).toBe("waiting");
  run(walker, 31);
  expect(walker.ride).toBeUndefined();
  const end = hexToPixel(EAST.q, EAST.r);
  expect(walker.x).toBeCloseTo(end.x);
  expect(walker.z).toBeCloseTo(end.z);
});
