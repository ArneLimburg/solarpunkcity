import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import {
  Assignments,
  assignHomes,
  countOccupantIds,
  getOccupantIds,
} from "../../src/engine/housing";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";

const withHomes = (entries: [number, PlacedBuilding][]) => {
  const assignments = new Assignments();
  for (const [id, building] of entries) assignments.set(id, building);
  return assignments;
};

const home = (sequence: number, resident: number): PlacedBuilding => ({
  building: { ...BuildingDefinition.SettlersCamp, resident },
  center: { q: sequence, r: 0 },
  sequence,
});

test("the oldest home is filled first, in arrival order", () => {
  const a = home(1, 2);
  const b = home(2, 2);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2, 3], [b, a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
});

test("housed residents stay when a new home is completed", () => {
  const a = home(1, 3);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2], [a]);
  const b = home(0, 3); // older, but only completed now
  assignHomes(assignments, [1, 2, 3], [a, b]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
});

test("unhoused residents get places before newcomers", () => {
  const a = home(1, 1);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2], [a]);
  expect(assignments.has(2)).toBe(false);
  const b = home(2, 1);
  assignHomes(assignments, [1, 2, 3], [a, b]);
  expect(assignments.get(2)).toBe(b);
  expect(assignments.has(3)).toBe(false);
});

test("a removed home displaces its occupants", () => {
  const a = home(1, 2);
  const b = home(2, 1);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2, 3], [a, b]);
  const replacement = home(3, 1);
  assignHomes(assignments, [1, 2, 3], [b, replacement]);
  expect(getOccupantIds(assignments, a)).toEqual([]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
  expect(getOccupantIds(assignments, replacement)).toEqual([1]);
  expect(assignments.has(2)).toBe(false);
  assignHomes(assignments, [1, 2, 3], []);
  expect(assignments.size).toBe(0);
});

test("departed residents free their places", () => {
  const a = home(1, 2);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2], [a]);
  assignHomes(assignments, [1], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1]);
  assignHomes(assignments, [1, 4], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 4]);
});

test("a home that lost capacity keeps at most its capacity", () => {
  const a = home(1, 2);
  const assignments = withHomes([
    [1, a],
    [2, a],
    [3, a],
  ]);
  assignHomes(assignments, [1, 2, 3], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
});

test("a family moves together into the oldest home with enough places", () => {
  const small = home(1, 3);
  const big = home(2, 4);
  const assignments = new Assignments();
  const minors = new Map([
    [3, [1, 2]],
    [4, [1, 2]],
  ]);
  assignHomes(assignments, [1, 2, 3, 4], [small, big], minors);
  expect(getOccupantIds(assignments, small)).toEqual([]);
  expect(getOccupantIds(assignments, big)).toEqual([1, 2, 3, 4]);
});

test("a family that fits nowhere waits while a later single is housed", () => {
  const small = home(1, 3);
  const assignments = new Assignments();
  const minors = new Map([
    [2, [1]],
    [3, [1]],
    [4, [1]],
  ]);
  assignHomes(assignments, [1, 2, 3, 4], [small], minors);
  expect(assignments.size).toBe(0);
  assignHomes(assignments, [1, 2, 3, 4, 5], [small], minors);
  expect(getOccupantIds(assignments, small)).toEqual([5]);
  const big = home(2, 4);
  assignHomes(assignments, [1, 2, 3, 4, 5], [small, big], minors);
  expect(getOccupantIds(assignments, big)).toEqual([1, 2, 3, 4]);
  expect(getOccupantIds(assignments, small)).toEqual([5]);
});

test("counting and listing a home does not go through the other assignments", () => {
  const a = home(1, 2);
  const b = home(2, 2);
  const assignments = withHomes([
    [1, a],
    [2, b],
    [3, a],
  ]);
  const forbidden = () => {
    throw new Error("went through the assignments");
  };
  assignments[Symbol.iterator] = forbidden;
  assignments.entries = forbidden;
  assignments.forEach = forbidden;
  expect(countOccupantIds(assignments, a)).toBe(2);
  expect(getOccupantIds(assignments, a)).toEqual([1, 3]);
  expect(countOccupantIds(assignments, home(9, 1))).toBe(0);
});

test("the lists follow moving in, moving out, death and hunger", () => {
  const a = home(1, 3);
  const assignments = new Assignments();
  assignHomes(assignments, [1, 2, 3], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2, 3]);
  assignHomes(assignments, [1, 3], [a]); // 2 died
  expect(getOccupantIds(assignments, a)).toEqual([1, 3]);
  assignHomes(assignments, [1, 3, 4], [a]); // 4 moves in
  expect(getOccupantIds(assignments, a)).toEqual([1, 3, 4]);
  assignHomes(assignments, [1], [a]); // 3 and 4 left hungry
  expect(getOccupantIds(assignments, a)).toEqual([1]);
  assignHomes(assignments, [1], []); // demolished
  expect(getOccupantIds(assignments, a)).toEqual([]);
  expect(assignments.occupants.size).toBe(0);
});

test("a ground-floor facility (12 instead of 15 places) trims the list", () => {
  const full = home(1, 15);
  const assignments = new Assignments();
  const ids = Array.from({ length: 15 }, (_, i) => i + 1);
  assignHomes(assignments, ids, [full]);
  expect(getOccupantIds(assignments, full)).toEqual(ids);
  full.building = { ...full.building, resident: 12 };
  assignHomes(assignments, ids, [full]);
  expect(getOccupantIds(assignments, full)).toEqual(ids.slice(0, 12));
  expect(assignments.size).toBe(12);
});

test("set keeps the order, ignores the same home and clear empties the lists", () => {
  const a = home(1, 5);
  const b = home(2, 5);
  const assignments = withHomes([
    [5, a],
    [2, a],
  ]);
  expect(getOccupantIds(assignments, a)).toEqual([2, 5]);
  assignments.set(2, a);
  expect(getOccupantIds(assignments, a)).toEqual([2, 5]);
  assignments.set(2, b);
  expect(getOccupantIds(assignments, a)).toEqual([5]);
  expect(getOccupantIds(assignments, b)).toEqual([2]);
  expect(assignments.delete(99)).toBe(false);
  assignments.clear();
  expect(assignments.size).toBe(0);
  expect(getOccupantIds(assignments, a)).toEqual([]);
});

test("a parent of adults is a single and housed residents never move", () => {
  const a = home(1, 2);
  const b = home(2, 2);
  const assignments = withHomes([[3, b]]);
  // 2 is an adult child of 1: no link, so both are singles
  assignHomes(assignments, [1, 2, 3], [a, b]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
  // a housed parent is not pulled together with the unhoused child
  const c = home(3, 2);
  const kids = withHomes([[1, c]]);
  assignHomes(kids, [1, 2], [a, c], new Map([[2, [1]]]));
  expect(kids.get(1)).toBe(c);
  expect(kids.get(2)).toBe(a);
});
