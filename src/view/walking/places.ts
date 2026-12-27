import type { HexCoordinates } from "../../engine/board";

// Where a resident is in the current week (pure), with or without a figure.

export type Place =
  | { kind: "school" | "work"; key: string; tiles: HexCoordinates[] }
  | { kind: "leisure"; key: string; tiles: HexCoordinates[] }
  | { kind: "home"; tiles: HexCoordinates[] }
  | { kind: "none"; tiles: HexCoordinates[] };

export type PlaceSources = {
  // school key by pupil ID, workplace key by worker ID
  pupils: Map<number, string>;
  tasks: Map<number, string>;
  // the tiles of the sites of the work slots by key
  slots: Map<string, HexCoordinates[]>;
  // the leisure site (its center) the weekly tick assigned
  assignments: Map<number, HexCoordinates>;
  homes: Map<number, HexCoordinates[]>;
};

// The first that applies: the school or workplace, the leisure site, the home;
// without any of them nowhere in particular.
export function getPlace(id: number, sources: PlaceSources): Place {
  const school = sources.pupils.get(id);
  if (school !== undefined) {
    return { kind: "school", key: school, tiles: sources.slots.get(school)! };
  }
  const work = sources.tasks.get(id);
  if (work !== undefined) {
    return { kind: "work", key: work, tiles: sources.slots.get(work)! };
  }
  const site = sources.assignments.get(id);
  if (site !== undefined) {
    return { kind: "leisure", key: `${site.q},${site.r}`, tiles: [site] };
  }
  const home = sources.homes.get(id);
  return home ? { kind: "home", tiles: home } : { kind: "none", tiles: [] };
}
