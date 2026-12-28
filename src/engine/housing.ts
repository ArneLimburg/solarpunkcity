import { getPlacedResident, type PlacedBuilding } from "./board";

// home of each resident by resident ID; the single source of truth for who
// lives where (occupant lists are derived from it)
export type Assignments = Map<number, PlacedBuilding>;

/**
 * Updates the assignments in place. Residents who left the population and
 * residents whose home is no longer one of the homes keep no place. Vacancies
 * are filled in placement order (oldest home first) with the unhoused
 * residents in arrival order. Housed residents stay where they are. A family
 * (a parent with their unhoused minor children and the other parent) moves
 * only together into the oldest home with enough free places, or stays
 * unhoused until there is one; smaller units may be housed before it.
 *
 * @param residentIds IDs of the population in arrival order
 * @param homes finished buildings with housing
 * @param minorParents parent IDs of each minor resident (by resident ID)
 */
export function assignHomes(
  assignments: Assignments,
  residentIds: number[],
  homes: PlacedBuilding[],
  minorParents: Map<number, number[]> = new Map(),
) {
  const present = new Set(residentIds);
  const valid = new Set(homes);
  const occupancy = new Map<PlacedBuilding, number>();
  for (const [id, home] of [...assignments]) {
    const used = (occupancy.get(home) ?? 0) + 1;
    if (
      !present.has(id) ||
      !valid.has(home) ||
      used > getPlacedResident(home)
    ) {
      assignments.delete(id);
    } else {
      occupancy.set(home, used);
    }
  }
  const unhoused = residentIds.filter((id) => !assignments.has(id));
  const ordered = [...homes].sort((a, b) => a.sequence - b.sequence);
  for (const unit of getUnits(unhoused, minorParents)) {
    const home = ordered.find(
      (candidate) =>
        getPlacedResident(candidate) - (occupancy.get(candidate) ?? 0) >=
        unit.length,
    );
    if (home) {
      for (const id of unit) assignments.set(id, home);
      occupancy.set(home, (occupancy.get(home) ?? 0) + unit.length);
    }
  }
}

// Units of unhoused residents in arrival order of their oldest member: a
// parent with their unhoused minor children and the other parent if unhoused;
// everyone else is a single.
function getUnits(
  unhoused: number[], // arrival order
  minorParents: Map<number, number[]>,
): number[][] {
  const index = new Map(unhoused.map((id, i) => [id, i]));
  const link = new Map<number, number>(); // union-find: ID -> ID towards the root
  const root = (id: number): number => {
    const next = link.get(id) ?? id;
    return next === id ? id : root(next);
  };
  for (const child of unhoused) {
    for (const parent of minorParents.get(child) ?? []) {
      if (index.has(parent)) {
        link.set(root(parent), root(child));
      }
    }
  }
  const groups = new Map<number, number[]>();
  for (const id of unhoused) {
    const key = root(id);
    groups.set(key, [...(groups.get(key) ?? []), id]);
  }
  return [...groups.values()].sort((a, b) => a[0] - b[0]);
}

// the IDs of the residents who live in a home, in arrival order
export function getOccupantIds(
  assignments: Assignments,
  home: PlacedBuilding,
): number[] {
  return [...assignments]
    .filter(([, assigned]) => assigned === home)
    .map(([id]) => id)
    .sort((a, b) => a - b);
}
