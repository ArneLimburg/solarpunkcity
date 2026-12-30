import {
  getExtensionSites,
  getPlacedBuilding,
  getPlacedBuildings,
  getPlacedFootprint,
  isOnBoard,
  type HexCoordinates,
  type PlacedBuilding,
} from "../engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../engine/gameDefinitions";
import { getCondition, needsUpkeep } from "../engine/maintenance";
import { getProducerTypes } from "../engine/producers";
import {
  getReport,
  type BuildingStatus,
  type SiteMaterial,
} from "../engine/productionTick";
import type { Resources } from "../engine/resources";
import type { LeisureOfferId } from "../population/leisure";
import type { GameState } from "../game/game";
import type { SiteReport } from "../game/weekReports";

// Highlight queries (pure): which buildings the map marks and why. A query is
// evaluated against the game state, the result follows every weekly tick.

// the waiting statuses of a construction site that can be marked
export type WaitingStatus = "waitingForBuilders" | "waitingForMaterials";

// why a school with a waiting list cannot take the children
export type SchoolGap = "tooFewTeachers" | "full";

// why a leisure site cannot take more residents
export type LeisureGap = "full" | "unstaffed";

// the statuses of a food producer that can be marked
export type FarmStatus = "no-workers" | "missing-resources";

export type HighlightQuery =
  | {
      kind: "constructionSites";
      status: WaitingStatus;
      // only the sites that wait for this material (status waitingForMaterials)
      material?: SiteMaterial;
    }
  // the producers of a material that do not work (no workers, missing input)
  | { kind: "producers"; material: keyof Resources }
  | { kind: "schools"; gap: SchoolGap }
  | { kind: "homesWithoutSchool" }
  // `resource`: only the farms that lack this resource (missing-resources)
  | { kind: "foodProducers"; status: FarmStatus; resource?: keyof Resources }
  // the sites of a leisure offer that are full, or the theaters that are not
  // fully staffed
  | { kind: "leisureSites"; offer: LeisureOfferId; gap: LeisureGap }
  // the residential sites that wait for materials or builders
  | { kind: "residentialSites" }
  | { kind: "withoutEnergy" }
  | { kind: "emptyStorages" }
  // the finished buildings with a condition below 100 %
  | { kind: "neglected" };

// the key of the reason shown in the chip
export type HighlightReason =
  | WaitingStatus
  | "producers"
  | SchoolGap
  | "homesWithoutSchool"
  | FarmStatus
  | "leisureFull"
  | "theaterUnstaffed"
  | "musicSchoolUnstaffed"
  | "residentialSites"
  | "withoutEnergy"
  | "emptyStorages"
  | "neglected";

export type HighlightResult = {
  // the centers of the marked buildings in placement order
  centers: HexCoordinates[];
  reason: HighlightReason;
  // the resource that the marked farms lack, for the text of the reason
  resource?: keyof Resources;
};

// the gap of a school: undefined without a waiting list
export function getSchoolGap(
  school: GameState["schools"][number],
): SchoolGap | undefined {
  if (school.waiting === 0) {
    return undefined;
  }
  return school.teachers < school.needed ? "tooFewTeachers" : "full";
}

// the placed producers of a material with status `no-workers` or
// `missing-resources` in the last tick, in placement order
export function getBlockedProducers(
  material: keyof Resources,
): { placed: PlacedBuilding; status: BuildingStatus }[] {
  const types = getProducerTypes(material);
  const blocked: { placed: PlacedBuilding; status: BuildingStatus }[] = [];
  for (const placed of getPlacedBuildings()) {
    const status = getReport(placed)?.status;
    if (
      types.includes(placed.building.type) &&
      (status === "no-workers" || status === "missing-resources")
    ) {
      blocked.push({ placed, status });
    }
  }
  return blocked.sort((a, b) => a.placed.sequence - b.placed.sequence);
}

// The first input of a producer (order of `Resources`, labor excluded) that the
// stock does not cover; the first consumed one if none is short.
export function getMissingInput(
  type: BuildingType,
  stock: Resources,
): keyof Resources | undefined {
  const { consumes } = BuildingDefinition[type];
  const inputs = (Object.keys(consumes) as (keyof Resources)[]).filter(
    (key) => key !== "labor" && consumes[key] > 0,
  );
  return inputs.find((key) => stock[key] < consumes[key]) ?? inputs[0];
}

// whether the status of a site is one of the waiting ones
export function isWaiting(status: string): status is WaitingStatus {
  return status === "waitingForBuilders" || status === "waitingForMaterials";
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
  if (query.kind === "neglected") {
    return {
      centers: getPlacedBuildings()
        .filter((placed) => needsUpkeep(placed) && getCondition(placed) < 100)
        .map((placed) => ({ ...placed.center })),
      reason: "neglected",
    };
  }
  if (query.kind === "producers") {
    return {
      centers: getBlockedProducers(query.material).map(({ placed }) => ({
        ...placed.center,
      })),
      reason: "producers",
    };
  }
  if (query.kind === "leisureSites") {
    const unstaffed = query.gap === "unstaffed";
    const musicSchool = query.offer === "Making music";
    return {
      centers: (unstaffed
        ? musicSchool
          ? state.leisure.unstaffedMusicSchools
          : state.leisure.unstaffedTheaters
        : state.leisure.sites
            .filter(
              ({ offer, used, capacity }) =>
                offer === query.offer && used >= capacity - 1e-9,
            )
            .map(({ center }) => center)
      ).map((center) => ({ ...center })),
      reason: !unstaffed
        ? "leisureFull"
        : musicSchool
          ? "musicSchoolUnstaffed"
          : "theaterUnstaffed",
    };
  }
  if (query.kind === "foodProducers") {
    return {
      centers: state.foodProducers
        .filter(
          (farm) =>
            farm.status === query.status &&
            (query.resource === undefined ||
              farm.missing?.includes(query.resource)) &&
            getPlacedBuilding(farm.center)?.sequence === farm.id,
        )
        .sort((a, b) => a.id - b.id)
        .map((farm) => ({ ...farm.center })),
      reason: query.status,
      ...(query.resource && { resource: query.resource }),
    };
  }
  const matches = (site: SiteReport) =>
    query.kind === "constructionSites"
      ? site.status === query.status &&
        (query.material === undefined || site.missing === query.material)
      : isWaiting(site.status) && BuildingDefinition[site.type].resident > 0;
  const sites = (state.siteReport?.sites ?? [])
    .filter(
      (site) =>
        matches(site) &&
        (site.extension
          ? getExtensionSites().some(({ sequence }) => sequence === site.id)
          : getPlacedBuilding(site.center)?.sequence === site.id),
    )
    .sort((a, b) => a.id - b.id);
  return {
    centers: sites.map((site) => ({ ...site.center })),
    reason: query.kind === "constructionSites" ? query.status : query.kind,
  };
}

// every tile of the footprints of the buildings with the given centers
export function getHighlightTiles(centers: HexCoordinates[]): HexCoordinates[] {
  return centers.flatMap((center) => {
    const placed = getPlacedBuilding(center);
    return (placed ? getPlacedFootprint(placed) : [center]).filter(isOnBoard);
  });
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
