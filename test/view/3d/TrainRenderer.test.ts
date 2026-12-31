import { beforeEach, expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import type { HexCoordinates } from "../../../src/engine/board";

type FakeMesh = {
  name: string;
  enabled: boolean;
  isPickable: boolean;
  vertexData?: { positions: number[] };
  applied: number;
};

const meshes = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  class Mesh {
    name: string;
    isPickable = true;
    enabled = true;
    applied = 0;
    position = { y: 0 };
    vertexData?: unknown;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    setEnabled(enabled: boolean) {
      this.enabled = enabled;
    }
    isEnabled() {
      return this.enabled;
    }
  }
  class VertexData {
    positions: number[] = [];
    applyToMesh(mesh: Mesh) {
      mesh.vertexData = this;
      mesh.applied++;
    }
  }
  class StandardMaterial {}
  return { ...actual, Mesh, VertexData, StandardMaterial };
});

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let renderer: ReturnType<
  typeof import("../../../src/view/3d/TrainRenderer").createTrainRenderer
>;
let opaque: FakeMesh;
let glass: FakeMesh;

beforeEach(async () => {
  vi.resetModules();
  meshes.length = 0;
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  const module = await import("../../../src/view/3d/TrainRenderer");
  renderer = module.createTrainRenderer({} as Scene);
  [opaque, glass] = meshes as FakeMesh[];
});

// a straight track in the far south west, away from the river
const row = (count: number, r = 10): HexCoordinates[] =>
  Array.from({ length: count }, (_, i) => ({ q: -30 + i, r }));

function lay(tiles: HexCoordinates[]) {
  for (const tile of tiles) {
    board.placeBuilding(tile, definitions.BuildingDefinition.Track, 0);
  }
}

const camera = { x: 0, z: 0 };

function drive(seconds: number, step = 0.1) {
  for (let t = 0; t < seconds; t += step) {
    renderer.update(step, camera);
  }
}

test("nothing is shown without trains: two hidden meshes, no draw calls", () => {
  expect(opaque.name).toBe("trains");
  expect(glass.name).toBe("trainsGlass");
  expect(opaque.isPickable).toBe(false);
  renderer.update(0.1, camera);
  expect(renderer.getStats()).toEqual({
    known: 0,
    shown: 0,
    meshes: 0,
    maxTriangles: 0,
    trains: [],
  });
  expect(opaque.enabled).toBe(false);
});

test("a freight, a passenger and a mixed train are shown in at most two draw calls", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.addTrain("freight", tiles[0], tiles[7]);
  renderer.update(0.1, camera);
  // freight wagons have no glass but the cab has
  expect(renderer.getStats().meshes).toBe(2);
  renderer.addTrain("passenger", tiles[7], tiles[0]);
  renderer.addTrain("mixed", tiles[0], tiles[7]);
  renderer.update(0.1, camera);
  const stats = renderer.getStats();
  expect(stats.known).toBe(3);
  expect(stats.shown).toBe(3);
  expect(stats.trains.map(({ kind }) => kind).sort()).toEqual([
    "freight",
    "mixed",
    "passenger",
  ]);
  expect(stats.trains.every(({ delivery }) => !delivery)).toBe(true);
  expect(stats.meshes).toBeLessThanOrEqual(2);
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  expect(opaque.enabled).toBe(true);
  expect(glass.enabled).toBe(true);
});

test("a train stops at its station, runs at 2 units per second and turns at the other", () => {
  const tiles = row(4);
  lay(tiles);
  renderer.addTrain("freight", tiles[0], tiles[3]);
  renderer.update(0.1, camera);
  const [start] = renderer.getStats().trains;
  expect(start.moving).toBe(false);
  // 2 seconds of stop
  drive(1.8);
  expect(renderer.getStats().trains[0]).toMatchObject({
    x: start.x,
    moving: false,
  });
  drive(0.5);
  const first = renderer.getStats().trains[0];
  expect(first.moving).toBe(true);
  expect(first.x).toBeGreaterThan(start.x);
  // one second later it is 2 units further
  drive(1, 0.05);
  const second = renderer.getStats().trains[0];
  expect(Math.hypot(second.x - first.x, second.z - first.z)).toBeCloseTo(2, 0);
  // the whole way is about 3 tiles (5.2 units): after 4 seconds it has
  // reached the other station, stopped and is on its way back
  drive(4);
  drive(4);
  expect(renderer.getStats().trains[0].x).toBeLessThan(
    start.x + 3 * Math.sqrt(3) - 0.01,
  );
});

test("a delivery by train gets a train that stays at its last station", () => {
  const tiles = row(8);
  lay(tiles);
  const run = { from: tiles[0], to: tiles[7] };
  renderer.sync([run]);
  drive(3);
  let [train] = renderer.getStats().trains;
  expect(train.delivery).toBe(true);
  expect(train.moving).toBe(true);
  // the same run again: the same train
  renderer.sync([run]);
  expect(renderer.getStats().known).toBe(1);

  // no delivery any more: it drives on to the next station and stands there
  renderer.sync([]);
  drive(40);
  [train] = renderer.getStats().trains;
  expect(train.moving).toBe(false);
  const applied = opaque.applied;
  drive(1);
  expect(opaque.applied).toBe(applied);
  expect(renderer.getStats().known).toBe(1);
  expect(Math.round(train.x)).toBeLessThan(0);

  // a new delivery sends it off again
  renderer.sync([run]);
  drive(3);
  expect(renderer.getStats().trains[0].moving).toBe(true);
});

test("a network shows no more trains than it has", () => {
  const tiles = row(8);
  lay(tiles);
  // 8 tiles: one train; two deliveries between the same stations
  const run = { from: tiles[0], to: tiles[7] };
  renderer.sync([run, run, { from: tiles[7], to: tiles[0] }]);
  drive(0.2);
  expect(renderer.getStats()).toMatchObject({ known: 3, shown: 1 });
});

test("a longer network has more trains", () => {
  // 30 tiles: two trains
  const tiles = row(30);
  lay(tiles);
  renderer.sync([
    { from: tiles[0], to: tiles[29] },
    { from: tiles[0], to: tiles[29] },
    { from: tiles[29], to: tiles[0] },
  ]);
  drive(0.2);
  expect(renderer.getStats()).toMatchObject({ known: 3, shown: 2 });
});

test("a track that is gone takes its train with it", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.addTrain("mixed", tiles[0], tiles[7]);
  renderer.sync([]);
  drive(0.2);
  expect(renderer.getStats().shown).toBe(1);
  // a branch changes the board, the train goes on
  lay([{ q: tiles[3].q, r: tiles[3].r + 1 }]);
  renderer.sync([]);
  drive(0.2);
  expect(renderer.getStats().shown).toBe(1);
  // a gap in the track: the stations are not connected any more
  board.setBuilding(tiles[3], definitions.BuildingDefinition.Forest);
  renderer.sync([]);
  expect(renderer.getStats()).toMatchObject({ known: 0, shown: 0 });
  drive(0.2);
  // nothing is drawn any more
  expect(opaque.enabled).toBe(false);
  expect(renderer.getStats().trains).toEqual([]);
});

test("a train needs a track between its stations", () => {
  const tiles = row(4);
  lay(tiles);
  renderer.addTrain("freight", tiles[0], { q: 0, r: 0 });
  renderer.addTrain("freight", { q: 5, r: 5 }, tiles[3]);
  renderer.sync([{ from: tiles[0], to: tiles[0] }]);
  expect(renderer.getStats().known).toBe(0);
});

test("passengers get a train with passenger wagons, with goods too a mixed one", () => {
  const tiles = row(8);
  lay(tiles);
  const run = { from: tiles[0], to: tiles[7] };
  renderer.setPassengers([run]);
  drive(0.2);
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "passenger", delivery: true },
  ]);
  // the same passengers again change nothing
  renderer.setPassengers([run]);
  expect(renderer.getStats().known).toBe(1);
  // goods on the same run: one passenger and one freight wagon
  renderer.sync([run]);
  drive(0.2);
  expect(renderer.getStats().trains.map(({ kind }) => kind)).toEqual(["mixed"]);
  // no passengers any more: the wagons are freight wagons
  renderer.setPassengers([]);
  drive(0.2);
  expect(renderer.getStats().trains.map(({ kind }) => kind)).toEqual([
    "freight",
  ]);
  // nothing runs: the train keeps its wagons
  renderer.sync([]);
  drive(0.2);
  expect(renderer.getStats().trains.map(({ kind }) => kind)).toEqual([
    "freight",
  ]);
});

test("the train of a ride stands at the first station and has arrived at the second", async () => {
  const tiles = row(8);
  lay(tiles);
  const passengers = await import("../../../src/view/walking/passengers");
  // two figures wait for the same run
  const ride = passengers.startRide({ from: tiles[0], to: tiles[7] });
  expect(passengers.advanceRide(ride, 0.1)).toBe("waiting");
  const run = { from: tiles[0], to: tiles[7] };
  renderer.setPassengers([run, run]);
  drive(0.2);
  // the train stands at its first station: the figure boards
  expect(passengers.advanceRide(ride, 0.1)).toBe("riding");
  // ... and rides until the train has turned at the last station
  drive(3);
  expect(passengers.advanceRide(ride, 0.1)).toBe("riding");
  drive(6);
  expect(passengers.advanceRide(ride, 0.1)).toBe("done");
  // another run does not have a train
  expect(
    passengers.advanceRide(
      passengers.startRide({ from: tiles[7], to: tiles[0] }),
      0.1,
    ),
  ).toBe("waiting");
  // the track is gone: the ride is broken
  board.setBuilding(tiles[3], definitions.BuildingDefinition.Forest);
  renderer.sync([]);
  expect(passengers.advanceRide(ride, 0.1)).toBe("broken");
});

test("a long pause is not caught up", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.addTrain("freight", tiles[0], tiles[7]);
  renderer.update(10, camera);
  // still at its first station
  const [train] = renderer.getStats().trains;
  renderer.update(10, camera);
  expect(renderer.getStats().trains[0].x).toBeCloseTo(train.x);
});
