import { expect, test } from "vitest";
import {
  calculateSatisfaction,
  getFoodFactor,
  getResidentScore,
  type SatisfactionInput,
  type SatisfactionResident,
} from "../../src/population/satisfaction";

const input: SatisfactionInput = {
  ecology: 80,
  laborFactor: 100,
  foodFactor: 100,
};
const adult: SatisfactionResident = {
  id: 1,
  parentIds: [],
  stage: "Adult",
  schoolStatus: undefined,
  leisure: true,
  groceries: undefined,
};
const retiree: SatisfactionResident = {
  id: 2,
  parentIds: [],
  stage: "Retired",
  schoolStatus: undefined,
  leisure: true,
  groceries: undefined,
};
const child = (
  schoolStatus: SatisfactionResident["schoolStatus"],
): SatisfactionResident => ({
  id: 3,
  parentIds: [],
  stage: "Child",
  schoolStatus,
  leisure: true,
  groceries: undefined,
});
const toddler: SatisfactionResident = {
  id: 4,
  parentIds: [],
  stage: "Child",
  schoolStatus: undefined,
  leisure: true,
  groceries: undefined,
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
    (80 + 100 + 100 + 100) / 4,
  );
});

test("the school factor does not affect adults and retirees", () => {
  expect(getResidentScore(adult, input)).toBeCloseTo(
    (80 + 100 + 100 + 100) / 4,
  );
  expect(getResidentScore(retiree, input)).toBeCloseTo((80 + 100 + 100) / 3);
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
    "leisure",
    "groceries",
    "childrenWellBeing",
    "retiredParentsWellBeing",
  ]);
  const [ecology, labor, , school, leisure] = factors;
  expect(leisure.residents).toBe(6);
  expect(leisure.score).toBe(100);
  expect(leisure.withoutAccess).toBe(0);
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

const withoutLeisure = (resident: SatisfactionResident) => ({
  ...resident,
  leisure: false,
});

test("the leisure factor is 100 with access and 0 without, and counts who has none", () => {
  expect(getResidentScore(withoutLeisure(adult), input)).toBeCloseTo(
    (80 + 100 + 100) / 4,
  );
  const { factors } = calculateSatisfaction(
    [adult, withoutLeisure(adult), withoutLeisure(retiree)],
    input,
  );
  const leisure = factors.find(({ id }) => id === "leisure")!;
  expect(leisure.residents).toBe(3);
  expect(leisure.score).toBeCloseTo(100 / 3);
  expect(leisure.withoutAccess).toBe(2);
});

test("the groceries factor applies to all ages as one more equal factor", () => {
  const supplied = (resident: SatisfactionResident) => ({
    ...resident,
    groceries: true,
  });
  const unsupplied = (resident: SatisfactionResident) => ({
    ...resident,
    groceries: false,
  });
  // each resident with the number of factors that applied before
  const cases: [SatisfactionResident, number][] = [
    [adult, 4],
    [retiree, 3],
    [child("enrolled"), 4],
    [toddler, 3],
  ];
  for (const [resident, factors] of cases) {
    const sum = getResidentScore(resident, input) * factors;
    expect(getResidentScore(supplied(resident), input)).toBeCloseTo(
      (sum + 100) / (factors + 1),
    );
    expect(getResidentScore(unsupplied(resident), input)).toBeCloseTo(
      sum / (factors + 1),
    );
  }
  const { factors } = calculateSatisfaction(
    [supplied(adult), unsupplied(retiree), unsupplied(toddler)],
    input,
  );
  const groceries = factors.find(({ id }) => id === "groceries")!;
  expect(groceries.residents).toBe(3);
  expect(groceries.score).toBeCloseTo(100 / 3);
  expect(groceries.withoutAccess).toBe(2);
});

test("without any leisure access satisfaction is capped at 50 and the cap explains it", () => {
  const residents = [adult, retiree].map(withoutLeisure);
  const rich = { ecology: 100, laborFactor: 100, foodFactor: 100 };
  const report = calculateSatisfaction(residents, rich);
  // adult: (100 + 100 + 100 + 0) / 4 = 75, retiree: (100 + 100 + 0) / 3
  const uncapped = (75 + 200 / 3) / 2;
  expect(uncapped).toBeGreaterThan(50);
  expect(report.satisfaction).toBe(50);
  const cap = report.factors.find(({ id }) => id === "leisureCap")!;
  expect(cap.contribution).toBeCloseTo(50 - uncapped);
  expect(50 + contributionSum(residents, rich)).toBeCloseTo(50);
});

test("one resident with access lifts the cap", () => {
  const rich = { ecology: 100, laborFactor: 100, foodFactor: 100 };
  const residents = [withoutLeisure(adult), retiree];
  const report = calculateSatisfaction(residents, rich);
  expect(report.satisfaction).toBeGreaterThan(50);
  expect(report.factors.some(({ id }) => id === "leisureCap")).toBe(false);
});

test("a satisfaction of 50 or less has nothing to cap", () => {
  const poor = { ecology: 0, laborFactor: 0, foodFactor: 0 };
  const residents = [withoutLeisure(adult)];
  const report = calculateSatisfaction(residents, poor);
  expect(report.satisfaction).toBe(0);
  expect(report.factors.some(({ id }) => id === "leisureCap")).toBe(false);
});

test("a settlement without residents is judged by ecology and food", () => {
  const empty = calculateSatisfaction([], { ...input, foodFactor: 60 });
  expect(empty.satisfaction).toBeCloseTo(70);
  expect(empty.factors.every(({ residents }) => residents === 0)).toBe(true);
  expect(50 + contributionSum([], { ...input, foodFactor: 60 })).toBeCloseTo(
    70,
  );
});

const family = (
  id: number,
  stage: SatisfactionResident["stage"],
  parentIds: number[] = [],
): SatisfactionResident => ({
  id,
  parentIds,
  stage,
  schoolStatus: undefined,
  leisure: undefined,
  groceries: undefined,
});

test("the penalties follow the base scores of children and retired parents", () => {
  // food 0 and ecology e: a retiree and a minor without school score e / 2
  const run = (ecology: number, residents: SatisfactionResident[]) =>
    calculateSatisfaction(residents, {
      ecology,
      laborFactor: 100,
      foodFactor: 0,
    });
  // the adult's base is (e + 100 + 0) / 3; children and retirees e / 2
  // children at base 30 (e = 60): shortfall 20 -> penalty 4
  const kid = family(10, "Child", [1]);
  const parent = family(1, "Adult");
  const one = run(60, [parent, kid]);
  const adultBase = (60 + 100 + 0) / 3;
  expect(one.satisfaction).toBeCloseTo((adultBase - 4 + 30) / 2, 9);
  const childrenFactor = one.factors.find(
    ({ id }) => id === "childrenWellBeing",
  )!;
  expect(childrenFactor.contribution).toBeCloseTo(-2, 9);
  // a retired parent at base 20 (e = 40): shortfall 30 -> penalty 6
  const grandma = family(5, "Retired");
  const adultOfGrandma = family(1, "Adult", [5]);
  const two = run(40, [adultOfGrandma, grandma]);
  expect(two.satisfaction).toBeCloseTo(((40 + 100) / 3 - 6 + 20) / 2, 9);
  const parentsFactor = two.factors.find(
    ({ id }) => id === "retiredParentsWellBeing",
  )!;
  expect(parentsFactor.contribution).toBeCloseTo(-3, 9);
  expect(parentsFactor.residents).toBe(1);
  // both
  const both = run(40, [
    family(1, "Adult", [5]),
    grandma,
    family(10, "Child", [1]),
  ]);
  expect(both.satisfaction).toBeCloseTo(
    ((40 + 100) / 3 - 6 - 6 + 20 + 20) / 3,
    9,
  );
});

test("the penalty is capped, relatives of other kinds and retirees do not count", () => {
  const run = (residents: SatisfactionResident[]) =>
    calculateSatisfaction(residents, {
      ecology: 0,
      laborFactor: 100,
      foodFactor: 0,
    });
  // a child at base 0 has the largest shortfall, 50: 20 % of it is the cap of
  // 10 points; the adult (base 33) loses 10, the child keeps 0 (contribution -5)
  const capped = run([family(1, "Adult"), family(10, "Child", [1])]);
  expect(capped.factors[6].contribution).toBeCloseTo(-5, 9);
  // an adult child of a retiree and a parent under 65 do not count
  const noPenalty = run([
    family(1, "Adult", [2]),
    family(2, "Adult"),
    family(3, "Adult", [2]),
  ]);
  expect(noPenalty.factors[6].contribution).toBe(0);
  expect(noPenalty.factors[7].contribution).toBe(0);
  // a retiree with a retired parent gets no penalty
  const retired = run([family(1, "Retired", [2]), family(2, "Retired")]);
  expect(retired.factors[7].contribution).toBe(0);
});

test("relatives who left do not count, the order does not matter", () => {
  const generation = [
    family(5, "Retired"),
    family(1, "Adult", [5]),
    family(10, "Child", [1]),
  ];
  const value = { ecology: 20, laborFactor: 100, foodFactor: 0 };
  const forward = calculateSatisfaction(generation, value);
  const backward = calculateSatisfaction([...generation].reverse(), value);
  expect(backward.satisfaction).toBeCloseTo(forward.satisfaction, 9);
  const withoutParent = calculateSatisfaction(generation.slice(1), value);
  expect(
    withoutParent.factors.find(({ id }) => id === "retiredParentsWellBeing")!
      .contribution,
  ).toBe(0);
});

test("with the clamp cutting nothing, contributions match the satisfaction", () => {
  const residents = [
    family(5, "Retired"),
    family(1, "Adult", [5]),
    family(10, "Child", [1]),
  ];
  const value = { ecology: 60, laborFactor: 100, foodFactor: 50 };
  const { satisfaction } = calculateSatisfaction(residents, value);
  expect(50 + contributionSum(residents, value)).toBeCloseTo(satisfaction, 9);
});

test("a low base score is clamped at 0", () => {
  const residents = [family(1, "Adult"), family(10, "Child", [1])];
  const { satisfaction } = calculateSatisfaction(residents, {
    ecology: 0,
    laborFactor: 0,
    foodFactor: 0,
  });
  expect(satisfaction).toBe(0);
});
