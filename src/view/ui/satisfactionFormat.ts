import type { TFunction } from "i18next";
import type { FactorReport } from "../../population/satisfaction";
import type { HistoryPoint } from "../../stats/statistics";

// Texts and icons of the satisfaction badge and panel (pure, no React).

// Material Symbols icon of each factor; a new factor needs an entry here
export const FACTOR_ICONS: Record<FactorReport["id"], string> = {
  ecology: "eco",
  dailyLife: "balance",
  food: "restaurant",
  school: "school",
  groceries: "storefront",
  care: "volunteer_activism",
  childrenWellBeing: "child_care",
  retiredParentsWellBeing: "elderly",
  windNoise: "volume_up",
  workNoise: "volume_up",
  homeCondition: "home_repair_service",
  commute: "directions_walk",
};

// the satisfaction in whole percent, as the badge shows it
export function roundSatisfaction(satisfaction: number): number {
  return Math.round(satisfaction);
}

// the badge icon: satisfied from 60, neutral 40-59, dissatisfied below 40
export function getSatisfactionIcon(satisfaction: number): string {
  const value = roundSatisfaction(satisfaction);
  if (value >= 60) {
    return "sentiment_satisfied";
  }
  return value >= 40 ? "sentiment_neutral" : "sentiment_dissatisfied";
}

// the change in whole percent against the previous completed week: the
// history ends with the current week; undefined in the first week
export function getSatisfactionChange(
  satisfaction: number,
  history: HistoryPoint[],
): number | undefined {
  if (history.length < 2) {
    return undefined;
  }
  return (
    roundSatisfaction(satisfaction) -
    roundSatisfaction(history[history.length - 2].satisfaction)
  );
}

// e.g. "▲ 3", "▼ 2" and "● 0": the symbol also carries the direction
export function formatChange(change: number): string {
  if (change === 0) {
    return "● 0";
  }
  return `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}`;
}

// points relative to 50, e.g. "+12", "−5" and "±0"
export function formatContribution(contribution: number): string {
  const value = Math.round(contribution);
  if (value === 0) {
    return "±0";
  }
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
}

export type FactorSection = {
  id: FactorReport["id"];
  icon: string;
  name: string;
  score: string; // 0-100
  contribution: string;
  detail: string; // whom the factor applies to
};

export function getFactorSections(
  factors: FactorReport[],
  t: TFunction,
): FactorSection[] {
  return factors.map((factor) => ({
    id: factor.id,
    icon: FACTOR_ICONS[factor.id],
    name: t(`satisfaction.factors.${factor.id}.name`),
    score: String(Math.round(factor.score)),
    contribution: formatContribution(factor.contribution),
    detail:
      t(`satisfaction.factors.${factor.id}.detail`, {
        residents: factor.residents,
        withoutPlace: factor.withoutPlace,
        withoutAccess: factor.withoutAccess,
        partialAccess: factor.partialAccess,
        overloaded: factor.overloaded,
      }) +
      (factor.overcrowded
        ? ` · ${t("satisfaction.overcrowdedClasses", { count: factor.overcrowded })}`
        : "") +
      (factor.byBike
        ? ` · ${t("satisfaction.bikeSchool", { count: factor.byBike })}`
        : ""),
  }));
}
