import type { HexCoordinates } from "../engine/board";
import { scalePlaces } from "../engine/maintenance";
import { getReachDistance, WALK_REACH, type Shape } from "./reach";
import {
  ARCADE_MIN_AGE,
  CINEMA_MIN_AGE,
  CLUB_MIN_AGE,
  CONCERT_HALL_MIN_AGE,
  HOBBY_POOL,
  MUSIC_SCHOOL_MIN_AGE,
  SPORTS_MIN_AGE,
  STAGE_MIN_AGE,
  THEATER_MIN_AGE,
  type Hobby,
} from "./residents";
import {
  getStadiumEvent,
  hasEventAccess,
  STADIUM_CAPACITY,
  type StadiumEvent,
} from "./stadium";

// Leisure access (pure, no React and no Babylon): which residents have a
// leisure offer matching their hobby close to home. Offers are entries of
// getOffers, so that later ones (playground, arcade) only add an entry.

export const GARDEN_CAPACITY = 10; // residents per week per community garden

export const PLAYGROUND_CAPACITY = 10; // children per week per playground
export const ARCADE_CAPACITY = 10; // residents per week per retro arcade
export const CINEMA_CAPACITY = 50; // residents per week per cinema
export const SPORTS_CAPACITY = 30; // residents per week per sports field
export const STAGE_CAPACITY = 80; // residents per week per open-air stage
export const CONCERT_HALL_CAPACITY = 40; // residents per week per concert hall
export const THEATER_CAPACITY = 40; // residents per week per theater
export const MUSIC_SCHOOL_CAPACITY = 20; // residents per week per music school
export const CLUB_CAPACITY = 40; // residents per week per running club
// the minimum ages live in residents.ts (the hobby pool uses them)
export {
  ARCADE_MIN_AGE,
  CINEMA_MIN_AGE,
  CLUB_MIN_AGE,
  CONCERT_HALL_MIN_AGE,
  MUSIC_SCHOOL_MIN_AGE,
  SPORTS_MIN_AGE,
  STAGE_MIN_AGE,
  THEATER_MIN_AGE,
};
export const PLAYGROUND_MIN_AGE = 3;
export const PLAYGROUND_MAX_AGE = 17;

// the leisure factor does not apply to children under 3
export function hasLeisureFactor(age: number): boolean {
  return age >= PLAYGROUND_MIN_AGE;
}

// a resident who looks for leisure; home is the center of the home, undefined
// if unhoused
export type LeisureResident = {
  id: number;
  hobby: Hobby;
  age: number;
  home: HexCoordinates | undefined;
  // hex distance from home that counts as close (bike reach), the
  // neighborhood if omitted
  reach?: number;
  // leisure time the resident uses per week: max(0, r) of the daily life
  // factor, 1 if omitted
  demand?: number;
};

// a finished community garden or playground
export type GardenSite<Garden> = Shape & {
  garden: Garden;
  center: HexCoordinates;
  sequence: number; // placement order
  running?: boolean; // stadiums only: holds this week's event, true if omitted
  condition?: number; // condition factor 0.5–1 that scales the places, 1 if omitted
};

// the time capacity of a site: the places times its condition, rounded down,
// at least 1
function getSiteCapacity<Garden>(
  site: GardenSite<Garden>,
  capacity: number,
): number {
  return scalePlaces(capacity, site.condition ?? 1);
}

// the network distance in steps from a home to the footprint of a site
function siteDistance<Garden>(
  home: HexCoordinates,
  site: GardenSite<Garden>,
): number {
  return getReachDistance(home, site.center, site);
}

// a leisure offer of the report: each hobby, plus the playgrounds of the
// children
export type LeisureOfferId = Hobby | "Playground";

// the offers in report order: the hobbies in the order of `Hobby`, then playgrounds
export const LEISURE_OFFER_ORDER: readonly LeisureOfferId[] = [
  ...HOBBY_POOL.map(({ hobby }) => hobby),
  "Playground",
];

// what one offer did in the last weekly allocation
export type OfferReport = {
  offer: LeisureOfferId;
  eligible: number; // housed residents the offer is meant for
  served: number; // got all their leisure time from the offer
  partly: number; // got some of it
  without: number; // got none
  // of those without: no site in reach / sites in reach, all full / a theater
  // in reach that is not fully staffed
  noSite: number;
  full: number;
  unstaffed: number;
  used: number; // time used at the sites of the offer (resident-weeks)
  capacity: number; // time capacity of the sites of the offer
};

// the time used at one site and its capacity
export type SiteUse<Garden> = {
  offer: LeisureOfferId;
  garden: Garden;
  used: number;
  capacity: number;
};

export type LeisureReport<Garden> = {
  offers: OfferReport[]; // only offers with eligible residents
  sites: SiteUse<Garden>[];
  unstaffed: Garden[]; // theaters and music schools that are not fully staffed
};

// what an allocation tells besides the time received
type Collector<Garden> = {
  full: Set<number>; // residents without a site although sites were in reach
  sites: { garden: Garden; used: number; capacity: number }[];
};

// the garden every gardener and the playground every child keeps from week to
// week (resident ID -> garden or playground)
export type LeisureState<Garden> = {
  report: LeisureReport<Garden>; // of the last update
  gardens: Map<number, Garden>;
  playgrounds: Map<number, Garden>;
  arcades: Map<number, Garden>;
  cinemas: Map<number, Garden>;
  sportsFields: Map<number, Garden>;
  stages: Map<number, Garden>;
  halls: Map<number, Garden>;
  theaters: Map<number, Garden>;
  musicSchools: Map<number, Garden>;
  clubs: Map<number, Garden>;
  matches: Map<number, Garden>; // stadium places for sports fans
  concerts: Map<number, Garden>; // stadium places for rock fans
  stadiumEvents: Map<Garden, Partial<Record<StadiumEvent, number>>>; // last weeks
};

export function createLeisureState<Garden>(): LeisureState<Garden> {
  return {
    report: { offers: [], sites: [], unstaffed: [] },
    gardens: new Map(),
    playgrounds: new Map(),
    arcades: new Map(),
    cinemas: new Map(),
    sportsFields: new Map(),
    stages: new Map(),
    halls: new Map(),
    theaters: new Map(),
    musicSchools: new Map(),
    clubs: new Map(),
    matches: new Map(),
    concerts: new Map(),
    stadiumEvents: new Map(),
  };
}

// whether a resident goes to the cinema (the cinema is only needed then)
export function isCinemaViewer({ hobby, age }: LeisureResident): boolean {
  return hobby === "Cinema" && age >= CINEMA_MIN_AGE;
}

// whether a resident would visit an open-air stage, a concert hall or a club;
// such a venue is only staffed when one lives in its neighborhood
export function wantsVenue(
  { hobby, age }: Pick<LeisureResident, "hobby" | "age">,
  type: "OpenAirStage" | "ConcertHall" | "Club" | "Stadium",
): boolean {
  switch (type) {
    case "Stadium":
      return (
        (hobby === "Sports" && age >= SPORTS_MIN_AGE) ||
        (hobby === "Rock music" && age >= STAGE_MIN_AGE)
      );
    case "OpenAirStage":
      return hobby === "Rock music" && age >= STAGE_MIN_AGE;
    case "ConcertHall":
      return hobby === "Classical music" && age >= CONCERT_HALL_MIN_AGE;
    case "Club":
      return hobby === "Dancing" && age >= CLUB_MIN_AGE;
  }
}

// whether a resident lives within reach of a site, measured over the edge
// network (WALK_REACH unless they have bike reach)
export function isInNeighborhood(
  home: HexCoordinates | undefined,
  center: HexCoordinates,
  reach = WALK_REACH,
  shape: Shape = {},
): boolean {
  return home !== undefined && getReachDistance(home, center, shape) <= reach;
}

// whether a resident goes to the theater (and so may be a visitor of it)
function isTheaterGoer({ hobby, age }: LeisureResident): boolean {
  return hobby === "Theater" && age >= THEATER_MIN_AGE;
}

// whether a theater at `center` has an eligible resident in its neighborhood,
// which is what makes it worth staffing with actors
export function hasTheaterAudience(
  center: HexCoordinates,
  residents: LeisureResident[],
  shape: Shape = {},
): boolean {
  return residents.some(
    (resident) =>
      isTheaterGoer(resident) &&
      isInNeighborhood(resident.home, center, resident.reach, shape),
  );
}

// whether a resident learns an instrument (and so may be a visitor of a music
// school)
function isMusicLearner({ hobby, age }: LeisureResident): boolean {
  return hobby === "Making music" && age >= MUSIC_SCHOOL_MIN_AGE;
}

// whether a music school at `center` has an eligible resident in its
// neighborhood, which is what makes it worth staffing with teachers
export function hasMusicSchoolAudience(
  center: HexCoordinates,
  residents: LeisureResident[],
  shape: Shape = {},
): boolean {
  return residents.some(
    (resident) =>
      isMusicLearner(resident) &&
      isInNeighborhood(resident.home, center, resident.reach, shape),
  );
}

type OfferContext<Garden> = {
  residents: LeisureResident[]; // housed residents only
  gardens: GardenSite<Garden>[];
  playgrounds: GardenSite<Garden>[];
  arcades: GardenSite<Garden>[];
  cinemas: GardenSite<Garden>[];
  sportsFields: GardenSite<Garden>[];
  stages: GardenSite<Garden>[];
  halls: GardenSite<Garden>[];
  theaters: GardenSite<Garden>[];
  musicSchools: GardenSite<Garden>[];
  clubs: GardenSite<Garden>[];
  matchStadiums: GardenSite<Garden>[]; // stadiums with access for sports fans
  concertStadiums: GardenSite<Garden>[]; // stadiums with access for rock fans
  state: LeisureState<Garden>;
  forestDistance: (home: HexCoordinates) => number;
  collector: Collector<Garden>;
};

type Offer<Garden> = {
  id: LeisureOfferId;
  // the residents the offer is meant for
  eligible: (resident: LeisureResident) => boolean;
  // the leisure time of the eligible residents who have access
  access: (
    context: OfferContext<Garden> & { residents: LeisureResident[] },
  ) => Map<number, number>;
};

// a site has free time left above this (guards against rounding)
const FREE_TIME_MIN = 1e-9;

// The capacity of a site counts resident-weeks of time. Residents who keep
// their site (within reach, free time left) are topped up to their demand
// first, then the others in ID order take the nearest site with free time
// left. Returns the time every resident with a site receives.
function allocate<Garden>(
  residents: LeisureResident[],
  gardens: GardenSite<Garden>[],
  kept: Map<number, Garden>,
  capacity: number,
  collector: Collector<Garden>,
): Map<number, number> {
  const byId = new Map(residents.map((resident) => [resident.id, resident]));
  const used = new Map(gardens.map(({ garden }) => [garden, 0]));
  const sites = new Map(gardens.map((site) => [site.garden, site]));
  const received = new Map<number, number>();
  const capacities = new Map(
    gardens.map((site) => [site.garden, getSiteCapacity(site, capacity)]),
  );
  const take = (id: number, garden: Garden) => {
    const free = capacities.get(garden)! - used.get(garden)!;
    const time = Math.min(byId.get(id)!.demand ?? 1, free);
    used.set(garden, used.get(garden)! + time);
    received.set(id, time);
  };
  for (const [id, garden] of kept) {
    const resident = byId.get(id);
    const site = sites.get(garden);
    if (
      resident?.home &&
      site &&
      siteDistance(resident.home, site) <= (resident.reach ?? WALK_REACH) &&
      capacities.get(garden)! - used.get(garden)! > FREE_TIME_MIN
    ) {
      take(id, garden);
    } else {
      kept.delete(id);
    }
  }
  const waiting = residents
    .filter(({ id }) => !kept.has(id))
    .sort((a, b) => a.id - b.id);
  // the sites in reach, nearest first (ties to the older one), decided once
  // per home and reach, not per resident
  const reachOf = new Map<HexCoordinates, Map<number, GardenSite<Garden>[]>>();
  for (const { id, home, reach = WALK_REACH } of waiting) {
    let byReach = reachOf.get(home!);
    if (!byReach) {
      byReach = new Map();
      reachOf.set(home!, byReach);
    }
    let inReach = byReach.get(reach);
    if (!inReach) {
      inReach = gardens
        .map((candidate) => ({
          candidate,
          distance: siteDistance(home!, candidate),
        }))
        .filter(({ distance }) => distance <= reach)
        .sort(
          (a, b) =>
            a.distance - b.distance ||
            a.candidate.sequence - b.candidate.sequence,
        )
        .map(({ candidate }) => candidate);
      byReach.set(reach, inReach);
    }
    const site = inReach.find(
      (candidate) =>
        capacities.get(candidate.garden)! - used.get(candidate.garden)! >
        FREE_TIME_MIN,
    );
    if (site) {
      take(id, site.garden);
      kept.set(id, site.garden);
    } else if (inReach.length > 0) {
      collector.full.add(id);
    }
  }
  for (const [garden, time] of used) {
    collector.sites.push({
      garden,
      used: time,
      capacity: capacities.get(garden)!,
    });
  }
  return received;
}

function getOffers<Garden>(): Offer<Garden>[] {
  return [
    {
      id: "Gardening",
      eligible: ({ hobby }) => hobby === "Gardening",
      access: ({ residents, gardens, state, collector }) =>
        allocate(residents, gardens, state.gardens, GARDEN_CAPACITY, collector),
    },
    {
      id: "Playground",
      eligible: ({ age }) =>
        age >= PLAYGROUND_MIN_AGE && age <= PLAYGROUND_MAX_AGE,
      access: ({ residents, playgrounds, state, collector }) =>
        allocate(
          residents,
          playgrounds,
          state.playgrounds,
          PLAYGROUND_CAPACITY,
          collector,
        ),
    },
    {
      id: "Nature watching",
      eligible: ({ hobby }) => hobby === "Nature watching",
      access: ({ residents, forestDistance }) =>
        new Map(
          residents
            .filter(
              ({ home, reach = WALK_REACH }) => forestDistance(home!) <= reach,
            )
            .map(({ id, demand = 1 }) => [id, demand]),
        ),
    },
    {
      id: "Arcade gaming",
      eligible: ({ hobby, age }) =>
        hobby === "Arcade gaming" && age >= ARCADE_MIN_AGE,
      access: ({ residents, arcades, state, collector }) =>
        allocate(residents, arcades, state.arcades, ARCADE_CAPACITY, collector),
    },
    {
      id: "Cinema",
      eligible: isCinemaViewer,
      access: ({ residents, cinemas, state, collector }) =>
        allocate(residents, cinemas, state.cinemas, CINEMA_CAPACITY, collector),
    },
    {
      id: "Sports",
      eligible: ({ hobby, age }) => hobby === "Sports" && age >= SPORTS_MIN_AGE,
      access: ({ residents, sportsFields, state, collector }) =>
        allocate(
          residents,
          sportsFields,
          state.sportsFields,
          SPORTS_CAPACITY,
          collector,
        ),
    },
    {
      id: "Rock music",
      eligible: (resident) => wantsVenue(resident, "OpenAirStage"),
      access: ({ residents, stages, state, collector }) =>
        allocate(residents, stages, state.stages, STAGE_CAPACITY, collector),
    },
    {
      id: "Classical music",
      eligible: (resident) => wantsVenue(resident, "ConcertHall"),
      access: ({ residents, halls, state, collector }) =>
        allocate(
          residents,
          halls,
          state.halls,
          CONCERT_HALL_CAPACITY,
          collector,
        ),
    },
    {
      id: "Theater",
      eligible: isTheaterGoer,
      access: ({ residents, theaters, state, collector }) =>
        allocate(
          residents,
          theaters,
          state.theaters,
          THEATER_CAPACITY,
          collector,
        ),
    },
    {
      id: "Making music",
      eligible: isMusicLearner,
      access: ({ residents, musicSchools, state, collector }) =>
        allocate(
          residents,
          musicSchools,
          state.musicSchools,
          MUSIC_SCHOOL_CAPACITY,
          collector,
        ),
    },
    {
      id: "Dancing",
      eligible: (resident) => wantsVenue(resident, "Club"),
      access: ({ residents, clubs, state, collector }) =>
        allocate(residents, clubs, state.clubs, CLUB_CAPACITY, collector),
    },
    {
      id: "Sports",
      eligible: ({ hobby, age }) => hobby === "Sports" && age >= SPORTS_MIN_AGE,
      access: ({ residents, matchStadiums, state, collector }) =>
        allocate(
          residents,
          matchStadiums,
          state.matches,
          STADIUM_CAPACITY,
          collector,
        ),
    },
    {
      id: "Rock music",
      eligible: ({ hobby, age }) =>
        hobby === "Rock music" && age >= STAGE_MIN_AGE,
      access: ({ residents, concertStadiums, state, collector }) =>
        allocate(
          residents,
          concertStadiums,
          state.concerts,
          STADIUM_CAPACITY,
          collector,
        ),
    },
  ];
}

// Updates the gardens in place for the week and returns, for every resident
// who has access to an offer matching their hobby or, for children of 3-17, a
// playground, the leisure time they receive (at most their demand). A gardener
// or child keeps last week's garden or playground while it stays valid and has
// free time; the others take the nearest site with free time, ties to the
// lower resident ID.
export function updateLeisure<Garden>(
  state: LeisureState<Garden>,
  residents: LeisureResident[],
  gardens: GardenSite<Garden>[],
  forestDistance: (home: HexCoordinates) => number,
  playgrounds: GardenSite<Garden>[] = [],
  arcades: GardenSite<Garden>[] = [],
  cinemas: GardenSite<Garden>[] = [],
  sportsFields: GardenSite<Garden>[] = [],
  stages: GardenSite<Garden>[] = [],
  halls: GardenSite<Garden>[] = [],
  theaters: GardenSite<Garden>[] = [], // fully staffed theaters only
  clubs: GardenSite<Garden>[] = [],
  stadiums: GardenSite<Garden>[] = [],
  week = 0,
  idleTheaters: GardenSite<Garden>[] = [], // theaters that are not fully staffed
  musicSchools: GardenSite<Garden>[] = [], // fully staffed music schools only
  idleMusicSchools: GardenSite<Garden>[] = [], // music schools not fully staffed
): Map<number, number> {
  const housed = residents.filter(({ home }) => home !== undefined);
  // a running stadium holds the event of the week; access to each kind lasts
  // from its last event
  const events = new Map(
    stadiums.map(({ garden }) => [
      garden,
      state.stadiumEvents.get(garden) ?? {},
    ]),
  );
  state.stadiumEvents = events;
  for (const { garden, running = true } of stadiums) {
    if (running) {
      events.get(garden)![getStadiumEvent(week)] = week;
    }
  }
  const stadiumsOf = (event: StadiumEvent) =>
    stadiums.filter(({ garden }) =>
      hasEventAccess(events.get(garden)![event], week),
    );
  const demands = new Map(housed.map(({ id, demand = 1 }) => [id, demand]));
  const access = new Map<number, number>();
  const sites: SiteUse<Garden>[] = [];
  // what every offer (several allocations make up Sports and Rock music) did
  const groups = new Map<
    LeisureOfferId,
    {
      eligible: LeisureResident[];
      received: Map<number, number>;
      collector: Collector<Garden>;
    }
  >();
  for (const offer of getOffers<Garden>()) {
    const matching = housed.filter(offer.eligible);
    const group = groups.get(offer.id) ?? {
      eligible: matching,
      received: new Map<number, number>(),
      collector: { full: new Set<number>(), sites: [] },
    };
    groups.set(offer.id, group);
    for (const [id, time] of offer.access({
      collector: group.collector,
      residents: matching,
      gardens,
      playgrounds,
      arcades,
      cinemas,
      sportsFields,
      stages,
      halls,
      theaters,
      musicSchools,
      clubs,
      matchStadiums: stadiumsOf("match"),
      concertStadiums: stadiumsOf("concert"),
      state,
      forestDistance,
    })) {
      // several offers add up, but never beyond the demand
      access.set(id, Math.min(demands.get(id)!, (access.get(id) ?? 0) + time));
      group.received.set(id, (group.received.get(id) ?? 0) + time);
    }
    for (const site of group.collector.sites.splice(0)) {
      sites.push({ offer: offer.id, ...site });
    }
  }
  state.report = {
    offers: LEISURE_OFFER_ORDER.flatMap((offer) => {
      const group = groups.get(offer);
      return group && group.eligible.length > 0
        ? [
            reportOffer(
              offer,
              group,
              demands,
              sites,
              offer === "Making music"
                ? idleMusicSchools
                : offer === "Theater"
                  ? idleTheaters
                  : [],
            ),
          ]
        : [];
    }),
    sites,
    unstaffed: [...idleTheaters, ...idleMusicSchools].map(
      ({ garden }) => garden,
    ),
  };
  return access;
}

// the counts of one offer from what its eligible residents received
function reportOffer<Garden>(
  offer: LeisureOfferId,
  {
    eligible,
    received,
    collector,
  }: {
    eligible: LeisureResident[];
    received: Map<number, number>;
    collector: Collector<Garden>;
  },
  demands: Map<number, number>,
  sites: SiteUse<Garden>[],
  idleSites: GardenSite<Garden>[], // not fully staffed sites of the offer
): OfferReport {
  const report: OfferReport = {
    offer,
    eligible: eligible.length,
    served: 0,
    partly: 0,
    without: 0,
    noSite: 0,
    full: 0,
    unstaffed: 0,
    used: 0,
    capacity: 0,
  };
  for (const { id, home, reach = WALK_REACH } of eligible) {
    const time = Math.min(demands.get(id)!, received.get(id) ?? 0);
    if (time >= demands.get(id)! - FREE_TIME_MIN) {
      report.served++;
    } else if (time > FREE_TIME_MIN) {
      report.partly++;
    } else {
      report.without++;
      if (collector.full.has(id)) {
        report.full++;
      } else if (idleSites.some((site) => siteDistance(home!, site) <= reach)) {
        report.unstaffed++;
      } else {
        report.noSite++;
      }
    }
  }
  for (const site of sites) {
    if (site.offer === offer) {
      report.used += site.used;
      report.capacity += site.capacity;
    }
  }
  return report;
}
