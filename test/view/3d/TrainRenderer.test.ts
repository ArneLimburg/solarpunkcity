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
const starved = vi.hoisted(() => ({ value: false }));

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

// the energy of the trains is a rule: the test sets what the last week found
vi.mock("../../../src/engine/orders", async () => {
  const actual = await vi.importActual<
    typeof import("../../../src/engine/orders")
  >("../../../src/engine/orders");
  return {
    ...actual,
    getRailReportAt: (tile: HexCoordinates) => ({
      ...actual.getRailReportAt(tile)!,
      missingEnergy: starved.value,
    }),
  };
});

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let passengers: typeof import("../../../src/view/walking/passengers");
let renderer: ReturnType<
  typeof import("../../../src/view/3d/TrainRenderer").createTrainRenderer
>;
let opaque: FakeMesh;
let glass: FakeMesh;

beforeEach(async () => {
  vi.resetModules();
  meshes.length = 0;
  starved.value = false;
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  passengers = await import("../../../src/view/walking/passengers");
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

// drives until the condition holds (at most `limit` seconds)
function driveUntil(condition: () => boolean, limit = 120) {
  for (let t = 0; t < limit && !condition(); t += 0.1) {
    renderer.update(0.1, camera);
  }
  expect(condition()).toBe(true);
}

const kinds = () => renderer.getStats().trains.map(({ kind }) => kind);
const standing = () => renderer.getStats().trains.some((t) => t.standing);
const moving = () => renderer.getStats().trains.some((t) => t.moving);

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

test("a line with two stations shows a moving train without any delivery", () => {
  lay(row(8));
  renderer.update(0.1, camera);
  // it starts at a station with the stop of a station
  expect(renderer.getStats()).toMatchObject({ known: 1, shown: 1 });
  expect(standing()).toBe(true);
  const start = renderer.getStats().trains[0];
  expect(start.moving).toBe(false);
  driveUntil(moving);
  const later = renderer.getStats().trains[0];
  expect(Math.hypot(later.x - start.x, later.z - start.z)).toBeGreaterThan(0);
  // all trains together: at most an opaque and a glass mesh
  const stats = renderer.getStats();
  expect(stats.meshes).toBeLessThanOrEqual(2);
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  expect(opaque.enabled).toBe(true);
  expect(glass.enabled).toBe(true);
});

test("a train stops at the other station and drives back", () => {
  lay(row(4));
  renderer.update(0.1, camera);
  const start = renderer.getStats().trains[0];
  driveUntil(() => !standing());
  driveUntil(standing);
  // it stands at the other end
  const end = renderer.getStats().trains[0];
  expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(2);
  driveUntil(() => !standing());
  driveUntil(standing);
  const back = renderer.getStats().trains[0];
  expect(Math.hypot(back.x - start.x, back.z - start.z)).toBeLessThan(1);
});

test("a standing train draws nothing new", () => {
  lay(row(8));
  renderer.update(0.1, camera);
  const applied = opaque.applied;
  renderer.update(0.1, camera);
  expect(opaque.applied).toBe(applied);
});

test("a longer network has more trains, all of them drawn", () => {
  // 30 tiles: two trains
  lay(row(30));
  drive(0.5);
  expect(renderer.getStats()).toMatchObject({ known: 2, shown: 2 });
});

test("two trains on a line both move and never overlap", () => {
  lay(row(30));
  drive(0.2);
  const moved = new Set<string>();
  const first = new Map(
    renderer.getStats().trains.map(({ id, x, z }) => [id, { x, z }]),
  );
  for (let t = 0; t < 120; t += 0.1) {
    renderer.update(0.1, camera);
    const [a, b] = renderer.getStats().trains;
    // trains that pass on the two tracks are a lane apart (0.26), never on
    // top of each other
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.2);
    for (const { id, x, z } of renderer.getStats().trains) {
      const start = first.get(id)!;
      if (Math.hypot(x - start.x, z - start.z) > 1) {
        moved.add(id);
      }
    }
  }
  expect(moved.size).toBe(2);
});

test("the wagons follow what travels on the network, but change only at a station", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.update(0.1, camera);
  // neither goods nor passengers: a mixed train without load
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "mixed", loaded: false },
  ]);
  // passengers wait: the train at the station takes passenger wagons
  renderer.setPassengers([tiles[0]]);
  // the same passengers again change nothing
  renderer.setPassengers([tiles[0]]);
  renderer.update(0.1, camera);
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "passenger", loaded: false },
  ]);
  // goods too: a mixed train with its load
  renderer.sync([tiles[0]]);
  renderer.update(0.1, camera);
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "mixed", loaded: true },
  ]);
  // goods only: freight wagons with their load
  renderer.setPassengers([]);
  renderer.update(0.1, camera);
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "freight", loaded: true },
  ]);
  // while the train drives, the wagons stay
  driveUntil(moving);
  renderer.sync([]);
  renderer.setPassengers([tiles[7]]);
  renderer.update(0.1, camera);
  expect(renderer.getStats().trains[0]).toMatchObject({
    kind: "freight",
    loaded: true,
    standing: false,
  });
  // at the next station they change
  driveUntil(standing);
  expect(renderer.getStats().trains[0]).toMatchObject({
    kind: "passenger",
    loaded: false,
  });
});

test("a station without a track brings no goods to a network", () => {
  lay(row(8));
  renderer.sync([{ q: 0, r: 0 }]);
  renderer.setPassengers([{ q: 0, r: 0 }]);
  renderer.update(0.1, camera);
  expect(renderer.getStats().trains).toMatchObject([
    { kind: "mixed", loaded: false },
  ]);
});

test("the wagons can be fixed for tests", () => {
  lay(row(8));
  renderer.setWagons("freight");
  renderer.update(0.1, camera);
  expect(kinds()).toEqual(["freight"]);
  renderer.setWagons("passenger");
  renderer.update(0.1, camera);
  expect(kinds()).toEqual(["passenger"]);
  renderer.setWagons(undefined);
  renderer.update(0.1, camera);
  expect(kinds()).toEqual(["mixed"]);
});

test("without energy the trains drive to the next station and wait there", () => {
  lay(row(8));
  renderer.sync([]);
  driveUntil(moving);
  starved.value = true;
  renderer.sync([]);
  driveUntil(() => !moving() && standing());
  const { x, z } = renderer.getStats().trains[0];
  // it stays
  drive(10);
  expect(renderer.getStats().trains[0]).toMatchObject({ x, z, moving: false });
  // the energy is back: it drives on
  starved.value = false;
  renderer.sync([]);
  driveUntil(moving);
});

test("a track that is gone takes its trains with it", () => {
  const tiles = row(8);
  lay(tiles);
  drive(0.2);
  expect(renderer.getStats().shown).toBe(1);
  // a branch changes the board, the train goes on
  lay([{ q: tiles[3].q, r: tiles[3].r + 1 }]);
  drive(0.2);
  expect(renderer.getStats().shown).toBe(1);
  // a gap in a short track: two networks with a single station each
  const short = row(3, 20);
  lay(short);
  drive(0.2);
  expect(renderer.getStats().shown).toBe(2);
  board.setBuilding(short[1], definitions.BuildingDefinition.Forest);
  // the long track goes away as well
  for (const tile of tiles) {
    board.setBuilding(tile, definitions.BuildingDefinition.Forest);
  }
  board.setBuilding(
    { q: tiles[3].q, r: tiles[3].r + 1 },
    definitions.BuildingDefinition.Forest,
  );
  drive(0.2);
  expect(renderer.getStats()).toMatchObject({ known: 0, shown: 0 });
  // nothing is drawn any more
  expect(opaque.enabled).toBe(false);
  expect(renderer.getStats().trains).toEqual([]);
});

test("a figure boards a train that stands at its station and gets off at the target station", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.setPassengers([tiles[0]]);
  const ride = passengers.startRide({ from: tiles[0], to: tiles[7] });
  // the train stands at a station: the figure boards it in whichever direction
  // it goes (at the other station as well)
  renderer.update(0.1, camera);
  const boardStation = renderer.getStats().trains[0];
  expect(boardStation.standing).toBe(true);
  const state = passengers.advanceRide(ride, 0.1);
  if (state === "waiting") {
    // the train stands at the other station: wait for it to arrive here
    renderer.setPassengers([tiles[0], tiles[7]]);
    driveUntil(() => passengers.advanceRide(ride, 0.1) === "riding");
  }
  expect(ride.stage).toBe("riding");
  // it rides until the train stands at the target station
  driveUntil(() => passengers.advanceRide(ride, 0.1) === "done");
  const arrival = renderer.getStats().trains[0];
  expect(arrival.standing).toBe(true);
  // the train leaves again: the ride stays done (the stop was seen)
  driveUntil(() => !renderer.getStats().trains[0].standing);
  expect(passengers.advanceRide(ride, 0.1)).toBe("done");
  // the track is gone: the ride is broken
  board.setBuilding(tiles[3], definitions.BuildingDefinition.Forest);
  expect(passengers.advanceRide(ride, 0.1)).toBe("broken");
});

test("a train without passenger wagons does not take a figure", () => {
  const tiles = row(8);
  lay(tiles);
  renderer.setWagons("freight");
  renderer.update(0.1, camera);
  const ride = passengers.startRide({ from: tiles[0], to: tiles[7] });
  expect(passengers.advanceRide(ride, 0.1)).toBe("waiting");
  // a train that is gone has arrived
  ride.stage = "riding";
  ride.train = "99";
  expect(passengers.advanceRide(ride, 0.1)).toBe("done");
});

test("a long pause is not caught up", () => {
  lay(row(8));
  renderer.update(10, camera);
  const [train] = renderer.getStats().trains;
  // still at its first station: the stop of a station is 2 seconds
  expect(train.standing).toBe(true);
  renderer.update(10, camera);
  const [next] = renderer.getStats().trains;
  expect(Math.hypot(next.x - train.x, next.z - train.z)).toBeLessThan(0.5);
});
