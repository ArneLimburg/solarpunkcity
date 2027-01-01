import type { RailNetwork } from "./railNetwork";
import {
  FOOT,
  FREE_STEPS,
  getDelivery,
  getWorkerWeeksPerUnit,
  type Delivery,
  type Transport,
} from "./transport";

// Freight trains (pure, used by the orders): a delivery by train has
// three parts, to the start station, by train and from the target station. The
// first and last part go on foot or by cargo bike under their own rules (free
// up to `FREE_STEPS` steps). The times of the parts are added first and then
// rounded up to weeks.

export type Train = {
  speed: number; // track tiles per week
  goods: number; // units of goods per trip
  passengers: number; // people per trip (none for now, a later ticket)
  drivers: number; // drivers per trip
  energy: number; // energy per week
  foodGoods: number; // units of food per trip
};

export const TRAIN: Train = {
  speed: 20,
  goods: 100,
  foodGoods: 500,
  passengers: 0,
  drivers: 1,
  energy: 1,
};

// a network has one train per this many finished track tiles, at least one
export const TILES_PER_TRAIN = 12;

// the trains of a network; none without two stations
export function getTrainCount(network: RailNetwork): number {
  if (network.tiles.filter(({ station }) => station).length < 2) {
    return 0;
  }
  return Math.max(1, Math.floor(network.tiles.length / TILES_PER_TRAIN));
}

// the trains that can start: each needs its energy, one under way arrives
export function getStartableTrains(trains: number, energy: number): number {
  return Math.max(0, Math.min(trains, Math.floor(energy / TRAIN.energy)));
}

// the way from a source to a destination over two stations
export type TrainRoute = {
  stepsToStation: number; // from the source to the start station
  trackTiles: number; // from the start to the target station
  stepsFromStation: number; // from the target station to the destination
};

export type TrainDelivery = {
  weeks: number; // delivery time, parts added, then rounded up
  driverWeeks: number; // weeks the driver and the train are away per trip
  trips: number; // trips of the train
  workerWeeksPerUnit: number; // all parts together
};

function getLegWeeks(steps: number, transport: Transport): number {
  return steps <= FREE_STEPS ? 0 : steps / transport.speed;
}

// the delivery of `units` by train; the first and last part with `legs`
export function getTrainDelivery(
  route: TrainRoute,
  units: number,
  legs: Transport = FOOT,
  load: number = TRAIN.goods,
): TrainDelivery {
  const trackWeeks = route.trackTiles / TRAIN.speed;
  const driverWeeks = Math.ceil((2 * route.trackTiles) / TRAIN.speed);
  const trips = Math.ceil(units / load);
  const legWorkerWeeks = [route.stepsToStation, route.stepsFromStation]
    .map((steps) => getWorkerWeeksPerUnit(getDelivery(steps, legs)!))
    .reduce((sum, perUnit) => sum + perUnit, 0);
  return {
    weeks: Math.ceil(
      getLegWeeks(route.stepsToStation, legs) +
        trackWeeks +
        getLegWeeks(route.stepsFromStation, legs),
    ),
    driverWeeks,
    trips,
    workerWeeksPerUnit:
      legWorkerWeeks + (driverWeeks * TRAIN.drivers * trips) / units,
  };
}

// deliveries of one week between the same two stations share a train until it
// is full: the trips needed for the units of each pair of stations
export function getSharedTrips(
  deliveries: { from: string; to: string; units: number }[],
): Map<string, number> {
  const units = new Map<string, number>();
  for (const { from, to, units: amount } of deliveries) {
    const key = `${from}>${to}`;
    units.set(key, (units.get(key) ?? 0) + amount);
  }
  return new Map(
    [...units].map(([key, sum]) => [key, Math.ceil(sum / TRAIN.goods)]),
  );
}

// the train route to use, or undefined: the one that binds the fewest
// worker-weeks per unit, and only if it beats the way on foot or by bike
// (`direct`, undefined without a route) the whole way. Without a startable
// train the goods go the whole way directly.
export function chooseTrainRoute(
  routes: TrainRoute[],
  units: number,
  direct: Delivery | undefined,
  startableTrains: number,
  legs: Transport = FOOT,
  load: number = TRAIN.goods,
): TrainRoute | undefined {
  if (startableTrains < 1) {
    return undefined;
  }
  const directCost = direct ? getWorkerWeeksPerUnit(direct) : Infinity;
  let best: TrainRoute | undefined;
  let bestCost = directCost;
  for (const route of routes) {
    const cost = getTrainDelivery(route, units, legs, load).workerWeeksPerUnit;
    if (cost < bestCost) {
      best = route;
      bestCost = cost;
    }
  }
  return best;
}
