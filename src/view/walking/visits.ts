import {
  getPlacedBuildings,
  getPlacedFootprint,
  type HexCoordinates,
} from "../../engine/board";
import { VISITOR_SPOTS, type VisitorSpot } from "../3d/communityGarden";
import type { BuildingType } from "../../engine/gameDefinitions";
import { VISITOR_SPOTS as APARTMENT_VISITOR_SPOTS } from "../3d/apartment";
import {
  getHighRiseVisitorSpots,
  getHighRiseWingTile,
  type HighRiseFacility,
} from "../3d/highRise";
import { HEX_SIZE, hexToPixel } from "../../engine/hexGeometry";
import { getCorner } from "../../engine/edgeNetwork";
import {
  getTowerTileOffset,
  getTowerVisitorSpots,
} from "../3d/residentialTower";
import { VISITOR_SPOTS as CINEMA_SPOTS } from "../3d/cinema";
import { VISITOR_SPOTS as CLUB_SPOTS } from "../3d/club";
import { VISITOR_SPOTS as HALL_SPOTS } from "../3d/concertHall";
import { VISITOR_SPOTS as STAGE_SPOTS } from "../3d/openAirStage";
import { VISITOR_SPOTS as PLAYGROUND_SPOTS } from "../3d/playground";
import { random } from "../../population/residents";
import { VISITOR_SPOTS as ARCADE_SPOTS } from "../3d/retroArcade";
import { VISITOR_SPOTS as SPORTS_SPOTS } from "../3d/sportsField";
import { getStadiumEvent } from "../../population/stadium";
import {
  STAND_SPOTS,
  VISITOR_SPOTS as STADIUM_SPOTS,
} from "../3d/stadiumModel";
import { VISITOR_SPOTS as THEATER_SPOTS } from "../3d/theater";
import { VISITOR_SPOTS as MUSIC_SCHOOL_SPOTS } from "../3d/musicSchool";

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

// the spots of a site with their headings and, for spots above the ground
// (stands), the height of each spot
export type SpotSet = {
  spots: readonly VisitorSpot[];
  headings: number[];
  elevations?: number[];
};

// the match visitors sit in the stands, facing the pitch
const STADIUM_STANDS: SpotSet = {
  spots: STAND_SPOTS,
  headings: STAND_SPOTS.map(({ heading }) => heading),
  elevations: STAND_SPOTS.map(({ y }) => y),
};

// the visitor spots and their headings per building type; a new leisure
// building only adds a row
export const VISIT_SPOTS: Partial<Record<BuildingType, SpotSet>> = {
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
  // the concert audience stands on the field and faces the stage (a match is
  // watched from the stands, see getVisitSpots)
  Stadium: {
    spots: STADIUM_SPOTS.audience,
    headings: STADIUM_SPOTS.audience.map(() => -Math.PI / 2),
  },
  // the audience stands on the forecourt and faces the front of the theater
  Theater: {
    spots: THEATER_SPOTS,
    headings: THEATER_SPOTS.map(() => Math.PI),
  },
  // the learners stand at the instruments and on the forecourt and face the
  // building
  MusicSchool: {
    spots: MUSIC_SCHOOL_SPOTS,
    headings: MUSIC_SCHOOL_SPOTS.map(() => Math.PI),
  },
  // the players on the left half of the pitch face the other half; they move
  // between points anyway
  SportsField: {
    spots: SPORTS_SPOTS,
    headings: SPORTS_SPOTS.map(({ x }) => (x < 0 ? Math.PI / 2 : -Math.PI / 2)),
  },
};

// the visitors of a facility in the ground floor of an apartment building
// stand in front of the house, inside its tile, and face it
export const FACILITY_VISIT_SPOTS: Partial<Record<BuildingType, SpotSet>> = {
  RetroArcade: facilitySpotSet(),
  Club: facilitySpotSet(),
  MusicSchool: facilitySpotSet(),
  Cinema: facilitySpotSet(),
};

// the spots of a facility of a high-rise: in front of its own wing
function highRiseSpotSet(facility: HighRiseFacility): SpotSet {
  const { spots, heading } = getHighRiseVisitorSpots(facility);
  return { spots, headings: spots.map(() => heading) };
}

// the key of a visit site: the center of the building, plus the type for a
// facility (several facilities of a high-rise share the center)
export function getSiteKey(center: HexCoordinates, facility?: BuildingType) {
  return `${center.q},${center.r}${facility ? `:${facility}` : ""}`;
}

// where the leisure rules send a resident: the center of the site and, for a
// facility in the ground floor of a house, its type
export type LeisureTarget = HexCoordinates & { facility?: BuildingType };

function facilitySpotSet(): SpotSet {
  return {
    spots: APARTMENT_VISITOR_SPOTS,
    headings: APARTMENT_VISITOR_SPOTS.map(() => Math.PI),
  };
}

// the spots of the site type in the given week: the stadium follows its event;
// a ground-floor facility has the spots in front of its house
export function getVisitSpots(
  type: BuildingType,
  week: number,
  facility = false,
  host?: BuildingType,
): SpotSet {
  if (type === "Stadium" && getStadiumEvent(week) === "match") {
    return STADIUM_STANDS;
  }
  if (facility && (host === "HighRise" || host === "Skyscraper")) {
    return highRiseSpotSet(type as HighRiseFacility);
  }
  return (facility ? FACILITY_VISIT_SPOTS : VISIT_SPOTS)[type]!;
}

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
  facility?: boolean; // a facility in the ground floor of a house
  host?: BuildingType; // the type of that house
  spotSet?: SpotSet; // the spots of this site, when they depend on the house
};

// a reserved visitor spot of a site
export type Visit = { site: string; spot: number; stands?: boolean };

export type VisitResident = {
  id: number;
  hasTask: boolean; // work wins over visits
  ready: boolean; // the cooldown is over
};

// the finished buildings with visitor spots (construction sites are not
// visited). Sites are keyed by center, a facility also by its type. The
// facilities of a high-rise are visited on their own wing.
export function getVisitSites(): VisitSite[] {
  return getPlacedBuildings()
    .filter(
      ({ building, facilityOf }) =>
        (facilityOf ? FACILITY_VISIT_SPOTS : VISIT_SPOTS)[building.type] !==
        undefined,
    )
    .map((placed) => {
      const host = placed.facilityOf;
      const type = placed.building.type;
      const tower = host?.building.type === "ResidentialTower";
      return {
        key: getSiteKey(placed.center, host && type),
        type,
        center: placed.center,
        tiles:
          host?.building.type === "HighRise" ||
          host?.building.type === "Skyscraper"
            ? [getWingTile(host, type as HighRiseFacility)]
            : tower
              ? [getTowerWingTile(host, placed.tile!)]
              : getPlacedFootprint(host ?? placed),
        ...(host ? { facility: true, host: host.building.type } : {}),
        ...(tower ? { spotSet: getTowerSpotSet(host, placed.tile!) } : {}),
      };
    });
}

// the corner shared by the three tiles of a residential tower
function getTowerCorner(host: Parameters<typeof getPlacedFootprint>[0]) {
  const [a, b, c] = getPlacedFootprint(host);
  return getCorner(a, b, c);
}

// the tile of the footprint of a residential tower that holds the wing of a
// tile index of its model
function getTowerWingTile(
  host: Parameters<typeof getPlacedFootprint>[0],
  index: number,
): HexCoordinates {
  const corner = getTowerCorner(host);
  const offset = getTowerTileOffset(index, host.orientation);
  const distance = (tile: HexCoordinates) => {
    const { x, z } = hexToPixel(tile.q, tile.r);
    return Math.hypot(x - corner.x - offset.x, z - corner.z - offset.z);
  };
  return getPlacedFootprint(host).reduce((best, tile) =>
    distance(tile) < distance(best) ? tile : best,
  );
}

// the visitor spots in front of the wing of a facility of a residential tower,
// relative to the center tile of the tower (the model stands on the corner)
function getTowerSpotSet(
  host: Parameters<typeof getPlacedFootprint>[0],
  index: number,
): SpotSet {
  const corner = getTowerCorner(host);
  const middle = hexToPixel(host.center.q, host.center.r);
  const { spots, heading } = getTowerVisitorSpots(index, host.orientation);
  return {
    spots: spots.map(({ x, z }) => ({
      x: x + (corner.x - middle.x) / HEX_SIZE,
      z: z + (corner.z - middle.z) / HEX_SIZE,
    })),
    headings: spots.map(() => heading),
  };
}

// the tile of the wing of a facility: the tile of the high-rise nearest to it
function getWingTile(
  host: Parameters<typeof getPlacedFootprint>[0],
  facility: HighRiseFacility,
): HexCoordinates {
  const middle = hexToPixel(host.center.q, host.center.r);
  const offset = getHighRiseWingTile(facility);
  const distance = (tile: HexCoordinates) => {
    const { x, z } = hexToPixel(tile.q, tile.r);
    return Math.hypot(x - middle.x - offset.x, z - middle.z - offset.z);
  };
  return getPlacedFootprint(host).reduce((best, tile) =>
    distance(tile) < distance(best) ? tile : best,
  );
}

// Chooses the spot of every settler at the site the leisure rules assigned to
// them (`assignments`: resident ID -> center of the site). A visit stays as
// long as the assignment, the site and the spot stay valid; free spots go to
// the ready residents without a task in the order of the resident IDs. Pure.
export function assignVisits(
  previous: Map<number, Visit>,
  residents: VisitResident[],
  sites: VisitSite[],
  assignments: Map<number, LeisureTarget>,
  week = 0,
): Map<number, Visit> {
  const byKey = new Map(sites.map((site) => [site.key, site]));
  const ordered = [...residents].sort((a, b) => a.id - b.id);
  const taken = new Set<string>();
  const spot = (visit: Visit) => `${visit.site}#${visit.spot}`;
  const assigned = (id: number) => {
    const target = assignments.get(id);
    return target && byKey.get(getSiteKey(target, target.facility));
  };
  const visits = new Map<number, Visit>();
  // a visit of the stadium ends at the change of the event (stands or field)
  const sameSet = (visit: Visit, type: BuildingType) =>
    (visit.stands === true) === (getVisitSpots(type, week) === STADIUM_STANDS);
  for (const { id, hasTask } of ordered) {
    const visit = previous.get(id);
    const site = visit && byKey.get(visit.site);
    if (
      visit &&
      site &&
      !hasTask &&
      assigned(id)?.key === visit.site &&
      sameSet(visit, site.type) &&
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
    const set =
      site.spotSet ?? getVisitSpots(site.type, week, site.facility, site.host);
    const free = set.spots.findIndex(
      (_, index) => !taken.has(spot({ site: site.key, spot: index })),
    );
    if (free >= 0) {
      const visit: Visit = { site: site.key, spot: free };
      if (set === STADIUM_STANDS) {
        visit.stands = true;
      }
      taken.add(spot(visit));
      visits.set(id, visit);
    }
  }
  return visits;
}
