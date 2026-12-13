import {
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  isOnBoard,
  type HexCoordinates,
} from "../engine/board";
import type { GameState } from "../game/game";

// Highlight queries (pure): which buildings the map marks and why. A query is
// evaluated against the game state, the result follows every weekly tick.

// the waiting statuses of a construction site that can be marked
export type WaitingStatus = "waitingForBuilders" | "waitingForMaterials";

// why a school with a waiting list cannot take the children
export type SchoolGap = "tooFewTeachers" | "full";

export type HighlightQuery =
  | { kind: "constructionSites"; status: WaitingStatus }
  | { kind: "schools"; gap: SchoolGap }
  | { kind: "homesWithoutSchool" }
  | { kind: "withoutEnergy" }
  | { kind: "emptyStorages" };

// the key of the reason shown in the chip
export type HighlightReason =
  | WaitingStatus
  | SchoolGap
  | "homesWithoutSchool"
  | "withoutEnergy"
  | "emptyStorages";

export type HighlightResult = {
  // the centers of the marked buildings in placement order
  centers: HexCoordinates[];
  reason: HighlightReason;
};

// the gap of a school: undefined without a waiting list
export function getSchoolGap(
  school: GameState["schools"][number],
): SchoolGap | undefined {
  if (school.waiting === 0) {
    return undefined;
  }
  return school.teachers < school.maxTeachers ? "tooFewTeachers" : "full";
}

// the buildings of the last tick's energy report that are still on the map
function evaluateEnergy(
  centers: HexCoordinates[],
  reason: "withoutEnergy" | "emptyStorages",
): HighlightResult {
  return {
    centers: centers
      .filter((center) => getPlacedBuilding(center) !== undefined)
      .map((center) => ({ ...center })),
    reason,
  };
}

// the buildings of the query that are still on the map
export function evaluateHighlight(
  state: GameState,
  query: HighlightQuery,
): HighlightResult {
  if (query.kind === "schools") {
    return {
      centers: state.schools
        .filter((school) => getSchoolGap(school) === query.gap)
        .map(({ center }) => ({ ...center })),
      reason: query.gap,
    };
  }
  if (query.kind === "homesWithoutSchool") {
    return {
      centers: state.schoolGaps.homes
        .filter(({ center }) => getPlacedBuilding(center)?.building.resident)
        .map(({ center }) => ({ ...center })),
      reason: "homesWithoutSchool",
    };
  }
  if (query.kind === "withoutEnergy") {
    return evaluateEnergy(state.energyReport?.unpowered ?? [], query.kind);
  }
  if (query.kind === "emptyStorages") {
    return evaluateEnergy(
      (state.energyReport?.storages ?? [])
        .filter((storage) => storage.stored <= 0)
        .map((storage) => storage.center),
      query.kind,
    );
  }
  const sites = (state.siteReport?.sites ?? [])
    .filter(
      (site) =>
        site.status === query.status &&
        getPlacedBuilding(site.center)?.sequence === site.id,
    )
    .sort((a, b) => a.id - b.id);
  return {
    centers: sites.map((site) => ({ ...site.center })),
    reason: query.status,
  };
}

// every tile of the footprints of the buildings with the given centers
export function getHighlightTiles(centers: HexCoordinates[]): HexCoordinates[] {
  return centers.flatMap((center) =>
    getFootprint(
      center,
      getFootprintRadius(getPlacedBuilding(center)?.building.size ?? 1),
    ).filter(isOnBoard),
  );
}

// the index after a step of the arrows; wraps around at both ends
export function stepIndex(index: number, count: number, step: 1 | -1): number {
  return (index + step + count) % count;
}

// The index of the building that the camera is on after a tick: the same
// building if it is still marked, otherwise the nearest valid index.
export function followHighlight(
  previous: HexCoordinates | undefined,
  index: number,
  centers: HexCoordinates[],
): number {
  const found = centers.findIndex(
    (center) => center.q === previous?.q && center.r === previous?.r,
  );
  return found >= 0 ? found : Math.max(0, Math.min(index, centers.length - 1));
}
