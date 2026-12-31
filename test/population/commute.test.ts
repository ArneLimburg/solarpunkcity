import { afterEach, expect, test, vi } from "vitest";
import {
  getCommutePenalty,
  getCommutePenaltyAtDistance,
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

test("the workers and points are summed up", () => {
  expect(sumCommutePenalties([0, 10, 20, 0])).toEqual({
    workers: 2,
    points: 30,
  });
  expect(sumCommutePenalties([])).toEqual({ workers: 0, points: 0 });
});
