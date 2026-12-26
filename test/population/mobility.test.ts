import { expect, test } from "vitest";
import {
  BIKE_MAX_AGE,
  BIKE_MIN_AGE,
  canBike,
  getReach,
  hasBikeCustomer,
} from "../../src/population/mobility";
import { BIKE_REACH, WALK_REACH } from "../../src/population/reach";

const workshop = { q: 0, r: 0 };

test("the constants are as specified", () => {
  expect([WALK_REACH, BIKE_REACH, BIKE_MIN_AGE, BIKE_MAX_AGE]).toEqual([
    8, 16, 10, 74,
  ]);
});

test("residents aged 10 to 74 can bike", () => {
  expect(canBike(9)).toBe(false);
  expect(canBike(10)).toBe(true);
  expect(canBike(74)).toBe(true);
  expect(canBike(75)).toBe(false);
});

test("a resident near a workshop reaches 16 steps, everyone else 8", () => {
  // k hexes from the workshop on open land are 2k steps
  const at = (k: number, age = 30) => ({ age, home: { q: k, r: -k } });
  expect(getReach(at(4), [workshop])).toBe(16);
  expect(getReach(at(5), [workshop])).toBe(8);
  expect(getReach(at(4, 9), [workshop])).toBe(8);
  expect(getReach(at(4, 75), [workshop])).toBe(8);
  expect(getReach(at(4), [])).toBe(8);
  expect(getReach({ age: 30, home: undefined }, [workshop])).toBe(8);
  expect(getReach(at(5), [{ q: 9, r: -9 }, workshop])).toBe(16);
  expect(getReach(at(5), [{ q: 12, r: -12 }, workshop])).toBe(8);
});

test("a workshop needs a resident who can bike within 8 steps", () => {
  const resident = (k: number, age: number) => ({
    age,
    home: { q: k, r: -k },
  });
  expect(hasBikeCustomer(workshop, [resident(4, 10)])).toBe(true);
  expect(hasBikeCustomer(workshop, [resident(5, 30)])).toBe(false);
  expect(hasBikeCustomer(workshop, [resident(1, 9), resident(1, 75)])).toBe(
    false,
  );
  expect(hasBikeCustomer(workshop, [{ age: 30, home: undefined }])).toBe(false);
});
