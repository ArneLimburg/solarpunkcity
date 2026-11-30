import {
  completeSites,
  getBuilding,
  getBuildings,
  getPlacedBuilding,
  getPlacedBuildings,
  getConstructionSites,
  workOnSite,
  getFootprint,
  getFootprintRadius,
  getTileBuildings,
  isOnBoard,
  placeBuilding,
  regrowClearedLand,
  setBuilding,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import {
  BuildingDefinition,
  type Building,
  type BuildingType,
} from "./gameDefinitions";
import {
  addResources,
  emptyResources,
  hasEnoughResources,
  subtractResources,
  type Resources,
} from "./resources";
import {
  INITIAL_ACHIEVED,
  getNewlyUnlocked,
  getProducedResources,
  isUnlocked,
  type Resource,
} from "./achievements";
import { assignHomes, getOccupantIds, type Assignments } from "./housing";
import {
  getHomeEnergy,
  isHome,
  milli,
  toHomeEnergyReport,
  type HomeEnergy,
  type HomeEnergyReport,
} from "./homeEnergy";
import {
  addResident,
  createRoster,
  random,
  hexDistance,
  removeResidents,
  syncRoster,
  type Resident,
} from "./settlers";
import {
  BIRTH_SHARE,
  findBirthHome,
  getLeavers,
  type Household,
} from "./families";
import {
  countForestTiles,
  createLeisureState,
  hasLeisureFactor,
  isCinemaViewer,
  NEIGHBORHOOD_RADIUS,
  updateLeisure,
  type GardenSite,
  type LeisureResident,
} from "./leisure";
import {
  calculateSatisfaction,
  getFoodFactor,
  getWorkEfficiency,
  type FactorReport,
  type SatisfactionReport,
} from "./satisfaction";
import {
  ADULT_AGE,
  getLifeStage,
  getDeaths,
  getFoodDemand,
  getWorkingResidentIds,
  MAX_LIFE_AGE,
} from "./lifeStages";
import { ageInWeek, birthTime } from "./calendar";
import {
  countNearestChildren,
  createEnrollments,
  getGradeRows,
  getPlaces,
  getQualification,
  getReachableSchools,
  LARGE_SCHOOL_PLACES,
  SCHOOL_PLACES,
  getSchoolStatus,
  getTeachersNeeded,
  isSchoolAge,
  updateEnrollments,
  type SchoolChild,
  type SchoolSite,
  type SchoolStatus,
} from "./schools";
import type { WorkSlot } from "./tasks";
import {
  assignHarvestTiles,
  countMatureStands,
  cutNearestStands,
  getWoodLimit,
  getWoodOutput,
  WOOD_PER_WORKER,
  type WoodLimit,
} from "./woodcutter";
import { getMatureStands, getStandState } from "./forestStands";
import {
  getHarvestWeatherFactor,
  getWeather,
  isDrought,
  isFrost,
  type Weather,
} from "./weather";

// drawn once at game start; the weather of a week is derived from it
const weatherSeed = Math.floor(Math.random() * 2 ** 32);

export const INITIAL_RESOURCES: Resources = {
  ...emptyResources,
  wood: 0,
  food: 0,
};
let currentResources: Resources = { ...INITIAL_RESOURCES };
export const INITIAL_POPULATION = 2;
let currentPopulation = INITIAL_POPULATION;
// one record per person, in sync with the population
const roster = createRoster(Math.floor(Math.random() * 2 ** 32));
syncRoster(roster, INITIAL_POPULATION);
// the resources the settlement has achieved; permanent for the game
const achieved = new Set<Resource>(INITIAL_ACHIEVED);

// whether new residents may draw a hobby that needs this building type
function isTypeUnlocked(type: BuildingType): boolean {
  return isUnlocked(type, achieved);
}

// adds what the finished buildings produce; called before anything reads or
// replaces buildings, so a demolished producer has been counted already
function updateAchievements() {
  for (const { building } of getPlacedBuildings()) {
    for (const resource of getProducedResources(building.type)) {
      if (!achieved.has(resource)) {
        achieved.add(resource);
        announcements.push({
          resource,
          building: building.type,
          unlocked: getNewlyUnlocked(resource, achieved),
        });
      }
    }
  }
}

// achievements that are announced, in the order of their announcement
const ANNOUNCED_RESOURCES: Resource[] = ["energy", "planks"];
export type Announcement = {
  resource: Resource;
  building: BuildingType; // the finished building that produced it first
  unlocked: BuildingType[]; // the building types it unlocked
};
let announcements: Announcement[] = [];

// the achievements reached since the last call, each only once
export function takeAnnouncements(): Announcement[] {
  updateAchievements();
  const taken = announcements
    .filter(({ resource }) => ANNOUNCED_RESOURCES.includes(resource))
    .sort(
      (a, b) =>
        ANNOUNCED_RESOURCES.indexOf(a.resource) -
        ANNOUNCED_RESOURCES.indexOf(b.resource),
    );
  announcements = [];
  return taken;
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
}

// the home of every housed resident (resident ID -> placed building)
const homes: Assignments = new Map();

// brings the home assignments in line with the roster and the finished
// buildings; called whenever one of them changes
function updateHomes() {
  const minorParents = new Map(
    roster.residents
      .filter(({ birthDate }) => ageInWeek(birthDate, currentWeek) < ADULT_AGE)
      .map(({ id, parentIds }) => [id, parentIds]),
  );
  assignHomes(
    homes,
    roster.residents.map(({ id }) => id),
    getPlacedBuildings().filter(({ building }) => building.resident > 0),
    minorParents,
  );
}

// the home of a resident, undefined if they are unhoused
export function getHome(residentId: number): PlacedBuilding | undefined {
  return homes.get(residentId);
}

// the footprint of the home of every housed resident, by resident ID
export function getHomeTiles(): Map<number, HexCoordinates[]> {
  return new Map(
    [...homes].map(([id, home]) => [
      id,
      getFootprint(home.center, getFootprintRadius(home.building.size)),
    ]),
  );
}

// the residents who live in a placed building, in arrival order
export function getOccupants(home: PlacedBuilding): Resident[] {
  const ids = new Set(getOccupantIds(homes, home));
  return roster.residents.filter(({ id }) => ids.has(id));
}
// who has a school place and who waits for one
const enrollments = createEnrollments<PlacedBuilding>();

// the gardens the gardeners keep and who had leisure access in the last tick
const leisureState = createLeisureState<PlacedBuilding>();
let leisureAccess = new Set<number>();

// the school status of a resident in the current week: undefined outside the
// school ages 6-17 and for unknown residents
export function getResidentSchoolStatus(
  residentId: number,
): SchoolStatus | undefined {
  const resident = roster.residents.find(({ id }) => id === residentId);
  return (
    resident &&
    getSchoolStatus(
      enrollments,
      residentId,
      ageInWeek(resident.birthDate, currentWeek),
    )
  );
}
let currentFoodBalance = 0;
let currentWeek = 0;
updateHomes();
// free labor share of the last weekly tick in percent; the labor factor
// derived from it is what residents judge in the next tick (no previous
// week at game start: 100 %)
let currentFreeLaborShare: number | null = 0;
let currentLaborFactor = 100;
// food factor of the last weekly tick (no previous week at game start: 100)
let currentFoodFactor = 100;
// output multiplier of worker-based production, from the satisfaction of the
// previous completed week (no previous week at game start: 1)
let workEfficiency = 1;

// labor factor in percent for a free labor share between 0 and 1: overloaded
// residents (no free time) and unemployed residents are less satisfied
export function getLaborFactor(freeLaborShare: number): number {
  if (freeLaborShare < 0.1) {
    return 50 + (freeLaborShare / 0.1) * 50;
  }
  if (freeLaborShare <= 0.25) {
    return 100;
  }
  if (freeLaborShare >= 0.75) {
    return 0;
  }
  return ((0.75 - freeLaborShare) / 0.5) * 100;
}

// why a building with production did not produce
export type BuildingStatus = "not-needed" | "no-workers" | "missing-resources";

// what a building did in the last weekly tick
export type BuildingReport = {
  workers: number; // assigned workers
  produced: Resources;
  consumed: Resources; // including labor (= workers)
  status?: BuildingStatus;
  woodLimit?: WoodLimit; // woodcutters only
};

// what a school did in the last weekly tick (for its inspector)
export type SchoolReport = {
  teachers: number;
  maxTeachers: number;
  used: number; // places in use
  places: number; // usable places
  waiting: number; // children whose nearest school it is and who have no place
  grades: { grade: number; count: number }[];
  students: Resident[]; // ordered by grade
};
let schoolReports = new Map<PlacedBuilding, SchoolReport>();

export function getSchoolReport(
  center: HexCoordinates,
): SchoolReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && schoolReports.get(placed);
}

// consumers that got no energy in the current weekly tick
let unpoweredBuildings = new Set<PlacedBuilding>();

// energy report of the last weekly tick per apartment building
let homeEnergy = new Map<PlacedBuilding, HomeEnergyReport>();

// reports of the last week by placed building; a replaced or new building has none
let reports = new Map<PlacedBuilding, BuildingReport>();

// the workers per construction site of the last weekly tick
let siteWorkers = new Map<PlacedBuilding, number>();

// the work slot of a placed building: its footprint and `workers` places
export function toWorkSlot(placed: PlacedBuilding, workers: number): WorkSlot {
  return {
    key: `${placed.center.q},${placed.center.r}`,
    tiles: getFootprint(
      placed.center,
      getFootprintRadius(placed.building.size),
    ),
    workers,
  };
}

// the places the last weekly tick staffed (buildings and construction sites);
// settlers walk to them, the numbers are those of the building reports
export function getWorkSlots(): WorkSlot[] {
  const slots: WorkSlot[] = [];
  for (const [placed, { workers }] of reports) {
    if (workers > 0) {
      slots.push(toWorkSlot(placed, workers));
    }
  }
  for (const [site, workers] of siteWorkers) {
    slots.push(toWorkSlot(site, workers));
  }
  return slots;
}

// the IDs of the adults who work in the current week
export function getWorkerIds(): number[] {
  return getWorkingResidentIds(roster.residents, currentWeek);
}

export function getBuildingReport(
  center: HexCoordinates,
): BuildingReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && reports.get(placed);
}

// the builders of the last weekly tick by construction site; a site placed
// since then has none
let siteBuilders = new Map<PlacedBuilding, number>();

// how far a construction site is
export type ConstructionReport = {
  percent: number; // completed work, rounded down
  remainingWork: number; // worker-weeks
  builders: number; // assigned in the last completed week
  weeks?: number; // estimate at that work rate, only with builders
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
  const { remainingWork } = placed;
  const builders = siteBuilders.get(placed) ?? 0;
  const total = placed.building.cost.labor;
  return {
    percent: Math.floor(((total - remainingWork) / total) * 100),
    remainingWork,
    builders,
    ...(builders > 0 && { weeks: Math.ceil(remainingWork / builders) }),
  };
}

// the wood a finished storage holds: the stock fills the storages in placement
// order up to their capacity, what is above the capacity of all of them stays
// with the last one, so the shown stocks add up to the stock
export function getStoredWood(center: HexCoordinates): number {
  const storages = getPlacedBuildings()
    .filter(({ building }) => (building.storage?.wood ?? 0) > 0)
    .sort((a, b) => a.sequence - b.sequence);
  let rest = currentResources.wood;
  for (const [index, storage] of storages.entries()) {
    const isLast = index === storages.length - 1;
    const stored = isLast
      ? rest
      : Math.min(rest, storage.building.storage!.wood);
    if (sameTile(storage.center, center)) {
      return stored;
    }
    rest -= stored;
  }
  return 0;
}

function sameTile(a: HexCoordinates, b: HexCoordinates): boolean {
  return a.q === b.q && a.r === b.r;
}

// the harvest of the fields in percent (ecology dependent), separate from what
// a farm actually produced
export function getFieldEfficiency(): number {
  return Math.round(getHarvestFactor() * 100);
}

// whether the footprint is on the board and free of buildings without recycling
export function canPlace(
  buildingType: BuildingType,
  coords: HexCoordinates,
): boolean {
  // a hydro power plant needs the river; all other buildings need tiles with
  // recycling, which the river and the plant itself do not have
  const isHydro = buildingType === "HydroPowerPlant";
  return getFootprintOf(BuildingDefinition[buildingType], coords).every(
    (tile) =>
      isOnBoard(tile) &&
      (isHydro
        ? getBuilding(tile)?.type === "River"
        : getBuilding(tile)?.recycling),
  );
}

export function canBuild(
  buildingType: BuildingType,
  coords: HexCoordinates,
): boolean {
  updateAchievements();
  if (!isUnlocked(buildingType, achieved) || !canPlace(buildingType, coords)) {
    return false;
  }
  const buildingDefinition = BuildingDefinition[buildingType];
  return hasEnoughResources(
    getResourcesAfterClearing(buildingDefinition, coords),
    getMaterialCost(buildingDefinition),
  );
}

// the stock plus the recycling of the footprint; the footprint must be placeable
function getResourcesAfterClearing(
  building: Building,
  coords: HexCoordinates,
): Resources {
  let resources = currentResources;
  for (const tile of getFootprintOf(building, coords)) {
    resources = addResources(resources, getClearingResources(tile));
  }
  return resources;
}

// what clearing a tile yields: the wood of the mature stands of a forest tile
// (0 to 3), otherwise the recycling of its building
export function getClearingResources(tile: HexCoordinates): Resources {
  const placed = getPlacedBuilding(tile)!;
  const recycling = placed.building.recycling ?? emptyResources;
  return placed.building === BuildingDefinition.Forest
    ? { ...recycling, wood: getMatureStands(placed, currentWeek) }
    : recycling;
}

// the capacity of a resource is the storage of all finished buildings; wood,
// planks and food are capped, everything else is unlimited
export function getCapacity(): Resources {
  return getBuildings().reduce(
    (capacity, building) =>
      addResources(capacity, building.storage ?? emptyResources),
    emptyResources,
  );
}

// the labor of the cost is construction work, it is not paid from the stock;
// the wood or planks of a construction site are delivered week by week, not
// paid upfront
function getMaterialCost(building: Building): Resources {
  return {
    ...building.cost,
    labor: 0,
    ...(building.cost.labor > 0 && { wood: 0, planks: 0 }),
  };
}

type Material = "wood" | "planks";

// the material a construction site uses: planks if the building costs planks
// (no building costs both), otherwise wood
function getMaterial(building: Building): Material {
  return building.cost.planks > 0 ? "planks" : "wood";
}

function getFootprintOf(building: Building, center: HexCoordinates) {
  return getFootprint(center, getFootprintRadius(building.size));
}

export function grantResources(resources: Partial<Resources>) {
  currentResources = addResources(currentResources, {
    ...emptyResources,
    ...resources,
  });
}

export function build(buildingType: BuildingType, coords: HexCoordinates) {
  updateAchievements();
  const newBuilding = BuildingDefinition[buildingType];
  let newResources = currentResources;
  for (const tile of getFootprintOf(newBuilding, coords)) {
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
  placeBuilding(coords, newBuilding, newBuilding.cost.labor, siteWood);
  updateHomes(); // occupants of a replaced home move out immediately
  const capacity = getCapacity();
  // a replaced storage takes its capacity with it; wood and planks above the
  // new capacity are lost
  if (capacity.wood < capacityBefore.wood) {
    currentResources.wood = Math.min(currentResources.wood, capacity.wood);
  }
  currentResources.planks = Math.min(currentResources.planks, capacity.planks);
  currentResources.food = Math.min(currentResources.food, capacity.food);
  // the surplus wood goes to the other sites, the sawmills and the storage;
  // the rest is lost
  const sawmills = getPlacedBuildings()
    .filter(({ building }) => building.produces.planks > 0)
    .sort((a, b) => a.sequence - b.sequence);
  const sites = getConstructionSites().filter(
    (site) => getMaterial(site.building) === "wood",
  );
  deliver(
    sites,
    sawmills,
    "wood",
    surplusWood,
    Math.max(capacity.wood, currentResources.wood),
  );
}

// the resources with a capacity; everything else is unlimited
const CAPPED_RESOURCES = ["wood", "planks", "food"] as const;

// what demolishing a finished building would do
export type DemolitionPreview = {
  recycling: Resources; // what the building gives back
  capacity: Resources; // the capacity that remains after the removal
  recovered: Resources; // the part of the recycling that fits into the storage
  lost: Resources; // the part of the recycling above the capacity
  blocked: boolean; // the remaining capacity cannot hold the stock
  toFree: Resources; // the stock that must be used up first when blocked
};

// whether a placed building can be demolished: finished buildings except the
// settlers' camp, the river, forest and cleared land
export function canDemolish(placed: PlacedBuilding): boolean {
  return (
    getPlacedBuilding(placed.center) === placed &&
    placed.remainingWork === undefined &&
    !["SettlersCamp", "River", "Forest", "ClearedLand"].includes(
      placed.building.type,
    )
  );
}

export function getDemolitionPreview(
  placed: PlacedBuilding,
): DemolitionPreview {
  const { building } = placed;
  const recycling = building.recycling ?? emptyResources;
  const capacity = subtractResources(
    getCapacity(),
    building.storage ?? emptyResources,
  );
  const recovered = { ...recycling };
  const lost = { ...emptyResources };
  const toFree = { ...emptyResources };
  for (const resource of CAPPED_RESOURCES) {
    const stock = currentResources[resource];
    // only the storage that goes away can block; a stock above the capacity
    // for other reasons stays as it is
    if ((building.storage?.[resource] ?? 0) > 0) {
      toFree[resource] = Math.max(0, stock - capacity[resource]);
    }
    const fits = Math.min(
      recycling[resource],
      Math.max(0, capacity[resource] - stock),
    );
    recovered[resource] = fits;
    lost[resource] = recycling[resource] - fits;
  }
  return {
    recycling: { ...recycling },
    capacity,
    recovered,
    lost,
    blocked: CAPPED_RESOURCES.some((resource) => toFree[resource] > 0),
    toFree,
  };
}

// demolishes a finished building: its footprint becomes cleared land (a hydro
// power plant leaves the river) and the recovered resources are added; returns
// false and changes nothing if the building cannot be demolished or the
// demolition is blocked
export function demolish(placed: PlacedBuilding): boolean {
  updateAchievements();
  if (!canDemolish(placed)) {
    return false;
  }
  const preview = getDemolitionPreview(placed);
  if (preview.blocked) {
    return false;
  }
  const { building, center } = placed;
  const left =
    building.type === "HydroPowerPlant"
      ? BuildingDefinition.River
      : BuildingDefinition.ClearedLand;
  for (const tile of getFootprintOf(building, center)) {
    setBuilding(
      tile,
      left,
      left === BuildingDefinition.ClearedLand
        ? { clearedSince: currentWeek }
        : {},
    );
  }
  currentResources = addResources(currentResources, preview.recovered);
  updateHomes(); // occupants of a demolished home move or stay unhoused
  return true;
}

export type GameState = {
  achieved: Resource[]; // resources a finished building has produced; permanent
  resources: Resources;
  capacity: Resources;
  population: number;
  residents: Resident[]; // one per person, oldest first
  housing: number;
  ecology: number;
  satisfaction: number; // 0-100, average of the resident scores
  satisfactionFactors: FactorReport[]; // score and contribution per factor
  freeLaborShare: number | null; // 0-100, of the last tick; null without adults
  laborFactor: number; // 0-100, of the last tick
  workEfficiency: number; // 0.75-1.25, output multiplier of worker-based production
  foodBalance: number;
  constructionSites: number;
  sitesWaitingForWood: number; // waiting for wood or planks
  workforce: Workforce | undefined; // of the last tick
  week: number; // completed weekly ticks, 0 for a new settlement
  energyProduced: number; // of the last tick
  energyUsed: number; // of the last tick
  buildingsWithoutEnergy: number; // consumers without energy in the last tick
  weather: Weather; // type and effective sun and wind factors of the week
  drought: boolean; // farms yield less in this week
  frost: boolean; // farms yield less in this week
};

// how the workers were used in the last weekly tick
export type Workforce = {
  food: number;
  construction: number;
  production: number; // sawmills
  forestry: number;
  education: number; // teachers
  free: number;
};

let currentWorkforce: Workforce | undefined;

let currentEnergyProduced = 0;
let currentEnergyUsed = 0;
let currentBuildingsWithoutEnergy = 0;

// construction sites that got no workers last week only for lack of material
// (wood or planks)
let sitesWaitingForWood = 0;

// tolerance for floating point remainders of wood
const WOOD_EPSILON = 1e-9;

// the buildings that were finished by the last weekly tick, not yet taken
let completedBuildings: { coords: HexCoordinates; type: BuildingType }[] = [];

// finishes all construction sites at once (cheat for the e2e tests)
export function finishConstruction() {
  for (const site of getConstructionSites()) {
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
    })),
  );
  updateHomes(); // completed homes take unhoused residents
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
  const index = roster.residents.findIndex((resident) => resident.id === id);
  if (index < 0) return;
  roster.residents[index] = {
    ...roster.residents[index],
    birthDate: birthTime(week, age, 0),
  };
}

// makes the resident turn 120 with the next weekly tick, so they die then
// (cheat for the e2e tests)
export function expireResident(id: number) {
  setBirth(id, currentWeek + 1, MAX_LIFE_AGE);
}

// moves the given number of new residents in at once (cheat for the e2e tests)
export function addResidents(count: number) {
  currentPopulation += count;
  syncRoster(roster, currentPopulation, currentWeek, isTypeUnlocked);
  updateHomes();
}

// makes the resident the given age in the current week (cheat for the e2e tests)
export function setResidentAge(id: number, age: number) {
  setBirth(id, currentWeek, age);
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
  currentPopulation = population;
  syncRoster(roster, population, currentWeek, isTypeUnlocked);
  updateHomes();
}

function getSatisfactionState() {
  const { satisfaction, factors } = getSatisfactionReport();
  return { satisfaction, satisfactionFactors: factors };
}

export function getState(): GameState {
  return {
    achieved: getAchieved(),
    resources: { ...currentResources },
    capacity: getCapacity(),
    population: currentPopulation,
    residents: [...roster.residents],
    housing: getAvailableHousing(),
    ecology: getEcology(),
    ...getSatisfactionState(),
    freeLaborShare: currentFreeLaborShare,
    laborFactor: currentLaborFactor,
    workEfficiency,
    foodBalance: currentFoodBalance,
    constructionSites: getConstructionSites().length,
    sitesWaitingForWood,
    workforce: currentWorkforce && { ...currentWorkforce },
    week: currentWeek,
    energyProduced: currentEnergyProduced,
    energyUsed: currentEnergyUsed,
    buildingsWithoutEnergy: currentBuildingsWithoutEnergy,
    weather: getWeatherOfWeek(currentWeek),
    drought: isDrought(weatherSeed, currentWeek),
    frost: isFrost(weatherSeed, currentWeek),
  };
}

export type EnergyDistribution = {
  produced: number;
  used: number;
  surplus: number; // produced - used
  deficit: number; // demand of the consumers without energy
  unpowered: Set<PlacedBuilding>; // consumers that got no energy
  homes: Map<PlacedBuilding, HomeEnergyReport>; // per apartment building
};

// the energy report of an apartment building in the last weekly tick
export function getHomeEnergyReport(
  center: HexCoordinates,
): HomeEnergyReport | undefined {
  const placed = getPlacedBuilding(center);
  return placed && homeEnergy.get(placed);
}

// distributes the energy of this week to the finished buildings that consume
// energy: food producers first, then apartment buildings (by occupancy), then
// all others, each group in placement order; a consumer gets its full demand
// or nothing (no partial supply). Computed in milli-energy so sums are exact.
// Batteries will later charge from the surplus and discharge into the deficit.
// Solar fields and wind turbines produce by the weather of the week.
export function distributeEnergy(week = currentWeek): EnergyDistribution {
  const finished = getPlacedBuildings();
  const weather = getWeatherOfWeek(week);
  let produced = 0;
  for (const { building } of finished) {
    const factor =
      building.type === "SolarField"
        ? weather.sun
        : building.type === "WindTurbine"
          ? weather.wind
          : 1;
    produced += milli(building.produces.energy * factor);
  }
  const homeEnergies = new Map<PlacedBuilding, HomeEnergy>();
  const requests = new Map<PlacedBuilding, number>();
  for (const placed of finished) {
    if (isHome(placed.building)) {
      const count = getOccupantIds(homes, placed).length;
      const energy = getHomeEnergy(placed.building, count, weather);
      homeEnergies.set(placed, energy);
      // rooftop supply above the own demand is fed into the grid
      produced += energy.exported;
      requests.set(placed, energy.request);
    } else if (isIdleCinema(placed)) {
      requests.set(placed, 0); // nobody to show films to: the projector is off
    } else {
      requests.set(placed, milli(placed.building.consumes.energy));
    }
  }
  const priority = ({ building }: PlacedBuilding) =>
    building.produces.food > 0 ? 0 : isHome(building) ? 1 : 2;
  const consumers = finished
    .filter((placed) => requests.get(placed)! > 0)
    .sort((a, b) => priority(a) - priority(b) || a.sequence - b.sequence);
  let remaining = produced;
  let deficit = 0;
  const unpowered = new Set<PlacedBuilding>();
  for (const consumer of consumers) {
    const demand = requests.get(consumer)!;
    if (demand <= remaining) {
      remaining -= demand;
    } else {
      deficit += demand;
      unpowered.add(consumer);
    }
  }
  const homeReports = new Map<PlacedBuilding, HomeEnergyReport>();
  for (const [placed, energy] of homeEnergies) {
    homeReports.set(placed, toHomeEnergyReport(energy, !unpowered.has(placed)));
  }
  return {
    produced: produced / 1000,
    used: (produced - remaining) / 1000,
    surplus: remaining / 1000,
    deficit: deficit / 1000,
    unpowered,
    homes: homeReports,
  };
}

export function calculateWeek(): GameState {
  calculateDevelopment();
  currentWeek++;
  regrowClearedLand(currentWeek);
  // the satisfaction of the completed week sets the efficiency of the next one
  workEfficiency = getWorkEfficiency(getSatisfaction());
  return getState();
}

// ecology in percent, derived from the board: 100 % means all tiles are forest
function getEcology(): number {
  const buildings = getTileBuildings(currentWeek); // ecology counts per tile
  let sum = 0;
  for (const building of buildings) {
    sum += building.ecology;
  }
  const ecology =
    (sum / (buildings.length * BuildingDefinition.Forest.ecology)) * 100;
  return Math.min(Math.max(ecology, 0), 100);
}

// satisfaction per resident from ecology, labor, food and school of the last
// completed week
function getSatisfactionReport(): SatisfactionReport {
  const residents = roster.residents.map(({ id, parentIds, birthDate }) => {
    const age = ageInWeek(birthDate, currentWeek);
    return {
      id,
      parentIds,
      stage: getLifeStage(age),
      schoolStatus: getSchoolStatus(enrollments, id, age),
      leisure: hasLeisureFactor(age) ? leisureAccess.has(id) : undefined,
    };
  });
  return calculateSatisfaction(residents, {
    ecology: getEcology(),
    laborFactor: currentLaborFactor,
    foodFactor: currentFoodFactor,
  });
}

function getSatisfaction(): number {
  return getSatisfactionReport().satisfaction;
}

// ecology and weather (drought, frost) of the week
function getHarvestFactor(): number {
  return (
    getEcologyHarvestFactor() *
    getHarvestWeatherFactor(weatherSeed, currentWeek)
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
  for (const building of getBuildings()) {
    availableHousing += building.resident;
  }
  return availableHousing;
}

// growth that satisfaction and housing allow, regardless of food
function getPossibleGrowth(): number {
  const growth = Math.min(
    Math.ceil((currentPopulation * 0.1 * getSatisfaction()) / 100),
    getAvailableHousing() - currentPopulation,
  );
  return Math.max(growth, 0);
}

// highest food per worker first; Array.sort is stable, so equal efficiency
// keeps the board order
function getFoodBuildingsByEfficiency(): PlacedBuilding[] {
  // without labor demand the efficiency is Infinity
  const efficiency = ({ building }: PlacedBuilding) =>
    building.produces.food / building.consumes.labor;
  return getPlacedBuildings()
    .filter(({ building }) => building.produces.food > 0)
    .sort((a, b) => efficiency(b) - efficiency(a));
}

// Adds the places of the growth step to the roster: each becomes a child with
// probability BIRTH_SHARE if a home is eligible (at most one birth per home and
// tick), otherwise an adult newcomer. A child lives in the home of its parents.
function addGrowth(places: number, week: number) {
  const households: Household<PlacedBuilding>[] = getPlacedBuildings()
    .filter(({ building }) => building.resident > 0)
    .map((home) => ({
      home,
      sequence: home.sequence,
      capacity: home.building.resident,
      residents: getOccupants(home),
    }));
  const taken = new Set<PlacedBuilding>();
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
    households.find(({ home }) => home === birth.home)!.residents.push(child);
    taken.add(birth.home);
  }
}

// whoever turns 18 with the week that starts leaves school with the
// qualification their school weeks earned (the place is released by the
// enrollment update, as they are no longer of school age)
function graduate(week: number) {
  roster.residents = roster.residents.map((resident) =>
    ageInWeek(resident.birthDate, week) >= ADULT_AGE &&
    ageInWeek(resident.birthDate, week - 1) < ADULT_AGE
      ? { ...resident, qualification: getQualification(resident.schoolWeeks) }
      : resident,
  );
}

function isSchool(type: BuildingType): boolean {
  return type === "School" || type === "LargeSchool";
}

// Staffs the finished schools with teachers from the free labor (in placement
// order, as many as the children who count the school as their nearest need),
// updates who has a place and adds a week of school to everyone with a place.
// Returns the teachers.
function calculateSchools(labor: number, week: number): number {
  const children: SchoolChild[] = roster.residents
    .filter(({ birthDate }) => isSchoolAge(ageInWeek(birthDate, week)))
    .map(({ id }) => ({ id, home: homes.get(id)?.center }));
  const schools = getPlacedBuildings()
    .filter(({ building }) => isSchool(building.type))
    .sort((a, b) => a.sequence - b.sequence)
    .map(
      (school): SchoolSite<PlacedBuilding> => ({
        school,
        center: school.center,
        sequence: school.sequence,
        places: 0,
        radius: getFootprintRadius(school.building.size),
      }),
    );
  const counts = countNearestChildren(children, schools);
  let teachers = 0;
  for (const site of schools) {
    const { building } = site.school;
    const needed = getTeachersNeeded(
      counts.get(site.school) ?? 0,
      building.consumes.labor,
    );
    const workers = Math.min(needed, labor - teachers);
    teachers += workers;
    site.places = getPlaces(
      workers,
      building.type === "LargeSchool" ? LARGE_SCHOOL_PLACES : SCHOOL_PLACES,
    );
    reports.set(site.school, {
      workers,
      produced: { ...emptyResources },
      consumed: { ...emptyResources, labor: workers },
      ...(workers === 0 && {
        status:
          needed === 0 ? ("not-needed" as const) : ("no-workers" as const),
      }),
    });
  }
  updateEnrollments(enrollments, children, schools, week);
  roster.residents = roster.residents.map((resident) =>
    enrollments.enrolled.has(resident.id)
      ? { ...resident, schoolWeeks: resident.schoolWeeks + 1 }
      : resident,
  );
  schoolReports = new Map();
  for (const site of schools) {
    const students = getGradeRows(
      roster.residents.filter(
        ({ id }) => enrollments.enrolled.get(id)?.school === site.school,
      ),
    );
    const waiting = children.filter(
      ({ id, home }) =>
        enrollments.waiting.has(id) &&
        getReachableSchools(home, schools)[0]?.school === site.school,
    ).length;
    schoolReports.set(site.school, {
      teachers: reports.get(site.school)!.workers,
      maxTeachers: site.school.building.consumes.labor,
      used: students.ids.length,
      places: site.places,
      waiting,
      grades: students.grades,
      students: students.ids.map(
        (id) => roster.residents.find((resident) => resident.id === id)!,
      ),
    });
  }
  return teachers;
}

function getLeisureResidents(): LeisureResident[] {
  return roster.residents.map(({ id, hobby, birthDate }) => ({
    id,
    hobby,
    age: ageInWeek(birthDate, currentWeek),
    home: homes.get(id)?.center,
  }));
}

// a cinema is not needed (and uses neither worker nor energy) as long as no
// housed resident who goes to the cinema lives in its neighborhood
function isIdleCinema(placed: PlacedBuilding): boolean {
  return (
    placed.building.type === "Cinema" &&
    !getLeisureResidents().some(
      (resident) =>
        isCinemaViewer(resident) &&
        resident.home !== undefined &&
        hexDistance(resident.home, placed.center) <= NEIGHBORHOOD_RADIUS,
    )
  );
}

// who has access to a leisure offer matching their hobby; evaluated once per
// weekly tick, after the productions: only running cinemas count
function calculateLeisure() {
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
          radius: getFootprintRadius(garden.building.size),
        }),
      );
  leisureAccess = updateLeisure(
    leisureState,
    getLeisureResidents(),
    sitesOf("CommunityGarden"),
    (home) =>
      countForestTiles(home, (tile) => getBuilding(tile)?.type === "Forest"),
    sitesOf("Playground"),
    sitesOf("RetroArcade"),
    sitesOf("Cinema", (cinema) => reports.get(cinema)!.workers > 0),
    sitesOf("SportsField"),
  );
}

// the center of the site every resident with leisure access visits (resident
// ID -> community garden or playground), from the last weekly tick
export function getLeisureAssignments(): Map<number, HexCoordinates> {
  const assignments = new Map<number, HexCoordinates>();
  for (const sites of [leisureState.playgrounds, leisureState.gardens]) {
    for (const [id, { center }] of sites) {
      assignments.set(id, center);
    }
  }
  return assignments;
}

function calculateDevelopment() {
  reports = new Map();
  // residents who die of old age leave before hunger and growth
  const dead = getDeaths(roster, currentWeek);
  removeResidents(roster, dead);
  currentPopulation -= dead.length;
  updateHomes();
  // life stages count by the age in the week that starts
  const stageWeek = currentWeek + 1;
  graduate(stageWeek);
  const foodDemand = getFoodDemand(roster.residents, stageWeek);
  // labor is not stockpiled: it equals the adults
  const adults = getWorkingResidentIds(roster.residents, stageWeek).length;
  let labor = adults;

  // energy is a weekly flow: only the surplus of this week is left
  const energy = distributeEnergy();
  unpoweredBuildings = energy.unpowered;
  homeEnergy = energy.homes;
  currentEnergyProduced = energy.produced;
  currentEnergyUsed = energy.used;
  currentBuildingsWithoutEnergy = energy.unpowered.size;
  currentResources.energy = energy.surplus;

  // food producers get labor before all other buildings, but only as much
  // as this week's demand and the possible growth need; the food stock
  // stays a buffer
  const harvestFactor = getHarvestFactor();
  let producedFood = 0;
  // demand plus the growth or the free storage space (whichever is more) that
  // the food stock does not cover
  const possibleGrowth = getPossibleGrowth();
  const foodCapacity = getCapacity().food;
  const foodTarget =
    foodDemand +
    Math.max(0, Math.max(possibleGrowth, foodCapacity) - currentResources.food);
  for (const placed of getFoodBuildingsByEfficiency()) {
    const { building } = placed;
    const needed = building.consumes.labor;
    if (unpoweredBuildings.has(placed)) {
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "missing-resources",
      });
      continue;
    }
    if (needed === 0) {
      const food = building.produces.food * harvestFactor; // no staff needed
      producedFood += food;
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources, food },
        consumed: { ...emptyResources },
      });
      continue;
    }
    const missingFood = foodTarget - producedFood;
    if (missingFood <= 0) {
      // the demand is covered, the remaining buildings get no workers
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "not-needed",
      });
      continue;
    }
    const foodPerWorker = (building.produces.food / needed) * workEfficiency;
    const workers = Math.min(
      Math.ceil(missingFood / (foodPerWorker * harvestFactor)),
      needed,
      labor,
    );
    const food = foodPerWorker * workers * harvestFactor;
    producedFood += food;
    labor -= workers;
    reports.set(placed, {
      workers,
      produced: { ...emptyResources, food },
      consumed: { ...emptyResources, labor: workers },
      ...(workers === 0 && { status: "no-workers" as const }),
    });
  }
  // TODO food should spoil later
  const foodWorkers = adults - labor;
  const availableFood = currentResources.food + producedFood;
  currentFoodBalance = producedFood - foodDemand;
  currentFoodFactor = getFoodFactor(availableFood, foodDemand);

  if (availableFood < foodDemand) {
    // hunger: the stock is eaten up and the newest residents leave, no growth
    currentResources.food = 0;
    removeResidents(
      roster,
      getLeavers(roster.residents, stageWeek, availableFood),
    );
    currentPopulation = roster.residents.length;
    labor = Math.min(
      labor,
      getWorkingResidentIds(roster.residents, stageWeek).length,
    );
  } else {
    const leftFood = availableFood - foodDemand;
    // new residents work from next week on; growth looks at the food before
    // capping, the food above the capacity is lost
    const growth = Math.min(possibleGrowth, Math.floor(leftFood));
    currentPopulation += growth;
    currentResources.food = Math.min(leftFood, foodCapacity);
    addGrowth(growth, stageWeek);
  }
  updateHomes();
  // teachers come after the food producers and before construction
  const teachers = calculateSchools(labor, stageWeek);
  labor -= teachers;
  const constructionWorkers = construct(labor);
  currentResources.labor = labor - constructionWorkers;
  const { production, forestry } = calculateOtherProductions();
  calculateLeisure();
  currentWorkforce = {
    food: foodWorkers,
    education: teachers,
    construction: constructionWorkers,
    production,
    forestry,
    free: currentResources.labor,
  };
  // the free labor is between 0 and the adults; without adults there is no
  // share and no penalty
  if (adults === 0) {
    currentFreeLaborShare = null;
    currentLaborFactor = 100;
  } else {
    const freeLaborShare = currentResources.labor / adults;
    currentFreeLaborShare = freeLaborShare * 100;
    currentLaborFactor = getLaborFactor(freeLaborShare);
  }
  // sites finished this week take part from the next week on
  collectCompletedBuildings();
}

// distributes the labor on the construction sites, oldest first; returns the
// labor that was used
function construct(labor: number): number {
  let used = 0;
  sitesWaitingForWood = 0;
  siteBuilders = new Map();
  siteWorkers = new Map();
  for (const site of getConstructionSites()) {
    const { cost, maxBuilders } = site.building;
    const material = getMaterial(site.building);
    const perWorker = cost.labor > 0 ? cost[material] / cost.labor : 0;
    const possible = Math.min(maxBuilders, site.remainingWork!, labor - used);
    // the own supply and the stock; the stock is only used for this week's work
    const available = site.siteWood! + currentResources[material];
    const affordable =
      perWorker > 0
        ? Math.floor(available / perWorker + WOOD_EPSILON)
        : Infinity;
    const workers = Math.min(possible, affordable);
    if (possible > 0 && affordable === 0) {
      sitesWaitingForWood++;
    }
    // the last work week uses exactly the remaining material of the site
    const amount = Math.min(
      workers === site.remainingWork
        ? site.remainingWood!
        : workers * perWorker,
      available,
    );
    const fromSupply = Math.min(amount, site.siteWood!);
    site.siteWood = site.siteWood! - fromSupply;
    currentResources[material] = Math.max(
      0,
      currentResources[material] - (amount - fromSupply),
    );
    site.remainingWood = site.remainingWood! - amount;
    workOnSite(site, workers);
    siteBuilders.set(site, workers);
    if (workers > 0) {
      siteWorkers.set(site, workers);
    }
    used += workers;
  }
  return used;
}

function getFreeSiteMaterial(site: PlacedBuilding): number {
  return site.remainingWood! - site.siteWood!;
}

// the wood supply of a sawmill holds one week's consumption
function getFreeSawmillWood(sawmill: PlacedBuilding): number {
  return sawmill.building.consumes.wood - (sawmill.sawmillWood ?? 0);
}

// whether any construction site supply, sawmill supply (wood only) or the
// storage of the material has room
function hasRoom(
  sites: PlacedBuilding[],
  sawmills: PlacedBuilding[],
  material: Material,
  capacity: number,
): boolean {
  return (
    currentResources[material] < capacity ||
    sites.some((site) => getFreeSiteMaterial(site) > WOOD_EPSILON) ||
    sawmills.some((sawmill) => getFreeSawmillWood(sawmill) > WOOD_EPSILON)
  );
}

// produced wood or planks go into the supplies of the construction sites that
// use them first (oldest first, each up to its free space), the rest into the
// storages, capped by the capacity; wood goes into the supplies of the
// sawmills (placement order) between the sites and the storage
function deliver(
  sites: PlacedBuilding[],
  sawmills: PlacedBuilding[],
  material: Material,
  amount: number,
  capacity: number,
) {
  let rest = amount;
  for (const site of sites) {
    const delivered = Math.min(rest, Math.max(0, getFreeSiteMaterial(site)));
    site.siteWood = site.siteWood! + delivered;
    rest -= delivered;
  }
  for (const sawmill of sawmills) {
    const delivered = Math.min(rest, Math.max(0, getFreeSawmillWood(sawmill)));
    sawmill.sawmillWood = (sawmill.sawmillWood ?? 0) + delivered;
    rest -= delivered;
  }
  currentResources[material] = Math.min(
    currentResources[material] + rest,
    capacity,
  );
}

function nonZeroValues(resources: Resources): boolean {
  return Object.values(resources).some((value) => value !== 0);
}

// the material a building delivers to construction sites and storages
function getOutputMaterial(building: Building): Material | undefined {
  if (building.produces.planks > 0) {
    return "planks";
  }
  return building.produces.wood > 0 ? "wood" : undefined;
}

// lets one building work if it has what it needs; returns its workers
function produce(
  placed: PlacedBuilding,
  sites: PlacedBuilding[],
  sawmills: PlacedBuilding[],
  capacity: Resources,
): number {
  const { building } = placed;
  const output = getOutputMaterial(building);
  const outputSites = sites.filter(
    (site) => getMaterial(site.building) === output,
  );
  const outputSawmills = output === "wood" ? sawmills : [];
  // forestry and sawmills stop (and keep their labor free) when neither a
  // construction site, a sawmill supply nor the storages have room for their
  // output
  if (
    output &&
    !hasRoom(outputSites, outputSawmills, output, capacity[output])
  ) {
    return 0;
  }
  // a sawmill uses its own wood supply before the stock
  const supply = placed.sawmillWood ?? 0;
  // energy is not a stock: the distribution at the start of the week decided
  // whether the building has it
  if (
    unpoweredBuildings.has(placed) ||
    !hasEnoughResources(
      {
        ...currentResources,
        wood: currentResources.wood + supply,
        energy: building.consumes.energy,
      },
      building.consumes,
    )
  ) {
    // no partial production
    reports.set(placed, {
      workers: 0,
      produced: { ...emptyResources },
      consumed: { ...emptyResources },
      ...(nonZeroValues(building.produces) && {
        status: "missing-resources" as const,
      }),
    });
    return 0;
  }
  const fromSupply = Math.min(supply, building.consumes.wood);
  if (supply > 0) {
    placed.sawmillWood = supply - fromSupply;
  }
  currentResources = subtractResources(currentResources, {
    ...building.consumes,
    wood: building.consumes.wood - fromSupply,
    energy: 0,
  });
  // passive production (no workers) is not scaled
  const efficiency = building.consumes.labor > 0 ? workEfficiency : 1;
  const produced = Object.fromEntries(
    Object.entries(building.produces).map(([key, value]) => [
      key,
      value * efficiency,
    ]),
  ) as Resources;
  currentResources = addResources(currentResources, {
    ...produced,
    wood: 0,
    planks: 0,
    energy: 0,
  });
  if (output) {
    deliver(
      outputSites,
      outputSawmills,
      output,
      produced[output],
      capacity[output],
    );
  }
  reports.set(placed, {
    workers: building.consumes.labor,
    produced,
    consumed: { ...building.consumes },
  });
  return building.consumes.labor;
}

// returns the workers that were assigned to sawmills and to all other
// productions (forestry)
function calculateOtherProductions(): { production: number; forestry: number } {
  // TODO prioritize buildings
  const capacity = getCapacity();
  const sites = getConstructionSites(); // oldest first
  const finished = getPlacedBuildings();
  const isSawmill = ({ building }: PlacedBuilding) =>
    building.produces.planks > 0;
  // sawmills work before forestry, in placement order
  const sawmills = finished
    .filter(isSawmill)
    .sort((a, b) => a.sequence - b.sequence);
  let production = 0;
  for (const placed of sawmills) {
    production += produce(placed, sites, sawmills, capacity);
  }
  // woodcutters work after the sawmills, in placement order; the forest tiles
  // they harvest do not produce passively
  const isWoodcutter = ({ building }: PlacedBuilding) =>
    building.type === "Woodcutter";
  const harvest = assignHarvestTiles(finished.filter(isWoodcutter));
  const harvested = new Set<PlacedBuilding>();
  let forestry = 0;
  for (const [woodcutter, tiles] of harvest) {
    forestry += harvestWood(woodcutter, tiles, sites, sawmills, capacity);
    for (const tile of tiles) {
      harvested.add(getPlacedBuilding(tile)!);
    }
  }
  for (const placed of finished) {
    if (isIdleCinema(placed)) {
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "not-needed",
      });
      continue;
    }
    // food is already produced and the schools are staffed in
    // calculateDevelopment
    if (
      placed.building.produces.food > 0 ||
      isSchool(placed.building.type) ||
      isSawmill(placed) ||
      isWoodcutter(placed) ||
      harvested.has(placed)
    ) {
      continue;
    }
    forestry += produce(placed, sites, sawmills, capacity);
  }
  return { production, forestry };
}

// lets a woodcutter harvest its tiles; returns its workers
function harvestWood(
  woodcutter: PlacedBuilding,
  tiles: HexCoordinates[],
  sites: PlacedBuilding[],
  sawmills: PlacedBuilding[],
  capacity: Resources,
): number {
  const freeCapacity =
    Math.max(0, capacity.wood - currentResources.wood) +
    sites
      .filter((site) => getMaterial(site.building) === "wood")
      .reduce((sum, site) => sum + Math.max(0, getFreeSiteMaterial(site)), 0) +
    sawmills.reduce(
      (sum, sawmill) => sum + Math.max(0, getFreeSawmillWood(sawmill)),
      0,
    );
  const freeWorkers = Math.min(
    woodcutter.building.consumes.labor,
    currentResources.labor,
  );
  // only whole stands are cut: the output is capped by the mature stands of
  // the tiles and rounded down to whole wood
  const mature = countMatureStands(tiles, currentWeek);
  const woodLimit = getWoodLimit(
    tiles.length,
    freeWorkers,
    freeCapacity,
    mature,
    workEfficiency,
  );
  const output = Math.floor(
    Math.min(
      getWoodOutput(tiles.length, freeWorkers, freeCapacity, workEfficiency),
      mature,
    ) + WOOD_EPSILON,
  );
  if (output < 1) {
    reports.set(woodcutter, {
      workers: 0,
      produced: { ...emptyResources },
      consumed: { ...emptyResources },
      status: freeWorkers === 0 ? "no-workers" : "not-needed",
      woodLimit,
    });
    return 0;
  }
  const workers = Math.ceil(output / (WOOD_PER_WORKER * workEfficiency));
  currentResources.labor -= workers;
  deliver(
    sites.filter((site) => getMaterial(site.building) === "wood"),
    sawmills,
    "wood",
    output,
    capacity.wood,
  );
  cutNearestStands(woodcutter.center, tiles, output, currentWeek);
  reports.set(woodcutter, {
    workers,
    produced: { ...emptyResources, wood: output },
    consumed: { ...emptyResources, labor: workers },
    woodLimit,
  });
  return workers;
}

// the forest of a woodcutter for its inspector: the tiles and stands now, the
// harvest and its limit of the last weekly tick
export type ForestReport = {
  tiles: number; // eligible forest tiles in reach
  mature: number;
  saplings: number;
  harvested: number; // wood last week
  limit?: WoodLimit;
};

export function getForestReport(
  center: HexCoordinates,
): ForestReport | undefined {
  const placed = getPlacedBuilding(center);
  if (placed?.building.type !== "Woodcutter") {
    return undefined;
  }
  const tiles = assignHarvestTiles(
    getPlacedBuildings().filter(
      ({ building }) => building.type === "Woodcutter",
    ),
  ).get(placed)!;
  const report = reports.get(placed);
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
