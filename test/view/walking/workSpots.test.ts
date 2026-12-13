import { expect, test } from "vitest";
import { FIELD, VISITOR_SPOTS } from "../../../src/view/3d/stadiumModel";
import {
  getWorkSpots,
  STADIUM_MUSICIANS,
  STADIUM_STAFF,
} from "../../../src/view/walking/workSpots";

test("a match week has 22 player spots, 11 per half, all on the field", () => {
  const spots = getWorkSpots("Stadium", 0)!;
  expect(spots).toHaveLength(STADIUM_STAFF);
  expect(spots.filter(({ x }) => x < 0)).toHaveLength(11);
  expect(spots.filter(({ x }) => x > 0)).toHaveLength(11);
  expect(new Set(spots.map(({ x, z }) => `${x}/${z}`)).size).toBe(22);
  for (const { x, z } of spots) {
    expect(Math.abs(x)).toBeLessThan(FIELD.width / 2);
    expect(Math.abs(z)).toBeLessThan(FIELD.depth / 2);
  }
});

test("the players face the opposing goal, the goalkeeper stands in front of their own", () => {
  const spots = getWorkSpots("Stadium", 3)!;
  for (const { x, heading } of spots) {
    expect(heading).toBe(x < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // 1-4-4-2 per half: goalkeeper, then rows of 4, 4 and 2 towards the middle
  const left = spots.slice(0, 11).map(({ x }) => x);
  expect(left.filter((x) => x === left[0])).toHaveLength(1);
  expect(new Set(left.slice(1, 5)).size).toBe(1);
  expect(new Set(left.slice(5, 9)).size).toBe(1);
  expect(new Set(left.slice(9, 11)).size).toBe(1);
  expect(left).toEqual([...left].sort((a, b) => a - b));
  expect(Math.min(...left)).toBe(left[0]);
});

test("a concert week has the musicians first, then the crew outside the audience", () => {
  const spots = getWorkSpots("Stadium", 4)!;
  expect(spots).toHaveLength(STADIUM_STAFF);
  expect(STADIUM_MUSICIANS).toBe(4);
  expect(spots.slice(0, 4).map(({ x, z }) => ({ x, z }))).toEqual(
    VISITOR_SPOTS.musicians,
  );
  const crew = spots.slice(4);
  expect(crew.map(({ x, z }) => ({ x, z }))).toEqual(VISITOR_SPOTS.crew);
  for (const { x, z } of crew) {
    expect(VISITOR_SPOTS.audience).not.toContainEqual({ x, z });
    expect(Math.abs(x)).toBeLessThan(FIELD.width / 2);
    expect(Math.abs(z)).toBeLessThan(FIELD.depth / 2);
  }
  for (const { heading } of spots.slice(0, 4)) {
    expect(heading).toBe(Math.PI / 2);
  }
  expect(crew.map(({ heading }) => heading)).toContain(0);
  expect(crew.map(({ heading }) => heading)).toContain(Math.PI);
});

test("other buildings have no work spots", () => {
  expect(getWorkSpots("Farm", 0)).toBeUndefined();
});
