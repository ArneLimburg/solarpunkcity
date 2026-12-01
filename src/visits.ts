import {
  getFootprint,
  getFootprintRadius,
  getPlacedBuildings,
  type HexCoordinates,
} from "./board";
import { VISITOR_SPOTS, type VisitorSpot } from "./communityGarden";
import type { BuildingType } from "./gameDefinitions";
import { VISITOR_SPOTS as PLAYGROUND_SPOTS } from "./playground";

// the direction the settler faces at each visitor spot of the community
// garden (radians around y, 0 looks to +z): towards the bed behind the spot
const SPOT_HEADINGS: readonly number[] = [Math.PI, 0];

// the same for the playground: towards the slide, the climbing frame, the
// seesaw and the middle of the roundabout
const PLAYGROUND_HEADINGS: readonly number[] = [
  Math.PI,
  0,
  Math.PI / 2,
  -Math.PI / 2,
];

// the visitor spots and their headings per building type; a new leisure
// building only adds a row
export const VISIT_SPOTS: Partial<
  Record<BuildingType, { spots: readonly VisitorSpot[]; headings: number[] }>
> = {
  CommunityGarden: { spots: VISITOR_SPOTS, headings: [...SPOT_HEADINGS] },
  Playground: {
    spots: PLAYGROUND_SPOTS,
    headings: [...PLAYGROUND_HEADINGS],
  },
};

export type VisitSite = {
  key: string; // center of the building ("q,r")
  type: BuildingType;
  center: HexCoordinates;
  tiles: HexCoordinates[]; // footprint: the destination of the route
};

// a reserved visitor spot of a site
export type Visit = { site: string; spot: number };

export type VisitResident = {
  id: number;
  hasTask: boolean; // work wins over visits
  ready: boolean; // the cooldown is over
};

// the finished buildings with visitor spots (construction sites are not
// visited)
export function getVisitSites(): VisitSite[] {
  return getPlacedBuildings()
    .filter(({ building }) => VISIT_SPOTS[building.type] !== undefined)
    .map(({ center, building }) => ({
      key: `${center.q},${center.r}`,
      type: building.type,
      center,
      tiles: getFootprint(center, getFootprintRadius(building.size)),
    }));
}

// Chooses the spot of every settler at the site the leisure rules assigned to
// them (`assignments`: resident ID -> center of the site). A visit stays as
// long as the assignment, the site and the spot stay valid; free spots go to
// the ready residents without a task in the order of the resident IDs. Pure.
export function assignVisits(
  previous: Map<number, Visit>,
  residents: VisitResident[],
  sites: VisitSite[],
  assignments: Map<number, HexCoordinates>,
): Map<number, Visit> {
  const byKey = new Map(sites.map((site) => [site.key, site]));
  const ordered = [...residents].sort((a, b) => a.id - b.id);
  const taken = new Set<string>();
  const spot = (visit: Visit) => `${visit.site}#${visit.spot}`;
  const assigned = (id: number) => {
    const center = assignments.get(id);
    return center && byKey.get(`${center.q},${center.r}`);
  };
  const visits = new Map<number, Visit>();
  for (const { id, hasTask } of ordered) {
    const visit = previous.get(id);
    if (
      visit &&
      !hasTask &&
      assigned(id)?.key === visit.site &&
      !taken.has(spot(visit))
    ) {
      taken.add(spot(visit));
      visits.set(id, visit);
    }
  }
  for (const { id, hasTask, ready } of ordered) {
    const site = assigned(id);
    if (!site || hasTask || !ready || visits.has(id)) {
      continue;
    }
    const free = VISIT_SPOTS[site.type]!.spots.findIndex(
      (_, index) => !taken.has(spot({ site: site.key, spot: index })),
    );
    if (free >= 0) {
      const visit = { site: site.key, spot: free };
      taken.add(spot(visit));
      visits.set(id, visit);
    }
  }
  return visits;
}
