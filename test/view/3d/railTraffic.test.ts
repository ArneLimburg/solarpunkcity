import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";

let board: typeof import("../../../src/engine/board");
let rail: typeof import("../../../src/engine/railNetwork");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let lanes: typeof import("../../../src/view/3d/railLanes");
let traffic: typeof import("../../../src/view/3d/railTraffic");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  rail = await import("../../../src/engine/railNetwork");
  definitions = await import("../../../src/engine/gameDefinitions");
  lanes = await import("../../../src/view/3d/railLanes");
  traffic = await import("../../../src/view/3d/railTraffic");
});

const at = (q: number, r: number): HexCoordinates => ({ q, r });
const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;
const neighbor = (tile: HexCoordinates, direction: number) => ({
  q: tile.q + rail.RAIL_DIRECTIONS[direction].q,
  r: tile.r + rail.RAIL_DIRECTIONS[direction].r,
});

function lay(tiles: HexCoordinates[]) {
  for (const tile of tiles) {
    board.placeBuilding(tile, definitions.BuildingDefinition.Track, 0);
  }
}

// a straight row of tiles going east
const row = (q: number, r: number, count: number) =>
  Array.from({ length: count }, (_, i) => at(q + i, r));

// a branch of tiles going from a tile in one direction
const branch = (from: HexCoordinates, direction: number, count: number) =>
  Array.from({ length: count }, (_, i) => {
    let tile = from;
    for (let k = 0; k <= i; k++) {
      tile = neighbor(tile, direction);
    }
    return tile;
  });

// the tiles of the ring around a center
function ring(center: HexCoordinates, radius: number) {
  const tiles: HexCoordinates[] = [];
  let tile = { q: center.q - radius, r: center.r + radius };
  for (const direction of [0, 1, 2, 3, 4, 5]) {
    for (let i = 0; i < radius; i++) {
      tiles.push(tile);
      tile = neighbor(tile, direction);
    }
  }
  return tiles;
}

function tileOfLane(laneKey: string) {
  return laneKey.split(":")[0];
}

function laneByKey(laneKey: string) {
  return lanes.getRailLanes().lanes.find((lane) => lane.key === laneKey)!;
}

const isRestricted = (tile: string) => {
  const own = lanes
    .getRailLanes()
    .lanes.filter((lane) => key(lane.tile) === tile);
  return (
    own.some((lane) => lane.loop) || new Set(own.map((l) => l.from)).size >= 3
  );
};

// Runs the traffic in steps and calls `check` after each one
function run(seconds: number, check: () => void = () => {}, step = 0.25) {
  for (let t = 0; t < seconds; t += step) {
    traffic.advanceTraffic(step);
    check();
  }
}

// no two trains come closer than the lanes of opposite directions
function expectNoOverlap() {
  const bodies = traffic
    .getTrafficTrains()
    .filter(({ lanes: l }) => l.length > 0)
    .map(({ id }) => traffic.getTrainPoints(id, 0.1));
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const closest = Math.min(
        ...bodies[i].flatMap((a) =>
          bodies[j].map((b) => Math.hypot(a.x - b.x, a.z - b.z)),
        ),
      );
      expect(closest).toBeGreaterThan(0.2);
    }
  }
}

// a train that stands without reason breaks the rules
function makeStopChecker() {
  let before = traffic.getTrafficTrains();
  return () => {
    const after = traffic.getTrafficTrains();
    for (const train of after) {
      const old = before.find(({ id }) => id === train.id);
      const same =
        old &&
        old.head === train.head &&
        old.tail === train.tail &&
        old.lanes.join() === train.lanes.join();
      if (train.lanes.length === 0 || !same) {
        continue;
      }
      if (train.standing !== undefined) {
        // at a stopping point of a station
        expect(rail.isStation(laneByKey(train.standing).tile)).toBe(true);
        continue;
      }
      expect(train.blocked).toBeDefined();
      const frontLane = train.lanes[train.lanes.length - 1];
      const points = traffic.getTrainPoints(train.id, 0.1);
      const front = points[points.length - 1];
      if (train.blocked === "train") {
        const gap = Math.min(
          ...after
            .filter((o) => o.id !== train.id && o.lanes.length > 0)
            .flatMap((o) => traffic.getTrainPoints(o.id, 0.05))
            .map((p) => Math.hypot(p.x - front.x, p.z - front.z)),
        );
        expect(gap).toBeLessThan(0.35);
      } else {
        // in front of a branch or a loop
        expect(train.head).toBeCloseTo(laneByKey(frontLane).length, 6);
        const following = lanes.getRailLanes().next.get(frontLane)!;
        expect(following.some((l) => isRestricted(key(l.tile)))).toBe(true);
      }
    }
    before = after;
  };
}

function getStops(stops: Set<string>) {
  return () => {
    for (const train of traffic.getTrafficTrains()) {
      if (train.standing !== undefined) {
        stops.add(train.standing);
      }
    }
  };
}

test("on a line of 24 tiles two trains visit every station in both directions", () => {
  const tiles = row(-12, 0, 24);
  lay(tiles);
  const network = rail.getRailNetworks()[0];
  expect(network.tiles.filter(({ station }) => station)).toHaveLength(5);
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains()).toHaveLength(2);
  const stops = new Set<string>();
  run(400, getStops(stops));
  const stationLanes = lanes
    .getRailLanes()
    .lanes.filter((lane) => rail.isStation(lane.tile));
  expect(stationLanes).toHaveLength(8);
  for (const lane of stationLanes) {
    expect(stops.has(lane.key)).toBe(true);
  }
});

test("a train without a network gets no lanes and no trains appear", () => {
  lay(row(0, 0, 1));
  traffic.advanceTraffic(10);
  expect(traffic.getTrafficTrains()).toEqual([]);
});

test("a network that falls to one station loses its train and gets it back with a second station", () => {
  lay([at(0, 0), at(1, 0)]);
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains()).toHaveLength(1);
  lay([at(0, 1)]);
  expect(rail.getRailNetworks()[0].tiles.filter((t) => t.station)).toHaveLength(
    1,
  );
  expect(() => traffic.advanceTraffic(1)).not.toThrow();
  expect(traffic.getTrafficTrains()).toEqual([]);
  lay([at(0, 2)]);
  expect(() => traffic.advanceTraffic(1)).not.toThrow();
  expect(traffic.getTrafficTrains()).toHaveLength(1);
});

const crowded: [string, () => HexCoordinates[]][] = [
  ["a line", () => row(-18, 0, 36)],
  [
    "a network with two branches",
    () => {
      const line = row(-12, 0, 24);
      return [...line, ...branch(line[8], 2, 6), ...branch(line[16], 5, 6)];
    },
  ],
  ["a ring", () => ring(at(0, 0), 6)],
];

for (const [name, build] of crowded) {
  test(`over 10 minutes no two trains overlap and every stop has a reason on ${name}`, () => {
    lay(build());
    const network = rail.getRailNetworks()[0];
    expect(network.tiles).toHaveLength(36);
    traffic.advanceTraffic(0);
    expect(traffic.getTrafficTrains()).toHaveLength(3);
    const checkStops = makeStopChecker();
    run(600, () => {
      expectNoOverlap();
      checkStops();
    });
    // every train went on
    for (const train of traffic.getTrafficTrains()) {
      expect(train.lanes.length).toBeGreaterThan(0);
    }
  });
}

test("after the track is extended no train stops at the old end", () => {
  const line = row(0, 0, 8);
  lay(line);
  const oldEnd = key(line[7]);
  expect(rail.isStation(line[7])).toBe(true);
  run(60);
  lay(row(8, 0, 3));
  expect(rail.isStation(line[7])).toBe(false);
  const stops = new Set<string>();
  run(300, () => {
    getStops(stops)();
    for (const train of traffic.getTrafficTrains()) {
      if (train.standing !== undefined) {
        expect(rail.isStation(laneByKey(train.standing).tile)).toBe(true);
      }
    }
  });
  expect([...stops].map(tileOfLane)).not.toContain(oldEnd);
  expect([...stops].map(tileOfLane)).toContain(key(at(10, 0)));
  expectNoOverlap();
});

const networkKey = () => traffic.getNetworkKey(rail.getRailNetworks()[0]);

test("a train that stands at the old end when the track is extended drives on to a real station", () => {
  const line = row(0, 0, 8);
  lay(line);
  const oldEnd = key(line[7]);
  const standsAtEnd = () =>
    traffic
      .getTrafficTrains()
      .some(({ standing: s }) => s !== undefined && tileOfLane(s) === oldEnd);
  for (let t = 0; t < 600 && !standsAtEnd(); t += 0.25) {
    traffic.advanceTraffic(0.25);
  }
  expect(standsAtEnd()).toBe(true);
  const halt = networkKey();
  traffic.haltNetwork(halt);
  lay(row(8, 0, 3));
  traffic.advanceTraffic(0);
  for (const train of traffic.getTrafficTrains()) {
    if (train.standing !== undefined) {
      expect(rail.isStation(laneByKey(train.standing).tile)).toBe(true);
    }
  }
  traffic.releaseNetwork(networkKey());
  const stops = new Set<string>();
  run(300, getStops(stops));
  expect([...stops].map(tileOfLane)).not.toContain(oldEnd);
});

test("a halted network stops its trains at their next stopping point until it is released", () => {
  lay(row(-12, 0, 24));
  traffic.advanceTraffic(0);
  run(23);
  traffic.haltNetwork(networkKey());
  run(120);
  const standing = traffic.getTrafficTrains();
  expect(standing.every(({ standing: s }) => s !== undefined)).toBe(true);
  run(20);
  expect(traffic.getTrafficTrains()).toEqual(standing);
  traffic.releaseNetwork(networkKey());
  run(20);
  expect(traffic.getTrafficTrains()).not.toEqual(standing);
});

test("a train that waited for 30 seconds is moved to a free stopping point", () => {
  const line = row(-12, 0, 24);
  lay([...line, ...branch(line[6], 2, 6), ...branch(line[12], 5, 6)]);
  traffic.advanceTraffic(0);
  // the halted trains block each other at a branch, as they stand on it
  run(6);
  traffic.haltNetwork(networkKey());
  const waiting = new Map<number, number>();
  const longest = { steps: 0 };
  run(200, () => {
    expectNoOverlap();
    for (const train of traffic.getTrafficTrains()) {
      const steps =
        train.blocked === undefined ? 0 : (waiting.get(train.id) ?? 0) + 1;
      waiting.set(train.id, steps);
      longest.steps = Math.max(longest.steps, steps);
    }
  });
  expect(longest.steps).toBeGreaterThan(100);
  expect(longest.steps).toBeLessThanOrEqual(traffic.WAIT_LIMIT / 0.25 + 1);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0, 1, 2]);
});

test("a train whose tile is demolished is put on a stopping point", () => {
  const line = row(-12, 0, 24);
  lay(line);
  traffic.advanceTraffic(0);
  run(20);
  const [train] = traffic.getTrafficTrains();
  const tile = tileOfLane(train.lanes[train.lanes.length - 1]);
  const [q, r] = tile.split(",").map(Number);
  board.clearTile(at(q, r));
  traffic.advanceTraffic(0);
  for (const { lanes: l } of traffic.getTrafficTrains()) {
    expect(l.every((laneKey) => tileOfLane(laneKey) !== tile)).toBe(true);
    expect(l.every((laneKey) => laneByKey(laneKey))).toBe(true);
  }
  run(200, expectNoOverlap);
  expect(traffic.getTrafficTrains().length).toBeGreaterThan(0);
});

test("a train stays on its tile when the track around it changes", () => {
  lay(row(0, 0, 12));
  traffic.advanceTraffic(0);
  run(10);
  const [before] = traffic.getTrafficTrains();
  const tile = tileOfLane(laneByKey(before.lanes[before.lanes.length - 1]).key);
  lay([at(5, 1)]);
  traffic.advanceTraffic(0);
  const [after] = traffic.getTrafficTrains();
  expect(after.lanes.map(tileOfLane)).toContain(tile);
  run(100, expectNoOverlap);
});

test("joined networks keep their trains and get the trains of the larger one", () => {
  lay(row(0, 0, 12));
  lay(row(13, 0, 12));
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0, 1]);
  run(30);
  lay([at(12, 0)]);
  run(1);
  expect(rail.getRailNetworks()).toHaveLength(1);
  const joined = traffic.getTrafficTrains();
  expect(joined.map(({ id }) => id)).toEqual([0, 1]);
  expect(new Set(joined.map(({ network }) => network)).size).toBe(1);
  run(300, expectNoOverlap);
});

test("a network that grows gets a new train", () => {
  lay(row(0, 0, 23));
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains()).toHaveLength(1);
  // the first train stands where the new one would appear, which takes the
  // next free stopping point
  run(16);
  lay([at(23, 0)]);
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0, 1]);
  expectNoOverlap();
  run(100, expectNoOverlap);
});

test("a train of a vanished network joins a network that lacks a train", () => {
  lay(row(0, 0, 23));
  const far = row(0, 5, 12);
  lay(far);
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0, 1]);
  for (const tile of far) {
    board.clearTile(tile);
  }
  lay([at(23, 0)]);
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0, 1]);
  run(100, expectNoOverlap);
});

test("a train of a vanished network is dropped", () => {
  lay(row(0, 0, 23));
  const far = row(0, 5, 12);
  lay(far);
  traffic.advanceTraffic(0);
  for (const tile of far) {
    board.clearTile(tile);
  }
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0]);
});

test("the surplus trains go when a network shrinks", () => {
  const line = row(0, 0, 24);
  lay(line);
  traffic.advanceTraffic(0);
  run(20);
  expect(traffic.getTrafficTrains()).toHaveLength(2);
  for (const tile of line.slice(12)) {
    board.clearTile(tile);
  }
  traffic.advanceTraffic(0);
  expect(traffic.getTrafficTrains().map(({ id }) => id)).toEqual([0]);
  run(100, expectNoOverlap);
});
