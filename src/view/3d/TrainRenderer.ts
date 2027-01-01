import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import type { HexCoordinates } from "../../engine/board";
import { TILE_TOP, tileKey } from "../../engine/hexGeometry";
import { getRailReportAt } from "../../engine/orders";
import { getRailNetworks } from "../../engine/railNetwork";
import { GLASS_ALPHA } from "./farms";
import type { Geometry } from "./farmGeometry";
import { getRailLanes } from "./railLanes";
import {
  advanceTraffic,
  getNetworkKey,
  getTrafficTrains,
  getTrainPoints,
  haltNetwork,
  releaseNetwork,
} from "./railTraffic";
import { setTrainService } from "../walking/passengers";
import {
  chooseWagons,
  composeCars,
  getTrainTriangles,
  type TrainKind,
} from "./train";
import { chooseTrains, getCarPlacements } from "./trainRun";

// the rails lie this high above the tile top (sleepers and rails, plus a bit
// for the deck of a rail bridge)
const RAIL_TOP = 0.07;
// a long pause (a hidden tab) is not caught up
const MAX_STEP = 0.1;
// distance of the points that follow the body of a train
const POINT_SPACING = 0.1;

export type TrainStats = {
  // the trains simulated and the trains drawn
  known: number;
  shown: number;
  // the meshes shown: all trains together, at most an opaque and a glass one
  meshes: number;
  // the most triangles of one train shown
  maxTriangles: number;
  trains: {
    id: string;
    kind: TrainKind;
    // the freight wagons carry their load
    loaded: boolean;
    x: number;
    z: number;
    // moved in the last update
    moving: boolean;
    // stands at a station
    standing: boolean;
  }[];
};

export type TrainRenderer = {
  // after every weekly tick and every board change: the start stations of the
  // deliveries by train, and the networks whose trains found no energy (they
  // drive to the next station and wait there)
  sync: (goods: readonly HexCoordinates[]) => void;
  // the stations where figures wait for a train or start a ride
  setPassengers: (stations: readonly HexCoordinates[]) => void;
  // fixes the wagons of all trains for tests (undefined: by the traffic)
  setWagons: (kind: TrainKind | undefined) => void;
  // moves the trains by the seconds and shows the 20 nearest to the camera
  update: (seconds: number, camera: { x: number; z: number }) => void;
  getStats: () => TrainStats;
};

type Wagons = { kind: TrainKind; loaded: boolean };

function createTrainMesh(name: string, alpha: number, scene: Scene): Mesh {
  const mesh = new Mesh(name, scene);
  const material = new StandardMaterial(`${name}Material`, scene);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.alpha = alpha;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.position.y = TILE_TOP + RAIL_TOP;
  // the trains span the map and have no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  return mesh;
}

function show(mesh: Mesh, geometry: Geometry) {
  const enabled = geometry.indices.length > 0;
  if (enabled) {
    const data = new VertexData();
    data.positions = geometry.positions;
    data.normals = geometry.normals;
    data.colors = geometry.colors;
    data.indices = geometry.indices;
    data.applyToMesh(mesh, true);
  }
  mesh.setEnabled(enabled);
}

// The trains of the map: the traffic of `railTraffic.ts` drives them, all
// trains of a network with two stations are simulated and drawn into one
// opaque and one glass mesh (at most 2 draw calls), rebuilt while a train
// moves. The wagons follow what travels on the network, but change only while
// a train stands at a station.
export function createTrainRenderer(scene: Scene): TrainRenderer {
  const opaque = createTrainMesh("trains", 1, scene);
  const glass = createTrainMesh("trainsGlass", GLASS_ALPHA, scene);
  let goodsNetworks = new Set<string>();
  let passengerNetworks = new Set<string>();
  let passengerSignature = "";
  let passengerStations: readonly HexCoordinates[] = [];
  let fixed: TrainKind | undefined;
  const wagons = new Map<number, Wagons>();
  const tiles = new Map<number, string>();
  // the stations where a train stood since a figure boarded it
  const stops = new Map<number, Set<string>>();
  let stats: TrainStats = {
    known: 0,
    shown: 0,
    meshes: 0,
    maxTriangles: 0,
    trains: [],
  };
  let signature = "";
  let previous = new Map<number, { x: number; z: number }>();

  // the key of the network that a tile belongs to
  const networkOf = (tile: HexCoordinates) => {
    const network = getRailNetworks().find(({ tiles: list }) =>
      list.some((t) => tileKey(t.tile) === tileKey(tile)),
    );
    return network ? getNetworkKey(network) : undefined;
  };
  const networksOf = (list: readonly HexCoordinates[]) =>
    new Set(list.flatMap((tile) => networkOf(tile) ?? []));

  const wagonsOf = (network: string): Wagons =>
    fixed
      ? { kind: fixed, loaded: true }
      : chooseWagons(
          goodsNetworks.has(network),
          passengerNetworks.has(network),
        );

  // a train with passenger wagons that stands at the station
  setTrainService({
    standing: (station) => {
      const found = getTrafficTrains().find(
        (train) =>
          tiles.get(train.id) === tileKey(station) &&
          wagons.get(train.id)?.kind !== "freight",
      );
      if (found) {
        // the stops count from the boarding on
        stops.delete(found.id);
      }
      return found && `${found.id}`;
    },
    // a train that has stood at the station since the boarding (even if it
    // left again before the figure looked) or is gone
    arrived: (id, station) => {
      const train = getTrafficTrains().find((t) => `${t.id}` === id);
      return !train || stops.get(train.id)?.has(tileKey(station)) === true;
    },
  });

  return {
    sync: (goods) => {
      goodsNetworks = networksOf(goods);
      for (const network of getRailNetworks()) {
        const tile = network.tiles[0].tile;
        if (getRailReportAt(tile)!.missingEnergy) {
          haltNetwork(getNetworkKey(network));
        } else {
          releaseNetwork(getNetworkKey(network));
        }
      }
    },
    setPassengers: (stations) => {
      const next = stations.map(tileKey).sort().join(";");
      if (next !== passengerSignature) {
        passengerSignature = next;
        passengerStations = stations;
        passengerNetworks = networksOf(passengerStations);
      }
    },
    setWagons: (kind) => {
      fixed = kind;
      wagons.clear();
    },
    update: (seconds, camera) => {
      advanceTraffic(Math.min(seconds, MAX_STEP));
      const lanes = new Map(
        getRailLanes().lanes.map(({ key, tile }) => [key, tileKey(tile)]),
      );
      const trains = getTrafficTrains().filter(({ lanes: l }) => l.length > 0);
      const present = new Set(trains.map(({ id }) => id));
      for (const id of [...wagons.keys()]) {
        if (!present.has(id)) {
          wagons.delete(id);
          stops.delete(id);
        }
      }
      tiles.clear();
      const points = new Map<number, { x: number; z: number }[]>();
      const candidates = trains.map((train) => {
        const standing =
          train.standing === undefined ? undefined : lanes.get(train.standing);
        if (standing !== undefined) {
          tiles.set(train.id, standing);
          stops.set(train.id, (stops.get(train.id) ?? new Set()).add(standing));
        }
        // the wagons change only at a station
        if (!wagons.has(train.id) || standing !== undefined) {
          wagons.set(train.id, wagonsOf(train.network));
        }
        const body = getTrainPoints(train.id, POINT_SPACING);
        points.set(train.id, body);
        const front = body[body.length - 1];
        const rear = body[0];
        return {
          id: `${train.id}`,
          x: (front.x + rear.x) / 2,
          z: (front.z + rear.z) / 2,
        };
      });
      const chosen = chooseTrains(candidates, camera);
      const list = chosen.map((id) => {
        const { x, z } = candidates.find((c) => c.id === id)!;
        const before = previous.get(Number(id));
        return {
          id,
          ...wagons.get(Number(id))!,
          x,
          z,
          moving: before !== undefined && (before.x !== x || before.z !== z),
          standing: tiles.has(Number(id)),
        };
      });
      previous = new Map(
        candidates.map(({ id, x, z }) => [Number(id), { x, z }]),
      );
      const next = list.map(({ id, kind, loaded }) => `${id}:${kind}${loaded}`);
      stats = {
        known: trains.length,
        shown: list.length,
        meshes: stats.meshes,
        maxTriangles: Math.max(
          0,
          ...list.map(({ kind }) => getTrainTriangles(kind)),
        ),
        trains: list,
      };
      const moved = list.some(({ moving }) => moving);
      if (!moved && next.join(";") === signature) {
        return;
      }
      signature = next.join(";");
      const geometry = composeCars(
        list.flatMap(({ id, kind, loaded }) =>
          getCarPlacements(kind, points.get(Number(id))!, loaded),
        ),
      );
      show(opaque, geometry.opaque);
      show(glass, geometry.glass);
      stats.meshes = [opaque, glass].filter((mesh) => mesh.isEnabled()).length;
    },
    getStats: () => stats,
  };
}
