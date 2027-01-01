import { getArea, type Area } from "../engine/areas";
import {
  clearTile,
  completeSites,
  getBuilding,
  getPlacedBuilding,
  getPlacedBuildings,
  getPlacedResident,
  getBoardVersion,
  isStanding,
  getConstructionSites,
  getExtensionTypes,
  getExtensionSites,
  getHostSites,
  getUsedFacilityTiles,
  removeExtensionSite,
  removeFinishedExtension,
  getSiteQueue,
  placeExtension,
  workOnSite,
  getBuildingFootprint,
  getPlacedFootprint,
  GRID_RADIUS,
  exportEcologyBaseline,
  getEcologyTotals,
  restoreEcologyBaseline,
  takeEcologyChanges,
  isOnBoard,
  isUnderConstruction,
  placeBuilding,
  expandBoardIfNeeded,
  regrowClearedLand,
  setBuilding,
  type HexCoordinates,
  type Orientation,
  type PlacedBuilding,
} from "../engine/board";
import {
  getDemolitionMaterial,
  getExtensionDemolitionMaterial,
} from "../engine/demolitionMaterial";
import { isBridgeSite } from "../engine/edgeNetwork";
import {
  check,
  decodeColumn,
  decodeInts,
  encodeColumn,
  encodeFloats,
  encodeInts,
  isInteger,
  isNumber,
  zip,
} from "../engine/saveData";
import {
  EXTENSION_OF_BUILDING,
  getExtensionCost,
  getExtensionRequiredResources,
  getFieldCount,
  getExtensionDroughtFactor,
  getFieldIndex,
  GROUND_FLOOR_LIMIT,
  hasGroundFloorRoom,
  isGroundFloorExtension,
  type ExtensionType,
} from "../engine/extensions";
import { getWingIndex } from "../engine/wings";
import { maintainBuildings } from "../engine/maintenance";
import {
  BuildingDefinition,
  LARGE_WIND_TURBINE_MIN_DISTANCE,
  OFFSHORE_WIND_TURBINE_MIN_DISTANCE,
  type Building,
  type BuildingType,
} from "../engine/gameDefinitions";
import {
  addResources,
  emptyResources,
  hasEnoughResources,
  snapResources,
  subtractResources,
  type Resources,
} from "../engine/resources";
import {
  INITIAL_ACHIEVED,
  getNewlyUnlocked,
  CITY_SIZES,
  getCitySizeLevel,
  getNewCitySizes,
  getProducedResources,
  type CitySize,
  isAudienceMet,
  isUnlocked,
  type Resource,
} from "../engine/achievements";
import type { HomeEnergyReport } from "../engine/homeEnergy";
import { getPowerNetworks } from "../engine/powerNetwork";
import { getPowerSigns } from "../engine/powerSigns";
import {
  getEnergyReason,
  getNetworkListing,
  summarizeNetwork,
  type EnergyReason,
  type NetworkListing,
  type NetworkSummary,
} from "../engine/networkEnergy";
import type { LeisureOfferId, OfferReport } from "../population/leisure";
import type { Hobby, Resident } from "../population/residents";
import { getFamily } from "../population/families";
import type { LifeStage } from "../population/lifeStages";
import {
  ageResidents,
  countOccupants,
  feedResidents,
  getBikeResidents,
  getRailRiders,
  getHome as getHomeOf,
  getResident as getResidentOf,
  getHomeTiles,
  getLeisureAssignments,
  getPopulation,
  getPopulationVersion,
  getSchoolPlaces,
  getPopulationChanges,
  getResidentSchoolStatus as getSchoolStatusOf,
  getCareGaps,
  getCareReport as getCareReportOf,
  getCareStatus as getCareStatusOf,
  staffCareCenters,
  staffDaycares,
  getDaycareStatus as getDaycareStatusOf,
  getDaycareReport as getDaycareReportOf,
  getPopulationProfile,
  getFoodDemandRows,
  getResidents,
  getCommutePenalties,
  getWayOf,
  getSatisfactionResidents,
  getTurbineCenters,
  getLeisureReport,
  getGroceryGaps,
  getSupermarketReport as getSupermarketReportOf,
  getSchoolGaps,
  getSchoolReport as getSchoolReportOf,
  getSchoolReports,
  getWorkerIds as getPopulationWorkerIds,
  hasAudience,
  isIdleBikeWorkshop,
  isIdleCinema,
  isIdleVenue,
  isSchool,
  isVenue,
  setPopulation as setPopulationOf,
  setResidentBirthDate,
  setResidentHobby,
  setResidentParents,
  staffSchools,
  staffRail,
  staffSupermarkets,
  startPopulation,
  updateHomes,
  updateLeisureAccess,
  type CareGaps,
  type CareReport,
  type DaycareReport,
  type GroceryGaps,
  type SchoolGaps,
  type PopulationChanges,
  type SchoolReport,
  type SupermarketReport,
} from "../population/populationTick";
import { sumCommutePenalties, type WayToWork } from "../population/commute";
import { getWorkNoise, getWorkNoisePenalty } from "../population/noise";
import {
  applyEnergy,
  construct,
  deliver,
  distributeEnergy as distributeEnergyOf,
  getBuilders,
  getEnergyFigures,
  getEnergyStorage,
  getHomeReport,
  getUnpowered,
  getNetworkEnergyReports,
  type NetworkEnergyReport,
  getMaterial,
  getEnergyReport,
  getReport,
  getMaterialStorages,
  getSitesWaitingForWood,
  getSiteProgress,
  getWaterFigures,
  getWorkforce,
  getWorkSlots,
  capVerticalDemand,
  getMissingFood,
  planVerticalFarms,
  produceFood,
  reportStaffing,
  runProduction,
  runRemainingProductions,
  runSawmills,
  runSettlersCamps,
  runWater,
  runWoodcutters,
  setWorkforce,
  staffTheaters,
  startWeek,
  type MissingResource,
  type BuildingReport,
  type BuildingStatus,
  type ConstructionStatus,
  type EnergyDistribution,
  type EnergyWeekReport,
  type PopulationView,
  type Workforce,
} from "../engine/productionTick";
import {
  DEFAULT_STAFFING_ORDER,
  getPlaceOf,
  getPlacesInUse,
  getPlaceTypes,
  isDefaultOrder,
  moveDown,
  moveToTop,
  moveUp,
  type InUse,
  type StaffingPlace,
} from "../engine/staffingOrder";
import {
  arriveTrips,
  deliverOrders,
  getDepotReport,
  getDepotSources,
  getNextDelivery,
  getTransportTotals,
  getTrips,
  isWaitingForCarriers,
  startTrips,
  type DepotReport,
  type NextDelivery,
  type TransportTotals,
} from "../engine/orders";
import {
  calculateSatisfaction,
  getFoodFactor,
  getWorkEfficiency,
  type FactorReport,
  type SatisfactionReport,
} from "../population/satisfaction";
import { MAX_LIFE_AGE } from "../population/lifeStages";
import {
  buildEcologyReport,
  buildFoodReport,
  type ConstructionWeekReport,
  type EcologyReport,
  type FoodProduction,
  type FoodReport,
} from "./weekReports";
import { birthTime } from "../engine/calendar";
import { assignWorkplaces, type WorkSlot } from "../engine/tasks";
import { getAge } from "../population/ages";
import { getReachDistance } from "../population/reach";
import type { SchoolStatus } from "../population/schools";
import {
  assignHarvestTiles,
  countMatureStands,
  hasYard,
  YARD_CAPACITY,
} from "../engine/woodcutter";
import {
  getMatureStands,
  getStandState,
  getStandsVersion,
} from "../engine/forestStands";
import {
  getHarvestWeatherFactor,
  getWeather,
  isDrought,
  isFrost,
  type Weather,
} from "../engine/weather";
import { DIRECTIONS, hexDistance } from "../engine/hexGeometry";
import {
  addToStocks,
  getFoodCapacity,
  getStock,
  getTotalStock,
  ORDER_MATERIALS,
  relocateStock,
  STOCK_MATERIALS,
  takeInOrder,
  trimStocks,
} from "../engine/stocks";

export {
  getEnergyStorage,
  getWaterFigures,
  getWorkSlots,
  toWorkSlot,
  type BuildingReport,
  type BuildingStatus,
  type EnergyDistribution,
  type EnergySources,
  type EnergyWeekReport,
  type Workforce,
} from "../engine/productionTick";

import { hasStadiumAudience } from "../population/stadium";

// drawn once at game start; the weather of a week is derived from it
let weatherSeed = Math.floor(Math.random() * 2 ** 32);

export const INITIAL_RESOURCES: Resources = {
  ...emptyResources,
  wood: 0,
  food: 0,
};
let currentResources: Resources = { ...INITIAL_RESOURCES };
export {
  INITIAL_POPULATION,
  type SchoolReport,
} from "../population/populationTick";
// the population is drawn after the weather seed
startPopulation(Math.floor(Math.random() * 2 ** 32), 0);
// the resources the settlement has achieved; permanent for the game
const achieved = new Set<Resource>(INITIAL_ACHIEVED);
// whether the city once had an audience for the stadium; permanent
let audienceReached = false;
// index in CITY_SIZES of the largest size the city reached; never falls
let citySizeLevel = 0;
// set by unlockAll: sizes still rise but are not announced
let sizeAnnouncementsOff = false;

// whether new residents may draw a hobby that needs this building type: a
// finished building of the type stands on the board (no construction site)
// (the set of finished types is computed once per board version)
let finishedTypes: { version: number; types: Set<BuildingType> } | undefined;
export function hasFinishedBuilding(type: BuildingType): boolean {
  const version = getBoardVersion();
  if (finishedTypes?.version !== version) {
    finishedTypes = {
      version,
      types: new Set(getPlacedBuildings().map(({ building }) => building.type)),
    };
  }
  return finishedTypes.types.has(type);
}

// adds what the finished buildings produce; called before anything reads or
// replaces buildings, so a demolished producer has been counted already
function updateAchievements() {
  audienceReached ||= hasStadiumAudience(getResidents());
  const population = getPopulation();
  if (!sizeAnnouncementsOff) {
    for (const size of getNewCitySizes(population, citySizeLevel)) {
      sizeAnnouncements.push({ size });
    }
  }
  citySizeLevel = Math.max(citySizeLevel, getCitySizeLevel(population));
  for (const { building } of getPlacedBuildings()) {
    for (const resource of getProducedResources(building.type)) {
      if (!achieved.has(resource)) {
        achieved.add(resource);
        const unlocked = getNewlyUnlocked(resource, achieved, audienceReached);
        // the others are announced only if they unlock something
        if (
          ALWAYS_ANNOUNCED.includes(resource) ||
          (ANNOUNCED_RESOURCES.includes(resource) && unlocked.length > 0)
        ) {
          announcements.push({ resource, building: building.type, unlocked });
        }
      }
    }
  }
}

// achievements that are announced, in the order of their announcement
const ANNOUNCED_RESOURCES: Resource[] = [
  "energy",
  "planks",
  "water",
  "stone",
  "concrete",
  "hydrogen",
  "steel",
];
// announced even if they unlock nothing
const ALWAYS_ANNOUNCED: Resource[] = ["energy", "planks"];
export type ResourceAnnouncement = {
  resource: Resource;
  building: BuildingType; // the finished building that produced it first
  unlocked: BuildingType[]; // the building types it unlocked
};
export type SizeAnnouncement = { size: CitySize }; // unlocks nothing
export type Announcement = ResourceAnnouncement | SizeAnnouncement;
let announcements: ResourceAnnouncement[] = [];
let sizeAnnouncements: SizeAnnouncement[] = [];

// the achievements reached since the last call, each only once: resources
// first, then the city sizes, smallest first
export function takeAnnouncements(): Announcement[] {
  updateAchievements();
  const taken: Announcement[] = announcements
    .filter(({ resource }) => ANNOUNCED_RESOURCES.includes(resource))
    .sort(
      (a, b) =>
        ANNOUNCED_RESOURCES.indexOf(a.resource) -
        ANNOUNCED_RESOURCES.indexOf(b.resource),
    );
  taken.push(...sizeAnnouncements);
  announcements = [];
  sizeAnnouncements = [];
  return taken;
}

// the size of the city right now
export function getCitySize(): CitySize {
  updateAchievements();
  return CITY_SIZES[citySizeLevel].id;
}

// the achieved resources right now
export function getAchieved(): Resource[] {
  updateAchievements();
  return [...achieved];
}

// achieves every resource (cheat for the tests)
export function unlockAll() {
  for (const resource of Object.keys(emptyResources) as Resource[]) {
    achieved.add(resource);
  }
  audienceReached = true;
  sizeAnnouncementsOff = true;
  sizeAnnouncements = [];
}

// whether the audience condition of the stadium is reached
export function isAudienceReached(): boolean {
  updateAchievements();
  return audienceReached;
}

export {
  chooseFigureResidents,
  getBikeResidents,
  getHome,
  getHomeRailReach,
  getHomeTiles,
  getLeisureAssignments,
  getNeighborhoodReport,
  getNoisePenaltyOfHome,
  getOccupants,
  getPopulation,
  getPassengerReportAt,
  getPopulationVersion,
  getResident,
  getResidents, // all of them, for tests: the view asks for what it shows
  getSchoolPlaces,
  getStationReachCenters,
} from "../population/populationTick";

// the workplace of a resident this week (the building type) and the way there
export function getWorkOf(
  id: number,
): { type: BuildingType; way: WayToWork } | undefined {
  const slotKey = workplaces.get(id);
  const tile = getWorkSlots().find((slot) => slot.key === slotKey)?.tiles[0];
  const type = tile && getBuilding(tile)?.type;
  const way = tile && getWayOf(id, tile, currentWeek);
  return type && way ? { type, way } : undefined;
}

// the longest way to work of the given residents, undefined if none works
export function getLongestWayToWork(
  ids: number[],
): { type: BuildingType; way: WayToWork } | undefined {
  let longest: { type: BuildingType; way: WayToWork } | undefined;
  for (const id of ids) {
    const work = getWorkOf(id);
    if (work && (!longest || work.way.steps > longest.way.steps)) {
      longest = work;
    }
  }
  return longest;
}

// the school status of a resident in the current week: undefined outside the
// school ages 6-17 and for unknown residents
export function getResidentSchoolStatus(
  residentId: number,
): SchoolStatus | undefined {
  return getSchoolStatusOf(residentId, currentWeek);
}
// whether the resident needs care and gets it from a care center in the last
// weekly tick
export function getCareStatus(residentId: number): {
  needed: boolean;
  cared: boolean;
} {
  return getCareStatusOf(residentId);
}
// whether the child is looked after in a daycare and whether the resident is a
// parent who stays at home with a small child, in the last weekly tick
export function getDaycareStatus(residentId: number): {
  lookedAfter: boolean;
  atHome: boolean;
} {
  return getDaycareStatusOf(residentId);
}
let currentFoodBalance = 0;
let currentWeek = 0;
// free labor share of the last weekly tick in percent
let currentFreeLaborShare: number | null = 0;
// the share of the week adults work in the last weekly tick (0-1), what
// residents judge in daily life; 0 without adults and at game start
let currentWorkShare = 0;
// food factor of the last weekly tick (no previous week at game start: 100)
let currentFoodFactor = 100;
// output multiplier of worker-based production, from the satisfaction of the
// previous completed week (no previous week at game start: 1)
let workEfficiency = 1;

export function getSchoolReport(
  center: HexCoordinates,
): SchoolReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getSchoolReportOf(placed);
}

// the residents and workers of the finished care center at a center
export function getCareReport(center: HexCoordinates): CareReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getCareReportOf(placed);
}

// the children and workers of the finished daycare at a center
export function getDaycareReport(
  center: HexCoordinates,
): DaycareReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getDaycareReportOf(placed);
}

// the customers and workers of the finished supermarket at a center
export function getSupermarketReport(
  center: HexCoordinates,
): SupermarketReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getSupermarketReportOf(placed);
}

// the customers and workers of the ground-floor supermarket of a house
export function getFacilitySupermarketReport(
  host: PlacedBuilding,
): SupermarketReport | undefined {
  const entry = host.facilities?.find(
    ({ building }) => building.type === "Supermarket",
  );
  return entry && getSupermarketReportOf(entry);
}

// the IDs of the adults who work in the current week (only among the given
// residents if `ids` is given)
export function getWorkerIds(ids?: Iterable<number>): number[] {
  return getPopulationWorkerIds(currentWeek, ids);
}

// the workplace (key of the work slot) of every working adult as the rules
// assigned it after the productions of the last weekly tick
let workplaces = new Map<number, string>();
let workplacesVersion = 0; // rises when the workplaces are assigned anew

// the points every worker loses for the way to work (resident ID -> points,
// only above 0); carriers, who work on a trip, and residents without a home
// have none
let commuteCache: { key: string; penalties: Map<number, number> } | undefined;

function getCommutes(): Map<number, number> {
  const key = [
    currentWeek,
    workplacesVersion,
    getPopulationVersion(),
    getBoardVersion(),
  ].join(":");
  if (commuteCache?.key !== key) {
    const tiles = new Map(
      getWorkSlots().map((slot) => [slot.key, slot.tiles[0]]),
    );
    const targets = new Map<number, HexCoordinates>();
    for (const [id, slotKey] of workplaces) {
      const tile = tiles.get(slotKey);
      if (tile) {
        targets.set(id, tile);
      }
    }
    commuteCache = {
      key,
      penalties: getCommutePenalties(targets, currentWeek),
    };
  }
  return commuteCache.penalties;
}

// the workers who lose points for the way to work and the points lost in
// total, as of the last completed week
export function getCommuteLoss(): { workers: number; points: number } {
  return sumCommutePenalties(getCommutes().values());
}

// the workplaces of the given residents
export function getWorkplaces(ids: Iterable<number>): Map<number, string> {
  return new Map(
    [...ids].flatMap((id) => {
      const key = workplaces.get(id);
      return key === undefined ? [] : [[id, key] as [number, string]];
    }),
  );
}

// the carriers that the last weekly tick bound (the `transport` row)
let boundCarriers = 0;

// One pseudo slot per kind of trip under way (the key names source,
// destination, material and start week), with one worker per trip; together
// at most as many as the tick bound. The trip is the workplace of the carrier
// until it arrives; the map ignores these keys (they are no work tiles).
function getTripSlots(): WorkSlot[] {
  const slots = new Map<string, WorkSlot>();
  let left = boundCarriers;
  for (const trip of getTrips()) {
    if (left === 0) {
      break;
    }
    left--;
    const { source, destination, material, elapsed } = trip;
    const key = `trip:${source.center.q},${source.center.r}>${destination.center.q},${destination.center.r}:${material}:${currentWeek - elapsed}`;
    const slot = slots.get(key);
    if (slot) {
      slot.workers++;
    } else {
      slots.set(key, { key, tiles: [source.center], workers: 1 });
    }
  }
  return [...slots.values()];
}

// Gives every staffed place of the last weekly tick to one adult (see
// assignWorkplaces); the distance of a home to a place is the network
// distance in steps to the first tile of its footprint.
function updateWorkplaces() {
  const pupils = getSchoolPlaces();
  const slots = [...getWorkSlots(), ...getTripSlots()];
  const centers = new Map<string, HexCoordinates>();
  const workers = getWorkerIds()
    .filter((id) => !pupils.has(id))
    .map((id) => {
      const home = getHomeOf(id);
      const key = home && `${home.center.q},${home.center.r}`;
      if (home) {
        centers.set(key!, home.center);
      }
      return {
        id,
        age: getAge(getResidentOf(id)!, currentWeek),
        home: key,
      };
    });
  workplaces = assignWorkplaces(workplaces, workers, slots, (home, slot) =>
    getReachDistance(centers.get(home)!, slot.tiles[0]),
  );
  workplacesVersion++;
}

// The weekly lists the map needs for the residents who have a figure (and
// only for them): who works, where the leisure visitors go, the school of
// every pupil, the homes and the residents with bike reach.
export function getFigureLists(ids: Iterable<number>) {
  const figures = new Set(ids);
  return {
    workerIds: getWorkerIds(figures),
    assignments: getLeisureAssignments(figures),
    places: getSchoolPlaces(figures),
    workplaces: getWorkplaces(figures),
    homes: getHomeTiles(figures),
    bikes: getBikeResidents(figures),
    riders: getRailRiders(figures),
  };
}

// the age bands, life stages and toddlers of the current week
function getAgeStatistics() {
  const { ageBands, lifeStageCounts, toddlers } =
    getPopulationProfile(currentWeek);
  return {
    ageBands: [...ageBands],
    lifeStageCounts: { ...lifeStageCounts },
    toddlers,
  };
}

// the parents and children of a resident who still live in the settlement
export function getFamilyOf(id: number): {
  parents: Resident[];
  children: Resident[];
} {
  return getFamily(getResidents(), id);
}

export function getBuildingReport(
  center: HexCoordinates,
): BuildingReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getReport(placed);
}

// the report of the last week of a finished ground-floor facility of a house
export function getFacilityReport(
  host: PlacedBuilding,
  extension: ExtensionType,
): BuildingReport | undefined {
  const entry = host.facilities?.find(
    ({ building }) => building.type === extension,
  );
  return entry && getReport(entry);
}

// how far a construction site is
export type ConstructionReport = {
  percent: number; // completed work, rounded down
  remainingWork: number; // worker-weeks
  builders: number; // assigned in the last completed week
  work: number; // worker-weeks done in the last completed week
  workRate: number; // worker-weeks per builder and week, fixed at placement
  originalPlan: number; // weeks planned at placement
  estimate?: number; // weeks left at the work of the last productive week
  status?: ConstructionStatus; // why the site stood still; no estimate then
  // with waitingForMaterials: every material that allowed no work and the
  // amount still lacking to finish the site
  missing?: MissingResource[];
};

// the progress of the construction site at a center, undefined for a finished
// building
export function getConstructionReport(
  center: HexCoordinates,
): ConstructionReport | undefined {
  const placed = getPlacedBuilding(center);
  if (!placed || placed.remainingWork === undefined) {
    return undefined;
  }
  return getSiteReport(placed);
}

// the progress of the extension of a finished building that is under
// construction, undefined if it has none; the sites of the fields of a farm
// count as one entry: all their labor, their builders added up, the longest
// estimate and the material missing added up
export function getExtensionReport(
  host: PlacedBuilding,
  extension: ExtensionType,
): ConstructionReport | undefined {
  const reports = getHostSites(host, extension).map((site) => ({
    site,
    report: getSiteReport(site),
  }));
  if (reports.length === 0) {
    return undefined;
  }
  if (reports.length === 1) {
    return reports[0].report;
  }
  const total = reports.reduce(
    (sum, { site }) => sum + site.building.cost.labor,
    0,
  );
  const remainingWork = reports.reduce(
    (sum, { report }) => sum + report.remainingWork,
    0,
  );
  const estimates = reports.flatMap(({ report }) => report.estimate ?? []);
  const status = reports.find(({ report }) => report.status)?.report.status;
  const missing = new Map<keyof Resources, number>();
  for (const { report } of reports) {
    for (const { resource, amount } of report.missing ?? []) {
      missing.set(resource, (missing.get(resource) ?? 0) + amount);
    }
  }
  return {
    percent: Math.floor(((total - remainingWork) / total) * 100),
    remainingWork,
    builders: reports.reduce((sum, { report }) => sum + report.builders, 0),
    work: reports.reduce((sum, { report }) => sum + report.work, 0),
    workRate: reports[0].report.workRate,
    originalPlan: Math.max(...reports.map(({ report }) => report.originalPlan)),
    ...(estimates.length > 0
      ? { estimate: Math.max(...estimates) }
      : { ...(status && { status }) }),
    ...(missing.size > 0 && {
      missing: [...missing].map(([resource, amount]) => ({
        resource,
        amount,
      })),
    }),
  };
}

// the progress of a site of a building or of one field of an extension
export function getSiteReport(placed: PlacedBuilding): ConstructionReport {
  const remainingWork = placed.remainingWork!;
  const builders = getBuilders(placed);
  const total = placed.building.cost.labor;
  const { status, lastWork, work, missingAll } = getSiteProgress(placed);
  return {
    percent: Math.floor(((total - remainingWork) / total) * 100),
    remainingWork,
    builders,
    work,
    workRate: placed.workRate!,
    originalPlan: placed.originalPlan!,
    ...(lastWork !== undefined &&
      !status && { estimate: Math.ceil(remainingWork / lastWork - 1e-9) }),
    ...(status && { status }),
    ...(missingAll && { missing: missingAll }),
  };
}

// the wood a finished storage holds: its own stock
export function getStoredWood(center: HexCoordinates): number {
  return getPlacedBuilding(center)?.stock?.wood ?? 0;
}

// whether free workers may start new trips; false starts none (cheat for the
// e2e tests)
let carriersAvailable = true;

export function setCarriersAvailable(available: boolean) {
  carriersAvailable = available;
}

// puts wood into the yard of a woodcutter or camp (cheat for the e2e tests)
export function setYardWood(center: HexCoordinates, wood: number) {
  getPlacedBuilding(center)!.yard = wood;
}

// the yard of a finished woodcutter or camp, or the planks of a sawmill, and
// whether goods stayed behind for lack of carriers in the last week
export type YardReport = {
  stored: number;
  capacity: number;
  waitingForCarriers: boolean;
};

export function getYardReport(center: HexCoordinates): YardReport | undefined {
  const placed = getPlacedBuilding(center);
  if (!placed || placed.remainingWork !== undefined) {
    return undefined;
  }
  const waitingForCarriers = isWaitingForCarriers(placed);
  if (hasYard(placed)) {
    return {
      stored: placed.yard ?? 0,
      capacity: YARD_CAPACITY,
      waitingForCarriers,
    };
  }
  if (placed.building.type === "Sawmill") {
    return {
      stored: getStock(placed, "planks"),
      capacity: placed.building.storage!.planks,
      waitingForCarriers,
    };
  }
  return undefined;
}

// the bikes of a finished cargo bike depot
export function getDepotReportAt(
  center: HexCoordinates,
): DepotReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getDepotReport(placed);
}

// the centers of the buildings that could send goods to a depot on this tile
export function getDepotSourceCenters(
  center: HexCoordinates,
): HexCoordinates[] {
  return getDepotSources(center).map((placed) => placed.center);
}

// the ore of a finished steelworks or the stone of a finished concrete plant
export function getPlantSupplyAt(
  center: HexCoordinates,
): { material: "ore" | "stone"; amount: number } | undefined {
  const placed = getPlacedBuilding(center);
  if (!placed || placed.remainingWork !== undefined) {
    return undefined;
  }
  if (placed.building.consumes.ore > 0) {
    return { material: "ore", amount: placed.plantOre ?? 0 };
  }
  if (placed.building.consumes.stone > 0) {
    return { material: "stone", amount: placed.plantStone ?? 0 };
  }
  return undefined;
}

// the next delivery to a construction site, sawmill or plant
export function getNextDeliveryTo(
  center: HexCoordinates,
): NextDelivery | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getNextDelivery(placed);
}

// the food that lies in a building and in its ground-floor facilities
function getFoodStock(placed: PlacedBuilding): number {
  return [placed, ...(placed.facilities ?? [])].reduce(
    (sum, held) => sum + getStock(held, "food"),
    0,
  );
}

// the stock of finished buildings that go away moves into the free space of
// the other storages; the rest is lost (food is lost with its building)
function relocateStocks(removed: Set<PlacedBuilding>) {
  for (const material of ORDER_MATERIALS) {
    const storages = getMaterialStorages(material);
    relocateStock(
      storages.filter((placed) => removed.has(placed)),
      storages.filter((placed) => !removed.has(placed)),
      material,
    );
  }
}

// the stocks of the buildings never add up to more than the game state: the
// excess is taken from the storages nearest to the place of the change
function syncStocks(from: HexCoordinates) {
  for (const material of STOCK_MATERIALS) {
    trimStocks(
      getMaterialStorages(material),
      material,
      currentResources[material],
      from,
    );
  }
}

// the harvest of the fields in percent (ecology dependent), separate from what
// a farm actually produced
export function getFieldEfficiency(placed?: PlacedBuilding): number {
  return Math.round(getHarvestFactor(placed) * 100);
}

// why a building cannot be placed, in the order the reasons are shown
export type PlacementObstacle =
  | { kind: "area"; area: Area; count: number } // footprint tiles off the area
  | { kind: "riverOnly" }
  | { kind: "bridgeSite" }
  | { kind: "mineSite"; type: "Mine" | "Quarry" }
  | { kind: "waterworksSite" }
  | { kind: "occupied"; buildings: { type: BuildingType; site: boolean }[] }
  | { kind: "river" }
  | { kind: "distance"; distance: number }
  | { kind: "extension"; reason: ExtensionObstacle };

// why a building type that extends another cannot be placed on a tile of it
export type ExtensionObstacle =
  | "underConstruction" // the host is not finished
  | "notField" // the tile is no field of the host
  | "taken" // the field has panels or has them under construction
  | "wingTaken" // another facility holds the wing of the tile
  | "floorFull" // the ground floor has no room for one more facility
  | "hasFacility" // the house already has or builds this facility
  | "noCinema" // the cinema does not fit into the apartment building
  | "locked"; // the material is not produced yet

// where a building type of the build menu that is an extension would be placed:
// the host building under the tile, the extension and the index of the field
// (undefined if the tile is no field); for a ground-floor facility the tile
// index of the wing (undefined where none stands)
export type ExtensionTarget = {
  host: PlacedBuilding;
  extension: ExtensionType;
  field?: number;
};

// the building and field under a tile for a type that extends buildings (the
// solar field on a farm); undefined for every other type and for a tile
// without a building the type extends
export function getExtensionTarget(
  type: BuildingType,
  coords: HexCoordinates,
): ExtensionTarget | undefined {
  const extension = EXTENSION_OF_BUILDING[type];
  const host = extension && getPlacedBuilding(coords);
  if (!extension || !host) {
    return undefined;
  }
  // a facility goes into every house, also where it does not fit (the cinema)
  if (isGroundFloorExtension(extension)) {
    return GROUND_FLOOR_LIMIT[host.building.type] === undefined
      ? undefined
      : { host, extension, field: getWingIndex(host, coords) };
  }
  return getExtensionCost(extension, host.building.type) === undefined
    ? undefined
    : {
        host,
        extension,
        field: getFieldIndex(
          host.building.type,
          coords.q - host.center.q,
          coords.r - host.center.r,
        ),
      };
}

// the reason why the extension target cannot be ordered, undefined if it can
function getExtensionObstacle(
  target: ExtensionTarget,
): ExtensionObstacle | undefined {
  const { host, extension, field } = target;
  if (host.remainingWork !== undefined) {
    return "underConstruction";
  }
  if (isGroundFloorExtension(extension)) {
    if (getExtensionCost(extension, host.building.type) === undefined) {
      return "noCinema";
    }
    if (getExtensionTypes(host).includes(extension)) {
      return "hasFacility";
    }
    if (field !== undefined && getUsedFacilityTiles(host).has(field)) {
      return "wingTaken";
    }
    if (!hasGroundFloorRoom(host.building.type, getExtensionTypes(host))) {
      return "floorFull";
    }
    return canStartExtension(host, extension, field) ? undefined : "locked";
  }
  if (field === undefined) {
    return "notField";
  }
  if (getFreeFields(host, field).length === 0) {
    return "taken";
  }
  return canStartExtension(host, extension, field) ? undefined : "locked";
}

// whether a building of the type stands (also as construction site) closer than
// the distance to the center
function hasNeighborWithin(
  buildingType: BuildingType,
  coords: HexCoordinates,
  distance: number,
): boolean {
  return [...getPlacedBuildings(), ...getConstructionSites()].some(
    ({ building, center }) =>
      building.type === buildingType && hexDistance(center, coords) < distance,
  );
}

// a track on a river tile is a rail bridge
function resolveBuildingType(
  buildingType: BuildingType,
  coords: HexCoordinates,
): BuildingType {
  return buildingType === "Track" && getBuilding(coords)?.type === "River"
    ? "RailBridge"
    : buildingType;
}

// the first reason why the footprint is not placeable, undefined if it is; the
// ring is red exactly when there is one
export function getPlacementObstacle(
  requestedType: BuildingType,
  coords: HexCoordinates,
  orientation?: Orientation,
): PlacementObstacle | undefined {
  const target = getExtensionTarget(requestedType, coords);
  if (target) {
    updateAchievements();
    const reason = getExtensionObstacle(target);
    return reason && { kind: "extension", reason };
  }
  const buildingType = resolveBuildingType(requestedType, coords);
  // a building of another area needs its whole footprint in that area, free
  const area = BuildingDefinition[buildingType].area ?? "land";
  const footprint = getFootprintOf(
    BuildingDefinition[buildingType],
    coords,
    orientation,
  );
  if (footprint.some((tile) => getArea(tile) !== area)) {
    return { kind: "area", area, count: footprint.length };
  }
  const placed = footprint.flatMap((tile) => getPlacedBuilding(tile) ?? []);
  const isHydro = buildingType === "HydroPowerPlant";
  // a bridge needs a river tile with a land bank on each side
  const isBridge = buildingType === "Bridge" || buildingType === "RailBridge";
  const occupied = (blocking: PlacedBuilding[]): PlacementObstacle => {
    const buildings: { type: BuildingType; site: boolean }[] = [];
    for (const { building, remainingWork } of blocking) {
      const site = remainingWork !== undefined;
      if (!buildings.some((b) => b.type === building.type && b.site === site)) {
        buildings.push({ type: building.type, site });
      }
    }
    return { kind: "occupied", buildings };
  };
  if (area !== "land") {
    // a mine or quarry starts in the first mountain row (directly behind the edge)
    // or next to a finished building of its own type (a site does not count);
    // checked only when placing
    if (
      (buildingType === "Mine" || buildingType === "Quarry") &&
      coords.r !== -GRID_RADIUS - 1 &&
      !DIRECTIONS.some(({ q, r }) => {
        const neighbor = getPlacedBuilding({
          q: coords.q + q,
          r: coords.r + r,
        });
        return (
          neighbor?.building.type === buildingType &&
          !isUnderConstruction(neighbor.center)
        );
      })
    ) {
      return { kind: "mineSite", type: buildingType };
    }
    if (placed.length > 0) {
      return occupied(placed);
    }
  } else {
    // a hydro power plant needs the river; all other buildings need tiles with
    // recycling, which the river and the plant itself do not have
    const covered = placed.filter(
      ({ building }) =>
        building.type === "HydroPowerPlant" ||
        building.type === "Bridge" ||
        building.type === "RailBridge",
    );
    if ((isHydro || isBridge) && covered.length > 0) {
      return occupied(covered);
    }
    if (isHydro && placed.some(({ building }) => building.type !== "River")) {
      return { kind: "riverOnly" };
    }
    if (isBridge) {
      return isBridgeSite(coords) ? undefined : { kind: "bridgeSite" };
    }
    // a waterworks stands on land next to the river
    if (
      buildingType === "Waterworks" &&
      !DIRECTIONS.some(({ q, r }) => {
        const type = getBuilding({ q: coords.q + q, r: coords.r + r })?.type;
        return type === "River" || type === "HydroPowerPlant"; // on the river
      })
    ) {
      return { kind: "waterworksSite" };
    }
    const blocking = placed.filter(
      ({ building, remainingWork }) =>
        remainingWork !== undefined ||
        building.type === "Bridge" || // a bridge is demolished first
        building.type === "RailBridge" ||
        (building.type !== "River" && !building.recycling),
    );
    if (blocking.length > 0) {
      return occupied(blocking);
    }
    if (!isHydro && placed.some(({ building }) => building.type === "River")) {
      return { kind: "river" };
    }
  }
  // wind turbines (also construction sites) need distance to each other
  const distance =
    buildingType === "LargeWindTurbine"
      ? LARGE_WIND_TURBINE_MIN_DISTANCE
      : buildingType === "OffshoreWindTurbine"
        ? OFFSHORE_WIND_TURBINE_MIN_DISTANCE
        : undefined;
  if (
    distance !== undefined &&
    hasNeighborWithin(buildingType, coords, distance)
  ) {
    return { kind: "distance", distance };
  }
  return undefined;
}

// whether the footprint is on the board and free of buildings without recycling
export function canPlace(
  buildingType: BuildingType,
  coords: HexCoordinates,
  orientation?: Orientation,
): boolean {
  return getPlacementObstacle(buildingType, coords, orientation) === undefined;
}

export function canBuild(
  requestedType: BuildingType,
  coords: HexCoordinates,
  orientation?: Orientation,
): boolean {
  const buildingType = resolveBuildingType(requestedType, coords);
  updateAchievements();
  // an extension is ordered on its host and needs no material in stock
  if (getExtensionTarget(requestedType, coords)) {
    return (
      isUnlocked(buildingType, achieved, audienceReached) &&
      canPlace(buildingType, coords, orientation)
    );
  }
  if (
    !isUnlocked(buildingType, achieved, audienceReached) ||
    !canPlace(buildingType, coords, orientation)
  ) {
    return false;
  }
  const buildingDefinition = BuildingDefinition[buildingType];
  return hasEnoughResources(
    getResourcesAfterClearing(buildingDefinition, coords, orientation),
    getMaterialCost(buildingDefinition),
  );
}

// the stock plus the recycling of the footprint; the footprint must be placeable
function getResourcesAfterClearing(
  building: Building,
  coords: HexCoordinates,
  orientation?: Orientation,
): Resources {
  let resources = currentResources;
  for (const tile of getFootprintOf(building, coords, orientation)) {
    resources = addResources(resources, getClearingResources(tile));
  }
  return resources;
}

// what clearing a tile yields: the wood of the mature stands of a forest tile
// (0 to 3), otherwise the recycling of its building
export function getClearingResources(tile: HexCoordinates): Resources {
  const placed = getPlacedBuilding(tile);
  if (!placed) {
    return emptyResources; // an empty sea or mountain tile
  }
  const recycling = placed.building.recycling ?? emptyResources;
  return placed.building === BuildingDefinition.Forest
    ? { ...recycling, wood: getMatureStands(placed, currentWeek) }
    : recycling;
}

// the capacity of a resource is the storage of all finished buildings; wood,
// planks, stone, concrete, food and ore are capped, everything else is unlimited
export function getCapacity(): Resources {
  return getPlacedBuildings().reduce(
    (capacity, placed) =>
      addResources(capacity, {
        ...(placed.building.storage ?? emptyResources),
        food: getFoodCapacity(placed),
      }),
    emptyResources,
  );
}

// the labor of the cost is construction work, it is not paid from the stock;
// the wood, planks or concrete of a construction site are delivered or taken
// week by week, not paid upfront
function getMaterialCost(building: Building): Resources {
  return {
    ...building.cost,
    labor: 0,
    ...(building.cost.labor > 0 && {
      wood: 0,
      planks: 0,
      concrete: 0,
      steel: 0,
    }),
  };
}

function getFootprintOf(
  building: Building,
  center: HexCoordinates,
  orientation?: Orientation,
) {
  return getBuildingFootprint(building.size, center, orientation);
}

export function grantResources(resources: Partial<Resources>) {
  currentResources = addResources(currentResources, {
    ...emptyResources,
    ...resources,
  });
  // granted wood and planks lie in the storages, what fits nowhere is a
  // remainder; a negative grant is taken from the stocks
  for (const material of STOCK_MATERIALS) {
    addToStocks(
      getMaterialStorages(material),
      material,
      Math.max(0, resources[material] ?? 0),
    );
  }
  syncStocks({ q: 0, r: 0 });
}

export function build(
  requestedType: BuildingType,
  coords: HexCoordinates,
  orientation?: Orientation,
) {
  // an extension never clears the tile of its host
  if (getExtensionTarget(requestedType, coords)) {
    buildExtension(requestedType, coords);
    return;
  }
  const buildingType = resolveBuildingType(requestedType, coords);
  updateAchievements();
  if (!isAudienceMet(buildingType, audienceReached)) {
    return;
  }
  const newBuilding = BuildingDefinition[buildingType];
  const resourcesBefore = currentResources;
  let newResources = currentResources;
  for (const tile of getFootprintOf(newBuilding, coords, orientation)) {
    if (getBuilding(tile)?.recycling) {
      newResources = addResources(newResources, getClearingResources(tile));
    }
  }
  // the recycled wood goes into the supply of the new site first
  const siteWood =
    newBuilding.cost.labor > 0
      ? Math.min(
          newResources.wood - currentResources.wood,
          newBuilding.cost.wood,
        )
      : 0;
  const recycledWood = newResources.wood - currentResources.wood - siteWood;
  const costWood = getMaterialCost(newBuilding).wood;
  const paidFromRecycled = Math.min(recycledWood, costWood);
  // the recycled wood that is neither used for the site nor the cost
  const surplusWood = recycledWood - paidFromRecycled;
  const capacityBefore = getCapacity();
  currentResources = subtractResources(
    newResources,
    getMaterialCost(newBuilding),
  );
  currentResources.wood -= surplusWood + siteWood;
  // the stock of a storage that is built over moves into the other storages,
  // the food that lies in a building that is built over is lost
  const replaced = new Set(
    getFootprintOf(newBuilding, coords)
      .map((tile) => getPlacedBuilding(tile))
      .filter((placed) => placed !== undefined),
  );
  relocateStocks(replaced);
  for (const placed of replaced) {
    currentResources.food -= getFoodStock(placed);
  }
  placeBuilding(
    coords,
    newBuilding,
    newBuilding.cost.labor,
    siteWood,
    workEfficiency,
    orientation,
  );
  updateHomes(currentWeek); // occupants of a replaced home move out immediately
  const capacity = getCapacity();
  // a replaced storage takes its capacity with it; wood and planks above the
  // new capacity are lost
  if (capacity.wood < capacityBefore.wood) {
    currentResources.wood = Math.min(currentResources.wood, capacity.wood);
  }
  currentResources.planks = Math.min(currentResources.planks, capacity.planks);
  currentResources.stone = Math.min(currentResources.stone, capacity.stone);
  currentResources.rubble = Math.min(currentResources.rubble, capacity.rubble);
  currentResources.scrap = Math.min(currentResources.scrap, capacity.scrap);
  currentResources.concrete = Math.min(
    currentResources.concrete,
    capacity.concrete,
  );
  currentResources.food = Math.min(currentResources.food, capacity.food);
  currentResources.ore = Math.min(currentResources.ore, capacity.ore);
  // recycled industrial goods lie in the storages (wood is delivered below)
  for (const material of STOCK_MATERIALS) {
    if (material !== "wood" && material !== "planks") {
      addToStocks(
        getMaterialStorages(material),
        material,
        Math.max(0, newResources[material] - resourcesBefore[material]),
      );
    }
  }
  // the cost is paid from the storages nearest to the new building
  syncStocks(coords);
  // the surplus wood goes to the other sites, the sawmills and the storage;
  // the rest is lost
  const sawmills = getPlacedBuildings()
    .filter(({ building }) => building.produces.planks > 0)
    .sort((a, b) => a.sequence - b.sequence);
  const sites = getConstructionSites().filter(
    (site) => getMaterial(site.building) === "wood",
  );
  currentResources = deliver(
    currentResources,
    sites,
    sawmills,
    "wood",
    surplusWood,
    Math.max(capacity.wood, currentResources.wood),
  );
}

// whether an extension can be started on a finished building: it fits, the
// building has it neither finished nor under construction, and the resources of
// its cost are achieved (it needs no material in stock)
export function canStartExtension(
  host: PlacedBuilding,
  extension: ExtensionType,
  field?: number,
): boolean {
  updateAchievements();
  const required = getExtensionRequiredResources(extension, host.building.type);
  return (
    required !== undefined &&
    getPlacedBuilding(host.center) === host &&
    host.remainingWork === undefined &&
    (extension === "FieldSolar"
      ? getFreeFields(host, field).length > 0
      : !getExtensionTypes(host).includes(extension)) &&
    !(
      isGroundFloorExtension(extension) &&
      (!hasGroundFloorRoom(host.building.type, getExtensionTypes(host)) ||
        (field !== undefined && getUsedFacilityTiles(host).has(field)))
    ) &&
    required.every((resource) => achieved.has(resource))
  );
}

// the fields of a farm that hold no finished or ordered solar panels, in tile
// order; with a field only that one, if it is free
function getFreeFields(host: PlacedBuilding, field?: number): number[] {
  const taken = new Set([
    ...(host.fields ?? []),
    ...getHostSites(host, "FieldSolar").map(({ tile }) => tile),
  ]);
  const free = Array.from(
    { length: getFieldCount(host.building.type) },
    (_, index) => index,
  ).filter((index) => !taken.has(index));
  return field === undefined ? free : free.filter((index) => index === field);
}

// orders an extension of a finished building as a site at the end of the queue;
// returns false and changes nothing if it cannot be started. Field solar covers
// the given field, without one all free fields (one site each, in tile order).
export function startExtension(
  host: PlacedBuilding,
  extension: ExtensionType,
  field?: number,
): boolean {
  if (!canStartExtension(host, extension, field)) {
    return false;
  }
  if (extension === "FieldSolar") {
    for (const free of getFreeFields(host, field)) {
      placeExtension(host, extension, workEfficiency, free);
    }
  } else {
    placeExtension(host, extension, workEfficiency, field);
  }
  return true;
}

// orders the extension a building type of the build menu stands for (the panels
// of a field for the solar field) on the building under the tile; the building
// stays. False and no change if the type extends nothing there or the order is
// not possible.
export function buildExtension(
  type: BuildingType,
  coords: HexCoordinates,
): boolean {
  const target = getExtensionTarget(type, coords);
  return (
    target !== undefined &&
    canBuild(type, coords) &&
    startExtension(target.host, target.extension, target.field)
  );
}

// the resources with a capacity; everything else is unlimited
const CAPPED_RESOURCES = [
  "wood",
  "planks",
  "stone",
  "rubble",
  "scrap",
  "concrete",
  "food",
  "ore",
] as const;

// the resources whose stock a removed storage cuts down to the capacity that is
// left; food is not one of them, it is lost with the building that holds it
const STORAGE_CAPPED_RESOURCES = CAPPED_RESOURCES.filter(
  (resource) => resource !== "food",
);

// what demolishing a finished building would do
export type DemolitionPreview = {
  recycling: Resources; // what the building gives back
  capacity: Resources; // the capacity that remains after the removal
  recovered: Resources; // the part of the recycling that fits into the storage
  lost: Resources; // stock above the remaining capacity plus recycling that does not fit
};

// whether a placed building can be demolished: buildings and construction
// sites except the settlers' camp, the river, forest and cleared land
export function canDemolish(placed: PlacedBuilding): boolean {
  return (
    getPlacedBuilding(placed.center) === placed &&
    !["SettlersCamp", "River", "Forest", "ClearedLand"].includes(
      placed.building.type,
    )
  );
}

// the material a construction site has received so far, used up or still in its
// supply (the cost minus what is still to be delivered)
function getDeliveredMaterial(placed: PlacedBuilding): Resources {
  const { cost } = placed.building;
  return {
    ...emptyResources,
    [getMaterial(placed.building)]:
      cost.wood + cost.planks - placed.remainingWood! + placed.siteWood!,
    concrete:
      cost.concrete -
      (placed.remainingConcrete ?? cost.concrete) +
      (placed.siteConcrete ?? 0),
    steel:
      cost.steel -
      (placed.remainingSteel ?? cost.steel) +
      (placed.siteSteel ?? 0),
  };
}

// the storage that goes away with a building; a construction site never counted
// into the capacity
function getRemovedStorage(placed: PlacedBuilding): Resources {
  return placed.remainingWork !== undefined
    ? emptyResources
    : [placed, ...(placed.facilities ?? [])].reduce(
        (sum, held) =>
          addResources(sum, {
            ...(held.building.storage ?? emptyResources),
            food: getFoodCapacity(held),
          }),
        emptyResources,
      );
}

// what removing a finished extension would do: a ground-floor supermarket takes
// its storage with it, so food above the remaining capacity is lost
export function getRemoveExtensionPreview(
  host: PlacedBuilding,
  extension: ExtensionType,
): DemolitionPreview {
  const facility = host.facilities?.find(
    ({ building }) => building.type === extension,
  );
  return previewRecycling(
    host,
    getExtensionDemolitionMaterial(
      (host.extensions ?? []).filter((held) => held === extension),
      host.building.type,
    ),
    facility?.building.storage ?? emptyResources,
    facility ? getStock(facility, "food") : 0,
  );
}

export function getDemolitionPreview(
  placed: PlacedBuilding,
): DemolitionPreview {
  const { building } = placed;
  // a construction site gives back what was delivered, not the recycling; a
  // finished building also what its unfinished extensions received, and the
  // rubble and scrap of its concrete and steel and of its finished extensions
  const recycling =
    placed.remainingWork !== undefined
      ? getDeliveredMaterial(placed)
      : getExtensionSites()
          .filter((site) => site.host === placed)
          .reduce(
            (sum, site) => addResources(sum, getDeliveredMaterial(site)),
            addResources(
              addResources(
                building.recycling ?? emptyResources,
                getDemolitionMaterial(
                  building.cost.concrete,
                  building.cost.steel,
                ),
              ),
              getExtensionDemolitionMaterial(
                placed.extensions ?? [],
                building.type,
              ),
            ),
          );
  return previewRecycling(
    placed,
    recycling,
    getRemovedStorage(placed),
    getFoodStock(placed),
  );
}

// what cancelling an unfinished extension gives back: all material delivered
// so far, used or not (nothing for anything that is not an extension site)
export function getCancelExtensionPreview(
  site: PlacedBuilding,
): DemolitionPreview {
  return previewRecycling(
    site,
    getExtensionSites().includes(site)
      ? getDeliveredMaterial(site)
      : emptyResources,
    emptyResources,
  );
}

// what cancelling all unfinished fields of an extension gives back
export function getCancelExtensionsPreview(
  host: PlacedBuilding,
  extension: ExtensionType,
): DemolitionPreview {
  return previewRecycling(
    host,
    getHostSites(host, extension).reduce(
      (sum, site) => addResources(sum, getDeliveredMaterial(site)),
      emptyResources,
    ),
    emptyResources,
  );
}

function previewRecycling(
  placed: PlacedBuilding,
  recycling: Resources,
  storage = getRemovedStorage(placed),
  foodLoss = 0, // the food in the building that goes away
): DemolitionPreview {
  const capacity = subtractResources(getCapacity(), storage);
  const recovered = { ...recycling };
  const lost = { ...emptyResources };
  for (const resource of CAPPED_RESOURCES) {
    // the food that lies in the building is lost with it
    const stock =
      currentResources[resource] - (resource === "food" ? foodLoss : 0);
    // only the storage that goes away loses stock; a stock above the capacity
    // for other reasons stays as it is
    const stockLost =
      resource === "food"
        ? foodLoss
        : storage[resource] > 0
          ? Math.max(0, stock - capacity[resource])
          : 0;
    const fits = Math.min(
      recycling[resource],
      Math.max(0, capacity[resource] - stock),
    );
    recovered[resource] = fits;
    lost[resource] = stockLost + recycling[resource] - fits;
  }
  return {
    recycling: { ...recycling },
    capacity,
    recovered,
    lost,
  };
}

// cancels an extension under construction: its delivered material comes back as
// far as it fits, the work is lost; false and no change if it is not one
export function cancelExtension(site: PlacedBuilding): boolean {
  if (!getExtensionSites().includes(site)) {
    return false;
  }
  const { recovered } = getCancelExtensionPreview(site);
  removeExtensionSite(site);
  currentResources = addResources(currentResources, recovered);
  return true;
}

// cancels all sites of an extension of a building (all its unfinished fields);
// false and no change if there are none
export function cancelExtensions(
  host: PlacedBuilding,
  extension: ExtensionType,
): boolean {
  const sites = getHostSites(host, extension);
  const { recovered } = getCancelExtensionsPreview(host, extension);
  for (const site of sites) {
    removeExtensionSite(site);
  }
  currentResources = addResources(currentResources, recovered);
  return sites.length > 0;
}

// removes a finished extension at once (all its fields); its material is lost, no stock changes
export function removeExtension(
  host: PlacedBuilding,
  extension: ExtensionType,
): boolean {
  const { capacity, lost, recovered } = getRemoveExtensionPreview(
    host,
    extension,
  );
  const removed = removeFinishedExtension(host, extension);
  if (removed) {
    // the scrap of the extension goes into the yards, what fits nowhere is lost
    currentResources = addResources(currentResources, recovered);
    for (const resource of STORAGE_CAPPED_RESOURCES) {
      if (lost[resource] > 0) {
        currentResources[resource] = Math.min(
          currentResources[resource],
          capacity[resource],
        );
      }
    }
    currentResources.food -= lost.food; // the food of the facility
    updateHomes(currentWeek); // the freed places take unhoused residents
  }
  return removed;
}

// demolishes a finished building: its footprint becomes cleared land (a hydro
// power plant leaves the river) and the recovered resources are added; returns
// false and changes nothing if the building cannot be demolished; stock that
// no longer fits into the remaining storage is lost
export function demolish(placed: PlacedBuilding): boolean {
  updateAchievements();
  if (!canDemolish(placed)) {
    return false;
  }
  const preview = getDemolitionPreview(placed);
  const { building } = placed;
  const kept = { ...currentResources };
  for (const resource of STORAGE_CAPPED_RESOURCES) {
    if (getRemovedStorage(placed)[resource] > 0) {
      kept[resource] = Math.min(kept[resource], preview.capacity[resource]);
    }
  }
  kept.food -= preview.lost.food; // the food that lies in the building
  currentResources = kept;
  if (placed.remainingWork === undefined) {
    relocateStocks(new Set([placed]));
  }
  syncStocks(placed.center);
  const left =
    building.type === "HydroPowerPlant" ||
    building.type === "Bridge" ||
    building.type === "RailBridge"
      ? BuildingDefinition.River
      : BuildingDefinition.ClearedLand;
  for (const tile of getPlacedFootprint(placed)) {
    if (!isOnBoard(tile)) {
      clearTile(tile); // sea and mountain: an empty tile, no cleared land
      continue;
    }
    setBuilding(
      tile,
      left,
      left === BuildingDefinition.ClearedLand
        ? { clearedSince: currentWeek }
        : {},
    );
  }
  currentResources = addResources(currentResources, preview.recovered);
  // the recovered wood and planks go into the free space of the storages
  for (const material of STOCK_MATERIALS) {
    addToStocks(
      getMaterialStorages(material),
      material,
      preview.recovered[material],
    );
  }
  updateHomes(currentWeek); // occupants of a demolished home move or stay unhoused
  return true;
}

// a finished building that produces food, with what it did in the last tick
export type FoodProducer = {
  id: number; // placement sequence
  center: HexCoordinates;
  status?: BuildingStatus;
  // with status missing-resources: what was lacking, in the order of `Resources`
  missing?: (keyof Resources)[];
};

function getFoodProducers(): FoodProducer[] {
  return getPlacedBuildings()
    .filter(({ building }) =>
      getProducedResources(building.type).includes("food"),
    )
    .map((placed) => {
      const report = getReport(placed);
      return {
        id: placed.sequence,
        center: { ...placed.center },
        status: report?.status,
        ...(report?.missing && {
          missing: report.missing.map(({ resource }) => resource),
        }),
      };
    });
}

export type GameState = {
  foodProducers: FoodProducer[]; // finished farms in placement order
  achieved: Resource[]; // resources a finished building has produced; permanent
  resources: Resources;
  capacity: Resources;
  population: number;
  citySize: CitySize; // the largest size reached; never falls
  // the age statistics of the residents in the current week, from the roster
  ageBands: number[]; // residents per five-year band (0-4, 5-9, …)
  lifeStageCounts: Record<LifeStage, number>;
  toddlers: number; // residents below school age
  housing: number;
  ecology: number;
  satisfaction: number; // 0-100, average of the resident scores
  satisfactionFactors: FactorReport[]; // score and contribution per factor
  freeLaborShare: number | null; // 0-100, of the last tick; null without adults
  workEfficiency: number; // 0.75-1.25, output multiplier of worker-based production
  foodBalance: number;
  constructionSites: number;
  sitesWaitingForWood: number; // waiting for wood or planks
  workforce: Workforce | undefined; // of the last tick
  transport: TransportTotals; // goods on their way and waiting in yards
  week: number; // completed weekly ticks, 0 for a new settlement
  energyProduced: number; // of the last tick
  energyUsed: number; // of the last tick
  buildingsWithoutEnergy: number; // consumers without energy in the last tick
  energyStored: number; // kept by all energy storages at the end of the last tick
  energyCapacity: number; // of the energy storages that took part in it
  // generation per source, weather and centers of the last tick; undefined at week 0
  energyReport: EnergyWeekReport | undefined;
  waterProduced: number; // of the last tick
  waterUsed: number; // of the last tick
  weather: Weather; // type and effective sun and wind factors of the week
  drought: boolean; // farms yield less in this week
  frost: boolean; // farms yield less in this week
  possibleGrowth: number; // residents that satisfaction and housing allow
  populationChanges: PopulationChanges; // births, newcomers, deaths, leavers of the last tick
  // stocks and population at the end of the week before; undefined until two
  // weeks are completed
  previousWeek: { resources: Resources; population: number } | undefined;
  foodReport: FoodReport | undefined; // of the last tick; undefined at week 0
  // the construction sites of the last tick; undefined at week 0
  siteReport: ConstructionWeekReport | undefined;
  // of the last tick, from the end of the week before; undefined at week 0
  ecologyReport: EcologyReport | undefined;
  // the schools of the last tick in placement order (still standing)
  schools: (SchoolReport & { type: BuildingType; center: HexCoordinates })[];
  schoolGaps: SchoolGaps; // children without a place, of the last tick
  groceryGaps: GroceryGaps; // residents without local food, of the last tick
  careGaps: CareGaps; // residents who need care and get none, of the last tick
  // the leisure offers and the sites still standing, of the last tick
  leisure: {
    offers: OfferReport[];
    sites: {
      offer: LeisureOfferId;
      used: number;
      capacity: number;
      type: BuildingType;
      center: HexCoordinates;
    }[];
    unstaffedTheaters: HexCoordinates[]; // placed, but not fully staffed
    unstaffedMusicSchools: HexCoordinates[]; // placed, but not fully staffed
  };
};

let previousWeek: GameState["previousWeek"];
let currentFoodReport: FoodReport | undefined;
let currentSiteReport: ConstructionWeekReport | undefined;
let currentEcologyReport: EcologyReport | undefined;

// the buildings that were finished by the last weekly tick, not yet taken
let completedBuildings: {
  coords: HexCoordinates;
  type: BuildingType;
  orientation?: Orientation;
}[] = [];

// finishes all construction sites at once (cheat for the e2e tests)
export function finishConstruction() {
  for (const site of getSiteQueue()) {
    workOnSite(site, site.remainingWork!);
  }
  collectCompletedBuildings();
  return takeCompletedBuildings();
}

function collectCompletedBuildings() {
  completedBuildings.push(
    ...completeSites().map((site) => ({
      coords: site.center,
      type: site.building.type,
      orientation: site.orientation,
    })),
  );
  updateHomes(currentWeek); // completed homes take unhoused residents
  updateAchievements();
}

export function takeCompletedBuildings() {
  const completed = completedBuildings;
  completedBuildings = [];
  return completed;
}

// gives the resident the birth date that makes them the given age in the
// given week
function setBirth(id: number, week: number, age: number) {
  setResidentBirthDate(id, birthTime(week, age, 0));
}

// makes the resident turn 120 with the next weekly tick, so they die then
// (cheat for the e2e tests)
export function expireResident(id: number) {
  setBirth(id, currentWeek + 1, MAX_LIFE_AGE);
}

// moves the given number of new residents in at once (cheat for the e2e tests)
export function addResidents(count: number) {
  setPopulation(getPopulation() + count);
}

// makes the resident the given age in the current week (cheat for the e2e tests)
export function setResidentAge(id: number, age: number) {
  setBirth(id, currentWeek, age);
}

// gives a resident the hobby (cheat for the e2e tests)
export function setHobby(id: number, hobby: Hobby) {
  setResidentHobby(id, hobby);
}

// sets the parent links of a resident (cheat for the e2e tests)
export function setParents(id: number, parentIds: number[]) {
  setResidentParents(id, parentIds);
}

// the sun and wind factors of every week, overriding the real weather
// (cheat for the e2e tests); undefined: the real weather
let weatherOverride: { sun: number; wind: number } | undefined;

export function setWeatherOverride(factors: { sun: number; wind: number }) {
  weatherOverride = factors;
}

function getWeatherOfWeek(week: number): Weather {
  return { ...getWeather(weatherSeed, week), ...weatherOverride };
}

// sets the population at once and moves the residents into the homes (cheat
// for the e2e tests)
export function setPopulation(population: number) {
  setPopulationOf(population, currentWeek, hasFinishedBuilding);
}

function getSatisfactionState() {
  const { satisfaction, factors } = getSatisfactionReport();
  return { satisfaction, satisfactionFactors: factors };
}

export function getState(): GameState {
  const energy = getEnergyFigures();
  const water = getWaterFigures();
  const { total: storage } = getEnergyStorage();
  return {
    foodProducers: getFoodProducers(),
    achieved: getAchieved(),
    resources: { ...currentResources },
    capacity: getCapacity(),
    population: getPopulation(),
    citySize: getCitySize(),
    ...getAgeStatistics(),
    housing: getAvailableHousing(),
    ecology: getEcology(),
    ...getSatisfactionState(),
    freeLaborShare: currentFreeLaborShare,
    workEfficiency,
    foodBalance: currentFoodBalance,
    constructionSites: getConstructionSites().length,
    sitesWaitingForWood: getSitesWaitingForWood(),
    workforce: getWorkforce(),
    transport: getTransportTotals(),
    week: currentWeek,
    energyProduced: energy.produced,
    energyUsed: energy.used,
    buildingsWithoutEnergy: energy.buildingsWithoutEnergy,
    energyStored: storage.stored,
    energyCapacity: storage.capacity,
    energyReport: getEnergyReport(),
    waterProduced: water.produced,
    waterUsed: water.used,
    weather: getWeatherOfWeek(currentWeek),
    drought: isDrought(weatherSeed, currentWeek),
    frost: isFrost(weatherSeed, currentWeek),
    possibleGrowth: getPossibleGrowth(),
    populationChanges: getPopulationChanges(),
    previousWeek,
    foodReport: currentFoodReport,
    siteReport: currentSiteReport,
    ecologyReport: currentEcologyReport,
    schools: getSchoolReports()
      .filter(({ placed }) => isStanding(placed))
      .map(({ placed, report }) => ({
        ...report,
        type: placed.building.type,
        center: { ...placed.center },
      })),
    schoolGaps: getSchoolGaps(),
    groceryGaps: getGroceryGaps(),
    careGaps: getCareGaps(),
    leisure: getLeisureState(),
  };
}

function getLeisureState(): GameState["leisure"] {
  const { offers, sites, unstaffed } = getLeisureReport();
  const standing = isStanding;
  const unstaffedOf = (type: BuildingType) =>
    unstaffed
      .filter((garden) => garden.building.type === type && standing(garden))
      .map(({ center }) => ({ ...center }));
  return {
    offers,
    unstaffedTheaters: unstaffedOf("Theater"),
    unstaffedMusicSchools: unstaffedOf("MusicSchool"),
    sites: sites
      .filter(({ garden }) => standing(garden))
      .map(({ garden, offer, used, capacity }) => ({
        offer,
        used,
        capacity,
        type: garden.building.type,
        center: { ...garden.center },
      })),
  };
}

// the energy report of an apartment building in the last weekly tick
export function getHomeEnergyReport(
  center: HexCoordinates,
): HomeEnergyReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && getHomeReport(placed);
}

// the centers of the buildings that get a "no power connection" sign, after the
// last weekly tick
export function getPowerSignCenters(): HexCoordinates[] {
  return getPowerSigns({
    networks: getPowerNetworks(),
    unpowered: getUnpowered(),
    isSupplyingNow: getIsSupplyingNow(),
    energyAchieved: achieved.has("energy"),
  }).map(({ center }) => ({ ...center }));
}

// storages with charge and homes that feed rooftop energy into the grid
function getIsSupplyingNow(): (placed: PlacedBuilding) => boolean {
  const charged = new Set(
    getEnergyStorage()
      .storages.filter(({ stored }) => stored > 0)
      .map(({ placed }) => placed),
  );
  return (placed) =>
    charged.has(placed) || (getHomeReport(placed)?.exported ?? 0) > 0;
}

// the power networks of the last weekly tick
function getNetworkSummaries(): {
  summary: NetworkSummary;
  report: NetworkEnergyReport;
}[] {
  const isSupplyingNow = getIsSupplyingNow();
  return getNetworkEnergyReports().map((report) => ({
    report,
    summary: summarizeNetwork(report, isSupplyingNow, achieved.has("energy")),
  }));
}

// the network of a building as of the last weekly tick (used / produced) and,
// for a building without energy, why; undefined for buildings that took no
// part in the last tick
export function getBuildingNetwork(
  center: HexCoordinates,
):
  | { used: number; produced: number; reason: EnergyReason | undefined }
  | undefined {
  const placed = getPlacedBuilding(center);
  const found =
    placed &&
    getNetworkSummaries().find(({ report }) =>
      report.buildings.includes(placed),
    );
  if (!placed || !found) {
    return undefined;
  }
  const { summary, report } = found;
  return {
    used: summary.used,
    produced: summary.produced,
    reason: report.unpowered.includes(placed)
      ? getEnergyReason(summary)
      : undefined,
  };
}

// whether an offshore wind turbine is connected to land: its network holds a
// building that is no offshore wind turbine (a pylon at the coast)
export function isConnectedToLand(center: HexCoordinates): boolean {
  const placed = getPlacedBuilding(center);
  const network = placed && getPowerNetworks().networkOf.get(placed);
  return (
    network?.some(({ building }) => building.type !== "OffshoreWindTurbine") ??
    false
  );
}

// the networks for the energy page
export function getNetworkListingOfWeek(): NetworkListing {
  return getNetworkListing(getNetworkSummaries().map(({ summary }) => summary));
}

// what the production phases need to know about the population of the
// current week
const populationView: PopulationView = {
  countOccupants,
  isIdleCinema: (placed) => isIdleCinema(placed, currentWeek),
  isIdleBikeWorkshop: (placed) => isIdleBikeWorkshop(placed, currentWeek),
  isIdleVenue: (placed) => isIdleVenue(placed, currentWeek),
  isVenue,
  hasAudience: (placed) => hasAudience(placed, currentWeek),
  isSchool,
};

// distributes the energy of the given week (see productionTick.ts)
export function distributeEnergy(
  week = currentWeek,
  labor = Infinity,
  verticalDemand?: Map<PlacedBuilding, number>,
): EnergyDistribution {
  return distributeEnergyOf(
    getWeatherOfWeek(week),
    populationView,
    labor,
    currentResources.hydrogen,
    verticalDemand,
  );
}

export function calculateWeek(): GameState {
  const before = {
    resources: { ...currentResources },
    population: getPopulation(),
  };
  calculateDevelopment();
  // the end of week 1 is the first comparison for week 2
  previousWeek = currentWeek >= 1 ? before : undefined;
  currentWeek++;
  regrowClearedLand(currentWeek);
  expandBoardIfNeeded();
  // everything since the end of the week before: the player's clearing and
  // building as well as the tick's completions and regrowth
  currentEcologyReport = buildEcologyReport({
    week: currentWeek,
    ...takeEcologyChanges(currentWeek),
    forestEcology: BuildingDefinition.Forest.ecology,
  });
  // the workplaces of the week come first: the way to work counts in the
  // satisfaction of the completed week, which sets the efficiency of the next one
  updateWorkplaces();
  workEfficiency = getWorkEfficiency(getSatisfaction());
  return getState();
}

// ecology in percent, derived from the board: 100 % means all tiles are forest
// (kept until the board, a stand or the week changes)
let ecologyCache: { key: string; value: number } | undefined;

function getEcology(): number {
  const key = `${getBoardVersion()}:${getStandsVersion()}:${currentWeek}`;
  if (ecologyCache?.key !== key) {
    ecologyCache = { key, value: calculateEcology() };
  }
  return ecologyCache.value;
}

function calculateEcology(): number {
  const { sum, tiles } = getEcologyTotals(currentWeek); // kept by the board
  const ecology = (sum / (tiles * BuildingDefinition.Forest.ecology)) * 100;
  return Math.min(Math.max(ecology, 0), 100);
}

// the wind turbine noise points per worker of the staffed workplace at a
// center in the last week (0: not staffed or out of reach of the turbines)
export function getWorkNoisePenaltyAt(center: HexCoordinates): number {
  const key = `${center.q},${center.r}`;
  // all slots at a center (facilities of a house) share the same tiles
  const slot = getWorkSlots().find(
    (candidate) => candidate.key === key || candidate.key.startsWith(`${key}:`),
  );
  return slot ? getWorkNoisePenalty(slot.tiles, getTurbineCenters()) : 0;
}

// satisfaction per resident from ecology, labor, food and school of the last
// completed week
// (kept until one of its inputs changes)
let satisfactionCache: { key: string; report: SatisfactionReport } | undefined;

function getSatisfactionReport(): SatisfactionReport {
  const workNoise = getWorkNoise(getWorkSlots(), getTurbineCenters());
  const ecology = getEcology();
  const key = [
    workplacesVersion,
    currentWeek,
    getPopulationVersion(),
    getBoardVersion(),
    ecology,
    currentWorkShare,
    currentFoodFactor,
    workNoise.workers,
    workNoise.points,
  ].join(":");
  if (satisfactionCache?.key !== key) {
    satisfactionCache = {
      key,
      report: calculateSatisfaction(
        getSatisfactionResidents(currentWeek, getCommutes()),
        {
          ecology,
          workShare: currentWorkShare,
          foodFactor: currentFoodFactor,
          workNoise,
        },
      ),
    };
  }
  return satisfactionCache.report;
}

function getSatisfaction(): number {
  return getSatisfactionReport().satisfaction;
}

// ecology and weather (drought, frost) of the week
// (per farm: its finished panels over the fields soften a drought)
function getHarvestFactor(
  placed?: PlacedBuilding,
  ecologyFactor = getEcologyHarvestFactor(),
): number {
  return (
    ecologyFactor *
    getHarvestWeatherFactor(
      weatherSeed,
      currentWeek,
      placed &&
        getExtensionDroughtFactor(placed.extensions, placed.building.type),
    )
  );
}

function getEcologyHarvestFactor(): number {
  const ecology = getEcology();
  if (ecology >= 90) {
    return 1;
  }
  if (ecology <= 50) {
    return 0.5;
  }
  return 0.5 + ((ecology - 50) / 40) * 0.5;
}

function getAvailableHousing(): number {
  let availableHousing = 0;
  for (const placed of getPlacedBuildings()) {
    availableHousing += getPlacedResident(placed);
  }
  return availableHousing;
}

// growth that satisfaction and housing allow, regardless of food
function getPossibleGrowth(): number {
  const growth = Math.min(
    Math.ceil((getPopulation() * 0.1 * getSatisfaction()) / 100),
    getAvailableHousing() - getPopulation(),
  );
  return Math.max(growth, 0);
}

// the food of the week per building type, from the reports of the producers
function getFoodProduction(): FoodProduction[] {
  const byType = new Map<BuildingType, number>();
  for (const placed of getPlacedBuildings()) {
    if (placed.building.produces.food > 0) {
      byType.set(
        placed.building.type,
        (byType.get(placed.building.type) ?? 0) +
          getReport(placed)!.produced.food,
      );
    }
  }
  return [...byType].map(([type, amount]) => ({ type, amount }));
}

// the construction sites of the week that just ran, before the finished ones
// become buildings
function buildSiteReport(week: number): ConstructionWeekReport {
  return {
    week,
    sites: getSiteQueue().map((site) => {
      const finished = site.remainingWork! <= 0;
      const total = site.building.cost.labor;
      const { status, missing, missingAll } = getSiteProgress(site);
      return {
        id: site.sequence,
        type: site.building.type,
        center: { ...site.center },
        percent: finished
          ? 100
          : Math.floor(((total - site.remainingWork!) / total) * 100),
        builders: getBuilders(site),
        status: finished ? "finished" : (status ?? "working"),
        ...(site.extension && { extension: site.extension }),
        ...(missing && { missing }),
        ...(missingAll && { missingAll: missingAll.map((m) => m.resource) }),
      };
    }),
  };
}

// the order in which the building types get the workers that are left (see
// staffingOrder.ts); a change takes effect in the next weekly tick
let staffingOrder: StaffingPlace[] = [...DEFAULT_STAFFING_ORDER];

// the construction sites always count, a type once its first building is finished
const isPlaceInUse: InUse = (place) =>
  place === "Construction" || getPlaceTypes(place).some(hasFinishedBuilding);

// a finished building of the place consumes water
function consumesWater(place: StaffingPlace): boolean {
  const types = getPlaceTypes(place);
  return getPlacedBuildings().some(
    ({ building }) =>
      building.consumes.water > 0 && types.includes(building.type),
  );
}

// a building type (or the construction sites) as the place it is staffed in
function resolvePlace(
  type: BuildingType | "Construction",
): StaffingPlace | undefined {
  return type === "Construction" ? type : getPlaceOf(type);
}

export type StaffingPosition = {
  position: number; // 1 = first, among the places in use
  count: number; // places in use
  above?: StaffingPlace; // the neighbors in use
  below?: StaffingPlace;
};

// where the type is staffed among the places in use (undefined: no place or
// not in use)
export function getStaffingPosition(
  type: BuildingType | "Construction",
): StaffingPosition | undefined {
  const place = resolvePlace(type);
  const inUse = getPlacesInUse(staffingOrder, isPlaceInUse);
  const index = place ? inUse.indexOf(place) : -1;
  if (index < 0) {
    return undefined;
  }
  return {
    position: index + 1,
    count: inUse.length,
    above: inUse[index - 1],
    below: inUse[index + 1],
  };
}

type Move = typeof moveUp;

function moveStaffing(type: BuildingType | "Construction", move: Move) {
  const place = resolvePlace(type);
  if (place && isPlaceInUse(place)) {
    staffingOrder = move(staffingOrder, place, isPlaceInUse);
  }
}

export function moveStaffingUp(type: BuildingType | "Construction") {
  moveStaffing(type, moveUp);
}

export function moveStaffingDown(type: BuildingType | "Construction") {
  moveStaffing(type, moveDown);
}

export function moveStaffingToTop(type: BuildingType | "Construction") {
  moveStaffing(type, moveToTop);
}

export function resetStaffingOrder() {
  staffingOrder = [...DEFAULT_STAFFING_ORDER];
}

// whether the order differs from the start order
export function isStaffingOrderChanged(): boolean {
  return !isDefaultOrder(staffingOrder);
}

// the whole order of the places, for tests and the weekly tick's reports
export function getStaffingOrder(): readonly StaffingPlace[] {
  return [...staffingOrder];
}

// Puts the food of the week into the stores: the residents ate `eaten` beyond
// the granted food, first from the stocks in placement order, then from the
// harvest of the week; what is left of the harvest goes into the stock of its
// producer first, then into the others in placement order (what fits nowhere
// is lost); the stocks never hold more than the food of the state.
function storeFood(eaten: number, food: number) {
  const storages = getMaterialStorages("food");
  const wanted = Math.max(0, eaten);
  let rest = wanted - takeInOrder(storages, "food", wanted);
  for (const placed of getPlacedBuildings()) {
    if (placed.building.produces.food > 0) {
      const harvest = getReport(placed)!.produced.food;
      const used = Math.min(harvest, rest);
      rest -= used;
      addToStocks(storages, "food", harvest - used, placed);
    }
  }
  trimStocks(storages, "food", food, { q: 0, r: 0 });
}

function calculateDevelopment() {
  startWeek();
  // residents who die of old age leave before hunger and growth; labor is not
  // stockpiled: it equals the adults
  // (the parents who stay at home with small children do not count)
  const { adults, atHome, foodDemand } = ageResidents(
    currentWeek,
    hasFinishedBuilding,
  );
  // life stages count by the age in the week that starts
  const stageWeek = currentWeek + 1;
  let labor = adults;

  // food producers get labor before all other buildings, but only as much
  // as this week's demand and the possible growth need; the food stock
  // stays a buffer
  const openingFood = currentResources.food;
  const foodDemandRows = getFoodDemandRows(stageWeek);
  const ecologyFactor = getEcologyHarvestFactor();
  const harvestFactor = (placed: PlacedBuilding) =>
    getHarvestFactor(placed, ecologyFactor);
  // demand plus the growth or the free storage space (whichever is more) that
  // the food stock does not cover
  const possibleGrowth = getPossibleGrowth();
  const foodCapacity = getCapacity().food;
  const foodTarget =
    foodDemand +
    Math.max(0, Math.max(possibleGrowth, foodCapacity) - currentResources.food);

  // energy is a weekly flow: only the surplus of this week is left
  // storages with labor demand are staffed first; the vertical farms ask for
  // the energy of the food that the other producers leave missing
  // (a farm in another network only asks for what the older farms are not
  // granted, found by a first distribution with the full plan)
  const verticalPlan = planVerticalFarms(
    labor,
    foodTarget,
    harvestFactor,
    workEfficiency,
    currentWeek,
  );
  const energy = distributeEnergy(
    currentWeek,
    labor,
    capVerticalDemand(
      verticalPlan,
      distributeEnergy(currentWeek, labor, verticalPlan).verticalFarms,
      getMissingFood(
        labor,
        foodTarget,
        harvestFactor,
        workEfficiency,
        currentWeek,
      ).missingFood,
    ),
  );
  currentResources.energy = applyEnergy(energy);
  labor -= energy.storageWorkers + energy.fuelCellWorkers;
  currentResources.hydrogen = Math.max(
    0,
    currentResources.hydrogen - energy.hydrogenUsed,
  );

  const {
    food: producedFood,
    workers: foodWorkers,
    waterWorkers,
    unusedEnergy,
  } = produceFood(
    labor,
    foodTarget,
    harvestFactor,
    workEfficiency,
    currentWeek,
    getCapacity(),
  );
  labor -= foodWorkers + waterWorkers;
  currentResources.energy += unusedEnergy; // reserved but not used
  // the food that belongs to no building
  const grantedFood = Math.max(
    0,
    currentResources.food - getTotalStock(getMaterialStorages("food"), "food"),
  );
  // TODO food should spoil later
  const availableFood = currentResources.food + producedFood;
  currentFoodBalance = producedFood - foodDemand;
  currentFoodFactor = getFoodFactor(availableFood, foodDemand);

  const fed = feedResidents(
    { availableFood, foodDemand, possibleGrowth, foodCapacity, labor },
    currentWeek,
    hasFinishedBuilding,
  );
  currentResources.food = fed.food;
  storeFood(Math.min(availableFood, foodDemand) - grantedFood, fed.food);
  labor = fed.labor;
  currentFoodReport = buildFoodReport({
    week: currentWeek + 1,
    opening: openingFood,
    production: getFoodProduction(),
    demand: foodDemandRows,
    closing: fed.food,
  });
  // supermarkets take the workers that are left, before the places of the
  // adjustable order
  const shops = staffSupermarkets(labor, currentWeek);
  reportStaffing(
    shops.staffing.map(({ supermarket, workers, needed }) => ({
      school: supermarket,
      workers,
      needed,
    })),
  );
  labor -= shops.workers;
  // the passenger trains: seats, drivers (before the goods transport) and the
  // energy of the trains that run
  const workTiles = new Map<number, HexCoordinates>();
  const slotTiles = new Map(
    getWorkSlots().map((slot) => [slot.key, slot.tiles[0]]),
  );
  for (const [id, slotKey] of workplaces) {
    const tile = slotTiles.get(slotKey);
    if (tile) {
      workTiles.set(id, tile);
    }
  }
  const rail = staffRail(
    labor,
    currentResources.energy,
    currentWeek,
    workTiles,
  );
  labor -= rail.drivers;
  currentResources.energy = Math.max(0, currentResources.energy - rail.energy);
  // the trips that are due arrive, trips under way keep their workers, new
  // trips start with the goods in stock and one free worker each
  const arrived = arriveTrips(currentResources, labor, getCapacity());
  const started = startTrips(
    arrived.resources,
    getCapacity(),
    carriersAvailable ? labor - arrived.workers : 0,
  );
  const carriers = arrived.workers + started.workers;
  boundCarriers = carriers;
  labor -= carriers;
  currentResources = { ...started.resources, labor };
  // the places of the adjustable order share the workers that are left, one
  // after the other; the rows of the workforce count by kind of work
  const rows = {
    education: 0,
    production: 0,
    forestry: 0,
    construction: 0,
    maintenance: 0,
  };
  const staffedTheaters = new Set<PlacedBuilding>();
  let waterDone = false;
  const staffWater = () => {
    waterDone = true;
    const water = runWater(currentResources, getCapacity(), workEfficiency);
    currentResources = water.resources;
    rows.forestry += water.workers;
  };
  for (const place of staffingOrder) {
    // the wells and waterworks work directly before the first place with a
    // finished building that consumes water
    if (!waterDone && consumesWater(place)) {
      staffWater();
    }
    switch (place) {
      case "School": {
        const { teachers, staffing } = staffSchools(
          currentResources.labor,
          stageWeek,
        );
        reportStaffing(staffing);
        currentResources.labor -= teachers;
        rows.education += teachers;
        break;
      }
      case "Daycare": {
        const daycares = staffDaycares(currentResources.labor, currentWeek);
        reportStaffing(
          daycares.staffing.map(({ daycare, workers, needed }) => ({
            school: daycare,
            workers,
            needed,
          })),
        );
        currentResources.labor -= daycares.workers;
        rows.education += daycares.workers;
        break;
      }
      case "CareCenter": {
        const care = staffCareCenters(currentResources.labor, currentWeek);
        reportStaffing(
          care.staffing.map(({ center, workers, needed }) => ({
            school: center,
            workers,
            needed,
          })),
        );
        currentResources.labor -= care.workers;
        rows.production += care.workers;
        break;
      }
      case "Sawmill": {
        const sawmills = runSawmills(
          currentResources,
          getCapacity(),
          workEfficiency,
        );
        currentResources = sawmills.resources;
        rows.production += sawmills.workers;
        break;
      }
      case "Woodcutter": {
        const woodcutters = runWoodcutters(
          currentResources,
          workEfficiency,
          currentWeek,
        );
        currentResources = woodcutters.resources;
        rows.forestry += woodcutters.workers;
        break;
      }
      case "Construction": {
        // maintenance takes the workers that are left, directly before
        // construction
        const maintained = maintainBuildings(
          getPlacedBuildings(),
          currentResources.labor,
        );
        rows.maintenance += maintained.workers;
        const labor = currentResources.labor - maintained.workers;
        // the orders are delivered from the yards and the stocks before
        // construction; the sites only work with the material that is on the
        // site
        const constructed = construct(
          labor,
          deliverOrders(currentResources, getCapacity()),
        );
        currentResources = constructed.resources;
        currentResources.labor = labor - constructed.workers;
        rows.construction += constructed.workers;
        currentSiteReport = buildSiteReport(currentWeek + 1);
        break;
      }
      case "Theater":
      case "MusicSchool": {
        // the actors and teachers; the leisure access depends on them
        const theaters = staffTheaters(currentResources, populationView, place);
        currentResources = theaters.resources;
        rows.production += theaters.workers;
        for (const theater of theaters.staffed) {
          staffedTheaters.add(theater);
        }
        break;
      }
      default: {
        const result = runProduction(
          place,
          currentResources,
          getCapacity(),
          workEfficiency,
          populationView,
        );
        currentResources = result.resources;
        rows.forestry += result.workers;
      }
    }
  }
  if (!waterDone) {
    staffWater();
  }
  const rest = runRemainingProductions(
    currentResources,
    getCapacity(),
    workEfficiency,
  );
  rows.forestry += rest.workers;
  // the settlers' camps gather wood last, with the labor that is left
  const camps = runSettlersCamps(rest.resources, currentWeek);
  // rounding errors of the stocks must not leave an amount below zero
  currentResources = snapResources(camps.resources);
  syncStocks({ q: 0, r: 0 });
  // the free labor is between 0 and the adults; without adults there is no
  // share and no penalty
  if (adults === 0) {
    currentFreeLaborShare = null;
    currentWorkShare = 0;
  } else {
    const freeLaborShare = currentResources.labor / adults;
    currentFreeLaborShare = freeLaborShare * 100;
    currentWorkShare = 1 - freeLaborShare;
  }
  // the leisure time is allocated with the work share of this tick, the same
  // that the satisfaction uses
  updateLeisureAccess(
    currentWeek,
    (site) => getReport(site)!.workers > 0,
    (theater) => staffedTheaters.has(theater),
    currentWorkShare,
  );
  setWorkforce({
    food: foodWorkers,
    education: rows.education,
    atHome,
    transport: carriers + rail.drivers,
    construction: rows.construction,
    maintenance: rows.maintenance,
    production: rows.production + energy.storageWorkers + shops.workers,
    forestry: rows.forestry + camps.workers + waterWorkers,
    free: currentResources.labor,
  });
  // sites finished this week take part from the next week on
  collectCompletedBuildings();
}

// the forest of a woodcutter for its inspector: the tiles and stands now, the
// harvest and its limit of the last weekly tick
export type ForestReport = {
  tiles: number; // eligible forest tiles in reach
  mature: number;
  saplings: number;
  harvested: number; // wood last week
  limit?: BuildingReport["woodLimit"];
};

export function getForestReport(
  center: HexCoordinates,
): ForestReport | undefined {
  const placed = getPlacedBuilding(center);
  // only finished woodcutters and camps harvest; a construction site has no
  // forest yet
  const type = placed?.building.type;
  if (
    !placed ||
    (type !== "Woodcutter" && type !== "SettlersCamp") ||
    placed.remainingWork !== undefined
  ) {
    return undefined;
  }
  const woodcutters = getPlacedBuildings().filter(
    ({ building }) => building.type === "Woodcutter",
  );
  let tiles: HexCoordinates[];
  if (type === "Woodcutter") {
    tiles = assignHarvestTiles(woodcutters).get(placed)!;
  } else {
    // the camp only gathers on the tiles no woodcutter harvests
    const taken = new Set<string>();
    for (const claimed of assignHarvestTiles(woodcutters).values()) {
      for (const { q, r } of claimed) {
        taken.add(`${q},${r}`);
      }
    }
    tiles = assignHarvestTiles([placed])
      .get(placed)!
      .filter(({ q, r }) => !taken.has(`${q},${r}`));
  }
  const report = getReport(placed);
  return {
    tiles: tiles.length,
    mature: countMatureStands(tiles, currentWeek),
    saplings: tiles.reduce(
      (sum, tile) =>
        sum + getStandState(getPlacedBuilding(tile)!, currentWeek).saplings,
      0,
    ),
    harvested: report?.produced.wood ?? 0,
    limit: report?.woodLimit,
  };
}

// What the next weekly tick reads of the game rules as plain data: resources,
// week, seeds, achievements, size of the city, efficiency, staffing order, the
// board at the end of the last week (the baseline of the ecology report), the
// previous week and the figures and reports of the last tick. Not saved: cheats,
// announcements that were not shown yet and the buildings finished but not yet
// taken by the view.
export type GameSave = {
  resources: Resources;
  week: number;
  weatherSeed: number;
  achieved: Resource[];
  audienceReached: boolean;
  citySizeLevel: number;
  workEfficiency: number;
  staffingOrder: StaffingPlace[];
  ecologyBaseline: {
    typeNames: string[];
    locations: string; // Int32 pairs q, r
    types: string; // Uint8 numbers of typeNames
    ecologies: string; // Float64
    sites: string; // Uint8, 1 for a construction site
  };
  previousWeek: NonNullable<GameState["previousWeek"]> | null;
  foodBalance: number;
  foodFactor: number;
  workShare: number;
  freeLaborShare: number | null;
  foodReport: FoodReport | null;
  siteReport: ConstructionWeekReport | null;
  ecologyReport: EcologyReport | null;
  // the assigned workplaces: resident IDs (Int32), the index in `workplaceKeys`
  // of each one (Int32)
  workplaceIds: string;
  workplaceKeys: string[];
  workplaceIndexes: string;
};

export function exportGame(): GameSave {
  // the board at the end of the last completed week
  const ecologyBaseline = exportEcologyBaseline(currentWeek);
  const typeNames = [
    ...new Set(ecologyBaseline.map(({ type }) => type as string)),
  ];
  const workplaceKeys = [...new Set(workplaces.values())];
  return {
    resources: { ...currentResources },
    week: currentWeek,
    weatherSeed,
    achieved: [...achieved],
    audienceReached,
    citySizeLevel,
    workEfficiency,
    staffingOrder: [...staffingOrder],
    ecologyBaseline: {
      typeNames,
      locations: encodeInts(
        ecologyBaseline.flatMap(({ location }) =>
          location.split(",").map(Number),
        ),
      ),
      types: encodeColumn(
        Uint8Array.from(
          ecologyBaseline.map(({ type }) => typeNames.indexOf(type)),
        ),
      ),
      ecologies: encodeFloats(ecologyBaseline.map(({ ecology }) => ecology)),
      sites: encodeColumn(
        Uint8Array.from(ecologyBaseline.map(({ site }) => Number(site))),
      ),
    },
    previousWeek: previousWeek ?? null,
    foodBalance: currentFoodBalance,
    foodFactor: currentFoodFactor,
    workShare: currentWorkShare,
    freeLaborShare: currentFreeLaborShare,
    foodReport: currentFoodReport ?? null,
    siteReport: currentSiteReport ?? null,
    ecologyReport: currentEcologyReport ?? null,
    workplaceIds: encodeInts(workplaces.keys()),
    workplaceKeys,
    workplaceIndexes: encodeInts(
      [...workplaces.values()].map((key) => workplaceKeys.indexOf(key)),
    ),
  };
}

// A save without food stocks (older than the food stocks) holds its food in
// the supermarkets first, then in the producers; the rest is granted food.
function placeSavedFood() {
  const storages = getMaterialStorages("food");
  if (storages.some((placed) => placed.stock?.food !== undefined)) {
    return;
  }
  const isProducer = (placed: PlacedBuilding) =>
    placed.building.produces.food > 0;
  addToStocks(
    [
      ...storages.filter((placed) => !isProducer(placed)),
      ...storages.filter(isProducer),
    ],
    "food",
    currentResources.food,
  );
}

// Brings the game rules back; impossible data throws before any state changes.
export function restoreGame(data: GameSave) {
  const isResources = (value: Resources) =>
    Object.keys(emptyResources).every((key) =>
      isNumber(value[key as Resource]),
    );
  check(isResources(data.resources), "resources");
  check(
    isInteger(data.week) && data.week >= 0 && isInteger(data.weatherSeed),
    "week",
  );
  check(
    Array.isArray(data.achieved) &&
      data.achieved.every((resource) => resource in emptyResources),
    "achieved",
  );
  check(typeof data.audienceReached === "boolean", "audience");
  check(
    isInteger(data.citySizeLevel) &&
      data.citySizeLevel >= 0 &&
      data.citySizeLevel < CITY_SIZES.length,
    "city size",
  );
  check(isNumber(data.workEfficiency), "work efficiency");
  check(
    Array.isArray(data.staffingOrder) &&
      data.staffingOrder.length === DEFAULT_STAFFING_ORDER.length &&
      DEFAULT_STAFFING_ORDER.every((place) =>
        data.staffingOrder.includes(place),
      ),
    "staffing order",
  );
  check(
    [data.foodBalance, data.foodFactor, data.workShare].every(isNumber),
    "figures of the last tick",
  );
  check(
    data.freeLaborShare === null || isNumber(data.freeLaborShare),
    "free labor share",
  );
  check(
    data.previousWeek === null ||
      (isResources(data.previousWeek.resources) &&
        isInteger(data.previousWeek.population)),
    "previous week",
  );
  const baseline = data.ecologyBaseline;
  const locations = decodeInts(baseline.locations);
  const types = decodeColumn(Uint8Array, baseline.types, locations.length / 2);
  const ecologies = decodeColumn(
    Float64Array,
    baseline.ecologies,
    types.length,
  );
  const sites = decodeColumn(Uint8Array, baseline.sites, types.length);
  check(
    Array.isArray(baseline.typeNames) &&
      types.every(
        (type) =>
          type < baseline.typeNames.length &&
          Object.prototype.hasOwnProperty.call(
            BuildingDefinition,
            baseline.typeNames[type],
          ),
      ),
    "types of the ecology baseline",
  );
  const workplaceIds = decodeInts(data.workplaceIds);
  const workplaceIndexes = decodeInts(data.workplaceIndexes);
  check(
    Array.isArray(data.workplaceKeys) &&
      data.workplaceKeys.every((key) => typeof key === "string") &&
      workplaceIndexes.every(
        (index) => index >= 0 && index < data.workplaceKeys.length,
      ),
    "workplaces",
  );
  const restoredWorkplaces = zip(
    workplaceIds,
    workplaceIndexes.map((index) => data.workplaceKeys[index]),
  );
  const restoredBaseline = Array.from(types, (type, i) => ({
    location: `${locations[2 * i]},${locations[2 * i + 1]}`,
    type: baseline.typeNames[type] as BuildingType,
    ecology: ecologies[i],
    site: sites[i] === 1,
  }));

  currentResources = { ...data.resources };
  placeSavedFood();
  currentWeek = data.week;
  weatherSeed = data.weatherSeed;
  achieved.clear();
  for (const resource of data.achieved) {
    achieved.add(resource);
  }
  audienceReached = data.audienceReached;
  citySizeLevel = data.citySizeLevel;
  workEfficiency = data.workEfficiency;
  staffingOrder = [...data.staffingOrder];
  restoreEcologyBaseline(restoredBaseline, data.week);
  previousWeek = data.previousWeek ?? undefined;
  currentFoodBalance = data.foodBalance;
  currentFoodFactor = data.foodFactor;
  currentWorkShare = data.workShare;
  currentFreeLaborShare = data.freeLaborShare;
  currentFoodReport = data.foodReport ?? undefined;
  currentSiteReport = data.siteReport ?? undefined;
  currentEcologyReport = data.ecologyReport ?? undefined;
  workplaces = restoredWorkplaces;
  workplacesVersion++;
  commuteCache = undefined;
  announcements = [];
  sizeAnnouncements = [];
  completedBuildings = [];
  finishedTypes = undefined;
  ecologyCache = undefined;
  satisfactionCache = undefined;
}
