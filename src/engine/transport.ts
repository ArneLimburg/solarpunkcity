import { getPlacedBuilding, type HexCoordinates } from "./board";
import { getStepDistance } from "./stepDistance";

// Transport of goods between buildings (pure): how long a delivery takes and
// how many workers it binds. The means of transport are a table, later
// tickets only add rows.

export type Transport = {
  speed: number; // steps per week
  load: number; // units per trip
  workers: number; // workers per trip
};

export const FOOT: Transport = { speed: 8, load: 2, workers: 1 };

export const TRANSPORTS: Record<string, Transport> = { Foot: FOOT };

// up to this many steps a delivery is free
export const FREE_STEPS = 4;

export type Delivery = {
  weeks: number; // delivery time
  workerWeeks: number; // weeks one trip binds its workers (there and back)
  workers: number; // workers per trip
  load: number; // units per trip
};

// the delivery over `steps` steps; undefined without a route
export function getDelivery(
  steps: number,
  transport: Transport = FOOT,
): Delivery | undefined {
  if (!Number.isFinite(steps)) {
    return undefined;
  }
  if (steps <= FREE_STEPS) {
    return { weeks: 0, workerWeeks: 0, workers: 0, load: Infinity };
  }
  return {
    weeks: Math.ceil(steps / transport.speed),
    workerWeeks: Math.ceil((2 * steps) / transport.speed),
    workers: transport.workers,
    load: transport.load,
  };
}

// worker-weeks bound per delivered unit
export function getWorkerWeeksPerUnit(delivery: Delivery): number {
  return delivery.load === Infinity
    ? 0
    : (delivery.workerWeeks * delivery.workers) / delivery.load;
}

// the delivery between two buildings (by center); the distance is not
// limited, undefined without a route
export function getDeliveryBetween(
  from: HexCoordinates,
  to: HexCoordinates,
  transport: Transport = FOOT,
): Delivery | undefined {
  const { building, orientation } = getPlacedBuilding(to)!;
  return getDelivery(
    getStepDistance(from, to, { size: building.size, orientation }, Infinity),
    transport,
  );
}

// the best source (center) for an order at `destination`: the fewest
// worker-weeks per unit, then the shortest delivery time, then the older
// building; undefined if no source has a route
export function getBestSource(
  sources: HexCoordinates[],
  destination: HexCoordinates,
  transport: Transport = FOOT,
): HexCoordinates | undefined {
  const options = sources.flatMap((source) => {
    const delivery = getDeliveryBetween(source, destination, transport);
    return delivery
      ? [
          {
            source,
            perUnit: getWorkerWeeksPerUnit(delivery),
            weeks: delivery.weeks,
            sequence: getPlacedBuilding(source)!.sequence,
          },
        ]
      : [];
  });
  options.sort(
    (a, b) =>
      a.perUnit - b.perUnit || a.weeks - b.weeks || a.sequence - b.sequence,
  );
  return options[0]?.source;
}
