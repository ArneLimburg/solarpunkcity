import {
  getFootprint,
  getFootprintRadius,
  getPlacedBuildings,
  type HexCoordinates,
} from "./board";
import { VISITOR_SPOTS, type VisitorSpot } from "./communityGarden";
import type { BuildingType } from "./gameDefinitions";
import { VISITOR_SPOTS as CINEMA_SPOTS } from "./cinema";
import { VISITOR_SPOTS as CLUB_SPOTS } from "./club";
import { VISITOR_SPOTS as HALL_SPOTS } from "./concertHall";
import { VISITOR_SPOTS as STAGE_SPOTS } from "./openAirStage";
import { VISITOR_SPOTS as PLAYGROUND_SPOTS } from "./playground";
import { random } from "./residents";
import { VISITOR_SPOTS as ARCADE_SPOTS } from "./retroArcade";
import { VISITOR_SPOTS as SPORTS_SPOTS } from "./sportsField";
import { VISITOR_SPOTS as STADIUM_SPOTS } from "./stadiumModel";
import { VISITOR_SPOTS as THEATER_SPOTS } from "./theater";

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
  // all four players face the cabinets behind the spots
  RetroArcade: {
    spots: ARCADE_SPOTS,
    headings: [Math.PI, Math.PI, Math.PI, Math.PI],
  },
  // the audience waits under the canopy and faces the front of the cinema
  Cinema: {
    spots: CINEMA_SPOTS,
    headings: CINEMA_SPOTS.map(() => Math.PI),
  },
  // the audience stands in front of the open-air stage and faces it
  OpenAirStage: {
    spots: STAGE_SPOTS,
    headings: STAGE_SPOTS.map(() => Math.PI),
  },
  // the audience waits at the entrance of the concert hall
  ConcertHall: {
    spots: HALL_SPOTS,
    headings: HALL_SPOTS.map(() => Math.PI),
  },
  // the dancers wait in front of the entrance of the club
  Club: {
    spots: CLUB_SPOTS,
    headings: CLUB_SPOTS.map(() => Math.PI),
  },
  // the audience stands on the field and faces the stage or the goals
  Stadium: {
    spots: STADIUM_SPOTS.audience,
    headings: STADIUM_SPOTS.audience.map(() => -Math.PI / 2),
  },
  // the audience stands on the forecourt and faces the front of the theater
  Theater: {
    spots: THEATER_SPOTS,
    headings: THEATER_SPOTS.map(() => Math.PI),
  },
  // the players on the left half of the pitch face the other half; they move
  // between points anyway
  SportsField: {
    spots: SPORTS_SPOTS,
    headings: SPORTS_SPOTS.map(({ x }) => (x < 0 ? Math.PI / 2 : -Math.PI / 2)),
  },
};

// the youngest age of an arcade visitor
export const ARCADE_VISIT_MIN_AGE = 13;
// the chance per leisure decision to visit an arcade, by the age from which
// it applies (the last matching band wins)
const ARCADE_VISIT_CHANCES: readonly [number, number][] = [
  [ARCADE_VISIT_MIN_AGE, 0.25],
  [25, 0.12],
  [40, 0.05],
  [65, 0.01],
];

// the chance that an assigned resident of the age goes to a site of the type
// at a leisure decision: always, except for the arcade
export function getVisitChance(type: BuildingType, age: number): number {
  if (type !== "RetroArcade") {
    return 1;
  }
  return ARCADE_VISIT_CHANCES.filter(([from]) => age >= from).reduce(
    (_, [, chance]) => chance,
    0,
  );
}

// the draw of a resident at a leisure decision, in [0, 1): derived from the
// resident ID and the number of the decision only, so it is reproducible
export function getVisitDraw(id: number, decision: number): number {
  return random({
    seed: Math.imul(id, 0x9e3779b1) ^ Math.imul(decision, 0x85ebca6b),
  });
}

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
