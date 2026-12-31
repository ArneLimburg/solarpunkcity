import { afterEach, expect, test, vi } from "vitest";
import {
  getCommutePenalty,
  getCommutePenaltyAtDistance,
  getWayToWork,
  sumCommutePenalties,
} from "../../src/population/commute";
import {
  BIKE_REACH,
  setRailWay,
  WALK_REACH,
  withRail,
} from "../../src/population/reach";
import { getStepDistance } from "../../src/engine/stepDistance";

vi.mock("../../src/engine/stepDistance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/stepDistance")>()),
  getStepDistance: vi.fn(),
}));

afterEach(() => setRailWay(() => Infinity));

test.each([
  [8, 0],
  [9, 10],
  [16, 10],
  [17, 20],
  [Infinity, 20],
])("%i steps on foot cost %i points", (distance, points) => {
  expect(getCommutePenaltyAtDistance(distance, WALK_REACH)).toBe(points);
});

test.each([
  [16, 0],
  [17, 10],
  [32, 10],
  [33, 20],
])("%i steps with a bike cost %i points", (distance, points) => {
  expect(getCommutePenaltyAtDistance(distance, BIKE_REACH)).toBe(points);
});

const home = { q: 0, r: 0 };
const work = { q: 5, r: 0 };

test("a workplace in rail reach costs nothing with a seat and 20 points without", () => {
  vi.mocked(getStepDistance).mockReturnValue(40);
  setRailWay(() => 12);
  expect(getCommutePenalty(home, work, withRail(WALK_REACH))).toBe(0);
  expect(getCommutePenalty(home, work, WALK_REACH)).toBe(20);
  // a seat without a way over the rails does not help
  setRailWay(() => Infinity);
  expect(getCommutePenalty(home, work, withRail(WALK_REACH))).toBe(20);
});

test("a seat does not change the penalty for a place in reach on foot", () => {
  vi.mocked(getStepDistance).mockReturnValue(8);
  setRailWay(() => 12);
  expect(getCommutePenalty(home, work, withRail(WALK_REACH))).toBe(0);
  vi.mocked(getStepDistance).mockReturnValue(12);
  setRailWay(() => Infinity);
  expect(getCommutePenalty(home, work, withRail(WALK_REACH))).toBe(10);
});

test("the way to work names the steps and the means", () => {
  // on foot up to the reach, by bike beyond the walking reach with bike reach
  vi.mocked(getStepDistance).mockReturnValue(6);
  expect(getWayToWork(home, work, BIKE_REACH)).toEqual({
    steps: 6,
    means: "foot",
  });
  vi.mocked(getStepDistance).mockReturnValue(12);
  expect(getWayToWork(home, work, BIKE_REACH)).toEqual({
    steps: 12,
    means: "bike",
  });
  expect(getWayToWork(home, work, WALK_REACH)).toEqual({
    steps: 12,
    means: "foot",
  });
  // by train beyond the reach with a seat and a way over the rails
  vi.mocked(getStepDistance).mockReturnValue(40);
  setRailWay(() => 34);
  expect(getWayToWork(home, work, withRail(WALK_REACH))).toEqual({
    steps: 34,
    means: "train",
  });
  // without a seat or without rails the network distance counts, none without
  expect(getWayToWork(home, work, WALK_REACH)).toEqual({
    steps: 40,
    means: "foot",
  });
  setRailWay(() => Infinity);
  expect(getWayToWork(home, work, withRail(WALK_REACH))?.means).toBe("foot");
  vi.mocked(getStepDistance).mockReturnValue(Infinity);
  expect(getWayToWork(home, work, withRail(WALK_REACH))).toBeUndefined();
});

test("the workers and points are summed up", () => {
  expect(sumCommutePenalties([0, 10, 20, 0])).toEqual({
    workers: 2,
    points: 30,
  });
  expect(sumCommutePenalties([])).toEqual({ workers: 0, points: 0 });
});
