import type { HexCoordinates } from "../../engine/board";
import { hexToPixel } from "../../engine/hexGeometry";
import { getTrips } from "../../engine/orders";
import { RAIL_DIRECTIONS } from "../../engine/railNetwork";
import {
  getCarOffsets,
  getTrainCars,
  getTrainLength,
  type CarPlacement,
  type TrainKind,
} from "./train";
import { getEdgePoint } from "./track";

// The run of the trains (pure): a train is a picture of a delivery by freight
// train. It runs back and forth between the two stations of the delivery along
// the track, stops for a while at each station and stands at its last station
// when no delivery uses it any more. The movement has no effect on the rules.

type Point = { x: number; z: number };

// scene units per second
export const TRAIN_SPEED = 2;
// seconds of a stop at a station
export const STATION_STOP = 2;
// trains shown on the whole map
export const MAX_TRAINS = 20;

const CURVE_SEGMENTS = 5;

export type TrainLine = {
  points: Point[];
  // distance of every point from the start
  distances: number[];
  length: number;
};

// the polyline of the track center over the tiles of a route (first to last
// tile, both included). A tile with two neighbors bends like its rails
// (`getTrackPaths`), at a branch (more neighbors) the train goes over the
// tile center.
export function getTrainLine(
  route: readonly HexCoordinates[],
  neighbors: (tile: HexCoordinates) => number,
): TrainLine {
  const center = (tile: HexCoordinates) => hexToPixel(tile.q, tile.r);
  const directionOf = (from: HexCoordinates, to: HexCoordinates) =>
    RAIL_DIRECTIONS.findIndex(
      ({ q, r }) => from.q + q === to.q && from.r + r === to.r,
    );
  const points: Point[] = [center(route[0])];
  for (let i = 1; i < route.length - 1; i++) {
    const { x, z } = center(route[i]);
    const a = getEdgePoint(directionOf(route[i], route[i - 1]));
    const b = getEdgePoint(directionOf(route[i], route[i + 1]));
    const inside: Point[] =
      neighbors(route[i]) > 2
        ? [a, { x: 0, z: 0 }, b]
        : Array.from({ length: CURVE_SEGMENTS + 1 }, (_, step) => {
            const t = step / CURVE_SEGMENTS;
            // quadratic curve with the tile center as control point
            return {
              x: (1 - t) ** 2 * a.x + t ** 2 * b.x,
              z: (1 - t) ** 2 * a.z + t ** 2 * b.z,
            };
          });
    points.push(...inside.map((p) => ({ x: x + p.x, z: z + p.z })));
  }
  points.push(center(route[route.length - 1]));
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances.push(
      distances[i - 1] +
        Math.hypot(
          points[i].x - points[i - 1].x,
          points[i].z - points[i - 1].z,
        ),
    );
  }
  return { points, distances, length: distances[distances.length - 1] };
}

// the point of the line at a distance from its start and the angle that turns
// local X onto the direction of the line there; beyond the ends the line
// continues straight
export function getPointOnLine(
  line: TrainLine,
  distance: number,
): { x: number; z: number; angle: number } {
  const { points, distances } = line;
  let i = 1;
  while (i < points.length - 1 && distances[i] < distance) {
    i++;
  }
  const a = points[i - 1];
  const b = points[i];
  const length = distances[i] - distances[i - 1];
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const along = distance - distances[i - 1];
  return {
    x: a.x + dx * along,
    z: a.z + dz * along,
    angle: Math.atan2(-dz, dx),
  };
}

export type TrainMotion = {
  // distance of the center of the train from the start of the line
  distance: number;
  direction: 1 | -1;
  // seconds the train still stands at a station
  dwell: number;
};

// the range of the center of a train: the train stays on the line, its front
// reaches the station at the end
export function getTravelRange(
  kind: TrainKind,
  line: TrainLine,
): { low: number; high: number } {
  // (the line of two tiles is longer than any train)
  const low = getTrainLength(kind) / 2;
  return { low, high: line.length - low };
}

// a new train stands at its first station
export function startMotion(kind: TrainKind, line: TrainLine): TrainMotion {
  return {
    distance: getTravelRange(kind, line).low,
    direction: 1,
    dwell: STATION_STOP,
  };
}

// One step of `seconds`. A train that is `active` (a delivery uses it) turns
// at the ends after a stop; one that is not stops at the next station and
// stays there. Returns the same motion if nothing changes.
export function stepMotion(
  motion: TrainMotion,
  seconds: number,
  range: { low: number; high: number },
  active: boolean,
): TrainMotion {
  if (motion.dwell > 0) {
    return { ...motion, dwell: Math.max(0, motion.dwell - seconds) };
  }
  const atStation =
    motion.distance <= range.low || motion.distance >= range.high;
  if (!active && atStation) {
    return motion;
  }
  const distance = motion.distance + motion.direction * TRAIN_SPEED * seconds;
  if (distance >= range.high) {
    return { distance: range.high, direction: -1, dwell: STATION_STOP };
  }
  if (distance <= range.low) {
    return { distance: range.low, direction: 1, dwell: STATION_STOP };
  }
  return { ...motion, distance };
}

// the cars of a train on its line: the locomotive leads, every car follows
// the track on its own
export function getCarPlacements(
  kind: TrainKind,
  line: TrainLine,
  motion: TrainMotion,
): CarPlacement[] {
  const offsets = getCarOffsets(kind);
  return getTrainCars(kind).map((type, i) => {
    const { x, z, angle } = getPointOnLine(
      line,
      motion.distance + motion.direction * offsets[i],
    );
    return {
      type,
      x,
      z,
      // going back the cars face the other way
      rotation: motion.direction === 1 ? angle : angle + Math.PI,
    };
  });
}

export type ShownCandidate = {
  id: string;
  network: string;
  // the trains the network has
  capacity: number;
  active: boolean;
  x: number;
  z: number;
};

// The trains to show: at most as many as the network has (the ones of a
// delivery first, then the nearest to the camera) and at most `MAX_TRAINS` on
// the whole map, those nearest to the camera.
export function chooseTrains(
  candidates: readonly ShownCandidate[],
  camera: Point,
  max = MAX_TRAINS,
): string[] {
  const distance = (train: ShownCandidate) =>
    Math.hypot(train.x - camera.x, train.z - camera.z);
  const perNetwork = new Map<string, number>();
  return [...candidates]
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || distance(a) - distance(b),
    )
    .filter((train) => {
      const taken = perNetwork.get(train.network) ?? 0;
      perNetwork.set(train.network, taken + 1);
      return taken < train.capacity;
    })
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, max)
    .map(({ id }) => id);
}

export type TrainRun = { from: HexCoordinates; to: HexCoordinates };

// the runs of the deliveries that go by freight train at the moment
export function getTrainRuns(): TrainRun[] {
  return getTrips().flatMap(({ train, trainEnd }) =>
    train && trainEnd ? [{ from: train, to: trainEnd }] : [],
  );
}
