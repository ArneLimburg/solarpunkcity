// the production phases of the weekly tick: energy, food, construction,
// delivery of wood and planks, sawmills and woodcutters; the phases take their
// inputs as parameters and return the new stock, the module keeps the reports
// of the last tick (no dependency on game.ts or populationTick.ts)
import {
  getBoardVersion,
  getPlacedBuilding,
  getPlacedBuildings,
  getPlacedFootprint,
  getSequenceIndex,
  getSiteQueue,
  workOnSite,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import { check, isNumber } from "./saveData";
import type { Building, BuildingType } from "./gameDefinitions";
import { getConditionFactor } from "./maintenance";
import { getPowerNetworks } from "./powerNetwork";
import { getPlaceOf } from "./staffingOrder";
import {
  addResources,
  emptyResources,
  hasEnoughResources,
  subtractResources,
  type Resources,
} from "./resources";
import {
  getHomeEnergy,
  isHome,
  milli,
  toHomeEnergyReport,
  type HomeEnergy,
  type HomeEnergyReport,
} from "./homeEnergy";
import type { WorkSlot } from "./tasks";
import {
  assignHarvestTiles,
  countMatureStands,
  cutNearestStands,
  getWoodLimit,
  getWoodOutput,
  getFreeYard,
  CAMP_MAX_WOOD,
  CAMP_WOOD_WORKERS,
  WOOD_PER_WORKER,
  type WoodLimit,
} from "./woodcutter";
import type { Weather } from "./weather";
import {
  addToStocks,
  getStock,
  getStorages,
  ORDER_MATERIALS,
  takeFromStocks,
  type StockMaterial,
} from "./stocks";

// the materials of the industry that lie in the stock of their buildings
import {
  getExtendedEnergyStorage,
  getExtensionCapacityFactor,
  getExtensionFoodFactor,
  getExtensionSolarEnergy,
} from "./extensions";

// why a building with production did not produce
export type BuildingStatus = "not-needed" | "no-workers" | "missing-resources";

// a resource that was lacking and how much of it
export type MissingResource = { resource: keyof Resources; amount: number };

// the entries with an amount above zero, in the order of `Resources`
export function toMissing(
  amounts: Partial<Record<keyof Resources, number>>,
): MissingResource[] {
  return (Object.keys(emptyResources) as (keyof Resources)[])
    .filter((resource) => (amounts[resource] ?? 0) > WOOD_EPSILON)
    .map((resource) => ({ resource, amount: amounts[resource]! }));
}

// what a building did in the last weekly tick
export type BuildingReport = {
  workers: number; // assigned workers
  produced: Resources;
  consumed: Resources; // including labor (= workers)
  status?: BuildingStatus;
  missing?: MissingResource[]; // with status missing-resources: what was lacking
  woodLimit?: WoodLimit; // woodcutters only
  farmLimit?: FarmLimit; // vertical farms that harvested less than needed
  scrapSteel?: number; // steelworks that melted scrap: steel made from it
};

// what held a vertical farm back from growing all the food that was missing
export type FarmLimit = "energy" | "water" | "workers";

// how the workers were used in the last weekly tick
export type Workforce = {
  food: number;
  construction: number;
  maintenance: number;
  production: number; // sawmills
  forestry: number;
  education: number; // teachers
  transport: number; // carriers of wood and planks
  atHome: number; // parents at home with small children
  free: number;
};

// what the production phases need to know about the population
export type PopulationView = {
  countOccupants: (home: PlacedBuilding) => number;
  isIdleCinema: (placed: PlacedBuilding) => boolean;
  isIdleBikeWorkshop: (placed: PlacedBuilding) => boolean;
  isIdleVenue: (placed: PlacedBuilding) => boolean;
  isVenue: (type: BuildingType) => boolean;
  hasAudience: (placed: PlacedBuilding) => boolean;
  isSchool: (type: BuildingType) => boolean;
};

// the energy of one power network in the last week (energy units)
export type NetworkEnergyReport = {
  buildings: PlacedBuilding[]; // all finished buildings of the network
  produced: number;
  used: number;
  deficit: number; // demand of the consumers without energy
  unpowered: PlacedBuilding[]; // consumers that got no energy, placement order
  hasConsumer: boolean;
};

export type EnergyDistribution = {
  networks: NetworkEnergyReport[];
  produced: number;
  used: number;
  surplus: number; // produced - used
  deficit: number; // demand of the consumers without energy
  unpowered: Set<PlacedBuilding>; // consumers that got no energy
  homes: Map<PlacedBuilding, HomeEnergyReport>; // per apartment building
  storages: Map<PlacedBuilding, EnergyStorageReport>; // per energy storage
  stored: Map<PlacedBuilding, number>; // milli-energy kept per energy storage
  staffed: Set<PlacedBuilding>; // energy storages with their labor
  storageWorkers: number; // labor the staffed energy storages use
  fuelCells: Map<PlacedBuilding, BuildingReport>; // per hydrogen power plant
  fuelCellWorkers: number; // labor the running hydrogen power plants use
  hydrogenUsed: number; // hydrogen the hydrogen power plants consume
  weather: Weather; // the weather this energy was generated in
  sources: EnergySources; // where `produced` came from
  // the surplus left in the network of each electrolyzer (shared by those of
  // one network)
  electrolyzerSurplus: Map<PlacedBuilding, { energy: number }>;
  // the energy each vertical farm got and the surplus of its network; what it
  // does not use goes back to that surplus
  verticalFarms: Map<
    PlacedBuilding,
    { granted: number; surplus: { energy: number } }
  >;
};

// the energy of one power network while it is distributed (milli-energy)
type NetworkEnergy = {
  buildings: PlacedBuilding[];
  consumers: PlacedBuilding[]; // by priority, then placement order
  granted: Map<PlacedBuilding, number>; // what each vertical farm got
  produced: number;
  sources: Record<keyof EnergySources, number>;
  remaining: number;
  deficit: number;
  unpowered: Set<PlacedBuilding>;
};

// the generation of a week per source (storage discharge counts as produced)
export type EnergySources = {
  solar: number;
  wind: number;
  hydrogen: number; // hydrogen power plants
  pumpedStorage: number;
  other: number; // other generators, rooftop supply, other storages
};

// the energy of the last week for the statistics: generation, weather, and the
// centers (placement order) of the unpowered buildings and of the storages
export type EnergyWeekReport = {
  weather: Weather;
  sources: EnergySources;
  deficit: number; // demand of the consumers without energy
  unpowered: HexCoordinates[];
  storages: { center: HexCoordinates; stored: number; capacity: number }[];
};

// the state of an energy storage in the last week
export type EnergyStorageReport = {
  stored: number;
  capacity: number;
  charged: number; // surplus taken in (before the efficiency)
  discharged: number;
};

// energy kept by each storage (milli-energy) and its report of the last week
let storedEnergy = new Map<PlacedBuilding, number>();
let storageReports = new Map<PlacedBuilding, EnergyStorageReport>();

// tolerance for floating point remainders of wood
const WOOD_EPSILON = 1e-9;

// the surplus of the network of each electrolyzer in the current weekly tick
let electrolyzerSurplus = new Map<PlacedBuilding, { energy: number }>();

// consumers that got no energy in the current weekly tick
let unpoweredBuildings = new Set<PlacedBuilding>();

// the energy of each power network in the last weekly tick
let networkReports: NetworkEnergyReport[] = [];

// the energy of each power network in the last weekly tick
export function getNetworkEnergyReports(): NetworkEnergyReport[] {
  return networkReports;
}

// the energy the vertical farms got in the current weekly tick
let verticalGrants: EnergyDistribution["verticalFarms"] = new Map();

// energy report of the last weekly tick per apartment building
let homeEnergy = new Map<PlacedBuilding, HomeEnergyReport>();

// reports of the last week by placed building; a replaced or new building has none
let reports = new Map<PlacedBuilding, BuildingReport>();

// the workers per construction site of the last weekly tick
let siteWorkers = new Map<PlacedBuilding, number>();

// the builders of the last weekly tick by construction site; a site placed
// since then has none
let siteBuilders = new Map<PlacedBuilding, number>();

export type ConstructionStatus = "waitingForBuilders" | "waitingForMaterials";

// what the next tick reads of the last ones, by the sequence of the building:
// the energy of each storage and the last work of each construction site
export type ProductionSave = {
  storedEnergy: [number, number][];
  siteLastWork: [number, number][];
};

function exportBySequence(
  values: Map<PlacedBuilding, number>,
): [number, number][] {
  const index = getSequenceIndex();
  return [...values]
    .filter(([placed]) => index.get(placed.sequence) === placed)
    .map(([placed, value]) => [placed.sequence, value]);
}

export function exportProduction(): ProductionSave {
  return {
    storedEnergy: exportBySequence(storedEnergy),
    siteLastWork: exportBySequence(siteLastWork),
  };
}

function restoreBySequence(
  saved: [number, number][],
): Map<PlacedBuilding, number> {
  check(Array.isArray(saved), "list of values");
  const index = getSequenceIndex();
  return new Map(
    saved.map(([sequence, value]) => {
      const placed = index.get(sequence);
      check(placed !== undefined && isNumber(value), "value of a building");
      return [placed, value];
    }),
  );
}

// brings the state back; impossible data throws before the state changes
export function restoreProduction(data: ProductionSave) {
  const energy = restoreBySequence(data.storedEnergy);
  const work = restoreBySequence(data.siteLastWork);
  storedEnergy = energy;
  siteLastWork.clear();
  for (const [site, value] of work) {
    siteLastWork.set(site, value);
  }
}

// the work (worker-weeks) of the last week in which a site made progress, and
// why a site made none in the last week
const siteLastWork = new Map<PlacedBuilding, number>();
let siteStatus = new Map<PlacedBuilding, ConstructionStatus>();
let siteWorkDone = new Map<PlacedBuilding, number>();
// the material a site waited for in the last week (order of `Resources`)
export type SiteMaterial = Material | "steel" | "concrete";
let siteMissing = new Map<PlacedBuilding, SiteMaterial>();
// every material that allowed no work in the last week, with the amount that
// still lacks to finish the site
let siteMissingAll = new Map<PlacedBuilding, MissingResource[]>();

let currentWorkforce: Workforce | undefined;
let currentEnergyReport: EnergyWeekReport | undefined;
let currentEnergyProduced = 0;
let currentEnergyUsed = 0;
let currentBuildingsWithoutEnergy = 0;
let currentWaterProduced = 0;
let currentWaterUsed = 0;

// consumers that got no water in the current weekly tick
let unwateredBuildings = new Set<PlacedBuilding>();

// the water producers that were staffed ahead of the vertical farms in the
// current weekly tick, the water they produced and what the farms used of it
let staffedForFarms = new Set<PlacedBuilding>();
let waterForFarms = 0;
let waterUsedByFarms = 0;
// the water that the consumers left in the current weekly tick (for the
// electrolyzers, see runWater)
let waterLeft = 0;

// food (grown in a vertical farm) per water: 15 food need 1 water
const FOOD_PER_WATER = 15;

// construction sites that got no workers last week only for lack of material
// (wood or planks)
let sitesWaitingForWood = 0;

// the work slot of a placed building: its footprint and `workers` places
export function toWorkSlot(placed: PlacedBuilding, workers: number): WorkSlot {
  return {
    // the builders of an extension work beside the workers of its building
    // and each ground-floor facility has its own slot beside its host house
    key: `${placed.center.q},${placed.center.r}${placed.extension ? `:${placed.extension}` : ""}${placed.extension === "FieldSolar" ? `:${placed.tile}` : ""}${placed.facilityOf ? `:${placed.building.type}` : ""}`,
    tiles: getPlacedFootprint(placed),
    workers,
  };
}

// the places the last weekly tick staffed (buildings and construction sites);
// settlers walk to them, the numbers are those of the building reports
export function getWorkSlots(): WorkSlot[] {
  const slots: WorkSlot[] = [];
  const campSlots: WorkSlot[] = [];
  for (const [placed, { workers }] of reports) {
    if (workers > 0) {
      // the camp gathers wood with spare labor: its places are filled last
      (placed.building.type === "SettlersCamp" ? campSlots : slots).push(
        toWorkSlot(placed, workers),
      );
    }
  }
  for (const [site, workers] of siteWorkers) {
    slots.push(toWorkSlot(site, workers));
  }
  return [...slots, ...campSlots];
}

export function getReport(placed: PlacedBuilding): BuildingReport | undefined {
  return reports.get(placed);
}

// the finished buildings that got no energy in the last weekly tick
export function getUnpowered(): ReadonlySet<PlacedBuilding> {
  return unpoweredBuildings;
}

export function getHomeReport(
  placed: PlacedBuilding,
): HomeEnergyReport | undefined {
  return homeEnergy.get(placed);
}

export function getBuilders(site: PlacedBuilding): number {
  return siteBuilders.get(site) ?? 0;
}

// the work of a construction site in the last completed week
export function getSiteProgress(site: PlacedBuilding): {
  status?: ConstructionStatus;
  missing?: SiteMaterial;
  missingAll?: MissingResource[];
  lastWork?: number;
  work: number;
} {
  return {
    status: siteStatus.get(site),
    missing: siteMissing.get(site),
    missingAll: siteMissingAll.get(site),
    lastWork: siteLastWork.get(site),
    work: siteWorkDone.get(site) ?? 0,
  };
}

export function getWorkforce(): Workforce | undefined {
  return currentWorkforce && { ...currentWorkforce };
}

export function setWorkforce(workforce: Workforce) {
  currentWorkforce = workforce;
}

export function getEnergyFigures() {
  return {
    produced: currentEnergyProduced,
    used: currentEnergyUsed,
    buildingsWithoutEnergy: currentBuildingsWithoutEnergy,
  };
}

// the energy storage values of a placed building: its own, or those of a
// finished extension
function getStorageValues(placed: PlacedBuilding) {
  return getExtendedEnergyStorage(
    placed.building.energyStorage,
    placed.extensions,
    placed.building.type,
  )!;
}

// the energy storages of the last week and their total
export function getEnergyStorage(): {
  storages: (EnergyStorageReport & { placed: PlacedBuilding })[];
  total: EnergyStorageReport;
} {
  const storages = [...storageReports].map(([placed, report]) => ({
    placed,
    ...report,
  }));
  const sum = (key: keyof EnergyStorageReport) =>
    storages.reduce((total, report) => total + report[key], 0);
  return {
    storages,
    total: {
      stored: sum("stored"),
      capacity: sum("capacity"),
      charged: sum("charged"),
      discharged: sum("discharged"),
    },
  };
}

// the water of the last weekly tick (a flow like energy)
export function getWaterFigures() {
  return { produced: currentWaterProduced, used: currentWaterUsed };
}

export function getSitesWaitingForWood(): number {
  return sitesWaitingForWood;
}

// forgets the reports of the last week
export function startWeek() {
  reports = new Map();
  staffedForFarms = new Set();
  waterForFarms = 0;
  waterUsedByFarms = 0;
  waterLeft = 0;
}

export type Material = "wood" | "planks";

// the material a construction site uses: planks if the building costs planks
// (no building costs both), otherwise wood
export function getMaterial(building: Building): Material {
  return building.cost.planks > 0 ? "planks" : "wood";
}

// distributes the energy of this week to the finished buildings that consume
// energy: food producers first, then apartment buildings (by occupancy), then
// all others, each group in placement order; a consumer gets its full demand
// or nothing (no partial supply). Computed in milli-energy so sums are exact.
// Energy storages discharge into a deficit before a consumer stays unpowered
// and charge from the surplus; charging counts as used, discharging as produced.
// Solar fields and wind turbines produce by the weather of the week.
// Storages that need labor get it first, oldest first, from the given labor; one
// without its labor neither charges nor discharges and keeps its energy.
// Hydrogen power plants run after the storages, only in a deficit week: oldest
// first they deliver what is still missing (up to 50 each and the hydrogen in
// stock) and consume the matching hydrogen; they need their labor then.
// The priority is: food producers, homes, water producers, vertical farms,
// all others. A vertical farm is the one consumer that gets part of its demand
// (`verticalDemand`, see planVerticalFarms; none without it) and counts the rest
// as a deficit.
export function distributeEnergy(
  weather: Weather,
  population: PopulationView,
  labor = Infinity,
  hydrogen = 0,
  verticalDemand = new Map<PlacedBuilding, number>(),
): EnergyDistribution {
  const finished = getPlacedBuildings();
  const homeEnergies = new Map<PlacedBuilding, HomeEnergy>();
  const requests = new Map<PlacedBuilding, number>();
  // a consumer gets its full demand or nothing, a vertical farm what is left
  const allocate = (consumers: PlacedBuilding[], available: number) => {
    let left = available;
    let missing = 0;
    const without = new Set<PlacedBuilding>();
    const granted = new Map<PlacedBuilding, number>();
    for (const consumer of consumers) {
      const demand = requests.get(consumer)!;
      const given = isVerticalFarm(consumer)
        ? Math.min(demand, left)
        : demand <= left
          ? demand
          : 0;
      left -= given;
      granted.set(consumer, given);
      if (given < demand) {
        missing += demand - given;
        without.add(consumer);
      }
    }
    return { left, missing, without, granted };
  };
  const priority = ({ building }: PlacedBuilding) =>
    isVerticalFarm({ building })
      ? 3
      : building.produces.food > 0
        ? 0
        : isHome(building)
          ? 1
          : building.produces.water > 0
            ? 2
            : 4;
  // the energy of one network: its generation and its consumers
  const planNetwork = (buildings: PlacedBuilding[]): NetworkEnergy => {
    let produced = 0;
    // milli-energy per source; they add up to `produced`
    const sources = {
      solar: 0,
      wind: 0,
      hydrogen: 0,
      pumpedStorage: 0,
      other: 0,
    };
    for (const placed of buildings) {
      const { building } = placed;
      // panels over the fields feed the grid, no workers or power needed
      const condition = getConditionFactor(placed);
      const panels = milli(
        getExtensionSolarEnergy(placed.extensions, building.type) *
          weather.sun *
          condition,
      );
      produced += panels;
      sources.solar += panels;
      if (isFuelCell(placed)) {
        continue; // it only runs in a deficit week, see below
      }
      const isWind =
        building.type === "WindTurbine" ||
        building.type === "LargeWindTurbine" ||
        building.type === "OffshoreWindTurbine";
      const factor =
        building.type === "SolarField"
          ? weather.sun
          : isWind
            ? weather.wind
            : 1;
      const energy = milli(building.produces.energy * factor * condition);
      produced += energy;
      if (building.type === "SolarField") {
        sources.solar += energy;
      } else if (isWind) {
        sources.wind += energy;
      } else {
        sources.other += energy;
      }
    }
    for (const placed of buildings) {
      if (isHome(placed.building)) {
        const energy = getHomeEnergy(
          placed.building,
          population.countOccupants(placed),
          weather,
        );
        homeEnergies.set(placed, energy);
        // rooftop supply above the own demand is fed into the grid
        produced += energy.exported;
        sources.other += energy.exported;
        requests.set(placed, energy.request);
      } else if (population.isIdleCinema(placed)) {
        requests.set(placed, 0); // nobody to show films to: the projector is off
      } else if (population.isIdleVenue(placed)) {
        requests.set(placed, 0); // nobody to play for: the sound system is off
      } else if (isElectrolyzer(placed)) {
        requests.set(placed, 0); // it only gets the surplus, see produceHydrogen
      } else if (isVerticalFarm(placed)) {
        // only as much as the food that is still missing needs
        requests.set(placed, milli(verticalDemand.get(placed) ?? 0));
      } else {
        requests.set(
          placed,
          milli(placed.building.consumes.energy * getConditionFactor(placed)),
        );
      }
    }
    const consumers = buildings
      .filter((placed) => requests.get(placed)! > 0)
      .sort((a, b) => priority(a) - priority(b) || a.sequence - b.sequence);
    const first = allocate(consumers, produced);
    return {
      buildings,
      consumers,
      granted: first.granted,
      produced,
      sources,
      remaining: first.left,
      deficit: first.missing,
      unpowered: first.without,
    };
  };
  // storages, oldest first
  const allStorages = finished
    .filter(({ building }) => building.energyStorage)
    .sort((a, b) => a.sequence - b.sequence);
  const staffed = new Set<PlacedBuilding>();
  let storageWorkers = 0;
  for (const placed of allStorages) {
    const needed = placed.building.consumes.labor;
    if (needed <= labor - storageWorkers) {
      staffed.add(placed);
      storageWorkers += needed;
    }
  }
  const stored = new Map<PlacedBuilding, number>();
  const charged = new Map<PlacedBuilding, number>();
  const discharged = new Map<PlacedBuilding, number>();
  for (const placed of allStorages) {
    // energy above the capacity is lost (after the removal of an extension)
    stored.set(
      placed,
      Math.min(
        storedEnergy.get(placed) ?? 0,
        milli(getStorageValues(placed).capacity),
      ),
    );
    charged.set(placed, 0);
    discharged.set(placed, 0);
  }
  const states = getPowerNetworks().networks.map(planNetwork);
  const stateOf = new Map<PlacedBuilding, NetworkEnergy>();
  for (const state of states) {
    for (const placed of state.buildings) stateOf.set(placed, state);
  }
  // a deficit: the storages of the network add energy before a consumer stays
  // unpowered
  for (const state of states) {
    if (state.unpowered.size === 0) {
      continue;
    }
    const storages = allStorages.filter(
      (placed) => staffed.has(placed) && stateOf.get(placed) === state,
    );
    const limits = storages.map((placed) =>
      Math.min(milli(getStorageValues(placed).discharge), stored.get(placed)!),
    );
    const available = limits.reduce((sum, limit) => sum + limit, 0);
    const helped = allocate(state.consumers, state.produced + available);
    // only what the consumers use of it is taken from the storages
    const totalTaken = Math.max(0, available - helped.left);
    let need = totalTaken;
    storages.forEach((placed, index) => {
      const taken = Math.min(limits[index], need);
      need -= taken;
      discharged.set(placed, taken);
      stored.set(placed, stored.get(placed)! - taken);
    });
    state.deficit = helped.missing;
    state.unpowered = helped.without;
    state.granted = helped.granted;
    state.remaining = helped.left - (available - totalTaken);
    state.produced += totalTaken;
    for (const placed of storages) {
      state.sources[
        placed.building.type === "PumpedStorage" ? "pumpedStorage" : "other"
      ] += discharged.get(placed)!;
    }
  }
  // still a deficit: the hydrogen power plants deliver the rest into their own
  // network; the labor and the hydrogen are shared, oldest plant first
  const fuelCells = new Map<PlacedBuilding, BuildingReport>();
  let fuelCellWorkers = 0;
  let hydrogenUsed = 0;
  const plants = finished
    .filter(isFuelCell)
    .sort((a, b) => a.sequence - b.sequence);
  if (plants.length > 0) {
    const perPlant = plants[0].building.produces.energy;
    const perHydrogen = perPlant / plants[0].building.consumes.hydrogen;
    // in a deficit network the plants with their labor, oldest first, may run
    let laborLeft = labor - storageWorkers;
    const running = new Set<PlacedBuilding>();
    for (const placed of plants) {
      const needed = placed.building.consumes.labor;
      if (stateOf.get(placed)!.unpowered.size > 0 && needed <= laborLeft) {
        laborLeft -= needed;
        running.add(placed);
      }
    }
    // the networks in the order of their oldest plant
    const plantsOf = new Map<NetworkEnergy, PlacedBuilding[]>();
    for (const placed of plants) {
      const state = stateOf.get(placed)!;
      plantsOf.set(state, [...(plantsOf.get(state) ?? []), placed]);
    }
    let hydrogenLeft = Math.floor(milli(hydrogen * perHydrogen));
    for (const [state, networkPlants] of plantsOf) {
      const inDeficit = state.unpowered.size > 0;
      const available = Math.min(
        networkPlants
          .filter((placed) => running.has(placed))
          .reduce(
            (sum, placed) => sum + milli(perPlant * getConditionFactor(placed)),
            0,
          ),
        hydrogenLeft,
      );
      const helped = allocate(state.consumers, state.produced + available);
      // only what the consumers still need of it is delivered
      const totalTaken = inDeficit ? Math.max(0, available - helped.left) : 0;
      if (inDeficit) {
        state.deficit = helped.missing;
        state.unpowered = helped.without;
        state.granted = helped.granted;
        state.remaining = helped.left - (available - totalTaken);
        state.produced += totalTaken;
        state.sources.hydrogen += totalTaken;
        hydrogenLeft -= totalTaken;
      }
      let need = totalTaken;
      for (const placed of networkPlants) {
        const taken = running.has(placed)
          ? Math.min(milli(perPlant * getConditionFactor(placed)), need)
          : 0;
        need -= taken;
        const energy = taken / 1000;
        const needed = placed.building.consumes.labor;
        const workers = taken > 0 ? needed : 0;
        const used = energy / perHydrogen;
        hydrogenUsed += used;
        fuelCellWorkers += workers;
        fuelCells.set(placed, {
          workers,
          produced: { ...emptyResources, energy },
          consumed: { ...emptyResources, labor: workers, hydrogen: used },
          // a plant that was not needed is not missing anything
          ...(taken === 0 &&
            (inDeficit && !running.has(placed)
              ? { status: "no-workers" as const }
              : inDeficit && available === 0
                ? {
                    status: "missing-resources" as const,
                    missing: toMissing({
                      hydrogen: placed.building.consumes.hydrogen,
                    }),
                  }
                : { status: "not-needed" as const })),
        });
      }
    }
  }
  // a surplus (also while a consumer stays unpowered): it charges the storages
  // of the network, each up to its charge limit and free capacity; the
  // efficiency is applied on charging. After a discharge nothing is left, so a
  // storage never does both.
  for (const placed of allStorages) {
    if (!staffed.has(placed)) {
      continue;
    }
    const state = stateOf.get(placed)!;
    const { capacity, charge, efficiency } = getStorageValues(placed);
    const free = milli(capacity) - stored.get(placed)!;
    const fits = Math.floor(free / efficiency);
    const input = Math.min(state.remaining, milli(charge), fits);
    state.remaining -= input;
    charged.set(placed, input);
    // a storage that takes in all it can hold is full, without rounding loss
    stored.set(
      placed,
      input === fits
        ? milli(capacity)
        : stored.get(placed)! + Math.round(input * efficiency),
    );
  }
  let produced = 0;
  let remaining = 0;
  let deficit = 0;
  const unpowered = new Set<PlacedBuilding>();
  const sources = {
    solar: 0,
    wind: 0,
    hydrogen: 0,
    pumpedStorage: 0,
    other: 0,
  };
  // the electrolyzers of a network share what is left of its surplus
  const electrolyzerSurplus = new Map<PlacedBuilding, { energy: number }>();
  const verticalFarms: EnergyDistribution["verticalFarms"] = new Map();
  for (const state of states) {
    produced += state.produced;
    remaining += state.remaining;
    deficit += state.deficit;
    for (const placed of state.unpowered) unpowered.add(placed);
    for (const key of Object.keys(sources) as (keyof typeof sources)[]) {
      sources[key] += state.sources[key];
    }
    const surplus = { energy: state.remaining / 1000 };
    for (const placed of state.buildings.filter(isElectrolyzer)) {
      electrolyzerSurplus.set(placed, surplus);
    }
    for (const placed of state.buildings.filter(isVerticalFarm)) {
      verticalFarms.set(placed, {
        granted: (state.granted.get(placed) ?? 0) / 1000,
        surplus,
      });
    }
  }
  const storageReports = new Map<PlacedBuilding, EnergyStorageReport>();
  for (const placed of allStorages) {
    storageReports.set(placed, {
      stored: stored.get(placed)! / 1000,
      capacity: getStorageValues(placed).capacity,
      charged: charged.get(placed)! / 1000,
      discharged: discharged.get(placed)! / 1000,
    });
  }
  const homeReports = new Map<PlacedBuilding, HomeEnergyReport>();
  for (const [placed, energy] of homeEnergies) {
    homeReports.set(placed, toHomeEnergyReport(energy, !unpowered.has(placed)));
  }
  const networks = states.map((state) => ({
    buildings: state.buildings,
    produced: state.produced / 1000,
    used: (state.produced - state.remaining) / 1000,
    deficit: state.deficit / 1000,
    unpowered: [...state.unpowered].sort((a, b) => a.sequence - b.sequence),
    hasConsumer: state.consumers.length > 0,
  }));
  return {
    networks,
    produced: produced / 1000,
    used: (produced - remaining) / 1000,
    surplus: remaining / 1000,
    deficit: deficit / 1000,
    unpowered,
    homes: homeReports,
    storages: storageReports,
    stored,
    staffed,
    storageWorkers,
    fuelCells,
    fuelCellWorkers,
    hydrogenUsed,
    weather,
    electrolyzerSurplus,
    verticalFarms,
    sources: {
      solar: sources.solar / 1000,
      wind: sources.wind / 1000,
      hydrogen: sources.hydrogen / 1000,
      pumpedStorage: sources.pumpedStorage / 1000,
      other: sources.other / 1000,
    },
  };
}

// keeps the energy of the week for the reports and the later phases; returns
// the surplus, which is all that is left of the energy
export function applyEnergy(energy: EnergyDistribution): number {
  unpoweredBuildings = energy.unpowered;
  networkReports = energy.networks;
  electrolyzerSurplus = energy.electrolyzerSurplus;
  verticalGrants = energy.verticalFarms;
  homeEnergy = energy.homes;
  storageReports = energy.storages;
  // a demolished storage is not in the map: its energy is lost
  storedEnergy = energy.stored;
  for (const placed of energy.storages.keys()) {
    const workers = energy.staffed.has(placed)
      ? placed.building.consumes.labor
      : 0;
    if (placed.building.consumes.labor > 0) {
      reports.set(placed, {
        workers,
        produced: { ...emptyResources },
        consumed: { ...emptyResources, labor: workers },
        ...(workers === 0 && { status: "no-workers" as const }),
      });
    }
  }
  for (const [placed, report] of energy.fuelCells) {
    reports.set(placed, report);
  }
  currentEnergyProduced = energy.produced;
  currentEnergyUsed = energy.used;
  currentBuildingsWithoutEnergy = energy.unpowered.size;
  const byPlacement = (a: PlacedBuilding, b: PlacedBuilding) =>
    a.sequence - b.sequence;
  const center = ({ center }: PlacedBuilding) => ({ ...center });
  currentEnergyReport = {
    weather: energy.weather,
    sources: energy.sources,
    deficit: energy.deficit,
    unpowered: [...energy.unpowered].sort(byPlacement).map(center),
    storages: [...energy.storages.keys()].sort(byPlacement).map((placed) => ({
      center: center(placed),
      stored: energy.storages.get(placed)!.stored,
      capacity: energy.storages.get(placed)!.capacity,
    })),
  };
  return energy.surplus;
}

// the energy report of the last weekly tick; undefined before the first
export function getEnergyReport(): EnergyWeekReport | undefined {
  return currentEnergyReport;
}

// the weekly maximums of a placed food producer: its own values, scaled by its
// finished extensions (the seasonal shade on the food, extra floors on
// everything); the week decides the season
export function getFarmMaximums(placed: PlacedBuilding, week: number) {
  const { produces, consumes } = placed.building;
  const factor = getExtensionCapacityFactor(
    placed.extensions,
    placed.building.type,
  );
  // a neglected farm grows less and needs less energy and water, not workers
  const condition = getConditionFactor(placed);
  return {
    food:
      produces.food *
      getExtensionFoodFactor(placed.extensions, placed.building.type, week) *
      factor *
      condition,
    workers: consumes.labor * factor,
    energy: consumes.energy * factor * condition,
    water: consumes.water * factor * condition,
  };
}

// the food of a building at full staff, reduced by the shade of its extensions
function getFoodOutput(placed: PlacedBuilding, week: number): number {
  return getFarmMaximums(placed, week).food;
}

// highest food per worker first; Array.sort is stable, so equal efficiency
// keeps the board order
function getFoodBuildingsByEfficiency(
  harvestFactor: HarvestFactor,
  week: number,
): PlacedBuilding[] {
  // without labor demand the efficiency is Infinity
  const efficiency = (placed: PlacedBuilding) =>
    (getFoodOutput(placed, week) *
      getFarmHarvestFactor(harvestFactor, placed)) /
    getFarmMaximums(placed, week).workers;
  // vertical farms cover what is still missing after all of these
  return getPlacedBuildings()
    .filter(
      (placed) => placed.building.produces.food > 0 && !isVerticalFarm(placed),
    )
    .sort((a, b) => efficiency(b) - efficiency(a));
}

const isVerticalFarm = ({ building }: Pick<PlacedBuilding, "building">) =>
  building.type === "VerticalFarm";

// the harvest factor of the week: one number for all farms, or one per farm
// (panels over the fields soften a drought); plan and production both read it
// through getFarmHarvestFactor, so that they cannot differ
export type HarvestFactor = number | ((placed: PlacedBuilding) => number);

function getFarmHarvestFactor(
  harvestFactor: HarvestFactor,
  placed: PlacedBuilding,
): number {
  return typeof harvestFactor === "number"
    ? harvestFactor
    : harvestFactor(placed);
}

// the workers a farm needs for the missing food (at most its own and the
// available labor) and the food of one worker
function staffFarm(
  placed: PlacedBuilding,
  missingFood: number,
  harvestFactor: HarvestFactor,
  efficiency: number,
  labor: number,
  week: number,
): { workers: number; food: number } {
  const factor = getFarmHarvestFactor(harvestFactor, placed);
  const { food, workers: maxWorkers } = getFarmMaximums(placed, week);
  const foodPerWorker = (food / maxWorkers) * efficiency;
  const workers = Math.min(
    Math.ceil(missingFood / (foodPerWorker * factor)),
    maxWorkers,
    labor,
  );
  return { workers, food: foodPerWorker * workers * factor };
}

// the food of the other producers is known before the energy is distributed:
// the energy each vertical farm asks for, oldest first, is the food that is
// still missing (1 energy per food), as far as its workers and the labor that
// is left can grow it
export function planVerticalFarms(
  labor: number,
  foodTarget: number,
  harvestFactor: HarvestFactor,
  efficiency: number,
  week: number,
): Map<PlacedBuilding, number> {
  const demand = new Map<PlacedBuilding, number>();
  const farms = getPlacedBuildings()
    .filter(isVerticalFarm)
    .sort((a, b) => a.sequence - b.sequence);
  if (farms.length === 0) {
    return demand;
  }
  const { missingFood, remainingLabor } = getMissingFood(
    labor,
    foodTarget,
    harvestFactor,
    efficiency,
    week,
  );
  // the farms of one network share the missing food; a farm in another
  // network asks for all of it, so that it takes over if the first one gets
  // no energy (capVerticalDemand takes it back if the first one does)
  const { networkOf } = getPowerNetworks();
  const asked = new Map<PlacedBuilding[], { food: number; workers: number }>();
  for (const placed of farms) {
    const network = networkOf.get(placed)!;
    const before = asked.get(network) ?? { food: 0, workers: 0 };
    const open = Math.max(0, missingFood - before.food);
    const { workers, food } = staffFarm(
      placed,
      open,
      1,
      efficiency,
      Math.max(0, remainingLabor - before.workers),
      week,
    );
    const energy = Math.min(food, open); // the last worker may grow more
    demand.set(placed, energy);
    asked.set(network, {
      food: before.food + energy,
      workers: before.workers + workers,
    });
  }
  return demand;
}

// the food that the other producers leave missing and the labor they leave
export function getMissingFood(
  labor: number,
  foodTarget: number,
  harvestFactor: HarvestFactor,
  efficiency: number,
  week: number,
): { missingFood: number; remainingLabor: number } {
  let producedFood = 0;
  let remainingLabor = labor;
  for (const placed of getFoodBuildingsByEfficiency(harvestFactor, week)) {
    if (placed.building.consumes.labor === 0) {
      producedFood +=
        getFoodOutput(placed, week) *
        getFarmHarvestFactor(harvestFactor, placed);
    } else if (producedFood < foodTarget) {
      const { workers, food } = staffFarm(
        placed,
        foodTarget - producedFood,
        harvestFactor,
        efficiency,
        remainingLabor,
        week,
      );
      producedFood += food;
      remainingLabor -= workers;
    }
  }
  return {
    missingFood: Math.max(0, foodTarget - producedFood),
    remainingLabor,
  };
}

// a farm in another network asks for all the missing food in the plan, but it
// only needs what the older farms did not get: the demand of each farm, oldest
// first, is capped at the food that is still missing after what the older farms
// were granted (`granted` comes from a distribution with the uncapped plan)
export function capVerticalDemand(
  plan: Map<PlacedBuilding, number>,
  granted: EnergyDistribution["verticalFarms"],
  missingFood: number,
): Map<PlacedBuilding, number> {
  const capped = new Map<PlacedBuilding, number>();
  let covered = 0;
  const farms = [...plan.keys()].sort((a, b) => a.sequence - b.sequence);
  for (const placed of farms) {
    const demand = Math.min(
      plan.get(placed)!,
      Math.max(0, missingFood - covered),
    );
    capped.set(placed, demand);
    covered += Math.min(demand, granted.get(placed)!.granted);
  }
  return capped;
}

// food producers get labor before all other buildings, but only as much as
// the target needs; returns the produced food and the workers that were used
// and the energy of the vertical farms that went unused (it is surplus again)
export function produceFood(
  labor: number,
  foodTarget: number,
  harvestFactor: HarvestFactor,
  efficiency: number,
  week: number,
  capacity: Resources = emptyResources,
): {
  food: number;
  workers: number;
  waterWorkers: number;
  unusedEnergy: number;
} {
  let producedFood = 0;
  let remainingLabor = labor;
  for (const placed of getFoodBuildingsByEfficiency(harvestFactor, week)) {
    const { building } = placed;
    const needed = building.consumes.labor;
    if (unpoweredBuildings.has(placed)) {
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "missing-resources",
        missing: toMissing({ energy: building.consumes.energy }),
      });
      continue;
    }
    if (needed === 0) {
      // no staff needed
      const food =
        getFoodOutput(placed, week) *
        getFarmHarvestFactor(harvestFactor, placed);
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
    const { workers, food } = staffFarm(
      placed,
      missingFood,
      harvestFactor,
      efficiency,
      remainingLabor,
      week,
    );
    producedFood += food;
    remainingLabor -= workers;
    reports.set(placed, {
      workers,
      produced: { ...emptyResources, food },
      consumed: { ...emptyResources, labor: workers },
      ...(workers === 0 && { status: "no-workers" as const }),
    });
  }
  // the vertical farms cover what is still missing, oldest first; the weather
  // and the ecology do not change their harvest, the energy is 1 per food
  let unusedEnergy = 0;
  const farms = getPlacedBuildings()
    .filter(isVerticalFarm)
    .sort((a, b) => a.sequence - b.sequence);
  // when a farm is needed, the wells and waterworks are staffed first (after
  // the other food producers); they work only once, see runOtherProductions
  let waterWorkers = 0;
  const needed =
    foodTarget > producedFood &&
    farms.some((placed) => (verticalGrants.get(placed)?.granted ?? 0) > 0);
  if (needed) {
    const stock: Stock = {
      resources: { ...emptyResources, labor: remainingLabor },
    };
    for (const placed of getPlacedBuildings()
      .filter(isWaterProducer)
      .sort((a, b) => a.sequence - b.sequence)) {
      staffedForFarms.add(placed);
      waterWorkers += produce(stock, placed, capacity, efficiency);
      waterForFarms += reports.get(placed)!.produced.water;
    }
    remainingLabor -= waterWorkers;
  }
  for (const placed of farms) {
    const { granted, surplus } = verticalGrants.get(placed) ?? {
      granted: 0,
      surplus: { energy: 0 },
    };
    const missingFood = Math.max(0, foodTarget - producedFood);
    // only what the energy and the water can grow
    const waterFood = (waterForFarms - waterUsedByFarms) * FOOD_PER_WATER;
    const { workers, food } = staffFarm(
      placed,
      Math.min(missingFood, granted, waterFood),
      1,
      efficiency,
      remainingLabor,
      week,
    );
    const grown = Math.min(food, missingFood, granted, waterFood);
    waterUsedByFarms += grown / FOOD_PER_WATER;
    producedFood += grown;
    remainingLabor -= workers;
    unusedEnergy += granted - grown;
    surplus.energy += granted - grown; // back to the surplus of its network
    // what the farm could have grown at most, per limit; the smallest one holds it back
    const wanted = Math.min(missingFood, getFarmMaximums(placed, week).food);
    const farmLimit =
      grown < wanted - WOOD_EPSILON
        ? (
            [
              // first, so that it wins a tie: the plan capped the energy by the workers
              [
                "workers",
                staffFarm(
                  placed,
                  wanted,
                  1,
                  efficiency,
                  remainingLabor + workers,
                  week,
                ).food,
              ],
              ["energy", granted],
              ["water", waterFood],
            ] as const
          ).reduce((least, next) => (next[1] < least[1] ? next : least))[0]
        : undefined;
    reports.set(placed, {
      ...(farmLimit && { farmLimit }),
      workers,
      produced: { ...emptyResources, food: grown },
      consumed: {
        ...emptyResources,
        labor: workers,
        energy: grown,
        water: grown / FOOD_PER_WATER,
      },
      ...(workers === 0 && {
        status:
          missingFood <= 0
            ? ("not-needed" as const)
            : remainingLabor <= 0
              ? ("no-workers" as const)
              : ("missing-resources" as const),
      }),
      ...(workers === 0 &&
        missingFood > 0 &&
        remainingLabor > 0 && {
          // the inputs of which nothing usable was left, with the full demand
          missing: toMissing({
            energy: granted <= 0 ? placed.building.consumes.energy : 0,
            // the wells only work for a farm that has energy
            water:
              granted > 0 && waterFood <= 0
                ? placed.building.consumes.water
                : 0,
          }),
        }),
    });
  }
  currentEnergyUsed -= unusedEnergy; // reserved energy never counts as used
  return {
    food: producedFood,
    workers: labor - remainingLabor - waterWorkers,
    waterWorkers,
    unusedEnergy,
  };
}

// reports the teachers of the schools
export function reportStaffing(
  staffing: { school: PlacedBuilding; workers: number; needed: number }[],
) {
  for (const { school, workers, needed } of staffing) {
    reports.set(school, {
      workers,
      produced: { ...emptyResources },
      consumed: { ...emptyResources, labor: workers },
      ...(workers === 0 && {
        status:
          needed === 0 ? ("not-needed" as const) : ("no-workers" as const),
      }),
    });
  }
}

// distributes the labor on the construction sites, oldest first; returns the
// labor that was used and the stock after the material was taken
export function construct(
  labor: number,
  resources: Resources,
): { workers: number; resources: Resources } {
  const stock = { ...resources };
  let used = 0;
  sitesWaitingForWood = 0;
  siteBuilders = new Map();
  siteWorkers = new Map();
  siteWorkDone = new Map();
  siteStatus = new Map();
  siteMissing = new Map();
  siteMissingAll = new Map();
  for (const site of getSiteQueue()) {
    const { cost, maxBuilders } = site.building;
    const workRate = site.workRate!;
    const material = getMaterial(site.building);
    // material per worker-week: it follows the work, not the builders
    const perWorker = cost.labor > 0 ? cost[material] / cost.labor : 0;
    // no more builders than the remaining work needs
    const needed = Math.ceil(site.remainingWork! / workRate - WOOD_EPSILON);
    const possible = Math.min(maxBuilders, needed, labor - used);
    // only the material that is on the site: the orders delivered it before
    const available = site.siteWood!;
    // a supply that covers the remaining material does not limit the builders
    const covered = available >= site.remainingWood! - WOOD_EPSILON;
    const affordable =
      perWorker > 0 && !covered
        ? Math.floor(available / (perWorker * workRate) + WOOD_EPSILON)
        : Infinity;
    // concrete and steel are delivered to the site like the planks, and follow
    // the work as well
    const concretePerWorker = cost.labor > 0 ? cost.concrete / cost.labor : 0;
    const remainingConcrete = site.remainingConcrete ?? 0;
    const siteConcrete = site.siteConcrete ?? 0;
    const concreteAffordable =
      concretePerWorker > 0 && siteConcrete < remainingConcrete - WOOD_EPSILON
        ? Math.floor(
            siteConcrete / (concretePerWorker * workRate) + WOOD_EPSILON,
          )
        : Infinity;
    const steelPerWorker = cost.labor > 0 ? cost.steel / cost.labor : 0;
    const remainingSteel = site.remainingSteel ?? 0;
    const siteSteel = site.siteSteel ?? 0;
    const steelAffordable =
      steelPerWorker > 0 && siteSteel < remainingSteel - WOOD_EPSILON
        ? Math.floor(siteSteel / (steelPerWorker * workRate) + WOOD_EPSILON)
        : Infinity;
    const workers = Math.min(
      possible,
      affordable,
      concreteAffordable,
      steelAffordable,
    );
    const done = workers * workRate;
    const work =
      done >= site.remainingWork! - WOOD_EPSILON ? site.remainingWork! : done;
    if (possible > 0 && affordable === 0) {
      sitesWaitingForWood++;
    }
    if (possible <= 0) {
      siteStatus.set(site, "waitingForBuilders");
    } else if (workers === 0) {
      siteStatus.set(site, "waitingForMaterials");
      // the first material of the cost (order of `Resources`) that allows no work
      const lacking: [SiteMaterial, number][] = [
        [material, affordable],
        ["steel", steelAffordable],
        ["concrete", concreteAffordable],
      ];
      siteMissing.set(site, lacking.find(([, can]) => can === 0)![0]);
    } else {
      siteLastWork.set(site, work);
      siteWorkDone.set(site, work);
    }
    // the last work week uses exactly the remaining material of the site
    const amount = Math.min(
      work === site.remainingWork! ? site.remainingWood! : work * perWorker,
      available,
    );
    site.siteWood = site.siteWood! - amount;
    site.remainingWood = site.remainingWood! - amount;
    if (concretePerWorker > 0) {
      const concrete = Math.min(
        work === site.remainingWork!
          ? remainingConcrete
          : work * concretePerWorker,
        siteConcrete,
      );
      site.siteConcrete = siteConcrete - concrete;
      site.remainingConcrete = remainingConcrete - concrete;
    }
    if (steelPerWorker > 0) {
      const steel = Math.min(
        work === site.remainingWork! ? remainingSteel : work * steelPerWorker,
        siteSteel,
      );
      site.siteSteel = siteSteel - steel;
      site.remainingSteel = remainingSteel - steel;
    }
    if (siteStatus.get(site) === "waitingForMaterials") {
      // what still lacks after this week: the remaining need minus the
      // material on the site
      siteMissingAll.set(
        site,
        toMissing({
          [material]:
            affordable === 0 ? site.remainingWood! - site.siteWood! : 0,
          steel:
            steelAffordable === 0 ? site.remainingSteel! - site.siteSteel! : 0,
          concrete:
            concreteAffordable === 0
              ? site.remainingConcrete! - site.siteConcrete!
              : 0,
        }),
      );
    }
    workOnSite(site, work);
    siteBuilders.set(site, workers);
    if (workers > 0) {
      siteWorkers.set(site, workers);
    }
    used += workers;
  }
  return { workers: used, resources: stock };
}

function getFreeSiteMaterial(site: PlacedBuilding): number {
  return site.remainingWood! - site.siteWood!;
}

// the wood supply of a sawmill holds one week's consumption
function getFreeSawmillWood(sawmill: PlacedBuilding): number {
  return sawmill.building.consumes.wood - (sawmill.sawmillWood ?? 0);
}

// wood that is distributed at once (cleared forest) goes into the supplies of
// the construction sites that use it first (oldest first, each up to its free
// space), the rest into the storages, capped by the capacity; wood goes into
// the supplies of the sawmills (placement order) between the sites and the
// storage; produced planks go into the storages only (the sites order them);
// returns the new stock
export function deliver(
  resources: Resources,
  sites: PlacedBuilding[],
  sawmills: PlacedBuilding[],
  material: Material,
  amount: number,
  capacity: number,
  producer?: PlacedBuilding,
): Resources {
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
  // a stock above the capacity (granted or after a demolition) is kept
  const stored = Math.max(
    resources[material],
    Math.min(resources[material] + rest, capacity),
  );
  // the producer's own storage first, then the others in placement order
  addToStocks(
    getMaterialStorages(material),
    material,
    stored - resources[material],
    producer,
  );
  return { ...resources, [material]: stored };
}

// the finished storages of wood or planks in placement order, cached per
// board version (the callers do not change the list)
const storageCache = new Map<
  StockMaterial,
  { version: number; list: PlacedBuilding[] }
>();
export function getMaterialStorages(material: StockMaterial): PlacedBuilding[] {
  const version = getBoardVersion();
  const cached = storageCache.get(material);
  if (cached?.version === version) {
    return cached.list;
  }
  const list = getStorages(getPlacedBuildings(), material);
  storageCache.set(material, { version, list });
  return list;
}

// takes wood or planks that a consumer used from the storage nearest to it
function takeStock(
  material: StockMaterial,
  amount: number,
  from: HexCoordinates,
) {
  takeFromStocks(getMaterialStorages(material), material, amount, from);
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

// the stock while the productions of a week run one after the other
type Stock = { resources: Resources };

// the ore of a steelworks or the stone of a concrete plant on its way into the
// recipe (missing means empty)
function getPlantSupply(
  placed: PlacedBuilding,
  field: "plantOre" | "plantStone",
): number {
  return placed[field] ?? 0;
}

// the room in the own stock of a building for what it produces
function getOwnRoom(placed: PlacedBuilding, material: StockMaterial): number {
  return Math.max(
    0,
    (placed.building.storage?.[material] ?? 0) - getStock(placed, material),
  );
}

// the inputs of a building at the given condition factor: everything falls in
// the same proportion, only the workers stay
function scaleInputs(consumes: Resources, factor: number): Resources {
  if (factor === 1) {
    return consumes;
  }
  const scaled = { ...consumes };
  for (const key of Object.keys(scaled) as (keyof Resources)[]) {
    if (key !== "labor") {
      scaled[key] *= factor;
    }
  }
  return scaled;
}

// lets one building work if it has what it needs; returns its workers
function produce(
  stock: Stock,
  placed: PlacedBuilding,
  capacity: Resources,
  workEfficiency: number,
): number {
  const { building } = placed;
  const output = getOutputMaterial(building);
  // a sawmill stops (and keeps its labor free) when the storages have no room
  // for its planks
  if (output && stock.resources[output] >= capacity[output]) {
    return 0;
  }
  // a mine, quarry, concrete plant or steelworks with a full stock of its own
  // is not needed; the other producers go on
  const oreRoom = getOwnRoom(placed, "ore");
  const steelRoom = getOwnRoom(placed, "steel");
  const stoneRoom = getOwnRoom(placed, "stone");
  const concreteRoom = getOwnRoom(placed, "concrete");
  if (
    (building.produces.ore > 0 && oreRoom === 0) ||
    (building.produces.stone > 0 && stoneRoom === 0) ||
    (building.produces.steel > 0 && steelRoom === 0) ||
    (building.produces.concrete > 0 && concreteRoom === 0)
  ) {
    reports.set(placed, {
      workers: 0,
      produced: { ...emptyResources },
      consumed: { ...emptyResources },
      status: "not-needed",
    });
    return 0;
  }
  if (
    building.type === "Steelworks" &&
    stock.resources.scrap > WOOD_EPSILON &&
    !unpoweredBuildings.has(placed) &&
    stock.resources.labor >= building.consumes.labor
  ) {
    return produceSteelFromScrap(stock, placed, steelRoom, workEfficiency);
  }
  // a sawmill uses its own wood supply before the stock, a steelworks its ore
  // and a concrete plant its stone
  const supply = placed.sawmillWood ?? 0;
  const ore = getPlantSupply(placed, "plantOre");
  const stone = getPlantSupply(placed, "plantStone");
  const supplies: Partial<Record<keyof Resources, number>> = {
    wood: supply,
    ore,
    stone,
  };
  // a neglected building produces less and needs less of everything but
  // workers
  const condition = getConditionFactor(placed);
  const consumes = scaleInputs(building.consumes, condition);
  // energy is not a stock: the distribution at the start of the week decided
  // whether the building has it
  if (
    unpoweredBuildings.has(placed) ||
    unwateredBuildings.has(placed) ||
    !hasEnoughResources(
      {
        ...stock.resources,
        wood: supply, // a sawmill works with the wood it has ordered
        ore,
        stone,
        energy: consumes.energy,
        water: consumes.water,
      },
      consumes,
    )
  ) {
    // no partial production
    const lacking = (resource: keyof Resources, available: number) =>
      Math.max(0, consumes[resource] - available);
    const missing = toMissing({
      ...Object.fromEntries(
        (Object.keys(consumes) as (keyof Resources)[])
          .filter((resource) => resource !== "labor")
          .map((resource) => [
            resource,
            lacking(resource, supplies[resource] ?? stock.resources[resource]),
          ]),
      ),
      // energy and water are granted completely or not at all
      energy: unpoweredBuildings.has(placed) ? consumes.energy : 0,
      water: unwateredBuildings.has(placed) ? consumes.water : 0,
    });
    reports.set(placed, {
      workers: 0,
      produced: { ...emptyResources },
      consumed: { ...emptyResources },
      ...(nonZeroValues(building.produces) && {
        status: "missing-resources" as const,
        missing,
      }),
    });
    return 0;
  }
  const fromSupply = Math.min(supply, consumes.wood);
  if (supply > 0) {
    placed.sawmillWood = supply - fromSupply;
  }
  const woodUsed = consumes.wood - fromSupply;
  // the ore and the stone come from the supply of the plant
  if (consumes.ore > 0) {
    placed.plantOre = ore - consumes.ore;
  }
  if (consumes.stone > 0) {
    placed.plantStone = stone - consumes.stone;
  }
  stock.resources = subtractResources(stock.resources, {
    ...consumes,
    wood: woodUsed,
    ore: 0,
    stone: 0,
    energy: 0,
    water: 0,
  });
  takeStock("wood", woodUsed, placed.center);
  for (const material of ORDER_MATERIALS) {
    if (material !== "wood" && material !== "ore" && material !== "stone") {
      takeStock(material, consumes[material], placed.center);
    }
  }
  // passive production (no workers) is not scaled by the work efficiency
  const efficiency =
    (building.consumes.labor > 0 ? workEfficiency : 1) * condition;
  const produced = Object.fromEntries(
    Object.entries(building.produces).map(([key, value]) => [
      key,
      value * efficiency,
    ]),
  ) as Resources;
  // a partly full ore or stone storage takes only what fits
  produced.ore = Math.min(produced.ore, oreRoom);
  produced.stone = Math.min(produced.stone, stoneRoom);
  produced.steel = Math.min(produced.steel, steelRoom);
  produced.concrete = Math.min(produced.concrete, concreteRoom);
  // the output goes into the own stock only
  addToStocks([placed], "ore", produced.ore);
  addToStocks([placed], "stone", produced.stone);
  addToStocks([placed], "steel", produced.steel);
  addToStocks([placed], "concrete", produced.concrete);
  stock.resources = addResources(stock.resources, {
    ...produced,
    wood: 0,
    planks: 0,
    energy: 0,
    water: 0,
  });
  if (output) {
    stock.resources = deliver(
      stock.resources,
      [],
      [],
      output,
      produced[output],
      capacity[output],
      placed,
    );
  }
  reports.set(placed, {
    workers: building.consumes.labor,
    produced,
    consumed: { ...consumes },
  });
  return building.consumes.labor;
}

// scrap and energy for 1 steel from scrap
const SCRAP_PER_STEEL = 1.1;
const SCRAP_ENERGY_PER_STEEL = 0.6;

// a steelworks with scrap melts it first (the older steelworks first, as they
// run in placement order); the rest of its week runs by the ore recipe in
// proportion, if ore and hydrogen are there, otherwise only the scrap part
// runs. Returns its workers
function produceSteelFromScrap(
  stock: Stock,
  placed: PlacedBuilding,
  steelRoom: number,
  workEfficiency: number,
): number {
  const condition = getConditionFactor(placed);
  const consumes = scaleInputs(placed.building.consumes, condition);
  const full = placed.building.produces.steel * workEfficiency * condition;
  const total = Math.min(full, steelRoom);
  const fromScrap = Math.min(total, stock.resources.scrap / SCRAP_PER_STEEL);
  let share = (total - fromScrap) / full;
  const ore = getPlantSupply(placed, "plantOre");
  if (
    share * consumes.ore > ore ||
    share * consumes.hydrogen > stock.resources.hydrogen
  ) {
    share = 0;
  }
  const fromOre = share * full;
  const consumed: Resources = {
    ...emptyResources,
    ore: share * consumes.ore,
    hydrogen: share * consumes.hydrogen,
    scrap: fromScrap * SCRAP_PER_STEEL,
    energy: share * consumes.energy + fromScrap * SCRAP_ENERGY_PER_STEEL,
    labor: consumes.labor,
  };
  stock.resources = {
    ...subtractResources(stock.resources, { ...consumed, ore: 0, energy: 0 }),
    steel: stock.resources.steel + fromScrap + fromOre,
  };
  placed.plantOre = ore - consumed.ore;
  addToStocks([placed], "steel", fromScrap + fromOre);
  reports.set(placed, {
    workers: consumes.labor,
    produced: { ...emptyResources, steel: fromScrap + fromOre },
    consumed,
    scrapSteel: fromScrap,
  });
  return consumes.labor;
}

// rubble a recycling yard crushes to stone in a week at most
const YARD_CRUSHING = 50;

// the recycling yards crush rubble to the same amount of stone, oldest first
// and before the concrete plant: up to 50 a week, less with less rubble or
// less room for stone, with the same workers and energy; without rubble or
// room a yard is not needed. Returns their workers
function crushRubble(stock: Stock, yards: PlacedBuilding[]): number {
  let workers = 0;
  for (const placed of yards) {
    const { consumes } = placed.building;
    const crushed = Math.min(
      YARD_CRUSHING,
      stock.resources.rubble,
      getOwnRoom(placed, "stone"),
    );
    const report = (status?: BuildingStatus, missing?: MissingResource[]) =>
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        ...(status && { status }),
        ...(missing && { missing }),
      });
    if (crushed <= WOOD_EPSILON) {
      report("not-needed");
    } else if (unpoweredBuildings.has(placed)) {
      report("missing-resources", toMissing({ energy: consumes.energy }));
    } else if (stock.resources.labor < consumes.labor) {
      report("no-workers");
    } else {
      stock.resources = addResources(stock.resources, {
        ...emptyResources,
        rubble: -crushed,
        stone: crushed,
        labor: -consumes.labor,
      });
      workers += consumes.labor;
      addToStocks([placed], "stone", crushed);
      reports.set(placed, {
        workers: consumes.labor,
        produced: { ...emptyResources, stone: crushed },
        consumed: {
          ...emptyResources,
          rubble: crushed,
          labor: consumes.labor,
          energy: consumes.energy,
        },
      });
    }
  }
  return workers;
}

const isElectrolyzer = ({ building }: PlacedBuilding) =>
  building.type === "Electrolyzer";

function isFuelCell({ building }: PlacedBuilding) {
  return building.type === "HydrogenPowerPlant";
}

// gives the water of the week to the finished buildings that consume water,
// oldest first; a consumer gets all of its water or none (electrolyzers take
// what is left afterwards); returns the water that is left
function distributeWater(finished: PlacedBuilding[], produced: number): number {
  // the vertical farms took their water already
  let remaining = produced - waterUsedByFarms;
  unwateredBuildings = new Set();
  const consumers = finished
    .filter(
      (placed) =>
        placed.building.consumes.water > 0 &&
        !isElectrolyzer(placed) &&
        !isVerticalFarm(placed),
    )
    .sort((a, b) => a.sequence - b.sequence);
  for (const consumer of consumers) {
    const demand =
      consumer.building.consumes.water * getConditionFactor(consumer);
    if (demand <= remaining) {
      remaining -= demand;
    } else {
      unwateredBuildings.add(consumer);
    }
  }
  currentWaterProduced = produced;
  currentWaterUsed = produced - remaining;
  return remaining;
}

// the electrolyzers turn the surplus energy and the water that is left into
// hydrogen, oldest first; they never take energy from other consumers and
// produce partly: the output is limited by the surplus energy, the water, the
// free hydrogen storage and the maximum; the labor is all or nothing.
// Returns their workers; the stock keeps the energy surplus that is left
function produceHydrogen(
  stock: Stock,
  electrolyzers: PlacedBuilding[],
  water: number,
  capacity: Resources,
): number {
  let waterLeft = water;
  let workers = 0;
  for (const placed of electrolyzers) {
    // a neglected electrolyzer makes less hydrogen from proportionally less
    const condition = getConditionFactor(placed);
    const consumes = scaleInputs(placed.building.consumes, condition);
    const produces = {
      ...placed.building.produces,
      hydrogen: placed.building.produces.hydrogen * condition,
    };
    const free = Math.max(0, capacity.hydrogen - stock.resources.hydrogen);
    const status = (value: BuildingStatus, missing?: MissingResource[]) =>
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: value,
        ...(missing && { missing }),
      });
    if (free <= WOOD_EPSILON) {
      status("not-needed");
      continue;
    }
    if (stock.resources.labor < consumes.labor) {
      status("no-workers");
      continue;
    }
    // only the surplus of its own network
    const surplus = electrolyzerSurplus.get(placed) ?? { energy: 0 };
    const output = Math.min(
      produces.hydrogen,
      (Math.min(stock.resources.energy, surplus.energy) * produces.hydrogen) /
        consumes.energy,
      (waterLeft * produces.hydrogen) / consumes.water,
      free,
    );
    if (output <= WOOD_EPSILON) {
      // only the inputs of which nothing usable was left, with the full demand
      status(
        "missing-resources",
        toMissing({
          energy:
            Math.min(stock.resources.energy, surplus.energy) <= WOOD_EPSILON
              ? consumes.energy
              : 0,
          water: waterLeft <= WOOD_EPSILON ? consumes.water : 0,
        }),
      );
      continue;
    }
    const energy = (output * consumes.energy) / produces.hydrogen;
    const used = (output * consumes.water) / produces.hydrogen;
    stock.resources = {
      ...addResources(stock.resources, {
        ...emptyResources,
        hydrogen: output,
        labor: -consumes.labor,
      }),
      energy: stock.resources.energy - energy,
    };
    waterLeft -= used;
    surplus.energy -= energy;
    currentEnergyUsed += energy;
    currentWaterUsed += used;
    workers += consumes.labor;
    reports.set(placed, {
      workers: consumes.labor,
      produced: { ...emptyResources, hydrogen: output },
      consumed: {
        ...emptyResources,
        labor: consumes.labor,
        energy,
        water: used,
      },
    });
  }
  return workers;
}

const isWaterProducer = ({ building }: PlacedBuilding) =>
  building.produces.water > 0;
const isSawmill = ({ building }: PlacedBuilding) =>
  building.produces.planks > 0;
const isWoodcutter = ({ building }: PlacedBuilding) =>
  building.type === "Woodcutter";

// the finished sawmills in placement order
function getSawmills(): PlacedBuilding[] {
  return getPlacedBuildings()
    .filter(isSawmill)
    .sort((a, b) => a.sequence - b.sequence);
}

// the sawmills and then the woodcutters work before construction, so wood and
// planks keep flowing; returns the workers of the sawmills (production) and of
// the woodcutters (forestry) and the stock afterwards
export function runWoodProductions(
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
  week: number,
): { production: number; forestry: number; resources: Resources } {
  const sawmills = runSawmills(resources, capacity, workEfficiency);
  const woodcutters = runWoodcutters(sawmills.resources, workEfficiency, week);
  return {
    production: sawmills.workers,
    forestry: woodcutters.workers,
    resources: woodcutters.resources,
  };
}

// the sawmills work in placement order; returns their workers
export function runSawmills(
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  let workers = 0;
  for (const placed of getSawmills()) {
    workers += produce(stock, placed, capacity, workEfficiency);
  }
  return { workers, resources: stock.resources };
}

// the woodcutters work in placement order and get their harvest tiles all at
// once; the forest tiles they harvest do not produce passively
export function runWoodcutters(
  resources: Resources,
  workEfficiency: number,
  week: number,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  let workers = 0;
  const harvest = assignHarvestTiles(getPlacedBuildings().filter(isWoodcutter));
  for (const [woodcutter, tiles] of harvest) {
    workers += harvestWood(stock, woodcutter, tiles, workEfficiency, week);
  }
  return { workers, resources: stock.resources };
}

// the productions that are neither food, schools, sawmills nor woodcutters
// (those run before construction); returns the workers that were assigned to
// them (forestry) and the stock afterwards
export function runOtherProductions(
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
  population: PopulationView,
): { forestry: number; resources: Resources } {
  // the places in their default order (see staffingOrder.ts)
  const water = runWater(resources, capacity, workEfficiency);
  let stock = water.resources;
  let forestry = water.workers;
  for (const type of PRODUCTION_TYPES) {
    const result = runProduction(
      type,
      stock,
      capacity,
      workEfficiency,
      population,
    );
    stock = result.resources;
    forestry += result.workers;
  }
  const rest = runRemainingProductions(stock, capacity, workEfficiency);
  return { forestry: forestry + rest.workers, resources: rest.resources };
}

// the building types that runProduction lets work (the other places have their
// own steps), in the default order
const PRODUCTION_TYPES: BuildingType[] = [
  "RecyclingYard", // crushes before the concrete plant needs the stone
  "Mine",
  "Quarry",
  "ConcretePlant",
  "Steelworks",
  "BikeWorkshop",
  "Cinema",
  "Electrolyzer",
  "OpenAirStage",
  "ConcertHall",
  "Club",
  "Stadium",
];

// water is a weekly flow: the producers work, the consumers get what they need
// in placement order, and whatever is left is lost; the wells that were staffed
// ahead of the vertical farms already worked and are counted; the electrolyzers
// use what is left; returns the workers of the wells
export function runWater(
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  const finished = getPlacedBuildings();
  let workers = 0;
  let water = 0;
  for (const placed of finished.filter(isWaterProducer)) {
    if (!staffedForFarms.has(placed)) {
      workers += produce(stock, placed, capacity, workEfficiency);
    }
    water += reports.get(placed)!.produced.water;
  }
  waterLeft = distributeWater(finished, water);
  return { workers, resources: stock.resources };
}

// lets the finished buildings of one place type work (not schools, daycares,
// care centers, sawmills, woodcutters and theaters, which have their own
// steps); returns their workers and the stock afterwards
export function runProduction(
  type: BuildingType,
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
  population: PopulationView,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  const buildings = getPlacedBuildings()
    .filter(({ building }) => building.type === type)
    .sort((a, b) => a.sequence - b.sequence);
  if (type === "RecyclingYard") {
    const workers = crushRubble(stock, buildings);
    return { workers, resources: stock.resources };
  }
  if (type === "Electrolyzer") {
    // the electrolyzers use what is left of the energy and the water
    const workers = produceHydrogen(stock, buildings, waterLeft, capacity);
    return { workers, resources: stock.resources };
  }
  let workers = 0;
  for (const placed of buildings) {
    // a venue that nobody nearby wants is not needed
    if (
      population.isIdleCinema(placed) ||
      population.isIdleBikeWorkshop(placed) ||
      population.isIdleVenue(placed)
    ) {
      reports.set(placed, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "not-needed",
      });
      continue;
    }
    const staffed = produce(stock, placed, capacity, workEfficiency);
    workers += staffed;
    if (type === "Club" && staffed === 0) {
      // a club with dancers nearby that does not run lacks energy or its DJ
      const unpowered = unpoweredBuildings.has(placed);
      reports.set(placed, {
        ...reports.get(placed)!,
        status: unpowered ? "missing-resources" : "no-workers",
        ...(unpowered && {
          missing: toMissing({ energy: placed.building.consumes.energy }),
        }),
      });
    }
  }
  return { workers, resources: stock.resources };
}

// the finished buildings that have no place and no earlier step (passive
// producers); returns their workers and the stock afterwards
export function runRemainingProductions(
  resources: Resources,
  capacity: Resources,
  workEfficiency: number,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  const finished = getPlacedBuildings();
  // the forest tiles of the woodcutters do not produce passively
  const harvested = new Set<PlacedBuilding>();
  for (const tiles of assignHarvestTiles(
    finished.filter(isWoodcutter),
  ).values()) {
    for (const tile of tiles) {
      harvested.add(getPlacedBuilding(tile)!);
    }
  }
  let workers = 0;
  for (const placed of finished) {
    // food is already produced, the places and the water have their own steps
    if (
      placed.building.produces.food > 0 ||
      getPlaceOf(placed.building.type) !== undefined ||
      placed.building.type === "Supermarket" || // staffed after the food
      isWaterProducer(placed) ||
      (placed.building.energyStorage && placed.building.consumes.labor > 0) || // staffed with the energy
      isFuelCell(placed) || // reported with the energy
      harvested.has(placed)
    ) {
      continue;
    }
    workers += produce(stock, placed, capacity, workEfficiency);
  }
  return { workers, resources: stock.resources };
}

// theaters (actors) and music schools (teachers) are only open when fully staffed
function isStaffedLeisure(type: BuildingType): boolean {
  return type === "Theater" || type === "MusicSchool";
}

// staffs the finished theaters and music schools (after the other productions)
// with their actors or teachers; one without an eligible resident in its
// neighborhood is not needed and one with fewer workers than needed has none
// at all; returns the fully staffed sites, their workers and the stock
// afterwards
export function staffTheaters(
  resources: Resources,
  population: PopulationView,
  type?: "Theater" | "MusicSchool", // only this type (default: both)
): { staffed: Set<PlacedBuilding>; workers: number; resources: Resources } {
  const stock = { ...resources };
  const staffed = new Set<PlacedBuilding>();
  let workers = 0;
  const theaters = getPlacedBuildings()
    .filter(
      ({ building }) =>
        isStaffedLeisure(building.type) && (!type || building.type === type),
    )
    .sort((a, b) => a.sequence - b.sequence);
  for (const theater of theaters) {
    const needed = theater.building.consumes.labor;
    if (!population.hasAudience(theater)) {
      reports.set(theater, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "not-needed",
      });
    } else if (stock.labor < needed) {
      reports.set(theater, {
        workers: 0,
        produced: { ...emptyResources },
        consumed: { ...emptyResources },
        status: "no-workers",
      });
    } else {
      stock.labor -= needed;
      workers += needed;
      staffed.add(theater);
      reports.set(theater, {
        workers: needed,
        produced: { ...emptyResources },
        consumed: { ...emptyResources, labor: needed },
      });
    }
  }
  return { staffed, workers, resources: stock };
}

// the settlers' camps gather wood with the labor that is still free, after
// all other productions: they harvest the forest tiles in reach that no
// woodcutter harvests into their yard, only while it has room; returns their
// workers and the stock afterwards
export function runSettlersCamps(
  resources: Resources,
  week: number,
): { workers: number; resources: Resources } {
  const stock: Stock = { resources: { ...resources } };
  const camps = getPlacedBuildings().filter(
    ({ building }) => building.type === "SettlersCamp",
  );
  const taken = new Set<string>();
  for (const tiles of assignHarvestTiles(
    getPlacedBuildings().filter(isWoodcutter),
  ).values()) {
    for (const { q, r } of tiles) {
      taken.add(`${q},${r}`);
    }
  }
  let workers = 0;
  for (const camp of camps) {
    const tiles = assignHarvestTiles([camp])
      .get(camp)!
      .filter(({ q, r }) => !taken.has(`${q},${r}`));
    if (
      stock.resources.labor < CAMP_WOOD_WORKERS ||
      getFreeYard(camp) < CAMP_MAX_WOOD - WOOD_EPSILON ||
      countMatureStands(tiles, week) < 1
    ) {
      continue;
    }
    stock.resources = {
      ...stock.resources,
      labor: stock.resources.labor - CAMP_WOOD_WORKERS,
    };
    camp.yard = (camp.yard ?? 0) + CAMP_MAX_WOOD;
    cutNearestStands(camp.center, tiles, CAMP_MAX_WOOD, week);
    workers += CAMP_WOOD_WORKERS;
    const report = reports.get(camp)!;
    reports.set(camp, {
      ...report,
      workers: report.workers + CAMP_WOOD_WORKERS,
      produced: addResources(report.produced, {
        ...emptyResources,
        wood: CAMP_MAX_WOOD,
      }),
      consumed: addResources(report.consumed, {
        ...emptyResources,
        labor: CAMP_WOOD_WORKERS,
      }),
    });
  }
  return { workers, resources: stock.resources };
}

function harvestWood(
  stock: Stock,
  woodcutter: PlacedBuilding,
  tiles: HexCoordinates[],
  workEfficiency: number,
  week: number,
): number {
  // a woodcutter whose yard is full pauses until the wood is ordered
  const freeCapacity = getFreeYard(woodcutter);
  // a neglected woodcutter fells less per worker
  workEfficiency *= getConditionFactor(woodcutter);
  const freeWorkers = Math.min(
    woodcutter.building.consumes.labor,
    stock.resources.labor,
  );
  // only whole stands are cut: the output is capped by the mature stands of
  // the tiles and rounded down to whole wood
  const mature = countMatureStands(tiles, week);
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
  stock.resources = {
    ...stock.resources,
    labor: stock.resources.labor - workers,
  };
  woodcutter.yard = (woodcutter.yard ?? 0) + output;
  cutNearestStands(woodcutter.center, tiles, output, week);
  reports.set(woodcutter, {
    workers,
    produced: { ...emptyResources, wood: output },
    consumed: { ...emptyResources, labor: workers },
    woodLimit,
  });
  return workers;
}
