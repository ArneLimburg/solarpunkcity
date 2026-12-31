import { expect, test } from "vitest";
import {
  calculateSatisfaction,
  getDailyLifeScore,
  getFoodFactor,
  getResidentScore,
  type FactorReport,
  type SatisfactionInput,
  type SatisfactionResident,
} from "../../src/population/satisfaction";

const input: SatisfactionInput = {
  ecology: 80,
  workShare: 0.8, // 20 % free labor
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

test("overloaded adults lower satisfaction compared to balanced work", () => {
  const balanced = calculateSatisfaction(mixed, { ...input, workShare: 0.8 });
  const overloaded = calculateSatisfaction(mixed, { ...input, workShare: 1 });
  expect(overloaded.satisfaction).toBeLessThan(balanced.satisfaction);
});

test("a child with a school place scores higher", () => {
  expect(getResidentScore(child("enrolled"), input)).toBeGreaterThan(
    getResidentScore(child("waiting"), input),
  );
  expect(getResidentScore(child("noReachableSchool"), input)).toBe(
    getResidentScore(child("waiting"), input),
  );
  // ecology, daily life (r = 0.5 with leisure), food, school
  expect(getResidentScore(child("enrolled"), input)).toBeCloseTo(
    (80 + 100 + 100 + 100) / 4,
  );
});

test("a child at a school reachable only by bike scores 70 % of the school score", () => {
  const byBike = { ...child("enrolled"), bikeSchool: true };
  expect(getResidentScore(byBike, input)).toBeCloseTo(
    (80 + 100 + 100 + 70) / 4,
  );
  const normal = { ...byBike, classSize: 32.5 };
  expect(getResidentScore(normal, input)).toBeCloseTo(
    (80 + 100 + 100 + 60 * 0.7) / 4,
  );
  // without a place the score stays 0
  expect(
    getResidentScore({ ...child("waiting"), bikeSchool: true }, input),
  ).toBe(getResidentScore(child("waiting"), input));
  const school = calculateSatisfaction(
    [byBike, { ...child("waiting"), bikeSchool: true }],
    input,
  ).factors.find(({ id }) => id === "school")!;
  expect(school.byBike).toBe(1);
});

test("the school factor does not affect adults and retirees", () => {
  expect(getResidentScore(adult, input)).toBeCloseTo((80 + 100 + 100) / 3);
  expect(getResidentScore(retiree, input)).toBeCloseTo((80 + 100 + 100) / 3);
  const school = calculateSatisfaction([adult, retiree], input).factors.find(
    ({ id }) => id === "school",
  )!;
  expect(school.residents).toBe(0);
  expect(school.contribution).toBe(0);
});

test("the work share affects only adults", () => {
  const high = { ...input, workShare: 1 };
  expect(getResidentScore(retiree, high)).toBe(
    getResidentScore(retiree, input),
  );
  expect(getResidentScore(child("enrolled"), high)).toBe(
    getResidentScore(child("enrolled"), input),
  );
  expect(getResidentScore(adult, high)).toBeLessThan(
    getResidentScore(adult, input),
  );
});

test("the daily life score follows the remaining time", () => {
  // overloaded: 0 at r = -0.25, 50 at r = 0, 100 at r = 0.10
  expect(getDailyLifeScore(-0.5, 0)).toBe(0);
  expect(getDailyLifeScore(-0.25, 0)).toBeCloseTo(0);
  expect(getDailyLifeScore(-0.125, 0)).toBeCloseTo(25);
  expect(getDailyLifeScore(0, 0)).toBe(50);
  expect(getDailyLifeScore(0.05, 0)).toBeCloseTo(75);
  // free time: leisure time received is not empty
  expect(getDailyLifeScore(0.1, 0)).toBe(100);
  expect(getDailyLifeScore(0.25, 0)).toBe(100);
  expect(getDailyLifeScore(0.5, 0)).toBeCloseTo(50);
  expect(getDailyLifeScore(0.75, 0)).toBeCloseTo(0);
  expect(getDailyLifeScore(1, 0)).toBe(0);
  expect(getDailyLifeScore(1, 1)).toBe(100);
  // partly filled: r = 1 with 0.5 received leaves 0.5 empty
  expect(getDailyLifeScore(1, 0.5)).toBeCloseTo(50);
});

test("daily life counts the residents with only part of their time filled", () => {
  // r = 1 for a retiree; 0.9 filled leaves 0.1 empty (still fine)
  const nearly = dailyLifeOf([{ ...retiree, leisureTime: 0.9 }], 0.5);
  expect(nearly.score).toBe(100);
  expect(nearly.partialAccess).toBe(1);
  expect(nearly.withoutAccess).toBe(0);
  // 0.5 filled leaves 0.5 empty: score 50
  const half = dailyLifeOf([{ ...retiree, leisureTime: 0.5 }], 0.5);
  expect(half.score).toBeCloseTo(50);
  expect(half.partialAccess).toBe(1);
  // all filled, nothing received, and a site without time to use
  const full = dailyLifeOf([{ ...retiree, leisureTime: 1 }], 0.5);
  expect(full.partialAccess).toBe(0);
  const none = dailyLifeOf([{ ...retiree, leisureTime: 0 }], 0.5);
  expect(none.partialAccess).toBe(0);
  expect(none.withoutAccess).toBe(1);
  // r <= 0: nobody without access even if nothing was received
  const busy = dailyLifeOf([{ ...adult, leisure: false }], 1);
  expect(busy.withoutAccess).toBe(0);
});

const dailyLifeOf = (
  residents: SatisfactionResident[],
  workShare: number,
): FactorReport =>
  calculateSatisfaction(residents, { ...input, workShare }).factors.find(
    ({ id }) => id === "dailyLife",
  )!;

test("daily life of adults with and without children and leisure", () => {
  const parent = { ...adult, id: 1 };
  // leisure undefined: the factor does not apply to the child, only to the parent
  const kid = {
    ...child("enrolled"),
    id: 10,
    parentIds: [1],
    leisure: undefined,
  };
  const other = { ...adult, id: 2, leisure: false };
  // childless adult without leisure: free 75 % -> 0, 50 % -> 50, 20 % -> 100
  expect(dailyLifeOf([other], 0.25).score).toBeCloseTo(0);
  expect(dailyLifeOf([other], 0.5).score).toBeCloseTo(50);
  expect(dailyLifeOf([other], 0.8).score).toBe(100);
  expect(dailyLifeOf([other], 0).score).toBe(0);
  expect(dailyLifeOf([{ ...other, leisure: true }], 0.25).score).toBe(100);
  // parent: free 35 % -> 100, 25 % -> 50, 10 % -> 20, 0 % -> 0
  const scoreOf = (workShare: number) =>
    dailyLifeOf([parent, kid], workShare).score;
  expect(scoreOf(0.65)).toBeCloseTo(100);
  expect(scoreOf(0.75)).toBeCloseTo(50);
  expect(scoreOf(0.9)).toBeCloseTo(20);
  expect(scoreOf(1)).toBeCloseTo(0);
  // a parent without leisure at 75 % free: r = 0.5 -> 50
  const lonely = { ...parent, leisure: false };
  expect(dailyLifeOf([lonely, kid], 0.25).score).toBeCloseTo(50);
});

test("daily life of school children, small children and retirees", () => {
  const without = (resident: SatisfactionResident) => ({
    ...resident,
    leisure: false,
  });
  // enrolled: 100 with leisure, 50 without (r = 0.5)
  expect(dailyLifeOf([child("enrolled")], 0.5).score).toBe(100);
  expect(dailyLifeOf([without(child("enrolled"))], 0.5).score).toBeCloseTo(50);
  // not enrolled, 3-5 and retirees: r = 1
  for (const resident of [child("waiting"), toddler, retiree]) {
    expect(dailyLifeOf([resident], 0.5).score).toBe(100);
    expect(dailyLifeOf([without(resident)], 0.5).score).toBe(0);
  }
  // children under 3 have no leisure value: the factor does not apply
  const baby = { ...toddler, leisure: undefined };
  expect(dailyLifeOf([baby], 0.5).residents).toBe(0);
  // grown children do not take family time
  const parent = { ...adult, id: 1 };
  const grown = { ...adult, id: 11, parentIds: [1] };
  expect(dailyLifeOf([parent, grown], 0.75).overloaded).toBe(0);
});

test("daily life counts the residents without leisure and the overloaded", () => {
  const parent = { ...adult, id: 1 };
  const kid = { ...child("enrolled"), id: 10, parentIds: [1] };
  const report = dailyLifeOf(
    [parent, kid, { ...retiree, leisure: false }, { ...toddler, id: 5 }],
    0.9,
  );
  expect(report.residents).toBe(4);
  expect(report.withoutAccess).toBe(1);
  // the parent: r = 1 - 0.9 - 0.25 < 0; the child r = 0.5; toddler 1
  expect(report.overloaded).toBe(1);
  expect(dailyLifeOf([adult], 0.85).overloaded).toBe(0);
  expect(dailyLifeOf([adult], 0.95).overloaded).toBe(1);
});

test("50 plus the contributions equals the city satisfaction", () => {
  for (const value of [
    input,
    { ecology: 20, workShare: 0.3, foodFactor: 60 },
  ]) {
    const { satisfaction } = calculateSatisfaction(mixed, value);
    expect(50 + contributionSum(mixed, value)).toBeCloseTo(satisfaction, 9);
  }
});

test("the factors report scores and counts", () => {
  const { factors } = calculateSatisfaction(mixed, input);
  expect(factors.map(({ id }) => id)).toEqual([
    "ecology",
    "dailyLife",
    "food",
    "school",
    "groceries",
    "care",
    "childrenWellBeing",
    "retiredParentsWellBeing",
    "windNoise",
    "workNoise",
  ]);
  const [ecology, dailyLife, , school] = factors;
  expect(dailyLife.residents).toBe(6);
  expect(dailyLife.score).toBe(100);
  expect(dailyLife.withoutAccess).toBe(0);
  expect(dailyLife.overloaded).toBe(0);
  expect(ecology.score).toBe(80);
  expect(ecology.residents).toBe(6);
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

test("daily life counts who has no leisure access", () => {
  // adult at 20 % free: r = 0.2 is fine; the retiree without leisure scores 0
  const { factors } = calculateSatisfaction(
    [adult, withoutLeisure(adult), withoutLeisure(retiree)],
    input,
  );
  const dailyLife = factors.find(({ id }) => id === "dailyLife")!;
  expect(dailyLife.residents).toBe(3);
  expect(dailyLife.score).toBeCloseTo(200 / 3);
  expect(dailyLife.withoutAccess).toBe(2);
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
    [adult, 3],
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

test("without any leisure access satisfaction is no longer capped", () => {
  const residents = [adult, retiree].map(withoutLeisure);
  const rich = { ecology: 100, workShare: 0.8, foodFactor: 100 };
  const report = calculateSatisfaction(residents, rich);
  // adult (r = 0.2): 100 everywhere; retiree without leisure: (100 + 0 + 100) / 3
  expect(report.satisfaction).toBeCloseTo((100 + 200 / 3) / 2);
  expect(report.satisfaction).toBeGreaterThan(50);
  expect(50 + contributionSum(residents, rich)).toBeCloseTo(
    report.satisfaction,
  );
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
      workShare: 0.8,
      foodFactor: 0,
    });
  // the adult's base is (e + 100 + 0) / 3; children and retirees e / 2
  // children at base 30 (e = 60): shortfall 20 -> penalty 4
  const kid = family(10, "Child", [1]);
  const parent = family(1, "Adult");
  const one = run(60, [parent, kid]);
  const adultBase = (60 + 0) / 2;
  expect(one.satisfaction).toBeCloseTo((adultBase - 4 + 30) / 2, 9);
  const childrenFactor = one.factors.find(
    ({ id }) => id === "childrenWellBeing",
  )!;
  expect(childrenFactor.contribution).toBeCloseTo(-2, 9);
  // a retired parent at base 20 (e = 40): shortfall 30 -> penalty 6
  const grandma = family(5, "Retired");
  const adultOfGrandma = family(1, "Adult", [5]);
  const two = run(40, [adultOfGrandma, grandma]);
  expect(two.satisfaction).toBeCloseTo((40 / 2 - 6 + 20) / 2, 9);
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
  expect(both.satisfaction).toBeCloseTo((40 / 2 - 6 - 6 + 20 + 20) / 3, 9);
});

test("the penalty is capped, relatives of other kinds and retirees do not count", () => {
  const run = (residents: SatisfactionResident[]) =>
    calculateSatisfaction(residents, {
      ecology: 0,
      workShare: 0.8,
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
  const value = { ecology: 20, workShare: 0.8, foodFactor: 0 };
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
  const value = { ecology: 60, workShare: 0.8, foodFactor: 50 };
  const { satisfaction } = calculateSatisfaction(residents, value);
  expect(50 + contributionSum(residents, value)).toBeCloseTo(satisfaction, 9);
});

test("a low base score is clamped at 0", () => {
  const residents = [family(1, "Adult"), family(10, "Child", [1])];
  const { satisfaction } = calculateSatisfaction(residents, {
    ecology: 0,
    workShare: 1,
    foodFactor: 0,
  });
  expect(satisfaction).toBe(0);
});

test("a family factor names the weakest factor of the affected group", () => {
  const run = (
    residents: SatisfactionResident[],
    value: Partial<SatisfactionInput> = {},
  ) =>
    calculateSatisfaction(residents, {
      ecology: 60,
      workShare: 0.8,
      foodFactor: 100,
      ...value,
    });
  const weakest = (report: ReturnType<typeof run>, id: FactorReport["id"]) =>
    report.factors.find((factor) => factor.id === id)!.weakestFactor;
  // minor children: food 0 is below ecology 60
  const kids = run([family(1, "Adult"), family(10, "Child", [1])], {
    foodFactor: 0,
  });
  expect(weakest(kids, "childrenWellBeing")).toBe("food");
  // a child without a school place: school (0) is the weakest
  const waiting = {
    ...family(10, "Child", [1]),
    schoolStatus: "waiting" as const,
  };
  expect(
    weakest(
      run([family(1, "Adult"), waiting], { ecology: 30 }),
      "childrenWellBeing",
    ),
  ).toBe("school");
  // retired parents: groceries 0; the other group stays unset
  const retired = { ...family(5, "Retired"), groceries: false };
  const parents = run([family(1, "Adult", [5]), retired], { ecology: 40 });
  expect(weakest(parents, "retiredParentsWellBeing")).toBe("groceries");
  expect(weakest(parents, "childrenWellBeing")).toBeUndefined();
  // nobody is worried: nothing is named
  const fine = run([family(1, "Adult", [5]), family(5, "Retired")], {
    ecology: 100,
  });
  expect(weakest(fine, "retiredParentsWellBeing")).toBeUndefined();
  // the group is averaged: only the factor with the lowest average counts
  const twoKids = run(
    [
      family(1, "Adult"),
      { ...family(10, "Child", [1]), groceries: false },
      { ...family(11, "Child", [1]), groceries: true },
    ],
    { ecology: 30, foodFactor: 100 },
  );
  expect(weakest(twoKids, "childrenWellBeing")).toBe("ecology");
});

test("daily life counts the overloaded residents who are parents", () => {
  const parent = { ...adult, id: 1 };
  const kid = { ...child("enrolled"), id: 10, parentIds: [1] };
  const lonely = { ...adult, id: 2 };
  const report = calculateSatisfaction([parent, lonely, kid], {
    ...input,
    workShare: 0.95,
  });
  const dailyLife = report.factors.find(({ id }) => id === "dailyLife")!;
  expect(dailyLife.overloaded).toBe(2);
  expect(dailyLife.overloadedParents).toBe(1);
});

test("the noise penalty lowers the city satisfaction by its share", () => {
  const residents = [{ ...adult, noisePenalty: 20 }, retiree];
  const base = calculateSatisfaction([adult, retiree], input);
  // two residents, one of them 20 points lower: 10 points less in the city
  const noisy = calculateSatisfaction(residents, input);
  expect(noisy.satisfaction).toBeCloseTo(base.satisfaction - 10, 9);
  const factor = noisy.factors.find(({ id }) => id === "windNoise")!;
  expect(factor.residents).toBe(1);
  expect(factor.contribution).toBeCloseTo(-10, 9);
  expect(factor.score).toBe(80);
  expect(50 + contributionSum(residents, input)).toBeCloseTo(
    noisy.satisfaction,
    9,
  );
});

test("the condition of the home lowers the satisfaction and adds its row only when homes are worn", () => {
  const base = calculateSatisfaction([adult, retiree], input);
  expect(base.factors.some(({ id }) => id === "homeCondition")).toBe(false);
  const worn = calculateSatisfaction(
    [{ ...adult, conditionPenalty: 10 }, retiree],
    input,
  );
  // two residents, one of them 10 points lower: 5 points less in the city
  expect(worn.satisfaction).toBeCloseTo(base.satisfaction - 5, 9);
  const factor = worn.factors.find(({ id }) => id === "homeCondition")!;
  expect(factor.residents).toBe(1);
  expect(factor.contribution).toBeCloseTo(-5, 9);
  expect(factor.score).toBe(90);
});

test("the way to work lowers the satisfaction and adds its row only for long ways", () => {
  const base = calculateSatisfaction([adult, retiree], input);
  expect(base.factors.some(({ id }) => id === "commute")).toBe(false);
  const far = calculateSatisfaction(
    [{ ...adult, commutePenalty: 20 }, retiree],
    input,
  );
  expect(far.satisfaction).toBeCloseTo(base.satisfaction - 10, 9);
  const factor = far.factors.find(({ id }) => id === "commute")!;
  expect(factor.residents).toBe(1);
  expect(factor.contribution).toBeCloseTo(-10, 9);
  expect(factor.score).toBe(80);
});

test("without noise the factor is empty, and a resident never falls below 0", () => {
  const quiet = calculateSatisfaction(mixed, input);
  const factor = quiet.factors.find(({ id }) => id === "windNoise")!;
  expect(factor).toMatchObject({ residents: 0, contribution: 0, score: 100 });
  const low = calculateSatisfaction([{ ...adult, noisePenalty: 20 }], {
    ecology: 0,
    workShare: 1,
    foodFactor: 0,
  });
  expect(low.satisfaction).toBe(0);
});

test("work noise is shared by all adults: 10 of 40 adults at distance 1", () => {
  const adults = Array.from({ length: 40 }, (_, i) => ({
    ...adult,
    id: i + 1,
  }));
  const base = calculateSatisfaction(adults, input);
  const noisy = calculateSatisfaction(adults, {
    ...input,
    workNoise: { workers: 10, points: 100 },
  });
  const factor = noisy.factors.find(({ id }) => id === "workNoise")!;
  expect(factor.residents).toBe(10);
  expect(factor.score).toBeCloseTo(97.5);
  expect(factor.contribution).toBeCloseTo(-2.5);
  expect(noisy.satisfaction).toBeCloseTo(base.satisfaction - 2.5);
});

test("work noise lowers only adults and adds to the home noise", () => {
  const residents = [
    { ...adult, id: 1, noisePenalty: 20 },
    { ...adult, id: 2 },
    { ...retiree, id: 3 },
    { ...child(undefined), id: 4 },
  ];
  const base = calculateSatisfaction(residents, input);
  const noisy = calculateSatisfaction(residents, {
    ...input,
    workNoise: { workers: 2, points: 20 },
  });
  // both adults lose 10 (sum 20 over 4 residents = 5)
  const factor = noisy.factors.find(({ id }) => id === "workNoise")!;
  expect(factor.contribution).toBeCloseTo(-5);
  expect(noisy.satisfaction).toBeCloseTo(base.satisfaction - 5);
});

test("work noise without workers or adults has no effect", () => {
  const unchanged = calculateSatisfaction([adult], input);
  expect(
    calculateSatisfaction([adult], {
      ...input,
      workNoise: { workers: 0, points: 0 },
    }),
  ).toEqual(unchanged);
  const retired = calculateSatisfaction([retiree], input);
  expect(
    calculateSatisfaction([retiree], {
      ...input,
      workNoise: { workers: 3, points: 30 },
    }),
  ).toEqual(retired);
  const empty = calculateSatisfaction([], {
    ...input,
    workNoise: { workers: 3, points: 30 },
  });
  expect(empty.factors.find(({ id }) => id === "workNoise")).toMatchObject({
    score: 100,
    contribution: 0,
    residents: 0,
  });
});
