import { getLifeStage, RETIREMENT_AGE, type LifeStage } from "./lifeStages";
import type { SchoolStatus } from "./schools";

// Satisfaction per resident from explainable factors (pure, no React and no
// Babylon). Each factor scores 0-100; the resident score is the average of the
// factors that apply to the resident, the city satisfaction the average of the
// resident scores.

export type FactorId = "ecology" | "labor" | "food" | "school";

// what the factors look at in the last completed week
export type SatisfactionInput = {
  ecology: number; // 0-100
  laborFactor: number; // 0-100
  foodFactor: number; // 0-100
};

export type SatisfactionResident = {
  stage: LifeStage;
  schoolStatus: SchoolStatus | undefined; // undefined outside the school ages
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
];

export type FactorReport = {
  id: FactorId;
  score: number; // 0-100, average of the residents it applies to
  contribution: number; // points of the city satisfaction relative to 50
  residents: number; // the residents the factor applies to
  withoutPlace: number; // School only: children who have no place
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

// A settlement without residents is judged as one retiree (ecology and food).
// `50 + sum of the contributions` equals the city satisfaction.
export function calculateSatisfaction(
  residents: SatisfactionResident[],
  input: SatisfactionInput,
): SatisfactionReport {
  const judged: SatisfactionResident[] =
    residents.length > 0
      ? residents
      : [{ stage: getLifeStage(RETIREMENT_AGE), schoolStatus: undefined }];
  const satisfaction =
    judged.reduce(
      (sum, resident) => sum + getResidentScore(resident, input),
      0,
    ) / judged.length;
  const factors = FACTORS.map(({ id, score }): FactorReport => {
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
    };
  });
  return { satisfaction, factors };
}
