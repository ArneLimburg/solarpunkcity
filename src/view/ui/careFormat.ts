import type { TFunction } from "i18next";
import { CARE_CAPACITY } from "../../population/care";
import type { CareReport } from "../../population/populationTick";

// The lines of a care center panel (pure): its residents of at most 50, its
// workers of the needed ones and, if workers are missing, the residents who go
// without care.
export function getCareTexts(
  t: TFunction,
  report: CareReport,
): { residents: string; workers: string; unserved?: string } {
  const unserved = report.residents - report.cared;
  return {
    residents: t("buildingInfo.careResidents", {
      residents: report.residents,
      max: CARE_CAPACITY,
    }),
    workers: t("buildingInfo.careWorkers", {
      workers: report.workers,
      needed: report.needed,
    }),
    ...(unserved > 0 && {
      unserved: t("buildingInfo.careUnserved", { count: unserved }),
    }),
  };
}
