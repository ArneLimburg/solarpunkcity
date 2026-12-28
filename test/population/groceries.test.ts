import { expect, test } from "vitest";
import {
  getNearestFoodSource,
  hasFoodSource,
  isFoodSource,
} from "../../src/population/groceries";

const home = { q: 0, r: 0 };

// open land: a tile k hexes away on this line is 2k steps away
const at = (k: number) => ({ q: k, r: -k });

test("supermarket, organic homestead and farm are food sources", () => {
  expect(isFoodSource("Supermarket")).toBe(true);
  expect(isFoodSource("OrganicHomestead")).toBe(true);
  expect(isFoodSource("Farm")).toBe(true);
  expect(isFoodSource("AgroIndustrial")).toBe(false);
  // the food of a vertical farm goes into the common stock only
  expect(isFoodSource("VerticalFarm")).toBe(false);
  expect(isFoodSource("SettlersCamp")).toBe(false);
});

test("a food source 8 steps away supplies the home, 10 steps do not", () => {
  expect(hasFoodSource(home, [{ center: at(4) }])).toBe(true);
  expect(hasFoodSource(home, [{ center: at(5) }])).toBe(false);
  expect(hasFoodSource(home, [{ center: at(5) }], 16)).toBe(true);
  expect(hasFoodSource(home, [{ center: at(5) }, { center: at(3) }])).toBe(
    true,
  );
});

test("the nearest food source in the neighborhood is named, ties go to the first", () => {
  expect(getNearestFoodSource(home, [])).toBeUndefined();
  expect(
    getNearestFoodSource(home, [{ type: "Farm", center: at(5) }]),
  ).toBeUndefined();
  expect(
    getNearestFoodSource(home, [
      { type: "Farm", center: at(3) },
      { type: "Supermarket", center: { q: 0, r: -3 } },
      { type: "OrganicHomestead", center: at(2) },
      { type: "Supermarket", center: { q: 0, r: 2 } },
    ]),
  ).toEqual({ type: "OrganicHomestead", distance: 4 });
  expect(
    getNearestFoodSource(home, [
      { type: "Farm", center: at(3) },
      { type: "Supermarket", center: { q: 0, r: -3 } },
    ]),
  ).toEqual({ type: "Farm", distance: 6 });
});

test("without a food source or a home nobody is supplied", () => {
  expect(hasFoodSource(home, [])).toBe(false);
  expect(hasFoodSource(undefined, [{ center: { q: 0, r: 0 } }])).toBe(false);
});
