import { ageInWeek } from "../engine/calendar";
import {
  ADULT_AGE,
  FOOD_PER_ADULT,
  FOOD_PER_CHILD,
  FOOD_PER_RETIREE,
  RETIREMENT_AGE,
} from "./lifeStages";
import type { Resident } from "./residents";

// Families: births in homes and the order in which residents leave when food
// runs short (pure, no React and no Babylon).

// the share of the places of the growth step that become children
export const BIRTH_SHARE = 0.3;

// a home with the residents who live there
export type Household<Home> = {
  home: Home;
  sequence: number; // placement order
  capacity: number;
  residents: Resident[];
};

// The home of the next birth: the oldest (by placement) that is not in
// `taken`, has a free place and at least two adults (18-64) in the week. The
// parents are the two adults with the lowest IDs. `households` must be sorted
// by placement (sort them once, not per call).
export function findBirthHome<Home>(
  households: Household<Home>[],
  taken: Set<Home>,
  week: number,
): { home: Home; parentIds: number[] } | undefined {
  for (const { home, capacity, residents } of households) {
    if (taken.has(home) || residents.length >= capacity) {
      continue;
    }
    const adults = residents
      .filter((resident) => {
        const age = ageInWeek(resident.birthDate, week);
        return age >= ADULT_AGE && age < RETIREMENT_AGE;
      })
      .map(({ id }) => id)
      .sort((a, b) => a - b);
    if (adults.length >= 2) {
      return { home, parentIds: adults.slice(0, 2) };
    }
  }
  return undefined;
}

// The parents and children of a resident who still live in the settlement
// (children oldest first; relatives who left or died are not in the roster).
export function getFamily(
  residents: Resident[],
  id: number,
): { parents: Resident[]; children: Resident[] } {
  const self = residents.find((resident) => resident.id === id);
  const parentIds = self?.parentIds ?? [];
  return {
    parents: residents.filter((resident) => parentIds.includes(resident.id)),
    children: residents
      .filter((resident) => resident.parentIds.includes(id))
      .sort((a, b) => a.birthDate - b.birthDate),
  };
}

type Unit = { ids: number[]; demand: number };

// The IDs of the residents who leave because the food does not feed all. They
// leave in units until the demand of the rest fits into the food: retirees
// without minor children (newest first), adults without minor children
// (newest first), then whole families (the family of the newest parent first;
// minors without a parent in the settlement form one unit). One unit stays.
export function getLeavers(
  residents: Resident[], // oldest first
  week: number,
  food: number,
): number[] {
  const present = new Map(residents.map((resident, i) => [resident.id, i]));
  const ages = new Map(
    residents.map((resident) => [
      resident.id,
      ageInWeek(resident.birthDate, week),
    ]),
  );
  const isMinor = (resident: Resident) => ages.get(resident.id)! < ADULT_AGE;
  const demandOf = (resident: Resident) => {
    const age = ages.get(resident.id)!;
    if (age < ADULT_AGE) return FOOD_PER_CHILD;
    return age < RETIREMENT_AGE ? FOOD_PER_ADULT : FOOD_PER_RETIREE;
  };
  // families: every minor with their parents who are present
  const link = new Map<number, number>(); // union-find: ID -> ID towards the root
  const root = (id: number): number => {
    const next = link.get(id) ?? id;
    return next === id ? id : root(next);
  };
  const orphans: Resident[] = [];
  for (const resident of residents.filter(isMinor)) {
    const parents = resident.parentIds.filter((id) => present.has(id));
    if (parents.length === 0) {
      orphans.push(resident);
    }
    for (const parent of parents) {
      link.set(root(parent), root(resident.id));
    }
  }
  const orphanIds = new Set(orphans.map(({ id }) => id));
  const retirees: Unit[] = [];
  const adults: Unit[] = [];
  const groups = new Map<number, Resident[]>();
  for (const resident of residents) {
    if (orphanIds.has(resident.id)) {
      continue;
    }
    const key = root(resident.id);
    groups.set(key, [...(groups.get(key) ?? []), resident]);
  }
  for (const [key, group] of groups) {
    if (group.length === 1 && !isMinor(group[0])) {
      const unit = { ids: [key], demand: demandOf(group[0]) };
      (ages.get(key)! >= RETIREMENT_AGE ? retirees : adults).push(unit);
      groups.delete(key);
    }
  }
  const newestFirst = (a: Unit, b: Unit) =>
    present.get(b.ids[0])! - present.get(a.ids[0])!;
  const toUnit = (group: Resident[]): Unit & { newest: number } => {
    // the newest parent decides; a unit without parents counts its newest member
    const parents = group.filter((resident) => !isMinor(resident));
    return {
      ids: group.map(({ id }) => id),
      demand: group.reduce((sum, resident) => sum + demandOf(resident), 0),
      newest: Math.max(
        ...(parents.length > 0 ? parents : group).map(
          ({ id }) => present.get(id)!,
        ),
      ),
    };
  };
  const families = [...groups.values()].map(toUnit);
  if (orphans.length > 0) {
    families.push(toUnit(orphans));
  }
  families.sort((a, b) => b.newest - a.newest);
  const units = [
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
