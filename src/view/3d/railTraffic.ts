import { getBoardVersion, type HexCoordinates } from "../../engine/board";
import { hexToPixel, tileKey } from "../../engine/hexGeometry";
import { getRailNetworks, type RailNetwork } from "../../engine/railNetwork";
import { getTrainCount } from "../../engine/trains";
import { findLaneRoute, getRailLanes, type Lane } from "./railLanes";
import { getTrainLength } from "./train";

// Train traffic on the lanes (pure, shown on the map by `TrainRenderer.ts`): the trains of all
// rail networks drive over the lanes of `railLanes.ts` like trams. A train is a
// stretch of TRAIN_LENGTH along a chain of lanes (`lanes`, from the one of its
// rear to the one of its front, `tail` and `head` are the offsets of its ends
// in the first and the last lane). It drives at TRAIN_SPEED and stops for
// STATION_STOP at every station it passes, centered on the stopping point of
// the lane. Its next destination is the station of its network that it has not
// visited for the longest time (ties: the older tile), so that on a line the
// trains run from end to end.
//   - a train stops only at a stopping point, behind another train (at least
//     TRAIN_GAP between the end of the one in front and the front of the one
//     behind) or in front of a branch or turning loop that is not free
//   - a branch tile and a turning loop hold one train at a time; a train
//     enters a branch only if there is room for its whole length behind it
//   - a train that waited WAIT_LIMIT seconds without moving is moved to a free
//     stopping point of its network, or taken off until there is one
//   - when the board changes, a train stays on its tile where the track
//     remains (on the nearest point of a lane of the same direction if
//     possible), destinations without a station are dropped, and a train
//     that does not fit is put on a free stopping point
//   - a network can be halted: its trains drive to their next stopping point
//     and stand there until it is released
// Deterministic: no random numbers. The state lives in this module.

type Point = { x: number; z: number };
type Segment = { key: string; a: number; b: number };

// scene units per second
export const TRAIN_SPEED = 2;
// seconds of a stop at a station
export const STATION_STOP = 2;
export const TRAIN_GAP = 0.3;
export const WAIT_LIMIT = 30;
export const TRAIN_LENGTH = getTrainLength("freight");

const EPS = 1e-6;
// the longest time step of the simulation and the longest way per move
const STEP = 0.25;
const MAX_MOVE = 0.5;
// how far along the route a train looks ahead, more than its length plus gap
// behind the exit of a branch
const LOOKAHEAD = 10;

type Blocker = "train" | "branch" | undefined;

type Train = {
  id: number;
  // key of the network (its oldest tile)
  network: string;
  lanes: string[];
  tail: number;
  head: number;
  // the lanes ahead of the front lane, planned along the destinations
  route: string[];
  // destination tiles, of which the first `routed` are planned in the route
  queue: string[];
  routed: number;
  dwell: number;
  // the lane of the stopping point the train stands on
  standing: string | undefined;
  visits: Map<string, number>;
  waited: number;
  blocked: Blocker;
  // the lane of the last spot, not used again when the train is moved
  avoid: string | undefined;
};

type Topology = {
  lanes: Map<string, Lane>;
  next: Map<string, Lane[]>;
  prev: Map<string, Lane[]>;
  byTile: Map<string, Lane[]>;
  branches: Set<string>;
  loops: Set<string>;
  stations: Set<string>;
  coordinates: Map<string, HexCoordinates>;
  tileNetwork: Map<string, string>;
  // per network: its stations (oldest first), stopping points, trains
  stationTiles: Map<string, string[]>;
  stopPoints: Map<string, Lane[]>;
  counts: Map<string, number>;
};

export function getNetworkKey(network: RailNetwork): string {
  return tileKey(network.tiles[0].tile);
}

function buildTopology(): Topology {
  const { lanes, next } = getRailLanes();
  const prev = new Map<string, Lane[]>(lanes.map((lane) => [lane.key, []]));
  const byTile = new Map<string, Lane[]>();
  const froms = new Map<string, Set<number>>();
  const loops = new Set<string>();
  for (const lane of lanes) {
    for (const follower of next.get(lane.key)!) {
      prev.get(follower.key)!.push(lane);
    }
    const tile = tileKey(lane.tile);
    byTile.set(tile, [...(byTile.get(tile) ?? []), lane]);
    froms.set(tile, (froms.get(tile) ?? new Set()).add(lane.from));
    if (lane.loop) {
      loops.add(tile);
    }
  }
  const topology: Topology = {
    lanes: new Map(lanes.map((lane) => [lane.key, lane])),
    next,
    prev,
    byTile,
    branches: new Set(
      [...froms].filter(([, set]) => set.size >= 3).map(([tile]) => tile),
    ),
    loops,
    stations: new Set(),
    coordinates: new Map(),
    tileNetwork: new Map(),
    stationTiles: new Map(),
    stopPoints: new Map(),
    counts: new Map(),
  };
  for (const network of getRailNetworks()) {
    const key = getNetworkKey(network);
    const stations = network.tiles.filter(({ station }) => station);
    topology.counts.set(key, getTrainCount(network));
    topology.stationTiles.set(
      key,
      stations.map(({ tile }) => tileKey(tile)),
    );
    topology.stopPoints.set(
      key,
      stations.flatMap(({ tile }) => byTile.get(tileKey(tile))!),
    );
    for (const { tile, station } of network.tiles) {
      topology.tileNetwork.set(tileKey(tile), key);
      topology.coordinates.set(tileKey(tile), tile);
      if (station) {
        topology.stations.add(tileKey(tile));
      }
    }
  }
  return topology;
}

let topology: Topology | undefined;
let seenVersion = -1;
let trains: Train[] = [];
let nextId = 0;
let clock = 0;
const halted = new Set<string>();

const laneOf = (key: string) => topology!.lanes.get(key)!;
const lengthOf = (key: string) => laneOf(key).length;
const tileOf = (key: string) => tileKey(laneOf(key).tile);

function pointAt(lane: Lane, offset: number): Point {
  const { points } = lane;
  let walked = 0;
  let i = 1;
  for (; i < points.length - 1; i++) {
    const length = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].z - points[i - 1].z,
    );
    if (walked + length >= offset) {
      break;
    }
    walked += length;
  }
  const a = points[i - 1];
  const b = points[i];
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = Math.max(0, Math.min(1, (offset - walked) / length));
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u };
}

// the point of a lane nearest to a point, with its distance and offset
function project(lane: Lane, p: Point) {
  let best = { distance: Infinity, offset: 0 };
  let walked = 0;
  lane.points.slice(1).forEach((b, i) => {
    const a = lane.points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const u = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (length * length)),
    );
    const distance = Math.hypot(p.x - a.x - u * dx, p.z - a.z - u * dz);
    if (distance < best.distance) {
      best = { distance, offset: walked + u * length };
    }
    walked += length;
  });
  return best;
}

// the lane and the offset at a distance behind the front of a train
function locate(t: Train, behind: number) {
  let i = t.lanes.length - 1;
  let offset = t.head - behind;
  while (offset < 0) {
    i--;
    offset += lengthOf(t.lanes[i]);
  }
  return { lane: laneOf(t.lanes[i]), offset };
}

function segmentsOf(t: Train): Segment[] {
  return t.lanes.map((key, i) => ({
    key,
    a: i === 0 ? t.tail : 0,
    b: i === t.lanes.length - 1 ? t.head : lengthOf(key),
  }));
}

// the lanes of a train and of the `margin` before its rear and behind its front
function expand(t: Train, margin: number): Segment[] {
  const segments = segmentsOf(t);
  const first = segments[0];
  const last = segments[segments.length - 1];
  const extra: Segment[] = [];
  // (every lane is longer than the margin, so one more lane is enough)
  for (const { key: k, length } of topology!.prev.get(first.key)!) {
    extra.push({
      key: k,
      a: Math.max(0, length - (margin - first.a)),
      b: length,
    });
  }
  for (const { key: k, length } of topology!.next.get(last.key)!) {
    extra.push({
      key: k,
      a: 0,
      b: Math.min(length, last.b + margin - lengthOf(last.key)),
    });
  }
  first.a = Math.max(0, first.a - margin);
  last.b = Math.min(lengthOf(last.key), last.b + margin);
  return [...segments, ...extra.filter(({ a, b }) => b > a)];
}

const overlap = (as: Segment[], bs: Segment[]) =>
  as.some((s) =>
    bs.some((o) => o.key === s.key && s.a < o.b - EPS && o.a < s.b - EPS),
  );

// the lanes of the train, then its route, with the start of each lane measured
// from the front of the train along the way
function layout(t: Train) {
  const keys = [...t.lanes, ...t.route];
  const front = t.lanes.length - 1;
  const starts: number[] = [];
  starts[front] = -t.head;
  for (let i = front - 1; i >= 0; i--) {
    starts[i] = starts[i + 1] - lengthOf(keys[i]);
  }
  for (let i = front + 1; i < keys.length; i++) {
    starts[i] = starts[i - 1] + lengthOf(keys[i - 1]);
  }
  return keys.map((key, i) => ({ key, start: starts[i] }));
}

// the station that the train has not visited for the longest time
function pickDestination(t: Train, here: string): string {
  const seen = new Map(t.visits);
  t.queue.forEach((tile, i) => seen.set(tile, clock + i + 1));
  const time = (tile: string) => seen.get(tile) ?? -Infinity;
  return topology!.stationTiles
    .get(t.network)!
    .filter((tile) => tile !== here)
    .reduce((best, tile) => (time(tile) < time(best) ? tile : best));
}

// the shortest way from a lane to the first lane on a station tile, not using
// the lane itself
function planRoute(from: Lane, destination: string): string[] {
  const goal = topology!.coordinates.get(destination)!;
  const routes = topology!.next
    .get(from.key)!
    .map((lane) => findLaneRoute(lane, goal)!.map(({ key }) => key));
  const total = (route: string[]) =>
    route.reduce((sum, key) => sum + lengthOf(key), 0);
  return routes.reduce((best, route) =>
    total(route) < total(best) ? route : best,
  );
}

// plans the route until it reaches `need` ahead of the front lane
function ensureAhead(t: Train, need: number) {
  let length = t.route.reduce((sum, key) => sum + lengthOf(key), 0);
  while (length < need) {
    const last = laneOf(
      t.route[t.route.length - 1] ?? t.lanes[t.lanes.length - 1],
    );
    if (t.routed === t.queue.length) {
      t.queue.push(pickDestination(t, tileKey(last.tile)));
    }
    const route = planRoute(last, t.queue[t.routed++]);
    t.route.push(...route);
    length += route.reduce((sum, key) => sum + lengthOf(key), 0);
  }
}

// moves the ends of the body into their lanes after the offsets changed
function settle(t: Train) {
  while (t.head > lengthOf(t.lanes[t.lanes.length - 1])) {
    t.head -= lengthOf(t.lanes[t.lanes.length - 1]);
    t.lanes.push(t.route.shift()!);
  }
  while (t.tail >= lengthOf(t.lanes[0])) {
    t.tail -= lengthOf(t.lanes.shift()!);
  }
}

function drive(t: Train, distance: number) {
  t.head += distance;
  t.tail += distance;
  settle(t);
}

// the body of a train with its center at an offset of a lane
function buildAround(t: Train, lane: Lane, center: number) {
  t.route = [];
  t.routed = 0;
  t.lanes = [lane.key];
  t.tail = center - TRAIN_LENGTH / 2;
  let first = lane;
  while (t.tail < 0) {
    first = topology!.prev.get(first.key)![0];
    t.lanes.unshift(first.key);
    t.tail += first.length;
  }
  t.head = center + TRAIN_LENGTH / 2;
  ensureAhead(t, LOOKAHEAD);
  settle(t);
}

function fits(t: Train): boolean {
  const mine = segmentsOf(t);
  const reach = expand(t, TRAIN_GAP);
  const tiles = new Set(
    t.lanes.map(tileOf).filter((tile) => {
      return topology!.branches.has(tile) || topology!.loops.has(tile);
    }),
  );
  return trains.every(
    (o) =>
      o === t ||
      o.lanes.length === 0 ||
      !(
        overlap(reach, segmentsOf(o)) ||
        overlap(expand(o, TRAIN_GAP), mine) ||
        o.lanes.some((key) => tiles.has(tileOf(key)))
      ),
  );
}

// centers a train on a lane; it is taken off if it does not fit there
function place(t: Train, lane: Lane, center: number): boolean {
  buildAround(t, lane, center);
  if (fits(t)) {
    return true;
  }
  t.lanes = [];
  return false;
}

// puts the trains that are off the map on free stopping points, spread over
// the stations of their network
function appear() {
  for (const t of trains.filter(({ lanes }) => lanes.length === 0)) {
    const points = topology!.stopPoints.get(t.network)!;
    const mates = trains.filter(({ network }) => network === t.network);
    const start = Math.floor((mates.indexOf(t) * points.length) / mates.length);
    for (let k = 0; k < points.length; k++) {
      const lane = points[(start + k) % points.length];
      if (lane.key !== t.avoid && place(t, lane, lane.length / 2)) {
        t.avoid = undefined;
        t.dwell = STATION_STOP;
        t.standing = lane.key;
        t.visits.set(tileKey(lane.tile), clock);
        break;
      }
    }
  }
}

// the distance the center of the train has to go to the next stopping point
function stopDistance(t: Train): number {
  return Math.min(
    Infinity,
    ...layout(t)
      .filter(({ key }) => topology!.stations.has(tileOf(key)))
      .map(({ key, start }) => start + lengthOf(key) / 2 + TRAIN_LENGTH / 2)
      .filter((distance) => distance > EPS),
  );
}

// how far the front can go, and what stops it
function scan(t: Train): { free: number; blocked: Blocker } {
  ensureAhead(t, LOOKAHEAD);
  const path = layout(t).slice(t.lanes.length - 1);
  const others = trains.filter((o) => o !== t).flatMap(segmentsOf);
  const ahead = path.flatMap(({ key, start }, index) =>
    others
      .filter((s) => s.key === key && start + s.b > EPS)
      .map((s) => ({ index, position: start + s.a })),
  );
  let free = Infinity;
  let blocked: Blocker;
  for (const { position } of ahead) {
    if (position - TRAIN_GAP < free) {
      free = position - TRAIN_GAP;
      blocked = "train";
    }
  }
  for (let i = 1; i < path.length; i++) {
    const tile = tileOf(path[i].key);
    const branch = topology!.branches.has(tile);
    if (
      (branch || topology!.loops.has(tile)) &&
      tile !== tileOf(path[i - 1].key)
    ) {
      // (a route passes a tile on one lane)
      const exit = i;
      const end = path[exit].start + lengthOf(path[exit].key);
      const taken = others.some((s) => tileOf(s.key) === tile);
      const crowded =
        branch &&
        ahead.some(
          (a) => a.index > exit && a.position < end + TRAIN_LENGTH + TRAIN_GAP,
        );
      if ((taken || crowded) && path[i].start < free) {
        free = path[i].start;
        blocked = "branch";
      }
    }
  }
  return { free: Math.max(0, free), blocked };
}

// the center has reached the stopping point of a station
function arrive(t: Train) {
  const { lane } = locate(t, TRAIN_LENGTH / 2);
  const tile = tileKey(lane.tile);
  t.standing = lane.key;
  t.dwell = STATION_STOP;
  t.visits.set(tile, clock);
  const index = t.queue.indexOf(tile);
  if (index >= 0) {
    t.queue.splice(0, index + 1);
    t.routed = Math.max(0, t.routed - index - 1);
  }
}

function update(t: Train, seconds: number) {
  t.blocked = undefined;
  let remaining = seconds;
  while (remaining > EPS) {
    if (t.dwell > 0) {
      const used = Math.min(t.dwell, remaining);
      t.dwell -= used;
      remaining -= used;
      t.waited = 0;
    } else if (t.standing !== undefined && halted.has(t.network)) {
      t.waited = 0;
      return;
    } else {
      const { free, blocked } = scan(t);
      const stop = stopDistance(t);
      const move = Math.min(TRAIN_SPEED * remaining, MAX_MOVE, free, stop);
      if (move <= EPS) {
        t.blocked = blocked;
        t.waited += remaining;
        return;
      }
      drive(t, move);
      t.standing = undefined;
      t.waited = 0;
      remaining -= move / TRAIN_SPEED;
      if (move === stop) {
        arrive(t);
      }
    }
  }
}

// takes a train off the map, to appear on another stopping point
function remove(t: Train) {
  t.avoid = locate(t, TRAIN_LENGTH / 2).lane.key;
  t.lanes = [];
  t.route = [];
  t.routed = 0;
  t.standing = undefined;
  t.dwell = 0;
  t.waited = 0;
}

// where a train is: its tile, lane and the point of its center
function anchorOf(t: Train) {
  const { lane, offset } = locate(t, TRAIN_LENGTH / 2);
  return { lane, point: pointAt(lane, offset) };
}

// the train stays on its tile, on the nearest point of a lane of the same
// direction if possible
function reanchor(t: Train, anchor: ReturnType<typeof anchorOf>) {
  const { lane, point } = anchor;
  const best = topology!.byTile
    .get(tileKey(lane.tile))!
    .map((candidate) => ({
      candidate,
      mismatch:
        Number(candidate.from !== lane.from) + Number(candidate.to !== lane.to),
      ...project(candidate, point),
    }))
    .reduce((a, b) =>
      b.mismatch < a.mismatch ||
      (b.mismatch === a.mismatch && b.distance < a.distance)
        ? b
        : a,
    );
  place(t, best.candidate, best.offset);
}

// handles a changed board: keeps the trains where the track remains, gives
// every network as many trains as it has
function sync() {
  const version = getBoardVersion();
  if (version === seenVersion) {
    return;
  }
  seenVersion = version;
  const anchors = new Map(
    trains.filter(({ lanes }) => lanes.length > 0).map((t) => [t, anchorOf(t)]),
  );
  topology = buildTopology();
  for (const t of trains) {
    t.lanes = [];
    t.route = [];
    t.routed = 0;
    const anchor = anchors.get(t);
    const network =
      anchor && topology.tileNetwork.get(tileKey(anchor.lane.tile));
    if (network !== undefined) {
      t.network = network;
    }
    // only destinations that still are stations of the network remain
    t.queue = t.queue.filter(
      (tile) =>
        topology!.tileNetwork.get(tile) === t.network &&
        topology!.stations.has(tile),
    );
  }
  for (const t of trains) {
    const anchor = anchors.get(t);
    // a network without trains (fewer than two stations) loses its trains
    if (
      anchor &&
      topology.counts.get(t.network) !== 0 &&
      topology.byTile.has(tileKey(anchor.lane.tile))
    ) {
      reanchor(t, anchor);
    }
    // a stop holds only on the same lane of a tile that still is a station
    const center = t.lanes.length > 0 ? locate(t, TRAIN_LENGTH / 2).lane : null;
    if (
      !center ||
      center.key !== t.standing ||
      !topology.stations.has(tileKey(center.tile))
    ) {
      t.standing = undefined;
      t.dwell = 0;
    }
  }
  // a train of a vanished network joins one that lacks trains
  const homeless = trains.filter(
    ({ network }) => !topology!.counts.has(network),
  );
  const kept = trains.filter(({ network }) => topology!.counts.has(network));
  trains = kept;
  for (const [network, count] of topology.counts) {
    const members = kept
      .filter((t) => t.network === network)
      .sort(
        (a, b) =>
          Number(a.lanes.length === 0) - Number(b.lanes.length === 0) ||
          a.id - b.id,
      );
    for (const extra of members.slice(count)) {
      trains = trains.filter((t) => t !== extra);
    }
    for (let i = members.length; i < count; i++) {
      const train = homeless.shift() ?? createTrain(network);
      train.network = network;
      train.queue = [];
      train.visits = new Map();
      trains.push(train);
    }
  }
  trains.sort((a, b) => a.id - b.id);
  appear();
}

function createTrain(network: string): Train {
  return {
    id: nextId++,
    network,
    lanes: [],
    tail: 0,
    head: 0,
    route: [],
    queue: [],
    routed: 0,
    dwell: 0,
    standing: undefined,
    visits: new Map(),
    waited: 0,
    blocked: undefined,
    avoid: undefined,
  };
}

// lets the traffic run for some seconds
export function advanceTraffic(seconds: number) {
  sync();
  for (let left = seconds; left > EPS; left -= STEP) {
    const step = Math.min(STEP, left);
    appear();
    for (const t of trains.filter(({ lanes }) => lanes.length > 0)) {
      update(t, step);
      if (t.waited >= WAIT_LIMIT) {
        remove(t);
      }
    }
    clock += step;
  }
}

// halts a network (by `getNetworkKey`): its trains stand at their next
// stopping point until it is released
export function haltNetwork(network: string) {
  halted.add(network);
}

export function releaseNetwork(network: string) {
  halted.delete(network);
}

export type TrafficTrain = {
  id: number;
  network: string;
  // keys of the lanes under the train, empty if it is off the map
  lanes: string[];
  tail: number;
  head: number;
  // seconds the train still stands at its stopping point
  dwell: number;
  // the lane of the stopping point it stands on
  standing: string | undefined;
  blocked: Blocker;
};

export function getTrafficTrains(): TrafficTrain[] {
  return trains.map((t) => ({
    id: t.id,
    network: t.network,
    lanes: [...t.lanes],
    tail: t.tail,
    head: t.head,
    dwell: t.dwell,
    standing: t.standing,
    blocked: t.blocked,
  }));
}

// points of the body of a train on the map, from the rear to the front, at
// most `spacing` apart
export function getTrainPoints(id: number, spacing: number): Point[] {
  const t = trains.find((train) => train.id === id)!;
  const count = Math.ceil(TRAIN_LENGTH / spacing);
  return Array.from({ length: count + 1 }, (_, i) => {
    const { lane, offset } = locate(
      t,
      TRAIN_LENGTH - Math.min(TRAIN_LENGTH, i * spacing),
    );
    const { x, z } = hexToPixel(lane.tile.q, lane.tile.r);
    const p = pointAt(lane, offset);
    return { x: x + p.x, z: z + p.z };
  });
}
