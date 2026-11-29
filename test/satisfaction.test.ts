import { expect, test } from "vitest";
import {
  calculateSatisfaction,
  getFoodFactor,
  getResidentScore,
  type SatisfactionInput,
  type SatisfactionResident,
} from "../src/satisfaction";

const input: SatisfactionInput = {
  ecology: 80,
  laborFactor: 100,
  foodFactor: 100,
};
const adult: SatisfactionResident = { stage: "Adult", schoolStatus: undefined };
const retiree: SatisfactionResident = {
  stage: "Retired",
  schoolStatus: undefined,
};
const child = (
  schoolStatus: SatisfactionResident["schoolStatus"],
): SatisfactionResident => ({ stage: "Child", schoolStatus });
const toddler: SatisfactionResident = {
  stage: "Child",
  schoolStatus: undefined,
};

const mixed = [
  adult,
  adult,
  retiree,
  child("enrolled"),
  child("waiting"),
  toddler,
];

function contributionSum(
  residents: SatisfactionResident[],
  value: SatisfactionInput,
): number {
  return calculateSatisfaction(residents, value).factors.reduce(
    (sum, { contribution }) => sum + contribution,
    0,
  );
}

test("the food factor is the covered share of the demand", () => {
  expect(getFoodFactor(5, 10)).toBe(50);
  expect(getFoodFactor(20, 10)).toBe(100);
  expect(getFoodFactor(0, 0)).toBe(100);
});

test("covering a food shortage raises satisfaction", () => {
  const hungry = calculateSatisfaction(mixed, { ...input, foodFactor: 40 });
  const fed = calculateSatisfaction(mixed, { ...input, foodFactor: 100 });
  expect(fed.satisfaction).toBeGreaterThan(hungry.satisfaction);
});

test("lower ecology lowers satisfaction", () => {
  const green = calculateSatisfaction(mixed, input);
  const gray = calculateSatisfaction(mixed, { ...input, ecology: 30 });
  expect(gray.satisfaction).toBeLessThan(green.satisfaction);
});

test("high unemployment lowers satisfaction compared to balanced staffing", () => {
  const balanced = calculateSatisfaction(mixed, { ...input, laborFactor: 100 });
  const unemployed = calculateSatisfaction(mixed, { ...input, laborFactor: 0 });
  expect(unemployed.satisfaction).toBeLessThan(balanced.satisfaction);
});

test("a child with a school place scores higher", () => {
  expect(getResidentScore(child("enrolled"), input)).toBeGreaterThan(
    getResidentScore(child("waiting"), input),
  );
  expect(getResidentScore(child("noReachableSchool"), input)).toBe(
    getResidentScore(child("waiting"), input),
  );
  expect(getResidentScore(child("enrolled"), input)).toBeCloseTo(
    (80 + 100 + 100) / 3,
  );
});

test("the school factor does not affect adults and retirees", () => {
  expect(getResidentScore(adult, input)).toBeCloseTo((80 + 100 + 100) / 3);
  expect(getResidentScore(retiree, input)).toBeCloseTo(90);
  const school = calculateSatisfaction([adult, retiree], input).factors.find(
    ({ id }) => id === "school",
  )!;
  expect(school.residents).toBe(0);
  expect(school.contribution).toBe(0);
});

test("the labor factor affects only adults", () => {
  const low = { ...input, laborFactor: 0 };
  expect(getResidentScore(retiree, low)).toBe(getResidentScore(retiree, input));
  expect(getResidentScore(child("enrolled"), low)).toBe(
    getResidentScore(child("enrolled"), input),
  );
  expect(getResidentScore(adult, low)).toBeLessThan(
    getResidentScore(adult, input),
  );
});

test("50 plus the contributions equals the city satisfaction", () => {
  for (const value of [
    input,
    { ecology: 20, laborFactor: 30, foodFactor: 60 },
  ]) {
    const { satisfaction } = calculateSatisfaction(mixed, value);
    expect(50 + contributionSum(mixed, value)).toBeCloseTo(satisfaction, 9);
  }
});

test("the factors report scores and counts", () => {
  const { factors } = calculateSatisfaction(mixed, input);
  expect(factors.map(({ id }) => id)).toEqual([
    "ecology",
    "labor",
    "food",
    "school",
  ]);
  const [ecology, labor, , school] = factors;
  expect(ecology.score).toBe(80);
  expect(ecology.residents).toBe(6);
  expect(labor.residents).toBe(2);
  expect(school.residents).toBe(2);
  expect(school.score).toBe(50);
  expect(school.withoutPlace).toBe(1);
});

test("a settlement without children or without adults divides by nothing", () => {
  const noChildren = calculateSatisfaction([adult, retiree], input);
  expect(Number.isFinite(noChildren.satisfaction)).toBe(true);
  expect(noChildren.factors[3].score).toBe(100);
  const noAdults = calculateSatisfaction([child("enrolled"), retiree], {
    ...input,
    foodFactor: 0,
  });
  expect(Number.isFinite(noAdults.satisfaction)).toBe(true);
  expect(noAdults.factors[1].score).toBe(100);
});

test("a settlement without residents is judged by ecology and food", () => {
  const empty = calculateSatisfaction([], { ...input, foodFactor: 60 });
  expect(empty.satisfaction).toBeCloseTo(70);
  expect(empty.factors.every(({ residents }) => residents === 0)).toBe(true);
  expect(50 + contributionSum([], { ...input, foodFactor: 60 })).toBeCloseTo(
    70,
  );
});
