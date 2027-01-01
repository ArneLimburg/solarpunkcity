// Orders for wood and planks (pure apart from the board it reads): the places
// that need material order it from the yards of the woodcutters and camps and
// from the stocks of the sawmills and storages. Sequence: construction sites and
// extensions (oldest first), sawmills, then wood storages (wood from the yards
// only). The source is the best one of #724 (`getBestSource`). A delivery up to
// `FREE_STEPS` steps arrives at once (`deliverOrders`); a longer one is a trip
// on foot (`startTrips`, `arriveTrips`): one worker takes up to 2 units, the
// goods arrive after the delivery time and the worker is free again after the
// way back. Goods on their way count as ordered. A destination without a route
// gets nothing. Material that belongs to no building (granted) can be used by
// every site and sawmill, wherever it is.
import { check, isNumber } from "./saveData";
import {
  createDetached,
  getPlacedBuildings,
  getPlacedFootprint,
  getSequenceIndex,
  getSiteQueue,
  isStanding,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import type { Resources } from "./resources";
import {
  addToStocks,
  getFoodCapacity,
  getStock,
  getStorages,
  getTotalStock,
  ORDER_MATERIALS,
  STOCK_MATERIALS,
  takeFromStock,
  type OrderMaterial,
  type StockMaterial,
} from "./stocks";
import { ENDS, getStepDistance } from "./stepDistance";
import {
  CARGO_BIKE,
  FOOT,
  getBestSource,
  getDeliveryBetween,
  withLoad,
  type Delivery,
} from "./transport";
import { getFreeYard, hasYard } from "./woodcutter";
import { tileKey } from "./hexGeometry";
import {
  getRailNetworks,
  getTrackTiles,
  type RailNetwork,
  summarizeNetwork,
  type NetworkSummary,
} from "./railNetwork";
import {
  chooseTrainRoute,
  getStartableTrains,
  getTrainCount,
  getTrainDelivery,
  TRAIN,
  type TrainRoute,
} from "./trains";

export type { OrderMaterial };

// what a trip carries: the materials of the orders and food for supermarkets
export type TripMaterial = OrderMaterial | "food";

const EPSILON = 1e-9;

// the food orders of a week, given by the caller: the weekly demand of every
// supermarket that orders, and the food that farms, organic homesteads and
// settlers' camps keep back for their residents (producers without an entry
// keep nothing back)
export type FoodOrders = {
  demand: ReadonlyMap<PlacedBuilding, number>;
  reserve: ReadonlyMap<PlacedBuilding, number>;
};

const NO_FOOD: FoodOrders = { demand: new Map(), reserve: new Map() };

// the food orders of the running call
let foodOrders: FoodOrders = NO_FOOD;

// where a site keeps the material that arrived and how much it still has to use
// up, per material
type SiteField = "siteWood" | "siteSteel" | "siteConcrete";
type RemainingField = "remainingWood" | "remainingSteel" | "remainingConcrete";
const SITE_FIELDS: Partial<Record<OrderMaterial, [SiteField, RemainingField]>> =
  {
    wood: ["siteWood", "remainingWood"],
    planks: ["siteWood", "remainingWood"],
    steel: ["siteSteel", "remainingSteel"],
    concrete: ["siteConcrete", "remainingConcrete"],
  };

// where a steelworks keeps its ore and a concrete plant its stone
const PLANT_FIELDS = { ore: "plantOre", stone: "plantStone" } as const;

// what a site still lacks of a material: to use up minus the supply
function getSiteFree(site: PlacedBuilding, material: OrderMaterial): number {
  const [supply, remaining] = SITE_FIELDS[material]!;
  return site[remaining]! - site[supply]!;
}

function addToSite(
  site: PlacedBuilding,
  material: OrderMaterial,
  amount: number,
) {
  const [supply] = SITE_FIELDS[material]!;
  site[supply] = site[supply]! + amount;
}

// the finished buildings that consume ore (steelworks) or stone (concrete
// plants), in placement order
function getPlants(
  finished: PlacedBuilding[],
  material: "ore" | "stone",
): PlacedBuilding[] {
  return finished
    .filter(({ building }) => building.consumes[material] > 0)
    .sort((a, b) => a.sequence - b.sequence);
}

// cargo bike depots: a source within `DEPOT_REACH` steps of a finished depot
// with a free bike sends its goods by bike (the destination can be farther)
export const BIKES_PER_DEPOT = 4;
export const DEPOT_REACH = 16;

// goods on their way (one worker each) and the way back of the worker
export type Trip = {
  material: TripMaterial;
  amount: number; // on its way to the destination
  back: number; // what did not fit and goes back to the source
  source: PlacedBuilding;
  destination: PlacedBuilding;
  weeks: number; // delivery time
  workerWeeks: number; // weeks the worker is bound
  elapsed: number; // weeks since the start
  depot?: PlacedBuilding; // the depot that lent the bike, bound as long as the rider
  train?: HexCoordinates; // the start station of a trip by freight train
  trainEnd?: HexCoordinates; // its target station (the train runs between them)
};

let trips: Trip[] = [];

export function getTrips(): readonly Trip[] {
  return trips;
}

// what receives the goods of a trip, as the carriers' activity names it
export type CarrierKind =
  | "site"
  | "sawmill"
  | "woodStorage"
  | "steelworks"
  | "concretePlant"
  | "supermarket";

// a trip as the view shows it: the resident who is bound to it walks between
// the footprints of source and destination (`bike`: on a cargo bike of a
// depot; `loaded`: the goods are not yet delivered)
export type CarrierTrip = {
  key: string; // stays the same for the whole trip
  material: TripMaterial;
  kind: CarrierKind;
  source: HexCoordinates[];
  destination: HexCoordinates[];
  bike: boolean;
  loaded: boolean;
};

const tripKeys = new WeakMap<Trip, string>();
let nextTripKey = 0;

function getCarrierKind(destination: PlacedBuilding): CarrierKind {
  if (destination.building.type === "Supermarket") {
    return "supermarket";
  }
  if (destination.remainingWork !== undefined) {
    return "site";
  }
  const { consumes, produces } = destination.building;
  if (produces.planks > 0) {
    return "sawmill";
  }
  if (consumes.ore > 0) {
    return "steelworks";
  }
  return consumes.stone > 0 ? "concretePlant" : "woodStorage";
}

// the trips under way, one worker (a carrier) each; a trip whose source or
// destination is gone is not shown. The number equals the carriers of the
// last weekly tick.
export function getCarrierTrips(): CarrierTrip[] {
  return trips
    .filter(
      ({ source, destination }) =>
        isStanding(source) && isStanding(destination),
    )
    .map((trip) => {
      if (!tripKeys.has(trip)) {
        tripKeys.set(trip, `carry:${nextTripKey++}`);
      }
      return {
        key: tripKeys.get(trip)!,
        material: trip.material,
        kind: getCarrierKind(trip.destination),
        source: getPlacedFootprint(trip.source),
        destination: getPlacedFootprint(trip.destination),
        bike: trip.depot !== undefined,
        loaded: trip.amount > 0,
      };
    });
}

// a trip as plain data; a building that is gone is null
export type SavedTrip = Omit<Trip, "source" | "destination" | "depot"> & {
  source: number | null;
  destination: number | null;
  depot?: number | null;
};

export type OrdersSave = { trips: SavedTrip[] };

export function exportOrders(): OrdersSave {
  const index = getSequenceIndex();
  const reference = (placed: PlacedBuilding) =>
    index.get(placed.sequence) === placed ? placed.sequence : null;
  return {
    trips: trips.map(({ source, destination, depot, ...trip }) => ({
      ...trip,
      source: reference(source),
      destination: reference(destination),
      ...(depot && { depot: reference(depot) }),
    })),
  };
}

// brings the trips back; impossible data throws before the state changes
export function restoreOrders(data: OrdersSave) {
  check(Array.isArray(data.trips), "trips");
  const index = getSequenceIndex();
  const reference = (sequence: number | null) => {
    if (sequence === null) {
      return createDetached();
    }
    const placed = index.get(sequence);
    check(placed !== undefined, "building of a trip");
    return placed;
  };
  const restored = data.trips.map((saved): Trip => {
    check(STOCK_MATERIALS.includes(saved.material), "material of a trip");
    // a damaged save may hold null for what goes back: nothing goes back
    if ((saved.back as number | null) === null) {
      saved.back = 0;
    }
    for (const value of [
      saved.amount,
      saved.back,
      saved.weeks,
      saved.workerWeeks,
      saved.elapsed,
    ]) {
      check(isNumber(value), "number of a trip");
    }
    const { source, destination, depot, ...trip } = saved;
    return {
      ...trip,
      source: reference(source),
      destination: reference(destination),
      ...(depot !== undefined && { depot: reference(depot) }),
    };
  });
  trips = restored;
  stalled = new Set();
  delivered = new Map();
}

// the sources whose goods could not leave in the last weekly tick for lack of
// workers
let stalled = new Set<PlacedBuilding>();

export function isWaitingForCarriers(placed: PlacedBuilding): boolean {
  return stalled.has(placed);
}

// the goods on their way and the wood that waits in the yards
export type TransportTotals = {
  onTheWay: Record<OrderMaterial, number>;
  waiting: number;
};

export function getTransportTotals(): TransportTotals {
  const onTheWay = Object.fromEntries(
    ORDER_MATERIALS.map((material) => [material, 0]),
  ) as Record<OrderMaterial, number>;
  for (const trip of trips) {
    if (trip.material !== "food") {
      onTheWay[trip.material] += trip.amount;
    }
  }
  const waiting = getPlacedBuildings()
    .filter(hasYard)
    .reduce((sum, placed) => sum + (placed.yard ?? 0), 0);
  return { onTheWay, waiting };
}

// the next delivery to a site or sawmill: the goods that arrive first, or
// that no source can reach
export type NextDelivery =
  | { material: OrderMaterial; amount: number; weeks: number }
  | { material: OrderMaterial; noWay: true };

// the materials a site or plant orders
function getOrderedMaterials(destination: PlacedBuilding): OrderMaterial[] {
  if (destination.remainingWork !== undefined) {
    return [
      getSiteMaterial(destination),
      ...(destination.remainingSteel === undefined ? [] : (["steel"] as const)),
      ...(destination.remainingConcrete === undefined
        ? []
        : (["concrete"] as const)),
    ];
  }
  const { consumes, produces } = destination.building;
  return [
    ...(produces.planks > 0 ? (["wood"] as const) : []),
    ...(consumes.ore > 0 ? (["ore"] as const) : []),
    ...(consumes.stone > 0 ? (["stone"] as const) : []),
  ];
}

export function getNextDelivery(
  destination: PlacedBuilding,
): NextDelivery | undefined {
  const materials = getOrderedMaterials(destination);
  const coming = trips.filter(
    (trip): trip is Trip & { material: OrderMaterial } =>
      trip.destination === destination &&
      (materials as TripMaterial[]).includes(trip.material) &&
      trip.amount > 0,
  );
  if (coming.length > 0) {
    const weeks = Math.min(...coming.map((trip) => trip.weeks - trip.elapsed));
    const first = coming.find((trip) => trip.weeks - trip.elapsed === weeks)!;
    return {
      material: first.material,
      weeks,
      amount: coming
        .filter(
          (trip) =>
            trip.weeks - trip.elapsed === weeks &&
            trip.material === first.material,
        )
        .reduce((sum, trip) => sum + trip.amount, 0),
    };
  }
  const isSite = destination.remainingWork !== undefined;
  const { yards, storages } = getContext();
  for (const material of materials) {
    if (isSite && getSiteFree(destination, material) <= EPSILON) {
      continue;
    }
    const candidates =
      material === "wood" ? [...yards, ...storages.wood] : storages[material];
    const reachable = candidates.some(
      (candidate) =>
        candidate !== destination &&
        getDeliveryBetween(candidate.center, destination.center),
    );
    if (!reachable) {
      return { material, noWay: true };
    }
  }
  return undefined;
}

// planks if the building costs planks (no building costs both), otherwise wood
function getSiteMaterial(site: PlacedBuilding): "wood" | "planks" {
  return site.building.cost.planks > 0 ? "planks" : "wood";
}

// what a building can give: the wood of its yard and the stock of its storage
// (food: without what the building keeps back for its residents)
function getAvailable(placed: PlacedBuilding, material: TripMaterial) {
  if (material === "food") {
    return Math.max(
      0,
      getStock(placed, "food") - (foodOrders.reserve.get(placed) ?? 0),
    );
  }
  return (
    getStock(placed, material) + (material === "wood" ? (placed.yard ?? 0) : 0)
  );
}

function takeFrom(
  placed: PlacedBuilding,
  material: TripMaterial,
  amount: number,
) {
  let rest = amount;
  if (material === "wood" && placed.yard) {
    const fromYard = Math.min(rest, placed.yard);
    placed.yard -= fromYard;
    rest -= fromYard;
  }
  takeFromStock(placed, material, rest);
}

// the material on its way to a destination
function getOnItsWay(
  destination: PlacedBuilding,
  material: TripMaterial,
): number {
  return trips
    .filter(
      (trip) => trip.destination === destination && trip.material === material,
    )
    .reduce((sum, trip) => sum + trip.amount, 0);
}

// a plant (sawmill, steelworks, concrete plant) orders for the delivery time
// plus one week
function getPlantNeed(
  plant: PlacedBuilding,
  material: OrderMaterial,
  supply: number,
  weeks: number,
): number {
  return (
    plant.building.consumes[material] * (weeks + 1) -
    supply -
    getOnItsWay(plant, material)
  );
}

// the finished buildings that order or hold material
function getContext() {
  const finished = getPlacedBuildings();
  return {
    yards: finished.filter(hasYard),
    storages: Object.fromEntries(
      STOCK_MATERIALS.map((material) => [
        material,
        getStorages(finished, material),
      ]),
    ) as Record<StockMaterial, PlacedBuilding[]>,
    sawmills: finished
      .filter(({ building }) => building.produces.planks > 0)
      .sort((a, b) => a.sequence - b.sequence),
    steelworks: getPlants(finished, "ore"),
    concretePlants: getPlants(finished, "stone"),
  };
}

type Context = ReturnType<typeof getContext>;

// a place that orders: how much it needs for a delivery time and where the
// material goes
type Order = {
  destination: PlacedBuilding;
  material: TripMaterial;
  candidates: PlacedBuilding[];
  useRemainder: boolean;
  need: (weeks: number, state: Resources) => number;
  put: (amount: number) => void;
};

// the orders of a week in their sequence
function getOrders(
  { yards, storages, sawmills, steelworks, concretePlants }: Context,
  capacity: Resources,
): Order[] {
  const supplies = (material: OrderMaterial) =>
    material === "wood" ? [...yards, ...storages.wood] : storages[material];
  const toWoodStorages = trips
    .filter(({ destination }) => storages.wood.includes(destination))
    .reduce((sum, trip) => sum + trip.amount, 0);
  // a site orders its wood or planks, then the steel and the concrete
  const siteOrder = (site: PlacedBuilding, material: OrderMaterial): Order => ({
    destination: site,
    material,
    candidates: supplies(material),
    useRemainder: true,
    need: () => getSiteFree(site, material) - getOnItsWay(site, material),
    put: (amount) => addToSite(site, material, amount),
  });
  const plantOrder = (
    plant: PlacedBuilding,
    material: "ore" | "stone",
  ): Order => ({
    destination: plant,
    material,
    candidates: supplies(material),
    useRemainder: true,
    need: (weeks) =>
      getPlantNeed(plant, material, plant[PLANT_FIELDS[material]] ?? 0, weeks),
    put: (amount) => {
      plant[PLANT_FIELDS[material]] =
        (plant[PLANT_FIELDS[material]] ?? 0) + amount;
    },
  });
  // the supermarkets that order food, the one whose stock and food on its way
  // last the fewest weeks first, then the older one; they order before all
  // other goods, from every finished food producer
  const cover = (market: PlacedBuilding) => {
    const demand = foodOrders.demand.get(market)!;
    return demand > 0
      ? (getStock(market, "food") + getOnItsWay(market, "food")) / demand
      : Infinity;
  };
  const producers = storages.food.filter(
    ({ building }) => building.produces.food > 0,
  );
  const markets = storages.food
    .filter((placed) => foodOrders.demand.has(placed))
    .map((market) => ({ market, cover: cover(market) }))
    .sort((a, b) => a.cover - b.cover || a.market.sequence - b.market.sequence);
  return [
    ...markets.map(
      ({ market }): Order => ({
        destination: market,
        material: "food",
        candidates: producers,
        useRemainder: false,
        need: (weeks) =>
          Math.min(
            foodOrders.demand.get(market)! * (2 + weeks) -
              getStock(market, "food") -
              getOnItsWay(market, "food"),
            getFoodCapacity(market) -
              getStock(market, "food") -
              getOnItsWay(market, "food"),
          ),
        put: (amount) => {
          addToStocks([market], "food", amount);
        },
      }),
    ),
    ...getSiteQueue().flatMap((site) => [
      siteOrder(site, getSiteMaterial(site)),
      ...(site.remainingSteel === undefined ? [] : [siteOrder(site, "steel")]),
      ...(site.remainingConcrete === undefined
        ? []
        : [siteOrder(site, "concrete")]),
    ]),
    ...sawmills.map(
      (sawmill): Order => ({
        destination: sawmill,
        material: "wood",
        candidates: supplies("wood"),
        useRemainder: true,
        need: (weeks) =>
          getPlantNeed(sawmill, "wood", sawmill.sawmillWood ?? 0, weeks),
        put: (amount) => {
          sawmill.sawmillWood = (sawmill.sawmillWood ?? 0) + amount;
        },
      }),
    ),
    ...steelworks.map((plant) => plantOrder(plant, "ore")),
    ...concretePlants.map((plant) => plantOrder(plant, "stone")),
    ...storages.wood.map(
      (storage): Order => ({
        destination: storage,
        material: "wood",
        candidates: yards,
        useRemainder: false,
        need: (_weeks, state) =>
          Math.min(
            storage.building.storage!.wood -
              getStock(storage, "wood") -
              getOnItsWay(storage, "wood"),
            capacity.wood - state.wood - toWoodStorages,
          ),
        put: (amount) => {
          addToStocks([storage], "wood", amount);
        },
      }),
    ),
  ];
}

// the finished depots within reach of a source, nearest first, then older
function getDepotsNear(source: PlacedBuilding): PlacedBuilding[] {
  return getPlacedBuildings()
    .filter(({ building }) => building.type === "CargoBikeDepot")
    .map((depot) => ({ depot, steps: getDepotSteps(source, depot.center) }))
    .filter(({ steps }) => steps <= DEPOT_REACH)
    .sort((a, b) => a.steps - b.steps || a.depot.sequence - b.depot.sequence)
    .map(({ depot }) => depot);
}

// the steps from a source to a depot tile (the way is the same both ways, so
// a depot that is not built yet can be measured)
function getDepotSteps(source: PlacedBuilding, depot: HexCoordinates): number {
  return getStepDistance(source.center, depot, { size: 1 }, DEPOT_REACH - ENDS);
}

// the finished buildings that could send goods to a depot on this tile: the
// yards and the storages for wood or planks within `DEPOT_REACH` steps (the
// same test as for lending a bike)
export function getDepotSources(depot: HexCoordinates): PlacedBuilding[] {
  const finished = getPlacedBuildings();
  const senders = new Set([
    ...finished.filter(hasYard),
    ...getStorages(finished, "wood"),
    ...getStorages(finished, "planks"),
  ]);
  return finished.filter(
    (placed) =>
      senders.has(placed) && getDepotSteps(placed, depot) <= DEPOT_REACH,
  );
}

// the bikes of a depot: how many are out, how many it has and the goods its
// bikes delivered in the last weekly tick
export type DepotReport = { away: number; bikes: number; delivered: number };

let delivered = new Map<PlacedBuilding, number>();

export function getDepotReport(depot: PlacedBuilding): DepotReport | undefined {
  if (depot.building.type !== "CargoBikeDepot" || depot.remainingWork) {
    return undefined;
  }
  return {
    away: trips.filter((trip) => trip.depot === depot).length,
    bikes: BIKES_PER_DEPOT,
    delivered: delivered.get(depot) ?? 0,
  };
}

function hasFreeBike(depot: PlacedBuilding): boolean {
  return trips.filter((trip) => trip.depot === depot).length < BIKES_PER_DEPOT;
}

// how a source delivers: on foot, or by the bike of the nearest depot with a
// free bike (it needs fewer worker-weeks per unit than a walk); undefined
// without a route
// or by freight train (`train`: its start station and the worker-weeks per
// unit of the whole way)
type Means = {
  delivery: Delivery;
  depot?: PlacedBuilding;
  train?: { station: HexCoordinates; end: HexCoordinates; driverWeeks: number };
};

// the trains that can start in a weekly tick: the free trains of every rail
// network and the energy that is left (set by `startTrips`)
type Rail = { networks: { network: RailNetwork; free: number }[] };
let rail: Rail | undefined;

function getRail(trainTrips: readonly Trip[], energy: number): Rail {
  const networks = getRailNetworks()
    .map((network) => ({
      network,
      free:
        getTrainCount(network) -
        trainTrips.filter(({ train }) =>
          network.tiles.some(({ tile }) => tileKey(tile) === tileKey(train!)),
        ).length,
    }))
    .filter(({ free }) => free > 0);
  const startable = getStartableTrains(
    networks.reduce((sum, { free }) => sum + free, 0),
    energy,
  );
  // without energy no train starts
  if (startable === 0) {
    for (const { network } of networks) {
      starvedNetworks.add(tileKey(network.tiles[0].tile));
    }
  }
  return { networks: startable > 0 ? networks : [] };
}

// the rail networks whose free trains found no energy in the last weekly
// tick (by the key of their first tile) and the goods their trains delivered
// (by the key of the start station of the trip)
let starvedNetworks = new Set<string>();
let trainDelivered = new Map<string, number>();

// the numbers of the network that a finished track belongs to, with the
// trains on the way, the goods delivered and the missing energy of the last week
export type RailReport = NetworkSummary & {
  onTheWay: number;
  delivered: number;
  missingEnergy: boolean;
};

export function getRailReportAt(tile: HexCoordinates): RailReport | undefined {
  const network = getRailNetworks().find(({ tiles }) =>
    tiles.some((t) => tileKey(t.tile) === tileKey(tile)),
  );
  if (!network) {
    return undefined;
  }
  const keys = new Set(network.tiles.map((t) => tileKey(t.tile)));
  return {
    ...summarizeNetwork(network),
    onTheWay: trips.filter(({ train }) => train && keys.has(tileKey(train)))
      .length,
    delivered: [...trainDelivered]
      .filter(([key]) => keys.has(key))
      .reduce((sum, [, amount]) => sum + amount, 0),
    missingEnergy: starvedNetworks.has(tileKey(network.tiles[0].tile)),
  };
}

// the best train route from the source to the destination if it binds fewer
// worker-weeks per unit than the way `direct` (the stations of a network are
// reached on foot, the units are what the trip carries)
function getTrainMeans(
  source: PlacedBuilding,
  destination: PlacedBuilding,
  units: number,
  direct: Delivery,
  material: TripMaterial,
): Means | undefined {
  const { size } = destination.building;
  const load = material === "food" ? TRAIN.foodGoods : TRAIN.goods;
  const legs = withLoad(FOOT, material);
  const routes = new Map<
    TrainRoute,
    { station: HexCoordinates; end: HexCoordinates }
  >();
  for (const { network } of rail!.networks) {
    const stations = network.tiles
      .filter(({ station }) => station)
      .map(({ tile }) => ({
        tile,
        to: getStepDistance(source.center, tile, { size: 1 }, Infinity),
        from: getStepDistance(
          tile,
          destination.center,
          { size, orientation: destination.orientation },
          Infinity,
        ),
      }));
    for (const start of stations) {
      for (const end of stations) {
        if (start !== end && Number.isFinite(start.to + end.from)) {
          routes.set(
            {
              stepsToStation: start.to,
              trackTiles: getTrackTiles(network, start.tile, end.tile),
              stepsFromStation: end.from,
            },
            { station: start.tile, end: end.tile },
          );
        }
      }
    }
  }
  const route = chooseTrainRoute(
    [...routes.keys()],
    units,
    direct,
    1,
    legs,
    load,
  );
  if (!route) {
    return undefined;
  }
  const train = getTrainDelivery(route, units, legs, load);
  const { station, end } = routes.get(route)!;
  return {
    delivery: {
      weeks: train.weeks,
      workerWeeks: train.workerWeeksPerUnit * load,
      workers: TRAIN.drivers,
      load,
    },
    train: {
      station,
      end,
      driverWeeks: train.driverWeeks,
    },
  };
}

// `units` are what the trip would carry; trains are only considered for them
function getMeans(
  source: PlacedBuilding,
  destination: PlacedBuilding,
  units = 0,
  material: TripMaterial = "wood",
): Means | undefined {
  const foot = getDeliveryBetween(
    source.center,
    destination.center,
    withLoad(FOOT, material),
  );
  if (!foot || foot.weeks === 0) {
    return foot && { delivery: foot };
  }
  const depot = getDepotsNear(source).find(hasFreeBike);
  const direct: Means = depot
    ? {
        delivery: getDeliveryBetween(
          source.center,
          destination.center,
          withLoad(CARGO_BIKE, material),
        )!,
        depot,
      }
    : { delivery: foot };
  return (
    (units > 0 &&
      getTrainMeans(source, destination, units, direct.delivery, material)) ||
    direct
  );
}

// the best source with material for an order; undefined if there is none.
// With `state` (the weekly start of trips) the trains count.
function chooseSource(order: Order, state?: Resources) {
  const options = order.candidates.filter(
    (candidate) =>
      candidate !== order.destination &&
      getAvailable(candidate, order.material) > 0,
  );
  const best = getBestSource(
    options.map(({ center }) => center),
    order.destination.center,
    undefined,
    (center) => {
      const option = options.find((candidate) => candidate.center === center)!;
      return getMeans(
        option,
        order.destination,
        state &&
          Math.min(getAvailable(option, order.material), order.need(1, state)),
        order.material,
      )?.delivery;
    },
  );
  return options.find(({ center }) => center === best);
}

// the free deliveries (up to 4 steps) of a week arrive at once, from the yards
// and the stocks; returns the resources afterwards (what was taken from or put
// into the storages)
export function deliverOrders(
  resources: Resources,
  capacity: Resources,
  food: FoodOrders = NO_FOOD,
): Resources {
  const state = { ...resources };
  foodOrders = food;
  const context = getContext();
  for (const order of getOrders(context, capacity)) {
    const { destination, material } = order;
    let rest = order.need(0, state);
    while (rest > EPSILON) {
      const source = chooseSource(order);
      if (source) {
        const delivery = getDeliveryBetween(source.center, destination.center)!;
        if (delivery.weeks === 0) {
          const amount = Math.min(rest, getAvailable(source, material));
          takeFrom(source, material, amount);
          if (context.storages[material].includes(source)) {
            state[material] -= amount;
          }
          order.put(amount);
          if (context.storages[material].includes(destination)) {
            state[material] += amount;
          }
          rest -= amount;
          continue;
        }
      }
      if (order.useRemainder) {
        const stocked = getTotalStock(context.storages[material], material);
        const amount = Math.min(rest, Math.max(0, state[material] - stocked));
        state[material] -= amount;
        order.put(amount);
      }
      break;
    }
  }
  foodOrders = NO_FOOD;
  return state;
}

// the trips that are due arrive and the workers that are done come home;
// returns the resources afterwards and the workers that stay bound (at most
// `labor`: trips under way arrive on time even without workers)
export function arriveTrips(
  resources: Resources,
  labor: number,
  capacity: Resources,
): { resources: Resources; workers: number } {
  const state = { ...resources };
  const finished = getPlacedBuildings();
  const woodStorages = getStorages(finished, "wood");
  const sawmills = finished.filter(
    ({ building }) => building.produces.planks > 0,
  );
  const sites = getSiteQueue();
  const plants = [
    ...getPlants(finished, "ore"),
    ...getPlants(finished, "stone"),
  ];
  delivered = new Map();
  trainDelivered = new Map();
  for (const trip of trips) {
    trip.elapsed++;
    const { destination, material, source } = trip;
    if (trip.amount > 0 && trip.elapsed >= trip.weeks) {
      // what the destination takes; a destination that is gone takes nothing
      let accepted = 0;
      if (material === "food") {
        // a supermarket that is gone or full takes nothing (the food goes
        // back to its producer)
        if (finished.includes(destination)) {
          accepted = Math.min(
            trip.amount,
            Math.max(
              0,
              getFoodCapacity(destination) - getStock(destination, "food"),
            ),
          );
          addToStocks([destination], "food", accepted);
          state.food += accepted;
        }
      } else if (sites.includes(destination)) {
        accepted = Math.min(
          trip.amount,
          Math.max(0, getSiteFree(destination, material)),
        );
        addToSite(destination, material, accepted);
      } else if (woodStorages.includes(destination)) {
        accepted = Math.min(
          trip.amount,
          Math.max(
            0,
            destination.building.storage!.wood - getStock(destination, "wood"),
          ),
          Math.max(0, capacity.wood - state.wood),
        );
        addToStocks([destination], "wood", accepted);
        state.wood += accepted;
      } else if (sawmills.includes(destination)) {
        accepted = trip.amount;
        destination.sawmillWood = (destination.sawmillWood ?? 0) + accepted;
      } else if (plants.includes(destination)) {
        // the plant of a trip with ore or stone
        accepted = trip.amount;
        const field = PLANT_FIELDS[material as "ore" | "stone"];
        destination[field] = (destination[field] ?? 0) + accepted;
      }
      if (trip.train) {
        const key = tileKey(trip.train);
        trainDelivered.set(key, (trainDelivered.get(key) ?? 0) + accepted);
      }
      if (trip.depot) {
        delivered.set(trip.depot, (delivered.get(trip.depot) ?? 0) + accepted);
      }
      trip.back = trip.amount - accepted;
      trip.amount = 0;
    }
    if (
      trip.elapsed >= trip.workerWeeks &&
      trip.back > 0 &&
      isStanding(source)
    ) {
      if (hasYard(source)) {
        // the source had wood in its yard when the trip started
        source.yard = source.yard! + Math.min(trip.back, getFreeYard(source));
      } else {
        state[material] +=
          trip.back - addToStocks([source], material, trip.back);
      }
    }
  }
  trips = trips.filter((trip) => trip.elapsed < trip.workerWeeks);
  return { resources: state, workers: Math.min(labor, trips.length) };
}

// whether another wood storage with room is within 4 steps of the source
function hasFreeStorageNear(
  source: PlacedBuilding,
  destination: PlacedBuilding,
  { storages }: Context,
): boolean {
  return storages.wood.some(
    (other) =>
      other !== destination &&
      getStock(other, "wood") + getOnItsWay(other, "wood") <
        other.building.storage!.wood &&
      getDeliveryBetween(source.center, other.center)?.weeks === 0,
  );
}

// new trips start with the goods that are in stock, one free worker each;
// returns the resources afterwards and the workers that started
export function startTrips(
  resources: Resources,
  capacity: Resources,
  labor: number,
  food: FoodOrders = NO_FOOD,
): { resources: Resources; workers: number } {
  const state = { ...resources };
  foodOrders = food;
  const context = getContext();
  let free = labor;
  stalled = new Set();
  starvedNetworks = new Set();
  for (const order of getOrders(context, capacity)) {
    const { destination, material } = order;
    while (order.need(1, state) > EPSILON) {
      rail = getRail(
        trips.filter(({ train }) => train),
        state.energy,
      );
      const source = chooseSource(order, state);
      if (!source) {
        break;
      }
      const toStorage = context.storages.wood.includes(destination);
      // a free delivery is made later in the week; a wood storage sends no
      // carrier while a storage within 4 steps of the yard has room, and
      // from a source near a depot it waits for a full load of a bike
      if (
        getMeans(source, destination, 0, material)!.delivery.weeks === 0 ||
        (toStorage && hasFreeStorageNear(source, destination, context)) ||
        (toStorage &&
          getAvailable(source, material) < CARGO_BIKE.load &&
          getDepotsNear(source).length > 0)
      ) {
        break;
      }
      if (free === 0) {
        stalled.add(source);
        break;
      }
      const freeBefore = free;
      while (free > 0 && getAvailable(source, material) > 0) {
        // the means can change from trip to trip: the bikes run out
        rail = getRail(
          trips.filter(({ train }) => train),
          state.energy,
        );
        const available = getAvailable(source, material);
        const { delivery, depot, train } = getMeans(
          source,
          destination,
          Math.min(available, order.need(1, state)),
          material,
        )!;
        const need = order.need(delivery.weeks, state);
        if (need <= EPSILON) {
          break;
        }
        const amount = Math.min(need, delivery.load, available);
        // food goes with a full load, a smaller one only if the stock and the
        // food on its way last less than 1 + delivery weeks
        if (
          material === "food" &&
          amount < delivery.load &&
          getStock(destination, "food") + getOnItsWay(destination, "food") >=
            foodOrders.demand.get(destination)! * (1 + delivery.weeks)
        ) {
          break;
        }
        takeFrom(source, material, amount);
        if (context.storages[material].includes(source)) {
          state[material] -= amount;
        }
        if (train) {
          // the train takes its energy for the trip; one driver is bound
          // for the whole way (the legs are part of it)
          state.energy -= TRAIN.energy;
        }
        trips.push({
          material,
          amount,
          back: 0,
          source,
          destination,
          weeks: delivery.weeks,
          // driver and train are away for the way there and back (the legs
          // do not keep the train busy)
          workerWeeks: train
            ? Math.max(delivery.weeks, train.driverWeeks)
            : delivery.workerWeeks,
          elapsed: 0,
          ...(depot && { depot }),
          ...(train && { train: train.station, trainEnd: train.end }),
        });
        free--;
        if (train) {
          // the train has taken what the order needs for its delivery time
          break;
        }
      }
      if (free === freeBefore) {
        // no trip started (food waits for a full load)
        break;
      }
    }
  }
  rail = undefined;
  foodOrders = NO_FOOD;
  return { resources: state, workers: labor - free };
}
