import {
  getBoardVersion,
  getPlacedBuildings,
  type HexCoordinates,
} from "./board";
import { tileKey } from "./hexGeometry";

// Rail networks (pure): finished tracks (also rail bridges) on neighboring
// tiles are connected, all connected tracks form one network. Stations are
// platforms on track tiles: the distance along the track is counted from the
// oldest tile of the network, every 6th tile and every end of a track is a
// station. A single track tile has none.

export const STATION_SPACING = 6;

export const RAIL_DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export type RailTile = {
  tile: HexCoordinates;
  distance: number; // steps along the track from the oldest tile
  station: boolean;
};

export type RailNetwork = {
  tiles: RailTile[]; // in order of placement
};

let cacheVersion = -1;
let cache: RailNetwork[] = [];

// the rail networks of the finished tracks, oldest network first
export function getRailNetworks(): RailNetwork[] {
  const version = getBoardVersion();
  if (version !== cacheVersion) {
    cacheVersion = version;
    cache = computeNetworks();
  }
  return cache;
}

function computeNetworks(): RailNetwork[] {
  const tracks = getPlacedBuildings()
    .filter(
      ({ building }) =>
        building.type === "Track" || building.type === "RailBridge",
    )
    .sort((a, b) => a.sequence - b.sequence);
  const byKey = new Map(
    tracks.map((placed) => [tileKey(placed.center), placed]),
  );
  const neighborKeys = (tile: HexCoordinates) =>
    RAIL_DIRECTIONS.map(({ q, r }) =>
      tileKey({ q: tile.q + q, r: tile.r + r }),
    ).filter((key) => byKey.has(key));
  const done = new Set<string>();
  const networks: RailNetwork[] = [];
  for (const start of tracks) {
    if (done.has(tileKey(start.center))) {
      continue;
    }
    // breadth first from the oldest tile of the network (the first one not
    // yet visited, as the tracks are sorted by placement)
    const distances = new Map<string, number>([[tileKey(start.center), 0]]);
    const queue = [tileKey(start.center)];
    for (let i = 0; i < queue.length; i++) {
      for (const key of neighborKeys(byKey.get(queue[i])!.center)) {
        if (!distances.has(key)) {
          distances.set(key, distances.get(queue[i])! + 1);
          queue.push(key);
        }
      }
    }
    for (const key of queue) {
      done.add(key);
    }
    networks.push({
      tiles: tracks
        .filter((placed) => distances.has(tileKey(placed.center)))
        .map((placed) => {
          const key = tileKey(placed.center);
          const distance = distances.get(key)!;
          const degree = neighborKeys(placed.center).length;
          return {
            tile: { ...placed.center },
            distance,
            station:
              queue.length > 1 &&
              (distance % STATION_SPACING === 0 || degree === 1),
          };
        }),
    });
  }
  return networks;
}

// the number of track tiles a train covers from one tile of a network to another
// (breadth first along the track, so a branch counts its real way)
export function getTrackTiles(
  network: RailNetwork,
  from: HexCoordinates,
  to: HexCoordinates,
): number {
  const keys = new Set(network.tiles.map(({ tile }) => tileKey(tile)));
  const distances = new Map<string, number>([[tileKey(from), 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const tile = queue[i];
    for (const { q, r } of RAIL_DIRECTIONS) {
      const next = { q: tile.q + q, r: tile.r + r };
      const key = tileKey(next);
      if (keys.has(key) && !distances.has(key)) {
        distances.set(key, distances.get(tileKey(tile))! + 1);
        queue.push(next);
      }
    }
  }
  return distances.get(tileKey(to))!;
}

// the tiles that carry a station
export function getStations(): HexCoordinates[] {
  return getRailNetworks().flatMap(({ tiles }) =>
    tiles.filter(({ station }) => station).map(({ tile }) => tile),
  );
}

export function isStation(tile: HexCoordinates): boolean {
  return getStations().some((s) => s.q === tile.q && s.r === tile.r);
}
