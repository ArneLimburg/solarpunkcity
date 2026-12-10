import { getLifeStage, RETIREMENT_AGE, type LifeStage } from "./lifeStages";
import type { SchoolStatus } from "./schools";

// Satisfaction per resident from explainable factors (pure, no React and no
// Babylon). Each factor scores 0-100; the resident score is the average of the
// factors that apply to the resident, the city satisfaction the average of the
// resident scores.

export type FactorId =
  | "ecology"
  | "labor"
  | "food"
  | "school"
  | "leisure"
  | "groceries"
  | "childrenWellBeing"
  | "retiredParentsWellBeing";

const LEISURE_CAP = 50; // city satisfaction without any leisure access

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
  laborFactor: number; // 0-100
  foodFactor: number; // 0-100
};

export type SatisfactionResident = {
  id: number;
  parentIds: number[]; // IDs of the parents, also of those who left or died
  stage: LifeStage;
  schoolStatus: SchoolStatus | undefined; // undefined outside the school ages
  leisure: boolean | undefined; // access to a matching offer; undefined: n/a
  // a food source within the neighborhood of the home; undefined: n/a
  groceries: boolean | undefined;
};

type Factor = {
  id: FactorId;
  // the score of the resident, undefined if the factor does not apply
  score: (
    resident: SatisfactionResident,
    input: SatisfactionInput,
  ) => number | undefined;
};

// equal weights; later factors (leisure, a 15-minute city) are added here
const FACTORS: Factor[] = [
  { id: "ecology", score: (_, input) => input.ecology },
  {
    id: "labor",
    score: ({ stage }, input) =>
      stage === "Adult" ? input.laborFactor : undefined,
  },
  { id: "food", score: (_, input) => input.foodFactor },
  {
    id: "school",
    score: ({ schoolStatus }) =>
      schoolStatus === undefined
        ? undefined
        : schoolStatus === "enrolled"
          ? 100
          : 0,
  },
  {
    id: "leisure",
    score: ({ leisure }) =>
      leisure === undefined ? undefined : leisure ? 100 : 0,
  },
  {
    id: "groceries",
    score: ({ groceries }) =>
      groceries === undefined ? undefined : groceries ? 100 : 0,
  },
];

export type FactorReport = {
  id: FactorId | "leisureCap"; // leisureCap: the cap, only while it applies
  score: number; // 0-100, average of the residents it applies to
  contribution: number; // points of the city satisfaction relative to 50
  residents: number; // the residents the factor applies to
  withoutPlace: number; // School only: children who have no place
  withoutAccess: number; // Leisure only: residents without access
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
): number {
  const scores = FACTORS.map((factor) => factor.score(resident, input)).filter(
    (score) => score !== undefined,
  );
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
  const base = judged.map((resident) => getResidentScore(resident, input));
  const baseById = new Map(judged.map(({ id }, i) => [id, base[i]]));
  const familyIndex = buildFamilyIndex(judged);
  const penalties = judged.map((resident) =>
    getFamilyPenalties(resident, baseById, familyIndex),
  );
  const satisfaction =
    base.reduce(
      (sum, score, i) =>
        sum +
        Math.min(
          100,
          Math.max(0, score - penalties[i].children - penalties[i].parents),
        ),
      0,
    ) / judged.length;
  const familyFactors = FAMILY_FACTORS.map(({ id, key }): FactorReport => {
    const affected = penalties.filter((penalty) => penalty[key] > 0);
    const sum = penalties.reduce((total, penalty) => total + penalty[key], 0);
    return {
      id,
      score: affected.length === 0 ? 100 : 100 - sum / affected.length,
      contribution: 0 - sum / judged.length,
      residents: residents.length > 0 ? affected.length : 0,
      withoutPlace: 0,
      withoutAccess: 0,
    };
  });
  const factors = FACTORS.map(({ id, score }): FactorReport => {
    const withoutAccess =
      id === "leisure"
        ? residents.filter(({ leisure }) => leisure === false).length
        : id === "groceries"
          ? residents.filter(({ groceries }) => groceries === false).length
          : 0;
    let applies = 0;
    let scoreSum = 0;
    let contribution = 0;
    for (const resident of judged) {
      const value = score(resident, input);
      if (value !== undefined) {
        const count = FACTORS.filter(
          (f) => f.score(resident, input) !== undefined,
        ).length;
        applies++;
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
      withoutAccess,
    };
  });
  factors.push(...familyFactors);
  // a settlement where nobody has leisure cannot become more than 50 %
  // satisfied; applied after all factors
  const noLeisure =
    residents.length > 0 && residents.every(({ leisure }) => !leisure);
  if (noLeisure && satisfaction > LEISURE_CAP) {
    factors.push({
      id: "leisureCap",
      score: LEISURE_CAP,
      contribution: LEISURE_CAP - satisfaction,
      residents: 0,
      withoutPlace: 0,
      withoutAccess: 0,
    });
    return { satisfaction: LEISURE_CAP, factors };
  }
  return { satisfaction, factors };
}
