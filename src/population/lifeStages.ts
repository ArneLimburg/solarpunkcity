import { getAges, getBirthdaySlots } from "./ages";
import { findSlot, random, type Roster } from "./residents";
import { SCHOOL_MIN_AGE, getGrade, type SchoolStatus } from "./schools";

// Life stages and age-dependent mortality (pure, no React and no Babylon).

export type LifeStage = "Child" | "Adult" | "Retired";

export const ADULT_AGE = 18;
export const RETIREMENT_AGE = 65;
export const MAX_LIFE_AGE = 120;
// probability of dying in the year of the 65th birthday; it doubles every
// MORTALITY_DOUBLING_YEARS years
export const MORTALITY_BASE = 0.01;
export const MORTALITY_DOUBLING_YEARS = 8;

export function getLifeStage(age: number): LifeStage {
  if (age < ADULT_AGE) {
    return "Child";
  }
  return age < RETIREMENT_AGE ? "Adult" : "Retired";
}

// The occupation shown in the profile (a key of `occupation` in the locales):
// adults show their job (or none), retirees have none.
export function getOccupationForStage(
  stage: Exclude<LifeStage, "Child">,
  job: string | undefined,
): string {
  if (stage === "Retired") {
    return "Retired";
  }
  return job ?? "No current job";
}

// The occupation of a child (key of `occupation` in the locales, and the grade
// of a pupil): too young for school under 6, then by the school status.
export function getChildOccupation(
  age: number,
  status: SchoolStatus | undefined,
  schoolWeeks: number,
): { key: string; grade?: number } {
  if (age < SCHOOL_MIN_AGE) {
    return { key: "Too young for school" };
  }
  if (status === "enrolled") {
    return { key: "Pupil", grade: getGrade(schoolWeeks) };
  }
  return {
    key:
      status === "waiting"
        ? "Waiting for a school place"
        : "No reachable school",
  };
}

// food units a resident eats per week
export const FOOD_PER_ADULT = 1;
export const FOOD_PER_CHILD = 0.5;
export const FOOD_PER_RETIREE = 0.75;

const FOOD_PER_STAGE: Record<LifeStage, number> = {
  Child: FOOD_PER_CHILD,
  Adult: FOOD_PER_ADULT,
  Retired: FOOD_PER_RETIREE,
};

// the weekly food demand of the residents by their life stage in the week
export function getFoodDemand(roster: Roster, week: number): number {
  const ages = getAges(roster, week);
  let demand = 0;
  for (const slot of roster.order) {
    demand += FOOD_PER_STAGE[getLifeStage(ages[slot])];
  }
  return demand;
}

// the food demand per life stage in the week: headcount, rate per resident
// and demand (the three demands sum to `getFoodDemand`)
export type FoodDemandRow = { headcount: number; rate: number; demand: number };

export function getFoodDemandByStage(
  roster: Roster,
  week: number,
): Record<LifeStage, FoodDemandRow> {
  const headcounts: Record<LifeStage, number> = {
    Child: 0,
    Adult: 0,
    Retired: 0,
  };
  const ages = getAges(roster, week);
  for (const slot of roster.order) {
    headcounts[getLifeStage(ages[slot])]++;
  }
  const row = (stage: LifeStage): FoodDemandRow => ({
    headcount: headcounts[stage],
    rate: FOOD_PER_STAGE[stage],
    demand: headcounts[stage] * FOOD_PER_STAGE[stage],
  });
  return { Child: row("Child"), Adult: row("Adult"), Retired: row("Retired") };
}

// the IDs of the residents who work in the week: the adults (18-64); only among
// the residents with the given IDs if `ids` is given (unknown IDs are skipped)
export function getWorkingResidentIds(
  roster: Roster,
  week: number,
  ids?: Iterable<number>,
): number[] {
  const ages = getAges(roster, week);
  const isAdult = (slot: number) => getLifeStage(ages[slot]) === "Adult";
  if (!ids) {
    return roster.order.filter(isAdult).map((slot) => roster.ids[slot]);
  }
  return [...ids].filter((id) => {
    const slot = findSlot(roster, id);
    return slot >= 0 && isAdult(slot);
  });
}

// the probability of dying at the birthday of the given age (65 or older)
export function getMortality(age: number): number {
  return Math.min(
    1,
    MORTALITY_BASE * 2 ** ((age - RETIREMENT_AGE) / MORTALITY_DOUBLING_YEARS),
  );
}

// The draw of a resident for a birthday, in [0, 1): derived from the roster
// seed, the resident ID and the age only, so it never changes.
export function drawForBirthday(
  roster: Roster,
  residentId: number,
  age: number,
): number {
  return random({
    seed:
      roster.seed ^
      Math.imul(residentId, 0x9e3779b1) ^
      Math.imul(age, 0x85ebca6b),
  });
}

// The IDs of the residents who die in the tick from `week` to `week + 1`: one
// draw for every birthday from the 65th on between the two weeks, and certain
// death from the 120th birthday on. The youngest resident survives if all
// would die.
export function getDeaths(roster: Roster, week: number): number[] {
  // a week is shorter than a year: at most one birthday lies in between
  const birthdays = new Set(getBirthdaySlots(roster, week + 1));
  const ages = getAges(roster, week + 1);
  const dead = roster.order.filter((slot) => {
    const age = ages[slot];
    if (age >= MAX_LIFE_AGE) {
      return true;
    }
    return (
      birthdays.has(slot) &&
      age >= RETIREMENT_AGE &&
      drawForBirthday(roster, roster.ids[slot], age) < getMortality(age)
    );
  });
  if (dead.length === roster.order.length && dead.length > 0) {
    // the latest birth date, the first of them on a tie
    const latest = dead.reduce(
      (max, slot) => Math.max(max, roster.birthDates[slot]),
      -Infinity,
    );
    const youngest = dead.find((slot) => roster.birthDates[slot] === latest);
    return dead.filter((slot) => slot !== youngest).map((s) => roster.ids[s]);
  }
  return dead.map((slot) => roster.ids[slot]);
}
