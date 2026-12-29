import { beforeEach, expect, test, vi } from "vitest";
import { ageInWeek, birthTime } from "../../src/engine/calendar";
import { getAgeProfile } from "../../src/population/ageProfile";
import { getLeavers } from "../../src/population/families";
import {
  ADULT_AGE,
  FOOD_PER_ADULT,
  FOOD_PER_CHILD,
  FOOD_PER_RETIREE,
  MAX_LIFE_AGE,
  RETIREMENT_AGE,
  drawForBirthday,
  getDeaths,
  getFoodDemand,
  getFoodDemandByStage,
  getLifeStage,
  getMortality,
  getWorkingResidentIds,
} from "../../src/population/lifeStages";
import {
  createRoster,
  random,
  syncRoster,
  updateResident,
  type Resident,
  type Roster,
} from "../../src/population/residents";

const WEEK = 1000;

// 2,000 residents with families: minors have one or two parents among the
// residents (and sometimes one who left: an ID that is not in the roster)
function createCity(count = 2000): Roster {
  const roster = createRoster(5);
  syncRoster(roster, count, WEEK);
  const draw = { seed: 99 };
  const ids = roster.order.map((slot) => roster.ids[slot]);
  for (const id of ids) {
    const age = Math.floor(random(draw) * 110);
    const parentIds: number[] = [];
    if (age < ADULT_AGE) {
      parentIds.push(ids[Math.floor(random(draw) * ids.length)]);
      if (random(draw) < 0.6) {
        parentIds.push(ids[Math.floor(random(draw) * ids.length)]);
      }
      if (random(draw) < 0.1) {
        parentIds.push(count + 5); // left the settlement
      }
    }
    updateResident(roster, id, {
      birthDate: birthTime(WEEK, age, Math.floor(random(draw) * 365)),
      parentIds,
    });
  }
  return roster;
}

// the same results from Resident objects, as a plain calculation
const ageOf = (resident: Resident, week: number) =>
  ageInWeek(resident.birthDate, week);

function demandOf(age: number): number {
  if (age < ADULT_AGE) return FOOD_PER_CHILD;
  return age < RETIREMENT_AGE ? FOOD_PER_ADULT : FOOD_PER_RETIREE;
}

function simpleDeaths(roster: Roster, week: number): number[] {
  return roster.residents
    .filter((resident) => {
      const age = ageOf(resident, week + 1);
      if (age >= MAX_LIFE_AGE) return true;
      return (
        age > ageOf(resident, week) &&
        age >= RETIREMENT_AGE &&
        drawForBirthday(roster, resident.id, age) < getMortality(age)
      );
    })
    .map(({ id }) => id);
}

// the leavers as the object-based rule computed them
function simpleLeavers(roster: Roster, week: number, food: number): number[] {
  const residents = roster.residents;
  const present = new Map(residents.map((resident, i) => [resident.id, i]));
  const isMinor = (r: Resident) => ageOf(r, week) < ADULT_AGE;
  const link = new Map<number, number>();
  const root = (id: number): number => {
    const next = link.get(id) ?? id;
    return next === id ? id : root(next);
  };
  const orphans: Resident[] = [];
  for (const resident of residents.filter(isMinor)) {
    const parents = resident.parentIds.filter((id) => present.has(id));
    if (parents.length === 0) orphans.push(resident);
    for (const parent of parents) link.set(root(parent), root(resident.id));
  }
  const orphanIds = new Set(orphans.map(({ id }) => id));
  type Unit = { ids: number[]; demand: number };
  const retirees: Unit[] = [];
  const adults: Unit[] = [];
  const groups = new Map<number, Resident[]>();
  for (const resident of residents) {
    if (orphanIds.has(resident.id)) continue;
    const key = root(resident.id);
    groups.set(key, [...(groups.get(key) ?? []), resident]);
  }
  for (const [key, group] of groups) {
    if (group.length === 1 && !isMinor(group[0])) {
      const unit = { ids: [key], demand: demandOf(ageOf(group[0], week)) };
      (ageOf(group[0], week) >= RETIREMENT_AGE ? retirees : adults).push(unit);
      groups.delete(key);
    }
  }
  const newestFirst = (a: Unit, b: Unit) =>
    present.get(b.ids[0])! - present.get(a.ids[0])!;
  const toUnit = (group: Resident[]) => {
    const parents = group.filter((resident) => !isMinor(resident));
    return {
      ids: group.map(({ id }) => id),
      demand: group.reduce((sum, r) => sum + demandOf(ageOf(r, week)), 0),
      newest: Math.max(
        ...(parents.length > 0 ? parents : group).map(
          ({ id }) => present.get(id)!,
        ),
      ),
    };
  };
  const families = [...groups.values()].map(toUnit);
  if (orphans.length > 0) families.push(toUnit(orphans));
  families.sort((a, b) => b.newest - a.newest);
  const units: Unit[] = [
    ...retirees.sort(newestFirst),
    ...adults.sort(newestFirst),
    ...families,
  ];
  let demand = units.reduce((sum, unit) => sum + unit.demand, 0);
  const leavers: number[] = [];
  for (const unit of units.slice(0, -1)) {
    if (demand <= food + 1e-9) break;
    demand -= unit.demand;
    leavers.push(...unit.ids);
  }
  return leavers;
}

test("for 2,000 residents with families the columns give the results of a plain calculation", () => {
  const roster = createCity();
  const residents = roster.residents;
  expect(residents).toHaveLength(2000);
  const week = WEEK + 20;
  const ages = residents.map((resident) => ageOf(resident, week));

  expect(getFoodDemand(roster, week)).toBe(
    ages.reduce((sum, age) => sum + demandOf(age), 0),
  );
  const rows = getFoodDemandByStage(roster, week);
  for (const stage of ["Child", "Adult", "Retired"] as const) {
    expect(rows[stage].headcount).toBe(
      ages.filter((age) => getLifeStage(age) === stage).length,
    );
  }
  expect(getWorkingResidentIds(roster, week)).toEqual(
    residents
      .filter((resident) => getLifeStage(ageOf(resident, week)) === "Adult")
      .map(({ id }) => id),
  );
  const profile = getAgeProfile(roster, week);
  expect(profile.lifeStageCounts).toEqual({
    Child: ages.filter((age) => age < ADULT_AGE).length,
    Adult: ages.filter((age) => age >= ADULT_AGE && age < RETIREMENT_AGE)
      .length,
    Retired: ages.filter((age) => age >= RETIREMENT_AGE).length,
  });
  expect(profile.ageBands.reduce((sum, count) => sum + count, 0)).toBe(2000);
  expect(profile.ageBands[3]).toBe(
    ages.filter((age) => age >= 15 && age < 20).length,
  );

  // some deaths happen over a year of weeks, always the same as the plain rule
  let deaths = 0;
  for (let w = week; w < week + 52; w++) {
    const expected = simpleDeaths(roster, w);
    expect(getDeaths(roster, w)).toEqual(expected);
    deaths += expected.length;
  }
  expect(deaths).toBeGreaterThan(0);

  // the order of the leavers stays the same for little, some and no food
  for (const food of [0, 300, 900, 1200]) {
    const leavers = getLeavers(roster, week, food);
    expect(leavers).toEqual(simpleLeavers(roster, week, food));
    expect(leavers.length).toBeGreaterThan(0);
  }
});

let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(3, WEEK);
});

test("a week of the phases creates no Resident object for residents without an event", () => {
  population.setPopulation(2000, WEEK, () => false);
  const draw = { seed: 7 };
  for (const { id } of population.getResidents()) {
    const age = Math.floor(random(draw) * 100);
    population.setResidentBirthDate(
      id,
      birthTime(WEEK, age, Math.floor(random(draw) * 365)),
    );
  }
  const created = population.countResidentObjects();
  let leavers = 0;
  for (let week = WEEK; week < WEEK + 8; week++) {
    const { foodDemand } = population.ageResidents(week);
    population.getPopulationProfile(week + 1);
    population.getWorkerIds(week + 1);
    population.getSatisfactionResidents(week + 1);
    // hunger: the newest residents leave
    population.feedResidents(
      {
        availableFood: foodDemand * 0.9,
        foodDemand,
        possibleGrowth: 0,
        foodCapacity: 10,
        labor: 100,
      },
      week,
      () => false,
    );
    leavers += population.getPopulationChanges().leavers;
  }
  expect(leavers).toBeGreaterThan(0);
  expect(population.countResidentObjects()).toBe(created);
});

test("the residents of the satisfaction are those of the roster", () => {
  population.setPopulation(300, WEEK, () => false);
  const ids = population.getResidents().map(({ id }) => id);
  ids.forEach((id, i) => {
    population.setResidentBirthDate(id, birthTime(WEEK, (i * 7) % 90, i));
    population.setResidentParents(id, i % 3 === 0 ? [] : [ids[i - 1], 999]);
  });
  const week = WEEK + 3;
  const expected = population.getResidents().map((resident) => ({
    id: resident.id,
    parentIds: resident.parentIds,
    stage: getLifeStage(ageInWeek(resident.birthDate, week)),
  }));
  expect(
    population
      .getSatisfactionResidents(week)
      .map(({ id, parentIds, stage }) => ({ id, parentIds, stage })),
  ).toEqual(expected);
});
