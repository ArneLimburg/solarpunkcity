import { expect, test } from "vitest";
import {
  getNearestFoodSource,
  hasFoodSource,
  isFoodSource,
} from "../../src/population/groceries";

const home = { q: 0, r: 0 };

test("supermarket, organic homestead and farm are food sources", () => {
  expect(isFoodSource("Supermarket")).toBe(true);
  expect(isFoodSource("OrganicHomestead")).toBe(true);
  expect(isFoodSource("Farm")).toBe(true);
  expect(isFoodSource("AgroIndustrial")).toBe(false);
  expect(isFoodSource("SettlersCamp")).toBe(false);
});

test("a food source 4 tiles away supplies the home, 5 tiles do not", () => {
  expect(hasFoodSource(home, [{ q: 4, r: 0 }])).toBe(true);
  expect(hasFoodSource(home, [{ q: 5, r: 0 }])).toBe(false);
  expect(
    hasFoodSource(home, [
      { q: 5, r: 0 },
      { q: 0, r: -3 },
    ]),
  ).toBe(true);
});

test("the nearest food source in the neighborhood is named, ties go to the first", () => {
  expect(getNearestFoodSource(home, [])).toBeUndefined();
  expect(
    getNearestFoodSource(home, [{ type: "Farm", center: { q: 5, r: 0 } }]),
  ).toBeUndefined();
  expect(
    getNearestFoodSource(home, [
      { type: "Farm", center: { q: 3, r: 0 } },
      { type: "Supermarket", center: { q: 0, r: -3 } },
      { type: "OrganicHomestead", center: { q: 2, r: 0 } },
      { type: "Supermarket", center: { q: 0, r: 2 } },
    ]),
  ).toEqual({ type: "OrganicHomestead", distance: 2 });
  expect(
    getNearestFoodSource(home, [
      { type: "Farm", center: { q: 3, r: 0 } },
      { type: "Supermarket", center: { q: 0, r: -3 } },
    ]),
  ).toEqual({ type: "Farm", distance: 3 });
});

test("without a food source or a home nobody is supplied", () => {
  expect(hasFoodSource(home, [])).toBe(false);
  expect(hasFoodSource(undefined, [{ q: 0, r: 0 }])).toBe(false);
});
