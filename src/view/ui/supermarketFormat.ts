import type { TFunction } from "i18next";
import { SUPERMARKET_CUSTOMERS } from "../../population/groceries";
import type { SupermarketReport } from "../../population/populationTick";

// The lines of a supermarket panel (pure): its customers of at most 1,500, its
// workers of the needed ones and, if workers are missing, the residents who are
// not served.
export function getSupermarketTexts(
  t: TFunction,
  report: SupermarketReport,
  language: string,
): { customers: string; workers: string; unserved?: string } {
  const unserved = report.customers - report.served;
  return {
    customers: t("buildingInfo.supermarketCustomers", {
      customers: report.customers.toLocaleString(language),
      max: SUPERMARKET_CUSTOMERS.toLocaleString(language),
    }),
    workers: t("buildingInfo.supermarketWorkers", {
      workers: report.workers,
      needed: report.needed,
    }),
    ...(unserved > 0 && {
      unserved: t("buildingInfo.supermarketUnserved", { count: unserved }),
    }),
  };
}
