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

// "Recover 5 wood" or that nothing comes back
export function recoverText(t: Translate, preview: DemolitionPreview): string {
  return hasAmounts(preview.recovered)
    ? t("demolish.recover", { amounts: formatAmounts(t, preview.recovered) })
    : t("demolish.recoverNothing");
}

export function loseText(t: Translate, preview: DemolitionPreview): string {
  return t("demolish.lose", { amounts: formatAmounts(t, preview.lost) });
}

// the tooltip of the demolish button, or the reason when it is blocked
export function previewText(t: Translate, preview: DemolitionPreview): string {
  if (preview.blocked) {
    return t("demolish.blocked", { amounts: formatAmounts(t, preview.toFree) });
  }
  return hasAmounts(preview.lost)
    ? `${recoverText(t, preview)} ${loseText(t, preview)}`
    : recoverText(t, preview);
}
