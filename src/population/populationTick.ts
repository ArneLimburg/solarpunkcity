import {
  check,
  decodeFloats,
  decodeInts,
  encodeFloats,
  encodeInts,
  isInteger,
  zip,
} from "../engine/saveData";
import {
  getPlacedBuildings,
  getPlacedFootprint,
  getPlacedResident,
  getSequenceIndex,
  type HexCoordinates,
  type PlacedBuilding,
} from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { getExtensionCapacityFactor } from "../engine/extensions";
import { hexToPixel, tileKey } from "../engine/hexGeometry";
import {
  getConditionFactor,
  getConditionPenalty,
  scalePlaces,
} from "../engine/maintenance";
import { getAgeProfile, type AgeProfile } from "./ageProfile";
import {
  MAX_FIGURES,
  chooseFigures,
  type FigureGroup,
  type ShownFigure,
} from "./figureChoice";
import {
  assignCustomers,
  getNearestFoodSource,
  getServedCustomers,
  getSupermarketWorkersNeeded,
  hasFoodSource,
  isFoodSource,
  SUPERMARKET_CUSTOMERS,
  type Customer,
  type FoodSource,
} from "./groceries";
import {
  Assignments,
  assignHomes,
  countOccupantIds,
  getOccupantIds,
} from "../engine/housing";
import {
  addResident,
  addSchoolWeeks,
  createRoster,
  exportRoster,
  findSlot,
  getHobbyAt,
  getResidentById,
  HOBBY_THRESHOLDS,
  pickHobby,
  random,
  removeResidents,
  restoreRoster,
  SITE_KINDS,
  syncRoster,
  updateResident,
  type Hobby,
  type Resident,
  type Roster,
  type RosterSave,
} from "./residents";
import type { StadiumEvent } from "./stadium";
import {
  BIRTH_SHARE,
  findBirthHome,
  getLeavers,
  type Household,
} from "./families";
import {
  BIKE_REACH,
  getAccessDistance,
  getBaseReach,
  getForestDistance,
  getReachDistance,
  withRail,
  WALK_REACH,
  type Shape,
} from "./reach";
import { STATION_WALK } from "./railReach";
import {
  assignRail,
  getRailDistance,
  type PassengerReport,
  type RailCandidate,
  type RailSite,
} from "./railAccess";
import { getNetworkVersion } from "../engine/edgeNetwork";
import { getRailNetworks } from "../engine/railNetwork";
import { getTrainCount } from "../engine/trains";
import {
  createLeisureState,
  hasLeisureFactor,
  hasMusicSchoolAudience,
  hasTheaterAudience,
  isCinemaGoer,
  isInNeighborhood,
  updateLeisure,
  wantsVenueOf,
  type GardenSite,
  type LeisureColumns,
  type LeisureReport,
} from "./leisure";
import { ObjectTable, SlotMap, type SlotStore } from "./slotMap";
import {
  ADULT_AGE,
  getDeaths,
  getFoodDemand,
  getFoodDemandByStage,
  drawForBirthday,
  getLifeStage,
  getWorkingResidentIds,
} from "./lifeStages";
import {
  getReach,
  getReachNear,
  hasBikeCustomerIn,
  isNearWorkshop,
} from "./mobility";
import {
  CARE_CAPACITY,
  getCareWorkersNeeded,
  getCaredFor,
  needsCare,
} from "./care";
import {
  PARENTS_AT_HOME_FROM,
  assignDaycarePlaces,
  DAYCARE_CAPACITY,
  getDaycareWorkersNeeded,
  getLookedAfter,
  getParentsAtHome,
  isDaycareAge,
  type DaycarePlace,
} from "./daycare";
import { getCommutePenalty, getWayToWork, type WayToWork } from "./commute";
import { getNoisePenalty } from "./noise";
import { getAge, getAges, getBirthdaySlots } from "./ages";
import { buildFamilyIndex, getRemainingTime } from "./satisfaction";
import { getStadiumEvent } from "./stadium";
import {
  countTeachingDemand,
  createEnrollments,
  getGradeRows,
  getClasses,
  getClassSize,
  getPlaces,
  getQualification,
  getReachableByChild,
  getSchoolStatus,
  getSchoolStatusOf,
  getTeachersNeeded,
  isEnrolledByBike,
  isSchoolAge,
  updateEnrollments,
  type SchoolChild,
  type SchoolSite,
  type SchoolStatus,
} from "./schools";

// The population side of the weekly tick: deaths, graduation, hunger and
// growth, births, homes, schools and leisure. The phases take the week and
// their inputs as parameters and return their results; the state lives here.

export const INITIAL_POPULATION = 2;

let population = INITIAL_POPULATION;
// increases whenever the roster, the homes, the school places or the leisure
// access change, so that the satisfaction can be kept until then
let populationVersion = 0;

export function getPopulationVersion(): number {
  return populationVersion;
}

// one record per person, in sync with the population
let roster: Roster = createRoster(0);
// the home of every housed resident (resident ID -> placed building)
const homes = new Assignments();
// the buildings that the columns of the places refer to
const siteTable = new ObjectTable<PlacedBuilding>();
const getRoster = () => roster;
// who has a school place and who waits for one: the places are columns of the
// roster, the maps read and write them
const enrollments = createEnrollments<PlacedBuilding>();
enrollments.enrolled = new SlotMap(getRoster, {
  has: (r, slot) => r.places.schoolSites[slot] !== 0,
  read: (r, slot) => ({
    school: siteTable.objectOf(r.places.schoolSites[slot]),
    order: r.places.schoolOrders[slot],
  }),
  write: (r, slot, { school, order }) => {
    r.places.schoolSites[slot] = siteTable.numberOf(school);
    r.places.schoolOrders[slot] = order;
  },
  clear: (r, slot) => {
    r.places.schoolSites[slot] = 0;
    r.places.schoolOrders[slot] = 0;
  },
});
enrollments.waiting = new SlotMap(getRoster, {
  has: (r, slot) => r.places.waitWeeks[slot] !== 0,
  read: (r, slot) => r.places.waitWeeks[slot] - 1,
  write: (r, slot, week) => {
    r.places.waitWeeks[slot] = week + 1;
  },
  clear: (r, slot) => {
    r.places.waitWeeks[slot] = 0;
  },
});
// the gardens the gardeners keep and who had leisure access in the last tick
const leisureState = createLeisureState<PlacedBuilding>();
for (const kind of SITE_KINDS) {
  const store: SlotStore<PlacedBuilding> = {
    has: (r, slot) => r.places.sites[kind][slot] !== 0,
    read: (r, slot) => siteTable.objectOf(r.places.sites[kind][slot]),
    write: (r, slot, placed) => {
      r.places.sites[kind][slot] = siteTable.numberOf(placed);
    },
    clear: (r, slot) => {
      r.places.sites[kind][slot] = 0;
    },
    stamps: (r) => r.places.stamps[kind],
  };
  leisureState[kind] = new SlotMap(getRoster, store);
}
let leisureAccess = new Set<number>();
// the leisure time (resident-weeks) of the residents with access
const leisureTimes = new SlotMap<number>(getRoster, {
  has: (r, slot) => r.places.leisureTimes[slot] >= 0,
  read: (r, slot) => r.places.leisureTimes[slot],
  write: (r, slot, time) => {
    r.places.leisureTimes[slot] = time;
  },
  clear: (r, slot) => {
    r.places.leisureTimes[slot] = -1;
  },
});
let leisureWeek = 0; // the week of the last leisure update
let groceryAccess = new Set<number>(); // residents with a food source nearby
// the centers of the bike workshops staffed in the last leisure update
let bikeWorkshops: HexCoordinates[] = [];
// the residents with a seat in a train this week (see railAccess.ts), they
// reach places over the rails too
let railSeated = new Set<number>();
let railVersion = 0; // raised when the seats change
let foodSources: FoodSource[] = []; // the food sources of the last leisure update
// residents without local food although a supermarket is in reach: no room or
// no worker left (set when the supermarkets are staffed)
let unservedCustomers = new Set<number>();
// the residents who need care and those who get it (set when the care centers
// are staffed)
let careNeeders = new Set<number>();
let careReceivers = new Set<number>();
// the places of the children in the daycares (and since which week), those who
// are looked after, and the parents who stay at home (set when the daycares
// are staffed)
let daycarePlaces = new Map<number, DaycarePlace<PlacedBuilding>>();
let daycareReceivers = new Set<number>();
let parentsAtHome = new Set<number>();
// what a finished daycare did in the last weekly tick
export type DaycareReport = {
  children: number; // assigned children, at most DAYCARE_CAPACITY
  lookedAfter: number; // children looked after: limited by the workers
  workers: number;
  needed: number;
  maxWorkers: number;
};
let daycareReports = new Map<PlacedBuilding, DaycareReport>();
// whether the city once had PARENTS_AT_HOME_FROM residents; permanent
let settlementReached = false;

// why a resident who needs care gets none: no care center in reach, the ones in
// reach have no more places, or the one with a place lacks workers
export type CareReason = "noCenter" | "full" | "unstaffed";
let careReasons = new Map<number, CareReason>();
export type CareGaps = Record<CareReason, number>;

// what a finished care center did in the last weekly tick
export type CareReport = {
  residents: number; // assigned residents, at most CARE_CAPACITY
  cared: number; // residents looked after: limited by the workers
  workers: number;
  needed: number;
  maxWorkers: number;
};
let careReports = new Map<PlacedBuilding, CareReport>();

// why a resident has no local food (set when the supermarkets are staffed):
// no food source in reach, the supermarkets in reach are full, or the one that
// has room lacks workers
export type GroceryReason = "noSource" | "full" | "unstaffed";
let groceryReasons = new Map<number, GroceryReason>();

// the residents without local food per reason
export type GroceryGaps = Record<GroceryReason, number>;

// what a finished supermarket did in the last weekly tick
export type SupermarketReport = {
  customers: number; // assigned residents, at most SUPERMARKET_CUSTOMERS
  served: number; // customers that got food: limited by the workers
  workers: number;
  needed: number;
  maxWorkers: number;
};
let supermarketReports = new Map<PlacedBuilding, SupermarketReport>();

// what a school did in the last weekly tick (for its inspector)
export type SchoolReport = {
  teachers: number;
  maxTeachers: number;
  needed: number; // teachers for the children it has to teach, at most the maximum
  used: number; // places in use
  places: number; // usable places
  classes: number;
  classSize: number; // average, 0 without classes
  waiting: number; // children whose nearest school it is and who have no place
  grades: { grade: number; count: number }[];
  students: Resident[]; // ordered by grade
  byBike: number; // students who come by bike (school further than WALK_REACH)
};
let schoolReports = new Map<PlacedBuilding, SchoolReport>();
// the children enrolled at a school reachable only by bike (last tick)
let bikeStudentIds = new Set<number>();

// children without a school place: on a waiting list, or without a school in
// reach (with the homes of the latter in placement order)
export type SchoolGaps = {
  waiting: number;
  withoutSchool: number;
  homes: { center: HexCoordinates; children: number }[];
};
let schoolGaps: SchoolGaps = { waiting: 0, withoutSchool: 0, homes: [] };

// how the population changed in the last weekly tick
export type PopulationChanges = {
  births: number; // children born in homes
  newcomers: number; // adults who moved in
  deaths: number; // residents who died of old age
  leavers: number; // residents who left because of hunger
};
let changes: PopulationChanges = {
  births: 0,
  newcomers: 0,
  deaths: 0,
  leavers: 0,
};

export function getPopulationChanges(): PopulationChanges {
  return { ...changes };
}

// starts a new settlement with the initial residents
export function startPopulation(seed: number, week: number) {
  population = INITIAL_POPULATION;
  changes = { births: 0, newcomers: 0, deaths: 0, leavers: 0 };
  roster = createRoster(seed);
  unservedCustomers = new Set();
  careNeeders = new Set();
  careReceivers = new Set();
  careReasons = new Map();
  careReports = new Map();
  groceryReasons = new Map();
  supermarketReports = new Map();
  daycarePlaces = new Map();
  daycareReceivers = new Set();
  parentsAtHome = new Set();
  daycareReports = new Map();
  settlementReached = false;
  syncRoster(roster, INITIAL_POPULATION);
  updateHomes(week);
}

// the maps of the leisure state that hold a site per resident
const LEISURE_SITES = SITE_KINDS;

type SavedSites = { ids: string; sites: string }; // resident IDs and sequences
type SavedSchoolReport = Omit<SchoolReport, "students"> & {
  sequence: number;
  studentIds: string;
};

// What the next weekly tick reads of the population as plain data: the roster,
// the homes (by sequence of the home, per resident in the order of the roster),
// the school places, the leisure places, the daycare places and the sets and
// maps of the last tick that the next one starts from. Reports that the tick
// rebuilds from scratch are not saved, except the school reports (the class
// sizes are read by the satisfaction before the schools are staffed).
export type PopulationSave = {
  population: number;
  roster: RosterSave;
  homes: string; // Int32 per resident: sequence of the home, -1 unhoused
  enrolled: { ids: string; schools: string; orders: string };
  waiting: { ids: string; weeks: string };
  nextOrder: number;
  leisure: Record<(typeof LEISURE_SITES)[number], SavedSites>;
  stadiumEvents: [number, Partial<Record<StadiumEvent, number>>][];
  leisureAccess: string;
  leisureTimes: { ids: string; times: string };
  leisureWeek: number;
  groceryAccess: string;
  bikeWorkshops: HexCoordinates[];
  unservedCustomers: string;
  careNeeders: string;
  careReceivers: string;
  daycarePlaces: { ids: string; sites: string; since: string };
  daycareReceivers: string;
  parentsAtHome: string;
  bikeStudentIds: string;
  railSeated: string;
  settlementReached: boolean;
  changes: PopulationChanges;
  schoolReports: SavedSchoolReport[];
};

export function exportPopulation(): PopulationSave {
  const index = getSequenceIndex();
  // whether a building still stands (buildings that are gone are not saved)
  const stands = (placed: PlacedBuilding) =>
    index.get(placed.sequence) === placed;
  // the entries of a map of residents with a site that still stands
  const sitesOf = (entries: Iterable<[number, PlacedBuilding]>): SavedSites => {
    const kept = [...entries].filter(([, placed]) => stands(placed));
    return {
      ids: encodeInts(kept.map(([id]) => id)),
      sites: encodeInts(kept.map(([, placed]) => placed.sequence)),
    };
  };
  const enrolled = [...enrollments.enrolled].filter(([, { school }]) =>
    stands(school),
  );
  const places = [...daycarePlaces].filter(([, { site }]) => stands(site));
  return {
    population,
    roster: exportRoster(roster),
    homes: encodeInts(
      roster.order.map((slot) => {
        const home = homes.get(roster.ids[slot]);
        return home && stands(home) ? home.sequence : -1;
      }),
    ),
    enrolled: {
      ids: encodeInts(enrolled.map(([id]) => id)),
      schools: encodeInts(enrolled.map(([, { school }]) => school.sequence)),
      orders: encodeInts(enrolled.map(([, { order }]) => order)),
    },
    waiting: {
      ids: encodeInts(enrollments.waiting.keys()),
      weeks: encodeInts(enrollments.waiting.values()),
    },
    nextOrder: enrollments.nextOrder,
    leisure: Object.fromEntries(
      LEISURE_SITES.map((key) => [key, sitesOf(leisureState[key])]),
    ) as PopulationSave["leisure"],
    stadiumEvents: [...leisureState.stadiumEvents]
      .filter(([placed]) => stands(placed))
      .map(([placed, events]) => [placed.sequence, { ...events }]),
    leisureAccess: encodeInts(leisureAccess),
    leisureTimes: {
      ids: encodeInts(leisureTimes.keys()),
      times: encodeFloats(leisureTimes.values()),
    },
    leisureWeek,
    groceryAccess: encodeInts(groceryAccess),
    bikeWorkshops: bikeWorkshops.map(({ q, r }) => ({ q, r })),
    unservedCustomers: encodeInts(unservedCustomers),
    careNeeders: encodeInts(careNeeders),
    careReceivers: encodeInts(careReceivers),
    daycarePlaces: {
      ids: encodeInts(places.map(([id]) => id)),
      sites: encodeInts(places.map(([, { site }]) => site.sequence)),
      since: encodeInts(places.map(([, { since }]) => since)),
    },
    daycareReceivers: encodeInts(daycareReceivers),
    parentsAtHome: encodeInts(parentsAtHome),
    bikeStudentIds: encodeInts(bikeStudentIds),
    railSeated: encodeInts(railSeated),
    settlementReached,
    changes: { ...changes },
    schoolReports: [...schoolReports]
      .filter(([placed]) => stands(placed))
      .map(([placed, report]) => ({
        sequence: placed.sequence,
        teachers: report.teachers,
        maxTeachers: report.maxTeachers,
        needed: report.needed,
        used: report.used,
        places: report.places,
        classes: report.classes,
        classSize: report.classSize,
        waiting: report.waiting,
        grades: report.grades.map((grade) => ({ ...grade })),
        byBike: report.byBike,
        studentIds: encodeInts(report.students.map(({ id }) => id)),
      })),
  };
}

// Brings the population back; impossible data throws before any state changes
// (the buildings of the board must be restored first).
export function restorePopulation(data: PopulationSave) {
  const index = getSequenceIndex();
  const building = (sequence: unknown) => {
    const placed = index.get(sequence as number);
    check(placed !== undefined, "building");
    return placed;
  };
  const numbers = (text: unknown, count: number) => {
    const list = decodeInts(text);
    check(list.length === count, "number of values");
    return list;
  };
  check(isInteger(data.population), "population");
  const restored = restoreRoster(data.roster);
  const { count } = data.roster;
  const homeSequences = numbers(data.homes, count);
  const homeOf = homeSequences.map((sequence) =>
    sequence === -1 ? undefined : building(sequence),
  );
  const ids = (text: unknown) => new Set(decodeInts(text));
  const sitePairs = (saved: SavedSites) => {
    const keys = decodeInts(saved.ids);
    const sequences = numbers(saved.sites, keys.length);
    return keys.map((id, i): [number, PlacedBuilding] => [
      id,
      building(sequences[i]),
    ]);
  };
  const enrolledIds = decodeInts(data.enrolled.ids);
  const enrolledSchools = numbers(data.enrolled.schools, enrolledIds.length);
  const enrolledOrders = numbers(data.enrolled.orders, enrolledIds.length);
  const waitingIds = decodeInts(data.waiting.ids);
  const waitingMap = zip(waitingIds, decodeInts(data.waiting.weeks));
  check(isInteger(data.nextOrder), "nextOrder");
  const sites = LEISURE_SITES.map(
    (key) => [key, new Map(sitePairs(data.leisure[key]))] as const,
  );
  check(Array.isArray(data.stadiumEvents), "stadium events");
  const events = new Map(
    data.stadiumEvents.map(([sequence, weeks]) => [building(sequence), weeks]),
  );
  const timeIds = decodeInts(data.leisureTimes.ids);
  const timesMap = zip(timeIds, decodeFloats(data.leisureTimes.times));
  check(isInteger(data.leisureWeek), "leisureWeek");
  check(
    Array.isArray(data.bikeWorkshops) &&
      data.bikeWorkshops.every(({ q, r }) => isInteger(q) && isInteger(r)),
    "bike workshops",
  );
  const placeIds = decodeInts(data.daycarePlaces.ids);
  const placeSites = numbers(data.daycarePlaces.sites, placeIds.length);
  const placeSince = numbers(data.daycarePlaces.since, placeIds.length);
  check(typeof data.settlementReached === "boolean", "settlementReached");
  check(
    [data.changes.births, data.changes.newcomers, data.changes.deaths].every(
      isInteger,
    ) && isInteger(data.changes.leavers),
    "changes",
  );
  const reports = data.schoolReports.map(
    ({ sequence, studentIds, ...report }): [PlacedBuilding, SchoolReport] => {
      const students = decodeInts(studentIds);
      return [
        building(sequence),
        {
          ...report,
          get students() {
            return students
              .map((id) => getResidentById(roster, id))
              .filter((resident) => resident !== undefined);
          },
        },
      ];
    },
  );
  const enrolledMap = new Map(
    enrolledIds.map((id, i) => [
      id,
      { school: building(enrolledSchools[i]), order: enrolledOrders[i] },
    ]),
  );
  const placesMap = new Map(
    placeIds.map((id, i) => [
      id,
      { site: building(placeSites[i]), since: placeSince[i] },
    ]),
  );
  const access = ids(data.leisureAccess);
  const grocery = ids(data.groceryAccess);
  const unserved = ids(data.unservedCustomers);
  const needers = ids(data.careNeeders);
  const receivers = ids(data.careReceivers);
  const daycareKids = ids(data.daycareReceivers);
  const athome = ids(data.parentsAtHome);
  const bikeStudents = ids(data.bikeStudentIds);

  population = data.population;
  roster = restored;
  homes.clear();
  roster.order.forEach((slot, i) => {
    const home = homeOf[i];
    if (home) {
      homes.set(roster.ids[slot], home);
    }
  });
  enrollments.nextOrder = data.nextOrder;
  for (const [id, entry] of enrolledMap) {
    enrollments.enrolled.set(id, entry);
  }
  for (const [id, week] of waitingMap) {
    enrollments.waiting.set(id, week);
  }
  for (const [key, entries] of sites) {
    for (const [id, placed] of entries) {
      leisureState[key].set(id, placed);
    }
  }
  leisureState.stadiumEvents = events;
  leisureState.report = { offers: [], sites: [], unstaffed: [] };
  leisureAccess = access;
  for (const [id, time] of timesMap) {
    leisureTimes.set(id, time);
  }
  leisureWeek = data.leisureWeek;
  groceryAccess = grocery;
  bikeWorkshops = data.bikeWorkshops.map(({ q, r }) => ({ q, r }));
  foodSources = [];
  unservedCustomers = unserved;
  careNeeders = needers;
  careReceivers = receivers;
  careReasons = new Map();
  careReports = new Map();
  groceryReasons = new Map();
  supermarketReports = new Map();
  daycarePlaces = placesMap;
  daycareReceivers = daycareKids;
  parentsAtHome = athome;
  daycareReports = new Map();
  bikeStudentIds = bikeStudents;
  railSeated = ids(data.railSeated);
  railVersion++;
  settlementReached = data.settlementReached;
  changes = { ...data.changes };
  schoolReports = new Map(reports);
  schoolGaps = { waiting: 0, withoutSchool: 0, homes: [] };
  profileCache = undefined;
  figureGroups = undefined;
  populationVersion++;
}

export function getPopulation(): number {
  return population;
}

// the residents, oldest first (the live list); the view does not use it, it
// asks for single residents, the residents of a home and the figures to show
export function getResidents(): Resident[] {
  return roster.residents;
}

// the resident with the ID, undefined if they are not in the settlement
export function getResident(id: number): Resident | undefined {
  return getResidentById(roster, id);
}

// the age statistics in the week, kept until the roster or the week changes
let profileCache:
  | { version: number; week: number; profile: AgeProfile }
  | undefined;

export function getPopulationProfile(week: number): AgeProfile {
  if (
    profileCache?.version !== populationVersion ||
    profileCache.week !== week
  ) {
    profileCache = {
      version: populationVersion,
      week,
      profile: getAgeProfile(roster, week),
    };
  }
  return profileCache.profile;
}

// the middle of the footprint of a home on the ground plane
function getHomePoint(home: PlacedBuilding): { x: number; z: number } {
  const points = getPlacedFootprint(home).map(({ q, r }) => hexToPixel(q, r));
  return {
    x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
    z: points.reduce((sum, { z }) => sum + z, 0) / points.length,
  };
}

// the homes with their residents in placement order, then the unhoused at the
// origin (where they are placed); rebuilt when the population changed
let figureGroups: { version: number; groups: FigureGroup[] } | undefined;

function getFigureGroups(): FigureGroup[] {
  if (figureGroups?.version === populationVersion) {
    return figureGroups.groups;
  }
  const groups: FigureGroup[] = getPlacedBuildings()
    .filter((placed) => countOccupantIds(homes, placed) > 0)
    .sort((a, b) => a.sequence - b.sequence)
    .map((home) => ({
      ...getHomePoint(home),
      ids: homes.occupants.get(home)!,
    }));
  const unhoused = roster.order
    .map((slot) => roster.ids[slot])
    .filter((id) => !homes.has(id));
  if (unhoused.length > 0) {
    groups.push({ x: 0, z: 0, ids: unhoused });
  }
  figureGroups = { version: populationVersion, groups };
  return groups;
}

// The residents who get a figure (see figureChoice.ts), oldest first: all up
// to `max`, otherwise the selected resident and the residents nearest to
// them, the figures in view and the residents of the homes nearest to the
// camera. The choice starts from the homes, not from the residents.
export function chooseFigureResidents(
  shown: ShownFigure[],
  selectedId: number | undefined,
  camera: { x: number; z: number },
  max = MAX_FIGURES,
): Resident[] {
  if (roster.order.length <= max) {
    return [...roster.residents];
  }
  const resident =
    selectedId === undefined ? undefined : getResident(selectedId);
  let selected: { id: number; x: number; z: number } | undefined;
  if (resident) {
    const home = homes.get(resident.id);
    selected = {
      id: resident.id,
      ...(shown.find(({ id }) => id === resident.id) ??
        (home ? getHomePoint(home) : { x: 0, z: 0 })),
    };
  }
  const ids = chooseFigures(getFigureGroups(), selected, shown, camera, max);
  return [...ids].sort((a, b) => a - b).map((id) => findResident(id));
}

// brings the home assignments in line with the roster and the finished
// buildings; called whenever one of them changes
export function updateHomes(week: number) {
  const ages = getAges(roster, week);
  const minorParents = new Map<number, number[]>();
  for (const slot of roster.order) {
    if (ages[slot] < ADULT_AGE) {
      minorParents.set(
        roster.ids[slot],
        [roster.parentsA[slot], roster.parentsB[slot]].filter(Boolean),
      );
    }
  }
  assignHomes(
    homes,
    roster.order.map((slot) => roster.ids[slot]),
    getPlacedBuildings().filter((placed) => getPlacedResident(placed) > 0),
    minorParents,
  );
  populationVersion++;
}

// the home of a resident, undefined if they are unhoused
export function getHome(residentId: number): PlacedBuilding | undefined {
  return homes.get(residentId);
}

// the footprint of the home of every housed resident, by resident ID
// (only of the given residents if `ids` is given)
export function getHomeTiles(
  ids?: Iterable<number>,
): Map<number, HexCoordinates[]> {
  const entries: [number, PlacedBuilding][] = ids
    ? [...ids].flatMap((id) => {
        const home = homes.get(id);
        return home ? [[id, home] as [number, PlacedBuilding]] : [];
      })
    : [...homes];
  return new Map(entries.map(([id, home]) => [id, getPlacedFootprint(home)]));
}

// the size and orientation of a placed building, for the reach
// (a ground-floor facility has the shape of its house)
function getShape(placed: PlacedBuilding): Shape {
  const { building, orientation } = placed.facilityOf ?? placed;
  return { size: building.size, orientation };
}

// the residents who live in a placed building, in arrival order
export function getOccupants(home: PlacedBuilding): Resident[] {
  return getOccupantIds(homes, home).map((id) => findResident(id));
}

// the number of residents who live in a placed building
export function countOccupants(home: PlacedBuilding): number {
  return countOccupantIds(homes, home);
}

// the resident with the ID (who exists)
function findResident(id: number): Resident {
  return getResidentById(roster, id)!;
}

// the school status of a resident in the given week: undefined outside the
// school ages 6-17 and for unknown residents
export function getResidentSchoolStatus(
  residentId: number,
  week: number,
): SchoolStatus | undefined {
  const resident = getResidentById(roster, residentId);
  return (
    resident && getSchoolStatus(enrollments, residentId, getAge(resident, week))
  );
}

// the school of every child with a place (key of the school as in the work
// slots, by resident ID); the children walk there
// (only of the given residents if `ids` is given)
export function getSchoolPlaces(ids?: Iterable<number>): Map<number, string> {
  const enrolled: [number, { school: PlacedBuilding }][] = ids
    ? [...ids].flatMap((id) => {
        const entry = enrollments.enrolled.get(id);
        return entry
          ? [[id, entry] as [number, { school: PlacedBuilding }]]
          : [];
      })
    : [...enrollments.enrolled];
  return new Map(
    enrolled.map(([id, { school }]) => [
      id,
      `${school.center.q},${school.center.r}`,
    ]),
  );
}

export function getSchoolReport(
  placed: PlacedBuilding,
): SchoolReport | undefined {
  return schoolReports.get(placed);
}

// gives the resident the birth date; unknown residents are ignored
export function setResidentBirthDate(id: number, birthDate: number) {
  updateResident(roster, id, { birthDate });
  populationVersion++;
}

export function setResidentParents(id: number, parentIds: number[]) {
  updateResident(roster, id, { parentIds });
  populationVersion++;
}

export function setResidentSchoolWeeks(id: number, schoolWeeks: number) {
  updateResident(roster, id, { schoolWeeks });
  populationVersion++;
}

// sets the hobby of a resident (cheat for the e2e tests)
export function setResidentHobby(id: number, hobby: Hobby) {
  updateResident(roster, id, { hobby });
  populationVersion++;
}

// moves the residents in until the population is as given
export function setPopulation(
  count: number,
  week: number,
  isTypeUnlocked: (type: BuildingType) => boolean,
) {
  population = count;
  syncRoster(roster, population, week, isTypeUnlocked);
  updateHomes(week);
}

// the centers of the finished large wind turbines
export function getTurbineCenters(): HexCoordinates[] {
  return getPlacedBuildings()
    .filter(({ building }) => building.type === "LargeWindTurbine")
    .map(({ center }) => center);
}

// the noise penalty of a home (undefined: no home) from the given turbines
function getHomeNoisePenalty(
  home: PlacedBuilding | undefined,
  turbines: HexCoordinates[],
): number {
  return home === undefined
    ? 0
    : getNoisePenalty(getPlacedFootprint(home), turbines);
}

// the noise penalty of the residents of a home (points per resident)
export function getNoisePenaltyOfHome(home: PlacedBuilding): number {
  return getHomeNoisePenalty(home, getTurbineCenters());
}

// the points the residents of a home (undefined: no home) lose to its condition
function getHomeConditionPenalty(home: PlacedBuilding | undefined): number {
  return home === undefined ? 0 : getConditionPenalty(home);
}

// the average class size at the school of an enrolled child, else undefined
function getClassSizeOf(slot: number): number | undefined {
  const site = roster.places.schoolSites[slot];
  return site === 0
    ? undefined
    : schoolReports.get(siteTable.objectOf(site))?.classSize;
}

// the points the workers lose for the way to work (resident ID -> points, only
// those above 0): `workplaces` maps a resident to the tile of the workplace;
// reach on foot or by bike, a seat in a train counts as rail reach; residents
// without a home are judged by other rules
export function getCommutePenalties(
  workplaces: Map<number, HexCoordinates>,
  week: number,
): Map<number, number> {
  const penalties = new Map<number, number>();
  for (const [id, center] of workplaces) {
    const resident = getResident(id);
    const home = homes.get(id)?.center;
    if (resident && home) {
      const reach = withSeat(
        id,
        getReach({ age: getAge(resident, week), home }, bikeWorkshops),
      );
      const penalty = getCommutePenalty(home, center, reach);
      if (penalty > 0) {
        penalties.set(id, penalty);
      }
    }
  }
  return penalties;
}

// the residents of the roster as the satisfaction rules see them
// (`commutes`: the points lost for the way to work per resident ID)
export function getSatisfactionResidents(
  week: number,
  commutes: Map<number, number> = new Map(),
) {
  const turbines = getTurbineCenters();
  const ages = getAges(roster, week);
  return roster.order.map((slot) => {
    const id = roster.ids[slot];
    const parentIds = [roster.parentsA[slot], roster.parentsB[slot]].filter(
      Boolean,
    );
    const age = ages[slot];
    return {
      noisePenalty: getHomeNoisePenalty(homes.get(id), turbines),
      conditionPenalty: getHomeConditionPenalty(homes.get(id)),
      commutePenalty: commutes.get(roster.ids[slot]) ?? 0,
      id,
      parentIds,
      stage: getLifeStage(age),
      schoolStatus: getSchoolStatusOf(
        age,
        roster.places.schoolSites[slot] !== 0,
        () => roster.places.waitWeeks[slot] !== 0,
      ),
      classSize: getClassSizeOf(slot),
      bikeSchool: bikeStudentIds.has(id),
      leisure: hasLeisureFactor(age) ? leisureAccess.has(id) : undefined,
      leisureTime: Math.max(0, roster.places.leisureTimes[slot]),
      groceries: groceryAccess.has(id),
      care: careNeeders.has(id) ? careReceivers.has(id) : undefined,
    };
  });
}

// the IDs of the adults who work in the given week, without the parents who
// stay at home (only among the given residents if `ids` is given)
export function getWorkerIds(week: number, ids?: Iterable<number>): number[] {
  return getWorkingResidentIds(roster, week, ids).filter(
    (id) => !parentsAtHome.has(id),
  );
}

// the parents who stay at home with their small children, decided from the
// children who were looked after in the previous week (only from the week
// after the city first had PARENTS_AT_HOME_FROM residents)
function decideParentsAtHome(week: number) {
  if (!settlementReached) {
    parentsAtHome = new Set();
    return;
  }
  const ageOf = new Map(
    roster.residents.map((resident) => [resident.id, getAge(resident, week)]),
  );
  parentsAtHome = getParentsAtHome(
    roster.residents
      .filter(({ id }) => ageOf.get(id)! <= 5)
      .map(({ id, birthDate, parentIds }) => ({
        id,
        birthDate,
        age: ageOf.get(id)!,
        parentIds,
      })),
    ageOf,
    daycareReceivers,
  );
}

// the weekly food demand by life stage of the roster in the week
export function getFoodDemandRows(week: number) {
  return getFoodDemandByStage(roster, week);
}

// the number of Resident objects created so far (the weekly phases read the
// columns and create none for residents without an event)
export function countResidentObjects(): number {
  return roster.created;
}

// whoever turns 18 with the week that starts leaves school with the
// qualification their school weeks earned (the place is released by the
// enrollment update, as they are no longer of school age)
function graduate(birthdays: number[], week: number) {
  const now = getAges(roster, week);
  const before = getAges(roster, week - 1);
  for (const slot of birthdays) {
    if (now[slot] >= ADULT_AGE && before[slot] < ADULT_AGE) {
      updateResident(roster, roster.ids[slot], {
        qualification: getQualification(roster.schoolWeeks[slot]),
      });
    }
  }
}

// A resident who reaches an age of HOBBY_THRESHOLDS with the week that starts
// draws the hobby again (reproducible per resident ID and threshold) from the
// hobbies that fit the age and the buildings that stand; the sites of the old
// hobby are dropped.
function redrawHobbies(
  birthdays: number[],
  week: number,
  hasBuilding: (type: BuildingType) => boolean,
) {
  const ages = getAges(roster, week);
  for (const slot of birthdays) {
    const id = roster.ids[slot];
    const age = ages[slot];
    if (!HOBBY_THRESHOLDS.includes(age)) {
      continue;
    }
    const hobby = pickHobby(drawForBirthday(roster, id, age), hasBuilding, age);
    if (hobby === getHobbyAt(roster, slot)) {
      continue;
    }
    for (const sites of [
      leisureState.gardens,
      leisureState.arcades,
      leisureState.cinemas,
      leisureState.sportsFields,
      leisureState.stages,
      leisureState.halls,
      leisureState.theaters,
      leisureState.musicSchools,
      leisureState.clubs,
      leisureState.matches,
      leisureState.concerts,
    ]) {
      sites.delete(id);
    }
    updateResident(roster, id, { hobby });
  }
}

// Residents who die of old age leave, then whoever turns 18 with the week that
// starts graduates and whoever reaches a hobby threshold draws a new hobby.
// Returns the labor of the week (the adults without the parents at home), the
// parents at home and the food demand; life stages count by the age in the
// week that starts.
export function ageResidents(
  week: number,
  hasBuilding: (type: BuildingType) => boolean = () => false,
): {
  adults: number;
  atHome: number;
  foodDemand: number;
} {
  const dead = getDeaths(roster, week);
  removeResidents(roster, dead);
  population -= dead.length;
  changes = { births: 0, newcomers: 0, deaths: dead.length, leavers: 0 };
  updateHomes(week);
  const stageWeek = week + 1;
  // who has a birthday with the week that starts, known from the age table
  const birthdays = getBirthdaySlots(roster, stageWeek);
  graduate(birthdays, stageWeek);
  redrawHobbies(birthdays, stageWeek, hasBuilding);
  populationVersion++;
  decideParentsAtHome(week);
  const adults = getWorkingResidentIds(roster, stageWeek).length;
  const workers = getWorkerIds(stageWeek).length;
  return {
    adults: workers,
    atHome: adults - workers,
    foodDemand: getFoodDemand(roster, stageWeek),
  };
}

// Adds the places of the growth step to the roster: each becomes a child with
// probability BIRTH_SHARE if a home is eligible (at most one birth per home and
// tick), otherwise an adult newcomer. A child lives in the home of its parents.
function addGrowth(
  places: number,
  week: number,
  isTypeUnlocked: (type: BuildingType) => boolean,
) {
  // only homes with a free place can get a birth
  const households: Household<PlacedBuilding>[] = getPlacedBuildings()
    .filter(
      (placed) => countOccupantIds(homes, placed) < getPlacedResident(placed),
    )
    .map((home) => ({
      home,
      sequence: home.sequence,
      capacity: getPlacedResident(home),
      residents: getOccupants(home),
    }))
    .sort((a, b) => a.sequence - b.sequence);
  const householdOf = new Map(households.map((h) => [h.home, h]));
  const taken = new Set<PlacedBuilding>();
  let births = 0;
  for (let i = 0; i < places; i++) {
    const birth =
      random(roster) < BIRTH_SHARE
        ? findBirthHome(households, taken, week)
        : undefined;
    if (!birth) {
      addResident(roster, week, [], isTypeUnlocked);
      continue;
    }
    const child = addResident(roster, week, birth.parentIds, isTypeUnlocked);
    homes.set(child.id, birth.home);
    householdOf.get(birth.home)!.residents.push(child);
    taken.add(birth.home);
    births++;
  }
  return births;
}

// Feeds the residents: on hunger the stock is eaten up and the newest
// residents leave (no growth), otherwise the population grows by the possible
// growth that the food allows. New residents work from next week on; growth
// looks at the food before capping, the food above the capacity is lost.
// Returns the food stock left and the labor left after leavers.
export function feedResidents(
  input: {
    availableFood: number;
    foodDemand: number;
    possibleGrowth: number;
    foodCapacity: number;
    labor: number;
  },
  week: number,
  isTypeUnlocked: (type: BuildingType) => boolean,
): { food: number; labor: number } {
  const { availableFood, foodDemand, possibleGrowth, foodCapacity } = input;
  const stageWeek = week + 1;
  let { labor } = input;
  let food: number;
  if (availableFood < foodDemand) {
    food = 0;
    const leavers = getLeavers(roster, stageWeek, availableFood);
    removeResidents(roster, leavers);
    population = roster.order.length;
    changes.leavers = leavers.length;
    labor = Math.min(labor, getWorkerIds(stageWeek).length);
  } else {
    const leftFood = availableFood - foodDemand;
    const growth = Math.min(possibleGrowth, Math.floor(leftFood));
    population += growth;
    food = Math.min(leftFood, foodCapacity);
    changes.births = addGrowth(growth, stageWeek, isTypeUnlocked);
    changes.newcomers = growth - changes.births;
  }
  updateHomes(week);
  return { food, labor };
}

// the reach of a resident with the rail flag if they have a seat in a train
function withSeat(id: number, reach: number): number {
  return railSeated.has(id) ? withRail(reach) : reach;
}

const RAIL_LEISURE_TYPES: BuildingType[] = [
  "CommunityGarden",
  "Playground",
  "RetroArcade",
  "Cinema",
  "SportsField",
  "OpenAirStage",
  "ConcertHall",
  "Theater",
  "Club",
  "Stadium",
  "MusicSchool",
];

// Assigns the seats of the trains and staffs their drivers (see
// railAccess.ts) from the free labor and the energy that is left. The residents
// with a seat reach schools, leisure sites and food sources over the rails in
// this tick. Returns the drivers and the energy used.
export function staffRail(
  labor: number,
  energy: number,
  week: number,
  // the tile of the workplace of the week per working resident
  workplaces: Map<number, HexCoordinates> = new Map(),
): { drivers: number; energy: number } {
  const placed = getPlacedBuildings();
  const sites = (accepts: (type: BuildingType) => boolean): RailSite[] =>
    placed
      .filter(({ building }) => accepts(building.type))
      .sort((a, b) => a.sequence - b.sequence)
      .map((building) => ({ center: building.center, ...getShape(building) }));
  const targets = {
    school: sites(isSchool),
    work: [],
    leisure: sites((type) => RAIL_LEISURE_TYPES.includes(type)),
    shop: sites(isFoodSource),
  };
  const ages = getAges(roster, week);
  const candidates: RailCandidate[] = [];
  if (getRailNetworks().some((network) => getTrainCount(network) > 0)) {
    for (const slot of roster.order) {
      const id = roster.ids[slot];
      const home = homes.get(id)?.center;
      if (home) {
        const workTile = workplaces.get(id);
        candidates.push({
          id,
          age: ages[slot],
          home,
          reach: getReach({ age: ages[slot], home }, bikeWorkshops),
          targets,
          work: workTile && { center: workTile },
        });
      }
    }
  }
  const result = assignRail(candidates, labor, energy);
  passengerReports = result.reports;
  const changed =
    result.seated.size !== railSeated.size ||
    [...result.seated].some((id) => !railSeated.has(id));
  if (changed) {
    railSeated = result.seated;
    railVersion++;
    populationVersion++;
  }
  return { drivers: result.drivers, energy: result.energy };
}

// the passengers of the networks in the last weekly tick (not saved: nothing
// reads them before the next tick writes them)
let passengerReports: PassengerReport[] = [];

// the passengers of the last week of the network with the given track tile,
// undefined if it has no trains
export function getPassengerReportAt(
  tile: HexCoordinates,
): PassengerReport | undefined {
  return passengerReports.find(({ tiles }) => tiles.has(tileKey(tile)));
}

// the way to work of a resident with a workplace at `center`
export function getWayOf(
  id: number,
  center: HexCoordinates,
  week: number,
): WayToWork | undefined {
  const resident = getResident(id);
  const home = homes.get(id)?.center;
  if (!resident || !home) {
    return undefined;
  }
  const reach = withSeat(
    id,
    getReach({ age: getAge(resident, week), home }, bikeWorkshops),
  );
  return getWayToWork(home, center, reach);
}

// what the residents of a home reach over the rails: the places of every
// group in rail reach of the home (whatever the seats), and the residents with
// a seat in a train
export function getHomeRailReach(
  home: PlacedBuilding,
  residents: Resident[],
): { schools: number; leisure: number; shops: number; riders: number } {
  const count = (accepts: (type: BuildingType) => boolean) =>
    getPlacedBuildings().filter(
      (placed) =>
        accepts(placed.building.type) &&
        getRailDistance(home.center, placed.center, getShape(placed)) <
          Infinity,
    ).length;
  return {
    schools: count(isSchool),
    leisure: count((type) => RAIL_LEISURE_TYPES.includes(type)),
    shops: count(isFoodSource),
    riders: residents.filter(({ id }) => railSeated.has(id)).length,
  };
}

// the finished buildings (homes and others) within walking reach of one of the
// given station tiles, in placement order
export function getStationReachCenters(
  stations: HexCoordinates[],
): HexCoordinates[] {
  return getPlacedBuildings()
    .filter(
      (placed) =>
        !["Track", "RailBridge", "Forest", "River", "ClearedLand"].includes(
          placed.building.type,
        ) &&
        stations.some(
          (station) =>
            getReachDistance(station, placed.center, getShape(placed)) <=
            STATION_WALK,
        ),
    )
    .sort((a, b) => a.sequence - b.sequence)
    .map(({ center }) => center);
}

export function isSchool(type: BuildingType): boolean {
  return type === "School" || type === "LargeSchool";
}

// the staffing of a finished school in the last weekly tick
export type SchoolStaffing = {
  school: PlacedBuilding;
  workers: number; // teachers
  needed: number;
};

// the most teachers a placed school employs: its own, times the factor of its
// finished extensions (the campus with extra floors teaches three times as many)
function getMaxTeachers(school: PlacedBuilding): number {
  return (
    school.building.consumes.labor *
    getExtensionCapacityFactor(school.extensions, school.building.type)
  );
}

// Staffs the finished schools with teachers from the free labor (in placement
// order, as many as the children who count the school as their nearest need),
// updates who has a place and adds a week of school to everyone with a place.
// `week` is the week that starts. Returns the teachers in total and per school.
export function staffSchools(
  labor: number,
  week: number,
): { teachers: number; staffing: SchoolStaffing[] } {
  const ages = getAges(roster, week);
  const children: SchoolChild[] = [];
  for (const slot of roster.order) {
    const age = ages[slot];
    if (isSchoolAge(age)) {
      const id = roster.ids[slot];
      const home = homes.get(id)?.center;
      children.push({
        id,
        home,
        reach: withSeat(id, getReach({ age, home }, bikeWorkshops)),
      });
    }
  }
  const schools = getPlacedBuildings()
    .filter(({ building }) => isSchool(building.type))
    .sort((a, b) => a.sequence - b.sequence)
    .map(
      (school): SchoolSite<PlacedBuilding> => ({
        school,
        center: school.center,
        sequence: school.sequence,
        places: 0,
        maxPlaces: scalePlaces(
          getPlaces(getClasses(getMaxTeachers(school))),
          getConditionFactor(school),
        ),
        ...getShape(school),
      }),
    );
  const reachable = getReachableByChild(children, schools);
  // Children who first reach school age this week are not enrolled yet and
  // count at their nearest school; where they then take places away from
  // other schools' children, teachers are only hired the week after.
  const counts = countTeachingDemand(children, schools, enrollments, reachable);
  let teachers = 0;
  const staffing: SchoolStaffing[] = [];
  for (const site of schools) {
    const needed = getTeachersNeeded(
      counts.get(site.school) ?? 0,
      getMaxTeachers(site.school),
    );
    // teachers come in pairs: an odd free worker stays unused
    const workers = Math.min(needed, getClasses(labor - teachers) * 2);
    teachers += workers;
    site.places = scalePlaces(
      getPlaces(getClasses(workers)),
      getConditionFactor(site.school),
    );
    staffing.push({ school: site.school, workers, needed });
  }
  updateEnrollments(enrollments, children, schools, week, reachable);
  addSchoolWeeks(roster, enrollments.enrolled.keys());
  schoolReports = new Map();
  bikeStudentIds = new Set(
    children
      .filter(({ id, home }) =>
        isEnrolledByBike(enrollments, id, home, schools),
      )
      .map(({ id }) => id),
  );
  // indexes built once: the students and the waiting children per school
  const studentsOf = new Map<
    PlacedBuilding,
    { id: number; schoolWeeks: number }[]
  >();
  for (const [id, { school }] of enrollments.enrolled) {
    const student = {
      id,
      schoolWeeks: roster.schoolWeeks[findSlot(roster, id)],
    };
    const list = studentsOf.get(school);
    if (list) {
      list.push(student);
    } else {
      studentsOf.set(school, [student]);
    }
  }
  const waitingAt = new Map<PlacedBuilding, number>();
  for (const { id } of children) {
    const nearest = enrollments.waiting.has(id)
      ? reachable.get(id)![0]?.school
      : undefined;
    if (nearest) {
      waitingAt.set(nearest, (waitingAt.get(nearest) ?? 0) + 1);
    }
  }
  for (const [index, site] of schools.entries()) {
    const students = getGradeRows(studentsOf.get(site.school) ?? []);
    schoolReports.set(site.school, {
      teachers: staffing[index].workers,
      maxTeachers: getMaxTeachers(site.school),
      needed: staffing[index].needed,
      used: students.ids.length,
      places: site.places,
      classes: getClasses(staffing[index].workers),
      classSize: getClassSize(
        students.ids.length,
        getClasses(staffing[index].workers),
      ),
      waiting: waitingAt.get(site.school) ?? 0,
      grades: students.grades,
      // made on demand: the panel of one school asks, the tick does not
      get students() {
        return students.ids.flatMap((id) => {
          const resident = getResidentById(roster, id);
          return resident ? [resident] : [];
        });
      },
      byBike: students.ids.filter((id) => bikeStudentIds.has(id)).length,
    });
  }
  schoolGaps = { waiting: 0, withoutSchool: 0, homes: [] };
  const homesWithout = new Map<PlacedBuilding, number>();
  for (const { id } of children) {
    if (enrollments.enrolled.has(id)) continue;
    if (enrollments.waiting.has(id)) {
      schoolGaps.waiting++;
      continue;
    }
    schoolGaps.withoutSchool++;
    const home = homes.get(id);
    if (home) {
      homesWithout.set(home, (homesWithout.get(home) ?? 0) + 1);
    }
  }
  schoolGaps.homes = [...homesWithout.keys()]
    .sort((a, b) => a.sequence - b.sequence)
    .map((home) => ({
      center: { ...home.center },
      children: homesWithout.get(home)!,
    }));
  populationVersion++;
  return { teachers, staffing };
}

// the schools of the last weekly tick in placement order, with their reports
export function getSchoolReports(): {
  placed: PlacedBuilding;
  report: SchoolReport;
}[] {
  return [...schoolReports].map(([placed, report]) => ({ placed, report }));
}

// the children without a school place of the last weekly tick
export function getSchoolGaps(): SchoolGaps {
  return schoolGaps;
}

// the staffing of a finished supermarket in the last weekly tick
export type SupermarketStaffing = {
  supermarket: PlacedBuilding;
  workers: number;
  needed: number;
  customers: number;
};

// Staffs the finished supermarkets (older first) from the free labor: every
// housed resident without a farm or organic homestead in reach is a customer of
// the nearest supermarket in reach that has room (oldest resident first), and
// 100 customers need one worker. The customers a supermarket cannot serve
// have no local food this week. `week` is the current week.
export function staffSupermarkets(
  labor: number,
  week: number,
): { workers: number; staffing: SupermarketStaffing[] } {
  const supermarkets = getPlacedBuildings()
    .filter(({ building }) => building.type === "Supermarket")
    .sort((a, b) => a.sequence - b.sequence);
  const shapes = getPlacedBuildings()
    .filter(({ building }) => isFoodSource(building.type))
    .map((placed) => ({
      placed,
      type: placed.building.type,
      center: placed.center,
      ...getShape(placed),
    }));
  const producers = shapes.filter(({ type }) => type !== "Supermarket");
  // decided once per home and reach, not per resident
  const optionsOf = new Map<
    HexCoordinates,
    Map<number, PlacedBuilding[] | undefined>
  >();
  const getOptions = (home: HexCoordinates, reach: number) => {
    let byReach = optionsOf.get(home);
    if (!byReach) {
      byReach = new Map();
      optionsOf.set(home, byReach);
    }
    if (!byReach.has(reach)) {
      byReach.set(
        reach,
        hasFoodSource(home, producers, reach)
          ? undefined // supplied by a farm
          : shapes
              .filter(({ type }) => type === "Supermarket")
              .map((shape) => ({
                placed: shape.placed,
                distance: getAccessDistance(home, shape.center, shape, reach),
              }))
              .filter(({ distance }) => distance <= reach)
              .sort(
                (a, b) =>
                  a.distance - b.distance ||
                  a.placed.sequence - b.placed.sequence,
              )
              .map(({ placed }) => placed),
      );
    }
    return byReach.get(reach);
  };
  const customers: Customer<PlacedBuilding>[] = [];
  const {
    count,
    ids,
    homes: residentHomes,
    reaches,
  } = getLeisureResidents(week);
  for (let i = 0; i < count; i++) {
    const home = residentHomes[i];
    const options = home && getOptions(home, reaches[i]);
    if (options) {
      customers.push({ id: ids[i], options });
    }
  }
  const assigned = assignCustomers(customers, supermarkets, (supermarket) =>
    scalePlaces(SUPERMARKET_CUSTOMERS, getConditionFactor(supermarket)),
  );
  const served = new Set<number>();
  const unstaffed = new Set<number>();
  let used = 0;
  supermarketReports = new Map();
  const staffing: SupermarketStaffing[] = supermarkets.map((supermarket) => {
    const ids = assigned.get(supermarket)!;
    const maxWorkers = supermarket.building.consumes.labor;
    const needed = getSupermarketWorkersNeeded(ids.length, maxWorkers);
    const workers = Math.min(needed, labor - used);
    used += workers;
    const servedIds = getServedCustomers(ids, workers);
    for (const id of servedIds) {
      served.add(id);
    }
    for (const id of ids.slice(servedIds.length)) {
      unstaffed.add(id);
    }
    supermarketReports.set(supermarket, {
      customers: ids.length,
      served: servedIds.length,
      workers,
      needed,
      maxWorkers,
    });
    return { supermarket, workers, needed, customers: ids.length };
  });
  unservedCustomers = new Set(
    customers.map(({ id }) => id).filter((id) => !served.has(id)),
  );
  groceryReasons = new Map(
    customers
      .filter(({ id }) => !served.has(id))
      .map(({ id, options }): [number, GroceryReason] => [
        id,
        options.length === 0
          ? "noSource"
          : unstaffed.has(id)
            ? "unstaffed"
            : "full",
      ]),
  );
  return { workers: used, staffing };
}

// the staffing of a finished daycare in the last weekly tick
export type DaycareStaffing = {
  daycare: PlacedBuilding;
  workers: number;
  needed: number;
  children: number;
};

// Staffs the finished daycares (older first) from the free labor. The children
// aged 1 to 5 with a home keep their place while the daycare is within reach
// and has room, the others get one in the nearest daycare (oldest child
// first); 8 children need one worker. The reach is 8 steps, 16 if a parent has
// bike reach. With fewer workers the children with the longest-held place are
// looked after. The parents at home are decided at the start of the tick
// (`ageResidents`) from the children looked after here in the previous week.
// `week` is the current week.
export function staffDaycares(
  labor: number,
  week: number,
): { workers: number; staffing: DaycareStaffing[] } {
  const ageOf = new Map(
    roster.residents.map((resident) => [resident.id, getAge(resident, week)]),
  );
  settlementReached ||= roster.residents.length >= PARENTS_AT_HOME_FROM;
  const daycares = getPlacedBuildings()
    .filter(({ building }) => building.type === "Daycare")
    .sort((a, b) => a.sequence - b.sequence);
  const optionsOf = new Map<string, PlacedBuilding[]>();
  const children = roster.residents
    .filter(({ id }) => isDaycareAge(ageOf.get(id)!) && homes.has(id))
    .map(({ id, birthDate, parentIds }) => {
      const home = homes.get(id)!.center;
      // the parents who are still in the settlement ride from the home of the
      // family
      const bike = parentIds.some(
        (parent) =>
          ageOf.has(parent) &&
          getReach({ age: ageOf.get(parent)!, home }, bikeWorkshops) >
            WALK_REACH,
      );
      const key = `${home.q},${home.r},${bike}`;
      let options = optionsOf.get(key);
      if (!options) {
        const reach = bike ? BIKE_REACH : WALK_REACH;
        options = daycares
          .map((daycare) => ({
            daycare,
            distance: getReachDistance(home, daycare.center, getShape(daycare)),
          }))
          .filter(({ distance }) => distance <= reach)
          .sort(
            (a, b) =>
              a.distance - b.distance ||
              a.daycare.sequence - b.daycare.sequence,
          )
          .map(({ daycare }) => daycare);
        optionsOf.set(key, options);
      }
      return { id, birthDate, options };
    });
  const { assigned, places } = assignDaycarePlaces(
    children,
    daycarePlaces,
    daycares,
    week,
    (daycare) => scalePlaces(DAYCARE_CAPACITY, getConditionFactor(daycare)),
  );
  daycarePlaces = places;
  daycareReceivers = new Set();
  daycareReports = new Map();
  let used = 0;
  const staffing: DaycareStaffing[] = daycares.map((daycare) => {
    const ids = assigned.get(daycare)!;
    const needed = getDaycareWorkersNeeded(
      ids.length,
      daycare.building.consumes.labor,
    );
    const workers = Math.min(needed, labor - used);
    used += workers;
    const looked = getLookedAfter(ids, workers);
    for (const id of looked) {
      daycareReceivers.add(id);
    }
    daycareReports.set(daycare, {
      children: ids.length,
      lookedAfter: looked.length,
      workers,
      needed,
      maxWorkers: daycare.building.consumes.labor,
    });
    return { daycare, workers, needed, children: ids.length };
  });
  return { workers: used, staffing };
}

// what a finished daycare did in the last weekly tick
export function getDaycareReport(
  placed: PlacedBuilding,
): DaycareReport | undefined {
  return daycareReports.get(placed);
}

// whether the child is looked after in a daycare and whether the resident is
// the parent who stays at home, in the last weekly tick
export function getDaycareStatus(id: number): {
  lookedAfter: boolean;
  atHome: boolean;
} {
  return {
    lookedAfter: daycareReceivers.has(id),
    atHome: parentsAtHome.has(id),
  };
}

// the staffing of a finished care center in the last weekly tick
export type CareStaffing = {
  center: PlacedBuilding;
  workers: number;
  needed: number;
  residents: number;
};

// Staffs the finished care centers (older first) from the free labor: the
// residents who need care and have a home are assigned (oldest first) to the
// nearest care center within reach that has room, 5 residents need one worker.
// The reach is 8 steps, 16 with a bike workshop within 8 steps of the care
// center that was staffed in the previous week. With fewer workers the oldest
// residents are looked after. `week` is the current week.
export function staffCareCenters(
  labor: number,
  week: number,
): { workers: number; staffing: CareStaffing[] } {
  const centers = getPlacedBuildings()
    .filter(({ building }) => building.type === "CareCenter")
    .sort((a, b) => a.sequence - b.sequence);
  const reaches = new Map(
    centers.map((center) => [
      center,
      isNearWorkshop(center.center, bikeWorkshops) ? BIKE_REACH : WALK_REACH,
    ]),
  );
  const ages = getAges(roster, week);
  const needers = roster.order.filter((slot) =>
    needsCare(roster.seed, roster.ids[slot], ages[slot]),
  );
  careNeeders = new Set(needers.map((slot) => roster.ids[slot]));
  // decided once per home
  const optionsOf = new Map<HexCoordinates, PlacedBuilding[]>();
  const getOptions = (home: HexCoordinates) => {
    let options = optionsOf.get(home);
    if (!options) {
      options = centers
        .map((center) => ({
          center,
          distance: getReachDistance(home, center.center, getShape(center)),
        }))
        .filter(({ center, distance }) => distance <= reaches.get(center)!)
        .sort(
          (a, b) =>
            a.distance - b.distance || a.center.sequence - b.center.sequence,
        )
        .map(({ center }) => center);
      optionsOf.set(home, options);
    }
    return options;
  };
  const residents: Customer<PlacedBuilding>[] = needers
    .filter((slot) => homes.has(roster.ids[slot]))
    .sort(
      (a, b) =>
        roster.birthDates[a] - roster.birthDates[b] ||
        roster.ids[a] - roster.ids[b],
    )
    .map((slot) => ({
      id: roster.ids[slot],
      options: getOptions(homes.get(roster.ids[slot])!.center),
    }));
  const assigned = assignCustomers(residents, centers, (center) =>
    scalePlaces(CARE_CAPACITY, getConditionFactor(center)),
  );
  careReceivers = new Set();
  const placedIds = new Set<number>();
  careReports = new Map();
  let used = 0;
  const staffing: CareStaffing[] = centers.map((center) => {
    const ids = assigned.get(center)!;
    ids.forEach((id) => placedIds.add(id));
    const maxWorkers = center.building.consumes.labor;
    const needed = getCareWorkersNeeded(ids.length, maxWorkers);
    const workers = Math.min(needed, labor - used);
    used += workers;
    const caredIds = getCaredFor(ids, workers);
    for (const id of caredIds) {
      careReceivers.add(id);
    }
    careReports.set(center, {
      residents: ids.length,
      cared: caredIds.length,
      workers,
      needed,
      maxWorkers,
    });
    return { center, workers, needed, residents: ids.length };
  });
  careReasons = new Map(
    residents
      .filter(({ id }) => !careReceivers.has(id))
      .map(({ id, options }): [number, CareReason] => [
        id,
        options.length === 0
          ? "noCenter"
          : placedIds.has(id)
            ? "unstaffed"
            : "full",
      ]),
  );
  return { workers: used, staffing };
}

// the residents without care per reason, from the last weekly tick
export function getCareGaps(): CareGaps {
  const gaps: CareGaps = { noCenter: 0, full: 0, unstaffed: 0 };
  for (const reason of careReasons.values()) {
    gaps[reason]++;
  }
  return gaps;
}

// what a finished care center did in the last weekly tick
export function getCareReport(placed: PlacedBuilding): CareReport | undefined {
  return careReports.get(placed);
}

// whether the resident needs care and gets it in the last weekly tick
export function getCareStatus(id: number): { needed: boolean; cared: boolean } {
  return { needed: careNeeders.has(id), cared: careReceivers.has(id) };
}

// the residents with their bike reach; the staffed bike workshops of the last
// leisure update count
// built once per state of the residents, homes, workshops and week
let leisureCache:
  | {
      week: number;
      network: string;
      workshops: HexCoordinates[];
      roster: Roster;
      rosterVersion: number;
      homes: (PlacedBuilding | undefined)[];
      list: LeisureColumns;
    }
  | undefined;
let leisureBuilds = 0;

// how often the resident data was built (for tests)
export function getLeisureResidentBuilds(): number {
  return leisureBuilds;
}

// the residents in the order of the roster as columns (no object per resident)
function getLeisureResidents(week: number): LeisureColumns {
  const placedHomes = roster.order.map((slot) => homes.get(roster.ids[slot]));
  const cache = leisureCache;
  // the seats in the trains change the reach like the network does
  const network = `${getNetworkVersion()}/${railVersion}`;
  // every change of a slot raises the version of the roster
  if (
    cache?.week === week &&
    cache.network === network &&
    cache.workshops === bikeWorkshops &&
    cache.roster === roster &&
    cache.rosterVersion === roster.version &&
    placedHomes.every((home, i) => home === cache.homes[i])
  ) {
    return cache.list;
  }
  leisureBuilds++;
  const ages = getAges(roster, week);
  // whether a home is near a staffed workshop, decided once per home
  const bikeHomes = new Map<HexCoordinates, boolean>();
  const count = roster.order.length;
  const list = {
    count,
    ids: new Int32Array(count),
    hobbies: new Array<Hobby>(count),
    ages: new Uint16Array(count),
    homes: new Array<HexCoordinates | undefined>(count),
    reaches: new Uint8Array(count),
    demands: new Float64Array(count).fill(1),
  };
  roster.order.forEach((slot, i) => {
    const age = ages[slot];
    const home = placedHomes[i]?.center;
    let near = home !== undefined ? bikeHomes.get(home) : false;
    if (near === undefined) {
      near = isNearWorkshop(home!, bikeWorkshops);
      bikeHomes.set(home!, near);
    }
    list.ids[i] = roster.ids[slot];
    list.hobbies[i] = getHobbyAt(roster, slot);
    list.ages[i] = age;
    list.homes[i] = home;
    list.reaches[i] = withSeat(roster.ids[slot], getReachNear(age, near));
  });
  leisureCache = {
    week,
    network,
    workshops: bikeWorkshops,
    roster,
    rosterVersion: roster.version,
    homes: placedHomes,
    list,
  };
  return list;
}

// a cinema is not needed (and uses neither worker nor energy) as long as no
// housed resident who goes to the cinema lives within reach of it
export function isIdleCinema(placed: PlacedBuilding, week: number): boolean {
  return (
    placed.building.type === "Cinema" &&
    !hasNeighbor(week, placed, isCinemaGoer)
  );
}

// whether a resident who passes `wants` lives within reach of the building
function hasNeighbor(
  week: number,
  placed: PlacedBuilding,
  wants: (hobby: Hobby, age: number) => boolean,
): boolean {
  const { count, hobbies, ages, homes, reaches } = getLeisureResidents(week);
  const shape = getShape(placed);
  for (let i = 0; i < count; i++) {
    if (
      wants(hobbies[i], ages[i]) &&
      isInNeighborhood(homes[i], placed.center, reaches[i], shape)
    ) {
      return true;
    }
  }
  return false;
}

// a bike workshop is not needed (and takes no worker) as long as no resident
// who can bike lives in its neighborhood
export function isIdleBikeWorkshop(
  placed: PlacedBuilding,
  week: number,
): boolean {
  return (
    placed.building.type === "BikeWorkshop" &&
    !hasBikeCustomerIn(placed.center, getLeisureResidents(week))
  );
}

// whether a resident of the neighborhood of the theater would watch its plays
// or of the music school would learn an instrument there
export function hasAudience(placed: PlacedBuilding, week: number): boolean {
  const residents = getLeisureResidents(week);
  const shape = getShape(placed);
  return placed.building.type === "MusicSchool"
    ? hasMusicSchoolAudience(placed.center, residents, shape)
    : hasTheaterAudience(placed.center, residents, shape);
}

// whether a building is a venue (open-air stage, concert hall or club)
export function isVenue(
  type: BuildingType,
): type is "OpenAirStage" | "ConcertHall" | "Club" | "Stadium" {
  return (
    type === "OpenAirStage" ||
    type === "ConcertHall" ||
    type === "Club" ||
    type === "Stadium"
  );
}

// a music venue is not needed (and uses neither workers nor energy) as long as
// no housed resident who wants it lives in its neighborhood
export function isIdleVenue(placed: PlacedBuilding, week: number): boolean {
  const { type } = placed.building;
  return (
    isVenue(type) &&
    !hasNeighbor(week, placed, (hobby, age) => wantsVenueOf(hobby, age, type))
  );
}

// who has access to a leisure offer matching their hobby; evaluated once per
// weekly tick, after the productions: only running cinemas and music venues
// and fully staffed theaters count
export function updateLeisureAccess(
  week: number,
  isRunning: (site: PlacedBuilding) => boolean,
  isTheaterStaffed: (theater: PlacedBuilding) => boolean,
  workShare = 0, // share of the week adults worked in the last completed tick
) {
  const sitesOf = (
    type: BuildingType,
    isOpen: (placed: PlacedBuilding) => boolean = () => true,
  ) =>
    getPlacedBuildings()
      .filter(({ building }) => building.type === type)
      .filter(isOpen)
      .sort((a, b) => a.sequence - b.sequence)
      .map(
        (garden): GardenSite<PlacedBuilding> => ({
          garden,
          center: garden.center,
          sequence: garden.sequence,
          condition: getConditionFactor(garden),
          ...getShape(garden),
        }),
      );
  leisureWeek = week;
  // the workshops staffed this week extend the reach of their neighborhood
  bikeWorkshops = sitesOf("BikeWorkshop", isRunning).map(
    ({ center }) => center,
  );
  // the demand of a resident is their remaining time (see satisfaction.ts)
  const satisfactionResidents = getSatisfactionResidents(week);
  const familyIndex = buildFamilyIndex(satisfactionResidents);
  // (the residents of the columns are in the order of the roster, like these)
  const leisureResidents = getLeisureResidents(week);
  const demands = leisureResidents.demands as Float64Array;
  satisfactionResidents.forEach((resident, i) => {
    demands[i] = Math.max(
      0,
      getRemainingTime(
        resident,
        { ecology: 0, workShare, foodFactor: 0 },
        (familyIndex.childrenOf.get(resident.id)?.length ?? 0) > 0,
      ) ?? 0,
    );
  });
  foodSources = getPlacedBuildings()
    .filter(({ building }) => isFoodSource(building.type))
    .sort((a, b) => a.sequence - b.sequence)
    .map((placed) => ({
      type: placed.building.type,
      center: placed.center,
      ...getShape(placed),
    }));
  groceryAccess = new Set();
  for (let i = 0; i < leisureResidents.count; i++) {
    const id = leisureResidents.ids[i];
    if (
      hasFoodSource(
        leisureResidents.homes[i],
        foodSources,
        leisureResidents.reaches[i],
      ) &&
      !unservedCustomers.has(id)
    ) {
      groceryAccess.add(id);
    }
  }
  const received = updateLeisure(
    leisureState,
    leisureResidents,
    sitesOf("CommunityGarden"),
    getForestDistance,
    sitesOf("Playground"),
    sitesOf("RetroArcade"),
    sitesOf("Cinema", isRunning),
    sitesOf("SportsField"),
    sitesOf("OpenAirStage", isRunning),
    sitesOf("ConcertHall", isRunning),
    sitesOf("Theater", isTheaterStaffed),
    sitesOf("Club", isRunning),
    sitesOf("Stadium").map((site) => ({
      ...site,
      running: isRunning(site.garden),
    })),
    week,
    sitesOf("Theater", (placed) => !isTheaterStaffed(placed)),
    sitesOf("MusicSchool", isTheaterStaffed),
    sitesOf("MusicSchool", (placed) => !isTheaterStaffed(placed)),
  );
  leisureTimes.clear();
  for (const [id, time] of received) {
    leisureTimes.set(id, time);
  }
  leisureAccess = new Set(received.keys());
  populationVersion++;
}

// what the residents of a home reach in the neighborhood, as of the last
// weekly tick (the data of the satisfaction panel)
export type NeighborhoodReport = {
  // bike: a resident of the home has bike reach
  food: { type: BuildingType; distance: number; bike: boolean } | undefined;
  // the residents with local food; `unstaffed` of those without lack the
  // workers of a supermarket in reach
  groceries: { supplied: number; total: number; unstaffed: number };
  // the residents who need care and those who get it
  care: { needed: number; cared: number };
  // the children aged 1 to 5 and those with a daycare place
  daycare: { small: number; placed: number };
  // bike: at least one resident with access has bike reach
  leisure: { access: number; total: number; bike: boolean }; // residents the factor applies to
  school: { enrolled: number; total: number }; // residents of school age
};

export function getNeighborhoodReport(
  home: PlacedBuilding,
): NeighborhoodReport {
  const occupants = getOccupants(home);
  const ages = occupants.map((resident) => ({
    id: resident.id,
    age: getAge(resident, leisureWeek),
  }));
  const leisure = ages.filter(({ age }) => hasLeisureFactor(age));
  const school = ages.filter(({ age }) => isSchoolAge(age));
  const small = ages.filter(({ age }) => isDaycareAge(age));
  const hasBike = ({ age }: { age: number }) =>
    getReach({ age, home: home.center }, bikeWorkshops) > WALK_REACH;
  const reach = Math.max(
    getReach({ age: 0, home: home.center }, []),
    ...ages.map(({ age }) =>
      getReach({ age, home: home.center }, bikeWorkshops),
    ),
  );
  const nearest = getNearestFoodSource(home.center, foodSources, reach);
  const withAccess = leisure.filter(({ id }) => leisureAccess.has(id));
  return {
    food: nearest && { ...nearest, bike: ages.some(hasBike) },
    groceries: {
      supplied: ages.filter(({ id }) => groceryAccess.has(id)).length,
      total: ages.length,
      unstaffed: ages.filter(({ id }) => groceryReasons.get(id) === "unstaffed")
        .length,
    },
    care: {
      needed: ages.filter(({ id }) => careNeeders.has(id)).length,
      cared: ages.filter(({ id }) => careReceivers.has(id)).length,
    },
    daycare: {
      small: small.length,
      placed: small.filter(({ id }) => daycareReceivers.has(id)).length,
    },
    leisure: {
      access: withAccess.length,
      total: leisure.length,
      bike: withAccess.some(hasBike),
    },
    school: {
      enrolled: school.filter(({ id }) => enrollments.enrolled.has(id)).length,
      total: school.length,
    },
  };
}

// what a finished supermarket (or the one of a ground floor) did in the last
// weekly tick
export function getSupermarketReport(
  placed: PlacedBuilding,
): SupermarketReport | undefined {
  return supermarketReports.get(placed);
}

// the residents without local food per reason, from the last weekly tick
export function getGroceryGaps(): GroceryGaps {
  const gaps: GroceryGaps = { noSource: 0, full: 0, unstaffed: 0 };
  for (const reason of groceryReasons.values()) {
    gaps[reason]++;
  }
  return gaps;
}

// what every leisure offer and site did in the last weekly tick
export function getLeisureReport(): LeisureReport<PlacedBuilding> {
  return leisureState.report;
}

// the residents with bike reach (see mobility.ts: aged 10-74, home within the
// neighborhood of a staffed bike workshop), from the last weekly tick; the view
// shows them cycling to their destinations
// (only among the given residents if `ids` is given)
export function getBikeResidents(ids?: Iterable<number>): Set<number> {
  if (ids) {
    return new Set(
      [...ids].filter((id) => {
        const resident = getResident(id);
        const home = homes.get(id);
        return (
          resident !== undefined &&
          getReach(
            { age: getAge(resident, leisureWeek), home: home?.center },
            bikeWorkshops,
          ) > WALK_REACH
        );
      }),
    );
  }
  const { count, ids: residentIds, reaches } = getLeisureResidents(leisureWeek);
  const bikers = new Set<number>();
  for (let i = 0; i < count; i++) {
    if (getBaseReach(reaches[i]) > WALK_REACH) {
      bikers.add(residentIds[i]);
    }
  }
  return bikers;
}

// the residents with a seat in a train this week; the view shows them riding
// (only among the given residents if `ids` is given)
export function getRailRiders(ids: Iterable<number>): Set<number> {
  return new Set([...ids].filter((id) => railSeated.has(id)));
}

// the center of the site every resident with leisure access visits (resident
// ID -> community garden, playground, retro arcade or sports field), from the last weekly tick
// A facility in the ground floor of a house also carries its type, because
// several facilities of one high-rise share the center.
// (only of the given residents if `ids` is given)
export function getLeisureAssignments(
  ids?: Iterable<number>,
): Map<number, HexCoordinates & { facility?: BuildingType }> {
  const assignments = new Map<
    number,
    HexCoordinates & { facility?: BuildingType }
  >();
  const wanted = ids && new Set(ids);
  for (const sites of [
    leisureState.cinemas,
    leisureState.stages,
    leisureState.halls,
    leisureState.clubs,
    // the audience of the event of the week (access outlasts the event)
    getStadiumEvent(leisureWeek) === "match"
      ? leisureState.matches
      : leisureState.concerts,
    leisureState.theaters,
    leisureState.musicSchools,
    leisureState.sportsFields,
    leisureState.arcades,
    leisureState.playgrounds,
    leisureState.gardens,
  ]) {
    // the sites of the wanted residents only, looked up by ID
    const entries: Iterable<[number, PlacedBuilding]> = wanted
      ? [...wanted].flatMap((id) => {
          const site = sites.get(id);
          return site ? [[id, site] as [number, PlacedBuilding]] : [];
        })
      : sites;
    for (const [id, { center, facilityOf, building }] of entries) {
      assignments.set(
        id,
        facilityOf ? { ...center, facility: building.type } : center,
      );
    }
  }
  return assignments;
}
