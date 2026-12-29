import { expect, test } from "vitest";
import {
  calculateSatisfaction,
  getResidentScore,
  type SatisfactionInput,
  type SatisfactionResident,
} from "../../src/population/satisfaction";

const input: SatisfactionInput = {
  ecology: 100,
  workShare: 0.5,
  foodFactor: 100,
};

const retiree = (
  id: number,
  care: boolean | undefined,
): SatisfactionResident => ({
  id,
  parentIds: [],
  stage: "Retired",
  schoolStatus: undefined,
  leisure: true,
  groceries: true,
  care,
});

test("a resident who needs care scores 100 with care and 0 without", () => {
  // ecology, daily life, food, groceries and care at 100 / the same with care 0
  expect(getResidentScore(retiree(1, true), input)).toBe(100);
  expect(getResidentScore(retiree(1, false), input)).toBe(80);
});

test("a resident without need of care is judged without the factor", () => {
  expect(getResidentScore(retiree(1, undefined), input)).toBe(100);
});

test("the care factor weighs as much as the other factors", () => {
  const without = getResidentScore(retiree(1, false), input);
  const withoutGroceries = getResidentScore(
    { ...retiree(1, true), groceries: false },
    input,
  );
  expect(without).toBe(withoutGroceries);
});

test("an adult child feels the missing care of a retired parent", () => {
  const adult = (): SatisfactionResident => ({
    id: 2,
    parentIds: [1],
    stage: "Adult",
    schoolStatus: undefined,
    leisure: true,
    groceries: true,
  });
  const cared = calculateSatisfaction([retiree(1, true), adult()], input);
  const uncared = calculateSatisfaction([retiree(1, false), adult()], input);
  const retired = (report: typeof cared) =>
    report.factors.find(({ id }) => id === "retiredParentsWellBeing")!;
  expect(retired(cared).contribution).toBe(0);
  // the parent scores 80, below 50 there is no shortfall: no family penalty
  expect(retired(uncared).contribution).toBeLessThanOrEqual(0);
  expect(uncared.satisfaction).toBeLessThan(cared.satisfaction);
});

test("a retired parent with very low scores lowers the satisfaction of the adult child", () => {
  const weak: SatisfactionResident = {
    ...retiree(1, false),
    groceries: false,
    leisure: false,
  };
  const adult: SatisfactionResident = {
    id: 2,
    parentIds: [1],
    stage: "Adult",
    schoolStatus: undefined,
    leisure: true,
    groceries: true,
  };
  const poor = { ...input, ecology: 0, foodFactor: 0 };
  const report = calculateSatisfaction([weak, adult], poor);
  const family = report.factors.find(
    ({ id }) => id === "retiredParentsWellBeing",
  )!;
  expect(family.residents).toBe(1);
  expect(family.contribution).toBeLessThan(0);
  expect(family.weakestFactor).toBeDefined();
});

test("the care report counts the residents without care", () => {
  const report = calculateSatisfaction(
    [
      retiree(1, true),
      retiree(2, false),
      retiree(3, false),
      retiree(4, undefined),
    ],
    input,
  );
  const care = report.factors.find(({ id }) => id === "care")!;
  expect(care.residents).toBe(3);
  expect(care.withoutAccess).toBe(2);
  expect(care.score).toBeCloseTo(100 / 3);
});
