import { expect, test } from "vitest";
import {
  CARE_CAPACITY,
  drawForCare,
  getCareShare,
  getCareWorkersNeeded,
  getCaredFor,
  needsCare,
} from "../../src/population/care";

test.each([
  [0, 0],
  [64, 0],
  [65, 0.05],
  [70, 0.1],
  [72, 0.132],
  [75, 0.18],
  [80, 0.33],
  [85, 0.55],
  [90, 0.87],
  [95, 0.87],
  [120, 0.87],
])("the share of the residents aged %i who need care is %d", (age, share) => {
  expect(getCareShare(age)).toBeCloseTo(share, 10);
});

test("the share never falls with age", () => {
  for (let age = 1; age < 120; age++) {
    expect(getCareShare(age + 1)).toBeGreaterThanOrEqual(getCareShare(age));
  }
});

test("nobody under 65 needs care", () => {
  for (let id = 1; id <= 200; id++) {
    expect(needsCare(7, id, 64)).toBe(false);
  }
});

test("whoever needs care at 70 needs it at every later age", () => {
  let needy = 0;
  for (let id = 1; id <= 500; id++) {
    if (!needsCare(3, id, 70)) continue;
    needy++;
    for (let age = 70; age <= 120; age++) {
      expect(needsCare(3, id, age)).toBe(true);
    }
  }
  expect(needy).toBeGreaterThan(20);
  expect(needy).toBeLessThan(90);
});

test("about 87 % of the 95-year-olds need care", () => {
  const needy = Array.from({ length: 1000 }, (_, i) =>
    needsCare(5, i + 1, 95),
  ).filter(Boolean).length;
  expect(needy).toBeGreaterThan(820);
  expect(needy).toBeLessThan(920);
});

test("the same seed gives the same residents and another seed other ones", () => {
  const ids = Array.from({ length: 300 }, (_, i) => i + 1);
  const needy = (seed: number) => ids.filter((id) => needsCare(seed, id, 80));
  expect(needy(11)).toEqual(needy(11));
  expect(needy(11)).not.toEqual(needy(12));
  expect(drawForCare(11, 4)).toBe(drawForCare(11, 4));
  expect(drawForCare(11, 4)).toBeGreaterThanOrEqual(0);
  expect(drawForCare(11, 4)).toBeLessThan(1);
});

test.each([
  [0, 0],
  [1, 1],
  [5, 1],
  [6, 2],
  [50, 10],
])("%i residents need %i workers", (residents, workers) => {
  expect(getCareWorkersNeeded(residents, 10)).toBe(workers);
});

test("a care center has at most 10 workers and 50 residents", () => {
  expect(CARE_CAPACITY).toBe(50);
  expect(getCareWorkersNeeded(500, 10)).toBe(10);
});

test("a worker looks after 5 residents, the first (oldest) assigned", () => {
  const ids = Array.from({ length: 12 }, (_, i) => i);
  expect(getCaredFor(ids, 0)).toEqual([]);
  expect(getCaredFor(ids, 1)).toEqual(ids.slice(0, 5));
  expect(getCaredFor(ids, 3)).toEqual(ids);
});
