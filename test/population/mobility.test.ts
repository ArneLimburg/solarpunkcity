import { expect, test } from "vitest";
import {
  BIKE_MAX_AGE,
  BIKE_MIN_AGE,
  BIKE_RADIUS,
  canBike,
  getReach,
  hasBikeCustomer,
} from "../../src/population/mobility";

const workshop = { q: 0, r: 0 };

test("the constants are as specified", () => {
  expect([BIKE_RADIUS, BIKE_MIN_AGE, BIKE_MAX_AGE]).toEqual([8, 10, 74]);
});

test("residents aged 10 to 74 can bike", () => {
  expect(canBike(9)).toBe(false);
  expect(canBike(10)).toBe(true);
  expect(canBike(74)).toBe(true);
  expect(canBike(75)).toBe(false);
});

test("a resident near a workshop reaches 8 tiles, everyone else 4", () => {
  const at = (q: number, age = 30) => ({ age, home: { q, r: 0 } });
  expect(getReach(at(4), [workshop])).toBe(8);
  expect(getReach(at(5), [workshop])).toBe(4);
  expect(getReach(at(4, 9), [workshop])).toBe(4);
  expect(getReach(at(4, 75), [workshop])).toBe(4);
  expect(getReach(at(4), [])).toBe(4);
  expect(getReach({ age: 30, home: undefined }, [workshop])).toBe(4);
  expect(getReach(at(5), [{ q: 9, r: 0 }, workshop])).toBe(8);
});

test("a workshop needs a resident who can bike in its neighborhood", () => {
  const resident = (q: number, age: number) => ({ age, home: { q, r: 0 } });
  expect(hasBikeCustomer(workshop, [resident(4, 10)])).toBe(true);
  expect(hasBikeCustomer(workshop, [resident(5, 30)])).toBe(false);
  expect(hasBikeCustomer(workshop, [resident(1, 9), resident(1, 75)])).toBe(
    false,
  );
  expect(hasBikeCustomer(workshop, [{ age: 30, home: undefined }])).toBe(false);
});
