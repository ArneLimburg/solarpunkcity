import { ageInWeek } from "../../engine/calendar";
import { getLifeStage } from "../../population/lifeStages";
import type { Resident } from "../../population/residents";

// How a settler looks in a week (pure, no React and no Babylon): children are
// smaller, retirees wear a gray or white hair cap.

export const CHILD_SCALE = 0.65;
export const SILVER_HAIR = "#b8b8b8";
export const WHITE_HAIR = "#ececec";

export type Hair = "silver" | "white";

export type Appearance = {
  scale: number;
  hair?: Hair;
};

export const HAIR_COLORS: Record<Hair, string> = {
  silver: SILVER_HAIR,
  white: WHITE_HAIR,
};

export function getAppearance(
  resident: Pick<Resident, "id" | "birthDate">,
  week: number,
): Appearance {
  const stage = getLifeStage(ageInWeek(resident.birthDate, week));
  if (stage === "Child") {
    return { scale: CHILD_SCALE };
  }
  if (stage === "Adult") {
    return { scale: 1 };
  }
  return { scale: 1, hair: resident.id % 2 === 0 ? "silver" : "white" };
}
