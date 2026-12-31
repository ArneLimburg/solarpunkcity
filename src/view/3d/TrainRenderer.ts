import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { getBoardVersion, type HexCoordinates } from "../../engine/board";
import { TILE_TOP, tileKey } from "../../engine/hexGeometry";
import {
  getRailNetworks,
  getTrackRoute,
  type RailNetwork,
} from "../../engine/railNetwork";
import { getTrainCount } from "../../engine/trains";
import { GLASS_ALPHA } from "./farms";
import type { Geometry } from "./farmGeometry";
import { composeCars, getTrainTriangles, type TrainKind } from "./train";
import { getTrackShapes } from "./track";
import {
  chooseTrains,
  getCarPlacements,
  getPointOnLine,
  getTrainLine,
  getTravelRange,
  startMotion,
  stepMotion,
  type ShownCandidate,
  type TrainLine,
  type TrainMotion,
  type TrainRun,
} from "./trainRun";

// the rails lie this high above the tile top (sleepers and rails, plus a bit
// for the deck of a rail bridge)
const RAIL_TOP = 0.07;
// a long pause (a hidden tab) is not caught up
const MAX_STEP = 0.1;

export type TrainStats = {
  // the trains known and the trains shown
  known: number;
  shown: number;
  // the meshes shown: all trains together, at most an opaque and a glass one
  meshes: number;
  // the most triangles of one train shown
  maxTriangles: number;
  trains: {
    id: string;
    kind: TrainKind;
    x: number;
    z: number;
    // moved in the last update (not standing at a station)
    moving: boolean;
    // a delivery by train drives it (not a train added by a dev hook)
    delivery: boolean;
  }[];
};

export type TrainRenderer = {
  // the trains of the deliveries that go by train now: a new run gets a
  // train that stays after its delivery; runs are matched by their stations
  sync: (runs: readonly TrainRun[]) => void;
  // puts a train of the given kind on the line between two stations (it
  // drives back and forth like the train of a delivery)
  addTrain: (kind: TrainKind, from: HexCoordinates, to: HexCoordinates) => void;
  // moves the trains by the seconds and shows those nearest to the camera
  update: (seconds: number, camera: { x: number; z: number }) => void;
  getStats: () => TrainStats;
};

type Train = {
  id: string;
  kind: TrainKind;
  from: HexCoordinates;
  to: HexCoordinates;
  delivery: boolean;
  active: boolean;
  line: TrainLine;
  motion: TrainMotion;
  moving: boolean;
  network: string;
  capacity: number;
};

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

// the trains of the map: all of them are drawn into one opaque and one glass
// mesh (at most 2 draw calls), rebuilt while a train moves
export function createTrainRenderer(scene: Scene): TrainRenderer {
  const opaque = createTrainMesh("trains", 1, scene);
  const glass = createTrainMesh("trainsGlass", GLASS_ALPHA, scene);
  const trains = new Map<string, Train>();
  let boardVersion = -1;
  let shown: string[] = [];
  let signature = "";
  let added = 0;

  // the line of a train over its track, undefined if its stations are not
  // connected (any more)
  const getLine = (from: HexCoordinates, to: HexCoordinates) => {
    const network: RailNetwork | undefined = getRailNetworks().find(
      ({ tiles }) => tiles.some(({ tile }) => tileKey(tile) === tileKey(from)),
    );
    const route = network ? getTrackRoute(network, from, to) : [];
    if (!network || route.length < 2) {
      return undefined;
    }
    const masks = new Map(
      getTrackShapes().map(({ tile, mask }) => [tileKey(tile), mask]),
    );
    const neighbors = (tile: HexCoordinates) =>
      masks.get(tileKey(tile))!.toString(2).replaceAll("0", "").length;
    return {
      line: getTrainLine(route, neighbors),
      network: tileKey(network.tiles[0].tile),
      capacity: getTrainCount(network),
    };
  };

  const add = (
    id: string,
    kind: TrainKind,
    from: HexCoordinates,
    to: HexCoordinates,
    delivery: boolean,
  ) => {
    const found = getLine(from, to);
    if (found) {
      trains.set(id, {
        id,
        kind,
        from,
        to,
        delivery,
        active: true,
        ...found,
        motion: startMotion(kind, found.line),
        moving: false,
      });
    }
  };

  // a changed board: the track may have another course or be gone
  const resolve = () => {
    for (const train of [...trains.values()]) {
      const found = getLine(train.from, train.to);
      if (!found) {
        trains.delete(train.id);
        continue;
      }
      const { low, high } = getTravelRange(train.kind, found.line);
      Object.assign(train, found, {
        motion: {
          ...train.motion,
          distance: Math.min(high, Math.max(low, train.motion.distance)),
        },
      });
    }
  };

  return {
    sync: (runs) => {
      if (getBoardVersion() !== boardVersion) {
        boardVersion = getBoardVersion();
        resolve();
      }
      const counts = new Map<string, number>();
      const running = new Set<string>();
      for (const { from, to } of runs) {
        const key = `${tileKey(from)}>${tileKey(to)}`;
        const index = counts.get(key) ?? 0;
        counts.set(key, index + 1);
        running.add(`${key}#${index}`);
        if (!trains.has(`${key}#${index}`)) {
          add(`${key}#${index}`, "freight", from, to, true);
        }
      }
      for (const train of trains.values()) {
        train.active = !train.delivery || running.has(train.id);
      }
    },
    addTrain: (kind, from, to) => {
      add(`added#${added++}`, kind, from, to, false);
    },
    update: (seconds, camera) => {
      const step = Math.min(seconds, MAX_STEP);
      const candidates: ShownCandidate[] = [];
      for (const train of trains.values()) {
        const before = train.motion.distance;
        train.motion = stepMotion(
          train.motion,
          step,
          getTravelRange(train.kind, train.line),
          train.active,
        );
        train.moving = train.motion.distance !== before;
        const { x, z } = getPointOnLine(train.line, train.motion.distance);
        candidates.push({
          id: train.id,
          network: train.network,
          capacity: train.delivery ? train.capacity : Infinity,
          active: train.active,
          x,
          z,
        });
      }
      const chosen = chooseTrains(candidates, camera);
      const next = chosen.join(";");
      const moved = chosen.some((id) => trains.get(id)!.moving);
      if (!moved && next === signature) {
        return;
      }
      signature = next;
      shown = chosen;
      const geometry = composeCars(
        chosen.flatMap((id) => {
          const train = trains.get(id)!;
          return getCarPlacements(train.kind, train.line, train.motion);
        }),
      );
      show(opaque, geometry.opaque);
      show(glass, geometry.glass);
    },
    getStats: () => {
      // a train whose track is gone is not shown any more
      const list = shown.flatMap((id) => trains.get(id) ?? []);
      return {
        known: trains.size,
        shown: list.length,
        meshes: [opaque, glass].filter((mesh) => mesh.isEnabled()).length,
        maxTriangles: Math.max(
          0,
          ...list.map(({ kind }) => getTrainTriangles(kind)),
        ),
        trains: list.map((train) => {
          const { x, z } = getPointOnLine(train.line, train.motion.distance);
          return {
            id: train.id,
            kind: train.kind,
            x,
            z,
            moving: train.moving,
            delivery: train.delivery,
          };
        }),
      };
    },
  };
}
