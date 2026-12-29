import type { TFunction } from "i18next";
import { DAYCARE_CAPACITY } from "../../population/daycare";
import type { DaycareReport } from "../../population/populationTick";

// The lines of a daycare panel (pure): its children of at most 80, its workers
// of the needed ones and, if workers are missing, the children without care.
export function getDaycareTexts(
  t: TFunction,
  report: DaycareReport,
): { children: string; workers: string; unserved?: string } {
  const unserved = report.children - report.lookedAfter;
  return {
    children: t("buildingInfo.daycareChildren", {
      children: report.children,
      max: DAYCARE_CAPACITY,
    }),
    workers: t("buildingInfo.daycareWorkers", {
      workers: report.workers,
      needed: report.needed,
    }),
    ...(unserved > 0 && {
      unserved: t("buildingInfo.daycareUnserved", { count: unserved }),
    }),
  };
}
