import { getAges } from "./ages";
import { getLifeStage, type LifeStage } from "./lifeStages";
import type { Roster } from "./residents";
import { SCHOOL_MIN_AGE } from "./schools";

// The age statistics of the roster in one pass over the age column (pure):
// five-year bands, life stages and toddlers. The game state carries them so
// that nobody needs the list of all residents.

// the width of an age band in years
export const AGE_BAND_YEARS = 5;

export type AgeProfile = {
  // the residents per five-year band (index 0: 0-4, 1: 5-9, …) up to the oldest
  // resident; empty without residents
  ageBands: number[];
  lifeStageCounts: Record<LifeStage, number>;
  toddlers: number; // the residents below school age
};

export function getAgeProfile(roster: Roster, week: number): AgeProfile {
  const ageBands: number[] = [];
  const lifeStageCounts: Record<LifeStage, number> = {
    Child: 0,
    Adult: 0,
    Retired: 0,
  };
  let toddlers = 0;
  const ages = getAges(roster, week);
  for (const slot of roster.order) {
    const age = ages[slot];
    const band = Math.floor(age / AGE_BAND_YEARS);
    while (ageBands.length <= band) {
      ageBands.push(0);
    }
    ageBands[band]++;
    lifeStageCounts[getLifeStage(age)]++;
    if (age < SCHOOL_MIN_AGE) {
      toddlers++;
    }
  }
  return { ageBands, lifeStageCounts, toddlers };
}
