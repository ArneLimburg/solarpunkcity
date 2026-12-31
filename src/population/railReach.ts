import type { HexCoordinates } from "../engine/board";
import { tileKey } from "../engine/hexGeometry";
import { getTrackTiles, type RailNetwork } from "../engine/railNetwork";
import { getStartableTrains } from "../engine/trains";
import { WALK_REACH } from "./reach";
import { SCHOOL_MIN_AGE } from "./schools";

// Rail reach and passenger places (pure, not used yet): which places a home
// reaches by train and who gets a seat.

export const STATION_WALK = WALK_REACH; // steps on foot to or from a station
export const RAIL_REACH = 40; // steps of the whole way
export const STEPS_PER_TRACK_TILE = 2;
export const PLACES_PER_TRAIN = 100;
export const PASSENGERS_PER_DRIVER = 100;

// the way on foot from a home or a place to a station
export type StationWalk = { tile: HexCoordinates; steps: number };

// the shortest total way over a pair of different stations of `network`
// (walk, ride, walk), Infinity if the place is not in rail reach
export function getRailWay(
  network: RailNetwork,
  toStation: StationWalk[],
  fromStation: StationWalk[],
): number {
  const stations = new Set(
    network.tiles
      .filter(({ station }) => station)
      .map(({ tile }) => tileKey(tile)),
  );
  const usable = (walks: StationWalk[]) =>
    walks.filter(
      ({ tile, steps }) => steps <= STATION_WALK && stations.has(tileKey(tile)),
    );
  let best = Infinity;
  for (const start of usable(toStation)) {
    for (const end of usable(fromStation)) {
      if (tileKey(start.tile) === tileKey(end.tile)) {
        continue;
      }
      const total =
        start.steps +
        STEPS_PER_TRACK_TILE * getTrackTiles(network, start.tile, end.tile) +
        end.steps;
      if (total <= RAIL_REACH && total < best) {
        best = total;
      }
    }
  }
  return best;
}

// residents of all ages ride, children from school age
export function canRide(age: number): boolean {
  return age >= SCHOOL_MIN_AGE;
}

// the drivers a network asks for: none unless homes and other buildings lie
// within reach of two different stations (`connected`), else one and one more
// per 100 passengers of the last week, at most one per train
export function getDrivers(
  trains: number,
  connected: boolean,
  lastWeekPassengers: number,
): number {
  if (!connected) {
    return 0;
  }
  return Math.min(
    trains,
    1 + Math.floor(lastWeekPassengers / PASSENGERS_PER_DRIVER),
  );
}

// the places a network offers: every train with a driver and its energy
export function getPassengerPlaces(
  trains: number,
  drivers: number,
  energy: number,
): number {
  return (
    PLACES_PER_TRAIN *
    Math.min(getStartableTrains(trains, energy), Math.max(0, drivers))
  );
}

export type RailGroup = "school" | "work" | "leisure" | "shop";

const GROUP_ORDER: readonly RailGroup[] = ["school", "work", "leisure", "shop"];

export type RailRequest = {
  residentId: number;
  group: RailGroup;
  way: number; // total way in steps
  age: number;
};

// who gets a place: groups in the order school, work, leisure and shops,
// within a group the shorter way first, then the older resident. A resident
// takes one place for all requests. Returns the seated residents.
export function assignSeats(
  requests: RailRequest[],
  places: number,
): Set<number> {
  const seated = new Set<number>();
  const sorted = requests
    .filter(({ age }) => canRide(age))
    .sort(
      (a, b) =>
        GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
        a.way - b.way ||
        b.age - a.age,
    );
  for (const { residentId } of sorted) {
    if (seated.size >= places) {
      break;
    }
    seated.add(residentId);
  }
  return seated;
}
