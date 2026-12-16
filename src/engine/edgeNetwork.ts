import {
  getBoardVersion,
  getBuilding,
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  isOnBoard,
  type HexCoordinates,
} from "./board";
import { BuildingTypes } from "./gameDefinitions";
import { hexToPixel, tileKey } from "./hexGeometry";

// Routes over the corners and edges of the hex tiles (pure, no React and no
// Babylon). A corner is identified by its three adjacent tiles, an edge by its
// two; every edge (and every leg from a tile center to a corner) has the
// length HEX_SIZE, so lengths are counted in edges.

// a point of the network: a corner of the hex tiles (three tiles) or the
// center of a tile (one tile); `key` is the same whichever tile it is
// addressed from
export type NetworkNode = {
  key: string;
  x: number;
  z: number;
  tiles: HexCoordinates[];
};

const DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

function add(a: HexCoordinates, b: HexCoordinates): HexCoordinates {
  return { q: a.q + b.q, r: a.r + b.r };
}

// the key of the edge between two adjacent tiles (tiles off the board count)
export function getEdgeKey(a: HexCoordinates, b: HexCoordinates): string {
  const [x, y] = [a, b].sort((s, t) => s.q - t.q || s.r - t.r);
  return `${x.q},${x.r}|${y.q},${y.r}`;
}

// the key of the corner between three mutually adjacent tiles
export function getCornerKey(
  a: HexCoordinates,
  b: HexCoordinates,
  c: HexCoordinates,
): string {
  const [x, y, z] = [a, b, c].sort((s, t) => s.q - t.q || s.r - t.r);
  return `${x.q},${x.r}|${y.q},${y.r}|${z.q},${z.r}`;
}

const cornerCache = new Map<string, NetworkNode>();

// the corner between three mutually adjacent tiles, at their centroid
export function getCorner(
  a: HexCoordinates,
  b: HexCoordinates,
  c: HexCoordinates,
): NetworkNode {
  const key = getCornerKey(a, b, c);
  let corner = cornerCache.get(key);
  if (!corner) {
    const points = [a, b, c].map((tile) => hexToPixel(tile.q, tile.r));
    corner = {
      key,
      x: (points[0].x + points[1].x + points[2].x) / 3,
      z: (points[0].z + points[1].z + points[2].z) / 3,
      tiles: [a, b, c],
    };
    cornerCache.set(key, corner);
  }
  return corner;
}

// the six corners of a tile
export function getTileCorners(tile: HexCoordinates): NetworkNode[] {
  return DIRECTIONS.map((direction, i) =>
    getCorner(
      tile,
      add(tile, direction),
      add(tile, DIRECTIONS[(i + 1) % DIRECTIONS.length]),
    ),
  );
}

// the center of a tile as a node (for additional links)
export function getCenterNode(tile: HexCoordinates): NetworkNode {
  const { x, z } = hexToPixel(tile.q, tile.r);
  return { key: `center:${tileKey(tile)}`, x, z, tiles: [tile] };
}

export function isLand(tile: HexCoordinates): boolean {
  return (
    isOnBoard(tile) &&
    BuildingTypes[getBuilding(tile)!.type].category !== "WATER"
  );
}

// an edge is walkable iff one of its tiles is land (rivers, the sea and the
// mountains are not) and its tiles are not in the same building footprint
export function isEdgeWalkable(a: HexCoordinates, b: HexCoordinates): boolean {
  if (!isLand(a) && !isLand(b)) {
    return false;
  }
  if (!isOnBoard(a) || !isOnBoard(b)) {
    return true;
  }
  return getPlacedBuilding(a) !== getPlacedBuilding(b);
}

// additional links between nodes (bridges), in both directions
const links = new Map<string, NetworkNode[]>();
let linkVersion = 0;

export function addNetworkLink(a: NetworkNode, b: NetworkNode) {
  links.set(a.key, [...(links.get(a.key) ?? []), b]);
  links.set(b.key, [...(links.get(b.key) ?? []), a]);
  linkVersion++;
}

export function clearNetworkLinks() {
  links.clear();
  linkVersion++;
}

// the neighbors of nodes, computed on demand and valid for one board version
let graphVersion = "";
let neighbors = new Map<string, NetworkNode[]>();

function getNeighbors(node: NetworkNode): NetworkNode[] {
  const version = `${getBoardVersion()}/${linkVersion}`;
  if (version !== graphVersion) {
    neighbors = new Map();
    graphVersion = version;
  }
  let result = neighbors.get(node.key);
  if (!result) {
    result = [];
    if (node.tiles.length === 3) {
      const [a, b, c] = node.tiles;
      for (const [p, q, r] of [
        [a, b, c],
        [a, c, b],
        [b, c, a],
      ]) {
        if (isEdgeWalkable(p, q)) {
          // the other corner of the edge: the third tile mirrored at it
          result.push(
            getCorner(p, q, { q: p.q + q.q - r.q, r: p.r + q.r - r.r }),
          );
        }
      }
    }
    result.push(...(links.get(node.key) ?? []));
    neighbors.set(node.key, result);
  }
  return result;
}

// the corners on the outer boundary of a footprint (tiles in that order)
function getBoundaryCorners(tiles: HexCoordinates[]): NetworkNode[] {
  const inside = new Set(tiles.map(tileKey));
  const boundary = new Map<string, NetworkNode>();
  for (const tile of tiles) {
    for (const corner of getTileCorners(tile)) {
      if (corner.tiles.some((other) => !inside.has(tileKey(other)))) {
        boundary.set(corner.key, corner);
      }
    }
  }
  return [...boundary.values()];
}

function getFootprintOf(tile: HexCoordinates): HexCoordinates[] {
  const placed = getPlacedBuilding(tile)!;
  return getFootprint(placed.center, getFootprintRadius(placed.building.size));
}

// The shortest route from the footprint `fromTile` belongs to to the
// destination footprint: the corners from the chosen start corner to the
// chosen goal corner. Empty if both overlap, undefined if there is none.
// The length is always the minimum; among routes of that length the one with
// the highest sum of `preference` (per edge key, default 0) wins, remaining
// ties keep the order of the search.
export function findEdgeRoute(
  fromTile: HexCoordinates,
  destination: HexCoordinates[],
  preference?: (edgeKey: string) => number,
): NetworkNode[] | undefined {
  const start = getFootprintOf(fromTile);
  const goals = new Set(
    getBoundaryCorners(destination).map((corner) => corner.key),
  );
  const destinationKeys = new Set(destination.map(tileKey));
  if (start.some((tile) => destinationKeys.has(tileKey(tile)))) {
    return [];
  }
  const parents = new Map<string, NetworkNode | undefined>();
  const scores = new Map<string, number>();
  let layer = getBoundaryCorners(start);
  for (const corner of layer) {
    parents.set(corner.key, undefined);
    scores.set(corner.key, 0);
  }
  while (layer.length > 0) {
    let best: NetworkNode | undefined;
    for (const node of layer) {
      if (
        goals.has(node.key) &&
        (!best || scores.get(node.key)! > scores.get(best.key)!)
      ) {
        best = node;
      }
    }
    if (best) {
      const route = [best];
      for (let p = parents.get(best.key); p; p = parents.get(p.key)) {
        route.unshift(p);
      }
      return route;
    }
    const next: NetworkNode[] = [];
    const nextKeys = new Set<string>();
    for (const node of layer) {
      for (const neighbor of getNeighbors(node)) {
        const score =
          scores.get(node.key)! +
          (preference ? edgePreference(node, neighbor, preference) : 0);
        if (nextKeys.has(neighbor.key)) {
          if (score > scores.get(neighbor.key)!) {
            parents.set(neighbor.key, node);
            scores.set(neighbor.key, score);
          }
        } else if (!parents.has(neighbor.key)) {
          parents.set(neighbor.key, node);
          scores.set(neighbor.key, score);
          nextKeys.add(neighbor.key);
          next.push(neighbor);
        }
      }
    }
    layer = next;
  }
  return undefined;
}

// the preference of the edge between two corners (a link has no edge: 0)
function edgePreference(
  a: NetworkNode,
  b: NetworkNode,
  preference: (edgeKey: string) => number,
): number {
  const shared = a.tiles.filter((tile) =>
    b.tiles.some((other) => tileKey(tile) === tileKey(other)),
  );
  return shared.length === 2 ? preference(getEdgeKey(shared[0], shared[1])) : 0;
}

// the length in edges from the outer boundary of a footprint to every node
// reachable within maxLength (by node key)
export function getNetworkDistances(
  fromTiles: HexCoordinates[],
  maxLength: number,
): Map<string, number> {
  const distances = new Map<string, number>();
  const queue = getBoundaryCorners(fromTiles);
  for (const corner of queue) {
    distances.set(corner.key, 0);
  }
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    const distance = distances.get(node.key)!;
    if (distance < maxLength) {
      for (const next of getNeighbors(node)) {
        if (!distances.has(next.key)) {
          distances.set(next.key, distance + 1);
          queue.push(next);
        }
      }
    }
  }
  return distances;
}
