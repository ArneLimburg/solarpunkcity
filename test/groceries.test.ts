import { expect, test } from "vitest";
import { hasFoodSource, isFoodSource } from "../src/groceries";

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

test("without a food source or a home nobody is supplied", () => {
  expect(hasFoodSource(home, [])).toBe(false);
  expect(hasFoodSource(undefined, [{ q: 0, r: 0 }])).toBe(false);
});
