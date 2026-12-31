import type { HexCoordinates } from "../engine/board";
import { scalePlaces } from "../engine/maintenance";
import {
  getAccessDistance,
  getBaseReach,
  WALK_REACH,
  type Shape,
} from "./reach";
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

// the residents who look for leisure as columns, one entry per resident (the
// housed and the unhoused); no object is built per resident
export type LeisureColumns = {
  count: number;
  ids: ArrayLike<number>;
  hobbies: ArrayLike<Hobby>;
  ages: ArrayLike<number>;
  homes: ArrayLike<HexCoordinates | undefined>;
  reaches: ArrayLike<number>; // WALK_REACH for most
  demands: ArrayLike<number>; // leisure time per week, 1 for most
};

// the columns of a list of residents (omitted reach and demand get the defaults)
export function toColumns(
  residents: LeisureResident[] | LeisureColumns,
): LeisureColumns {
  if (!Array.isArray(residents)) {
    return residents as LeisureColumns;
  }
  const list = residents as LeisureResident[];
  return {
    count: list.length,
    ids: list.map(({ id }) => id),
    hobbies: list.map(({ hobby }) => hobby),
    ages: list.map(({ age }) => age),
    homes: list.map(({ home }) => home),
    reaches: list.map(({ reach = WALK_REACH }) => reach),
    demands: list.map(({ demand = 1 }) => demand),
  };
}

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
  reach: number,
): number {
  return getAccessDistance(home, site.center, site, reach);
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
export function isCinemaGoer(hobby: Hobby, age: number): boolean {
  return hobby === "Cinema" && age >= CINEMA_MIN_AGE;
}

// whether a resident would visit an open-air stage, a concert hall or a club;
// such a venue is only staffed when one lives in its neighborhood
export function wantsVenue(
  { hobby, age }: Pick<LeisureResident, "hobby" | "age">,
  type: "OpenAirStage" | "ConcertHall" | "Club" | "Stadium",
): boolean {
  return wantsVenueOf(hobby, age, type);
}

export function wantsVenueOf(
  hobby: Hobby,
  age: number,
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
  return (
    home !== undefined && getAccessDistance(home, center, shape, reach) <= reach
  );
}

// whether a resident goes to the theater (and so may be a visitor of it)
function isTheaterGoer(hobby: Hobby, age: number): boolean {
  return hobby === "Theater" && age >= THEATER_MIN_AGE;
}

// whether one of the residents who pass `wants` lives within reach of a site
function hasAudience(
  center: HexCoordinates,
  residents: LeisureResident[] | LeisureColumns,
  shape: Shape,
  wants: (hobby: Hobby, age: number) => boolean,
): boolean {
  const { count, hobbies, ages, homes, reaches } = toColumns(residents);
  for (let i = 0; i < count; i++) {
    if (
      wants(hobbies[i], ages[i]) &&
      isInNeighborhood(homes[i], center, reaches[i], shape)
    ) {
      return true;
    }
  }
  return false;
}

// whether a theater at `center` has an eligible resident in its neighborhood,
// which is what makes it worth staffing with actors
export function hasTheaterAudience(
  center: HexCoordinates,
  residents: LeisureResident[] | LeisureColumns,
  shape: Shape = {},
): boolean {
  return hasAudience(center, residents, shape, isTheaterGoer);
}

// whether a resident learns an instrument (and so may be a visitor of a music
// school)
function isMusicLearner(hobby: Hobby, age: number): boolean {
  return hobby === "Making music" && age >= MUSIC_SCHOOL_MIN_AGE;
}

// whether a music school at `center` has an eligible resident in its
// neighborhood, which is what makes it worth staffing with teachers
export function hasMusicSchoolAudience(
  center: HexCoordinates,
  residents: LeisureResident[] | LeisureColumns,
  shape: Shape = {},
): boolean {
  return hasAudience(center, residents, shape, isMusicLearner);
}

type OfferContext<Garden> = {
  columns: LeisureColumns;
  residents: number[]; // indices of the eligible housed residents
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
  eligible: (hobby: Hobby, age: number) => boolean;
  // the leisure time of the eligible residents who have access
  access: (context: OfferContext<Garden>) => Map<number, number>;
};

// a site has free time left above this (guards against rounding)
const FREE_TIME_MIN = 1e-9;

// The capacity of a site counts resident-weeks of time. Residents who keep
// their site (within reach, free time left) are topped up to their demand
// first, then the others in ID order take the nearest site with free time
// left. Returns the time every resident with a site receives.
function allocate<Garden>(
  columns: LeisureColumns,
  residents: number[],
  gardens: GardenSite<Garden>[],
  kept: Map<number, Garden>,
  capacity: number,
  collector: Collector<Garden>,
): Map<number, number> {
  const { ids, homes, reaches, demands } = columns;
  const indexOf = new Map(residents.map((index) => [ids[index], index]));
  const used = new Map(gardens.map(({ garden }) => [garden, 0]));
  const sites = new Map(gardens.map((site) => [site.garden, site]));
  const received = new Map<number, number>();
  const capacities = new Map(
    gardens.map((site) => [site.garden, getSiteCapacity(site, capacity)]),
  );
  const take = (id: number, garden: Garden) => {
    const free = capacities.get(garden)! - used.get(garden)!;
    const time = Math.min(demands[indexOf.get(id)!], free);
    used.set(garden, used.get(garden)! + time);
    received.set(id, time);
  };
  for (const [id, garden] of kept) {
    const index = indexOf.get(id);
    const home = index === undefined ? undefined : homes[index];
    const site = sites.get(garden);
    if (
      index !== undefined &&
      home &&
      site &&
      siteDistance(home, site, reaches[index]) <= reaches[index] &&
      capacities.get(garden)! - used.get(garden)! > FREE_TIME_MIN
    ) {
      take(id, garden);
    } else {
      kept.delete(id);
    }
  }
  const waiting = residents
    .filter((index) => !kept.has(ids[index]))
    .sort((a, b) => ids[a] - ids[b]);
  // the sites in reach, nearest first (ties to the older one), decided once
  // per home and reach, not per resident
  const reachOf = new Map<HexCoordinates, Map<number, GardenSite<Garden>[]>>();
  for (const index of waiting) {
    const id = ids[index];
    const home = homes[index];
    const reach = reaches[index];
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
          distance: siteDistance(home!, candidate, reach),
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
      eligible: (hobby) => hobby === "Gardening",
      access: ({ columns, residents, gardens, state, collector }) =>
        allocate(
          columns,
          residents,
          gardens,
          state.gardens,
          GARDEN_CAPACITY,
          collector,
        ),
    },
    {
      id: "Playground",
      eligible: (_, age) =>
        age >= PLAYGROUND_MIN_AGE && age <= PLAYGROUND_MAX_AGE,
      access: ({ columns, residents, playgrounds, state, collector }) =>
        allocate(
          columns,
          residents,
          playgrounds,
          state.playgrounds,
          PLAYGROUND_CAPACITY,
          collector,
        ),
    },
    {
      id: "Nature watching",
      eligible: (hobby) => hobby === "Nature watching",
      access: ({ columns, residents, forestDistance }) =>
        new Map(
          residents
            .filter(
              (index) =>
                forestDistance(columns.homes[index]!) <=
                getBaseReach(columns.reaches[index]),
            )
            .map((index) => [columns.ids[index], columns.demands[index]]),
        ),
    },
    {
      id: "Arcade gaming",
      eligible: (hobby, age) =>
        hobby === "Arcade gaming" && age >= ARCADE_MIN_AGE,
      access: ({ columns, residents, arcades, state, collector }) =>
        allocate(
          columns,
          residents,
          arcades,
          state.arcades,
          ARCADE_CAPACITY,
          collector,
        ),
    },
    {
      id: "Cinema",
      eligible: isCinemaGoer,
      access: ({ columns, residents, cinemas, state, collector }) =>
        allocate(
          columns,
          residents,
          cinemas,
          state.cinemas,
          CINEMA_CAPACITY,
          collector,
        ),
    },
    {
      id: "Sports",
      eligible: (hobby, age) => hobby === "Sports" && age >= SPORTS_MIN_AGE,
      access: ({ columns, residents, sportsFields, state, collector }) =>
        allocate(
          columns,
          residents,
          sportsFields,
          state.sportsFields,
          SPORTS_CAPACITY,
          collector,
        ),
    },
    {
      id: "Rock music",
      eligible: (hobby, age) => wantsVenueOf(hobby, age, "OpenAirStage"),
      access: ({ columns, residents, stages, state, collector }) =>
        allocate(
          columns,
          residents,
          stages,
          state.stages,
          STAGE_CAPACITY,
          collector,
        ),
    },
    {
      id: "Classical music",
      eligible: (hobby, age) => wantsVenueOf(hobby, age, "ConcertHall"),
      access: ({ columns, residents, halls, state, collector }) =>
        allocate(
          columns,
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
      access: ({ columns, residents, theaters, state, collector }) =>
        allocate(
          columns,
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
      access: ({ columns, residents, musicSchools, state, collector }) =>
        allocate(
          columns,
          residents,
          musicSchools,
          state.musicSchools,
          MUSIC_SCHOOL_CAPACITY,
          collector,
        ),
    },
    {
      id: "Dancing",
      eligible: (hobby, age) => wantsVenueOf(hobby, age, "Club"),
      access: ({ columns, residents, clubs, state, collector }) =>
        allocate(
          columns,
          residents,
          clubs,
          state.clubs,
          CLUB_CAPACITY,
          collector,
        ),
    },
    {
      id: "Sports",
      eligible: (hobby, age) => hobby === "Sports" && age >= SPORTS_MIN_AGE,
      access: ({ columns, residents, matchStadiums, state, collector }) =>
        allocate(
          columns,
          residents,
          matchStadiums,
          state.matches,
          STADIUM_CAPACITY,
          collector,
        ),
    },
    {
      id: "Rock music",
      eligible: (hobby, age) => hobby === "Rock music" && age >= STAGE_MIN_AGE,
      access: ({ columns, residents, concertStadiums, state, collector }) =>
        allocate(
          columns,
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
  residents: LeisureResident[] | LeisureColumns,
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
  const columns = toColumns(residents);
  const housed: number[] = [];
  for (let index = 0; index < columns.count; index++) {
    if (columns.homes[index] !== undefined) {
      housed.push(index);
    }
  }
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
  const demandOf = new Map(
    housed.map((index) => [columns.ids[index], columns.demands[index]]),
  );
  const access = new Map<number, number>();
  const sites: SiteUse<Garden>[] = [];
  // what every offer (several allocations make up Sports and Rock music) did
  const groups = new Map<
    LeisureOfferId,
    {
      eligible: number[];
      received: Map<number, number>;
      collector: Collector<Garden>;
    }
  >();
  for (const offer of getOffers<Garden>()) {
    const matching = housed.filter((index) =>
      offer.eligible(columns.hobbies[index], columns.ages[index]),
    );
    const group = groups.get(offer.id) ?? {
      eligible: matching,
      received: new Map<number, number>(),
      collector: { full: new Set<number>(), sites: [] },
    };
    groups.set(offer.id, group);
    for (const [id, time] of offer.access({
      collector: group.collector,
      columns,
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
      access.set(id, Math.min(demandOf.get(id)!, (access.get(id) ?? 0) + time));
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
              columns,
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
    eligible: number[];
    received: Map<number, number>;
    collector: Collector<Garden>;
  },
  { ids, homes, reaches, demands }: LeisureColumns,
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
  for (const index of eligible) {
    const id = ids[index];
    const demand = demands[index];
    const time = Math.min(demand, received.get(id) ?? 0);
    if (time >= demand - FREE_TIME_MIN) {
      report.served++;
    } else if (time > FREE_TIME_MIN) {
      report.partly++;
    } else {
      report.without++;
      if (collector.full.has(id)) {
        report.full++;
      } else if (
        idleSites.some(
          (site) =>
            siteDistance(homes[index]!, site, reaches[index]) <= reaches[index],
        )
      ) {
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
