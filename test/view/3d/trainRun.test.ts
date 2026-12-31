import { expect, test, vi } from "vitest";
import {
  MAX_TRAINS,
  STATION_STOP,
  TRAIN_SPEED,
  chooseTrains,
  getCarPlacements,
  getPointOnLine,
  getTrainLine,
  getTrainRuns,
  getTravelRange,
  startMotion,
  stepMotion,
  type ShownCandidate,
  type TrainLine,
  type TrainMotion,
} from "../../../src/view/3d/trainRun";
import { getTrainLength } from "../../../src/view/3d/train";

const trips = vi.hoisted(() => [] as unknown[]);
vi.mock("../../../src/engine/orders", () => ({ getTrips: () => trips }));

const SQRT3 = Math.sqrt(3);
const row = (count: number) =>
  Array.from({ length: count }, (_, q) => ({ q, r: 0 }));
const none = () => 2;

test("a straight track runs from tile center to tile center", () => {
  const line = getTrainLine(row(3), none);
  expect(line.length).toBeCloseTo(2 * SQRT3);
  expect(line.points[0]).toEqual({ x: 0, z: 0 });
  const start = getPointOnLine(line, 0);
  expect(start.x).toBeCloseTo(0);
  expect(start.angle).toBeCloseTo(0);
  const middle = getPointOnLine(line, SQRT3);
  expect(middle.x).toBeCloseTo(SQRT3);
  expect(middle.z).toBeCloseTo(0);
  // beyond both ends the line goes on straight
  expect(getPointOnLine(line, -1).x).toBeCloseTo(-1);
  expect(getPointOnLine(line, 2 * SQRT3 + 1).x).toBeCloseTo(2 * SQRT3 + 1);
});

test("a curve is shorter than the two straight halves and turns the train", () => {
  // east, then south east
  const line = getTrainLine(
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 1, r: 1 },
    ],
    none,
  );
  expect(line.length).toBeLessThan(2 * SQRT3);
  expect(line.length).toBeGreaterThan(SQRT3);
  const first = getPointOnLine(line, 0.1);
  const last = getPointOnLine(line, line.length - 0.1);
  expect(first.angle).toBeCloseTo(0);
  // south east: z grows, the angle turns negative
  expect(last.angle).toBeLessThan(-0.5);
  expect(last.z).toBeGreaterThan(0);
  // the curve is continuous: every step is short
  for (let i = 1; i < line.points.length; i++) {
    expect(
      Math.hypot(
        line.points[i].x - line.points[i - 1].x,
        line.points[i].z - line.points[i - 1].z,
      ),
    ).toBeLessThan(0.9);
  }
});

test("at a branch the line goes over the tile center", () => {
  const line = getTrainLine(
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 1, r: 1 },
    ],
    (tile) => (tile.q === 1 && tile.r === 0 ? 3 : 2),
  );
  const center = { x: SQRT3, z: 0 };
  expect(line.points).toContainEqual(center);
  // two straight halves: edge, center, edge
  expect(line.points).toHaveLength(5);
});

const straight: TrainLine = getTrainLine(row(6), none);

test("a train waits at the first station, runs at 2 units per second and stops at the other", () => {
  expect(TRAIN_SPEED).toBe(2);
  const range = getTravelRange("freight", straight);
  expect(range.low).toBeCloseTo(getTrainLength("freight") / 2);
  // the front of the train reaches the station at the end
  expect(range.high).toBeCloseTo(straight.length - range.low);
  let motion: TrainMotion = startMotion("freight", straight);
  expect(motion).toEqual({ distance: range.low, direction: 1, dwell: 2 });

  // it stands for the stop
  motion = stepMotion(motion, 1.5, range, true);
  expect(motion).toMatchObject({ distance: range.low, dwell: 0.5 });
  motion = stepMotion(motion, 1, range, true);
  expect(motion.dwell).toBe(0);
  // then it drives 2 units in a second
  motion = stepMotion(motion, 1, range, true);
  expect(motion.distance).toBeCloseTo(range.low + 2);
  expect(motion.direction).toBe(1);

  // at the other station it stops and turns around
  motion = stepMotion(motion, 100, range, true);
  expect(motion).toEqual({
    distance: range.high,
    direction: -1,
    dwell: STATION_STOP,
  });
  motion = stepMotion(motion, STATION_STOP, range, true);
  motion = stepMotion(motion, 1, range, true);
  expect(motion.distance).toBeCloseTo(range.high - 2);
  motion = stepMotion(motion, 100, range, true);
  expect(motion).toEqual({
    distance: range.low,
    direction: 1,
    dwell: STATION_STOP,
  });
});

test("a train without deliveries drives on to its station and stands there", () => {
  const range = getTravelRange("mixed", straight);
  let motion: TrainMotion = {
    distance: range.low + 3,
    direction: 1,
    dwell: 0,
  };
  motion = stepMotion(motion, 0.5, range, false);
  expect(motion.distance).toBeCloseTo(range.low + 4);
  motion = stepMotion(motion, 100, range, false);
  expect(motion.distance).toBe(range.high);
  motion = stepMotion(motion, STATION_STOP, range, false);
  expect(motion.dwell).toBe(0);
  // it does not move any more, and the motion is the same object
  expect(stepMotion(motion, 1, range, false)).toBe(motion);
  // a new delivery sends it back
  expect(stepMotion(motion, 1, range, true).distance).toBeCloseTo(
    range.high - 2,
  );
});

test("even the shortest line of two stations is longer than a train", () => {
  const short = getTrainLine(row(2), none);
  const range = getTravelRange("mixed", short);
  expect(range.low).toBeLessThan(range.high);
});

test("the cars follow the line, the locomotive leads, going back everything turns", () => {
  const range = getTravelRange("freight", straight);
  const forward = getCarPlacements("freight", straight, {
    distance: range.low + 2,
    direction: 1,
    dwell: 0,
  });
  expect(forward.map(({ type }) => type)).toEqual([
    "locomotive",
    "freight",
    "freight",
  ]);
  expect(forward[0].x).toBeGreaterThan(forward[1].x);
  expect(forward[1].x).toBeGreaterThan(forward[2].x);
  expect(forward.every(({ rotation }) => Math.abs(rotation) < 1e-9)).toBe(true);
  const back = getCarPlacements("freight", straight, {
    distance: range.high - 2,
    direction: -1,
    dwell: 0,
  });
  expect(back[0].x).toBeLessThan(back[1].x);
  expect(back[1].x).toBeLessThan(back[2].x);
  expect(
    back.every(({ rotation }) => Math.abs(rotation - Math.PI) < 1e-9),
  ).toBe(true);
});

test("the cars take a curve one after the other", () => {
  const curve = getTrainLine(
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 1, r: 1 },
    ],
    none,
  );
  const cars = getCarPlacements("passenger", curve, {
    distance: curve.length / 2,
    direction: 1,
    dwell: 0,
  });
  // each car points along the track where it stands
  expect(new Set(cars.map(({ rotation }) => rotation.toFixed(3))).size).toBe(3);
});

const candidate = (
  id: string,
  x: number,
  network = "a",
  capacity = 100,
  active = true,
): ShownCandidate => ({ id, network, capacity, active, x, z: 0 });

test("at most 20 trains are shown, the ones nearest to the camera", () => {
  expect(MAX_TRAINS).toBe(20);
  const many = Array.from({ length: 25 }, (_, i) => candidate(`t${i}`, 25 - i));
  const chosen = chooseTrains(many, { x: 0, z: 0 });
  expect(chosen).toHaveLength(20);
  // t24 is the nearest (x = 1), t5 the twentieth (x = 20)
  expect(chosen[0]).toBe("t24");
  expect(chosen).toContain("t5");
  expect(chosen).not.toContain("t4");
  // a smaller limit
  expect(chooseTrains(many, { x: 0, z: 0 }, 3)).toEqual(["t24", "t23", "t22"]);
});

test("a network shows no more trains than it has, those of deliveries first", () => {
  const chosen = chooseTrains(
    [
      candidate("idle near", 1, "a", 2, false),
      candidate("idle next", 2, "a", 2, false),
      candidate("busy far", 9, "a", 2, true),
      candidate("other", 5, "b", 1),
    ],
    { x: 0, z: 0 },
  );
  expect(chosen).toEqual(["idle near", "other", "busy far"]);
});

test("the runs are the deliveries by freight train", () => {
  const from = { q: 1, r: 0 };
  const to = { q: 7, r: 0 };
  trips.push(
    { train: from, trainEnd: to },
    { amount: 1 },
    { train: from },
    { train: from, trainEnd: to },
  );
  expect(getTrainRuns()).toEqual([
    { from, to },
    { from, to },
  ]);
});
