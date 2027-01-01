import type { HexCoordinates } from "../../engine/board";
import { getTrips } from "../../engine/orders";
import {
  getCarOffsets,
  getTrainCars,
  getTrainLength,
  type CarPlacement,
  type TrainKind,
} from "./train";

// Helpers of the trains on the map (pure): the cars along the body of a train
// that `railTraffic.ts` drives, the trains to draw and the stations that have
// goods for a train. Nothing here has an effect on the rules.

type Point = { x: number; z: number };

// trains drawn on the whole map
export const MAX_TRAINS = 20;

// the point at a distance from the start of a polyline and the angle that
// turns local X onto its direction there (beyond the ends it continues
// straight)
function pointAlong(points: readonly Point[], distance: number) {
  const length = (i: number) =>
    Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  let i = 1;
  let walked = 0;
  while (i < points.length - 1 && walked + length(i) <= distance) {
    walked += length(i);
    i++;
  }
  const a = points[i - 1];
  const b = points[i];
  const dx = (b.x - a.x) / length(i);
  const dz = (b.z - a.z) / length(i);
  const along = distance - walked;
  return {
    x: a.x + dx * along,
    z: a.z + dz * along,
    angle: Math.atan2(-dz, dx),
  };
}

// the cars of a train on the points of its body (from the rear to the front,
// without repeated points): the locomotive leads, every car follows the track
// on its own
export function getCarPlacements(
  kind: TrainKind,
  points: readonly Point[],
  loaded = true,
): CarPlacement[] {
  const offsets = getCarOffsets(kind);
  const half = getTrainLength(kind) / 2;
  return getTrainCars(kind).map((type, i) => {
    const { x, z, angle } = pointAlong(points, half + offsets[i]);
    return { type, x, z, rotation: angle, loaded };
  });
}

export type ShownCandidate = { id: string; x: number; z: number };

// the trains to draw: at most `max` on the whole map, those nearest to the
// camera
export function chooseTrains(
  candidates: readonly ShownCandidate[],
  camera: Point,
  max = MAX_TRAINS,
): string[] {
  const distance = (train: ShownCandidate) =>
    Math.hypot(train.x - camera.x, train.z - camera.z);
  return [...candidates]
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, max)
    .map(({ id }) => id);
}

// the start stations of the deliveries that go by freight train at the moment
export function getGoodsStations(): HexCoordinates[] {
  return getTrips().flatMap(({ train }) => (train ? [train] : []));
}
