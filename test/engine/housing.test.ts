import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import {
  assignHomes,
  getOccupantIds,
  type Assignments,
} from "../../src/engine/housing";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";

const home = (sequence: number, resident: number): PlacedBuilding => ({
  building: { ...BuildingDefinition.SettlersCamp, resident },
  center: { q: sequence, r: 0 },
  sequence,
});

test("the oldest home is filled first, in arrival order", () => {
  const a = home(1, 2);
  const b = home(2, 2);
  const assignments: Assignments = new Map();
  assignHomes(assignments, [1, 2, 3], [b, a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
});

test("housed residents stay when a new home is completed", () => {
  const a = home(1, 3);
  const assignments: Assignments = new Map();
  assignHomes(assignments, [1, 2], [a]);
  const b = home(0, 3); // older, but only completed now
  assignHomes(assignments, [1, 2, 3], [a, b]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
});

test("unhoused residents get places before newcomers", () => {
  const a = home(1, 1);
  const assignments: Assignments = new Map();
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
  const assignments: Assignments = new Map();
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
  const assignments: Assignments = new Map();
  assignHomes(assignments, [1, 2], [a]);
  assignHomes(assignments, [1], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1]);
  assignHomes(assignments, [1, 4], [a]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 4]);
});

test("a home that lost capacity keeps at most its capacity", () => {
  const a = home(1, 2);
  const assignments: Assignments = new Map([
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
  const assignments: Assignments = new Map();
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
  const assignments: Assignments = new Map();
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

test("a parent of adults is a single and housed residents never move", () => {
  const a = home(1, 2);
  const b = home(2, 2);
  const assignments: Assignments = new Map([[3, b]]);
  // 2 is an adult child of 1: no link, so both are singles
  assignHomes(assignments, [1, 2, 3], [a, b]);
  expect(getOccupantIds(assignments, a)).toEqual([1, 2]);
  expect(getOccupantIds(assignments, b)).toEqual([3]);
  // a housed parent is not pulled together with the unhoused child
  const c = home(3, 2);
  const kids: Assignments = new Map([[1, c]]);
  assignHomes(kids, [1, 2], [a, c], new Map([[2, [1]]]));
  expect(kids.get(1)).toBe(c);
  expect(kids.get(2)).toBe(a);
});
