import { getPlacedResident, type PlacedBuilding } from "./board";

// Home of each resident by resident ID. Every change (`set`, `delete`,
// `clear`) also updates the list of residents of the home, in arrival order
// (ascending IDs), so listing and counting a home never looks at the others.
export class Assignments extends Map<number, PlacedBuilding> {
  readonly occupants = new Map<PlacedBuilding, number[]>();

  override set(id: number, home: PlacedBuilding): this {
    const old = this.get(id);
    if (old !== home) {
      if (old) this.unlist(id, old);
      const list = this.occupants.get(home);
      if (!list) {
        this.occupants.set(home, [id]);
      } else {
        // IDs only grow, so this is nearly always the end of the list
        let at = list.length;
        while (at > 0 && list[at - 1] > id) at--;
        list.splice(at, 0, id);
      }
    }
    return super.set(id, home);
  }

  override delete(id: number): boolean {
    const old = this.get(id);
    if (old) this.unlist(id, old);
    return super.delete(id);
  }

  override clear() {
    this.occupants.clear();
    super.clear();
  }

  private unlist(id: number, home: PlacedBuilding) {
    const list = this.occupants.get(home)!;
    list.splice(list.indexOf(id), 1);
    if (list.length === 0) this.occupants.delete(home);
  }
}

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
  // only the lists of the homes are checked, not the other homes' residents
  for (const [home, list] of [...assignments.occupants]) {
    const capacity = valid.has(home) ? getPlacedResident(home) : 0;
    [...list].forEach((id, i) => {
      if (!present.has(id) || i >= capacity) assignments.delete(id);
    });
  }
  const unhoused = residentIds.filter((id) => !assignments.has(id));
  if (unhoused.length === 0) return;
  // homes with a free place, oldest first; free places per home
  const free = new Map<PlacedBuilding, number>();
  for (const home of homes) {
    const left =
      getPlacedResident(home) - (assignments.occupants.get(home)?.length ?? 0);
    if (left > 0) free.set(home, left);
  }
  const open = [...free.keys()].sort((a, b) => a.sequence - b.sequence);
  for (const unit of getUnits(unhoused, minorParents)) {
    const home = open.find((candidate) => free.get(candidate)! >= unit.length);
    if (home) {
      for (const id of unit) assignments.set(id, home);
      free.set(home, free.get(home)! - unit.length);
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

// the number of residents who live in a home
export function countOccupantIds(
  assignments: Assignments,
  home: PlacedBuilding,
): number {
  return assignments.occupants.get(home)?.length ?? 0;
}

// the IDs of the residents who live in a home, in arrival order
export function getOccupantIds(
  assignments: Assignments,
  home: PlacedBuilding,
): number[] {
  return [...(assignments.occupants.get(home) ?? [])];
}
