import type { HexCoordinates } from "../../engine/board";
import { hexDistance, tileKey } from "../../engine/hexGeometry";
import { getRailNetworks } from "../../engine/railNetwork";

// Passengers (pure): the picture of a resident with a seat in a train. The
// figure walks to a station, waits for a train, disappears when it leaves and
// appears at the target station. A train serves the whole line, so the figure
// takes the next train that stands at its station, whichever way it goes, and
// gets off when that train stands at the target station. If no train comes
// within `RIDE_WAIT` seconds it changes the station without one. The movement
// has no effect on the rules.

// seconds a figure waits for a train at the most
export const RIDE_WAIT = 30;
// seconds a figure rides at the most (a train that never arrives)
export const RIDE_LIMIT = 300;

// the two stations of a ride
export type RailPlan = { from: HexCoordinates; to: HexCoordinates };

export type Ride = RailPlan & {
  stage: "waiting" | "riding";
  // seconds in the stage
  time: number;
  // the train the figure rides in
  train: string | undefined;
};

export type RideState = "waiting" | "riding" | "done" | "broken";

// what the trains offer: a train with passenger wagons that stands at a
// station, and whether a train stands at a station (or is gone)
export type TrainService = {
  standing: (station: HexCoordinates) => string | undefined;
  arrived: (train: string, station: HexCoordinates) => boolean;
};

let service: TrainService | undefined;

export function setTrainService(next: TrainService | undefined) {
  service = next;
}

// whether one network has both tiles as stations
function isRideValid({ from, to }: RailPlan): boolean {
  return getRailNetworks().some(({ tiles }) => {
    const stations = new Set(
      tiles.filter(({ station }) => station).map(({ tile }) => tileKey(tile)),
    );
    return stations.has(tileKey(from)) && stations.has(tileKey(to));
  });
}

// The stations for a way from a tile to a destination: in one network the
// station nearest to the start and the one nearest to the destination (hex
// distance), the network with the shortest ways to them first. Undefined if no
// network has two stations.
export function planRail(
  start: HexCoordinates,
  destination: HexCoordinates[],
): RailPlan | undefined {
  const goal = destination[0];
  let best: (RailPlan & { walk: number }) | undefined;
  for (const { tiles } of getRailNetworks()) {
    const stations = tiles.filter(({ station }) => station).map((t) => t.tile);
    if (stations.length < 2) {
      continue;
    }
    const nearest = (tile: HexCoordinates, others: HexCoordinates[]) =>
      others.reduce((a, b) =>
        hexDistance(a, tile) <= hexDistance(b, tile) ? a : b,
      );
    const from = nearest(start, stations);
    const to = nearest(
      goal,
      stations.filter((station) => tileKey(station) !== tileKey(from)),
    );
    const walk = hexDistance(start, from) + hexDistance(to, goal);
    if (!best || walk < best.walk) {
      best = { from, to, walk };
    }
  }
  return best && { from: best.from, to: best.to };
}

export function startRide({ from, to }: RailPlan): Ride {
  return { from, to, stage: "waiting", time: 0, train: undefined };
}

// One step of a ride: waiting boards a train that stands at the first station
// (or changes without one after `RIDE_WAIT`), riding ends when the train
// stands at the last station. `broken` means the stations are gone (a
// demolished track): the figure continues on foot.
export function advanceRide(ride: Ride, seconds: number): RideState {
  if (!isRideValid(ride)) {
    return "broken";
  }
  ride.time += seconds;
  if (ride.stage === "waiting") {
    const train = service?.standing(ride.from);
    if (train !== undefined) {
      ride.stage = "riding";
      ride.train = train;
      ride.time = 0;
      return "riding";
    }
    return ride.time >= RIDE_WAIT ? "done" : "waiting";
  }
  return (service?.arrived(ride.train!, ride.to) ?? true) ||
    ride.time >= RIDE_LIMIT
    ? "done"
    : "riding";
}
