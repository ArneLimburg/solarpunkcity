import { getLifeStage, RETIREMENT_AGE, type LifeStage } from "./lifeStages";
import {
  BIKE_SCHOOL_FACTOR,
  getSchoolScore,
  OVERCROWDED_FROM,
  type SchoolStatus,
} from "./schools";

// Satisfaction per resident from explainable factors (pure, no React and no
// Babylon). Each factor scores 0-100; the resident score is the average of the
// factors that apply to the resident, the city satisfaction the average of the
// resident scores.

export type FactorId =
  | "ecology"
  | "dailyLife"
  | "food"
  | "school"
  | "groceries"
  | "care"
  | "childrenWellBeing"
  | "retiredParentsWellBeing"
  | "windNoise"
  | "workNoise"
  | "homeCondition"
  | "commute";

// time budget of a week: 1 = work or school + family + the rest
const SCHOOL_TIME = 0.5; // enrolled children of 6-17
const FAMILY_TIME = 0.25; // residents with a child under 18
const OVERLOAD_BELOW = 0.1; // remaining time below this counts as overloaded
const EMPTY_TIME_FREE = 0.25; // empty time up to this is fine
const EMPTY_TIME_MAX = 0.75; // empty time at which the score reaches 0
const EMPTY_EPSILON = 1e-9; // empty time below this is rounding

// adults lose 20 % of the average shortfall (below 50) of their minor children
// and of their retired parents, each group at most 10 points
const FAMILY_PENALTY_SHARE = 0.2;
const MAX_FAMILY_PENALTY = 10;
const FAMILY_FACTORS = [
  { id: "childrenWellBeing", key: "children" },
  { id: "retiredParentsWellBeing", key: "parents" },
] as const;

// what the factors look at in the last completed week
export type SatisfactionInput = {
  ecology: number; // 0-100
  workShare: number; // 0-1, share of the week an adult works (last tick)
  foodFactor: number; // 0-100
  // workers near a large wind turbine and the sum of their points; the adults
  // share the burden; 0 if omitted
  workNoise?: { workers: number; points: number };
};

export type SatisfactionResident = {
  id: number;
  parentIds: number[]; // IDs of the parents, also of those who left or died
  stage: LifeStage;
  schoolStatus: SchoolStatus | undefined; // undefined outside the school ages
  // average class size at the school of an enrolled child; 0 if omitted
  classSize?: number;
  // the enrolled child goes to a school reachable only by bike; false if omitted
  bikeSchool?: boolean;
  leisure: boolean | undefined; // access to a matching offer; undefined: n/a
  // leisure time received (resident-weeks); if omitted, a resident with access
  // receives all their remaining time
  leisureTime?: number;
  // a food source within the neighborhood of the home; undefined: n/a
  groceries: boolean | undefined;
  // whether a resident who needs care gets it; undefined: needs no care
  care?: boolean;
  // points lost to the noise of large wind turbines near the home; 0 if omitted
  noisePenalty?: number;
  // points lost to the condition of the home (maintenance); 0 if omitted
  conditionPenalty?: number;
  // points lost to the way to work; 0 if omitted
  commutePenalty?: number;
};

// the time that remains after work or school and family time (1 - w - f) for
// a resident aged 3 or older; undefined for children under 3
export function getRemainingTime(
  resident: SatisfactionResident,
  input: SatisfactionInput,
  hasMinorChild: boolean,
): number | undefined {
  if (resident.leisure === undefined) {
    return undefined;
  }
  const work =
    resident.stage === "Adult"
      ? input.workShare
      : resident.schoolStatus === "enrolled"
        ? SCHOOL_TIME
        : 0;
  return 1 - work - (hasMinorChild ? FAMILY_TIME : 0);
}

// the leisure time a resident received, at most the remaining time r
function getReceivedTime(resident: SatisfactionResident, r: number): number {
  return Math.min(
    Math.max(0, r),
    resident.leisureTime ?? (resident.leisure ? r : 0),
  );
}

// the empty time of a resident: the remaining time that leisure did not fill
function getEmptyTime(resident: SatisfactionResident, r: number): number {
  const empty = Math.max(0, r) - getReceivedTime(resident, r);
  return empty < EMPTY_EPSILON ? 0 : empty;
}

// the daily life score (0-100) from the remaining time r and the leisure time
// received: what leisure does not fill is empty time
export function getDailyLifeScore(r: number, leisureTime: number): number {
  if (r < 0) {
    return Math.max(0, 50 + (r / 0.25) * 50);
  }
  if (r < OVERLOAD_BELOW) {
    return 50 + (r / OVERLOAD_BELOW) * 50;
  }
  const empty = Math.max(0, r - leisureTime);
  if (empty <= EMPTY_TIME_FREE) {
    return 100;
  }
  return Math.max(
    0,
    ((EMPTY_TIME_MAX - empty) / (EMPTY_TIME_MAX - EMPTY_TIME_FREE)) * 100,
  );
}

type Factor = {
  id: FactorId;
  // the score of the resident, undefined if the factor does not apply
  score: (
    resident: SatisfactionResident,
    input: SatisfactionInput,
    hasMinorChild: boolean,
  ) => number | undefined;
};

// equal weights; later factors (a 15-minute city) are added here
const FACTORS: Factor[] = [
  { id: "ecology", score: (_, input) => input.ecology },
  {
    id: "dailyLife",
    score: (resident, input, hasMinorChild) => {
      const r = getRemainingTime(resident, input, hasMinorChild);
      return r === undefined
        ? undefined
        : getDailyLifeScore(r, getReceivedTime(resident, r));
    },
  },
  { id: "food", score: (_, input) => input.foodFactor },
  {
    id: "school",
    score: ({ schoolStatus, classSize, bikeSchool }) =>
      schoolStatus === undefined
        ? undefined
        : schoolStatus === "enrolled"
          ? getSchoolScore(classSize ?? 0) *
            (bikeSchool ? BIKE_SCHOOL_FACTOR : 1)
          : 0,
  },
  {
    id: "groceries",
    score: ({ groceries }) =>
      groceries === undefined ? undefined : groceries ? 100 : 0,
  },
  {
    id: "care",
    score: ({ care }) => (care === undefined ? undefined : care ? 100 : 0),
  },
];

export type FactorReport = {
  id: FactorId;
  score: number; // 0-100, average of the residents it applies to
  contribution: number; // points of the city satisfaction relative to 50
  residents: number; // the residents the factor applies to
  withoutPlace: number; // School only: children who have no place
  overcrowded?: number; // School only: children in classes above 30
  byBike?: number; // School only: children at a school reachable only by bike
  // Daily life, groceries and care only: residents without access
  withoutAccess: number;
  overloaded: number; // Daily life only: residents with less than 10 % left
  // Daily life only: residents with leisure whose empty time is above 0
  partialAccess: number;
  overloadedParents: number; // Daily life only: overloaded residents with a minor child
  // Family factors only: the factor with the lowest average score (below 50)
  // among the affected group (minor children of worried parents, retired
  // parents of worried adults); undefined if none is below 50
  weakestFactor?: FactorId;
};

export type SatisfactionReport = {
  satisfaction: number; // 0-100
  factors: FactorReport[];
};

// the food factor in percent: the food that is available (stock plus
// production) against the weekly demand; 100 without demand
export function getFoodFactor(available: number, demand: number): number {
  return demand <= 0 ? 100 : Math.min(1, available / demand) * 100;
}

// the output multiplier of worker-based production for a city satisfaction in
// percent: 0.75 at 0 %, 1.00 at 50 %, 1.25 at 100 %
export function getWorkEfficiency(satisfaction: number): number {
  return 0.75 + satisfaction / 200;
}

// the score of one resident, the average of the factors that apply
export function getResidentScore(
  resident: SatisfactionResident,
  input: SatisfactionInput,
  hasMinorChild = false,
): number {
  const scores = FACTORS.map((factor) =>
    factor.score(resident, input, hasMinorChild),
  ).filter((score) => score !== undefined);
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

// the penalty of one group of relatives: 20 % of the average shortfall of
// their base satisfaction below 50, at most 10 points; 0 for an empty group
function getGroupPenalty(relatives: number[]): number {
  if (relatives.length === 0) {
    return 0;
  }
  const shortfall = relatives.reduce(
    (sum, score) => sum + Math.max(0, 50 - score),
    0,
  );
  return Math.min(
    MAX_FAMILY_PENALTY,
    (FAMILY_PENALTY_SHARE * shortfall) / relatives.length,
  );
}

// the family links built once per calculation: the IDs of the minor children
// per parent (in the order of the residents) and the IDs of the retirees
export type FamilyIndex = {
  childrenOf: Map<number, number[]>;
  retired: Set<number>;
};

export function buildFamilyIndex(
  residents: SatisfactionResident[],
): FamilyIndex {
  const childrenOf = new Map<number, number[]>();
  const retired = new Set<number>();
  for (const { id, stage, parentIds } of residents) {
    if (stage === "Retired") {
      retired.add(id);
    } else if (stage === "Child") {
      for (const parentId of new Set(parentIds)) {
        const children = childrenOf.get(parentId);
        if (children) {
          children.push(id);
        } else {
          childrenOf.set(parentId, [id]);
        }
      }
    }
  }
  return { childrenOf, retired };
}

// the family penalties of an adult (18-64) from the base scores of their
// minor children and retired parents; 0 for everyone else
function getFamilyPenalties(
  resident: SatisfactionResident,
  baseById: Map<number, number>,
  index: FamilyIndex,
): { children: number; parents: number } {
  if (resident.stage !== "Adult") {
    return { children: 0, parents: 0 };
  }
  const children = (index.childrenOf.get(resident.id) ?? []).map(
    (id) => baseById.get(id)!,
  );
  const parents = resident.parentIds
    .filter((id) => index.retired.has(id))
    .map((id) => baseById.get(id)!);
  return {
    children: getGroupPenalty(children),
    parents: getGroupPenalty(parents),
  };
}

// the factor with the lowest average score below 50 among a group of
// residents (first in the factor order on a tie); undefined if there is none
function getWeakestOfGroup(
  ids: Set<number>,
  judged: SatisfactionResident[],
  input: SatisfactionInput,
  minor: boolean[],
  indexById: Map<number, number>,
): FactorId | undefined {
  let weakest: FactorId | undefined;
  let lowest = 50;
  for (const { id, score } of FACTORS) {
    let sum = 0;
    let count = 0;
    for (const residentId of ids) {
      const i = indexById.get(residentId)!;
      const value = score(judged[i], input, minor[i]);
      if (value !== undefined) {
        sum += value;
        count++;
      }
    }
    if (count > 0 && sum / count < lowest) {
      lowest = sum / count;
      weakest = id;
    }
  }
  return weakest;
}

// A settlement without residents is judged as one retiree (ecology and food).
// `50 + sum of the contributions` equals the city satisfaction.
export function calculateSatisfaction(
  residents: SatisfactionResident[],
  input: SatisfactionInput,
): SatisfactionReport {
  const judged: SatisfactionResident[] =
    residents.length > 0
      ? residents
      : [
          {
            id: 0,
            parentIds: [],
            stage: getLifeStage(RETIREMENT_AGE),
            schoolStatus: undefined,
            leisure: undefined,
            groceries: undefined,
          },
        ];
  const familyIndex = buildFamilyIndex(judged);
  const minor = judged.map(
    ({ id }) => (familyIndex.childrenOf.get(id)?.length ?? 0) > 0,
  );
  const base = judged.map((resident, i) =>
    getResidentScore(resident, input, minor[i]),
  );
  const baseById = new Map(judged.map(({ id }, i) => [id, base[i]]));
  const penalties = judged.map((resident) =>
    getFamilyPenalties(resident, baseById, familyIndex),
  );
  const adults = judged.filter(({ stage }) => stage === "Adult").length;
  const workPoints = input.workNoise?.points ?? 0;
  const workPenalty = adults > 0 ? workPoints / adults : 0;
  const satisfaction =
    base.reduce(
      (sum, score, i) =>
        sum +
        Math.min(
          100,
          Math.max(
            0,
            score -
              penalties[i].children -
              penalties[i].parents -
              (judged[i].noisePenalty ?? 0) -
              (judged[i].conditionPenalty ?? 0) -
              (judged[i].commutePenalty ?? 0) -
              (judged[i].stage === "Adult" ? workPenalty : 0),
          ),
        ),
      0,
    ) / judged.length;
  const workNoiseFactor: FactorReport = {
    id: "workNoise",
    score: 100 - workPenalty,
    contribution: 0 - (workPenalty * adults) / judged.length,
    // (0 - x keeps the sign positive when nothing is lost)
    residents: workPenalty > 0 ? input.workNoise!.workers : 0,
    withoutPlace: 0,
    withoutAccess: 0,
    overloaded: 0,
    partialAccess: 0,
    overloadedParents: 0,
  };
  const noisy = judged.filter(({ noisePenalty }) => (noisePenalty ?? 0) > 0);
  const noiseSum = noisy.reduce(
    (sum, { noisePenalty }) => sum + noisePenalty!,
    0,
  );
  const noiseFactor: FactorReport = {
    id: "windNoise",
    score: noisy.length === 0 ? 100 : 100 - noiseSum / noisy.length,
    contribution: 0 - noiseSum / judged.length,
    residents: noisy.length,
    withoutPlace: 0,
    withoutAccess: 0,
    overloaded: 0,
    partialAccess: 0,
    overloadedParents: 0,
  };
  const indexById = new Map(judged.map(({ id }, i) => [id, i]));
  const familyFactors = FAMILY_FACTORS.map(({ id, key }): FactorReport => {
    const affected = penalties.filter((penalty) => penalty[key] > 0);
    const sum = penalties.reduce((total, penalty) => total + penalty[key], 0);
    const group = new Set<number>();
    for (const [i, resident] of judged.entries()) {
      if (penalties[i][key] > 0) {
        const relatives =
          key === "children"
            ? familyIndex.childrenOf.get(resident.id)!
            : resident.parentIds.filter((parentId) =>
                familyIndex.retired.has(parentId),
              );
        relatives.forEach((relative) => group.add(relative));
      }
    }
    return {
      id,
      score: affected.length === 0 ? 100 : 100 - sum / affected.length,
      contribution: 0 - sum / judged.length,
      residents: residents.length > 0 ? affected.length : 0,
      withoutPlace: 0,
      withoutAccess: 0,
      overloaded: 0,
      partialAccess: 0,
      overloadedParents: 0,
      weakestFactor: getWeakestOfGroup(group, judged, input, minor, indexById),
    };
  });
  const factors = FACTORS.map(({ id, score }): FactorReport => {
    let applies = 0;
    let scoreSum = 0;
    let contribution = 0;
    let withoutAccess = 0;
    let overloaded = 0;
    let partialAccess = 0;
    let overloadedParents = 0;
    for (const [i, resident] of judged.entries()) {
      const value = score(resident, input, minor[i]);
      if (value !== undefined) {
        const count = FACTORS.filter(
          (f) => f.score(resident, input, minor[i]) !== undefined,
        ).length;
        applies++;
        if (id === "dailyLife") {
          const r = getRemainingTime(resident, input, minor[i])!;
          const received = getReceivedTime(resident, r);
          if (r > 0 && received === 0) {
            withoutAccess++;
          } else if (received > 0 && getEmptyTime(resident, r) > 0) {
            partialAccess++;
          }
          if (r < OVERLOAD_BELOW) {
            overloaded++;
            if (minor[i]) {
              overloadedParents++;
            }
          }
        }
        scoreSum += value;
        contribution += (value - 50) / count;
      }
    }
    return {
      id,
      score: applies === 0 ? 100 : scoreSum / applies,
      contribution: contribution / judged.length,
      residents: residents.length > 0 ? applies : 0,
      withoutPlace:
        id === "school"
          ? residents.filter(
              ({ schoolStatus }) =>
                schoolStatus !== undefined && schoolStatus !== "enrolled",
            ).length
          : 0,
      overcrowded:
        id === "school"
          ? residents.filter(
              ({ schoolStatus, classSize }) =>
                schoolStatus === "enrolled" &&
                (classSize ?? 0) > OVERCROWDED_FROM,
            ).length
          : 0,
      byBike:
        id === "school"
          ? residents.filter(
              ({ schoolStatus, bikeSchool }) =>
                schoolStatus === "enrolled" && bikeSchool,
            ).length
          : 0,
      withoutAccess:
        id === "groceries"
          ? residents.filter(({ groceries }) => groceries === false).length
          : id === "care"
            ? residents.filter(({ care }) => care === false).length
            : withoutAccess,
      overloaded,
      partialAccess,
      overloadedParents,
    };
  });
  const worn = judged.filter(
    ({ conditionPenalty }) => (conditionPenalty ?? 0) > 0,
  );
  const wornSum = worn.reduce(
    (sum, { conditionPenalty }) => sum + conditionPenalty!,
    0,
  );
  const conditionFactor: FactorReport = {
    id: "homeCondition",
    score: 100 - wornSum / Math.max(1, worn.length),
    contribution: 0 - wornSum / judged.length,
    residents: worn.length,
    withoutPlace: 0,
    withoutAccess: 0,
    overloaded: 0,
    partialAccess: 0,
    overloadedParents: 0,
  };
  const commuters = judged.filter(
    ({ commutePenalty }) => (commutePenalty ?? 0) > 0,
  );
  const commuteSum = commuters.reduce(
    (sum, { commutePenalty }) => sum + commutePenalty!,
    0,
  );
  const commuteFactor: FactorReport = {
    id: "commute",
    score: 100 - commuteSum / Math.max(1, commuters.length),
    contribution: 0 - commuteSum / judged.length,
    residents: commuters.length,
    withoutPlace: 0,
    withoutAccess: 0,
    overloaded: 0,
    partialAccess: 0,
    overloadedParents: 0,
  };
  factors.push(...familyFactors, noiseFactor, workNoiseFactor);
  // the row only appears once a home is worn down
  if (worn.length > 0) {
    factors.push(conditionFactor);
  }
  // the row only appears once a worker has a long way to work
  if (commuters.length > 0) {
    factors.push(commuteFactor);
  }
  return { satisfaction, factors };
}
