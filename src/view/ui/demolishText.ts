import type { TFunction } from "i18next";
import { nonZeroResources } from "./buildingDetails";
import type { DemolitionPreview } from "../../game/game";
import type { Resources } from "../../engine/resources";

export type Translate = TFunction;

// how long a changed preview is shown before the confirm button works again
export const CHANGE_NOTICE_MS = 1500;

// "5 wood, 2 planks"
export function formatAmounts(t: Translate, resources: Resources): string {
  return nonZeroResources(resources)
    .map(([name, value]) => `${value} ${t(`demolish.resources.${name}`)}`)
    .join(", ");
}

export function hasAmounts(resources: Resources): boolean {
  return nonZeroResources(resources).length > 0;
}

// "Recover 5 wood" or that nothing comes back; whole numbers, rounded down
export function recoverText(t: Translate, preview: DemolitionPreview): string {
  const rounded = Object.fromEntries(
    Object.entries(preview.recovered).map(([name, value]) => [
      name,
      Math.floor(value + 1e-9),
    ]),
  ) as Resources;
  return hasAmounts(rounded)
    ? t("demolish.recover", { amounts: formatAmounts(t, rounded) })
    : t("demolish.recoverNothing");
}

// the lost amounts are whole numbers, rounded up (the stock can be fractional)
export function loseText(t: Translate, preview: DemolitionPreview): string {
  const rounded = Object.fromEntries(
    Object.entries(preview.lost).map(([name, value]) => [
      name,
      Math.ceil(value - 1e-9),
    ]),
  ) as Resources;
  return t("demolish.lose", { amounts: formatAmounts(t, rounded) });
}

// the hint that a recycling yard would save rubble and scrap: only if the
// demolition gives some back and the city has no room for either
export function yardHint(
  t: Translate,
  preview: DemolitionPreview,
): string | undefined {
  const { recycling, capacity } = preview;
  return recycling.rubble + recycling.scrap > 0 &&
    capacity.rubble + capacity.scrap <= 0
    ? t("demolish.noYard")
    : undefined;
}

// the tooltip of the demolish button
export function previewText(t: Translate, preview: DemolitionPreview): string {
  return hasAmounts(preview.lost)
    ? `${recoverText(t, preview)} ${loseText(t, preview)}`
    : recoverText(t, preview);
}
