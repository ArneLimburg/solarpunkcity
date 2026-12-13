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

export type HighlightQuery = {
  kind: "constructionSites";
  status: WaitingStatus;
};

export type HighlightResult = {
  // the centers of the marked buildings in placement order
  centers: HexCoordinates[];
  // the key of the reason shown in the chip
  reason: WaitingStatus;
};

// the sites of the last tick with the status that are still on the map
export function evaluateHighlight(
  state: GameState,
  query: HighlightQuery,
): HighlightResult {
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
